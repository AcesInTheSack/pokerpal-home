/**
 * One hand of hold'em-family poker, as a pure state machine (no I/O, no timers).
 * The server owns a Hand, feeds it player actions, and sends each phone its own view.
 *
 * Rules follow Robert's Rules of Poker (and TDA where tournaments differ), with these notes:
 * - Heads-up: the button posts the small blind and acts first before the flop, last after.
 * - No-limit: a raise must be at least the size of the previous bet or raise. An all-in for less
 *   than a full raise does not reopen betting to players who already acted (TDA Rule 41-43).
 * - Limit: bet plus three raises when three or more players are not all-in; unlimited heads-up.
 *   An all-in of at least half a bet counts as a full raise (Robert's Rules, limit).
 * - Odd chips in a split pot go to the first winner left of the button.
 * - Cards speak: every live hand is turned face up at showdown.
 */
import { type Card, bestFive, describe, evaluate } from './cards';

export type GameType = 'NLHE' | 'LHE' | 'PINEAPPLE' | 'CRAZY_PINEAPPLE';
export type Street = 'preflop' | 'flop' | 'turn' | 'river';
export type Phase = 'discard' | 'betting' | 'complete';
export type ActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin';

export interface Action {
  type: ActionType;
  /** For bet and raise: the total this player will have put in on this street ("raise to"). */
  to?: number;
}

export interface HandSeat {
  seat: number;
  playerId: string;
  stack: number;
}

export interface HandConfig {
  handNo: number;
  gameType: GameType;
  smallBlind: number;
  bigBlind: number;
  buttonSeat: number;
  /** Players dealt in, any order; they are sorted by seat. buttonSeat must be one of them. */
  seats: HandSeat[];
  /** A shuffled 52-card deck. */
  deck: Card[];
}

export interface PlayerStats {
  vpip: boolean;
  pfr: boolean;
  sawFlop: boolean;
  showdown: boolean;
  wonShowdown: boolean;
  won: boolean;
  folded: boolean;
}

interface PlayerState {
  seat: number;
  playerId: string;
  startStack: number;
  stack: number;
  hole: Card[];
  discarded: Card | null;
  folded: boolean;
  allIn: boolean;
  committed: number;
  total: number;
  /** raiseCounter value when this player last acted on this street, or -1 if not yet. */
  actedAt: number;
  stats: PlayerStats;
}

export interface LegalActions {
  playerId: string;
  canFold: boolean;
  canCheck: boolean;
  /** Chips to add to call (0 when checking is possible). */
  callAmount: number;
  canBet: boolean;
  canRaise: boolean;
  /** Smallest and largest legal "to" amount for a bet or raise. */
  minTo: number;
  maxTo: number;
  /** "To" amount if the player goes all in. */
  allInTo: number;
  isLimit: boolean;
}

export type HandEvent =
  | { t: 'post'; playerId: string; amount: number; blind: 'SB' | 'BB' }
  | { t: 'deal'; street: Street | 'hole'; cards?: Card[] }
  | { t: 'action'; playerId: string; street: Street; type: ActionType; amount: number; to: number }
  | { t: 'discard'; playerId: string }
  | { t: 'show'; playerId: string; cards: Card[]; hand: string }
  | { t: 'award'; playerIds: string[]; amount: number; pot: number; hand?: string; returned?: boolean };

export interface PotResult {
  amount: number;
  eligible: string[];
  winners: string[];
  hand?: string;
  /** An uncalled bet handed back to the bettor. */
  returned?: boolean;
}

export interface HandResult {
  board: Card[];
  pots: PotResult[];
  shown: Record<string, Card[]>;
  handNames: Record<string, string>;
  /** The five cards that make each shown hand (for highlighting the winner's hand). */
  best: Record<string, Card[]>;
  net: Record<string, number>;
  finalStacks: Record<string, number>;
  stats: Record<string, PlayerStats>;
  showdown: boolean;
  /**
   * Beaten players who may still show their cards (Robert's Rules): they muck by default and can tap Show
   * until the next deal. Winners, ties, the first player to show and all-in showdowns are shown automatically.
   */
  muckable: string[];
}

export interface HandPlayerView {
  seat: number;
  playerId: string;
  stack: number;
  committed: number;
  folded: boolean;
  allIn: boolean;
  /** Own cards, or cards shown at showdown; otherwise null with cardCount for card backs. */
  cards: Card[] | null;
  cardCount: number;
  mustDiscard: boolean;
}

export interface HandView {
  handNo: number;
  gameType: GameType;
  phase: Phase;
  street: Street;
  board: Card[];
  /** Chips in the middle from earlier streets (current street bets sit in front of players). */
  pot: number;
  totalPot: number;
  buttonSeat: number;
  sbSeat: number;
  bbSeat: number;
  smallBlind: number;
  bigBlind: number;
  toAct: string | null;
  players: HandPlayerView[];
  legal: LegalActions | null;
  lastAction: { playerId: string; type: ActionType; amount: number } | null;
  result: HandResult | null;
}

const STREETS: Street[] = ['preflop', 'flop', 'turn', 'river'];

export class Hand {
  readonly cfg: HandConfig;
  readonly players: PlayerState[];
  phase: Phase = 'betting';
  street: Street = 'preflop';
  board: Card[] = [];
  toAct = -1;
  currentBet = 0;
  minRaise = 0;
  raiseCounter = 0;
  betsThisStreet = 0;
  readonly log: HandEvent[] = [];
  result: HandResult | null = null;
  lastAction: HandView['lastAction'] = null;
  private deck: Card[];
  private buttonIdx: number;
  readonly sbIdx: number;
  readonly bbIdx: number;
  /** Which discard round is pending: before preflop betting (Pineapple) or before the turn (Crazy). */
  private discardBefore: Street | null = null;
  /** Last player to bet or raise on the current street (shows first at showdown). */
  private lastAggressor = -1;
  /** Every live hand's name and best five at showdown, shown or not (server side; each player sees only their own). */
  private allNames: Record<string, string> = {};
  private allBest: Record<string, Card[]> = {};

  constructor(cfg: HandConfig) {
    if (cfg.seats.length < 2) throw new Error('Need at least two players');
    if (!Number.isInteger(cfg.smallBlind) || !Number.isInteger(cfg.bigBlind)) throw new Error('Blinds must be whole chips');
    this.cfg = cfg;
    this.deck = cfg.deck.slice();
    this.players = cfg.seats
      .slice()
      .sort((a, b) => a.seat - b.seat)
      .map((s) => ({
        seat: s.seat, playerId: s.playerId, startStack: s.stack, stack: s.stack, hole: [], discarded: null,
        folded: false, allIn: false, committed: 0, total: 0, actedAt: -1,
        stats: { vpip: false, pfr: false, sawFlop: false, showdown: false, wonShowdown: false, won: false, folded: false },
      }));
    this.buttonIdx = this.players.findIndex((p) => p.seat === cfg.buttonSeat);
    if (this.buttonIdx < 0) throw new Error('Button must be on a dealt-in seat');
    const n = this.players.length;
    this.sbIdx = n === 2 ? this.buttonIdx : (this.buttonIdx + 1) % n;
    this.bbIdx = (this.sbIdx + 1) % n;
    this.start();
  }

  get isLimit() { return this.cfg.gameType === 'LHE'; }
  get isComplete() { return this.phase === 'complete'; }
  private get n() { return this.players.length; }
  private idxOf(playerId: string) { return this.players.findIndex((p) => p.playerId === playerId); }

  private start() {
    const holeCount = this.cfg.gameType === 'PINEAPPLE' || this.cfg.gameType === 'CRAZY_PINEAPPLE' ? 3 : 2;
    for (let round = 0; round < holeCount; round++) {
      for (let k = 1; k <= this.n; k++) this.players[(this.buttonIdx + k) % this.n].hole.push(this.deck.shift()!);
    }
    this.log.push({ t: 'deal', street: 'hole' });
    this.post(this.sbIdx, this.cfg.smallBlind, 'SB');
    this.post(this.bbIdx, this.cfg.bigBlind, 'BB');
    this.currentBet = this.cfg.bigBlind;
    this.minRaise = this.cfg.bigBlind;
    this.betsThisStreet = 1;
    if (this.cfg.gameType === 'PINEAPPLE') {
      this.discardBefore = 'preflop';
      this.phase = 'discard';
      this.toAct = -1;
      return;
    }
    this.openBetting(true);
  }

  private post(i: number, amount: number, blind: 'SB' | 'BB') {
    const p = this.players[i];
    const a = Math.min(amount, p.stack);
    this.put(p, a);
    this.log.push({ t: 'post', playerId: p.playerId, amount: a, blind });
  }

  private put(p: PlayerState, a: number) {
    p.stack -= a; p.committed += a; p.total += a;
    if (p.stack === 0) p.allIn = true;
  }

  private canAct(p: PlayerState) { return !p.folded && !p.allIn; }
  private needsAction(p: PlayerState) { return this.canAct(p) && (p.actedAt === -1 || p.committed < this.currentBet); }
  private live() { return this.players.filter((p) => !p.folded); }

  /** Starts the betting round on the current street, or skips it if nobody can bet. */
  private openBetting(preflop: boolean) {
    this.phase = 'betting';
    if (!preflop) {
      for (const p of this.players) { p.committed = 0; p.actedAt = -1; }
      this.currentBet = 0;
      this.minRaise = this.cfg.bigBlind;
      this.raiseCounter = 0;
      this.betsThisStreet = 0;
      this.lastAggressor = -1;
    }
    const first = preflop ? (this.n === 2 ? this.sbIdx : (this.bbIdx + 1) % this.n) : (this.buttonIdx + 1) % this.n;
    this.toAct = this.findNext(first - 1);
    // Nobody left who can make a decision (everyone all in, or one player against all-ins with nothing to call).
    const able = this.players.filter((p) => this.canAct(p));
    if (this.toAct === -1 || (able.length <= 1 && able.every((p) => p.committed >= this.currentBet))) {
      this.endStreet();
    }
  }

  /** Next player after index `from` (exclusive) who still needs to act, or -1. */
  private findNext(from: number): number {
    for (let k = 1; k <= this.n; k++) {
      const i = (((from + k) % this.n) + this.n) % this.n;
      if (this.needsAction(this.players[i])) return i;
    }
    return -1;
  }

  private betUnit() { return this.street === 'preflop' || this.street === 'flop' ? this.cfg.bigBlind : this.cfg.bigBlind * 2; }

  legalActions(playerId: string): LegalActions | null {
    if (this.phase !== 'betting' || this.toAct < 0) return null;
    const p = this.players[this.toAct];
    if (p.playerId !== playerId) return null;
    const toCall = Math.min(this.currentBet - p.committed, p.stack);
    const allInTo = p.committed + p.stack;
    const othersCanAct = this.players.some((o) => o !== p && this.canAct(o));
    const reopened = p.actedAt < this.raiseCounter;
    const base = { playerId, canFold: true, canCheck: toCall <= 0, callAmount: Math.max(0, toCall), allInTo, isLimit: this.isLimit };
    if (this.isLimit) {
      const unit = this.betUnit();
      const capped = this.players.filter((o) => this.canAct(o)).length > 2 && this.betsThisStreet >= 4;
      const to = Math.min(this.currentBet + unit, allInTo);
      const canAggress = othersCanAct && !capped && reopened && allInTo > this.currentBet;
      return { ...base, canBet: canAggress && this.currentBet === 0, canRaise: canAggress && this.currentBet > 0, minTo: to, maxTo: to };
    }
    const canAggress = othersCanAct && reopened && allInTo > this.currentBet;
    const minTo = Math.min(this.currentBet === 0 ? this.cfg.bigBlind : this.currentBet + this.minRaise, allInTo);
    return { ...base, canBet: canAggress && this.currentBet === 0, canRaise: canAggress && this.currentBet > 0, minTo, maxTo: allInTo };
  }

  /** Applies a betting action. Throws on an illegal one. */
  act(playerId: string, action: Action) {
    const legal = this.legalActions(playerId);
    if (!legal) throw new Error('Not your turn');
    const p = this.players[this.toAct];
    let type = action.type;
    let to = action.to ?? 0;
    if (type === 'allin') {
      if (legal.allInTo <= this.currentBet) type = 'call';
      else if (legal.canBet || legal.canRaise) { type = this.currentBet === 0 ? 'bet' : 'raise'; to = legal.allInTo; }
      else type = 'call';
    }
    if (type === 'check' && !legal.canCheck) throw new Error('Cannot check, there is a bet');
    if (type === 'call' && legal.canCheck) type = 'check';
    if (type === 'bet' && !legal.canBet) throw new Error('Cannot bet now');
    if (type === 'raise' && !legal.canRaise) throw new Error('Cannot raise now');
    if (type === 'bet' || type === 'raise') {
      if (this.isLimit) to = legal.minTo;
      if (!Number.isInteger(to)) throw new Error('Bet must be whole chips');
      if (to > legal.maxTo) throw new Error(`Most you can bet is ${legal.maxTo}`);
      if (to < legal.minTo && to !== legal.allInTo) throw new Error(`Minimum is ${legal.minTo}`);
    }

    let amount = 0;
    switch (type) {
      case 'fold':
        p.folded = true; p.stats.folded = true;
        break;
      case 'check':
        break;
      case 'call':
        amount = legal.callAmount;
        this.put(p, amount);
        break;
      case 'bet':
      case 'raise': {
        amount = to - p.committed;
        const raiseSize = to - this.currentBet;
        const full = this.isLimit ? raiseSize * 2 >= this.betUnit() : raiseSize >= this.minRaise;
        this.put(p, amount);
        if (full) {
          if (!this.isLimit) this.minRaise = Math.max(this.minRaise, raiseSize);
          this.raiseCounter++;
          this.betsThisStreet++;
        }
        this.currentBet = Math.max(this.currentBet, to);
        this.lastAggressor = this.toAct;
        break;
      }
    }
    p.actedAt = this.raiseCounter;
    if (this.street === 'preflop' && (type === 'call' || type === 'bet' || type === 'raise')) {
      p.stats.vpip = true;
      if (type !== 'call') p.stats.pfr = true;
    }
    this.lastAction = { playerId, type, amount };
    this.log.push({ t: 'action', playerId, street: this.street, type, amount, to: p.committed });
    this.advance();
  }

  private advance() {
    if (this.live().length === 1) return this.finish();
    const next = this.findNext(this.toAct);
    if (next === -1) return this.endStreet();
    this.toAct = next;
  }

  private endStreet() {
    this.toAct = -1;
    if (this.live().length === 1) return this.finish();
    if (this.cfg.gameType === 'CRAZY_PINEAPPLE' && this.street === 'flop' && this.discardBefore !== 'turn') {
      this.discardBefore = 'turn';
      if (this.live().some((p) => p.hole.length === 3)) { this.phase = 'discard'; return; }
    }
    this.nextStreet();
  }

  private nextStreet() {
    if (this.street === 'river') return this.finish();
    this.street = STREETS[STREETS.indexOf(this.street) + 1];
    this.deck.shift(); // burn
    const cards = this.deck.splice(0, this.street === 'flop' ? 3 : 1);
    this.board.push(...cards);
    this.log.push({ t: 'deal', street: this.street, cards });
    if (this.street === 'flop') for (const p of this.live()) p.stats.sawFlop = true;
    this.openBetting(false);
  }

  /** Players who still have to throw away their third card. */
  pendingDiscards(): string[] {
    if (this.phase !== 'discard') return [];
    return this.live().filter((p) => p.hole.length === 3).map((p) => p.playerId);
  }

  discard(playerId: string, card: Card) {
    if (this.phase !== 'discard') throw new Error('No discard now');
    const p = this.players[this.idxOf(playerId)];
    if (!p || p.folded || p.hole.length !== 3) throw new Error('Nothing to discard');
    const k = p.hole.indexOf(card);
    if (k < 0) throw new Error('That card is not in your hand');
    p.hole.splice(k, 1);
    p.discarded = card;
    this.log.push({ t: 'discard', playerId });
    if (this.pendingDiscards().length === 0) {
      if (this.discardBefore === 'preflop') this.openBetting(true);
      else this.nextStreet();
    }
  }

  /** Picks a sensible card to throw for a player who ran out of time. */
  suggestDiscard(playerId: string): Card {
    const p = this.players[this.idxOf(playerId)];
    const h = p.hole;
    if (this.board.length >= 3) {
      let best = h[0], bestScore = -1;
      for (const c of h) {
        const s = evaluate([...h.filter((x) => x !== c), ...this.board]);
        if (s > bestScore) { bestScore = s; best = c; }
      }
      return best;
    }
    const r = (c: Card) => '23456789TJQKA'.indexOf(c[0]);
    const suited = (a: Card, b: Card) => a[1] === b[1];
    // Keep the pair, else the best two by suitedness and rank.
    let keep: [Card, Card] = [h[0], h[1]], keepScore = -1;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const a = h[i], b = h[j];
      const sc = (a[0] === b[0] ? 100 : 0) + r(a) + r(b) + (suited(a, b) ? 4 : 0) - Math.min(4, Math.abs(r(a) - r(b)) - 1);
      if (sc > keepScore) { keepScore = sc; keep = [a, b]; }
    }
    return h.find((c) => !keep.includes(c))!;
  }

  private finish() {
    this.phase = 'complete';
    this.toAct = -1;
    const live = this.live();
    const showdown = live.length > 1;
    const shown: Record<string, Card[]> = {};
    const handNames: Record<string, string> = {};
    const best: Record<string, Card[]> = {};
    const scores = new Map<string, number>();
    const muckable: string[] = [];
    if (showdown) {
      // Deal out any missing board cards (everyone all in).
      while (this.board.length < 5) {
        this.deck.shift();
        const cards = this.deck.splice(0, this.board.length === 0 ? 3 : 1);
        this.board.push(...cards);
      }
      for (const p of live) {
        const s = evaluate([...p.hole, ...this.board]);
        scores.set(p.playerId, s);
        this.allNames[p.playerId] = describe(s);
        this.allBest[p.playerId] = bestFive([...p.hole, ...this.board]);
        p.stats.showdown = true;
      }
      // Who shows (Robert's Rules): with someone all in and the betting over, every hand is turned up.
      // Otherwise the last river bettor shows first (or the first player left of the button if it was checked
      // through), then in turn each player shows if they beat or tie the best hand so far; beaten hands may muck.
      const allInShowdown = live.some((p) => p.allIn);
      const start = this.street === 'river' && this.lastAggressor >= 0 && !this.players[this.lastAggressor].folded
        ? this.lastAggressor : this.findLive(this.buttonIdx);
      let bestSoFar = -1;
      for (let k = 0; k < this.n; k++) {
        const p = this.players[(start + k) % this.n];
        if (p.folded) continue;
        const s = scores.get(p.playerId)!;
        if (allInShowdown || bestSoFar < 0 || s >= bestSoFar) {
          this.reveal(p, shown, handNames, best);
          bestSoFar = Math.max(bestSoFar, s);
        } else muckable.push(p.playerId);
      }
    }
    const pots = this.buildPots();
    for (const [pi, pot] of pots.entries()) {
      let winners: PlayerState[];
      if (pot.eligible.length === 1) winners = [this.players[this.idxOf(pot.eligible[0])]];
      else {
        const best = Math.max(...pot.eligible.map((id) => scores.get(id) ?? -1));
        winners = pot.eligible.map((id) => this.players[this.idxOf(id)]).filter((p) => scores.get(p.playerId) === best);
        pot.hand = describe(best);
      }
      // Odd chips go to the first winner left of the button.
      winners.sort((a, b) => this.distFromButton(a) - this.distFromButton(b));
      const share = Math.floor(pot.amount / winners.length);
      let odd = pot.amount - share * winners.length;
      for (const w of winners) {
        w.stack += share + (odd > 0 ? 1 : 0);
        if (odd > 0) odd--;
        if (!pot.returned) { w.stats.won = true; if (showdown) w.stats.wonShowdown = true; }
      }
      pot.winners = winners.map((w) => w.playerId);
      this.log.push({ t: 'award', playerIds: pot.winners, amount: pot.amount, pot: pi, hand: pot.hand, returned: pot.returned });
    }
    const net: Record<string, number> = {}, finalStacks: Record<string, number> = {}, stats: Record<string, PlayerStats> = {};
    for (const p of this.players) {
      net[p.playerId] = p.stack - p.startStack;
      finalStacks[p.playerId] = p.stack;
      stats[p.playerId] = { ...p.stats };
      p.committed = 0;
    }
    this.result = { board: this.board.slice(), pots, shown, handNames, best, net, finalStacks, stats, showdown, muckable };
  }

  /** First live player after index `from` (exclusive). */
  private findLive(from: number) {
    for (let k = 1; k <= this.n; k++) { const i = (from + k) % this.n; if (!this.players[i].folded) return i; }
    return from;
  }

  private reveal(p: PlayerState, shown: Record<string, Card[]>, names: Record<string, string>, best: Record<string, Card[]>) {
    shown[p.playerId] = p.hole.slice();
    names[p.playerId] = this.allNames[p.playerId];
    best[p.playerId] = this.allBest[p.playerId];
    this.log.push({ t: 'show', playerId: p.playerId, cards: p.hole.slice(), hand: names[p.playerId] });
  }

  /** A beaten player chooses to show their cards after the showdown (they muck by default). */
  show(playerId: string) {
    const r = this.result;
    if (!r || !r.muckable.includes(playerId)) throw new Error('Nothing to show');
    r.muckable = r.muckable.filter((id) => id !== playerId);
    this.reveal(this.players[this.idxOf(playerId)], r.shown, r.handNames, r.best);
  }

  /** The result as one player may see it: mucked hands stay hidden, but you always see your own hand's name. */
  private resultFor(viewerId: string | null): HandResult | null {
    const r = this.result;
    if (!r || !viewerId || r.shown[viewerId] || !this.allNames[viewerId]) return r;
    return { ...r, handNames: { ...r.handNames, [viewerId]: this.allNames[viewerId] }, best: { ...r.best, [viewerId]: this.allBest[viewerId] } };
  }

  private distFromButton(p: PlayerState) {
    const i = this.players.indexOf(p);
    return (i - this.buttonIdx - 1 + this.n) % this.n;
  }

  /** Splits everything put in into a main pot and side pots by contribution level. */
  private buildPots(): PotResult[] {
    const levels = [...new Set(this.players.map((p) => p.total).filter((t) => t > 0))].sort((a, b) => a - b);
    const pots: PotResult[] = [];
    let prev = 0, carry = 0;
    for (const lvl of levels) {
      let amount = carry;
      for (const p of this.players) amount += Math.min(p.total, lvl) - Math.min(p.total, prev);
      const eligible = this.players.filter((p) => !p.folded && p.total >= lvl).map((p) => p.playerId);
      prev = lvl;
      if (eligible.length === 0) { carry = amount; continue; }
      carry = 0;
      const last = pots[pots.length - 1];
      if (last && last.eligible.length === eligible.length && last.eligible.every((id, k) => id === eligible[k])) last.amount += amount;
      else pots.push({ amount, eligible, winners: [] });
    }
    if (carry > 0 && pots.length) pots[pots.length - 1].amount += carry;
    // A top level that only one player reached is an uncalled bet: hand it back.
    const top = pots[pots.length - 1];
    if (pots.length > 1 && top.eligible.length === 1) {
      const contributors = this.players.filter((p) => p.total > levels[levels.length - 2]);
      if (contributors.length === 1) top.returned = true;
    } else if (pots.length === 1 && top.eligible.length === 1 && this.players.filter((p) => p.total > 0).length === 1) {
      top.returned = true;
    }
    return pots;
  }

  /** Middle pot (earlier streets) and the total including bets in front of players. */
  pots() {
    const total = this.players.reduce((s, p) => s + p.total, 0);
    const street = this.players.reduce((s, p) => s + p.committed, 0);
    return { pot: total - street, totalPot: total };
  }

  /** What one player is allowed to see. Pass null for a spectator. */
  view(viewerId: string | null): HandView {
    const { pot, totalPot } = this.pots();
    const shown = this.result?.shown ?? {};
    return {
      handNo: this.cfg.handNo,
      gameType: this.cfg.gameType,
      phase: this.phase,
      street: this.street,
      board: this.board.slice(),
      pot, totalPot,
      buttonSeat: this.cfg.buttonSeat,
      sbSeat: this.players[this.sbIdx].seat,
      bbSeat: this.players[this.bbIdx].seat,
      smallBlind: this.cfg.smallBlind,
      bigBlind: this.cfg.bigBlind,
      toAct: this.toAct >= 0 ? this.players[this.toAct].playerId : null,
      players: this.players.map((p) => ({
        seat: p.seat, playerId: p.playerId, stack: p.stack, committed: p.committed, folded: p.folded, allIn: p.allIn,
        cards: p.playerId === viewerId ? p.hole.slice() : shown[p.playerId] ?? null,
        cardCount: p.folded ? 0 : p.hole.length,
        mustDiscard: this.phase === 'discard' && !p.folded && p.hole.length === 3,
      })),
      legal: viewerId ? this.legalActions(viewerId) : null,
      lastAction: this.lastAction,
      result: this.resultFor(viewerId),
    };
  }

  /** Full record for hand history (server only: includes every player's cards). */
  history() {
    return {
      handNo: this.cfg.handNo, gameType: this.cfg.gameType, smallBlind: this.cfg.smallBlind, bigBlind: this.cfg.bigBlind,
      buttonSeat: this.cfg.buttonSeat,
      players: this.players.map((p) => ({ seat: p.seat, playerId: p.playerId, startStack: p.startStack, hole: p.discarded ? [...p.hole, p.discarded] : p.hole.slice(), kept: p.hole.slice() })),
      board: this.board.slice(), log: this.log.slice(), result: this.result,
    };
  }
}

export type HandHistory = ReturnType<Hand['history']> & {
  /** Display names at the time of the hand (bots included), and each bot's style. */
  names?: Record<string, string>;
  bots?: Record<string, string>;
};
