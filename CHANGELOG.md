# Changelog

## 0.4.36 | Watch Together, game statuses and directory edits

- **Watch Together.** Use the clapperboard in a call to choose a local file, YouTube or live IPTV. YouTube viewers opt in and connect to YouTube individually. Use an embeddable video. Browser restrictions, ads and buffering can affect playback or sync.
- **Share live IPTV.** Start a compatible HTTPS .m3u8 stream from desktop or web. Android can join. Your link stays on the sharing device. Use streams you have permission to share. The source must allow cross-origin requests and work without cookies, redirects or DRM.
- **Playing status.** Set a game manually on desktop, Android or web. Windows users can opt into local detection in Settings → Profile. Only a recognized game title is sent to connected Networks with updated hosts. Detection pauses while invisible or outside Standard mode.
- **Edit your Network listing.** Owners connected to the updated primary host can copy a short-lived owner code from Network settings → Public page → Directory listing. Choose Edit my listing in the [directory](https://gnode.chat/servers/). The old listing stays visible until a moderator approves the changes.

## 0.4.35 | Mesh balancing, device sync and large files

- **Mesh 3.0** weighs available slots, load and resource limits when selecting volunteer routes. Native devices also consider latency and avoid rebalancing during an active call.
- **Sync linked devices.** On desktop and Android, approve your devices under Network settings → Safety & access → Devices & encrypted sync, then enable account sync on both. Share Internet Network memberships, friends, groups, selected preferences and text drafts, including DMs. Chat history loads from reachable sources. Hosting keys and direct connection permissions stay local.
- **Move a call.** Select **Move call here** in the same voice room on your other linked native device. The receiving device requests microphone access first. Expect a brief audio gap while media reconnects.
- **Send files up to 2 GiB.** Native downloads resume from local checkpoints and can use two eligible Mesh caches. Browser resume lasts while the viewer stays open. Allow extra disk space for encrypted chunks and export.
- **Android** slows idle background checks and repeated retries to save battery. Active calls and hosts keep their normal pace.
- **Organize and discover Networks.** Folder editing now includes color presets, Network photos, selection counts and search for longer lists. Submit a public page to the [moderated Network directory](https://gnode.chat/servers/) or [host your own directory](https://github.com/sudoKG/gnodeSite/tree/main/servers).

Update the primary host and participating devices to use the new sync, call and transfer features. [Setup and limits](https://github.com/sudoKG/Gnode/blob/v0.4.35/docs/mesh-and-devices.md)

## 0.4.34 | Gnode Mesh 2.0 Stages 2 and 3

- **Keep conversations in order.** Signed message clocks let devices agree on the order of accepted channel posts and resolve conflicting edits when volunteer hosts reconnect.
- **Keep a Network running during outages.** Owners can let existing admins extend a signed hosting grant once by seven days and issue ten-minute timeouts. Volunteering alone grants no administrative rights. The primary retains control over roles, bans and ownership.
- **Use Mesh in Gnode Web.** Choose Network hosting and enable Mesh delivery for the session. A compatible desktop volunteer can deliver encrypted channel posts over WebRTC. The browser remains a recipient.
- **Bring more people into calls.** Mesh voice channels can now admit up to 16 participants. The default remains eight. Native clients can prepare a backup connection and route encrypted media through a shared volunteer. Handoffs can briefly interrupt calls. Video performance depends on bandwidth and device capacity.
- **Recover file chunks from volunteers.** Opted-in caches can share missing encrypted chunks with authorized original recipients for up to seven days. This feature excludes DMs.

Update the primary, volunteers and participating devices. Mesh requires Standard mode on native clients. Volunteers may see IP addresses and traffic timing. No new central Mesh service is required. [Setup and limits](https://github.com/sudoKG/Gnode/blob/v0.4.34/docs/mesh-preview.md)

## 0.4.33 | Gnode Mesh 2.0 Stage 1

- **Share connections through member hosts.** Owners can enable Gnode Mesh under Network hosting. Volunteers choose how many connections to serve. Other members can opt into Mesh delivery and share a volunteer's connection to the primary. No new Gnode-operated service is required.
- **Recover missed channel posts.** Your client checks the digest from the primary and verifies the author's signature. If a copy is missing or mismatched, it retries from the last verified position.
- **Track individual copies.** Volunteers sign confirmations for the posts they stored. Gnode can repair skipped copies and merge eligible posts when separated hosts reconnect.
- **Grow your Network.** Updated hosts support up to 2,048 members and 128 direct connections. With sufficient volunteer slots, the limit is 256 total sessions. Presence and voice changes avoid unnecessary roster writes.

Update the primary, volunteers and participating members. Mesh is opt-in on Windows, Linux and Android in Standard mode. Gnode Web keeps its existing connection path. Volunteers can see connecting IP addresses and traffic patterns. The primary still controls membership, permissions and ordering. [Setup and limits](https://github.com/sudoKG/Gnode/blob/v0.4.33/docs/mesh-preview.md)

## 0.4.32 | Soundboard and Network media library

- **Play ten new effects.** Open the soundboard in a call to try Boing, Huh?, Smack, Toot, Squawk, Bonk, Whoops, Scratch, Ba dum and Pew! Each tap plays immediately. Up to ten clips overlap. The newest tap replaces the oldest when all ten are playing.
- **Listen privately.** Use Preview only before sharing a clip. Adjust soundboard volume or mute it locally. Voice levels and noise suppression have their own tab. Message notification tones stay separate.
- **Manage Network media.** Open Network settings → Media library for separate Emoji, Stickers and Sounds tabs. Import up to 60 seconds of audio (4 MiB), trim it to four seconds or less, adjust gain and preview the result. Edit existing sounds in place, search, rename or remove items and see storage usage.
- **Tell Android notifications apart.** Hosting and background connectivity have their own status icons. The chat bubble is reserved for messages.

Update everyone in the call to hear the new built-in effects without the old cooldown. Update the primary host to edit saved sound clips in place.

## 0.4.31 | Public pages, profiles and more resilient Networks

- **Share a public Network.** The settings preview, portable link and standalone HTML now share a responsive layout. Owners can use **Network settings → Public page → Check name** to publish an optional address like `gnode.chat/n/my-club`. Checking sends the name and Network key to gnode.chat. Publishing stores the selected public snapshot there. Each Network can reserve one name. Unpublishing hides the page and keeps the name reserved.
- **Keep conversations moving.** History loads in smaller batches. Desktop and Android can try alternate hosts when a route stalls. The resilience score shows how much volunteer coverage your Network has. Calls can briefly pause during a handoff.
- **Reconnect on Android.** Gnode checks the connection when the app resumes or the phone changes networks. Android power settings can still delay messages.
- **Sync across approved devices.** Opt in under **Network settings → Safety & access → Devices & encrypted sync** to share supported preferences and channel drafts between desktop and Android. DM drafts and connection credentials stay local.
- **Personalize your Network.** Add custom emoji, profile banners, pronouns, interests and a website. Choose a status emoji and a time for it to clear.

Update your primary host and volunteers for the new features. Existing portable links and self-hosted pages work independently of the optional directory.

## 0.4.30 | Larger Networks and Android background messaging

- **Grow your Network.** Updated hosts accept up to 1,024 members and 128 simultaneous connections. Compatible clients receive signed roster changes after the initial snapshot. Channel indexes and faster catch-up reduce work when switching rooms or reconnecting.
- **Stay connected on Android.** Enable **Settings → Notifications → Stay connected in the background** and save. Your existing notification preferences still apply. You can turn it off from the ongoing notification without changing your hosting settings. Background connections use battery and data. Android power restrictions can delay alerts.
- **Browse test accounts separately.** Gnode Community keeps its offline load-test accounts in a separate, searchable group. They receive no message keys and do not count toward public membership totals.

Update the Network host and clients to use the larger limits and incremental updates. Open [Gnode Web](https://gnode.chat/app/) or reload an existing tab for the updated browser client.

## 0.4.29 | Watch Together in the call and shared playback

- **Watch alongside your friends.** The video appears as a tile beside everyone in the call on desktop, Android and web. Choose the clapperboard to share a file or select **Join stream** on the tile. Tap the video to hide or show controls.
- **Share the controls.** In the Lounge and other Network voice channels, viewers can play, pause and seek together by default. Owners can change **Control Watch Together** under **Network settings → Roles**. Any assigned role can grant control. Volume stays personal. Only the sharer can end the stream. In DM calls, playback stays with the sharer.
- **Format a message from the composer.** Select text and choose **Aa** for bold, italic, spoilers, quotes and code. Attach files and set a one-message timer in the same toolbar.

Update the Network host and participants or reload [Gnode Web](https://gnode.chat/app/). See the [Watch Together guide](https://github.com/sudoKG/Gnode/blob/v0.4.29/docs/network-tools.md) for connection requirements.

## 0.4.28 | Watch Together volume and quick access

- **Open Watch Together in one tap.** Look for the clapperboard beside the soundboard on desktop, Android and web. Use it to start sharing or reopen the player during a call.
- **Turn down the movie and keep hearing your friends.** Set movie playback from 0 to 100% in the full player or mini player. Gnode remembers the level on this device. Tap the speaker to mute and restore the previous level during a call. Your adjustments leave voice chat and other viewers' audio unchanged.
- **Keep the call controls within reach.** The mini player sits below the controls, and narrow screens put call status and tools on a separate row.

Update your installed app or reload [Gnode Web](https://gnode.chat/app/). See the [Watch Together guide](https://github.com/sudoKG/Gnode/blob/v0.4.28/docs/network-tools.md) for connection requirements.

## 0.4.27 | Watch Together streaming

- **Share one video.** Open Call tools, select Watch together and choose a video. Gnode streams the picture and sound through the existing encrypted call to people who accept the invitation.
- **Join from another device.** Tap Watch together to see the current scene without selecting a second file. The person sharing controls playback. Viewers can mute locally, switch to the mini player, leave and rejoin.
- **Update both sides.** Earlier versions only synchronized playback commands. Update your apps and reload [Gnode Web](https://gnode.chat/app/). A working media connection is required. Network calls need the primary host online. Stop sharing your screen before sharing a video. [See the guide](https://github.com/sudoKG/Gnode/blob/v0.4.27/docs/network-tools.md).

## 0.4.26 | Call tools, Watch Together and public Network pages

- **Find call controls faster.** Switch between dedicated microphone, camera, screen sharing, participant volume, connection and playback pages. Check latency, packet loss and traffic by participant.
- **Tune audio and video.** Try local RNNoise voice isolation, blur or replace your camera background, remember volume by person and set screen resolution, frame rate and maximum bitrate per viewer. Camera masking can miss details around you.
- **Watch Together.** Invite call participants to open the same video on their own devices. Share play, pause and seek controls, join a video already in progress, or switch between theater and mini player views. Android now opens the video picker. Network calls require the primary host. Update all viewers for the new controls.
- **Filter Activity.** Browse messages, calls, friend requests and events separately. Manage mute timers, streamer mode and missed-call history in inbox settings.
- **Share a public Network page.** Owners can preview and export a public introduction with selected rules and events. Visitors can open the app or join through a web-enabled host. Only include information you want to make public. See the [Network tools guide](https://github.com/sudoKG/Gnode/blob/v0.4.26/docs/network-tools.md).

## 0.4.25 | Activity inbox, encrypted transfers and voice tools

- **Catch up in one place.** Open Activity for mentions, replies, DMs, friend requests, missed calls and upcoming events. Pause notifications temporarily or use Streamer mode.
- **Find and format messages.** Combine search filters such as `from:"Mia K" in:general has:image`. Format selected text, preview links locally and set a timer for a single message. Backups and other copies can outlive the timer.
- **Share files.** Send multiple attachments with a caption, retry interrupted uploads and verify downloads. Encrypted files up to 64 MiB each stay on the updated primary for up to seven days. Volunteers can opt into caching eligible files.
- **Plan a gathering.** Set Network nicknames, customize appearance, organize events with RSVPs and run a Stage with speaker controls. Moderators can move members and configure an AFK room.
- **Tune a call.** Check microphone levels and connection stats, try adaptive video or use picture-in-picture where supported. Watch Together synchronizes playback commands while each participant plays a local video.
- **Manage access.** Preview permissions, review audit changes, restrict bots and configure automatic lockdown. Schedule backups and optionally sync selected preferences and channel drafts between native devices.
- **Host independently.** See the [community deployment guide](https://github.com/sudoKG/Gnode/blob/v0.4.25/docs/community-deployment.md) for the self-hosted web gateway and container setup.

Update hosts and clients together. Device approval applies to one Network and excludes browser and legacy clients. Keep another approved device available. Removing a device leaves its account key and existing copies intact. Offline volunteers may retain earlier grants. Read the [Network tools guide](https://github.com/sudoKG/Gnode/blob/v0.4.25/docs/network-tools.md) before enabling restrictions.

## 0.4.24 | Community hosting, ownership transfers and moderation

- **Manage your Network.** Check connection health, traffic and storage, clear selected local media posts, and set volunteer hosting hours, disk and daily transfer limits. Android volunteers can also set a battery threshold.
- **Move a Network.** Desktop owners can transfer the primary and ownership to an existing member or migrate to another computer or dedicated server. Saving the encrypted file retires the current primary. Keep the archive and password safe and transfer only between trusted operators.
- **Send offline Direct messages.** On desktop and Android, both friends can select the same trusted volunteer for small, encrypted one-to-one messages. This is off by default. The volunteer can see IDs, sizes and timing and queues messages for up to 24 hours. Direct connections can reveal IP addresses.
- **Check your connections.** Open the shield in chat or a call for route details. Compare account IDs by QR or code from a member profile.
- **Organize your communities.** Group Networks in folders, customize your profile for each Network and use small animated GIF avatars.
- **Moderate channels.** Configure AutoMod and review encrypted member reports. Clients filter content locally. The host enforces posting speed. Reports share a post excerpt with the current owner and admins.
- **Share your Android screen.** Approve capture for each call and stop from the call or system notification. Screen sharing sends video without system audio.
- **Use Gnode Web on a phone.** Open the Network drawer on narrow screens or add the web client to your iPhone Home Screen. Web clients still need a reachable host.
- **Build a bot.** Run commands under a dedicated member account with channel, role and cooldown controls.

Update the primary and participating devices for the new controls. Android screen capture was tested with a simulated feed. Physical Android capture and iPhone Safari still need hardware testing. [Community tools guide](https://github.com/sudoKG/Gnode/blob/v0.4.24/docs/community-tools.md) · [Bot SDK](https://github.com/sudoKG/Gnode/blob/v0.4.24/API.md#bot-sdk)

## 0.4.23 | Shared Networks and trusted connections

- **DMs use a shared Network by default.** Accepting a friend request keeps your messages on that Network. Desktop and Android also route Network voice and video through the active host by default. A failed host route never silently switches to direct media.
- **Review direct access on each device.** Existing independent connections start paused. Choose **Review trust** to reconnect, or **Manage trust** to pause access. Use **Stay connected** to enable Direct with a friend. Direct connections can reveal your IP to friends and discovery peers even outside calls.
- **Choose how to call on the web.** Before using your microphone, Gnode Web offers TURN-only calling or direct access for one call. For calls with desktop or Android, configure TURN on both sides or have both friends approve a one-time direct call in a shared DM. On the native app, open **Stay connected** to approve it.

The active Network host can see connecting IP addresses, including when one of you hosts. TURN operators can see your IP. Direct calls may reveal it to everyone who joins. Update both devices for the new controls.

## 0.4.22 | Calls, friend codes and group DMs without a shared Network

- **Call a friend directly.** On updated desktop and Android apps, choose **Direct** in your conversation and start a voice or video call. You can call even if neither of you belongs to a Network.
- **Add friends by QR or code.** Open **Add friend** from the welcome screen or Direct messages. Share the one-use code privately and check the account ID before accepting. Both devices need to be online. Codes expire after ten minutes.
- **Start an encrypted group DM.** Choose **Direct messages → Group DM** and select two to seven direct friends. Each friend accepts in **Invites**. Once everyone joins, members can keep chatting while the creator is offline. Start a new group to change membership.

Direct delivery needs peers to be online together. Direct connections can reveal IP addresses to participants and discovery peers. Standalone Gnode Web still uses shared Networks.

## 0.4.21 | Stay connected

- **Set up direct DMs from the conversation.** Open **Stay connected** to send or accept a friend request. Already friends? Choose **Enable direct DMs** and have your friend choose **Accept direct DMs**.
- **Track requests in real time.** The dialog updates as requests are accepted. Choose **Use Direct** to switch routes. Keep your shared Network until both devices show **Direct**. Direct connections can reveal your IP address to friends and discovery peers.
- **Keep the right connection for each chat.** Standalone web users can send friend requests and see how to set up direct DMs on desktop or Android. Standalone web sessions, group DMs and calls still need a shared Network. Private Network setup remains available in the guide.

## 0.4.20 | Direct friends and community tools

- **Stay connected after leaving a Network.** Add a friend on an updated primary host or choose **Enable direct DMs** in an existing conversation. Confirm that **Direct** appears on both devices before leaving. Desktop and Android can then exchange encrypted messages without a shared Network. The sender keeps queued messages until both devices can connect. Direct connections can reveal IP addresses. Turn off **Allow independent friend DMs** to pause discovery.
- **Keep your place across devices.** Unread counts survive restarts. Updated primary hosts sync encrypted read positions for their Networks. Linked devices sync direct DM read positions when connected to each other.
- **Make your Network your own.** Add custom emoji, stickers, profile banners and taglines. Type `#` to link a channel. Open **Network settings → Live map** to see the current host and available replicas.
- **Welcome members and manage busy channels.** Set a welcome guide, start channel, rules and posting limits. Owners can offer optional interest roles. An updated primary host is required for these controls.
- **Tune calls.** Try the soundboard, per-person volume controls and microphone noise suppression on supported devices.
- **Run dedicated hosts.** The [local host manager](https://github.com/sudoKG/Gnode/blob/v0.4.20/SELF_HOSTING.md#local-host-manager) runs from source with `npm run manager`. Its control panel stays on the host machine.

Standalone web sessions, group DMs and calls still use shared Networks. Back up your account before updating.

## 0.4.19 | Decentralized short invites

- **Share a short link.** Update the primary host, enable Internet invites and create a fresh invite. Paste it into [Invite links](https://gnode.chat/join/) or a trusted self-hosted copy. Choose **Short link** to share a 59-character URL on gnode.chat. The page generates it locally.
- **Join on desktop and Android.** Open the link in Gnode or paste it into **Join a Network**. When you confirm, Gnode uses Internet discovery in Standard mode to look up an encrypted, Network-signed record on HyperDHT. No central link directory is required.
- **Keep the full link.** Select **Full link** for standalone Web, older apps or a failed lookup. Existing and direct-only invites still work in full. Both formats share the same expiry, use limit and revocation. Keep both private.
- **Join through volunteers.** Updated, synchronized community hosts can refresh reusable invite records when offline joins are allowed. Limited-use invites need the primary. Even for permanent invites, the primary needs to renew the signed record at least every seven days for uninterrupted short-link access.

## 0.4.18 | Shareable links and permanent invites

- **Create a clickable invitation.** Paste a Network invite at [gnode.chat/join](https://gnode.chat/join/), then copy or share the URL. On Windows and Android, select **Open in Gnode** and confirm. Desktop, Android and Web also accept the full HTTPS URL in **Join a Network**.
- **Host the generator yourself.** Serve [one HTML file](https://github.com/sudoKG/gnodeSite/blob/main/join/index.html) from a trusted HTTPS site. It builds the URL locally. The invite stays in the URL fragment and carries the original access code and routing information. Share it privately.
- **Choose when invites expire.** Update the primary host, then choose **Never expires** independently of the use limit. Where supported, choose **Unlimited** as well for a standing invite. Revoke links in **Network settings → Invites**. Android now lets you choose limits before generating a link.
- **Offline joins.** Limited-use links still need the primary. Volunteer routes in reusable links last up to seven days. Generate a fresh link for offline joins after that. A permanent invite still works through the primary until revoked or used up.

## 0.4.17 | Join through community hosts

- **Join during an outage.** New members on desktop, Android and Web can join a public Network or use a reusable invite through a reachable, synchronized volunteer. Look for the **Provisional** status. Members can chat and call as their role allows. The primary confirms membership and syncs messages when it returns.
- **Prepare your Network.** Update the primary, volunteers and joining apps together. Under **Network hosting**, choose Trusted members or Community hosting and wait for a volunteer to sync. Offline joins start enabled. Owners can turn them off or control public joins and reusable invites separately. Browser joins also require web access on the primary and volunteer.
- **Share an invite.** On desktop choose **Invite people → Maximum uses → Reusable · offline joins**. Android can create a reusable link from the invite screen. Keep these links private. Existing limited-use links and administration still need the primary.
- **Access limits.** Volunteers may retain earlier rules for up to seven days. A disconnected host may miss a ban or revocation. Signed public listings may include volunteer transport IDs. The web connection service can cache Gnode Community’s signed public listing. Keep the volunteer online through synchronization. Changes in access, expired invites or a full Network can prevent confirmation.

## 0.4.16 | Web access through community hosts and account recovery

- **Web fallback for community hosting.** Returning browser members automatically try synchronized member hosts if the primary goes offline. Click the connection status to check saved fallback hosts. Android volunteers can opt in under Settings → Connections. Initial joins and administration still require the primary.

- **Prepare for an outage.** Update the desktop primary and volunteers, allow web members and let the hosts sync. Open Gnode Web while the primary is online, or restore a recent desktop account file containing the volunteer list. Returning members need a reachable volunteer with a current hosting grant. Grants last up to seven days. The browser reconnects when the primary returns.

- Open **Back up** in the top bar to save an encrypted account file or view your 24 recovery words. On a fresh browser, **Restore a web account** accepts the words, older web files and portable account files from Gnode 0.4.15 or later. The words recover your public ID only.
- **Export my data** saves a readable JSON copy of your profile, Network list and portable preferences. Standalone accounts can include their own sent messages loaded in the current tab. Paired users keep account recovery on their desktop.

## 0.4.15 | Account recovery, quieter notifications and manual update checks

- **Save a way back in.** New and existing accounts can set up a 24-word recovery phrase in **Settings → Account & recovery** on Android or **Settings → Profile → Account & recovery** on desktop. The words restore your public ID. Keep them private and rejoin Networks by invite.
- **Move between devices.** Save a password-protected account file with your profile, Networks and preferences. Include history or primary hosting separately, or schedule daily backups while your account is active. Files are limited to 32 MiB. Choose **Recover account** on a new device to preview the file. Stop the old host before resuming hosting. Save a backup before uninstalling.
- **Quieter chat.** Mentions and DMs trigger alerts by default. Use **Settings → Notifications** to control alerts globally or by Network. Right-click a Network or hold its icon on Android to mute its channels. DMs stay independent. These controls also work on Gnode Web.
- **Check for updates.** See your version and check GitHub immediately in **Settings → Profile** on desktop or **Settings** on Android, even after dismissing a release. Internet access is required.
- **Welcome characters.** Chick, Sprout and Kitten now blend into the Android conversation without a solid rectangle behind them.

## 0.4.14 | Android startup fix, channel history and welcomes

- **Android startup fix.** Gnode could close at “Opening your local profile” on both fresh installs and upgrades. If you cannot open the app, download the APK below and install it over your current version. Uninstalling or clearing app data removes your local identity and history.
- **Catch up when you join.** Read up to 25 recent text posts in a channel, then scroll up for earlier pages. This needs an updated primary host and an online member with the posts. Text and captions shared in open channels from this version onward can be read by future members. Older posts, restricted channels, DMs and attachment files are excluded.
- **Welcome new members.** Join notices appear in #general by default. Owners and admins can pick another open text channel or turn notices off in **Network settings → Overview**. Choose **Say hi** to reply with an animated Kitten, Chick or Sprout.
- **Member actions in chat.** Right-click a name or avatar in a message, or press and hold on Android, to open the same profile, conversation, friend and moderation options as the member list.
- **Voice sounds.** Hear distinct sounds when you enter or leave a call, and quieter sounds when others join or leave your call. Deafen silences them. Disable them in **Settings → Voice** or **Voice & video** on Android.

## 0.4.13 | Member menus and browser access

- Right-click a member in the member list or a voice channel. On Android, press and hold. Open a profile, start a DM or manage a friend request. Owners and administrators can time out, kick and ban eligible members. Kick and ban ask for confirmation.
- Chat headers keep mute, pins, search and the member list. Favorites and bookmarks have been removed from the interface. Existing local records are preserved.
- Gnode Web signup, restore, unlock and desktop pairing now fit narrow screens. The password field has a visibility toggle.
- **Privacy change for Windows and Linux hosts.** In Standard mode, Internet Networks now accept browser connections by default, including on upgrade unless explicitly disabled. The desktop checks gnode.chat for encrypted requests about every six seconds per Network. The site sees your IP and Network ID. Google STUN assists direct connections. Turn off **Settings > Connections > Allow web members on Internet Networks I host** to stop these checks and disconnect standalone browser members. LAN-only Networks and Tor and relay-only modes do not use this service. Private Networks still require an invite.

## 0.4.12 | Web accounts and emoji search

- Create a browser account at [gnode.chat/app](https://gnode.chat/app/) without pairing your own computer. Save the encrypted account file with **Link desktop**. Restore it on Windows or Linux to host Networks. Existing desktop pairing remains available.
- Windows and Linux hosts can enable **Settings > Connections > Allow web members on Internet Networks I host**. Web members need the primary host online and a direct WebRTC connection. The website handles short-lived, encrypted introductions using one-time account identifiers. It sees the Network ID and IP addresses. See the README for privacy and backup details.
- Search 1,870 emoji by name or keyword in chat and reactions. Browse eight categories, choose a skin tone and reuse recent choices. Android keeps its quick reactions.

## 0.4.11 • Gnode Web, Linux and chat preferences

- **[Open Gnode Web](https://gnode.chat/app/)** in a desktop browser. Exchange codes in **Settings → Profile → Gnode Web** on a trusted Windows or Linux desktop, compare the matching code and approve. Chat, join calls and manage Networks while the desktop stays online. Hosting runs on the desktop. Closing or reloading the tab ends the session.
- **Linux x64** is available as an AppImage and Debian package. Use a desktop keyring. Make the AppImage executable before launching.
- Channels and DMs open at the bottom by default. Gnode remembers where you were reading and follows new messages when you’re already at the bottom.
- Pick a sound for messages and another for mentions. Preview Bubble, Orbit, Sprout, Pixel or Prism in **Settings → Profile** on desktop or **Settings → Voice & video** on Android. Either can be turned off.
- Starting with 0.4.11, **Update now** downloads and verifies future releases inside Gnode. Windows and AppImage builds restart. Android and Debian use the system installer. Upgrade from 0.4.10 using the downloads below.

## 0.4.10 • Chat, media and navigation

- Edit a message in place without losing a draft. Create a poll with two to ten answers and see live voting percentages.
- Find GIFs with GifSnap, add a caption and send the image as an encrypted attachment. Voice recordings and inline images no longer show a filename row.
- Open images full-screen, zoom and pan, or use **Open in browser** from the viewer or the desktop image menu.
- Return to the last text channel in each Network and the last open DM. Hover over a DM timestamp or checkmarks, or hold the status on mobile, to see the Network used for that message. Failed messages show it automatically.
- Get a dismissible notice for a newer stable GitHub release when your device's download is available. Change this in **Settings → Connections**. Downloads and installation remain manual.

## 0.4.9 • User and group mentions

- Type `@` in a channel or direct message to find people by name. Tap a member or use the arrow keys and Enter or Tab. Select a sent tag to see the member's profile.
- Mention a role, use `@here` for online members or `@everyone` for everyone with channel access. Group mentions stay out of DMs.
- Owners can grant each type of group mention separately in the role editor. The three switches start off for custom roles. Owners and administrators have all three.
- Messages that mention you have a gold edge. Windows alerts respect your notification preferences. Android shows mentions in the app.
- Update the primary host, volunteer hosts and clients together. Older clients show plain text. Mention targets remain inside the encrypted message.

## 0.4.8 • Multiple roles and member profiles

- See every assigned role on a member's Network profile on Windows and Android.
- Owners can assign several roles at once, choose the name color and edit custom roles without recreating them. Role counts and member filters include every assignment.
- Posting, calls and restricted-channel access combine across roles. Removing one role preserves the rest. Existing single-role assignments carry over.
- Update the primary, volunteer hosts and members together. Older clients see only the first role and can miss recipients in restricted channels.

## 0.4.7 • Community, discovery and Network settings

- Join Gnode Community by default, leave and rejoin through the compass.
- Read the welcome in the Community announcement channel. Admins can edit channel introductions under Network settings → Channels.
- Discover owner-listed Networks via online members of shared Networks. Public joining uses the Network key and Internet discovery.
- Manage profiles, access, members, roles, invites, channels, bans and audit events on Windows and Android. Owners can edit existing custom roles.
- Drag Network bubbles to set your local order. Administrators can drag channels between categories without changing their type or permissions.

## 0.4.6 • Linked devices and unread DMs

- The Windows title bar and window controls follow Midnight, Daylight and High contrast.
- Use one account on Windows and Android at once. Link by QR or temporary link, approve with the code on your other device and keep previous accounts available under Settings. Linked devices have full account access and cannot be revoked individually.
- Load chat history and DMs from reachable hosts. Updated hosts sync signed profile changes and prevent two devices from joining calls as the same member on one Network.
- See unread senders and counts under Direct messages in the server rail. Tap a bubble to open the conversation. Counts combine messages from the same conversation across Networks.

## 0.4.5 • Copy message text

- Copy the original text of channel messages and DMs, including line breaks, emoji and Markdown. On Windows, hover for the copy icon or right-click for **Copy text**. On Android, long-press or tap **…** and choose **Copy text** above the reactions.

## 0.4.4 • Direct messages and roles

- Open the top-left bubble to see direct conversations across Networks. Select a shared Network in the conversation header to send through it. When only one remains, **Stay connected** explains how to set up another together.
- The Android left drawer shows Network bubbles beside the selected Network’s text and voice channels.
- Chat names now match member list role colors on Windows and Android. Owners can assign themselves a role while retaining ownership. Update the primary host to 0.4.4 for this permission.

## 0.4.3 • Background calls and mobile profiles

- Android calls keep voice connected when switching apps, locking the phone or browsing other Networks. The camera turns off in the background. The ongoing notification lets you return or hang up.
- Added Network photos on Windows and Android with administrator controls and signed community handoff. Update the primary host to change a photo.
- Added Android side drawers, profile photos in voice rosters, editable profiles, appearance, connection, call and storage settings.
- Added replies, edits, deletion, reactions and poll voting on Android.

## 0.4.2 • Calls across networks

- Added automatic encrypted media forwarding through the current primary or volunteer for Standard calls when direct WebRTC stalls. Update both callers and the active host.
- Added Android voice channels, direct calls, video, microphone and camera permissions, and foreground call controls from Android 0.4.1.
- Added forced fallback tests for desktop and Android.

## 0.4.0 • Internet invitations

- Enabled opt-in HyperDHT on Android and Internet access changes for existing Windows and Android Networks. Use a fresh [Internet invite](INTERNET.md).
- Added optional outbound TCP relay pairing to primary and volunteer hosts. The relay operator supplies a reachable server. No public relay is included.
- Added connection status and preserved direct-only and protected route options. Android version code 2 uses the same local testing certificate as the first APK.

## 0.3.1 • Windows window recovery

- Recover the desktop view automatically after a renderer crash while keeping the host running. Two automatic retries are allowed per minute.
- Added **Reload window** in the tray menu and a recovery screen for rendering errors.
- Tested a forced renderer crash after opening an isolated 0.2.0 profile in the unpacked Windows build. The replacement renderer showed the existing chat and composer with the same identity, Network key and listening port. Run `node test/upgrade.cjs` with both builds.

## 0.3.0 • Member hosting test release

- Added opt-in hosting for trusted members or the whole community, with a ready count, active host display and local withdrawal.
- Added signed, expiring host lists, encrypted history replication, automatic reconnection and reconciliation when the primary returns.
- Added call recovery after short handoffs. Screen sharing requires a manual restart.
- Preserved the Windows 0.2.0 profile and defaulted existing Networks to owner-only hosting. See [setup](MEMBER_HOSTING.md).

## 0.2.0 • Windows test release

- Isolated the desktop user data directory from other products named gnode.
- Added LAN discovery, role-controlled channels, friend requests, group conversations, reply threads, favorites, TCP forwarding and a headless secondary handoff.
- Added standalone Windows and Linux host artifacts, a Debian desktop package and packaged test coverage.
- Corrected WebRTC answer transceiver mapping and onboarding button contrast.

## 0.1.0 • Initial development build

Introduced local signing identities, encrypted SQLite records, invited Networks, channels, direct messages, media sessions and desktop distribution. Use a recovery export to transfer this build's profile.
