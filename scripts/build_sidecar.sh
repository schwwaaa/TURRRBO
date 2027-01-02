#!/bin/bash
# scripts/build_sidecar.sh — npm run sidecar
# Packs the Python backend into one folder, src-tauri/binaries/backend, and proves
# the packed backend works by making images with it. Fails if any step fails.
set -euo pipefail
cd "$(dirname "$0")/.."

PY="backend/env/bin/python3"; EXE=""
case "$(uname -s)" in MINGW*|MSYS*) PY="backend/env/Scripts/python.exe"; EXE=".exe";; esac
TARGET="src-tauri/binaries/backend/turrrbo-backend$EXE"

[ -x "$PY" ] || { echo "backend/env is missing. Run:  npm run setup"; exit 1; }
[ -f backend/vendor/stylegan2/legacy.py ] || { echo "StyleGAN2 code is missing. Run:  npm run setup"; exit 1; }
"$PY" -c "import PyInstaller" 2>/dev/null || "$PY" -m pip install --quiet "pyinstaller>=6.4,<7"

"$PY" -m PyInstaller --clean --noconfirm --log-level WARN \
    --distpath src-tauri/binaries \
    --workpath build/pyinstaller \
    backend/turrrbo_backend.spec

echo "Testing the packed backend..."
"$PY" scripts/check.py --binary "$TARGET"
echo "Built: $TARGET ($(du -sh src-tauri/binaries/backend | cut -f1))"
