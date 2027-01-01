/* src/store/hallucinate.ts — the dice behind the Hallucinate button.
   Every control in Words, Shape and Break can come up, over its full range. Turning
   all of them up at once only makes mud, so each press picks two to four kinds of
   damage and puts the rest back to normal. Extreme values come up, but less often. */
import type { StyleGANParams, StyleRoute } from "./generatorStore";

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

/** Either shove a few layers hard, or make every layer a little wrong. */
function layerWeights(count: number) {
  if (chance(0.35)) return range(0, count).map(() => snap(between(0.2, 1.9), 0.05));
  const weights = range(0, count).map(() => 1);
  for (let i = Math.ceil(between(0, 5)); i > 0; i--)
    weights[pick(range(0, count))] = snap(chance(0.6) ? between(1.6, 3) : between(-2, 0.3), 0.05);
  return weights;
}

/** Pick `n` different things from a list. */
function some<T>(list: readonly T[], n: number) {
  const left = [...list];
  return range(0, n).map(() => left.splice(Math.floor(Math.random() * left.length), 1)[0]);
}

const DAMAGE = ["layers", "mix", "split", "bend", "growth", "contrast", "route"] as const;

export function hallucinate(layerCount: number, resolution: number, routes: StyleRoute[]) {
  const hit = new Set<string>(some(DAMAGE, pick([2, 3, 3, 4])));
  const params: StyleGANParams = {
    seed: seed(), truncation_psi: psi(), noise_mode: pick(["const", "random", "none"] as const),
    mix_seed: null, mix_layers: null, layer_weights: null, noise_strength: 1,
    coarse_psi: null, fine_psi: null, bend_mode: "none", bend_layer: 32, bend_amount: 0.35, noise_gain: 1,
  };
  let route = "none";

  if (hit.has("layers")) params.layer_weights = layerWeights(layerCount);
  if (hit.has("mix")) {
    params.mix_seed = seed();
    // The same four choices as the buttons: layout, features, texture, all.
    params.mix_layers = pick([
      range(0, 4), range(0, 4), range(4, 8), range(4, 8), range(8, layerCount), range(8, layerCount), range(0, layerCount)]);
  }
  if (hit.has("split")) {
    const which = pick(["layout", "texture", "both"]);
    if (which !== "texture") params.coarse_psi = psi();
    if (which !== "layout") params.fine_psi = psi();
  }
  if (hit.has("bend")) {
    params.bend_mode = pick(["invert", "rotate", "mirror"] as const);
    params.bend_layer = pick([8, 16, 32, 64, 128, 256, 512].filter((r) => r < resolution));
    params.bend_amount = snap(chance(0.3) ? 1 : between(0.05, 0.95), 0.01);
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
