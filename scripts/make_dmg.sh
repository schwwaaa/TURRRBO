#!/bin/bash
# scripts/make_dmg.sh — npm run make:dmg
# Signs the finished Mac app and puts it in a .dmg.
#
# The signature is "ad-hoc": free, and not tied to an Apple account. Without one that
# covers the whole app, macOS tells everyone who downloads TURRRBO that it "is damaged
# and can't be opened". With it, they can allow the app in Privacy & Security.
set -euo pipefail
cd "$(dirname "$0")/.."
APP="src-tauri/target/release/bundle/macos/TURRRBO.app"
DMG="src-tauri/target/release/bundle/dmg/TURRRBO_$(node -p 'require("./package.json").version').dmg"
[ -d "$APP" ] || { echo "There is no app yet. Run:  npm run tauri:build"; exit 1; }

[ -x src-tauri/binaries/backend/turrrbo-backend ] || { echo "There is no packed backend. Run:  npm run tauri:build"; exit 1; }

# Copied here and not by Tauri, because Tauri turns links into second copies.
rm -rf "$APP/Contents/Resources/backend"
ditto src-tauri/binaries/backend "$APP/Contents/Resources/backend"

echo "Before signing: $(codesign --verify --deep --strict "$APP" 2>&1 | head -n 1 || true)"
xattr -cr "$APP"
# The parts inside first, then the app around them.
find "$APP/Contents/Resources/backend" -type f \( -name "*.dylib" -o -name "*.so" -o -perm -u+x \) -print0 |
  while IFS= read -r -d '' f; do if file -b "$f" | grep -q Mach-O; then printf '%s\0' "$f"; fi; done |
  xargs -0 codesign --force --sign -
codesign --force --sign - "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"

STAGING=$(mktemp -d)
trap 'rm -rf "$STAGING"' EXIT
ditto "$APP" "$STAGING/TURRRBO.app"
ln -s /Applications "$STAGING/Applications"
mkdir -p "$(dirname "$DMG")"
hdiutil create -volname TURRRBO -srcfolder "$STAGING" -ov -format UDZO "$DMG"
echo "Built: $DMG"
