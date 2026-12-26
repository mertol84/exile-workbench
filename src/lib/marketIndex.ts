import type { League } from './prices.ts';
type Priced = League['items'][number];

/** The category an item is counted in. The game files essences under currency; here they stand on their own. */
export const kindOf = (i: { n: string; c: string }) => (i.c === 'StackableCurrency' && /\bEssence of /.test(i.n) ? 'Essence' : i.c);

/** Prices and history counted in another item, such as Divine Orb. Hours when either did not trade become null. Null when that item has no price. */
export function countedIn<T extends Priced>(items: T[], unit: string): T[] | null {
  const by = items.find((i) => i.n === unit);
  if (!by || !(by.p > 0)) return null;
  return items.map((i) => ({ ...i, p: i.p / by.p, h: i.h.map((v, k) => { const u = by.h[k]; return v && u ? v / u : null; }) }));
}

/** Position of the saved hour closest to `back` hours before the last one. The same hour that movers() compares with. */
export function hourBack(hours: number[], back: number) {
  const goal = hours[hours.length - 1] - back * 3600;
  return hours.reduce((best, h, i) => (Math.abs(h - goal) < Math.abs(hours[best] - goal) ? i : best), 0);
}

function middle(v: number[]) {
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * One line for a group of items. At each hour it takes every item's price against its own latest price and keeps the middle one,
 * so one expensive or jumpy item cannot move the group. The first hour it can show is 100.
 * Hours when fewer than half of the items have a price are null.
 */
export function indexLine(items: { p: number; h: (number | null)[] }[], length: number): (number | null)[] {
  const raw = Array.from({ length }, (_, t) => {
    // Logs, so that a price that doubled and one that halved cancel out.
    const seen = items.flatMap((i) => { const v = i.h[t]; return v && v > 0 && i.p > 0 ? [Math.log(v / i.p)] : []; });
    return seen.length && seen.length * 2 >= items.length ? Math.exp(middle(seen)) : null;
  });
  const first = raw.find((v) => v !== null);
  return raw.map((v) => (v === null || !first ? null : (v / first) * 100));
}

/** Percent change of a line from one hour to its last, or null when either is missing. */
export function changeSince(line: (number | null)[], at: number) {
  const was = line[at], now = line[line.length - 1];
  return was && now ? (now / was - 1) * 100 : null;
}

export interface Group<T> { kind: string; items: T[]; line: (number | null)[] }
/** The line of each category, counting only items with at least `minTraded` in the latest hour. */
export function groupLines<T extends Priced>(items: T[], length: number, minTraded: number): Group<T>[] {
  const by = new Map<string, T[]>();
  for (const i of items) if (i.v >= minTraded) by.set(kindOf(i), [...(by.get(kindOf(i)) ?? []), i]);
  return [...by].map(([kind, list]) => ({ kind, items: list, line: indexLine(list, length) }));
}
