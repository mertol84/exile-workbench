import test from 'node:test';
import assert from 'node:assert/strict';
import { specialModList3 } from '../src/lib/calc/modParser/special3.ts';

// ModParser.lua 5200-6592 holds 816 top-level entries.
const TABLE_ENTRIES = 816;

test('every pattern of the last third of specialModList is a valid regular expression', () => {
  for (const [p] of specialModList3) assert.doesNotThrow(() => new RegExp(p), p);
});

test('no pattern appears twice', () => {
  const seen = new Set<string>();
  assert.deepEqual(specialModList3.filter(([p]) => seen.size === seen.add(p).size).map(([p]) => p), []);
});

test('every Lua entry is there', () => {
  assert.equal(specialModList3.length, TABLE_ENTRIES);
  assert.equal(specialModList3[0][0], 'leech from critical hits is instant');
  assert.equal(specialModList3[TABLE_ENTRIES - 1][0], 'raven-touched');
});

test('a number captured after the first is stored as a number', () => {
  const lua = specialModList3.find(([p]) => new RegExp(`^${p}$`).test('flame wall grants 5 to 9 added fire damage to projectiles'))![1];
  assert.deepEqual(lua(5, '5', '9').map((m: any) => m.value.value), [5, 9]);
});
