// What the planner asks of the calculation and shows from it. Shared by the page and its worker, so nothing here may load the engine.
import type { WeaponSet } from './weaponSets.ts';
import type { Attribute } from './tree.ts';

/** set: the weapon sets a skill is used with, when not all. l and q: gem level and quality, or the best the character can use. */
export interface PlanSkill { n: string; s: string[]; l?: number; q?: number; in?: string; set?: WeaponSet }
/** `game` counts what the game's own panels do: auras and passive buffs, and chances against a normal monster of the character's level. `fight` adds charges, conditions and the enemy from the code's Configuration. */
export type DamageMode = 'game' | 'fight';
export interface PlanAsk {
  /** The connected character's Path of Building code, for its items, campaign rewards, gem qualities and Configuration. */
  code: string | null;
  cls: string; asc: string | null; level: number;
  nodes: number[]; only: [number, WeaponSet][]; attrs: [number, Attribute][];
  skills: PlanSkill[]; /** Place in `skills` of the one whose damage is shown. */ main: number;
  /** Items put in by hand, by slot: item text, or null for a slot left empty. Other slots keep the code's item. */
  gear: Record<string, string | null>;
  sets: WeaponSet[]; mode: DamageMode; /** Campaign penalty to elemental resistances. Without one the code decides. */ penalty?: number;
}
/** Numbers of one weapon set, by Path of Building's names. */
export interface SetStats { n: Record<string, number>; skill: string; kind: 'attack' | 'spell' | 'other'; minion?: true; /** Both hands attack. Numbers that each hand has for itself are those of the main hand. */ hands?: true; /** The skill cannot be used in this set, so its numbers are left out. */ off?: true }
export interface PlanResult { sets: Partial<Record<WeaponSet, SetStats>>; /** The level each skill was worked out at. */ levels: Record<string, number>; notes: string[] }
export interface PlanItem { raw: string; name: string; type: string }

const TYPES = ['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'] as const;
/** The slot names of a weapon set, as Path of Building has them. */
export const handsOf = (set: WeaponSet) => { const end = ['', ' Swap', ' Set 3'][set - 1]; return [`Weapon 1${end}`, `Weapon 2${end}`] as const; };

/** Where a number is read from. `skill` numbers are those of the main skill, or of its minion. */
export const OUTPUT = {
  skill: ['CombinedDPS', 'TotalDPS', 'AverageHit', 'AverageDamage', 'Speed', 'PreEffectiveCritChance', 'CritMultiplier', 'HitChance', 'Accuracy', 'Cooldown', 'ManaCost', 'LifeCost', 'IgniteDPS', 'BleedDPS', 'PoisonDPS', 'TotalDot', 'AreaOfEffectRadiusMetres', 'ProjectileCount', ...TYPES.flatMap((t) => [`${t}Min`, `${t}Max`])],
  player: ['Life', 'LifeUnreserved', 'EnergyShield', 'Mana', 'ManaUnreserved', 'Spirit', 'SpiritUnreserved', 'Ward', 'Armour', 'PhysicalDamageReduction', 'Evasion', 'EvadeChance', 'DeflectionRating', 'DeflectChance', 'EffectiveBlockChance', 'EffectiveSpellBlockChance', 'EffectiveMovementSpeedMod',
    ...['Fire', 'Cold', 'Lightning', 'Chaos'].flatMap((t) => [`${t}Resist`, `${t}ResistOverCap`]), 'TotalEHP', ...TYPES.map((t) => `${t}MaximumHitTaken`),
    'LifeRegenRecovery', 'ManaRegenRecovery', 'EnergyShieldRecharge', 'LifeLeechGainRate', 'Str', 'Dex', 'Int', 'ReqStr', 'ReqDex', 'ReqInt'],
} as const;

const whole = (v: number) => Math.round(v).toLocaleString('en'), upTo = (d: number) => (v: number) => v.toLocaleString('en', { maximumFractionDigits: d });
const percent = (d = 0) => (v: number) => `${upTo(d)(v)}%`;
export interface Row { key: string; label: string; show(v: number, n: Record<string, number>): string; /** Shown even at 0. */ always?: true; /** Counts its change the other way round: less is better. */ lower?: true; tint?: string; /** Makes the value from several numbers. */ of?(n: Record<string, number>): number | undefined; skill?: true }
const row = (key: string, label: string, show: Row['show'] = whole, more: Partial<Row> = {}): Row => ({ key, label, show, ...more });
const resist = (t: string, label: string): Row => row(`${t}Resist`, label, (v, n) => `${whole(v)}%${n[`${t}ResistOverCap`] > 0 ? ` +${whole(n[`${t}ResistOverCap`])}` : ''}`, { always: true, tint: t.toLowerCase() });

/** Damage per second as the panel's headline. */
export const DPS = row('CombinedDPS', 'Damage per second', (v) => (v >= 100 ? whole(v) : upTo(1)(v)), { always: true, skill: true });
/** The numbers of the panel, group by group, in the order the game lists them. */
export function groupsFor(kind: SetStats['kind'], hands = false): { name: string; rows: Row[] }[] {
  const skill = { skill: true } as const;
  return [
    { name: 'Damage', rows: [
      row('AverageHit', 'Average hit', whole, skill),
      row('PreEffectiveCritChance', 'Critical hit chance', percent(2), { ...skill, always: true }),
      // Path of Building keeps the whole multiplier. The game shows what a critical hit adds.
      row('CritBonus', 'Critical damage bonus', (v) => `+${whole(v)}%`, { ...skill, always: true, of: (n) => (n.CritMultiplier === undefined ? undefined : (n.CritMultiplier - 1) * 100) }),
      row('Speed', kind === 'attack' ? 'Attacks per second' : kind === 'spell' ? 'Casts per second' : 'Uses per second', upTo(2), skill),
      ...TYPES.map((t) => row(`${t}Damage`, `${t} damage${hands ? ', main hand' : ''}`, (_, n) => `${whole(n[`${t}Min`])} to ${whole(n[`${t}Max`])}`, { ...skill, tint: t.toLowerCase(), of: (n) => (n[`${t}Max`] ? (n[`${t}Min`] + n[`${t}Max`]) / 2 : undefined) })),
      ...(kind === 'attack' ? [row('Accuracy', 'Accuracy', whole, skill), row('HitChance', 'Chance to hit', percent(), skill)] : []),
      row('IgniteDPS', 'Ignite per second', whole, skill), row('BleedDPS', 'Bleeding per second', whole, skill), row('PoisonDPS', 'Poison per second', whole, skill), row('TotalDot', 'Damage over time', whole, skill),
      row('ProjectileCount', 'Projectiles', whole, skill), row('AreaOfEffectRadiusMetres', 'Area radius', (v) => `${upTo(1)(v)} m`, skill), row('Cooldown', 'Cooldown', (v) => `${upTo(2)(v)} s`, { ...skill, lower: true }),
      row('ManaCost', 'Mana cost', whole, { ...skill, lower: true }), row('LifeCost', 'Life cost', whole, { ...skill, lower: true }),
    ] },
    { name: 'Defence', rows: [
      row('Armour', 'Armour', whole, { always: true }), row('PhysicalDamageReduction', 'Physical reduction', percent()), row('Evasion', 'Evasion', whole, { always: true }), row('EvadeChance', 'Chance to evade', percent()),
      row('DeflectionRating', 'Deflection'), row('DeflectChance', 'Chance to deflect', percent()), row('EffectiveBlockChance', 'Chance to block', percent(), { always: true }), row('EffectiveSpellBlockChance', 'Spell block chance', percent()), row('Ward', 'Runic Ward'),
      row('MoveSpeed', 'Movement speed', (v) => `${v < 0 ? '−' : '+'}${whole(Math.abs(v))}%`, { always: true, of: (n) => (n.EffectiveMovementSpeedMod === undefined ? undefined : (n.EffectiveMovementSpeedMod - 1) * 100) }),
    ] },
    { name: 'Resistances', rows: [resist('Fire', 'Fire'), resist('Cold', 'Cold'), resist('Lightning', 'Lightning'), resist('Chaos', 'Chaos')] },
    { name: 'Largest hit survived', rows: [...TYPES.map((t) => row(`${t}MaximumHitTaken`, t, whole, { always: true, tint: t.toLowerCase() })), row('TotalEHP', 'Effective hit pool')] },
    { name: 'Recovery per second', rows: [row('LifeRegenRecovery', 'Life', upTo(1), { always: true }), row('LifeLeechGainRate', 'Life leech', upTo(1)), row('ManaRegenRecovery', 'Mana', upTo(1), { always: true }), row('EnergyShieldRecharge', 'Energy Shield recharge', upTo(1))] },
    { name: 'Attributes', rows: [row('Str', 'Strength', whole, { always: true }), row('Dex', 'Dexterity', whole, { always: true }), row('Int', 'Intelligence', whole, { always: true })] },
  ];
}
/** The four pools under the headline. `free` is what auras and other reservations leave. */
export const POOLS = [{ key: 'Life', label: 'Life', free: 'LifeUnreserved', tint: 'life' }, { key: 'EnergyShield', label: 'Energy Shield', tint: 'es' }, { key: 'Mana', label: 'Mana', free: 'ManaUnreserved', tint: 'mana' }, { key: 'Spirit', label: 'Spirit', free: 'SpiritUnreserved', tint: 'spirit' }] as const;
/** The number behind a row, or nothing when this set has none. */
export function valueOf(r: Row, s: SetStats | undefined): number | undefined {
  if (!s || (r.skill && s.off)) return undefined;
  const v = r.of ? r.of(s.n) : s.n[r.key];
  return v === undefined || (v === 0 && !r.always) ? undefined : v;
}
