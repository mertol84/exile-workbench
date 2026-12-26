// Downloads PoE2 game data into compact files under public/data.
// Run after each game patch: npm run data:game
import { mkdir, rm, writeFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url), OUT = new URL('public/data/', ROOT);
const TREE = 'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/main/data.json';
const REPOE = 'https://repoe-fork.github.io/poe2/';
const headers = { 'User-Agent': 'exile-workbench/0.1' };
async function get(url, type = 'json') {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${url} returned ${r.status}`);
  return r[type]();
}
// "<underline>{Name}" -> "Name", and "[Hit|Hits] deal [Fire] damage" -> "Hits deal Fire damage"
const clean = (s) => (s ?? '').replace(/<[a-z]+>\{([^}]*)\}/g, '$1').replace(/\[([^\]|]*)\|([^\]]*)\]/g, '$2').replace(/\[([^\]]*)\]/g, '$1');
const lines = (stats) => stats.flatMap((s) => clean(s).split('\n'));
const round = Math.round;

const [tree, bases, mods, byBase, gems, index, itemClassNames] = await Promise.all([
  get(TREE), get(REPOE + 'base_items.min.json'), get(REPOE + 'mods.min.json'),
  get(REPOE + 'mods_by_base.min.json'), get(REPOE + 'skill_gems.min.json'), get(REPOE, 'text'), get(REPOE + 'item_classes.min.json'),
]);
const version = index.match(/version ([\d.]+)/)?.[1] ?? 'unknown';

// Classes and ascendancies without a name are not in the game yet.
const classes = tree.classes.map((c, i) => ({
  index: i, name: c.name, overrides: c.overridePairs ?? {},
  ascendancies: c.ascendancies.filter((a) => a.name).map((a) => ({ id: a.id, name: a.name, overrides: a.overridePairs ?? {} })),
})).filter((c) => c.ascendancies.length);
const live = new Set(classes.flatMap((c) => c.ascendancies.map((a) => a.id)));
const nodes = {}, edges = [], seen = new Set();
for (const [id, n] of Object.entries(tree.nodes)) {
  if (id === 'root' || (n.ascendancyId && !live.has(n.ascendancyId))) continue;
  const k = n.classStartIndex ? 'start' : n.isAscendancyStart ? 'ascstart' : n.isMastery ? 'mastery' : n.isKeystone ? 'keystone'
    : n.isNotable ? 'notable' : n.isJewelSocket ? 'jewel' : n.isGenericAttribute ? 'attr' : 'small';
  const s = lines(n.stats);
  if (n.grantedSkill?.typeLine) s.push(`Grants skill: ${n.grantedSkill.typeLine}`);
  nodes[id] = {
    x: round(n.x), y: round(n.y), n: clean(n.name), k, ...(s.length && { s }),
    ...(n.ascendancyId && { a: n.ascendancyId }), ...(n.classStartIndex && { c: n.classStartIndex }),
    ...(n.unlockConstraint && { u: { a: n.unlockConstraint.ascendancy, n: (n.unlockConstraint.nodes ?? []).map(Number) } }),
    ...(n.isMultipleChoiceOption && { o: Number(n.multipleChoiceParent) }), ...(n.isFree && { f: 1 }),
  };
}
// Edges are [from, to], plus the circle centre [x, y] when the link is an arc.
for (const id of Object.keys(nodes)) {
  const n = tree.nodes[id];
  for (const to of n.out) {
    const m = tree.nodes[to], key = [id, to].sort().join();
    if (!nodes[to] || seen.has(key) || n.ascendancyId !== m.ascendancyId) continue;
    seen.add(key);
    const arc = n.connections?.find((c) => c.to === to) ?? m.connections?.find((c) => c.to === id);
    const g = tree.groups[n.group];
    edges.push(arc?.orbitX !== undefined ? [+id, +to, round(arc.orbitX), round(arc.orbitY)]
      : n.group === m.group && n.orbit === m.orbit && n.orbit ? [+id, +to, round(g.x), round(g.y)] : [+id, +to]);
  }
}
const overrides = Object.fromEntries(Object.entries(tree.skillOverrides).map(([id, o]) => [id, { n: clean(o.name), s: lines(o.stats) }]));

const CLASSES = ['Amulets', 'Rings', 'Belts', 'Helmets', 'Body Armours', 'Gloves', 'Boots', 'Bucklers', 'Targes', 'Crest Shields',
  'Tower Shields', 'Foci', 'Quivers', 'Bows', 'Crossbows', 'Quarterstaves', 'Spears', 'One Hand Maces', 'Two Hand Maces', 'One Hand Swords',
  'Two Hand Swords', 'One Hand Axes', 'Two Hand Axes', 'Daggers', 'Claws', 'Flails', 'Talismans', 'Wands', 'Staves', 'Sceptres', 'Traps',
  'Jewels', 'Life Flasks', 'Mana Flasks', 'Charms', 'Waystones', 'Tablet', 'Relics'];
await rm(new URL('mods/', OUT), { recursive: true, force: true });
await mkdir(new URL('mods/', OUT), { recursive: true });
const save = (name, data) => writeFile(new URL(name, OUT), JSON.stringify(data));
const itemClasses = [];
for (const cls of CLASSES) {
  const groups = [], used = {};
  for (const [tags, group] of Object.entries(byBase[cls] ?? {})) {
    if (/not_for_sale|demigods/.test(tags)) continue;
    const names = [...new Set(group.bases.map((b) => bases[b]).filter((b) => b?.release_state === 'released' && b.name)
      .sort((a, b) => a.drop_level - b.drop_level).map((b) => b.name))];
    const families = [];
    for (const affix of ['prefix', 'suffix']) for (const family of Object.values(group.mods[affix] ?? {})) {
      const tiers = Object.entries(family).filter(([id]) => mods[id]?.text).sort((a, b) => a[1] - b[1]).map(([id]) => id);
      if (tiers.length) families.push({ affix, tiers });
    }
    if (!names.length || !families.length) continue;
    for (const f of families) for (const id of f.tiers) used[id] = { t: clean(mods[id].text), n: mods[id].name, l: mods[id].required_level, g: mods[id].groups };
    groups.push({ bases: names, families });
  }
  if (!groups.length) { console.warn('No data for', cls); continue; }
  const file = cls.toLowerCase().replaceAll(' ', '-') + '.json';
  await save('mods/' + file, { groups, mods: used });
  itemClasses.push({ name: cls === 'Tablet' ? 'Tablets' : cls, file });
}
const gemList = Object.values(gems).filter((g) => g.base_item.release_state === 'released' && g.base_item.display_name && !/^\[?(DNT|UNUSED)/i.test(g.base_item.display_name))
  .map((g) => ({ n: g.base_item.display_name, t: g.gem_type, r: (g.recommended_supports ?? []).map((id) => gems[id]?.base_item.display_name).filter(Boolean) }));
// Every item name, so loot filters can be checked for ones the game no longer knows.
const names = [...new Set(Object.values(bases).filter((b) => b.name && b.release_state !== 'unreleased').map((b) => b.name))].sort();
// Gear bases by item class and defence (a armour, e evasion, s energy shield), so a loot filter can be fitted to a character.
const WORN = new Set(CLASSES.slice(0, CLASSES.indexOf('Jewels'))), gear = {};
for (const b of Object.values(bases)) {
  const cls = itemClassNames[b.item_class]?.name;
  if (!WORN.has(cls) || b.release_state !== 'released' || !b.name || /^\[|not_for_sale|demigods/.test(b.name + b.tags)) continue;
  const kind = (b.properties.armour ? 'a' : '') + (b.properties.evasion ? 'e' : '') + (b.properties.energy_shield ? 's' : '');
  const list = ((gear[cls] ??= {})[kind] ??= []);
  if (!list.includes(b.name)) list.push(b.name);
}
for (const kinds of Object.values(gear)) for (const list of Object.values(kinds)) list.sort();
const uniqueGems = [...new Map(gemList.map((g) => [g.t + g.n, g])).values()].sort((a, b) => a.n.localeCompare(b.n));
await Promise.all([
  save('tree.json', { classes, nodes, edges, overrides }), save('gems.json', uniqueGems), save('names.json', names), save('gear.json', gear),
  writeFile(new URL('src/data/game.json', ROOT), JSON.stringify({ version, itemClasses, classes: classes.map((c) => ({ name: c.name, index: c.index, ascendancies: c.ascendancies.map((a) => a.name) })) }, null, 1) + '\n'),
]);
console.log(`Game ${version}: ${Object.keys(nodes).length} passives, ${edges.length} links, ${itemClasses.length} item classes, ${uniqueGems.length} gems`);
