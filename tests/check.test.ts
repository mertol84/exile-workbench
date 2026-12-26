import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkItem, type Known } from '../src/lib/check.ts';
import { groupFor, parseItem } from '../src/lib/item.ts';
import { estimate } from '../src/lib/review.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const { itemClasses } = load('src/data/game.json');
const known = (file: string, base: string): Known => { const data = load('public/data/mods/' + file); return { file, data, ...groupFor({ base }, data)! }; };
const ring = (lines: string, level = 79, rarity = 'Rare') => parseItem(`Item Class: Rings\r\nRarity: ${rarity}\r\nRune Loop\r\nRuby Ring\r\n--------\r\nRequires: Level 45\r\n--------\r\nItem Level: ${level}\r\n--------\r\n${lines}`);
const rings = known('rings.json', 'Ruby Ring');
const brief = (item: ReturnType<typeof ring>, k: Known | null = rings) => checkItem(item, k).map(({ m, hit }) => [m.lines[0], m.affix, hit && hit.tier]);

test('plain text gets one estimated entry for each modifier line', () => {
  const item = ring('+20% to Fire Resistance (implicit)\n--------\n+33% to Fire Resistance\n+17 to maximum Life (fractured)\n+12% to Cold Resistance (rune)\n+5 to Nothing Known\n--------\nCorrupted\n--------\nNote: ~price 5 divine');
  const got = checkItem(item, rings);
  assert.equal(item.advanced, false);
  assert.deepEqual(brief(item), [['+20% to Fire Resistance', 'other', null], ['+33% to Fire Resistance', 'suffix', 3], ['+17 to maximum Life', 'prefix', 8], ['+12% to Cold Resistance', 'other', null], ['+5 to Nothing Known', 'other', null]]);
  assert.deepEqual(got.map((c) => c.m.label), ['Implicit', 'Suffix', 'Fractured prefix', 'Rune', '']);
  assert.ok(got.every((c) => c.estimated && c.m.roll === null && c.m.tier === undefined));
  assert.deepEqual(got[1].hit, { id: 'FireResist6', tier: 3, of: 8, best: 'FireResist7' });
  assert.deepEqual(brief(item, null).map((x) => x[1]), Array(5).fill('other'));
});
test('estimates respect the item level and the lowest roll', () => {
  const [high] = checkItem(ring('+60% to Fire Resistance', 60), rings), [low] = checkItem(ring('+2 to maximum Life'), rings);
  assert.deepEqual([high.hit!.id, high.hit!.best], ['FireResist6', 'FireResist6']);
  assert.deepEqual([low.m.affix, low.hit], ['prefix', null]);
  assert.deepEqual(brief(ring('7% increased Rarity of Items found\n19% increased Rarity of Items found')).map((x) => x[1]), ['suffix', 'prefix']);
});
test('only magic and rare items have rolled modifiers', () => {
  for (const r of ['Unique', 'Normal']) assert.deepEqual(brief(ring('+33% to Fire Resistance', 79, r)), [['+33% to Fire Resistance', 'other', null]]);
  const magic = parseItem('Item Class: Rings\nRarity: Magic\nHale Ruby Ring of the Volcano\n--------\nItem Level: 79\n--------\n+17 to maximum Life\n+33% to Fire Resistance');
  assert.deepEqual(brief(magic).map((x) => x[2]), [8, 3]);
});
test('modifiers without a number are kept, properties are not', () => {
  const bow = parseItem('Item Class: Crossbows\nRarity: Rare\nDoom\nCrude Crossbow\n--------\nPhysical Damage: 7-12\nReload Time: 0.80\n--------\nLoads an additional bolt\nSome flavour text');
  const [only, ...rest] = checkItem(bow, known('crossbows.json', 'Makeshift Crossbow'));
  assert.deepEqual([only.m.lines, only.m.affix, rest.length], [['Loads an additional bolt'], 'suffix', 0]);
});
test('items copied with Ctrl+Alt+C are not estimated', () => {
  const item = ring('{ Prefix Modifier "Hale" (Tier: 8) — Life }\n+17(10-19) to maximum Life\n{ Suffix Modifier "Unknown" }\n+33% to Fire Resistance');
  const got = checkItem(item, rings);
  assert.deepEqual(got.map((c) => [c.estimated, c.hit?.id, c.m]), [[false, 'IncreasedLife1', item.mods[0]], [false, undefined, item.mods[1]]]);
});
test('nearly every single-line modifier is estimated at its own tier from its lowest roll', () => {
  let right = 0;
  const seen = new Set<string>(), wrong: string[] = [];
  for (const { file } of itemClasses) {
    const data = load('public/data/mods/' + file);
    for (const group of data.groups) for (const f of group.families) f.tiers.forEach((id: string, i: number) => {
      const t: string = data.mods[id].t;
      if (t.includes('\n') || seen.has(file + id)) return;
      seen.add(file + id);
      const e = estimate(t.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$1'), group, data);
      if (e?.tier === f.tiers.length - i) right++; else if (e) wrong.push(`${file} ${id}`);
    });
  }
  assert.ok(right > 1000 && wrong.length / right < 0.01, `${right} right, wrong: ${wrong.join(', ')}`);
});
