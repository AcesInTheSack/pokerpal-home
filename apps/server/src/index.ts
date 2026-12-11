/** Pokerpal Home Game server: REST for accounts, games, stats and crews; WebSocket for the table. */
import http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { AccessToken } from 'livekit-server-sdk';
import type { ClientMessage } from '@pokerpal/engine';
import { config } from './config';
import * as db from './db';
import { issueSession, signInDev, signInWithApple, signInWithGoogle, verifySession } from './auth';
import { deleteGame, renameEverywhere, createRoom, getRoom, makeCode, sweep } from './rooms';
import type { Conn } from './room';

type Handler = (ctx: { req: http.IncomingMessage; body: any; user: db.User | null; params: Record<string, string>; query: URLSearchParams }) => Promise<unknown> | unknown;
const routes: { method: string; pattern: RegExp; keys: string[]; auth: boolean; handler: Handler }[] = [];

function route(method: string, path: string, handler: Handler, auth = true) {
  const keys: string[] = [];
  const pattern = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, pattern, keys, auth, handler });
}

class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
const fail = (status: number, message: string): never => { throw new HttpError(status, message); };
const need = (u: db.User | null) => u ?? fail(401, 'Sign in first');

// ---------- auth ----------
route('POST', '/auth/apple', async ({ body }) => {
  if (!body?.identityToken) fail(400, 'Missing identityToken');
  const user = await signInWithApple(body.identityToken, body.fullName ?? null).catch(() => fail(401, 'Apple sign-in failed'));
  return { token: await issueSession(user.id), user };
}, false);
route('POST', '/auth/google', async ({ body }) => {
  if (!body?.idToken) fail(400, 'Missing idToken');
  const user = await signInWithGoogle(body.idToken).catch(() => fail(401, 'Google sign-in failed'));
  return { token: await issueSession(user.id), user };
}, false);
route('POST', '/auth/dev', async ({ body }) => {
  if (!config.devAuth) fail(404, 'Not found');
  const user = signInDev(String(body?.name ?? 'Tester'));
  return { token: await issueSession(user.id), user };
}, false);

// ---------- me ----------
route('GET', '/me', ({ user }) => ({ user, stats: db.statsFor(user!.id) }));
route('PATCH', '/me', ({ user, body }) => {
  const name = String(body?.name ?? '').trim().slice(0, 24);
  if (name.length < 1) fail(400, 'Name cannot be empty');
  db.renameUser(user!.id, name);
  renameEverywhere(user!.id, name);
  return { user: db.getUser(user!.id) };
});
route('DELETE', '/me', ({ user }) => { db.deleteUser(user!.id); return { ok: true }; });
route('GET', '/stats/me', ({ user }) => db.statsFor(user!.id));
route('GET', '/hands', ({ user, query }) => db.handsForUser(user!.id, query.get('gameId'), Math.min(200, Number(query.get('limit') ?? 50))));
route('GET', '/leaderboard', ({ user, query }) => {
  const crewId = query.get('crewId');
  if (crewId && !db.isCrewMember(crewId, user!.id)) fail(403, 'Not in that crew');
  const who = crewId ? { crewId } : { userId: user!.id };
  return query.get('mode') === 'tournament' ? db.tournamentBoard(who) : db.leaderboard(who);
});

// ---------- games ----------
route('POST', '/games', ({ user, body }) => {
  const crewId = body?.crewId ?? null;
  if (crewId && !db.isCrewMember(crewId, user!.id)) fail(403, 'Not in that crew');
  try {
    const room = createRoom(user!.id, body?.settings ?? {}, crewId);
    return { id: room.id, code: room.code, link: `${config.publicUrl}/join/${room.code}` };
  } catch (e) { return fail(400, (e as Error).message); }
});
route('GET', '/games', ({ user }) => db.gamesForUser(user!.id).map((g) => ({
  id: g.id, code: g.code, status: g.status, settings: JSON.parse(g.settings), updatedAt: g.updated_at, isHost: g.host_id === user!.id, crewId: g.crew_id,
})));
// Hand-by-hand record of a game for anyone who played in it: actions, bets, board and shown cards.
route('GET', '/games/:code/hands', ({ user, params }) => {
  const room = getRoom(params.code) ?? fail(404, 'No game with that code');
  if (!room.hasMember(user!.id) && !db.isGamePlayer(room.id, user!.id)) fail(403, 'You are not in that game');
  return db.handsForGame(room.id, user!.id);
});
// Swipe to delete on the home screen.
route('DELETE', '/games/:code', ({ user, params }) => deleteGame(params.code, user!.id) ?? fail(404, 'No game with that code'));
// "This game" tab of My stats at the table.
route('GET', '/games/:code/stats/me', ({ user, params }) => {
  const room = getRoom(params.code) ?? fail(404, 'No game with that code');
  return db.gameStatsFor(user!.id, room.id);
});
route('GET', '/games/:code', ({ params }) => {
  const room = getRoom(params.code) ?? fail(404, 'No game with that code');
  return {
    code: room.code, status: room.status, settings: room.settings, seated: room.seats.length,
    host: db.getUser(room.hostId)?.name ?? 'Host', link: `${config.publicUrl}/join/${room.code}`,
  };
});

// ---------- video ----------
route('POST', '/video/token', async ({ user, body }) => {
  if (!config.livekitUrl || !config.livekitKey) fail(503, 'Video is not configured on the server');
  const room = getRoom(String(body?.code ?? '')) ?? fail(404, 'No game with that code');
  if (!room.hasMember(user!.id)) fail(403, 'Join the table first');
  const at = new AccessToken(config.livekitKey, config.livekitSecret, { identity: user!.id, name: user!.name, ttl: '6h' });
  at.addGrant({ roomJoin: true, room: room.id, canPublish: !!room.seatOf(user!.id), canSubscribe: true, canPublishData: false });
  return { url: config.livekitUrl, token: await at.toJwt() };
});

// ---------- crews ----------
route('GET', '/crews', ({ user }) => db.crewsFor(user!.id));
route('POST', '/crews', ({ user, body }) => {
  const name = String(body?.name ?? '').trim().slice(0, 40) || fail(400, 'Give the crew a name');
  const id = db.createCrew(user!.id, name, makeCode(8));
  return { id };
});
route('POST', '/crews/join', ({ user, body }) => {
  const crew = db.crewByInvite(String(body?.inviteCode ?? '').toUpperCase()) ?? fail(404, 'No crew with that code');
  db.joinCrew(crew.id, user!.id);
  return crew;
});
route('GET', '/crews/:id', ({ user, params }) => {
  if (!db.isCrewMember(params.id, user!.id)) fail(403, 'Not in that crew');
  const crew = db.crewsFor(user!.id).find((c: any) => c.id === params.id) as any;
  return { ...crew, inviteLink: `${config.publicUrl}/crew/${crew.inviteCode}`, members: db.crewMembers(params.id), leaderboard: db.leaderboard({ crewId: params.id }) };
});
route('DELETE', '/crews/:id/members/me', ({ user, params }) => { db.leaveCrew(params.id, user!.id); return { ok: true }; });

// ---------- safety ----------
route('POST', '/reports', ({ user, body }) => {
  if (!body?.userId || !body?.reason) fail(400, 'Say who and why');
  db.report(user!.id, String(body.userId), body.gameId ?? null, String(body.reason).slice(0, 100), body.details ? String(body.details).slice(0, 2000) : null);
  console.log(`[report] ${user!.id} reported ${body.userId}: ${body.reason}`);
  return { ok: true };
});
route('GET', '/blocks', ({ user }) => db.blockList(user!.id));
route('POST', '/blocks', ({ user, body }) => { db.block(user!.id, String(body?.userId)); return { ok: true }; });
route('DELETE', '/blocks/:userId', ({ user, params }) => { db.unblock(user!.id, params.userId); return { ok: true }; });

// ---------- links ----------
route('GET', '/health', () => ({ ok: true }), false);

const page = (title: string, deepLink: string, text: string) => `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:17px system-ui;background:#0b3d27;color:#f2f7f3;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center}
a{display:inline-block;margin:10px;padding:14px 22px;border-radius:12px;background:#d6332b;color:#fff;text-decoration:none;font-weight:700}
code{font-size:28px;letter-spacing:4px}</style></head><body><div><h1>${title}</h1><p>${text}</p>
<a href="${deepLink}">Open in Pokerpal</a><a href="${config.appStoreUrl}" style="background:#fff;color:#0b3d27">Get the app</a></div>
<script>setTimeout(function(){location.href=${JSON.stringify(deepLink)}},300)</script></body></html>`;

const esc = (s: string) => s.replace(/[^A-Z0-9]/gi, '');

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://x');
  const send = (status: number, data: unknown, type = 'application/json') => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(type === 'application/json' ? JSON.stringify(data) : String(data));
  };
  if (req.method === 'GET' && url.pathname === '/.well-known/apple-app-site-association') {
    return send(200, { applinks: { details: [{ appIDs: [`${config.appleTeamId}.${config.appleBundleId}`], components: [{ '/': '/join/*' }, { '/': '/crew/*' }] }] } });
  }
  const join = url.pathname.match(/^\/join\/([A-Za-z0-9]{4,10})$/);
  if (req.method === 'GET' && join) {
    const code = esc(join[1]).toUpperCase();
    return send(200, page('Join the game', `pokerpal://join/${code}`, `Game code <br><code>${code}</code>`), 'text/html; charset=utf-8');
  }
  const crew = url.pathname.match(/^\/crew\/([A-Za-z0-9]{4,12})$/);
  if (req.method === 'GET' && crew) {
    const code = esc(crew[1]).toUpperCase();
    return send(200, page('Join the crew', `pokerpal://crew/${code}`, `Crew code <br><code>${code}</code>`), 'text/html; charset=utf-8');
  }
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.pattern);
    if (!m) continue;
    try {
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      const auth = req.headers.authorization?.replace(/^Bearer /, '');
      const user = await verifySession(auth);
      if (r.auth) need(user);
      let body: any = null;
      if (req.method !== 'GET') {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const c of req) { size += (c as Buffer).length; if (size > 64_000) fail(413, 'Too large'); chunks.push(c as Buffer); }
        body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      }
      return send(200, await r.handler({ req, body, user, params, query: url.searchParams }));
    } catch (e) {
      if (e instanceof HttpError) return send(e.status, { error: e.message });
      if (e instanceof SyntaxError) return send(400, { error: 'Bad JSON' });
      console.error(e);
      return send(500, { error: 'Something went wrong' });
    }
  }
  send(404, { error: 'Not found' });
}

export function startServer(port = config.port) {
  const server = http.createServer((req, res) => { void handle(req, res); });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16_000 });
  wss.on('connection', async (ws: WebSocket, req) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const user = await verifySession(url.searchParams.get('token'));
    if (!user) { ws.send(JSON.stringify({ t: 'error', message: 'Sign in first' })); return ws.close(4401); }
    const room = getRoom(url.searchParams.get('code') ?? '');
    if (!room) { ws.send(JSON.stringify({ t: 'error', message: 'No game with that code' })); return ws.close(4404); }
    const conn: Conn = { userId: user.id, send: (m) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m)), close: () => ws.close(4403) };
    let alive = true;
    ws.on('pong', () => (alive = true));
    const beat = setInterval(() => { if (!alive) return ws.terminate(); alive = false; ws.ping(); }, 20_000);
    ws.on('message', (data) => {
      let msg: ClientMessage;
      try { msg = JSON.parse(String(data)); } catch { return; }
      if (msg && typeof msg.t === 'string') room.handle(user.id, msg);
    });
    ws.on('close', () => { clearInterval(beat); room.disconnect(conn); });
    room.connect(conn, user);
  });
  const sweeper = setInterval(sweep, 60_000);
  server.on('close', () => clearInterval(sweeper));
  return new Promise<http.Server>((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js')) {
  startServer().then(() => console.log(`Pokerpal server on :${config.port} (${config.publicUrl})${config.devAuth ? ' [DEV_AUTH on]' : ''}`));
}
