import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createHash } from 'node:crypto';
import { SkillType } from '../src/lib/calc/generated.ts';
import * as c from '../src/lib/calc/common.ts';

// calcTools reads a few tables from data.ts; small ones stand in for them, so this file tests only its own part.
const stub = `export const data = {
  gameConstants: { SkillDamageBaseEffectiveness: 10 },
  gemForBaseName: { arc: 'g1', 'vaal arc': 'g2', spark: 'g3' },
  gems: { g1: { gameId: 'Arc' }, g2: { gameId: 'VaalArc', vaalGem: true }, g3: { gameId: 'Spark' } },
  gemVaalGemIdForBaseGemId: { g2: 'g1' },
};`;
registerHooks({
  resolve: (specifier, context, next) => (specifier === './data.ts' && context.parentURL?.endsWith('/calcTools.ts') ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true } : next(specifier, context)),
});
const { calcLib } = await import('../src/lib/calc/calcTools.ts');

test('rounding keeps the direction Path of Building uses for each kind', () => {
  assert.equal(c.round(2.5), 3);
  assert.equal(c.round(-2.5), -2);
  assert.equal(c.round(1.25, 1), 1.3);
  assert.equal(c.roundSymmetric(-2.5), -3);
  assert.equal(c.roundSymmetric(-1.25, 1), -1.3);
  assert.equal(c.floor(0.29 * 100), 28);
  assert.equal(c.floor(0.29 * 100, 0), 29); // 0 decimals still gets the tolerance: 0 is true in Lua
  assert.equal(c.floor(-1.21, 1), -1.3);
  assert.equal(c.floorSymmetric(-1.29, 1), -1.2);
  assert.equal(c.ceilSymmetric(-1.21, 1), -1.3);
  assert.equal(c.alwaysPositiveRound(-2.6), -2);
  assert.equal(c.floor_b(17, 5), 15);
  assert.equal(c.ceil_b(17, 5), 20);
});

test('copyTable copies deep, or one level with noRecurse', () => {
  const src = { a: { b: [1, { c: 2n }] }, d: 0, m: new Map([['x', [1]]]) };
  const deep = c.copyTable(src);
  assert.deepEqual(deep, src);
  assert.notEqual(deep.a.b[1], src.a.b[1]);
  assert.notEqual(deep.m.get('x'), src.m.get('x'));
  const shallow = c.copyTable(src, true);
  assert.notEqual(shallow, src);
  assert.equal(shallow.a, src.a);
});

test('copyTableSafe follows loops and can keep classes', () => {
  class Node { name = 'n'; self?: Node; }
  const node = new Node();
  node.self = node;
  const kept = c.copyTableSafe(node, false, true);
  assert.notEqual(kept, node);
  assert.equal(kept.self, kept);
  assert.ok(kept instanceof Node);
  assert.ok(!(c.copyTableSafe(node) instanceof Node));
  assert.equal(c.copyTableSafe(node, true, true).self, node);
});

test('looking for a value, wiping and comparing tables', () => {
  assert.equal(c.isValueInArray(['a', 'b'], 'a'), 0);
  assert.equal(c.isValueInArray(['a', 'b'], 'z'), undefined);
  assert.equal(c.isValueInTable({ x: 1, y: 2 }, 2), 'y');
  const list = [1, 2];
  assert.equal(c.wipeTable(list), list);
  assert.equal(list.length, 0);
  assert.deepEqual(c.wipeTable(), {});
  assert.ok(c.tableDeepEquals({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }));
  assert.ok(!c.tableDeepEquals([1, 2], [1, 2, 3]));
  assert.ok(c.tableDeepEquals({ a: 1 }, { a: 1, b: 2 })); // only the first table's keys count
  assert.ok(!c.tableDeepEquals({ a: 1, b: 2 }, { a: 1 }));
});

test('text helpers', () => {
  assert.equal(c.tostring(0.1 + 0.2), '0.3');
  assert.equal(c.tostring(100), '100');
  assert.equal(c.tostring(1e14), '1e+14');
  assert.equal(c.tostring(0.00001), '1e-05');
  assert.equal(c.tonumber('x'), undefined);
  assert.equal(c.tonumber('ff', 16), 255);
  assert.equal(c.sanitiseText('Mjölner – <b>10</b>• x'), 'Mjolner - 10x');
  assert.equal(c.sanitiseText('é'), '??'); // one for each byte
  assert.equal(c.formatNumSep('1234567.89'), '1,234,567.89');
  assert.equal(c.formatNumSep('-123456'), '-123,456');
  assert.equal(c.formatNumSep('^xFFC470123456'), '^xFFC470123,456');
  assert.equal(c.formatPercent(0.1234, 1), '12.3%');
  assert.equal(c.formatSec(1.25, 1), '1.3s');
  assert.deepEqual(c.split(':a::b'), ['', 'a', 'b']);
  assert.equal(c.urlEncode('a b/é'), 'a%20b%2F%C3%A9');
  assert.equal(c.urlDecode('a%20b%2F%C3%A9'), 'a b/é');
  assert.equal(c.escapeGGGString('[Critical|Critical Hit] [Armour]'), 'Critical Hit Armour');
  assert.equal(c.weaponSetSlotName('Weapon 1 Swap Jewel Socket 1', 3), 'Weapon 1 Set 3 Jewel Socket 1');
  assert.ok(c.matchOrPattern('cold damage', '(fire|cold) d%a+'));
  assert.ok(!c.matchOrPattern('chaos damage', '(fire|cold) d%a+'));
  assert.deepEqual(['a10', 'A2', 'a1'].sort((a, b) => (c.naturalSortCompare(a, b) ? -1 : 1)), ['A2', 'a1', 'a10']); // the text before a number is settled, case and all, before the number
  assert.equal(c.colorCodes.LIFE, '^xE05030');
});

test('hashes', () => {
  for (const s of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'é'.repeat(200)]) assert.equal(c.getHashFromString(s), createHash('sha1').update(s).digest('hex'));
  // MurmurHash2 as published, with 32-bit multiplication
  const murmur = (key: Buffer, seed: number) => {
    const m = 0x5BD1E995;
    let h = seed ^ key.length, i = 0;
    for (; key.length - i >= 4; i += 4) { let k = Math.imul(key.readUInt32LE(i), m); k = Math.imul(k ^ (k >>> 24), m); h = Math.imul(h, m) ^ k; }
    if (i < key.length) { for (let j = key.length - 1; j >= i; j--) h ^= key[j] << (8 * (j - i)); h = Math.imul(h, m); }
    h = Math.imul(h ^ (h >>> 13), m);
    return (h ^ (h >>> 15)) >>> 0;
  };
  for (const s of ['', 'a', 'abcd', 'base_maximum_life', 'number_of_chains']) assert.equal(c.murmurHash2(s, 0xC58F1A7B), murmur(Buffer.from(s), 0xC58F1A7B));
});

test('cacheSkillUUID counts gems and groups from 1', () => {
  const gem = {}, group = { slot: 'Body Armour', gemList: [{}, gem] };
  const skill = { activeEffect: { grantedEffect: { name: 'Ice Nova' }, srcInstance: gem }, socketGroup: group };
  assert.equal(c.cacheSkillUUID(skill, { build: { skillsTab: { socketGroupList: [{}, group] } }, weaponSet: 1 }), 'IceNova_BODYARMOUR_2_2_WS1');
});

test('doesTypeExpressionMatch reads AND, OR and NOT after what they apply to', () => {
  const { Attack, Spell, Minion, AND, OR, NOT } = SkillType;
  const match = calcLib.doesTypeExpressionMatch, attack = { [Attack]: true }, both = { [Attack]: true, [Spell]: true };
  assert.equal(match([Attack, Spell, AND], attack), false);
  assert.equal(match([Attack, Spell, AND], both), true);
  assert.equal(match([Attack, Spell, OR], attack), true);
  assert.equal(match([Attack, Spell, NOT, AND], attack), true);
  assert.equal(match([Attack, Spell, NOT, AND], both), false);
  assert.equal(match([Spell, Attack], attack), true); // what is left over counts as any of them
  assert.equal(match([Spell], attack), false);
  assert.equal(match([Minion], attack, { [Minion]: true }), true);
  assert.equal(match([], attack), false);
});

test('a support fits by required and excluded types', () => {
  const { Attack, Spell } = SkillType;
  const skill: any = { activeEffect: { grantedEffect: { modSource: 'Skill:x' }, gemData: {} }, skillTypes: { [Attack]: true } };
  const support = (requireSkillTypes: number[], excludeSkillTypes: number[] = []) => calcLib.canGrantedEffectSupportActiveSkill({ requireSkillTypes, excludeSkillTypes }, skill);
  assert.equal(support([]), true);
  assert.equal(support([Attack]), true);
  assert.equal(support([Spell]), false);
  assert.equal(support([Attack], [Attack]), false);
});

test('gem levels, requirements and names', () => {
  const list = { gemData: { grantedEffect: { levels: [{}, {}, {}] } }, level: 9 };
  calcLib.validateGemLevel(list);
  assert.equal(list.level, 3);
  const sparse = { gemData: { grantedEffect: { levels: { 20: {} } } }, level: 1 };
  calcLib.validateGemLevel(sparse);
  assert.equal(sparse.level, 20);
  assert.equal(calcLib.getGemStatRequirement(1, 100), 0);
  assert.equal(calcLib.getGemStatRequirement(20, 100), 38);
  assert.equal(calcLib.isGemIdSame('Arc', 'Vaal Arc', true), true);
  assert.equal(calcLib.isGemIdSame('Arc', 'Vaal Arc'), false);
  assert.equal(calcLib.isGemIdSame('Nothing', 'Nothing'), false);
  assert.equal(calcLib.gemIsType({ name: 'Arc', tags: { lightning: true } }, 'elemental'), true);
});

test('buildSkillInstanceStats handles all three kinds of level values', () => {
  // A level holds its values under 1, 2, 3 beside its named fields
  const effect = { id: 'EnfeeblePlayer', qualityStats: [['q', -0.25]], levels: { 1: { 3: 10, levelRequirement: 0 }, 2: { 3: 20, levelRequirement: 10 } } };
  const level = (actorLevel: number) => ({ 1: 7, 2: 0.5, 3: 10, statInterpolation: [1, 3, 2], actorLevel });
  const set = { stats: ['fixed', 'effective', 'linear', 'flag', 'base_skill_buff_damage_+%_final_to_apply'], levels: { 1: level(1), 2: level(3) }, incrementalEffectiveness: 0.5, constantStats: [['fixed', 1]] };
  assert.deepEqual(calcLib.buildSkillInstanceStats({ level: 1, quality: 10, actorLevel: 5, useDefaultCurseStats: true }, effect, set), {
    q: -2, fixed: 8, effective: 15, linear: 15, flag: 1, 'base_skill_buff_damage_+%_final_to_apply': -20,
  });
});
