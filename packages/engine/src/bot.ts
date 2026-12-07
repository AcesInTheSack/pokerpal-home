/**
 * Bot players for filling seats at a home game. They play a simple, readable style:
 * preflop by hand strength (Chen formula) and position-free thresholds, postflop by
 * Monte Carlo equity against the players still in, compared with pot odds. A little
 * randomness keeps them from being predictable. They are fillers, not a coach.
 */
import { evaluate, fullDeck, type Card } from './cards';
import type { Action, HandView, LegalActions } from './hand';

const RANK = '23456789TJQKA';
const rank = (c: Card) => RANK.indexOf(c[0]);

/** Bill Chen's preflop score for two cards (about -1 to 20). */
export function chenScore(a: Card, b: Card): number {
  const hi = Math.max(rank(a), rank(b)), lo = Math.min(rank(a), rank(b));
  const base = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 10][hi];
  let s = base;
  if (hi === lo) return Math.max(5, base * 2);
  if (a[1] === b[1]) s += 2;
  const gap = hi - lo - 1;
  s -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && hi < RANK.indexOf('Q')) s += 1;
  return Math.ceil(s);
}

/** Best Chen score from any two of the hole cards (Pineapple deals three). */
export function bestChen(cards: Card[]): number {
  let best = -10;
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) best = Math.max(best, chenScore(cards[i], cards[j]));
  return best;
}

/** Share of the pot this hand wins against `opponents` random hands, by simulation. */
export function equity(hole: Card[], board: Card[], opponents: number, iterations = 300, rand: () => number = Math.random): number {
  if (opponents <= 0) return 1;
  const used = new Set([...hole, ...board]);
  const rest = fullDeck().filter((c) => !used.has(c));
  let total = 0;
  for (let it = 0; it < iterations; it++) {
    // Partial Fisher-Yates: draw just the cards this run needs.
    const need = 5 - board.length + opponents * 2;
    const d = rest.slice();
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(rand() * (d.length - i));
      [d[i], d[j]] = [d[j], d[i]];
    }
    const runout = board.concat(d.slice(0, 5 - board.length));
    let k = 5 - board.length;
    const mine = bestOf(hole, runout);
    let best = mine, ties = 1, beaten = false;
    for (let o = 0; o < opponents; o++) {
      const theirs = evaluate([d[k++], d[k++], ...runout]);
      if (theirs > best) { beaten = true; best = theirs; }
      else if (theirs === mine && !beaten) ties++;
    }
    if (!beaten) total += 1 / ties;
  }
  return total / iterations;
}

/** Hold'em uses any of its hole cards; with three cards (Crazy Pineapple flop) try each pair. */
function bestOf(hole: Card[], board: Card[]): number {
  if (hole.length <= 2) return evaluate([...hole, ...board]);
  let best = 0;
  for (let i = 0; i < hole.length; i++) for (let j = i + 1; j < hole.length; j++) best = Math.max(best, evaluate([hole[i], hole[j], ...board]));
  return best;
}

export type BotStyle = 'aggressive' | 'cautious' | 'loose';

export const BOT_STYLES: Record<BotStyle, { label: string; blurb: string }> = {
  aggressive: { label: 'Aggressive', blurb: 'Bets and raises big, bluffs often, shoves all in.' },
  cautious: { label: 'Cautious', blurb: 'Plays few hands, bets only when the math says so.' },
  loose: { label: 'Plays everything', blurb: 'Plays almost every hand and calls a lot, rarely raises.' },
};

interface Profile {
  /** Preflop Chen score needed to raise / to call a raise / to limp or call cheaply. */
  raiseChen: number; callChen: number; limpChen: number;
  /** How many big blinds the bot will call preflop with a calling hand. */
  maxCallBB: number;
  /** Chance of raising when it has a raising hand. */
  raiseFreq: number;
  /** Postflop: equity to value-bet / bet thin, edge over pot odds needed to call, bluff chance. */
  valueEq: number; thinEq: number; callEdge: number; bluff: number;
  /** Bet size as a share of the pot, and chance to just move all in when betting. */
  size: number; shove: number;
}

const PROFILES: Record<BotStyle, Profile> = {
  cautious: { raiseChen: 10, callChen: 8, limpChen: 7, maxCallBB: 4, raiseFreq: 0.8, valueEq: 0.75, thinEq: 0.62, callEdge: 0.1, bluff: 0.02, size: 0.6, shove: 0 },
  aggressive: { raiseChen: 4, callChen: 3, limpChen: 1, maxCallBB: 30, raiseFreq: 0.9, valueEq: 0.5, thinEq: 0.38, callEdge: -0.05, bluff: 0.35, size: 1, shove: 0.15 },
  loose: { raiseChen: 12, callChen: 2, limpChen: -5, maxCallBB: 12, raiseFreq: 0.5, valueEq: 0.85, thinEq: 0.75, callEdge: -0.12, bluff: 0.03, size: 0.5, shove: 0 },
};

/** Picks an action for a bot. `view` is the hand as the bot sees it. */
export function botAction(view: HandView, legal: LegalActions, style: BotStyle = 'cautious', rand: () => number = Math.random): Action {
  const P = PROFILES[style] ?? PROFILES.cautious;
  const me = view.players.find((p) => p.playerId === legal.playerId)!;
  const hole = me.cards ?? [];
  const opponents = view.players.filter((p) => !p.folded && p.playerId !== me.playerId).length;
  const pot = view.totalPot;
  const call = legal.callAmount;
  const bb = view.bigBlind;
  const aggressive = legal.canBet || legal.canRaise;
  const currentBet = Math.max(...view.players.map((p) => p.committed));
  const r = rand();
  const raise = (fraction = P.size): Action => {
    if (!legal.isLimit && P.shove > 0 && rand() < P.shove) return { type: 'allin' };
    const to = legal.isLimit ? legal.minTo : Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(currentBet + (pot + call) * fraction)));
    if (to >= legal.maxTo) return { type: 'allin' };
    return { type: legal.canBet ? 'bet' : 'raise', to };
  };
  const stay = (): Action => (legal.canCheck ? { type: 'check' } : call >= me.stack ? { type: 'allin' } : { type: 'call' });
  const passive = (): Action => (legal.canCheck ? { type: 'check' } : { type: 'fold' });

  if (view.street === 'preflop') {
    const chen = bestChen(hole) + (hole.length > 2 ? 1 : 0);
    const facing = call / bb; // big blinds it costs to stay in
    if (chen >= P.raiseChen && aggressive && r < P.raiseFreq) return raise(facing > 3 ? 1 : 0.75);
    if (chen >= P.callChen) return facing <= P.maxCallBB || call <= me.stack * 0.1 ? stay() : passive();
    if (chen >= P.limpChen) return facing <= Math.min(2.5, P.maxCallBB) ? stay() : passive();
    if (aggressive && r < P.bluff * 0.5) return raise(0.75);
    return passive();
  }

  const eq = equity(hole, view.board, Math.max(1, opponents), 250, rand);
  const potOdds = call > 0 ? call / (pot + call) : 0;
  if (aggressive && eq > P.valueEq) return raise(r < 0.5 ? P.size : P.size * 1.5);
  if (aggressive && eq > P.thinEq && (legal.canCheck || r < 0.35)) return raise(P.size * 0.75);
  if (aggressive && r < P.bluff * (legal.canCheck ? 1 : 0.4)) return raise();
  if (legal.canCheck) return { type: 'check' };
  if (eq >= potOdds + P.callEdge) return stay();
  return passive();
}

const BOT_NAMES: Record<BotStyle, string[]> = {
  aggressive: ['Maverick', 'Blaze', 'Tex', 'Jinx', 'Bandit', 'Rocket'],
  cautious: ['Doc', 'Sage', 'Ivy', 'Professor', 'Grace', 'Owl'],
  loose: ['Lucky', 'Rio', 'Ziggy', 'Dusty', 'Pepper', 'Sunny'],
};

/** A friendly bot name that hints at its style and isn't already used at the table. */
export function botName(taken: string[], style: BotStyle = 'cautious'): string {
  const free = BOT_NAMES[style].filter((n) => !taken.includes(n));
  return free[0] ?? `${BOT_STYLES[style].label} bot ${taken.length + 1}`;
}

export const isBotId = (id: string) => id.startsWith('bot:');
