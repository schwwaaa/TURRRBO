"""
backend/stylegan_engine/inference.py
StyleGAN2-ADA-PyTorch inference engine.
Uses the repo's own legacy.load_network_pkl() which handles both
TF-format (old StyleGAN2) and PyTorch-format (ADA) checkpoints.
"""

import sys
import os
from collections import OrderedDict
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
BEND_MODES = ("none", "invert", "rotate", "mirror", "stretch", "shift", "smear")
# Height and width of the picture, in squares.
FILLS = ("grow", "repeat", "pull")
CANVASES = {"square": (1, 1), "wide": (1, 2), "panorama": (1, 3), "tall": (2, 1)}


def save_preview(image: PIL.Image.Image, path) -> None:
    """A copy whose longest side is 1024 at most, for the window."""
    small = image.copy()
    small.thumbnail((1024, 1024) if image.width != image.height else (512, 512), PIL.Image.LANCZOS)
    small.save(path, "PNG")


class StyleGANEngine:
    def __init__(self):
        self._G = None                  # the head in use
        self._heads = OrderedDict()     # the last few heads loaded, by id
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
        """Make this head the one in use."""
        self._G = self._load(model_info)
        self.current_model_id = model_info["id"]

    def _load(self, model_info):
        """Open a head, or get it from memory. Two stay open, because grafting needs two."""
        model_id, checkpoint = model_info["id"], model_info["checkpoint_file"]
        if model_id in self._heads:
            self._heads.move_to_end(model_id)
            return self._heads[model_id]
        while len(self._heads) >= 2:
            self._heads.popitem(last=False)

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
        G = G.eval().float().requires_grad_(False).to(self._device)
        self._heads[model_id] = G
        print(f"[StyleGANEngine] loaded '{model_id}' — res: {G.img_resolution}, z_dim: {G.z_dim}")
        return G

    def get_layer_count(self) -> int:
        """Return number of W layers for the loaded model."""
        if self._G is None:
            return 18
        return self._G.num_ws

    def _z(self, G, seed, p=None) -> torch.Tensor:
        """The 512 random numbers behind a seed. With `p`, drift away from them as well.

        Each drift step turns the numbers part of the way toward those of another seed.
        Turning, instead of adding, keeps them as spread out as the network expects, so a
        small step is a close relative and a full step is a stranger, and both look right."""
        draw = lambda n: np.random.RandomState(int(n) % 2 ** 32).randn(1, G.z_dim)
        z = draw(seed)
        if p is not None:
            for step_seed, amount in [*p.drift, (p.mutate_seed, p.mutate)]:
                if amount > 0:
                    angle = min(1.0, amount) * np.pi / 2
                    z = z * np.cos(angle) + draw(step_seed) * np.sin(angle)
        return torch.from_numpy(z.astype(np.float32)).to(self._device)

    @torch.no_grad()
    def _build_w(self, G, p) -> torch.Tensor:
        """Turn the settings into W: one row of 512 numbers for each layer of the network.
        Most controls work by changing W. Text prompts start from it too."""
        label = torch.zeros([1, G.c_dim], device=self._device)
        w_avg = G.mapping.w_avg
        z = self._z(G, p.seed, p)
        if p.coarse_psi is None and p.fine_psi is None:
            w = G.mapping(z, label, truncation_psi=p.truncation_psi)
        else:
            # Split truncation: coarse ψ replaces the main ψ on layers 0-3 and fine ψ
            # replaces it on layers 8+. Start from the untruncated W (ψ = 1), so each
            # layer is truncated once, by its own value.
            w = G.mapping(z, label, truncation_psi=1.0)
            for i in range(G.num_ws):
                psi = p.truncation_psi
                if i < 4 and p.coarse_psi is not None:
                    psi = p.coarse_psi
                elif i >= 8 and p.fine_psi is not None:
                    psi = p.fine_psi
                w[0, i] = w_avg + (w[0, i] - w_avg) * psi

        # Style mixing: move the chosen layers all or part of the way to a second seed.
        if p.mix_seed is not None:
            w2 = G.mapping(self._z(G, p.mix_seed), label, truncation_psi=p.truncation_psi)
            for i in p.mix_layers or range(4):
                if i < G.num_ws:
                    w[:, i] = w2[:, i] if p.mix_amount >= 1 else torch.lerp(w[:, i], w2[:, i], p.mix_amount)

        # Per-layer weights: scale how far each layer is from the average.
        for i, weight in enumerate((p.layer_weights or [])[:G.num_ws]):
            if weight != 1.0:
                w[0, i] = w_avg + (w[0, i] - w_avg) * weight
        return w

    def _plan(self, p, graft=None):
        """Which parts of which network draw the picture, in order, and their rows of W.

        A StyleGAN2 network is a row of blocks: 4x4, 8x8, 16x16 and so on up to full size.
        A graft lets this head draw the early ones and another head finish."""
        G, other = self._G, self._load(graft) if graft else None
        # Loading the other head can push this one out of memory's list, so put it back.
        if other is not None:
            self._heads[self.current_model_id] = G
        plan, parts = [], [(G, self._build_w(G, p))]
        if other is not None:
            parts.append((other, self._build_w(other, p)))
        last = parts[-1][0].synthesis.block_resolutions
        for res in last:
            net, w = parts[-1] if res >= p.graft_layer else parts[0]
            if res not in net.synthesis.block_resolutions:
                net, w = parts[-1]
            row = 0
            for r in net.synthesis.block_resolutions:
                block = getattr(net.synthesis, f"b{r}")
                if r == res:
                    break
                row += block.num_conv
            plan.append((block, w[:, row: row + block.num_conv + block.num_torgb]))
        return plan

    def _draw(self, plan, noise_mode, fp32):
        """Run the blocks. Does what NVIDIA's own forward() does, but over any plan."""
        x = img = None
        for block, ws in plan:
            if x is not None and x.shape[1] != block.in_channels:
                # The two heads have a different number of channels here. Repeat or drop some.
                x = x.repeat(1, -(-block.in_channels // x.shape[1]), 1, 1)[:, :block.in_channels]
            x, img = block(x, img, ws, noise_mode=noise_mode, force_fp32=fp32)
        return img

    @contextmanager
    def _altered(self, plan, p):
        """
        Interfere with the network itself while it draws, then put it back.

        Each block passes a stack of a few hundred "channels" to the next one. Bending
        changes some of those channels after one block, and the later blocks do their best
        to turn the damage into a picture. Early blocks (8, 16) hold the layout, later
        ones (64+) hold texture.

        noise_gain multiplies the random texture the network adds in every block.

        A wide or tall canvas starts from a bigger grid than 4x4. Everything after that
        just slides over whatever size it gets, so the picture simply continues.
        """
        from torch_utils import misc
        blocks = [b for b, _ in plan]
        hooks, strengths, grids, check_shape = [], [], [], misc.assert_shape
        try:
            stages = [b for b in blocks[:-1] if b.resolution >= 8]
            bends = ((p.bend_mode, p.bend_layer, p.bend_amount, 0),
                     (p.bend2_mode, p.bend2_layer, p.bend2_amount, 1))
            for mode, where, amount, n in bends:
                if mode != "none" and amount > 0:
                    block = min(stages, key=lambda b: abs(b.resolution - where))
                    hooks.append(block.register_forward_hook(self._bend(mode, amount, p.seed + n)))

            layers = [l for b in blocks for l in (getattr(b, "conv0", None), b.conv1) if l is not None]
            if p.noise_gain != 1.0:
                for layer in layers:
                    strengths.append((layer.noise_strength, layer.noise_strength.data.clone()))
                    layer.noise_strength.data.mul_(p.noise_gain)

            high, wide = CANVASES[p.canvas]
            if (high, wide) != (1, 1):
                misc.assert_shape = lambda *a, **k: None    # NVIDIA's code insists on squares
                first = blocks[0]
                grids.append((first, "const", first.const))
                first.const = torch.nn.Parameter(self._widen(first.const.data, high, wide, p.canvas_fill), requires_grad=False)
                for layer in layers:
                    grids.append((layer, "noise_const", layer.noise_const))
                    size = (layer.resolution * high, layer.resolution * wide)
                    rng = np.random.RandomState((p.seed + layer.resolution) % 2 ** 32)
                    grain = torch.randn(size) if p.noise_mode == "random" else \
                        torch.from_numpy(rng.randn(*size).astype(np.float32))
                    layer.noise_const = grain.to(layer.noise_const)
            yield
        finally:
            misc.assert_shape = check_shape
            for hook in hooks:
                hook.remove()
            for strength, original in strengths:
                strength.data.copy_(original)
            for module, name, original in grids:
                setattr(module, name, original)

    @staticmethod
    def _widen(grid, high, wide, fill):
        """Make the 4x4 starting grid bigger. What goes in the new squares decides what grows there."""
        if fill == "pull":      # stretch it: one subject, dragged out
            size = (grid.shape[1] * high, grid.shape[2] * wide)
            return torch.nn.functional.interpolate(grid[None], size=size, mode="bilinear")[0]
        if fill == "repeat":    # copy it: twins
            return grid.repeat(1, high, wide)
        # grow: flip every other copy. The network has never seen that, so it improvises.
        rows = [torch.cat([grid.flip(-1) if (y + x) % 2 else grid for x in range(wide)], dim=2) for y in range(high)]
        return torch.cat(rows, dim=1)

    @staticmethod
    def _bend(mode, amount, seed):
        def bend(module, inputs, output):
            x, img = output
            h, w = x.shape[2:]
            count = max(1, round(x.shape[1] * amount))
            order = np.random.RandomState(seed % (2 ** 32)).permutation(x.shape[1])
            mask = torch.zeros(x.shape[1])
            mask[torch.from_numpy(order[:count].copy())] = 1
            mask = mask.to(x.device, x.dtype).view(1, -1, 1, 1)
            resize = lambda t: torch.nn.functional.interpolate(t.float(), size=(h, w), mode="bilinear").to(x.dtype)
            if mode == "invert":
                bent = x * -1.5
            elif mode == "rotate":
                bent = torch.rot90(x, 1, (2, 3))
                if h != w:
                    bent = resize(bent)
            elif mode == "mirror":
                left = x[..., : w // 2]
                bent = torch.cat([left, left.flip(-1)], dim=-1)
            elif mode == "stretch":     # the middle half, pulled out to the full height
                bent = resize(x[:, :, h // 4: h - h // 4])
            elif mode == "shift":       # the right half comes back in on the left
                bent = torch.roll(x, w // 2, dims=3)
            else:                       # smear: one column, dragged across the whole picture
                bent = x[..., w // 2: w // 2 + 1].expand(-1, -1, -1, w)
            return x * (1 - mask) + bent * mask, img
        return bend

    @torch.no_grad()
    def generate(self, p, output_path: str, preview_path: str, graft=None):
        """Draw one image. `p` holds the settings: StyleGANParams in server.py."""
        if self._G is None:
            raise RuntimeError("No model loaded.")
        plan = self._plan(p, graft)
        with self._altered(plan, p):
            self._render(plan, p, output_path, preview_path)

    def _render(self, plan, p, output_path, preview_path):
        """Make the image, then save it with a small preview."""
        # Half precision is very slow on a CPU, so use full precision there.
        # A wide canvas has already put any random grain in place, so it counts as steady.
        mode = "const" if p.noise_mode == "random" and p.canvas != "square" else p.noise_mode
        img = self._draw(plan, mode, fp32=self._device.type == "cpu")

        # "noise_strength" is the Contrast slider. It kept its old name so saved settings
        # still work. The network's own noise is noise_gain, in _altered().
        if p.noise_strength != 1.0:
            img = img * p.noise_strength

        img_np = (img.permute(0, 2, 3, 1) * 127.5 + 128).clamp(0, 255)
        img_np = img_np[0].to(torch.uint8).cpu().numpy()
        img_pil = PIL.Image.fromarray(img_np, "RGB")
        img_pil.save(output_path, "PNG")
        save_preview(img_pil, preview_path)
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
    def _w_spread(self, G) -> torch.Tensor:
        """How much W normally varies in this head. It differs a lot between heads, so
        prompts measure their steps in it. That way one step means the same everywhere."""
        if not hasattr(G, "w_spread"):
            z = np.random.RandomState(0).randn(1000, G.z_dim).astype(np.float32)
            label = torch.zeros([1000, G.c_dim], device=self._device)
            w = G.mapping(torch.from_numpy(z).to(self._device), label)
            G.w_spread = w[:, 0].std(0).mean()
        return G.w_spread

    @staticmethod
    def _clip_views(img: torch.Tensor, count: int, rng) -> torch.Tensor:
        """The whole image plus random close-ups. A change has to fit the words in all of
        them, so CLIP can't be satisfied by faint noise that nobody can see."""
        h, w = img.shape[2:]
        size = min(h, w)
        views = [torch.nn.functional.interpolate(img, size=(224, 224), mode="area")]
        for _ in range(count - 1):
            k = int(size * rng.uniform(0.5, 1.0))
            y, x = rng.randint(0, h - k + 1), rng.randint(0, w - k + 1)
            crop = img[:, :, y:y + k, x:x + k]
            view = torch.nn.functional.interpolate(
                crop, size=(224, 224), mode="area" if k >= 224 else "bilinear")
            views.append(view.flip(-1) if rng.rand() < 0.5 else view)
        return torch.cat(views)

    @torch.enable_grad()
    def generate_clip_guided(self, text_prompt: str, p, output_path: str, preview_path: str,
                             steps: int = 80, lr: float = 0.05, graft=None):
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

        plan = self._plan(p, graft)
        spread = self._w_spread(self._G)
        # One change for each block's rows of W. Neighbouring blocks share a row, so this
        # keeps them in step: row numbers follow the same order as in _plan().
        first = [0]
        for block, _ in plan[:-1]:
            first.append(first[-1] + block.num_conv)
        rows = first[-1] + plan[-1][1].shape[1]
        change = torch.zeros(1, rows, self._G.w_dim, device=self._device, requires_grad=True)
        changed = lambda: [(block, ws + change[:, n: n + ws.shape[1]] * spread)
                           for n, (block, ws) in zip(first, plan)]
        optimizer = torch.optim.Adam([change], lr=lr)
        rng = np.random.RandomState(p.seed % (2 ** 32))
        # Random noise would move the target on every step, so it is only used at the end.
        steady_noise = "const" if p.noise_mode == "random" else p.noise_mode

        print(f"[CLIP] '{text_prompt}': {steps} steps")
        with self._altered(plan, p):
            for step in range(steps):
                # Full strength at first, then settle over the last half.
                optimizer.param_groups[0]["lr"] = lr * min(1.0, 2 * (steps - step) / steps)
                img = self._draw(changed(), steady_noise, fp32=self._device.type != "cuda")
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
                self._render(changed(), p, output_path, preview_path)
