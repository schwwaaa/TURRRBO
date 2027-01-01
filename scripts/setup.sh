#!/bin/bash
# scripts/setup.sh — run once after cloning:  npm run setup
# Installs everything git leaves out. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."

STYLEGAN_COMMIT="d72cc7d041b42ec8e806021a205ed9349f87c6a4"
VENDOR="backend/vendor/stylegan2"
PY="backend/env/bin/python3"
case "$(uname -s)" in MINGW*|MSYS*) PY="backend/env/Scripts/python.exe";; esac

echo "[1/4] Frontend packages"
npm install --no-fund --no-audit

echo "[2/4] Python environment (backend/env)"
if ! "$PY" -c "import sys; sys.exit(0 if (3,10) <= sys.version_info[:2] <= (3,12) else 1)" 2>/dev/null; then
    BASE=""
    for c in python3.10 python3.11 python3.12 python \
             "$HOME"/.pyenv/versions/3.1[0-2].*/bin/python3 \
             /opt/homebrew/bin/python3.1[0-2] /usr/local/bin/python3.1[0-2]; do
        if "$c" -c "import sys; sys.exit(0 if (3,10) <= sys.version_info[:2] <= (3,12) else 1)" 2>/dev/null; then
            BASE="$c"; break
        fi
    done
    if [ -z "$BASE" ]; then
        echo "Python 3.10, 3.11 or 3.12 is needed and none was found."
        echo "Install it with:  brew install python@3.10"
        echo "Then run:         npm run setup"
        exit 1
    fi
    if [ -e backend/env ]; then
        echo "backend/env exists but doesn't work (wrong Python, or the project was moved)."
        echo "Delete the backend/env folder, then run:  npm run setup"
        exit 1
    fi
    "$BASE" -m venv backend/env
fi
"$PY" -m pip install --quiet --upgrade pip "setuptools<81" wheel
"$PY" -m pip install --quiet -r backend/requirements.txt

echo "[3/4] StyleGAN2 code from NVIDIA"
if [ ! -f "$VENDOR/legacy.py" ]; then
    git clone --quiet https://github.com/NVlabs/stylegan2-ada-pytorch.git "$VENDOR"
    git -C "$VENDOR" checkout --quiet "$STYLEGAN_COMMIT"
fi

echo "[4/4] CLIP (text prompts)"
"$PY" -c "import clip" 2>/dev/null || \
    "$PY" -m pip install --quiet --no-build-isolation git+https://github.com/openai/CLIP.git

echo
echo "Setup done. Check it with:  npm run check"
