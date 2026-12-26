import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { change, choices, effectsOf, fits, gemArt, matches, readLine, refusal, sheet, weaponOf, type Row } from '../src/lib/socket.ts';
import { tidy, type SkillFile } from '../src/lib/skillInfo.ts';
import type { Gem } from '../src/lib/supports.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
const gems: Gem[] = load('gems.json'), open = (f: string): SkillFile => tidy(load(`skills/${f}.json`)), support = (n: string) => gems.find((g) => g.t === 'support' && g.n === n)!;
const value = (rows: Row[], key: string) => rows.find((r) => r.key === key)?.v;

test('support rules are read with the operator last', () => {
  const types = new Set(['Spell', 'Hit']);
  assert.deepEqual([matches(['Hit', 'Spell', 'AND'], types), matches(['Attack', 'Spell', 'AND'], types), matches(['Attack', 'Hit'], types), matches(['Attack', 'NOT'], types), matches(undefined, types)], [true, false, true, true, false]);
  const arc = open('arc').parts;
  assert.deepEqual([fits(support('Controlled Destruction'), arc[0].types), fits(support('Brutality I'), ['Buff'])], [true, false]);
  assert.deepEqual([refusal(support('Brutality I'), arc, [support('Brutality II')]), refusal(support('Controlled Destruction'), arc, [support('Controlled Destruction')]), refusal(support('Controlled Destruction'), arc, [])],
    ['Another rank of Brutality is in a socket', 'Already in a socket', '']);
});

test('lines become effects, and the rest is kept apart', () => {
  const pick = (l: string, worn = false) => { const e = readLine(l, worn); return e && [e.stat, e.v, e.kind, e.needs.join(), e.types.join(), e.when ?? '']; };
  assert.deepEqual(pick('Supported Spells deal 30% more Hit Damage'), ['damage', 30, 'more', 'Spell', '', '']);
  assert.deepEqual(pick('Supported Skills deal 50% less Elemental Damage'), ['damage', -50, 'more', '', 'fire,cold,lightning', '']);
  assert.deepEqual(pick('Supported Skills deal 40% more Damage with Hits against Enemies that are on Low Life'), ['damage', 40, 'more', '', '', 'against Enemies that are on Low Life']);
  assert.equal(pick('Supported Skills deal 5% more Damage per Combo expended'), null);
  assert.deepEqual(pick('Supported Skills have 20% less Skill Speed'), ['speed', -20, 'more', '', '', '']);
  assert.deepEqual(pick('+1 to Level of Supported Lightning Skills'), ['level', 1, 'add', 'Lightning', '', '']);
  assert.deepEqual(pick('12% increased Elemental Damage with Attacks', true), ['damage', 12, 'inc', 'Attack', 'fire,cold,lightning', '']);
  assert.deepEqual(pick('15% increased Damage with Bows', true), ['damage', 15, 'inc', 'Attack,With Bow', '', '']);
  assert.deepEqual([pick('10% increased Attack Damage while moving', true), pick('+30 to maximum Life', true)], [null, null]);
  const { effects, unread } = effectsOf(support('Controlled Destruction').s!);
  assert.deepEqual([effects.map((e) => e.stat).sort(), unread], [['damage', 'noCrit'], []]);
});

test('a spell with a support in its socket', () => {
  const [arc] = open('arc').parts, cd = support('Controlled Destruction');
  const before = sheet({ part: arc, set: 0, level: 20, effects: [] }), after = sheet({ part: arc, set: 0, level: 20, effects: effectsOf(cd.s!).effects, costs: [cd.cm ?? 100] });
  assert.deepEqual([value(before, 'hit-lightning'), value(before, 'crit'), value(before, 'time'), value(before, 'cost')], [308, 9, 1.1, 81]);
  assert.deepEqual([value(after, 'hit-lightning'), value(after, 'crit'), value(after, 'bonus')], [400.4, 0, undefined]);
  assert.deepEqual(change(before.find((r) => r.key === 'dps'), after.find((r) => r.key === 'dps')!), { text: '+19%', good: 1 });
  // Increases add up with each other, and a cost multiplier raises the cost.
  const worn = ['20% increased Spell Damage', '30% increased Lightning Damage', '25% increased Cast Speed', '+2 to Level of all Spell Skills'].map((l) => readLine(l, true)!);
  const mine = sheet({ part: arc, set: 0, level: 18, effects: worn, costs: [120] });
  assert.deepEqual([value(mine, 'level'), value(mine, 'hit-lightning'), value(mine, 'time'), value(mine, 'cost')].map((n) => Math.round(n! * 100) / 100), [20, 462, 0.88, 97]);
});

test('an attack uses the weapon, and converts before it scales', () => {
  const file = open('lightning-arrow'), [arrow] = file.parts, level = arrow.levels[20];
  const weapon = { cls: 'Bow', dmg: { physical: [50, 100] as [number, number] }, aps: 1.2, crit: 5, critBonus: 0 }, share = level.dm![0] / 100;
  const rows = sheet({ part: arrow, set: 0, level: 20, weapon, effects: [readLine('100% increased Physical Damage', true)!, readLine('Adds 10 to 20 Cold Damage to Attacks', true)!] });
  // 80% of the physical damage becomes lightning, and only what stays physical is doubled.
  assert.deepEqual([value(rows, 'hit-physical'), value(rows, 'hit-lightning'), value(rows, 'hit-cold'), value(rows, 'rate')].map((n) => Math.round(n! * 100) / 100), [75 * share * 0.2 * 2, 75 * share * 0.8, 15 * share, 1.2]);
  const bare = sheet({ part: arrow, set: 0, level: 20, effects: [] });
  assert.deepEqual([bare.find((r) => r.key === 'hit')?.text, value(bare, 'dps')], [`${level.dm![0]}% of weapon damage`, undefined]);
  assert.ok(choices(file.parts).every((c) => c.deals));
});

test('pictures and weapons', () => {
  assert.equal(gemArt({ i: 'SkillIcons/4k/SorceressArc' }), 'https://repoe-fork.github.io/poe2/Art/2DArt/SkillIcons/4k/SorceressArc.webp');
  assert.equal(gemArt({}), undefined);
  const card = { cls: 'Bow', glyph: 'bow' as const, requires: '', runes: [], implicits: [], mods: [], marks: [], props: [{ label: 'Physical Damage', value: '12-30', changed: false }, { label: 'Critical Hit Chance', value: '5.00%', changed: false }, { label: 'Attacks per Second', value: '1.20', changed: false }] };
  assert.deepEqual(weaponOf(card, ['+15% to Critical Damage Bonus']), { cls: 'Bow', dmg: { physical: [12, 30] }, aps: 1.2, crit: 5, critBonus: 15 });
  assert.equal(weaponOf({ ...card, props: [] }, []), undefined);
  assert.ok(gems.filter((g) => g.i).length > 1200 && gems.filter((g) => g.t === 'support' && g.s?.length).length > 600);
});
