/* src/components/ParameterControls.tsx — everything that changes the image, in three tabs. */
import { CSSProperties, useEffect, useState } from "react";
import { BendMode, StyleGANParams, useGeneratorStore } from "../store/generatorStore";
import { Heading, Pills, Slider, eyeFor } from "./Art";
import { pictureOf } from "./ModelCatalog";
import mouth from "../assets/gui/mouth.png";
import nose from "../assets/gui/nose.png";
import wrong from "../assets/gui/wrong.png";
import wolf from "../assets/gui/wolf.jpg";
import bendNone from "../assets/gui/bend-none.jpg";
import bendInvert from "../assets/gui/bend-invert.jpg";
import bendRotate from "../assets/gui/bend-rotate.jpg";
import bendMirror from "../assets/gui/bend-mirror.jpg";
import bendStretch from "../assets/gui/bend-stretch.jpg";
import bendShift from "../assets/gui/bend-shift.jpg";
import bendSmear from "../assets/gui/bend-smear.jpg";

const TABS = [["words", "Words", mouth], ["shape", "Shape", nose], ["break", "Break", wrong]] as const;
type Tab = (typeof TABS)[number][0];

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

export function ParameterControls() {
  const { randomizeAll, loadStyleRoutes, loadTemplates, backendStatus, textPrompt, params } = useGeneratorStore();
  const [tab, setTab] = useState<Tab>("words");

  useEffect(() => {
    if (backendStatus?.healthy) {
      loadStyleRoutes();
      loadTemplates();
    }
  }, [backendStatus?.healthy]);

  // A dot on a tab means something in it is changing the image.
  const busy: Record<Tab, boolean> = {
    words: textPrompt.trim().length > 0,
    shape: params.canvas !== "square" || params.mutate > 0 || params.drift.length > 0 || params.mix_seed !== null || params.coarse_psi !== null || params.fine_psi !== null || params.layer_weights !== null,
    break: params.bend_mode !== "none" || params.graft_model !== null || params.noise_gain !== 1 || params.noise_strength !== 1 || params.noise_mode !== "const",
  };

  return (
    <section className="fill" aria-label="Controls">
      <div className="tabs" role="tablist">
        {TABS.map(([id, name, part]) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="controls"
            className="tab" onClick={() => setTab(id)}>
            <img src={part} alt="" />{name}{busy[id] && <i className="tab__dot" title="In use" />}
          </button>
        ))}
      </div>
      <div className="scroll" id="controls" role="tabpanel" aria-labelledby={`tab-${tab}`} key={tab}>
        {tab === "words" && <Words />}
        {tab === "shape" && <Shape />}
        {tab === "break" && <Break />}
      </div>
      <button type="button" className="panic__button" onClick={randomizeAll}>
        <img src={wolf} alt="" />
        <span><strong>Hallucinate</strong>Randomizes everything you haven't locked.</span>
      </button>
    </section>
  );
}

function Words() {
  const {
    textPrompt, setTextPrompt, clipSteps, setClipSteps, clipLr, setClipLr,
    styleRoutes, selectedRouteId, selectRoute, templates, applyTemplate,
  } = useGeneratorStore();
  const route = styleRoutes.find((r) => r.id === selectedRouteId);
  return (
    <>
      <div className="group">
        <label className="group__name" htmlFor="prompt">Say something to it</label>
        <textarea id="prompt" className="prompt" rows={3} value={textPrompt}
          placeholder="melting wax, neon decay, oil spill" onChange={(e) => setTextPrompt(e.target.value)} />
        {textPrompt.trim() ? (
          <>
            <Slider label="Strength" value={clipLr} min={0.005} max={0.2} step={0.005} show={clipLr.toFixed(3)} onChange={setClipLr} />
            <Slider label="Steps" value={clipSteps} min={10} max={300} step={10} show={String(clipSteps)} onChange={setClipSteps} />
            <p className="note">Slower than a normal image. More steps take longer.</p>
          </>
        ) : <p className="note">Leave it empty to skip. Colors, materials and textures work best.</p>}
      </div>

      <div className="group">
        <h3 className="group__name">Start from a template</h3>
        <div className="stickers">
          {templates.map((t) => (
            <button key={t.id} type="button" className="template-btn" title={t.description} onClick={() => applyTemplate(t)}>{t.name}</button>
          ))}
        </div>
      </div>

      <div className="group">
        <Heading lock="route" name="style route" htmlFor="route">Style route</Heading>
        <select id="route" className="select" value={selectedRouteId} onChange={(e) => selectRoute(e.target.value)}>
          {styleRoutes.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        {route && route.id !== "none" && <p className="note">{route.description}</p>}
      </div>
    </>
  );
}

function Shape() {
  const { params, setParam, flipPsi, layerCount, adoptCousin, lastResult } = useGeneratorStore();
  const canAdopt = lastResult?.ok && (lastResult.effective_params?.mutate ?? 0) > 0;
  const psi = params.truncation_psi;
  const coarse = range(0, Math.min(4, layerCount));
  const mixes: [string, number[]][] = [
    ["Layout", coarse], ["Features", range(4, Math.min(8, layerCount))],
    ["Texture", range(8, layerCount)], ["All", range(0, layerCount)],
  ];
  // No choice means layout: that is what the backend does.
  const mixing = (params.mix_layers ?? coarse).filter((l) => l < layerCount).join();
  const weights = range(0, layerCount).map((i) => params.layer_weights?.[i] ?? 1);

  return (
    <>
      <div className="group">
        <Heading lock="psi" name="how wrong">How wrong</Heading>
        <Slider label="Truncation ψ" value={psi} min={-2.5} max={2.5} step={0.01} from={0}
          ends={["opposite", "average", "extreme"]} onChange={(v) => setParam("truncation_psi", v)} />
        <button type="button" className="pill" onClick={flipPsi}>Flip to the opposite image</button>
      </div>

      <div className="group">
        <Heading lock="split" name="wrong in two places">Wrong in two places</Heading>
        <Slider label="Layout ψ" value={params.coarse_psi ?? psi} min={-2.5} max={2.5} step={0.01} from={0}
          onChange={(v) => setParam("coarse_psi", v)} />
        <Slider label="Texture ψ" value={params.fine_psi ?? psi} min={-2.5} max={2.5} step={0.01} from={0}
          onChange={(v) => setParam("fine_psi", v)} />
        {(params.coarse_psi !== null || params.fine_psi !== null) && (
          <button type="button" className="pill" onClick={() => { setParam("coarse_psi", null); setParam("fine_psi", null); }}>
            Follow the main ψ again
          </button>
        )}
      </div>

      <div className="group">
        <h3 className="group__name">Make cousins</h3>
        <Slider label="Mutate" value={params.mutate} min={0} max={1} step={0.01} show={`${Math.round(params.mutate * 100)}%`}
          ends={["twin", "stranger"]} onChange={(v) => setParam("mutate", v)} />
        {params.mutate > 0
          ? <p className="note">The seed stays. Every image drifts a different way, so try ×9. Keep pressing for more.</p>
          : <p className="note">Found a good one? Turn this up to see its relatives.</p>}
        {canAdopt && <button type="button" className="pill" onClick={adoptCousin}>Make this cousin the parent</button>}
        {params.drift.length > 0 && (
          <div className="mixrow">
            <p className="note">{params.drift.length} {params.drift.length === 1 ? "generation" : "generations"} from seed {params.seed}.</p>
            <button type="button" className="pill" onClick={() => setParam("drift", [])}>Back to the seed</button>
          </div>
        )}
      </div>

      <div className="group">
        <Heading lock="mix" name="the second seed" htmlFor="mix">Add someone else</Heading>
        <div className="mixrow">
          <input id="mix" className="number" type="number" min={0} placeholder="none" value={params.mix_seed ?? ""}
            onChange={(e) => setParam("mix_seed", e.target.value === "" ? null : Math.max(0, parseInt(e.target.value, 10) || 0))} />
          <button type="button" className="pill" onClick={() => setParam("mix_seed", Math.floor(Math.random() * 2 ** 31))}>Random</button>
          {params.mix_seed !== null && <button type="button" className="pill" onClick={() => setParam("mix_seed", null)}>Remove</button>}
        </div>
        {params.mix_seed !== null && (
          <>
            <Slider label="How much of them" value={params.mix_amount} min={0} max={1} step={0.01} show={`${Math.round(params.mix_amount * 100)}%`}
              onChange={(v) => setParam("mix_amount", v)} />
            <p className="note">What it takes from the second seed:</p>
            <Pills label="Mix layers" options={mixes.map(([name, l]) => [l.join(), name])} value={mixing}
              onChange={(v) => setParam("mix_layers", v.split(",").map(Number))} />
          </>
        )}
      </div>

      <div className="group">
        <Heading lock="layers" name="layers">Layers</Heading>
        <div className="desk">
          {weights.map((w, i) => (
            <label key={i} className="fader" title={`Layer ${i}: ${w.toFixed(2)}`}>
              <span className="fader__slot">
                <input type="range" aria-label={`Layer ${i}`} min={-2} max={3} step={0.05} value={w} style={{ "--eye": eyeFor(`layer ${i * 3}`) } as CSSProperties}
                  onChange={(e) => setParam("layer_weights", weights.map((old, j) => (j === i ? parseFloat(e.target.value) : old)))} />
              </span>
              <span>{i}</span>
            </label>
          ))}
        </div>
        <div className="slider__ends"><span>layout</span><span>texture</span></div>
        {params.layer_weights
          ? <button type="button" className="pill" onClick={() => setParam("layer_weights", null)}>Reset layers</button>
          : <p className="note">Up exaggerates a layer, down reverses it.</p>}
      </div>

      <div className="group">
        <h3 className="group__name">Canvas</h3>
        <Pills label="Canvas" options={[["square", "Square"], ["wide", "Wide"], ["panorama", "Panorama"], ["tall", "Tall"]]}
          value={params.canvas} onChange={(v) => setParam("canvas", v)} />
        {params.canvas !== "square" && (
          <>
            <p className="note">What goes in the extra space:</p>
            <Pills label="Extra space" options={[["grow", "Grow"], ["repeat", "Repeat"], ["pull", "Pull"]]}
              value={params.canvas_fill} onChange={(v) => setParam("canvas_fill", v)} />
            <p className="note">{FILL[params.canvas_fill]} Bigger images take longer.</p>
          </>
        )}
      </div>
    </>
  );
}

const FILL = {
  grow: "New things grow there that weren't in the square.",
  repeat: "The same thing again, fused at the seam.",
  pull: "One subject, dragged out to fit.",
};

// The same made-up person, put through each real bend.
const BENDS: [BendMode, string, string][] = [
  ["none", "Off", bendNone], ["invert", "Invert", bendInvert], ["rotate", "Rotate", bendRotate], ["mirror", "Mirror", bendMirror],
  ["stretch", "Stretch", bendStretch], ["shift", "Shift", bendShift], ["smear", "Smear", bendSmear],
];

function Break() {
  const { params, setParam, models, selectedModelId } = useGeneratorStore();
  const resolution = models.find((m) => m.id === selectedModelId)?.resolution ?? 1024;
  const layers = [8, 16, 32, 64, 128, 256, 512].filter((r) => r < resolution);
  const at = (layer: number) => Math.max(0, layers.indexOf(Math.min(layer, layers[layers.length - 1])));
  const where = at(params.bend_layer);
  const others = models.filter((m) => m.state === "ready" && m.id !== selectedModelId);
  const graft = others.find((m) => m.id === params.graft_model);
  const cuts = [8, 16, 32, 64, 128, 256].filter((r) => r < (graft?.resolution ?? 1024));
  const bending = params.bend_mode !== "none";

  return (
    <>
      <div className="group">
        <Heading lock="bend" name="bends">Hurt it</Heading>
        <div className="bends" role="group" aria-label="Bend">
          {BENDS.map(([mode, name, picture]) => (
            <button key={mode} type="button" className="bend" aria-pressed={params.bend_mode === mode}
              onClick={() => setParam("bend_mode", mode)}><img src={picture} alt="" />{name}</button>
          ))}
        </div>
        {bending ? (
          <>
            <Slider label="Where" value={where} min={0} max={layers.length - 1} step={1} show={`${layers[where]}`}
              ends={["layout", "texture"]} onChange={(v) => setParam("bend_layer", layers[v])} />
            <Slider label="How much" value={params.bend_amount} min={0.02} max={1} step={0.01}
              show={`${Math.round(params.bend_amount * 100)}%`} onChange={(v) => setParam("bend_amount", v)} />
            <p className="note">Hurt it a second time:</p>
            <Pills label="Second bend" options={BENDS.map(([mode, name]) => [mode, name])} value={params.bend2_mode}
              onChange={(v) => setParam("bend2_mode", v)} />
            {params.bend2_mode !== "none" && (
              <>
                <Slider label="Where, second time" value={at(params.bend2_layer)} min={0} max={layers.length - 1} step={1}
                  show={`${layers[at(params.bend2_layer)]}`} ends={["layout", "texture"]} onChange={(v) => setParam("bend2_layer", layers[v])} />
                <Slider label="How much, second time" value={params.bend2_amount} min={0.02} max={1} step={0.01}
                  show={`${Math.round(params.bend2_amount * 100)}%`} onChange={(v) => setParam("bend2_amount", v)} />
              </>
            )}
          </>
        ) : <p className="note">Damages the image halfway through drawing, then lets the network finish it.</p>}
      </div>

      <div className="group">
        <Heading lock="graft" name="the graft">Graft a head</Heading>
        {others.length > 0 ? (
          <div className="grafts" role="group" aria-label="Graft">
            <button type="button" className="graft" aria-pressed={!graft} onClick={() => setParam("graft_model", null)}><b>None</b></button>
            {others.map((m) => (
              <button key={m.id} type="button" className="graft" aria-pressed={graft?.id === m.id} title={m.name} aria-label={m.name}
                onClick={() => setParam("graft_model", m.id)}>
                {pictureOf(m.id) ? <img src={pictureOf(m.id)} alt="" /> : <b>?</b>}
              </button>
            ))}
          </div>
        ) : <p className="note">Download a second head to sew two together.</p>}
        {graft ? (
          <>
            <Slider label={`${graft.name} takes over at`} value={Math.max(0, cuts.indexOf(Math.min(params.graft_layer, cuts[cuts.length - 1])))}
              min={0} max={cuts.length - 1} step={1} show={`${Math.min(params.graft_layer, cuts[cuts.length - 1])}`}
              ends={["early", "late"]} onChange={(v) => setParam("graft_layer", cuts[v])} />
            <p className="note">This head draws the shapes and {graft.name} finishes them. The image comes out at {graft.resolution}px.</p>
          </>
        ) : others.length > 0 && <p className="note">One head starts the picture, another one finishes it.</p>}
      </div>

      <div className="group">
        <Heading lock="grain" name="texture">Texture</Heading>
        <Pills label="Noise mode" options={[["const", "Steady"], ["random", "Random"], ["none", "None"]]}
          value={params.noise_mode} onChange={(v) => setParam("noise_mode", v as StyleGANParams["noise_mode"])} />
        <Slider label="Growth" value={params.noise_gain} min={0} max={10} step={0.1} show={params.noise_gain.toFixed(1)}
          disabled={params.noise_mode === "none"} ends={["smooth", "crusty"]} onChange={(v) => setParam("noise_gain", v)} />
      </div>

      <div className="group">
        <Heading lock="contrast" name="contrast">Overcook</Heading>
        <Slider label="Contrast" value={params.noise_strength} min={0} max={3} step={0.05}
          ends={["gray", "blown out"]} onChange={(v) => setParam("noise_strength", v)} />
      </div>
    </>
  );
}
