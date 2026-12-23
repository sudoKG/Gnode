#!/usr/bin/env bash
set -euo pipefail
runtime="$PWD/.cache/runtime/node_modules/node-linux-x64/bin/node"
version=$("$runtime" -p 'require("./package.json").version')
dest="$PWD/release/$version"
if [[ "${1:-}" != "--desktop" ]]; then
  "$runtime" scripts/host-build.cjs
  chmod +x "$dest/gnode-host-linux-x64"
  GNODE_BIND=127.0.0.1 GNODE_SELF_TEST=1 GNODE_DATA="$(mktemp -d)" "$dest/gnode-host-linux-x64" | sed -n '1p'
  "$runtime" --test test/*.test.cjs
fi
checksum=$("$runtime" -p "require('./node_modules/electron/checksums.json')['electron-v'+require('./node_modules/electron/package.json').version+'-linux-x64.zip']")
echo "$checksum  .cache/electron-linux.zip" | sha256sum -c -
if [[ ! -f .cache/runtime-x86_64 ]]; then
  curl -fsSL https://github.com/AppImage/type2-runtime/releases/download/continuous/runtime-x86_64 -o .cache/runtime-x86_64
fi
echo '617aa77314d57c8b8e4fae9c3f0b35af7b30d5529cb69e98f64f92510ed98a46  .cache/runtime-x86_64' | sha256sum -c -
stage="$(mktemp -d)"
root="$stage/opt/gnode"
mkdir -p "$root" "$stage/DEBIAN" "$stage/usr/share/applications" "$stage/usr/share/icons/hicolor/512x512/apps"
unzip -q .cache/electron-linux.zip -d "$root"
mv "$root/electron" "$root/gnode"
cp -r "$dest/win-unpacked/resources/app.asar" "$dest/win-unpacked/resources/app.asar.unpacked" "$root/resources/"
cp dist/icon.png "$stage/usr/share/icons/hicolor/512x512/apps/gnode.png"
cat >"$stage/DEBIAN/control" <<END
Package: gnode-desktop
Version: $version
Architecture: amd64
Section: net
Priority: optional
Maintainer: Gnode contributors <sudoKG@users.noreply.github.com>
Depends: libgtk-3-0, libnss3, libxss1, libasound2t64 | libasound2, libgbm1, libatk-bridge2.0-0, libsecret-1-0, libx11-xcb1, libxrandr2, libnotify4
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
dpkg-deb --root-owner-group -Zgzip -z4 --build "$stage" "$dest/gnode-desktop-$version-amd64.deb"
cp dist/icon.png "$root/gnode.png"
sed 's|Exec=/opt/gnode/gnode|Exec=gnode|' "$stage/usr/share/applications/gnode.desktop" > "$root/gnode.desktop"
cat > "$root/AppRun" <<'END'
#!/bin/sh
exec "$APPDIR/gnode" "$@"
END
chmod 755 "$root/AppRun" "$root/chrome-sandbox"
ln -s gnode.png "$root/.DirIcon"
out="$dest/gnode-$version-x86_64.AppImage"
mksquashfs "$root" "$out" -offset "$(stat -c%s .cache/runtime-x86_64)" -noappend -all-root -comp zstd -no-progress -quiet
dd if=.cache/runtime-x86_64 of="$out" bs=1M conv=notrunc status=none
chmod +x "$out"
"$out" --appimage-version
echo "Built $out"
