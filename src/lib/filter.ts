// Writes a loot filter from current prices and the choices on the Loot filter page.
import type { League } from './prices.ts';

export const PRESETS = {
  all: { name: 'Show everything', about: 'Hides nothing. Good for the campaign and your first maps.', floor: 0, gold: 0, waystone: 1, rares: 'all', magic: true, flasks: true },
  relaxed: { name: 'Relaxed', about: 'Hides normal and magic gear and the very cheapest currency.', floor: 0.0005, gold: 100, waystone: 1, rares: 'all', magic: false, flasks: true },
  steady: { name: 'Steady', about: 'Rare gear for your slots only, and currency worth a click.', floor: 0.003, gold: 300, waystone: 11, rares: 'mine', magic: false, flasks: false },
  strict: { name: 'Strict', about: 'Only what clearly sells. For fast maps.', floor: 0.015, gold: 1000, waystone: 14, rares: 'mine', magic: false, flasks: false },
  harsh: { name: 'Very strict', about: 'Only the valuable drops. For the fastest maps, when your gear is finished.', floor: 0.05, gold: 2500, waystone: 15, rares: 'none', magic: false, flasks: false },
} as const;
export type Preset = keyof typeof PRESETS;
export type PriceStep = 'top' | 'high' | 'mid' | 'floor';
/** Where a traded item sits. "hide" from your own choice hides it everywhere; by price it only hides in maps. */
export type Tier = 'top' | 'high' | 'mid' | 'low' | 'hide';
export const TIERS: Tier[] = ['top', 'high', 'mid', 'low', 'hide'];
export const TIER_NAMES: Record<Tier, string> = { top: 'Worth the most', high: 'High value', mid: 'Medium value', low: 'Low value', hide: 'Hidden' };
export type LookKey = 'top' | 'high' | 'mid' | 'low' | 'gear' | 'unique' | 'craft';
export const LOOK_NAMES: Record<LookKey, string> = { top: 'Worth the most', high: 'High value', mid: 'Medium value', low: 'Low value', gear: 'Rare gear for you', unique: 'Uniques', craft: 'Bases, quality and sockets' };
/** Colours are "red green blue", each 0 to 255. Sound 0, an empty beam or an empty shape means none. */
export interface Look { size: number; text: string; border: string; back: string; sound: number; beam: string; shape: string }
export type Style = 'classic' | 'clear' | 'calm';
export const STYLE_NAMES: Record<Style, string> = { classic: 'Classic', clear: 'Easier to tell apart if you are colour-blind', calm: 'Calm, with smaller labels' };
export type Defence = 'a' | 'e' | 's';
export const DEFENCES: [Defence, string, string][] = [['a', 'Armour', 'BaseArmour'], ['e', 'Evasion', 'BaseEvasion'], ['s', 'Energy shield', 'BaseEnergyShield']];
export const BEAMS = ['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Pink', 'Brown', 'White', 'Grey'];
export const SHAPES = ['Circle', 'Diamond', 'Hexagon', 'Square', 'Star', 'Triangle', 'Cross', 'Moon', 'Raindrop', 'Kite', 'Pentagon', 'UpsideDownHouse'];

export interface FilterOptions {
  preset: Preset; /** Prices in Exalted Orbs. Null follows the preset. */ prices: Record<PriceStep, number | null>;
  /** Rank by the middle price of the last day, so one odd hour does not move an item. */ calm: boolean;
  /** Your own step for an item, whatever its price. */ tiers: Record<string, Tier>;
  gold: number; waystone: number; rares: 'all' | 'mine' | 'none'; magic: boolean; flasks: boolean; crafted: boolean;
  classes: string[]; /** Defences you wear. Empty means any. */ defences: Defence[];
  /** Normal and magic gear of your types is kept from this item level, to craft on. 0 turns it off. */ craft: number;
  /** Unidentified rares of this tier or better are kept whatever their type. 0 turns it off. */ rareTier: number;
  /** Hide flasks too small for the area, also while levelling. */ outgrown: boolean;
  sound: boolean; beams: boolean; volume: number; /** Label size, as a percentage. */ scale: number; style: Style; looks: Partial<Record<LookKey, Partial<Look>>>;
  /** Rules written by hand. They come first, so they win. */ custom: string;
}
const from = (preset: Preset) => { const { gold, waystone, rares, magic, flasks } = PRESETS[preset]; return { preset, gold, waystone, rares, magic, flasks, prices: { top: null, high: null, mid: null, floor: null } }; };
export const freshFilter = (): FilterOptions => ({ ...from('relaxed'), calm: true, tiers: {}, crafted: true, classes: ['Amulets', 'Belts', 'Rings'], defences: [], craft: 82, rareTier: 0, outgrown: false,
  sound: true, beams: true, volume: 200, scale: 100, style: 'classic', looks: {}, custom: '' });
export const usePreset = (o: FilterOptions, preset: Preset): FilterOptions => ({ ...o, ...from(preset) });

export const GEAR = ['Amulets', 'Belts', 'Body Armours', 'Boots', 'Bows', 'Bucklers', 'Claws', 'Crest Shields', 'Crossbows', 'Daggers', 'Flails', 'Foci', 'Gloves', 'Helmets', 'One Hand Axes', 'One Hand Maces', 'One Hand Swords', 'Quarterstaves', 'Quivers', 'Rings', 'Sceptres', 'Spears', 'Staves', 'Talismans', 'Targes', 'Tower Shields', 'Traps', 'Two Hand Axes', 'Two Hand Maces', 'Two Hand Swords', 'Wands'];
/** The four slots where any class can wear any defence, so the defence choice applies. */
export const WORN = ['Body Armours', 'Boots', 'Gloves', 'Helmets'];
/** Nothing is hidden by price or type below this area level, so one filter also works while levelling. */
export const MAPS = 65;
/** Units traded in the hour before a price is trusted enough to hide an item. */
const TRUST = 10;

const num = (v: unknown, min: number, max: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);
const COLOUR = /^(\d{1,3}) (\d{1,3}) (\d{1,3})$/;
/** Makes anything saved or shared safe to use: older settings gain new options, and odd values fall back. */
export function tidyFilter(raw: unknown): FilterOptions {
  const f = freshFilter(), r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>, list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && !x.includes('"')) : []);
  const preset: Preset = Object.hasOwn(PRESETS, r.preset) ? r.preset : f.preset, base = { ...f, ...from(preset) };
  const tiers: Record<string, Tier> = {};
  // Lists from before items could be moved between steps.
  for (const n of list(r.show)) tiers[n] = 'high';
  for (const n of list(r.hide)) tiers[n] ??= 'hide';
  if (r.tiers && typeof r.tiers === 'object') for (const [n, t] of Object.entries(r.tiers)) if (TIERS.includes(t as Tier) && !n.includes('"') && !SHARED.test(n)) tiers[n] = t as Tier;
  const looks: FilterOptions['looks'] = {};
  if (r.looks && typeof r.looks === 'object') for (const k of Object.keys(LOOK_NAMES) as LookKey[]) {
    const l = r.looks[k], out: Partial<Look> = {};
    if (!l || typeof l !== 'object') continue;
    for (const c of ['text', 'border', 'back'] as const) if (typeof l[c] === 'string' && COLOUR.test(l[c]) && l[c].split(' ').every((n: string) => Number(n) <= 255)) out[c] = l[c];
    if (typeof l.size === 'number') out.size = Math.round(num(l.size, 12, 45, 32));
    if (typeof l.sound === 'number') out.sound = Math.round(num(l.sound, 0, 16, 0));
    if (l.beam === '' || BEAMS.includes(l.beam)) out.beam = l.beam;
    if (l.shape === '' || SHAPES.includes(l.shape)) out.shape = l.shape;
    if (Object.keys(out).length) looks[k] = out;
  }
  const flag = (k: keyof FilterOptions) => (typeof r[k] === 'boolean' ? r[k] : base[k]) as boolean, price = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  return {
    preset, prices: { top: price(r.prices?.top), high: price(r.prices?.high), mid: price(r.prices?.mid), floor: price(r.prices?.floor) }, calm: flag('calm'), tiers,
    gold: Math.round(num(r.gold, 0, 1e9, base.gold)), waystone: Math.round(num(r.waystone, 1, 16, base.waystone)), rares: ['all', 'mine', 'none'].includes(r.rares) ? r.rares : base.rares,
    magic: flag('magic'), flasks: flag('flasks'), crafted: flag('crafted'), classes: Array.isArray(r.classes) ? GEAR.filter((c) => r.classes.includes(c)) : f.classes,
    defences: Array.isArray(r.defences) ? DEFENCES.map(([d]) => d).filter((d) => r.defences.includes(d)) : [], craft: Math.round(num(r.craft, 0, 100, f.craft)), rareTier: Math.round(num(r.rareTier, 0, 5, 0)), outgrown: flag('outgrown'),
    sound: flag('sound'), beams: flag('beams'), volume: Math.round(num(r.volume, 0, 300, f.volume)), scale: Math.round(num(r.scale, 60, 130, 100)), style: Object.hasOwn(STYLE_NAMES, r.style) ? r.style : 'classic', looks,
    custom: typeof r.custom === 'string' ? r.custom.slice(0, 20_000) : '',
  };
}

/** The price steps in Exalted Orbs. Presets are shares of a Divine Orb, so they fit any league. */
export function steps(o: FilterOptions, divine: number | null): Record<PriceStep, number> {
  const d = divine || 300, tidy = (n: number) => Number((n * d).toPrecision(2));
  // Rounded down, so a Divine Orb itself always reaches the top step.
  const down = (n: number) => { const unit = 10 ** (Math.floor(Math.log10(n * d)) - 1); return Number((Math.floor((n * d) / unit + 1e-9) * unit).toPrecision(2)); };
  const auto = { top: down(1), high: tidy(0.2), mid: tidy(0.03), floor: tidy(PRESETS[o.preset].floor) };
  return { top: o.prices.top ?? auto.top, high: o.prices.high ?? auto.high, mid: o.prices.mid ?? auto.mid, floor: o.prices.floor ?? auto.floor };
}

const STYLES: Record<Style, Record<LookKey, Look>> = {
  classic: {
    top: { size: 45, text: '200 20 20', border: '200 20 20', back: '255 255 255', sound: 6, beam: 'Red', shape: 'Star' },
    high: { size: 45, text: '255 255 255', border: '255 255 255', back: '200 70 20', sound: 1, beam: 'Orange', shape: 'Circle' },
    mid: { size: 42, text: '20 20 20', border: '20 20 20', back: '236 217 118', sound: 2, beam: 'Yellow', shape: 'Circle' },
    low: { size: 36, text: '236 217 118', border: '120 110 60', back: '20 20 10', sound: 0, beam: '', shape: '' },
    gear: { size: 40, text: '255 255 119', border: '124 196 174', back: '20 40 36', sound: 0, beam: 'Cyan', shape: 'Diamond' },
    unique: { size: 42, text: '255 200 150', border: '231 154 95', back: '70 35 12', sound: 3, beam: 'Brown', shape: 'Star' },
    craft: { size: 34, text: '220 220 220', border: '150 150 150', back: '25 25 25', sound: 0, beam: '', shape: '' },
  },
  // Steps differ in lightness as well as hue, for anyone who cannot tell red from green.
  clear: {
    top: { size: 45, text: '0 0 0', border: '0 114 178', back: '255 255 255', sound: 6, beam: 'White', shape: 'Star' },
    high: { size: 45, text: '0 0 0', border: '255 255 255', back: '240 228 66', sound: 1, beam: 'Yellow', shape: 'Square' },
    mid: { size: 42, text: '255 255 255', border: '255 255 255', back: '0 114 178', sound: 2, beam: 'Blue', shape: 'Triangle' },
    low: { size: 36, text: '200 200 200', border: '110 110 110', back: '15 15 15', sound: 0, beam: '', shape: '' },
    gear: { size: 40, text: '255 255 255', border: '86 180 233', back: '20 30 50', sound: 0, beam: 'Cyan', shape: 'Diamond' },
    unique: { size: 42, text: '255 255 255', border: '230 159 0', back: '90 60 0', sound: 3, beam: 'Orange', shape: 'Pentagon' },
    craft: { size: 34, text: '230 230 230', border: '160 160 160', back: '30 30 30', sound: 0, beam: '', shape: '' },
  },
  // Dark backgrounds and coloured borders only. Fewer sounds.
  calm: {
    top: { size: 42, text: '255 255 255', border: '220 60 60', back: '60 10 10', sound: 6, beam: 'Red', shape: 'Star' },
    high: { size: 40, text: '255 215 180', border: '230 130 60', back: '45 22 8', sound: 1, beam: 'Orange', shape: 'Circle' },
    mid: { size: 36, text: '240 225 150', border: '200 180 90', back: '35 30 10', sound: 0, beam: 'Yellow', shape: 'Circle' },
    low: { size: 30, text: '200 190 150', border: '90 85 60', back: '15 15 10', sound: 0, beam: '', shape: '' },
    gear: { size: 34, text: '255 255 119', border: '124 196 174', back: '15 30 28', sound: 0, beam: '', shape: 'Diamond' },
    unique: { size: 36, text: '255 200 150', border: '231 154 95', back: '45 25 10', sound: 3, beam: 'Brown', shape: 'Star' },
    craft: { size: 28, text: '200 200 200', border: '110 110 110', back: '20 20 20', sound: 0, beam: '', shape: '' },
  },
};
/** How one kind of drop looks, after your own changes. */
export const lookOf = (o: FilterOptions, k: LookKey): Look => ({ ...STYLES[o.style][k], ...o.looks[k] });
const ICON_SIZE: Record<LookKey, number> = { top: 0, high: 0, mid: 1, low: 2, gear: 2, unique: 1, craft: 2 };
/** The lines that draw a look. */
export function lookLines(o: FilterOptions, k: LookKey): string[] {
  const l = lookOf(o, k), size = Math.min(45, Math.max(12, Math.round((l.size * o.scale) / 100)));
  return [`SetFontSize ${size}`, `SetTextColor ${l.text}`, `SetBorderColor ${l.border}`, `SetBackgroundColor ${l.back}`, ...(o.sound && l.sound && o.volume > 0 ? [`PlayAlertSound ${l.sound} ${o.volume}`] : []),
    ...(o.beams && l.beam ? [`PlayEffect ${l.beam}${k === 'gear' || k === 'craft' ? ' Temp' : ''}`] : []), ...(o.beams && l.shape ? [`MinimapIcon ${ICON_SIZE[k]} ${l.beam || 'White'} ${l.shape}`] : [])];
}

const quote = (names: string[]) => names.map((n) => `"${n}"`).join(' ');
const UNCUT = /^Uncut (Skill|Spirit) Gem \(Level (\d+)\)$/;
/** Levels of these cannot be told apart safely in a filter, so they share one rule. */
export const SHARED = /^Uncut Support Gem /;
type Traded = League['items'][number];
/** The price an item is ranked by: the middle of the last day when calm, so a single spike or dip does not move it. */
export function rankPrice(i: Pick<Traded, 'p' | 'h'>, calm: boolean) {
  const day = (i.h ?? []).slice(-4).filter((x): x is number => typeof x === 'number' && x > 0);
  if (!calm || day.length < 3) return i.p;
  const s = [...day].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
export interface Ranked { n: string; c: string; /** Price used for ranking, in Exalted Orbs. */ p: number; tier: Tier; /** The step its price alone gives. */ auto: Tier; own: boolean }
/** Every traded item with the step it lands on. Uncut support gems are left out: they share one rule. */
export function rank(items: Traded[], o: FilterOptions, divine: number | null): Ranked[] {
  const at = steps(o, divine);
  return items.filter((i) => !SHARED.test(i.n)).map((i) => {
    const p = rankPrice(i, o.calm), cheap = p < at.floor && i.p > 0 && i.v / i.p >= TRUST && i.n !== 'Exalted Orb';
    const auto: Tier = cheap ? 'hide' : p >= at.top ? 'top' : p >= at.high ? 'high' : p >= at.mid ? 'mid' : 'low', own = Object.hasOwn(o.tiers, i.n);
    return { n: i.n, c: i.c, p, auto, tier: own ? o.tiers[i.n] : auto, own };
  });
}
/** Items whose step differs from an earlier filter, biggest price first. */
export function changes(before: Record<string, Tier>, now: Ranked[]) {
  return now.filter((r) => before[r.n] && before[r.n] !== r.tier).sort((a, b) => b.p - a.p).map((r) => ({ n: r.n, from: before[r.n], to: r.tier, up: TIERS.indexOf(r.tier) < TIERS.indexOf(before[r.n]) }));
}

export function buildFilter(items: Traded[], o: FilterOptions, divine: number | null, about: { league: string; when: string }): string {
  const at = steps(o, divine), ranked = rank(items, o, divine), support = Math.max(0, ...items.filter((i) => SHARED.test(i.n)).map((i) => rankPrice(i, o.calm)));
  const out: string[] = [];
  const block = (note: string, kind: 'Show' | 'Hide', rules: string[], look?: LookKey) => out.push([`${kind} # ${note}`, ...rules, ...(look ? lookLines(o, look) : [])].join('\n\t'));
  const title = (t: string) => out.push(`# ${t}`), maps = `AreaLevel >= ${MAPS}`;
  const step = (price: number) => (price >= at.top ? 'top' : price >= at.high ? 'high' : price >= at.mid ? 'mid' : 'low') as LookKey;
  /** Levels of an uncut gem are not part of its name in a filter. */
  const named = (n: string) => { const m = n.match(UNCUT); return m ? [`BaseType "Uncut ${m[1]} Gem"`, `GemLevel ${m[2]}`] : [`BaseType == "${n}"`]; };

  if (o.custom.trim()) { title('Your own rules'); out.push(o.custom.trim()); }

  const plain = ranked.filter((r) => !UNCUT.test(r.n)), gems = ranked.filter((r) => UNCUT.test(r.n)), mine = plain.filter((r) => r.own && r.tier === 'hide');
  if (mine.length) { title('Your own choices'); block('Always hidden', 'Hide', [`BaseType == ${quote(mine.map((r) => r.n))}`]); }

  title('Currency and other traded items, by price');
  for (const t of ['top', 'high', 'mid', 'low'] as const) {
    const names = plain.filter((r) => r.tier === t).map((r) => r.n);
    if (names.length) block(TIER_NAMES[t], 'Show', [`BaseType == ${quote(names)}`], t);
  }
  const low = plain.filter((r) => r.tier === 'hide' && !r.own);
  for (const size of [2, 3, 5, 10, 20]) {
    const names = low.filter((r) => r.p * size >= at.floor).map((r) => r.n);
    if (names.length) block(`Cheap alone, worth it in a stack of ${size}`, 'Show', [`StackSize >= ${size}`, `BaseType == ${quote(names)}`], 'low');
  }
  if (low.length) block('Too cheap to pick up', 'Hide', [maps, `BaseType == ${quote(low.map((r) => r.n))}`]);

  title('Uncut gems, by price');
  for (const r of [...gems].sort((a, b) => b.p - a.p)) {
    if (r.tier !== 'hide') block(`${r.n}, ${Number(r.p.toPrecision(3))} Exalted${r.own ? ', your choice' : ''}`, 'Show', named(r.n), r.tier);
    else block(`${r.n}, ${r.own ? 'always hidden' : 'too cheap'}`, 'Hide', r.own ? named(r.n) : [maps, ...named(r.n)]);
  }
  block('Uncut support gems, every level', 'Show', ['BaseType "Uncut Support Gem"'], step(support));

  title('Gold');
  if (o.gold > 0) { block('Large piles', 'Show', [`StackSize >= ${o.gold}`, 'BaseType == "Gold"'], 'low'); block('Small piles', 'Hide', [maps, 'BaseType == "Gold"']); }
  else block('Every pile', 'Show', ['BaseType == "Gold"'], 'low');

  title('Waystones, tablets and keys');
  block('Waystones you want', 'Show', [`WaystoneTier >= ${o.waystone}`, 'Class == "Waystones"'], 'mid');
  if (o.waystone > 1) block('Lower waystones', 'Hide', [maps, 'Class == "Waystones"']);
  block('Tablets, fragments and keys', 'Show', ['Class == "Tablet" "Map Fragments" "Pinnacle Keys" "Vault Keys"'], 'mid');

  title('Gear');
  block('Uniques', 'Show', ['Rarity Unique'], 'unique');
  block('Rare jewels', 'Show', ['Rarity Rare', 'Class == "Jewels"'], 'gear');
  const types = o.classes.filter((c) => GEAR.includes(c)), rares = o.rares === 'mine' && !types.length ? 'all' : o.rares;
  // Armour of a defence you do not wear is left out by asking for none of that defence on the base.
  const not = DEFENCES.filter(([d]) => o.defences.length && !o.defences.includes(d)).map(([, , key]) => `${key} 0`);
  const worn = types.filter((c) => WORN.includes(c) && not.length), rest = types.filter((c) => !worn.includes(c));
  const forMe = (note: string, rules: string[], look: LookKey) => {
    if (rest.length) block(note, 'Show', [...rules, `Class == ${quote(rest)}`], look);
    if (worn.length) block(`${note}, in your defences`, 'Show', [...rules, ...not, `Class == ${quote(worn)}`], look);
  };
  if (rares !== 'none') forMe('Rares for your slots', ['Rarity Rare'], 'gear');
  if (o.rareTier > 0) block(`Unidentified rares of tier ${o.rareTier} or better`, 'Show', ['Rarity Rare', `UnidentifiedItemTier >= ${o.rareTier}`, `Class == ${quote(GEAR)}`], 'gear');
  if (o.crafted) block('Three sockets or more', 'Show', ['Sockets >= 3', `Class == ${quote(GEAR)}`], 'gear');
  if (o.craft > 0) forMe(`Bases to craft on, item level ${o.craft} or more`, ['Rarity Normal Magic', `ItemLevel >= ${o.craft}`], 'craft');
  if (o.crafted) { block('Quality for salvage', 'Show', ['Quality >= 10', `Class == ${quote(GEAR)}`], 'craft'); block('Sockets for salvage', 'Show', ['Sockets >= 2', `Class == ${quote(GEAR)}`], 'craft'); }
  if (rares !== 'all') block('Other rares', 'Hide', [maps, 'Rarity Rare', `Class == ${quote(GEAR)}`]);
  if (!o.magic) block('Normal and magic gear', 'Hide', [maps, 'Rarity Normal Magic', `Class == ${quote(GEAR)}`]);
  if (o.outgrown) for (const [words, area] of [[['Lesser', 'Medium'], 15], [['Greater', 'Grand'], 30], [['Giant', 'Colossal'], 42], [['Gargantuan'], 52], [['Transcendent'], 62]] as const)
    block(`Flasks too small from area level ${area}`, 'Hide', [`AreaLevel >= ${area}`, 'Quality 0', 'Rarity Normal Magic', 'Class == "Life Flasks" "Mana Flasks"', `BaseType ${quote([...words])}`]);
  if (!o.flasks) block('Flasks and charms', 'Hide', [maps, 'Rarity Normal Magic', 'Class == "Life Flasks" "Mana Flasks" "Charms"']);

  return [`# Made with Exile Workbench. ${PRESETS[o.preset].name}, ${about.league} prices from ${about.when}.\n# Anything without a rule below is shown the way the game shows it.`, ...out].join('\n\n') + '\n';
}

/** What a filter does to the traded items, for the summary beside the preview. */
export function tally(ranked: Ranked[]) {
  const out: Record<Tier, number> = { top: 0, high: 0, mid: 0, low: 0, hide: 0 };
  for (const r of ranked) out[r.tier]++;
  return out;
}

const toText = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
/** Settings as short text for a link. Only what differs from a new filter is kept. */
export function encodeFilter(o: FilterOptions) {
  const f = freshFilter() as unknown as Record<string, unknown>, diff = Object.fromEntries(Object.entries(o).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(f[k])));
  return toText(new TextEncoder().encode(JSON.stringify(diff)));
}
export function decodeFilter(text: string): FilterOptions | null {
  try {
    const raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? tidyFilter(raw) : null;
  } catch { return null; }
}

/** Gear bases by item class, then by defence letters. Built by scripts/update-game-data.mjs. */
export type GearData = Record<string, Record<string, string[]>>;
/** The gear types and defences a character wears, from the names of its items. A magic item's name holds its base. */
export function fit(worn: string[], data: GearData): { classes: string[]; defences: Defence[] } {
  const classes = new Set<string>(), defences = new Set<Defence>();
  for (const text of worn) {
    let best = { name: '', cls: '', kind: '' };
    for (const [cls, kinds] of Object.entries(data)) for (const [kind, names] of Object.entries(kinds)) for (const name of names) if (name.length > best.name.length && ` ${text} `.includes(` ${name} `)) best = { name, cls, kind };
    if (!GEAR.includes(best.cls)) continue;
    classes.add(best.cls);
    if (WORN.includes(best.cls)) for (const d of best.kind) defences.add(d as Defence);
  }
  return { classes: GEAR.filter((c) => classes.has(c)), defences: DEFENCES.map(([d]) => d).filter((d) => defences.has(d)) };
}
