/**
 * Sample tables for App Store screenshots (CI opens pokerpal://demo/<name>).
 * Only routed when the build sets EXPO_PUBLIC_DEMO=1; TestFlight and App Store builds don't.
 */
import type { RoomView } from '@pokerpal/engine';

const names = ['You', 'Robert', 'Dana', 'Marcus', 'Jen', 'Tony', 'Priya', 'Sam'];
const stacks = [1840, 960, 2210, 450, 1200, 0, 1530, 870];

export function demoRoom(kind: string): RoomView {
  const now = Date.now();
  const lobby = kind === 'lobby';
  const tourney = kind === 'showdown' || kind === 'blinds';
  const seats = names.slice(0, lobby ? 5 : 8).map((n, i) => ({
    seat: i, userId: 'u' + i, name: n, avatarUrl: null, stack: lobby ? 1000 : stacks[i], connected: true,
    isBot: i >= 5, botStyle: i >= 5 ? (['aggressive', 'cautious', 'loose'] as const)[i % 3] : null, sittingOut: false, frozen: false, busted: false, buyIns: 1, finishPlace: null,
  }));
  const settings = {
    name: 'Friday Night', gameType: kind === 'pineapple' ? 'PINEAPPLE' : 'NLHE', mode: tourney ? 'tournament' : 'points', smallBlind: 10, bigBlind: 20,
    startingStack: 1000, maxSeats: 8, actionSeconds: 30, absentPolicy: 'blindOut', allowRebuys: true, levelMinutes: 15, autoDeal: true, hostNextHand: true, practice: true,
  } as RoomView['settings'];
  const base = {
    id: 'demo', code: 'K7QX2M', hostId: lobby ? 'u0' : 'u2', settings, pausePending: false, seats, watchers: [], handNo: 14,
    actionDeadline: null, discardDeadline: null, nextHandAt: null, heldBy: null, waitingForHost: false, practiceActive: false, hint: null, lastHand: null,
    blinds: tourney
      ? { smallBlind: 15, bigBlind: 30, level: 2, msLeftInLevel: 462_000, next: { level: 3, smallBlind: 20, bigBlind: 40 } }
      : { smallBlind: 10, bigBlind: 20, level: 1, msLeftInLevel: null, next: null }, standings: null,
    you: { userId: 'u0', seat: 0, isHost: lobby }, crewId: null,
  };
  if (lobby) return { ...base, status: 'lobby', hand: null };

  const folded = [false, true, false, true, false, false, false, true];
  const showdown = kind === 'showdown' || kind === 'blinds';
  const pineapple = kind === 'pineapple';
  const players = seats.map((s, i) => ({
    seat: s.seat, playerId: s.userId, stack: s.stack,
    committed: showdown || pineapple ? 0 : [0, 0, 120, 0, 120, 0, 0, 0][i],
    folded: pineapple ? false : folded[i], allIn: i === 5,
    cards: i === 0 ? (pineapple ? ['As', 'Ad', '7c'] : ['Ah', 'Kh']) : showdown && i === 2 ? ['Qs', 'Qd'] : null,
    cardCount: pineapple ? 3 : folded[i] ? 0 : 2,
    mustDiscard: pineapple,
  }));
  const board = pineapple ? [] : showdown ? ['Qh', '7h', '2c', 'Th', '4s'] : ['Qh', '7h', '2c'];
  return {
    ...base, status: 'running',
    actionDeadline: showdown || pineapple ? null : now + 19000,
    hand: {
      handNo: 14, gameType: settings.gameType, phase: showdown ? 'complete' : pineapple ? 'discard' : 'betting', street: showdown ? 'river' : pineapple ? 'preflop' : 'flop',
      board, pot: showdown ? 1880 : pineapple ? 30 : 640, totalPot: showdown ? 1880 : pineapple ? 30 : 880,
      buttonSeat: 7, sbSeat: 0, bbSeat: 1, smallBlind: 10, bigBlind: 20, toAct: showdown || pineapple ? null : 'u0', players,
      legal: showdown || pineapple ? null : { playerId: 'u0', canFold: true, canCheck: false, callAmount: 120, canBet: false, canRaise: true, minTo: 240, maxTo: 1840, allInTo: 1840, isLimit: false },
      lastAction: null,
      result: showdown ? {
        board, pots: [{ amount: 1880, eligible: ['u0', 'u2'], winners: ['u0'], hand: 'Flush, Ace high' }],
        shown: { u0: ['Ah', 'Kh'], u2: ['Qs', 'Qd'] }, handNames: { u0: 'Flush, Ace high', u2: 'Three Queens' }, best: { u0: ['Ah', 'Kh', 'Qh', 'Th', '7h'], u2: ['Qs', 'Qd', 'Qh', 'Th', '7h'] },
        net: {}, finalStacks: {}, stats: {}, showdown: true, muckable: [],
      } : null,
    },
  };
}
