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
    xattr -dr com.apple.quarantine "$installed"
    # Started directly, so its messages end up in the log and TURRRBO_DEVICE is passed on.
    /Applications/TURRRBO.app/Contents/MacOS/TURRRBO > app.log 2>&1 &
    shot() { screencapture -x screenshot.png; }
    quit() { osascript -e 'quit app "TURRRBO"'; }
    ;;
  MINGW*|MSYS*)
    installer=$(ls src-tauri/target/release/bundle/nsis/*.exe)
    powershell -Command "Start-Process -Wait -FilePath '$installer' -ArgumentList '/S'"
    app="$(cygpath "$LOCALAPPDATA")/TURRRBO/TURRRBO.exe"
    [ -f "$app" ] || { echo "Not installed where expected:"; ls "$(cygpath "$LOCALAPPDATA")/TURRRBO" || true; exit 1; }
    installed="$(dirname "$app")"
    "$app" > app.log 2>&1 &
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

for i in $(seq 120); do up && break; sleep 2; done
if ! up; then echo "  FAIL  the installed app's backend didn't start"; cat app.log; shot || true; exit 1; fi
echo "  ok    the installed app started its backend ($(curl -fsS "$HEALTH"))"
sleep 12
shot || echo "  (no screenshot)"
quit
for i in $(seq 15); do up || break; sleep 1; done
if up; then echo "  FAIL  the backend kept running after quitting"; cat app.log; exit 1; fi
echo "  ok    quitting the app stopped the backend"
