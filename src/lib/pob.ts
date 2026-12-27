// Reads Path of Building for PoE2 export codes: base64url text of a zlib-compressed XML file.
import { resistsOf, RESISTS, type Resist } from './item.ts';
import { ATTRIBUTES, type Attribute, type Build, type Tree } from './tree.ts';

export interface Xml { tag: string; at: Record<string, string>; kids: Xml[]; text: string }
export interface Gear { slot: string; name: string; base: string; rarity: string; lines: string[]; res: Record<Resist, number>;
  /** Missing on characters connected before these were kept. */
  level?: number; kinds?: ('' | 'implicit' | 'rune')[];
  /** What the item card shows above the modifiers. `stated` holds defences when the code spells them out. */
  /** For a jewel, the passive tree socket it sits in. Missing on characters connected before this was kept. */
  node?: number;
  quality?: number; sockets?: number; runes?: string[]; req?: number; stated?: { ar?: number; ev?: number; es?: number } }
export interface Character {
  cls: string; asc: string; level: number; life: number | null; build: Build; skipped: number;
  /** Passives of the second weapon set that join onto the build. Those of the first set are part of the build. */
  second: number[];
  /** Passives of the build that count for the first weapon set only, and passives of a third set that join onto the build. */
  first: number[]; third: number[];
  /** l: the gem's level, missing on characters connected before it was kept. in: the gem this skill is socketed in, such as Cast on Critical. */
  skills: { n: string; s: string[]; l?: number; in?: string }[]; gear: Gear[]; jewels: Gear[]; passives: Record<Resist, number>; campaign: Record<Resist, number>;
  /** Resistances before the cap, and the caps, as Path of Building works them out. Null when the code has none. */
  totals: { sum: Record<Resist, number>; max: Record<Resist, number> } | null;
}
const MAX = 20_000_000; // characters of XML; real builds are far smaller
const NOT_CODE = 'This is not a Path of Building code. In Path of Building, open Import/Export Build, choose Generate, then Copy.';

export async function decodeCode(raw: string): Promise<string> {
  const code = raw.trim();
  if (/^https?:\/\//i.test(code)) throw new Error('This is a link. Open it and copy the code itself, or generate a code in Path of Building.');
  try {
    const bytes = Uint8Array.from(atob(code.replace(/\s/g, '').replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).pipeThrough(new TextDecoderStream()).getReader();
    let out = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return out;
      out += value;
      if (out.length > MAX) { await reader.cancel(); throw new Error(); }
    }
  } catch { throw new Error(NOT_CODE); }
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
  const code = hex ? parseInt(hex, 16) : dec ? Number(dec) : 0;
  return code ? (code <= 0x10ffff ? String.fromCodePoint(code) : '') : ENTITY[name] ?? all;
});
export function parseXml(src: string): Xml {
  const top: Xml = { tag: '', at: {}, kids: [], text: '' }, stack = [top];
  for (const m of src.matchAll(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    const [, cdata, close, tag, attrs, self, text] = m, open = stack[stack.length - 1];
    if (cdata) open.text += cdata;
    else if (text) open.text += plain(text);
    else if (close) { if (stack.length > 1) stack.pop(); }
    else if (tag) {
      const node: Xml = { tag, at: {}, kids: [], text: '' };
      for (const [, k, a, b] of attrs.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.at[k] = plain(a ?? b);
      open.kids.push(node);
      if (!self) stack.push(node);
    }
  }
  return top;
}
const all = (n: Xml | undefined, tag: string) => n?.kids.filter((k) => k.tag === tag) ?? [];
const one = (n: Xml | undefined, tag: string) => all(n, tag)[0];
const ids = (s = '') => (s.match(/\d+/g) ?? []).map(Number);

/** Item text as saved by Path of Building: lines carry {tags}, and unfixed rolls a {range:0.5}. */
export function gearOf(slot: string, item: Xml): Gear {
  const raw = item.text.split('\n').map((l) => l.trim()).filter(Boolean);
  const at = raw.findIndex((l) => /^rarity:/i.test(l)), rarity = raw[at]?.slice(7).trim().toLowerCase() ?? '';
  const titled = rarity === 'rare' || rarity === 'unique' || rarity === 'relic';
  const variant = item.at.variant ?? raw.find((l) => /^selected variant:/i.test(l))?.split(':')[1].trim();
  let implicits = Number(raw.find((l) => /^implicits:/i.test(l))?.split(':')[1] ?? 0), past = false;
  const kinds: NonNullable<Gear['kinds']> = [];
  const lines = raw.slice(at + (titled ? 3 : 2)).flatMap((l) => {
    if (/^implicits:/i.test(l)) { past = true; return []; }
    const tags = l.match(/^(?:\{[^}]*\})*/)![0], text = l.slice(tags.length);
    const early = past && implicits-- > 0; // the first modifiers after "Implicits: n" are implicits, runes and enchantments
    const only = tags.match(/\{variant:([\d,]+)\}/)?.[1].split(',');
    if (tags.includes('{disabled}') || (only && variant && !only.includes(variant))) return [];
    if (!tags && /^[A-Z][\w /]*: ?/.test(text)) return []; // properties such as "Item Level: 80"
    kinds.push(/\{(rune|enchant)\}/.test(tags) ? 'rune' : early ? 'implicit' : '');
    const range = Number(tags.match(/\{range:([\d.]+)/)?.[1] ?? 0.5);
    return [text.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, (_, a, b) => {
      const v = Number(a) + (Number(b) - Number(a)) * range;
      return String(/\./.test(a + b) ? Math.round(v * 100) / 100 : Math.round(v));
    })];
  });
  const field = (name: string) => Number(raw.find((l) => l.toLowerCase().startsWith(name + ':'))?.split(':')[1]) || undefined;
  const runes = raw.flatMap((l) => (/^rune: (?!none$)/i.test(l) ? [l.slice(5).trim()] : []));
  const stated = { ar: field('armour'), ev: field('evasion'), es: field('energy shield') };
  return { slot, rarity, name: raw[at + 1] ?? 'Item', base: titled ? raw[at + 2] ?? '' : '', lines, kinds, res: resistsOf({ lines }),
    level: field('item level'), quality: field('quality'), req: field('levelreq'), sockets: raw.find((l) => /^sockets:/i.test(l))?.match(/\bS\b/g)?.length,
    ...(runes.length && { runes }), ...((stated.ar || stated.ev || stated.es) && { stated }) };
}

/** `meta` names the gems that hold other skills. Without it, every skill stands alone. */
export function readCharacter(xml: string, tree: Tree, meta?: ReadonlySet<string>): Character {
  const root = one(parseXml(xml), 'PathOfBuilding2');
  if (!root) throw new Error(/<PathOfBuilding\b/.test(xml) ? 'This build is for Path of Exile 1. Export it from the Path of Exile 2 version of Path of Building.' : NOT_CODE);
  const info = one(root, 'Build'), trees = one(root, 'Tree'), specs = all(trees, 'Spec'), spec = specs[Number(trees?.at.activeSpec ?? 1) - 1] ?? specs[0];
  const cls = tree.data.classes.find((c) => c.name === info?.at.className);
  if (!cls || !spec) throw new Error(`This site has no passive tree for the class “${info?.at.className ?? 'unknown'}”.`);
  const asc = cls.ascendancies.find((a) => a.name === info!.at.ascendClassName || a.id === spec.at.ascendancyInternalId);

  const second = new Set(ids(one(spec, 'WeaponSet2')?.at.nodes)), third = new Set(ids(one(spec, 'WeaponSet3')?.at.nodes)), over = one(spec, 'Overrides');
  const nodes = new Set(ids(spec.at.nodes).filter((id) => !second.has(id) && !third.has(id)));
  for (const v of all(over, 'VariantOverride')) if (tree.node(Number(v.at.effectId))?.o === Number(v.at.nodeId)) nodes.add(Number(v.at.effectId));
  const attrs = new Map<number, Attribute>(), picks = one(over, 'AttributeOverride')?.at ?? {};
  ([picks.strNodes, picks.dexNodes, picks.intNodes]).forEach((list, i) => { for (const id of ids(list)) attrs.set(id, ATTRIBUTES[i]); });
  // Starting points and masteries cost nothing, and the planner does not store them.
  const spent = [...nodes].filter((id) => !['start', 'ascstart', 'mastery'].includes(tree.node(id)?.k));
  // Permanent campaign rewards are stored as free passives that nothing on the tree connects to.
  const reward = (id: number) => !!tree.node(id)?.f && !tree.links.has(id);
  const swaps = new Map(all(over, 'VariantOverride').map((v) => [Number(v.at.nodeId), Number(v.at.effectId)]));
  const rewards = spent.filter(reward).flatMap((id) => { const to = swaps.get(id); return (to === undefined ? undefined : tree.node(to)?.s ?? tree.data.overrides[to]?.s) ?? tree.node(id).s ?? []; });
  const build = tree.prune({ cls: cls.index, asc: asc?.id ?? null, nodes: new Set(spent.filter((id) => !reward(id))), attrs });
  const joined = (own: Set<number>) => { const all = own.size ? tree.prune({ ...build, nodes: new Set([...build.nodes, ...own]) }).nodes : build.nodes; return [...own].filter((id) => all.has(id) && !build.nodes.has(id)); };

  const sk = one(root, 'Skills'), sets = all(sk, 'SkillSet');
  const groups = all(sets.find((s) => s.at.id === sk?.at.activeSkillSet) ?? sets[0] ?? sk, 'Skill');
  const skills = groups.filter((g) => g.at.enabled !== 'false' && g.at.removed !== 'true').flatMap((g) => {
    const gems = all(g, 'Gem').filter((x) => x.at.enabled !== 'false' && x.at.nameSpec);
    const isSupport = (x: Xml) => /Support/.test(x.at.gemId ?? x.at.skillId ?? '');
    const supports = gems.filter(isSupport).map((x) => x.at.nameSpec).slice(0, 5);
    // A gem such as Cast on Critical comes first, and the other skills in its group are the ones socketed in it.
    const active = gems.filter((x) => !isSupport(x)), holder = active.length > 1 ? active.find((x) => meta?.has(x.at.nameSpec)) : undefined;
    return (holder ? [holder, ...active.filter((x) => x !== holder)] : active).map((x, i) => ({ n: x.at.nameSpec, s: i ? [] : supports,
      ...(Number(x.at.level) > 0 && { l: Number(x.at.level) }), ...(holder && i && { in: holder.at.nameSpec }) }));
  });

  const bag = one(root, 'Items'), items = new Map(all(bag, 'Item').map((i) => [i.at.id, i])), itemSets = all(bag, 'ItemSet');
  const worn = itemSets.find((s) => s.at.id === bag?.at.activeItemSet) ?? itemSets[0];
  const gear = all(worn, 'Slot').flatMap((s) => { const i = items.get(s.at.itemId); return i && !/Swap|Socket/.test(s.at.name) ? [gearOf(s.at.name, i)] : []; });
  const jewels = all(one(spec, 'Sockets'), 'Socket').flatMap((s) => { const i = items.get(s.at.itemId); return i && build.nodes.has(Number(s.at.nodeId)) ? [{ ...gearOf('Jewel', i), node: Number(s.at.nodeId) }] : []; });
  const stat = (name: string) => Number(all(info, 'PlayerStat').find((s) => s.at.stat === name)?.at.value ?? NaN), life = stat('Life');
  const each = (f: (name: string) => number) => Object.fromEntries(RESISTS.map((r) => [r, f(r[0].toUpperCase() + r.slice(1) + 'Resist')])) as Record<Resist, number>;
  const sum = each((n) => stat(n) + (stat(n + 'OverCap') || 0)), max = each((n) => (stat(n + 'OverCap') > 0 ? stat(n) : Math.max(75, stat(n))));
  return {
    cls: cls.name, asc: asc?.name ?? '', level: Number(info!.at.level) || 1, life: life > 0 ? Math.round(life) : null,
    build, skipped: spent.filter((id) => !reward(id)).length - build.nodes.size, second: joined(second), third: joined(third), first: ids(one(spec, 'WeaponSet1')?.at.nodes).filter((id) => build.nodes.has(id)),
    campaign: resistsOf({ lines: rewards }), totals: RESISTS.every((r) => Number.isFinite(sum[r])) ? { sum, max } : null, skills, gear, jewels,
    passives: resistsOf({ lines: [...build.nodes].flatMap((id) => tree.info(id, build).s) }),
  };
}

const SLOT: Record<string, string> = { 'Weapon 1': 'Main hand', 'Weapon 2': 'Off hand' };
const FILLED = ['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2', 'Main hand', 'Off hand'];
/** Rows for the resistances page. Empty slots become 0, so nothing is left from another character. */
export function resistRows(c: Character) {
  const sum = (list: Record<Resist, number>[]) => Object.fromEntries(RESISTS.map((r) => [r, list.reduce((n, x) => n + x[r], 0)])) as Record<Resist, number>;
  const slotOf = (g: Gear) => SLOT[g.slot] ?? g.slot;
  const rows = {
    ...Object.fromEntries(FILLED.map((slot) => [slot, sum(c.gear.filter((g) => slotOf(g) === slot).map((g) => g.res))])),
    Jewels: sum(c.jewels.map((j) => j.res)), Passives: sum([c.passives]), 'Campaign bonuses': sum([c.campaign]),
    Other: sum(c.gear.filter((g) => !FILLED.includes(slotOf(g))).map((g) => g.res)),
  };
  // Effects that lines alone do not show, such as stronger rings, are the gap to Path of Building's endgame totals.
  if (c.totals) { const have = sum(Object.values(rows)); for (const r of RESISTS) rows.Other[r] += c.totals.sum[r] - have[r] + (r === 'chaos' ? 0 : 60); }
  return rows;
}
