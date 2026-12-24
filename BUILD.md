# Build and distribution

Use Node 22.17 or a compatible Node 24 release and npm. From the project root run `npm ci`, `npm run build` and `npm start`. Electron downloads its runtime on first resolution. The renderer bundles local CSS, fonts, generated application icons and React into dist. No development server is needed. Do not commit node_modules, test-output, release files or secrets.

|Command|Purpose|
|---|---|
|npm run test:vm -- -Suite unit|Node integration tests in the isolated Windows lab|
|npm test|Node integration tests for other development machines and CI|
|npm run test:hosting|Three desktop profiles in the Windows VM with forced primary exit and recovery|
|node --test test/distributed.cjs|Isolated HyperDHT volunteer discovery|
|node test/upgrade.cjs|Disposable Windows 0.2.0 to 0.4.15 profile upgrade with both unpacked builds|
|npm run benchmark|Loopback benchmarks|
|npm run e2e|Headless VMware suite from source. See the [Windows lab guide](docs/windows-lab.md).|
|npm run test:vm -- -Suite update -UpgradeFrom 0.4.10|Test a signed NSIS update in the offline guest|
|npm run e2e:local|Run desktop Playwright directly on a dedicated, interactive test system without VMware|
|npm run package:android|Signed local Android test APK, see [mobile prerequisites](ANDROID.md)|
|node test/mobile-ui.cjs|Android bundle in headless Edge with a temporary encrypted vault, after Android packaging|
|node test/devices-ui.cjs|Two-way device linking with the unpacked Windows app, Android bundle and simulated QR camera|
|node test/android-call.cjs --host-only --background|Packaged Windows app plus a disposable emulator on port 5574. Requires manual join and hangup.|
|npm run package|Windows NSIS installer and portable app|
|npm run package:host|Single executable host for the current Windows or Linux x64 runtime|
|node scripts/matrix.cjs|Rebuild comparison from source inventory and scripts/status.json|
|node test/binary.cjs|Run a packaged host with two clients|
|node test/portable.cjs|Launch Windows portable build using a fresh profile and a temporary loopback debugging endpoint|

For Windows use x64 Node and a Windows build runner. Run `node -p "require('electron')"` before packaging to ensure the Electron distribution is present. Use a clean output path for each release, especially when testing an earlier unpacked application. Binaries in release/0.4.15 were built without a certificate. postject changes the Node binary and invalidates its original Authenticode signature. Treat the resulting host as unsigned. No signature should be inferred from the upstream binary.

The Linux validation ran on Ubuntu 24.04 under WSL2 using a Linux Node 24.24.0 runtime. To reproduce the cross-build, run `node scripts/linux-deps.cjs` after npm ci, build the Windows distribution, then `wsl -d Ubuntu -- bash scripts/linux.sh`. This reuses platform-independent app.asar and unpacked native prebuilds with the verified Linux Electron distribution. The script uses dpkg-deb, unzip and a temporary staging tree. On native Linux install dependencies normally and use `npx electron-builder --linux` after building. On a Mac use `npx electron-builder --mac`. Native Linux and macOS builder targets remain unverified.

For public distribution use Windows code signing and a trusted timestamp, macOS Developer ID signing with appropriate camera and microphone entitlements, notarization and stapling. Updates require a user click. Sign the final release files with `./scripts/sign-updates.ps1 -Files $files` on the original Windows release account. Include each returned HTML comment verbatim on its own line in the GitHub release body. The Windows CNG key is local to that account. Preserve the release environment. Losing it requires a manual upgrade to a build with a new public key. The signed filenames include the version and platform. Verify each GitHub digest before publishing. The Linux cross-build also needs squashfs-tools, curl and the pinned AppImage runtime. Run `bash scripts/linux.sh --desktop` to package both Linux targets after the Windows build. Installer scripts are in electron-builder.yml. Installer data removal is separate from removing binaries. After exporting a backup, stop all instances and remove only the gnode-desktop data folder if you intend to permanently remove local keys.

## Web deployment

The browser bundle in `dist/web` needs HTTPS, a current browser with WebRTC and WebAssembly, and PHP 8 for `connect.php`. Use the sodium extension for server-side packet validation. The host and browser independently verify all connection proofs. The service requires a private writable temporary directory owned by the website user. It caps the queue at 128 requests and expires entries after 55 seconds on the next access. Configure your HTTP logs and retention separately. Keep the PHP endpoint on the same origin as the app. Include the third-party notices. Verify the service with `node test/web-service.cjs https://your-domain.example/app/connect.php` using a deployment you control.

See package-lock.json for version pins and THIRD_PARTY.md for collected notices. Electron includes Chromium notices and the license in its distribution. The host bundles Node, native modules and shared JS sources and unpacks runtime files into a fresh temporary folder when launched.
