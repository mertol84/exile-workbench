import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attributesFrom, baseOf, changesNeeds, checkNeeds, type BaseStat, type BaseStats } from '../src/lib/requirements.ts';

const data: BaseStats = JSON.parse(readFileSync(new URL('../public/data/base-stats.json', import.meta.url), 'utf8'));
const bases = new Map(Object.values(data).flat().map((b) => [b.n, b]));
const worn = (slot: string, base: string, lines: string[] = [], name = 'Doom') => ({ slot, name, base, lines });
test('base of an item', () => {
  assert.equal(baseOf({ name: 'Doom', base: 'Fanatic Bow' }, bases)!.n, 'Fanatic Bow');
  assert.equal(baseOf({ name: 'Hale Runeforged Golden Targe of the Fox', base: '' }, bases)!.n, 'Runeforged Golden Targe');
  assert.equal(baseOf({ name: 'Nothing', base: '' }, bases), undefined);
});
test('attribute estimate', () => {
  const lines = ['+20 to Strength', '+5 to all Attributes', '+10 to Strength and Intelligence', '10% increased Attributes', '5% increased Strength', '+2 to Stun Threshold per Strength', '1% increased Damage per 15 Strength', '+5 to any Attribute'];
  assert.deepEqual(attributesFrom({ n: 'X', str: 15, dex: 7, int: 7 }, lines), [57, 13, 24]);
});
test('requirements of the gear', () => {
  const have: [number, number, number, number] = [79, 90, 150, 5];
  const { pieces, unknown, most } = checkNeeds([worn('Belt', 'Runemastered Heavy Belt'), worn('Weapon 1', 'Fanatic Bow'), worn('Helmet', 'Nope'), worn('Body Armour', 'Warlord Cuirass', ['25% reduced Attribute Requirements'])], bases, have);
  assert.deepEqual(pieces.map((p) => [p.slot, p.short, p.tightest]), [['Body Armour', [0, 1], 1], ['Weapon 1', [2], 2], ['Belt', [], null]]);
  assert.deepEqual([unknown.map((u) => u.slot), most.map((m) => m.need), most[2].from?.slot, most[3].from], [['Helmet'], [80, 121, 163, 0], 'Weapon 1', null]);
  assert.deepEqual([pieces[0].changed.length, pieces[1].changed.length], [1, 0]);
  assert.deepEqual([checkNeeds([{ ...worn('Belt', 'Runemastered Heavy Belt'), req: 80 }], bases, have).pieces[0].short, checkNeeds([{ ...worn('Weapon 1', 'Fanatic Bow'), req: 10 }], bases, have).pieces[0].needs[0]], [[0], 79]);
  const tie = new Map<string, BaseStat>([['A', { n: 'A', l: 1, r: [1, 0, 0, 0] }]]);
  assert.deepEqual(checkNeeds([worn('Boots', 'A')], tie, [1, 0, 0, 0]).pieces[0].short, []);
});
test('modifiers that change requirements', () => {
  assert.equal(changesNeeds(['35% reduced Attribute Requirements', 'Convert 40% of Requirements to Strength', '+200 Intelligence Requirement']).length, 3);
  assert.equal(changesNeeds(['Strength Requirements of Equipped Armour Items', '+1 to Level of all Skills with a Strength requirement', '+20 to Strength']).length, 0);
});
