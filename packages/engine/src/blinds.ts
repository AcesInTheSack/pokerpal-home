import type { BlindLevel } from './protocol';

const NICE = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800,
  1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 15000, 20000, 25000, 30000, 40000, 50000, 60000, 80000, 100000];

const roundNice = (x: number) => NICE.reduce((best, v) => (Math.abs(v - x) < Math.abs(best - x) ? v : best), NICE[0]);

/** Tournament blind schedule: starts at the chosen blinds and grows about 1.5x per level. */
export function blindSchedule(smallBlind: number, bigBlind: number, levels = 30): BlindLevel[] {
  const out: BlindLevel[] = [{ level: 1, smallBlind, bigBlind }];
  let bb = bigBlind;
  for (let i = 2; i <= levels; i++) {
    let next = roundNice(bb * 1.5);
    if (next <= bb) next = NICE.find((v) => v > bb) ?? bb * 2;
    bb = next;
    out.push({ level: i, smallBlind: Math.max(1, Math.floor(bb / 2)), bigBlind: bb });
  }
  return out;
}
