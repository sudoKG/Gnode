# Test record • 2026-12-23

Windows 10 x64 host, Node 22.17.1, Electron 45.7.0 and Playwright. Linux tests used Ubuntu 24.04 under WSL2 with Node 24.24.0. Results apply to this machine.

## 0.4.36 | Watch Together, game status and listing edits

The isolated Windows guest upgraded from 0.4.35 using Update now, verified the release signature and restarted. The upgraded package passed desktop, web, Android interface and hosting tests plus 132 automated tests. Checks included the manual game status, opt-in default, game activity on reconnect, source picker layout, retry, two-person playback and host failover.

The Watch Together test used a synthetic HLS stream and YouTube’s public IFrame API scripts with a simulated video endpoint. It verified audio, video, isolation, consent and two-way controls. Live provider playback and a physical phone still need testing. Both Linux archives contained the same app archive as the Windows release. The APK passed its signature check with the previous development certificate.

## 0.4.35 | Mesh balancing, linked devices and directory

The isolated Windows VM upgraded 0.4.34 through Update now and verified the publisher signature, silent installation and restart. A clean installation of 0.4.35 passed the packaged web, desktop, Android UI and hosting suites and all 129 automated tests. Checks included Network folders, balanced Mesh delivery, voice failover to a volunteer and return to the primary.

Separate preview tests covered standalone browser Mesh delivery, reconnection during a primary outage, directory submission and moderation. File tests exercised a 96 MiB transfer and checked the 2 GiB size boundary. A full 2 GiB transfer was not tested.

The APK certificate matched 0.4.34. Both Linux x64 packages contained the same app archive as Windows. Android UI checks used Edge inside the VM. Physical Android, real LTE handoffs and graphical Linux sessions remain untested.

## 0.4.34 | Gnode Mesh 2.0 Stages 2 and 3

The isolated Windows VM upgraded 0.4.33 through Update now and verified the publisher signature, installed payload and restart. The packaged release passed the web, desktop, Android UI and hosting suites and all 124 automated tests. The standalone web test used the preview code with a local signaling fixture and verified WebRTC delivery through a volunteer, opt-out, primary loss and return, and deduplication.

The loopback room test admitted 16 accounts and refused a seventeenth. Fourteen accounts on one volunteer exchanged 182 encrypted test packets. This checks routing and capacity controls. It does not measure live 16-camera performance. The call handoff test verified audio before and after switching hosts. Other tests covered grant renewal, stale timeouts, message order, missing file chunks, tampered expiry metadata and alternate call routes.

The APK signing certificate matched 0.4.33. The Linux x64 AppImage and Debian package contained the same app archive as Windows. Physical Android, a graphical Linux session and real LTE handoffs remain untested.

## 0.4.33 | Gnode Mesh 2.0 Stage 1

The headless Windows VM upgraded from 0.4.32 with Update now, verified the publisher signature and installed payload, and passed all 116 automated unit and integration tests. Web, Windows, mobile UI and hosting suites passed, including a shared connection and call recovery across primary loss and return.

The isolated loopback stress check delivered an encrypted post to 256 accounts through 128 direct connections and four volunteer hosts. A separate test used a roster of 2,048 with 128 live sessions. These tests do not measure Internet performance. The Android certificate matched 0.4.32. The Linux AppImage and DEB contained the same app archive as Windows. Physical Android and graphical Linux sessions were not tested for this release.

## 0.4.32 | Soundboard and Network media library

All 107 unit and integration tests passed in the headless Windows VM. The VM installed 0.4.31, verified the signed 0.4.32 update through Update now and checked the installed app after restart. Before the version bump, the desktop and phone-sized Edge suites covered soundboard controls, private preview, six rapid remote plays and Network media editing, including trimming, previewing, sharing, renaming and deleting a clip.

Both Linux packages were extracted and their app resources matched Windows. The Android APK certificate matched 0.4.31, with both new status icons present. Local PHP tests covered public page registration, updates and browser handoff. Physical Android devices and a Linux desktop were not tested for this release.

## 0.4.31 | Public pages and Network reliability

The headless Windows VM exercised the public page at 320, 390 and 1,201 pixels, the desktop and mobile settings preview, long names and descriptions, browser handoff, portable links and standalone HTML. The web, desktop, phone-sized Edge and hosting suites passed before the version bump. A separate VM run verified the signed in-app update from the 0.4.30 installer to the packaged 0.4.31 build and checked the installed payload.

The local PHP registry test used disposable keys to verify signed publication, duplicate prevention, updates, unpublishing, stale requests and restoration. Both Linux archives were extracted and their app resources matched the Windows package. The Android APK signature matches 0.4.30. Physical Android power management and Linux desktop behavior were not retested for this release.

## 0.4.30 | Network size and background messaging

The packaged development build passed 100 unit and integration tests in the offline Windows VM. The release upgrade check installed 0.4.29, verified the signed 0.4.30 update, restarted the app and matched the installed payload. Both x64 Linux packages were extracted and their app archives matched the Windows build. The Android version code increased to 33 and the APK certificate matched 0.4.29. Physical Android background delivery and the Linux GUI were not tested for this release.

The loopback test in `test/scalability.test.cjs` starts a primary with 1,023 member profiles, admits the last member, connects 128 clients, and verifies decryption of the same channel message by every connected client. It compares a voice update to the observer’s full Network view. This test measures a short local burst. It does not establish sustained throughput on the Internet or on a phone.

The separate roster test enrolls 1,000 offline identities. The primary holds their private seeds in its encrypted local database. They have no channels, DMs or hosting grants. They appear together under **Test accounts** on updated clients. The Windows VM test verifies the same owner, history and roster across restarts. The phone UI test browses the group and toggles background messaging. Android engine tests cover notification eligibility, unread state while hidden, preference persistence and independent hosting.

Build a candidate with `npm run build`, `node android/bundle.cjs` and `npx --no-install electron-builder --win nsis --x64 --config.directories.output=release/scale --publish never`. Then run `npm run test:vm -- -Suite scale -Packaged`. For a separate signed Android APK use `pwsh -File android/build.ps1 -Candidate`. See [Android device checks](ANDROID.md#background-messaging) for lock-screen and carrier behavior beyond the offline Windows lab.

## 0.4.29 | Watch Together in the call and shared playback

All 95 unit and integration tests passed in the offline VMware lab. The web suite verified playback between two browser members, cross-platform video frames and audio. The hosting suite passed. After correcting the role editor and isolating the formatting test from the emoji check, the desktop and mobile suites passed on separate runs. Tests covered live role changes during a video, local volume, joining again, the formatting toolbar and message expiration. The mobile suite used the Android renderer in Edge at phone widths, including 320 and 360 pixels. Physical devices were not tested.

The updater verified the Gnode signature and completed a silent Windows upgrade from 0.4.28 with restart in the guest. The Android signing certificate matched the previous APK and the packaged assets matched the local build. Both Linux packages contained the same app.asar as Windows. The staged website archive and web bundle matched the release files.

## 0.4.28 | Watch Together volume and quick access

The web and hosting suites and all 95 unit and integration tests passed in the offline VM. Web-to-Android playback tests measured the received test tone at full volume, 25%, mute and unmute. Muting the movie on the sharing device left the remote audio playing. The first desktop run caught the mini player covering the new shortcut. After moving the player below the call controls, the desktop and mobile suites passed separately. Tests covered touch input, the mini player, remembered volume and the call bar at 320 and 360 pixels wide. Android UI tests used the bundled Android renderer and engine with phone-sized Edge. Physical phone audio was not tested.

The Windows upgrade test verified the update signature, silent installation from 0.4.27 and restart. The Android certificate matched 0.4.27. AppImage and Debian package contents matched the Windows app.asar. The embedded APK assets and staged web client matched their builds.

## 0.4.27 | Watch Together streaming

The final source run in the isolated Windows VM passed the web, desktop, mobile and hosting suites plus all 95 unit and integration tests. The WebM fixture switches from red to green at 12 seconds and contains a 440 Hz test tone. Only the sender selects it. Tests checked decoded pixels and audio on the receiving device, including web to desktop, web to the Android renderer and Android back to web with the sender muted locally. The web and Android test used a one-time direct call with approval on both sides. Desktop coverage included a paused seek, theater mode, the mini player, leaving and rejoining, and returning to screen sharing. Android UI testing used phone-sized Edge and the Android engine in the lab. Physical device codecs and cellular connectivity were not tested.

The release VM verified the app update signature, silent installation from 0.4.26 and restart. Both Linux packages contained the same app.asar as Windows. The APK certificate matched 0.4.26. The packaged Android and website assets matched their build outputs.

## 0.4.26 • Activity inbox and Watch Together

The release upgrade test installed 0.4.25 in the offline VM, clicked Update now, verified the publisher signature and installed 0.4.26 silently. The restarted Windows app matched the packaged payload. The AppImage and Debian packages contained the same app.asar as Windows. The Android APK passed signature verification with the same certificate as 0.4.25. Extracted Android and web bundles matched the release build.

The isolated Windows VM passed the desktop, web and hosting suites and all 95 unit and integration tests. Desktop tests covered inbox filtering, missed-call history, timed muting, connection stats, two viewers opening a silent WebM at different times, synchronized play, pause and seek, theater mode, and minimized playback. The browser and desktop controlled each other’s playback during a DM call.

The mobile suite initially caught requests sent before a friend entered a call. After adding the empty-call guard, the mobile suite passed separately, including all six panel widths, local preview, invitation on entry, a remote play command and a pause sent back to the friend. The Android Java sources compiled against SDK 35. Mobile UI tests ran in phone-sized Edge with simulated media. The physical Android file picker, device codecs, Internet latency and lengthy playback drift were not tested.

## 0.4.26 • Call controls and public Network pages

The offline VMware lab passed 95 automated tests and the web, desktop and hosting suites. Coverage included a public page preview and browser handoff, HTML export with escaped markup, public membership before and after unlisting, local RNNoise startup on desktop and web, three camera effects, per-person volume and a screen sender configured for 1.5 Mbps at 15 fps.

The expanded mobile suite initially exposed a direct call dropping when quality changes reconfigured peer discovery. After isolating Android mixer preferences, the mobile suite passed separately, including saving quality and starting and stopping a simulated screen share in a direct call. The debug APK built and its embedded bundles matched the tested files. Tests used simulated media and the mobile UI in Edge. Physical Android hardware, camera mask quality in varied lighting and real-world speech quality remain unverified.

## 0.4.10 • Chat, media and navigation

All 46 Node tests passed. The packaged Windows UI, profile upgrade from 0.2.0 and renderer recovery checks passed. The Android browser UI passed on a simulated touch screen. The APK uses version code 13 and the same development certificate as 0.4.9. No physical phone was tested for this release.

Two-Network DM tests cover hovering on sent and received messages, long press and release, and a simulated send failure. Other checks cover saved channel and DM selection, inline edits with a separate draft, GIF attachments, playback of WebM voice messages, polls, image zoom and browser handoff. Update tests use simulated releases to check version comparison, platform downloads, retry and dismissal.

## 0.4.9 • User and group mentions

All 41 Node tests passed along with the packaged Windows UI, Windows upgrade and recovery, and Android browser UI tests. The APK uses version code 12 and the same certificate as 0.4.8.

Tests cover keyboard search and selection on Windows, touch selection in the Android web interface, multiple tags in a message, profile links, private-channel and DM filtering, message edits and encrypted mention metadata. Group tests cover three independent permission switches, unapproved tags, secondary roles, offline and invisible members, restricted channels and volunteer handoff. Windows uses the existing notification settings. Android highlights mentions in the app. No physical phone was tested.

## 0.4.8 • Multiple roles

All 36 Node tests passed. Coverage includes combined access to voice and private text channels, stale assignments, independent removal, ownership transfer and a volunteer handoff followed by a primary restart. The packaged Windows UI and Android browser UI passed role editing, assignment, name color and member filter checks. The Windows upgrade and renderer recovery test passed. The Android APK has version code 11 and the same signing certificate as 0.4.7. No physical phone was tested for this release.

## 0.4.7 • Community and public Networks

All 33 Node tests passed, including the isolated HyperDHT discovery and join test, membership opt-out, channel ordering and read-only Community welcome for new members. Packaged desktop UI, upgrade, linked-device, member-hosting and Android browser UI tests passed. The mobile test uses the built UI with a local peer, a simulated touch screen and a test vault. It covers long-press Network dragging and touch channel grips. It does not verify a physical Android handset or a separate carrier.

## 0.4.6 • Device linking and unread DMs

- All 28 integration tests passed. Coverage includes wrong-code rejection, single-use account import, isolated account storage, history catch-up, concurrent DMs, profile signatures, voice conflicts and linking over an isolated HyperDHT network without a working direct TCP endpoint.
- Packaged Windows and the Android UI running in headless Edge with its real peer engine linked in both directions. The phone scanner read the desktop QR via simulated camera frames. Tests exercised chat from both devices, profile changes, switching back to the old phone account and preservation of the Windows primary.
- Both UI suites passed, including unread DM bubbles, cross-Network counts and opening conversations. Three Windows profiles passed volunteer takeover, call recovery and primary return. A disposable 0.2.0 profile upgraded and recovered from a renderer crash with history intact. Physical Android devices and Internet pairing across independent ISPs remain unverified.

## 0.4.5 • Copy message text

- Packaged Windows UI tests passed for the hover button, right-click menu, original Markdown and DM copying. Tests intercepted Electron clipboard writes to avoid overwriting the system clipboard.
- The mobile UI suite passed in headless Edge with a simulated Android clipboard bridge. Tests covered an edited reply with emoji and a line break and a DM sent through a different Network. The Android APK compiled and passed signature verification. Native clipboard behavior on a physical phone remains untested.

## 0.4.4 • Android and Windows

- All 25 integration tests passed, including owner self-assignment, role permission checks, shared DM history, group isolation, blocking and loss of a shared Network. The standalone host test passed.
- Packaged Windows tests covered role colors, DM routing across two Networks, the hosting guide, messaging, calls, screen sharing, restart, hosting takeover and return, profile upgrade and renderer recovery. The installed 0.4.4 app matched the tested package and resumed listening on all three previous hosting ports.
- The Android web bundle passed headless Edge tests with two desktop clients. These exercised the drawer, role changes, single-Network warning, creation guide and sending through each shared Network. This run did not include a physical Android phone.

## 0.4.3 • Android and Windows

- All 23 Windows integration tests passed, including profile storage, a call while switching Networks, photo permissions and signed handoff. The standalone host test passed.
- Packaged Windows profiles passed Network photo upload, member display and removal, chat and attachments, two-way video, audio, screen sharing and restart. Three profiles verified call recovery on a volunteer after a forced primary exit and again on return. The portable build, disposable 0.2.0 profile upgrade and renderer recovery tests passed. A local 0.4.2 installation was updated to 0.4.3 and reopened its previous hosting ports.
- The Android bundle passed profile editing, settings, both drawers, Network photo creation and removal, replies, reactions, edits, deletion and poll voting in headless Edge.
- Android 16 on a disposable x86-64 emulator retained its identity when updating from 0.4.2. The packaged Windows test forced encrypted media through a local Network host. Windows received audio and decoded video. Audio packets continued across Home, screen off and wake. The camera stopped on Home. Switching to a disconnected Network kept the original call. Hanging up from the notification ended the remote connection and stopped the Android call service.
- This test used simulated media on one PC. It did not measure physical microphone quality, prolonged sleep, carrier switching, or battery use on a real phone.

## 0.4.0 • Internet invitations

Windows and Ubuntu under WSL each passed all 18 automated tests. The isolated HyperDHT handoff test also passed on Windows. The relay test blocked direct and UDP attempts and verified join, standby takeover, message return and disabling the relay.

- Packaged Windows profiles published an existing Network, generated an Internet invite and joined with all direct addresses omitted. A message arrived over public HyperDHT. Discovery persisted across restart and could be turned off while retaining the Network key. Run `node test/internet-ui.cjs` to repeat this public test with temporary profiles.
- On the Android 16 x86-64 emulator, the updated APK reused the old identity. Public discovery with no direct route delivered messages in both directions. The phone took over and the restarted desktop recovered its message. A second run with an isolated primary used the TCP relay. These live trials use `node test/android-internet.cjs` and the `--relay` flag, with a disposable identity on emulator-5574.
- Packaged Windows three-profile hosting, voice reconnection, upgrade and renderer recovery tests passed. The portable launcher and standalone Windows and Linux host message tests passed. The Debian package was inspected. The Linux GUI remains untested due to missing libraries.
- No physical ARM64 device, cellular plan, separate household or long-running public relay deployment was tested. Public discovery contacts external peers. These explicit tests are separate from npm test.

## 0.3.0 • Automatic member hosting

- **13/13 integration tests passed on Windows and 13/13 on Ubuntu.** Run `npm test`. The four new cases cover two successive volunteer takeovers, return to the primary, duplicate suppression, private messages, role and access checks, expired or stale data, opt-out, 260 history entries and recovery after all hosts disconnect. See test-output/windows-030.tap in the build workspace.
- **Three-client Windows desktop test passed.** The owner process exited abruptly after synchronization. The two remaining profiles exchanged a message through a volunteer and reconnected voice with virtual microphones. The owner restarted and the test checked reconciliation and opt-out. Run `npm run test:hosting`. This simulates a lost process on one machine. A physical power cut and independent ISPs remain untested.
- **Discovery passed** on Windows and Ubuntu with five isolated local HyperDHT bootstrap nodes. Run `node --test test/distributed.cjs`. This does not exercise the public Internet.
- **Upgrade passed** with a disposable Windows 0.2.0 profile opened by 0.3.0. Identity, Network key, existing history and new hosting preferences were checked. Run `node test/upgrade.cjs` with both packaged versions available. The test allows time for the old app to clear the draft after sending.
- **Packaging passed within these limits.** The extracted Windows installer payload matched the built app.asar. Both desktop suites ran against the payload, including chat, attachments, audio, video, screen sharing, accessibility checks and restart. The Windows portable launcher created an identity. Both standalone x64 hosts handled a claim, invitation, join and message. The Debian package passed metadata inspection. Linux desktop libraries were missing under WSL. No in-place installer, uninstaller, Linux GUI, macOS, Docker or physical media test was performed.

### 0.3.0 Windows loopback benchmark

One process, independent in-memory SQLite stores, TCP loopback, sequential 128-character messages and rotating senders. RSS covers the process. These are local delivery measurements. Handoff time and public Internet performance were not measured.

|Clients|Messages|Connect all|Median|p95|1 MiB to all|RSS|
|---:|---:|---:|---:|---:|---:|---:|
|2|80|12.50 ms|0.98 ms|2.14 ms|91.70 ms|93.29 MiB|
|8|320|19.73 ms|2.71 ms|4.92 ms|246.62 ms|158.18 MiB|

## Historical 0.2.0 results

- **9/9 integration tests passed on Windows and 9/9 under Ubuntu.** Run `npm test`. Tests use actual Noise connections, SQLite, libsodium, local UDP, an isolated HyperDHT swarm, a forwarding relay and a bot process. Windows TAP is retained in test-output/final-windows.tap.
- **Desktop end-to-end passed** with two real Electron processes, separate temporary user folders and keys. The test ran against the extracted installer payload. It created a Network, joined via invitation, sent chat in both directions, attached a file, created, renamed and removed a channel across both UIs, opened WebRTC, observed remote live audio tracks and nonzero decoded video dimensions on both ends, selected a gnode window and saw a second video stream on the receiver, then restarted the joining profile and verified history. Tests use Chromium virtual media devices and muted system playback. The screen test verifies stream arrival, not pixel equivalence to a hardware desktop. The initial implementation created duplicate transceivers on answer and failed this test. The corrected negotiation passed.
- **Accessibility** — axe-core WCAG 2 A, AA and 2.1 AA scans of the populated identity and chat screens returned zero violations after correcting a contrast issue. Other screens, keyboard-only paths and actual assistive technologies remain unverified.
- **Packaging** — Windows portable wrapper launched into an isolated profile and created an identity. Windows installer embedded archive extracted, app.asar matched the packaged build and the payload passed desktop tests. The installer UI, shell registration, shortcuts, uninstaller, Windows 11 and a clean VM were not tested. An earlier executable was active, so the installer was never run against the user's profile. Both standalone host binaries passed an actual first claim, one-use invitation, second join and message exchange. Windows postject warned about the invalidated upstream signature. Linux postject warned about ELF sections. Both host executables started. The Linux desktop .deb passed dpkg-deb metadata inspection. WSL lacked libnspr4, libnss3, libnssutil3, libsmime3 and libasound, preventing a GUI run. Docker and macOS unavailable.
- **0.1 → 0.2 recovery** — the migration test created a disposable profile in a copy extracted from the earlier installer, created a Network and message, saved a password-protected backup, quit, restored in a blank 0.2 profile and compared the identity key, message and reconnected local host. Only native save/open path selection was substituted with temporary paths. The running user's files were not used.
- **Runtime dependencies** — npm audit --omit=dev returned zero known vulnerabilities during the build. This does not audit application code, Electron, bundled executables or the protocol.

### 0.2.0 local performance baseline

Targets for a small loopback regression check are p95 delivery under 50 ms and 1 MiB fanout under 1 s. Run `npm run benchmark`. Windows results use one Node process with independent in-memory SQLite stores and real TCP loopback sockets. Each timed 128-character message waited for all clients to decrypt it. Senders rotated. RSS covers the whole test process. Results are from a single sequential run, not a throughput or Internet estimate.

|Clients|Messages|Connect all|Median|p95|1 MiB to all|RSS|
|---:|---:|---:|---:|---:|---:|---:|
|2|80|10.24 ms|0.85 ms|1.95 ms|84.87 ms|90.17 MiB|
|8|320|20.10 ms|2.25 ms|4.11 ms|197.54 ms|163.13 MiB|

### 0.2.0 acceptance scenarios

|Brief IDs|Observed outcome|
|---|---|
|1–5|Two identities connected, created, invited, joined and exchanged messages.|
|6|File payloads exercised through UI and private event tests. No cross-machine filesystem comparison.|
|7–10|Real WebRTC transport with virtual devices and screen track. No physical quality or speaker verification.|
|11–12|Channel creation, rename, ordering, private visibility, deletion, role restrictions and forged action refusal tested.|
|13–15|Disconnect, offline queue replay, restart, persisted identity/history and forced process exit after durable writes tested.|
|16|Host key failed to decrypt private payload. Wrong recipients, altered metadata, cross-Network replay and damaged backup rejected.|
|17–19|Invalid or revoked codes and banned keys refused. A different key is a new identity.|
|20|Paired second host took over on primary shutdown with invite use count, channel, prior message and subsequent delivery preserved.|
|21–23|Ownership transfer and host restore into new encrypted storage passed. Tests operated without public services.|
|24–25|Explicit relay and failed-direct fallback passed. Tor-only route selection and missing-route refusal tested. No live Tor, ICE leak test or TURN traversal.|
|26|Installer payload and portable launcher ran without a development server.|
|27|Untested on a clean OS without development tools.|
|28|Client retained history and queued an offline message. Delivery resumed after reconnect. Long outages untested.|

The tests do not prove safety against every malicious input, confidentiality against compromised endpoints, sustained uptime, production scale or feature parity.
