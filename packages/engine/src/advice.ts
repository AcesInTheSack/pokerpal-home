/**
 * Practice-mode hints: a suggested action with a plain reason, from the same inputs a player
 * should weigh: your cards, your seat, how many players called ahead of you, and the pot odds.
 * Only ever sent in Practice mode (you alone with bots). Also powers "Did you know" after a fold,
 * which uses random hands only, never anyone's real cards.
 */
import type { Card } from './cards';
import { bestChen, equity } from './bot';
import type { HandView } from './hand';

export type HintAction = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin';

export interface Hint {
  action: HintAction;
  /** Short label for the suggestion, e.g. "Raise". */
  label: string;
  reason: string;
  /** Win chance against random hands for the players still in, 0..1. */
  equity: number;
  /** Share of the final pot you must put in to call, 0..1 (0 when checking is free). */
  needed: number;
}

const RANKS = '23456789TJQKA';
const NAMES: Record<string, string> = { A: 'aces', K: 'kings', Q: 'queens', J: 'jacks', T: 'tens', '9': 'nines', '8': 'eights', '7': 'sevens', '6': 'sixes', '5': 'fives', '4': 'fours', '3': 'threes', '2': 'twos' };
const SHORT: Record<string, string> = { T: '10' };

/** "A-K suited", "pocket jacks", "7-2 offsuit". */
export function handLabel(hole: Card[]): string {
  if (hole.length !== 2) return hole.map((c) => SHORT[c[0]] ?? c[0]).join('-');
  const [a, b] = [...hole].sort((x, y) => RANKS.indexOf(y[0]) - RANKS.indexOf(x[0]));
  if (a[0] === b[0]) return `pocket ${NAMES[a[0]]}`;
  return `${SHORT[a[0]] ?? a[0]}-${SHORT[b[0]] ?? b[0]} ${a[1] === b[1] ? 'suited' : 'offsuit'}`;
}

export const pctText = (x: number) => `${Math.round(x * 100)}%`;

/** Where you sit relative to the button, among the players dealt in. */
export function positionOf(hand: HandView, playerId: string): { name: string; late: boolean } {
  const ps = hand.players;
  const n = ps.length;
  const me = ps.findIndex((p) => p.playerId === playerId);
  const btn = ps.findIndex((p) => p.seat === hand.buttonSeat);
  const fromBtn = (me - btn + n) % n; // 0 = button
  if (ps[me].seat === hand.sbSeat) return { name: 'the small blind', late: false };
  if (ps[me].seat === hand.bbSeat) return { name: 'the big blind', late: false };
  if (fromBtn === 0) return { name: 'the button (last to act)', late: true };
  const afterBB = (me - ps.findIndex((p) => p.seat === hand.bbSeat) + n) % n; // 1 = first after the big blind
  const others = n - 3;
  if (others <= 1 || afterBB > others * 0.66) return { name: 'late position', late: true };
  if (afterBB > others * 0.33) return { name: 'middle position', late: false };
  return { name: 'early position', late: false };
}

/** Players who put money in voluntarily before you on this street (calls, bets, raises). */
function callersAhead(log: { t: string; street?: string; type?: string; playerId?: string }[] | undefined, street: string, me: string) {
  if (!log) return 0;
  const who = new Set<string>();
  for (const e of log) if (e.t === 'action' && e.street === street && e.playerId !== me && (e.type === 'call' || e.type === 'bet' || e.type === 'raise')) who.add(e.playerId!);
  return who.size;
}

/** The suggestion for the player whose turn it is. `log` is the public action log of the hand so far. */
export function advise(hand: HandView, playerId: string, log?: { t: string; street?: string; type?: string; playerId?: string }[], iterations = 1500): Hint | null {
  const legal = hand.legal;
  const me = hand.players.find((p) => p.playerId === playerId);
  if (!legal || !me?.cards) return null;
  const hole = me.cards.slice(0, 2);
  const opponents = hand.players.filter((p) => p.playerId !== playerId && !p.folded).length;
  const eq = equity(hole, hand.board, opponents, iterations);
  const call = legal.callAmount;
  const potAfter = hand.totalPot + call;
  const needed = call > 0 ? call / potAfter : 0;
  const pos = positionOf(hand, playerId);
  const ahead = callersAhead(log, hand.street, playerId);
  const bb = hand.bigBlind;
  const stackBB = (me.stack + me.committed) / bb;
  const fair = 1 / (opponents + 1); // your share if everyone were equal
  const canAggress = legal.canBet || legal.canRaise;
  const aggress: HintAction = legal.canBet ? 'bet' : 'raise';

  const odds = call > 0
    ? `Calling costs ${call} to win ${hand.totalPot}, so you need to win ${pctText(needed)} of the time${call > 0 ? ` (${(hand.totalPot / call).toFixed(1).replace(/\.0$/, '')} to 1)` : ''}.`
    : 'Checking is free.';
  const chance = `${handLabel(hole)} wins about ${pctText(eq)} against ${opponents} player${opponents === 1 ? '' : 's'}.`;
  const seat = `You're in ${pos.name}${ahead ? ` and ${ahead} player${ahead === 1 ? ' has' : 's have'} already put money in` : ''}.`;

  let action: HintAction;
  let why: string;
  if (hand.street === 'preflop') {
    const chen = bestChen(me.cards);
    const raiseBar = (pos.late ? 8 : 10) + Math.min(2, ahead);
    if (stackBB <= 15 && chen >= (pos.late ? 7 : 9)) { action = 'allin'; why = `With only ${Math.round(stackBB)} big blinds left, a strong hand like this is an all-in or fold spot.`; }
    else if (canAggress && chen >= raiseBar) { action = aggress; why = 'This is a strong starting hand for your seat: raise to thin the field.'; }
    else if (call === 0) { action = 'check'; why = 'Nothing to call, so see a free flop.'; }
    else if (eq >= needed && (chen >= (pos.late ? 5 : 7) || needed <= 0.2)) { action = 'call'; why = 'The price is right for this hand.'; }
    else { action = 'fold'; why = pos.late ? 'Too weak even from a late seat.' : 'Too weak to play from here; better hands are likely behind you.'; }
  } else {
    if (canAggress && eq >= Math.max(0.6, fair * 1.7)) { action = aggress; why = 'You are likely ahead: bet for value.'; }
    else if (call === 0) { action = 'check'; why = 'Not strong enough to bet, and checking is free.'; }
    else if (eq >= needed) { action = 'call'; why = 'Your chance to win beats the price of the call.'; }
    else { action = 'fold'; why = 'Your chance to win is less than the price of the call.'; }
  }
  const LABEL: Record<HintAction, string> = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise', allin: 'All in' };
  return { action, label: LABEL[action], reason: `${chance} ${odds} ${seat} ${why}`, equity: eq, needed };
}

/** "about 1 in 4 times" for small chances, "about 6 times in 10" for bigger ones. */
export function chanceText(x: number): string {
  if (x <= 0.02) return 'almost never';
  if (x >= 0.97) return 'almost every time';
  if (x < 0.4) return `about 1 in ${Math.max(3, Math.round(1 / x))} times`;
  return `about ${Math.round(x * 10)} times in 10`;
}

/**
 * "Did you know" after you fold: odds for the hand you threw away, against random hands only,
 * judged on what you knew when you folded (your cards, the board then, the players still in, the price).
 * Written for a casual player: "1 in 4" rather than percentages, and a clear verdict.
 */
export function foldFact(hole: Card[], board: Card[], opponents: number, call: number, pot: number, iterations = 3000): string {
  const eq = equity(hole.slice(0, 2), board, opponents, iterations);
  const needed = call > 0 ? call / (pot + call) : 0;
  const players = `${opponents} other player${opponents === 1 ? '' : 's'}`;
  const what = `Your ${handLabel(hole)} would win ${chanceText(eq)} against ${players}${board.length ? ' with that board' : ''}.`;
  if (call === 0) return `${what} Checking was free, so staying in would have cost nothing. Next time, check instead of folding.`;
  const price = `To make calling worth it, you needed to win ${chanceText(needed)}.`;
  if (eq < needed * 0.8) return `${what} ${price} Folding was the right move.`;
  if (eq < needed) return `${what} ${price} That's close, so folding was fine.`;
  return `${what} ${price} Calling would have paid off over time, so this was a fold to think about.`;
}
