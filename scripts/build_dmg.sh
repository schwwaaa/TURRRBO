#!/bin/bash
# scripts/build_dmg.sh — the whole release build in one go.
# The models aren't in the .dmg: the app downloads them.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run check
npm run tauri:build
npm run make:dmg
