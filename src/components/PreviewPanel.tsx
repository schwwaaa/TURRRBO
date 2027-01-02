/* src/components/PreviewPanel.tsx — the image, and the trough of earlier ones. */
import { convertFileSrc, invoke } from "@tauri-apps/api/tauri";
import { useGeneratorStore, HistoryEntry } from "../store/generatorStore";
import { Lock, Pills, useFace } from "./Art";
import { CMD } from "../App";
import wolf from "../assets/gui/wolf.jpg";

const NOISE = { const: "steady noise", random: "random noise", none: "no noise" };

export function PreviewPanel() {
  const {
    lastResult, previewImagePath, history, generating, generate, exportImage,
    selectedModelId, params, setParam, randomizeSeed,
    batchSize, setBatchSize, stopping, stopBatch,
    cutout, cutting, toggleCutout, backendStatus,
  } = useGeneratorStore();

  const face = useFace(generating);
  const used = lastResult?.ok ? lastResult.effective_params : null;
  const failed = lastResult?.ok === false && !generating;

  const openFolder = async () => {
    const file = lastResult?.output_image;
    if (file) await invoke("open_output_folder", { path: file.replace(/[\\/][^\\/]*$/, "") });
  };

  return (
    <>
      <section className="meat meat--chrome" aria-label="Image">
        <div className="fill fill--dark">
          {cutout && !failed && !generating && (
            <div className="cutout"><img src={convertFileSrc(cutout)} alt="The subject, cut out" /></div>
          )}
          {previewImagePath && !failed && !(cutout && !generating) && (
            <img key={previewImagePath} src={convertFileSrc(previewImagePath)} alt="Generated image"
              className={"preview-image" + (generating ? " preview-image--old" : "")} />
          )}
          {!previewImagePath && !generating && !failed && (
            <div className="card">
              <img src={wolf} alt="" />
              <p>{selectedModelId || !backendStatus?.healthy ? "Nothing here yet." : "Download a head first."}</p>
            </div>
          )}
          {!previewImagePath && generating && <div className="card"><img src={face} alt="" className="card__melt" /></div>}
          {failed && (
            <div className="card" role="alert">
              <p>{lastResult?.error ?? "That image didn't work. Try again."}</p>
            </div>
          )}
        </div>
      </section>

      <section className="deck" aria-label="Make images">
        <div className="deck__set">
        <div className="seed">
          <label htmlFor="seed">Seed</label>
          <input id="seed" type="number" min={0} max={2147483647} value={params.seed}
            onChange={(e) => setParam("seed", Math.max(0, parseInt(e.target.value, 10) || 0))} />
          <button type="button" className="pill" onClick={randomizeSeed} title={`${CMD} R`} aria-label="Random seed">Random</button>
          <Lock id="seed" name="the seed" />
        </div>
        <Pills label="How many images" options={[[1, "1"], [4, "×4"], [9, "×9"], [16, "×16"]]}
          value={batchSize} onChange={setBatchSize} disabled={generating} />
        </div>
        {generating && batchSize > 1 ? (
          <button type="button" className="go go--busy" style={{ backgroundImage: `url(${face})` }} disabled={stopping} onClick={stopBatch}>
            <span>{stopping ? "Stopping" : "Stop"}</span>
          </button>
        ) : (
          <button type="button" className={"go" + (generating ? " go--busy" : "")} title={`${CMD} Enter`}
            style={{ backgroundImage: `url(${face})` }} disabled={!selectedModelId || generating} onClick={generate}>
            <span>{generating ? "Slopping" : "Make slop"}</span>
          </button>
        )}
      </section>

      <section className="meat meat--tissue" aria-label="Earlier images">
        <div className="fill">
        <div className="trough__bar">
          <p className="trough__facts">
            {used
              ? <>Seed {used.seed}, ψ {used.truncation_psi.toFixed(2)}, {NOISE[used.noise_mode]}, {((lastResult?.timing_ms ?? 0) / 1000).toFixed(1)}s</>
              : "Your images pile up here."}
            {lastResult?.warnings.map((w) => <strong key={w}> {w}</strong>)}
          </p>
          <button type="button" className="pill" disabled={!lastResult?.ok || cutting || generating} aria-pressed={!!cutout}
            title="Cut the subject out, with a transparent background" onClick={toggleCutout}>{cutting ? "Cutting" : "Cut out"}</button>
          <button type="button" className="pill" disabled={!lastResult?.ok} onClick={openFolder}>Open folder</button>
          <button type="button" className="pill" disabled={!lastResult?.ok} onClick={exportImage}>Export PNG</button>
        </div>
        <div className="trough"
          // A plain mouse wheel only scrolls up and down, so turn that sideways.
          onWheel={(e) => { if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY; }}>
          {history.map((entry) => <Shot key={entry.result.run_id} entry={entry} shown={entry.result.preview_image === previewImagePath} />)}
        </div>
        </div>
      </section>
    </>
  );
}

function Shot({ entry, shown }: { entry: HistoryEntry; shown: boolean }) {
  const { restoreHistory } = useGeneratorStore();
  return (
    <button type="button" className="history-thumb" aria-pressed={shown} onClick={() => restoreHistory(entry)}
      aria-label={`Seed ${entry.params.seed}`}
      title={`Seed ${entry.params.seed}, ψ ${entry.params.truncation_psi.toFixed(2)}${entry.text_prompt ? `, "${entry.text_prompt}"` : ""}`}>
      {entry.result.preview_image && <img src={convertFileSrc(entry.result.preview_image)} alt="" />}
    </button>
  );
}
