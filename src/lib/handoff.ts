import type { Checked, Known } from './check.ts';
import { filesFor, type Item } from './item.ts';
import type { ItemClass } from './mods.ts';

export interface ToUpgrade { name: string; text: string }
/** `guessed` is true when the text did not name the modifiers. `missed` counts named ones that are not in the data. */
export interface ToCrafting { file: string; base: string; level: number | null; ids: string[]; guessed: boolean; missed: number }
interface Handoffs { upgrade: ToUpgrade; crafting: ToCrafting }

/** What each tool would receive, or null when it makes no sense for this item. */
export function handoffs(text: string, item: Item, known: Known | null, checked: Checked[], classes: { name: string; file: string }[]) {
  const files = filesFor(item, classes), affixes = checked.filter((c) => c.m.affix !== 'other' && !c.estimated);
  const upgrade: ToUpgrade | null = files.length && !files.some((f) => /jewel|flask|charm|waystone|tablet|relic/.test(f)) ? { name: item.name, text } : null;
  const crafting: ToCrafting | null = known && !item.locked && item.rarity !== 'unique' ? {
    file: known.file, base: known.base, level: item.level, ids: affixes.flatMap((c) => (c.hit ? [c.hit.id] : [])),
    guessed: checked.some((c) => c.estimated) || (!item.advanced && item.rarity !== 'normal'), missed: affixes.filter((c) => !c.hit).length,
  } : null;
  return { upgrade, crafting };
}
/** The modifiers Crafting would let you add one by one: on this base, within the item level and limits, none clashing. */
export function fit(ids: string[], group: ItemClass['groups'][number], mods: ItemClass['mods'], level: number, limit: number | null) {
  const out: string[] = [], taken = new Set<string>(), count = { prefix: 0, suffix: 0 };
  for (const id of ids) {
    const affix = group.families.find((f) => f.tiers.includes(id))?.affix;
    if (!affix || mods[id].l > level || (limit !== null && count[affix] >= limit) || mods[id].g.some((g) => taken.has(g))) continue;
    out.push(id); count[affix]++;
    for (const g of mods[id].g) taken.add(g);
  }
  return out;
}
const some = (n: number) => `${n} modifier${n === 1 ? '' : 's'}`;
/** What Crafting says on arrival. */
export function arrival(h: ToCrafting, added: number) {
  const left = h.missed + h.ids.length - added;
  return [`Filled in from Item check: ${h.base}${h.level ? `, item level ${h.level}` : ''}${added ? `, with ${some(added)}` : ''}.`,
    h.guessed && 'Modifiers with estimated tiers were left out.', left > 0 && `${some(left)} could not be added, because Crafting does not list ${left === 1 ? 'it' : 'them'} for this item.`].filter(Boolean).join(' ');
}

// Kept for this tab only, so an item never appears in a web address or turns up in another visit.
const key = (to: keyof Handoffs) => `handoff-${to}`;
export function send<K extends keyof Handoffs>(to: K, value: Handoffs[K]) {
  try { sessionStorage.setItem(key(to), JSON.stringify(value)); } catch { /* storage blocked: the page still opens, just empty */ }
}
export function peek<K extends keyof Handoffs>(to: K): Handoffs[K] | null {
  try { return JSON.parse(sessionStorage.getItem(key(to)) ?? 'null'); } catch { return null; }
}
/** Reads what was sent and forgets it, so a refresh does not bring it back. */
export function take<K extends keyof Handoffs>(to: K) {
  const value = peek(to);
  try { sessionStorage.removeItem(key(to)); } catch { /* storage blocked: nothing was kept */ }
  return value;
}
