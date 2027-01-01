/* src/components/ParameterControls.tsx — everything that changes the image, in three tabs. */
import { CSSProperties, useEffect, useState } from "react";
import { StyleGANParams, useGeneratorStore } from "../store/generatorStore";
import { Pills, Slider, eyeFor } from "./Art";
import mouth from "../assets/gui/mouth.png";
import nose from "../assets/gui/nose.png";
import wrong from "../assets/gui/wrong.png";
import wolf from "../assets/gui/wolf.jpg";
import bendNone from "../assets/gui/bend-none.jpg";
import bendInvert from "../assets/gui/bend-invert.jpg";
import bendRotate from "../assets/gui/bend-rotate.jpg";
import bendMirror from "../assets/gui/bend-mirror.jpg";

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
    shape: params.mix_seed !== null || params.coarse_psi !== null || params.fine_psi !== null || params.layer_weights !== null,
    break: params.bend_mode !== "none" || params.noise_gain !== 1 || params.noise_strength !== 1 || params.noise_mode !== "const",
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
        <span><strong>Hallucinate</strong>Randomizes everything but the head and your words.</span>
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
        <label className="group__name" htmlFor="route">Style route</label>
        <select id="route" className="select" value={selectedRouteId} onChange={(e) => selectRoute(e.target.value)}>
          {styleRoutes.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        {route && route.id !== "none" && <p className="note">{route.description}</p>}
      </div>
    </>
  );
}

function Shape() {
  const { params, setParam, flipPsi, layerCount } = useGeneratorStore();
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
        <h3 className="group__name">How wrong</h3>
        <Slider label="Truncation ψ" value={psi} min={-2.5} max={2.5} step={0.01} from={0}
          ends={["opposite", "average", "extreme"]} onChange={(v) => setParam("truncation_psi", v)} />
        <button type="button" className="pill" onClick={flipPsi}>Flip to the opposite image</button>
      </div>

      <div className="group">
        <h3 className="group__name">Wrong in two places</h3>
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
        <label className="group__name" htmlFor="mix">Add someone else</label>
        <div className="mixrow">
          <input id="mix" className="number" type="number" min={0} placeholder="none" value={params.mix_seed ?? ""}
            onChange={(e) => setParam("mix_seed", e.target.value === "" ? null : Math.max(0, parseInt(e.target.value, 10) || 0))} />
          <button type="button" className="pill" onClick={() => setParam("mix_seed", Math.floor(Math.random() * 2 ** 31))}>Random</button>
          {params.mix_seed !== null && <button type="button" className="pill" onClick={() => setParam("mix_seed", null)}>Remove</button>}
        </div>
        {params.mix_seed !== null && (
          <>
            <p className="note">What it takes from the second seed:</p>
            <Pills label="Mix layers" options={mixes.map(([name, l]) => [l.join(), name])} value={mixing}
              onChange={(v) => setParam("mix_layers", v.split(",").map(Number))} />
          </>
        )}
      </div>

      <div className="group">
        <h3 className="group__name">Layers</h3>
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
    </>
  );
}

// The same made-up person, put through each real bend.
const BENDS: [StyleGANParams["bend_mode"], string, string][] = [
  ["none", "Off", bendNone], ["invert", "Invert", bendInvert], ["rotate", "Rotate", bendRotate], ["mirror", "Mirror", bendMirror],
];

function Break() {
  const { params, setParam, models, selectedModelId } = useGeneratorStore();
  const resolution = models.find((m) => m.id === selectedModelId)?.resolution ?? 1024;
  const layers = [8, 16, 32, 64, 128, 256, 512].filter((r) => r < resolution);
  const where = Math.max(0, layers.indexOf(Math.min(params.bend_layer, layers[layers.length - 1])));
  const bending = params.bend_mode !== "none";

  return (
    <>
      <div className="group">
        <h3 className="group__name">Hurt it</h3>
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
          </>
        ) : <p className="note">Damages the image halfway through drawing, then lets the network finish it.</p>}
      </div>

      <div className="group">
        <h3 className="group__name">Texture</h3>
        <Pills label="Noise mode" options={[["const", "Steady"], ["random", "Random"], ["none", "None"]]}
          value={params.noise_mode} onChange={(v) => setParam("noise_mode", v as StyleGANParams["noise_mode"])} />
        <Slider label="Growth" value={params.noise_gain} min={0} max={10} step={0.1} show={params.noise_gain.toFixed(1)}
          disabled={params.noise_mode === "none"} ends={["smooth", "crusty"]} onChange={(v) => setParam("noise_gain", v)} />
      </div>

      <div className="group">
        <h3 className="group__name">Overcook</h3>
        <Slider label="Contrast" value={params.noise_strength} min={0} max={3} step={0.05}
          ends={["gray", "blown out"]} onChange={(v) => setParam("noise_strength", v)} />
      </div>
    </>
  );
}
