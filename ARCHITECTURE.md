# gnode architecture

One independent authority per Network. No global service or registry. The desktop starts a host for each locally created community and connects as a normal member. A separate CLI can run the authority alone. Network and user IDs are Ed25519 public keys.

Choose Electron for packaged Chromium WebRTC, OS key storage and capture APIs. Use React with esbuild and local fonts. Node's SQLite supplies transactions without a separate database installation. HyperDHT supports optional Internet discovery and NAT traversal. Use the same Noise secret stream over TCP for isolated and LAN deployments. DHT discovery is unsuitable for hiding endpoints. Keep the shared Node modules independent of Electron. A native port would need compatible framing, crypto, storage and media bindings.

The host serializes and persists membership and ordered encrypted events. Clients persist a local projection and pending submissions. Confirm durable IDs before removing queued entries. Use explicit recipient keys for small-group encryption. This scales linearly per message and requires a different group protocol and forwarding infrastructure for large communities. Media goes between clients via WebRTC. No global consensus or immutable public history is needed.

## Member hosting

The primary signs a versioned list of endpoints, transport keys, membership and access rules. Each opt-in volunteer proves possession of a separate key. The primary publishes the endpoint after initial synchronization. core/hosting.cjs verifies the snapshot and derives a member view. core/standby.cjs serves existing members with that grant. core/pool.cjs maintains local copies, reconnects and reconciles signed events.

Volunteers receive signed encrypted envelopes in batches capped by 128 entries or a body-size threshold. The database tracks each source cursor separately. Event IDs deduplicate overlapping histories. The primary checks returned submissions against current permissions. The system permits separate hosts during a partition. There is no quorum or guarantee that a write has reached a second device.
