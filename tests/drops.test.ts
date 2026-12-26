import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropsAt } from '../src/lib/drops.ts';
import type { Base } from '../src/lib/bases.ts';
const base = (n: string, l: number): Base => ({ n, l, r: [l, 0, 0, 0] });
const stats = { Bows: [base('A', 1), base('B', 5), base('C', 6), base('Runeforged C', 6), base('D', 10), base('E', 11), base('F', 15), base('G', 16)], Rings: [base('R', 40)] };
test('drops split into new, earlier and coming bases', () => {
  const [bows, rings] = dropsAt(stats, 10), names = (l: Base[]) => l.map((b) => b.n).join('');
  assert.deepEqual([names(bows.fresh), names(bows.earlier), names(bows.soon)], ['DC', 'BA', 'EF']);
  assert.equal(rings.fresh.length + rings.earlier.length + rings.soon.length, 0);
});
test('drops narrow to a class and can include forged bases', () => {
  assert.deepEqual(dropsAt(stats, 10, { cls: 'Rings' }).map((r) => r.cls), ['Rings']);
  assert.equal(dropsAt(stats, 10, { cls: 'Bows', forged: true })[0].fresh.length, 3);
});
