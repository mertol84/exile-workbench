// Reads loot filters: finds lines the game would reject and works out which rule an item meets.
import { parseItem } from './item.ts';

export interface Line { key: string; value: string; line: number }
export interface Block { type: 'Show' | 'Hide' | 'Minimal'; note: string; line: number; conditions: Line[]; actions: Line[]; goOn: boolean }
export interface Problem { line: number; text: string }

/** Item class names in 1.0. The old "Shields" class was split in four. */
export const CLASSES = ['Life Flasks', 'Mana Flasks', 'Currency', 'Amulets', 'Rings', 'Claws', 'Daggers', 'Wands', 'One Hand Swords', 'One Hand Axes', 'One Hand Maces', 'Bows', 'Staves', 'Two Hand Swords', 'Two Hand Axes', 'Two Hand Maces',
  'Skill Gems', 'Support Gems', 'Quivers', 'Belts', 'Gloves', 'Boots', 'Body Armours', 'Helmets', 'Tower Shields', 'Crest Shields', 'Targes', 'Bucklers', 'Small Relics', 'Medium Relics', 'Large Relics', 'Stackable Currency', 'Quest Items', 'Sceptres', 'Charms',
  'Waystones', 'Fishing Rods', 'Map Fragments', 'Hideout Doodads', 'Microtransactions', 'Jewels', 'Divination Cards', 'Misc Map Items', 'Leaguestones', 'Pantheon Souls', 'Pieces', 'Abyss Jewels', 'Incursion Items', 'Delve Socketable Currency', 'Incubators', 'Shards', 'Shard Hearts',
  'Quarterstaves', 'Delve Stackable Socketable Currency', 'Atlas Upgrade Items', 'Hidden Items', 'Contracts', 'Heist Gear', 'Heist Tools', 'Heist Cloaks', 'Heist Brooches', 'Blueprints', 'Trinkets', 'Heist Targets', 'Expedition Logbooks', 'Expedition Logbook', 'Archnemesis Mods',
  'Spears', 'Crossbows', 'Foci', 'Instance Local Items', 'Sentinels', 'Memories', 'Flails', 'Relics', 'Sanctified Relics', 'Breachstones', 'Vault Keys', 'Trial Coins', 'Traps', 'Inscribed Ultimatum', 'Augment', 'Tablet', 'Omen', 'Talismans', 'Uncut Skill Gems', 'Uncut Support Gems', 'Uncut Spirit Gems',
  'Transcendent Arm', 'Transcendent Leg', 'Wombgifts', 'Pinnacle Keys', 'Coin'];
/** Keywords on the official filter page, https://www.pathofexile.com/item-filter/about */
const CONDITIONS = new Set(`AlternateQuality AlwaysShow AnyEnchantment ArchnemesisMod AreaLevel BaseArmour BaseEnergyShield BaseEvasion BaseWard BaseDefencePercentile BaseType BlightedMap Corrupted ElderItem ElderMap Exceptional Fated Foulborn FracturedItem HasImplicitMod Identified Imbued IsVaalUnique Mirrored MirageMap Replica Scourged ShapedMap ShaperItem SynthesisedItem TwiceCorrupted UberBlightedMap Vestigial ZanaMemory HasVaalUniqueMod Class CorruptedMods DropLevel EnchantmentPassiveNode EnchantmentPassiveNum GemLevel HasCruciblePassiveTree HasEaterOfWorldsImplicit HasSearingExarchImplicit HasEnchantment HasExplicitMod HasInfluence Height Width ItemLevel LinkedSockets MapTier MemoryStrands Quality Rarity SocketGroup Sockets StackSize TransfiguredGem UnidentifiedItemTier WaystoneTier`.split(' '));
const ACTIONS = new Set('PlayAlertSound PlayAlertSoundPositional CustomAlertSound CustomAlertSoundOptional DisableDropSound EnableDropSound DisableDropSoundIfAlertSound EnableDropSoundIfAlertSound MinimapIcon PlayEffect SetTextColor SetBorderColor SetBackgroundColor SetFontSize'.split(' '));
const COLOURS = 'Red|Green|Blue|Brown|White|Yellow|Cyan|Grey|Orange|Pink|Purple', SHAPES = 'Circle|Diamond|Hexagon|Square|Star|Triangle|Cross|Moon|Raindrop|Kite|Pentagon|UpsideDownHouse';

const words = (value: string) => (value.match(/"[^"]*"|[^\s"]+/g) ?? []).map((w) => w.replaceAll('"', ''));
/** The operator and what follows it. No operator is an empty string. */
const split = (value: string) => { const m = value.match(/^(==|!=|<=|>=|=|!|<|>)?\s*(.*)$/)!; return { op: m[1] ?? '', rest: m[2] }; };
const within = (list: string[], min: number, max: number) => list.every((n) => /^-?\d+$/.test(n) && Number(n) >= min && Number(n) <= max);

function wrong({ key, value }: Line, names: Set<string> | null): string | null {
  const w = words(value);
  if (/^Set(Text|Border|Background)Color$/.test(key)) return (w.length === 3 || w.length === 4) && within(w, 0, 255) ? null : `${key} needs three or four numbers from 0 to 255.`;
  if (key === 'SetFontSize') return w.length === 1 && within(w, 1, 45) ? null : 'SetFontSize needs one number from 1 to 45.';
  if (/^PlayAlertSound/.test(key)) return w[0] === 'None' || (w.length >= 1 && w.length <= 2 && within(w.slice(0, 1), 1, 16) && within(w.slice(1), 0, 300)) ? null : `${key} needs a sound from 1 to 16, then a volume from 0 to 300.`;
  if (key === 'PlayEffect') return new RegExp(`^(None|(${COLOURS})( Temp)?)$`).test(w.join(' ')) ? null : `“${value}” is not a beam colour.`;
  if (key === 'MinimapIcon') return new RegExp(`^(-1.*|[0-2] (${COLOURS}) (${SHAPES}))$`).test(w.join(' ')) ? null : 'MinimapIcon needs a size from 0 to 2, a colour and a shape.';
  if (ACTIONS.has(key)) return null;
  const { op, rest } = split(value), list = words(rest);
  if (!list.length) return `${key} has no value.`;
  if (key === 'Class') {
    const bad = list.filter((c) => (op === '==' ? !CLASSES.includes(c) : !CLASSES.some((x) => x.toLowerCase().includes(c.toLowerCase()))));
    return bad.length ? `There is no item class called ${bad.map((b) => `“${b}”`).join(', ')}.${bad.includes('Shields') ? ' It was split into Tower Shields, Crest Shields, Targes and Bucklers.' : ''}` : null;
  }
  if (key === 'BaseType' && names) {
    const all = op === '==' ? null : [...names].map((n) => n.toLowerCase());
    const bad = list.filter((b) => (all ? !all.some((n) => n.includes(b.toLowerCase())) : !names.has(b)));
    return bad.length ? `This site does not know ${bad.join(', ')}. ${bad.length === 1 ? 'It may have been' : 'They may have been'} renamed or removed, which can stop a filter from loading.` : null;
  }
  return null;
}

/** Splits a filter into rules and lists lines the game is likely to reject. Item names are only checked when given. */
export function readFilter(text: string, names: Set<string> | null = null): { blocks: Block[]; problems: Problem[] } {
  const blocks: Block[] = [], problems: Problem[] = [];
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1, body = raw.match(/^(?:[^"#]|"[^"]*")*/)![0].trim(), note = raw.slice(raw.indexOf('#') + 1).trim();
    if (!body) { if (/^\s*"/.test(raw)) problems.push({ line, text: 'A quotation mark is not closed.' }); return; }
    const key = body.split(/\s/)[0], value = body.slice(key.length).trim(), open = blocks.at(-1), at = { key, value, line };
    if (key === 'Show' || key === 'Hide' || key === 'Minimal') blocks.push({ type: key, note: raw.includes('#') ? note : '', line, conditions: [], actions: [], goOn: false });
    else if (key === 'Import') problems.push({ line, text: `This filter also loads ${value || 'another file'}, which is not checked here.` });
    else if (!open) problems.push({ line, text: `“${key}” comes before the first Show or Hide.` });
    else if (key === 'Continue') open.goOn = true;
    else if (raw.slice(raw.indexOf(body) + body.length).trim().startsWith('"')) problems.push({ line, text: 'A quotation mark is not closed.' });
    else if (!CONDITIONS.has(key) && !ACTIONS.has(key)) problems.push({ line, text: `“${key}” is not a filter keyword.` });
    else {
      const bad = wrong(at, names);
      if (bad) problems.push({ line, text: bad });
      (CONDITIONS.has(key) ? open.conditions : open.actions).push(at);
    }
  });
  if (!blocks.length) problems.push({ line: 1, text: 'There are no Show or Hide rules in this text.' });
  return { blocks, problems };
}

/** What a filter can ask about an item. Null means the item text does not say. */
export interface Facts {
  cls: string; base: string; rarity: string; area: number; level: number | null; quality: number; sockets: number; stack: number; waystone: number; gem: number | null;
  corrupted: boolean; twice: boolean; mirrored: boolean; identified: boolean;
  /** Defences of the item. Only "none" and "some" are safe to compare, since a filter asks about the base. */ armour: number | null; evasion: number | null; shield: number | null;
  /** The tier the game shows on an unidentified item. */ tier: number | null;
}
const RARITY = ['normal', 'magic', 'rare', 'unique'];
/** Reads a copied item. Names are needed to find the base inside a magic item's name. */
export function factsOf(raw: string, area: number, names: Iterable<string> = []): Facts {
  const item = parseItem(raw), get = (re: RegExp) => { const m = item.lines.map((l) => l.match(re)).find(Boolean); return m ? Number(m[1].replace(/\D/g, '')) : null; }, has = (re: RegExp) => item.lines.some((l) => re.test(l));
  let base = item.base.replace(/^Superior /, '');
  if (item.rarity === 'magic') { let best = ''; for (const n of names) if (n.length > best.length && ` ${base} `.includes(` ${n} `)) best = n; base = best || base; }
  const waystone = /waystone/i.test(item.cls) ? get(/^Waystone Tier: (\d+)/i) ?? (Number(`${item.name} ${item.base}`.match(/\(Tier (\d+)\)/)?.[1] ?? 0)) : 0;
  return { cls: item.cls, base, rarity: item.rarity, area, level: item.level, quality: get(/^Quality[^:]*: \+?(\d+)%/i) ?? 0, sockets: item.lines.find((l) => /^Sockets:/i.test(l))?.slice(8).match(/\S/g)?.length ?? 0,
    stack: get(/^Stack Size: ([\d.,\s]+)/i) ?? 1, waystone, gem: Number(base.match(/\(Level (\d+)\)/)?.[1] ?? 0) || (/gem/i.test(item.cls) ? get(/^Level: (\d+)/i) : 0),
    corrupted: has(/^(twice )?corrupted$/i), twice: has(/^twice corrupted$/i), mirrored: has(/^mirrored$/i), identified: !has(/^unidentified$/i),
    armour: get(/^Armour: (\d+)/i) ?? 0, evasion: get(/^Evasion Rating: (\d+)/i) ?? 0, shield: get(/^Energy Shield: (\d+)/i) ?? 0, tier: get(/^Unidentified Tier: (\d+)/i) ?? (has(/^unidentified$/i) ? null : 0) };
}

/** True, false, or null when the item text cannot settle it. */
export function meets({ key, value }: Line, f: Facts): boolean | null {
  const { op, rest } = split(value), list = words(rest);
  const number = (have: number | null) => {
    if (have === null || !list.every((n) => /^\d+$/.test(n))) return null;
    const test = (n: number) => (op === '>=' ? have >= n : op === '<=' ? have <= n : op === '>' ? have > n : op === '<' ? have < n : have === n);
    return op === '!' || op === '!=' ? !list.some((n) => test(Number(n))) : list.some((n) => test(Number(n)));
  };
  /** An item shows its defence after quality and modifiers, so only a comparison with nothing is certain. */
  const some = (have: number | null) => { const zero = list.length === 1 && list[0] === '0'; return have === null ? null : zero || have === 0 ? number(have) : null; };
  const flag = (have: boolean) => have === !/^false$/i.test(list[0] ?? '');
  const name = (have: string) => { const h = have.toLowerCase(), hit = list.some((n) => (op === '==' ? h === n.toLowerCase() : h.includes(n.toLowerCase()))); return op === '!' || op === '!=' ? !hit : hit; };
  switch (key) {
    case 'Class': return name(f.cls);
    case 'BaseType': return name(f.base);
    case 'Rarity': {
      const mine = RARITY.indexOf(f.rarity), want = list.map((r) => RARITY.indexOf(r.toLowerCase()));
      const test = (have: number) => { const any = want.some((n) => (op === '>=' ? have >= n : op === '<=' ? have <= n : op === '>' ? have > n : op === '<' ? have < n : have === n)); return op === '!' || op === '!=' ? !any : any; };
      return mine < 0 ? (test(0) ? null : false) : test(mine); // currency and gems have no rarity of their own here
    }
    case 'AreaLevel': return number(f.area);
    case 'ItemLevel': return number(f.level);
    case 'Quality': return number(f.quality);
    case 'Sockets': return number(f.sockets);
    case 'StackSize': return number(f.stack);
    case 'WaystoneTier': return number(f.waystone);
    case 'GemLevel': return number(f.gem);
    case 'Corrupted': return flag(f.corrupted);
    case 'TwiceCorrupted': return flag(f.twice);
    case 'Mirrored': return flag(f.mirrored);
    case 'Identified': return flag(f.identified);
    case 'BaseArmour': return some(f.armour);
    case 'BaseEvasion': return some(f.evasion);
    case 'BaseEnergyShield': return some(f.shield);
    case 'UnidentifiedItemTier': return number(f.tier);
    default: return null;
  }
}

export interface Verdict { hit: Block | null; /** Earlier rules that add to its look and let matching go on. */ styles: Block[]; /** Earlier rules the item text could not settle. */ unsure: Block[]; look: Record<string, string> }
/** The first rule an item meets, with the look it ends up with. */
export function judge(blocks: Block[], f: Facts): Verdict {
  const out: Verdict = { hit: null, styles: [], unsure: [], look: {} };
  for (const b of blocks) {
    const answers = b.conditions.map((c) => meets(c, f));
    if (answers.includes(false)) continue;
    if (answers.includes(null)) { out.unsure.push(b); continue; }
    for (const a of b.actions) out.look[a.key] = a.value;
    if (b.goOn) out.styles.push(b); else { out.hit = b; break; }
  }
  return out;
}
