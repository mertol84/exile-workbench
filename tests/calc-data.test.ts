import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { data, loadData, missingSkillFuncs } from '../src/lib/calc/data.ts';
import { ModFlag } from '../src/lib/calc/flags.ts';
import { SkillType } from '../src/lib/calc/generated.ts';
import { skillFuncs } from '../src/lib/calc/skillFuncs.ts';

await loadData(async (file) => JSON.parse(await readFile(new URL(`../public/data/calc/${file}`, import.meta.url), 'utf8')));

test('constants and level tables', () => {
  assert.equal(data.characterConstants.life_per_level, 12);
  assert.equal(data.monsterLifeTable[1], 15);
  assert.equal(data.monsterArmourTable[4], 10);
  assert.equal(data.misc.ServerTickRate, 1 / 0.033);
  assert.equal(data.misc.MaxAccuracyRangePenalty, -data.characterConstants['accuracy_rating_+%_final_at_max_distance_scaled']);
  assert.equal(data.monsterExperienceLevelMap[70], 70);
  assert.equal(data.costs.Mana, data.costs[0]);
  assert.equal(data.jewelRadius[0].label, 'Small');
  assert.equal(data.resolveTimeLostRadiusIndex(2, 45), 14);
});

test('a gem is linked to its granted effect', () => {
  const id = data.gemForBaseName.fireball, gem = data.gems[id], fireball = data.skills.FireballPlayer;
  assert.equal(gem.grantedEffect, fireball);
  assert.equal(data.gemForSkill.get(fireball), id);
  assert.equal(fireball.modSource, 'Skill:FireballPlayer');
  assert.equal(fireball.levels[20].cost.Mana, 104);
  assert.ok(fireball.skillTypes[SkillType.Spell]);
  assert.deepEqual([...fireball.statSets[0].levels[20]], [266, 399]);
  assert.deepEqual(fireball.statSets[0].levels[20].statInterpolation, [1, 1]);
});

test('stat maps fall back to the shared one with the skill as source, and keep the shared one clean', () => {
  const map = data.skills.FireballPlayer.statSets[0].statMap.base_skill_effect_duration;
  assert.equal(map.div, 1000);
  assert.deepEqual(map[0], { name: 'SkillData', type: 'LIST', value: { key: 'duration' }, flags: 0n, keywordFlags: 0n, source: 'Skill:FireballPlayer', tags: [] });
  assert.equal(data.skillStatMap.base_skill_effect_duration[0].source, undefined);
  assert.equal(data.skills.FireballPlayer.statSets[0].statMap.no_such_stat, undefined);
  const flags = Object.values<any>(data.skillStatMap).flat().map((m) => m.flags);
  assert.ok(flags.some((f) => f === ModFlag.Attack));
});

test('bases, affixes and uniques', () => {
  const sword = data.getItemBase('Shortsword');
  assert.deepEqual(sword.weapon, { PhysicalMin: 6, PhysicalMax: 9, CritChanceBase: 5, AttackRateBase: 1.55, Range: 13 });
  assert.deepEqual(sword.implicitLines, ['Grants Skill: Parry']);
  assert.ok(Object.values<any>(data.itemBases).some((b) => b.armour));
  assert.equal(data.itemMods.Item.Strength1[0], '+(5-8) to Strength');
  assert.equal(data.itemMods.Item.Strength1.affix, 'of the Brute');
  assert.ok(data.uniques.ring[0].startsWith('Andvarius\n'));
  assert.ok(data.uniques.generated.some((u: string) => u.startsWith('Megalomaniac\n')));
});

test('functions in the data are resolved, or reported when missing', () => {
  for (const id of ['SnipePlayer', 'CyclonePlayer', 'ArcticCyclonePlayer']) {
    const key = `${id}/preDamageFunc`;
    if (missingSkillFuncs.includes(key)) assert.equal(data.skills[id].preDamageFunc, undefined);
    else assert.equal(data.skills[id].preDamageFunc, skillFuncs[key]);
  }
  assert.ok(!JSON.stringify(data.skills.SnipePlayer, (_, v) => (typeof v === 'bigint' ? String(v) : v)).includes('$fn'));
});
