/** Cards are two-character strings: rank (23456789TJQKA) + suit (s h d c), e.g. "As", "Td". */
export type Card = string;

export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';

export function fullDeck(): Card[] {
  const d: Card[] = [];
  for (const r of RANKS) for (const s of SUITS) d.push(r + s);
  return d;
}

/** A source of uniform random integers in [0, max). The server passes crypto.randomInt. */
export type RandomInt = (max: number) => number;

/** Fisher–Yates shuffle driven by the supplied RNG (the server uses a CSPRNG). */
export function shuffle(deck: Card[], randomInt: RandomInt): Card[] {
  const d = deck.slice();
  for (let i = d.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

const rankOf = (c: Card) => RANKS.indexOf(c[0]);
const suitOf = (c: Card) => SUITS.indexOf(c[1]);

export const CATEGORY_NAMES = [
  'High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight',
  'Flush', 'Full house', 'Four of a kind', 'Straight flush',
];
const PLURAL = ['Twos', 'Threes', 'Fours', 'Fives', 'Sixes', 'Sevens', 'Eights', 'Nines', 'Tens', 'Jacks', 'Queens', 'Kings', 'Aces'];
const SINGLE = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];

function straightHigh(mask: number): number {
  for (let h = 12; h >= 3; h--) {
    let ok = true;
    for (let k = 0; k < 5; k++) {
      const r = h - k < 0 ? 12 : h - k;
      if (!((mask >> r) & 1)) { ok = false; break; }
    }
    if (ok) return h;
  }
  return -1;
}

const pack = (cat: number, ks: number[]) => {
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 16 + (ks[i] ?? 0);
  return v;
};

/** Scores the best 5-card hand from 5 to 7 cards. Higher is better; equal means a split. */
export function evaluate(cards: Card[]): number {
  const cnt = new Array(13).fill(0), suitMask = [0, 0, 0, 0], suitCnt = [0, 0, 0, 0];
  let mask = 0;
  for (const c of cards) {
    const r = rankOf(c), s = suitOf(c);
    cnt[r]++; suitCnt[s]++; suitMask[s] |= 1 << r; mask |= 1 << r;
  }
  let flush: number | undefined;
  for (let s = 0; s < 4; s++) if (suitCnt[s] >= 5) {
    const h = straightHigh(suitMask[s]);
    if (h >= 0) return pack(8, [h]);
    const ks: number[] = [];
    for (let r = 12; r >= 0 && ks.length < 5; r--) if ((suitMask[s] >> r) & 1) ks.push(r);
    flush = pack(5, ks);
  }
  const groups: [number, number][] = [];
  for (let r = 12; r >= 0; r--) if (cnt[r]) groups.push([cnt[r], r]);
  groups.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const kick = (ex: number[], n: number) => {
    const o: number[] = [];
    for (let r = 12; r >= 0 && o.length < n; r--) if (cnt[r] && !ex.includes(r)) o.push(r);
    return o;
  };
  const [g0, g1] = groups;
  if (g0[0] === 4) return pack(7, [g0[1], ...kick([g0[1]], 1)]);
  if (g0[0] === 3 && g1 && g1[0] >= 2) return pack(6, [g0[1], g1[1]]);
  if (flush !== undefined) return flush;
  const sh = straightHigh(mask);
  if (sh >= 0) return pack(4, [sh]);
  if (g0[0] === 3) return pack(3, [g0[1], ...kick([g0[1]], 2)]);
  if (g0[0] === 2 && g1 && g1[0] === 2) return pack(2, [g0[1], g1[1], ...kick([g0[1], g1[1]], 1)]);
  if (g0[0] === 2) return pack(1, [g0[1], ...kick([g0[1]], 3)]);
  return pack(0, kick([], 5));
}

export const categoryOf = (score: number) => Math.floor(score / 16 ** 5);

/** Plain-English name for a scored hand, e.g. "Full house, Kings full of Fours". */
export function describe(score: number): string {
  const c = categoryOf(score);
  const t = Math.floor(score / 16 ** 4) % 16, s = Math.floor(score / 16 ** 3) % 16;
  switch (c) {
    case 0: return `${SINGLE[t]} high`;
    case 1: return `Pair of ${PLURAL[t]}`;
    case 2: return `Two pair, ${PLURAL[t]} and ${PLURAL[s]}`;
    case 3: return `Three ${PLURAL[t]}`;
    case 4: return `Straight, ${SINGLE[t]} high`;
    case 5: return `Flush, ${SINGLE[t]} high`;
    case 6: return `Full house, ${PLURAL[t]} full of ${PLURAL[s]}`;
    case 7: return `Four ${PLURAL[t]}`;
    default: return t === 12 ? 'Royal flush' : `Straight flush, ${SINGLE[t]} high`;
  }
}

/** The five cards (out of 5 to 7) that make the best hand. */
export function bestFive(cards: Card[]): Card[] {
  if (cards.length <= 5) return cards.slice();
  let bestScore = -1, bestCards: Card[] = [];
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const five = cards.filter((_, i) => i !== a && i !== b);
    if (five.length === 5) {
      const sc = evaluate(five);
      if (sc > bestScore) { bestScore = sc; bestCards = five; }
    } else {
      // 7+ cards beyond two removals: recurse on the remaining set.
      const sub = bestFive(five);
      const sc = evaluate(sub);
      if (sc > bestScore) { bestScore = sc; bestCards = sub; }
    }
  }
  return bestCards;
}
