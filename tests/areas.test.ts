import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { acts, nearest, standing, type Area } from '../src/lib/areas.ts';
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
const area = (id: string, n: string, l: number, more: Partial<Area> = {}): Area => ({ id, n, a: 1, l, c: [], ...more });
test('areas are cleaned, joined and put in order', () => {
  const [one, ...rest] = acts([area('G1_10', 'Ten', 5), area('G1_2', 'Two', 5), area('G1_1', 'One', 2, { b: 1 }), area('G1_1a', 'One', 2, { w: 1 }), area('G1_town', 'Camp', 15, { t: 1 }), area('G1_9', '[DNT] Ship', 1), area('G1_8', ' ', 1)]);
  assert.equal(rest.length, 0);
  assert.deepEqual(one.areas.map((x) => x.n), ['Camp', 'One', 'Two', 'Ten']);
  assert.deepEqual([one.areas[1].b, one.areas[1].w], [1, 1]);
});
test('areas far from the player are marked', () => {
  const at = (l: number, mine: number, t?: 1) => standing(area('x', 'X', l, { t }), mine);
  assert.deepEqual([at(15, 10), at(14, 10), at(5, 10), at(15, 0), at(40, 10, 1)], ['above', null, 'below', null, null]);
  assert.deepEqual(nearest([area('a', 'A', 10, { t: 1 }), area('b', 'B', 8), area('c', 'C', 12), area('d', 'D', 20)], 10).map((x) => x.n), ['B', 'C']);
});
test('the real campaign has six acts, each with one town and no test or repeated areas', () => {
  const list = acts(read('areas.json').campaign);
  assert.deepEqual(list.map((a) => a.act), [1, 2, 3, 4, 5, 6]);
  for (const { areas } of list) {
    assert.ok(areas[0].t && areas.filter((x) => x.t).length === 1);
    assert.equal(new Set(areas.map((x) => x.n)).size, areas.length);
    assert.ok(!areas.some((x) => /DNT|UNUSED/.test(x.n)));
  }
});
