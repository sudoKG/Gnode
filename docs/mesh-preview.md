# Gnode Mesh 2.0 Stage 1

Mesh lets members share connections to their own Network and recover missed channel posts from volunteer hosts. The Network owner chooses the hosting policy. Each device chooses whether to forward messages or use volunteer delivery. There is no Gnode-operated load balancer or required Mesh service.

## Try it on a test Network

For the complete route, use **three distinct accounts** running 0.4.33 or later. Two accounts can test replication and handoff. An owner or volunteer already receives data from the primary, so neither needs the extra delivery connection.

1. On the primary, open **Network hosting**. Choose **Trusted members**, select the volunteer, enable **Gnode Mesh**, choose **Balanced** and save. **Community hosting** also supports Mesh. Existing Networks keep their previous settings until the owner opts in.
2. On another Windows or Android device, open **Network hosting** and volunteer. Once the copy is ready, turn on **Serve Mesh traffic**, choose the number of delivery slots and select **Save on this device**. One slot serves one live delivery connection. Review storage and daily data limits in **Network settings → Storage & limits**.
3. On the third device, enable **Use Mesh delivery** and **Share a host connection** under **Network hosting**, then save. Wait for **Via** and the volunteer's name, then **Shared connection active**. The second switch is optional and can briefly reconnect you. Without it only channel delivery is offloaded. Send an ordinary message in a public channel from the owner. Check the received and forwarded counts and the latest copy count. Close the third client, send another channel message, then reopen it. Check the restored post counter. Open **Network settings → Live map** for current routes.
4. Stop sharing on the volunteer. The primary can deliver directly while Gnode looks for another eligible route. With two volunteers, check that another takes over. To test losing the primary, first confirm the volunteer is synchronized. Quit the primary completely on the test Network. Reopen it and check that outage messages appear once.
5. To return to standby hosting, turn off **Gnode Mesh** and save. To withdraw as a volunteer, use **Stop sharing**. A device disconnected from the primary can continue using an older signed grant until it receives the change or its grant expires.

The published 0.4.32 builds do not participate in Mesh delivery. Browser clients keep their existing route. Mesh requires Standard mode on native clients. A volunteer can see connection addresses and traffic metadata. Hosting adds no decryption privileges. Only opt in on Networks where you accept that exposure.

## How delivery works

- Signed Network checkpoints identify volunteers and their transport keys. Participating replicas exchange outstanding signed channel events over authenticated links. A deterministic ring with shortcuts keeps each peer connected to at most six neighbors. A link starting or rejoining scans outstanding posts, with one record in flight per direction. Each receiving host validates the sender and current permissions and deduplicates by event ID.
- An existing member can opt into sharing a volunteer's upstream socket. The volunteer authenticates the device, then forwards a second Noise connection between the member and the primary. The primary verifies the account and device again, checks the volunteer grant and handles permissions, membership, ordering, DMs and call setup. The volunteer can observe the connection and traffic patterns. It receives no additional decryption keys.
- For channel posts, the primary sends an ordered ticket with the digest of the signed event. The volunteer sends the matching encrypted body from its replica. The receiver verifies the digest, author and audience before updating its cursor. Reconnecting clients confirm each page before requesting the next. A missing or mismatched history body causes a direct retry from the last verified position. DMs travel inside the primary session. The policy for public excerpts from before joining remains unchanged.
- Volunteers report available slots, links and deliveries. Gnode prefers free capacity and uses prior setup times and a stable tie break. If sharing is unavailable, it tries a direct connection. First-time members still use the existing join paths. Owners and volunteers connect directly.
- Fast targets one copy, Balanced two and Resilient three, including the primary. A volunteer reads back encrypted records and signs their IDs and digests for that Network and grant. The primary checks the signatures and counts distinct active hosts. Missing public copies can be requested again without moving the replica cursor backwards. A signed acknowledgment cannot guarantee that a volunteer keeps the copy or stays online.
- Sending continues below target. The sender keeps references to up to 128 recent public channel events for up to 24 hours for retry on a volunteer. Private channels, DMs and timed messages are excluded from this retry queue. A missing branch acknowledgment triggers a fresh connection. If an edit reaches a host before its original post, the host can ask the peer to retry after processing the remaining backlog.

## Limits and testing

Version 0.4.33 allows 2,048 members per Network, up to 128 physical connections at a primary and up to 256 total sessions when volunteers share connections. Each volunteer can serve up to 64 slots. These are ceilings. Large rosters, attachments, shared link congestion and slow devices can reduce practical capacity. When the roster photo budget exceeds 14 MiB, some members appear with initials. Photos stay intact at the host. Older clients can hit their previous limits above 1,024 members.

The primary is still the authority. Volunteer grants last up to seven days. Partitions can temporarily split chat, calls and membership views. On reconnection, only valid posts that still meet Network permissions are accepted. Losing all copies can lose recent posts. File distribution and call media forwarding are unchanged.

Use a disposable Network for failure tests. Quitting your main app may interrupt every Network hosted on that computer. The optional headless stress check `node test/mesh-scale.cjs` uses in-memory databases, loopback connections and temporary identities only.
