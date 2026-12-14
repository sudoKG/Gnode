# Development plan

Track inventory in FEATURE_PARITY.md and test evidence in TESTING.md. The supplied product brief remains the acceptance baseline.

1. Inventory toolchain, benchmark, document risks and protocol boundaries.
2. Implement identity, vault, migrations, authenticated transport, offline client and independent host.
3. Exercise two users, admission, role checks, encryption and persistent delivery on real sockets.
4. Integrate desktop onboarding, Network navigation, chat, files, moderation, voice, video and capture.
5. Add hosting, recovery, privacy, extensibility and social features. Verify isolated sessions and failures.
6. Package Windows builds, test installation and record measurements. Track remaining features, platform and security gates separately. A successful build alone cannot close any feature.

## 0.2.0 checkpoints

- Delivered testable paths for phases 1–7. Broader media, customization and moderation coverage remains incomplete.
- Phase 8 has verified one-way CLI handoff, backup recovery and local routing checks. Device revocation, failback and live relay/privacy testing remain outstanding.
- Phase 9 has a client API and tested ping bot. Track integration gaps in FEATURE_PARITY.md.
- Phases 10–11 have Windows and WSL integration runs and test binaries. The independent review, hardware, multiple OS installation and remaining product acceptance gates in KNOWN_LIMITATIONS.md are open.

## 0.3.0 checkpoints

Desktop member hosting and return to the primary passed local testing. The independent CLI pair remains one-way. Test public NAT traversal, clock drift, abrupt loss during initial replication, long partitions and recovery under load before production use.
