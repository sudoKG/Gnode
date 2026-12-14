# Network protocols

A gnode://join/ link encodes a base64url JSON endpoint list, Network Ed25519 public key, random 144-bit invitation code discovery flag and optional rendezvous relay address. This is a capability, not an encrypted address book. Only open trusted invitations. After user confirmation the client tries the supplied routes, which can include private addresses. Hosts normally advertise IPv4 interfaces plus loopback. Headless hosts can specify explicit DNS, IPv4 or bracketed IPv6 addresses.

## Routes

- **Standard** uses Noise secret streams on TCP. With Internet discovery enabled by both ends, [HyperDHT](https://github.com/holepunchto/hyperdht) follows the first TCP attempt. Its library defaults use public node1, node2 and node3.hyperdht.org bootstrap infrastructure. Use a comma-separated custom bootstrap list in Connections to replace those defaults. Internet discovery is opt-in. DHT reachability and UDP hole punching vary by NAT. An optional gnode rendezvous relay in the invite can pair outbound chat connections for both the primary and volunteers. Discovery and this fallback are limited to Standard mode with Internet discovery allowed. A configured fixed TCP forwarder is the final fallback. See [Internet invites](INTERNET.md).
- **Privacy** selects only the explicitly configured fixed upstream TCP relay for remote text. This release uses one relay target across remote Networks. Other Network keys will fail the pin check. Calls require a TURN or TURNS URL and relay-only ICE. A malicious relay can observe IPs or deny service. This is not onion routing.
- **High privacy** permits only local SOCKS5 at 127.0.0.1 port 9050 to a configured v3 onion address and port. Run Tor separately. It never falls back to direct TCP or DHT. Calls, public discovery scanning and external link opening are disabled. Live Tor has not been tested. Do not use this build where anonymity is essential.
- Standard calls try WebRTC directly or with user-configured STUN or TURN. After 3.5 seconds without a connection, 0.4.2 clients can add a local ICE candidate backed by the active Network connection. Each device binds its own interface and checks the local WebRTC source address, port and ICE username. Per-direction keys travel inside the encrypted signaling exchange. The primary or volunteer forwards encrypted packets only between authorized members in the same live call. Media bypasses history and replication. Congested connections drop queued media and the host applies a separate traffic budget. This still uses a mesh, so bandwidth grows with the number of participants.

## Ordering and availability

Host SQLite row order defines the event cursor. Recipients reconnect with their last sequence. Duplicate IDs are ignored. Messages are encrypted to the members visible at composition time. Joining later cannot unlock old posts. A removed recipient can make an offline send fail. Recompose after checking current membership. DMs are scoped to one Network. History is read from a local projection. Administrators can change future access but cannot erase already stored plaintext on another machine. A secondary pair is documented in SELF_HOSTING.md.

## Member routes

In Standard mode, clients prefer the primary and try cached signed volunteer endpoints in order. The primary records the remote address it observed and the port offered by the volunteer. Opt-in HyperDHT discovery can also supply a route. Reachability varies by client and may change after sleep, a router restart or a network change.

Clients on a volunteer probe for the primary starting at four seconds, backing off up to one minute. Privacy and High privacy modes exclude direct volunteer fallback. See the [handoff trial](MEMBER_HOSTING.md) before relying on an endpoint.
