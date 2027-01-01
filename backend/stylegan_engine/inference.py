"""
backend/stylegan_engine/inference.py
StyleGAN2-ADA-PyTorch inference engine.
Uses the repo's own legacy.load_network_pkl() which handles both
TF-format (old StyleGAN2) and PyTorch-format (ADA) checkpoints.
"""

import sys
import os
from contextlib import contextmanager
from pathlib import Path
from typing import Optional, List

import numpy as np
import torch
import PIL.Image

VENDOR_DIR = Path(__file__).parent.parent / "vendor" / "stylegan2"
if VENDOR_DIR.exists() and str(VENDOR_DIR) not in sys.path:
    sys.path.insert(0, str(VENDOR_DIR))


PSI_LIMIT = 2.5
BEND_MODES = ("none", "invert", "rotate", "mirror")


class StyleGANEngine:
    def __init__(self):
        self._G = None
        self.current_model_id: Optional[str] = None
        self.clip_model = "ViT-B/32"
        self._clip = None
        self._device = self._resolve_device()
        print(f"[StyleGANEngine] device: {self._device}")

    @staticmethod
    def _resolve_device() -> torch.device:
        # TURRRBO_DEVICE=cpu skips the graphics chip. Automated builds use it.
        if os.environ.get("TURRRBO_DEVICE"):
            return torch.device(os.environ["TURRRBO_DEVICE"])
        if torch.cuda.is_available():
            return torch.device("cuda")
        if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            return torch.device("mps")
        return torch.device("cpu")

    def load_model(self, model_info):
        model_id = model_info["id"] if isinstance(model_info, dict) else model_info.id
        checkpoint = model_info["checkpoint_file"] if isinstance(model_info, dict) else model_info.checkpoint_file

        if self.current_model_id == model_id and self._G is not None:
            return

        print(f"[StyleGANEngine] loading '{model_id}' from {checkpoint}")

        import inspect as _inspect
        import dnnlib
        import legacy

        # Patch inspect.getsource — old TF-format checkpoints (churches, cars)
        # call getsource() on TF graph ops which raises OSError.
        _orig_getsource = _inspect.getsource
        def _safe_getsource(obj, **kwargs):
            try:
                return _orig_getsource(obj, **kwargs)
            except (OSError, TypeError):
                return ""
        _inspect.getsource = _safe_getsource

        # Detect checkpoint format by reading the first two bytes.
        # ADA-format (FFHQ, MetFaces, Cats) are gzip-compressed: magic bytes 1f 8b
        # TF-format (Churches, Cars) are plain pickle: no gzip header
        with open(checkpoint, "rb") as _f:
            _magic = _f.read(2)
        _is_gzip = (_magic == b"\x1f\x8b")

        try:
            if _is_gzip:
                # ADA checkpoint — use dnnlib open_url which handles gzip
                print(f"[StyleGANEngine] detected ADA format (gzip), using open_url")
                with dnnlib.util.open_url(checkpoint) as f:
                    data = legacy.load_network_pkl(f)
            else:
                # TF checkpoint — plain pickle, open directly
                print(f"[StyleGANEngine] detected TF format (plain pickle), using direct open")
                with open(checkpoint, "rb") as f:
                    data = legacy.load_network_pkl(f)
        except Exception as exc:
            _inspect.getsource = _orig_getsource
            raise RuntimeError(f"Failed to load '{checkpoint}': {exc}") from exc

        _inspect.getsource = _orig_getsource

        G = data.get("G_ema", data.get("G"))
        if G is None:
            raise ValueError(f"No generator found in checkpoint. Keys: {list(data.keys())}")

        # MPS doesn't support float64 — cast everything to float32
        self._G = G.eval().float().requires_grad_(False).to(self._device)
        self._w_std = None
        self.current_model_id = model_id
        print(f"[StyleGANEngine] loaded '{model_id}' — res: {G.img_resolution}, z_dim: {G.z_dim}")

    def _seed_to_z(self, seed: int) -> torch.Tensor:
        rng = np.random.RandomState(seed)
        z = rng.randn(1, self._G.z_dim).astype(np.float32)
        return torch.from_numpy(z).to(self._device)

    def _z_to_w(self, z: torch.Tensor, truncation_psi: float) -> torch.Tensor:
        label = torch.zeros([1, self._G.c_dim], device=self._device)
        return self._G.mapping(z, label, truncation_psi=truncation_psi)

    def get_layer_count(self) -> int:
        """Return number of W layers for the loaded model."""
        if self._G is None:
            return 18
        return self._G.num_ws

    @torch.no_grad()
    def _build_w(self, seed, truncation_psi, mix_seed=None, mix_layers=None,
                 layer_weights=None, coarse_psi=None, fine_psi=None) -> torch.Tensor:
        """Turn the settings into W: one row of 512 numbers for each layer of the network.
        Every control except noise works by changing W. Text prompts start from it too."""
        num_ws = self._G.num_ws

        # Build primary W
        z = self._seed_to_z(seed)
        label = torch.zeros([1, self._G.c_dim], device=self._device)
        if coarse_psi is None and fine_psi is None:
            w = self._G.mapping(z, label, truncation_psi=truncation_psi)
        else:
            # Split truncation: coarse ψ replaces the main ψ on layers 0-3 and fine ψ
            # replaces it on layers 8+. Start from the untruncated W (ψ = 1), so each
            # layer is truncated once, by its own value.
            w = self._G.mapping(z, label, truncation_psi=1.0)
            w_avg = self._G.mapping.w_avg
            for i in range(num_ws):
                psi = truncation_psi
                if i < 4 and coarse_psi is not None:
                    psi = coarse_psi
                elif i >= 8 and fine_psi is not None:
                    psi = fine_psi
                w[0, i] = w_avg + (w[0, i] - w_avg) * psi

        # Style mixing
        if mix_seed is not None:
            z2 = self._seed_to_z(mix_seed)
            w2 = self._G.mapping(z2, label, truncation_psi=truncation_psi)
            layers = mix_layers if mix_layers else list(range(4))
            for i in layers:
                if i < num_ws:
                    w[:, i, :] = w2[:, i, :]

        # Per-layer weights — scale deviation from w_avg
        if layer_weights:
            w_avg = self._G.mapping.w_avg
            for i, weight in enumerate(layer_weights[:num_ws]):
                if weight != 1.0:
                    w[0, i] = w_avg + (w[0, i] - w_avg) * weight

        return w

    @torch.no_grad()
    def generate(
        self,
        seed: int,
        truncation_psi: float,
        noise_mode: str,
        output_path: str,
        preview_path: str,
        mix_seed: Optional[int] = None,
        mix_layers: Optional[List[int]] = None,
        layer_weights: Optional[List[float]] = None,   # per-layer influence 0.0–2.0
        noise_strength: float = 1.0,                   # global stochastic noise scale
        coarse_psi: Optional[float] = None,            # override psi for coarse layers 0-3
        fine_psi: Optional[float] = None,              # override psi for fine layers 8+
        bend_mode: str = "none",
        bend_layer: int = 32,
        bend_amount: float = 0.35,
        noise_gain: float = 1.0,
    ):
        if self._G is None:
            raise RuntimeError("No model loaded.")

        w = self._build_w(seed, truncation_psi, mix_seed, mix_layers, layer_weights,
                          coarse_psi, fine_psi)

        with self._damage(seed, bend_mode, bend_layer, bend_amount, noise_gain):
            self._render(w, noise_mode, noise_strength, output_path, preview_path)

    @contextmanager
    def _damage(self, seed, bend_mode="none", bend_layer=32, bend_amount=0.35, noise_gain=1.0):
        """
        Interfere with the network itself while it draws, then put it back.

        StyleGAN2 draws in stages: 4x4, 8x8, 16x16 and so on up to full size. Each stage
        passes a stack of a few hundred "channels" to the next one. Bending changes some
        of those channels at one stage, and the later stages do their best to turn the
        damage into a picture. Early stages (8, 16) hold the layout, later ones (64+)
        hold texture.

        noise_gain multiplies the random texture the network adds at every stage.
        """
        synthesis = self._G.synthesis
        hook, saved = None, []
        try:
            if bend_mode != "none" and bend_amount > 0:
                stages = [r for r in synthesis.block_resolutions if 8 <= r < synthesis.img_resolution]
                stage = min(stages, key=lambda r: abs(r - bend_layer))

                def bend(module, inputs, output):
                    x, img = output
                    count = max(1, round(x.shape[1] * bend_amount))
                    order = np.random.RandomState(seed % (2 ** 32)).permutation(x.shape[1])
                    mask = torch.zeros(x.shape[1])
                    mask[torch.from_numpy(order[:count].copy())] = 1
                    mask = mask.to(x.device, x.dtype).view(1, -1, 1, 1)
                    if bend_mode == "invert":
                        bent = x * -1.5
                    elif bend_mode == "rotate":
                        bent = torch.rot90(x, 1, (2, 3))
                    else:
                        left = x[..., : x.shape[-1] // 2]
                        bent = torch.cat([left, left.flip(-1)], dim=-1)
                    return x * (1 - mask) + bent * mask, img

                hook = getattr(synthesis, f"b{stage}").register_forward_hook(bend)
            if noise_gain != 1.0:
                for name, p in synthesis.named_parameters():
                    if name.endswith("noise_strength"):
                        saved.append((p, p.data.clone()))
                        p.data.mul_(noise_gain)
            yield
        finally:
            if hook is not None:
                hook.remove()
            for p, original in saved:
                p.data.copy_(original)

    def _render(self, w, noise_mode, noise_strength, output_path, preview_path):
        """Make the image from W, then save it with a 512 px preview."""
        # Half precision is very slow on a CPU, so use full precision there.
        img = self._G.synthesis(w, noise_mode=noise_mode,
                                force_fp32=self._device.type == "cpu")

        # "noise_strength" is the Contrast slider. It kept its old name so saved settings
        # still work. The network's own noise is noise_gain, in _damage().
        if noise_strength != 1.0:
            img = img * noise_strength

        img_np = (img.permute(0, 2, 3, 1) * 127.5 + 128).clamp(0, 255)
        img_np = img_np[0].to(torch.uint8).cpu().numpy()
        img_pil = PIL.Image.fromarray(img_np, "RGB")

        img_pil.save(output_path, "PNG")

        # 512px preview
        w, h = img_pil.size
        scale = 512 / max(w, h)
        img_pil.resize((int(w * scale), int(h * scale)), PIL.Image.LANCZOS).save(preview_path, "PNG")

        print(f"[StyleGANEngine] wrote {output_path}")

    def _load_clip(self):
        """Load CLIP once and keep it. It runs on the CPU, or on an NVIDIA card."""
        if self._clip is None:
            try:
                import clip
            except ImportError:
                raise RuntimeError(
                    "Text prompts need CLIP, which isn't installed. Clear the text prompt to generate without it."
                )
            # CLIP downloads its own weights the first time. Give Python a list of trusted
            # certificates, because the packed app doesn't have the system's.
            import certifi
            os.environ.setdefault("SSL_CERT_FILE", certifi.where())
            device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
            model, _ = clip.load(self.clip_model, device=device)
            self._clip = (model.eval().requires_grad_(False), clip.tokenize, device)
        return self._clip

    @torch.no_grad()
    def _w_spread(self) -> torch.Tensor:
        """How much W normally varies in this model. It differs a lot between models, so
        prompts measure their steps in it. That way one step means the same everywhere."""
        if self._w_std is None:
            z = np.random.RandomState(0).randn(1000, self._G.z_dim).astype(np.float32)
            label = torch.zeros([1000, self._G.c_dim], device=self._device)
            w = self._G.mapping(torch.from_numpy(z).to(self._device), label)
            self._w_std = w[:, 0].std(0).mean()
        return self._w_std

    @staticmethod
    def _clip_views(img: torch.Tensor, count: int, rng) -> torch.Tensor:
        """The whole image plus random close-ups. A change has to fit the words in all of
        them, so CLIP can't be satisfied by faint noise that nobody can see."""
        size = img.shape[-1]
        views = [torch.nn.functional.interpolate(img, size=(224, 224), mode="area")]
        for _ in range(count - 1):
            k = int(size * rng.uniform(0.5, 1.0))
            y, x = rng.randint(0, size - k + 1), rng.randint(0, size - k + 1)
            crop = img[:, :, y:y + k, x:x + k]
            view = torch.nn.functional.interpolate(
                crop, size=(224, 224), mode="area" if k >= 224 else "bilinear")
            views.append(view.flip(-1) if rng.rand() < 0.5 else view)
        return torch.cat(views)

    @torch.enable_grad()
    def generate_clip_guided(
        self,
        text_prompt: str,
        truncation_psi: float,
        noise_mode: str,
        output_path: str,
        preview_path: str,
        seed: int = 0,
        steps: int = 80,
        lr: float = 0.05,
        mix_seed: Optional[int] = None,
        mix_layers: Optional[List[int]] = None,
        layer_weights: Optional[List[float]] = None,
        noise_strength: float = 1.0,
        coarse_psi: Optional[float] = None,
        fine_psi: Optional[float] = None,
        bend_mode: str = "none",
        bend_layer: int = 32,
        bend_amount: float = 0.35,
        noise_gain: float = 1.0,
    ):
        """
        Push an image toward a text prompt.

        1. Build W from the current settings: the same image you get without a prompt.
        2. Make the image and let CLIP score how well it fits the words.
        3. Work out which small change to each layer of W raises the score, and make it.
        4. Repeat.

        The change is made to W, layer by layer, not to the seed. The seed decides
        everything at once, so nudging it mostly turns the image into a different
        random one. Layers can change color and texture while the subject stays.

        The model can still only draw what it was trained on. A car model asked for
        "a cat" makes a car that is as cat-like as it can manage.
        """
        if self._G is None:
            raise RuntimeError("No model loaded.")

        clip_model, tokenize, clip_device = self._load_clip()
        with torch.no_grad():
            text = clip_model.encode_text(tokenize([text_prompt], truncate=True).to(clip_device)).float()
            text = text / text.norm(dim=-1, keepdim=True)
        mean = torch.tensor([0.48145466, 0.4578275, 0.40821073], device=clip_device).view(1, 3, 1, 1)
        std = torch.tensor([0.26862954, 0.26130258, 0.27577711], device=clip_device).view(1, 3, 1, 1)

        w_start = self._build_w(seed, truncation_psi, mix_seed, mix_layers, layer_weights,
                                coarse_psi, fine_psi)
        spread = self._w_spread()
        change = torch.zeros_like(w_start).requires_grad_(True)
        optimizer = torch.optim.Adam([change], lr=lr)
        rng = np.random.RandomState(seed % (2 ** 32))
        # Random noise would move the target on every step, so it is only used at the end.
        steady_noise = "const" if noise_mode == "random" else noise_mode

        print(f"[CLIP] '{text_prompt}': {steps} steps")
        with self._damage(seed, bend_mode, bend_layer, bend_amount, noise_gain):
            for step in range(steps):
                # Full strength at first, then settle over the last half.
                optimizer.param_groups[0]["lr"] = lr * min(1.0, 2 * (steps - step) / steps)
                img = self._G.synthesis(w_start + change * spread, noise_mode=steady_noise,
                                        force_fp32=self._device.type != "cuda")
                views = self._clip_views(img.to(clip_device), 8, rng)
                features = clip_model.encode_image((views * 0.5 + 0.5 - mean) / std).float()
                features = features / features.norm(dim=-1, keepdim=True)
                loss = 1 - (features @ text.T).mean()
                optimizer.zero_grad()
                loss.backward()
                optimizer.step()
                if step % 20 == 0 or step == steps - 1:
                    print(f"[CLIP] step {step + 1}/{steps} match={1 - loss.item():.3f}")

            with torch.no_grad():
                self._render(w_start + change * spread, noise_mode, noise_strength,
                             output_path, preview_path)
