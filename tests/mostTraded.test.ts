import { test } from 'node:test';
import assert from 'node:assert/strict';
import { halfOf, mostTraded } from '../src/lib/mostTraded.ts';

const item = (n: string, c: string, p: number, v: number) => ({ n, c, p, v, h: [p] });
test('shares and places, overall and in a category', () => {
  const got = mostTraded([item('Exalted Orb', 'StackableCurrency', 1, 0), item('B', 'Omen', 10, 100), item('A', 'Omen', 50, 300), item('C', 'VaultKey', 5, 600)]);
  assert.equal(got.total, 1000);
  assert.deepEqual(got.rows.map((r) => [r.item.n, r.rank, r.share, r.kindRank, r.kindShare, r.units]), [['C', 1, 0.6, 1, 1, 120], ['A', 2, 0.3, 1, 0.75, 6], ['B', 3, 0.1, 2, 0.25, 10]]);
  assert.deepEqual(got.kinds.map((k) => [k.kind, k.count, k.share, k.top.n, k.topShare, k.half]), [['VaultKey', 1, 0.6, 'C', 1, 1], ['Omen', 2, 0.4, 'A', 0.75, 1]]);
  assert.equal(got.half, 1);
});
test('items it takes to reach half', () => {
  assert.equal(halfOf([5, 3, 2]), 1); assert.equal(halfOf([4, 3, 3]), 2); assert.equal(halfOf([]), 0);
  assert.deepEqual(mostTraded([]), { total: 0, rows: [], kinds: [], half: 0 });
});
