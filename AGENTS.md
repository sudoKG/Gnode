# Gnode UI testing

On the Windows workstation, keep all interactive tests off the physical desktop. Run `npm run test:vm` for the headless VMware lab. It runs new builds, web pairing, desktop chat, the Android UI in Edge and member hosting inside the disposable guest. For a specific suite use `npm run test:vm -- -Suite web`, `desktop`, `mobile`, `hosting` or `unit`. Use `-Packaged` for an existing installer and `-Suite update -UpgradeFrom 0.4.10` to exercise a signed upgrade of the previous Windows build.

Keep host commands noninteractive. Do not launch Electron UI tests, desktop installers, an emulator window, VMware's UI or a browser window on the user's desktop during tests. If the lab is unavailable, diagnose it and keep any other checks headless. Never fall back to a visible launch. For new UI tests, extend the lab runner and include only their test inputs on the disc.

See [the VM lab guide](docs/windows-lab.md) for the isolation checks, logs and clean snapshot. Keep the private VM outside Git. Only Gnode's disposable clone can be reset by this runner.
