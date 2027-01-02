# backend/turrrbo_backend.spec
# How PyInstaller packs the backend. Built by scripts/build_sidecar.sh.
import importlib.util
from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_submodules

BACKEND = Path(SPECPATH)
VENDOR = BACKEND / "vendor" / "stylegan2"

# NVIDIA's code reads its own source files while loading a model, so it has to be
# included as plain .py files, in the same place inference.py looks for it.
datas = [(str(VENDOR / "LICENSE.txt"), "vendor/stylegan2"), (str(BACKEND / "assets" / "u2netp.onnx"), "assets")]
for name in ("legacy.py",):
    datas.append((str(VENDOR / name), "vendor/stylegan2"))
for pkg in ("dnnlib", "torch_utils", "training"):
    for f in (VENDOR / pkg).rglob("*"):
        if f.is_file() and "__pycache__" not in f.parts:
            datas.append((str(f), str(Path("vendor/stylegan2") / f.parent.relative_to(VENDOR))))

# collect_all also takes the compiled parts, which hiddenimports alone misses.
binaries = []
hiddenimports = ["requests", "timeit", "ctypes", "html", "glob", "fnmatch", "uuid", "pickle",
                 "PIL.Image", "PIL.PngImagePlugin"]
hiddenimports += collect_submodules("uvicorn")
packages = ["torch", "numpy", "onnxruntime"]
if importlib.util.find_spec("clip"):
    packages += ["clip", "torchvision", "ftfy", "regex"]
for p in packages:
    d, b, h = collect_all(p)
    datas += d; binaries += b; hiddenimports += h

# PyTorch's C++ headers and CMake files are only for compiling against it.
datas = [d for d in datas if not d[1].replace("\\", "/").startswith(("torch/include", "torch/share/cmake"))]

a = Analysis(
    [str(BACKEND / "api" / "server.py")],
    pathex=[str(BACKEND)],
    datas=datas, binaries=binaries, hiddenimports=hiddenimports,
    excludes=["tkinter", "matplotlib", "IPython", "tensorboard", "pytest"],
)
pyz = PYZ(a.pure)
# A folder, not one file. One file unpacks itself again at every start, and macOS then
# checks hundreds of brand-new files each time.
exe = EXE(pyz, a.scripts, exclude_binaries=True, name="turrrbo-backend", console=True, upx=False)
COLLECT(exe, a.binaries, a.datas, name="backend", upx=False)
