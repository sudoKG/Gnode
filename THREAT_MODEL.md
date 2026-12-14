# Threat model • design baseline

Assets include signing seeds, membership and voice metadata, invite capabilities, local history and message contents. Assume untrusted LANs, malicious joiners, compromised relays, curious host administrators and lost backup files. Trust the local OS, installed binary, selected membership authority and intended recipients. A host application and a host operator's chat identity are separate principals.

|Boundary|Design requirement|Residual exposure|
|---|---|---|
|Invite to transport|Pin Network public key before disclosing token. Use Noise with fresh handshake and authenticate user key.|Substitution of the entire invite. Verify independently.|
|Membership|Host serializes roles and bans, limits invites, validates commands independently of UI.|Malicious hosts can censor, reorder, fork or add members. Bans bind keys, not humans.|
|Messages and RTC signaling|Use libsodium sealed recipient keys, fresh message keys, authenticated ciphertext, sender signatures and unique IDs bound to Network and room.|Host sees routing, timing, sizes and participants. Authorized recipients can retain copies. Static decryption keys lack message forward secrecy.|
|Local data|OS-protected encryption key on Windows. Encrypt backup with memory-hard password derivation.|Malware, unlocked sessions, weak passwords, swap and dumps.|
|Renderer|Sandbox local content, restrictive CSP, no active HTML attachments or remote previews, minimal IPC.|Malicious files opened externally are dangerous.|
|Media and discovery|Opt in to public routing, disable WebRTC in protected modes.|Direct peers learn addresses. A relay may correlate traffic. No anonymity promise.|
|Resources|Bound frames, rate and file sizes. Limit concurrent sessions. Test malformed inputs.|Flooding and disk exhaustion require operator defenses.|

Release gates include external review, key rotation and revocation, cross-platform testing, failover safety and signed distribution. Treat development builds as experimental.

## Member hosting

An authorized volunteer may delay or discard traffic, retain ciphertext, correlate senders and observe peer addresses. Different clients may reach separate volunteers. A disconnected host can retain earlier access rules until expiry. A lost or compromised Network signing key requires separate recovery. Volunteers have no authority to replace it. See [member hosting](MEMBER_HOSTING.md) before enabling Community hosting.
