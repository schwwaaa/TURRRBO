/* src/components/ModelCatalog.tsx */
import { useEffect } from "react";
import { ModelInfo, useGeneratorStore } from "../store/generatorStore";

const CATEGORY_LABELS: Record<string, string> = {
  face: "Portraits",
  art: "Art / Painting",
  architecture: "Architecture",
  object: "Object",
  animal: "Animal",
  specimen: "Specimen",
  cartography: "Cartography",
  nature: "Nature",
  abstract: "Abstract",
};

const mb = (bytes: number) => Math.round(bytes / 1_000_000);

export function ModelCatalog() {
  const { models, loadModels, backendStatus, backendError } = useGeneratorStore();

  useEffect(() => {
    if (backendStatus?.healthy) {
      loadModels();
    }
  }, [backendStatus?.healthy]);

  const grouped = models.reduce<Record<string, ModelInfo[]>>((acc, m) => {
    const cat = m.category || "other";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(m);
    return acc;
  }, {});

  return (
    <div className="model-catalog">
      <div className="rail-header">Models</div>

      {models.length === 0 && (
        <div className="empty-state">
          {backendError
            ? `${backendError}. Quit TURRRBO and open it again.`
            : backendStatus?.healthy ? "Loading models…" : "Starting backend…"}
        </div>
      )}

      {Object.entries(grouped).map(([cat, items]) => (
        <div key={cat} className="model-group">
          <div className="model-group-label">
            {CATEGORY_LABELS[cat] ?? cat}
          </div>
          {items.map((m) => m.state === "ready"
            ? <ReadyModel key={m.id} model={m} />
            : <DownloadableModel key={m.id} model={m} />)}
        </div>
      ))}
    </div>
  );
}

function ReadyModel({ model: m }: { model: ModelInfo }) {
  const { selectedModelId, selectModel } = useGeneratorStore();
  return (
    <button
      className={`model-card ${selectedModelId === m.id ? "model-card--active" : ""}`}
      onClick={() => selectModel(m.id)}
    >
      <span className="model-card__name">{m.name}</span>
      <span className="model-card__res">{m.resolution}px</span>
      <p className="model-card__desc">{m.description}</p>
      <div className="model-card__tags">
        {m.tags.slice(0, 3).map((t) => (
          <span key={t} className="tag">{t}</span>
        ))}
      </div>
    </button>
  );
}

function DownloadableModel({ model: m }: { model: ModelInfo }) {
  const { downloadModel, cancelDownload } = useGeneratorStore();
  const percent = m.total > 0 ? Math.floor((m.downloaded / m.total) * 100) : 0;

  return (
    <div className="model-card model-card--missing">
      <span className="model-card__name">{m.name}</span>
      <span className="model-card__res">{m.resolution}px</span>
      <p className="model-card__desc">{m.description}</p>
      <p className="model-card__source">{m.provenance}</p>
      {m.state === "downloading" ? (
        <>
          <div className="model-card__track" role="progressbar"
            aria-label={`${m.name} download`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className="model-card__fill" style={{ width: `${percent}%` }} />
          </div>
          <div className="model-card__row">
            <span>{m.total > 0 ? `${mb(m.downloaded)} of ${mb(m.total)} MB` : "Connecting…"}</span>
            <button className="btn-action" aria-label={`Cancel ${m.name}`}
              onClick={() => cancelDownload(m.id)}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          {m.error && <p className="model-card__error">{m.error}</p>}
          <button className="btn-action btn-action--primary" aria-label={`Download ${m.name}`}
            onClick={() => downloadModel(m.id)}>
            {m.downloaded > 0 ? "Continue download" : "Download"}
          </button>
        </>
      )}
    </div>
  );
}
