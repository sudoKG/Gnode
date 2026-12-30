# Feature parity

The baseline is the supplied inventory and public desktop documentation. Discord's [guide](https://support.discord.com/hc/en-us/articles/360045138571-Beginner-s-Guide-to-Discord) describes channel types and drop-in media. The [desktop changelog](https://discord.com/tags/changelog), [conversation pins](https://discord.com/blog/adding-the-discord-updates-you-want-to-see), [profile and friend changes](https://discord.com/blog/discord-update-august-11-2026-changelog) and [interaction model](https://docs.discord.com/developers/interactions/overview) expand the comparison. No claim of exhaustive knowledge of private or staged rollouts.

Open means outstanding or no implementation evidence. Built means integrated with verification pending. Partial means a subset. Tested covers only the scenarios listed in TESTING.md. See KNOWN_LIMITATIONS.md for boundaries.

## Messaging

|Feature|Status|
|---|---|
|Real-time text messaging|Tested|
|Direct messages|Tested|
|Group direct messages|Tested|
|Network text channels|Tested|
|Private channels|Tested|
|Message editing|Tested|
|Message deletion|Tested|
|Message replies|Tested|
|Message forwarding|Built|
|Message reactions|Tested|
|Emoji picker|Built|
|Custom Network emojis|Open|
|Animated emojis|Open|
|GIF support|Tested|
|Stickers|Open|
|Markdown formatting|Partial|
|Code blocks|Built|
|Syntax highlighting|Open|
|Spoiler formatting|Built|
|User mentions|Tested|
|Role mentions|Tested|
|Channel mentions|Open|
|Everyone and online mentions|Tested|
|Message pinning|Tested|
|Message bookmarks|Built|
|Message search|Built|
|Search filters|Partial|
|Typing indicators|Built|
|Unread indicators|Built|
|Message delivery status|Partial|
|Configurable read receipts|Open|
|Draft messages|Built|
|Link previews with privacy protections|Open|
|Drag-and-drop attachments|Built|
|Clipboard image pasting|Built|
|Image galleries|Open|
|Audio playback|Built|
|Video playback|Built|
|File downloads|Built|
|Voice messages|Built|
|Polls|Tested|
|Threads|Partial|
|Forum channels|Partial|
|Scheduled events|Open|
|Announcements|Built|
|Message history|Tested|
|Offline message queuing|Tested|
|Message synchronization across devices|Open|
|Reliable message ordering and deduplication|Partial|

## Voice Communication

|Feature|Status|
|---|---|
|Persistent voice channels|Tested|
|One-to-one voice calls|Partial|
|Group voice calls|Partial|
|Incoming call notifications|Partial|
|Call ringing|Open|
|Low-latency audio|Partial|
|Push-to-talk|Built|
|Voice activity detection|Partial|
|Input sensitivity|Open|
|Microphone selection|Built|
|Output device selection|Built|
|Microphone testing|Open|
|Individual participant volume and remembered playback levels|Tested|
|Mute|Built|
|Deafen|Built|
|Server mute|Open|
|Server deafen|Open|
|Echo cancellation|Built|
|Noise suppression and optional local RNNoise voice isolation|Tested|
|Automatic gain control|Built|
|Audio processing preferences|Built|
|Speaking indicators|Built|
|Connection quality indicators|Open|
|Automatic reconnection|Partial|
|Voice channel permissions|Tested|
|User limits|Built|
|User movement between channels|Open|
|AFK channels|Open|
|Stage-style voice channels|Open|
|Soundboard functionality|Open|

## Video Communication

|Feature|Status|
|---|---|
|One-to-one video calls|Partial|
|Group video calls|Partial|
|Video-enabled voice channels|Tested|
|Camera selection|Built|
|Camera preview|Built|
|Camera switching|Open|
|Adaptive video quality|Partial|
|Grid view|Built|
|Focused participant view|Open|
|Fullscreen viewing|Built|
|Picture-in-picture|Built|
|Background blur where supported|Tested|
|Virtual backgrounds where supported|Tested|
|Hardware acceleration where supported|Partial|
|Bandwidth adaptation|Partial|
|Graceful handling of poor connections|Open|

## Screen Sharing and Streaming

|Feature|Status|
|---|---|
|Entire-screen sharing|Built|
|Individual application sharing|Partial|
|Window selection|Tested|
|Monitor selection|Built|
|Application audio capture where supported|Open|
|System audio sharing where supported|Partial|
|Configurable resolution|Tested|
|Configurable frame rate|Tested|
|Per-viewer screen video bitrate ceiling|Tested|
|Adaptive bitrate|Partial|
|Low-latency streaming|Partial|
|Multiple simultaneous streams|Partial|
|Stream viewer management|Open|
|Fullscreen stream viewing|Open|
|Picture-in-picture|Built|
|Stream audio controls|Partial|
|Stream notifications|Open|
|Automatic recovery from interrupted connections|Open|

## Network Management

|Feature|Status|
|---|---|
|Network creation|Tested|
|Network deletion|Built|
|Network icons|Open|
|Network banners|Open|
|Network descriptions|Open|
|Network templates|Built|
|Channel creation|Tested|
|Channel categories|Built|
|Channel reordering|Tested|
|Channel cloning|Built|
|Text channels|Tested|
|Voice channels|Tested|
|Announcement channels|Built|
|Forum channels|Partial|
|Stage channels|Open|
|Private channels|Tested|
|Channel topics|Built|
|Channel permissions|Partial|
|Role creation|Tested|
|Role hierarchy|Partial|
|Role colors|Built|
|Role icons|Open|
|Role assignment|Tested|
|Permission overrides|Partial|
|Administrator permissions|Tested|
|Ownership transfer|Tested|
|Member management|Partial|
|Member search|Built|
|Member nicknames|Open|
|Member timeouts|Built|
|Kicking|Built|
|Banning|Tested|
|Unbanning|Built|
|Moderation logs|Partial|
|Audit logs|Partial|
|Automated moderation|Open|
|Spam protection|Partial|
|Slow mode|Tested|
|Membership screening|Open|
|Welcome screens|Open|
|Rules acceptance|Open|
|Community onboarding|Open|
|Scheduled events|Open|
|Invite management|Tested|
|Public Network landing page links and standalone HTML|Tested|
|Network analytics with privacy protections|Open|

## Friends and Social Features

|Feature|Status|
|---|---|
|Friend requests|Tested|
|Incoming and outgoing requests|Built|
|Friends list|Built|
|Online friends|Built|
|Mutual Networks|Open|
|Mutual friends subject to privacy settings|Open|
|Direct message requests|Open|
|Group conversations|Tested|
|User profiles|Built|
|Custom statuses|Built|
|Activity presence|Open|
|Optional game detection|Open|
|Optional rich presence integration|Open|
|Blocking and reporting|Partial|
|Per-user privacy settings|Partial|
|Network folders|Open|
|Favorite conversations|Built|

## Notifications

|Feature|Status|
|---|---|
|Native desktop notifications|Built|
|In-app notifications|Partial|
|Notification badges|Partial|
|Unread message counts|Built|
|Mention notifications|Partial|
|Direct message notifications|Built|
|Call notifications|Partial|
|Custom notification sounds|Open|
|Per-Network notification settings|Open|
|Per-channel notification settings|Built|
|Temporary muting|Open|
|Permanent muting|Built|
|Do Not Disturb|Built|
|Streamer mode|Open|
|Notification privacy controls|Built|

## Customization and Accessibility

|Feature|Status|
|---|---|
|Dark mode|Built|
|Light mode|Built|
|Custom themes|Open|
|Accent colors|Built|
|Adjustable font size|Built|
|Interface scaling|Open|
|Compact message layout|Built|
|Comfortable message layout|Built|
|Reduced motion|Built|
|Keyboard navigation|Partial|
|Screen reader support|Partial|
|High-contrast settings|Built|
|Configurable keyboard shortcuts|Open|
|Global push-to-talk shortcuts|Open|
|Language localization architecture|Open|
|Audio and visual accessibility options|Partial|

## Bots, Integrations, and Extensibility

|Feature|Status|
|---|---|
|Independently hosted bots|Tested|
|Bot identities|Built|
|Bot permissions|Partial|
|Documented developer API|Partial|
|SDK for third-party developers|Partial|
|Slash commands|Partial|
|Command autocomplete|Open|
|Interactive message components|Open|
|Webhooks|Open|
|Event subscriptions|Built|
|Embeds|Open|
|Rich presence|Open|
|Application integrations|Open|
|Per-Network bot management|Open|
|Permission-scoped access|Partial|
|Rate limiting|Partial|
|A working example bot|Tested|

## Additional desktop features

|Feature|Status|
|---|---|
|Favorite channels|Built|
|Pinned DMs|Built|
|Friend request notes|Built|
|Profile visibility controls|Open|
|Spoiler channels|Open|
|System-wide echo cancellation|Open|
|Game mentions|Open|

