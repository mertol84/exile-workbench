import type { Family, ItemClass } from './mods.ts';
import { wordingOf } from './item.ts';

/** Low and high for each number in a modifier's text: "(1-4) to 9" gives [[1,4],[9,9]]. */
const ranges = (text: string) => [...text.matchAll(/\((-?[\d.]+)[-–](-?[\d.]+)\)|\d+(?:\.\d+)?/g)].map((m) => {
  const a = Number(m[1] ?? m[0]), b = Number(m[2] ?? m[0]);
  return [Math.min(a, b), Math.max(a, b)];
});
export interface Estimate { tier: number; of: number; /** Text of the best tier this item level allows, or null when the line already reaches it. */ best: string | null }
const middle = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** `at` is the best tier the line reaches and `top` the best the item level allows (-1 for none), both counted from the lowest. */
export interface Place { family: Family; at: number; top: number; /** The numbers lie between the lowest and highest roll of the family. */ within: boolean; /** Lower than any tier can roll. */ under: boolean }
/**
 * Every family one line could belong to. Modifiers that add several lines are skipped, because their share of a
 * combined line cannot be told apart.
 */
export function places(line: string, group: ItemClass['groups'][number], data: ItemClass, level = 100): Place[] {
  const want = wordingOf(line), value = middle(ranges(line).map(([v]) => v)), text = (id: string) => data.mods[id].t;
  return group.families.flatMap((family) => {
    const { tiers } = family;
    if (text(tiers[0]).includes('\n') || !tiers.some((id) => wordingOf(text(id)) === want)) return [];
    // The best tier whose lowest roll this line reaches. Damage ranges are compared by their average.
    let at = 0;
    if (Number.isNaN(value)) at = tiers.findIndex((id) => wordingOf(text(id)) === want); // "an additional", with no number
    else tiers.forEach((id, i) => { if (value >= middle(ranges(text(id)).map(([a]) => a))) at = i; });
    const under = value < middle(ranges(text(tiers[0])).map(([a]) => a)), over = value > middle(ranges(text(tiers.at(-1)!)).map(([, b]) => b));
    return [{ family, at, top: tiers.findLastIndex((id) => data.mods[id].l <= level), within: !under && !over, under }];
  });
}
/** Estimates the tier of one line from its numbers. Null when nothing fits. */
export function estimate(line: string, group: ItemClass['groups'][number], data: ItemClass, level = 100): Estimate | null {
  const p = /\d/.test(line) ? places(line, group, data, level)[0] : undefined;
  if (!p) return null;
  const { tiers } = p.family;
  return { tier: tiers.length - p.at, of: tiers.length, best: p.top > p.at ? data.mods[tiers[p.top]].t : null };
}
/** 0 for the lowest tier, 100 for the best. */
export const strength = (e: Estimate) => (e.of === 1 ? 100 : Math.round((1 - (e.tier - 1) / (e.of - 1)) * 100));
