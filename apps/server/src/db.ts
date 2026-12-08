/** SQLite storage (Node's built-in node:sqlite, no native modules to compile). */
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { HandHistory, PlayerStats, PlayerStatsSummary } from '@pokerpal/engine';
import { config } from './config';

export const db = new DatabaseSync(config.dbPath);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_sub TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar_url TEXT,
  email TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(provider, provider_sub)
);
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  host_id TEXT NOT NULL,
  crew_id TEXT,
  status TEXT NOT NULL,
  settings TEXT NOT NULL,
  state TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS game_players (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (game_id, user_id)
);
CREATE TABLE IF NOT EXISTS game_hidden (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (game_id, user_id)
);
CREATE TABLE IF NOT EXISTS hands (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  hand_no INTEGER NOT NULL,
  history TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS hands_game ON hands(game_id, hand_no);
CREATE TABLE IF NOT EXISTS hand_players (
  hand_id TEXT NOT NULL REFERENCES hands(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  vpip INTEGER, pfr INTEGER, folded INTEGER, saw_flop INTEGER, showdown INTEGER, won_showdown INTEGER, won INTEGER,
  net INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (hand_id, user_id)
);
CREATE INDEX IF NOT EXISTS hand_players_user ON hand_players(user_id, created_at);
CREATE TABLE IF NOT EXISTS game_results (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  crew_id TEXT,
  mode TEXT NOT NULL,
  net INTEGER NOT NULL,
  place INTEGER,
  finished_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, user_id)
);
CREATE TABLE IF NOT EXISTS crews (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invite_code TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS crew_members (
  crew_id TEXT NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (crew_id, user_id)
);
CREATE TABLE IF NOT EXISTS blocks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, blocked_id)
);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  reported_id TEXT NOT NULL,
  game_id TEXT,
  reason TEXT NOT NULL,
  details TEXT,
  created_at INTEGER NOT NULL
);
`);

export interface User { id: string; name: string; avatar_url: string | null }

export function upsertUser(provider: string, sub: string, name: string | null, email: string | null): User {
  const existing = db.prepare('SELECT id, name, avatar_url FROM users WHERE provider = ? AND provider_sub = ?').get(provider, sub) as User | undefined;
  if (existing) return existing;
  const id = randomUUID();
  const display = (name?.trim() || email?.split('@')[0] || 'Player').slice(0, 24);
  db.prepare('INSERT INTO users (id, provider, provider_sub, name, email, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, provider, sub, display, email, Date.now());
  return { id, name: display, avatar_url: null };
}

export const getUser = (id: string) => db.prepare('SELECT id, name, avatar_url FROM users WHERE id = ?').get(id) as User | undefined;

export function renameUser(id: string, name: string) {
  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id);
}

/** Account deletion (App Store guideline 5.1.1(v)): removes the user and everything tied to them. */
export function deleteUser(id: string) {
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  db.prepare('DELETE FROM reports WHERE reporter_id = ?').run(id);
}

export function saveGame(g: { id: string; code: string; hostId: string; crewId: string | null; status: string; settings: unknown; state: unknown; playerIds: string[] }) {
  const now = Date.now();
  db.prepare(`INSERT INTO games (id, code, host_id, crew_id, status, settings, state, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET host_id = excluded.host_id, status = excluded.status, settings = excluded.settings,
      state = excluded.state, updated_at = excluded.updated_at`)
    .run(g.id, g.code, g.hostId, g.crewId, g.status, JSON.stringify(g.settings), JSON.stringify(g.state), now, now);
  const ins = db.prepare('INSERT OR IGNORE INTO game_players (game_id, user_id) VALUES (?, ?)');
  for (const uid of g.playerIds) if (getUser(uid)) ins.run(g.id, uid);
}

export interface GameRow { id: string; code: string; host_id: string; crew_id: string | null; status: string; settings: string; state: string; updated_at: number }

export const loadGameByCode = (code: string) => db.prepare('SELECT * FROM games WHERE code = ?').get(code) as GameRow | undefined;
export const codeInUse = (code: string) => !!db.prepare("SELECT 1 FROM games WHERE code = ? AND status != 'finished'").get(code);
export const releaseCode = (id: string) => db.prepare("UPDATE games SET code = code || '-' || substr(id, 1, 8) WHERE id = ?").run(id);

export function gamesForUser(userId: string) {
  return db.prepare(`SELECT g.id, g.code, g.status, g.settings, g.updated_at, g.host_id, g.crew_id FROM games g
    JOIN game_players gp ON gp.game_id = g.id WHERE gp.user_id = ? AND g.status != 'finished'
      AND NOT EXISTS (SELECT 1 FROM game_hidden x WHERE x.game_id = g.id AND x.user_id = gp.user_id)
    ORDER BY g.updated_at DESC LIMIT 30`).all(userId) as unknown as Omit<GameRow, 'state'>[];
}

export function recordHand(gameId: string, crewId: string | null, h: HandHistory) {
  const id = randomUUID(), now = Date.now();
  db.prepare('INSERT INTO hands (id, game_id, hand_no, history, created_at) VALUES (?, ?, ?, ?, ?)').run(id, gameId, h.handNo, JSON.stringify(h), now);
  const ins = db.prepare(`INSERT INTO hand_players (hand_id, user_id, game_id, vpip, pfr, folded, saw_flop, showdown, won_showdown, won, net, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const r = h.result!;
  for (const p of h.players) {
    if (!getUser(p.playerId)) continue;
    const s: PlayerStats = r.stats[p.playerId];
    ins.run(id, p.playerId, gameId, +s.vpip, +s.pfr, +s.folded, +s.sawFlop, +s.showdown, +s.wonShowdown, +s.won, r.net[p.playerId], now);
  }
  return id;
}

export function recordResults(gameId: string, crewId: string | null, mode: string, rows: { userId: string; net: number; place: number | null }[]) {
  const ins = db.prepare(`INSERT INTO game_results (game_id, user_id, crew_id, mode, net, place, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(game_id, user_id) DO UPDATE SET net = excluded.net, place = excluded.place, finished_at = excluded.finished_at`);
  for (const r of rows) if (getUser(r.userId)) ins.run(gameId, r.userId, crewId, mode, r.net, r.place, Date.now());
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export function statsFor(userId: string): PlayerStatsSummary {
  const s = db.prepare(`SELECT COUNT(*) hands, SUM(vpip) vpip, SUM(pfr) pfr, SUM(folded) folded, SUM(saw_flop) saw_flop,
    SUM(showdown) showdown, SUM(won_showdown) won_showdown, SUM(won) won FROM hand_players WHERE user_id = ?`).get(userId) as Record<string, number>;
  const g = db.prepare('SELECT COUNT(*) games, COALESCE(SUM(net), 0) net FROM game_results WHERE user_id = ? AND mode = ?').get(userId, 'points') as Record<string, number>;
  const allGames = db.prepare('SELECT COUNT(DISTINCT game_id) n FROM hand_players WHERE user_id = ?').get(userId) as { n: number };
  const hands = s.hands ?? 0;
  return {
    hands, vpip: pct(s.vpip, hands), pfr: pct(s.pfr, hands), fold: pct(s.folded, hands), sawFlop: pct(s.saw_flop, hands),
    showdown: pct(s.showdown, hands), showdownWon: pct(s.won_showdown, s.showdown), won: s.won ?? 0,
    netPoints: g.net, games: allGames.n,
  };
}

/** Points leaderboard across every finished Points game of a crew (or of games the user played in). */
export function leaderboard(opts: { crewId?: string; userId?: string }) {
  if (opts.crewId) {
    return db.prepare(`SELECT u.id userId, u.name, SUM(r.net) net, COUNT(*) games FROM game_results r JOIN users u ON u.id = r.user_id
      WHERE r.crew_id = ? AND r.mode = 'points' GROUP BY u.id ORDER BY net DESC`).all(opts.crewId);
  }
  return db.prepare(`SELECT u.id userId, u.name, SUM(r.net) net, COUNT(*) games FROM game_results r JOIN users u ON u.id = r.user_id
    WHERE r.mode = 'points' AND r.game_id IN (SELECT game_id FROM game_results WHERE user_id = ?) GROUP BY u.id ORDER BY net DESC LIMIT 50`).all(opts.userId!);
}

export function handsForUser(userId: string, gameId: string | null, limit = 50) {
  const rows = db.prepare(`SELECT h.id, h.game_id, h.hand_no, h.history, h.created_at, hp.net FROM hand_players hp JOIN hands h ON h.id = hp.hand_id
    WHERE hp.user_id = ? ${gameId ? 'AND h.game_id = ?' : ''} ORDER BY h.created_at DESC LIMIT ?`)
    .all(...(gameId ? [userId, gameId, limit] : [userId, limit])) as { id: string; game_id: string; hand_no: number; history: string; created_at: number; net: number }[];
  return rows.map((r) => ({ id: r.id, gameId: r.game_id, handNo: r.hand_no, createdAt: r.created_at, net: r.net, history: redactHistory(JSON.parse(r.history), userId) }));
}

/** Takes a game off one player's home list (the game itself is untouched). */
export const hideGame = (gameId: string, userId: string) => db.prepare('INSERT OR IGNORE INTO game_hidden (game_id, user_id) VALUES (?, ?)').run(gameId, userId);
/** Deleting a tournament wipes its results from the Tournament leaderboard. */
export const deleteResults = (gameId: string) => db.prepare('DELETE FROM game_results WHERE game_id = ?').run(gameId);

/** One player's stats for a single game (the "This game" tab). */
export function gameStatsFor(userId: string, gameId: string): PlayerStatsSummary {
  const s = db.prepare(`SELECT COUNT(*) hands, SUM(vpip) vpip, SUM(pfr) pfr, SUM(folded) folded, SUM(saw_flop) saw_flop,
    SUM(showdown) showdown, SUM(won_showdown) won_showdown, SUM(won) won, COALESCE(SUM(net), 0) net FROM hand_players WHERE user_id = ? AND game_id = ?`).get(userId, gameId) as Record<string, number>;
  const hands = s.hands ?? 0;
  return {
    hands, vpip: pct(s.vpip, hands), pfr: pct(s.pfr, hands), fold: pct(s.folded, hands), sawFlop: pct(s.saw_flop, hands),
    showdown: pct(s.showdown, hands), showdownWon: pct(s.won_showdown, s.showdown), won: s.won ?? 0, netPoints: s.net, games: 1,
  };
}

/** Tournament leaderboard: games, wins, top-3 finishes and average place. */
export function tournamentBoard(opts: { crewId?: string; userId?: string }) {
  const where = opts.crewId ? 'r.crew_id = ?' : 'r.game_id IN (SELECT game_id FROM game_results WHERE user_id = ?)';
  return db.prepare(`SELECT u.id userId, u.name, COUNT(*) games, SUM(r.place = 1) wins, SUM(r.place <= 3) top3, ROUND(AVG(r.place), 1) avgPlace
    FROM game_results r JOIN users u ON u.id = r.user_id WHERE r.mode = 'tournament' AND r.place IS NOT NULL AND ${where}
    GROUP BY u.id ORDER BY wins DESC, avgPlace ASC LIMIT 50`).all(opts.crewId ?? opts.userId!);
}

export const isGamePlayer = (gameId: string, userId: string) => !!db.prepare('SELECT 1 FROM game_players WHERE game_id = ? AND user_id = ?').get(gameId, userId);

/** Every hand of one game, oldest first, as the given player may see it (for review and export). */
export function handsForGame(gameId: string, viewerId: string) {
  const rows = db.prepare('SELECT id, hand_no, history, created_at FROM hands WHERE game_id = ? ORDER BY hand_no').all(gameId) as { id: string; hand_no: number; history: string; created_at: number }[];
  return rows.map((r) => ({ id: r.id, handNo: r.hand_no, createdAt: r.created_at, history: redactHistory(JSON.parse(r.history), viewerId) }));
}

/** A player sees their own cards and cards shown at showdown, never other players' mucked cards. */
function redactHistory(h: HandHistory, userId: string) {
  const shown = h.result?.shown ?? {};
  return { ...h, players: h.players.map((p) => (p.playerId === userId ? p : { ...p, hole: shown[p.playerId] ?? [], kept: shown[p.playerId] ?? [] })) };
}

// Crews: saved groups of regulars.
export function createCrew(ownerId: string, name: string, inviteCode: string) {
  const id = randomUUID();
  db.prepare('INSERT INTO crews (id, name, owner_id, invite_code, created_at) VALUES (?, ?, ?, ?, ?)').run(id, name, ownerId, inviteCode, Date.now());
  db.prepare('INSERT INTO crew_members (crew_id, user_id) VALUES (?, ?)').run(id, ownerId);
  return id;
}
export const crewsFor = (userId: string) => db.prepare(`SELECT c.id, c.name, c.owner_id ownerId, c.invite_code inviteCode,
  (SELECT COUNT(*) FROM crew_members m2 WHERE m2.crew_id = c.id) members
  FROM crews c JOIN crew_members m ON m.crew_id = c.id WHERE m.user_id = ? ORDER BY c.name`).all(userId);
export const crewMembers = (crewId: string) => db.prepare('SELECT u.id userId, u.name FROM crew_members m JOIN users u ON u.id = m.user_id WHERE m.crew_id = ?').all(crewId);
export const isCrewMember = (crewId: string, userId: string) => !!db.prepare('SELECT 1 FROM crew_members WHERE crew_id = ? AND user_id = ?').get(crewId, userId);
export const crewByInvite = (code: string) => db.prepare('SELECT id, name FROM crews WHERE invite_code = ?').get(code) as { id: string; name: string } | undefined;
export const joinCrew = (crewId: string, userId: string) => db.prepare('INSERT OR IGNORE INTO crew_members (crew_id, user_id) VALUES (?, ?)').run(crewId, userId);
export const leaveCrew = (crewId: string, userId: string) => db.prepare('DELETE FROM crew_members WHERE crew_id = ? AND user_id = ?').run(crewId, userId);

// Safety: block and report (App Store guideline 1.2).
export const block = (userId: string, blockedId: string) => db.prepare('INSERT OR IGNORE INTO blocks (user_id, blocked_id, created_at) VALUES (?, ?, ?)').run(userId, blockedId, Date.now());
export const unblock = (userId: string, blockedId: string) => db.prepare('DELETE FROM blocks WHERE user_id = ? AND blocked_id = ?').run(userId, blockedId);
export const blockedBy = (userId: string) => (db.prepare('SELECT blocked_id FROM blocks WHERE user_id = ?').all(userId) as { blocked_id: string }[]).map((r) => r.blocked_id);
export const blockList = (userId: string) => db.prepare('SELECT u.id userId, u.name FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.user_id = ?').all(userId);
export function report(reporterId: string, reportedId: string, gameId: string | null, reason: string, details: string | null) {
  db.prepare('INSERT INTO reports (id, reporter_id, reported_id, game_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), reporterId, reportedId, gameId, reason, details, Date.now());
}
