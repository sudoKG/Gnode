# Headless Windows test lab

The Windows test runner uses VMware Workstation, PowerShell 7, Node.js, desktop Edge and the offline Windows QA image. A separate Gnode VM lives in `.cache/gnode-vm`. Preserve it when clearing caches. The guest has an interactive Windows desktop inside VMware, but the host never opens a console window for it. No account, local vault or personal browser profile goes on the test disc.

## Run

| Command | Check |
| --- | --- |
| `npm run test:vm` or `npm run e2e` | Build from source, pair a web client, test desktop chat, the Android renderer in Edge and community hosting |
| `npm run test:vm -- -Suite desktop` | Windows UI only |
| `npm run test:vm -- -Suite web` | Temporary pairing, standalone account creation, sealed WebRTC join, chat, JSON exports, desktop and Android backup imports, fresh browser recovery by file and phrase, failover to desktop and Android volunteers, opt-out and primary return |
| `npm run test:vm -- -Suite scale -Packaged` | Install the local candidate from `release/scale`, test owner preservation across test-account enrollment and restart, exercise the phone UI and run all unit tests |
| `npm run test:vm -- -Suite unit` | Node integration and unit tests inside the guest |
| `npm run test:vm -- -Suite mobile` | Phone-sized Android UI with a temporary vault |
| `npm run test:vm -- -Suite invites` | Standalone invite generator and recipient page from the sibling `../gnodeSite/join/index.html` on a guest-only loopback server |
| `npm run test:hosting` | Primary and volunteer handoff |
| `npm run test:vm -- -Packaged` | Install the current NSIS build and test the packaged desktop |
| `npm run test:vm -- -Packaged -MeshPreview` | Test the installer and app archive from `release/local-mesh`. Build with `npm run build`, `node android/bundle.cjs` and `npx --no-install electron-builder --win nsis --x64 --config.directories.output=release/local-mesh --publish never`. Use `pwsh -File android/build.ps1 -MeshPreview` to package a separate APK. |
| `npm run test:vm -- -Suite update -UpgradeFrom 0.4.10` | Install the specified previous release, click Update now in an isolated renderer, verify and install the current signed release, check for relaunch and compare app.asar |

Run after installing the normal development and Android dependencies. Packaged checks expect a matching installer and unpacked app in `release/<version>/`. The update test needs both installers. For pre-publication checks, use `-LocalSignatures` to take the publisher signatures from `.cache/update-signatures.txt`. Otherwise it reads public signature metadata from the current GitHub release on the host. It replaces the network fetch in the guest with the bytes on the disc. No signing key enters the guest.

The launcher stages selected runtime files and tests on a read-only ISO, rejects a running or non-isolated guest, boots with `vmrun start ... nogui`, reads serial results for a unique run, then returns the powered-off VM to `Gnode-Clean`. It saves a receipt in `test-output/vm/<run>.log`. Tests use synthetic accounts and simulated media. The unit suite includes the example bot. Since there is no external network adapter, its HyperDHT peers bind to loopback and declare local inbound reachability. They use real UDP discovery and authenticated connections inside the guest. This environment does not test Internet NAT traversal or firewall detection. Physical hardware, carrier networks, Android's system installer and external peers require separate verification.

## Provisioning

For this workstation the offline QA template contains a boot agent in a powered-off, clean Windows snapshot. To prepare a new lab once, run `pwsh -File scripts/vm-prepare.ps1 -Template <path-to-offline-QA-vmx>` using that authorized template. This creates a full, independent clone. The boot agent expects the existing DOTRPA_TEST disc label and serial protocol. A generic Windows image without this boot agent will not work. The first run creates the Gnode baseline.

After an interruption, use VMware's CLI to check the list of running guests and inspect the Gnode serial log. Never reset another project's VM. The lock is an exclusive file handle, so a leftover lock file by itself does not block a run.

## Watch Together playback checks

The desktop suite tests the source picker at several widths and verifies that retrying a blocked YouTube startup preserves the call. It uses a simulated player by default. For an additional check of YouTube's actual IFrame API bootstrap, the lab runner can include a temporary `.cache/youtube-api-lab.json` containing the public bootstrap script in `api`, its exact HTTPS widget script URL in `src`, and that script in `widget`. Only stage the official scripts. Keep this file out of application bundles and remove it after testing.

In this mode the guest still has no network. It serves a test document in place of the remote video and checks the origins, account isolation, player storage and two-way controls. These checks cannot verify live provider delivery or a particular video's embedding policy.
