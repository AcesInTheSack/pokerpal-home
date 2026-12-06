# Run the game server on a home machine (testing)

For TestFlight testing, the game server can run on a computer at home instead of a cloud host.
Friends' phones reach it through a secure tunnel, so no router changes are needed.

What runs where:
- **Game server** (this repo's `apps/server`): on the home machine, port 8080.
- **Tunnel**: Tailscale Funnel gives the server a public `https://<machine>.<tailnet>.ts.net` address
  (WebSockets included). Cloudflare Tunnel works too if you have a domain on Cloudflare.
- **Video**: LiveKit Cloud (free tier). Video needs UDP ports that tunnels don't carry, so it isn't
  hosted at home.

## Windows setup (PowerShell, as Administrator)

```powershell
winget install -e --id OpenJS.NodeJS.LTS      # Node 22 or newer
winget install -e --id Git.Git
winget install -e --id Tailscale.Tailscale    # then sign in to Tailscale from the tray icon
# reopen PowerShell so node, git and tailscale are on PATH

git clone https://github.com/AcesInTheSack/pokerpal-home C:\pokerpal-home
cd C:\pokerpal-home
git checkout v1.0
npm ci --workspace @pokerpal/server --include-workspace-root
copy apps\server\.env.example apps\server\.env
notepad apps\server\.env   # see "Settings" below
```

Start it and open the tunnel:

```powershell
cd C:\pokerpal-home\apps\server
npm run start:prod                 # leave this window open; or install the service below
tailscale funnel --bg 8080         # prints https://<machine>.<tailnet>.ts.net
```

Check `https://<machine>.<tailnet>.ts.net/health` from your phone on cellular: it should say `{"ok":true}`.
(The first time, Tailscale may ask you to turn on HTTPS certificates and Funnel for your tailnet in
its admin console; it prints the link.)

### Keep it running after reboots

```powershell
schtasks /Create /TN "Pokerpal server" /SC ONSTART /RU SYSTEM /RL HIGHEST /F `
  /TR "cmd /c cd /d C:\pokerpal-home\apps\server && npm run start:prod >> C:\pokerpal-home\server.log 2>&1"
schtasks /Run /TN "Pokerpal server"
```

`tailscale funnel --bg` already persists across reboots. Also set the machine to never sleep.

### Update to a new version

```powershell
cd C:\pokerpal-home; git pull; npm ci --workspace @pokerpal/server --include-workspace-root
schtasks /End /TN "Pokerpal server"; schtasks /Run /TN "Pokerpal server"
```

## Settings (`apps/server/.env`)

```
PUBLIC_URL=https://<machine>.<tailnet>.ts.net
DB_PATH=C:\pokerpal-home\pokerpal.db
SESSION_SECRET=<long random string; never change it later or everyone gets signed out>
APPLE_BUNDLE_ID=com.acesinthesack.pokerpalhomegame
APPLE_TEAM_ID=6UPLCAZJ8G
LIVEKIT_URL=wss://<project>.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
```

PowerShell for a session secret: `-join ((1..64) | % { '{0:x}' -f (Get-Random -Max 16) })`

## Point the app at it

In GitHub: Settings > Secrets and variables > Actions > Variables, set
- `EXPO_PUBLIC_API_URL` = `https://<machine>.<tailnet>.ts.net`
- `LINK_HOST` = `<machine>.<tailnet>.ts.net`

then run the TestFlight workflow. The address is baked into the build, so changing it later means a
new TestFlight build.

## Docker instead (any OS)

`docker build -f apps/server/Dockerfile -t pokerpal-server .` then
`docker run -d --restart unless-stopped -p 8080:8080 --env-file apps/server/.env -e DB_PATH=/data/pokerpal.db -v pokerpal-data:/data pokerpal-server`.
