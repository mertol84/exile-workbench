export type RuneKind = 'Rune' | 'SoulCore' | 'Idol' | 'AbyssalEye' | 'CongealedMist';
export interface RuneEntry { slot: string; s: string[]; /** Bonded lines, which only work with a certain Shaman passive. */ b?: string[] }
/** Something that goes in a socket: name, kind, required level, limit and what it does in each kind of item. */
export interface Rune { n: string; k: RuneKind; l?: number; m?: string; o: RuneEntry[] }
export const KINDS: [RuneKind, string][] = [['Rune', 'Rune'], ['SoulCore', 'Soul core'], ['Idol', 'Idol'], ['AbyssalEye', 'Abyssal eye'], ['CongealedMist', 'Congealed mist']];

const WORN = ['Helmet', 'Body Armour', 'Gloves', 'Boots'], RAISED = ['Tower Shield', 'Crest Shield'], SHIELDS = [...RAISED, 'Targe', 'Buckler'];
const SWORDS = ['One Hand Sword', 'Two Hand Sword'], MACES = ['One Hand Mace', 'Two Hand Mace'], CASTER = ['Wand', 'Staff', 'Sceptre'];
// The game's own glossary lists the martial and caster weapons, and the kinds of shield.
const MARTIAL = [...SWORDS, 'One Hand Axe', 'Two Hand Axe', ...MACES, 'Spear', 'Claw', 'Dagger', 'Quarterstaff', 'Flail', 'Bow', 'Crossbow', 'Talisman', 'Trap'];
export const SLOT_GROUPS: [string, string[]][] = [['Armour', WORN], ['Off hand', [...SHIELDS, 'Focus']], ['Martial weapons', MARTIAL], ['Caster weapons', CASTER]];
export const ITEM_SLOTS = SLOT_GROUPS.flatMap(([, list]) => list);
/** Categories that cover more than one kind of item. Every other category is one of ITEM_SLOTS. */
const COVERS: Record<string, string[]> = {
  All: ITEM_SLOTS, Armour: [...WORN, ...SHIELDS, 'Focus'], Shield: SHIELDS, 'Non-parrying Shields': RAISED, 'Buckler or Targe': ['Buckler', 'Targe'],
  'Martial Weapon': MARTIAL, 'Caster Weapon': CASTER, 'Wand or Staff': ['Wand', 'Staff'], 'Martial Or Caster Weapon': [...MARTIAL, ...CASTER], 'Martial Weapon Wand or Staff': [...MARTIAL, 'Wand', 'Staff'],
  Sword: SWORDS, 'Maces or Talisman': [...MACES, 'Talisman'], 'Crossbow Bow or Spear': ['Crossbow', 'Bow', 'Spear'], 'Quarterstaff or Spear': ['Quarterstaff', 'Spear'], 'One Hand Mace or Quarterstaff': ['One Hand Mace', 'Quarterstaff'],
};
/** The kinds of item a category from the data covers. Empty when the category is not known. */
export const covers = (category: string): string[] => COVERS[category] ?? (ITEM_SLOTS.includes(category) ? [category] : []);
/** What a rune does in one kind of item. A buckler with an entry of its own does not also get the one for shields. */
export const entriesFor = (r: Rune, slot: string) => r.o.filter((o) => covers(o.slot).includes(slot) && !(slot === 'Buckler' && o.slot === 'Shield' && r.o.some((x) => x.slot === 'Buckler')));

/** Joins lines the game wraps in the middle of a sentence. */
export const joined = (lines: string[]) => lines.reduce<string[]>((out, l) => (out.length && /^[a-z]/.test(l) ? [...out.slice(0, -1), `${out[out.length - 1]} ${l}`] : [...out, l]), []);
const NAMES: Record<string, string> = { All: 'Any equipment', 'Martial Or Caster Weapon': 'Any weapon', 'Martial Weapon Wand or Staff': 'Martial weapon, wand or staff', 'Crossbow Bow or Spear': 'Crossbow, bow or spear', 'Maces or Talisman': 'Mace or talisman', 'Non-parrying Shields': 'Tower or crest shield' };
/** A category as it reads on the page. */
export const slotName = (category: string) => NAMES[category] ?? category[0] + category.slice(1).toLowerCase();
/** "1" is one of this rune, and "1 Ancient Augment" one of all runes of that type. */
export const limitText = (m: string) => (/^\d+$/.test(m) ? `Limit ${m}` : `Limit ${m.replace(/^(\d+) /, '$1 of type ')}`);

/** Runes that fit the slot and kind and have every word in their name, their slot or one of the lines shown. Entries that do not fit are dropped. */
export function findRunes(runes: Rune[], { q = '', slot = '', kind = '' }: { q?: string; slot?: string; kind?: string }) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return runes.flatMap((r) => {
    if (kind && r.k !== kind) return [];
    const fits = slot ? entriesFor(r, slot) : r.o, has = (text: string) => { const t = text.toLowerCase(); return words.every((w) => t.includes(w)); };
    if (!fits.length) return [];
    // A name match keeps every entry. Otherwise all words must be about the same entry, so "cold gloves" finds what gives cold in gloves.
    const o = has(r.n) ? fits : fits.filter((x) => has([r.n, slotName(x.slot), ...x.s, ...(x.b ?? [])].join(' ')));
    return o.length ? [{ ...r, o }] : [];
  });
}
