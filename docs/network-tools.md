# Network tools and compatibility

Use updated hosts and clients together. Old hosts can reject new administrative requests. Test with disposable identities before turning on device restrictions on an existing Network.

## Playing a game

Choose **Settings → Profile → 🎮 Playing**, enter a game title, choose when it clears and save. This is a normal custom status on desktop, Android and web. It stays visible until cleared or expired, even after a game closes.

On Windows, **Show detected games on this PC** is off by default. When enabled, Gnode checks executable names against a local list every 15 seconds in Standard mode. Invisible presence pauses detection. Only the recognized title is shared with connected Networks. An updated host publishes it as temporary activity while that device is connected. Closing the game or turning off detection reveals your saved status again. Use the manual option for games outside the list.

## Activity and chat

Open **Activity inbox** next to Direct messages. Filter the feed by Messages, Calls, Requests or Events. The settings button opens streamer mode, the current conversation’s mute timer and missed-call history controls. Mentions, replies, DMs, friend requests, missed calls and upcoming events are derived from local data. Calls ring while the client is running, subject to notification settings, presence and browser audio restrictions. Decline dismisses the ring locally. A missed call is recorded on the device that saw it. Joining an existing DM call may still require TURN or consent to connect directly. No central push service wakes a closed app.

Use the Network context menu to pause notifications, or open Activity to set a conversation timer. Streamer mode silences notifications and conceals the invite, QR and recovery phrase displays. Check the shared window before broadcasting. Neither ordinary conversation text nor every account identifier is concealed.

Select text and tap **Aa** inside the message box to apply bold, italic, spoiler, quote or code formatting. The same toolbar lets you attach files and set an expiration timer for the next message. Tap the timer above the message to change it. Expiring posts are excluded from public catch-up. Updated clients hide them when the sender's deadline passes, and the primary periodically cleans up. Other clients, backups, unsynchronized hosts, exported files and screen captures can retain information. The timer does not revoke file access early. Link previews use the hostname and path in the message, without contacting the destination.

Use Network search for combinations such as `from:"Mia K" in:general has:image after:2026-06-01`. Dates use local midnight and the before date is exclusive. Other filters include has:poll, has:file, has:link, has:video, is:pinned and is:reply. Search reads local history and cannot retrieve previously inaccessible channels.

Multiple attachments and files up to 64 MiB each use an updated primary. The message text acts as a caption. The sender encrypts 256 KiB chunks for existing recipients. A retry with the same file, account, app data and channel can continue an incomplete upload. Downloads verify the file hash before saving. Storage is bounded and files expire after seven days. Recipients joining later are not added to the encryption envelopes. An online volunteer may opt into **Volunteer file cache** under **Safety & access**. This covers new transfers visible to that volunteer, subject to bandwidth and disk limits. Other volunteers can lack the file. Use a Network conversation for large transfers.

## Public Network landing pages

Open **Network settings → Public page** as the owner. Preview the introduction, then select any rules and event titles you want to show. Nothing is published automatically. You must be connected to the primary and have Internet invites and public listing enabled to export. Check **Access** before you proceed. Listing allows anyone with the Network key to request membership.

- **Copy page link** puts a snapshot in the fragment of a Gnode Web URL. You can choose any trusted HTTPS deployment of the updated client. The default is `https://gnode.chat/app/`. Shared links carry text, accent color and the public Network key. If the URL is too long, remove details or use the HTML file.
- **Save HTML** creates a standalone `index.html` with no scripts or external resources. You can include the Network icon and banner. Upload the file to a static site you control. Check for an existing index file before uploading.
- **Join in Gnode** opens the native app. **Join in browser** continues through account setup or unlock, then asks for confirmation. Both require clients with public page support. Browser membership also needs a reachable web-enabled host. The host checks the current public listing. No private invite code is generated.

A link or file is a snapshot. Anyone can forward or edit it. Verify the Network key separately and treat every included field as public. Rules and events can change. Share a new snapshot after edits. Unlisting stops new public admissions on the primary. Offline volunteers may temporarily retain older policies. It cannot recall copies or remove existing members.

## Device access and recovery

1. Link a second native device and connect both to the same updated primary.
2. Open **Network settings → Safety & access → Devices & encrypted sync** on both. Compare the public device IDs, select the known devices and apply the list. A new unapproved installation can display its ID in the rejection message. Add that ID on an approved device and reconnect.
3. Optionally enable automatic sync on both. The primary forwards the latest encrypted snapshot per device. Appearance, selected sound settings and text-channel draft text are included. Imported drafts can replace local drafts. Simultaneous edits are not merged. Send or import manually for a one-time transfer. The Network delivers existing accessible message history separately. Direct friend history follows its own peer connection.
4. To remove a device, deselect it from another approved device. The primary disconnects it and refreshes the signed volunteer roster. A stale volunteer may keep its last grant while offline. Keep a second approved device available.

These are per-Network access controls. Linked devices still hold the same account identity key. Removing an installation does not rotate the account identity, change trusted direct connections, or destroy copies it already holds. A device that retains the shared identity can still act outside a protected Network. Browser-only and older clients cannot satisfy this device challenge. A recovery file restores the account without copying the local device secret. Restoring a backup cannot bypass an access list.

Under **Account & recovery**, choose scheduled backup and select a writable folder, including a mounted network folder where supported. The daily, three-day and weekly schedules run while the account is active. Keep the password separately. Manage old backup files yourself.

## Administration and calls

- **Events & identity** contains nicknames, RSVPs, event reminders, Network appearance and owner-controlled role priority. Color priority uses the highest ranked assigned custom role. Grants remain additive. Full invites can carry a sender-supplied preview. Short links and large invites may omit it.
- **Safety & access** includes a local estimate of remaining ready hosts, a privacy summary, permission preview, join protection and bot controls. Automatic lockdown is based on recent primary joins. An offline volunteer can still use an earlier signed admission policy. Inspect before and after values on supported entries in the audit log.
- Use a separate non-admin account for each bot. Select allowed channels and enter command names without slashes. The host enforces access. Compatible Gnode bot clients enforce command lists. Command suggestions use the advertised names. Never paste credentials into command arguments.
- **Voice rooms** contains stage controls, server mute and deafen, moving and disconnecting members, and AFK routing. Updated clients enforce stage and audio rules. Moderator moves start muted. A modified client may ignore local media controls. Disconnect a participant to remove them from a call.
- **Call tools** has separate pages for Microphone, Camera, Screen share, People and Connection. Connection shows each participant’s latency, packet loss and traffic estimates. Adaptive video adjusts camera quality during a call.
- **Watch together** uses the existing encrypted call to coordinate viewing. Everyone needs an updated app and a working call connection. Network calls also need the primary host online.
  - Select the **Watch together** clapperboard beside the soundboard, then choose **Local file** to share a video from your device. Stop sharing your screen first. The video appears as a tile alongside participants on desktop, Android and web.
  - In Standard mode with Internet enabled, select **YouTube**, paste a video link and select **Share**. If loading fails, **Retry** reopens the player without disconnecting the call. YouTube errors 101 and 150 mean the owner has disabled embedding. The call carries a video ID and playback state. Each viewer connects to YouTube after choosing **Join stream**. YouTube can see the viewer’s IP address. The sharer controls the original player. Permitted viewers can pause and resume the group. You may need to press play locally. Ads, embedding limits, availability and buffering can affect synchronization.
  - For live IPTV, select **Live IPTV** and paste an HTTPS link ending in `.m3u8` on desktop or web. Use a stream you have permission to share. Android can join. The playlist and segments must allow cross-origin playback, support the browser’s codecs and work without cookies, redirects or DRM. Only the sharer requests the playlist and segments. Viewers receive call audio and video, with local volume and no shared seeking. A provider can see the sharer's IP and requests.
  - Select **Join stream** on the tile to receive the current scene, even when paused. If your browser blocks autoplay, select **Tap to play**. Use **Stop watching** to leave and rejoin later. Only the person sharing can choose a file or **Stop sharing** for everyone.
  - In a Network voice channel, members who join the stream can use **Play together**, **Pause all** and the timeline by default. In **Network settings → Roles**, the owner can turn off **Control Watch Together** on a custom role to let people watch without sharing or controlling videos. Keep **Join calls** on. Any assigned role with the permission grants control. Owners and administrators always have control. In DM calls or when an older client shares a video, the sharer controls playback.
  - Tap the playing video to hide or show its controls. Use **Movie volume** or tap the speaker to mute the video locally. Gnode remembers your volume on this device. Voice chat and other viewers' audio stay unchanged. The participant volume and deafen controls still apply.
  - For local videos and IPTV, Gnode sends decoded video and audio to each viewer who joins. The original file, its name and its path stay on the sharing device. Each viewer uses additional upload bandwidth. Video capture is limited to 1280 pixels on the longer edge and 30 frames per second. The call’s screen sharing limits and network conditions can lower these further.
  - If an invitation arrives but the call itself cannot carry audio or video, check the call connection first. For a browser and a native app, use compatible TURN settings, or approve a one-time direct call with a trusted friend. Direct calls can expose your IP address to the other participant.
- On native desktop, background push to talk temporarily registers an optional F6–F9 shortcut while calling. It uses system key repeat and a release timeout. A brief audio tail is possible. Use right Ctrl in the focused app for exact release handling.

When self-hosting the web client, serve `youtube.html` alongside `index.html` from the same build. Keep the player isolated. The main app does not load YouTube scripts.

### Call tools on desktop, Android and web

- **Camera background** lets you blur your surroundings, use the Aurora backdrop or choose a JPEG, PNG or WebP up to 10 MB. Choose before enabling the camera or switch during the call. The preview is live. The local person mask can miss edges and is unsuitable for hiding sensitive information. If processing fails, video switches off.
- **Voice isolation** uses RNNoise on this device, on top of any capture processing already enabled. It can affect music and quiet speech. Turn it off for the regular microphone. Effects and voice isolation apply only to this call and require compatible WebAssembly and browser media APIs.
- **People** remembers playback volume by participant on this device. The same level controls their microphone, shared audio and soundboard. Return to 100% to clear the override.
- **Screen share quality** sets the target resolution, frame rate and maximum video bitrate for each viewer. A call with three viewers can use three times that bitrate, plus audio and protocol overhead. Desktop and web offer up to 2160p and 60 fps where supported. Android projection supports up to 960 pixels on the long edge and 8 fps. Connection conditions, capture hardware and browser limits can lower actual quality. Camera adaptation remains separate.

For separate hosting instructions see [Community deployment](community-deployment.md).
