# Community tools in Gnode 0.4.24

These changes require updated clients. Use an updated primary for the new moderation and profile controls. Nothing here requires a Gnode cloud account.

## Run a Network

- **Network settings → Live map** shows the host and volunteers. On desktop and Android, refresh the device measurements to see uptime, transport, recent replication, queued sends, application traffic and storage. Host counts measure connections, not unique people.
- **Storage & limits** controls this device's volunteer copy. Set local start and end hours, daily traffic and disk budgets, plus a minimum battery percentage on Android. Equal hours allow all day. Zero disables a numeric limit. Hosting pauses at a limit and checks periodically for room to resume. The daily counter resets at local midnight. Measurements count app data and encrypted events, excluding protocol overhead, database indexes and backups. Leave headroom. Limits do not apply to your primary or your personal chat traffic.
- Review large channel attachments before clearing them. Each attachment and its caption form one encrypted post, so clearing one removes that entire local post. This does not delete posts from other members, the host or the replica. History may download again. Direct messages are excluded.
- Select the **shield** in chat or a call to inspect the selected route and who can see your connection address. This describes that connection only. Direct friend links can stay active separately.
- **Manage Network folders** in the rail groups Networks on this device. Select them in the editor or drag a bubble onto a folder. Removing a folder keeps its Networks.
- **My profile** lets you set a local-to-this-Network avatar, pronouns, bio, banner color and tagline. Small animated GIFs are supported up to 17 KiB and 512 × 512. Members can still see global profile data.
- **Verify identity** on a member profile compares both public account IDs. Scan the other person's QR in person or compare the complete code over a separate trusted channel. A match does not grant Direct access or identify an individual device.

## Deliver a Direct message while a friend is offline

Desktop and Android use **Settings → Connections → Offline Direct delivery**. This is off by default. Shared Network DMs continue through the Network. For independent DMs, pick a trusted mutual friend who opts in to volunteer. Both participants must select that same volunteer. All three need separately approved Direct links on the devices involved. Direct peers can see each other's IPs.

The sender must reach the volunteer, who must later overlap with the recipient. The volunteer sees the account IDs, timing and sizes. Message bodies stay encrypted to the conversation participants. The volunteer queues small one-to-one messages for up to 24 hours, with a 64 KiB envelope limit, 12 per sender and 64 total. A recipient-signed acknowledgement can clear the sender's outbox. The original can still deliver over Direct if the volunteer expires or goes away. Expired items are pruned on startup if the app was closed. Local discard cannot recall a copy already sent. Turning off volunteering clears that device's queue.

## Moderate a channel

**Network settings → Moderation** combines reports with AutoMod. The primary rate-limits posting. Updated clients apply phrase, invite and mention rules locally to keep channel text encrypted. Rules are visible to members and a modified client can bypass outgoing checks. Admins can review unfiltered posts. These controls exclude DMs.

Use **Report message** on someone else's channel post. The report shares your account ID, post reference, reason and a short excerpt encrypted for the owner and admins at the time. This can disclose a private channel excerpt to an admin outside the channel. The excerpt is the reporter's account of the post. Check the original before taking action. New admins cannot decrypt old reports. Resolving removes the queue entry and adds an audit entry. The host accepts up to four reports per minute per reporter and 100 open reports.

## Move a primary or transfer ownership

On the owning desktop primary, open **Network settings → Move primary**. Choose yourself to move hosts or select an existing member for an ownership handoff. Verify their full account ID first. The destination must already have joined the Network on desktop for a handoff. Stop volunteering there and leave any call.

**Saving the encrypted transfer retires the source primary.** The source verifies the new file before removing its hosting records. Preserve the file and password separately until the destination is working. This is a move, not a routine backup. There can be downtime. The archive contains the Network signing key, configuration, invitations, encrypted events, reports and read state, up to 64 MiB before wrapping. It excludes the owner's personal identity key. Transferring to another member encrypts the handoff to that account and makes the former owner a member. Only transfer between trusted operators. Old backups could still contain the Network signing key.

Sign in as the destination owner and use **Add a Network → Import Network**. Check Internet and local connectivity, then update addresses or invites if needed. The Network ID remains the same. Never start two primaries from the same archive.

For a same-owner move to a dedicated server, set `GNODE_DATA` to a fresh directory, `GNODE_IMPORT` to the archive and `GNODE_IMPORT_PASSWORD_FILE` to a private file holding the password. Run `node host/index.cjs` using your normal address settings. Remove the two import variables before restarting. Member handoffs require the recipient's desktop.

## Mobile clients and local Mac previews

Android calls can share the screen. Approve the system capture prompt each time. Stop from the call or the Android notification. Captured video uses the existing call route, limited to 960 pixels on the longer edge and up to eight frames per second. Microphone audio stays separate. There is no system audio capture.

For iPhone, serve **all** of `dist/web/` over HTTPS with the existing PHP connection service, including the manifest and icon. Open the deployed app in Safari and choose **Share → Add to Home Screen**. This is a web member client. It needs a reachable web-enabled host and cannot volunteer, host a primary or send Android screen captures. Save an encrypted account backup before switching browser storage contexts.

For a local Mac test, cache the matching official Electron Darwin arm64 and x64 ZIPs in `.cache/` and run `npm run package:mac-preview` on the Windows build machine with Python 3.11 or later. The script checks pinned hashes and bundles each architecture's native modules. Extract the matching ZIP from `release/preview` on a Mac, inspect and run `bash "Prepare Gnode.command"` from the extracted folder to ad hoc sign and verify your own local build. No Developer ID signing, notarization or Mac update channel is included. The packages have not been run on macOS.
