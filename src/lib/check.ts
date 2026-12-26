import { findMod, type Item, type ItemMod } from './item.ts';
import type { ItemClass } from './mods.ts';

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
export function checkItem(item: Item, known: Known | null): Checked[] {
  return item.mods.map((m) => ({ m, hit: known && item.rarity !== 'unique' ? findMod(m, known.group, known.data, item.level) : null, estimated: false }));
}
