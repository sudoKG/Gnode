# gnode 0.4.7

Experimental desktop chat for small, independently hosted groups. Each Network runs on a computer chosen by its members. No gnode account, company host or central database is required. See [release boundaries](KNOWN_LIMITATIONS.md) before trusting it with personal material.

## Gnode Community and public Networks

Gnode Community is a shared, independently hosted Network. New accounts have a checked option to join at signup. Existing accounts in Standard mode join on startup unless they opted out, disabled Internet discovery or reached the Network limit. Members see your public profile and can contact you. Select the Network title on desktop or **☰ → Network settings** on Android. Choose **Leave Network** while connected to the primary. This stops automatic joining. Use the compass to return.

The compass in the Network rail searches through online members of your connected Networks, including Community. Results contain the public Network name, key and member count. Results omit the member who contributed them. See [privacy boundaries](PRIVACY.md) for what hosts can observe. Shared and destination hosts and responding peers need 0.4.7 or later. No search results are forwarded to the next Network.

To list your own Network, first enable Internet invites on the primary, then select **Network settings → Access → List publicly** as owner. Anyone with the key can join as a member while listed. **Make invite-only** closes public admission and keeps existing members and invites. The primary must be reachable to join.

Drag a Network bubble to move it on this device. On Android, hold the bubble briefly before dragging. Administrators can drag channels above or below a channel in another category. Use the channel grip on Android. Alt with the up or down arrow moves a focused item one place. Channel changes are shared.

## Internet invitations

Use **Invite people → Internet invites → Generate invite** on the primary for a fresh link that works beyond the LAN. See the [Internet setup guide](INTERNET.md) for remote handoff and optional relay setup.

## Try it on Android

Use [the phone setup and handoff guide](ANDROID.md) with Android 0.4.7 in release/android. Link your account for everyday use. Create a separate identity to test calls or hosting handoff between two different members.

Open the left drawer for Networks and channels or the right drawer for members. Your profile and settings are at the bottom of both. Voice stays connected when you switch apps or lock the screen. Your camera turns off. Allow notifications to return or hang up from Android.

Network owners and admins can change a Network photo from the Network title on desktop or under **☰ → Network photo** on Android. The primary host must support 0.4.3 or later for edits.

## Use one account on two devices

1. Install 0.4.7 on both devices. On the device with the account you want to share, open **Settings → Linked devices → Link another device → Create device link**.
2. On the second device, choose **Use an existing account** on the welcome screen or under **Settings → Linked devices**. Scan the QR on Android or paste the temporary link. Links expire in three minutes. Use the same Wi-Fi or enable **Allow Internet pairing** on both devices before linking.
3. Enter the eight digits from the second screen on the original device. Only approve a device you control. Approval gives that device a copy of your private account key, including access to DMs and owner permissions. **There is no remote sign-out or individual device revocation.**
4. Check the account on the second device and choose **Sign in**. For Internet-enabled Networks away from home, allow Internet discovery when prompted. Pairing alone does not make a LAN-only Network accessible remotely.

You appear as one member. The new device loads authorized history from reachable hosts. Updated primary hosts relay signed profile changes and allow one active call per account per Network. Link again to copy newly joined Networks. Drafts, read status, notification preferences and blocked lists stay local. Switch back to your previous account under **Linked devices**. Switching pauses hosting for the previous account on that device.

## Try it on Windows

1. Open **release/0.4.7/gnode-Setup-0.4.7.exe**. This unsigned Windows build contains the runtime, UI and host. For a blank window see [troubleshooting](TROUBLESHOOTING.md).
2. Enter a display name and optionally a picture. Choose **Create identity**. Save an encrypted recovery file somewhere safe. There is no password reset.
3. Choose **Create Network** and give it a name. Direct invitations work best when both computers share a LAN. Leave public LAN joining off unless everyone on the subnet should be able to join.
4. Choose **Invite people** and **Generate invite**. Send the link privately to another user. On their computer choose **Join with an invite**. The installed Windows application also handles gnode:// links. Confirm the sender independently.
5. Type in general. Enter sends, Shift+Enter adds a line, Ctrl+F searches and Ctrl+, opens settings. Use the paperclip or drop a file. Right-click a message for more actions. Click a member for private messages or friend requests. Open the top-left **Direct messages** bubble and choose **New conversation** to select one person or a group.
6. Select **Lounge** on both computers to start microphones. Use camera or screen sharing and select a source. Leave with the red phone. Standard calls can expose IP addresses. If direct media stalls, updated participants can use the Network host automatically. Look for **Via host**.
7. Use the Network title for administration. The owner can create a role and assign it from a member profile. Use the channel settings icon to restrict access. The bottom user settings include notification controls, themes, privacy, audio and backups.

Chat names use the same role colors as the member list. To assign yourself a role as owner, click the Network title and use **Your role**. You keep ownership and permissions. The primary host must run 0.4.4 or later.

To copy a channel message or DM, hover over it and click the copy icon or right-click and choose **Copy text**. On Android, long-press the message or tap **…** and choose **Copy text**. This copies the original text, including Markdown, without the author, timestamp or reactions.

## Direct messages across Networks

Outside the DM inbox, the left rail shows unread senders under the DM button. Select a photo or initial to open the conversation and clear its badge. On Android, open the left drawer to see the rail.

The inbox combines local history for the same set of participant public keys. Different identities remain separate even if they share a display name. Select a shared Network in the conversation header for new messages and calls. Existing and pending messages stay on their original Network. Only participants receive DM decryption keys. Hosts can still see routing and membership information.

If only one Network connects you, click **Stay connected** to learn how to create a second Network with community hosting. Use the same identities and test the new connection before leaving the first Network.

## Keep your Network online

Open **Network hosting** under the Network name. Choose **Trusted members**, select volunteers and save. Each volunteer must enable hosting on their own computer. Wait for **Ready to host** before quitting the primary. In Standard mode, existing members can reconnect to a reachable volunteer for chat and calls. New joins and administration need the primary. See the [member hosting guide](MEMBER_HOSTING.md) for the seven-day limit and how to test a handoff. Closing to the tray keeps hosting active. Use the tray’s Quit command to stop. For Internet use see [networking](NETWORKING.md) and [independent hosting](SELF_HOSTING.md).

## Moving a profile

In the old application choose Settings → Storage → Save encrypted backup. Quit the old instance including its tray host. In an empty profile select Restore from a backup. Use a fresh backup to include recent messages, hosts and settings. Running two copies with the same secrets can fork your data. The shared 0.2 and 0.3 Windows profile is under %APPDATA%/gnode-desktop. Initial 0.1 test builds used %APPDATA%/gnode. No other profiles are imported automatically.

## Project information

[Feature inventory](FEATURE_PARITY.md) · [Acceptance tests](TESTING.md) · [Architecture](ARCHITECTURE.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Threat model](THREAT_MODEL.md) · [Building](BUILD.md) · [Bot API](API.md) · [Troubleshooting](TROUBLESHOOTING.md) · [License](LICENSE).
