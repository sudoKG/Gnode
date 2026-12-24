# Keep a Network online when its owner leaves

gnode 0.4.0 lets existing members keep chatting and calling while the primary computer is off. Set this up **before** the primary goes offline. If it is already off and no one has a synchronized copy, bring it back online first.

## Set up a backup host

1. Upgrade the primary, volunteers and participating clients to 0.4.0. Back up the old profile in Settings → Storage and quit gnode from the tray before upgrading. On Windows, 0.4.0 opens the same profile as 0.2.0.
2. While the primary is online, have everyone connect to the Network in **Standard** mode. In the desktop app click the hosting status below the Network name to open **Network hosting**.
3. As owner, choose **Trusted members**, check the people you trust and click **Save hosting settings**. Choose **Community hosting** if any member may volunteer. **Owner only** stays the default for new and upgraded desktop Networks.
4. Each volunteer opens **Network hosting** on their own computer, selects **Host on this device**, reviews the disclosure and selects **Enable hosting**. Wait for **Ready to host**. Check the owner's ready count and ensure the other members have received the list of hosts.
5. Keep the volunteer's computer awake and gnode running. Closing to the tray is fine. Use **Stop sharing** to opt out, including during an outage. This can disconnect other members. The primary learns of a withdrawal when reachable again.

## Returning web members

1. Update the Windows or Linux primary and volunteers to a build with web fallback. Enable Internet access on the Network, authorize volunteers and let them sync while the primary is online. Both devices must allow web members in **Settings → Connections**. Desktop web access defaults on in Standard mode. Android volunteers must enable **Allow web access when I host as a volunteer** and keep Gnode open. The website cannot volunteer.
2. Join from Gnode Web while the primary is reachable. Click the Network status to check for saved member hosts. A recent portable desktop backup made after synchronization can also supply these addresses on first restore to a browser. A recovery phrase alone contains no Network list.
3. With the primary offline, keep an authorized volunteer online. The browser tries the primary and then its saved volunteers over WebRTC. Allow time for each connection attempt. **Connected · Member host** means the fallback is active. When the volunteer reconnects to the primary, browser sessions reconnect too.
4. To opt out on a volunteer, disable its web access or stop sharing. Disabling web access on the primary renews the Network policy. Volunteers that are disconnected can still use the last signed permission for up to seven days.

A volunteer can accept existing members and route messages and calls. Initial joins, new invitations and administration wait for the primary. If you have no current addresses, reconnect to the primary for an updated list. A saved address does not guarantee reachability. Unsent messages live in the browser tab, so keep it open until they sync.

## Run a trial with three computers

With a primary, a volunteer and another member online, send a test message. Quit the primary from the tray. The volunteer should see **Hosting now** and the third computer should show the volunteer's name. Exchange messages, reopen the primary and check that everyone switches back and sees each message once. Try this from the actual networks people will use.

**Ready to host** confirms synchronization at enrollment. It cannot confirm that every member can reach that computer. Check the volunteer's TCP port, firewall and router if reconnecting fails. For [Internet invites](INTERNET.md), refresh the invitation on all volunteers and check discovery or relay status before leaving the primary. Some routers still prevent direct connections. Privacy and High privacy modes avoid direct member fallback.

## During an outage

- Clients try the primary and use the ordered list of authorized volunteers if necessary. Existing members need a cached, unexpired list. They keep their Network identity, roles and channels. New joins, invites, friend changes and administration wait for the primary.
- Calls can briefly drop. gnode attempts to reconnect for up to 30 seconds. Restart screen sharing manually.
- If all hosts disappear, read cached history and queue messages locally. Keep the sending device's profile intact and reconnect it later.
- The primary renews authorization while online. A signed copy expires seven days after issuance. Even an active volunteer will eventually need the primary back. For longer uninterrupted operation, consider a [dedicated host](SELF_HOSTING.md) when creating a Network.
- Different groups can reach different hosts during a network split. When the primary returns, clients automatically reconnect and resubmit signed events. The primary checks permissions and ignores duplicate IDs. Leave the devices that exchanged messages online until their histories agree. Replication is asynchronous. A message can be lost if its only copies disappear, or rejected if access changed.

## Choose volunteers carefully

Hosting uses disk space and upload bandwidth and exposes network addresses. Volunteers store encrypted messages and attachments, including traffic for other people. They see routing metadata, member names and access rules. Hosting grants no additional message keys or administrative role. A volunteer can withhold traffic. A disconnected group may follow outdated access rules until its signed copy expires. A changed setting cannot recall copies already distributed.

Keep a separate encrypted backup of the primary. Volunteers cannot recreate a lost Network signing key. For details see [privacy](PRIVACY.md), [security](SECURITY.md) and the [test record](TESTING.md).
