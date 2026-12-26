import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillGaps, stashWeek } from '../src/lib/stashHistory.ts';
import { valueOf } from '../src/lib/economy.ts';

const item = (n: string, h: (number | null)[]) => ({ n, c: 'x', p: h[h.length - 1]!, v: 1, h });
const league = { items: [item('Exalted Orb', [1, 1, 1]), item('Divine Orb', [100, 200, 200]), item('A', [null, 10, 30]), item('B', [8, null, 4])] };
test('gaps take the price before them', () => {
  assert.deepEqual(fillGaps([null, 2, null, 3]), [2, 2, 2, 3]);
  assert.equal(fillGaps([null, null]), null); assert.equal(fillGaps([]), null);
});
test('the same list priced through the week', () => {
  const counts = { A: 2, B: 5, Gone: 1, 'Exalted Orb': 10, 'Divine Orb': 0 }, got = stashWeek(counts, league, [0, 6, 12])!;
  assert.deepEqual(got.points, [{ t: 0, v: 70 }, { t: 6, v: 70 }, { t: 12, v: 90 }]);
  assert.deepEqual(got.rows.map((r) => [r.n, r.was, r.now, r.change, r.gaps]), [['A', 20, 60, 40, 1], ['B', 40, 20, -20, 1], ['Exalted Orb', 10, 10, 0, 0]]);
  assert.deepEqual(got.missing, ['Gone']); assert.equal(got.change, 20);
  assert.equal(got.now, valueOf(counts, new Map(league.items.map((i) => [i.n, i.p]))).total);
});
test('counted in Divine Orbs', () => {
  const got = stashWeek({ 'Divine Orb': 3, 'Exalted Orb': 100 }, league, [0, 6, 12], 'Divine Orb')!;
  assert.deepEqual([got.was, got.now, got.rows[0].n], [4, 3.5, 'Exalted Orb']);
  assert.deepEqual([got.unitGaps, stashWeek({ A: 1 }, league, [0, 6, 12], 'B')!.unitGaps], [0, 1]);
  assert.equal(stashWeek({ A: 1 }, { items: [item('A', [1])] }, [0], 'Divine Orb'), null);
});
