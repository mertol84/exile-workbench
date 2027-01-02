import { baseDps, isForged, type BaseFile } from './bases.ts';
import type { Checked, Known } from './check.ts';
import { armourOf } from './armour.ts';
import { weaponDps } from './dps.ts';
import { resistsOf, wordingOf, type Item } from './item.ts';
import type { ItemClass } from './mods.ts';
import { openSlots, rate, verdict, type Level, type Rating } from './verdict.ts';
import demand from '../data/build-demand.json' with { type: 'json' };

/** The best an item class can roll: defences and physical DPS at 20% quality, without runes. */
export interface Best { armour: number; evasion: number; shield: number; dps: number }
type DefenceKind = 'armour' | 'evasion' | 'shield';
const DEFENCES: [DefenceKind, 'ar' | 'ev' | 'es', RegExp][] = [['armour', 'ar', /Armour/], ['evasion', 'ev', /Evasion/], ['shield', 'es', /Energy Shield/]];
/** The average of every number in a line, counting a range as its top end. */
const top = (line: string) => { const n = [...line.matchAll(/\((-?[\d.]+)-(-?[\d.]+)\)|([\d.]+)/g)].map((m) => Number(m[2] ?? m[3])); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0; };

/** Works out the ceiling for each class from its bases and modifiers. Runs when the site is built. */
export function bestOf(bases: BaseFile[string], data: ItemClass): Best {
  const out: Best = { armour: 0, evasion: 0, shield: 0, dps: 0 };
  for (const b of bases) {
    const group = data.groups.find((g) => g.bases.includes(b.n));
    if (!group || isForged(b)) continue;
    const texts = group.families.map((f) => data.mods[f.tiers.at(-1)!].t);
    const most = (re: RegExp, two = false) => Math.max(0, ...texts.filter((t) => t.includes('\n') === two).flatMap((t) => t.split('\n')).filter((l) => re.test(l)).map(top));
    for (const [key, short, re] of DEFENCES) if (b[short]) {
      // Bases with two defences roll both flat amounts as one modifier, so lines are taken from those too.
      const flat = Math.max(0, ...texts.filter((t) => t.startsWith('+')).flatMap((t) => t.split('\n')).filter((l) => new RegExp(`^\\+\\S+ to (maximum )?${re.source}`).test(l)).map(top));
      const pct = most(new RegExp(`^\\S+% increased (?!.*Recharge).*${re.source}`));
      out[key] = Math.max(out[key], (b[short]! + flat) * (1 + pct / 100) * 1.2);
    }
    const base = baseDps(b);
    if (base) {
      const hit = (b.d![0] + b.d![1]) / 2 + most(/^Adds .* Physical Damage$/), pct = most(/% increased Physical Damage$/) + most(/% increased Physical Damage$/, true);
      out.dps = Math.max(out.dps, hit * (1 + pct / 100) * 1.2 * b.aps! * (1 + most(/% increased Attack Speed$/) / 100));
    }
  }
  return out;
}

/** What the endgame gear in build guides carries: for each class the number of guides, and per modifier the share of them in percent and the middle tier they use. */
const DEMAND = demand.classes as unknown as Record<string, { guides: number; mods: Record<string, [number, number?]> }>;
/** The most points being popular can lift one modifier to, so that no modifier sells an item by itself. */
const ALONE = 3;
/** Fewer guides than this say too little about a class to change its points. */
const ENOUGH = 12;
function wornBy(file: string, line: string) {
  const d = DEMAND[file];
  if (!d || d.guides < ENOUGH) return null;
  const [share, tier] = d.mods[wordingOf(line)] ?? [0];
  return { share, tier, guides: d.guides };
}
/** Modifiers on the gear of many builds have more buyers, rarely used ones fewer. Skill levels are worth a lot to the one build that needs them, and resistances are on too many items to gain from being popular. A jewel can carry so many different modifiers that a small share already means many buyers. */
const pull = (file: string, line: string, share: number) => {
  const p = file === 'jewels.json' ? (share >= 15 ? 1.2 : share >= 4 ? 1 : 0.8) : share >= 35 ? 1.2 : share >= 12 ? 1 : share >= 5 ? 0.8 : 0.5;
  return LEVELS.test(line) ? Math.max(1, p) : RES.re.test(line) ? Math.min(1, p) : p;
};

/** What buyers look for. w: worth in points at the top tiers. craft: wanted on a magic item, while on a rare one the item's own numbers already count it. */
interface Sought { re: RegExp; w: number; craft?: boolean }
const s = (re: RegExp, w: number, craft = false): Sought => ({ re, w, craft });
const LEVELS = /to Level of all .*Skills$/, RES = s(/^\+?[\d.]+% to (?!Maximum|all Maximum).*Resistances?$/, 1);
const COMMON = [s(/to maximum Life$/, 1.5), s(/to maximum Mana$/, 1), RES];
const FLAT = s(/^Adds .* Damage to Attacks$/i, 0.75), RARITY = s(/increased Rarity of Items found$/, 1.25), LEECH = s(/^Leech .* as Life$/, 0.5), ATTRIBUTE = s(/to (Strength|Dexterity|Intelligence)$/, 0.5);
const SPIRIT = s(/to Spirit$/, 2.5), CAST = s(/increased Cast Speed$/, 1.25), CRIT = [s(/increased Critical Hit Chance( for (Spells|Attacks))?$/, 1.5), s(/Critical (Spell )?Damage Bonus( for Attack Damage)?$/, 1.5)];
const OWN = [s(/% increased (Armour|Evasion|Energy Shield)(?!.*Recharge)/, 0, true), s(/to (Armour|Evasion Rating|maximum Energy Shield)$/, 0, true)];
const SHARED = [s(/of Armour also applies to Elemental Damage$/, 0.7), s(/^Gain Deflection Rating equal to/, 0.7), s(/increased effect of Socketed Augment Items$/, 0.7)];
const ARMOUR = [s(LEVELS, 3), ...COMMON, ATTRIBUTE, ...SHARED, ...OWN];
const SPELL = [s(LEVELS, 3), s(/more Spell Damage$/, 1.25), s(/of Damage as Extra .* Damage$/, 1.25), CAST, ...CRIT, s(/additional Projectiles$/, 1)];
const CASTER = [...SPELL, s(/to maximum Mana$/, 0.75), s(/increased Spell Damage$/, 0.5), s(/increased Mana Regeneration Rate$/, 0.5)], AURA = s(/^Aura Skills have .* increased Magnitudes$/, 1.25);
const WEAPON = [s(LEVELS, 3), s(/increased Attack Speed$/, 1), ...CRIT, s(/^Hits with this Weapon Penetrate/, 1), s(/of Damage as Extra .* Damage$/, 1.25), s(/increased Elemental Damage with Attacks$/, 0.7), s(/to Maximum Rage$/, 0.7), s(/fire an additional Projectile$|^Loads .* bolts?$|Trap Limit$|Projectiles$/, 1.5), LEECH,
  s(/^Adds .* Damage$/i, 0, true), s(/% increased Physical Damage$/, 0, true)];
const MACE = [...WEAPON, s(/^Break .* increased Armour$/, 0.75)], SHIELD = [...ARMOUR, s(/to (all )?Maximum .*Resistances?$/, 2), s(/Physical Damage Reduction$/, 1), s(/increased Block chance$/, 1)];
const SOUGHT: Record<string, Sought[]> = {
  'amulets.json': [s(LEVELS, 3), SPIRIT, ...COMMON, s(/increased maximum Energy Shield$/, 1.75), s(/increased maximum (Life|Mana)$/, 1.25), s(/increased (Armour|Evasion Rating)$/, 0.75), s(/to maximum Energy Shield$/, 1), RARITY, CAST, ...CRIT, s(/increased Spell Damage$/, 1), s(/increased Global Armour, Evasion and Energy Shield$/, 1), AURA, s(/to Maximum Quality$/, 0.7), s(/to all Attributes$/, 1), ATTRIBUTE],
  'rings.json': [...COMMON, { ...FLAT, w: 1 }, RARITY, { ...CAST, w: 1.5 }, s(/increased (Fire|Cold|Lightning|Chaos) Damage$/, 0.75), s(/^Minions (deal|have) /, 1.25), s(/^Leech .* as Mana$/, 0.75), s(/to all Attributes$/, 0.75), ATTRIBUTE],
  'belts.json': [...COMMON, ATTRIBUTE, s(/^Flasks gain/, 1), s(/Flask Charges (gained|used)$|Charm Charges (gained|used)$/, 0.5), s(/to Armour$/, 0.5)],
  'boots.json': [s(/increased Movement Speed$/, 3), s(/^Immune to Chill$/, 0.7), ...ARMOUR, RARITY], 'gloves.json': [...ARMOUR, FLAT, s(/increased Attack Speed$/, 2), ...CRIT, LEECH, RARITY],
  'helmets.json': [...ARMOUR, ...CRIT, RARITY], 'body-armours.json': [SPIRIT, s(/increased Spirit( Reservation Efficiency)?/, 1.5), ...ARMOUR],
  'bucklers.json': SHIELD, 'targes.json': SHIELD, 'crest-shields.json': SHIELD, 'tower-shields.json': SHIELD, 'foci.json': [...ARMOUR, ...SPELL.slice(1)],
  'quivers.json': [s(LEVELS, 3), { ...FLAT, w: 1 }, s(/increased Attack Speed$/, 2), ...CRIT, s(/increased Damage with Bow Skills$/, 1.25), s(/additional Projectile$/, 2), s(/increased Projectile Speed$/, 1)],
  'wands.json': CASTER, 'staves.json': CASTER, 'sceptres.json': [s(LEVELS, 3), AURA, s(/to maximum Mana$/, 0.75), s(/increased Spirit$/, 2), s(/increased Presence Area of Effect$/, 1), s(/^Allies in your Presence (deal .* increased Damage|have .* (Speed|Critical.*))$/, 1), s(/^Minions have .* maximum Life$/, 0.75)],
  'one-hand-maces.json': MACE, 'two-hand-maces.json': MACE,
  ...Object.fromEntries(['bows', 'crossbows', 'quarterstaves', 'spears', 'one-hand-swords', 'two-hand-swords', 'one-hand-axes', 'two-hand-axes', 'daggers', 'claws', 'flails', 'talismans', 'traps'].map((f) => [f + '.json', WEAPON])),
  'jewels.json': [s(/increased (Melee|Attack|Elemental|Fire|Cold|Lightning|Chaos|Projectile|Spell|Trap|Global Physical) Damage$/, 1.3), s(/increased Damage with (Maces|Swords|Bows|Crossbows|Daggers)$/, 1.3), s(/increased Damage with Hits against Rare/, 1.3), s(/Impale Magnitude$/, 1.3),
    s(/^Minions (deal .* increased Damage|have .* (Critical Damage Bonus|Attack and Cast Speed))$/, 1.3), s(/increased maximum Energy Shield$/, 1.5), s(/increased Attack Speed$/, 1.5), s(/increased Cast Speed$/, 1.3), s(/increased Critical Damage Bonus$/, 1.5),
    s(/^Minions have .* to all Elemental Resistances$/, 1.1), s(/Maximum Life on Kill$/i, 1.1), s(/^\S+% increased (Area of Effect|Evasion Rating)$/, 1.1), s(/faster start of Energy Shield Recharge$/, 1.1), s(/Maximum Mana on Kill$/i, 1.3), s(/^Meta Skills gain/, 1.3), s(/Rage on Melee Hit$/, 1.3), s(/additional Projectile when Forking$/, 1.3)],
};
const DEFENSIVE = /^(boots|gloves|helmets|body-armours|bucklers|targes|crest-shields|tower-shields|foci)\.json$/;
/** The trade site's own name for each class. */
const CATEGORY: Record<string, string> = {
  'amulets.json': 'accessory.amulet', 'rings.json': 'accessory.ring', 'belts.json': 'accessory.belt', 'boots.json': 'armour.boots', 'gloves.json': 'armour.gloves', 'helmets.json': 'armour.helmet', 'body-armours.json': 'armour.chest',
  'bucklers.json': 'armour.buckler', 'targes.json': 'armour.targe', 'crest-shields.json': 'armour.crestshield', 'tower-shields.json': 'armour.towershield', 'foci.json': 'armour.focus', 'quivers.json': 'armour.quiver',
  'wands.json': 'weapon.wand', 'staves.json': 'weapon.staff', 'sceptres.json': 'weapon.sceptre', 'bows.json': 'weapon.bow', 'crossbows.json': 'weapon.crossbow', 'quarterstaves.json': 'weapon.warstaff', 'spears.json': 'weapon.spear',
  'one-hand-maces.json': 'weapon.onemace', 'two-hand-maces.json': 'weapon.twomace', 'one-hand-swords.json': 'weapon.onesword', 'two-hand-swords.json': 'weapon.twosword', 'one-hand-axes.json': 'weapon.oneaxe', 'two-hand-axes.json': 'weapon.twoaxe',
  'daggers.json': 'weapon.dagger', 'claws.json': 'weapon.claw', 'flails.json': 'weapon.flail', 'talismans.json': 'weapon.talisman', 'traps.json': 'weapon.trap', 'jewels.json': 'jewel',
};
export const canJudge = (file: string) => file in SOUGHT;

/** How good the tier is, 0.1 to 1. The tier build guides use in this slot is as good as the top one to most buyers, except for resistances, which are easy to find in those tiers. Modifiers the data does not list, such as desecrated ones, go by the tier in the text alone. */
function quality({ m, hit }: Checked, usual?: number) {
  const tier = m.tier ?? hit?.tier;
  if (!hit || hit.tier !== tier) return tier === undefined ? 0.7 : [1, 0.85, 0.7, 0.5][tier - 1] ?? 0.2;
  const at = (hit.of - hit.tier + 1) / hit.of;
  return at >= 0.85 || (usual && usual <= 3 && hit.tier <= usual) ? 1 : at >= 0.6 ? 0.7 : at >= 0.45 ? 0.4 : 0.1;
}
const plain = (line: string) => line.replace(/\((-?[\d.]+)[-–](-?[\d.]+)\)/g, '');

export type Call = 'sell' | 'check' | 'skip';
/** `level` is the grade Item check gives the modifier, and `share` the percentage of build guides that wear it in this slot. */
export interface Part { text: string; points: number; tier?: number; level?: Level; share?: number }
export interface Range { min: number; max?: number }
/** One line of the trade search, which the page lets people switch off. */
export interface Filter { key: string; label: string; on: boolean; equipment?: [string, Range]; stat?: { ids: string[]; min: number } }
export interface Judged { call: Call; points: number; good: Part[]; bad: string[]; filters: Filter[] }
export type TradeStats = Record<string, Record<string, string>>;
const KINDS: Record<string, string> = { e: 'explicit', f: 'fractured', c: 'crafted', d: 'desecrated' };
const clamp = (n: number) => Math.min(1, Math.max(0, n)), r0 = (n: number) => Math.round(n).toLocaleString('en');
export const SELL = 3.5, CHECK = 2;
/** What a mostly weak set of modifiers takes away. */
const WEAK = 0.3;

/** Judges one rare or magic item. The thresholds were set against about twenty items whose asking prices were looked up by hand, in `tests/sell.test.ts`. */
export function judge(raw: string, item: Item, checked: Checked[], known: Known, best: Best | undefined, stats: TradeStats): Judged {
  const { file } = known, sought = SOUGHT[file] ?? [], good: Part[] = [], bad: string[] = [], filters: Filter[] = [], magic = item.rarity === 'magic';
  // The trade site compares items at 20% quality. A corrupted item can no longer get there.
  let ownShare: number | null = null, ownPoints = 0;
  const range = (n: number): Range => ({ min: Math.floor(n * 0.93), max: Math.ceil(n * 1.12) });
  const own = (key: string, label: string, n: number) => filters.push({ key, label: `${label} ${r0(range(n).min)} to ${r0(range(n).max!)}`, on: true, equipment: [key, range(n)] });
  if (best && DEFENSIVE.test(file)) {
    let now; try { const a = armourOf(raw); now = item.locked ? a.now : a.at20; } catch { /* a piece without defences */ }
    if (now) {
      const shares = DEFENCES.map(([k]) => (best[k] ? now[k] / best[k] : 0)), names = { armour: 'Armour', evasion: 'Evasion', shield: 'Energy Shield' }, codes = { armour: 'ar', evasion: 'ev', shield: 'es' };
      ownShare = shares.reduce((a, b) => a + b, 0);
      const has = DEFENCES.filter(([k]) => now[k] > 0), text = `${has.map(([k]) => `${r0(now[k])} ${names[k]}`).join(' and ')}${item.locked ? '' : ' at 20% quality'}, ${r0(Math.min(1, ownShare) * 100)}% of the best this slot can roll`;
      // Energy Shield is what sells. Armour and evasion alone are in less demand.
      ownPoints = clamp((ownShare - 0.4) / 0.4) * (now.shield ? 3 : 2);
      if (ownShare >= 0.5) good.push({ text, points: ownPoints }); else bad.push(text);
      for (const [k] of has) own(codes[k], names[k], now[k]);
    }
  } else if (best?.dps) {
    let d; try { d = weaponDps(raw); } catch { /* no damage lines */ }
    if (d) {
      const total = item.locked ? d.total : d.total20, physical = total - d.elemental - d.chaos;
      ownShare = Math.max(physical, total * 0.85) / best.dps;
      const text = `${r0(total)} DPS${item.locked ? '' : ' at 20% quality'} (${r0(physical)} physical), ${r0(Math.min(1, ownShare) * 100)}% of the best this weapon type can roll`;
      ownPoints = clamp((ownShare - 0.35) / 0.2) * 4;
      if (ownPoints >= 0.5) good.push({ text, points: ownPoints }); else bad.push(text);
      if (physical >= total * 0.7) own('pdps', 'Physical DPS', physical); else own('dps', 'Total DPS', total);
      if (d.crit && d.crit >= 10) filters.push({ key: 'crit', label: `${d.crit}%+ Critical Hit Chance`, on: true, equipment: ['crit', { min: d.crit }] });
    }
  }

  let filler = 0, key = false;
  const wanted: { lines: string[]; points: number; top: boolean }[] = [], grades: (Rating | null)[] = [];
  for (const c of checked) {
    if (c.m.affix === 'other' && (!c.estimated || /implicit|rune|enchant/i.test(c.m.label))) continue;
    const lines = c.m.lines.map(plain), hits = lines.map((l) => sought.find((x) => x.re.test(l))), worn = lines.map((l) => wornBy(file, l));
    const weight = (i: number) => { const base = hits[i]?.w ?? 0; return worn[i] && !magic ? Math.min(Math.max(base, ALONE), base * pull(file, lines[i], worn[i]!.share)) : base; }, main = lines.reduce((a, _, i) => (weight(i) > weight(a) ? i : a), 0);
    const w = weight(main) * (lines.length > 1 ? 0.3 : 1), q = quality(c, RES.re.test(lines[main]) ? undefined : worn[main]?.tier), tier = c.m.tier ?? c.hit?.tier;
    const points = w * q, grade = rate(c, known);
    if ((hits[main]?.w ?? 0) >= 2 && q >= 0.7) key = true;
    if (!hits.some(Boolean)) { filler++; continue; }
    const best = tier === 1 && hits.some((h) => h && (h.craft || h.w >= 0.75));
    grades.push(grade);
    wanted.push({ lines: lines.filter((_, i) => hits[i]?.w || (magic && hits[i])), points: magic && best ? Math.max(1, points) : points, top: best });
    if (points >= 0.35 || (magic && tier === 1)) good.push({ text: lines.join(', '), points, tier, level: grade?.level ?? undefined, share: worn[main]?.share || undefined });
  }
  let points = good.reduce((a, g) => a + g.points, 0) + wanted.filter((x) => x.points < 0.35).reduce((a, x) => a + x.points, 0);
  // Gear is bought for its defences first. Without them, or one modifier people search for by name, good suffixes do not sell it.
  const thin = !magic && DEFENSIVE.test(file) && !key && (ownShare ?? 0) < 0.5;
  if (thin) { points /= 2; bad.push('Low defences for the slot hold back its other modifiers'); }
  if (filler) bad.push(`${filler} modifier${filler > 1 ? 's' : ''} buyers rarely search for`);
  const weak = wanted.filter((x) => x.points > 0 && x.points < 0.35).length;
  if (weak) bad.push(`${weak} useful modifier${weak > 1 ? 's' : ''} in a low tier`);
  // Item check's overall grade only counts against an item. Strong modifiers alone did not sell the items whose prices were looked up.
  const overall = magic || grades.filter((g) => g?.level).length < 3 ? null : verdict(grades);
  if (overall?.level === 'weak') { points -= WEAK; bad.push(`${overall.title} for this item level, as Item check grades them`); }
  const free = openSlots(item, checked, known), open = free ? free.prefix + free.suffix : 0;
  if (open && !magic && !item.locked) good.push({ text: `${open} open slot${open > 1 ? 's' : ''} a buyer can still fill`, points: 0 });

  const tops = wanted.filter((x) => x.top).length;
  let call: Call = points >= SELL ? 'sell' : points >= CHECK ? 'check' : 'skip';
  // A magic item sells as something to craft on, so only top tiers count.
  if (magic && file !== 'jewels.json') call = tops >= 2 ? 'sell' : tops || (ownShare && best?.dps && ownShare >= 0.45) ? 'check' : 'skip';

  // An item that sells for its modifiers alone is not compared by the numbers it does badly on.
  if (ownPoints < 0.5 && (key || tops)) for (const f of filters) f.on = false;
  addStats(item, wanted, stats, filters);
  return { call, points, good: good.sort((a, b) => b.points - a.points), bad, filters };
}

const sum = (item: Item, re: RegExp) => item.lines.reduce((a, l) => a + Number(plain(l).match(re)?.[1] ?? 0), 0);
function addStats(item: Item, wanted: { lines: string[]; points: number }[], stats: TradeStats, filters: Filter[]) {
  const made: (Filter & { points: number })[] = [], low = (n: number) => (n >= 10 || n % 1 ? Math.floor(n * 0.88) : n);
  const add = (key: string, label: string, ids: string[], min: number, points: number) => { if (!made.some((f) => f.key === key)) made.push({ key, label, on: false, stat: { ids, min }, points }); };
  const res = resistsOf(item), elemental = res.fire + res.cold + res.lightning;
  for (const { lines, points } of wanted) for (const line of lines) {
    const pool = line.match(/^\+[\d.]+ to (maximum (?:Life|Mana)|Strength|Dexterity|Intelligence)$/)?.[1];
    if (pool) { const word = pool.replace('maximum ', ''); const min = low(sum(item, new RegExp(`^\\+([\\d.]+) to ${pool}$`))); add(word, `${min}+ total ${word}`, [`pseudo.pseudo_total_${word.toLowerCase()}`], min, points); continue; }
    if (RES.re.test(line)) continue;
    const ids = Object.entries(stats[wordingOf(line)] ?? {}).flatMap(([n, kinds]) => [...kinds].map((k) => `${KINDS[k]}.stat_${n}`));
    const n = [...line.matchAll(/\d+(?:\.\d+)?/g)].map(([x]) => Number(x));
    if (!ids.length || !n.length) continue;
    // A pair such as "Adds 3 to 49" is searched by its average.
    const pair = /(deal|Adds) \d+ to \d+/i, min = low(pair.test(line) ? (n[0] + n[1]) / 2 : n[0]);
    add(wordingOf(line), pair.test(line) ? line.replace(pair, `$1 ${min}+ on average,`) : line.replace(/^\+/, '').replace(/\d+(\.\d+)?(%?)/, `${min}$2+`), ids, min, points);
  }
  // Too many lines at once find nothing, so only the strongest start switched on.
  made.sort((a, b) => b.points - a.points).forEach((f, i) => { f.on = f.points >= 0.5 && i < (filters.some((x) => x.on) ? 2 : 3); });
  if (elemental >= 20) made.push({ key: 'res', label: `${low(elemental)}%+ total Elemental Resistance`, on: made.filter((f) => f.on).length < 3, stat: { ids: ['pseudo.pseudo_total_elemental_resistance'], min: low(elemental) }, points: 0 });
  if (res.chaos >= 10) made.push({ key: 'chaos', label: `${low(res.chaos)}%+ total Chaos Resistance`, on: false, stat: { ids: ['pseudo.pseudo_total_chaos_resistance'], min: low(res.chaos) }, points: 0 });
  filters.push(...made.map(({ points: _, ...f }) => f));
}

/** Opens the official trade search with the filters filled in. The site reads them from `q`. */
export function tradeLink(league: string, item: Item, file: string | null, filters: Filter[]) {
  const unique = item.rarity === 'unique', on = filters.filter((f) => f.on), equipment = Object.fromEntries(on.flatMap((f) => (f.equipment ? [f.equipment] : []))), stats = on.flatMap((f) => (f.stat ? [f.stat] : []));
  const single = stats.filter((x) => x.ids.length === 1), many = stats.filter((x) => x.ids.length > 1), value = (min: number) => ({ min });
  const query = {
    status: { option: 'securable' },
    ...(unique && { name: item.name, ...(item.base !== item.name && { type: item.base }) }),
    stats: [{ type: 'and', filters: single.map((x) => ({ id: x.ids[0], value: value(x.min) })) },
      // The same modifier has another number when it is fractured, crafted or desecrated, so any one of them counts.
      ...many.map((x) => ({ type: 'count', value: { min: 1 }, filters: x.ids.map((id) => ({ id, value: value(x.min) })) }))],
    filters: {
      type_filters: { filters: { ...(!unique && file && CATEGORY[file] && { category: { option: CATEGORY[file] } }), rarity: { option: item.rarity } } },
      ...(on.some((f) => f.equipment) && { equipment_filters: { filters: equipment } }),
      // Corrupted copies are cheaper and would drag the price of a clean one down.
      ...(!item.locked && { misc_filters: { filters: { corrupted: { option: 'false' } } } }),
    },
  };
  return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify({ query, sort: { price: 'asc' } }))}`;
}

/** Several items pasted one after the other, as they come out of the game's clipboard. */
export const splitItems = (text: string) => text.replace(/\r/g, '').split(/^(?=Item Class:)/im).map((t) => t.trim()).filter((t) => /^rarity:/im.test(t));
