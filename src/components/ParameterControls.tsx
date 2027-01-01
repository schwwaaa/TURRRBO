/* src/components/ParameterControls.tsx */
import { useEffect } from "react";
import { useGeneratorStore } from "../store/generatorStore";

export function ParameterControls() {
  const {
    params, setParam, randomizeSeed, randomizeAll,
    generate, generating, selectedModelId,
    styleRoutes, selectedRouteId, loadStyleRoutes, selectRoute,
    templates, loadTemplates, applyTemplate,
    textPrompt, setTextPrompt, clipSteps, setClipSteps, clipLr, setClipLr,
    layerCount, backendStatus, models,
    batchSize, setBatchSize, batchDone, stopping, stopBatch, flipPsi,
  } = useGeneratorStore();

  const canGenerate = !!selectedModelId && !generating;

  useEffect(() => {
    if (backendStatus?.healthy) {
      loadStyleRoutes();
      loadTemplates();
    }
  }, [backendStatus?.healthy]);

  const activeRoute = styleRoutes.find((r) => r.id === selectedRouteId);
  const resolution = models.find((m) => m.id === selectedModelId)?.resolution ?? 1024;
  const bendLayers = [8, 16, 32, 64, 128, 256, 512].filter((r) => r < resolution);
  const bendIndex = Math.max(0, bendLayers.findIndex((r) => r >= Math.min(params.bend_layer, bendLayers[bendLayers.length - 1])));
  const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
  const mixGroups: [string, number[]][] = [
    ["coarse", range(0, 4)], ["mid", range(4, 8)],
    ["fine", range(8, layerCount)], ["all", range(0, layerCount)],
  ];
  // No choice means coarse: that is what the backend does.
  const mixLayers = (params.mix_layers ?? range(0, 4)).filter((l) => l < layerCount);
  const weights = range(0, layerCount).map((i) => params.layer_weights?.[i] ?? 1);
  const isClipMode = textPrompt.trim().length > 0;

  return (
    <div className="param-controls">
      <div className="rail-header">Controls</div>

      {/* ── Text Prompt ── */}
      <div className="control-group">
        <label className="control-label">
          Text Prompt
          <span className={"control-hint " + (isClipMode ? "hint--active" : "")}>
            {isClipMode ? "CLIP-guided" : "optional"}
          </span>
        </label>
        <textarea
          className={"prompt-input " + (isClipMode ? "prompt-input--active" : "")}
          placeholder="e.g. melting wax face, neon decay, oil spill portrait…"
          value={textPrompt}
          onChange={(e) => setTextPrompt(e.target.value)}
          rows={3}
        />
        {isClipMode && (
          <div className="clip-options">
            <div className="clip-row">
              <span className="clip-label">Steps</span>
              <input type="range" min={10} max={300} step={10}
                value={clipSteps} onChange={(e) => setClipSteps(parseInt(e.target.value))} />
              <span className="slider-value">{clipSteps}</span>
            </div>
            <div className="clip-row">
              <span className="clip-label">Strength</span>
              <input type="range" min={0.001} max={0.2} step={0.001}
                value={clipLr} onChange={(e) => setClipLr(parseFloat(e.target.value))} />
              <span className="slider-value">{clipLr.toFixed(3)}</span>
            </div>
            <p className="control-note clip-note">
              Pushes the current image toward your words. Colors, textures and materials
              work best. Each model can only draw what it was trained on.
              Slower than a normal image.
            </p>
          </div>
        )}
      </div>

      {/* ── Style Route ── */}
      <div className="control-group">
        <label className="control-label">
          Style Route
          <span className="control-hint">Artistic intent</span>
        </label>
        <select className="route-select" value={selectedRouteId}
          onChange={(e) => selectRoute(e.target.value)}>
          {styleRoutes.map((r) => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>
        {activeRoute && activeRoute.id !== "none" && (
          <p className="control-note">{activeRoute.description}</p>
        )}
        {activeRoute && activeRoute.psi_offset !== 0 && (
          <p className="control-note route-effect">
            ψ {activeRoute.psi_offset > 0 ? "+" : ""}{activeRoute.psi_offset.toFixed(2)} at generation
            {activeRoute.noise_mode_override ? " · noise → " + activeRoute.noise_mode_override : ""}
          </p>
        )}
      </div>

      {/* ── Templates ── */}
      {templates.length > 0 && (
        <div className="control-group">
          <label className="control-label">
            Templates
            <span className="control-hint">Starting points</span>
          </label>
          <div className="template-grid">
            {templates.map((t) => (
              <button key={t.id} className="template-btn" onClick={() => applyTemplate(t)}
                title={t.description}>
                {t.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Seed ── */}
      <div className="control-group">
        <label className="control-label">
          Seed
          <span className="control-hint">Identity</span>
        </label>
        <div className="seed-row">
          <input type="number" className="seed-input" value={params.seed} min={0} max={2147483647}
            onChange={(e) => setParam("seed", parseInt(e.target.value, 10) || 0)} />
          <button className="btn-icon" onClick={randomizeSeed} title="Random seed">⟳</button>
        </div>
      </div>

      {/* ── Truncation ψ ── */}
      <div className="control-group">
        <label className="control-label">
          Truncation ψ
          <span className="control-hint">
            {params.truncation_psi < 0 ? "Opposite" : params.truncation_psi < 0.4 ? "Average" : params.truncation_psi > 1.0 ? "Beyond limit" : params.truncation_psi > 0.85 ? "Extreme" : "Balanced"}
          </span>
        </label>
        <div className="slider-row">
          <input type="range" aria-label="Truncation" min={-2.5} max={2.5} step={0.01} value={params.truncation_psi}
            onChange={(e) => setParam("truncation_psi", parseFloat(e.target.value))} />
          <span className="slider-value">{params.truncation_psi.toFixed(2)}</span>
        </div>
        <div className="slider-legend"><span>opposite</span><span>average</span><span>extreme</span></div>
        <button className="btn-clear-small" onClick={flipPsi}>Flip to the opposite image</button>
      </div>

      {/* ── Coarse / Fine PSI split ── */}
      <div className="control-group">
        <label className="control-label">
          Split Truncation
          <span className="control-hint">coarse · fine</span>
        </label>
        <div className="split-psi-row">
          <div className="split-psi-col">
            <span className="split-label">Coarse (0–3)</span>
            <div className="slider-row">
              <input type="range" min={-2.5} max={2.5} step={0.01}
                value={params.coarse_psi ?? params.truncation_psi}
                onChange={(e) => setParam("coarse_psi", parseFloat(e.target.value))} />
              <span className="slider-value">{(params.coarse_psi ?? params.truncation_psi).toFixed(2)}</span>
            </div>
          </div>
          <div className="split-psi-col">
            <span className="split-label">Fine (8+)</span>
            <div className="slider-row">
              <input type="range" min={-2.5} max={2.5} step={0.01}
                value={params.fine_psi ?? params.truncation_psi}
                onChange={(e) => setParam("fine_psi", parseFloat(e.target.value))} />
              <span className="slider-value">{(params.fine_psi ?? params.truncation_psi).toFixed(2)}</span>
            </div>
          </div>
        </div>
        <button className="btn-clear-small"
          onClick={() => { setParam("coarse_psi", null); setParam("fine_psi", null); }}>
          Reset to global ψ
        </button>
      </div>

      {/* ── Noise mode ── */}
      <div className="control-group">
        <label className="control-label">
          Noise Mode
          <span className="control-hint">Surface texture</span>
        </label>
        <div className="btn-group">
          {(["const", "random", "none"] as const).map((mode) => (
            <button key={mode}
              className={"btn-toggle" + (params.noise_mode === mode ? " btn-toggle--active" : "")}
              onClick={() => setParam("noise_mode", mode)}>{mode}</button>
          ))}
        </div>
      </div>

      {/* ── Noise ── */}
      <div className="control-group">
        <label className="control-label">
          Noise
          <span className="control-hint">Surface growth</span>
        </label>
        <div className="slider-row">
          <input type="range" aria-label="Noise" min={0} max={10} step={0.1} value={params.noise_gain}
            disabled={params.noise_mode === "none"}
            onChange={(e) => setParam("noise_gain", parseFloat(e.target.value))} />
          <span className="slider-value">{params.noise_gain.toFixed(1)}</span>
        </div>
        <div className="slider-legend"><span>silent</span><span>flood</span></div>
      </div>

      {/* ── Contrast (sent as noise_strength, its old name) ── */}
      <div className="control-group">
        <label className="control-label">
          Contrast
          <span className="control-hint">Finished image</span>
        </label>
        <div className="slider-row">
          <input type="range" aria-label="Contrast" min={0} max={3} step={0.05} value={params.noise_strength}
            onChange={(e) => setParam("noise_strength", parseFloat(e.target.value))} />
          <span className="slider-value">{params.noise_strength.toFixed(2)}</span>
        </div>
        <div className="slider-legend"><span>gray</span><span>blown out</span></div>
      </div>

      {/* ── Bend ── */}
      <div className="control-group">
        <label className="control-label">
          Bend
          <span className={"control-hint " + (params.bend_mode !== "none" ? "hint--active" : "")}>
            Damage the network
          </span>
        </label>
        <div className="btn-group">
          {(["none", "invert", "rotate", "mirror"] as const).map((mode) => (
            <button key={mode}
              className={"btn-toggle" + (params.bend_mode === mode ? " btn-toggle--active" : "")}
              onClick={() => setParam("bend_mode", mode)}>{mode === "none" ? "off" : mode}</button>
          ))}
        </div>
        {params.bend_mode !== "none" && (
          <>
            <span className="split-label">Where</span>
            <div className="slider-row">
              <input type="range" aria-label="Bend where" min={0} max={bendLayers.length - 1} step={1} value={bendIndex}
                onChange={(e) => setParam("bend_layer", bendLayers[parseInt(e.target.value, 10)])} />
              <span className="slider-value">{bendLayers[bendIndex]}</span>
            </div>
            <div className="slider-legend"><span>layout</span><span>texture</span></div>
            <span className="split-label">How much</span>
            <div className="slider-row">
              <input type="range" aria-label="Bend amount" min={0.02} max={1} step={0.01} value={params.bend_amount}
                onChange={(e) => setParam("bend_amount", parseFloat(e.target.value))} />
              <span className="slider-value">{Math.round(params.bend_amount * 100)}%</span>
            </div>
          </>
        )}
      </div>

      {/* ── Layer weights ── */}
      <details className="control-group">
        <summary className="control-label">
          Layers
          <span className={"control-hint " + (params.layer_weights ? "hint--active" : "")}>
            {params.layer_weights ? "Edited" : "One slider each"}
          </span>
        </summary>
        {weights.map((w, i) => (
          <div key={i} className="slider-row">
            <span className="layer-number">{i}</span>
            <input type="range" aria-label={`Layer ${i}`} min={-2} max={3} step={0.05} value={w}
              onChange={(e) => setParam("layer_weights",
                weights.map((old, j) => (j === i ? parseFloat(e.target.value) : old)))} />
            <span className="slider-value">{w.toFixed(2)}</span>
          </div>
        ))}
        <p className="control-note">0–3 layout, 4–7 features, 8 and up color and texture. 1 is normal.</p>
        <button className="btn-clear-small" onClick={() => setParam("layer_weights", null)}>Reset layers</button>
      </details>

      {/* ── Style Mixing ── */}
      <div className="control-group">
        <label className="control-label">
          Mix Seed
          <span className="control-hint">Structure donor</span>
        </label>
        <div className="seed-row">
          <input type="number" className="seed-input" placeholder="none"
            value={params.mix_seed ?? ""}
            onChange={(e) => setParam("mix_seed", e.target.value === "" ? null : parseInt(e.target.value, 10))} />
          {params.mix_seed !== null && (
            <button className="btn-icon" onClick={() => setParam("mix_seed", null)}>✕</button>
          )}
        </div>
        {params.mix_seed !== null && (
          <div className="mix-layer-row">
            <span className="split-label">Mix layers (0–{layerCount - 1})</span>
            <div className="layer-range">
              {mixGroups.map(([name, layers]) => (
                <button key={name} type="button"
                  className={"layer-tag" + (layers.join() === mixLayers.join() ? " layer-tag--active" : "")}
                  onClick={() => setParam("mix_layers", layers)}>{name}</button>
              ))}
            </div>
            <p className="control-note">Layers: {mixLayers.join(", ")}</p>
          </div>
        )}
      </div>

      {/* ── Randomize All ── */}
      <div className="control-group">
        <button className="btn-randomize-all" onClick={randomizeAll}>
          ⚄ Randomize Everything
        </button>
      </div>

      {/* ── Generate ── */}
      <div className="generate-section">
        <div className="btn-group batch-row" role="group" aria-label="How many images">
          {[1, 4, 9, 16].map((n) => (
            <button key={n} disabled={generating}
              className={"btn-toggle" + (batchSize === n ? " btn-toggle--active" : "")}
              onClick={() => setBatchSize(n)}>{n === 1 ? "1 image" : `×${n}`}</button>
          ))}
        </div>
        <button
          className={"btn-generate" + (generating ? " btn-generate--busy" : "") + (isClipMode ? " btn-generate--clip" : "")}
          disabled={!canGenerate} onClick={generate}>
          {generating
            ? (batchSize > 1 ? `Image ${Math.min(batchDone + 1, batchSize)} of ${batchSize}…` : isClipMode ? "CLIP optimizing…" : "Generating…")
            : (isClipMode ? "Generate (CLIP)" : "Generate")}
        </button>
        {generating && batchSize > 1 && (
          <button className="btn-clear-small" disabled={stopping} onClick={stopBatch}>
            {stopping ? "Stopping after this image…" : "Stop"}
          </button>
        )}
      </div>
    </div>
  );
}
