#!/bin/zsh
set -eu
cd "$(dirname "$0")"
app="../Entertainment.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp Cinema.html Menu.html Sports.html SportsGuard.js PlayerOverlays.js InputPanel.js StartMatch.js "$app/Contents/Resources/"
cp Info.plist "$app/Contents/"
if [[ -f Entertainment.icns ]]; then cp Entertainment.icns "$app/Contents/Resources/"; fi
swiftc -target arm64-apple-macosx14.0 -swift-version 5 main.swift Cinema.swift Sports.swift EmbeddedAccess.swift -o "$app/Contents/MacOS/Entertainment"
if [[ "${1:-}" == "--provision" ]]; then
  swift Seal.swift "$app"
else
  codesign --force --sign - "$app"
fi
