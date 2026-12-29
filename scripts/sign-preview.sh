#!/bin/bash
# Local ad hoc signature for the developer's own build. No Developer ID needed.
set -euo pipefail
cd "$(dirname "$0")"
app="$PWD/Gnode.app"
test -f "$app/Contents/Resources/app.asar"
find "$app/Contents/Resources/app.asar.unpacked" -type f -name '*.node' -exec /usr/bin/codesign --force --sign - {} \;
/usr/bin/codesign --force --sign - "$app"
/usr/bin/codesign --verify --deep --strict "$app"
echo "Gnode is prepared for local testing on this Mac."
