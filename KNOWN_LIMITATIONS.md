# Release boundaries • 0.4.7

This is a functional test release. It does not meet the production or full feature-parity criteria in the original brief. The inventory in FEATURE_PARITY.md lists individual gaps. A tested subset does not establish production security, uptime or scale.

## Trust and connectivity

- Community uses the same limits as other Networks, with 96 member accounts and 80 concurrent connections. A device can hold 32 Networks. Directory searches are limited to 160 results. Some hosts or connections may be offline, incompatible or too slow to respond. Public results can briefly outlive a listing, but the primary checks access again when someone joins.

- Each Network retains one membership authority. [Member hosting](MEMBER_HOSTING.md) offers automatic handoff and return for existing members in Standard mode. New joins and administration require the primary. Volunteers need an unexpired signed list and reachable routes. Offline permissions may be stale for up to seven days. Separate groups may use different hosts. Asynchronous replication can lose recent messages. There is no distributed consensus. The separate CLI pairing option remains one-way. Role transfers leave the host machine and Network secret in place.
- Messages and files are encrypted for listed recipients. Linked devices share a private key. No forward-secret message ratchet, audited group protocol, per-device revocation, hardware token support or verified key-change flow. Restoring a backup also clones hosting secrets. Use **Linked devices** for simultaneous use.
- Direct, LAN and public bootstrap options have different privacy costs. No universal NAT success, live Internet test across independent ISPs, verified Tor anonymity, or fully automatic relay provisioning. The fixed TCP relay and onion service settings each target a single Network. High privacy requires a separately operated Tor process. Public discovery is incompatible with protected joining modes. Private profiles are shared with Network members.
- No application-level signed update mechanism or publisher certificate. No external security audit. Test data only. Read SECURITY.md and PRIVACY.md.

## Product gaps and limits

- Linked devices load authorized history from reachable hosts. Locally queued messages, drafts and settings stay on the original device. Link again for Networks added later. An owner needs a different member for hosting handoff.
- 4 MiB single attachment ceiling, inline encrypted payloads, no resumable transfers, key rotation or automatic pruning. Storage and backup sizes grow with events. A full backup and initial history load use memory proportional to stored content. Encrypted records are durable, but search operates on the in-memory decrypted projection. The UI initially renders the last 80 matches. Full list virtualization, index and large-history stress work remain.
- Boundaries in code are 96 members, 80 simultaneous host sessions, 100 channels, 24 custom roles, 16 DM members, 8 call participants and 100 pending events per client. These are safety caps, not tested scale guarantees. Direct group chats and friend requests are scoped to a shared Network. Requests are visible to the host. Unread counters are session-local. Blocking is local. Administrator bans apply to one cryptographic identity.
- One assigned role per user. Custom roles control posting, voice and restricted-channel access. Full permission matrices, timed memberships, automation, rule screening, comprehensive reporting and moderation workflows remain. Threads are reply filters. Forums are channel conversations with a thread action. Custom emoji libraries, scheduled events, rich mentions, full syntax highlighting and much of the integration surface remain open.
- Mesh calls use Chromium capture and WebRTC. No self-hostable SFU, stage moderation, robust large-room recovery, virtual backgrounds, global push to talk or verified network adaptation. System audio depends on Windows capture support. Hardware devices, multiple monitors, mixed display scaling, real network loss, TURN and long-running calls require independent tests.
- Android calls depend on a live WebView and a foreground microphone service. The camera stops in the background. Process termination, aggressive battery management or extended loss of connectivity can end calls. Mobile screen sharing, attachment transfers, backup and restore, full moderation controls and incoming calls with the app closed remain open.
- The Android 16 emulator and Windows x64 packaged desktop flows were tested, including a Windows 0.4.2 to 0.4.3 update. Physical phones, independent ISPs, carrier networks and long-running relay use remain unverified. Portable build uses per-user OS storage. Debian amd64 package assembled for a previous version, GUI unverified. No macOS build, Docker runtime test, externally signed release, full accessibility audit, localization or platform-wide update flow.

## Testing priority

1. Preserve and migrate existing profiles via password-protected backups. Test full installer lifecycle on isolated Windows 10 and 11 VMs and Linux with keyring.
2. Audit key management, membership and message history, protect malformed input and bound initial sync. Exercise crash boundaries during replica catch-up, simultaneous edits, stale authorities and long offline queues.
3. Exercise direct and relayed WebRTC across distinct networks with hardware. Add authenticated SFU sessions and verify privacy against connection fallback. Continue each open inventory row with real protocol and UI tests.
