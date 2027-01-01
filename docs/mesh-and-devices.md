# Mesh and linked devices in Gnode 0.4.35

Update participating desktop and Android devices to 0.4.35. An older host can still serve normal messages. Use an updated primary for account sync, call moves and transfers above the previous 64 MiB limit.

## Network folders

Open the folder icon on the Network rail or right-click a folder. The color preview changes as you choose a preset or a custom color. Choose Networks by name, or search by name or key when there are more than five. Adding a Network from another folder moves it when you save. Cancel leaves the old folder intact. Removing a folder keeps its Networks.

## Sync two native devices

1. Use the same Gnode account on both devices. Connect to the same updated primary.
2. Open **Network settings → Safety & access → Devices & encrypted sync → Check linked devices**.
3. Verify both device IDs and select **Apply device list**. This restricts that account on this Network to the selected devices. Standalone browser sessions cannot sign the native device challenge. Keep a second approved device available.
4. Enable **Sync my account across these approved devices** on both devices. To add another recipient, approve it and turn the account sync switch off and back on. A sender encrypts to the approved devices selected at setup. The old appearance and channel drafts toggle still works independently.
5. Join an Internet-discoverable Network from one device or edit a draft. Allow a few seconds while connected. Background battery saving can extend that interval.

The selected primary stores the latest encrypted snapshot per sender. It sees the devices, timing and size. Snapshot contents include Internet membership keys, friend and group connection details, selected appearance and notification preferences, and recent text drafts including DMs. The recipient uses its own local connection settings. Hosting credentials, private invites, LAN addresses and permission to connect directly to friends are excluded. Membership is not granted by copying a key. Explicitly left Networks are skipped.

Existing message history and read positions use the normal Network and friend replay paths. The sync packet does not contain a chat archive. Unavailable history still needs a reachable source. A disabled switch stops this device's sharing and requests removal of its current snapshot. It cannot erase copies already delivered.

## Calls, files and battery

- Select **Move call here** on the second native device in the same Network voice room. The receiving device opens its microphone before the primary switches attendance. Call participants renegotiate media, so a brief audio gap is possible. Camera, screen sharing and local device settings do not transfer.
- Use **Attach files** for encrypted chunks up to 2 GiB each. Allow extra disk space on hosts and recipients for encryption, encoding and export. Upload again with the same file and room to resume. A recipient list change may require a fresh upload. Partial native downloads use the encrypted local store and can resume after restart. Browser resume is limited to the open viewer and available browser storage. Hosts expire files after seven days.
- Mesh continues to require consent and a signed volunteer roster. Available capacity, load and local route latency influence delivery. An active native Mesh download can alternate between two consenting caches and retry through the primary. Only originally addressed users can read a chunk. DMs bypass volunteer file feeds.
- Android **Settings → Notifications → Stay connected in the background → Adaptive battery use** slows retries after repeated failures and cuts idle Mesh polling. Calls and active hosts stay at normal speed. System battery restrictions still apply.

## Independent directory

Use the [Gnode directory](https://gnode.chat/servers/) or [host your own copy](https://github.com/sudoKG/gnodeSite/tree/main/servers). On a configured HTTPS site, use **Add a Network** and paste the public link from **Network settings → Public page → Copy page link**. Listings require site operator review. This catalog is independent of the signed public-page name registry and in-app peer discovery. No Networks are automatically enrolled.
