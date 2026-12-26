// Writes a loot filter from current prices.
import type { League } from './prices.ts';

export const PRESETS = {
  all: { name: 'Show everything', about: 'Hides nothing. Good for the campaign and your first maps.', floor: 0, gold: 0, waystone: 1, rares: 'all', magic: true, flasks: true },
  relaxed: { name: 'Relaxed', about: 'Hides normal and magic gear and the very cheapest currency.', floor: 0.0005, gold: 100, waystone: 1, rares: 'all', magic: false, flasks: true },
  steady: { name: 'Steady', about: 'Rare gear for your slots only, and currency worth a click.', floor: 0.003, gold: 300, waystone: 11, rares: 'mine', magic: false, flasks: false },
  strict: { name: 'Strict', about: 'Only what clearly sells. For fast maps.', floor: 0.015, gold: 1000, waystone: 14, rares: 'mine', magic: false, flasks: false },
} as const;
export type Preset = keyof typeof PRESETS;
export type PriceStep = 'top' | 'high' | 'mid' | 'floor';
export interface FilterOptions {
  preset: Preset; /** Prices in Exalted Orbs. Null follows the preset. */ prices: Record<PriceStep, number | null>;
  gold: number; waystone: number; rares: 'all' | 'mine' | 'none'; magic: boolean; flasks: boolean; crafted: boolean;
  classes: string[]; show: string[]; hide: string[]; sound: boolean; beams: boolean; style: 'classic' | 'clear';
}
const from = (preset: Preset) => { const { gold, waystone, rares, magic, flasks } = PRESETS[preset]; return { preset, gold, waystone, rares, magic, flasks, prices: { top: null, high: null, mid: null, floor: null } }; };
export const freshFilter = (): FilterOptions => ({ ...from('relaxed'), crafted: true, classes: ['Amulets', 'Belts', 'Rings'], show: [], hide: [], sound: true, beams: true, style: 'classic' });
export const usePreset = (o: FilterOptions, preset: Preset): FilterOptions => ({ ...o, ...from(preset) });

/** The price steps in Exalted Orbs. Presets are shares of a Divine Orb, so they fit any league. */
export function steps(o: FilterOptions, divine: number | null): Record<PriceStep, number> {
  const d = divine || 300, tidy = (n: number) => Number((n * d).toPrecision(2));
  // Rounded down, so a Divine Orb itself always reaches the top step.
  const down = (n: number) => { const unit = 10 ** (Math.floor(Math.log10(n * d)) - 1); return Number((Math.floor((n * d) / unit + 1e-9) * unit).toPrecision(2)); };
  const auto = { top: down(1), high: tidy(0.2), mid: tidy(0.03), floor: tidy(PRESETS[o.preset].floor) };
  return { top: o.prices.top ?? auto.top, high: o.prices.high ?? auto.high, mid: o.prices.mid ?? auto.mid, floor: o.prices.floor ?? auto.floor };
}

export const GEAR = ['Amulets', 'Belts', 'Body Armours', 'Boots', 'Bows', 'Bucklers', 'Claws', 'Crest Shields', 'Crossbows', 'Daggers', 'Flails', 'Foci', 'Gloves', 'Helmets', 'One Hand Axes', 'One Hand Maces', 'One Hand Swords', 'Quarterstaves', 'Quivers', 'Rings', 'Sceptres', 'Spears', 'Staves', 'Talismans', 'Targes', 'Tower Shields', 'Traps', 'Two Hand Axes', 'Two Hand Maces', 'Two Hand Swords', 'Wands'];
/** Nothing is hidden by price or type below this area level, so one filter also works while levelling. */
export const MAPS = 65;
/** Units traded in the hour before a price is trusted enough to hide an item. */
const TRUST = 10;

type Look = { size: number; text: string; border: string; back: string; sound?: number; beam?: string; icon?: string };
const LOOKS: Record<FilterOptions['style'], Record<'top' | 'high' | 'mid' | 'low' | 'gear' | 'unique', Look>> = {
  classic: {
    top: { size: 45, text: '200 20 20', border: '200 20 20', back: '255 255 255', sound: 6, beam: 'Red', icon: '0 Red Star' },
    high: { size: 45, text: '255 255 255', border: '255 255 255', back: '200 70 20', sound: 1, beam: 'Orange', icon: '0 Orange Circle' },
    mid: { size: 42, text: '20 20 20', border: '20 20 20', back: '236 217 118', sound: 2, beam: 'Yellow', icon: '1 Yellow Circle' },
    low: { size: 36, text: '236 217 118', border: '120 110 60', back: '20 20 10' },
    gear: { size: 40, text: '255 255 119', border: '124 196 174', back: '20 40 36', beam: 'Cyan Temp', icon: '2 Cyan Diamond' },
    unique: { size: 42, text: '255 200 150', border: '231 154 95', back: '70 35 12', sound: 3, beam: 'Brown', icon: '1 Brown Star' },
  },
  // Steps differ in lightness as well as hue, for anyone who cannot tell red from green.
  clear: {
    top: { size: 45, text: '0 0 0', border: '0 114 178', back: '255 255 255', sound: 6, beam: 'White', icon: '0 White Star' },
    high: { size: 45, text: '0 0 0', border: '255 255 255', back: '240 228 66', sound: 1, beam: 'Yellow', icon: '0 Yellow Square' },
    mid: { size: 42, text: '255 255 255', border: '255 255 255', back: '0 114 178', sound: 2, beam: 'Blue', icon: '1 Blue Triangle' },
    low: { size: 36, text: '200 200 200', border: '110 110 110', back: '15 15 15' },
    gear: { size: 40, text: '255 255 255', border: '86 180 233', back: '20 30 50', beam: 'Cyan Temp', icon: '2 Cyan Diamond' },
    unique: { size: 42, text: '255 255 255', border: '230 159 0', back: '90 60 0', sound: 3, beam: 'Orange', icon: '1 Orange Pentagon' },
  },
};
const quote = (names: string[]) => names.map((n) => `"${n}"`).join(' ');
const UNCUT = /^Uncut (Skill|Spirit) Gem \(Level (\d+)\)$/;
/** Levels of these cannot be told apart safely in a filter, so they share one rule. */
export const SHARED = /^Uncut Support Gem /;

export function buildFilter(items: League['items'], o: FilterOptions, divine: number | null, about: { league: string; when: string }): string {
  const at = steps(o, divine), support = Math.max(0, ...items.filter((i) => SHARED.test(i.n)).map((i) => i.p));
  items = items.filter((i) => !SHARED.test(i.n));
  const looks = LOOKS[o.style], out: string[] = [];
  const block = (note: string, kind: 'Show' | 'Hide', rules: string[], look?: Look) => out.push([`${kind} # ${note}`, ...rules, ...(look ? [`SetFontSize ${look.size}`, `SetTextColor ${look.text}`, `SetBorderColor ${look.border}`, `SetBackgroundColor ${look.back}`,
    ...(o.sound && look.sound ? [`PlayAlertSound ${look.sound} 200`] : []), ...(o.beams && look.beam ? [`PlayEffect ${look.beam}`] : []), ...(o.beams && look.icon ? [`MinimapIcon ${look.icon}`] : [])] : [])].join('\n\t'));
  const title = (t: string) => out.push(`# ${t}`), maps = `AreaLevel >= ${MAPS}`;
  const step = (price: number) => (price >= at.top ? 'top' : price >= at.high ? 'high' : price >= at.mid ? 'mid' : 'low') as 'top' | 'high' | 'mid' | 'low';
  /** Levels of an uncut gem are not part of its name in a filter. */
  const named = (n: string) => { const m = n.match(UNCUT); return m ? [`BaseType "Uncut ${m[1]} Gem"`, `GemLevel ${m[2]}`] : [`BaseType == "${n}"`]; };
  const lists = (names: string[]) => { const plain = names.filter((n) => !UNCUT.test(n)); return [...(plain.length ? [[`BaseType == ${quote(plain)}`]] : []), ...names.filter((n) => UNCUT.test(n)).map(named)]; };
  const cheap = (i: { n: string; p: number; v: number }) => i.p < at.floor && i.v / i.p >= TRUST && i.n !== 'Exalted Orb';

  if (o.show.length || o.hide.length) title('Your own lists');
  for (const rules of lists(o.show)) block('Always show', 'Show', rules, looks.high);
  for (const rules of lists(o.hide.filter((n) => !o.show.includes(n)))) block('Always hide', 'Hide', rules);

  title('Currency and other traded items, by price');
  const plain = items.filter((i) => !UNCUT.test(i.n)), NAMES = { top: 'Worth the most', high: 'High value', mid: 'Medium value', low: 'Low value' };
  for (const s of ['top', 'high', 'mid', 'low'] as const) {
    const names = plain.filter((i) => step(i.p) === s && !cheap(i)).map((i) => i.n);
    if (names.length) block(NAMES[s], 'Show', [`BaseType == ${quote(names)}`], looks[s]);
  }
  const low = plain.filter(cheap);
  for (const size of [2, 3, 5, 10, 20]) {
    const names = low.filter((i) => i.p * size >= at.floor).map((i) => i.n);
    if (names.length) block(`Cheap alone, worth it in a stack of ${size}`, 'Show', [`StackSize >= ${size}`, `BaseType == ${quote(names)}`], looks.low);
  }
  if (low.length) block('Too cheap to pick up', 'Hide', [maps, `BaseType == ${quote(low.map((i) => i.n))}`]);

  title('Uncut gems, by price');
  for (const i of items.filter((x) => UNCUT.test(x.n)).sort((a, b) => b.p - a.p)) block(`${i.n}, ${i.p} Exalted`, cheap(i) ? 'Hide' : 'Show', cheap(i) ? [maps, ...named(i.n)] : named(i.n), cheap(i) ? undefined : looks[step(i.p)]);

  block('Uncut support gems, every level', 'Show', ['BaseType "Uncut Support Gem"'], looks[step(support)]);
  title('Gold');
  if (o.gold > 0) { block('Large piles', 'Show', [`StackSize >= ${o.gold}`, 'BaseType == "Gold"'], looks.low); block('Small piles', 'Hide', [maps, 'BaseType == "Gold"']); }
  else block('Every pile', 'Show', ['BaseType == "Gold"'], looks.low);

  title('Waystones, tablets and keys');
  block('Waystones you want', 'Show', [`WaystoneTier >= ${o.waystone}`, 'Class == "Waystones"'], looks.mid);
  if (o.waystone > 1) block('Lower waystones', 'Hide', [maps, 'Class == "Waystones"']);
  block('Tablets, fragments and keys', 'Show', ['Class == "Tablet" "Map Fragments" "Pinnacle Keys" "Vault Keys"'], looks.mid);

  title('Gear');
  block('Uniques', 'Show', ['Rarity Unique'], looks.unique);
  block('Rare jewels', 'Show', ['Rarity Rare', 'Class == "Jewels"'], looks.gear);
  const mine = o.classes.filter((c) => GEAR.includes(c)), rares = o.rares === 'mine' && !mine.length ? 'all' : o.rares;
  if (mine.length && rares !== 'none') block('Rares for your slots', 'Show', ['Rarity Rare', `Class == ${quote(mine)}`], looks.gear);
  if (o.crafted) { block('Quality for salvage', 'Show', ['Quality >= 10', `Class == ${quote(GEAR)}`], { ...looks.low, size: 34 }); block('Sockets for salvage', 'Show', ['Sockets >= 2', `Class == ${quote(GEAR)}`], { ...looks.low, size: 34 }); }
  if (rares !== 'all') block('Other rares', 'Hide', [maps, 'Rarity Rare', `Class == ${quote(GEAR)}`]);
  if (!o.magic) block('Normal and magic gear', 'Hide', [maps, 'Rarity Normal Magic', `Class == ${quote(GEAR)}`]);
  if (!o.flasks) block('Flasks and charms', 'Hide', [maps, 'Rarity Normal Magic', 'Class == "Life Flasks" "Mana Flasks" "Charms"']);

  return [`# Made with Exile Workbench. ${PRESETS[o.preset].name}, ${about.league} prices from ${about.when}.\n# Anything without a rule below is shown the way the game shows it.`, ...out].join('\n\n') + '\n';
}
