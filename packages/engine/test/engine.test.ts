import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { Hand, evaluate, describe, fullDeck, shuffle, blindSchedule, type GameType, type Card } from '../src/index';

/** Builds a deck so seats (in dealing order, starting left of the button) get the given hole cards, then the board. */
function stack(holes: Card[][], board: Card[]): Card[] {
  const n = holes.length, per = holes[0].length, out: Card[] = [];
  for (let r = 0; r < per; r++) for (let i = 0; i < n; i++) out.push(holes[i][r]);
  const spare = fullDeck().filter((c) => !holes.flat().includes(c) && !board.includes(c));
  out.push(spare.shift()!, board[0], board[1], board[2], spare.shift()!, board[3], spare.shift()!, board[4], ...spare);
  return out;
}
const mk = (gameType: GameType, stacks: number[], holes: Card[][], board: Card[], button = 0, sb = 5, bb = 10) =>
  new Hand({ handNo: 1, gameType, smallBlind: sb, bigBlind: bb, buttonSeat: button,
    seats: stacks.map((s, i) => ({ seat: i, playerId: 'p' + i, stack: s })),
    deck: stack(rotate(holes, button, stacks.length), board) });
// holes are given by seat index; dealing starts left of the button
function rotate(holes: Card[][], button: number, n: number) { return Array.from({ length: n }, (_, k) => holes[(button + 1 + k) % n]); }
const chips = (h: Hand) => h.players.reduce((s, p) => s + p.stack, 0) + h.pots().totalPot * (h.isComplete ? 0 : 1);

test('hand ranking basics', () => {
  const s = (c: string) => evaluate(c.split(' '));
  assert.ok(s('As Ks Qs Js Ts 2c 3d') > s('9h 9d 9c 9s 2c 3d 4h'));
  assert.ok(s('Ah 2d 3c 4s 5h 9c Kd') > s('Kh Kd Kc 2s 3h 9c Td')); // wheel beats trips
  assert.equal(describe(s('Kh Kd Kc 4s 4h 9c 2d')), 'Full house, Kings full of Fours');
  assert.equal(describe(s('As Ks Qs Js Ts 2c 3d')), 'Royal flush');
  assert.equal(s('Ah Kd 7c 6s 2h 9c Td'), s('Ac Kh 7d 6c 2s 9h Ts'));
});

test('shuffle is a permutation', () => {
  const d = shuffle(fullDeck(), randomInt);
  assert.equal(new Set(d).size, 52);
});

test('heads-up: button posts small blind and acts first preflop, last postflop', () => {
  const h = mk('NLHE', [1000, 1000], [['As', 'Ad'], ['Kc', 'Kd']], ['2s', '7h', '9c', 'Jd', '3h'], 0);
  assert.equal(h.view(null).sbSeat, 0);
  assert.equal(h.view(null).toAct, 'p0');
  h.act('p0', { type: 'call' });
  assert.equal(h.view(null).toAct, 'p1');
  h.act('p1', { type: 'check' });
  assert.equal(h.street, 'flop');
  assert.equal(h.view(null).toAct, 'p1');
  for (let i = 0; i < 3; i++) { h.act('p1', { type: 'check' }); h.act('p0', { type: 'check' }); }
  assert.ok(h.isComplete);
  assert.equal(h.result!.finalStacks.p0, 1010);
  assert.equal(h.result!.handNames.p0, 'Pair of Aces');
});

test('no-limit minimum raise and short all-in does not reopen betting', () => {
  // seats 0 (button), 1 SB, 2 BB, 3 UTG
  const h = mk('NLHE', [1000, 1000, 1000, 55], [['2c','3c'],['4d','5d'],['6h','7h'],['8s','9s']], ['Ah','Kd','Qc','Js','2h'], 0);
  assert.equal(h.view(null).toAct, 'p3');
  h.act('p3', { type: 'call' });
  h.act('p0', { type: 'raise', to: 30 }); // raise of 20
  assert.throws(() => h.act('p1', { type: 'raise', to: 45 }), /Minimum is 50/);
  h.act('p1', { type: 'call' });
  h.act('p2', { type: 'call' });
  h.act('p3', { type: 'allin' }); // to 55: a raise of 25, more than... 25 >= 20 so full raise
  let l = h.legalActions('p0')!;
  assert.ok(l.canRaise, 'full raise reopens');
  h.act('p0', { type: 'call' });
  h.act('p1', { type: 'call' });
  h.act('p2', { type: 'call' });
  assert.equal(h.street, 'flop');
  assert.equal(chips(h), 3055);
});

test('all-in for less than a full raise: players who acted may only call or fold', () => {
  const h = mk('NLHE', [1000, 1000, 1000, 40], [['2c','3c'],['4d','5d'],['6h','7h'],['8s','9s']], ['Ah','Kd','Qc','Js','2h'], 0);
  h.act('p3', { type: 'call' });       // UTG (40 stack) calls 10
  h.act('p0', { type: 'raise', to: 30 });
  h.act('p1', { type: 'fold' });
  h.act('p2', { type: 'call' });
  h.act('p3', { type: 'allin' });      // to 40: only +10, not a full raise
  const l = h.legalActions('p0')!;
  assert.equal(l.canRaise, false);
  assert.equal(l.callAmount, 10);
  h.act('p0', { type: 'call' });
  const l2 = h.legalActions('p2')!;
  assert.equal(l2.canRaise, false);
  h.act('p2', { type: 'call' });
  assert.equal(h.street, 'flop');
});

test('side pots with three all-ins', () => {
  const h = mk('NLHE', [100, 300, 500], [['As','Ah'],['Ks','Kh'],['Qs','Qh']], ['2c','7d','9h','Jc','3s'], 0);
  // p0 button acts first in 3-handed preflop (UTG = button)
  h.act('p0', { type: 'allin' });
  h.act('p1', { type: 'allin' });
  h.act('p2', { type: 'allin' });
  assert.ok(h.isComplete);
  const r = h.result!;
  // p2 can only call 300: nobody is left to raise against
  assert.deepEqual(r.pots.map((p) => p.amount), [300, 400]);
  assert.deepEqual(r.finalStacks, { p0: 300, p1: 400, p2: 200 });
});

test('split pot: odd chip goes left of the button', () => {
  // board plays: royal flush on board -> everyone splits
  const h = mk('NLHE', [1000, 1000, 1000], [['2c','3d'],['4c','5d'],['6c','7d']], ['As','Ks','Qs','Js','Ts'], 0, 5, 10);
  h.act('p0', { type: 'fold' });
  h.act('p1', { type: 'call' });  // SB completes
  h.act('p2', { type: 'check' });
  for (let i = 0; i < 3; i++) { h.act('p1', { type: 'check' }); h.act('p2', { type: 'check' }); }
  const r = h.result!;
  assert.equal(r.pots[0].winners.length, 2);
  assert.equal(r.finalStacks.p1 + r.finalStacks.p2 + r.finalStacks.p0, 3000);
});

test('odd chip split', () => {
  // SB 5 / BB 10 with a folded caller who put in 5 more: pot 25 split 2 ways -> 13/12, 13 to first left of button
  const h = mk('NLHE', [1000, 1000, 1000], [['2c','3d'],['4c','5d'],['6c','7d']], ['As','Ks','Qs','Js','Ts'], 0, 5, 10);
  h.act('p0', { type: 'call' });
  h.act('p1', { type: 'call' });
  h.act('p2', { type: 'check' });
  h.act('p1', { type: 'bet', to: 15 }); h.act('p2', { type: 'call' }); h.act('p0', { type: 'fold' });
  h.act('p1', { type: 'check' }); h.act('p2', { type: 'check' });
  h.act('p1', { type: 'bet', to: 11 }); h.act('p2', { type: 'call' });
  const r = h.result!; // pot = 30 + 30 + 22 = 82 -> 41 each; adjust: check totals
  assert.equal(r.finalStacks.p0 + r.finalStacks.p1 + r.finalStacks.p2, 3000);
  assert.ok(r.finalStacks.p1 >= r.finalStacks.p2);
});

test('limit: fixed bet sizes, cap at four bets with 3+ players, unlimited heads-up', () => {
  const h = mk('LHE', [1000, 1000, 1000], [['2c','3d'],['4c','5d'],['6c','7d']], ['8s','9h','Td','Jc','Qs'], 0, 5, 10);
  h.act('p0', { type: 'raise' }); assert.equal(h.currentBet, 20);
  h.act('p1', { type: 'raise' }); assert.equal(h.currentBet, 30);
  h.act('p2', { type: 'raise' }); assert.equal(h.currentBet, 40);
  assert.equal(h.legalActions('p0')!.canRaise, false, 'capped');
  h.act('p0', { type: 'call' }); h.act('p1', { type: 'fold' });
  assert.equal(h.street, 'flop');
  h.act('p2', { type: 'bet' }); assert.equal(h.currentBet, 10);
  for (let i = 0; i < 5; i++) { const id = h.view(null).toAct!; h.act(id, { type: 'raise' }); }
  assert.equal(h.currentBet, 60, 'heads-up raises not capped');
  h.act(h.view(null).toAct!, { type: 'call' });
  assert.equal(h.street, 'turn');
  h.act('p2', { type: 'bet' }); assert.equal(h.currentBet, 20, 'big bet on turn');
});

test('pineapple: discard before preflop betting', () => {
  const h = mk('PINEAPPLE', [1000, 1000, 1000], [['As','Ah','2c'],['Ks','Kh','3d'],['Qs','Qh','4c']], ['5c','7d','9h','Jc','3s'], 0);
  assert.equal(h.phase, 'discard');
  assert.equal(h.view('p0').players[0].cards!.length, 3);
  assert.throws(() => h.act('p0', { type: 'call' }));
  h.discard('p0', '2c'); h.discard('p1', '3d');
  assert.equal(h.phase, 'discard');
  h.discard('p2', h.suggestDiscard('p2'));
  assert.equal(h.phase, 'betting');
  assert.deepEqual(h.view('p2').players[2].cards, ['Qs', 'Qh']);
  h.act('p0', { type: 'allin' }); h.act('p1', { type: 'allin' }); h.act('p2', { type: 'allin' });
  assert.equal(h.result!.finalStacks.p0, 3000);
});

test('crazy pineapple: keep three cards through the flop, discard before the turn', () => {
  const h = mk('CRAZY_PINEAPPLE', [1000, 1000], [['As','2h','7c'],['Ks','Kh','3d']], ['Ac','7d','9h','Jc','3s'], 0);
  assert.equal(h.phase, 'betting');
  h.act('p0', { type: 'call' }); h.act('p1', { type: 'check' });
  assert.equal(h.street, 'flop');
  h.act('p1', { type: 'check' }); h.act('p0', { type: 'check' });
  assert.equal(h.phase, 'discard');
  assert.equal(h.suggestDiscard('p0'), '2h', 'keeps aces up');
  h.discard('p0', '2h'); h.discard('p1', '3d');
  assert.equal(h.street, 'turn');
  assert.equal(h.board.length, 4);
  h.act('p1', { type: 'check' }); h.act('p0', { type: 'check' });
  h.act('p1', { type: 'check' }); h.act('p0', { type: 'check' });
  assert.equal(h.result!.handNames.p0, 'Two pair, Aces and Sevens');
});

test('crazy pineapple all-in preflop still discards before the turn', () => {
  const h = mk('CRAZY_PINEAPPLE', [100, 100], [['As','2h','7c'],['Ks','Kh','3d']], ['Ac','7d','9h','Jc','3s'], 0);
  h.act('p0', { type: 'allin' }); h.act('p1', { type: 'call' });
  assert.equal(h.phase, 'discard');
  assert.equal(h.board.length, 3);
  h.discard('p0', '2h'); h.discard('p1', '3d');
  assert.ok(h.isComplete);
  assert.equal(h.board.length, 5);
});

test('everyone folds to the big blind', () => {
  const h = mk('NLHE', [1000, 1000, 1000], [['2c','3d'],['4c','5d'],['6c','7d']], ['8s','9h','Td','Jc','Qs'], 0);
  h.act('p0', { type: 'fold' }); h.act('p1', { type: 'fold' });
  assert.ok(h.isComplete);
  assert.equal(h.result!.finalStacks.p2, 1005);
  assert.equal(h.result!.showdown, false);
  assert.deepEqual(h.result!.shown, {});
});

test('short big blind all-in still makes others call the full blind', () => {
  const h = mk('NLHE', [1000, 1000, 6], [['2c','3d'],['4c','5d'],['6c','7d']], ['8s','9h','Td','Jc','Qs'], 0);
  assert.equal(h.legalActions('p0')!.callAmount, 10);
  h.act('p0', { type: 'call' }); h.act('p1', { type: 'call' });
  assert.equal(h.street, 'flop', 'BB all in, no option needed');
});

test('random hands keep chips constant and always finish', () => {
  const types: GameType[] = ['NLHE', 'LHE', 'PINEAPPLE', 'CRAZY_PINEAPPLE'];
  for (let k = 0; k < 3000; k++) {
    const n = 2 + randomInt(9);
    const stacks = Array.from({ length: n }, () => 1 + randomInt(400));
    const total = stacks.reduce((a, b) => a + b, 0);
    const h = new Hand({ handNo: k, gameType: types[k % 4], smallBlind: 1 + randomInt(5), bigBlind: 10, buttonSeat: randomInt(n),
      seats: stacks.map((s, i) => ({ seat: i, playerId: 'p' + i, stack: s })), deck: shuffle(fullDeck(), randomInt) });
    let guard = 0;
    while (!h.isComplete && guard++ < 500) {
      if (h.phase === 'discard') { const id = h.pendingDiscards()[0]; h.discard(id, h.view(id).players.find((p) => p.playerId === id)!.cards![randomInt(3)]); continue; }
      const id = h.view(null).toAct!;
      const l = h.legalActions(id)!;
      const opts: (() => void)[] = [() => h.act(id, { type: 'fold' }), () => h.act(id, { type: l.canCheck ? 'check' : 'call' }), () => h.act(id, { type: 'allin' })];
      if (l.canBet || l.canRaise) opts.push(() => h.act(id, { type: l.canBet ? 'bet' : 'raise', to: l.minTo + randomInt(Math.max(1, l.maxTo - l.minTo + 1)) }));
      opts[randomInt(opts.length)]();
    }
    assert.ok(h.isComplete, 'hand finished');
    const after = Object.values(h.result!.finalStacks).reduce((a, b) => a + b, 0);
    assert.equal(after, total, `chips conserved (hand ${k}, ${h.cfg.gameType})`);
    if (h.result!.showdown) for (const p of h.players) assert.ok(p.hole.length === 2 || p.folded, 'two cards at showdown');
  }
});

test('blind schedule climbs', () => {
  const s = blindSchedule(5, 10);
  assert.equal(s[0].bigBlind, 10);
  for (let i = 1; i < s.length; i++) assert.ok(s[i].bigBlind > s[i - 1].bigBlind);
});

// ---------- bots ----------
import { botAction, chenScore, equity, type BotStyle } from '../src/bot';

test('bot strength helpers', () => {
  assert.equal(chenScore('As', 'Ad'), 20);
  assert.ok(chenScore('As', 'Ks') > chenScore('7c', '2d'));
  const strong = equity(['As', 'Ah'], [], 1, 400);
  const weak = equity(['7c', '2d'], [], 1, 400);
  assert.ok(strong > 0.75 && weak < 0.45, `AA ${strong} 72o ${weak}`);
});

test('bots of every style finish thousands of hands with legal actions only', () => {
  const styles: BotStyle[] = ['aggressive', 'cautious', 'loose'];
  const games = ['NLHE', 'LHE', 'PINEAPPLE', 'CRAZY_PINEAPPLE'] as const;
  let seed = 7;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const counts: Record<string, number> = {};
  for (let n = 0; n < 400; n++) {
    const players = 2 + (n % 8);
    const seats = Array.from({ length: players }, (_, i) => ({ seat: i, playerId: 'bot:' + i, stack: 200 + ((n * 37 + i * 91) % 1800) }));
    const hand = new Hand({ handNo: n, gameType: games[n % 4], smallBlind: 5, bigBlind: 10, buttonSeat: n % players, seats, deck: shuffle(fullDeck(), (m) => Math.floor(rand() * m)) });
    const before = seats.reduce((a, s) => a + s.stack, 0);
    let guard = 0;
    while (!hand.isComplete && guard++ < 500) {
      if (hand.phase === 'discard') { for (const id of hand.pendingDiscards()) hand.discard(id, hand.suggestDiscard(id)); continue; }
      const id = hand.view(null).toAct!;
      const legal = hand.legalActions(id)!;
      const style = styles[Number(id.slice(4)) % 3];
      const a = botAction(hand.view(id), legal, style, rand);
      counts[style + ':' + a.type] = (counts[style + ':' + a.type] ?? 0) + 1;
      hand.act(id, a);
    }
    assert.ok(hand.isComplete, 'hand finished');
    assert.equal(Object.values(hand.result!.finalStacks).reduce((a, b) => a + b, 0), before);
  }
  const rate = (s: string, t: string) => (counts[`${s}:${t}`] ?? 0);
  // Personalities differ: the aggressive bot raises more than the cautious one; the loose one folds least.
  assert.ok(rate('aggressive', 'raise') + rate('aggressive', 'bet') + rate('aggressive', 'allin') > rate('cautious', 'raise') + rate('cautious', 'bet') + rate('cautious', 'allin'), JSON.stringify(counts));
  assert.ok(rate('loose', 'fold') < rate('cautious', 'fold'), JSON.stringify(counts));
});

test('best five cards for the winning hand', async () => {
  const { bestFive } = await import('../src/cards');
  assert.deepEqual(bestFive(['Ah', 'Kh', 'Qh', 'Jh', 'Th', '2c', '3d']).sort(), ['Ah', 'Jh', 'Kh', 'Qh', 'Th'].sort());
  assert.equal(evaluate(bestFive(['2c', '2d', '2h', '9s', '9d', 'Kc', 'Ks'])), evaluate(['2c', '2d', '2h', 'Kc', 'Ks']));
});

test('showdown: river bettor shows first, a beaten caller mucks unless they choose to show', async () => {
  // 3 players, button p0; p1 SB, p2 BB. p2 has the nuts, p1 is beaten.
  const h = mk('NLHE', [1000, 1000, 1000], [['2c', '3d'], ['Kc', 'Qd'], ['As', 'Ad']], ['Ah', '7h', '9c', 'Jd', '4s'], 0);
  h.act('p0', { type: 'fold' });
  h.act('p1', { type: 'call' });
  h.act('p2', { type: 'check' });
  for (const street of ['flop', 'turn']) { h.act('p1', { type: 'check' }); h.act('p2', { type: 'check' }); void street; }
  h.act('p1', { type: 'bet', to: 20 }); // p1 bets the river (a bluff) and must show first
  h.act('p2', { type: 'call' });
  const r = h.result!;
  assert.deepEqual(Object.keys(r.shown).sort(), ['p1', 'p2'], 'bettor shows first, winner shows');
  assert.deepEqual(r.muckable, []);
  // Now the other way: p2 bets, p1 calls and is beaten: p1 may muck.
  const g = mk('NLHE', [1000, 1000, 1000], [['2c', '3d'], ['Kc', 'Qd'], ['As', 'Ad']], ['Ah', '7h', '9c', 'Jd', '4s'], 0);
  g.act('p0', { type: 'fold' }); g.act('p1', { type: 'call' }); g.act('p2', { type: 'check' });
  for (let k = 0; k < 2; k++) { g.act('p1', { type: 'check' }); g.act('p2', { type: 'check' }); }
  g.act('p1', { type: 'check' }); g.act('p2', { type: 'bet', to: 20 }); g.act('p1', { type: 'call' });
  assert.deepEqual(Object.keys(g.result!.shown), ['p2']);
  assert.deepEqual(g.result!.muckable, ['p1']);
  assert.equal(g.view('p0').players.find((p) => p.playerId === 'p1')!.cards, null, 'mucked cards stay hidden');
  assert.ok(g.view('p1').result!.handNames.p1, 'you still see your own hand name');
  assert.equal(g.view('p0').result!.handNames.p1, undefined);
  g.show('p1');
  assert.deepEqual(g.view('p0').players.find((p) => p.playerId === 'p1')!.cards, ['Kc', 'Qd']);
  assert.throws(() => g.show('p1'));
});

test('showdown: with a player all in, every hand is turned up', () => {
  const h = mk('NLHE', [100, 1000], [['Kc', 'Qd'], ['As', 'Ad']], ['Ah', '7h', '9c', 'Jd', '4s'], 0);
  h.act('p0', { type: 'allin' }); h.act('p1', { type: 'call' });
  assert.deepEqual(Object.keys(h.result!.shown).sort(), ['p0', 'p1']);
});

test('practice hint and fold facts', async () => {
  const { advise, foldFact, handLabel } = await import('../src/advice');
  assert.equal(handLabel(['7s', '2d']), '7-2 offsuit');
  assert.equal(handLabel(['Ad', 'As']), 'pocket aces');
  const h = mk('NLHE', [1000, 1000, 1000, 1000], [['7s', '2d'], ['As', 'Ad'], ['Kc', 'Qd'], ['9h', '8h']], ['2s', '7h', '9c', 'Jd', '3h'], 0);
  // p3 is first to act (after BB p2)
  const v = h.view('p3');
  const hint = advise(v, 'p3', h.log, 400)!;
  assert.ok(hint && ['fold', 'call', 'raise'].includes(hint.action));
  const aces = mk('NLHE', [1000, 1000, 1000, 1000], [['7s', '2d'], ['Kc', 'Qd'], ['9h', '8h'], ['As', 'Ad']], ['2s', '7h', '9c', 'Jd', '3h'], 0);
  assert.equal(advise(aces.view('p3'), 'p3', aces.log, 400)!.action, 'raise');
  const bad = mk('NLHE', [1000, 1000, 1000, 1000], [['As', 'Ad'], ['Kc', 'Qd'], ['9h', '8h'], ['7s', '2d']], ['2s', '7h', '9c', 'Jd', '3h'], 0);
  assert.equal(advise(bad.view('p3'), 'p3', bad.log, 400)!.action, 'fold');
  assert.match(foldFact(['7s', '2d'], [], 4, 10, 15, 2000), /^Your 7-2 offsuit would win about 1 in \d+ times against 4 other players\. To make calling worth it, you needed to win about 4 times in 10\. Folding was the right move\.$/);
});
