# Troubleshooting

- **Blank gray window** — Windows 0.3.1 automatically reloads the view after a renderer crash. Right-click the gnode tray icon and choose **Reload window** for a manual retry. This leaves hosting running. A reload can end a call or lose unsaved input. Earlier versions can stay active in the tray even when the window is closed. Use **Quit and stop hosting** on that version before opening 0.3.1. This briefly disconnects clients. Keep the profile directory intact.

- **Invitation denied** — ask an administrator for a fresh link. Check expiration, use limits, roles and bans. A display name change cannot change your key.
- **Waiting for a host** — confirm the host is awake and the tray process is running. Try the same LAN. A direct invitation may contain old addresses. Obtain a new one after a move. Remote users can opt into HyperDHT if the host enabled it. A fixed relay must be able to reach its upstream.
- **No history** — new users do not receive old encryption keys. Select the correct Network and clear search, pins or bookmarks. Check permission changes.
- **Failed send** — a timeout, membership change, slow mode or read-only role can prevent submission. Review the failure and retry. If the recipient list changed, discard the failed item and compose again for the new group.
- **Microphone unavailable** — check OS permission and the selected device, then rejoin. For calls across routers, update both callers and the active host to 0.4.2, then rejoin. Check for **Via host**. If the route remains unavailable, try TURN. Privacy mode requires TURN. Tor mode disables media.
- **Recovery** — restore only into an empty profile using the original password. Losing both the OS profile and backup means losing the identity. Uninstalling the program does not reset the vault.
- **Linux startup** — use a desktop environment with a secure OS keyring. Basic text storage is refused. Install declared desktop dependencies and check the sandbox configuration. Do not disable Chromium's sandbox to work around missing OS support.
- **Windows warning** — these builds are unsigned development artifacts. Review origin and checksums before running. Do not disable security software.
