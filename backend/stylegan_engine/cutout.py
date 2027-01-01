"""
backend/stylegan_engine/cutout.py
Cuts the subject out of a finished image and leaves the rest transparent, for collage.

Uses U²-Net's small version (backend/assets/u2netp.onnx, 4.6 MB, Apache 2.0). It was
trained to find the thing you would look at first, so it works on faces, animals, cars
and buildings, and finds nothing in a map or a tissue slide.
"""

from pathlib import Path

import numpy as np
import PIL.Image

MODEL = Path(__file__).parent.parent / "assets" / "u2netp.onnx"
_session = None


def _find_subject(image: PIL.Image.Image) -> np.ndarray:
    """How much each pixel belongs to the subject, from 0 to 1."""
    global _session
    if _session is None:
        import onnxruntime
        _session = onnxruntime.InferenceSession(str(MODEL), providers=["CPUExecutionProvider"])
    # The model wants 320x320 and these exact averages: they come from its training photos.
    small = np.asarray(image.resize((320, 320), PIL.Image.LANCZOS)).astype(np.float32)
    small = small / max(small.max(), 1.0)
    small = (small - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    found = _session.run(None, {_session.get_inputs()[0].name: small.transpose(2, 0, 1)[None].astype(np.float32)})
    mask = PIL.Image.fromarray((found[0][0, 0].clip(0, 1) * 255).astype(np.uint8))
    return np.asarray(mask.resize(image.size, PIL.Image.BICUBIC)).astype(np.float32) / 255


def cut_out(source, target) -> None:
    """Save the subject of `source` as a transparent PNG, trimmed to its edges."""
    image = PIL.Image.open(source).convert("RGB")
    mask = _find_subject(image)
    # The edge is soft by nature. Steepen it, so the background doesn't stay on as haze.
    mask = ((mask - 0.3) / 0.45).clip(0, 1)
    mask = mask * mask * (3 - 2 * mask)
    if (mask > 0.5).mean() < 0.02:
        raise ValueError("There's nothing in this image that stands out enough to cut out.")
    alpha = PIL.Image.fromarray((mask * 255).astype(np.uint8))
    image.putalpha(alpha)
    left, top, right, bottom = alpha.point(lambda v: 255 if v > 12 else 0).getbbox()
    edge = max(image.size) // 100
    image.crop((max(0, left - edge), max(0, top - edge),
                min(image.width, right + edge), min(image.height, bottom + edge))).save(target, "PNG")
