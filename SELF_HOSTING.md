# Self-hosting

The desktop starts a host on a free TCP port when you create a Network. The Network title and Settings → Connections show its port and status. It can keep running in the tray. A participant joining by invitation doesn't need to host anything.

## Member hosting

For automatic takeover and return, use [member hosting](MEMBER_HOSTING.md) with a desktop primary or a standalone host. The primary keeps its Network signing key. Set up at least one volunteer while the primary is still connected. The paired headless configuration below is a separate mode and disables member hosting.

## Standalone host

Open release/0.4.2/gnode-host.exe in a writable folder on Windows or run gnode-host-linux-x64 on Linux. The process prints an initial one-use owner invitation. Claim it privately in the desktop client. The first successful join becomes owner. Anyone who obtains this first link can claim the Network. Keep service output and container logs private. Restart before a claim to replace the initial link. After claiming, use the desktop for management. Keep the process running and back up its entire data directory while stopped.

|Environment variable|Effect|
|---|---|
|GNODE_NAME|Initial name. Subsequent names come from SQLite.|
|GNODE_DATA|Data directory. Defaults to gnode-data relative to the working directory.|
|GNODE_STORAGE_KEY|32 random bytes encoded as base64url. Use a protected secret store. Without it, protect host.key alongside the database. Never discard the original key.|
|GNODE_BIND, GNODE_PORT|Listen address and port. Defaults to :: and 45821.|
|GNODE_ADDRESS|Comma-separated advertised host:port routes. Set an address reachable by invitees, particularly inside containers.|
|GNODE_INTERNET, GNODE_BOOTSTRAP|Use 1 to enable HyperDHT. Optional custom bootstrap list.|
|GNODE_BOOTSTRAP_ONLY|Use 1 to run only a HyperDHT UDP bootstrapper.|
|GNODE_RENDEZVOUS|Run only the [outbound connection relay](INTERNET.md) when set to 1.|
|GNODE_RENDEZVOUS_ADDRESS|On a standalone primary with GNODE_INTERNET=1, set this to an existing gnode relay host and TCP port.|
|GNODE_RELAY_TO|Run as a fixed TCP forwarding relay to one host:port. The relay does not hold the host key.|

For example, on a reachable machine with a route to a private host, start the standalone program with GNODE_RELAY_TO set to the host's LAN address and port. Configure that machine's address and listening port in the joining client's Connections panel. The forwarding process has no admission policy beyond its connection cap. Use network access controls. It does not implement TURN.

Container operators can set GNODE_ADDRESS to the reachable address including port and run `docker compose up --build -d`. Retrieve the first invitation privately from `docker compose logs host`. The supplied Compose configuration persists /data and publishes TCP. UDP discovery requires additional container networking. No Docker daemon was available for validation.

## Paired headless hosts

Use two trusted machines with independent fresh data directories. Both will hold the Network secret, invitation codes, member information and ciphertext. They do not need user seeds.

1. Run the secondary executable with GNODE_NEW_REPLICA=1 once. Retain the secondary secret on that machine. Copy only the printed allowlist public key to the primary.
2. Set GNODE_SECONDARY_KEY on the primary to that allowlist key. Set GNODE_ADDRESS on both machines to both endpoints in primary,secondary order. Start the primary. It waits for an authorized follower before serving members. Record the Network public key and keep the owner link private.
3. Start the secondary with GNODE_REPLICA_SEED set to its secret, GNODE_PRIMARY_KEY to the Network public key and GNODE_FOLLOW to the primary's host:port. Its normal bind port must match its advertised secondary address. Wait for the synchronization message before using the owner invitation.
4. After initial synchronization the primary waits for secondary acknowledgements before delivering ordinary writes. If the link breaks, the primary disconnects clients, refuses new sessions and retires. The secondary serves the same Network key and clients retry the other endpoint. Restore service from the secondary after a crash. Avoid restarting an earlier copy or stripping retirement markers.

This is a single handoff, intended for small fresh pairs. There is no automatic re-pairing, quorum, failback or merge. Loss of the secondary can halt service until it restarts. Do not pair an existing desktop database. A previous backup can fork the authority. The automated test covers primary shutdown after synchronization, not all interruption points.

## Optional media infrastructure

Standard calls can relay through this host automatically. Allow for additional upload and download usage per participant. For an optional dedicated media relay, use an independently operated TURN service with restricted access and credentials. Configure its TURN URL, username and credential in Settings → Voice on each client. The application has no service to distribute TURN credentials. Never enable an open relay. An SFU for larger sessions has not been integrated.
