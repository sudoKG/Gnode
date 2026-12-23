#!/usr/bin/env bash
set -euo pipefail
runtime="$PWD/.cache/runtime/node_modules/node-linux-x64/bin/node"
"$runtime" scripts/host-build.cjs
chmod +x release/0.4.10/gnode-host-linux-x64
GNODE_BIND=127.0.0.1 GNODE_SELF_TEST=1 GNODE_DATA="$(mktemp -d)" release/0.4.10/gnode-host-linux-x64 | sed -n '1p'
"$runtime" --test test/*.test.cjs
stage="$(mktemp -d)"
root="$stage/opt/gnode"
mkdir -p "$root" "$stage/DEBIAN" "$stage/usr/share/applications" "$stage/usr/share/icons/hicolor/512x512/apps"
unzip -q .cache/electron-linux.zip -d "$root"
mv "$root/electron" "$root/gnode"
cp release/0.4.10/win-unpacked/resources/app.asar "$root/resources/"
cp -r release/0.4.10/win-unpacked/resources/app.asar.unpacked "$root/resources/"
cp dist/icon.png "$stage/usr/share/icons/hicolor/512x512/apps/gnode.png"
cat >"$stage/DEBIAN/control" <<'END'
Package: gnode-desktop
Version: 0.4.10
Architecture: amd64
Section: net
Priority: optional
Maintainer: gnode contributors <maintainers@example.invalid>
Depends: libgtk-3-0, libnss3, libxss1, libasound2, libgbm1, libatk-bridge2.0-0, libsecret-1-0, libx11-xcb1, libxrandr2, libnotify4
Description: gnode encrypted chat and community hosting
END
cat >"$stage/usr/share/applications/gnode.desktop" <<'END'
[Desktop Entry]
Type=Application
Name=gnode
Icon=gnode
Exec=/opt/gnode/gnode %u
Terminal=false
Categories=Network;Chat;
MimeType=x-scheme-handler/gnode;
END
chmod 4755 "$root/chrome-sandbox"
chmod 755 "$stage" "$stage/opt" "$root" "$root/gnode"
dpkg-deb --root-owner-group -Zgzip -z4 --build "$stage" release/0.4.10/gnode-desktop-0.4.10-amd64.deb
dpkg-deb --info release/0.4.10/gnode-desktop-0.4.10-amd64.deb
ldd "$root/gnode" | grep 'not found' || true
