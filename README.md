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
5. **Build and TestFlight**: GitHub Actions does it (next section). EAS (`eas build`, `eas submit`)
   also works if you ever want it, but isn't needed.

## Releases and deployment (GitHub)

Same setup as Trivia Night: github.com/AcesInTheSack/pokerpal-home.

- **Branches:** each release gets its own branch (`v1.0`, then `v1.1`, `v2`, ...). It's merged into
  `main` after it's tested.
- **CI** (`.github/workflows/ci.yml`) runs on every push and pull request: engine and server tests,
  type checks, and an iOS build on GitHub's `xcode-27` runner (Xcode 27, iOS 27 SDK, which App Store
  uploads require from April 2027). Expo generates the Xcode project in CI (`expo prebuild`), so no
  `ios/` folder is committed.
- **Screenshots:** CI captures App Store screenshots on a 6.9-inch iPhone and a 13-inch iPad (sign-in,
  a hand in progress, a showdown, a Pineapple discard, the lobby). They are attached to every run, and
  pushes to `main` publish them to the `screenshots` branch. The sample tables come from
  `pokerpal://demo/<screen>`, which only exists in builds made with `EXPO_PUBLIC_DEMO=1` (CI's
  screenshot build). TestFlight builds don't include it.
- **TestFlight** (`.github/workflows/testflight.yml`): Actions > TestFlight > Run workflow, pick the
  release branch. It registers the App ID `com.acesinthesack.pokerpalhomegame` if needed (with Sign in
  with Apple and Associated Domains), creates a fresh distribution certificate and profile through the
  App Store Connect API key, signs, and uploads. Build numbers are the workflow run number.
  Known quirk, same as Trivia Night: each run revokes the previous CI certificate, so Apple emails a
  "certificate revoked" notice after every upload. Live apps are not affected.

**Repository secrets** (Settings > Secrets and variables > Actions), the same kind as Trivia Night:
`ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8_BASE64` (the App Store Connect API key, Admin or App
Manager role), and optionally `APPLE_TEAM_ID` (defaults to 6UPLCAZJ8G).

**Repository variables** (same page, Variables tab), baked into the app at build time:
`EXPO_PUBLIC_API_URL` (the game server's https address, required), `LINK_HOST` (the domain for invite
links), `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (optional; without it only Sign in with Apple shows).

Before the first upload, create the app record in App Store Connect (My Apps > + > New App) with
bundle ID `com.acesinthesack.pokerpalhomegame`. If the bundle ID isn't in the list yet, run the
TestFlight workflow once; it registers the ID, and the upload step will tell you the record is missing.

Android isn't set up yet (it's on the backlog). When it is, it gets its own workflow, the signing key
stays out of the repo, and the build is uploaded to Play Console by hand, like Trivia Night.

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

- **Later (after the App Store launch): ads.** The app stays free. Ads only on the home screen and in the lobby, never at the
  table during a hand. Optional rewarded ads to top up play chips (chips still can't be bought or cashed out). A one-time
  "Remove ads" in-app purchase. Needs Apple's tracking prompt (App Tracking Transparency) and updated privacy labels, and an
  ad network that accepts simulated-gambling apps, with real-money gambling ads blocked.

- **Build 10: landscape mode.** Felt in the middle, opponents' video seats in left and right columns, your cards and
  action buttons in a right-side panel. Sheets resized for the wide shape. Tested on phone and iPad.
- **Build 10: stats split by kind of game.** Stats are tracked apart for Friends games (any other person at the table)
  and Practice games (you plus bots only), worked out automatically, no prompt when joining. My stats (home and table) gets
  Friends / Practice tabs, and leaderboards count Friends games only, so practice never skews them. Play money only; no
  settle-up or money features.
- **Build 10: table reactions.** After a hand every player gets quick phrases (Nice hand, Wow, Good fold, Ship it) plus an
  optional short custom message (about 30 characters). The bubble pops from that player's seat, floats up and fades for everyone.
  Server rate-limits (about one every 3 seconds) and a Mute reactions switch hides them. Bots stay quiet.
- **Music from BigDaddy (drop-in).** Win sound replaced in build 9 with a warmer electric-piano tune. Files to drop into
  apps/mobile/assets/sounds when ready: welcome.m4a (2-4 s sting when you open the app or join a table), lobby.m4a
  (30-90 s seamless loop for home and lobby only, never during a hand, with a Music switch), and optionally a new cheer.wav.
  Format: 44.1 kHz, WAV or AAC .m4a, mastered quiet-ish (peaks about -3 dB). Original music only.
- **Later: Apple Music controls in the app (MusicKit).** Build 9 only lets your music keep playing (ducked under game sounds).
- **1.1:** Five-Card Stud, Seven-Card Stud and HORSE.
- **Next build (build 7 playtest notes):**
  1. Limit games: no All-in button.
  2. Limit buttons read Fold, Call (or Check when there's no bet) and Raise.
  3. A much bigger, clearer dealer button.
  4. Small blind and big blind markers by those seats.
  5. Video strip in seat order, with a blank tile for bots and anyone off camera.
  6. Optional cheer sound when a hand is won, with a switch in game setup and at the table.
  7. After-hand summary that each player turns on or off: cards, win odds before the flop and on each street, and who won.
  8. Real games show only your own cards plus hands shown at showdown. A full reveal is only for bot practice or when the host allows it.
  9. Turn buzz: keep it, but as one light tap per turn (today it can buzz again each time the bet changes), with a "Buzz on my turn" switch.
- **Next build: Practice mode.** Only when you are the one person at the table and every other seat is a bot.
  You get a suggested action (fold, check/call, raise, all-in) with a short reason when your cards come and on each street,
  based on your cards, your seat, how many players called ahead of you, and the pot odds. Practice mode also allows the full card reveal.
  The server sends hints only when there is no other person at the table, so they can never show up in a game with friends.
- **Next build: "Did you know" after you fold** (all games, friends included). Play goes on as normal; only you see a small card
  about the hand you folded, using general odds and your own cards only (e.g. "7-2 wins about 11% against 4 players. Good fold.").
  A fold is judged only on what you knew when you folded, never on anyone else's hidden cards.
- **Next build: showdown cards everyone can read.** The server already sends every shown hand to all players, but opponents'
  cards appear as tiny cards in their tile. Show the winner's two cards big in the winner panel on the felt, next to the hand name,
  and make shown cards in the tiles larger. If everyone folds, the winner's cards stay hidden.
- **Next build: show or muck at showdown (Robert's Rules).** No more automatic show for everyone. The last player to bet or raise
  on the river shows first (if the river was checked through, the first player left of the button). Then, in order, each player who
  is beaten gets Show / Muck buttons (a few seconds; muck if time runs out). A hand that wins or ties must be shown to take its share.
  When someone is all in and betting is over, all hands are turned up (TDA). Bots muck when beaten.
- **Next build: My stats at the table.** ☰ > My stats opens a sheet with two tabs: This game (session) and Lifetime.
  Same numbers as the home-screen My stats (hands, VPIP, PFR, fold %, saw flop, showdown, won at showdown, net). Only your own stats.
- **Next build: your-turn animation.** When it becomes your turn the action row slides up and every button does the same soft
  gold heartbeat together (twice), then settles. Identical on every button so it never hints at a move. Off with iOS Reduce Motion.
- **Next build: House Dealer squirrel.** Company-logo squirrel in a felt-green vest, gold bow tie and dealer eyeshade.
  Art: /mnt/project-files/pokerpal-home-squirrel/svg/house-*.svg (idle, shuffle, deal, push, cheer, wince, hint, think, house-badge);
  squirrel.py there regenerates poses. Figures peek over a drawn rail (viewBox -6 -12 212 224): line it up with the top of the felt at
  the dealer spot. Cheer pose ties to the cheer sound switch; hint pose for Practice hints and Did you know. Also on home and loading screens.
- **Next build:** swipe to delete a saved game on the home page. Two leaderboards, Points (cash style) and Tournaments.
  Deleting a Points game removes it from the list but keeps its results on the Points leaderboard and keeps its hand history.
  Deleting a Tournament wipes its results from the Tournament leaderboard.

**Planned for 2.0: HORSE.** A mixed-game option that rotates through Hold'em (Limit), Omaha Hi-Lo
(eight or better), Razz, Seven-Card Stud and Seven-Card Stud Hi-Lo (eight or better), switching games
on a fixed schedule (for example every round or every few hands). The host can also pick any one of
these games on its own. Needs: Omaha (four hole cards, use exactly two), hi-lo split pots with the
eight-or-better qualifier, ace-to-five low hands for Razz, and stud dealing (antes, bring-in, up and
down cards, seven-card stud table layout).

Other ideas:

Android / Google Play, Omaha, Seven-Card Stud, Five-Card Stud and other variants, custom card backs,
a dealer character, a provably-fair shuffle fingerprint (commit-reveal), Pokerpal Coach integration
and post-hand review, misuse safeguards.
