import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { weaponDps } from '../src/lib/dps.ts';
import { atLeast, buildOptions, buildSearch } from '../src/lib/regex.ts';
import { Tree, type Build, type TreeData } from '../src/lib/tree.ts';
import { decodeBuild, encodeBuild } from '../src/lib/share.ts';
// @ts-ignore plain JS module
import { CHAOS, DIVINE, EXALTED, summarise } from '../scripts/price-math.mjs';

const market = (a: string, va: number, b: string, vb: number) => ({ league: 'L', market_pair: [a, b], volume_traded: { [a]: va, [b]: vb } });
test('prices come from the busiest market', () => {
  const out = summarise([market(DIVINE, 10, EXALTED, 3500), market(CHAOS, 100, EXALTED, 700), market('X', 2, DIVINE, 4), market('X', 1, EXALTED, 1), market('Y', 0, EXALTED, 0)], 1).L;
  assert.deepEqual([out[DIVINE][0], out[CHAOS][0], out.X, out.Y], [350, 7, [700, 1401], undefined]);
});
test('weapon dps', () => {
  const r = weaponDps('Item Class: Bows\r\nRarity: Rare\nDoom Thirst\nCrude Bow\n--------\nQuality: +10% (augmented)\nPhysical Damage: 22-44 (augmented)\nElemental Damage: 10-20 (augmented), 1-9 (augmented)\nCritical Hit Chance: 5.00%\nAttacks per Second: 1.20');
  assert.deepEqual([r.name, r.physical, r.elemental, r.total, r.total20, r.crit], ['Doom Thirst', 39.6, 24, 63.6, 67.2, 5]);
  assert.throws(() => weaponDps('Rarity: Rare\nSome Ring'));
});
test('minimum value patterns', () => {
  for (const n of [1, 5, 9, 10, 19, 35, 90, 99, 100, 109, 150, 199, 999])
    for (let v = 0; v < 1000; v++) assert.equal(new RegExp(atLeast(n)).test(String(v)), v >= n, `${v} >= ${n}`);
});
test('search strings', () => {
  assert.equal(buildSearch([{ fragment: 'a' }, { fragment: 'b', min: 35 }], [{ fragment: 'c' }]), '"a|(3[5-9]|[4-9]\\d|\\d\\d\\d).*b" "!c"');
  assert.equal(buildSearch([{ fragment: 'a' }, { fragment: 'b' }], [], 'all'), '"a" "b"');
});
const load = (f: string) => JSON.parse(readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
test('every real modifier fragment matches only itself or its listed clashes', () => {
  const { itemClasses } = JSON.parse(readFileSync(new URL('../src/data/game.json', import.meta.url), 'utf8'));
  let clashes = 0, total = 0;
  for (const { file } of itemClasses) {
    const d = load('mods/' + file);
    const options = buildOptions(Object.values<any>(d.mods).map((m) => m.t), d.groups.flatMap((g: any) => g.bases));
    for (const o of options) {
      total++; clashes += Number(o.clashes.length > 0);
      const hits = options.filter((x) => x.text.toLowerCase().includes(o.fragment)).map((x) => x.text);
      assert.deepEqual(new Set(hits), new Set([o.text, ...o.clashes]), `${file}: ${o.text}`);
    }
  }
  console.log(`${total} options, ${clashes} with clashes`);
});
test('passive tree allocation and sharing', () => {
  const data: TreeData = load('tree.json'), tree = new Tree(data);
  for (const c of data.classes) for (const a of c.ascendancies) {
    let b: Build = { cls: c.index, asc: a.id, nodes: new Set(), attrs: new Map() };
    assert.equal(tree.roots(b).length, 2, `${a.name} roots`);
    const target = Object.keys(data.nodes).map(Number).find((id) => data.nodes[id].k === 'keystone' && !data.nodes[id].u && tree.path(id, b))!;
    b = tree.add(target, b);
    assert.ok(b.nodes.has(target) && tree.points(b).passive === b.nodes.size, a.name);
    const asc = Object.keys(data.nodes).map(Number).filter((id) => data.nodes[id].a === tree.asc(b) && data.nodes[id].k === 'notable');
    assert.ok(asc.some((id) => tree.path(id, b)), `${a.name} ascendancy reachable`);
    const attr = [...b.nodes].find((id) => data.nodes[id].k === 'attr');
    if (attr) b.attrs.set(attr, 'Dexterity');
    const back = decodeBuild(encodeBuild(b, data), data)!;
    assert.deepEqual([new Set(back.nodes), back.attrs, back.asc], [b.nodes, b.attrs, b.asc]);
    const first = [...b.nodes].find((id) => tree.links.get(id)!.some((x) => tree.roots(b).includes(x)))!;
    assert.equal(tree.remove(first, b).nodes.size, 0);
  }
  assert.equal(decodeBuild('garbage!', data), null);
});
import { check, decodeTemple, empty, encodeTemple } from '../src/lib/temple.ts';
test('temple layouts', () => {
  const c = empty(); c[79] = [5, 2]; c[78] = [6, 3]; c[0] = [19, 3];
  assert.deepEqual(decodeTemple(encodeTemple(c)), c);
  assert.deepEqual(check(c).cut, [0]);
  assert.equal(check(c).pairs.get('Garrison and Commander'), 1);
  assert.equal(decodeTemple('x'), null);
});
import { filesFor, findMod, groupFor, parseItem, resistsOf } from '../src/lib/item.ts';
const RING = `Item Class: Rings\r
Rarity: Rare
Rune Loop
Prismatic Ring
--------
Item Level: 79
--------
{ Implicit Modifier — Elemental, Fire, Cold, Lightning, Resistance }
+8(7-10)% to all Elemental Resistances (implicit)
--------
{ Prefix Modifier "Hale" (Tier: 8) — Life }
+19(10-19) to maximum Life
{ Desecrated Suffix Modifier "of Warmth" (Tier: 3) — Mana }
8(8-12)% increased Mana Regeneration Rate
5% increased Light Radius
(Reminder text)
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+33(31-35)% to Fire Resistance
--------
Corrupted`;
test('item text', () => {
  const item = parseItem(RING), { itemClasses } = JSON.parse(readFileSync(new URL('../src/data/game.json', import.meta.url), 'utf8'));
  assert.deepEqual([item.name, item.base, item.level, item.locked], ['Rune Loop', 'Prismatic Ring', 79, true]);
  assert.deepEqual(item.mods.map((m) => [m.affix, m.roll, m.lines.length]), [['other', 33, 1], ['prefix', 100, 1], ['suffix', 0, 2], ['suffix', 50, 1]]);
  assert.deepEqual(filesFor(item, itemClasses), ['rings.json']);
  assert.equal(filesFor({ ...item, cls: 'Shields' }, itemClasses).length, 4);
  const data = load('mods/rings.json'), { group } = groupFor(item, data)!;
  assert.deepEqual(item.mods.slice(1).map((m) => findMod(m, group, data, 79)?.id), ['IncreasedLife1', 'LightRadiusAndManaRegeneration1', 'FireResist6']);
  assert.deepEqual(resistsOf(item), { fire: 41, cold: 8, lightning: 8, chaos: 0 });
  assert.throws(() => parseItem('hello'));
});
test('every real modifier is found again from its own wording', () => {
  const { itemClasses } = JSON.parse(readFileSync(new URL('../src/data/game.json', import.meta.url), 'utf8'));
  for (const { file } of itemClasses) {
    const data = load('mods/' + file);
    for (const group of data.groups) for (const f of group.families) for (const id of f.tiers) {
      const lines = data.mods[id].t.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$1($1-$2)').split('\n');
      const hit = findMod({ affix: f.affix, label: '', name: data.mods[id].n, lines, roll: null }, group, data, 100);
      assert.ok(hit && data.mods[hit.id].n === data.mods[id].n, `${file} ${id}`);
    }
  }
});
test('resistance lines that should not count', () => {
  const r = (l: string) => resistsOf(parseItem(`Rarity: Rare\nA\nB\n--------\n${l}`));
  assert.deepEqual(r('+12% to Fire and Cold Resistances'), { fire: 12, cold: 12, lightning: 0, chaos: 0 });
  for (const l of ['+5% to Maximum Lightning Resistance', 'Minions have +20% to Chaos Resistance']) assert.deepEqual(r(l), { fire: 0, cold: 0, lightning: 0, chaos: 0 });
});
import { allResists, freshResists, resistance } from '../src/lib/resist.ts';
test('resistance totals', () => {
  assert.deepEqual(resistance(120, -60, 75), { total: 60, actual: 60, missing: 15, spare: 0, taken: 0.4 });
  assert.deepEqual(resistance(160, -60, 95), { total: 100, actual: 90, missing: 0, spare: 10, taken: 1 - 0.9 });
});
import { chanceWithin, parseStack, triesFor, valueOf, wholeRatio } from '../src/lib/economy.ts';
test('economy sums', () => {
  assert.deepEqual(valueOf({ A: 3, B: 2 }, new Map([['A', 1.5]])), { total: 4.5, missing: ['B'] });
  assert.deepEqual(parseStack('Item Class: Stackable Currency\r\nRarity: Currency\r\nChaos Orb\r\n--------\r\nStack Size: 1,234/20'), { n: 'Chaos Orb', q: 1234 });
  assert.equal(parseStack('nothing'), null);
  assert.deepEqual([triesFor(0.5, 0.75), triesFor(0.1, 0.9), triesFor(1, 0.9), triesFor(0, 0.9)], [2, 22, 1, Infinity]);
  assert.ok(chanceWithin(0.1, 22) >= 0.9 && chanceWithin(0.1, 21) < 0.9);
  assert.deepEqual([wholeRatio(345.5, 1000), wholeRatio(0.25, 50), wholeRatio(5000, 100), wholeRatio(0, 5)], [[2, 691], [4, 1], null, null]);
});
import { deflateSync } from 'node:zlib';
import { decodeCode, readCharacter, resistRows } from '../src/lib/pob.ts';
test('path of building codes', async () => {
  const data: TreeData = load('tree.json'), tree = new Tree(data), monk = data.classes.find((c) => c.name === 'Monk')!, asc = monk.ascendancies[1];
  let b: Build = { cls: monk.index, asc: asc.id, nodes: new Set(), attrs: new Map() };
  const all = Object.keys(data.nodes).map(Number);
  b = tree.add(all.find((id) => data.nodes[id].k === 'jewel' && tree.path(id, b))!, b);
  const socket = [...b.nodes].find((id) => data.nodes[id].k === 'jewel')!, attr = [...b.nodes].find((id) => data.nodes[id].k === 'attr')!;
  const extra = all.find((id) => !b.nodes.has(id) && tree.path(id, b)?.length === 1)!;
  const gift = all.find((id) => data.nodes[id].f && !tree.links.has(id))!;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2><Build level="92" className="Monk" ascendClassName="${asc.name}"><PlayerStat stat="Life" value="2345.6"/></Build>
<Tree activeSpec="2"><Spec nodes="1"/><Spec nodes="${[...tree.roots(b), ...b.nodes, extra, gift, 999999].join(',')}" ascendancyInternalId="${asc.id}">
<WeaponSet2 nodes="${extra}"/><Sockets><Socket nodeId="${socket}" itemId="3"/></Sockets><Overrides><AttributeOverride strNodes="" dexNodes="${attr}" intNodes=""/></Overrides></Spec></Tree>
<Skills activeSkillSet="2"><SkillSet id="1"/><SkillSet id="2"><Skill enabled="true"><Gem nameSpec="Ice Nova" gemId="Metadata/Items/Gems/SkillGemIceNova" enabled="true"/><Gem nameSpec="Tasalio&apos;s Rhythm" gemId="Metadata/Items/Gem/SupportGemX" enabled="true"/></Skill><Skill enabled="false"><Gem nameSpec="Off"/></Skill></SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">
Rarity: RARE
Doom &amp; Loop
Ruby Ring
Item Level: 80
Quality: 20
Sockets: S S
Rune: Desert Rune
Rune: None
LevelReq: 65
Energy Shield: 120
Implicits: 1
{tags:fire}{range:0.5}+(20-30)% to Fire Resistance
{rune}+10% to all Elemental Resistances
{disabled}+50% to Chaos Resistance
Corrupted
</Item><Item id="2">Rarity: MAGIC
Stone Charm of Cold
+7% to Cold Resistance</Item><Item id="3">Rarity: RARE
Jewel
Ruby
+5% to Chaos Resistance</Item>
<ItemSet id="1"><Slot name="Ring 1" itemId="1"/><Slot name="Weapon 1 Swap" itemId="1"/><Slot name="Charm 1" itemId="2"/><Slot name="Helmet" itemId="0"/></ItemSet></Items></PathOfBuilding2>`;
  const code = deflateSync(xml).toString('base64').replaceAll('+', '-').replaceAll('/', '_');
  const c = readCharacter(await decodeCode(` ${code}\n`), tree);
  assert.deepEqual([c.cls, c.asc, c.level, c.life, c.skipped], ['Monk', asc.name, 92, 2346, 1]);
  assert.deepEqual([c.build.nodes, c.build.attrs.get(attr)], [b.nodes, 'Dexterity']);
  assert.deepEqual(c.second, [extra], 'the second weapon set is kept beside the build');
  assert.deepEqual(c.skills, [{ n: 'Ice Nova', s: ["Tasalio's Rhythm"] }]);
  // Skills in the same group as Cast on Critical are socketed in it, wherever it sits in the group.
  const group = '<Skill enabled="true"><Gem nameSpec="Comet" level="19" gemId="Metadata/Items/Gems/SkillGemComet"/><Gem nameSpec="Cast on Critical" gemId="Metadata/Items/Gems/SkillGemCastOnCritical"/><Gem nameSpec="Spark" gemId="Metadata/Items/Gems/SkillGemSpark"/><Gem nameSpec="Energy Retention" gemId="Metadata/Items/Gems/SupportGemY"/></Skill>';
  const held = xml.replace('<Skill enabled="false">', group + '<Skill enabled="false">'), plain = [{ n: 'Comet', s: ['Energy Retention'], l: 19 }, { n: 'Cast on Critical', s: [] }, { n: 'Spark', s: [] }];
  assert.deepEqual(readCharacter(held, tree, new Set(['Cast on Critical'])).skills.slice(1), [{ n: 'Cast on Critical', s: ['Energy Retention'] }, { n: 'Comet', s: [], l: 19, in: 'Cast on Critical' }, { n: 'Spark', s: [], in: 'Cast on Critical' }]);
  assert.deepEqual([readCharacter(held, tree).skills.slice(1), readCharacter(held, tree, new Set(['Ice Nova'])).skills.slice(1)], [plain, plain]);
  assert.deepEqual([c.gear.map((g) => g.slot), c.gear[0].name, c.gear[0].lines], [['Ring 1', 'Charm 1'], 'Doom & Loop', ['+25% to Fire Resistance', '+10% to all Elemental Resistances', 'Corrupted']]);
  assert.deepEqual([c.gear[0].level, c.gear[0].quality, c.gear[0].sockets, c.gear[0].runes, c.gear[0].req, c.gear[0].stated?.es, c.gear[1].quality, c.gear[1].runes], [80, 20, 2, ['Desert Rune'], 65, 120, undefined, undefined]);
  assert.deepEqual([c.jewels.map((j) => j.node), c.gear[0].node], [[socket], undefined]);
  const rows = resistRows(c) as Record<string, object>;
  assert.deepEqual([rows['Ring 1'], rows.Other, rows.Jewels], [{ fire: 35, cold: 10, lightning: 10, chaos: 0 }, { fire: 0, cold: 7, lightning: 0, chaos: 0 }, { fire: 0, cold: 0, lightning: 0, chaos: 5 }]);
  const stats = ['Fire', 'Cold', 'Lightning', 'Chaos'].map((r) => `<PlayerStat stat="${r}Resist" value="75"/><PlayerStat stat="${r}ResistOverCap" value="5"/>`).join('');
  const full = readCharacter(xml.replace('<PlayerStat', stats + '<PlayerStat'), tree);
  assert.deepEqual(allResists({ ...freshResists(), rows: resistRows(full) }).map((r) => r.total), [80, 80, 80, 80]);
  await assert.rejects(decodeCode('https://pobb.in/abc'), /link/);
  await assert.rejects(decodeCode('hello'), /not a Path of Building/);
  assert.throws(() => readCharacter('<PathOfBuilding></PathOfBuilding>', tree), /Path of Exile 1/);
});
import { estimate, strength } from '../src/lib/review.ts';
import { compareBuilds } from '../src/lib/compare.ts';
import { movers } from '../src/lib/economy.ts';
test('estimated tiers match the data for every single-line ring modifier', () => {
  const data = load('mods/rings.json'), group = data.groups[0];
  for (const f of group.families) f.tiers.forEach((id: string, i: number) => {
    const t: string = data.mods[id].t;
    if (t.includes('\n')) return;
    const e = estimate(t.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$2'), group, data);
    if (e) assert.ok(Math.abs(e.tier - (f.tiers.length - i)) <= 1, `${id}: ${e.tier}`);
  });
  const e = estimate('+33% to Fire Resistance', group, data, 60)!;
  assert.deepEqual([e.tier, e.of, e.best], [3, 8, null]);
  assert.equal(estimate('+12% to Fire Resistance', group, data, 60)!.best, '+(31-35)% to Fire Resistance');
  assert.deepEqual([strength({ tier: 1, of: 8, best: '' }), strength({ tier: 8, of: 8, best: '' })], [100, 0]);
  assert.equal(estimate('Nothing like this 5', group, data), null);
});
test('reach agrees with path, and builds compare', () => {
  const data: TreeData = load('tree.json'), tree = new Tree(data), c = data.classes[0];
  const a: Build = { cls: c.index, asc: c.ascendancies[0].id, nodes: new Set(), attrs: new Map() }, from = tree.reach(a);
  const steps = (id: number) => { let n = 0; for (let at: number | undefined = id; at !== undefined; at = from.get(at)) n++; return n; };
  const ids = [...from.keys()];
  for (let i = 0; i < ids.length; i += 97) assert.equal(steps(ids[i]), tree.path(ids[i], a)!.length);
  const target = ids.find((id) => data.nodes[id].k === 'notable' && !data.nodes[id].a)!, b = tree.add(target, a), d = compareBuilds(tree, a, b);
  assert.ok(d.shared === 0 && d.onlyA.length === 0 && d.onlyB.some((n) => n.id === target) && d.stats.every((s) => s.a === 0 && s.b > 0));
  assert.equal(compareBuilds(tree, b, b).stats.length, 0);
});
test('costs match what taking a passive really adds, and every class has a main attribute', () => {
  const data = JSON.parse(readFileSync('public/data/tree.json', 'utf8')) as TreeData, tree = new Tree(data);
  const spent = (b: Build) => { const p = tree.points(b); return p.passive + p.ascendancy; };
  for (const c of data.classes) {
    const b: Build = { cls: c.index, asc: c.ascendancies[0].id, nodes: new Set(), attrs: new Map() }, costs = tree.costs(b);
    for (const id of [...costs.keys()].filter((_, i) => i % 97 === 0)) assert.equal(costs.get(id), spent(tree.add(id, b)), `${c.name} ${id}`);
  }
  const main = (name: string) => tree.mainAttribute(data.classes.find((c) => c.name === name)!.index);
  assert.deepEqual([main('Witch'), main('Ranger'), main('Warrior')], ['Intelligence', 'Dexterity', 'Strength']);
});
test('market movers', () => {
  const H = 3600, items = [{ n: 'up', p: 20, v: 10, h: [5, 10, 20] }, { n: 'down', p: 1, v: 10, h: [9, 4, 1] }, { n: 'thin', p: 9, v: 1, h: [1, 1, 9] }, { n: 'new', p: 9, v: 99, h: [null, null, 9] }];
  assert.deepEqual(movers(items, [0, 24 * H, 48 * H], 24, 5).map((m) => [m.item.n, Math.round(m.change)]), [['down', -75], ['up', 100]]);
});
import { baseKind, diffLines, modLines, pickSlot, showDiff, slotFor } from '../src/lib/swap.ts';
import { suggest } from '../src/lib/supports.ts';
import { modIndex } from '../src/lib/modIndex.ts';
import { earnedPoints, extend, MAX_POINTS, nextPassives, takeOrder } from '../src/lib/order.ts';
test('swapping items', () => {
  assert.deepEqual(['Rings', 'Foci', 'Wands', 'Crest Shields', 'Body Armours'].map(slotFor), ['Ring 1', 'Off hand', 'Main hand', 'Off hand', 'Body Armour']);
  const plain = parseItem('Item Class: Rings\nRarity: Rare\nA\nRuby Ring\n--------\nRequires: Level 45\n--------\nItem Level: 79\n--------\n+20% to Fire Resistance (implicit)\n--------\n+30 to maximum Life\nAdds 1 to 5 Fire damage to Attacks\n--------\nCorrupted\n--------\nNote: ~price 5 divine');
  assert.deepEqual(modLines(plain), ['+20% to Fire Resistance', '+30 to maximum Life', 'Adds 1 to 5 Fire damage to Attacks']);
  assert.deepEqual(modLines(parseItem(RING))[0], '+8% to all Elemental Resistances');
  const d = diffLines(['+10 to maximum Life', '+20 to maximum Life', '5% increased Cast Speed', '+9 to Spirit'], ['+45 to maximum Life', '+9 to Spirit', '+3 to Strength']);
  assert.deepEqual(d, [{ text: 'X to Strength', a: null, b: [3] }, { text: 'X to maximum Life', a: [30], b: [45] }, { text: 'X% increased Cast Speed', a: [5], b: null }]);
});
test('showing what a swap changes', () => {
  const show = (a: string[], b: string[]) => diffLines(a, b).map(showDiff).map((s) => [s.name, s.a, s.b, s.change, Math.sign(s.sum)]);
  assert.deepEqual(show(['Adds 3 to 9 Physical Damage to Attacks', '8% increased Mana Regeneration Rate', '+19% to Chaos Resistance'], ['Adds 9 to 17 Physical Damage to Attacks', '+12% to Chaos Resistance', '+14 to Dexterity']), [
    ['Dexterity', null, '+14', '+14', 1],
    ['Physical Damage to Attacks', '3 to 9', '9 to 17', '+6 to +8', 1],
    ['Chaos Resistance', '+19%', '+12%', '−7%', -1],
    ['Increased Mana Regeneration Rate', '8%', null, '−8%', -1],
  ]);
  // Losing a penalty is a rise, and a number inside the wording keeps its X.
  assert.deepEqual(show(['-10% to Fire Resistance'], []), [['Fire Resistance', '−10%', null, '+10%', 1]]);
  assert.deepEqual(show(['Regenerate 1.1 Life per second'], ['Regenerate 3.4 Life per second']), [['Regenerate X Life per second', '1.1', '3.4', '+2.3', 1]]);
  assert.deepEqual(show([], ['5% increased Damage per 10 Strength', '20% of Damage taken as Fire']).map((s) => [s[0], s[2]]), [['X% increased Damage per X Strength', '5%, 10'], ['X% of Damage taken as Fire', '20%']]);
});
test('comparing with a picked slot', () => {
  assert.deepEqual([pickSlot('Rings', 'Ring 2'), pickSlot('Rings', ''), pickSlot('Rings', 'Boots'), pickSlot('One Hand Maces', 'Off hand'), pickSlot('Two Hand Maces', 'Off hand'), pickSlot('Boots', 'Ring 2')], ['Ring 2', 'Ring 1', 'Ring 1', 'Off hand', 'Main hand', 'Boots']);
  assert.deepEqual([baseKind('Main hand', 'Bows'), baseKind('Off hand', 'One Hand Maces'), baseKind('Off hand', 'Bucklers'), baseKind('Off hand', 'Foci'), baseKind('Off hand', 'Quivers'), baseKind('Boots', 'Boots'), baseKind('Ring 2', 'Rings'), baseKind('Belt', 'Belts')], ['weapon', 'weapon', 'shield', 'armour', null, 'armour', null, null]);
});
test('support suggestions', () => {
  const s = suggest({ n: 'Fire', s: ['Rapid I', 'Wide II'] }, [{ n: 'Fire', t: 'active', r: ['Rapid II', 'Hot I', 'Hot II', 'Gone'] }, ...['Rapid I', 'Rapid II', 'Wide II', 'Hot I', 'Hot II'].map((n) => ({ n, t: 'support' as const, r: [] }))]);
  assert.deepEqual(s, { known: true, upgrades: [{ from: 'Rapid I', to: 'Rapid II' }], others: ['Hot II'] });
});
test('modifier index', () => {
  const list = modIndex([{ name: 'Rings', data: load('mods/rings.json') }, { name: 'Boots', data: load('mods/boots.json') }]);
  const fire = list.find((m) => m.t === 'X% to Fire Resistance')!, speed = list.find((m) => m.t === 'X% increased Movement Speed')!;
  assert.deepEqual([fire.a, fire.c.map((c) => c[0]), fire.c[0].slice(1)], ['suffix', ['Rings', 'Boots'], ['+(41-45)% to Fire Resistance', 82, 8]]);
  assert.deepEqual(speed.c.map((c) => c[0]), ['Boots']);
});
test('levelling order takes every passive once, always connected', () => {
  const data: TreeData = load('tree.json'), tree = new Tree(data), c = data.classes[0];
  let b: Build = { cls: c.index, asc: c.ascendancies[0].id, nodes: new Set(), attrs: new Map() };
  const far = [...tree.reach(b).keys()].filter((id) => data.nodes[id].k === 'notable');
  for (const id of [far[5], far[60], far[200]]) b = tree.add(id, b);
  const { steps, rest, ascendancy } = takeOrder(tree, b), seen = new Set(tree.roots(b));
  for (const s of steps) for (const id of s.path) { assert.ok(!seen.has(id) && tree.links.get(id)!.some((x) => seen.has(x))); seen.add(id); }
  assert.equal(steps.reduce((n, s) => n + s.path.length, 0) + rest.length + ascendancy.length, b.nodes.size);
});

test('passive points by level, and planning what is left', () => {
  const rewards = (JSON.parse(readFileSync(new URL('../src/data/campaign.json', import.meta.url), 'utf8')) as { reward: string }[]).reduce((n, r) => n + Number(r.reward.match(/\+(\d+) Weapon Set Passive/)?.[1] ?? 0), 0);
  assert.equal(earnedPoints(100, rewards), MAX_POINTS);
  assert.deepEqual([earnedPoints(80, 24), earnedPoints(91, 24), MAX_POINTS], [103, 114, 123]);
  const data: TreeData = load('tree.json'), tree = new Tree(data), c = data.classes[0];
  const b: Build = { cls: c.index, asc: null, nodes: new Set(), attrs: new Map() };
  const options = nextPassives(tree, b, 12);
  assert.ok(options.length && options.every((o) => o.cost <= 12 && tree.path(o.id, b)!.length === o.cost));
  const { steps, build } = extend(tree, b, [options[0].id, options[0].id, -1, options.at(-1)!.id]);
  assert.equal(steps.at(-1)!.total, tree.points(build).passive);
  assert.equal(steps.reduce((n, s) => n + s.path.length, 0), build.nodes.size);
});
import { respec } from '../src/lib/respec.ts';
import { ascendancies } from '../src/lib/ascendancy.ts';
import { breakpoints, unlocks } from '../src/lib/levels.ts';
import { hourly, rateHistory, rungs, summary, toGoal } from '../src/lib/market.ts';
import { KEPT, makeBackup, readBackup } from '../src/lib/backup.ts';
import { readdirSync } from 'node:fs';
test('respec plans end at the target and never cut a passive off', () => {
  const data: TreeData = load('tree.json'), tree = new Tree(data);
  let seed = 7, bridged = 0;
  const pick = <T,>(xs: T[]) => xs[(seed = (seed * 48271) % 2147483647) % xs.length];
  for (let round = 0; round < 40; round++) {
    const c = data.classes[round % data.classes.length], start: Build = { cls: c.index, asc: null, nodes: new Set(), attrs: new Map() };
    const far = [...tree.reach(start).keys()].filter((id) => data.nodes[id].k === 'notable'), shared = pick(far);
    const make = () => [pick(far), shared, pick(far)].reduce((b, id) => tree.add(id, b), start);
    const a = make(), b = make(), plan = respec(tree, a, b, 2), now = new Set(a.nodes);
    let points = 2, lowest = 2;
    for (const p of plan.phases) {
      for (const id of p.ids) {
        if (p.do === 'refund') { assert.ok(now.delete(id) && !b.nodes.has(id)); points++; } else { assert.ok(!now.has(id) && b.nodes.has(id)); now.add(id); points--; }
        lowest = Math.min(lowest, points);
        assert.equal(tree.prune({ ...a, nodes: now }).nodes.size, now.size, 'still connected');
      }
      assert.equal(p.points, points);
    }
    assert.deepEqual(now, new Set(b.nodes));
    assert.equal(plan.short, Math.max(0, -lowest));
    if (plan.phases.length > 2) bridged++;
  }
  assert.ok(bridged > 0, 'covers plans that must build before refunding');
});
test('ascendancy passives', () => {
  const tree = new Tree(load('tree.json')), list = ascendancies(tree);
  assert.equal(list.length, tree.data.classes.reduce((n, c) => n + c.ascendancies.length, 0));
  for (const a of list) { assert.ok(a.nodes.length >= 5, a.name); for (const n of a.nodes) assert.ok(n.of || n.needs || n.cost !== null, `${a.name}: ${n.n}`); }
});
test('item level breakpoints', () => {
  const data = load('mods/rings.json'), low = unlocks(data.groups[0], data, 1), all = breakpoints(low);
  assert.equal(all[0].total, low.length);
  assert.equal(all.reduce((n, s) => n + s.gains.length, 0), low.length);
  const life = unlocks(data.groups[0], data, 40).find((u) => u.top === '+(120-139) to maximum Life')!;
  assert.deepEqual([life.needs, life.now, life.open, life.tiers], [54, '+(80-99) to maximum Life', 6, 8]);
});
test('ranks, rates and goals', () => {
  const item = (n: string, p: number) => ({ n, c: '', p, v: 1, h: [] });
  const r = rungs([item('Lesser Iron Rune', 1), item('Iron Rune', 4), item('Greater Iron Rune', 10), item('Greater Rune of Tithing', 9), item('Essence of Ice', 2), item('Greater Essence of Ice', 8)]);
  assert.deepEqual(r.map((x) => [x.kind, x.low.n, x.high.n, x.ratio]), [['rune', 'Lesser Iron Rune', 'Iron Rune', 4], ['rune', 'Iron Rune', 'Greater Iron Rune', 2.5], ['essence', 'Essence of Ice', 'Greater Essence of Ice', 4]]);
  const h = rateHistory([10, null, 30], [5, 5, 10], [1, 2, 3]);
  assert.deepEqual([h, summary(h)], [[{ t: 1, v: 2 }, { t: 3, v: 3 }], { low: 2, high: 3, now: 3, average: 2.5, against: (3 / 2.5 - 1) * 100 }]);
  assert.deepEqual([hourly([{ ms: 3_600_000, profit: 30 }, { ms: 1_800_000, profit: 0 }]), hourly([])], [20, null]);
  assert.deepEqual([toGoal(100, 40, 20), toGoal(100, 140, 0), toGoal(100, 0, 0).hours], [{ left: 60, done: 0.4, hours: 3 }, { left: 0, done: 1, hours: 0 }, null]);
});
test('backups keep every stored key and refuse anything else', () => {
  const dir = new URL('../src/components/', import.meta.url), used = readdirSync(dir).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/useStored(?:<.*?>)?\('([^']+)'/g)].map((m) => m[1]));
  assert.ok(used.length > 5);
  for (const k of [...used, 'league']) assert.ok(KEPT[k], `${k} is missing from backups`);
  const back = readBackup(makeBackup({ watchlist: [], league: 'L', stash: 'wrong', other: 1 }, new Date(0)));
  assert.deepEqual(back, { when: new Date(0), data: { watchlist: [], league: 'L' } });
  for (const bad of ['no', '{}', '[]', 'null', '{"app":"exile-workbench","version":2,"data":{}}', makeBackup({ constructor: {} }, new Date())]) assert.throws(() => readBackup(bad));
});

import { addUp, wornAs } from '../src/lib/totals.ts';
import { affixNames, readName } from '../src/lib/affix.ts';
import { shareOut } from '../src/lib/split.ts';
import { ranges } from '../src/lib/economy.ts';
import { growth } from '../src/lib/market.ts';
test('stat totals add matching lines and keep item-only modifiers apart', () => {
  const rows = addUp([
    { from: 'Helmet', worn: wornAs('Helmet', 'Doom Crown Iron Helm'), lines: ['+40 to maximum Life', '+30 to Armour', '-5% to Fire Resistance'] },
    { from: 'Ring 1', worn: wornAs('Ring 1', 'Ruby Ring'), lines: ['+25 to maximum Life', '+20% to Fire Resistance', '+30 to Armour', 'Adds 1 to 4 Fire Damage to Attacks'] },
    { from: 'Main hand', worn: wornAs('Weapon 1', 'Crude Bow'), lines: ['Adds 5 to 9 Fire Damage', 'Adds 2 to 3 Fire Damage to Attacks'] },
    { from: 'Off hand', worn: wornAs('Weapon 2', 'Broadhead Quiver'), lines: ['+50 to Accuracy Rating'] },
    { from: 'Passives', lines: ['10% more Damage', '10% more Damage', '8.5% increased maximum Life', 'Regenerate 1 Life per 10 Mana'] },
  ]);
  const text = (own: boolean) => rows.filter((r) => r.own === own).map((r) => r.text).sort();
  assert.deepEqual(text(true), ['+30 to Armour', 'Adds 5 to 9 Fire Damage'].sort());
  assert.deepEqual(text(false), ['+50 to Accuracy Rating', '+30 to Armour', '10% more Damage (2 times)', 'Adds 3 to 7 Fire Damage to Attacks', '+15% to Fire Resistance', '8.5% increased maximum Life', '+65 to maximum Life', 'Regenerate 1 Life per 10 Mana'].sort());
  assert.deepEqual(rows.find((r) => r.text === '+65 to maximum Life')!.parts, [{ from: 'Helmet', text: '40' }, { from: 'Ring 1', text: '25' }]);
  assert.deepEqual(rows.find((r) => r.text === '+15% to Fire Resistance')!.parts.map((x) => x.text), ['-5', '20']);
});
test('magic item names are read with real modifier data', () => {
  const game = JSON.parse(readFileSync(new URL('../src/data/game.json', import.meta.url), 'utf8'));
  const list = affixNames(game.itemClasses.map(({ name, file }: { name: string; file: string }) => ({ name, data: load('mods/' + file) })));
  const bases: Record<string, string> = {};
  for (const { file } of game.itemClasses) for (const g of load('mods/' + file).groups) for (const b of g.bases) bases[b] = file;
  const got = readName('  virile RUBY ring of the Lynx ', list, bases, game.itemClasses);
  assert.deepEqual([got.base, got.cls, got.unknown], ['Ruby Ring', 'Rings', []]);
  assert.deepEqual(got.hits.map((e) => [e.n, e.t, e.c.find((c) => c[0] === 'Rings')!.slice(1)]).sort(), [['Virile', '+(120-139) to maximum Life', [1, 8]], ['of the Lynx', '+(9-12) to Dexterity', [7, 8]]]);
  assert.deepEqual(readName('Hale Ruby Ring of Nonsense', list, bases, game.itemClasses).unknown, ['of nonsense']);
  assert.deepEqual([...new Set(readName('lynx', list, bases, game.itemClasses).hits.map((e) => e.n))], ['of the Lynx']);
  assert.equal(readName('zz', list, bases, game.itemClasses).hits.length, 0);
});
test('party split', () => {
  const prices = new Map([['Divine Orb', 350], ['Exalted Orb', 1], ['Chaos Orb', 7]]);
  const two = shareOut({ 'Divine Orb': 1, 'Exalted Orb': 700, 'Unknown': 5 }, prices, 2);
  assert.deepEqual(two, [{ items: { 'Divine Orb': 1, 'Exalted Orb': 175 }, value: 525 }, { items: { 'Exalted Orb': 525 }, value: 525 }]);
  const three = shareOut({ 'Divine Orb': 2, 'Chaos Orb': 10.9, 'Exalted Orb': 1_000_000 }, prices, 3);
  assert.equal(three.reduce((n, s) => n + s.value, 0), 700 + 70 + 1_000_000);
  assert.ok(Math.max(...three.map((s) => s.value)) - Math.min(...three.map((s) => s.value)) <= 1);
  assert.deepEqual(shareOut({ 'Divine Orb': 1 }, prices, 2).map((s) => s.value), [350, 0]);
});
test('price range and wealth growth', () => {
  const h = (...v: (number | null)[]) => v;
  const out = ranges([{ n: 'a', p: 15, v: 50, h: h(10, 20, null, 15) }, { n: 'thin', p: 5, v: 50, h: h(null, null, null, 5) }, { n: 'quiet', p: 5, v: 1, h: h(5, 5, 5, 5) }, { n: 'flat', p: 5, v: 50, h: h(5, 5, 5, 5) }], 10);
  assert.deepEqual(out.map((r) => [r.item.n, r.low, r.high, r.at, r.swing]), [['a', 10, 20, 0.5, 100], ['flat', 5, 5, 0.5, 0]]);
  assert.equal(growth([{ t: 0, v: 5 }]), null);
  assert.deepEqual(growth([{ t: 0, v: 100 }, { t: 86_400_000, v: 120 }, { t: 2 * 86_400_000, v: 150 }]), { change: 50, percent: 50, perDay: 25 });
  assert.equal(growth([{ t: 0, v: 0 }, { t: 3_600_000, v: 10 }])!.perDay, null);
});
