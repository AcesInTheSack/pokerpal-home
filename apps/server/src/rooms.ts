import { randomInt, randomUUID } from 'node:crypto';
import { DEFAULT_SETTINGS, type RoomSettings } from '@pokerpal/engine';
import * as db from './db';
import { config } from './config';
import { Room, validateSettings, type PersistedState, type RoomHooks } from './room';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
export const makeCode = (len = 6) => Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

const rooms = new Map<string, Room>();

const hooks: RoomHooks = {
  persist(room) {
    db.saveGame({
      id: room.id, code: room.code, hostId: room.hostId, crewId: room.crewId, status: room.status,
      settings: room.settings, state: room.snapshot(), playerIds: room.playerIds(),
    });
  },
  isPlayer(room, userId) { return db.isGamePlayer(room.id, userId); },
  handDone(room, history) {
    db.recordHand(room.id, room.crewId, history);
  },
  finished(room, results) {
    db.recordResults(room.id, room.crewId, room.settings.mode, results);
    db.releaseCode(room.id);
  },
  isBlockedByHost(hostId, userId) {
    return db.blockedBy(hostId).includes(userId);
  },
};

export function createRoom(hostId: string, settings: Partial<RoomSettings>, crewId: string | null) {
  const s = validateSettings({ ...DEFAULT_SETTINGS, hostNextHand: config.hostNextHand, ...settings });
  let code = makeCode();
  while (rooms.has(code) || db.codeInUse(code)) code = makeCode();
  const room = new Room({ id: randomUUID(), code, hostId, crewId, settings: s, status: 'lobby' }, hooks);
  rooms.set(code, room);
  hooks.persist(room);
  return room;
}

export function getRoom(code: string): Room | null {
  const c = code.toUpperCase();
  const live = rooms.get(c);
  if (live) return live;
  const row = db.loadGameByCode(c);
  if (!row || row.status === 'finished') return null;
  const room = new Room({
    id: row.id, code: row.code, hostId: row.host_id, crewId: row.crew_id, settings: JSON.parse(row.settings),
    status: row.status as Room['status'], state: JSON.parse(row.state) as PersistedState,
  }, hooks);
  rooms.set(c, room);
  if (row.status === 'running') hooks.persist(room); // it comes back paused
  return room;
}

/** New nickname: update every open table the player is at. */
export function renameEverywhere(userId: string, name: string) {
  for (const room of rooms.values()) room.rename(userId, name);
}

/** Host: delete the game (Points results stay, tournament results go). Anyone else: take it off their list. */
export function deleteGame(code: string, userId: string) {
  const c = code.toUpperCase();
  const row = db.loadGameByCode(c);
  if (!row) return null;
  const room = getRoom(c);
  if (room && room.hostId === userId) {
    room.deleteGame();
    rooms.delete(c);
    if (room.settings.mode === 'tournament') db.deleteResults(row.id);
    return { deleted: true };
  }
  db.hideGame(row.id, userId);
  return { deleted: false, hidden: true };
}

/** Drops idle rooms from memory (they stay saved and reload when someone opens the code). */
export function sweep() {
  for (const [code, room] of rooms) {
    if (room.connectionCount() > 0 || (room.idleSince && Date.now() - room.idleSince < 15 * 60_000)) continue;
    if (room.status === 'running' && room.hand && !room.hand.isComplete) continue;
    if (room.status === 'running') hooks.persist(room);
    room.dispose();
    rooms.delete(code);
  }
}

export const liveRoomCount = () => rooms.size;
