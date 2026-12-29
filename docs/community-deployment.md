# Hosting a Gnode Network or browser gateway

The two containers have independent roles. A dedicated host keeps one Network online. The optional website serves Gnode Web and a short-lived connection mailbox. The mailbox cannot run the Network.

## Dedicated host

On a Linux machine, NAS or compatible ARM64 board with Docker Compose, choose a persistent disk for Docker volumes. Set GNODE_NAME and GNODE_ADDRESS (host:port) in a private .env file. Start with `docker compose up -d --build host`. Only publish TCP 45821 to intended clients. Set GNODE_INTERNET=1 for Internet discovery. Keep first-run logs private and claim the first invite yourself before making the port public. Save the host volume and host.key together in an encrypted backup. Never start two primaries with the same key. To update, rebuild with the same Compose project name and volume.

## Independent web access

1. Run `docker compose --profile web up -d --build web`. The web container listens on loopback port 8080 by default. Use GNODE_WEB_PORT to change it.
2. Reverse proxy /app/ over HTTPS to http://127.0.0.1:8080/app/ on this machine, retaining the path. Disable caching for connect.php. Use a dedicated origin and only serve trusted builds. Browser accounts and backups depend on the code served by that origin.
3. In desktop or Android Network connection settings, enable web access and enter the full URL such as https://chat.example.org/app/connect.php. Leave it blank to return to the default. A host checks one gateway at a time. Configure volunteers consistently.
4. Use https://chat.example.org/app/ in a fresh browser profile and join using a full invite. Browser storage is origin-specific. Export a backup before moving between sites.

An active desktop or volunteer with browser access still handles web connections. A dedicated Node host does not itself negotiate WebRTC. The gateway handles encrypted setup requests and sees IP addresses, Network IDs and timings. Configure trusted proxy address handling and rate limits on your own proxy. Changing the website does not replace STUN, public discovery peers, or the default Community Network.
