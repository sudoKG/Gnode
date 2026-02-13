# Gnode

> A fully decentralized communication platform using Gun.js and WebRTC.

**Gnode** is a peer-to-peer chat application built on the Gun.js decentralized database protocol. It features:

## How to Run (Node Mode)

Every user running this application acts as a relay node, strengthening the network.

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start the app**:
   ```bash
   npm start
   ```
   - This keeps a local node running at http://localhost:3000
   - It also exposes the app to your local network (e.g., http://192.168.1.5:3000)
   - Other users on your Wi-Fi can connect to your IP to use the app and sync data
   - **Gun Relay**: Running at `/gun` (synced automatically)
   - **Signaling**: Running at `/signal`

## Connect from Anywhere (True P2P)

The app now uses **fully decentralized signaling** via public Gun.js relays.

**You do NOT need to port forward or use tunnels.**

1. Run `npm start` on your computer.
2. Your friends run `npm start` on their computers (anywhere in the world).
3. **Join the same server** (share the invite code).
4. **Join the same voice channel**.
5. You will automatically discover each other and connect peer-to-peer!

> **Note**: This works because everyone connects to a shared public relay (like `gun-manhattan`) to find each other, then establishes direct WebRTC connections.

## Configuration

### Public Relay
By default, the app uses `https://gun-manhattan.herokuapp.com/gun` as the public discovery node. This is a free community relay.

To use a different relay (or your own), edit `src/lib/gun.js`:
```javascript
const peers = [
    `${window.location.origin}/gun`, // Keep local relay
    'https://your-custom-relay.com/gun' // Add your relay here
];
```

### Self-Hosting (VPS)
If you want total control, deploy this app to a VPS (e.g. DigitalOcean, AWS):
1. Clone the repo to your server
2. Run `npm install` and `npm start`
3. Point your friends to `http://your-server-ip:3000`
Your server becomes the "public relay" for your group!

```bash
npm run dev
```

## Mobile Build (Android)

Gnode uses [Capacitor](https://capacitorjs.com/) to build for Android.

### Prerequisites
- **Android Studio** installed and configured.
- **Java JDK 17** (usually included with Android Studio).
- **USB Cable** to connect your phone.

### Running on a Real Device
1.  **Enagle Developer Options** on your phone:
    - Go to **Settings > About Phone**.
    - Tap **Build Number** 7 times.
    - Go back, find **Developer Options**, and enable **USB Debugging**.
2.  Connect your phone to your PC via USB.
3.  Sync the web build:
    ```bash
    npm run android:sync
    ```
4.  Open the project in Android Studio:
    ```bash
    npm run android:open
    ```
5.  In Android Studio toolbar:
    - Select your connected device from the dropdown (instead of an emulator).
    - Click the green **Run (Play)** button.
    - Creating the APK and installing it might take a minute.

### Troubleshooting
- **Network**: Ensure both your PC and Phone are on the **same WiFi network** for peer discovery to work initially.
- **Permissions**: Grant Camera/Microphone permissions when prompted for voice/video chat.

## Features

- **Decentralized Identity**: Keys generated locally, no central auth database.
- **Real-time Chat**: Messages sync across all connected users via Gun.js.
- **Voice & Video**: P2P WebRTC mesh for voice and webcam sharing.
- **Serverless**: Users join servers by invites; server data is hosted by the members.
