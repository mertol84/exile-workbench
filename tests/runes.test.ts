import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { covers, entriesFor, findRunes, ITEM_SLOTS, joined, KINDS, limitText, type Rune } from '../src/lib/runes.ts';
import { openSockets, PLAN_SLOTS, planRunes, resistRunes, type Needs, type Option } from '../src/lib/runePlan.ts';

const runes: Rune[] = JSON.parse(readFileSync(new URL('../public/data/runes.json', import.meta.url), 'utf8'));
const rune = (n: string) => runes.find((r) => r.n === n)!;
test('every category and kind in the data is known', () => {
  for (const r of runes) { assert.ok(KINDS.some(([k]) => k === r.k), r.k); for (const o of r.o) assert.ok(covers(o.slot).length, o.slot); }
  for (const c of new Set(runes.flatMap((r) => r.o.map((o) => o.slot)))) for (const s of covers(c)) assert.ok(ITEM_SLOTS.includes(s), s);
  assert.deepEqual([covers('Martial Weapon').includes('Sceptre'), covers('Caster Weapon'), covers('Armour').includes('Helmet'), covers('Nothing')], [false, ['Wand', 'Staff', 'Sceptre'], true, []]);
});
test('slot filter', () => {
  assert.deepEqual(entriesFor(rune('Adept Rune'), 'Helmet').map((o) => o.slot), ['All', 'Armour']);
  assert.deepEqual(entriesFor(rune('Idol of Silk'), 'Buckler').map((o) => o.slot), ['Buckler']);
  assert.deepEqual(entriesFor(rune('Idol of Silk'), 'Targe').map((o) => o.slot), ['Shield']);
  assert.deepEqual(entriesFor(rune('Ancient Rune of Dueling'), 'Tower Shield'), []);
});
test('rune search', () => {
  const names = (o: Parameters<typeof findRunes>[1]) => findRunes(runes, o).map((r) => r.n);
  assert.equal(names({}).length, runes.length);
  assert.ok(names({ q: 'cold resistance', slot: 'Helmet' }).includes('Glacial Rune'));
  assert.ok(!names({ q: 'cold resistance', slot: 'Bow' }).includes('Glacial Rune'));
  assert.deepEqual(findRunes(runes, { q: 'fire resistance' }).find((r) => r.n === 'Desert Rune')!.o.map((o) => o.slot), ['Armour']);
  assert.equal(findRunes(runes, { q: 'desert rune' }).find((r) => r.n === 'Desert Rune')!.o.length, 3);
  assert.ok(findRunes(runes, { kind: 'Idol' }).every((r) => r.k === 'Idol'));
  assert.deepEqual(names({ q: 'zzz' }), []);
});
test('rune wording', () => {
  assert.deepEqual(joined(['Dealing 25% of your', 'maximum Life', 'Other']), ['Dealing 25% of your maximum Life', 'Other']);
  assert.deepEqual([limitText('1'), limitText('1 Ancient Augment')], ['Limit 1', 'Limit 1 of type Ancient Augment']);
});

const row = (fire = 0, cold = 0, lightning = 0, chaos = 0): Needs => ({ fire, cold, lightning, chaos });
const priced = new Map(runes.map((r) => [r.n, 5]));
test('resistance runes', () => {
  const got = resistRunes(runes, priced, { level: 100, bonded: false }), of = (n: string) => got.options.filter((o) => o.n === n);
  assert.deepEqual([of('Desert Rune').length, of('Desert Rune')[0].res], [PLAN_SLOTS.length, row(14)]);
  assert.deepEqual(of('Soul Core of Citaqualotl')[0].res, row(6, 6, 6));
  assert.deepEqual(of("Legacy of Erian's Cobble").map((o) => [o.slot, o.limit, o.max]), [['Helmet', "Aldur's Legacy", 1]]);
  const why = new Map(got.skipped.map((s) => [s.n, s.why]));
  for (const n of ['Rune of the Prism', "Atziri's Soul Core of Inoculation", 'Ox Idol', 'Soul Core of Tzamoto', 'Idol of the Sycophant']) { assert.deepEqual(of(n), []); assert.ok(why.has(n), n); }
  assert.ok(!why.has('Panther Idol')); // only for minions, unless bonded bonuses count
  assert.deepEqual(of('Panther Idol'), []);
  const all = resistRunes(runes, priced, { level: 100, bonded: true }).options;
  assert.deepEqual(all.filter((o) => o.n === 'Panther Idol').map((o) => [o.slot, o.res]), [['Body Armour', row(0, 0, 0, 8)]]);
  assert.ok(!resistRunes(runes, priced, { level: 49, bonded: false }).options.some((o) => o.n.startsWith('Perfect')));
  assert.ok(!resistRunes(runes, priced, { level: 100, bonded: false, worn: ['Legacy of Mjölner'] }).options.some((o) => o.limit === "Aldur's Legacy"));
  const bare = resistRunes(runes, new Map(), { level: 100, bonded: false });
  assert.deepEqual([bare.options, bare.unpriced.includes('Desert Rune')], [[], true]);
});
test('open sockets of a character', () => {
  const g = (slot: string, sockets?: number, runes?: string[]) => ({ slot, name: 'X', base: slot, sockets, runes });
  assert.deepEqual(openSockets([g('Helmet', 2, ['Desert Rune']), g('Boots', 1, ['Desert Rune']), g('Weapon 1', 2), g('Weapon 2', 1), g('Ring 1')], () => 'Foci'), { Helmet: 1, Focus: 1 });
  assert.deepEqual(openSockets([g('Weapon 2', 1)], () => 'Tower Shields'), { Shield: 1 });
  assert.deepEqual([openSockets([g('Weapon 2', 1)], () => 'Wands'), openSockets([g('Helmet')], () => undefined)], [{}, null]);
});
test('rune plan', () => {
  const opt = (n: string, res: Needs, price: number, slot = 'Helmet', limit?: string): Option => ({ n, slot, res, price, ...(limit && { limit, max: 1 }) });
  const small = opt('small', row(10), 1), big = opt('big', row(20), 5), all = opt('all', row(10, 10), 1.5);
  // Two small ones beat a big one while there is room, and not when there is not.
  assert.deepEqual([planRunes({ Helmet: 2 }, row(20), [small, big]).cost, planRunes({ Helmet: 1 }, row(20), [small, big]).cost], [2, 5]);
  const p = planRunes({ Helmet: 3 }, row(15, 5), [small, big, all]);
  assert.deepEqual([p.cost, p.used, p.spare, p.gives, p.missing, p.over], [2.5, 2, 1, row(20, 10), row(), row(5, 5)]);
  const less = planRunes({ Helmet: 1 }, row(50), [small, big]);
  assert.deepEqual([less.picks[0].n, less.missing], ['big', row(30)]);
  const one = [opt('a', row(20), 1, 'Helmet', 'T'), opt('b', row(20), 1, 'Boots', 'T'), opt('c', row(10), 9, 'Boots')];
  assert.deepEqual(planRunes({ Helmet: 1, Boots: 1 }, row(40), one).missing, row(10));
  assert.deepEqual([planRunes({}, row(10), one).missing, planRunes({ Helmet: 1 }, row(), one).picks], [row(10), []]);
  const every = PLAN_SLOTS.map(([slot]) => opt('every', row(10), 3, slot)), mix = planRunes({ Helmet: 1, Boots: 2 }, row(40), [...every, big]);
  assert.deepEqual([mix.picks.map((x) => [x.slot, x.n, x.count]), mix.cost], [[['Helmet', 'big', 1], ['', 'every', 2]], 11]);
  // The same runes twice at one price must not remove each other.
  assert.equal(planRunes({ Helmet: 1 }, row(10), [small, { ...small, n: 'twin' }]).cost, 1);
});
test('rune plan matches a full search on real runes and stays quick', () => {
  let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 25; round++) {
    const options = resistRunes(runes, new Map(runes.map((r) => [r.n, 1 + Math.floor(rand() * 60)])), { level: 100, bonded: round % 2 === 1 }).options;
    const sockets = { Helmet: 1, 'Body Armour': 2 }, need = row(...[0, 0, 0, 0].map(() => Math.floor(rand() * 30)));
    let best = [Infinity, Infinity];
    const places = ['Helmet', 'Body Armour', 'Body Armour'], walk = (at: number, got: Option[]) => {
      if (at === places.length) {
        const missing = (Object.keys(need) as (keyof Needs)[]).reduce((n, r) => n + Math.max(0, need[r] - got.reduce((m, o) => m + o.res[r], 0)), 0), cost = got.reduce((n, o) => n + o.price, 0);
        if (missing < best[0] || (missing === best[0] && cost < best[1])) best = [missing, cost];
        return;
      }
      walk(at + 1, got);
      for (const o of options) if (o.slot === places[at] && !(o.limit && got.some((g) => g.limit === o.limit))) walk(at + 1, [...got, o]);
    };
    walk(0, []);
    const p = planRunes(sockets, need, options);
    assert.deepEqual([Object.values(p.missing).reduce((a, b) => a + b, 0), p.cost], best);
  }
  const start = performance.now(), full = resistRunes(runes, new Map(runes.map((r, i) => [r.n, (r.l ?? 1) ** 2 + (i % 7)])), { level: 100, bonded: true }).options;
  planRunes({ Helmet: 3, 'Body Armour': 4, Gloves: 3, Boots: 3, Shield: 3 }, row(75, 75, 75, 60), full);
  const took = performance.now() - start;
  assert.ok(took < 2000, `${took} ms`);
});
