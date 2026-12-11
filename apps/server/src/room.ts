/**
 * A private table: seats, the hand in progress, timers, host controls, pause/resume and modes.
 * The server is the only dealer: it shuffles with crypto.randomInt and sends each phone only
 * what that player may see.
 */
import { randomInt } from 'node:crypto';
import {
  BOT_STYLES, Hand, advise, blindSchedule, botAction, botName, fullDeck, shuffle,
  type BotStyle, type Card, type Hint, type HandView, type ClientMessage, type HandHistory, type RoomSettings, type RoomStatus, type RoomView, type SeatView, type LastHandView,
} from '@pokerpal/engine';
import { config } from './config';

export interface SeatState {
  seat: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  stack: number;
  buyIns: number;
  /** Set for computer players the host added: their playing style. */
  bot?: BotStyle;
  sittingOut: boolean;
  /** Why they are sitting out: 'self' stays until they sit back in; the others clear when they reconnect. */
  sitOutReason: 'self' | 'timeout' | 'absent' | null;
  frozen: boolean;
  busted: boolean;
  finishPlace: number | null;
  timeouts: number;
  /** Leaves (or is removed) when the current hand ends. */
  leaving: boolean;
}

export interface PersistedState {
  seats: SeatState[];
  handNo: number;
  buttonSeat: number;
  level: number;
  levelMsLeft: number | null;
  seatsArranged: boolean;
  /** Chips players took with them when they left a Points game (userId -> net). */
  departed: Record<string, { name: string; net: number }>;
  standings: { userId: string; name: string; place: number }[] | null;
  kicked: string[];
  /** Who created the game. They get the host role back whenever the current host is away. */
  ownerId?: string;
}

export interface RoomHooks {
  persist(room: Room): void;
  handDone(room: Room, history: HandHistory): void;
  finished(room: Room, results: { userId: string; net: number; place: number | null }[]): void;
  isBlockedByHost(hostId: string, userId: string): boolean;
  /** Has this person ever played in this game (sat at the table)? */
  isPlayer?(room: Room, userId: string): boolean;
}

export interface Conn {
  userId: string;
  send(msg: unknown): void;
  close(): void;
}

export class Room {
  id: string;
  code: string;
  hostId: string;
  private ownerId: string;
  crewId: string | null;
  settings: RoomSettings;
  status: RoomStatus;
  seats: SeatState[] = [];
  hand: Hand | null = null;
  handNo = 0;
  buttonSeat = -1;
  pausePending = false;
  seatsArranged = false;
  departed: PersistedState['departed'] = {};
  standings: PersistedState['standings'] = null;
  kicked = new Set<string>();
  /** When the last phone left, for sweeping idle rooms out of memory. */
  idleSince: number | null = Date.now();
  private conns = new Map<string, Set<Conn>>();
  private names = new Map<string, string>();
  private level = 0;
  private levelEndsAt: number | null = null;
  private levelMsLeft: number | null = null;
  private actionDeadline: number | null = null;
  private discardDeadline: number | null = null;
  private nextHandAt: number | null = null;
  private heldBy: string | null = null;
  private waitingForHost = false;
  /** Each player's cards in the last hand (each player is only ever sent their own). */
  private lastHoles: Record<string, Card[]> = {};
  private hintCache: { key: string; hint: Hint | null } | null = null;
  private lastHand: LastHandView | null = null;
  private holdUntilMax = 0;
  private turnTimer: NodeJS.Timeout | null = null;
  private dealTimer: NodeJS.Timeout | null = null;
  private hostTimer: NodeJS.Timeout | null = null;
  private schedule;

  constructor(
    init: { id: string; code: string; hostId: string; crewId: string | null; settings: RoomSettings; status: RoomStatus; state?: PersistedState },
    private hooks: RoomHooks,
  ) {
    this.id = init.id;
    this.code = init.code;
    this.hostId = init.hostId;
    this.ownerId = init.state?.ownerId ?? init.hostId;
    this.crewId = init.crewId;
    this.settings = init.settings;
    this.status = init.status;
    this.schedule = blindSchedule(this.settings.smallBlind, this.settings.bigBlind);
    const s = init.state;
    if (s) {
      this.seats = s.seats.map((x) => ({ ...x, leaving: false }));
      this.handNo = s.handNo;
      this.buttonSeat = s.buttonSeat;
      this.level = s.level;
      this.levelMsLeft = s.levelMsLeft;
      this.seatsArranged = s.seatsArranged;
      this.departed = s.departed ?? {};
      this.standings = s.standings;
      this.kicked = new Set(s.kicked ?? []);
      // A game that was live when the server stopped comes back paused; the unfinished hand is void.
      if (this.status === 'running') this.status = 'paused';
    }
  }

  // ---------- persistence ----------

  snapshot(): PersistedState {
    return {
      seats: this.seats.map((s) => ({ ...s })),
      handNo: this.handNo,
      buttonSeat: this.buttonSeat,
      level: this.level,
      levelMsLeft: this.levelEndsAt ? Math.max(0, this.levelEndsAt - Date.now()) : this.levelMsLeft,
      seatsArranged: this.seatsArranged,
      departed: this.departed,
      standings: this.standings,
      kicked: [...this.kicked],
      ownerId: this.ownerId,
    };
  }

  /** Stacks are saved between hands only, so a crash mid-hand voids that hand rather than corrupting stacks. */
  private persist() {
    if (this.hand && !this.hand.isComplete) return;
    this.hooks.persist(this);
  }

  playerIds() {
    return [...new Set([...this.seats.map((s) => s.userId), ...this.conns.keys()])];
  }

  // ---------- connections ----------

  isConnected(userId: string) { return (this.conns.get(userId)?.size ?? 0) > 0; }
  seatOf(userId: string) { return this.seats.find((s) => s.userId === userId) ?? null; }
  hasMember(userId: string) { return !!this.seatOf(userId) || this.isConnected(userId); }

  connect(conn: Conn, user: { id: string; name: string; avatar_url: string | null }) {
    if (this.kicked.has(user.id)) { conn.send({ t: 'kicked' }); conn.close(); return; }
    if (this.hooks.isBlockedByHost(this.hostId, user.id) && !this.seatOf(user.id)) {
      conn.send({ t: 'error', message: 'This game is private.' }); conn.close(); return;
    }
    let set = this.conns.get(user.id);
    if (!set) this.conns.set(user.id, (set = new Set()));
    set.add(conn);
    this.idleSince = null;
    this.names.set(user.id, user.name);
    const seat = this.seatOf(user.id);
    if (seat) {
      seat.name = user.name;
      if (seat.frozen) seat.frozen = false;
      if (seat.sittingOut && seat.sitOutReason !== 'self') { seat.sittingOut = false; seat.sitOutReason = null; seat.timeouts = 0; }
    }
    if (user.id === this.hostId && this.hostTimer) { clearTimeout(this.hostTimer); this.hostTimer = null; }
    // Nobody is hosting (the host is away and no handoff is pending, say a saved game reopened later):
    // the game's creator, or anyone who played in it, takes the host role so the game can resume or end.
    if (user.id !== this.hostId && !this.isConnected(this.hostId)
      && (user.id === this.ownerId || (!this.hostTimer && (!!seat || !!this.hooks.isPlayer?.(this, user.id))))) {
      if (this.hostTimer) { clearTimeout(this.hostTimer); this.hostTimer = null; }
      this.hostId = user.id;
      this.hooks.persist(this);
    }
    this.broadcast();
    if (this.status === 'running' && !this.hand && this.settings.autoDeal) this.scheduleDeal();
  }

  disconnect(conn: Conn) {
    const set = this.conns.get(conn.userId);
    set?.delete(conn);
    if (set && set.size === 0) {
      this.conns.delete(conn.userId);
      if (this.conns.size === 0) this.idleSince = Date.now();
      if (conn.userId === this.hostId) {
        // Nobody is left to press Next hand: fall back to the showdown timer.
        if (this.waitingForHost) { this.waitingForHost = false; this.scheduleDeal(config.showdownMs); }
        this.hostTimer = setTimeout(() => this.passHost(), config.hostGraceSeconds * 1000);
      }
    }
    this.broadcast();
  }

  connectionCount() { return [...this.conns.values()].reduce((n, s) => n + s.size, 0); }

  /** Host role moves to the next connected seated player (clockwise), or any connected watcher. */
  private passHost() {
    this.hostTimer = null;
    if (this.isConnected(this.hostId)) return;
    const from = this.seatOf(this.hostId)?.seat ?? -1;
    const seated = this.seats.slice().sort((a, b) => a.seat - b.seat);
    const order = [...seated.filter((s) => s.seat > from), ...seated.filter((s) => s.seat <= from)];
    const next = order.find((s) => s.userId !== this.hostId && this.isConnected(s.userId))?.userId
      ?? [...this.conns.keys()].find((id) => id !== this.hostId);
    if (next) {
      this.hostId = next;
      this.hooks.persist(this);
      this.broadcast();
    }
  }

  // ---------- views ----------

  private blindsNow() {
    if (this.settings.mode !== 'tournament') return { smallBlind: this.settings.smallBlind, bigBlind: this.settings.bigBlind, level: 1 };
    this.rollLevel();
    const l = this.schedule[Math.min(this.level, this.schedule.length - 1)];
    return { smallBlind: l.smallBlind, bigBlind: l.bigBlind, level: l.level };
  }

  /** Moves the tournament clock forward through any levels that have ended. */
  private rollLevel() {
    const ms = this.settings.levelMinutes * 60_000;
    while (this.levelEndsAt && Date.now() >= this.levelEndsAt && this.level < this.schedule.length - 1) {
      this.level++;
      this.levelEndsAt += ms;
    }
  }

  view(userId: string): RoomView {
    const b = this.blindsNow();
    const tourney = this.settings.mode === 'tournament';
    const msLeft = tourney ? (this.levelEndsAt ? Math.max(0, this.levelEndsAt - Date.now()) : this.levelMsLeft ?? this.settings.levelMinutes * 60_000) : null;
    const next = tourney ? this.schedule[this.level + 1] ?? null : null;
    const handView = this.hand ? this.hand.view(this.seatOf(userId) ? userId : null) : null;
    const seats: SeatView[] = this.seats.map((s) => {
      const hp = handView?.players.find((p) => p.playerId === s.userId);
      return {
        seat: s.seat, userId: s.userId, name: s.name, avatarUrl: s.avatarUrl,
        stack: hp && !this.hand!.isComplete ? hp.stack : s.stack, // after the hand, rebuys show at once
        connected: !!s.bot || this.isConnected(s.userId), isBot: !!s.bot, botStyle: s.bot ?? null, sittingOut: s.sittingOut, frozen: s.frozen, busted: s.busted,
        buyIns: s.buyIns, finishPlace: s.finishPlace,
      };
    });
    return {
      id: this.id, code: this.code, hostId: this.hostId, settings: this.settings, status: this.status, pausePending: this.pausePending,
      seats,
      watchers: [...this.conns.keys()].filter((id) => !this.seatOf(id)).map((id) => ({ userId: id, name: this.names.get(id) ?? 'Player' })),
      hand: handView, handNo: this.handNo,
      actionDeadline: this.actionDeadline, discardDeadline: this.discardDeadline, nextHandAt: this.nextHandAt, heldBy: this.heldBy, waitingForHost: this.waitingForHost,
      lastHand: this.lastHand && { ...this.lastHand, mine: this.lastHoles[userId] ?? null },
      practiceActive: this.practiceActive(), hint: this.hintFor(userId, handView),
      blinds: { ...b, msLeftInLevel: msLeft, next },
      standings: this.standings,
      you: { userId, seat: this.seatOf(userId)?.seat ?? null, isHost: userId === this.hostId },
      crewId: this.crewId,
    };
  }

  broadcast() {
    for (const [uid, set] of this.conns) {
      const msg = { t: 'state', room: this.view(uid) };
      for (const c of set) c.send(msg);
    }
  }

  private error(userId: string, message: string) {
    for (const c of this.conns.get(userId) ?? []) c.send({ t: 'error', message });
  }

  // ---------- messages ----------

  handle(userId: string, msg: ClientMessage) {
    try {
      this.dispatch(userId, msg);
    } catch (e) {
      this.error(userId, (e as Error).message);
    }
  }

  private requireHost(userId: string) { if (userId !== this.hostId) throw new Error('Only the host can do that'); }
  private handLive() { return !!this.hand && !this.hand.isComplete; }

  private dispatch(userId: string, msg: ClientMessage) {
    switch (msg.t) {
      case 'ping': for (const c of this.conns.get(userId) ?? []) c.send({ t: 'pong' }); return;
      case 'sit': return this.sit(userId, msg.seat);
      case 'stand': return this.stand(userId);
      case 'start': this.requireHost(userId); return this.start();
      case 'deal':
        this.requireHost(userId);
        if (this.status !== 'running') throw new Error('Game is not running');
        if (this.handLive()) throw new Error('A hand is in progress');
        return this.dealHand();
      case 'act': {
        if (!this.hand) throw new Error('No hand in progress');
        this.hand.act(userId, msg.action);
        const s = this.seatOf(userId);
        if (s) s.timeouts = 0;
        return this.afterChange();
      }
      case 'discard': {
        if (!this.hand) throw new Error('No hand in progress');
        this.hand.discard(userId, msg.card);
        return this.afterChange();
      }
      case 'pause': this.requireHost(userId); return this.pause();
      case 'resume': this.requireHost(userId); return this.resume();
      case 'end': this.requireHost(userId); return this.finish();
      case 'rebuy': return this.rebuy(userId);
      case 'sitOut': {
        const s = this.seatOf(userId);
        if (!s) throw new Error('You are not seated');
        s.sittingOut = true; s.sitOutReason = 'self';
        this.broadcast();
        if (this.hand?.legalActions(userId)) this.autoAct(userId);
        return;
      }
      case 'sitIn': {
        const s = this.seatOf(userId);
        if (!s) throw new Error('You are not seated');
        s.sittingOut = false; s.sitOutReason = null; s.timeouts = 0;
        this.broadcast();
        if (this.status === 'running' && !this.handLive() && this.settings.autoDeal) this.scheduleDeal();
        return;
      }
      case 'kick': this.requireHost(userId); return this.kick(msg.userId);
      case 'moveSeat': this.requireHost(userId); return this.moveSeat(msg.userId, msg.seat);
      case 'shuffleSeats':
        this.requireHost(userId);
        if (this.handLive() || this.status === 'running') throw new Error('Seats can be drawn before the game or while paused');
        this.drawSeats();
        this.seatsArranged = true;
        this.persist(); this.broadcast();
        return;
      case 'settings': this.requireHost(userId); return this.updateSettings(msg.settings);
      case 'addBot': this.requireHost(userId); return this.addBot(msg.style, msg.seat);
      case 'hold': return this.hold(userId);
      case 'show': {
        // A beaten player turns their cards up after the showdown (they muck unless they do).
        const h = this.hand;
        if (!h || !h.isComplete) throw new Error('Nothing to show');
        h.show(userId);
        const p = this.lastHand?.players.find((x) => x.playerId === userId);
        if (p && h.result) { p.shown = h.result.shown[userId] ?? null; p.handName = h.result.handNames[userId] ?? null; }
        this.broadcast();
        return;
      }
      case 'removeBot': this.requireHost(userId); return this.removeBot(msg.userId);
    }
  }

  private sit(userId: string, seat?: number) {
    if (this.seatOf(userId)) throw new Error('You already have a seat');
    if (this.status === 'finished') throw new Error('This game is over');
    if (this.settings.mode === 'tournament' && this.status !== 'lobby') throw new Error('The tournament has started; you can watch');
    if (this.seats.length >= this.settings.maxSeats) throw new Error('The table is full');
    const taken = new Set(this.seats.map((s) => s.seat));
    let at = seat;
    if (at === undefined || taken.has(at) || at < 0 || at >= this.settings.maxSeats) {
      const free = Array.from({ length: this.settings.maxSeats }, (_, i) => i).filter((i) => !taken.has(i));
      at = free[0];
    }
    this.seats.push({
      seat: at, userId, name: this.names.get(userId) ?? 'Player', avatarUrl: null, stack: this.settings.startingStack, buyIns: 1,
      sittingOut: false, sitOutReason: null, frozen: false, busted: false, finishPlace: null, timeouts: 0, leaving: false,
    });
    this.persist();
    this.broadcast();
    if (this.status === 'running' && !this.handLive() && this.settings.autoDeal) this.scheduleDeal();
  }

  private stand(userId: string) {
    const s = this.seatOf(userId);
    if (!s) return;
    if (this.settings.mode === 'tournament' && this.status !== 'lobby' && !s.busted) {
      throw new Error('Use Sit Out to step away; leaving a tournament forfeits your stack');
    }
    if (this.inHand(userId)) {
      s.leaving = true;
      if (this.hand!.legalActions(userId)) this.autoAct(userId);
      this.broadcast();
      return;
    }
    this.removeSeat(s);
    this.persist();
    this.broadcast();
    if (userId === this.hostId) this.passHostNow();
  }

  // ---------- bots ----------

  private addBot(style: BotStyle, seat?: number) {
    if (!(style in BOT_STYLES)) throw new Error('Unknown bot style');
    if (this.status === 'finished') throw new Error('This game is over');
    if (this.settings.mode === 'tournament' && this.status !== 'lobby') throw new Error('Bots can join a tournament only before it starts');
    if (this.seats.length >= this.settings.maxSeats) throw new Error('The table is full');
    const taken = new Set(this.seats.map((s) => s.seat));
    const at = seat !== undefined && !taken.has(seat) && seat >= 0 && seat < this.settings.maxSeats
      ? seat : Array.from({ length: this.settings.maxSeats }, (_, i) => i).find((i) => !taken.has(i))!;
    let n = 1;
    while (this.seats.some((s) => s.userId === `bot:${n}`) || this.departed[`bot:${n}`]) n++;
    this.seats.push({
      seat: at, userId: `bot:${n}`, name: botName(this.seats.map((s) => s.name), style), avatarUrl: null,
      stack: this.settings.startingStack, buyIns: 1, bot: style,
      sittingOut: false, sitOutReason: null, frozen: false, busted: false, finishPlace: null, timeouts: 0, leaving: false,
    });
    this.persist();
    this.broadcast();
    if (this.status === 'running' && !this.handLive() && this.settings.autoDeal) this.scheduleDeal();
  }

  private removeBot(botId: string) {
    const s = this.seatOf(botId);
    if (!s?.bot) throw new Error('That seat is not a bot');
    if (this.inHand(botId)) {
      s.leaving = true;
      this.broadcast();
      return; // it folds on its turn and leaves when the hand ends
    }
    this.removeSeat(s);
    this.persist();
    this.broadcast();
  }

  /** Bots think for a moment, then act. */
  private botAct(botId: string): void {
    const h = this.hand;
    const legal = h?.legalActions(botId);
    if (!h || !legal) return;
    const s = this.seatOf(botId);
    try {
      h.act(botId, s && !s.leaving ? botAction(h.view(botId), legal, s.bot) : { type: legal.canCheck ? 'check' : 'fold' });
    } catch (e) {
      console.error('bot action failed', e);
      try { h.act(botId, { type: legal.canCheck ? 'check' : 'fold' }); } catch { /* ignore */ }
    }
    this.afterChange();
  }

  private passHostNow() {
    const next = this.seats.find((s) => !s.bot && this.isConnected(s.userId))?.userId;
    if (next) { this.hostId = next; this.hooks.persist(this); this.broadcast(); }
  }

  private inHand(userId: string) {
    return this.handLive() && this.hand!.players.some((p) => p.playerId === userId && !p.folded);
  }

  private removeSeat(s: SeatState) {
    if (this.settings.mode === 'points' && this.status !== 'lobby') {
      const prev = this.departed[s.userId]?.net ?? 0;
      this.departed[s.userId] = { name: s.name, net: prev + s.stack - s.buyIns * this.settings.startingStack };
    }
    this.seats = this.seats.filter((x) => x !== s);
  }

  private kick(target: string) {
    if (target === this.hostId) throw new Error('You cannot remove yourself');
    this.kicked.add(target);
    const s = this.seatOf(target);
    if (s) {
      if (this.inHand(target)) {
        s.leaving = true; s.sittingOut = true; s.sitOutReason = 'self';
        if (this.hand!.legalActions(target)) this.autoAct(target);
      } else this.removeSeat(s);
    }
    for (const c of this.conns.get(target) ?? []) { c.send({ t: 'kicked' }); c.close(); }
    this.conns.delete(target);
    this.persist();
    this.broadcast();
  }

  private moveSeat(userId: string, seat: number) {
    if (this.handLive()) throw new Error('Wait for the hand to finish');
    if (seat < 0 || seat >= this.settings.maxSeats) throw new Error('No such seat');
    const s = this.seatOf(userId);
    if (!s) throw new Error('That player is not seated');
    const other = this.seats.find((x) => x.seat === seat);
    if (other) other.seat = s.seat;
    s.seat = seat;
    this.seatsArranged = true;
    this.persist();
    this.broadcast();
  }

  /** Random seat draw (crypto RNG), spread around the table. */
  private drawSeats() {
    const n = this.seats.length, max = this.settings.maxSeats;
    const spots = Array.from({ length: n }, (_, i) => Math.floor((i * max) / n));
    const order = shuffle(this.seats.map((_, i) => String(i)), randomInt).map(Number);
    order.forEach((seatIdx, k) => { this.seats[seatIdx].seat = spots[k]; });
  }

  private updateSettings(patch: Partial<RoomSettings>) {
    const anytime: (keyof RoomSettings)[] = ['autoDeal', 'hostNextHand', 'practice', 'actionSeconds', 'absentPolicy', 'name'];
    const keys = Object.keys(patch) as (keyof RoomSettings)[];
    if (this.status !== 'lobby' && keys.some((k) => !anytime.includes(k))) throw new Error('Only timer, auto-deal, absent-player and name settings can change after the game starts');
    const next = validateSettings({ ...this.settings, ...patch });
    if (next.maxSeats < this.seats.length) throw new Error('More players are seated than that');
    this.settings = next;
    this.schedule = blindSchedule(next.smallBlind, next.bigBlind);
    if (this.status === 'lobby') for (const s of this.seats) s.stack = next.startingStack;
    this.persist();
    this.broadcast();
  }

  private rebuy(userId: string) {
    const s = this.seatOf(userId);
    if (!s) throw new Error('You are not seated');
    if (this.settings.mode !== 'points' || !this.settings.allowRebuys) throw new Error('Rebuys are off for this game');
    if (this.inHand(userId)) throw new Error('Wait for the hand to finish');
    if (s.stack > 0) throw new Error('You can rebuy when your stack runs out');
    s.stack = this.settings.startingStack;
    s.buyIns++;
    s.busted = false;
    this.persist();
    this.broadcast();
    if (this.status === 'running' && !this.handLive() && this.settings.autoDeal) this.scheduleDeal();
  }

  // ---------- game flow ----------

  private start() {
    if (this.status !== 'lobby') throw new Error('Already started');
    if (this.seats.length < 2) throw new Error('Need at least two players seated');
    if (!this.seatsArranged) this.drawSeats();
    // Button draw: a random seated player starts on the button.
    const seated = this.seats.map((s) => s.seat);
    this.buttonSeat = seated[randomInt(seated.length)];
    this.status = 'running';
    if (this.settings.mode === 'tournament') {
      this.level = 0;
      this.levelEndsAt = Date.now() + this.settings.levelMinutes * 60_000;
    }
    this.hooks.persist(this);
    this.dealHand(true);
  }

  private dealable(s: SeatState) {
    if (s.frozen || s.leaving || s.busted || s.stack <= 0) return false;
    // In a tournament, players who are away stay in and are blinded out (TDA). In Points they skip hands.
    return this.settings.mode === 'tournament' ? true : !s.sittingOut;
  }

  private scheduleDeal(delay?: number) {
    if (this.dealTimer || this.status !== 'running' || this.handLive()) return;
    if (delay === undefined && this.waitingForHost) return;
    // After a showdown the host decides when the next hand starts (Next hand), while they are here.
    if (delay === undefined && this.hand?.result?.showdown && this.settings.hostNextHand !== false && this.isConnected(this.hostId)) {
      this.waitingForHost = true;
      this.nextHandAt = null;
      this.heldBy = null;
      this.broadcast();
      return;
    }
    // After a showdown, leave time for everyone to see who won and with what.
    const ms = delay ?? (this.hand?.result?.showdown ? config.showdownMs : config.betweenHandsMs);
    if (delay === undefined) { this.heldBy = null; this.holdUntilMax = Date.now() + ms + config.maxHoldMs; }
    this.nextHandAt = Date.now() + ms;
    this.dealTimer = setTimeout(() => {
      this.dealTimer = null;
      this.nextHandAt = null;
      this.heldBy = null;
      if (this.status === 'running' && !this.handLive()) this.dealHand();
    }, ms);
  }

  /** Anyone seated can ask for more time to look at the last hand before the next deal. */
  private hold(userId: string) {
    const s = this.seatOf(userId);
    if (!s) throw new Error('Only players at the table can hold the deal');
    if (!this.dealTimer || !this.nextHandAt) return;
    clearTimeout(this.dealTimer);
    this.dealTimer = null;
    const until = Math.min(this.holdUntilMax, Math.max(this.nextHandAt, Date.now()) + config.holdMs);
    this.heldBy = s.name;
    this.scheduleDeal(Math.max(0, until - Date.now()));
    this.heldBy = s.name;
    this.broadcast();
  }

  private dealHand(firstHand = false): void {
    this.waitingForHost = false;
    if (this.dealTimer) { clearTimeout(this.dealTimer); this.dealTimer = null; this.nextHandAt = null; }
    const players = this.seats.filter((s) => this.dealable(s)).sort((a, b) => a.seat - b.seat);
    if (this.settings.mode === 'tournament' && this.seats.filter((s) => !s.busted).length <= 1) return this.finish();
    // Bots never play on their own: someone has to be at the table.
    if (players.length < 2 || !players.some((p) => !p.bot && this.isConnected(p.userId))) {
      this.hand = null;
      this.broadcast();
      return; // waiting for players (rebuy, sit in, or join)
    }
    if (firstHand) {
      if (!players.some((p) => p.seat === this.buttonSeat)) this.buttonSeat = players[0].seat;
    } else {
      this.buttonSeat = (players.find((p) => p.seat > this.buttonSeat) ?? players[0]).seat;
    }
    const b = this.blindsNow();
    this.handNo++;
    this.hand = new Hand({
      handNo: this.handNo, gameType: this.settings.gameType, smallBlind: b.smallBlind, bigBlind: b.bigBlind,
      buttonSeat: this.buttonSeat,
      seats: players.map((p) => ({ seat: p.seat, playerId: p.userId, stack: p.stack })),
      deck: shuffle(fullDeck(), randomInt),
    });
    this.afterChange();
  }

  private clearTurn() {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.actionDeadline = null;
    this.discardDeadline = null;
  }

  private away(userId: string) {
    const s = this.seatOf(userId);
    return !s || s.sittingOut || s.leaving || s.frozen;
  }

  /** Runs after every change to the hand: sets the clock, plays for absent players, wraps up. */
  private afterChange(): void {
    this.clearTurn();
    const h = this.hand;
    if (!h) return this.broadcast();
    if (h.isComplete) return this.handComplete();
    const full = this.settings.actionSeconds * 1000;
    // A player whose phone dropped keeps the seat but gets a short clock, so the table isn't held up.
    const clock = (id: string) => (this.isConnected(id) ? full : Math.min(full, config.disconnectedActionMs));
    if (h.phase === 'discard') {
      const ms = Math.max(...h.pendingDiscards().map(clock));
      const pending = h.pendingDiscards();
      const awayIds = pending.filter((id) => this.away(id) || !!this.seatOf(id)?.bot);
      if (awayIds.length) {
        for (const id of awayIds) h.discard(id, h.suggestDiscard(id));
        return this.afterChange();
      }
      this.discardDeadline = Date.now() + ms;
      this.turnTimer = setTimeout(() => {
        this.turnTimer = null;
        for (const id of h.pendingDiscards()) {
          h.discard(id, h.suggestDiscard(id));
          this.noteTimeout(id);
        }
        this.afterChange();
      }, ms);
      return this.broadcast();
    }
    const toAct = h.view(null).toAct!;
    if (this.seatOf(toAct)?.bot) {
      this.turnTimer = setTimeout(() => { this.turnTimer = null; this.botAct(toAct); }, config.botThinkMs + randomInt(config.botThinkMs + 1));
      return this.broadcast();
    }
    if (this.away(toAct)) {
      // Play instantly for players who are away, after a short beat so the table can follow.
      this.turnTimer = setTimeout(() => { this.turnTimer = null; this.autoAct(toAct); }, 700);
      return this.broadcast();
    }
    const ms = clock(toAct);
    this.actionDeadline = Date.now() + ms;
    this.turnTimer = setTimeout(() => {
      this.turnTimer = null;
      this.noteTimeout(toAct);
      this.autoAct(toAct);
    }, ms);
    this.broadcast();
  }

  private noteTimeout(userId: string) {
    const s = this.seatOf(userId);
    if (!s) return;
    s.timeouts++;
    if (s.timeouts >= 2 && !s.sittingOut) { s.sittingOut = true; s.sitOutReason = 'timeout'; }
  }

  /** Time ran out or the player is away: check if possible, otherwise fold. */
  private autoAct(userId: string): void {
    const h = this.hand;
    const legal = h?.legalActions(userId);
    if (!h || !legal) return;
    try {
      h.act(userId, { type: legal.canCheck ? 'check' : 'fold' });
    } catch (e) { console.error('autoAct failed', e); }
    this.afterChange();
  }

  private handComplete(): void {
    const h = this.hand!;
    const r = h.result!;
    for (const s of this.seats) if (s.userId in r.finalStacks) s.stack = r.finalStacks[s.userId];
    const history = h.history();
    const names: Record<string, string> = {}, bots: Record<string, string> = {};
    for (const p of history.players) {
      const seat = this.seatOf(p.playerId);
      names[p.playerId] = seat?.name ?? this.names.get(p.playerId) ?? 'Player';
      if (seat?.bot) bots[p.playerId] = seat.bot;
    }
    // Full record (every card) is kept on the server for later analysis; players only ever get redacted views.
    this.hooks.handDone(this, { ...history, names, bots });
    this.lastHoles = Object.fromEntries(history.players.map((p) => [p.playerId, p.kept]));
    const reveal = this.practiceActive();
    this.lastHand = {
      handNo: history.handNo, gameType: history.gameType, smallBlind: history.smallBlind, bigBlind: history.bigBlind,
      buttonSeat: history.buttonSeat, board: history.board, showdown: r.showdown,
      players: history.players.map((p) => ({
        seat: p.seat, playerId: p.playerId, name: names[p.playerId], startStack: p.startStack, net: r.net[p.playerId] ?? 0,
        shown: reveal ? p.kept : r.shown[p.playerId] ?? null, handName: r.handNames[p.playerId] ?? null,
      })),
      revealed: reveal,
      pots: r.pots.map((p) => ({ amount: p.amount, winners: p.winners, hand: p.hand, returned: p.returned })),
      log: history.log, // public events only: posts, actions, board cards, shown hands, awards
    };

    if (this.settings.mode === 'tournament') {
      // Players knocked out in the same hand: the one who started the hand with more chips finishes higher (TDA).
      const out = this.seats.filter((s) => !s.busted && s.stack === 0)
        .sort((a, b) => (h.players.find((p) => p.playerId === a.userId)?.startStack ?? 0) - (h.players.find((p) => p.playerId === b.userId)?.startStack ?? 0));
      let remaining = this.seats.filter((s) => !s.busted).length;
      for (const s of out) { s.busted = true; s.finishPlace = remaining--; }
    }
    if (this.settings.mode === 'points' && this.settings.allowRebuys) {
      for (const s of this.seats) if (s.bot && s.stack === 0 && !s.leaving) { s.stack = this.settings.startingStack; s.buyIns++; }
    }
    for (const s of this.seats.filter((x) => x.leaving)) {
      this.removeSeat(s);
      if (s.userId === this.hostId) this.passHostNow();
    }
    // Move the button on for the next hand only after this one is recorded.
    this.persist();

    if (this.settings.mode === 'tournament' && this.seats.filter((s) => !s.busted).length <= 1) {
      this.broadcast();
      setTimeout(() => this.finish(), 3000);
      return;
    }
    if (this.pausePending) {
      this.pausePending = false;
      this.doPause();
      return;
    }
    this.broadcast();
    if (this.settings.autoDeal) this.scheduleDeal();
  }

  private pause() {
    if (this.status !== 'running') throw new Error('Game is not running');
    if (this.handLive()) { this.pausePending = true; this.broadcast(); return; }
    this.doPause();
  }

  private doPause() {
    this.clearTurn();
    if (this.dealTimer) { clearTimeout(this.dealTimer); this.dealTimer = null; this.nextHandAt = null; }
    if (this.levelEndsAt) { this.rollLevel(); this.levelMsLeft = Math.max(0, this.levelEndsAt - Date.now()); this.levelEndsAt = null; }
    this.status = 'paused';
    this.hand = null;
    this.hooks.persist(this);
    this.broadcast();
  }

  private resume() {
    if (this.status !== 'paused') throw new Error('Game is not paused');
    for (const s of this.seats) {
      if (this.isConnected(s.userId)) continue;
      if (this.settings.absentPolicy === 'freeze') s.frozen = true;
      else if (!s.sittingOut) { s.sittingOut = true; s.sitOutReason = 'absent'; }
    }
    if (this.settings.mode === 'tournament') {
      this.levelEndsAt = Date.now() + (this.levelMsLeft ?? this.settings.levelMinutes * 60_000);
      this.levelMsLeft = null;
    }
    this.status = 'running';
    this.hooks.persist(this);
    if (this.settings.autoDeal) this.scheduleDeal();
    this.broadcast();
  }

  private finish() {
    if (this.status === 'finished') return;
    if (this.handLive()) throw new Error('Wait for the hand to finish, or pause first');
    this.clearTurn();
    if (this.dealTimer) { clearTimeout(this.dealTimer); this.dealTimer = null; this.nextHandAt = null; }
    this.hand = null;
    this.status = 'finished';
    const results: { userId: string; net: number; place: number | null }[] = [];
    if (this.settings.mode === 'tournament') {
      const alive = this.seats.filter((s) => !s.busted).sort((a, b) => b.stack - a.stack);
      let place = 1;
      for (const s of alive) s.finishPlace = place++;
      this.standings = this.seats.slice().sort((a, b) => (a.finishPlace ?? 99) - (b.finishPlace ?? 99))
        .map((s) => ({ userId: s.userId, name: s.name, place: s.finishPlace ?? 0 }));
      for (const s of this.seats) results.push({ userId: s.userId, net: 0, place: s.finishPlace });
    } else {
      const nets = new Map<string, { name: string; net: number }>();
      for (const [id, d] of Object.entries(this.departed)) nets.set(id, { ...d });
      for (const s of this.seats) {
        const prev = nets.get(s.userId)?.net ?? 0;
        nets.set(s.userId, { name: s.name, net: prev + s.stack - s.buyIns * this.settings.startingStack });
      }
      const sorted = [...nets.entries()].sort((a, b) => b[1].net - a[1].net);
      this.standings = sorted.map(([userId, v], i) => ({ userId, name: `${v.name} (${v.net >= 0 ? '+' : ''}${v.net})`, place: i + 1 }));
      for (const [i, [userId, v]] of sorted.entries()) results.push({ userId, net: v.net, place: i + 1 });
    }
    this.hooks.finished(this, results);
    this.hooks.persist(this);
    this.broadcast();
  }

  /** A player changed their nickname: show it at once. */
  rename(userId: string, name: string) {
    if (!this.names.has(userId) && !this.seatOf(userId)) return;
    this.names.set(userId, name);
    const s = this.seatOf(userId);
    if (s) { s.name = name; this.persist(); }
    this.broadcast();
  }

  /** Practice mode: on in settings, exactly one person seated, and at least one bot. */
  practiceActive() {
    if (this.settings.practice === false) return false;
    const people = this.seats.filter((s) => !s.bot);
    return people.length === 1 && this.seats.some((s) => s.bot);
  }

  /** The practice hint for this viewer when it's their turn (cached per decision point). */
  private hintFor(userId: string, view: HandView | null): Hint | null {
    if (!view?.legal || view.toAct !== userId || !this.practiceActive() || this.seatOf(userId)?.bot) return null;
    const key = `${view.handNo}:${view.street}:${userId}:${view.totalPot}:${view.legal.callAmount}`;
    if (this.hintCache?.key !== key) this.hintCache = { key, hint: advise(view, userId, this.hand?.log) };
    return this.hintCache.hint;
  }

  /**
   * The host deletes the game. A Points game is ended first, so its results stay on the Points leaderboard
   * (its hand history is kept too). A tournament's results are wiped.
   */
  deleteGame() {
    if (this.handLive()) { this.clearTurn(); this.hand = null; } // the unfinished hand is void; stacks are from before it
    if (this.settings.mode === 'points') this.finish();
    else {
      if (this.dealTimer) { clearTimeout(this.dealTimer); this.dealTimer = null; }
      this.status = 'finished';
      this.hooks.persist(this);
      this.broadcast();
    }
    this.dispose();
  }

  dispose() {
    this.clearTurn();
    if (this.dealTimer) clearTimeout(this.dealTimer);
    if (this.hostTimer) clearTimeout(this.hostTimer);
  }
}

export function validateSettings(s: RoomSettings): RoomSettings {
  const int = (v: unknown, lo: number, hi: number, name: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`${name} must be a whole number from ${lo} to ${hi}`);
    return n;
  };
  if (!['NLHE', 'LHE', 'PINEAPPLE', 'CRAZY_PINEAPPLE'].includes(s.gameType)) throw new Error('Unknown game');
  if (!['points', 'tournament'].includes(s.mode)) throw new Error('Unknown mode');
  if (!['blindOut', 'freeze'].includes(s.absentPolicy)) throw new Error('Unknown absent-player rule');
  const out: RoomSettings = {
    name: String(s.name ?? 'Home Game').trim().slice(0, 40) || 'Home Game',
    gameType: s.gameType,
    mode: s.mode,
    smallBlind: int(s.smallBlind, 1, 1_000_000, 'Small blind'),
    bigBlind: int(s.bigBlind, 2, 2_000_000, 'Big blind'),
    startingStack: int(s.startingStack, 10, 100_000_000, 'Starting chips'),
    maxSeats: int(s.maxSeats, 2, 9, 'Seats'),
    actionSeconds: int(s.actionSeconds, 10, 120, 'Action timer'),
    absentPolicy: s.absentPolicy,
    allowRebuys: !!s.allowRebuys,
    levelMinutes: int(s.levelMinutes, 1, 120, 'Level length'),
    autoDeal: s.autoDeal !== false,
    hostNextHand: typeof s.hostNextHand === 'boolean' ? s.hostNextHand : config.hostNextHand,
    practice: s.practice !== false,
  };
  if (out.bigBlind <= out.smallBlind) throw new Error('Big blind must be bigger than the small blind');
  if (out.startingStack < out.bigBlind * 2) throw new Error('Starting chips must cover at least two big blinds');
  return out;
}
