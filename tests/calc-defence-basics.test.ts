import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ModDB } from '../src/lib/calc/modStore.ts';
import { SkillType } from '../src/lib/calc/generated.ts';

// basics.ts needs common.ts and data.ts, which are carried over separately. Only their absence skips these tests: any other error fails.
let b: any, data: any;
try {
  let loadData: any;
  ({ data, loadData } = await import('../src/lib/calc/data.ts' as string));
  if (!data.misc) await loadData(async (file: string) => JSON.parse(readFileSync(new URL(`../public/data/calc/${file}`, import.meta.url), 'utf8')));
  b = await import('../src/lib/calc/calcDefence/basics.ts' as string);
} catch (e: any) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
const skip = !b ? 'data.ts or common.ts is not there yet' : !data?.misc?.ArmourRatio ? 'data.misc is not loaded' : false;

const actorOf = (output: Record<string, any> = {}, breakdown?: Record<string, any>) => {
  const modDB = new ModDB(), actor: any = { modDB, output, breakdown };
  modDB.actor = actor;
  return { modDB, actor, output };
};
/** What calcs.defence leaves behind for a character with only Life. */
const plainPools = (life: number) => {
  const output: Record<string, any> = { Life: life, LifeRecoverable: life, ManaUnreserved: 0, EnergyShieldRecoveryCap: 0, preventedLifeLoss: 0, preventedLifeLossTotal: 0, preventedLifeLossBelowHalf: 0, sharedMindOverMatter: 0, VaalArcticArmourLife: 0, VaalArcticArmourMitigation: 0 };
  for (const type of ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos']) { output[`${type}MindOverMatter`] = 0; output[`${type}EnergyShieldBypass`] = 0; }
  return output;
};

test('hit chances', { skip }, () => {
  assert.equal(b.hitChance(1000, 1000), 96); // 1250 / 1300
  assert.equal(b.hitChance(0, 100), 100);
  assert.equal(b.hitChance(0, 100, true), 125);
  assert.equal(b.hitChance(100000, 100), 5);
  assert.equal(b.hitChance(100, -1), 5);
  assert.equal(b.monsterHitChance(1000, 500), 68); // 1 - 950 / 3000
  assert.equal(b.monsterHitChance(0, 500), 100);
  assert.equal(b.monsterHitChance(1000, -1), 5);
});
test('deflect chance', { skip }, () => {
  assert.equal(b.deflectChance(0.5, 1000), 0);
  assert.equal(b.deflectChance(1000, 1000), 16); // 100 - (1000 / 1120 * 150 - 50)
  assert.equal(b.deflectChance(10000, 1000), 82);
  assert.equal(b.deflectChance(1000000, 1000), 95);
});
test('damage reduction from armour', { skip }, () => {
  assert.equal(b.armourReductionF(0, 0), 0);
  assert.equal(b.armourReductionF(1000, 100), 50); // 1000 / (1000 + 10 * 100)
  assert.equal(b.armourReductionF(-1000, 100), -50);
  assert.equal(b.armourReduction(500, 1000), 5);
  assert.equal(b.armourReduction(-500, 1000), -5);
});
test('numbers are written as string.format writes them', { skip }, () => {
  assert.equal(b.s_format('%d%% x %.2f = %g', 12.9, 1.125, 1234567), '12% x 1.12 = 1.23457e+06');
  assert.equal(b.s_format('%g %g %.1f', 0.5, 100, 2.25), '0.5 100 2.2');
  assert.equal(b.tostring(1 + 0.1 + 0.2), '1.3');
});

test('Life, Mana and Spirit with a breakdown', { skip }, () => {
  const breakdown: any = { Life: { slots: [] }, Mana: { slots: [] }, Spirit: { slots: [] } };
  const { modDB, actor, output } = actorOf({}, breakdown);
  modDB.NewMod('Life', 'BASE', 100, 'a'); modDB.NewMod('Life', 'INC', 25, 'a'); modDB.NewMod('Life', 'MORE', 20, 'a');
  modDB.NewMod('ExtraLife', 'BASE', 20, 'a'); modDB.NewMod('LifeTotal', 'BASE', 10, 'a'); modDB.NewMod('LifeConvertToEnergyShield', 'BASE', 50, 'a');
  b.doActorLifeManaSpirit(actor);
  assert.equal(output.Life, 115); // (100 * 0.5 + 20) * 1.25 * 1.2 + 10
  assert.equal(output.Mana, 1); assert.equal(output.Spirit, 0);
  assert.equal(output.LowLifePercentage, 35); assert.equal(output.FullLifePercentage, 100);
  assert.equal(output.LowestOfMaximumLifeAndMaximumMana, 1);
  assert.deepEqual([...breakdown.Life], ['100 ^8(base)', 'x 0.50 ^8(converted from)', '+ 20 ^8(converted to)', '= 70', 'x 1.25 ^8(increased/reduced)', 'x 1.20 ^8(more/less)', '+ 10 ^8(total)', '= 115']);
  assert.deepEqual(breakdown.Life.slots, []);
});
test('an override wins, and Chaos Inoculation leaves 1 Life', { skip }, () => {
  const { modDB, actor, output } = actorOf();
  modDB.NewMod('Life', 'BASE', 500, 'a'); modDB.NewMod('Life', 'OVERRIDE', 7, 'a'); modDB.NewMod('Mana', 'OVERRIDE', 0, 'a');
  b.doActorLifeManaSpirit(actor);
  assert.equal(output.Life, 7); assert.equal(output.Mana, 0); assert.equal(output.ManaHasOverride, true); assert.equal(output.SpiritHasOverride, false);
  modDB.NewMod('ChaosInoculation', 'FLAG', true, 'a');
  b.doActorLifeManaSpirit(actor);
  assert.equal(output.LifeBeforeChaosInoculation, 500); assert.equal(output.Life, 1); assert.equal(modDB.conditions.FullLife, true);
});

test('Spirit reservation with efficiency', { skip }, () => {
  const { modDB, actor, output } = actorOf({ Life: 1000, Mana: 200, Spirit: 100 }, {});
  modDB.NewMod('SpiritReservationEfficiency', 'INC', 10, 'a');
  actor.activeSkillList = [{ actor, skillTypes: { [SkillType.HasReservation]: true }, skillCfg: { skillName: 'Aura' }, skillModList: modDB, skillData: {}, activeEffect: { grantedEffect: { name: 'Aura' }, grantedEffectLevel: { spiritReservationFlat: 30, manaReservationPercent: 70 }, srcInstance: {} } }];
  b.doActorLifeManaSpiritReservation(actor);
  assert.equal(output.SpiritReserved, 27); // 30 / 1.1
  assert.equal(output.SpiritUnreserved, 73); assert.equal(output.ManaReserved, 140); assert.equal(output.LifeReserved, 0);
  assert.equal(modDB.conditions.LowMana, true); assert.equal(modDB.conditions.LowLife, undefined);
  assert.equal(actor.breakdown.SpiritReserved.reservations[0].efficiency, 'x 0.9091');
});

test('a hit drains Energy Shield, then Mana and Life', { skip }, () => {
  const output = plainPools(100), { actor } = actorOf(output);
  Object.assign(output, { EnergyShieldRecoveryCap: 50, ManaUnreserved: 100, sharedMindOverMatter: 50 });
  const left = b.reducePoolsByDamage(undefined, { Physical: 90 }, actor);
  assert.equal(left.EnergyShield, 0); assert.equal(left.Mana, 80); assert.equal(left.Life, 80);
  assert.deepEqual(left.resourcesLostToTypeDamage.Physical, { energyShield: 50, mana: 20, life: 20 });
  // Chaos takes Energy Shield twice.
  assert.equal(b.reducePoolsByDamage(undefined, { Chaos: 20 }, actor).EnergyShield, 10);
});
test('hits to die', { skip }, () => {
  const { actor, output } = actorOf(plainPools(1000)), hit = (Physical: number) => ({ Physical, Lightning: 0, Cold: 0, Fire: 0, Chaos: 0 });
  assert.equal(b.numberOfHitsToDie(output, actor, hit(0)), Infinity);
  assert.equal(b.numberOfHitsToDie(output, actor, hit(100)), 10);
  assert.equal(b.numberOfHitsToDie(output, actor, hit(400)), 2.5);
  assert.equal(b.numberOfHitsToDie(output, actor, hit(3)).toFixed(6), (1000 / 3).toFixed(6));
});
