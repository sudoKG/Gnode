![Gnode — Chat without a center.](docs/gnode-banner.jpg)

# Gnode

**Encrypted chat, voice and video on Networks hosted by you and your community.**

Start a Network on your computer or phone. Invite friends, give each project a channel and jump into a call without leaving the conversation. Your identity lives on your devices. You can join multiple communities without giving a central service your email or message history.

**[Download for Windows x64](https://github.com/sudoKG/Gnode/releases/download/v0.4.36/gnode-Setup-0.4.36.exe)** · **[Download for Android](https://github.com/sudoKG/Gnode/releases/download/v0.4.36/gnode-Android-0.4.36.apk)** · **[Linux AppImage](https://github.com/sudoKG/Gnode/releases/download/v0.4.36/gnode-0.4.36-x86_64.AppImage)** · **[Linux DEB](https://github.com/sudoKG/Gnode/releases/download/v0.4.36/gnode-desktop-0.4.36-amd64.deb)** · **[Open Gnode Web](https://gnode.chat/app/)** · [Release v0.4.36](https://github.com/sudoKG/Gnode/releases/tag/v0.4.36) · [Build from source](#build-from-source)

> [!IMPORTANT]
> Gnode 0.4.36 is experimental. The Windows installer is unsigned and the Android APK uses a development certificate. Gnode hasn't had an independent security audit. Use test content and review the [release limits](KNOWN_LIMITATIONS.md) before sharing sensitive information.

![Gnode for Windows showing Leo and Maya in the Lounge voice channel while the team votes in #general](docs/screenshots/windows-call.png)

*In Orbit Studio, Leo and Maya stay in Lounge while Jun runs a poll from Android. The screenshots use a local test Network and sample accounts.*

## Start a conversation

1. **Create an identity.** Choose a display name and an optional photo. On desktop or Android, save your words and an encrypted file under **Settings → Account & recovery**. There’s no central password reset. Already have an account? [Link your second device](#one-account-on-two-devices).
2. **Pick a Network.** Join Gnode Community at signup, open a friend’s invite or choose **Create Network** to host your own. Each Network has its own members, rules and primary host.
3. **Invite someone.** On the primary, open **Invite people → Generate invite**. For a friend on another Wi-Fi network or mobile data, enable **Internet invites** first and wait for **Discovery active**. Share the fresh link or QR code privately. Limited-use links require the primary. [Reusable invites can work through volunteers](MEMBER_HOSTING.md#joining-while-the-primary-is-offline).
4. **Say hello in #general.** Post a message, share a file or start a poll. Choose **Lounge** to talk, turn on your camera or share a screen from desktop. Use different identities to test a call between two people.

**Want a clickable HTTPS link?** Paste your `gnode://join/…` invite into [**Invite links** on gnode.chat](https://gnode.chat/join/) or [host the standalone page](https://github.com/sudoKG/gnodeSite/blob/main/join/index.html) on a trusted HTTPS site. For new Internet invites, choose **Short link** for updated desktop and Android apps, or **Full link** for Gnode Web, older apps and fallback. Both formats share a use count and expiry. [How short links work](INTERNET.md#short-invite-links). Send the entire URL including the part after `#`. On Windows and Android, choose **Open in Gnode** and confirm in the app. You can also paste the HTTPS URL directly into **Join a Network**. Both formats grant access, so share them as carefully as the original invite.

[Windows troubleshooting](TROUBLESHOOTING.md) · [Android setup](ANDROID.md) · [Internet invites and relays](INTERNET.md)

## New in 0.4.36

**Watch Together** has a new picker for local files, YouTube and live IPTV. Share an authorized HTTPS .m3u8 stream from desktop or web. Android users can join. [Playback requirements and privacy](docs/network-tools.md)

**Playing status** works on all platforms. Windows users can opt into automatic detection for supported games under Settings → Profile.

**Network owners** can propose changes to their [directory listing](https://gnode.chat/servers/) using a short-lived owner code. The current page stays public until a moderator approves the changes.

## Mesh 3.0 and linked devices

**Mesh 3.0** selects volunteer routes based on available resources. Desktop and Android members can resume encrypted downloads up to 2 GiB and get chunks from two eligible volunteer caches.

**Linked devices** can sync Internet Network memberships, friend and group links, selected preferences and drafts. Move a call to another device in the same room. Android can slow idle background work to conserve battery. [Setup and limits](docs/mesh-and-devices.md)

**Network folders** have color presets, search and a clearer Network selection list. [Browse public Networks](https://gnode.chat/servers/) or [host an independent directory](https://github.com/sudoKG/gnodeSite/tree/main/servers).

## Mesh 2.0

**Gnode Mesh 2.0 Stages 2 and 3.** Devices can agree on message order after a split. Owners can delegate a one-time grant extension and short timeouts to existing admins. Standalone web members can opt into encrypted channel delivery through a volunteer for the current session.

**Calls and file sharing.** Mesh voice rooms support up to 16 participants. Native clients can prepare backup signaling, forward encrypted media through a shared volunteer and recover missing file chunks from opted-in caches. [Try Mesh on your Network](docs/mesh-preview.md)

## Mesh foundations

**Gnode Mesh 2.0 Stage 1.** Share encrypted delivery and missed channel posts through volunteer hosts. Owners enable Mesh in **Network hosting**. Each member can choose whether to serve traffic or share a host connection. Volunteers can see connecting IPs and traffic timing. [Set up Mesh](docs/mesh-preview.md)

**Recovery after a split.** Volunteers sign confirmations for individual posts. Gnode detects gaps, verifies recovered copies and merges eligible messages when hosts reconnect.

## Soundboard and media library

**Ten new sound effects.** Open the soundboard during a call. Preview a clip privately or tap to play it for everyone. You can repeat sounds immediately, mix overlapping effects and adjust your own soundboard volume.

**Network media library.** Browse emoji, stickers and sounds in separate tabs. Use the waveform to trim an audio clip, adjust gain and preview it before sharing. Edit saved clips in place on an updated primary host.

**Android notifications.** A server icon indicates hosting, a connection icon indicates background messaging and a speech bubble indicates a message.

## Public pages and profiles

**Public Network pages.** Preview the page on desktop or mobile, share a portable link or save a standalone HTML file. Owners can also reserve an optional custom address like `gnode.chat/n/my-club` under **Network settings → Public page**.

**Profiles and conversations.** Set a status that clears automatically, personalize your Network profile and use custom Network emoji. Approved devices can opt in to encrypted sync for channel drafts and selected preferences.

**More reliable connections.** Gnode loads history in smaller batches, checks for alternate hosts and shows a resilience score. Android checks your connections when you resume the app or switch networks.

## Network size and Android background messaging

**Larger Networks.** Updated hosts accept up to 2,048 members and 128 direct connections, with up to 256 total sessions using Mesh. After the first connection, compatible clients receive signed changes to the member list. Gnode also indexes messages by channel to make switching conversations faster.

**Background messaging on Android.** Turn on **Settings → Notifications → Stay connected in the background** to keep listening for messages while the screen is locked. Hosting is optional. This uses extra battery and data, and Android power settings can delay delivery.

## Watch Together and message tools

Watch Together appears alongside participants in the call. In Network voice channels, viewers can play, pause and seek together. Owners can limit playback with **Network settings → Roles → Control Watch Together**. The message box also has an **Aa** toolbar for formatting, attachments and a one-message timer.

**Watch Together** has a dedicated clapperboard button next to the soundboard on desktop, Android and web. Start sharing a video or return to a stream in one tap. For local videos, only the person sharing needs the file. YouTube uses a separate player for each viewer. Live IPTV has no group seeking.

Use the **Movie volume** slider to turn down the video without turning down your friends. Your device remembers the level. Muting the movie locally keeps it playing for everyone else. See the [Network tools guide](docs/network-tools.md) for controls and connection requirements.

[Community tools and migration guide](docs/community-tools.md) · [Bot SDK](API.md#bot-sdk) · [Community deployment](docs/community-deployment.md)

## The same Network on your phone

<p align="center">
  <img src="docs/screenshots/android-channels.png" width="31%" alt="Android's left drawer showing Orbit Studio, three text channels and Lounge">
  <img src="docs/screenshots/android-chat.png" width="31%" alt="Jun voting in the same Orbit Studio poll from Android">
  <img src="docs/screenshots/android-dm.png" width="31%" alt="Jun's DM with Maya showing that Orbit Studio is their only shared Network">
</p>

Open the left drawer for Networks and channels or the right drawer for members. Your profile and settings are at the bottom of both. When you switch apps or lock your phone during a call, voice stays connected and the camera turns off. Allow notifications to return to the call or hang up.

Android requires Android 8 or later, an ARM64 phone or x86-64 emulator, and a current Android System WebView. Install a matching update over the existing app. Uninstalling removes the local identity and history. The Android screenshots show the bundled interface in a mobile browser test environment.

### Chat and share media

Select **GIF** to search GifSnap, then choose a result and add an optional caption. The recipient gets an encrypted attachment. Use the poll button to ask a question with two to ten choices. Open **… → Edit message** to edit in place while keeping a separate draft.

Gnode remembers your last channel per Network and your last DM on this device. Hover over a DM timestamp or the checkmarks, or press and hold on mobile, to see which Network carried that message. Failed messages show it automatically.

**[Gnode Web](https://gnode.chat/app/)** lets you create a password-protected browser account. Join a web-enabled Network by invitation or through public discovery. Before clearing browser data, choose **Back up** in the top bar or **Settings → Profile → Account & recovery**.

- **Back up account** downloads an encrypted `.gnode` file with your identity, profile, joined Networks and portable preferences. Keep your current web password separately. Open the file with **Restore a web account** in a fresh browser or **Recover account** on Windows, Linux or Android 0.4.15+. **Link desktop** saves the same file.
- **View recovery phrase** requires your web password. Write the 24 words down privately and confirm them. On a fresh browser choose **Restore a web account → 24 words** to recover the same public ID. Choose a new password and rejoin Networks by invite. Anyone with those words can use your identity.
- **Export my data** saves readable JSON with your public ID, profile, Network list and portable preferences. You can optionally include your own sent text and attachment names loaded in the tab, including DMs. Keep this file private. It cannot restore an account.

Web also accepts earlier Gnode Web files and portable account files from native apps. Only enabled Internet Networks can reconnect. Web skips local history and hosting data. Use the desktop app for full device backups.

Pairing a desktop through **Settings → Profile → Gnode Web** still works. Paired sessions can export profile data. Use the paired computer for account backups and recovery words.

**For Network owners** on Windows and Linux, browser access is on by default for Internet Networks in Standard mode. With updated hosts, new members can [join through volunteers](MEMBER_HOSTING.md#joining-while-the-primary-is-offline) using a public listing or a reusable invite. Returning web members can use [synchronized member hosts](MEMBER_HOSTING.md#returning-web-members) while it is offline. Click the Network connection status to see the active host type and how many fallback hosts are saved. Browser members use direct WebRTC and cannot host.

Active hosts check gnode.chat about every six seconds per eligible Network. To stop checks and disconnect browser members here, turn off **Settings → Connections → Allow web members on Internet Networks I host**. A primary also updates its signed permission for volunteers. Disconnected copies can keep the prior permission until they sync or their authorization expires. The website sees Network or volunteer transport IDs, one-time return IDs and IP addresses. Connection requests expire after 55 seconds and are removed on the next request. Hosting access logs can persist longer. Google STUN helps with discovery. Hosts and direct call participants may see your IP. Only open the app in a trusted browser on a site you trust.

**Channel history** is available to new members. They can read up to 25 recent text posts when opening a channel. Scroll up to load older pages. This requires an updated primary host and an online member with the eligible messages. Only open channels and posts sent with the new sharing support qualify. Earlier releases, restricted channels, DMs and attachments stay out of catch-up.

**Voice chat sounds** play when you enter or leave a call and more quietly when another person joins or leaves your active call. Deafen silences them. Turn off **Voice join and leave sounds** in **Settings → Voice** on desktop and web or **Settings → Voice & video** on Android.

**Join notifications** welcome new members in #general by default. Owners and administrators can choose another open text channel or switch them off under **Network settings → Overview**. Select **Say hi** on a welcome to send Sprout, Kitten or Chick as an animated GIF.

**Member actions** are available by right-clicking a name in the member list or under a voice channel, or by long-pressing on Android. The same actions are available on message authors and their profile photos. Message a member, manage friend requests or view their profile. Owners and administrators can also time out, kick or ban eligible members. Kick and ban require confirmation.

**Emoji** search works offline across eight categories. Pick a skin tone or reuse recent choices in messages and reactions. Android keeps the six quick reactions and adds **More reactions**.


**Linux x64** requires a working desktop keyring. Install the Debian package with your software manager or make the AppImage executable. AppImage needs user namespaces enabled.

On Windows, Linux and Android, **Settings → Connections** controls optional GitHub release checks. You choose when to download and install. See [Privacy](PRIVACY.md) for external requests made by the GIF picker and update checks.

### Make a Network your own

Open **Network settings** from the Network name on desktop or the channel drawer on Android.

- **My profile** sets a banner and tagline for this Network. Other Networks keep their own choices.
- **Live map** shows your current host, registered volunteer hosts and which copies the primary reports as replicating. A connected replica improves availability, but it does not guarantee the next connection will succeed.
- **Onboarding** lets administrators write a welcome, select a starting channel, require rules acceptance and limit rapid posting across channels. The owner can offer optional interest roles to ordinary members. Eligible roles must have normal posting and voice rights, no group mentions and no restricted channel access. Administrator accounts and DMs are exempt from the posting limit. Reviewing changed rules requires the primary host.
- **Expressions** lets administrators upload small emoji, stickers and short sound effects. Pick an image in the emoji menu or type `:` followed by its name in a channel. The Network stores these assets with its settings. Removing an asset leaves the plain text name in earlier messages.

During a call, open **Soundboard and voice levels** to play an effect or a custom Network clip. Turn on **Preview only** to listen locally. Each tap plays immediately. Up to ten effects can overlap, with the newest replacing the oldest. Each listener can mute the soundboard or set its volume independently. **Voice levels** controls individual voices and noise suppression on supported microphones.

The soundboard sends clip IDs through the encrypted call connection. Everyone needs an updated app to hear the new built-in effects. Older clients may still apply a cooldown.

### Mention a member, a role or the channel

Type `#` in a channel and pick a visible text channel. The link opens that channel, follows renames and sends no notification. Members without access see an unavailable link. Avoid naming a private channel in public if its name is sensitive because the original text is part of the message.

Type `@` in a channel or DM and start typing a name. Tap or click a member, or use the arrow keys and **Enter** or **Tab**. **Escape** dismisses the list. You can tag several members in the same message. Select a sent tag to view their profile. Messages that mention you have a gold edge.

In channels, select a role to tag its members. **@here** highlights a message for members online at delivery, excluding invisible members. **@everyone** includes offline members when they next receive the message. DMs support individual tags only.

Owners and administrators can use all three group mentions. To allow others, open **Network settings > Roles**, select a custom role, and enable **Mention roles**, **Mention @here** or **Mention @everyone**. Each switch starts off. Grants combine across roles, and the sender still needs permission to post. Update the primary host, volunteers and clients to use group mentions.

Mentions travel inside the encrypted message. They don't grant channel access. Older clients show plain @name text.

### Direct messages across Networks

Open the **Direct messages** bubble at the top left to start a private or group conversation. Unread senders appear below it, even when you’re in a channel. On Android, open the left drawer to see them.

The inbox groups messages by participant keys. If you share several Networks, choose one in the conversation header for new messages and calls. Earlier and queued messages keep their original route.

### Private conversations through a shared Network

A friend request keeps your DMs on the selected Network. The active host forwards encrypted messages and can see connecting IP addresses. If the host is the person you are chatting with, that person can see your connection. To keep addresses private from each other, use a Network hosted by someone else. **Stay connected → Set up a private Network** explains how to create a second route. Community hosting can change who sees connecting addresses.

Desktop and Android route Network calls through the active host by default. If the tunnel fails, the call fails closed. To call a browser, configure TURN on the native side in Voice settings. In a one-to-one Network DM with an accepted friend you can also open **Stay connected** and approve **Start one-time direct call**. This exposes your IP for that call and leaves DMs on the shared Network. Gnode Web prompts before capture. Use TURN to hide your address from other callers, or approve direct access for just this call if you trust everyone who can join. TURN does not hide your existing chat connection from the Network host.

### Chat and call without joining a Network

On desktop or Android, open **Add friend** from the welcome screen or **Direct messages**. Confirm that you trust the other person with your IP address. Choose **Create friend code** and share the QR or code privately. Your friend chooses **Scan friend QR** or pastes the code, then selects **Send friend request**. Check their account ID before you accept. Both devices must be online. The code expires after ten minutes and can connect one account.

- **Calls.** Select **Direct** in a conversation with an online friend. Choose **Start or join call** on desktop or the phone icon on Android. Turn on the camera for video. Both sides need updated apps.
- **Group DMs.** Choose **Direct messages → Group DM**, select two to seven direct friends and send invitations. Friends can accept in **Invites**. Invitations travel over your friendship when you connect. Once members join, the group can continue without its creator. Anyone with a copy can pass encrypted history to the other participants as they come online.
- **Membership.** Everyone invited can see the fixed participant list. Create another group to change it. **Leave group** stops this device participating. It cannot revoke another device’s copy of the group or its messages.

### Stay connected after leaving a Network

Jun and Maya only share Orbit Studio. While both are members, Jun can open **Stay connected** in their conversation and choose **Send friend request**. Maya can accept in the same dialog. This step alone never starts peer discovery on updated apps. To opt in, each person confirms they trust the other with their IP address. Jun can choose **Enable direct DMs** and Maya can choose **Accept direct DMs**.

Setup requires updated desktop or Android apps and an updated primary host. Choose **Use Direct** to send new messages directly. Check that **Direct** appears on both devices before leaving the last shared Network.

Direct messages travel between devices. If a friend is offline, the sending device keeps the message in its encrypted outbox. Open Gnode on both sides to deliver it, or opt in to [offline delivery through a trusted mutual volunteer](docs/community-tools.md#deliver-a-direct-message-while-a-friend-is-offline). The conversation still includes earlier messages stored on this device. Standalone browser sessions and Network-based conversations still use shared Networks. A paired browser can use its desktop's connection.

**Direct** can expose IP addresses to trusted contacts and discovery peers even in the background. Existing and restored links start paused until approved on this device. Use **Review trust** to enable a link or **Manage trust → Pause Direct** to pause it and any direct groups with that person. The shared Network stays available. Turn off **Allow independent friend DMs** in settings to pause it on this device. Keep a recent encrypted backup if you plan to switch devices.

### Unread messages across devices

Unread counts survive a restart. A conversation clears when you reach the bottom in the active window. Searching, reading a pinned message or scrolling through older messages leaves the count alone. Existing local history starts as read on the first upgrade.

For Network messages, each account syncs encrypted read positions through that Network's updated primary host. When a volunteer is hosting, changes stay local until the primary returns. For independent DMs, your linked devices exchange read positions when they can connect to each other. Your friend receives no read receipt.

### Profiles, statuses and emoji

- In **Settings → Profile**, add an emoji to your status and choose when it clears. Updated clients hide it at the selected time. Older hosts and clients may keep displaying it as plain text.
- In **Network settings → My profile**, preview your banner, bio, pronouns, up to six interests and an HTTPS website. The address is selectable text and opens no external connection.
- In **Network settings → Media library**, administrators manage emoji, stickers and soundboard clips in separate tabs. Under **Sounds**, choose an audio file up to 4 MiB and 60 seconds long, trim it to four seconds or less, adjust gain and preview it locally. Saving sends the selected clip to members and volunteer hosts. Use the scissors button to edit an existing sound on an updated primary host. Members can search the Network library in the composer and reaction picker. Renaming keeps existing reactions attached to the same artwork.

## The people are the network

Every community chooses its own primary host. If Orbit Studio goes offline, other Networks keep running independently. Orbit Studio can also keep going if a member volunteers to host a synchronized copy **before** the primary disconnects.

1. **The owner chooses who can help.** Open **Network hosting** and select **Trusted members** for specific volunteers or **Community hosting** to let any member opt in. Save the settings.
2. **A volunteer opts in.** On another member’s device, open **Network hosting → Host on this device → Enable hosting**. On Android, choose **Host on this phone**. Wait for **Ready to host**.
3. **Existing members reconnect.** In Standard mode, Gnode tries a reachable volunteer if the primary goes offline. Desktop and Android can probe two other authorized hosts when a route stalls. During a call they continue checking for the primary so that messages and new members can sync when it returns. Calls can briefly interrupt during a handoff.
4. **Check Network resilience.** Open hosting to see the score. A connected host earns 25 points. When the primary is online, the first three distinct volunteers it reports as ready add 40, 25 and 10 points. The score measures redundancy. It cannot establish public reachability or whether hosts share the same power or Internet connection.

Updated clients request history in pages of up to 64 events, pausing after about 1 MiB of delivered data or one larger event. This does not grant access to older private messages. Android checks the connection on resume and after a network change. Enable background messaging to keep the service running while the app is minimized.

<details>
<summary>See Maya’s hosting settings with Leo ready to take over</summary>

<p align="center">
  <img src="docs/screenshots/network-hosting.png" width="520" alt="Trusted members selected with Leo Kim approved and one volunteer ready">
</p>

</details>

**What still needs the primary?** Confirming temporary memberships, issuing invites, using limited-use links, managing roles and issuing bans. A volunteer’s signed authorization lasts seven days. With offline administration enabled, an existing administrator can extend the current grant once by seven days and issue ten-minute timeouts. Replication is asynchronous, so the newest messages can be lost if their only copies disappear. If all hosts go offline, members can read cached history and queue messages locally.

To test a handoff, quit the primary from the Windows tray. Closing the window can leave hosting active. Keep the volunteer awake and connected, exchange a message, then reopen the primary and check that it arrives once.

**Hosting several Networks on a spare computer?** Run `npm run manager` in the source checkout and open the private local link it prints. See the [host manager guide](SELF_HOSTING.md#local-host-manager).

[Member hosting guide](MEMBER_HOSTING.md) · [Dedicated hosting](SELF_HOSTING.md) · [Networking](NETWORKING.md)

## One account on two devices

Link Windows and Android to appear as one member. The second device loads authorized history from reachable hosts. It receives your **private account key** and any owner permissions. Only link devices you control. **There’s no remote sign-out or individual device revocation.**

<details>
<summary>Pair a second device</summary>

1. Install 0.4.36 on both devices. Use the same Wi-Fi or enable **Allow Internet pairing** on both.
2. On the original device, open **Settings → Linked devices → Link another device → Create device link**.
3. On the second device, choose **Use an existing account** at startup or in **Linked devices**. Scan the QR code on Android or paste the temporary link. It expires in three minutes.
4. Enter the eight digits shown on the second device into the original one. Approve the transfer, check the account on the new device and choose **Sign in**.

Allow Internet discovery for Internet-enabled Networks when prompted. A LAN-only Network stays local. Enable account sync or link again to copy newly joined Internet Networks. Pending messages and blocked lists stay local. To sync supported appearance and sound preferences and text channel drafts between desktop and Android, go to **Network settings → Safety & access → Devices & encrypted sync**. Approve both devices and enable automatic sharing on each. **Sync now** requests an immediate exchange. Offline edits wait for the primary host. Pending local edits take priority when both devices edit the same field. The separate account sync switch also shares DM drafts and friend connection details with the approved devices. Direct access still needs local approval. Read positions sync when the relevant host or linked device is reachable. Updated primary hosts allow one active call per account per Network.

Pairing leaves hosting keys on the original device. Switching accounts under **Linked devices** pauses hosting for the previous account on that device. To test a hosting handoff, use a separate member identity.

</details>

<details>
<summary>Recover an account on Windows, Linux or Android</summary>

Before losing access, open **Settings → Account & recovery** (under **Profile** on desktop). Existing accounts keep their current public ID.

- **Set up recovery phrase** shows 24 words after you set a local phrase password. Write them down in order and confirm the requested words. Anyone with these words can use your identity. Keep them private and offline. The words restore the same ID. Choose a display name and rejoin your Networks by invite.
- **Back up account** creates an encrypted `.gnode` file for the current account. It includes your profile, Network connections and portable preferences. Select chat history or primary hosting separately. Keep the password separate from the file and save a copy off the device. The account file limit is 32 MiB.
- **Save daily to a folder** writes a dated file now and checks for another backup while this account is active. Review the last successful save under Account & recovery. Old files stay in the chosen folder until you remove them.
- On a fresh install choose **Recover account**. On a signed-in device choose **Recover another account**. Preview the ID, then decide whether to allow Internet access and resume hosting. Stop the old primary before resuming from a recent file. A stale copy can roll back moderation and membership. Existing local accounts are kept.

There is no central reset. If you lose all devices and never saved either method, Gnode cannot recreate your keys.

**Full desktop migration**

On the original desktop, choose **Settings → Storage → Save encrypted backup**. Use a fresh backup to include recent messages, hosting keys and settings. Quit the old instance from the tray, then select **Restore from a backup** in an empty profile. Keep the backup private. Running two restored copies can cause their data to diverge.

Windows profiles from 0.2 and 0.3 use `%APPDATA%/gnode-desktop`. Initial 0.1 test builds used `%APPDATA%/gnode`. Other profiles are not imported automatically.

</details>

## Notifications and updates

Open **Settings → Notifications** to change global alerts, direct messages, individual Networks and sounds. The default is mentions and DMs. Right-click a Network or hold its icon on Android and release without dragging to mute its channels. DMs stay independent of the Network carrying them. Muting keeps unread indicators.

The installed version and **Check for updates** are in **Settings → Profile** on desktop and **Settings** on Android. The button checks GitHub immediately, including previously dismissed versions. Automatic checks can be disabled in Connections. Internet access must be enabled. Choose **Update now** to use the existing verified installer flow.

## Find and manage communities

<details>
<summary>Share a public Network page or reserve a custom link</summary>

As the owner, connect to the primary host and enable Internet joins and public listing. Open **Network settings → Public page** to preview your introduction, selected events and optional rules.

**Copy page link** makes a portable snapshot. **Save HTML** creates a standalone page that you can host yourself, with an option to include the icon and banner. Neither requires registering a name.

For a short address like `gnode.chat/n/my-club`, use Standard mode and choose **Check name**. This sends the requested name and public Network key to gnode.chat. **Publish page** stores the selected public details there and permanently reserves one name for that Network key. Use **Update page** to publish changes. **Unpublish** hides the page and keeps the name reserved. Do this separately if you switch to invite-only. Copies of earlier snapshots can still be read.

</details>

<details>
<summary>Join or leave Gnode Community and discover public Networks</summary>

**Gnode Community** is an independently hosted starting point. Signup selects it by default. Members can see your public profile and contact you. Existing Standard-mode accounts join on startup unless they opted out, disabled Internet discovery or reached the Network limit.

To leave, open the Network title on desktop or **☰ → Network settings** on Android while connected to the primary. Choose **Leave Network** to stop automatic joining. Use the compass to return.

**The compass** asks online members of your connected Networks, including Community, which public Networks they belong to. If you and Maya share Orbit Studio and Maya also belongs to a public design group, you can find that group without seeing Maya’s name in the list. Results include the Network name, public key and member count. Searches stop after this hop. The shared host can see which peers contributed listings.

Discovery requires 0.4.7 or later on the shared and destination hosts and responding peers. To list your own Network, enable Internet invites on the primary, then choose **Network settings → Access → List publicly** as owner. Anyone with the Network key can join while listed via the primary or a reachable volunteer authorized for public joins. **Make invite-only** closes public admission and keeps existing members and invites.

</details>

<details>
<summary>Organize channels, roles and Network settings</summary>

- Drag Network bubbles to reorder them on this device. On Android, briefly hold a bubble first. Administrators can drag channels between categories or use the channel grip on Android. Channel order changes for everyone. On desktop, **Alt + ↑ / ↓** moves a focused item one place.
- Open the Network title to manage members, roles, invites, bans and the audit log. Channel settings control access. Open a member profile to see all their roles in this Network.
- Owners can choose **Edit roles** on any profile, including their own. Select multiple custom roles and choose the **Name color** for chat and the member list. Each selected role adds its posting, call and restricted-channel permissions. Removing a role leaves the others in place.
- Update the primary host, volunteers and clients together for multiple roles. Existing single-role assignments carry over automatically.
- Owners and admins can change the Network photo from the title on desktop or **☰ → Network photo** on Android. The primary needs 0.4.3 or later.
- Leave public LAN joining off unless everyone on the subnet should be able to join. Confirm the sender of an invite independently before opening a `gnode://` link.

</details>

<details>
<summary>Message shortcuts and everyday controls</summary>

| Action | Windows |
| --- | --- |
| Send a message or insert a line break | **Enter** or **Shift + Enter** |
| Search or open settings | **Ctrl + F** or **Ctrl + ,** |
| Attach a file | Use the paperclip or drop a file into chat |
| Copy a message | Hover and select the copy icon, or right-click → **Copy text** |
| Start a DM or send a friend request | Select a member’s profile |

On Android, long-press a message or tap **… → Copy text**. Copying preserves the original Markdown and excludes the author, timestamp and reactions.

</details>

## How it works

| Layer | What happens |
| --- | --- |
| Identity | Each account and Network has an Ed25519 public key. Your device creates your identity locally. Display names can repeat. |
| Connections | Clients verify the host key in an invitation. Direct connections use a Noise secret stream over TCP. Internet invites use HyperDHT for discovery and NAT traversal, with an optional relay. |
| Messages and files | The sender encrypts each event with a fresh libsodium secretbox key, wraps that key for each recipient and signs the envelope. The host orders and stores encrypted events. Hosting alone gives no additional decryption keys. |
| Voice and video | Native Network calls use the active host or a configured TURN relay. Independent calls use the approved friend link. Browser calls require a relay or one-call approval. |
| Storage and recovery | Desktop stores history in SQLite and protects its vault key with Electron safeStorage. Android stores each event in a separate encrypted file. Volunteers sync encrypted events with the primary. |

**Privacy boundaries.** Hosts can see membership, routing, timing and traffic sizes. The primary controls future membership. Direct calls can expose IP addresses to peers. A compromised account key can expose stored history. Gnode has no forward-secret message ratchet.

**Current limits.** A Network supports up to 2,048 member accounts, 128 direct connections (up to 256 total sessions with Mesh) and 100 channels. Older 0.4.29 hosts retain the earlier 96-account and 80-session limits. Updated primary hosts send signed roster changes to compatible clients. Android users can opt into [background messaging](ANDROID.md#background-messaging). Calls default to eight people and Mesh voice rooms allow up to 16. Independent groups are capped at eight people, Network group DMs at 16 and individual attachments at 4 MiB. These are software limits. See [known limitations](KNOWN_LIMITATIONS.md) for testing and reliability caveats.

[Architecture](ARCHITECTURE.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Threat model](THREAT_MODEL.md)

## Build from source

Use Node.js 22.17 or a compatible Node 24 release and npm. The Windows desktop app uses Electron and React. The renderer bundles its fonts and assets locally.

```sh
npm ci
npm start
```

`npm start` builds the renderer before launching Electron. Run `npm test` for integration tests. On a configured [Windows VM lab](docs/windows-lab.md), use `npm run e2e` for the complete headless UI suite or `npm run test:hosting` for a three-profile handoff. See [build instructions](BUILD.md) for packaging and the [Android guide](ANDROID.md) for mobile prerequisites.

[Feature inventory](FEATURE_PARITY.md) · [Acceptance tests](TESTING.md) · [Bot API](API.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
