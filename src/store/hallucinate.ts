/* src/store/hallucinate.ts — the dice behind the Hallucinate button.
   Every control in Words, Shape and Break can come up, over its full range. Turning
   all of them up at once only makes mud, so each press rolls the seed, ψ, grain and
   every single layer, adds one to three other kinds of damage, and resets the rest.
   Extreme values come up, but less often. Anything locked stays as it is. */
import type { BendMode, StyleGANParams, StyleRoute } from "./generatorStore";

/** What can be locked, and the settings each lock protects. */
const LOCKS = {
  seed: ["seed", "drift", "mutate", "mutate_seed"],
  psi: ["truncation_psi"],
  split: ["coarse_psi", "fine_psi"],
  mix: ["mix_seed", "mix_layers", "mix_amount"],
  layers: ["layer_weights"],
  bend: ["bend_mode", "bend_layer", "bend_amount", "bend2_mode", "bend2_layer", "bend2_amount"],
  graft: ["graft_model", "graft_layer"],
  grain: ["noise_mode", "noise_gain"],
  contrast: ["noise_strength"],
  route: [],
} as const satisfies Record<string, readonly (keyof StyleGANParams)[]>;
export type LockId = keyof typeof LOCKS;

const between = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const chance = (p: number) => Math.random() < p;
/** Land on a value the slider can show. */
const snap = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(3));
const seed = () => Math.floor(Math.random() * 2 ** 31);
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** Mostly the believable-to-strained part, sometimes the opposite side, rarely the edge. */
function psi() {
  const size = chance(0.08) ? between(1.6, 2.5) : between(0.3, 1.5);
  return snap(chance(0.2) ? -size : size, 0.01);
}

/** Every layer moves on every press, each by its own amount, anywhere on its slider.
    `wild` is how much of the slider this press uses: from clearly uneven to all of it. */
function layerWeights(count: number) {
  const wild = between(0.5, 1);
  return range(0, count).map(() => {
    // Up to 2 above normal or 3 below it, and never so close to 1 that it looks untouched.
    const up = chance(0.5);
    return snap(up ? 1 + between(0.25, 2 * wild) : 1 - between(0.25, 3 * wild), 0.05);
  });
}

/** Pick `n` different things from a list. */
function some<T>(list: readonly T[], n: number) {
  const left = [...list];
  return range(0, n).map(() => left.splice(Math.floor(Math.random() * left.length), 1)[0]);
}

const DAMAGE = ["mix", "split", "bend", "growth", "contrast", "route"] as const;
const BENDS: BendMode[] = ["invert", "rotate", "mirror", "stretch", "shift", "smear"];

/** `others` are the downloaded heads that could be grafted on. */
export function hallucinate(layerCount: number, resolution: number, routes: StyleRoute[], others: string[]) {
  const hit = new Set<string>(some(others.length ? [...DAMAGE, "graft"] : DAMAGE, pick([1, 2, 2, 3])));
  const bend = () => ({
    mode: pick(BENDS),
    layer: pick([8, 16, 32, 64, 128, 256, 512].filter((r) => r < resolution)),
    amount: snap(chance(0.3) ? 1 : between(0.05, 0.95), 0.01),
  });
  const params: StyleGANParams = {
    seed: seed(), truncation_psi: psi(), noise_mode: pick(["const", "const", "const", "random", "random", "random", "none"] as const),
    mix_seed: null, mix_layers: null, layer_weights: layerWeights(layerCount), noise_strength: 1,
    coarse_psi: null, fine_psi: null, bend_mode: "none", bend_layer: 32, bend_amount: 0.35, noise_gain: 1,
    bend2_mode: "none", bend2_layer: 64, bend2_amount: 0.35, mix_amount: 1,
    mutate: 0, mutate_seed: seed() >> 1, drift: [], graft_model: null, graft_layer: 64,
    canvas: "square", canvas_fill: "grow",
  };
  let route = "none";

  if (hit.has("mix")) {
    params.mix_seed = seed();
    // The same four choices as the buttons: layout, features, texture, all.
    params.mix_layers = pick([
      range(0, 4), range(0, 4), range(4, 8), range(4, 8), range(8, layerCount), range(8, layerCount), range(0, layerCount), range(0, layerCount)]);
    if (chance(0.6)) params.mix_amount = snap(between(0.2, 0.9), 0.01);
  }
  if (hit.has("split")) {
    const which = pick(["layout", "texture", "both"]);
    if (which !== "texture") params.coarse_psi = psi();
    if (which !== "layout") params.fine_psi = psi();
  }
  if (hit.has("bend")) {
    const [a, b] = [bend(), bend()];
    Object.assign(params, { bend_mode: a.mode, bend_layer: a.layer, bend_amount: a.amount });
    if (chance(0.35)) Object.assign(params, { bend2_mode: b.mode, bend2_layer: b.layer, bend2_amount: b.amount });
  }
  if (hit.has("graft")) {
    params.graft_model = pick(others);
    params.graft_layer = pick([16, 32, 32, 64, 64, 128]);
  }
  if (hit.has("growth")) {
    if (params.noise_mode === "none") params.noise_mode = pick(["const", "random"] as const);
    params.noise_gain = snap(chance(0.15) ? between(0, 0.9) : 1 + 9 * Math.random() ** 2.6, 0.1);
  }
  if (hit.has("contrast")) params.noise_strength = snap(chance(0.12) ? between(0.3, 0.8) : between(1.2, chance(0.15) ? 3 : 2), 0.05);
  if (hit.has("route")) {
    // A transplant only does something when there is a second seed to take from.
    const usable = routes.filter((r) => r.id !== "none" && (r.mix_layer_preset === null || params.mix_seed !== null));
    if (usable.length) route = pick(usable).id;
  }
  return {
    params, selectedRouteId: route,
    // Only used when there are words. Steps stop at 150, so one press never takes minutes more than it has to.
    clipLr: snap(between(0.015, 0.12), 0.005), clipSteps: snap(between(40, 150), 10),
  };
}

type Rolled = ReturnType<typeof hallucinate>;

/** Put back everything that is locked. The canvas is never rolled, so it always stays. */
export function keepLocked(now: { params: StyleGANParams; selectedRouteId: string; locks: LockId[] }, rolled: Rolled): Rolled {
  const params: StyleGANParams = { ...rolled.params, canvas: now.params.canvas, canvas_fill: now.params.canvas_fill };
  for (const id of now.locks)
    for (const key of LOCKS[id]) Object.assign(params, { [key]: now.params[key] });
  return { ...rolled, params, selectedRouteId: now.locks.includes("route") ? now.selectedRouteId : rolled.selectedRouteId };
}
