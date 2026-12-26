import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { baseDps, columnsOf, defence, defences, findBases, sortBases, type Base, type BaseFile } from '../src/lib/bases.ts';
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
const base = (n: string, level: number, more: Partial<Base> = {}): Base => ({ n, l: level, r: [level, 0, 0, 0], ...more });
const list = [base('Robe', 10, { es: 20 }), base('Plate', 30, { ar: 90, i: ['Cannot be Light Stunned'] }), base('Runeforged Plate', 50, { ar: 100, wd: 40 }), base('Garment', 1)];
const any = { level: 0, kind: '', forged: true, search: '' }, names = (l: Base[]) => l.map((b) => b.n);
test('base physical DPS is average damage times attacks per second', () => {
  assert.equal(baseDps(base('Bow', 1, { d: [10, 20], aps: 1.2 })), 18);
  assert.equal(baseDps(list[0]), undefined);
});
test('bases are filtered by level, defence, name and implicit', () => {
  assert.equal(defence(base('Coat', 1, { ar: 1, ev: 1 })), 'Armour and evasion');
  assert.deepEqual(defences(list), ['Armour', 'Energy shield', 'None of these']);
  assert.deepEqual(names(findBases(list, { ...any, level: 30, kind: 'Armour' })), ['Plate']);
  assert.deepEqual(names(findBases(list, { ...any, forged: false })), ['Robe', 'Plate', 'Garment']);
  assert.deepEqual(names(findBases(list, { ...any, search: 'stunned' })), ['Plate']);
});
test('bases sort by a number with missing ones last', () => {
  assert.deepEqual(names(sortBases(list, 'ar', true)), ['Runeforged Plate', 'Plate', 'Garment', 'Robe']);
  assert.deepEqual(names(sortBases(list, 'ar', false)), ['Plate', 'Runeforged Plate', 'Garment', 'Robe']);
  assert.deepEqual(names(sortBases(list, 'n', false)), ['Garment', 'Plate', 'Robe', 'Runeforged Plate']);
});
test('real classes show the columns they have', () => {
  const stats: BaseFile = read('base-stats.json');
  assert.deepEqual(columnsOf(stats.Bows), ['dps', 'd', 'aps', 'cr', 'lv', 'l']);
  assert.deepEqual(columnsOf(stats.Rings), ['l']);
  assert.deepEqual(defences(stats.Bows), []);
});
