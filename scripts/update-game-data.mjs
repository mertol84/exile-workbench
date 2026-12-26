// Downloads PoE2 game data into compact files under public/data.
// Run after each game patch: npm run data:game
import { mkdir, rm, writeFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url), OUT = new URL('public/data/', ROOT);
const EXPORT = 'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/main/', TREE = EXPORT + 'data.json';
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

// The game's own tree pictures, kept beside the data so the two always match. Each sheet comes with a list of where its pictures sit.
const SHEETS = ['skills', 'skills-disabled', 'frame', 'group-background', 'mastery-effect-active', 'mastery-effect-disabled',
  ...classes.map((c) => 'background-' + c.name.toLowerCase())];
await mkdir(new URL('tree/', OUT), { recursive: true });
const sheets = Object.fromEntries(await Promise.all(SHEETS.map(async (name) => {
  const [list, picture] = await Promise.all([get(`${EXPORT}assets/${name}.json`), get(`${EXPORT}assets/${name}.webp`, 'arrayBuffer')]);
  await writeFile(new URL(`tree/${name}.webp`, OUT), Buffer.from(picture));
  return [name, list.frames];
})));
const box = (sheet, key) => { const f = sheets[sheet][key]?.frame; return f && [f.x, f.y, f.w, f.h]; };
/** Where each passive's icon sits on the icon sheet. The dimmed sheet is laid out the same way. */
const passiveIcons = [], iconAt = new Map();
const icon = (kind, path) => {
  const key = `${kind === 'keystone' || kind === 'notable' ? kind : 'normal'}Active:${path}`;
  if (!iconAt.has(key)) { const at = box('skills', key); iconAt.set(key, at ? passiveIcons.push(at) - 1 : undefined); }
  return iconAt.get(key);
};
const patterns = [], patternAt = new Map();
const pattern = (path) => {
  if (!patternAt.has(path)) { const at = box('mastery-effect-active', 'masteryEffectActive:' + path); patternAt.set(path, at ? patterns.push(at) - 1 : undefined); }
  return patternAt.get(path);
};
// The export lays ascendancies out in a ring far outside the tree. The game shows the chosen one inside the circle in the middle,
// with its start at the offset given for it, so each is moved there.
const shift = {};
for (const c of tree.classes) for (const a of c.ascendancies) {
  const start = Object.values(tree.nodes).find((n) => n.isAscendancyStart && n.ascendancyId === a.id);
  if (start) shift[a.id] = [-a.offsetX - start.x, -a.offsetY - start.y];
}
const moved = (n, x, y) => { const by = shift[n.ascendancyId] ?? [0, 0]; return [round(x + by[0]), round(y + by[1])]; };
const nodes = {}, edges = [], seen = new Set();
for (const [id, n] of Object.entries(tree.nodes)) {
  if (id === 'root' || (n.ascendancyId && !live.has(n.ascendancyId))) continue;
  const k = n.classStartIndex ? 'start' : n.isAscendancyStart ? 'ascstart' : n.isMastery ? 'mastery' : n.isKeystone ? 'keystone'
    : n.isNotable ? 'notable' : n.isJewelSocket ? 'jewel' : n.isGenericAttribute ? 'attr' : 'small';
  const s = lines(n.stats);
  if (n.grantedSkill?.typeLine) s.push(`Grants skill: ${n.grantedSkill.typeLine}`);
  const [x, y] = moved(n, n.x, n.y), i = k === 'mastery' ? pattern(n.activeEffectImage) : icon(k, n.icon);
  nodes[id] = {
    x, y, n: clean(n.name), k, ...(s.length && { s }), ...(i !== undefined && { i }), ...(n.isBlighted && { b: 1 }),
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
    edges.push(arc?.orbitX !== undefined ? [+id, +to, ...moved(n, arc.orbitX, arc.orbitY)]
      : n.group === m.group && n.orbit === m.orbit && n.orbit ? [+id, +to, ...moved(n, g.x, g.y)] : [+id, +to]);
  }
}
// A replacement has no kind of its own, so its icon is looked up at each size.
const overrides = Object.fromEntries(Object.entries(tree.skillOverrides).map(([id, o]) => {
  const i = ['small', 'notable', 'keystone'].map((k) => icon(k, o.icon)).find((x) => x !== undefined);
  return [id, { n: clean(o.name), s: lines(o.stats), ...(i !== undefined && { i }) }];
}));
const named = (sheet) => Object.fromEntries(Object.keys(sheets[sheet]).map((key) => [key.split(':')[1], box(sheet, key)]));
const treeArt = {
  icons: passiveIcons, patterns, frames: named('frame'), centre: named('group-background'),
  // The picture for the class alone, then one for each of its ascendancies in the game's order, including those not out yet.
  classes: Object.fromEntries(classes.map((c) => { const sheet = 'background-' + c.name.toLowerCase(), all = tree.classes[c.index].ascendancies;
    return [c.index, { sheet, base: box(sheet, `class${c.name}:Class0`), ascendancies: Object.fromEntries(c.ascendancies.map((a) => [a.id, box(sheet, `class${c.name}:Class${all.findIndex((x) => x.id === a.id) + 1}`)])) }]; })),
  attributes: Object.fromEntries(['Strength', 'Dexterity', 'Intelligence'].map((a) => [a, icon('small', `Art/2DArt/SkillIcons/passives/plus${a.toLowerCase()}.png`)])),
};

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
await Promise.all([
  save('tree.json', { classes, nodes, edges, overrides, art: treeArt }), save('names.json', names), save('gear.json', gear),
  writeFile(new URL('src/data/game.json', ROOT), JSON.stringify({ version, itemClasses, classes: classes.map((c) => ({ name: c.name, index: c.index, ascendancies: c.ascendancies.map((a) => a.name) })) }, null, 1) + '\n'),
]);
// Reference data for the lookup tools.
const [augments, areas, monsters, keywords, characters, skills, uniques, handlers] = await Promise.all(
  ['augments', 'world_areas', 'default_monster_stats', 'keywords', 'characters', 'skills', 'uniques', 'stat_value_handlers'].map((f) => get(`${REPOE}${f}.min.json`)));
const released = (b) => b?.release_state === 'released' && b.name && !/^\[|DNT|UNUSED/.test(b.name);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const texts = (o) => Object.values(o ?? {}).flatMap((t) => clean(t).split('\n')).filter(Boolean);

// Runes, soul cores, idols and other things that go in sockets. One entry per slot they fit, with the bonded bonus apart.
const runes = Object.entries(augments).filter(([id]) => released(bases[id])).map(([id, a]) => ({
  n: bases[id].name, k: a.type_id, l: a.required_level, ...(a.limit && { m: clean(a.limit) }),
  o: Object.entries(a.categories).map(([slot, c]) => ({ slot, s: lines(c.stat_text ?? []), ...(c.bonded_stat_text?.length && { b: lines(c.bonded_stat_text) }) })),
})).sort((a, b) => a.n.localeCompare(b.n));

// Base items by class: drop level, requirements [level, str, dex, int], defences and weapon numbers.
const baseStats = {};
for (const b of Object.values(bases)) {
  const cls = itemClassNames[b.item_class]?.name;
  if (!WORN.has(cls) || !released(b) || b.domain !== 'item' || /not_for_sale|demigods/.test(b.tags)) continue;
  const p = b.properties, r = b.requirements ?? {}, one = (v) => v?.max || undefined;
  const row = {
    n: b.name, l: b.drop_level, r: [r.level ?? 0, r.strength ?? 0, r.dexterity ?? 0, r.intelligence ?? 0],
    ...(one(p.armour) && { ar: one(p.armour) }), ...(one(p.evasion) && { ev: one(p.evasion) }), ...(one(p.energy_shield) && { es: one(p.energy_shield) }),
    ...(one(p.ward) && { wd: one(p.ward) }), ...(p.block && { bl: p.block }),
    ...(p.physical_damage_max && { d: [p.physical_damage_min, p.physical_damage_max], aps: round(100000 / p.attack_time) / 100, cr: p.critical_strike_chance / 100, rg: p.range }),
    ...(b.implicits.some((id) => mods[id]?.text) && { i: b.implicits.flatMap((id) => (mods[id]?.text ? clean(mods[id].text).split('\n') : [])) }),
  };
  const list = (baseStats[cls] ??= []);
  if (!list.some((x) => x.n === row.n)) list.push(row);
}
for (const list of Object.values(baseStats)) list.sort((a, b) => a.l - b.l || a.n.localeCompare(b.n));

// Campaign areas in story order, and endgame maps.
const campaign = Object.values(areas).filter((a) => /^G\d+_/.test(a.id) && a.name && !/WorldMap/.test(a.id) && a.act <= 6)
  .map((a) => ({ id: a.id, n: a.name, a: a.act, l: a.area_level, ...(a.is_town && { t: 1 }), ...(a.has_waypoint && { w: 1 }), ...(a.bosses.length && { b: a.bosses.length }), c: [...new Set(a.connections)] }));
const mapSeen = new Set();
const maps = Object.values(areas).filter((a) => a.tags.includes('map') && a.name && !/Hideout/.test(a.id + a.name) && !mapSeen.has(a.name) && mapSeen.add(a.name))
  .map((a) => ({ n: a.name, l: a.area_level, ...(a.bosses.length && { b: a.bosses.length }), ...(a.tags.includes('pinnacle_boss') && { p: 1 }), ...(a.tags.includes('map_tower') && { t: 1 }) }))
  .sort((a, b) => a.n.localeCompare(b.n));

const monsterLevels = Object.entries(monsters).map(([l, m]) => ({ l: +l, life: m.life, dmg: round(m.physical_damage * 10) / 10, acc: m.accuracy, ar: m.armour, ev: m.evasion, xp: m.experience, ally: m.ally_life }))
  .sort((a, b) => a.l - b.l);
const glossary = [...new Map(Object.values(keywords).filter((k) => k.term && k.definition).map((k) => [clean(k.term), { t: clean(k.term), d: clean(k.definition) }])).values()]
  .sort((a, b) => a.t.localeCompare(b.t));
const playable = new Set(classes.map((c) => c.name));
const classStats = Object.values(characters).filter((c) => playable.has(c.name))
  .map((c) => ({ n: c.name, str: c.base_stats.strength, dex: c.base_stats.dexterity, int: c.base_stats.intelligence, life: c.base_stats.life, mana: c.base_stats.mana, text: c.description }))
  .sort((a, b) => a.n.localeCompare(b.n));
const uniqueList = [...new Map(Object.values(uniques).filter((u) => u.name && !u.is_alternate_art).map((u) => [u.name, { n: u.name, c: u.item_class }])).values()]
  .sort((a, b) => a.n.localeCompare(b.n));
// Where each base and unique item's picture is, as a path under `at` without its .webp ending, so item slots can show the game's art.
const art = (v) => v?.dds_file?.match(/^Art\/2DItems\/(.+)\.dds$/)?.[1];
const icons = { at: REPOE + 'Art/2DItems/', bases: {}, uniques: {} };
for (const b of Object.values(bases)) {
  if (!released(b) || !(['item', 'flask'].includes(b.domain) || b.item_class === 'Jewel') || /HiddenItem|FishingRod/.test(b.item_class) || !art(b.visual_identity)) continue;
  icons.bases[b.name] ??= art(b.visual_identity);
}
for (const u of Object.values(uniques)) if (u.name && !u.is_alternate_art && art(u.visual_identity)) icons.uniques[u.name] ??= art(u.visual_identity);
// Runes, soul cores and the other things that go in sockets, by name, as a path under `at`.
icons.runes = Object.fromEntries(Object.keys(augments).filter((id) => released(bases[id]) && art(bases[id].visual_identity)).map((id) => [bases[id].name, art(bases[id].visual_identity)]));
// Skill and support gems by name, as a path under `art`. The ranks of a support share one picture, so "Pierce II" is kept as "Pierce".
// A gem with no picture of its own uses its skill's icon.
icons.art = REPOE + 'Art/'; icons.gems = {};
for (const g of Object.values(gems)) {
  const name = g.base_item?.display_name, pic = [bases[g.base_item?.id]?.visual_identity?.dds_file, g.icon_dds_file].find((p) => p && !/BlankGem/.test(p));
  if (g.base_item?.release_state !== 'released' || !name || /^\[?(DNT|UNUSED)/i.test(name) || !pic) continue;
  const key = name.replace(/ (?:I|II|III|IV|V)$/, ''), path = pic.replace(/^Art\//, '').replace(/\.dds$/, '');
  if (!icons.gems[key] || (/^2DItems/.test(path) && !/^2DItems/.test(icons.gems[key]))) icons.gems[key] = path;
}
// What each currency, omen, fragment and other usable item does.
const USES = { StackableCurrency: 'Currency', Omen: 'Omens', MapFragment: 'Fragments', Breachstone: 'Fragments', IncubatorStackable: 'Incubators', Incubator: 'Incubators', SoulCore: 'Socketables',
  UncutSkillGemStackable: 'Uncut gems', UncutReservationGemStackable: 'Uncut gems', UncutSupportGemStackable: 'Uncut gems', AtlasCurrency: 'Currency', DelveSocketableCurrency: 'Currency', DelveStackableSocketableCurrency: 'Currency' };
const uses = [...new Map(Object.values(bases).filter((b) => released(b) && USES[b.item_class] && b.properties.description)
  .map((b) => [b.name, { n: b.name, c: USES[b.item_class], d: clean(b.properties.description).replace(/\s*\n\s*/g, ' '), ...(b.properties.stack_size && { s: b.properties.stack_size }) }])).values()]
  .sort((a, b) => a.n.localeCompare(b.n));

// Quality lines as they read at 20% quality. The data holds thousandths per 1% of quality, so 20% is the value divided by 50.
// A name after a slash, such as milliseconds_to_seconds, says how the game shows the number. Lines missing a value are left out.
function qualityLines(q) {
  let ok = true;
  const text = clean(q.stat).replace(/\{([^}]*)\}/g, (_, key) => {
    const [id, how] = key.split('/'), raw = q.stats?.[id], h = how ? handlers[how] : {};
    if (typeof raw !== 'number' || !h || h.values) { ok = false; return ''; }
    const v = ((raw / 50) * (h.multiplier ?? 1) + (h.addend ?? 0)) / (h.divisor ?? 1), places = h.precision ?? 2;
    return h.fixed ? v.toFixed(places) : String(round(v * 10 ** places) / 10 ** places);
  }).replace(/\+-/g, '-');
  return ok ? text.split('\n').filter(Boolean) : [];
}
// One file per skill gem with its numbers at every level. Lines that never change are in "fixed".
await rm(new URL('skills/', OUT), { recursive: true, force: true });
await mkdir(new URL('skills/', OUT), { recursive: true });
const skillIndex = [], skillFiles = [], fileOf = new Map();
for (const g of Object.values(gems)) {
  const name = g.base_item.display_name;
  if (g.base_item.release_state !== 'released' || !name || /^\[?(DNT|UNUSED)/i.test(name) || g.gem_type === 'support') continue;
  const parts = (g.grants_skills ?? []).map((id) => skills[id]).filter((s) => s && !s.is_support).map((s) => {
    const levels = {};
    for (const [lv, per] of Object.entries(s.per_level)) {
      const row = {
        ...(per.costs && Object.keys(per.costs).length && { cost: per.costs }), ...(per.reservations && Object.keys(per.reservations).length && { res: per.reservations }),
        ...(per.cooldown && { cd: per.cooldown / 1000 }), ...(per.attack_speed_multiplier !== undefined && { spd: 100 + per.attack_speed_multiplier }),
        sets: s.stat_sets.map((ss) => texts(ss.per_level[lv]?.stat_text)),
      };
      // Attacks deal a share of the weapon's damage: one percentage per set of numbers, 0 where a set has none.
      const dm = s.stat_sets.map((ss) => ss.per_level[lv]?.damage_multiplier ?? ss.static.damage_multiplier ?? 0);
      if (dm.some(Boolean)) row.dm = dm;
      levels[lv] = row;
    }
    const st = s.static ?? {};
    return {
      n: clean(s.active_skill?.display_name ?? '') || name, ...(s.active_skill?.description && { text: clean(s.active_skill.description) }), types: s.active_skill?.types ?? [],
      ...(s.cast_time && { cast: s.cast_time / 1000 }), ...(st.cooldown && { cd: st.cooldown / 1000 }), ...(st.costs && Object.keys(st.costs).length && { cost: st.costs }),
      ...(st.reservations && Object.keys(st.reservations).length && { res: st.reservations }), ...(st.attack_speed_multiplier !== undefined && { spd: 100 + st.attack_speed_multiplier }),
      sets: s.stat_sets.map((ss, i) => ({ label: clean(Array.isArray(ss.label) ? ss.label[0] : ss.label ?? '') || (i ? `Part ${i + 1}` : ''), ...(ss.static.crit_chance && { crit: ss.static.crit_chance / 100 }),
        fixed: texts(ss.static.stat_text), quality: (ss.static.quality_stats ?? []).flatMap(qualityLines) })),
      levels,
    };
  }).filter((s) => Object.keys(s.levels).length);
  if (!parts.length) continue;
  let file = slug(name);
  if (skillIndex.some((s) => s.f === file)) file += '-' + g.gem_type;
  if (skillIndex.some((s) => s.f === file)) continue;
  skillIndex.push({ n: name, f: file, t: g.gem_type, tags: g.tags ?? [], w: [g.requirement_weights?.strength ?? 0, g.requirement_weights?.dexterity ?? 0, g.requirement_weights?.intelligence ?? 0] });
  skillFiles.push(save(`skills/${file}.json`, { n: name, t: g.gem_type, parts }));
  fileOf.set(g.gem_type + name, file);
}
// Every gem with its picture (a path under Art/2DArt, without the .dds ending) and colour. Skills carry the name of their file under skills/.
// Supports carry what they do: their lines, the cost multiplier when it is not 100%, and the skill types they fit (a), refuse (x) and add (ad).
const gemArt = (g) => g.icon_dds_file?.match(/^Art\/2DArt\/(.+\/[^/]+)\.dds$/)?.[1];
const gemList = Object.values(gems).filter((g) => g.base_item.release_state === 'released' && g.base_item.display_name && !/^\[?(DNT|UNUSED)/i.test(g.base_item.display_name)).map((g) => {
  const n = g.base_item.display_name, t = g.gem_type, sup = t === 'support' ? (g.grants_skills ?? []).map((id) => skills[id]).find((s) => s?.is_support) : undefined, rule = sup?.support_gem ?? {};
  return {
    n, t, r: (g.recommended_supports ?? []).map((id) => gems[id]?.base_item.display_name).filter(Boolean),
    ...(g.color && { c: g.color }), ...(gemArt(g) && { i: gemArt(g) }), ...(fileOf.has(t + n) && { f: fileOf.get(t + n) }),
    ...(t === 'support' && g.support_text && { d: clean(g.support_text).replace(/\s*\n\s*/g, ' ') }),
    ...(sup && { s: sup.stat_sets.flatMap((ss) => [...texts(ss.static.stat_text), ...texts(ss.per_level[1]?.stat_text)]) }),
    ...(sup && (sup.static?.cost_multiplier ?? 100) !== 100 && { cm: sup.static.cost_multiplier }),
    ...(rule.allowed_types?.length && { a: rule.allowed_types }), ...(rule.excluded_types?.length && { x: rule.excluded_types }), ...(rule.added_types?.length && { ad: rule.added_types }),
  };
});
const uniqueGems = [...new Map(gemList.map((g) => [g.t + g.n, g])).values()].sort((a, b) => a.n.localeCompare(b.n));
skillIndex.sort((a, b) => a.n.localeCompare(b.n));
await Promise.all([...skillFiles, save('skills.json', skillIndex), save('gems.json', uniqueGems), save('runes.json', runes), save('base-stats.json', baseStats), save('areas.json', { campaign, maps }),
  save('monsters.json', monsterLevels), save('glossary.json', glossary), save('classes.json', classStats), save('uniques.json', uniqueList), save('uses.json', uses), save('icons.json', icons)]);
console.log(`Reference: ${runes.length} socketables, ${Object.values(baseStats).flat().length} bases, ${campaign.length} campaign areas, ${maps.length} maps, ${glossary.length} terms, ${skillIndex.length} skills, ${uniqueList.length} uniques, ${uses.length} usable items`);
console.log(`Game ${version}: ${Object.keys(nodes).length} passives, ${edges.length} links, ${itemClasses.length} item classes, ${uniqueGems.length} gems`);
