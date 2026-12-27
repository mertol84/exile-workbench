import test from 'node:test';
import assert from 'node:assert/strict';
import { specialModList2 } from '../src/lib/calc/modParser/special2.ts';

test('every pattern is a valid regular expression', () => {
  for (const [pattern] of specialModList2) assert.doesNotThrow(() => new RegExp(pattern), pattern);
});

test('no pattern is listed twice', () => {
  const seen = new Set<string>();
  assert.deepEqual(specialModList2.filter(([p]) => seen.size === seen.add(p).size).map(([p]) => p), []);
});

test('every entry of ModParser.lua lines 3806-5199 is there', () => {
  // 729 entries start a line; one more ("always poison on hit against cursed enemies") shares line 4366 with the entry before it.
  assert.equal(specialModList2.length, 730);
  assert.equal(specialModList2[0][0], 'socketed projectile spells have \\+([\\d\\.]+) seconds to cooldown');
  assert.equal(specialModList2.at(-1)![0], 'leech applies instantly on critical hit');
});
