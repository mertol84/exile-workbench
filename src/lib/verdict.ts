import type { Checked, Known } from './check.ts';
import { limitFor } from './mods.ts';
import type { Item } from './item.ts';

export type Level = 'strong' | 'middling' | 'weak';
export interface Rating {
  /** Null when the modifier only comes in one tier, which says nothing about how good it is. */
  level: Level | null;
  /** Tiers counted from the lowest: where this one sits, the highest the item level allows, and how many exist. */
  at: number; reach: number; of: number;
  /** Text of the best tier this item level allows, or null when the modifier already has it. */
  best: string | null;
  /** Item level needed for the next tier up, when only the item level stands in the way. */
  needs: number | null;
}
/** Strong is the top third of the tiers this item level allows, weak the bottom third. Null when there is no tier to go by. */
export function rate({ hit }: Checked, known: Known | null): Rating | null {
  const tiers = hit && known?.group.families.find((f) => f.tiers.includes(hit.id))?.tiers;
  if (!hit || !known || !tiers) return null;
  const at = tiers.indexOf(hit.id) + 1, reach = Math.max(at, tiers.indexOf(hit.best) + 1), of = tiers.length;
  return {
    level: of === 1 ? null : at * 3 > reach * 2 ? 'strong' : at * 3 <= reach ? 'weak' : 'middling', at, reach, of,
    best: reach > at ? known.data.mods[hit.best].t : null, needs: reach === at && at < of ? known.data.mods[tiers[at]].l : null,
  };
}

export const listed = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? '');
/** One line for the whole item, named after whichever level more than half of the rated modifiers share. Null when none has a level. */
export function verdict(ratings: (Rating | null)[]): { level: Level | 'mixed'; title: string; counts: string } | null {
  const levels = ratings.flatMap((r) => r?.level ?? []);
  if (!levels.length) return null;
  const count = (l: Level) => levels.filter((x) => x === l).length, all = (['strong', 'middling', 'weak'] as const).filter(count);
  const level = all.find((l) => count(l) * 2 > levels.length) ?? 'mixed';
  const title = `${all.length > 1 && level !== 'mixed' ? 'mostly ' : ''}${level} modifier${levels.length > 1 ? 's' : ''}`;
  return { level, title: title[0].toUpperCase() + title.slice(1), counts: listed(all.map((l) => `${count(l)} ${l}`)) };
}

export type Affix = 'prefix' | 'suffix';
/** Most prefixes, and most suffixes, this item can have. Null when it cannot be told. */
export const capFor = (item: Item, known: Known | null) => (!known ? null : item.rarity === 'rare' ? limitFor(known.file) : item.rarity === 'magic' ? 1 : null);
/** Open slots of each kind. Null when unknown, which includes text without modifier details, where the count cannot be trusted. */
export function openSlots(item: Item, checked: Checked[], known: Known | null): Record<Affix, number> | null {
  const cap = capFor(item, known);
  if (cap === null || !item.advanced) return null;
  const free = (affix: Affix) => Math.max(0, cap - checked.filter((c) => c.m.affix === affix).length);
  return { prefix: free('prefix'), suffix: free('suffix') };
}

export const KINDS = ['Resistances', 'Life, mana and defences', 'Damage and speed', 'Attributes', 'Other'] as const;
export function kindOf(text: string): (typeof KINDS)[number] {
  if (/\b(Map|Area|Monsters?|Waystones?|Bosses|Allies|Minions?|Companions)\b(?! of Effect)/.test(text)) return 'Other';
  if (/Penetrates|(increased|more|adds|extra)\b.*\bdamage\b|damage as extra|critical|(attack|cast|projectile|reload) speed|level of all|accuracy/i.test(text)) return 'Damage and speed';
  if (/resistance/i.test(text)) return 'Resistances';
  if (/to (Strength|Dexterity|Intelligence|all Attributes)/.test(text)) return 'Attributes';
  if (/\b(life|mana|energy shield|armour|evasion|block|stun threshold|spirit)\b/i.test(text) && !/^Break/.test(text)) return 'Life, mana and defences';
  return 'Other';
}
/** The best tier of each modifier that could still go in an open slot, grouped so a long list can be scanned. */
export function optionsFor(affix: Affix, item: Item, checked: Checked[], known: Known) {
  const { mods } = known.data, taken = new Set(checked.flatMap((c) => (c.hit ? mods[c.hit.id].g : [])));
  const texts = known.group.families.filter((f) => f.affix === affix).flatMap((f) => {
    const id = f.tiers.filter((t) => mods[t].l <= (item.level ?? 100)).at(-1);
    return id && !mods[id].g.some((g) => taken.has(g)) ? [mods[id].t.replace(/\n/g, ', ')] : [];
  });
  return KINDS.map((kind) => ({ kind, texts: texts.filter((t) => kindOf(t) === kind) })).filter((k) => k.texts.length);
}
