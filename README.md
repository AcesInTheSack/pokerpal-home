# Pokerpal Home Game 1.0

Private poker for a group of friends, face to face on video, with play chips only. iPhone first
(the codebase is Expo / React Native, so Android can follow without a rewrite).

Pokerpal Coach (the trainer) is a separate future app. It will share `packages/engine`; nothing
coach-related ships in Home Game.

## What's in 1.0

- **Sign in with Apple or Google.** No sign-up form. Name, stats, crews and history follow the account.
- **Host a Game / Join a Game.** The host picks the game, mode, blinds, starting chips, seats (2 to 10),
  action timer and absent-player rule, then gets a 6-character code. **Invite friends** opens a
  prefilled text message (or the share sheet, or copies the code). Links (`https://<host>/join/CODE`)
  open the app straight into the room, or the App Store.
- **Lobby.** Players tap a seat. The host can draw seats at random, move players, and press **Deal**.
  Seats and the button are drawn at random with the server's crypto RNG.
- **Games:** No-Limit Hold'em, Limit Hold'em, No-Limit Pineapple (throw one of three hole cards away
  before the first betting round) and Crazy Pineapple (keep three through the flop betting, throw one
  away before the turn).
- **Modes:** Points (cash-game style, rebuys, a leaderboard across sessions and per crew) and
  Tournament (equal stacks, blinds rising about 1.5x per level, knockouts, final standings).
- **Pause and resume days later.** Stacks and seats are saved; the tournament clock stops. On resume,
  missing players are blinded out (default) or frozen, per the host's setting.
- **Table:** whole table at a glance from a slight oblique angle, live video at every seat, clear
  flop/turn/river slots, bets in front of players, dealer button, action timer bar.
- **Fair play:** the server is the only dealer. It shuffles with `crypto.randomInt` (Fisher-Yates)
  and sends each phone only its own cards.
- **Action timer** (auto check/fold), seats held through reconnects, two timeouts sit you out, the
  host role passes on if the host leaves, mute and camera off, host can remove a player.
- **Stats** across sessions: hands, VPIP, pre-flop raise %, fold %, saw flop, went to showdown,
  won at showdown, points net. **Hand history** for your last hands.
- **Safety:** report and block players (blocked players are hidden and silenced on your phone, and
  can't join games you host), in-app account deletion, 18+.
- **Never sells chips, never cashes out.**

Rules follow Robert's Rules of Poker, with TDA rules for tournaments. Notes: a short all-in raise
doesn't reopen betting (no-limit); limit allows a bet and three raises unless heads-up, and an all-in
of at least half a bet counts as a raise; odd chips go to the first winner left of the button; cards
speak and live hands are shown at showdown. One simplification: the button simply moves to the next
player each hand (no dead-button rule).

## Layout

```
packages/engine   Shared poker engine (TypeScript, no I/O): hand evaluation, betting rules,
                  side pots, Pineapple discards, blind schedule, and the app/server message types.
apps/server       Node game server: REST + WebSocket, SQLite (node:sqlite), Apple/Google token
                  checks, LiveKit tokens, rooms, timers, pause/resume, stats.
apps/mobile       Expo SDK 58 app (expo-router). Builds for iOS with EAS.
```

## Run it locally

```bash
npm install
npm test                          # engine rules + two full server games over WebSocket
DEV_AUTH=1 npm run server         # server on :8080 with name-only sign-in for testing
cd apps/mobile && cp .env.example .env   # set EXPO_PUBLIC_API_URL to your Mac's LAN address, EXPO_PUBLIC_DEV_AUTH=1
npx expo run:ios                  # needs Xcode; video and Apple sign-in need a real device
```

The app uses native modules (video, Apple and Google sign-in), so it runs in a development build,
not Expo Go.

## What you need to set up (one time)

1. **Apple Developer** (you have this)
   - Pick a bundle ID (for example `com.yourname.pokerpalhomegame`) and put it in `IOS_BUNDLE_ID` (app)
     and `APPLE_BUNDLE_ID` (server). Put your Team ID in `APPLE_TEAM_ID` (server).
   - EAS creates the App ID with the Sign in with Apple and Associated Domains capabilities on first build.
   - In App Store Connect, create the app record "Pokerpal Home Game".
2. **Google sign-in** (Google Cloud Console > APIs & Services > Credentials)
   - Create an OAuth client of type **iOS** with your bundle ID. Put its client ID in
     `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (app) and `GOOGLE_CLIENT_IDS` (server).
   - Skip this and the app simply shows only the Apple button.
3. **LiveKit Cloud** (video): create a project; copy the URL, API key and secret into the server's
   `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. The free tier covers a few game nights a
   month; check current pricing before a big group plays often.
4. **Server hosting**: `fly.toml` deploys to Fly.io (one small always-on machine plus a 1 GB volume
   for the database; roughly $3 to $6 a month). Any host that runs a Docker container with a disk and
   WebSockets works (`apps/server/Dockerfile`). Set `PUBLIC_URL` and point `LINK_HOST` (app) at the
   same domain so invite links open the app.
5. **Build and TestFlight**
   ```bash
   npm install -g eas-cli && eas login
   cd apps/mobile && eas init            # writes the EAS project ID
   eas build -p ios --profile production
   eas submit -p ios --latest            # uploads to App Store Connect; then add testers in TestFlight
   ```

## App Store notes

- Age rating 18+ (simulated gambling). The app sells nothing and pays nothing out.
- Guideline 1.2 (user-generated content, here live video): report, block and remove are built in.
  Reports are stored on the server (`reports` table) and logged; someone needs to read them.
- Guideline 5.1.1(v): account deletion is in Account > Delete my account.

## Law vs rules

- **Against the law** is about real-money gambling. Play-money poker with no way to buy chips or
  cash out keeps the app outside gambling statutes. The risk case is selling chips: in
  *Kater v. Churchill Downs* (9th Cir. 2018) the court held purchasable virtual chips were a "thing of
  value" under Washington's gambling law (RCW 9.46.0285). That's why 1.0 never sells chips.
- **Against the rules** is about store policy: Apple's guidelines (1.2 for live video, 5.3 for
  gaming and gambling, 5.1.1 for accounts). Breaking these gets the app rejected, not prosecuted.

## Known limits in 1.0

- One server process holds live games in memory. Stacks are saved between hands, so if the server
  restarts mid-hand, that hand is void and the game comes back paused.
- No text chat (video and voice cover it).
- Report review is manual.

## Backlog (not in 1.0)

Android / Google Play, Omaha, Seven-Card Stud, Five-Card Stud and other variants, custom card backs,
a dealer character, a provably-fair shuffle fingerprint (commit-reveal), Pokerpal Coach integration
and post-hand review, misuse safeguards.
