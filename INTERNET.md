# Join gnode from another network

Use gnode 0.4.2 on the primary computer and Android. You can join for the first time on mobile data or another Wi-Fi network. The primary needs to be running when you first join.

## Start with a desktop Network

1. Back up your desktop profile, quit the older build from its tray menu, then open 0.4.2. The new build reuses the existing desktop profile.
2. On the primary, open **Invite people**, check **Internet invites**, leave the optional relay blank and choose **Generate invite**. This turns on discovery for that Network. An existing Network keeps its key, roles, channels and history. **Network hosting → Internet invites → Save Internet access** also controls this setting. Use Standard mode.
3. Wait for **Discovery active**. Send the fresh link privately or show its QR code. Previous direct links do not contain the discovery flag. For existing members and volunteers, opening a fresh invite updates their stored route. They keep their identity.
4. On Android, install **gnode-Android-0.4.2.apk** over the existing app. Keep the app installed during the upgrade. Uninstalling or clearing storage removes the identity and local messages. Cancel any old pending join. Select **Join with a link** or **Scan desktop QR**, leave **Use Internet discovery** checked, and choose **Join Network**. For additional Networks, use **Menu → Add a Network**.
5. Send a new message in both directions. Open **Hosting** to check the connection. **Direct** uses a reachable TCP endpoint. **HyperDHT** uses peer discovery and UDP. **Relay** uses a configured intermediary. The invitation contains an access code and may include private network addresses. Treat it as confidential.

## Host from Android and test handoff

A new phone Network can enable **Internet invites** when created. On an existing phone primary, open **Hosting → Internet invites → Save access**, then generate a fresh invite.

On a member phone, the owner must first allow Community hosting or add the member to Trusted members. Open **Hosting → Host on this phone → Enable hosting**. Wait for **Ready to host** and **Internet discovery active** or a ready relay. Confirm the primary lists a ready volunteer. Quit the primary, wait for **Hosting here**, and send a message. Reopen the primary and allow time for synchronization. Keep the Android app running and the phone awake for the first trial.

Returning members use a cached, valid signed host list. New members can join provisionally using a public listing or reusable invite. Administration and limited-use invitations wait for the primary. Authorization lasts at most seven days after renewal. A phone can lose connectivity during sleep, battery restrictions or a network change. Internet discovery cannot keep an offline device reachable. See [member hosting](MEMBER_HOSTING.md).

## If a link stalls

- Check that the primary is running. Regenerate a link after enabling Internet invites and use the whole new link. A direct-only invite is labeled in the join screen.
- A direct address can time out before discovery begins. Allow time for retries. If using a custom desktop bootstrap network, use the default public bootstrap for compatibility with this phone build or supply your own reachable relay.
- Strict NAT, blocked UDP or a mobile carrier can prevent direct Internet connections. To add an alternate path, run the optional gnode relay below. After changes, share a fresh invite with every device, especially volunteers.
- To stop discovery for a primary, uncheck **Internet invites** and save. Existing direct routes and authorizations remain. Stop sharing on member devices to withdraw their volunteer registrations. Disabling discovery does not revoke a member or an invitation code.
- [Voice and video](ANDROID.md#join-a-voice-or-video-call) use WebRTC. In Standard mode, if direct calls stall, 0.4.2 clients can use their existing connection to a 0.4.2 host. Both callers and the active primary or volunteer must be updated. No new invite or separate TURN service is needed for this path.

## Optional self-hosted fallback

This release includes a relay executable. No public relay is provided. Pick a machine reachable by both sides over TCP. Keep it running separately from the primary if it should survive a primary outage. For Linux x64 run the following from the release directory.

```sh
chmod +x ./gnode-host-linux-x64
GNODE_RENDEZVOUS=1 GNODE_PORT=45821 ./gnode-host-linux-x64
```

For Windows x64 in PowerShell, use a separate session.

```powershell
$env:GNODE_RENDEZVOUS = '1'
$env:GNODE_PORT = '45821'
.\gnode-host.exe
```

Enter the relay's reachable DNS name or IP and port in **Optional gnode relay** on the primary, for example `relay.example.org:45821`. Use your real address. The primary and participating volunteers register outbound connections. Each connecting client can try the relay after direct and discovery attempts. This setting is separate from the fixed TCP forwarder in desktop privacy settings.

The relay pairs sockets registered under a transport key. Hosts prove possession of that key. Messages remain inside the Noise connection, and the client checks the expected key before sending an invitation code. Relay operators can observe addresses, transport keys, timestamps and byte counts, and can withhold traffic. The service has connection limits and timeouts. It has no account restrictions or billing controls. Anyone who can reach it can register their own key and consume bandwidth. Restrict access or monitor use when operating it. Public discovery also exposes network metadata. Use trusted test data with this experimental release.
