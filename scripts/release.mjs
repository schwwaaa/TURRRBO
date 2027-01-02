// Makes a new version. Use: npm run release 0.2.0
// It writes the version everywhere, commits, tags and pushes. GitHub does the rest
// (.github/workflows/build.yml): builds, tests, and sends the installers to Polar.
// `node scripts/release.mjs --check v0.2.0` only checks that every file says 0.2.0.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Every place the version is written. The version is always the second group.
const PLACES = [
  ["package.json", /^(\s*"version": ")([^"]+)(")/m],
  ["package-lock.json", /^(\s*"version": ")([^"]+)(")/m],
  ["package-lock.json", /("packages": \{\s*"": \{\s*"name": "turrrbo",\s*"version": ")([^"]+)(")/],
  ["src-tauri/tauri.conf.json", /^(\s*"version": ")([^"]+)(")/m],
  ["src-tauri/Cargo.toml", /^(version = ")([^"]+)(")/m],
  ["src-tauri/Cargo.lock", /(name = "turrrbo"\r?\nversion = ")([^"]+)(")/],
];

function stop(message) {
  console.error(`\nStopped, nothing was released. ${message}\n`);
  process.exit(1);
}

function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["inherit", "pipe", "pipe"] }).trim();
}

function versionIn([file, pattern]) {
  const found = readFileSync(join(root, file), "utf8").match(pattern);
  if (!found) stop(`I can't find the version in ${file}.`);
  return found[2];
}

if (process.argv[2] === "--check") {
  const wanted = (process.argv[3] || "").replace(/^v/, "");
  for (const place of PLACES) {
    if (versionIn(place) !== wanted) stop(`${place[0]} says ${versionIn(place)}, but the tag says ${wanted}. Use "npm run release", not a tag made by hand.`);
  }
  console.log(`Every file says ${wanted}.`);
  process.exit(0);
}

const version = process.argv[2] || "";
const now = versionIn(PLACES[0]);
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  stop(`Give the new version as three numbers, like this: npm run release 0.2.0\nThe version is ${now} now.`);
}
const number = (v) => v.split(".").map(Number);
const order = number(version).map((n, i) => n - number(now)[i]).find((n) => n !== 0) ?? 0;
if (order < 0) stop(`${version} is older than the current version, ${now}.`);

if (git("branch", "--show-current") !== "main") stop("You're not on the main branch. Run: git checkout main");
const changed = git("status", "--porcelain", "--untracked-files=no");
if (changed) stop(`These files have changes that aren't committed:\n${changed}`);

console.log("Checking GitHub...");
try {
  git("fetch", "origin", "main", "--tags");
} catch (error) {
  stop(`Git couldn't reach GitHub:\n${error.stderr || error.message}`);
}
if (git("tag", "--list", `v${version}`)) stop(`Version ${version} already exists. Use a higher number.`);
if (git("rev-list", "--count", "HEAD..origin/main") !== "0") stop("GitHub has newer code than this folder. Run: git pull");

for (const [file, pattern] of PLACES) {
  const path = join(root, file);
  const text = readFileSync(path, "utf8");
  writeFileSync(path, text.replace(pattern, (_, before, old, after) => before + version + after));
}
if (git("status", "--porcelain", "--untracked-files=no")) {
  git("commit", "--all", "--message", `Version ${version}`);
}
git("tag", `v${version}`);
try {
  git("push", "--atomic", "origin", "main", `v${version}`);
} catch (error) {
  git("tag", "--delete", `v${version}`);
  stop(`Git couldn't push to GitHub:\n${error.stderr || error.message}\nFix that, then run the same command again.`);
}
console.log(`
Version ${version} is on its way.
GitHub is now building it for Mac and Windows, testing it, and sending it to Polar.
Watch it here: https://github.com/schwwaaa/TURRRBO/actions
`);
