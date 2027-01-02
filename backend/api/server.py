"""
backend/api/server.py
TURRRBO FastAPI sidecar — StyleGAN2 inference API
"""

import argparse
import faulthandler
import json
import os
import sys
import time
import uuid
from pathlib import Path
from typing import List, Optional, Dict, Any, Tuple

# Windows can't print every character (ψ, emoji in a prompt) and would stop with an error.
for stream in (sys.stdout, sys.stderr):
    if stream is not None and hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)

# The app keeps this output in backend.log. If starting hangs, the log says where.
STARTED = time.time()
if __name__ == "__main__" and sys.stderr is not None:
    print("[server] loading PyTorch")
    faulthandler.dump_traceback_later(60, repeat=True)

import torch
import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

sys.path.insert(0, str(Path(__file__).parent.parent))
from stylegan_engine.inference import BEND_MODES, CANVASES, FILLS, PSI_LIMIT, StyleGANEngine
from stylegan_engine.model_registry import ModelRegistry
from stylegan_engine.model_catalog import CATALOG
from stylegan_engine.model_download import ModelDownloader
from stylegan_engine.preset_store import PresetStore
from stylegan_engine.style_routes import STYLE_ROUTES, apply_route
from stylegan_engine.templates import TEMPLATES
from stylegan_engine.cutout import cut_out

app = FastAPI(title="TURRRBO Backend", version="0.2.0")

BASE_DIR   = Path(__file__).parent.parent
MODELS_DIR = BASE_DIR / "models"
PRESETS_DIR = BASE_DIR / "presets"
OUTPUT_DIR  = Path.home() / "turrrbo_outputs"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

engine       = StyleGANEngine()
registry     = ModelRegistry(MODELS_DIR)
preset_store = PresetStore(PRESETS_DIR)

def make_downloaders(models_dir: Path, base_url: Optional[str] = None) -> Dict[str, ModelDownloader]:
    """One downloader per model. base_url replaces the real addresses in tests."""
    return {
        m["card"]["id"]: ModelDownloader(
            models_dir, m["card"], f"{base_url}/{m['card']['id']}.pkl" if base_url else m["url"])
        for m in CATALOG
    }

def refresh_models():
    """Pick up every model on disk, including ones copied there by hand."""
    for d in downloaders.values():
        d.ensure_card()
    registry.refresh()

downloaders = make_downloaders(MODELS_DIR)
finished: Dict[str, Path] = {}    # every image made so far, by run id

# ── Models ────────────────────────────────────────────────────────────────────

class StyleGANParams(BaseModel):
    seed: int                       = Field(0, ge=0)
    truncation_psi: float           = Field(0.7, ge=-PSI_LIMIT, le=PSI_LIMIT)
    noise_mode: str                 = Field("const")
    mix_seed: Optional[int]         = None
    mix_layers: Optional[List[int]] = None
    # Extended params
    layer_weights: Optional[List[float]] = None   # per-layer W influence, one per layer
    noise_strength: float           = Field(1.0, ge=0.0, le=3.0)
    coarse_psi: Optional[float]     = None        # psi override for coarse layers 0-3
    fine_psi: Optional[float]       = None        # psi override for fine layers 8+
    bend_mode: str                  = Field("none", pattern=f"^({'|'.join(BEND_MODES)})$")
    bend_layer: int                 = Field(32, ge=8, le=512)      # stage to bend, by its size
    bend_amount: float              = Field(0.35, ge=0.0, le=1.0)  # share of channels bent
    noise_gain: float               = Field(1.0, ge=0.0, le=10.0)  # the network's own noise
    bend2_mode: str                 = Field("none", pattern=f"^({'|'.join(BEND_MODES)})$")
    bend2_layer: int                = Field(64, ge=8, le=512)
    bend2_amount: float             = Field(0.35, ge=0.0, le=1.0)
    mix_amount: float               = Field(1.0, ge=0.0, le=1.0)   # how far toward the mix seed
    mutate: float                   = Field(0.0, ge=0.0, le=1.0)   # how far to drift from the seed
    mutate_seed: int                = Field(0, ge=0)               # which way
    drift: List[Tuple[int, float]]  = []                           # earlier drifts that were kept
    graft_model: Optional[str]      = None        # another head, which finishes the picture
    graft_layer: int                = Field(64, ge=8, le=512)      # the size where it takes over
    canvas: str                     = Field("square", pattern=f"^({'|'.join(CANVASES)})$")
    canvas_fill: str                = Field("grow", pattern=f"^({'|'.join(FILLS)})$")

class GenerateRequest(BaseModel):
    model_id: str
    params: StyleGANParams
    style_route: Optional[str]   = "none"
    text_prompt: Optional[str]   = None           # CLIP-guided if set
    clip_steps: int              = Field(80, ge=10, le=300)
    clip_lr: float               = Field(0.05, ge=0.001, le=0.5)
    output_dir: Optional[str]   = None
    session_note: Optional[str] = None

class GenerateResponse(BaseModel):
    ok: bool
    output_image: Optional[str]    = None
    preview_image: Optional[str]   = None
    model_id: str
    run_id: str
    timing_ms: int
    warnings: List[str]            = []
    error: Optional[str]           = None
    effective_params: Optional[dict] = None
    clip_guided: bool              = False

class ModelInfo(BaseModel):
    id: str
    name: str
    description: str
    resolution: int
    category: str
    provenance: str
    checkpoint_file: str
    recommended_psi: float
    tags: List[str]

class Preset(BaseModel):
    id: str
    name: str
    model_id: str
    params: StyleGANParams
    text_prompt: Optional[str] = None
    note: Optional[str]        = None

class BackendStatus(BaseModel):
    healthy: bool
    gpu_available: bool
    device: str
    loaded_model: Optional[str]
    version: str
    clip_available: bool

# ── Routes ────────────────────────────────────────────────────────────────────

@app.get("/health", response_model=BackendStatus)
async def health():
    device = engine._device.type
    gpu = device == "cuda"
    try:
        import clip
        clip_ok = True
    except ImportError:
        clip_ok = False
    return BackendStatus(
        healthy=True, gpu_available=gpu, device=device,
        loaded_model=engine.current_model_id, version="0.2.0",
        clip_available=clip_ok,
    )

@app.get("/models", response_model=List[ModelInfo])
async def list_models():
    """The models that are on disk and ready to use."""
    refresh_models()
    return registry.list_all()

@app.get("/catalog")
async def list_catalog():
    """Every model the app offers, downloaded or not, plus any custom ones on disk."""
    refresh_models()
    entries = [{**(registry.get(id) or d.card), **d.status()} for id, d in downloaders.items()]
    custom = [{**m, "state": "ready", "downloaded": 0, "total": 0, "error": None}
              for m in registry.list_all() if m["id"] not in downloaders]
    return entries + custom

def find_downloader(model_id: str) -> ModelDownloader:
    if model_id not in downloaders:
        raise HTTPException(404, f"Model '{model_id}' can't be downloaded")
    return downloaders[model_id]

@app.post("/models/{model_id}/download")
async def model_download(model_id: str):
    return find_downloader(model_id).start()

@app.post("/models/{model_id}/cancel")
def model_cancel(model_id: str):
    return find_downloader(model_id).cancel()

@app.get("/models/{model_id}", response_model=ModelInfo)
async def get_model(model_id: str):
    info = registry.get(model_id)
    if not info:
        raise HTTPException(404, f"Model '{model_id}' not found")
    return info

@app.post("/generate", response_model=GenerateResponse)
async def generate(req: GenerateRequest):
    warnings = []
    model_info = registry.get(req.model_id)
    if not model_info:
        return GenerateResponse(ok=False, model_id=req.model_id, run_id="",
                                timing_ms=0, error=f"Unknown model: {req.model_id}")

    # Validate noise_mode
    if req.params.noise_mode not in ("const", "random", "none"):
        warnings.append(f"Unknown noise_mode '{req.params.noise_mode}', using 'const'")
        req.params.noise_mode = "const"

    # Apply style route
    adjusted = apply_route(req.style_route or "none", req.params.dict())
    req.params = StyleGANParams(**adjusted)

    out_dir = Path(req.output_dir) if req.output_dir else OUTPUT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    # Seconds alone collide when two images finish in the same second; add a short random suffix.
    run_id = f"turrrbo_{int(time.time())}_{uuid.uuid4().hex[:6]}"

    t0 = time.perf_counter()
    try:
        engine.load_model(model_info)
        output_path  = out_dir / f"{run_id}.png"
        preview_path = out_dir / f"{run_id}_preview.png"

        graft = None
        if req.params.graft_model and req.params.graft_model != req.model_id:
            graft = registry.get(req.params.graft_model)
            if not graft:
                raise RuntimeError("The head you're grafting isn't downloaded. Pick another one, or choose None.")
        clip_guided = bool(req.text_prompt and req.text_prompt.strip())
        if clip_guided:
            engine.generate_clip_guided(req.text_prompt.strip(), req.params, str(output_path),
                                        str(preview_path), req.clip_steps, req.clip_lr, graft)
        else:
            engine.generate(req.params, str(output_path), str(preview_path), graft)

    except Exception as exc:
        import traceback
        traceback.print_exc()
        return GenerateResponse(ok=False, model_id=req.model_id, run_id=run_id,
                                timing_ms=int((time.perf_counter()-t0)*1000),
                                error=str(exc))

    timing_ms = int((time.perf_counter() - t0) * 1000)
    finished[run_id] = output_path

    if req.session_note:
        (out_dir / f"{run_id}.json").write_text(json.dumps({
            "run_id": run_id, "model_id": req.model_id,
            "params": req.params.dict(), "session_note": req.session_note,
            "text_prompt": req.text_prompt, "timing_ms": timing_ms,
        }, indent=2))

    return GenerateResponse(
        ok=True, output_image=str(output_path), preview_image=str(preview_path),
        model_id=req.model_id, run_id=run_id, timing_ms=timing_ms,
        warnings=warnings, effective_params=req.params.dict(), clip_guided=clip_guided,
    )

class CutoutRequest(BaseModel):
    run_id: str

@app.post("/cutout")
def cutout(req: CutoutRequest):
    """Cut the subject out of an image made since the app was opened."""
    source = finished.get(req.run_id)
    if source is None or not source.exists():
        return {"ok": False, "path": None, "error": "That image's file is gone."}
    target = source.with_name(f"{source.stem}_cutout.png")
    try:
        if not target.exists():
            cut_out(source, target)
    except Exception as exc:
        return {"ok": False, "path": None, "error": str(exc)}
    return {"ok": True, "path": str(target), "error": None}

@app.get("/style-routes")
async def list_style_routes():
    return STYLE_ROUTES

@app.get("/templates")
async def list_templates():
    return TEMPLATES

@app.get("/models/{model_id}/layer-count")
async def get_layer_count(model_id: str):
    info = registry.get(model_id)
    if not info:
        raise HTTPException(404, "Model not found")
    engine.load_model(info)
    return {"layer_count": engine.get_layer_count()}

@app.get("/presets", response_model=List[Preset])
async def list_presets():
    return preset_store.list_all()

@app.get("/presets/{preset_id}", response_model=Preset)
async def get_preset(preset_id: str):
    p = preset_store.get(preset_id)
    if not p:
        raise HTTPException(404, "Preset not found")
    return p

@app.post("/presets", response_model=Preset)
async def save_preset(preset: Preset):
    return preset_store.save(preset.dict())

@app.delete("/presets/{preset_id}")
async def delete_preset(preset_id: str):
    preset_store.delete(preset_id)
    return {"ok": True}

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port",        type=int, default=47474)
    parser.add_argument("--host",        type=str, default="127.0.0.1")
    parser.add_argument("--models-dir",  type=str, default=None,
                        help="Path to models directory (bundled app)")
    parser.add_argument("--presets-dir", type=str, default=None,
                        help="Path to presets directory (bundled app)")
    parser.add_argument("--model-base-url", type=str, default=None,
                        help="Download models from here instead (used by scripts/check.py)")
    parser.add_argument("--clip-model", type=str, default=None,
                        help="Use this CLIP file instead of ViT-B/32 (used by scripts/check.py)")
    args = parser.parse_args()

    # Override directories if passed — this is how the bundled app finds its models
    if args.models_dir:
        MODELS_DIR = Path(args.models_dir)
        print(f"[server] models dir override: {MODELS_DIR}")
    if args.presets_dir:
        PRESETS_DIR = Path(args.presets_dir)
        print(f"[server] presets dir override: {PRESETS_DIR}")

    # Reinitialise registry and store with the correct paths
    registry     = ModelRegistry(MODELS_DIR)
    preset_store = PresetStore(PRESETS_DIR)
    downloaders  = make_downloaders(MODELS_DIR, args.model_base_url)
    refresh_models()
    if args.clip_model:
        engine.clip_model = args.clip_model

    print(f"[server] loaded in {time.time() - STARTED:.1f}s")
    faulthandler.cancel_dump_traceback_later()
    uvicorn.run(app, host=args.host, port=args.port, log_level="info")