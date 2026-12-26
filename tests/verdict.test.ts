import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupFor, parseItem } from '../src/lib/item.ts';
import { checkItem, type Checked, type Known } from '../src/lib/check.ts';
import { kindOf, openSlots, optionsFor, rate, verdict, type Level, type Rating } from '../src/lib/verdict.ts';

const data = JSON.parse(readFileSync(new URL('../public/data/mods/rings.json', import.meta.url), 'utf8'));
const known: Known = { file: 'rings.json', data, ...groupFor({ base: 'Prismatic Ring' }, data)! };
const ring = (level: number, mods: string, extra = '') => parseItem(`Item Class: Rings\nRarity: Rare\nRune Loop\nPrismatic Ring\n--------\nItem Level: ${level}\n--------\n${mods}${extra}`);
const LIFE = '{ Prefix Modifier "Hale" (Tier: 8) — Life }\n+17(10-19) to maximum Life\n', FIRE = '{ Suffix Modifier "of the Volcano" (Tier: 3) — Fire }\n+33(31-35)% to Fire Resistance\n';

/** Rates tier `at` of a made up modifier with `of` tiers, of which the item level allows `reach`. */
const rated = (at: number, reach: number, of: number) => {
  const ids = Array.from({ length: of }, (_, i) => `m${i + 1}`);
  const mods = Object.fromEntries(ids.map((id, i) => [id, { t: id, n: id, l: (i + 1) * 10, g: [id] }]));
  const hit = { id: `m${at}`, tier: of - at + 1, of, best: `m${reach}` };
  return rate({ hit } as Checked, { file: '', base: '', data: { groups: [], mods }, group: { bases: [], families: [{ affix: 'prefix', tiers: ids }] } })!;
};
test('strength is judged against the tiers the item level allows', () => {
  const levels = (reach: number, of: number) => Array.from({ length: reach }, (_, i) => rated(i + 1, reach, of).level![0]).join('');
  assert.deepEqual([levels(8, 8), levels(4, 8), levels(3, 3), levels(2, 2), levels(1, 8)], ['wwmmmsss', 'wmss', 'wms', 'ms', 's']);
  assert.equal(rated(1, 1, 1).level, null);
  assert.deepEqual([rated(4, 4, 8).best, rated(4, 4, 8).needs, rated(2, 4, 8).best, rated(2, 4, 8).needs, rated(8, 8, 8).needs], [null, 50, 'm4', null, null]);
  // A tier above what the item level should allow counts as reached.
  assert.deepEqual([rated(5, 3, 8).reach, rated(5, 3, 8).level], [5, 'strong']);
});
test('a high roll in a low tier stays weak', () => {
  const [life, fire] = checkItem(ring(79, LIFE + FIRE), known);
  assert.equal(life.m.roll, 78);
  assert.deepEqual([rate(life, known)!.level, rate(life, known)!.at, rate(fire, known)!.level], ['weak', 1, 'strong']);
  assert.match(rate(life, known)!.best!, /to maximum Life$/);
});
test('modifiers without a match are not rated', () => {
  const [odd] = checkItem(ring(79, '{ Prefix Modifier "Essences" }\n+5 to Nothing\n'), known);
  assert.equal(rate(odd, known), null);
  assert.equal(rate(checkItem(ring(79, LIFE), null)[0], null), null);
  assert.equal(verdict([null, rated(1, 1, 1)]), null);
});
test('the verdict follows more than half of the modifiers', () => {
  const say = (...levels: Level[]) => { const v = verdict([null, ...levels.map((level) => ({ level }) as Rating)])!; return [v.title, v.counts]; };
  assert.deepEqual(say('strong'), ['Strong modifier', '1 strong']);
  assert.deepEqual(say('strong', 'strong'), ['Strong modifiers', '2 strong']);
  assert.deepEqual(say('weak', 'strong', 'weak'), ['Mostly weak modifiers', '1 strong and 2 weak']);
  assert.deepEqual(say('weak', 'strong'), ['Mixed modifiers', '1 strong and 1 weak']);
  assert.deepEqual(say('weak', 'strong', 'middling'), ['Mixed modifiers', '1 strong, 1 middling and 1 weak']);
});
test('open slots need modifier details', () => {
  const item = ring(79, LIFE + FIRE), checked = checkItem(item, known);
  assert.deepEqual(openSlots(item, checked, known), { prefix: 2, suffix: 2 });
  assert.equal(openSlots({ ...item, advanced: false }, checked, known), null);
  assert.equal(openSlots({ ...item, rarity: 'unique' }, checked, known), null);
  assert.equal(openSlots(item, checked, null), null);
});
test('open slot lists are grouped and leave out what the item has', () => {
  const item = ring(79, LIFE + FIRE), checked = checkItem(item, known), all = optionsFor('suffix', item, checked, known);
  const texts = all.flatMap((k) => k.texts);
  assert.equal(all[0].kind, 'Resistances');
  assert.ok(texts.some((t) => /Cold Resistance/.test(t)) && !texts.some((t) => /to Fire Resistance/.test(t)));
  assert.deepEqual(['+(1-2)% to Fire Resistance', 'Damage Penetrates 5% Fire Resistance', 'Leech 5% of Physical Attack Damage as Life', '+5 to all Attributes', '(5-8)% increased Damage against Enemies with Fully Broken Armour', '30% increased Movement Speed'].map(kindOf),
    ['Resistances', 'Damage and speed', 'Life, mana and defences', 'Attributes', 'Damage and speed', 'Other']);
});
