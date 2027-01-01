#!/usr/bin/env python3
"""
scripts/check.py — tests the whole backend without the real model.

    npm run check                                  test the Python code
    python scripts/check.py --binary <file>        test the packed backend

It builds a tiny StyleGAN2 network with random weights (64 px, so the pictures
are only noise), serves it from a small local web server, then starts the real
backend and uses it like the app does: download models, generate images.
Nothing touches the real model or your turrrbo_outputs folder.

What it can't tell you: how the real model looks, or whether NVIDIA's download
address works. For that, run the app.
"""

import argparse
import http.server
import os
import pickle
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import numpy as np
import requests
import torch
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend" / "vendor" / "stylegan2"))

FIRST, SECOND = "ffhq_1024", "maps_1024"
passed = 0
sys.stdout.reconfigure(encoding="utf-8")


def check(name, ok, detail=""):
    global passed
    if not ok:
        raise SystemExit(f"  FAIL  {name}  {detail}")
    passed += 1
    print(f"  ok    {name}")


def tiny_model(path, seed=0):
    from training.networks import Generator
    torch.manual_seed(seed)
    G = Generator(z_dim=64, c_dim=0, w_dim=64, img_resolution=64, img_channels=3,
                  mapping_kwargs={"num_layers": 2},
                  synthesis_kwargs={"channel_base": 1024, "channel_max": 32})
    G = G.eval().requires_grad_(False)
    G.mapping.w_avg.copy_(torch.randn(64) * 0.1)
    for name, p in G.synthesis.named_parameters():    # untrained networks start without noise
        if name.endswith("noise_strength"):
            p.fill_(0.1)
    # The loader expects the same entries as in a real StyleGAN2 file.
    path.write_bytes(pickle.dumps({"G": G, "D": G, "G_ema": G,
                                   "training_set_kwargs": None, "augment_pipe": None}))
    return G


def tiny_clip(path):
    """A tiny CLIP with random weights, saved the way OpenAI saves the real one."""
    from clip.model import CLIP
    torch.manual_seed(0)
    model = CLIP(embed_dim=32, image_resolution=224, vision_layers=1, vision_width=64,
                 vision_patch_size=32, context_length=77, vocab_size=49408,
                 transformer_width=64, transformer_heads=1, transformer_layers=1).eval()
    example = (torch.zeros(1, 3, 224, 224), torch.zeros(1, 77, dtype=torch.long))
    torch.jit.save(torch.jit.trace(model, example, check_trace=False), str(path))


class ModelServer(http.server.BaseHTTPRequestHandler):
    data = b""
    other = b""                                    # served for every model but the first
    mode = "ok"
    ranges = []

    def do_GET(self):
        cls = type(self)
        if cls.mode == "missing":
            self.send_error(404)
            return
        body, start = cls.data if FIRST in self.path else cls.other, 0
        if cls.mode == "html":
            body = b"<html>not a model</html>" * 100
        rng = self.headers.get("Range")
        if rng and self.headers.get("If-Range") == '"v1"' and cls.mode != "html":
            start = int(rng.split("=")[1].rstrip("-"))
            cls.ranges.append(start)
        self.send_response(206 if start else 200)
        self.send_header("Content-Length", str(len(body) - start))
        self.send_header("ETag", '"v1"')
        self.end_headers()
        out = body[start:]
        if cls.mode == "drop":                      # lose the connection halfway
            out = out[:len(out) // 2]
        try:
            for i in range(0, len(out), 65536):
                self.wfile.write(out[i:i + 65536])
                if cls.mode == "slow":
                    time.sleep(0.2)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *a):
        pass


def stop(proc):
    """Stop the backend the way the app does (see src-tauri/src/sidecar.rs)."""
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True)
    else:
        proc.terminate()


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def run(binary):
    tmp = Path(tempfile.mkdtemp(prefix="turrrbo-check-"))
    G = tiny_model(tmp / "tiny.pkl")
    # Zeros after a pickle are ignored. They make the file big enough to interrupt.
    ModelServer.data = (tmp / "tiny.pkl").read_bytes() + bytes(4_000_000)
    tiny_model(tmp / "tiny2.pkl", seed=1)
    ModelServer.other = (tmp / "tiny2.pkl").read_bytes()
    tiny_clip(tmp / "clip.pt")
    web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), ModelServer)
    threading.Thread(target=web.serve_forever, daemon=True).start()

    port = free_port()
    base = f"http://127.0.0.1:{port}"
    cmd = [str(Path(binary).resolve())] if binary else \
          [sys.executable, "-u", str(ROOT / "backend/api/server.py")]
    cmd += ["--port", str(port), "--models-dir", str(tmp / "models"),
            "--presets-dir", str(tmp / "presets"),
            "--clip-model", str(tmp / "clip.pt"),
            "--model-base-url", f"http://127.0.0.1:{web.server_address[1]}"]
    log = open(tmp / "backend.log", "w+", encoding="utf-8", errors="replace")
    env = {**os.environ, "HOME": str(tmp), "USERPROFILE": str(tmp), "NO_PROXY": "127.0.0.1"}
    http_ = requests.Session()
    http_.trust_env = False
    proc = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT, env=env)

    def get(path): return http_.get(base + path, timeout=120).json()
    def post(path, body=None): return http_.post(base + path, json=body, timeout=300).json()

    def status(id=FIRST):
        return next(m for m in get("/catalog") if m["id"] == id)

    def finish_download(id=FIRST):
        for _ in range(300):
            s = status(id)
            if s["state"] != "downloading":
                return s
            time.sleep(0.1)
        raise SystemExit("  FAIL  download never finished")

    def generate(route="none", model=FIRST, prompt=None, **params):
        r = post("/generate", {"model_id": model, "style_route": route,
                               "text_prompt": prompt, "clip_steps": 10,
                               "output_dir": str(tmp / "out"), "params": {"seed": 1, **params}})
        if not r["ok"]:
            raise SystemExit(f"  FAIL  generate {route} {params}: {r['error']}")
        return np.asarray(Image.open(r["output_image"]).convert("RGB")).astype(int)

    try:
        t0 = time.time()
        while True:
            if proc.poll() is not None:
                raise SystemExit("  FAIL  the backend quit while starting")
            try:
                if get("/health")["healthy"]:
                    break
            except requests.RequestException:
                pass
            if time.time() - t0 > 180:
                raise SystemExit("  FAIL  the backend didn't start within 3 minutes")
            time.sleep(0.2)
        check(f"backend starts ({time.time() - t0:.1f}s)", True)
        catalog = get("/catalog")
        check("all 11 models are offered, none downloaded yet",
              len(catalog) == 11 and all(m["state"] == "missing" for m in catalog) and get("/models") == [])

        ModelServer.mode = "missing"
        post(f"/models/{FIRST}/download"); s = finish_download()
        check("a server error is reported", s["state"] == "error" and "404" in s["error"], s)
        ModelServer.mode = "html"
        post(f"/models/{FIRST}/download"); s = finish_download()
        check("a web page is not accepted as a model", s["state"] == "error" and s["downloaded"] == 0, s)
        ModelServer.mode = "drop"
        post(f"/models/{FIRST}/download"); s = finish_download()
        check("a lost connection keeps the partial file", s["state"] == "error" and s["downloaded"] > 0, s)
        ModelServer.mode = "slow"
        post(f"/models/{FIRST}/download"); time.sleep(0.7); s = post(f"/models/{FIRST}/cancel")
        check("cancel stops the download", s["state"] == "missing" and s["downloaded"] > 0, s)
        ModelServer.mode = "ok"; ModelServer.ranges.clear()
        post(f"/models/{FIRST}/download"); s = finish_download()
        check("download continues where it stopped", s["state"] == "ready" and ModelServer.ranges, s)
        saved = next((tmp / "models" / FIRST).glob("*.pkl"))
        check("the finished file is identical", saved.read_bytes() == ModelServer.data)
        check("the model appears in the app's list", [m["id"] for m in get("/models")] == [FIRST])

        img = generate()
        check("an image is generated", img.shape == (64, 64, 3) and img.std() > 1, img.shape)
        check("the same seed gives the same image", np.array_equal(img, generate()))
        check("a different seed gives a different image", not np.array_equal(img, generate(seed=2)))

        post(f"/models/{SECOND}/download"); s = finish_download(SECOND)
        check("a second model downloads next to the first",
              s["state"] == "ready" and sorted(m["id"] for m in get("/models")) == [FIRST, SECOND])
        check("switching models changes the image, and back again",
              not np.array_equal(img, generate(model=SECOND)) and np.array_equal(img, generate()))

        # Split truncation, compared with the same image worked out separately.
        z = torch.from_numpy(np.random.RandomState(1).randn(1, 64).astype(np.float32))
        with torch.no_grad():
            w = G.mapping(z, None)
            avg = G.mapping.w_avg
            psi = torch.tensor([0.3 if i < 4 else 1.2 if i >= 8 else 0.7 for i in range(G.num_ws)])
            w = avg + (w - avg) * psi[None, :, None]
            want = (G.synthesis(w, noise_mode="const") * 127.5 + 128).clamp(0, 255)
        want = want[0].permute(1, 2, 0).to(torch.uint8).numpy().astype(int)
        got = generate(truncation_psi=0.7, coarse_psi=0.3, fine_psi=1.2)
        check("split truncation uses the values on the sliders", abs(got - want).max() <= 2, abs(got - want).max())
        same = generate(truncation_psi=0.7, coarse_psi=0.7, fine_psi=0.7)
        check("split truncation equal to ψ changes nothing", abs(same - img).max() <= 2, abs(same - img).max())

        guided = generate(prompt="melting wax face, neon decay")
        check("a text prompt works and changes the image", abs(guided - img).mean() > 1)
        check("a different prompt gives a different image",
              not np.array_equal(guided, generate(prompt="cold blue concrete")))
        check("mix seed and split truncation still work with a prompt",
              not np.array_equal(guided, generate(prompt="melting wax face, neon decay", mix_seed=5))
              and not np.array_equal(guided, generate(prompt="melting wax face, neon decay", fine_psi=1.4)))

        opposite = generate(truncation_psi=-0.7)
        check("a negative ψ gives a different image", not np.array_equal(opposite, img))
        for mode in ("invert", "rotate", "mirror"):
            bent = generate(bend_mode=mode, bend_layer=16, bend_amount=0.5)
            check(f"bend: {mode} changes the image", abs(bent - img).mean() > 1)
        check("more noise changes the image", not np.array_equal(generate(noise_gain=8), img))
        check("one layer can be changed alone",
              not np.array_equal(generate(layer_weights=[1, 1, 1, 1, 1, 3, 1, 1, 1, 1]), img))
        check("bending works together with a prompt",
              not np.array_equal(guided, generate(prompt="melting wax face, neon decay", bend_mode="invert")))
        for mode in ("stretch", "shift", "smear"):
            bent = generate(bend_mode=mode, bend_layer=16, bend_amount=0.8)
            check(f"bend: {mode} changes the image", abs(bent - img).mean() > 1)
        once = generate(bend_mode="invert", bend_layer=8, bend_amount=0.5)
        check("a second bend adds to the first",
              not np.array_equal(once, generate(bend_mode="invert", bend_layer=8, bend_amount=0.5,
                                                bend2_mode="rotate", bend2_layer=32, bend2_amount=0.5)))

        far = lambda **p: abs(generate(**p) - img).mean()
        near, mid, stranger = (far(mutate=m, mutate_seed=7) for m in (0.1, 0.4, 1))
        check("mutate drifts further the more you turn it up", 0 < near < mid < stranger, (near, mid, stranger))
        check("a full mutation is the other seed", np.array_equal(generate(mutate=1, mutate_seed=7), generate(seed=7)))
        cousin = generate(mutate=0.3, mutate_seed=7)
        check("a cousin that was made the parent looks the same", np.array_equal(cousin, generate(drift=[[7, 0.3]])))
        whole = list(range(G.num_ws))
        check("mix amount goes from none of the second seed to all of it",
              np.array_equal(img, generate(mix_seed=2, mix_layers=whole, mix_amount=0))
              and np.array_equal(generate(seed=2), generate(mix_seed=2, mix_layers=whole, mix_amount=1))
              and not np.array_equal(img, generate(mix_seed=2, mix_layers=whole, mix_amount=0.5)))

        shapes = [generate(canvas=c, canvas_fill=f, noise_mode=n, bend_mode="rotate", bend_layer=16).shape[:2]
                  for c, f, n in (("wide", "grow", "const"), ("panorama", "repeat", "random"), ("tall", "pull", "none"))]
        check("wide, panorama and tall images have the right shape", shapes == [(64, 128), (64, 192), (128, 64)], shapes)
        check("a prompt works on a wide canvas", generate(prompt="neon decay", canvas="wide").shape == (64, 128, 3))

        grafted = generate(graft_model=SECOND, graft_layer=16)
        check("a graft differs from both heads", not np.array_equal(grafted, img)
              and not np.array_equal(grafted, generate(model=SECOND)))
        check("a graft works with a prompt and a wide canvas",
              generate(prompt="neon decay", graft_model=SECOND, graft_layer=16, canvas="wide").shape == (64, 128, 3))
        r = post("/generate", {"model_id": FIRST, "params": {"graft_model": "lsun_cars_512"}, "output_dir": str(tmp / "out")})
        check("grafting a head that isn't downloaded is explained", not r["ok"] and "downloaded" in r["error"], r)
        check("bends, grafts, canvases and noise leave no trace on the next image", np.array_equal(generate(), img))

        r = post("/generate", {"model_id": FIRST, "params": {"seed": 1}, "output_dir": str(tmp / "out")})
        disc = np.full((400, 400, 3), 235, np.uint8)
        yy, xx = np.mgrid[:400, :400]
        disc[(xx - 230) ** 2 + (yy - 200) ** 2 < 90 ** 2] = (190, 30, 40)
        Image.fromarray(disc).save(r["output_image"])    # a picture with an obvious subject
        cut = post("/cutout", {"run_id": r["run_id"]})
        shape = Image.open(cut["path"]) if cut["ok"] else None
        check("cutout finds the subject and clears the rest",
              shape and shape.mode == "RGBA" and 170 < shape.width < 240 and 170 < shape.height < 240
              and shape.getpixel((shape.width // 2, shape.height // 2))[3] == 255 and shape.getpixel((2, 2))[3] == 0, cut)
        check("cutting out an unknown image is an error", not post("/cutout", {"run_id": "nope"})["ok"])

        routes = get("/style-routes")
        for r in routes:
            generate(r["id"], mix_seed=5)
        check(f"all {len(routes)} style routes generate", True)
        templates = get("/templates")
        for t in templates:
            generate(t["style_route"], **t["params"])
        check(f"all {len(templates)} templates generate", True)

        stop(proc)
        proc.wait(timeout=10)
        gone = False
        try:
            get("/health")
        except requests.RequestException:
            gone = True
        check("the backend stops when the app quits", gone)
    except BaseException:
        log.flush(); log.seek(0)
        print("\n--- last lines from the backend ---\n" + "".join(log.readlines()[-40:]))
        raise
    finally:
        if proc.poll() is None:
            stop(proc)
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        log.close()
    import shutil
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"\nAll {passed} checks passed.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--binary", help="test this packed backend instead of the Python code")
    run(ap.parse_args().binary)
