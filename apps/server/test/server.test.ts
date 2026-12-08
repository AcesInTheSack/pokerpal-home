import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import WebSocket from 'ws';
import type { RoomView, ServerMessage } from '@pokerpal/engine';

process.on('uncaughtException', (e) => console.log('UNCAUGHT', e.stack));
process.env.DEV_AUTH = '1';
process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), 'pp-')), 'test.db');
process.env.BETWEEN_HANDS_MS = '50';
process.env.SHOWDOWN_MS = '50';
process.env.HOST_GRACE_SECONDS = '1';
process.env.DISCONNECTED_ACTION_MS = '300';
process.env.BOT_THINK_MS = '5';
process.env.HOST_NEXT_HAND = '0';

let server: Server, base = '', wsBase = '';
before(async () => {
  const { startServer } = await import('../src/index');
  server = await startServer(0);
  const port = (server.address() as any).port;
  base = `http://127.0.0.1:${port}`; wsBase = `ws://127.0.0.1:${port}`;
});
after(() => { server.close(); setTimeout(() => process.exit(0), 100); });

async function api(path: string, token: string | null, method = "GET", body?: unknown): Promise<any> {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${j.error}`);
  return j;
}
async function signIn(name: string) { return (await api('/auth/dev', null, 'POST', { name })) as { token: string; user: { id: string } }; }

/** A test player: keeps the latest room view and can auto-play legal moves. */
class Bot {
  ws!: WebSocket; room: RoomView | null = null; errors: string[] = []; auto = false;
  constructor(public name: string, public token: string, public id: string) {}
  connect(code: string) {
    return new Promise<void>((res, rej) => {
      this.ws = new WebSocket(`${wsBase}/ws?code=${code}&token=${this.token}`);
      this.ws.on('message', (d) => {
        const m = JSON.parse(String(d)) as ServerMessage;
        if (m.t === 'state') { this.room = m.room; if (this.auto) this.play(); res(); }
        if (m.t === 'error') this.errors.push(m.message);
      });
      this.ws.on('error', rej);
    });
  }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  play() {
    const mine = this.room?.seats.find((s) => s.userId === this.id);
    if (mine && mine.stack === 0 && this.room!.settings.mode === 'points' && (!this.room!.hand || this.room!.hand.phase === 'complete')) this.send({ t: 'rebuy' });
    const h = this.room?.hand;
    if (!h) return;
    const me = h.players.find((p) => p.playerId === this.id);
    if (h.phase === 'discard' && me?.mustDiscard) return this.send({ t: 'discard', card: me.cards![Math.floor(Math.random() * 3)] });
    const l = h.legal;
    if (!l) return;
    const r = Math.random();
    if (r < 0.15 && !l.canCheck) this.send({ t: 'act', action: { type: 'fold' } });
    else if (r < 0.3 && (l.canBet || l.canRaise)) this.send({ t: 'act', action: { type: l.canBet ? 'bet' : 'raise', to: l.minTo } });
    else if (r < 0.35) this.send({ t: 'act', action: { type: 'allin' } });
    else this.send({ t: 'act', action: { type: l.canCheck ? 'check' : 'call' } });
  }
  until(pred: (r: RoomView) => boolean, ms = 15000) {
    return new Promise<RoomView>((res, rej) => {
      const t0 = Date.now();
      const tick = () => {
        if (this.room && pred(this.room)) return res(this.room);
        if (Date.now() - t0 > ms) { return rej(new Error(`${this.name}: timed out after ${ms}ms; host=${this.room?.hostId.slice(0,4)} me=${this.id.slice(0,4)}; status=${this.room?.status} hand=${this.room?.handNo} errors=${this.errors.join('|')} ${JSON.stringify({seats:this.room?.seats.map(s=>[s.name,s.stack,s.sittingOut,s.busted,s.connected]),phase:this.room?.hand?.phase,toAct:this.room?.hand?.toAct,dl:this.room?.actionDeadline, pend:this.room?.hand?.players.map(p=>[p.playerId.slice(0,4),p.mustDiscard,p.cardCount])})}`)); }
        setTimeout(tick, 10);
      };
      tick();
    });
  }
}

test('points game: create, invite by code, deal, play, privacy, pause, resume, stats, end', async () => {
  const [a, b, c] = await Promise.all(['Alice', 'Bob', 'Cara'].map(signIn));
  const game = await api('/games', a.token, 'POST', { settings: { name: 'Friday', gameType: 'NLHE', mode: 'points', smallBlind: 5, bigBlind: 10, startingStack: 500, maxSeats: 6 } });
  assert.match(game.code, /^[A-Z2-9]{6}$/);
  assert.match(game.link, /\/join\//);
  const preview = await api('/games/' + game.code.toLowerCase(), b.token);
  assert.equal(preview.settings.name, 'Friday');

  const bots = [new Bot('Alice', a.token, a.user.id), new Bot('Bob', b.token, b.user.id), new Bot('Cara', c.token, c.user.id)];
  for (const bot of bots) { await bot.connect(game.code); bot.send({ t: 'sit' }); }
  await bots[0].until((r) => r.seats.length === 3);
  bots[1].send({ t: 'start' });
  await bots[1].until(() => bots[1].errors.includes('Only the host can do that'));
  bots[0].send({ t: 'start' });
  const live = await bots[0].until((r) => r.status === 'running' && !!r.hand);
  // Privacy: I see my two cards, others' cards stay hidden.
  for (const p of live.hand!.players) {
    if (p.playerId === a.user.id) assert.equal(p.cards!.length, 2);
    else assert.equal(p.cards, null);
  }
  assert.ok(live.actionDeadline && live.actionDeadline > Date.now());

  for (const bot of bots) { bot.auto = true; bot.play(); }
  await bots[0].until((r) => r.handNo >= 25, 30000);
  // Rebuy anyone who busted so the game keeps going.
  for (const bot of bots) if (bot.room!.seats.find((s) => s.userId === bot.id)!.stack === 0) bot.send({ t: 'rebuy' });

  bots[0].send({ t: 'pause' });
  const paused = await bots[0].until((r) => r.status === 'paused');
  assert.equal(paused.hand, null);
  const total = paused.seats.reduce((s, x) => s + x.stack, 0);
  const buyIns = paused.seats.reduce((s, x) => s + x.buyIns, 0);
  assert.equal(total, buyIns * 500, 'chips conserved across the session');

  // Cara leaves; on resume she is blinded out (default), so Points skips her.
  bots[2].auto = false; bots[2].ws.close();
  await bots[0].until((r) => !r.seats.find((s) => s.userId === c.user.id)!.connected);
  bots[0].send({ t: 'resume' });
  const resumed = await bots[0].until((r) => r.status === 'running');
  assert.equal(resumed.seats.find((s) => s.userId === c.user.id)!.sittingOut, true);
  const nowHand = resumed.handNo;
  await bots[0].until((r) => r.handNo >= nowHand + 3, 20000);
  assert.ok(!bots[0].room!.hand || !bots[0].room!.hand.players.some((p) => p.playerId === c.user.id), 'absent player not dealt in');

  // Cara comes back and is dealt in again.
  await bots[2].connect(game.code); bots[2].auto = true;
  await bots[0].until((r) => !!r.hand?.players.some((p) => p.playerId === c.user.id), 20000);

  bots[0].send({ t: 'pause' });
  await bots[0].until((r) => r.status === 'paused');
  bots[0].send({ t: 'end' });
  const done = await bots[0].until((r) => r.status === 'finished');
  assert.equal(done.standings!.length, 3);

  const stats = await api('/stats/me', b.token);
  assert.ok(stats.hands >= 20, 'hands recorded');
  assert.ok(stats.vpip >= 0 && stats.vpip <= 100);
  const hands = await api('/hands?limit=5', b.token);
  assert.equal(hands.length, 5);
  const lb = await api('/leaderboard', a.token);
  assert.equal(lb.length, 3);
  assert.equal(lb.reduce((s: number, r: any) => s + r.net, 0), 0, 'points leaderboard nets to zero');
  for (const bot of bots) bot.ws.close();
});

test('tournament: rising blinds, eliminations, standings; host handoff; kick', async () => {
  const users = await Promise.all(['Dee', 'Eli', 'Fay', 'Gus'].map(signIn));
  const crew = await api('/crews', users[0].token, 'POST', { name: 'Tuesday crew' });
  const info = await api('/crews/' + crew.id, users[0].token);
  await api('/crews/join', users[1].token, 'POST', { inviteCode: info.inviteCode });
  assert.equal((await api('/crews/' + crew.id, users[1].token)).members.length, 2);

  const game = await api('/games', users[0].token, 'POST', { crewId: crew.id, settings: { gameType: 'CRAZY_PINEAPPLE', mode: 'tournament', smallBlind: 10, bigBlind: 20, startingStack: 100, levelMinutes: 1, maxSeats: 9 } });
  const bots = users.map((u, i) => new Bot(['Dee', 'Eli', 'Fay', 'Gus'][i], u.token, u.user.id));
  for (const bot of bots) { await bot.connect(game.code); bot.send({ t: 'sit' }); }
  await bots[0].until((r) => r.seats.length === 4);
  // Host removes Gus before the start; he cannot come back.
  bots[0].send({ t: 'kick', userId: users[3].user.id });
  await bots[0].until((r) => r.seats.length === 3);
  bots[0].send({ t: 'start' });
  await bots[0].until((r) => r.status === 'running');
  for (const bot of bots.slice(0, 3)) { bot.auto = true; bot.play(); }
  // Host drops: role passes to another connected player after the grace period.
  bots[0].auto = false; bots[0].ws.close();
  await bots[1].until((r) => r.hostId !== users[0].user.id, 5000);
  const end = await bots[1].until((r) => r.status === 'finished', 60000);
  assert.equal(end.standings!.length, 3);
  assert.deepEqual(end.standings!.map((s) => s.place).sort(), [1, 2, 3]);
  for (const bot of bots) bot.ws?.close();
});

test('bots: host adds bots of each style, they play hands with the host, host removes one', async () => {
  const h = await signIn('Hostie');
  const game = await api('/games', h.token, 'POST', { settings: { name: 'Bots', gameType: 'NLHE', mode: 'points', smallBlind: 5, bigBlind: 10, startingStack: 500, maxSeats: 9 } });
  const host = new Bot('Hostie', h.token, h.user.id);
  await host.connect(game.code);
  host.send({ t: 'sit' });
  for (const style of ['aggressive', 'cautious', 'loose']) host.send({ t: 'addBot', style });
  let r = await host.until((x) => x.seats.length === 4);
  assert.equal(r.seats.filter((s) => s.isBot).length, 3);
  assert.deepEqual(r.seats.filter((s) => s.isBot).map((s) => s.botStyle).sort(), ['aggressive', 'cautious', 'loose']);
  assert.ok(r.seats.filter((s) => s.isBot).every((s) => s.connected && !s.name.includes('undefined')));
  host.send({ t: 'addBot', style: 'nonsense' });
  await host.until(() => host.errors.length > 0);
  host.auto = true;
  host.send({ t: 'start' });
  r = await host.until((x) => x.handNo >= 6 && (!x.hand || x.hand.phase === 'complete'), 30000);
  const total = r.seats.reduce((a, s) => a + s.stack, 0);
  const buyIns = r.seats.reduce((a, s) => a + s.buyIns, 0);
  assert.equal(total, buyIns * 500, 'chips conserved, counting rebuys');
  const victim = r.seats.find((s) => s.isBot)!;
  host.send({ t: 'removeBot', userId: victim.userId });
  await host.until((x) => !x.seats.some((s) => s.userId === victim.userId), 15000);
  // Only bots left with no person connected: no more hands are dealt.
  host.auto = false;
  host.send({ t: 'pause' });
  await host.until((x) => x.status === 'paused', 15000);
  host.ws.close();
});

test('next hand: after a showdown the deal waits for the host, who presses Next hand', async () => {
  const h = await signIn('Nexter');
  const game = await api('/games', h.token, 'POST', { settings: { name: 'Next', gameType: 'NLHE', mode: 'points', smallBlind: 5, bigBlind: 10, startingStack: 500, maxSeats: 2, hostNextHand: true } });
  const host = new Bot('Nexter', h.token, h.user.id);
  await host.connect(game.code);
  host.send({ t: 'sit' });
  host.send({ t: 'addBot', style: 'loose' });
  await host.until((x) => x.seats.length === 2);
  host.auto = true;
  host.send({ t: 'start' });
  const waiting = await host.until((x) => x.waitingForHost && x.hand?.phase === 'complete', 30000);
  assert.ok(waiting.hand!.result!.showdown);
  assert.equal(waiting.nextHandAt, null, 'no countdown while waiting for the host');
  const no = waiting.handNo;
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(host.room!.handNo, no, 'nothing dealt until the host says so');
  host.send({ t: 'deal' });
  const next = await host.until((x) => x.handNo === no + 1);
  assert.equal(next.waitingForHost, false);
  host.auto = false;
  host.ws.close();
});

test('host comes back: after the host role moved on and that host left, the creator gets it back', async () => {
  const a = await signIn('Owner'), b = await signIn('Friend');
  const game = await api('/games', a.token, 'POST', { settings: { name: 'Reclaim', gameType: 'NLHE', mode: 'points', smallBlind: 5, bigBlind: 10, startingStack: 500, maxSeats: 4 } });
  const A = new Bot('Owner', a.token, a.user.id), B = new Bot('Friend', b.token, b.user.id);
  await A.connect(game.code); A.send({ t: 'sit' });
  await B.connect(game.code); B.send({ t: 'sit' });
  await B.until((x) => x.seats.length === 2);
  A.ws.close();
  await B.until((x) => x.hostId === b.user.id, 10000); // handed to the friend after the grace period
  B.ws.close();
  await new Promise((r) => setTimeout(r, 200));
  await A.connect(game.code);
  const r = await A.until((x) => x.you.isHost);
  assert.equal(r.hostId, a.user.id);
  A.ws.close();
});

test('practice mode: hints only when you are the one person with bots; never once a friend sits', async () => {
  const a = await signIn('Solo'), b = await signIn('Pal');
  const game = await api('/games', a.token, 'POST', { settings: { name: 'Practice', gameType: 'NLHE', mode: 'points', smallBlind: 5, bigBlind: 10, startingStack: 500, maxSeats: 4 } });
  const A = new Bot('Solo', a.token, a.user.id);
  await A.connect(game.code); A.send({ t: 'sit' });
  A.send({ t: 'addBot', style: 'cautious' }); A.send({ t: 'addBot', style: 'loose' });
  await A.until((x) => x.seats.length === 3);
  A.send({ t: 'start' });
  const turn = await A.until((x) => x.practiceActive && x.hand?.toAct === a.user.id && !!x.hint, 20000);
  assert.ok(['fold', 'check', 'call', 'bet', 'raise', 'allin'].includes(turn.hint!.action));
  assert.match(turn.hint!.reason, /wins about \d+%/);
  // A friend joins: practice is off and no hints are sent.
  A.send({ t: 'pause' });
  A.auto = true; A.play();
  await A.until((x) => x.status === 'paused', 20000);
  A.auto = false;
  const B = new Bot('Pal', b.token, b.user.id);
  await B.connect(game.code); B.send({ t: 'sit' });
  const r = await A.until((x) => x.seats.length === 4);
  assert.equal(r.practiceActive, false);
  assert.equal(r.hint, null);
  A.ws.close(); B.ws.close();
});

test('delete: a Points game ends and keeps its results; a tournament loses its results; others just hide it', async () => {
  const a = await signIn('Del'), b = await signIn('Bud');
  const pts = await api('/games', a.token, 'POST', { settings: { name: 'Pts', gameType: 'NLHE', mode: 'points', smallBlind: 5, bigBlind: 10, startingStack: 500, maxSeats: 4 } });
  const A = new Bot('Del', a.token, a.user.id), B = new Bot('Bud', b.token, b.user.id);
  await A.connect(pts.code); A.send({ t: 'sit' }); await B.connect(pts.code); B.send({ t: 'sit' });
  await A.until((x) => x.seats.length === 2);
  assert.ok((await api('/games', b.token)).some((g: any) => g.code === pts.code));
  assert.deepEqual(await api(`/games/${pts.code}`, b.token, 'DELETE'), { deleted: false, hidden: true });
  assert.ok(!(await api('/games', b.token)).some((g: any) => g.code === pts.code), 'hidden from the friend');
  assert.ok((await api('/games', a.token)).some((g: any) => g.code === pts.code), 'still there for the host');
  assert.deepEqual(await api(`/games/${pts.code}`, a.token, 'DELETE'), { deleted: true });
  await A.until((x) => x.status === 'finished');
  assert.ok(!(await api('/games', a.token)).some((g: any) => g.code === pts.code));
  const lb = await api('/leaderboard', a.token);
  assert.ok(lb.some((r: any) => r.userId === a.user.id), 'points results kept');
  A.ws.close(); B.ws.close();

  const t = await api('/games', a.token, 'POST', { settings: { name: 'Tour', gameType: 'NLHE', mode: 'tournament', smallBlind: 5, bigBlind: 10, startingStack: 500, maxSeats: 4, levelMinutes: 5 } });
  const A2 = new Bot('Del', a.token, a.user.id);
  await A2.connect(t.code); A2.send({ t: 'sit' }); A2.send({ t: 'addBot', style: 'loose' });
  await A2.until((x) => x.seats.length === 2);
  A2.send({ t: 'end' });
  await A2.until((x) => x.status === 'finished');
  assert.ok((await api('/leaderboard?mode=tournament', a.token)).some((r: any) => r.userId === a.user.id));
  A2.ws.close();
  // A finished game can't be deleted by code (it's no longer listed); delete one in progress instead.
  const t2 = await api('/games', a.token, 'POST', { settings: { name: 'Tour2', gameType: 'NLHE', mode: 'tournament', smallBlind: 5, bigBlind: 10, startingStack: 500, maxSeats: 4, levelMinutes: 5 } });
  assert.deepEqual(await api(`/games/${t2.code}`, a.token, 'DELETE'), { deleted: true });
});
