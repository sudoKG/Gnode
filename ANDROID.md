# gnode Android 0.4.35

Open **☰** and tap the compass below your Networks to discover public Networks. Hold and drag a Network bubble to reorder it. Administrators can use the channel grips to move channels between categories. **☰ → Network settings** includes Access, Members, Roles and Channels. Staff can review invites, bans and the audit log. Swipe the section bar horizontally for more sections. Leave Gnode Community from Overview while connected to its primary host. You can return from the compass.

This locally signed APK is for testing community hosting over the Internet or a private LAN with the Windows desktop app. Use a test Network. You need an ARM64 Android phone or x86-64 emulator, Android 8 or newer and a current Android System WebView. The embedded native libraries use 4 KB page alignment. Compatibility on 16 KB devices is unverified.

## Background messaging

To keep receiving messages when you switch apps or lock the phone, turn on **Settings → Notifications → Stay connected in the background** and save. This option starts off for each local account. Allow Android notifications to see alerts. Normal mute, DM, mention and Do Not Disturb preferences still apply.

Gnode keeps its own encrypted connections open using a foreground service. Hosting remains a separate choice. The ongoing notification has a **Turn off** action, or **Hosting only** if this phone is already hosting. Either action turns off persistent messaging for this account. Open the app after a reboot or force stop. Keeping the connection active uses battery and data, and [Android Doze](https://developer.android.com/training/monitoring-device-state/doze-standby) and vendor power management can delay delivery. Calls still use their own service.

For a device check, leave an open conversation, lock the phone, send a DM from another device and confirm that the alert appears without message contents. Check that the unread marker remains until you return. Repeat with notifications muted, then switch from Wi-Fi to cellular and confirm reconnection.

## Use your desktop account

Install the APK over the existing app to preserve your phone account. In desktop **Settings → Linked devices**, choose **Link another device** and create a link. Open **Settings → Linked devices → Use an existing account** on the phone, or choose **Use an existing account** at first launch. Tap **Scan device QR**, then enter the code from your phone on the desktop. Approve the device and tap **Sign in** on the phone. For separate networks, enable Internet pairing on both devices before linking and allow Internet discovery for Internet-enabled Networks when signing in.

Only approve your own trusted device. It receives the private account key. You cannot revoke one device remotely. Switch accounts under **Linked devices** to resume an earlier account and its hosting. For two-person tests use the separate identity steps below.

## Try it with your desktop

1. Copy **gnode-Android-0.4.35.apk** in release/android to the phone's Downloads folder by USB, then open the APK in Files. It is a development build distributed outside Google Play. For future updates from 0.4.35, tap **Update now** and approve installation in Android. If Gnode closes at “Opening your local profile”, install the 0.4.35 APK over the existing app. Check SHA256SUMS.txt in the release folder. Clearing data or uninstalling removes the phone identity. Save a recovery phrase or encrypted account file before removing the app.
2. Use mobile data, another Wi-Fi network or the same LAN. See [Internet invites](INTERNET.md) for setup. On Windows, run **gnode 0.4.35**, open or create a test Network and leave the host running. Use Standard mode. Select **Network hosting → Community hosting → Save hosting settings**. If you prefer **Trusted members**, add the phone identity after it joins.
3. For a new installation, enter a name such as **Keith Phone** and choose **Create identity**. This gives you a second member. Each device has its own keys. The phone receives new messages addressed to it after joining.
4. On Windows, select **Invite people → Internet invites → Generate invite**. On Android, select **Scan desktop QR** and point the camera at the code, or use **Join with a link** and paste the whole gnode invitation. Confirm **Join Network**. Keep the invitation private.
5. Send a new message from each device. Tap **Hosting → Host on this phone → Enable hosting**. Wait for **Ready to host** on Android and **1 ready** or more on Windows.
6. Quit the Windows primary from its tray menu using **Quit and stop hosting**. Closing the window can leave it running. Wait for **Hosting here** on the phone. Send a new message while the desktop is off. Reopen Windows and check that the phone's message arrives once. Leave both apps running during synchronization.
7. To stop volunteering, open **Hosting → Stop sharing**. For a Network created on this phone, use **Pause hosting** and **Resume hosting**. Pausing a primary can briefly disconnect other members. It stays paused until resumed.

### Web members during an outage

With a desktop primary and Android volunteer that both support web fallback, enable **Settings → Connections → Allow web access when I host as a volunteer** on the phone. This is off by default and requires Internet discovery. Keep Gnode open and the phone awake during the test. Android can suspend the WebView in the background. Only returning browser members with a saved host list can connect. See [Returning web members](MEMBER_HOSTING.md#returning-web-members) for setup, including how to restore a recent desktop account file.

## Customize your phone and Network

Open **☰** for Networks and channels on the left. Tap **Members** for the list on the right. Tap your photo at the bottom of either drawer to edit your profile. The gear opens settings, including appearance, discovery, camera and audio defaults, and storage. Before joining a Network the gear is on the home screen. Changes to your profile apply to this identity across Networks.

Choose a Network photo during creation or open **☰ → Network photo** as the owner or an admin. On desktop, click the Network title. Use a primary running 0.4.3 for changes. Gnode crops a square preview locally, sends it to the Network and includes it in the signed hosting snapshot. Members can see these pictures. No image hosting account is needed.

Long-press a message or tap **…** beside it and choose **Copy text** above the reactions. This copies only the message body, including line breaks. The same menu lets you reply, react, or edit and delete your own messages. Tap an existing reaction to toggle it or a poll option to vote.

Tap a Network bubble in the left drawer to see its text and voice channels alongside it. Open the top-left **Direct messages** bubble for your inbox. Choose a shared Network at the top of a conversation to send through it.

In a one-on-one conversation, tap **Stay connected** to send or accept a friend request. Already friends? Choose **Enable direct DMs** and have your friend choose **Accept direct DMs**. Wait until **Direct** appears on both devices before leaving your last shared Network. With both friends online, select **Direct**, tap the phone icon and choose voice or video.

You can skip the shared Network entirely. Tap **Add friend** on the welcome screen or in **Direct messages**. Share a one-time friend code or scan one, then confirm the request. Both devices must be online. Codes expire after ten minutes. **Group DM** invites two to seven direct friends. Open **Invites** to review group members before joining. Direct connections can reveal your IP address.

Tap **GIF** to search and attach a GIF, or use the poll button to create a poll. Tap a photo to zoom, pan or open it in your browser. To edit in the conversation, choose **Edit message** and then **Save changes**. Your unsent draft stays in the composer.

Tap Direct messages to return to your last conversation and tap again for the list. Hold the timestamp or checkmarks to see which Network carried a DM. Failed messages show the Network automatically.

Open **Members** and tap a name to see all their roles in this Network. As the owner, tap **Edit roles** on any profile, including your own. Select one or more custom roles, choose the **Name color** when several are selected, then tap **Save roles**. You keep ownership. Update the primary host, volunteer hosts and clients together to use multiple roles.

## Join a voice or video call

1. On Windows 0.4.35, select **Lounge**. Turn on **Camera** to share video.
2. In the same Network on Android, tap **Join voice or video · Lounge**. You can also tap the phone in the chat header or choose a voice channel under **☰ → Voice & video**. For a private call, open a direct message and tap the phone.
3. Choose **Join voice** for microphone only or **Join video** for microphone and camera. Grant Android access when prompted. If you previously denied access, check Android **Settings → Apps → gnode → Permissions**.
4. Use the call bar to mute, deafen, toggle the camera or disconnect. Swipe across the tiles to see more people. You can browse other Networks while still in the call. The voice channel drawer lists participants with their profile pictures.
5. Allow notifications for the ongoing call controls. Switch apps or lock your screen. Voice stays connected and your microphone stays active unless muted or deafened. Your camera turns off for privacy. Tap the notification to return, then turn the camera back on if desired. Expand the notification for **Hang up**. Ending a call stops its microphone service and releases its wake lock. Community hosting has a separate service and permission flow.

An active call uses battery and data. Force-stopping gnode, removing the task, device power management or loss of connectivity may end it. The call notification does not provide incoming call alerts when gnode is closed.

Network calls use the current host by default. Leave the optional server blank for calls between updated native apps. Look for **Via host**. For browser calls, set TURN before joining. The host sees connecting addresses even when you use TURN. A failed host tunnel or TURN connection never switches silently to direct.

A friend request keeps DMs on your shared Network. Before enabling an independent connection, confirm you trust the person with your IP address. This permission applies on this device until you choose **Manage trust → Pause Direct**. Direct groups require separate approval for the whole roster.

The host uses extra bandwidth and can see traffic timing and volume. Congestion can delay calls. If necessary, configure an independently operated TURN service in **Optional STUN or TURN server** on Android and **Settings → Voice** on desktop, then rejoin. Call options last for this session. To save defaults on your phone, use **Settings → Voice & video**. Credentials are stored in the local encrypted vault.

## What stays online

An existing member must volunteer and synchronize first. Returning clients use a cached, signed host list. A volunteer needs to remain reachable. Authorization lasts seven days from the latest signed refresh. With offline administration enabled, existing admins may extend the current Mesh grant once by seven days. New members can [join provisionally](MEMBER_HOSTING.md#joining-while-the-primary-is-offline) through public listings or reusable invites. Limited-use invitations and administration still need the original primary. Hosting grants no new administrative role or message keys. A host stores encrypted traffic and sees routing and membership information. Permissions in isolated groups can be stale until the grant expires. Replication is asynchronous. Keep at least one copy of outage messages available until the primary is back.

This build runs a foreground service for hosting, with an optional Android notification. Android battery restrictions, sleep, Wi-Fi changes or force-stopping the app can interrupt it. Keep the phone awake for the first trial. If the phone stays on **Finding the host**, check that **Internet invites** is on and the host shows **Discovery active**, then generate a fresh invite. See [relay fallback](INTERNET.md) if UDP is blocked. Guest Wi-Fi isolation or a stale invitation address can prevent direct connections. Try a new invite after a network change.

Use **Settings → Account & recovery** to verify the 24 words or save a password-protected account file with Android’s document picker. Save outside app storage before uninstalling. Choose **Recover account** on a new phone. See the [account recovery guide](README.md) for what each method restores.

**Settings → Notifications** starts with mentions and direct messages. Hold a Network icon and release to mute it. An Android notification requires system permission and a running, connected Gnode process. There is no push service to wake a stopped app. **Settings** shows the installed version and can check GitHub on demand.

Android supports voice and video calls, text channels, DMs, offline queues, local history, Network creation and member hosting. Android tries direct TCP, opt-in HyperDHT and an optional operator-run relay, with Noise authentication. Choose **Share screen** in a call, approve Android capture, and stop in the call or from the system notification. Physical screen capture still needs testing. See [community tools](docs/community-tools.md) for volunteer limits and administration. Primary migrations require desktop. It uses the older Node.js Mobile 18.20.4 runtime. Treat this as a test release and use non-sensitive data.

## Verification

The 0.4.3 APK updated a 0.4.2 emulator identity in place. Run `node test/android-call.cjs --host-only --background` with the unpacked Windows build and a disposable Android emulator on port 5574. Grant microphone, notification and camera access for the test. Join with video, let the test move to Home, sleep, wake and reopen, then hang up from the notification. The test verifies continued inbound audio packets on Windows and call service cleanup. It uses simulated devices.

The 0.4.2 APK updated a 0.4.1 emulator profile in place. With direct routes suppressed by the test, Android showed **Via host** and exchanged audio and video with the packaged Windows app. Use `node test/android-call.cjs --host-only` for this test. The emulator and Windows ran on the same machine. Physical carrier networks remain unverified.

The Android 16 emulator and Windows 0.4.0 exchanged audio and video using simulated devices. The desktop decoded camera frames, received audio packets and received remote reports for both outgoing tracks. Run `node test/android-call.cjs` with a disposable emulator on port 5574, a test identity and the unpacked 0.4.35 Windows release. Accept the invitation, join with video and disconnect when prompted. Physical microphones, audio quality, independent cellular networks and TURN still need testing.

The 0.4.0 APK updated the previous emulator installation in place. With all direct addresses omitted from the test invite, an Android 16 emulator used public discovery to join, reply, take over and return a message to the desktop. A separate test verified relay fallback. The devices shared a PC. Independent ISPs and physical Android hardware remain untested.

### Earlier 0.3.1 results

- The Android 16 x86-64 emulator ran the APK with the Windows host and client protocol. A two-member trial let the phone host alone, post and return the message once to the original desktop. A separate third-client trial exchanged traffic through the Android listener, verified failback and reopened the same phone identity after process termination. The emulator used a local port forward for the third client because it runs behind a virtual router.
- An Android-created Network accepted a desktop invitation and message with the app in the background. Primary pause and resume worked. A QR image generated with the desktop settings was decoded in a unit test. A physical camera, physical ARM64 phone, independent routers, lengthy sleep and cellular connections were not tested.
- The Windows test suite passed 16 tests. See test/android.test.cjs, test/android-handoff.cjs and test/android-two-devices.cjs. The two emulator scripts target a disposable Android emulator on port 5574 with an existing test identity. They use test-only local hosts.

## Build notes

From the project root, run `npm ci` then `npm run package:android` in PowerShell on Windows. The build uses Node 22, JDK 17, Android SDK platform 35 and build-tools 35.0.0. This workstation has the Linux NDK 26.1.10909125 under the Android SDK, so the bridge is compiled via WSL with Ubuntu's patchelf. Run `pwsh -File android/build.ps1 -Native` to regenerate the libraries after a bridge change. The build pins the Android runtime archive and license by SHA-256. License notices are bundled in assets/licenses.txt.

Keep .cache/mobile/local-test.p12 and .cache/mobile/local-test.pass private and backed up together for updates. They are local testing credentials. An APK signed with another key cannot update this app in place.
