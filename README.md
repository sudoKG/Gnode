# gnode 0.4.5

Experimental desktop chat for small, independently hosted groups. Each Network runs on a computer chosen by its members. No gnode account, company host or central database is required. See [release boundaries](KNOWN_LIMITATIONS.md) before trusting it with personal material.

## Internet invitations

Use **Invite people → Internet invites → Generate invite** on the primary for a fresh link that works beyond the LAN. See the [Internet setup guide](INTERNET.md) for remote handoff and optional relay setup.

## Try it on Android

Use [the phone setup and handoff guide](ANDROID.md) with Android 0.4.5 in release/android. Create a separate phone identity to test a Network alongside your desktop. Tap the phone in the chat header to join voice or video in **Lounge** or a direct message.

Open the left drawer for Networks and channels or the right drawer for members. Your profile and settings are at the bottom of both. Voice stays connected when you switch apps or lock the screen. Your camera turns off. Allow notifications to return or hang up from Android.

Network owners and admins can change a Network photo from the Network title on desktop or under **☰ → Network photo** on Android. The primary host must support 0.4.3 or later for edits.

## Try it on Windows

1. Open **release/0.4.5/gnode-Setup-0.4.5.exe**. This unsigned Windows build contains the runtime, UI and host. For a blank window see [troubleshooting](TROUBLESHOOTING.md).
2. Enter a display name and optionally a picture. Choose **Create identity**. Save an encrypted recovery file somewhere safe. There is no password reset.
3. Choose **Create Network** and give it a name. Direct invitations work best when both computers share a LAN. Leave public LAN joining off unless everyone on the subnet should be able to join.
4. Choose **Invite people** and **Generate invite**. Send the link privately to another user. On their computer choose **Join with an invite**. The installed Windows application also handles gnode:// links. Confirm the sender independently.
5. Type in general. Enter sends, Shift+Enter adds a line, Ctrl+F searches and Ctrl+, opens settings. Use the paperclip or drop a file. Right-click a message for more actions. Click a member for private messages or friend requests. Open the top-left **Direct messages** bubble and choose **New conversation** to select one person or a group.
6. Select **Lounge** on both computers to start microphones. Use camera or screen sharing and select a source. Leave with the red phone. Standard calls can expose IP addresses. If direct media stalls, updated participants can use the Network host automatically. Look for **Via host**.
7. Use the Network title for administration. The owner can create a role and assign it from a member profile. Use the channel settings icon to restrict access. The bottom user settings include notification controls, themes, privacy, audio and backups.

Chat names use the same role colors as the member list. To assign yourself a role as owner, click the Network title and use **Your role**. You keep ownership and permissions. The primary host must run 0.4.4 or later.

To copy a channel message or DM, hover over it and click the copy icon or right-click and choose **Copy text**. On Android, long-press the message or tap **…** and choose **Copy text**. This copies the original text, including Markdown, without the author, timestamp or reactions.

## Direct messages across Networks

The inbox combines local history for the same set of participant public keys. Different identities remain separate even if they share a display name. Select a shared Network in the conversation header for new messages and calls. Existing and pending messages stay on their original Network. Only participants receive DM decryption keys. Hosts can still see routing and membership information.

If only one Network connects you, click **Stay connected** to learn how to create a second Network with community hosting. Use the same identities and test the new connection before leaving the first Network.

## Keep your Network online

Open **Network hosting** under the Network name. Choose **Trusted members**, select volunteers and save. Each volunteer must enable hosting on their own computer. Wait for **Ready to host** before quitting the primary. In Standard mode, existing members can reconnect to a reachable volunteer for chat and calls. New joins and administration need the primary. See the [member hosting guide](MEMBER_HOSTING.md) for the seven-day limit and how to test a handoff. Closing to the tray keeps hosting active. Use the tray’s Quit command to stop. For Internet use see [networking](NETWORKING.md) and [independent hosting](SELF_HOSTING.md).

## Moving a profile

In the old application choose Settings → Storage → Save encrypted backup. Quit the old instance including its tray host. In an empty profile select Restore from a backup. Use a fresh backup to include recent messages, hosts and settings. Running two copies with the same secrets can fork your data. The shared 0.2 and 0.3 Windows profile is under %APPDATA%/gnode-desktop. Initial 0.1 test builds used %APPDATA%/gnode. No other profiles are imported automatically.

## Project information

[Feature inventory](FEATURE_PARITY.md) · [Acceptance tests](TESTING.md) · [Architecture](ARCHITECTURE.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Threat model](THREAT_MODEL.md) · [Building](BUILD.md) · [Bot API](API.md) · [Troubleshooting](TROUBLESHOOTING.md) · [License](LICENSE).
