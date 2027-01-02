// Puts the new installers on Polar. GitHub runs this after both builds pass.
//
//   node scripts/publish_polar.mjs --check              is the token there, and does it work?
//   node scripts/publish_polar.mjs --dry-run <folder>   find the installers, send nothing
//   node scripts/publish_polar.mjs <folder>             send them
//
// Polar keeps downloads in a "benefit", which is attached to a product. The first
// release creates that benefit. Later releases add the new files to it and switch the
// old ones off, so everyone who has TURRRBO sees only the newest version.
// Nothing changes for them until both new files are completely uploaded.
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";

const API = process.env.POLAR_API || "https://api.polar.sh";
const TOKEN = (process.env.POLAR_TOKEN || "").trim();
const DESCRIPTION = "TURRRBO for Mac and Windows";
const PART = 10 * 1024 * 1024;
const KINDS = [
  { name: "Mac", ending: ".dmg", mime: "application/x-apple-diskimage" },
  { name: "Windows", ending: ".exe", mime: "application/vnd.microsoft.portable-executable" },
];
const OUR_FILE = /^TURRRBO_\d+\.\d+\.\d+.*\.(dmg|exe)$/;

class Stop extends Error {}
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const sha256 = (data) => createHash("sha256").update(data).digest("base64");

// Tries again when the network drops, or the server is busy or broken.
async function send(url, options) {
  for (let attempt = 1; ; attempt++) {
    let answer, problem;
    try {
      answer = await fetch(url, { ...options, signal: AbortSignal.timeout(300_000) });
      if (answer.status !== 429 && answer.status < 500) return answer;
      problem = `it answered ${answer.status}`;
    } catch (error) {
      problem = error.cause?.message || error.message;
    }
    if (attempt === 4) throw new Stop(`${new URL(url).host} isn't responding properly: ${problem}.`);
    await wait(Number(process.env.RETRY_MS || 3000) * attempt);
  }
}

async function polar(method, path, body) {
  const answer = await send(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (answer.ok) return answer.json();
  const why = (await answer.text()).slice(0, 600);
  if (answer.status === 401) throw new Stop("Polar doesn't accept the token. It's wrong, expired or revoked. Make a new one (docs/BUILDING.md).");
  if (answer.status === 403) throw new Stop(`The token isn't allowed to do this. It needs files:read, files:write, benefits:read and benefits:write.\n${why}`);
  throw new Stop(`Polar refused ${method} ${path} (${answer.status}): ${why}`);
}

async function all(path) {
  const items = [];
  for (let page = 1; ; page++) {
    const answer = await polar("GET", `${path}${path.includes("?") ? "&" : "?"}limit=100&page=${page}`);
    items.push(...answer.items);
    if (page >= answer.pagination.max_page) return items;
  }
}

// Ours has the label app=turrrbo. One made by hand is found by its description.
async function findBenefit() {
  const benefits = (await all("/v1/benefits/?type_filter=downloadables")).filter((b) => b.type === "downloadables" && !b.is_deleted);
  const labelled = benefits.filter((b) => b.metadata?.app === "turrrbo");
  const found = labelled.length ? labelled : benefits.filter((b) => b.description === DESCRIPTION);
  if (found.length > 1) throw new Stop(`Polar has ${found.length} File Downloads benefits for TURRRBO. Delete the extra one: ${found.map((b) => b.id).join(", ")}`);
  return found[0];
}

function findInstallers(folder) {
  const files = readdirSync(folder, { recursive: true }).map((file) => join(folder, String(file)));
  return KINDS.map((kind) => {
    const found = files.filter((file) => file.endsWith(kind.ending));
    if (found.length !== 1) throw new Stop(`I expected one ${kind.name} installer (${kind.ending}) and found ${found.length}.`);
    const name = basename(found[0]);
    const version = name.match(/_(\d+\.\d+\.\d+)/)?.[1];
    if (!OUR_FILE.test(name)) throw new Stop(`${name} isn't named like a TURRRBO installer.`);
    return { ...kind, path: found[0], file: name, version };
  });
}

async function upload({ path, file, mime, version }) {
  const data = readFileSync(path);
  const parts = [];
  for (let start = 0; start < data.length; start += PART) {
    const end = Math.min(start + PART, data.length);
    parts.push({ number: parts.length + 1, chunk_start: start, chunk_end: end, checksum_sha256_base64: sha256(data.subarray(start, end)) });
  }
  console.log(`Sending ${file} (${Math.round(data.length / 1e6)} MB, ${parts.length} parts)`);
  const created = await polar("POST", "/v1/files/", {
    service: "downloadable",
    name: file,
    mime_type: mime,
    size: data.length,
    version,
    checksum_sha256_base64: sha256(data),
    upload: { parts },
  });
  const done = [];
  for (const part of created.upload.parts) {
    const answer = await send(part.url, { method: "PUT", headers: part.headers || {}, body: data.subarray(part.chunk_start, part.chunk_end) });
    if (!answer.ok) throw new Stop(`Part ${part.number} of ${file} failed (${answer.status}): ${(await answer.text()).slice(0, 300)}`);
    const etag = answer.headers.get("etag");
    if (!etag) throw new Stop(`Polar's storage gave no receipt for part ${part.number} of ${file}.`);
    done.push({ number: part.number, checksum_etag: etag, checksum_sha256_base64: part.checksum_sha256_base64 ?? parts[part.number - 1].checksum_sha256_base64 });
  }
  const finished = await polar("POST", `/v1/files/${created.id}/uploaded`, { id: created.upload.id, path: created.upload.path, parts: done });
  if (!finished.is_uploaded) throw new Stop(`Polar didn't mark ${file} as uploaded.`);
  return created.id;
}

function report(text) {
  console.log(`\n${text}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

async function main() {
  const [mode, other] = process.argv.slice(2);
  const check = mode === "--check";
  const dry = mode === "--dry-run";

  const installers = check ? [] : findInstallers(dry ? other : mode);
  if (new Set(installers.map((i) => i.version)).size > 1) throw new Stop("The two installers have different versions.");
  if (dry) return report(`Found ${installers.map((i) => i.file).join(" and ")}. This was a test build, so nothing was sent to Polar.`);

  if (!TOKEN) throw new Stop('There is no Polar token yet. Add a secret called POLAR_TOKEN (docs/BUILDING.md), then click "Re-run jobs".');
  const benefit = await findBenefit();
  if (check) return console.log(benefit ? "The token works, and TURRRBO's downloads are on Polar." : "The token works. This release will create TURRRBO's downloads on Polar.");

  const ids = [];
  for (const installer of installers) ids.push(await upload(installer));
  const { version } = installers[0];

  if (!benefit) {
    await polar("POST", "/v1/benefits/", { type: "downloadables", description: DESCRIPTION, metadata: { app: "turrrbo" }, properties: { files: ids, archived: {} } });
    return report(`TURRRBO ${version} is on Polar, as a new benefit called "${DESCRIPTION}". Attach it to the TURRRBO product once (docs/BUILDING.md). After that, releases update it by themselves.`);
  }

  // Switch off old installers only. Anything else in the benefit stays as it is.
  const existing = benefit.properties.files;
  const names = new Map();
  for (let i = 0; i < existing.length; i += 50) {
    const query = existing.slice(i, i + 50).map((id) => `ids=${id}`).join("&");
    for (const file of await all(`/v1/files/?${query}`)) names.set(file.id, file.name);
  }
  const archived = { ...benefit.properties.archived };
  for (const id of existing) if (OUR_FILE.test(names.get(id) || "")) archived[id] = true;
  await polar("PATCH", `/v1/benefits/${benefit.id}`, { type: "downloadables", properties: { files: [...ids, ...existing], archived } });

  const after = (await polar("GET", `/v1/benefits/${benefit.id}`)).properties;
  if (!ids.every((id) => after.files.includes(id) && !after.archived[id])) throw new Stop("Polar took the files but isn't offering them. Look at the benefit in Polar.");
  report(`TURRRBO ${version} is live on Polar. Everyone who already has TURRRBO gets it too.`);
}

main().catch((error) => {
  console.error(error instanceof Stop ? `\nNot sent to Polar. ${error.message}\n` : error);
  process.exitCode = 1;
});
