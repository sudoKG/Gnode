# Network tools and compatibility

Use updated hosts and clients together. Old hosts can reject new administrative requests. Test with disposable identities before turning on device restrictions on an existing Network.

## Activity and chat

Open **Activity inbox** next to Direct messages. Mentions, replies, DMs, friend requests, missed calls and upcoming events are derived from local data. Calls ring while the client is running, subject to notification settings, presence and browser audio restrictions. Decline dismisses the ring locally. A missed call is recorded on the device that saw it. Joining an existing DM call may still require TURN or consent to connect directly. No central push service wakes a closed app.

Use the Network context menu to pause notifications, or open Activity to set a conversation timer. Streamer mode silences notifications and conceals the invite, QR and recovery phrase displays. Check the shared window before broadcasting. Neither ordinary conversation text nor every account identifier is concealed.

The **Aa +** menu offers selection formatting, attachment management and a one-message expiration timer. Expiring posts are excluded from public catch-up. Updated clients hide them when the sender's deadline passes, and the primary periodically cleans up. Other clients, backups, unsynchronized hosts, exported files and screen captures can retain information. The timer does not revoke file access early. Link previews use the hostname and path in the message, without contacting the destination.

Use Network search for combinations such as `from:"Mia K" in:general has:image after:2026-06-01`. Dates use local midnight and the before date is exclusive. Other filters include has:poll, has:file, has:link, has:video, is:pinned and is:reply. Search reads local history and cannot retrieve previously inaccessible channels.

Multiple attachments and files up to 64 MiB each use an updated primary. The message text acts as a caption. The sender encrypts 256 KiB chunks for existing recipients. A retry with the same file, account, app data and channel can continue an incomplete upload. Downloads verify the file hash before saving. Storage is bounded and files expire after seven days. Recipients joining later are not added to the encryption envelopes. An online volunteer may opt into **Volunteer file cache** under **Safety & access**. This covers new transfers visible to that volunteer, subject to bandwidth and disk limits. Other volunteers can lack the file. Use a Network conversation for large transfers.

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
- **Call tools** displays live traffic estimates and microphone levels and offers noise suppression, an activation threshold, adaptive video, supported picture-in-picture and **Watch together**. Pick your own copy of a video and use Play together, Pause all or Sync to me. Playback commands are live. Files and paths stay local. No remote video service is required.
- On native desktop, background push to talk temporarily registers an optional F6–F9 shortcut while calling. It uses system key repeat and a release timeout. A brief audio tail is possible. Use right Ctrl in the focused app for exact release handling.

For separate hosting instructions see [Community deployment](community-deployment.md).
