import type { Counts } from './economy.ts';
export interface Share { items: Counts; value: number }
/** Past this many of one item, the bulk is dealt evenly and only the rest is used to even out the shares. */
const LOOSE = 1000;

/**
 * Deals whole items to players so the shares are worth as close to the same as the items allow.
 * The most valuable items go first, each to whoever has the least so far. Items without a price are left out.
 */
export function shareOut(counts: Counts, prices: Map<string, number>, players: number): Share[] {
  const out: Share[] = Array.from({ length: Math.max(1, Math.floor(players)) }, () => ({ items: {}, value: 0 }));
  const give = (s: Share, n: string, q: number, p: number) => { if (q > 0) { s.items[n] = (s.items[n] ?? 0) + q; s.value += q * p; } };
  const stacks = Object.entries(counts).flatMap(([n, q]) => { const p = prices.get(n); return p !== undefined && q >= 1 ? [{ n, q: Math.floor(q), p }] : []; })
    .sort((a, b) => b.p - a.p || a.n.localeCompare(b.n));
  for (const { n, q, p } of stacks) {
    const even = Math.max(0, Math.floor((q - LOOSE) / out.length));
    for (const s of out) give(s, n, even, p);
    for (let left = q - even * out.length; left > 0; left--) give(out.reduce((low, s) => (s.value < low.value - 1e-9 ? s : low)), n, 1, p);
  }
  return out;
}
