// What an item card shows: the numbers the game prints above the modifiers, worked out from the base type.
import type { Gear } from './pob.ts';

export interface BaseStat { n: string; l: number; /** Level, Strength, Dexterity, Intelligence. */ r: number[]; ar?: number; ev?: number; es?: number; bl?: number; d?: [number, number]; aps?: number; cr?: number; i?: string[] }
export type BaseStats = Record<string, BaseStat[]>;
export const GLYPHS = ['sword', 'axe', 'mace', 'spear', 'staff', 'wand', 'bow', 'crossbow', 'shield', 'focus', 'quiver', 'helmet', 'body', 'gloves', 'boots', 'belt', 'ring', 'amulet', 'flask', 'charm', 'jewel', 'item'] as const;
export type Glyph = (typeof GLYPHS)[number];
export interface Prop { label: string; value: string; /** Raised or lowered by quality or the item's own modifiers. */ changed: boolean; tint?: 'fire' | 'cold' | 'lightning' | 'chaos' }
export interface Card { cls: string; glyph: Glyph; props: Prop[]; requires: string; runes: string[]; implicits: string[]; mods: string[]; /** Corrupted, Mirrored and the like. */ marks: string[] }
export type FindBase = (g: Pick<Gear, 'name' | 'base'>) => { cls: string; base: BaseStat } | undefined;

const SINGLE: Record<string, string> = { Foci: 'Focus', Staves: 'Staff', Quarterstaves: 'Quarterstaff', Gloves: 'Gloves', Boots: 'Boots' };
const single = (cls: string) => SINGLE[cls] ?? cls.replace(/s$/, '');
/** Looks an item's base up by name. Magic items carry the base inside their name, so the longest base found wins. */
export function baseFinder(stats: BaseStats): FindBase {
  const byName = new Map<string, { cls: string; base: BaseStat }>();
  for (const [cls, list] of Object.entries(stats)) for (const base of list) byName.set(base.n, { cls: single(cls), base });
  return (g) => {
    const exact = byName.get(g.base) ?? byName.get(g.name);
    if (exact) return exact;
    let best: { cls: string; base: BaseStat } | undefined;
    for (const [name, hit] of byName) if (` ${g.base || g.name} `.includes(` ${name} `) && name.length > (best?.base.n.length ?? 0)) best = hit;
    return best;
  };
}

export interface Icons { /** Folder the pictures are loaded from. */ at: string; bases: Record<string, string>; uniques: Record<string, string>; /** Gems by name, under `art`. Missing in files written before gems were added. */ art?: string; gems?: Record<string, string>;
  /** Runes and other socketed things by name, under `at`. */ runes?: Record<string, string> }
const address = (root: string, path: string) => `${root}${path.split('/').map(encodeURIComponent).join('/')}.webp`;
/** The address of a rune's picture, or of anything else that goes in a socket. */
export const runeIcon = (icons: Icons, name: string) => (icons.runes?.[name] ? address(icons.at, icons.runes[name]) : undefined);
/** The address of a skill or support gem's picture. Every rank of a support shares one, so "Pierce II" finds "Pierce". */
export function gemIcon(icons: Icons, name: string) {
  const path = icons.gems?.[name] ?? icons.gems?.[name.replace(/ (?:I|II|III|IV|V)$/, '')];
  return path && icons.art ? `${icons.art}${path.split('/').map(encodeURIComponent).join('/')}.webp` : undefined;
}
/** The address of an item's picture: by name for uniques, otherwise by base. Undefined when the data has none. */
export function iconFinder(icons: Icons): (g: Pick<Gear, 'name' | 'base' | 'rarity'>) => string | undefined {
  const names = Object.keys(icons.bases).sort((a, b) => b.length - a.length);
  return (g) => {
    const text = ` ${g.base || g.name} `;
    const path = (/unique|relic/.test(g.rarity) ? icons.uniques[g.name] : undefined) ?? icons.bases[g.base] ?? icons.bases[g.name] ?? icons.bases[names.find((n) => text.includes(` ${n} `)) ?? ''];
    return path && `${icons.at}${path.split('/').map(encodeURIComponent).join('/')}.webp`;
  };
}

const BY_CLASS: [RegExp, Glyph][] = [[/sword|dagger|claw/i, 'sword'], [/axe/i, 'axe'], [/mace|flail|sceptre/i, 'mace'], [/spear/i, 'spear'], [/sta(ff|ves)/i, 'staff'], [/wand/i, 'wand'],
  [/crossbow/i, 'crossbow'], [/bow/i, 'bow'], [/shield|targe|buckler/i, 'shield'], [/foc/i, 'focus'], [/quiver/i, 'quiver'], [/helmet/i, 'helmet'], [/body/i, 'body'], [/glove/i, 'gloves'],
  [/boot/i, 'boots'], [/belt/i, 'belt'], [/ring/i, 'ring'], [/amulet/i, 'amulet'], [/flask/i, 'flask'], [/charm/i, 'charm'], [/jewel/i, 'jewel']];
/** The drawing for a slot: by the item's class when known, otherwise by where it is worn. */
export const glyphOf = (slot: string, cls = ''): Glyph => BY_CLASS.find(([re]) => re.test(cls))?.[1] ?? BY_CLASS.find(([re]) => re.test(slot))?.[1] ?? (slot === 'Weapon 1' ? 'sword' : slot === 'Weapon 2' ? 'shield' : 'item');

const MARK = /^(?:(?:twice )?corrupted|mirrored|sanctified|unidentified)$/i;
const DEFENCES = [['ar', 'Armour', /\bArmour\b/], ['ev', 'Evasion Rating', /\bEvasion\b/], ['es', 'Energy Shield', /\bEnergy Shield\b/]] as const;
const two = (n: number) => n.toFixed(2);

export function cardOf(g: Gear, find?: FindBase): Card {
  const hit = find?.(g), base = hit?.base, q = g.quality ?? 0;
  const kind = (k: string) => g.lines.filter((l, i) => (g.kinds?.[i] ?? '') === k && !MARK.test(l));
  /** Adds up the first number of every line that matches. Reduced counts as negative. */
  const sum = (re: RegExp) => g.lines.reduce((n, l) => { const m = l.match(re); return m ? n + Number(m[1]) * (/% reduced /.test(l) ? -1 : 1) : n; }, 0);
  const props: Prop[] = [];
  if (q) props.push({ label: 'Quality', value: `+${q}%`, changed: true });
  if (base?.bl) { const v = Math.round(base.bl * (1 + sum(/^(\d+)% (?:increased|reduced) Block chance$/i) / 100)); props.push({ label: 'Block chance', value: `${v}%`, changed: v !== base.bl }); }
  for (const [key, label, word] of DEFENCES) {
    const from = base?.[key], stated = g.stated?.[key];
    if (!from && !stated) continue;
    // The item's own modifiers: flat first, then every "increased" line that names this defence, then quality on top.
    const flat = sum(new RegExp(`^\\+(\\d+) to (?:maximum )?${label}$`, 'i'));
    const more = g.lines.reduce((n, l) => { const m = l.match(/^(\d+)% (increased|reduced) ((?:Armour|Evasion|Energy Shield)(?: Rating)?(?:(?:,| and) (?:Armour|Evasion|Energy Shield)(?: Rating)?)*)$/i); return m && word.test(m[3]) ? n + Number(m[1]) * (/reduced/i.test(m[2]) ? -1 : 1) : n; }, 0);
    const v = stated ?? Math.round(((from ?? 0) + flat) * (1 + more / 100) * (1 + q / 100));
    props.push({ label, value: v.toLocaleString('en'), changed: v !== from });
  }
  if (base?.d && base.aps) {
    const added: Record<string, [number, number]> = {};
    for (const l of g.lines) { const m = l.match(/^Adds (\d+) to (\d+) (Physical|Fire|Cold|Lightning|Chaos) Damage$/i); if (m) { const a = (added[m[3].toLowerCase()] ??= [0, 0]); a[0] += Number(m[1]); a[1] += Number(m[2]); } }
    const scale = (1 + sum(/^(\d+)% (?:increased|reduced) Physical Damage$/i) / 100) * (1 + q / 100), plus = added.physical ?? [0, 0];
    const phys = [Math.round((base.d[0] + plus[0]) * scale), Math.round((base.d[1] + plus[1]) * scale)];
    props.push({ label: 'Physical Damage', value: `${phys[0]}-${phys[1]}`, changed: phys[0] !== base.d[0] || phys[1] !== base.d[1] });
    for (const tint of ['fire', 'cold', 'lightning', 'chaos'] as const) if (added[tint]) props.push({ label: `${tint[0].toUpperCase()}${tint.slice(1)} Damage`, value: added[tint].join('-'), changed: true, tint });
    const crit = (base.cr ?? 0) + sum(/^\+([\d.]+)% to Critical Hit Chance$/i), aps = base.aps * (1 + sum(/^(\d+)% (?:increased|reduced) Attack Speed$/i) / 100);
    if (base.cr) props.push({ label: 'Critical Hit Chance', value: `${two(crit)}%`, changed: crit !== base.cr });
    props.push({ label: 'Attacks per Second', value: two(aps), changed: two(aps) !== two(base.aps) });
  }
  const ease = 1 - sum(/^(\d+)% reduced Attribute Requirements$/i) / 100, level = g.req ?? base?.r[0] ?? 0;
  const requires = [level > 1 && `Level ${level}`, ...['Str', 'Dex', 'Int'].map((a, i) => { const n = Math.round((base?.r[i + 1] ?? 0) * ease); return n > 0 && `${n} ${a}`; })].filter(Boolean).join(', ');
  return { cls: hit?.cls ?? '', glyph: glyphOf(g.slot, hit?.cls), props, requires, runes: kind('rune'), implicits: kind('implicit'), mods: kind(''), marks: g.lines.filter((l) => MARK.test(l)) };
}
