#!/usr/bin/env bash
set -euo pipefail
ndk="$1/toolchains/llvm/prebuilt/linux-x86_64"
patcher=".cache/mobile/tools/usr/bin/patchelf"
if [ ! -x "$patcher" ]; then
  (cd .cache/mobile && apt-get download patchelf && dpkg-deb -x patchelf*.deb tools)
fi
for abi in arm64-v8a x86_64; do
  arch=aarch64
  addon=android-arm64
  if [ "$abi" = x86_64 ]; then arch=x86_64; addon=android-x64; fi
  triple="$arch-linux-android"
  out=".cache/mobile/lib/$abi"
  mkdir -p "$out"
  "$ndk/bin/clang-17" --target="$triple"26 -fPIC -O2 -shared -Wl,-z,max-page-size=16384 -Wl,-z,now -Wl,-z,relro android/bridge.c -o "$out/libgnode.so" -llog -ldl
  cp "$ndk/sysroot/usr/lib/$triple/libc++_shared.so" "$out/"
  cp "node_modules/sodium-native/prebuilds/$addon/sodium-native.node" "$out/libsodium_gnode.so"
  "$patcher" --add-needed libnode.so "$out/libsodium_gnode.so"
  cp "android/node_modules/udx-native/prebuilds/$addon/udx-native.node" "$out/libudx_gnode.so"
  "$patcher" --add-needed libnode.so "$out/libudx_gnode.so"
  cp ".cache/mobile/bin/$abi/libnode.so" "$out/"
  "$ndk/bin/llvm-strip" --strip-unneeded "$out/libnode.so"
done
