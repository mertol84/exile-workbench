import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFilter, freshFilter, usePreset } from '../src/lib/filter.ts';
import { readFilter } from '../src/lib/filterRead.ts';
import { asks, compareDrops, compareFilters, DROPS } from '../src/lib/filterCompare.ts';
const load = (f: string) => JSON.parse(readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
const read = (t: string) => readFilter(t).blocks;
const compare = (a: string, b: string) => compareFilters(read(a), read(b));

test('conditions match whatever their order, case or spelling of equals', () => {
  const [a, b, c] = read('Show\nRarity = Rare\nClass "Rings" "Amulets"\nShow\nClass "amulets" "rings"\nRarity Rare\nShow\nClass == "Rings" "Amulets"\nRarity Rare');
  assert.equal(asks(a), asks(b));
  assert.notEqual(asks(a), asks(c), 'an exact match is not the same as a partial one');
});
test('rules are the same, changed, added or removed', () => {
  const r = compare('Show # A\nClass "Rings"\nSetFontSize 40\nShow\nClass "Belts"\nShow\nClass "Bows"', 'Hide # B\nClass "Rings"\nShow\nClass "Belts"\nShow\nClass "Boots"\nContinue');
  assert.deepEqual([r.same, r.changed.length, r.onlyA.map((x) => x.line), r.onlyB.map((x) => x.line), r.moved], [1, 1, [6], [5], 0]);
  assert.deepEqual(r.changed[0].changes, [{ key: 'Rule', from: 'Show', to: 'Hide' }, { key: 'SetFontSize', from: '40', to: null }]);
});
test('a comment only one rule has links rules with different conditions', () => {
  const r = compare('Show # Top\nBaseType == "Divine Orb" "Chaos Orb"\nAreaLevel >= 65', 'Show # top\nBaseType == "Divine Orb" "Vaal Orb"\nAreaLevel >= 70');
  assert.deepEqual(r.changed[0].changes.map((c) => [c.key, c.from, c.to, c.gone, c.added]), [
    ['BaseType', '== "Divine Orb" "Chaos Orb"', '== "Divine Orb" "Vaal Orb"', ['Chaos Orb'], ['Vaal Orb']], ['AreaLevel', '>= 65', '>= 70', undefined, undefined]]);
  const twice = compare('Show # Top\nClass "Rings"\nShow # Top\nClass "Belts"', 'Show # Top\nClass "Bows"');
  assert.deepEqual([twice.changed.length, twice.onlyA.length, twice.onlyB.length], [0, 2, 1], 'a shared comment settles nothing');
});
test('repeated rules pair up and moved rules are counted', () => {
  const one = 'Show\nClass "Rings"\nSetFontSize 40\n', two = 'Show\nClass "Rings"\nSetFontSize 45\n', three = 'Show\nClass "Bows"\n';
  assert.deepEqual([compare(one + two, two).same, compare(one + two, two).onlyA.length], [1, 1], 'the identical one is matched first');
  const r = compare(one + three, three + one);
  assert.deepEqual([r.same, r.changed.length, r.moved], [2, 0, 1]);
});
test('example drops show what hiding and styling change', () => {
  const a = read('Show\nClass "Rings"\nSetFontSize 40'), b = read('Hide\nClass "Rings"\nRarity Magic\nShow\nClass "Rings"\nSetFontSize 45');
  assert.deepEqual(compareDrops(a, b, 78).list.map((d) => [d.name, d.kind]), [['Rare Ruby Ring', 'look'], ['Magic Ruby Ring, item level 82', 'hidden']]);
  assert.deepEqual(compareDrops(b, a, 78).list.map((d) => d.kind), ['look', 'shown']);
  assert.deepEqual(compareDrops(a, a, 78).list, []);
  assert.equal(compareDrops(read('Hide\nHasExplicitMod "Tyrannical"'), a, 78).unsure, DROPS.length, 'an unknown is counted, not guessed');
});
test('the examples are real items', () => {
  const names = new Set<string>(load('names.json'));
  assert.deepEqual(DROPS.filter(([, f]) => !names.has(f.base)).map(([n]) => n), []);
});
test('filters this site writes compare cleanly', () => {
  const league = load('prices/' + load('prices/index.json').leagues[0].file), make = (p: 'relaxed' | 'strict') => read(buildFilter(league.items, usePreset(freshFilter(), p), league.divine, { league: 'L', when: 'now' }));
  const a = make('relaxed'), b = make('strict'), r = compareFilters(a, b), self = compareFilters(a, make('relaxed'));
  assert.deepEqual([self.same, self.changed.length, self.onlyA.length, self.onlyB.length, self.moved], [a.length, 0, 0, 0, 0]);
  assert.equal(r.same + r.changed.length + r.onlyA.length, a.length);
  assert.equal(r.same + r.changed.length + r.onlyB.length, b.length);
  assert.ok(compareDrops(a, b, 78).list.some((d) => d.kind === 'hidden'));
});
