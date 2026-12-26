import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeSince, countedIn, groupLines, hourBack, indexLine, kindOf } from '../src/lib/marketIndex.ts';
import { movers } from '../src/lib/economy.ts';

const item = (n: string, c: string, h: (number | null)[], v = 5000) => ({ n, c, p: h[h.length - 1]!, v, h });
const near = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
test('essences stand apart from other currency', () => {
  assert.equal(kindOf({ n: 'Greater Essence of Ice', c: 'StackableCurrency' }), 'Essence');
  assert.equal(kindOf({ n: 'Chaos Orb', c: 'StackableCurrency' }), 'StackableCurrency');
  assert.equal(kindOf({ n: 'Omen of Light', c: 'Omen' }), 'Omen');
});
test('the index is the middle change, so one jump does not move it', () => {
  const items = [item('A', 'x', [10, 11]), item('B', 'x', [10, 12]), item('C', 'x', [1, 500])], line = indexLine(items, 2);
  near(line[0], 100); near(changeSince(line, 0), 20);
  near(changeSince(indexLine([item('A', 'x', [1, 2]), item('B', 'x', [2, 1])], 2), 0), 0);
});
test('hours with too few prices are left out', () => {
  const items = [item('A', 'x', [null, 10, 20]), item('B', 'x', [5, null, 10]), item('C', 'x', [null, 10, 20])], line = indexLine(items, 3);
  assert.equal(line[0], null); assert.equal(changeSince(line, 0), null);
  near(line[1], 100); near(changeSince(line, 1), 100);
  assert.deepEqual(indexLine([], 2), [null, null]);
});
test('categories skip thinly traded items', () => {
  const got = groupLines([item('A', 'Omen', [1, 2]), item('B', 'Omen', [1, 9], 10), item('Essence of X', 'StackableCurrency', [1, 1])], 2, 1000);
  assert.deepEqual(got.map((g) => [g.kind, g.items.map((i) => i.n)]), [['Omen', ['A']], ['Essence', ['Essence of X']]]);
});
test('prices counted in Divine Orbs', () => {
  const got = countedIn([item('Divine Orb', 'c', [100, null, 200]), item('A', 'c', [100, 100, 200])], 'Divine Orb')!;
  assert.deepEqual([got[1].p, got[1].h, got[1].v], [1, [1, null, 1], 5000]);
  assert.equal(countedIn([item('A', 'c', [1])], 'Divine Orb'), null);
});
test('the hour compared with is the one market movers uses', () => {
  const hours = [0, 6, 12, 18, 23].map((h) => h * 3600), a = item('A', 'x', [1, 2, 3, 4, 5]);
  for (const back of [5, 12, 24, 72]) assert.equal(movers([a], hours, back, 0)[0].was, a.h[hourBack(hours, back)]);
});
