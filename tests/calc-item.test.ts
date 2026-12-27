import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

// item.ts needs the game tables and the modifier parser. While one of them is missing these tests are skipped.
const at = (path: string) => new URL(`../${path}`, import.meta.url);
const ready = ['src/lib/calc/common.ts', 'src/lib/calc/data.ts', 'src/lib/calc/modParser/index.ts', 'public/data/calc/itemBases.json'].every((f) => existsSync(at(f)));
const skip = ready ? false : 'data.ts or modParser is not there yet';
async function load() {
  const [{ Item, parseIdSpec, parseItemSpec }, tools, { data, loadData }] = await Promise.all([import('../src/lib/calc/item.ts'), import('../src/lib/calc/itemTools.ts'), import('../src/lib/calc/data.ts')]);
  await loadData(async (file) => JSON.parse(readFileSync(at(`public/data/calc/${file}`), 'utf8')));
  return { Item, parseIdSpec, parseItemSpec, ...tools, data };
}

test('numbers are written as Lua writes them', { skip }, async () => {
  const { luaTostring, luaTonumber } = await load();
  assert.deepEqual([0.1 + 0.2, 12, 100, 1.5, 1e15, 0.00001, -0].map(luaTostring), ['0.3', '12', '100', '1.5', '1e+15', '1e-05', '-0']);
  assert.deepEqual(['5', '+5', 'x', '', undefined].map(luaTonumber), [5, 5, undefined, undefined, undefined]);
});

test('spec lines and id lists are split', { skip }, async () => {
  const { parseItemSpec, parseIdSpec } = await load();
  assert.deepEqual(parseItemSpec('Item Level: 82'), ['Item Level', '82']);
  assert.deepEqual(parseItemSpec('Requires Class Witch'), ['Requires Class', 'Witch']);
  assert.deepEqual(parseItemSpec('+30 to maximum Life'), [undefined, undefined]);
  assert.deepEqual(parseIdSpec('1,3'), { 1: true, 3: true });
  assert.deepEqual(parseIdSpec('0,2', true), { 2: true });
});

test('a range is rolled with one value, or one for each number', { skip }, async () => {
  const { itemLib } = await load();
  assert.equal(itemLib.applyRange('+(10-20) to maximum Life', 0), '+10 to maximum Life');
  assert.equal(itemLib.applyRange('+(10-20) to maximum Life', 0.5), '+15 to maximum Life');
  assert.equal(itemLib.applyRange('+(10-20) to maximum Life', 1, 1.2), '+24 to maximum Life');
  assert.equal(itemLib.applyRange('Adds (1-3) to (5-9) Physical Damage', [1, 0]), 'Adds 3 to 5 Physical Damage');
  assert.equal(itemLib.applyRange('(-10-10)% increased Attack Speed', 0), '10% reduced Attack Speed');
  assert.deepEqual(itemLib.getModLineRanges(['(1-2) to (3-4)', '(5-6)'], [0, 0.5, 1]), [[[0, 0.5], [1]], 3]);
});

const saved = `Rarity: RARE
Doom Thing
Shortsword
Crafted: true
Item Level: 80
Quality: 20
Sockets: S S
Rune: None
Rune: None
Implicits: 0
{tags:life}{range:0.5}+(10-20) to maximum Life
{fractured}50% increased Physical Damage
{custom}Adds 5 to 10 Fire Damage
Corrupted`;

test('a saved item is read: rarity, names, base, tags, flags and rolls', { skip }, async () => {
  const { Item, main } = await load();
  const item = new Item(saved);
  assert.deepEqual([item.rarity, item.title, item.baseName, item.name], ['RARE', 'Doom Thing', 'Shortsword', 'Doom Thing, Shortsword']);
  assert.deepEqual([item.itemLevel, item.quality, item.itemSocketCount, item.corrupted], [80, 20, 2, true]);
  const life = item.explicitModLines.find((l: any) => l.line.includes('Life'));
  assert.deepEqual([life.line, life.range, life.modTags], ['+(10-20) to maximum Life', 0.5, ['life']]);
  assert.ok(item.explicitModLines.find((l: any) => l.line.includes('Physical')).fractured);
  assert.ok(item.explicitModLines.find((l: any) => l.line.includes('Fire')).custom);
  assert.equal(item.baseModList.List(undefined, 'Nothing').length, 0);
  assert.equal(item.modList, undefined);

  // Local modifiers and quality end up in the weapon, and the rest stays in the list for the slot.
  const base = item.base.weapon, weapon = item.weaponData[0];
  assert.equal(weapon.PhysicalMin, Math.floor(base.PhysicalMin * 1.5 * 1.2 + 0.5));
  assert.deepEqual([weapon.FireMin, weapon.FireMax], [5, 10]);
  assert.ok(item.slotModList[0].some((m: any) => m.name === 'Life' && m.value === 15));
  assert.ok(!item.slotModList[0].some((m: any) => m.name === 'PhysicalDamage'));

  // Written out and read again, it is the same item.
  const again = new Item(item.BuildRaw());
  assert.equal(again.BuildRaw(), item.BuildRaw());
  assert.equal(main.defaultItemAffixQuality, 0.5);
});

test('the selected variant decides which lines count', { skip }, async () => {
  const { Item } = await load();
  const raw = (n: number) => `Rarity: UNIQUE\nTest Loop\nIron Ring\nVariant: Old\nVariant: New\nSelected Variant: ${n}\nImplicits: 0\n{variant:1}+10 to maximum Life\n{variant:2}+20 to maximum Life\n{variant:1,2}+5 to Strength`;
  for (const [n, life] of [[1, 10], [2, 20]]) {
    const item = new Item(raw(n));
    assert.deepEqual(item.variantList, ['Old', 'New']);
    assert.equal(item.slotModList.length, 3); // a ring fits three slots
    assert.equal(item.baseModList.Sum('BASE', undefined, 'Life'), life);
    assert.equal(item.baseModList.Sum('BASE', undefined, 'Str'), 5);
  }
});

test('an item copied from the game is read', { skip }, async () => {
  const { Item } = await load();
  const item = new Item(['Item Class: Rings', 'Rarity: Magic', 'Healthy Iron Ring of the Fox', '--------', 'Item Level: 12', '--------', '{ Prefix Modifier "Unknown Name" (Tier: 1) \u2014 Life }', '+15(10-20) to maximum Life', '--------', 'Corrupted'].join('\n'));
  assert.deepEqual([item.rarity, item.baseName, item.namePrefix, item.nameSuffix], ['MAGIC', 'Iron Ring', 'Healthy ', ' of the Fox']);
  assert.ok(item.advancedCopy && item.corrupted);
  assert.equal(item.explicitModLines[0].range, 0.5);
  assert.equal(item.baseModList.Sum('BASE', undefined, 'Life'), 15);
  assert.equal(new Item().raw, undefined);
});
