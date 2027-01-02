#!/bin/bash
# scripts/try_installer.sh — used by the automated builds. Installs the finished app,
# checks its license files, opens it, waits for its backend, takes a screenshot, quits, and checks that the
# backend stopped too. Not meant for your own computer: it installs and quits TURRRBO.
set -euo pipefail
cd "$(dirname "$0")/.."
HEALTH="http://127.0.0.1:47474/health"
up() { curl -fsS -m 2 "$HEALTH" >/dev/null 2>&1; }

if up; then echo "Something is already using port 47474."; exit 1; fi

case "$(uname -s)" in
  Darwin)
    hdiutil attach -quiet -nobrowse -mountpoint /tmp/turrrbo-dmg src-tauri/target/release/bundle/dmg/*.dmg
    cp -R /tmp/turrrbo-dmg/TURRRBO.app /Applications/
    hdiutil detach -quiet /tmp/turrrbo-dmg
    installed="/Applications/TURRRBO.app"
    # A downloaded app whose signature doesn't cover all of it is "damaged" to macOS.
    if ! codesign --verify --deep --strict --verbose=2 "$installed"; then
      echo "  FAIL  macOS would call the downloaded app damaged"; exit 1
    fi
    echo "  ok    the app's signature covers all of it"
    # What macOS thinks of it as a download. "rejected" is expected without an Apple account.
    xattr -w com.apple.quarantine "0081;00000000;Safari;" "$installed"
    spctl --assess --type execute -vv "$installed" || true
    # After someone allows the app, the files inside it still carry the download mark.
    xattr -r -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;" "$installed"
    xattr -w com.apple.quarantine "01c3;$(printf %x "$(date +%s)");Safari;" "$installed"
    open_app() { /Applications/TURRRBO.app/Contents/MacOS/TURRRBO > app.log 2>&1 & }
    log="$HOME/Library/Application Support/art.turrrbo.app/backend.log"
    # Started directly, so its messages end up in the log and TURRRBO_DEVICE is passed on.
    shot() { screencapture -x screenshot.png; }
    quit() { osascript -e 'quit app "TURRRBO"'; }
    ;;
  MINGW*|MSYS*)
    installer=$(ls src-tauri/target/release/bundle/nsis/*.exe)
    powershell -Command "Start-Process -Wait -FilePath '$installer' -ArgumentList '/S'"
    app="$(cygpath "$LOCALAPPDATA")/TURRRBO/TURRRBO.exe"
    [ -f "$app" ] || { echo "Not installed where expected:"; ls "$(cygpath "$LOCALAPPDATA")/TURRRBO" || true; exit 1; }
    installed="$(dirname "$app")"
    open_app() { "$app" > app.log 2>&1 & }
    log="$(cygpath "$APPDATA")/art.turrrbo.app/backend.log"
    shot() { powershell -Command "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; \$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; \$i=New-Object Drawing.Bitmap \$b.Width,\$b.Height; [Drawing.Graphics]::FromImage(\$i).CopyFromScreen(0,0,0,0,\$i.Size); \$i.Save('screenshot.png')"; }
    quit() { MSYS_NO_PATHCONV=1 taskkill /IM TURRRBO.exe; }
    ;;
  *) echo "Only for Mac and Windows."; exit 1;;
esac

# The licenses of everything inside have to be in the installed app.
for file in LICENSE NVIDIA_STYLEGAN2_ADA_LICENSE.txt THIRD_PARTY_LICENSES.txt; do
  found=$(find "$installed" -type f -name "$file" -size +0 | head -n 1)
  [ -n "$found" ] || { echo "  FAIL  $file isn't in the installed app"; exit 1; }
  echo "  ok    license file: $found"
done

give_up() { echo "  FAIL  $1"; cat app.log "$log" || true; shot || true; exit 1; }

began=$(date +%s)
open_app
for i in $(seq 120); do up && break; sleep 1; done
up || give_up "the installed app's backend didn't start"
echo "  ok    the installed app started its backend in $(($(date +%s) - began)) seconds ($(curl -fsS "$HEALTH"))"
sleep 12
shot || echo "  (no screenshot)"
quit
for i in $(seq 15); do up || break; sleep 1; done
if up; then give_up "the backend kept running after quitting"; fi
echo "  ok    quitting the app stopped the backend"

rm -f "$log"   # the first start wrote one too
# Another program has the usual port and never answers. TURRRBO has to start anyway.
node -e 'require("net").createServer(() => {}).listen(47474, "127.0.0.1")' &
blocker=$!
sleep 2
began=$(date +%s)
open_app
for i in $(seq 120); do grep -q "GET /catalog.* 200" "$log" 2>/dev/null && break; sleep 1; done
grep -q "GET /catalog.* 200" "$log" || give_up "the app didn't start while its port was taken"
echo "  ok    with its port taken, the app used another one and showed the heads in $(($(date +%s) - began)) seconds"
quit
kill "$blocker"
