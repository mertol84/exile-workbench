import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkItem, type Checked, type Known } from '../src/lib/check.ts';
import { arrival, fit, handoffs, peek, send, take } from '../src/lib/handoff.ts';
import { groupFor, parseItem } from '../src/lib/item.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const { itemClasses } = load('../src/data/game.json'), rings = load('../public/data/mods/rings.json');
const RING = `Item Class: Rings
Rarity: Rare
Rune Loop
Prismatic Ring
--------
Item Level: 79
--------
{ Implicit Modifier — Elemental, Resistance }
+8(7-10)% to all Elemental Resistances
--------
{ Prefix Modifier "Hale" (Tier: 8) — Life }
+17(10-19) to maximum Life
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+33(31-35)% to Fire Resistance`;
const offer = (text: string, change = (c: Checked): Checked => c) => {
  const item = parseItem(text), hit = item.cls === 'Rings' ? groupFor(item, rings) : undefined;
  const known: Known | null = hit ? { file: 'rings.json', data: rings, ...hit } : null;
  return { ...handoffs(text, item, known, checkItem(item, known).map(change), itemClasses), known };
};

test('an item goes to both tools with its prefixes and suffixes', () => {
  const { upgrade, crafting } = offer(RING);
  assert.deepEqual(upgrade, { name: 'Rune Loop', text: RING });
  assert.deepEqual({ ...crafting, ids: crafting!.ids.map((id) => rings.mods[id].n) }, { file: 'rings.json', base: 'Prismatic Ring', level: 79, ids: ['Hale', 'of the Volcano'], guessed: false, missed: 0 });
  assert.equal(offer(RING.replace('"Hale"', '"Unheard of"')).crafting!.missed, 1);
});
test('estimated tiers are not carried', () => {
  const all = offer(RING, (c) => ({ ...c, estimated: true })).crafting!;
  assert.deepEqual([all.ids, all.guessed, all.missed, all.base, all.level], [[], true, 0, 'Prismatic Ring', 79]);
  const one = offer(RING, (c) => ({ ...c, estimated: c.m.name === 'Hale' })).crafting!;
  assert.deepEqual([one.ids.map((id) => rings.mods[id].n), one.guessed], [['of the Volcano'], true]);
  assert.equal(offer(RING.replace(/^\{.*\n/gm, '')).crafting!.guessed, true);
});
test('tools are offered only where they make sense', () => {
  const both = (text: string) => { const o = offer(text); return [!!o.upgrade, !!o.crafting]; };
  assert.deepEqual(both(RING + '\n--------\nCorrupted'), [true, false]);
  assert.deepEqual(both(RING + '\n--------\nMirrored'), [true, false]);
  assert.deepEqual(both(RING.replace('Rarity: Rare', 'Rarity: Unique')), [true, false]);
  assert.deepEqual(both(RING.replace('Prismatic Ring', 'Mystery Band')), [true, false]);
  for (const cls of ['Stackable Currency', 'Skill Gems', 'Unknown', 'Jewels', 'Life Flasks', 'Mana Flasks', 'Charms', 'Waystones', 'Tablets', 'Relics']) assert.deepEqual(both(RING.replace('Rings', cls)), [false, false], cls);
  for (const cls of ['Shields', 'Bows', 'Body Armours', 'Foci', 'Quivers']) assert.equal(both(RING.replace('Rings', cls))[0], true, cls);
});
test('crafting keeps its own limits', () => {
  const { known, crafting } = offer(RING), { group } = known!, ids = crafting!.ids;
  const prefixes = group.families.filter((f) => f.affix === 'prefix'), hale = prefixes.find((f) => f.tiers.includes(ids[0]))!;
  assert.deepEqual(fit(ids, group, rings.mods, 79, 3), ids);
  assert.deepEqual(fit([ids[0], hale.tiers.find((t) => t !== ids[0])!], group, rings.mods, 100, 3), [ids[0]], 'same modifier group');
  assert.deepEqual(fit([ids[0], 'not a modifier'], group, rings.mods, 100, 3), [ids[0]]);
  assert.deepEqual(fit(ids, group, rings.mods, rings.mods[ids[1]].l - 1, 3), [ids[0]], 'item level');
  const wide = prefixes.map((f) => f.tiers[0]);
  assert.equal(fit(wide, group, rings.mods, 100, 3).length, 3);
  assert.ok(fit(wide, group, rings.mods, 100, null).length > 3);
});
test('crafting says what arrived', () => {
  const h = offer(RING).crafting!;
  assert.equal(arrival(h, 2), 'Filled in from Item check: Prismatic Ring, item level 79, with 2 modifiers.');
  assert.match(arrival(h, 1), /with 1 modifier\. 1 modifier could not be added/);
  assert.match(arrival({ ...h, ids: [], guessed: true }, 0), /item level 79\. Modifiers with estimated tiers were left out\.$/);
});
test('a handoff is used once, and blocked storage is harmless', () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage'), kept = new Map<string, string>();
  const use = (get: () => unknown) => Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get });
  try {
    use(() => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) }));
    send('upgrade', { name: 'A', text: 'B' });
    assert.deepEqual([peek('crafting'), peek('upgrade')?.name, take('upgrade')?.text, take('upgrade')], [null, 'A', 'B', null]);
    use(() => { throw new Error('blocked'); });
    send('upgrade', { name: 'A', text: 'B' });
    assert.equal(take('upgrade'), null);
  } finally { if (was) Object.defineProperty(globalThis, 'sessionStorage', was); else delete (globalThis as { sessionStorage?: unknown }).sessionStorage; }
});
