"""Writes THIRD_PARTY_LICENSES.txt: every open-source part inside the app, with its license.

Run `npm run licenses` after adding, removing or updating a dependency.
It reads the license files that come with the installed packages, so run `npm run setup` first.
"""
import hashlib
import importlib.metadata
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src-tauri/resources/licenses/THIRD_PARTY_LICENSES.txt"
TARGETS = ["aarch64-apple-darwin", "x86_64-pc-windows-msvc"]
IS_LICENSE = re.compile(r"(licen[cs]e|copying|notice|unlicense|copyright)", re.I)
# Installed here, but not inside the app: build tools, and NVIDIA's Linux libraries.
NOT_SHIPPED = re.compile(r"^(pip|wheel|altgraph|macholib|pefile|pywin32-ctypes|pyinstaller-hooks-contrib"
                         r"|nvidia-.*|cuda-.*|triton)$", re.I)
parts = []  # (name, license name, address, [texts])


def read(path):
    return Path(path).read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n").strip()


def python_packages():
    for dist in importlib.metadata.distributions():
        name, meta = dist.metadata["Name"], dist.metadata
        if NOT_SHIPPED.match(name):
            continue
        texts = [read(dist.locate_file(f)) for f in dist.files or []
                 if IS_LICENSE.search(f.name) and f.suffix not in (".py", ".pyc", ".pyi", ".h")]
        kind = meta.get("License-Expression") or meta.get("License") or ""
        if not kind or len(kind) > 60:
            kind = next((c.split(" :: ")[-1] for c in meta.get_all("Classifier") or [] if c.startswith("License")), "see below")
        urls = [u.split(", ", 1)[1] for u in meta.get_all("Project-URL") or []]
        parts.append((name, kind, meta.get("Home-page") or (urls or [f"https://pypi.org/project/{name}"])[0], texts))
    base = Path(sys.base_prefix)
    for path in (base / "LICENSE.txt", base / f"lib/python3.{sys.version_info.minor}/LICENSE.txt"):
        if path.exists():
            parts.append(("Python", "PSF-2.0", "https://www.python.org", [read(path)]))
            break


def npm_packages():
    for path, info in json.loads(read(ROOT / "package-lock.json"))["packages"].items():
        if path and not info.get("dev") and "@types/" not in path:
            folder = ROOT / path
            texts = [read(f) for f in sorted(folder.iterdir()) if f.is_file() and IS_LICENSE.search(f.name)]
            name = path.split("node_modules/")[-1]
            parts.append((name, info.get("license", ""), f"https://www.npmjs.com/package/{name}", texts))


def rust_packages():
    """Everything the window part of the app is compiled from, on Mac and Windows."""
    shipped = {}
    for target in TARGETS:
        data = json.loads(subprocess.run(
            ["cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", target],
            cwd=ROOT / "src-tauri", check=True, capture_output=True, text=True, encoding="utf-8").stdout)
        packages = {p["id"]: p for p in data["packages"]}
        nodes = {n["id"]: n for n in data["resolve"]["nodes"]}
        todo = [data["resolve"]["root"]]
        seen = set(todo)
        while todo:
            for dep in nodes[todo.pop()]["deps"]:
                if dep["pkg"] not in seen and any(k["kind"] is None for k in dep["dep_kinds"]):
                    seen.add(dep["pkg"])
                    todo.append(dep["pkg"])
        seen.discard(data["resolve"]["root"])
        shipped.update({i: packages[i] for i in seen})
    texts = {i: [read(f) for f in sorted(Path(p["manifest_path"]).parent.iterdir())
                 if f.is_file() and IS_LICENSE.search(f.name)] for i, p in shipped.items()}
    for i, p in shipped.items():
        found = texts[i]
        if not found:  # some packages keep the file only in their repository: use a sibling's
            found = next((texts[j] for j, q in shipped.items() if texts[j] and q["repository"] and q["repository"] == p["repository"]), [])
        who = ", ".join(re.sub(r"\s*<.*?>", "", a) for a in p["authors"])
        parts.append((p["name"], p["license"] or "", p["repository"] or f"https://crates.io/crates/{p['name']}",
                      found or [standard_text(p["license"] or "", who or f"the {p['name']} authors")]))


def standard_text(kind, who):
    """The standard text, for a package that names its license but doesn't include it."""
    if "MIT" in kind:
        return f"MIT License\n\nCopyright (c) {who}\n\n{MIT}"
    if "MPL-2.0" in kind:
        return "Mozilla Public License 2.0: https://www.mozilla.org/MPL/2.0/"
    return f"Copyright (c) {who}\n\n{kind}. The full text is below, under \"Apache License 2.0\"." if "Apache" in kind else ""


MIT = """Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE."""

python_packages()
npm_packages()
rust_packages()
apache = next(t for _, kind, _, texts in parts if kind == "Apache-2.0" for t in texts if "TERMS AND CONDITIONS" in t)
parts.append(("U2-Net, small version (cutouts)", "Apache-2.0", "https://github.com/xuebinqin/U-2-Net",
              ["By Xuebin Qin and others. The ONNX file comes from the rembg project (MIT), https://github.com/danielgatis/rembg", apache]))

missing = sorted(p[0] for p in parts if not any(p[3]))
if missing:
    sys.exit(f"No license text found for: {', '.join(missing)}")

merged = {}
for name, kind, url, texts in parts:
    merged.setdefault((name.lower(), kind), (name, kind, url, {}))[3].update({hashlib.sha1(re.sub(r"\s+", "", t).encode()).hexdigest(): t for t in texts if t})
entries = [merged[k] for k in sorted(merged)]
users, text_of = {}, {}
for name, kind, url, texts in entries:
    for key, text in texts.items():
        users.setdefault(key, []).append(name)
        text_of[key] = text

line = "=" * 80
out = [f"""TURRRBO: OTHER PEOPLE'S WORK

TURRRBO is built on the open-source projects below. Each keeps its own license.
Nothing here was changed. The source code is at the address next to each name.

Not in this list, because it has its own file: NVIDIA's StyleGAN2-ADA code and
models, for non-commercial use only. See NVIDIA_STYLEGAN2_ADA_LICENSE.txt.

Models aren't inside the app. They are downloaded when you choose them, from the
people who publish them. Eight are NVIDIA's, under the NVIDIA license. The
licenses of Forgery Wing, Phantom Atlas and Stain Field are not confirmed.

Made by scripts/licenses.py. Don't edit it by hand.

{line}
THE PROJECTS
{line}
"""]
out += [f"{name}  ({kind})\n    {url}" for name, kind, url, _ in entries]
out.append(f"\n{line}\nTHE LICENSES\n{line}")
for key in sorted(users, key=lambda k: users[k][0].lower()):
    out.append(f"\n{line}\n{', '.join(sorted(set(users[key]), key=str.lower))}\n{line}\n\n{text_of[key]}")
OUT.write_text("\n".join(out) + "\n", encoding="utf-8", newline="\n")
print(f"{len(entries)} projects, {len(users)} license texts: {OUT.relative_to(ROOT)}")
