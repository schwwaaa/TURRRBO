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

echo "Before signing: $(codesign --verify --deep --strict "$APP" 2>&1 | head -n 1 || true)"
xattr -cr "$APP"
# The parts inside first, then the app around them.
codesign --force --sign - "$APP/Contents/MacOS/turrrbo-backend"
codesign --force --sign - "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"

STAGING=$(mktemp -d)
trap 'rm -rf "$STAGING"' EXIT
ditto "$APP" "$STAGING/TURRRBO.app"
ln -s /Applications "$STAGING/Applications"
mkdir -p "$(dirname "$DMG")"
hdiutil create -volname TURRRBO -srcfolder "$STAGING" -ov -format UDZO "$DMG"
echo "Built: $DMG"
