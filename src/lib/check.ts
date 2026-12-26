import { findMod, type Item, type ItemMod } from './item.ts';
import type { ItemClass } from './mods.ts';
import { places } from './review.ts';
import { modLines } from './swap.ts';

/** The modifier data for an item's base. */
export interface Known { file: string; data: ItemClass; base: string; group: ItemClass['groups'][number] }
/** The data once loaded, why there is none, or null while loading. */
export type Found = Known | 'none' | 'failed' | null;
export interface Checked {
  m: ItemMod;
  /** Where the modifier sits in the data. Tier 1 is best. `best` is the best one this item level allows. Null when not found. */
  hit: { id: string; tier: number; of: number; best: string } | null;
  /** True when the tier is worked out from the numbers because the text did not name the modifier. */
  estimated: boolean;
}
const MARK = / \(([a-z ]+)\)$/;
/** Text copied with plain Ctrl+C lists the modifiers without naming them, so their tiers come from the numbers. */
function estimated(item: Item, known: Known | null): Checked[] {
  const rolled = known && (item.rarity === 'rare' || item.rarity === 'magic') ? known : null;
  const find = (line: string) => (rolled ? places(line, rolled.group, rolled.data, item.level ?? 100) : []);
  const from = item.marked.findIndex((l) => /^item level:/i.test(l)) + 1;
  return item.marked.slice(from).flatMap((raw) => {
    // modLines wants a number, but a few modifiers have none, such as "Loads an additional bolt".
    const text = modLines({ ...item, lines: [raw.replace(/ — Unscalable Value$/, '')] })[0] ?? (MARK.test(raw) || find(raw).length ? raw : '');
    if (!text || /^[a-z ]+: [\d+]/i.test(text)) return [];
    const mark = text.match(MARK)?.[1], line = text.replace(MARK, ''), fixed = /implicit|rune|enchant/.test(mark ?? '');
    const all = fixed ? [] : find(line), p = all.find((x) => x.within) ?? all[0], affix = p?.family.affix ?? 'other';
    const label = [mark, p && affix].filter(Boolean).join(' '), tiers = p?.family.tiers ?? [];
    // A line above what the item level allows is two modifiers added together, so it counts as the best allowed.
    const at = p && !p.under ? Math.min(p.at, p.top) : -1;
    return [{ m: { affix, label: label && label[0].toUpperCase() + label.slice(1), name: '', lines: [line], roll: null },
      hit: at < 0 ? null : { id: tiers[at], tier: tiers.length - at, of: tiers.length, best: tiers[p.top] }, estimated: true }];
  });
}
export function checkItem(item: Item, known: Known | null): Checked[] {
  if (!item.advanced) return estimated(item, known);
  return item.mods.map((m) => ({ m, hit: known && item.rarity !== 'unique' ? findMod(m, known.group, known.data, item.level) : null, estimated: false }));
}
