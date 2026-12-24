# Privacy boundaries

Gnode Community joins by default in Standard mode with Internet discovery permitted. Community is a public Network. Other members, including strangers, can see your profile and contact you. Clear the signup checkbox to opt out or leave in Network settings. The Community primary remembers departed account keys to prevent automatic readmission. Leaving does not erase delivered messages or copies already held by peers.

Windows, Linux and Android check GitHub for the latest public Gnode release after you open your profile and about every six hours while the app is visible. GitHub receives your IP address and a generic Gnode user agent. The request contains no profile, Network, device identifier or chat data. Disable checks in **Settings → Connections**. Turning off Internet discovery or using desktop Tor or relay-only mode also disables checks. Dismissals are saved per profile on this device. Choosing **Update now** downloads the package from GitHub, verifies its publisher signature and digest locally, and starts installation. Android can request permission to install applications from this source.

**Gnode Web** serves client files at gnode.chat/app. A paired browser can access messages, make calls and manage your Networks through your online desktop. Trust the site and the browser before approving. A WebRTC data channel carries requests and responses. Pairing codes can contain IP addresses. Optional Internet pairing uses Google STUN and exposes your IP to that service. The browser never needs your account seed. Disconnect or close the tab to end access. Any copies or downloads already made remain outside the desktop vault.

**Standalone web accounts** keep the encrypted identity in this browser's site data. Account file creation, password verification and recovery with 24 words run locally. A portable file can include sensitive history or hosting keys if you chose those options on a native device. Only open it in a browser and on a site you trust. Clearing site data can permanently remove your account if you have no backup or recovery words.

**Export my data** creates an unencrypted JSON download. It includes your public ID, profile, Network list and portable preferences. Standalone web members can opt in to include their own sent text and attachment names loaded in that tab, including DMs. The exporter excludes attachment contents, private keys and passwords. Anyone with the JSON file can read it.

**Open in browser** gives your browser a decrypted image through a one-use address on this device. The address expires after one minute. Browser history, downloads and copies made by other apps are outside Gnode’s encrypted storage.

Starting with 0.4.14, text you send in channels open to all Network members can also be read by future members. An existing member sends the channel text in encrypted pages after the new member joins. This includes captions. Catch-up excludes the attachments themselves, private channels, DMs and posts sent before the feature was added. The primary can see which channels and message IDs are requested and which members exchange a page. A Network can announce your arrival in an open text channel. The three built-in welcome GIFs work without contacting a search service.

Opening the GIF picker loads trending results from GifSnap. Searching sends your search terms to GifSnap as you type. Its servers can see your IP address. The picker is disabled with Internet discovery off or in desktop relay-only or Tor mode. Gnode sends the chosen image as an encrypted attachment so recipients can view it without contacting GifSnap.

The public directory asks connected Networks for short-lived, signed listings of other public Networks their online members have joined. The app contributes these listings when another member searches, even if you never open the browser yourself. A listing contains a Network key, name, member count, version and expiry. The results shown to users omit contributor names and account keys. Shared hosts can associate contributions with connected accounts, and small groups may allow inference. Listings are public and can be copied. A valid listing confirms which Network signed it, without verifying its name or trustworthiness. Invite-only Networks are excluded from contributions.

|Party|Information available|
|---|---|
|Message recipients|Content, file bytes, author key, timestamps and room context. They can copy everything. Deletion is a display event and cannot recall prior copies.|
|Volunteer host|Encrypted messages and files for the Network, member names, roles, channel access rules, event metadata and peer addresses. Restricted titles and topics are masked in the signed snapshot. The host shares its address with members. Hosting adds no recipient keys. See [member hosting](MEMBER_HOSTING.md).|
|Primary host and paired CLI secondary|Network membership, profiles, invites, roles, friend graph and request notes, conversations, timestamps, reactions as event types, presence, voice participation and ciphertext sizes. A host running a chat identity can read everything addressed to that identity. A malicious host controls future channel membership.|
|Rendezvous relay|Transport public key, peer addresses, timing and traffic sizes. An Internet invite can include a relay address. Review the address and sender before joining.|
|TCP relay|Source and upstream IP, destination port, timing and encrypted traffic sizes.|
|HyperDHT/bootstrap peers|IP addresses, timing and lookup or announcement metadata. Optional, including on the joiner's device.|
|LAN peers|If public discovery is enabled, anyone reachable on the LAN may obtain a join code, Network name, key and address. A scan broadcasts a random challenge.|
|Network host during call fallback|In Standard mode, if direct media stalls, the active host may forward encrypted media. It can see participants, timing, sizes and volume. Gnode does not store forwarded media in message history or replicas.|
|WebRTC peers|Media, device-generated session descriptions and possibly direct IPs in Standard. TURN operators learn endpoints and traffic patterns. Screen audio may include other apps.|
|Local OS|Tray activity, OS notifications, device use, vault location, file sizes, exported downloads, recent files and possible system logs. Disable notifications or hide sender names in settings.|

No mandatory telemetry, ads, central accounts, remote fonts or automatic link previews. External web links use the system browser in Standard mode. Clipboard and downloads leave the encrypted vault. Block locally filters display and calls, not delivery at the host. Invisible hides ordinary presence but activity and voice participation can still reveal you.

Protected modes apply to joining remote Networks. Local listeners remain active. No anonymity guarantee. Read [transport rules](NETWORKING.md) before enabling privacy settings.

Recovery phrases and account backups are created locally. A phrase grants access to the account identity. For automatic backups, the active account stores a derived encryption key and selected destination inside its local vault. Choosing a synced folder or cloud document provider shares encrypted files, dates, sizes and a short public ID prefix with that provider. Android system alerts omit message contents and names. Notification preferences apply locally. Manual update checks contact GitHub even when periodic checks are disabled.
