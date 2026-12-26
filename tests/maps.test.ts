import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countDone, mapGroups, shownMaps, toggleMap } from '../src/lib/maps.ts';
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
const maps = [{ n: 'Bluff', l: 65, t: 1 as const }, { n: 'Crypt', l: 65 }, { n: 'Iron Citadel', l: 80 }, { n: 'Monolith', l: 74, p: 1 as const }];
test('every map is in one group', () => {
  assert.deepEqual(mapGroups(maps).map((g) => [g.id, g.maps.map((m) => m.n)]), [['pinnacle', ['Monolith']], ['high', ['Iron Citadel']], ['tower', ['Bluff']], ['map', ['Crypt']]]);
  const real = read('areas.json').maps;
  assert.equal(mapGroups(real).reduce((n, g) => n + g.maps.length, 0), real.length);
});
test('maps are ticked, counted and filtered', () => {
  const done = toggleMap({}, 'Crypt');
  assert.deepEqual([countDone(maps, done), toggleMap(done, 'Crypt')], [1, {}]);
  assert.deepEqual(shownMaps(maps, done, ' CR', false).map((m) => m.n), ['Crypt']);
  assert.deepEqual(shownMaps(maps, done, '', true).map((m) => m.n), ['Bluff', 'Iron Citadel', 'Monolith']);
});
