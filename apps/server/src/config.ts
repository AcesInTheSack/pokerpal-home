/** All settings come from environment variables. See .env.example. */
const env = process.env;

export const config = {
  port: Number(env.PORT ?? 8080),
  /** Public https origin of this server, used in invite links, e.g. https://play.pokerpal.app */
  publicUrl: (env.PUBLIC_URL ?? 'http://localhost:8080').replace(/\/$/, ''),
  dbPath: env.DB_PATH ?? './pokerpal.db',
  /** Secret for signing app session tokens. Required in production. */
  sessionSecret: env.SESSION_SECRET ?? 'dev-only-secret-change-me-dev-only-secret',
  /** iOS bundle id: the audience of Sign in with Apple tokens. */
  appleBundleId: env.APPLE_BUNDLE_ID ?? 'com.acesinthesack.pokerpalhomegame',
  /** Apple Team ID, for the universal-link file (apple-app-site-association). */
  appleTeamId: env.APPLE_TEAM_ID ?? '6UPLCAZJ8G',
  /** Google OAuth client IDs whose ID tokens we accept (comma separated: iOS client, web client). */
  googleClientIds: (env.GOOGLE_CLIENT_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  livekitUrl: env.LIVEKIT_URL ?? '',
  livekitKey: env.LIVEKIT_API_KEY ?? '',
  livekitSecret: env.LIVEKIT_API_SECRET ?? '',
  appStoreUrl: env.APP_STORE_URL ?? 'https://apps.apple.com/',
  /** Lets tests and local development sign in without Apple or Google. Never enable in production. */
  devAuth: env.DEV_AUTH === '1',
  /** Seconds a disconnected host keeps the host role before it passes on. */
  hostGraceSeconds: Number(env.HOST_GRACE_SECONDS ?? 60),
  /** Action clock for a seated player whose phone is disconnected, in ms. */
  disconnectedActionMs: Number(env.DISCONNECTED_ACTION_MS ?? 10000),
  /** Bots wait between this and twice this before acting, so the table can follow. */
  botThinkMs: Number(env.BOT_THINK_MS ?? 900),
  /** Pause between hands, in ms. */
  betweenHandsMs: Number(env.BETWEEN_HANDS_MS ?? 5000),
  /** Pause after a showdown so everyone sees the winning hand. */
  showdownMs: Number(env.SHOWDOWN_MS ?? 9000),
  /** Each tap of "Hold" adds this much, up to maxHoldMs past the normal deal time. */
  /** Default for new games: after a showdown, wait for the host's Next hand (tests turn it off). */
  hostNextHand: (env.HOST_NEXT_HAND ?? '1') !== '0',
  holdMs: Number(env.HOLD_MS ?? 15000),
  maxHoldMs: Number(env.MAX_HOLD_MS ?? 60000),
};

if (process.env.NODE_ENV === 'production' && config.sessionSecret.startsWith('dev-only')) {
  throw new Error('Set SESSION_SECRET in production');
}
if (process.env.NODE_ENV === 'production' && config.devAuth) {
  throw new Error('DEV_AUTH must be off in production');
}
