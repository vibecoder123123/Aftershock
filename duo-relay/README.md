# AFTERSHOCK Duo relay

A tiny WebSocket server that passes Duo messages between the two players. The game uses it when a network
(like school Wi-Fi) blocks direct player-to-player connections. If it's not set up, or it's down, the game falls back to a direct connection.

## Put it on Railway (no terminal needed)
1. On railway.com: **New Project → Deploy from GitHub repo →** pick `Aftershock`.
2. Open the new service → **Settings → Source → Root Directory**: `duo-relay`.
3. **Settings → Networking → Generate Domain** (accept the port it suggests).
4. Optional, for less lag from Sydney: **Settings → Deploy → Region**: Southeast Asia (Singapore).
5. Copy the domain (looks like `something.up.railway.app`). Opening it in a browser should say "AFTERSHOCK duo relay is running".
6. On vercel.com: the AFTERSHOCK project → **Settings → Environment Variables** → add `DUO_RELAY` = that domain → **Redeploy**.
