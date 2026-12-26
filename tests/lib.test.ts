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
import { resistance } from '../src/lib/resist.ts';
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
