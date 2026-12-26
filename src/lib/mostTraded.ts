import type { League } from './prices.ts';
import { kindOf } from './marketIndex.ts';
type Priced = League['items'][number];

export interface Row { item: Priced; kind: string; /** Place among all items, from 1. */ rank: number; /** Part of all trade, 0 to 1. */ share: number; /** Place and part within its category. */ kindRank: number; kindShare: number; /** Roughly how many changed hands. */ units: number }
export interface Kind { kind: string; count: number; v: number; share: number; top: Priced; topShare: number; /** Fewest items that make up half of the category's trade. */ half: number }

/** How many of the largest values it takes to reach half of their sum. Expects the largest first. */
export function halfOf(values: number[]) {
  const half = values.reduce((a, b) => a + b, 0) / 2;
  let sum = 0, n = 0;
  while (n < values.length && sum < half) sum += values[n++];
  return n;
}

/** Items and categories by the value traded, largest first. Items without any recorded trade are left out. */
export function mostTraded(items: Priced[]) {
  const list = items.filter((i) => i.v > 0).sort((a, b) => b.v - a.v || a.n.localeCompare(b.n)), total = list.reduce((n, i) => n + i.v, 0);
  const by = new Map<string, Priced[]>();
  for (const i of list) by.set(kindOf(i), [...(by.get(kindOf(i)) ?? []), i]);
  const kinds: Kind[] = [...by].map(([kind, own]) => {
    const v = own.reduce((n, i) => n + i.v, 0);
    return { kind, count: own.length, v, share: v / total, top: own[0], topShare: own[0].v / v, half: halfOf(own.map((i) => i.v)) };
  }).sort((a, b) => b.v - a.v);
  const sum = new Map(kinds.map((k) => [k.kind, k.v])), seen = new Map<string, number>();
  const rows: Row[] = list.map((item, i) => {
    const kind = kindOf(item), kindRank = (seen.get(kind) ?? 0) + 1;
    seen.set(kind, kindRank);
    return { item, kind, rank: i + 1, share: item.v / total, kindRank, kindShare: item.v / sum.get(kind)!, units: item.p > 0 ? item.v / item.p : 0 };
  });
  return { total, rows, kinds, half: halfOf(list.map((i) => i.v)) };
}
