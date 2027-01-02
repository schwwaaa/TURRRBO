/* src/components/ModelCatalog.tsx — a wall of heads. Every model is a head. */
import { useEffect, useState } from "react";
import { ModelInfo, useGeneratorStore } from "../store/generatorStore";

// Real pictures, made by each model.
const pictures = import.meta.glob("../assets/gui/channels/*.jpg", { eager: true, import: "default" }) as Record<string, string>;
export const pictureOf = (id: string) => pictures[`../assets/gui/channels/${id}.jpg`];
const mb = (bytes: number) => Math.round(bytes / 1_000_000);

export function ModelCatalog() {
  const { models, loadModels, selectedModelId, selectModel, backendStatus, backendError } = useGeneratorStore();
  // A model that isn't downloaded can be looked at without switching to it.
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (backendStatus?.healthy) loadModels();
  }, [backendStatus?.healthy]);

  const open = models.find((m) => m.id === (openId ?? selectedModelId)) ?? models[0];

  return (
    <section className="fill" aria-label="Models">
      <div className="scroll">
        <h2 className="title">Pick a head</h2>
        {models.length === 0 && !backendError && <p className="note">The heads show up here as soon as the backend has started.</p>}
        <ul className="heads">
          {models.map((m) => {
            const ready = m.state === "ready";
            return (
              <li key={m.id}>
                <button type="button" aria-pressed={ready && m.id === selectedModelId}
                  className={"head" + (ready ? "" : " head--away") + (open?.id === m.id ? " head--open" : "")}
                  onClick={() => { if (ready) { selectModel(m.id); setOpenId(null); } else setOpenId(m.id); }}>
                  <span className="head__pic">
                    {pictureOf(m.id) ? <img src={pictureOf(m.id)} alt="" /> : <b aria-hidden="true">?</b>}
                    {!ready && <i className="head__badge" aria-hidden="true">
                      {m.state === "downloading" && m.total > 0 ? `${Math.floor((m.downloaded / m.total) * 100)}%` : "↓"}
                    </i>}
                  </span>
                  <span className="head__name">{m.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {open && <HeadInfo model={open} />}
      </div>
    </section>
  );
}

function HeadInfo({ model: m }: { model: ModelInfo }) {
  const { downloadModel, cancelDownload } = useGeneratorStore();
  const percent = m.total > 0 ? Math.floor((m.downloaded / m.total) * 100) : 0;
  return (
    <div className="about">
      <h3>{m.name}</h3>
      <p>{m.description}</p>
      <p className="note">{m.resolution}px. {m.provenance}.</p>
      {m.state === "downloading" && (
        <>
          <div className="tube" role="progressbar" aria-label={`${m.name} download`}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><div style={{ width: `${percent}%` }} /></div>
          <div className="row">
            <span>{m.total > 0 ? `${mb(m.downloaded)} of ${mb(m.total)} MB` : "Connecting…"}</span>
            <button type="button" className="pill" aria-label={`Cancel ${m.name}`} onClick={() => cancelDownload(m.id)}>Cancel</button>
          </div>
        </>
      )}
      {(m.state === "missing" || m.state === "error") && (
        <>
          {m.error && <p className="about__error">{m.error}</p>}
          <button type="button" className="button" aria-label={`Download ${m.name}`} onClick={() => downloadModel(m.id)}>
            {m.downloaded > 0 ? "Continue download" : "Download"}
          </button>
        </>
      )}
    </div>
  );
}
