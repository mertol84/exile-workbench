import type { ItemClass } from './mods.ts';
import { wordingOf } from './item.ts';

/** Low and high for each number in a modifier's text: "(1-4) to 9" gives [[1,4],[9,9]]. */
const ranges = (text: string) => [...text.matchAll(/\((-?[\d.]+)[-–](-?[\d.]+)\)|\d+(?:\.\d+)?/g)].map((m) => {
  const a = Number(m[1] ?? m[0]), b = Number(m[2] ?? m[0]);
  return [Math.min(a, b), Math.max(a, b)];
});
export interface Estimate { tier: number; of: number; /** Text of the best tier this item level allows, or null when the line already reaches it. */ best: string | null }
/**
 * Estimates the tier of one line from its numbers. Modifiers that add several lines are skipped, because their
 * share of a combined line cannot be told apart. Null when nothing fits.
 */
export function estimate(line: string, group: ItemClass['groups'][number], data: ItemClass, level = 100): Estimate | null {
  const want = wordingOf(line), mine = ranges(line).map(([v]) => v);
  if (!mine.length) return null;
  for (const f of group.families) {
    if (data.mods[f.tiers[0]].t.includes('\n') || !f.tiers.some((id) => wordingOf(data.mods[id].t) === want)) continue;
    const middle = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length, value = middle(mine);
    // The best tier whose lowest roll this line reaches. Damage ranges are compared by their average.
    let at = 0;
    f.tiers.forEach((id, i) => { if (value >= middle(ranges(data.mods[id].t).map(([a]) => a))) at = i; });
    const top = f.tiers.findLastIndex((id) => data.mods[id].l <= level);
    return { tier: f.tiers.length - at, of: f.tiers.length, best: top > at ? data.mods[f.tiers[top]].t : null };
  }
  return null;
}
/** 0 for the lowest tier, 100 for the best. */
export const strength = (e: Estimate) => (e.of === 1 ? 100 : Math.round((1 - (e.tier - 1) / (e.of - 1)) * 100));
