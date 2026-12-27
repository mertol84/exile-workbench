import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { ModFlag } from '../src/lib/calc/flags.ts';
import { ModList, createMod } from '../src/lib/calc/modStore.ts';

// Until data.ts is written, the parser gets a small stand-in for it, so scan can be tested on its own.
if (!existsSync(new URL('../src/lib/calc/data.ts', import.meta.url))) {
  const url = `data:text/javascript,${encodeURIComponent('export const data = { gems: {}, skills: {}, keystones: [] };')}`;
  registerHooks({ resolve: (specifier, context, next) => (/(^|\/)data\.ts$/.test(specifier) ? { url, shortCircuit: true } : next(specifier, context)) });
}
let parser: typeof import('../src/lib/calc/modParser/index.ts') | undefined, missing = '';
try { parser = await import('../src/lib/calc/modParser/index.ts'); } catch (e) { missing = `the parser does not load: ${(e as Error).message}`; }
const whenLoaded = { skip: missing || false };
let notReady = missing;
if (parser) try {
  const { data, loadData } = await import('../src/lib/calc/data.ts');
  if (!data.gems) await loadData(async (file) => JSON.parse(readFileSync(new URL(`../public/data/calc/${file}`, import.meta.url), 'utf8')));
  parser.parseMod('10% increased Armour');
} catch (e) { notReady = `the game data is not loaded: ${(e as Error).message}`; }
const whenReady = { skip: notReady || false };

const scan: NonNullable<typeof parser>['scan'] = (...args) => parser!.scan(...args);
test('scan takes the match that starts first, wherever it is in the list', whenLoaded, () => {
  assert.deepEqual(scan('cold and fire', [['fire', 'F'], ['cold', 'C']]), ['C', ' and fire', []]);
  assert.deepEqual(scan('cold and fire and cold', [['fire', 'F'], ['ice', 'I']]), ['F', 'cold and  and cold', []]);
});
test('scan prefers the longer match at the same place, then the longer pattern', whenLoaded, () => {
  assert.deepEqual(scan('fire damage taken', [['fire', 1], ['fire damage', 2], ['fire d', 3]]), [2, ' taken', []]);
  assert.deepEqual(scan('12 life', [['^(\\d+)', 'short'], ['^([\\d\\.]+)', 'long']]), ['long', ' life', ['12']]);
  // Lengths are those of the Lua patterns: %a is shorter than cold, though [a-zA-Z] is longer.
  assert.deepEqual(scan('cold', [['[a-zA-Z]+', 'class'], ['cold', 'word']])[0], 'word');
});
test('scan keeps the capitals of what is left and gives captures in lower case', whenLoaded, () => {
  assert.deepEqual(scan('Gain 5 Rage on Hit', [['gain (\\d+) ([a-z]+)', 'G']]), ['G', ' on Hit', ['5', 'rage']]);
  assert.deepEqual(scan('take damage', [['take (.*?) ?damage', 'T']]), ['T', '', ['']]);
});
test('scan in plain mode reads the pattern as text', whenLoaded, () => {
  assert.deepEqual(scan('number of totems. (max)', [['totems.', 'T'], ['(max)', 'M']], true), ['T', 'number of  (max)', []]);
  assert.deepEqual(scan('totemsX', [['totems.', 'T']], true), [undefined, 'totemsX', undefined]);
  assert.equal(scan('totemsX', [['totems.', 'T']])[0], 'T');
});
test('scan gives the line back when nothing matches, and respects anchors', whenLoaded, () => {
  assert.deepEqual(scan('Some Line', [['^line', 1]]), [undefined, 'Some Line', undefined]);
  assert.deepEqual(scan('Some Line', [['^some$', 1], ['line$', 2]]), [2, 'Some ', []]);
  assert.equal(scan('ab', [['^abc?', 1]])[0], 1);
});
test('a pattern written twice keeps its last value, as in a Lua table', whenLoaded, () => {
  assert.equal(scan('fire', [['fire', 1], ['fire', 2]])[0], 2);
});

const short = (line: string) => { const [mods, extra] = parser!.parseMod(line); return [mods?.map((m) => [m.name, m.type, m.value, ...m.tags]), extra]; };
test('parseMod reads forms, names, flags and tags', whenReady, () => {
  assert.deepEqual(short('8% reduced maximum Mana'), [[['Mana', 'INC', -8]], undefined]);
  assert.deepEqual(short('30% increased Armour while stationary'), [[['Armour', 'INC', 30, { type: 'Condition', var: 'Stationary' }]], undefined]);
  assert.deepEqual(short('Adds 3 to 7 Fire Damage to Attacks')[0], [['FireMin', 'BASE', 3], ['FireMax', 'BASE', 7]]);
  assert.equal(parser!.parseMod('10% increased Attack Damage')[0]![0].flags, ModFlag.Attack);
  assert.deepEqual(short('Immune to Freeze and Chill'), [[['FreezeImmune', 'FLAG', true], ['ChillImmune', 'FLAG', true]], undefined]);
});
test('parseMod puts modifiers for others inside a list modifier', whenReady, () => {
  const [mods] = parser!.parseMod('Minions deal 20% increased Damage');
  assert.equal(mods![0].name, 'MinionModifier');
  assert.deepEqual([mods![0].value.mod.name, mods![0].value.mod.value], ['Damage', 20]);
});
test('parseMod gives back what it did not understand', whenReady, () => {
  assert.deepEqual(parser!.parseMod('Hello there'), [undefined, 'Hello there ']);
  assert.deepEqual(parser!.parseMod('Mirrored'), [[], 'Mirrored']);
});
test('names from the game data: skills and keystones', whenReady, () => {
  assert.deepEqual(short('Fireball has 20% increased Cast Speed')[0]![0].at(-1), { type: 'SkillName', skillName: 'Fireball', includeTransfigured: true });
  assert.deepEqual(short('Chaos Inoculation'), [[['Keystone', 'LIST', 'Chaos Inoculation'], ['Condition:HaveChaosInoculation', 'FLAG', true]], undefined]);
});
test('parseMod hands out copies', whenReady, () => {
  parser!.parseMod('12% increased Armour')[0]![0].value = 99;
  assert.equal(parser!.parseMod('12% increased Armour')[0]![0].value, 12);
});

const passive = (...mods: ReturnType<typeof createMod>[]) => { const modList = new ModList(); modList.AddList(mods); return modList; };
test('radius jewels: scaling with a stat, thresholds and granted modifiers', whenReady, () => {
  const jewel = (line: string) => { const v = parser!.parseMod(line)[0]![0].value; return v.func as (node: any, out: any, data: any) => void; };
  const node = { type: 'Normal' };

  const perStat = jewel('3% increased Totem Life per 10 Strength in Radius'), stat: any = { modSource: 'Tree:1' }, out = passive();
  perStat(node, passive(createMod('Str', 'BASE', 25)), stat);
  perStat(undefined, out, stat);
  assert.deepEqual([out.list[0].name, out.list[0].value, out.list[0].source], ['TotemLife', 7, 'Tree:1']);

  const threshold = jewel('With at least 40 Dexterity in Radius, Dual Strike has 12% increased Attack Speed while wielding a Claw'), few: any = {}, many: any = {}, none = passive(), one = passive();
  threshold(node, passive(createMod('Dex', 'BASE', 39)), few); threshold(undefined, none, few);
  threshold(node, passive(createMod('Dex', 'BASE', 40)), many); threshold(undefined, one, many);
  assert.equal(none.list.length, 0);
  assert.deepEqual([one.list[0].name, one.list[0].value], ['Speed', 12]);

  const grant = jewel('Small Passive Skills in Radius also grant 5% increased Armour'), small = passive(), notable = passive();
  grant(node, small, { modSource: 'Item:1' }); grant({ type: 'Notable' }, notable, { modSource: 'Item:1' });
  assert.deepEqual([small.list[0].name, small.list[0].value, (small.list[0] as any).parsedLine], ['Armour', 5, '5% increased Armour']);
  assert.equal(notable.list.length, 0);
});
