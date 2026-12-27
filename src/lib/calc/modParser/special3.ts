// Path of Building (PoE2), src/Modules/ModParser.lua lines 5200-6618 at commit cce19dded62c: the last third of specialModList,
// which ends the table, and what follows it. A capture stored as a number goes through tonumber even where Lua left it as text.
// Copyright (c) 2016 David Gowor, MIT licence; the full notice is in public/data/calc/LICENSE-PathOfBuilding.md.
import { data } from '../data.ts';
import { KeywordFlag, ModFlag } from '../flags.ts';
import { SkillType } from '../generated.ts';
import { createMod } from '../modStore.ts';
import type { Mod, ModType, Tag } from '../modStore.ts';
import { conquerorList, firstToUpper, flag as makeFlag, gemIdLookup, getConditionVar, tonumber as toNumber } from './lists.ts';
import { parseMod } from './index.ts';

type ModArg = string | bigint | Tag | undefined;
/** Lua's `mod` here is modLib.createMod itself, so a nil source keeps its place as undefined. Tags after a nil are never seen by ipairs, so they are dropped. */
const mod = (name: string, type: ModType | 'Flag', value: any, ...rest: ModArg[]): Mod => {
  const made = createMod(name, type as ModType, value, ...(rest as (string | bigint | Tag)[]));
  const hole = (made.tags as (Tag | undefined)[]).indexOf(undefined);
  if (hole >= 0) made.tags.length = hole;
  return made;
};
const flag = makeFlag as (name: string, ...rest: ModArg[]) => Mod;
const upper = (s: string) => s.toUpperCase();
/** The one in lists.ts, typed loosely: a capture can be missing. */
const tonumber = toNumber as (v: any) => any;

export const specialModList3: [string, any][] = [
  ['leech from critical hits is instant', [ // Atziri's Acuity
    mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
    mod('InstantManaLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
    mod('InstantEnergyShieldLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
  ]],
  ['gain life and mana from leech instantly on critical hit', [
    mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
    mod('InstantManaLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
    mod('InstantEnergyShieldLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
  ]],
  ['leech applies instantly during f?l?a?s?k? ?effect', [
    mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: 'UsingFlask' }),
    mod('InstantManaLeech', 'BASE', 100, { type: 'Condition', var: 'UsingFlask' }),
    mod('InstantEnergyShieldLeech', 'BASE', 100, { type: 'Condition', var: 'UsingFlask' }),
  ]],
  ['gain life and mana from leech instantly during f?l?a?s?k? ?effect', [
    mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: 'UsingFlask' }),
    mod('InstantManaLeech', 'BASE', 100, { type: 'Condition', var: 'UsingFlask' }),
  ]],
  ['life and mana leech are instant during f?l?a?s?k? ?effect', [
    mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: 'UsingFlask' }),
    mod('InstantManaLeech', 'BASE', 100, { type: 'Condition', var: 'UsingFlask' }),
  ]],
  ['life and mana leech from critical hits are instant', [
    mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
    mod('InstantManaLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
  ]],
  ['with 5 corrupted items equipped: life leech recovers based on your chaos damage instead', [
    flag('LifeLeechBasedOnChaosDamage', { type: 'MultiplierThreshold', var: 'CorruptedItem', threshold: 5 }),
    flag('Condition:NoLifeLeechFromPhysicalDamage', { type: 'MultiplierThreshold', var: 'CorruptedItem', threshold: 5 }),
  ]],
  ['you have vaal pact if you\'ve dealt a critical hit recently', [mod('Keystone', 'LIST', 'Vaal Pact', { type: 'Condition', var: 'CritRecently' })]],
  ['you have vaal pact while at maximum endurance charges', [mod('Keystone', 'LIST', 'Vaal Pact', { type: 'StatThreshold', stat: 'EnduranceCharges', thresholdStat: 'EnduranceChargesMax' })]],
  ['you have vaal pact while focus?sed', [mod('Keystone', 'LIST', 'Vaal Pact', { type: 'Condition', var: 'Focused' })]],
  ['gain (\\d+) energy shield for each enemy you hit which is affected by a spider\'s web', (num: any) => ([mod('EnergyShieldOnHit', 'BASE', num, undefined, ModFlag.Hit, { type: 'MultiplierThreshold', actor: 'enemy', var: 'Spider\'s WebStack', threshold: 1 })])],
  ['(\\d+)% chance to gain (\\d+) life on hit with attacks', (chance: any, _: any, amount: any) => ([
    mod('LifeOnHit', 'BASE', amount * chance / 100, undefined, ModFlag.Attack | ModFlag.Hit, { type: 'Condition', var: 'AverageResourceGain' }),
    mod('LifeOnHit', 'BASE', tonumber(amount), undefined, ModFlag.Attack | ModFlag.Hit, { type: 'Condition', var: 'MaxResourceGain' }),
  ])],
  ['(\\d+) life gained for each cursed enemy hit by your attacks', (num: any) => ([mod('LifeOnHit', 'BASE', num, undefined, ModFlag.Attack | ModFlag.Hit, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })])],
  ['gain (\\d+) life per cursed enemy hit with attacks', (num: any) => ([mod('LifeOnHit', 'BASE', num, undefined, ModFlag.Attack | ModFlag.Hit, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })])],
  ['(\\d+) mana gained for each cursed enemy hit by your attacks', (num: any) => ([mod('ManaOnHit', 'BASE', num, undefined, ModFlag.Attack | ModFlag.Hit, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })])],
  ['gain (\\d+) mana per cursed enemy hit with attacks', (num: any) => ([mod('ManaOnHit', 'BASE', num, undefined, ModFlag.Attack | ModFlag.Hit, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })])],
  ['gain (\\d+) life on dealing an opening blow', (num: any) => ([mod('LifeOnHit', 'BASE', num, undefined, ModFlag.Hit, { type: 'Condition', var: 'OpeningBlow' })])],
  ['gain (\\d+) life per blinded enemy hit with this weapon', (num: any) => ([mod('LifeOnHit', 'BASE', num, undefined, ModFlag.Hit, { type: 'ActorCondition', actor: 'enemy', var: 'Blinded' }, { type: 'Condition', var: '{Hand}Attack' })])],
  ['recover (\\d+)% of ?m?a?x?i?m?u?m? life on kill', (num: any) => ([mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num })])],
  ['recover (\\d+)% of life on kill for each different type of mastery you have allocated', (num: any) => ([mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'Multiplier', var: 'AllocatedMasteryType' })])],
  ['recover (\\d+)% of life on killing a poisoned enemy', (num: any) => ([mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'MultiplierThreshold', actor: 'enemy', var: 'PoisonStack', threshold: 1 })])],
  ['recover (\\d+)% of life on killing a chilled enemy', (num: any) => ([mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' })])],
  ['recover (\\d+)% of life when you kill a cursed enemy', (num: any) => ([mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })])],
  ['recover (\\d+)% of life per withered debuff on each enemy you kill', (num: any) => ([mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'Multiplier', var: 'WitheredStack', actor: 'enemy', limit: 15 })])],
  ['minions recover (\\d+)% of life on killing a poisoned enemy', (num: any) => ([mod('MinionModifier', 'LIST', { mod: mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'MultiplierThreshold', actor: 'enemy', var: 'PoisonStack', threshold: 1 }) })])],
  ['recover (\\d+)% of mana when you kill a cursed enemy', (num: any) => ([mod('ManaOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num }, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })])],
  ['recover (\\d+)% of energy shield when you kill a cursed enemy', (num: any) => ([mod('EnergyShieldOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num }, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })])],
  ['recover (\\d+)% of life on kill if you\'ve spent life recently', (num: any) => ([mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'MultiplierThreshold', var: 'LifeSpentRecently', threshold: 1 })])],
  ['recover (\\d+)% of ?m?a?x?i?m?u?m? life on kill if you[\' ]h?a?ve used a life flask in the past \\d+ seconds?', (num: any) => ([mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'Condition', var: 'UsingLifeFlask' })])],
  ['(\\d+)% chance to recover all life when you kill an enemy', (chance: any) => ([
    mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: chance }, { type: 'Condition', var: 'AverageResourceGain' }),
    mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: 100 }, { type: 'Condition', var: 'MaxResourceGain' }),
  ])],
  ['lose (\\d+)% of ?m?a?x?i?m?u?m? life on kill', (num: any) => ([mod('LifeOnKill', 'BASE', -1, { type: 'PercentStat', stat: 'Life', percent: num })])],
  ['\\+(\\d+) life gained on killing ignited enemies', (num: any) => ([mod('LifeOnKill', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Ignited' })])],
  ['gain (\\d+) life per ignited enemy killed', (num: any) => ([mod('LifeOnKill', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Ignited' })])],
  ['recover (\\d+)% of ?m?a?x?i?m?u?m? mana on kill', (num: any) => ([mod('ManaOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num })])],
  ['recover (\\d+)% of mana on kill for each different type of mastery you have allocated', (num: any) => ([mod('ManaOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num }, { type: 'Multiplier', var: 'AllocatedMasteryType' })])],
  ['lose (\\d+)% of ?m?a?x?i?m?u?m? mana on kill', (num: any) => ([mod('ManaOnKill', 'BASE', -1, { type: 'PercentStat', stat: 'Mana', percent: num })])],
  ['\\+(\\d+) mana gained on killing a frozen enemy', (num: any) => ([mod('ManaOnKill', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Frozen' })])],
  ['recover (\\d+)% of ?m?a?x?i?m?u?m? energy shield on kill', (num: any) => ([mod('EnergyShieldOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num })])],
  ['recover (\\d+)% of energy shield on kill for each different type of mastery you have allocated', (num: any) => ([mod('EnergyShieldOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num }, { type: 'Multiplier', var: 'AllocatedMasteryType' })])],
  ['lose (\\d+)% of ?m?a?x?i?m?u?m? energy shield on kill', (num: any) => ([mod('EnergyShieldOnKill', 'BASE', -1, { type: 'PercentStat', stat: 'EnergyShield', percent: num })])],
  ['\\+(\\d+) energy shield gained on killing a shocked enemy', (num: any) => ([mod('EnergyShieldOnKill', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Shocked' })])],
  ['\\+(\\d+) energy shield gained on kill per level', (num: any) => ([mod('EnergyShieldOnKill', 'BASE', num, { type: 'Multiplier', var: 'Level' })])],
  // Defences
  ['chaos damage t?a?k?e?n? ?does not bypass energy shield', [flag('ChaosNotBypassEnergyShield')]],
  ['(\\d+)% of chaos damage t?a?k?e?n? ?does not bypass energy shield', (num: any) => ([mod('ChaosEnergyShieldBypass', 'BASE', -num)])],
  ['chaos damage t?a?k?e?n? ?does not bypass energy shield while not on low life', [flag('ChaosNotBypassEnergyShield', { type: 'Condition', varList: ['LowLife'], neg: true })]],
  ['chaos damage t?a?k?e?n? ?does not bypass energy shield while not on low life or low mana', [flag('ChaosNotBypassEnergyShield', { type: 'Condition', varList: ['LowLife', 'LowMana'], neg: true })]],
  ['chaos damage is taken from mana before life', [mod('ChaosDamageTakenFromManaBeforeLife', 'BASE', 100)]],
  ['minions take (\\d+)% increased damage', (num: any) => ([mod('MinionModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) })])],
  ['minions take (\\d+)% reduced damage', (num: any) => ([mod('MinionModifier', 'LIST', { mod: mod('DamageTaken', 'INC', -num) })])],
  ['you and your minions take (\\d+)% reduced reflected ([a-zA-Z0-9]+) damage', (num: any, _: any, type: any) => ([
    mod(type.replace(/^[a-z]/g, upper) + 'ReflectedDamageTaken', 'INC', -tonumber(num), { type: 'GlobalEffect', effectType: 'Global', unscalable: true }),
    mod('MinionModifier', 'LIST', { mod: mod(type.replace(/^[a-z]/g, upper) + 'ReflectedDamageTaken', 'INC', -tonumber(num), { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) }),
  ])],
  ['you and your minions take (\\d+)% reduced reflected damage', (num: any) => ([
    mod('ReflectedDamageTaken', 'INC', -tonumber(num), { type: 'GlobalEffect', effectType: 'Global', unscalable: true }),
    mod('MinionModifier', 'LIST', { mod: mod('ReflectedDamageTaken', 'INC', -tonumber(num), { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) }),
  ])],
  ['damage cannot be reflected', (num: any) => ([
    mod('ReflectedDamageTaken', 'MORE', -100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }),
  ])],
  ['you have mind over matter while at maximum power charges', [mod('Keystone', 'LIST', 'Mind Over Matter', { type: 'StatThreshold', stat: 'PowerCharges', thresholdStat: 'PowerChargesMax' })]],
  ['cannot evade enemy attacks', [flag('CannotEvade')]],
  ['attacks cannot hit you', [flag('AlwaysEvade')]],
  ['attacks against you always hit', [flag('CannotEvade')]],
  ['maximum chance to evade is (\\d+)%', (num: any) => ([mod('EvadeChanceMax', 'MAX', num)])],
  ['chance to evade is unlucky', [flag('UnluckyEvade')]],
  ['modifiers to maximum block chance instead apply to maximum resistances', [flag('MaxBlockChanceModsApplyMaxResist')]],
  ['you cannot block', [flag('CannotBlockAttacks')]],
  ['cannot block', [flag('CannotBlockAttacks'), flag('CannotBlockSpells')]],
  ['cannot block while you have no energy shield', [flag('CannotBlockAttacks', { type: 'Condition', var: 'HaveEnergyShield', neg: true }), flag('CannotBlockSpells', { type: 'Condition', var: 'HaveEnergyShield', neg: true })]],
  ['cannot block attacks', [flag('CannotBlockAttacks')]],
  ['cannot block attack damage', [flag('CannotBlockAttacks')]],
  ['cannot block spells', [flag('CannotBlockSpells')]],
  ['cannot block spell damage', [flag('CannotBlockSpells')]],
  ['monsters cannot block your attacks', [mod('EnemyModifier', 'LIST', { mod: flag('CannotBlockAttacks') })]],
  ['damage t?a?k?e?n? from blocked hits cannot bypass energy shield', [flag('BlockedDamageDoesntBypassES', { type: 'Condition', var: 'EVBypass', neg: true })]],
  ['damage t?a?k?e?n? from unblocked hits always bypasses energy shield', [flag('UnblockedDamageDoesBypassES', { type: 'Condition', var: 'EVBypass', neg: true })]],
  ['recover (\\d+) life when you block', (num: any) => ([mod('LifeOnBlock', 'BASE', num)])],
  ['recover (\\d+) runic ward when you block', (num: any) => ([mod('WardOnBlock', 'BASE', num)])],
  ['recover (\\d+) energy shield when you block spell damage', (num: any) => ([mod('EnergyShieldOnSpellBlock', 'BASE', num)])],
  ['recover (\\d+) energy shield when you suppress spell damage', (num: any) => ([mod('EnergyShieldOnSuppress', 'BASE', num)])],
  ['recover (\\d+) life when you suppress spell damage', (num: any) => ([mod('LifeOnSuppress', 'BASE', num)])],
  ['recover (\\d+)% of  ?m?a?x?i?m?u?m? life when you block', (num: any) => ([mod('LifeOnBlock', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num })])],
  ['recover (\\d+)% of  ?m?a?x?i?m?u?m? life when you block attack damage while wielding a staff', (num: any) => ([mod('LifeOnBlock', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'Condition', var: 'UsingStaff' })])],
  ['recover (\\d+)% of your maximum mana when you block', (num: any) => ([mod('ManaOnBlock', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num })])],
  ['recover (\\d+)% of energy shield when you block', (num: any) => ([mod('EnergyShieldOnBlock', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num })])],
  ['recover (\\d+)% of energy shield when you block spell damage while wielding a staff', (num: any) => ([mod('EnergyShieldOnSpellBlock', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num }, { type: 'Condition', var: 'UsingStaff' })])],
  ['replenishes energy shield by (\\d+)% of armour when you block', (num: any) => ([mod('EnergyShieldOnBlock', 'BASE', 1, { type: 'PercentStat', stat: 'Armour', percent: num })])],
  ['recover energy shield equal to (\\d+)% of armour when you block', (num: any) => ([mod('EnergyShieldOnBlock', 'BASE', 1, { type: 'PercentStat', stat: 'Armour', percent: num })])],
  ['(\\d+)% of damage taken while affected by clarity recouped as mana', (num: any) => ([mod('ManaRecoup', 'BASE', num, { type: 'Condition', var: 'AffectedByClarity' })])],
  ['recoup effects instead occur over 4 seconds', [flag('4SecondRecoup')]],
  ['life recoup effects instead occur over 4 seconds', [flag('4SecondLifeRecoup')]],
  ['damage taken recouped as ([a-zA-Z]+) is also recouped as energy shield', (_: any, type: any) => ([
    flag('Add' + firstToUpper(type) + 'RecoupToEnergyShieldRecoup'),
  ])],
  ['([\\d).]+)% of physical damage prevented from hits in the past (\\d+) seconds is regenerated as life per second', (num: any, _: any, duration: any) => ([
    mod('PhysicalDamageMitigatedLifePseudoRecoup', 'BASE', num * tonumber(duration)),
    mod('PhysicalDamageMitigatedLifePseudoRecoupDuration', 'BASE', tonumber(duration)),
  ])],
  ['([\\d.]+)% of physical damage prevented from hits recently is regenerated as energy shield per second', (num: any) => ([mod('PhysicalDamageMitigatedEnergyShieldPseudoRecoup', 'BASE', num * 4)])],
  ['cannot leech or regenerate mana', [flag('NoManaRegen'), flag('CannotLeechMana')]],
  ['right ring slot: you cannot regenerate mana', [flag('NoManaRegen', { type: 'SlotNumber', num: 2 })]],
  ['cannot regenerate mana if you haven\'t dealt a critical hit recently', [flag('NoManaRegen', { type: 'Condition', var: 'CritRecently', neg: true })]],
  ['y?o?u? ?cannot recharge energy shield', [flag('NoEnergyShieldRecharge')]],
  ['energy shield does not recharge', [flag('NoEnergyShieldRecharge')]],
  ['you cannot regenerate energy shield', [flag('NoEnergyShieldRegen')]],
  ['cannot recharge or regenerate energy shield', [flag('NoEnergyShieldRecharge'), flag('NoEnergyShieldRegen')]],
  ['enemies you ([a-zA-Z]+) cannot recharge energy shield', (_: any, cond: any) => ([
    mod('EnemyModifier', 'LIST', { mod: flag('NoEnergyShieldRecharge') }, { type: 'Condition', var: getConditionVar(cond) }),
  ])],
  ['left ring slot: you cannot recharge or regenerate energy shield', [flag('NoEnergyShieldRecharge', { type: 'SlotNumber', num: 1 }), flag('NoEnergyShieldRegen', { type: 'SlotNumber', num: 1 })]],
  ['cannot gain energy shield', [flag('CannotGainEnergyShield')]],
  ['cannot gain life', [flag('CannotGainLife')]],
  ['cannot gain mana', [flag('CannotGainMana')]],
  ['cannot recover life other than from leech', [
    flag('CannotRecoverLifeOutsideLeech'),
    flag('NoLifeRegen'),
  ]],
  ['cannot gain energy shield during f?l?a?s?k? ?effect', [flag('CannotGainEnergyShield', { type: 'Condition', var: 'UsingFlask' })]],
  ['cannot gain life during f?l?a?s?k? ?effect', [flag('CannotGainLife', { type: 'Condition', var: 'UsingFlask' })]],
  ['cannot gain mana during f?l?a?s?k? ?effect', [flag('CannotGainMana', { type: 'Condition', var: 'UsingFlask' })]],
  ['cannot gain spirit from equipment', [flag('CannotGainSpiritFromEquipment')]],
  ['life that would be lost by taking damage is instead reserved', [flag('DamageInsteadReservesLife')]],
  ['you have no armour or energy shield', [
    mod('Armour', 'OVERRIDE', 0),
    mod('EnergyShield', 'OVERRIDE', 0),
  ]],
  ['you have no armour or maximum energy shield', [
    mod('Armour', 'OVERRIDE', 0),
    mod('EnergyShield', 'OVERRIDE', 0),
  ]],
  ['defences are zero', [
    mod('Armour', 'OVERRIDE', 0),
    mod('EnergyShield', 'OVERRIDE', 0),
    mod('Evasion', 'OVERRIDE', 0),
    mod('Ward', 'OVERRIDE', 0),
  ]],
  ['you have no intelligence', [
    mod('Int', 'OVERRIDE', 0),
  ]],
  ['elemental resistances are zero', [
    mod('FireResist', 'OVERRIDE', 0),
    mod('ColdResist', 'OVERRIDE', 0),
    mod('LightningResist', 'OVERRIDE', 0),
  ]],
  ['you have no spirit', [
    mod('Spirit', 'OVERRIDE', 0),
  ]],
  ['you have no lightning resistance', [mod('LightningResist', 'OVERRIDE', 0)]],
  ['gain 1 leviathan scale every 4 seconds', [
    mod('Armour', 'MORE', 4, { type: 'Multiplier', var: 'LeviathanScale', limit: 10 }),
    mod('ArmourAppliesToLightningDamageTaken', 'BASE', 25, { type: 'Multiplier', var: 'LeviathanScale', limit: 10 }),
  ]],
  ['gain 3 leviathan scales for each endurance charge you consume', []],
  ['you have no elemental resistances', [
    mod('FireResist', 'OVERRIDE', 0),
    mod('ColdResist', 'OVERRIDE', 0),
    mod('LightningResist', 'OVERRIDE', 0),
  ]],
  ['chaos resistance is zero', [
    mod('ChaosResist', 'OVERRIDE', 0),
  ]],
  ['nearby enemies\' chaos resistance is (\\d+)', (num: any) => ([
    mod('EnemyModifier', 'LIST', { mod: mod('ChaosResist', 'OVERRIDE', num) }),
  ])],
  ['your maximum resistances are (\\d+)%', (num: any) => ([
    mod('FireResistMax', 'OVERRIDE', num),
    mod('ColdResistMax', 'OVERRIDE', num),
    mod('LightningResistMax', 'OVERRIDE', num),
    mod('ChaosResistMax', 'OVERRIDE', num),
  ])],
  ['fire resistance is (\\d+)%', (num: any) => ([mod('FireResist', 'OVERRIDE', num)])],
  ['cold resistance is (\\d+)%', (num: any) => ([mod('ColdResist', 'OVERRIDE', num)])],
  ['lightning resistance is (\\d+)%', (num: any) => ([mod('LightningResist', 'OVERRIDE', num)])],
  ['elemental resistances are capped by your highest maximum elemental resistance instead', [flag('ElementalResistMaxIsHighestResistMax')]],
  ['nearby enemies have (\\d+)% increased fire and cold resistances', (num: any) => ([
    mod('EnemyModifier', 'LIST', { mod: mod('FireResist', 'INC', num) }),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdResist', 'INC', num) }),
  ])],
  ['nearby enemies are blinded while physical aegis is not depleted', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:Blinded') }, { type: 'Condition', var: 'PhysicalAegisDepleted', neg: true })]],
  ['armour is increased by uncapped fire resistance', [flag('ArmourIncreasedByUncappedFireRes')]],
  ['armour is increased by overcapped fire resistance', [flag('ArmourIncreasedByOvercappedFireRes')]],
  ['minion life is increased by t?h?e?i?r? ?overcapped fire resistance', [mod('MinionModifier', 'LIST', { mod: mod('Life', 'INC', 1, { type: 'PerStat', stat: 'FireResistOverCap', div: 1 }) })]],
  ['(\\d+)% to maximum fire resistance for each (\\d+)% uncapped fire resistance', (num: any, _: any, percent: any) => ([mod('FireResistMax', 'BASE', num, { type: 'PerStat', stat: 'FireResistTotal', div: tonumber(percent) })])],
  ['evasion rating is increased by uncapped cold resistance', [flag('EvasionRatingIncreasedByUncappedColdRes')]],
  ['evasion rating is increased by uncapped lightning resistance', [flag('EvasionRatingIncreasedByUncappedLightningRes')]],
  ['evasion rating is increased by overcapped cold resistance', [flag('EvasionRatingIncreasedByOvercappedColdRes')]],
  ['energy shield is increased by overcapped cold resistance', [flag('EnergyShieldIncreasedByOvercappedColdRes')]],
  ['energy shield is increased by uncapped cold resistance', [flag('EnergyShieldIncreasedByUncappedColdRes')]],
  ['evasion rating is increased by overcapped lightning resistance', [flag('EvasionRatingIncreasedByOvercappedLightningRes')]],
  ['elemental ailment threshold is increased by uncapped chaos resistance', [flag('AilmentThresholdIncreasedByUncappedChaosRes')]],
  ['reflects (\\d+) physical damage to melee attackers', []],
  ['ignore all movement penalties from armour', [flag('Condition:IgnoreMovementPenalties')]],
  ['gain armour equal to your reserved mana', [mod('Armour', 'BASE', 1, { type: 'PerStat', stat: 'ManaReserved', div: 1 })]],
  ['gain ward instead of (\\d+)% of armour and evasion rating from equipped body armour', (num: any) => ([flag('ConvertBodyArmourArmourEvasionToWard'), mod('BodyArmourArmourEvasionToWardPercent', 'BASE', num)])],
  ['(\\d+)% increased armour per (\\d+) reserved mana', (num: any, _: any, mana: any) => ([mod('Armour', 'INC', num, { type: 'PerStat', stat: 'ManaReserved', div: tonumber(mana) })])],
  ['cannot be stunned', [flag('StunImmune')]],
  ['cannot be stunned while bleeding', [flag('StunImmune', { type: 'Condition', var: 'Bleeding' })]],
  ['cannot be stunned when on low life', [flag('StunImmune', { type: 'Condition', var: 'LowLife' })]],
  ['cannot be stunned if you haven\'t been hit recently', [flag('StunImmune', { type: 'Condition', var: 'BeenHitRecently', neg: true })]],
  ['cannot be stunned if you have at least (\\d+) crab barriers', (num: any) => ([flag('StunImmune', { type: 'StatThreshold', stat: 'CrabBarriers', threshold: num })])],
  ['cannot be blinded', [flag('Condition:CannotBeBlinded'), flag('BlindImmune')]],
  ['cannot be blinded while affected by precision', [flag('Condition:CannotBeBlinded', { type: 'Condition', var: 'AffectedByPrecision' }), flag('BlindImmune', { type: 'Condition', var: 'AffectedByPrecision' })]],
  ['cannot be blinded while on full life', [flag('Condition:CannotBeBlinded', { type: 'Condition', var: 'FullLife' })]],
  ['cannot be knocked back', [flag('KnockbackImmune')]],
  ['cannot be shocked', [flag('ShockImmune')]],
  ['immun[ei]t?y? to shock', [flag('ShockImmune')]],
  ['cannot be frozen', [flag('FreezeImmune')]],
  ['immun[ei]t?y? to freeze', [flag('FreezeImmune')]],
  ['cannot be chilled', [flag('ChillImmune')]],
  ['immun[ei]t?y? to chill', [flag('ChillImmune')]],
  ['cannot be ignited', [flag('IgniteImmune')]],
  ['targets blinded by you cannot inflict damaging ailments', [
    flag('IgniteImmune', { type: 'ActorCondition', actor: 'enemy', var: 'Blinded' }),
    flag('BleedImmune', { type: 'ActorCondition', actor: 'enemy', var: 'Blinded' }),
    flag('PoisonImmune', { type: 'ActorCondition', actor: 'enemy', var: 'Blinded' }),
  ]],
  ['immun[ei]t?y? to ignite', [flag('IgniteImmune')]],
  ['you cannot be chilled or frozen', [flag('ChillImmune'), flag('FreezeImmune')]],
  ['critical hits against you do not inherently inflict elemental ailments', [flag('CritsOnYouDontAlwaysApplyElementalAilments')]],
  ['cannot be ignited while at maximum endurance charges', [flag('IgniteImmune', { type: 'StatThreshold', stat: 'EnduranceCharges', thresholdStat: 'EnduranceChargesMax' }, { type: 'GlobalEffect', effectType: 'Global', unscalable: true })]],
  ['grants immunity to ignite for (\\d+) seconds if used while ignited', [flag('IgniteImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['grants immunity to bleeding for (\\d+) seconds if used while bleeding', [flag('BleedImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['grants immunity to poison for (\\d+) seconds if used while poisoned', [flag('PoisonImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['grants immunity to freeze for (\\d+) seconds if used while frozen', [flag('FreezeImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['grants immunity to chill for (\\d+) seconds if used while chilled', [flag('ChillImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['grants immunity to shock for (\\d+) seconds if used while shocked', [flag('ShockImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['cannot be chilled while at maximum frenzy charges', [flag('ChillImmune', { type: 'StatThreshold', stat: 'FrenzyCharges', thresholdStat: 'FrenzyChargesMax' })]],
  ['cannot be shocked while at maximum power charges', [flag('ShockImmune', { type: 'StatThreshold', stat: 'PowerCharges', thresholdStat: 'PowerChargesMax' })]],
  ['you cannot be shocked while at maximum endurance charges', [flag('ShockImmune', { type: 'StatThreshold', stat: 'EnduranceCharges', thresholdStat: 'EnduranceChargesMax' })]],
  ['you cannot be shocked while chilled', [flag('ShockImmune', { type: 'Condition', var: 'Chilled' })]],
  ['you cannot be shocked while frozen', [flag('ShockImmune', { type: 'Condition', var: 'Frozen' })]],
  ['cannot be shocked while chilled', [flag('ShockImmune', { type: 'Condition', var: 'Chilled' })]],
  ['cannot be shocked if intelligence is higher than strength', [flag('ShockImmune', { type: 'Condition', var: 'IntHigherThanStr' })]],
  ['cannot be frozen if dexterity is higher than intelligence', [flag('FreezeImmune', { type: 'Condition', var: 'DexHigherThanInt' })]],
  ['cannot be frozen if energy shield recharge has started recently', [flag('FreezeImmune', { type: 'Condition', var: 'EnergyShieldRechargeRecently' })]],
  ['cannot be ignited if strength is higher than dexterity', [flag('IgniteImmune', { type: 'Condition', var: 'StrHigherThanDex' })]],
  ['cannot be chilled while burning', [flag('ChillImmune', { type: 'Condition', var: 'Burning' })]],
  ['cannot be chilled while you have onslaught', [flag('ChillImmune', { type: 'Condition', var: 'Onslaught' })]],
  ['cannot be chilled during onslaught', [flag('ChillImmune', { type: 'Condition', var: 'Onslaught' })]],
  ['cannot be frozen or chilled if you\'ve used a fire skill recently', [flag('FreezeImmune', { type: 'Condition', var: 'UsedFireSkillRecently' }), flag('ChillImmune', { type: 'Condition', var: 'UsedFireSkillRecently' })]],
  ['cannot be inflicted with bleeding', [flag('BleedImmune')]],
  ['bleeding cannot be inflicted on you', [flag('BleedImmune')]],
  ['you are immune to bleeding', [flag('BleedImmune')]],
  ['immune to bleeding if equipped helmet has higher armour than evasion rating', [flag('BleedImmune', { type: 'Condition', var: 'HelmetArmourHigherThanEvasion' })]],
  ['immune to poison if equipped helmet has higher evasion rating than armour', [flag('PoisonImmune', { type: 'Condition', var: 'HelmetEvasionHigherThanArmour' })]],
  ['immun[ei]t?y? to bleeding and corrupted blood during f?l?a?s?k? ?effect', [flag('BleedImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['immun[ei]t?y? to poison', [flag('PoisonImmune')]],
  ['cannot be poisoned', [flag('PoisonImmune')]],
  ['cannot be poisoned while bleeding', [flag('PoisonImmune', { type: 'Condition', var: 'Bleeding' })]],
  ['immun[ei]t?y? to poison during f?l?a?s?k? ?effect', [flag('PoisonImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['immun[ei]t?y? to shock during f?l?a?s?k? ?effect', [flag('ShockImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['immun[ei]t?y? to freeze and chill during f?l?a?s?k? ?effect', [
    flag('FreezeImmune', { type: 'Condition', var: 'UsingFlask' }),
    flag('ChillImmune', { type: 'Condition', var: 'UsingFlask' }),
  ]],
  ['immun[ei]t?y? to freeze and chill while ignited', [
    flag('FreezeImmune', { type: 'Condition', var: 'Ignited' }),
    flag('ChillImmune', { type: 'Condition', var: 'Ignited' }),
  ]],
  ['immun[ei]t?y? to ignite during f?l?a?s?k? ?effect', [flag('IgniteImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['immun[ei]t?y? to bleeding during f?l?a?s?k? ?effect', [flag('BleedImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['immun[ei]t?y? to curses during f?l?a?s?k? ?effect', [flag('CurseImmune', { type: 'Condition', var: 'UsingFlask' })]],
  ['you are unaffected by (.+) if you\'ve cast (.*?) in the past (\\d+) seconds', (_: any, ailment: any, curse: any) => ([
    mod('Self' + ailment.replace(/^[a-z]/g, upper) + 'Effect', 'MORE', -100, { type: 'Condition', var: 'SelfCast' + curse.replace(/^[a-z]/g, upper).replace(/ [a-z]/g, upper).replace(/ /g, '') }, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }),
  ])],
  ['immun[ei]t?y? to ([a-zA-Z]*?)s? if you\'ve cast (.*?) in the past (\\d+) seconds', (_: any, ailment: any, curse: any) => ([
    flag(ailment.replace(/^[a-z]/g, upper) + 'Immune', { type: 'Condition', var: 'SelfCast' + curse.replace(/^[a-z]/g, upper).replace(/ [a-z]/g, upper).replace(/ /g, '') }),
  ])],
  ['when you kill an enemy affected by a non-aura hex, become immune to curses for remaining hex duration', [ // typo / old wording change
    flag('Condition:CanBeCurseImmune'),
  ]],
  ['when you kill an enemy cursed with a non-aura hex, become immune to curses for remaining hex duration', [
    flag('Condition:CanBeCurseImmune'),
  ]],
  ['immun[ei]t?y? to freeze, chill, curses and stuns during f?l?a?s?k? ?effect', [
    flag('FreezeImmune', { type: 'Condition', var: 'UsingFlask' }),
    flag('ChillImmune', { type: 'Condition', var: 'UsingFlask' }),
    flag('CurseImmune', { type: 'Condition', var: 'UsingFlask' }),
    flag('StunImmune', { type: 'Condition', var: 'UsingFlask' }),
  ]],
  ['immun[ei]t?y? to ([a-zA-Z]+) if a majority of your socketed support gems are ([a-zA-Z]+)', (_: any, ailment: any, color: any) => ([flag(firstToUpper(ailment) + 'Immune', { type: 'Condition', var: 'Majority' + firstToUpper(color) + 'SocketedSupports' })])],
  ['gain immunity to an elemental ailment if you have more socketed support gems of one colour than any other:', []],
  ['red: ignite', [flag('IgniteImmune', { type: 'Condition', var: 'MajorityRedSocketedSupports' })]],
  ['green: shock', [flag('ShockImmune', { type: 'Condition', var: 'MajorityGreenSocketedSupports' })]],
  ['blue: chill', [flag('ChillImmune', { type: 'Condition', var: 'MajorityBlueSocketedSupports' })]],
  ['gain (\\d+)% of maximum energy shield as additional ([a-zA-Z]+) threshold', (num: any, _: any, statType: any) => ([mod(firstToUpper(statType) + 'Threshold', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num })])],
  ['gain additional ([a-zA-Z]+) threshold equal to (\\d+)% of maximum energy shield', (_: any, statType: any, num: any) => ([mod(firstToUpper(statType) + 'Threshold', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: tonumber(num) })])],
  ['add (\\d+)% of maximum energy shield to your ([a-zA-Z]+) threshold', (num: any, _: any, statType: any) => {
    // Stun and Ailment are resolved in CalcDefence, as Indomitable Will can make them use Mana instead
    if (statType === 'freeze') {
      return [mod('FreezeThreshold', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num })];
    }
    return [mod(firstToUpper(statType) + 'ThresholdFromEnergyShield', 'BASE', num)];
  }],
  ['(\\d+)% increased maximum life, mana and energy shield', (num: any) => ([
    mod('Life', 'INC', num),
    mod('Mana', 'INC', num),
    mod('EnergyShield', 'INC', num),
  ])],
  ['gain stun threshold equal to the lowest of evasion and armour on your helmet', [
    mod('StunThreshold', 'BASE', 1, { type: 'PerStat', stat: 'LowestOfArmourAndEvasionOnHelmet' }),
  ]],
  ['gain ailment threshold equal to the lowest of evasion and armour on your boots', [
    mod('AilmentThreshold', 'BASE', 1, { type: 'PerStat', stat: 'LowestOfArmourAndEvasionOnBoots' }),
  ]],
  ['gain (\\d+)% of ([a-zA-Z]+) ?r?a?t?i?n?g? as extra ([a-zA-Z]+) threshold', (num: any, _: any, stat: any, thresholdType: any) => ([
    mod(firstToUpper(thresholdType) + 'Threshold', 'BASE', 1, { type: 'PercentStat', stat: stat.replace(/^[a-z]/g, upper).replace(/ [a-z]/g, upper).replace(/ /g, ''), percent: num }),
  ])],
  ['your stun threshold is doubled', [
    mod('StunThreshold', 'MORE', 100),
  ]],
  ['(\\d+)% of base armour from equipment also added to stun threshold', (num: any) => ([
    mod('StunThreshold', 'BASE', 1, { type: 'PercentStat', stat: 'ArmourOnHelmet', percent: num }),
    mod('StunThreshold', 'BASE', 1, { type: 'PercentStat', stat: 'ArmourOnGloves', percent: num }),
    mod('StunThreshold', 'BASE', 1, { type: 'PercentStat', stat: 'ArmourOnBoots', percent: num }),
    mod('StunThreshold', 'BASE', 1, { type: 'PercentStat', stat: 'ArmourOnBody Armour', percent: num }),
  ])],
  ['gain additional stun threshold equal to (\\d+)% of (i?t?e?m? ?)armour on equipped armour items', (num: any) => ([
    mod('StunThreshold', 'BASE', 1, { type: 'PercentStat', stat: 'ArmourOnHelmet', percent: num }),
    mod('StunThreshold', 'BASE', 1, { type: 'PercentStat', stat: 'ArmourOnGloves', percent: num }),
    mod('StunThreshold', 'BASE', 1, { type: 'PercentStat', stat: 'ArmourOnBoots', percent: num }),
    mod('StunThreshold', 'BASE', 1, { type: 'PercentStat', stat: 'ArmourOnBody Armour', percent: num }),
  ])],
  // This mod doesn't work the way it should. It prevents self-chill among other issues.
  //Since we don't currently really do anything with enemy ailment infliction, this should probably be removed
  //["cursed enemies cannot inflict elemental ailments on you"] = {
  //	mod("AvoidElementalAilments", "BASE", 100, { type = "ActorCondition", actor = "enemy", var = "Cursed" }, { type = "GlobalEffect", effectType = "Global", unscalable = true }),
  //},
  ['enemies inflict elemental ailments on you instead of nearby allies', [mod('ExtraAura', 'LIST', { onlyAllies: true, mod: flag('ElementalAilmentImmune') })]],
  ['unaffected by curses', [mod('CurseEffectOnSelf', 'MORE', -100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true })]],
  ['unaffected by curses while affected by zealotry', [mod('CurseEffectOnSelf', 'MORE', -100, { type: 'Condition', var: 'AffectedByZealotry' }, { type: 'GlobalEffect', effectType: 'Global', unscalable: true })]],
  ['immun[ei]t?y? to curses while you have at least (\\d+) rage', (num: any) => ([flag('CurseImmune', { type: 'MultiplierThreshold', var: 'Rage', threshold: num })])],
  ['you cannot be cursed with silence', [flag('SilenceImmune')]],
  ['unaffected by ignite', [mod('SelfIgniteEffect', 'MORE', -100)]],
  ['unaffected by chill', [mod('SelfChillEffect', 'MORE', -100)]],
  ['unaffected by bleeding', [mod('SelfBleedEffect', 'MORE', -100)]],
  ['unaffected by chill while leeching mana', [mod('SelfChillEffect', 'MORE', -100, { type: 'Condition', var: 'LeechingMana' })]],
  ['unaffected by chill while channelling', [mod('SelfChillEffect', 'MORE', -100, { type: 'Condition', var: 'Channelling' })]],
  ['unaffected by freeze', [mod('SelfFreezeEffect', 'MORE', -100)]],
  ['unaffected by shock', [mod('SelfShockEffect', 'MORE', -100)]],
  ['unaffected by shock while leeching energy shield', [mod('SelfShockEffect', 'MORE', -100, { type: 'Condition', var: 'LeechingEnergyShield' })]],
  ['unaffected by shock while channelling', [mod('SelfShockEffect', 'MORE', -100, { type: 'Condition', var: 'Channelling' })]],
  ['unaffected by scorch', [mod('SelfScorchEffect', 'MORE', -100)]],
  ['unaffected by brittle', [mod('SelfBrittleEffect', 'MORE', -100)]],
  ['unaffected by sap', [mod('SelfSapEffect', 'MORE', -100)]],
  ['unaffected by damaging ailments', [
    mod('SelfBleedEffect', 'MORE', -100),
    mod('SelfIgniteEffect', 'MORE', -100),
    mod('SelfPoisonEffect', 'MORE', -100),
  ]],
  ['the effect of chill on you is reversed', [flag('SelfChillEffectIsReversed')]],
  ['your movement speed is (\\d+)% of its base value', (num: any) => ([mod('MovementSpeed', 'OVERRIDE', num / 100)])],
  ['action speed cannot be modified to below (\\d+)% base value', (num: any) => ([mod('MinimumActionSpeed', 'MAX', num)])],
  ['action speed cannot be slowed below base value if you\'ve cast (.*?) in the past (\\d+) seconds', (_: any, curse: any) => ([
    mod('MinimumActionSpeed', 'MAX', 100, { type: 'Condition', var: 'SelfCast' + curse.replace(/^[a-z]/g, upper).replace(/ [a-z]/g, upper).replace(/ /g, '') }),
  ])],
  ['action speed cannot be modified to below base value if you\'ve cast (.*?) in the past (\\d+) seconds', (_: any, curse: any) => ([
    mod('MinimumActionSpeed', 'MAX', 100, { type: 'Condition', var: 'SelfCast' + curse.replace(/^[a-z]/g, upper).replace(/ [a-z]/g, upper).replace(/ /g, '') }),
  ])],
  ['nearby allies\' action speed cannot be modified to below base value', [mod('ExtraAura', 'LIST', { onlyAllies: true, mod: mod('MinimumActionSpeed', 'MAX', 100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) })]],
  ['lightning resistance does not affect lightning damage taken', [flag('SelfIgnoreLightningResistance')]],
  ['(\\d+)% increased maximum life and reduced fire resistance', (num: any) => ([
    mod('Life', 'INC', num),
    mod('FireResist', 'INC', -num),
  ])],
  ['(\\d+)% increased maximum mana and reduced cold resistance', (num: any) => ([
    mod('Mana', 'INC', num),
    mod('ColdResist', 'INC', -num),
  ])],
  ['(\\d+)% increased global maximum energy shield and reduced lightning resistance', (num: any) => ([
    mod('EnergyShield', 'INC', num, { type: 'Global' }),
    mod('LightningResist', 'INC', -num),
  ])],
  ['phasing while on low life', [flag('Condition:Phasing', { type: 'Condition', var: 'LowLife' })]],
  ['cannot be ignited while on low life', [flag('IgniteImmune', { type: 'Condition', var: 'LowLife' })]],
  ['modifiers which add a percentage of maximum energy shield to your stun or ailment threshold add a percentage of maximum mana to your stun or ailment threshold instead', [
    flag('IndomitableWill'),
  ]],
  ['stun threshold is based on energy shield instead of life', [
    flag('StunThresholdBasedOnEnergyShieldInsteadOfLife'),
    mod('StunThresholdEnergyShieldPercent', 'BASE', 100),
  ]],
  ['stun threshold is based on (\\d+)% of your energy shield instead of life', (num: any) => ([
    flag('StunThresholdBasedOnEnergyShieldInsteadOfLife'),
    mod('StunThresholdEnergyShieldPercent', 'BASE', num),
  ])],
  ['stun threshold is based on (\\d+)% of your mana instead of life', (num: any) => ([
    flag('StunThresholdBasedOnManaInsteadOfLife'),
    mod('StunThresholdManaPercent', 'BASE', num),
  ])],
  ['gain 1 dark whisper every second there is a cursed enemy in your presence', [flag('Condition:CanGainDarkWhispers')]],
  ['targets you fully armour break count as on full life', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:FullLife', { type: 'Condition', var: 'ArmourFullyBroken' }) })]],
  ['heavy stuns enemies that are on full life', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:HeavyStunned', { type: 'Condition', var: 'FullLife' }) })]],
  ['(\\d+)% increased armour per second you\'ve been stationary, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => ([
    mod('Armour', 'INC', num, { type: 'Multiplier', var: 'StationarySeconds', limit: tonumber(limit / num) }, { type: 'Condition', var: 'Stationary' }),
  ])],
  ['(\\d+)% of damage from hits is taken from your spectres\' life before you', (num: any) => ([mod('TakenFromSpectresBeforeYou', 'BASE', num)])],
  ['(\\d+)% of damage from hits is taken from your nearest totem\'s life before you', (num: any) => ([mod('TakenFromTotemsBeforeYou', 'BASE', num, { type: 'Condition', var: 'HaveTotem' })])],
  ['(\\d+)% of damage from hits is taken from your damageable companion\'s life before you', (num: any) => ([mod('TakenFromCompanionBeforeYou', 'BASE', num)])],
  ['(\\d+)% of damage from deflected hits is taken from damageable companion\'s life before you', (num: any) => ([mod('TakenFromCompanionBeforeYouFromDeflected', 'BASE', num)])],
  ['([a-zA-Z]+) resistance cannot be penetrated', (_: any, res: any) => ([flag('EnemyCannotPen' + res.replace(/^[a-z]/g, upper) + 'Resistance')])],
  ['your base energy shield recharge delay is (\\d+) seconds', (num: any) => ([mod('EnergyShieldRechargeBase', 'OVERRIDE', num)])],
  // Knockback
  ['cannot knock enemies back', [flag('CannotKnockback')]],
  ['knocks enemies back on hit', [flag('Knockback')]],
  ['knocks back enemies if you get a critical hit with a q?u?a?r?t?e?r?staff', [mod('EnemyKnockbackChance', 'BASE', 100, undefined, ModFlag.Quarterstaff, { type: 'Condition', var: 'CriticalStrike' })]],
  ['knocks back enemies if you get a critical hit with a bow', [mod('EnemyKnockbackChance', 'BASE', 100, undefined, ModFlag.Bow, { type: 'Condition', var: 'CriticalStrike' })]],
  ['bow knockback at close range', [mod('EnemyKnockbackChance', 'BASE', 100, undefined, ModFlag.Bow, { type: 'Condition', var: 'AtCloseRange' })]],
  ['adds knockback during f?l?a?s?k? ?effect', [mod('EnemyKnockbackChance', 'BASE', 100, { type: 'Condition', var: 'UsingFlask' })]],
  ['adds knockback to melee attacks during f?l?a?s?k? ?effect', [mod('EnemyKnockbackChance', 'BASE', 100, undefined, ModFlag.Melee, { type: 'Condition', var: 'UsingFlask' })]],
  ['knockback direction is reversed', [mod('EnemyKnockbackDistance', 'MORE', -200)]],
  // Culling
  ['culling strike', [mod('CanCull', 'FLAG', 1, { type: 'GlobalEffect', effectType: 'Global', unscalable: true })]],
  ['culling strike with melee weapons', [mod('CanCull', 'FLAG', 1, undefined, ModFlag.WeaponMelee, { type: 'GlobalEffect', effectType: 'Global', unscalable: true })]],
  ['melee weapon attacks have culling strike', [mod('CanCull', 'FLAG', 1, undefined, ModFlag.Attack | ModFlag.WeaponMelee, { type: 'GlobalEffect', effectType: 'Global', unscalable: true })]],
  ['culling strike during f?l?a?s?k? ?effect', [mod('CanCull', 'FLAG', 1, { type: 'Condition', var: 'UsingFlask' }, { type: 'GlobalEffect', effectType: 'Global', unscalable: true })]],
  ['hits with this weapon have culling strike against bleeding enemies', [mod('CanCull', 'FLAG', 1, { type: 'ActorCondition', actor: 'enemy', var: 'Bleeding' })]],
  ['you have culling strike against cursed enemies', [flag('CanCull', { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })]],
  ['critical hits have culling strike', [flag('CritCanCull')]],
  ['critical strikes have culling strike', [flag('CritCanCull', { type: 'SkillType', skillType: SkillType.Strike })]],
  ['your critical hits have culling strike', [flag('CritCanCull')]],
  ['your spells have culling strike', [mod('CanCull', 'FLAG', 1, undefined, ModFlag.Spell)]],
  ['bow attacks have culling strike', [mod('CanCull', 'FLAG', 1, undefined, ModFlag.Attack | ModFlag.Bow)]],
  ['culling strike against burning enemies', [mod('CanCull', 'FLAG', 1, { type: 'ActorCondition', actor: 'enemy', var: 'Burning' })]],
  ['culling strike against frozen enemies', [mod('CanCull', 'FLAG', 1, { type: 'ActorCondition', actor: 'enemy', var: 'Frozen' })]],
  ['culling strike against enemies you mark', [mod('CanCull', 'FLAG', 1, { type: 'ActorCondition', actor: 'enemy', var: 'Marked' })]],
  ['nearby allies have culling strike', [mod('ExtraAura', 'LIST', { onlyAllies: true, mod: flag('CanCull') })]],
  ['hits that stun enemies have culling strike', [mod('CanCull', 'FLAG', 1, { type: 'Condition', var: 'AlwaysStunning' })]],
  ['hits that heavy stun enemies have culling strike', [mod('CanCull', 'FLAG', 1, { type: 'Condition', var: 'AlwaysHeavyStunning' })]],
  // Intimidate
  ['permanently intimidate enemies on block', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:Intimidated') }, { type: 'Condition', var: 'BlockedRecently' })]],
  ['with a murderous eye jewel socketed, intimidate enemies for (\\d) seconds on hit with attacks', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:Intimidated') }, { type: 'Condition', var: 'HaveMurderousEyeJewelIn{SlotName}' })]],
  ['enemies taunted by your warcries are intimidated', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:Intimidated', { type: 'Condition', var: 'Taunted' }) }, { type: 'Condition', var: 'UsedWarcryRecently' })]],
  ['intimidate enemies for (\\d+) seconds on block while holding a shield', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:Intimidated') }, { type: 'Condition', var: 'BlockedRecently' }, { type: 'Condition', var: 'UsingShield' })]],
  ['intimidate enemies on hit if you\'ve cast (.*?) in the past (\\d+) seconds', (_: any, curse: any) => ([
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Intimidated') }, undefined, ModFlag.Hit, { type: 'Condition', var: 'SelfCast' + curse.replace(/^[a-z]/g, upper).replace(/ [a-z]/g, upper).replace(/ /g, '') }),
  ])],
  ['intimidate enemies for (\\d+) seconds on hit with attacks while at maximum endurance charges', [
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Intimidated') }, { type: 'StatThreshold', stat: 'EnduranceCharges', thresholdStat: 'EnduranceChargesMax' }, { type: 'Condition', var: 'HitRecently' }),
  ]],
  ['nearby enemies are intimidated while you have rage', [
    // MultiplierThreshold is on RageStacks because Rage is only set in CalcPerform if Condition:CanGainRage is true, Bear's Girdle does not flag CanGainRage
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Intimidated') }, { type: 'MultiplierThreshold', var: 'RageStack', threshold: 1 }),
  ]],
  // Flasks
  ['no mana recovery', [mod('FlaskRecovery', 'MORE', -100)]],
  ['requires no charge to use', []],
  ['consumes all charges when used to grant bloodwell for (\\d+) seconds', [flag('Bloodwell')]],
  ['flasks do not apply to you', [flag('FlasksDoNotApplyToPlayer')]],
  ['flasks apply to your zombies and spectres', [flag('FlasksApplyToMinion', { type: 'SkillName', skillNameList: ['Raise Zombie', 'Raise Spectre'], includeTransfigured: true })]],
  ['flasks apply to your raised zombies and spectres', [flag('FlasksApplyToMinion', { type: 'SkillName', skillNameList: ['Raise Zombie', 'Raise Spectre'], includeTransfigured: true })]],
  ['flasks you use apply to your raised zombies and spectres', [flag('FlasksApplyToMinion', { type: 'SkillName', skillNameList: ['Raise Zombie', 'Raise Spectre'], includeTransfigured: true })]],
  ['your minions use your flasks when summoned', [flag('FlasksApplyToMinion')]],
  ['recover an additional (\\d+)% of flask\'s life recovery amount over 10 seconds if used while not on full life', (num: any) => ([
    mod('FlaskAdditionalLifeRecovery', 'BASE', num),
  ])],
  ['grants up to your maximum rage on use', [flag('Condition:CanGainRage')]],
  ['creates a smoke cloud on use', []],
  ['creates chilled ground on use', []],
  ['creates consecrated ground on use', []],
  ['removes bleeding on use', []],
  ['removes burning on use', []],
  ['removes all burning when used', []],
  ['removes curses on use', []],
  ['removes freeze and chill on use', []],
  ['removes poison on use', []],
  ['removes shock on use', []],
  ['g?a?i?n? ?unholy might during f?l?a?s?k? ?effect', [flag('Condition:UnholyMight', { type: 'Condition', var: 'UsingFlask' })]],
  ['zealot\'s oath during f?l?a?s?k? ?effect', [flag('ZealotsOath', { type: 'Condition', var: 'UsingFlask' })]],
  ['grants level (\\d+) (.+) curse aura during f?l?a?s?k? ?effect', (num: any, _: any, skill: any) => ([mod('ExtraCurse', 'LIST', { skillId: gemIdLookup[skill.replace(/ skill/g, '')] ?? 'Unknown', level: num }, { type: 'Condition', var: 'UsingFlask' })])],
  ['shocks nearby enemies during f?l?a?s?k? ?effect, causing (\\d+)% increased damage taken', (num: any) => ([
    mod('ShockOverride', 'BASE', num, { type: 'Condition', var: 'UsingFlask' }),
  ])],
  ['during f?l?a?s?k? ?effect, (\\d+)% reduced damage taken of each element for which your uncapped elemental resistance is lowest', (num: any) => ([
    mod('LightningDamageTaken', 'INC', -num, { type: 'StatThreshold', stat: 'LightningResistTotal', thresholdStat: 'ColdResistTotal', upper: true }, { type: 'StatThreshold', stat: 'LightningResistTotal', thresholdStat: 'FireResistTotal', upper: true }),
    mod('ColdDamageTaken', 'INC', -num, { type: 'StatThreshold', stat: 'ColdResistTotal', thresholdStat: 'LightningResistTotal', upper: true }, { type: 'StatThreshold', stat: 'ColdResistTotal', thresholdStat: 'FireResistTotal', upper: true }),
    mod('FireDamageTaken', 'INC', -num, { type: 'StatThreshold', stat: 'FireResistTotal', thresholdStat: 'LightningResistTotal', upper: true }, { type: 'StatThreshold', stat: 'FireResistTotal', thresholdStat: 'ColdResistTotal', upper: true }),
  ])],
  ['during f?l?a?s?k? ?effect, damage penetrates (\\d+)% o?f? ?resistance of each element for which your uncapped elemental resistance is highest', (num: any) => ([
    mod('LightningPenetration', 'BASE', num, { type: 'StatThreshold', stat: 'LightningResistTotal', thresholdStat: 'ColdResistTotal' }, { type: 'StatThreshold', stat: 'LightningResistTotal', thresholdStat: 'FireResistTotal' }),
    mod('ColdPenetration', 'BASE', num, { type: 'StatThreshold', stat: 'ColdResistTotal', thresholdStat: 'LightningResistTotal' }, { type: 'StatThreshold', stat: 'ColdResistTotal', thresholdStat: 'FireResistTotal' }),
    mod('FirePenetration', 'BASE', num, { type: 'StatThreshold', stat: 'FireResistTotal', thresholdStat: 'LightningResistTotal' }, { type: 'StatThreshold', stat: 'FireResistTotal', thresholdStat: 'ColdResistTotal' }),
  ])],
  ['recover (\\d+)% of life when you kill an enemy during f?l?a?s?k? ?effect', (num: any) => ([mod('LifeOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'Condition', var: 'UsingFlask' })])],
  ['recover (\\d+)% of mana when you kill an enemy during f?l?a?s?k? ?effect', (num: any) => ([mod('ManaOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num }, { type: 'Condition', var: 'UsingFlask' })])],
  ['recover (\\d+)% of energy shield when you kill an enemy during f?l?a?s?k? ?effect', (num: any) => ([mod('EnergyShieldOnKill', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num }, { type: 'Condition', var: 'UsingFlask' })])],
  ['(\\d+)% of maximum life taken as chaos damage per second', (num: any) => ([mod('ChaosDegen', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num })])],
  ['your critical hits do not deal extra damage during f?l?a?s?k? ?effect', [flag('NoCritMultiplier', { type: 'Condition', var: 'UsingFlask' })]],
  ['grants perfect agony during f?l?a?s?k? ?effect', [mod('Keystone', 'LIST', 'Perfect Agony', { type: 'Condition', var: 'UsingFlask' })]],
  ['grants eldritch battery during f?l?a?s?k? ?effect', [mod('Keystone', 'LIST', 'Eldritch Battery', { type: 'Condition', var: 'UsingFlask' })]],
  ['eldritch battery during f?l?a?s?k? ?effect', [mod('Keystone', 'LIST', 'Eldritch Battery', { type: 'Condition', var: 'UsingFlask' })]],
  ['chaos damage t?a?k?e?n? ?does not bypass energy shield during effect', [flag('ChaosNotBypassEnergyShield')]],
  ['when hit during effect, (\\d+)% of life loss from damage taken occurs over 4 seconds instead', (num: any) => ([mod('LifeLossPrevented', 'BASE', num, { type: 'Condition', var: 'UsingFlask' })])],
  ['when taking damage from hits, (\\d+)% of life loss is prevented, then (\\d+)% of life loss prevented this way is lost over 4 seconds', (prevented: any, _: any, lost: any) => ([
    mod('LifeLossPrevented', 'BASE', prevented),
    mod('LifeLossLost', 'BASE', tonumber(lost)),
  ])],
  ['y?o?u?r? ?skills [ch][oa][sv][te] no mana c?o?s?t? ?during f?l?a?s?k? ?effect', [mod('ManaCost', 'MORE', -100, { type: 'Condition', var: 'UsingFlask' })]],
  ['life recovery from flasks also applies to energy shield during f?l?a?s?k? ?effect', [flag('LifeFlaskAppliesToEnergyShield', { type: 'Condition', var: 'UsingFlask' })]],
  ['consecrated ground created during effect applies (\\d+)% increased damage taken to enemies', (num: any) => ([mod('EnemyModifier', 'LIST', { mod: mod('DamageTakenConsecratedGround', 'INC', num, { type: 'Condition', var: 'OnConsecratedGround' }) }, { type: 'Condition', var: 'UsingFlask' })])],
  ['gain alchemist\'s genius when you use a flask', [
    flag('Condition:CanHaveAlchemistGenius'),
  ]],
  ['(\\d+)% chance to gain alchemist\'s genius when you use a flask', [
    flag('Condition:CanHaveAlchemistGenius'),
  ]],
  ['(\\d+)% less flask charges gained from kills', (num: any) => ([
    mod('FlaskChargesGained', 'MORE', -num, 'from Kills'),
  ])],
  ['flasks gain (\\d+) charges? every (\\d+) seconds', (num: any, _: any, div: any) => ([
    mod('FlaskChargesGenerated', 'BASE', num / div),
  ])],
  ['flasks gain a charge every (\\d+) seconds', (_: any, div: any) => ([
    mod('FlaskChargesGenerated', 'BASE', 1 / div),
  ])],
  ['while a unique enemy is in your presence, flasks gain a charge every (\\d+) seconds', (_: any, div: any) => ([
    mod('FlaskChargesGenerated', 'BASE', 1 / div, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' }),
  ])],
  ['while a pinnacle atlas boss is in your presence, flasks gain a charge every (\\d+) seconds', (_: any, div: any) => ([
    mod('FlaskChargesGenerated', 'BASE', 1 / div, { type: 'ActorCondition', actor: 'enemy', var: 'PinnacleBoss' }),
  ])],
  ['utility flasks gain (\\d+) charges? every (\\d+) seconds', (num: any, _: any, div: any) => ([
    mod('UtilityFlaskChargesGenerated', 'BASE', num / div),
  ])],
  ['life flasks gain (\\d+) charges? every (\\d+) seconds', (num: any, _: any, div: any) => ([
    mod('LifeFlaskChargesGenerated', 'BASE', num / div),
  ])],
  ['mana flasks gain (\\d+) charges? every (\\d+) seconds', (num: any, _: any, div: any) => ([
    mod('ManaFlaskChargesGenerated', 'BASE', num / div),
  ])],
  ['flasks gain (\\d+) charges? per second if you\'ve hit a unique enemy recently', (num: any) => ([
    mod('FlaskChargesGenerated', 'BASE', num, { type: 'Condition', var: 'HitRecently' }, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' }),
  ])],
  ['effect is not removed when unreserved mana is filled', [
    flag('ManaFlaskEffectNotRemoved'),
  ]],
  ['life flask effects are not removed when unreserved life is filled', [
    flag('LifeFlaskEffectNotRemoved'),
  ]],
  ['flasks gain (\\d*\\.?\\d+) charges? per second', (num: any) => ([
    mod('FlaskChargesGenerated', 'BASE', num),
  ])],
  ['life flasks gain (\\d*\\.?\\d+) charges? per second', (num: any) => ([
    mod('LifeFlaskChargesGenerated', 'BASE', num),
  ])],
  ['mana flasks gain (\\d*\\.?\\d+) charges? per second', (num: any) => ([
    mod('ManaFlaskChargesGenerated', 'BASE', num),
  ])],
  ['charms gain (\\d*\\.?\\d+) charges? per second', (num: any) => ([
    mod('CharmChargesGenerated', 'BASE', num),
  ])],
  ['h?a?s? ?\\+?(\\d+) charm slots?', (num: any) => ([mod('CharmLimit', 'BASE', num)])],
  ['charms use no charges', [flag('CharmsUseNoCharges')]],
  ['charms cannot be used', [flag('CannotUseCharms')]],
  ['(\\d+)% of charges used by charms granted to your life flasks', (num: any) => ([
    mod('FlaskChargesGained', 'MORE', num / 100, undefined, undefined, { type: 'Multiplier', var: 'AvgCharmChargesUsed' }),
  ])],
  ['charms applied to you have (\\d+)% increased effect', (num: any) => ([mod('CharmEffect', 'INC', num, { type: 'ActorCondition', actor: 'player' })])],
  // Jewels
  ['non-keystone passive skills in ([a-zA-Z ]+) radius of allocated keystone passive skills can be allocated without being connected to your tree', (_: any, radius: any) => {
    for (const [index0, info] of data.jewelRadius.entries()) {
      const index = index0 + 1;
      if (info.label.toLowerCase() === radius) {
        return [mod('AllocateFromNodeRadius', 'LIST', { from: 'Keystone', radiusIndex: index, to: ['Notable', 'Normal'] })];
      }
    }
  }],
  ['passives in radius of ([a-zA-Z\\s\']+) can be allocated without being connected to your tree', (_: any, name: any) => ([
    mod('JewelData', 'LIST', { key: 'fromNothingKeystone', value: name }),
    mod('FromNothingKeystones', 'LIST', { key: name, value: true }),
  ])],
  ['passives in radius can be allocated without being connected to your tree', [mod('JewelData', 'LIST', { key: 'intuitiveLeapLike', value: true })]],
  ['affects passives in small ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 6 })]],
  ['affects passives in medium ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 8 })]],
  ['affects passives in large ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 10 })]],
  ['affects passives in very large ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 11 })]],
  ['affects passives in massive ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 12 })]],
  ['only affects passives in very small ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 5 })]],
  ['only affects passives in small ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 6 })]],
  ['only affects passives in medium-small ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 7 })]],
  ['only affects passives in medium ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 8 })]],
  ['only affects passives in medium-large ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 9 })]],
  ['only affects passives in large ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 10 })]],
  ['only affects passives in very large ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 11 })]],
  ['only affects passives in massive ring', [mod('JewelData', 'LIST', { key: 'radiusIndex', value: 12 })]],
  ['upgrades radius to medium', [mod('JewelData', 'LIST', { key: 'timeLostJewelRadiusOverride', value: 2 })]],
  ['upgrades radius to large', [mod('JewelData', 'LIST', { key: 'timeLostJewelRadiusOverride', value: 3 })]],
  ['upgrades radius to very large', [mod('JewelData', 'LIST', { key: 'timeLostJewelRadiusOverride', value: 4 })]],
  ['non-unique time-lost jewels have (\\d+)% increased radius', (num: any) => ([mod('NonUniqueTimeLostJewelRadius', 'INC', num)])],
  ['primordial', [mod('Multiplier:PrimordialItem', 'BASE', 1)]],
  ['spectres have a base duration of (\\d+) seconds', [mod('SkillData', 'LIST', { key: 'duration', value: 6 }, { type: 'SkillName', skillName: 'Raise Spectre', includeTransfigured: true })]],
  ['flasks applied to you have (\\d+)% increased effect', (num: any) => ([mod('FlaskEffect', 'INC', num, { type: 'ActorCondition', actor: 'player' })])],
  ['flasks applied to you have (\\d+)% increased effect per level', (num: any) => ([mod('FlaskEffect', 'INC', num, { type: 'ActorCondition', actor: 'player' }, { type: 'Multiplier', var: 'Level' })])],
  ['while a unique enemy is in your presence, flasks applied to you have (\\d+)% increased effect', (num: any) => ([mod('FlaskEffect', 'INC', num, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' }, { type: 'ActorCondition', actor: 'player' })])],
  ['while a pinnacle atlas boss is in your presence, flasks applied to you have (\\d+)% increased effect', (num: any) => ([mod('FlaskEffect', 'INC', num, { type: 'ActorCondition', actor: 'enemy', var: 'PinnacleBoss' }, { type: 'ActorCondition', actor: 'player' })])],
  ['magic utility flasks applied to you have (\\d+)% increased effect', (num: any) => ([mod('MagicUtilityFlaskEffect', 'INC', num, { type: 'ActorCondition', actor: 'player' })])],
  ['flasks applied to you have (\\d+)% reduced effect', (num: any) => ([mod('FlaskEffect', 'INC', -num, { type: 'ActorCondition', actor: 'player' })])],
  ['remnants have (\\d+)% increased effect', (num: any) => ([mod('RemnantEffect', 'INC', num)])],
  ['remnants you create have (\\d+)% increased effect', (num: any) => ([mod('RemnantEffect', 'INC', num)])],
  ['(\\d+)% increased charm cooldown recovery rate', (num: any) => ([mod('CharmCooldownRecovery', 'INC', num)])],
  ['adds (\\d+) passive skills', (num: any) => ([mod('JewelData', 'LIST', { key: 'clusterJewelNodeCount', value: num })])],
  ['1 added passive skill is a jewel socket', [mod('JewelData', 'LIST', { key: 'clusterJewelSocketCount', value: 1 })]],
  ['(\\d+) added passive skills are jewel sockets', (num: any) => ([mod('JewelData', 'LIST', { key: 'clusterJewelSocketCount', value: num })])],
  ['adds (\\d+) jewel socket passive skills', (num: any) => ([mod('JewelData', 'LIST', { key: 'clusterJewelSocketCountOverride', value: num })])],
  ['adds (\\d+) small passive skills? which grants? nothing', (num: any) => ([mod('JewelData', 'LIST', { key: 'clusterJewelNothingnessCount', value: num })])],
  ['you can only socket ([a-zA-Z]+) jewels in this item', (_: any, jewelType: any) => ([
    flag('JewelSocketRestriction'),
    flag('CanSocketJewelBase' + firstToUpper(jewelType)),
  ])],
  ['added small passive skills grant nothing', [mod('JewelData', 'LIST', { key: 'clusterJewelSmallsAreNothingness', value: true })]],
  ['added small passive skills have (\\d+)% increased effect', (num: any) => ([mod('JewelData', 'LIST', { key: 'clusterJewelIncEffect', value: num })])],
  ['this jewel\'s socket has (\\d+)% increased effect per allocated passive skill between it and your class\' starting location', (num: any) => ([mod('JewelData', 'LIST', { key: 'jewelIncEffectFromClassStart', value: num })])],
  ['(\\d+)% increased effect of jewel socket passive skills containing corrupted (m?r?ag?r?i?e?c?) jewels, if not from cluster jewels', (num: any, _: any, rarity: any) => ([mod('JewelData', 'LIST', { key: 'corrupted' + firstToUpper(rarity) + 'JewelIncEffect', value: num })])],
  ['(\\d+)% increased effect of jewel socket passive skills containing corrupted (m?r?ag?r?i?e?c?) jewels', (num: any, _: any, rarity: any) => ([mod('JewelData', 'LIST', { key: 'corrupted' + firstToUpper(rarity) + 'JewelIncEffect', value: num })])],
  // Mageblood
  ['legacy of ([a-zA-Z0-9]+)', (_: any, flask: any) => ([
    mod('LegacyOf' + firstToUpper(flask), 'BASE', 1),
    flag('MagebloodEquipped'),
  ])],
  ['all mage\'s legacies have (\\d+)% increased effect per duplicate mage\'s legacy you have', (num: any) => ([mod('MagesLegacyEffect', 'INC', num)])],
  // Misc
  ['fully broken armour effects also apply to fire damage taken from hits', [flag('ArmourBreakFireDamageTaken')]],
  ['fully broken armour you inflict also increases fire damage taken from hits', [flag('ArmourBreakFireDamageTaken')]],
  ['fully broken armour you inflict also increases cold and lightning damage taken from hits', [
    flag('ArmourBreakColdDamageTaken'),
    flag('ArmourBreakLightningDamageTaken'),
  ]],
  ['can\'t use c?h?e?s?t? ?b?o?d?y? ?armour', [mod('CanNotUseBody', 'Flag', 1, { type: 'DisablesItem', slotName: 'Body Armour' })]],
  //["can't use helmets"] = { mod("CanNotUseHelmet", "Flag", 1, { type = "DisablesItem", slotName = "Helmet" }) }, -- this one does not work due to being on a passive?
  ['can\'t use helmet', [mod('CanNotUseHelmet', 'Flag', 1, { type: 'DisablesItem', slotName: 'Helmet' })]], // this is to allow for custom mod without saying the other is parsed
  ['can\'t use other rings', [mod('CanNotUseRightRing', 'Flag', 1, { type: 'DisablesItem', slotName: 'Ring 2' }, { type: 'SlotNumber', num: 1 }), mod('CanNotUseLeftRing', 'Flag', 1, { type: 'DisablesItem', slotName: 'Ring 1' }, { type: 'SlotNumber', num: 2 })]],
  ['uses both hand slots', [mod('CanNotUseRightWeapon', 'Flag', 1, { type: 'DisablesItem', slotName: 'Weapon 2' }, { type: 'SlotNumber', num: 1 }), mod('CanNotUseLeftWeapon', 'Flag', 1, { type: 'DisablesItem', slotName: 'Weapon 1' }, { type: 'SlotNumber', num: 2 })]],
  ['can\'t use flask in fifth slot', [mod('CanNotUseFifthFlask', 'Flag', 1, { type: 'DisablesItem', slotName: 'Flask 5' })]],
  ['cannot use charms', [mod('CharmLimit', 'OVERRIDE', 0)]],
  ['boneshatter has (\\d+)% chance to grant \\+1 trauma', (num: any) => ([mod('ExtraTrauma', 'BASE', num, { type: 'SkillName', skillName: 'Boneshatter', includeTransfigured: true })])],
  ['your minimum frenzy, endurance and power charges are equal to your maximum while you are stationary', [
    flag('MinimumFrenzyChargesIsMaximumFrenzyCharges', { type: 'Condition', var: 'Stationary' }),
    flag('MinimumEnduranceChargesIsMaximumEnduranceCharges', { type: 'Condition', var: 'Stationary' }),
    flag('MinimumPowerChargesIsMaximumPowerCharges', { type: 'Condition', var: 'Stationary' }),
  ]],
  ['minimum power charges equal to maximum while stationary', [flag('MinimumPowerChargesIsMaximumPowerCharges', { type: 'Condition', var: 'Stationary' })]],
  ['minimum frenzy charges equal to maximum while stationary', [flag('MinimumFrenzyChargesIsMaximumFrenzyCharges', { type: 'Condition', var: 'Stationary' })]],
  ['minimum endurance charges equal to maximum while stationary', [flag('MinimumEnduranceChargesIsMaximumEnduranceCharges', { type: 'Condition', var: 'Stationary' })]],
  ['count as having maximum number of power charges', [flag('HaveMaximumPowerCharges')]],
  ['count as having maximum number of frenzy charges', [flag('HaveMaximumFrenzyCharges')]],
  ['count as having maximum number of endurance charges', [flag('HaveMaximumEnduranceCharges')]],
  ['quarterstaff skills that consume power charges count as consuming an additional power charge', [
    mod('Multiplier:ExtraConsumablePowerCharges', 'BASE', 1, undefined, ModFlag.Attack, 0n, { type: 'Condition', var: 'UsingQuarterstaff' }),
  ]],
  ['leftmost (\\d+) magic utility flasks constantly apply their flask effects to you', (num: any) => ([mod('ActiveMagicUtilityFlasks', 'BASE', num)])],
  ['marauder: melee skills have (\\d+)% increased area of effect', (num: any) => ([mod('AreaOfEffect', 'INC', num, { type: 'Condition', var: 'ConnectedToMarauderStart' }, { type: 'SkillType', skillType: SkillType.Melee })])],
  ['intelligence provides no bonus to energy shield', [flag('NoIntBonusToES')]],
  ['intelligence provides no inherent bonus to energy shield', [flag('NoIntBonusToES')]],
  ['gain accuracy rating equal to your intelligence', [mod('Accuracy', 'BASE', 1, { type: 'PerStat', stat: 'Int' })]],
  ['intelligence is added to accuracy rating with wands', [mod('Accuracy', 'BASE', 1, undefined, ModFlag.Wand, { type: 'PerStat', stat: 'Int' })]],
  ['dexterity\'s accuracy bonus instead grants \\+(\\d+) to accuracy rating per dexterity', (num: any) => ([mod('DexAccBonusOverride', 'OVERRIDE', num)])],
  ['(\\d+)% increased accuracy rating against enemies you mark', (num: any) => ([mod('AccuracyVsEnemy', 'INC', num, { type: 'ActorCondition', actor: 'enemy', var: 'Marked' })])],
  ['(\\d+)% more accuracy rating against enemies you mark', (num: any) => ([mod('AccuracyVsEnemy', 'MORE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Marked' })])],
  ['\\+(\\d+) to accuracy against bleeding enemies', (num: any) => ([mod('AccuracyVsEnemy', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Bleeding' })])],
  ['y?o?u? ?cannot recover energy shield to above armour', [flag('ArmourESRecoveryCap')]],
  ['cannot recover energy shield to above evasion rating', [flag('EvasionESRecoveryCap')]],
  ['warcries empower (\\d+) additional attacks?', (num: any) => ([mod('ExtraEmpoweredAttacks', 'BASE', num)])],
  ['warcries empower an additional attack', (num: any) => ([mod('ExtraEmpoweredAttacks', 'BASE', 1)])],
  ['warcries have (\\d+)% chance to empower (\\d+) additional attacks?', (num: any, _: any, varName: any) => ([mod('ExtraEmpoweredAttacks', 'BASE', (num * varName / 100))])],
  ['skills deal (\\d+)% more damage for each warcry exerting them', (num: any) => ([mod('EchoesExertAverageIncrease', 'MORE', num, undefined)])],
  ['iron reflexes while stationary', [mod('Keystone', 'LIST', 'Iron Reflexes', { type: 'Condition', var: 'Stationary' })]],
  ['you have iron reflexes while at maximum frenzy charges', [mod('Keystone', 'LIST', 'Iron Reflexes', { type: 'StatThreshold', stat: 'FrenzyCharges', thresholdStat: 'FrenzyChargesMax' })]],
  ['you have zealot\'s oath if you haven\'t been hit recently', [mod('Keystone', 'LIST', 'Zealot\'s Oath', { type: 'Condition', var: 'BeenHitRecently', neg: true })]],
  ['deal no physical damage', [flag('DealNoPhysical')]],
  ['deal no cold damage', [flag('DealNoCold')]],
  ['deal no fire damage', [flag('DealNoFire')]],
  ['deal no lightning damage', [flag('DealNoLightning')]],
  ['deal no elemental damage', [flag('DealNoLightning'), flag('DealNoCold'), flag('DealNoFire')]],
  ['deal no chaos damage', [flag('DealNoChaos')]],
  ['you deal no damage over time', [flag('DealNoDamageOverTime')]],
  ['deal no damage', [flag('DealNoLightning'), flag('DealNoCold'), flag('DealNoFire'), flag('DealNoChaos'), flag('DealNoPhysical')]],
  ['you can\'t deal damage with skills yourself', [
    flag('DealNoLightning', { type: 'SkillType', skillTypeList: [SkillType.SummonsTotem, SkillType.RemoteMined, SkillType.Trapped], neg: true }, { type: 'Condition', var: 'usedByMirage', neg: true }),
    flag('DealNoCold', { type: 'SkillType', skillTypeList: [SkillType.SummonsTotem, SkillType.RemoteMined, SkillType.Trapped], neg: true }, { type: 'Condition', var: 'usedByMirage', neg: true }),
    flag('DealNoFire', { type: 'SkillType', skillTypeList: [SkillType.SummonsTotem, SkillType.RemoteMined, SkillType.Trapped], neg: true }, { type: 'Condition', var: 'usedByMirage', neg: true }),
    flag('DealNoChaos', { type: 'SkillType', skillTypeList: [SkillType.SummonsTotem, SkillType.RemoteMined, SkillType.Trapped], neg: true }, { type: 'Condition', var: 'usedByMirage', neg: true }),
    flag('DealNoPhysical', { type: 'SkillType', skillTypeList: [SkillType.SummonsTotem, SkillType.RemoteMined, SkillType.Trapped], neg: true }, { type: 'Condition', var: 'usedByMirage', neg: true }),
  ]],
  ['deal no non-elemental damage', [flag('DealNoPhysical'), flag('DealNoChaos')]],
  ['deal no non-lightning damage', [flag('DealNoPhysical'), flag('DealNoCold'), flag('DealNoFire'), flag('DealNoChaos')]],
  ['deal no non-physical damage', [flag('DealNoLightning'), flag('DealNoCold'), flag('DealNoFire'), flag('DealNoChaos')]],
  ['cannot deal non-chaos damage', [flag('DealNoPhysical'), flag('DealNoCold'), flag('DealNoFire'), flag('DealNoLightning')]],
  ['deal no physical or elemental damage', [flag('DealNoPhysical'), flag('DealNoCold'), flag('DealNoFire'), flag('DealNoLightning')]],
  ['deal no damage when not on low life', [
    flag('DealNoLightning', { type: 'Condition', var: 'LowLife', neg: true }),
    flag('DealNoCold', { type: 'Condition', var: 'LowLife', neg: true }),
    flag('DealNoFire', { type: 'Condition', var: 'LowLife', neg: true }),
    flag('DealNoChaos', { type: 'Condition', var: 'LowLife', neg: true }),
    flag('DealNoPhysical', { type: 'Condition', var: 'LowLife', neg: true }),
  ]],
  ['your curses can apply to hexproof enemies', [flag('CursesIgnoreHexproof')]],
  ['your hexes can affect hexproof enemies', [flag('CursesIgnoreHexproof')]],
  ['([a-zA-Z\\s]+) can affect hexproof enemies', (_: any, name: any) => ([
    mod('SkillData', 'LIST', { key: 'ignoreHexproof', value: true }, { type: 'SkillId', skillId: gemIdLookup[name] }),
  ])],
  ['hexes from socketed skills can apply (\\d) additional curses', (num: any) => ([mod('SocketedCursesHexLimitValue', 'BASE', num), flag('SocketedCursesAdditionalLimit', { type: 'SocketedIn', slotName: '{SlotName}' })])],
  // This is being changed from ignoreHexLimit to SocketedCursesAdditionalLimit due to patch 3.16.0, which states that legacy versions "will be affected by this Curse Limit change,
  // though they will only have 20% less Curse Effect of Curses triggered with Summon Doedre’s Effigy."
  // Legacy versions will still show that "Hexes from Socketed Skills ignore Curse limit", but will instead have an internal limit of 5 to match the current functionality.
  ['hexes from socketed skills ignore curse limit', (num: any) => ([mod('SocketedCursesHexLimitValue', 'BASE', 5), flag('SocketedCursesAdditionalLimit', { type: 'SocketedIn', slotName: '{SlotName}' })])],
  ['reserves (\\d+)% of life', (num: any) => ([mod('ExtraLifeReserved', 'BASE', num)])],
  ['(\\d+)% of cold damage taken as lightning', (num: any) => ([mod('ColdDamageTakenAsLightning', 'BASE', num)])],
  ['(\\d+)% of fire damage taken as lightning', (num: any) => ([mod('FireDamageTakenAsLightning', 'BASE', num)])],
  ['(\\d+)% of non-fire damage is taken as fire damage', (num: any) => ([
    mod('PhysicalDamageTakenAsFire', 'BASE', num),
    mod('ColdDamageTakenAsFire', 'BASE', num),
    mod('LightningDamageTakenAsFire', 'BASE', num),
    mod('ChaosDamageTakenAsFire', 'BASE', num),
  ])],
  ['(\\d+)% of fire and lightning damage from hits taken as cold damage during effect', (num: any) => ([
    mod('FireDamageFromHitsTakenAsCold', 'BASE', num, { type: 'Condition', var: 'UsingFlask' }),
    mod('LightningDamageFromHitsTakenAsCold', 'BASE', num, { type: 'Condition', var: 'UsingFlask' }),
  ])],
  ['(\\d+)% of physical damage from hits taken as damage of a random element', (num: any) => ([
    mod('PhysicalDamageFromHitsTakenAsFire', 'BASE', num / 3),
    mod('PhysicalDamageFromHitsTakenAsCold', 'BASE', num / 3),
    mod('PhysicalDamageFromHitsTakenAsLightning', 'BASE', num / 3),
  ])],
  ['equipment and skill gems have (\\d+)% reduced attribute requirements', (num: any) => ([mod('GlobalAttributeRequirements', 'INC', -num)])],
  ['equipment and skill gems have (\\d+)% increased attribute requirements', (num: any) => ([mod('GlobalAttributeRequirements', 'INC', num)])],
  ['skill gems have (\\d+)% more attribute requirements', (num: any) => ([mod('GlobalGemAttributeRequirements', 'MORE', num)])],
  ['skill gems have no attribute requirements', (num: any) => ([mod('GlobalGemAttributeRequirements', 'MORE', -100)])],
  ['equipment has no attribute requirements', [mod('GlobalItemAttributeRequirements', 'MORE', -100)]],
  ['triple attribute requirements of martial weapons', () => ([mod('GlobalWeaponAttributeRequirements', 'MORE', 200)])],
  ['martial weapons have (\\d+)% reduced attribute requirements', (num: any) => ([mod('GlobalWeaponAttributeRequirements', 'INC', -num)])],
  ['martial weapons have (\\d+)% increased attribute requirements', (num: any) => ([mod('GlobalWeaponAttributeRequirements', 'INC', num)])],
  ['strength can satisfy other attribute requirements of melee weapons and melee skills', [flag('StrengthSatisfiesMeleeWeaponsAndSkills')]],
  ['mana reservation of herald skills is always (\\d+)%', (num: any) => ([mod('SkillData', 'LIST', { key: 'ManaReservationPercentForced', value: num }, { type: 'SkillType', skillType: SkillType.Herald })])],
  ['([a-zA-Z\\s]+) reserves no mana', (_: any, name: any) => ([
    mod('SkillData', 'LIST', { key: 'manaReservationFlat', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'lifeReservationFlat', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'manaReservationPercent', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'lifeReservationPercent', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
  ])],
  ['([a-zA-Z\\s]+) has no reservation', (_: any, name: any) => ([
    mod('SkillData', 'LIST', { key: 'manaReservationFlat', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'lifeReservationFlat', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'manaReservationPercent', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'lifeReservationPercent', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
  ])],
  ['([a-zA-Z\\s]+) has no reservation if cast as an aura', (_: any, name: any) => ([
    mod('SkillData', 'LIST', { key: 'manaReservationFlat', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Aura }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'lifeReservationFlat', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Aura }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'manaReservationPercent', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Aura }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'lifeReservationPercent', value: 0 }, { type: 'SkillId', skillId: gemIdLookup[name] }, { type: 'SkillType', skillType: SkillType.Aura }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
  ])],
  ['banner skills reserve no mana', [
    mod('SkillData', 'LIST', { key: 'manaReservationPercent', value: 0 }, { type: 'SkillType', skillType: SkillType.Banner }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'lifeReservationPercent', value: 0 }, { type: 'SkillType', skillType: SkillType.Banner }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
  ]],
  ['banner skills have no reservation', [
    mod('SkillData', 'LIST', { key: 'manaReservationPercent', value: 0 }, { type: 'SkillType', skillType: SkillType.Banner }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
    mod('SkillData', 'LIST', { key: 'lifeReservationPercent', value: 0 }, { type: 'SkillType', skillType: SkillType.Banner }, { type: 'SkillType', skillType: SkillType.Blessing, neg: true }),
  ]],
  ['skills reserve (\\d+)% less (.+)', (num: any, _: any, resource: any) => ([mod((' ' + resource).replace(/[^a-zA-Z0-9][a-z]/g, upper).slice(1) + 'Reserved', 'MORE', -num)])],
  ['minions have (\\d+)% reduced reservation', (num: any) => ([mod('Reserved', 'INC', -num, { type: 'SkillType', skillType: SkillType.Minion })])],
  ['companions have (\\d+)% reduced reservation', (num: any) => ([mod('Reserved', 'INC', -num, { type: 'SkillType', skillType: SkillType.CreatesCompanion })])],
  ['undead minions have (\\d+)% reduced reservation', (num: any) => ([mod('Reserved', 'INC', -num, { type: 'SkillType', skillType: SkillType.CreatesUndeadMinion })])],
  ['(\\d+)% increased reservation efficiency of skills which create undead minions', (num: any) => ([mod('ReservationEfficiency', 'INC', num, { type: 'SkillType', skillType: SkillType.CreatesUndeadMinion })])],
  ['(\\d+)% reduced reservation efficiency of skills which create undead minions', (num: any) => ([mod('ReservationEfficiency', 'INC', -num, { type: 'SkillType', skillType: SkillType.CreatesUndeadMinion })])],
  ['placed banners also grant (\\d+)% increased attack damage to you and allies', (num: any) => ([mod('ExtraAuraEffect', 'LIST', { mod: mod('Damage', 'INC', num, undefined, ModFlag.Attack) }, { type: 'Condition', var: 'BannerPlanted' }, { type: 'SkillType', skillType: SkillType.Banner })])],
  ['banners also cause enemies to take (\\d+)% increased damage', (num: any) => ([mod('ExtraAuraDebuffEffect', 'LIST', { mod: mod('DamageTaken', 'INC', num, { type: 'GlobalEffect', effectType: 'AuraDebuff', unscalable: true }) }, { type: 'Condition', var: 'BannerPlanted' }, { type: 'SkillType', skillType: SkillType.Banner })])],
  ['dread banner grants an additional \\+(\\d+) to maximum fortification when placing the banner', (num: any) => ([mod('ExtraSkillMod', 'LIST', { mod: mod('MaximumFortification', 'BASE', num, { type: 'GlobalEffect', effectType: 'Buff' }) }, { type: 'Condition', var: 'BannerPlanted' }, { type: 'SkillName', skillName: 'Dread Banner' })])],
  ['all attacks count as empowered attacks', [
    flag('Condition:Empowered', undefined, ModFlag.Attack),
    flag('MaxEmpoweredUptimeRatio', undefined, ModFlag.Attack),
  ]],
  ['cannot use warcries', [flag('DisableSkill', { type: 'SkillType', skillType: SkillType.Warcry })]],
  ['cannot use shield skills', [flag('DisableSkill', { type: 'SkillType', skillType: SkillType.RequiresShield })]],
  ['cannot use projectile attacks', [flag('DisableSkill', { type: 'SkillType', skillType: SkillType.Attack }, { type: 'SkillType', skillType: SkillType.Projectile })]],
  ['your aura skills are disabled', [flag('DisableSkill', { type: 'SkillType', skillType: SkillType.Aura })]],
  ['your blessing skills are disabled', [flag('DisableSkill', { type: 'SkillType', skillType: SkillType.Blessing })]],
  ['your spells are disabled', [flag('DisableSkill', { type: 'SkillType', skillType: SkillType.Spell })]],
  ['your travel skills are disabled', [flag('DisableSkill', { type: 'SkillType', skillType: SkillType.Travel })]],
  ['aura skills other than ([a-zA-Z\\s]+) are disabled', (_: any, name: any) => ([
    flag('DisableSkill', { type: 'SkillType', skillType: SkillType.Aura }, { type: 'SkillType', skillType: SkillType.RemoteMined, neg: true }),
    flag('EnableSkill', { type: 'SkillName', skillName: name }),
  ])],
  ['travel skills other than ([a-zA-Z\\s]+) are disabled', (_: any, name: any) => ([
    flag('DisableSkill', { type: 'SkillType', skillType: SkillType.Travel }),
    flag('EnableSkill', { type: 'SkillId', skillId: gemIdLookup[name] }),
  ])],
  ['while in her embrace, take ([\\d.]+)% of your total maximum life and energy shield as fire damage per second per level', (num: any) => ([
    mod('FireDegen', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'Multiplier', var: 'Level' }, { type: 'Condition', var: 'HerEmbrace' }),
    mod('FireDegen', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num }, { type: 'Multiplier', var: 'Level' }, { type: 'Condition', var: 'HerEmbrace' }),
  ])],
  ['gain her embrace for \\d+ seconds when you ignite an enemy', [flag('Condition:CanGainHerEmbrace')]],
  ['when you cast a spell, sacrifice all mana to gain added maximum lightning damage equal to (\\d+)% of sacrificed mana for 4 seconds', (num: any) => ([
    flag('Condition:HaveManaStorm'),
    mod('LightningMax', 'BASE', 1, { type: 'PercentStat', stat: 'ManaUnreserved', percent: num }, { type: 'Condition', var: 'SacrificeManaForLightning' }),
  ])],
  ['attacks with this weapon have added maximum lightning damage equal to (\\d+)% of your energy shield', (num: any) => ([ // typo never existed except in some items generated by PoB
    mod('LightningMax', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num }, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['attacks with this weapon have added maximum lightning damage equal to (\\d+)% of your maximum energy shield', (num: any) => ([
    mod('LightningMax', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num }, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['adds (\\d+)% of your maximum energy shield as cold damage to attacks with this weapon', (num: any) => ([
    mod('ColdMin', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num }, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
    mod('ColdMax', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num }, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['attacks with this weapon have added maximum lightning damage equal to (\\d+)% of player\'?s? maximum energy shield', (num: any) => ([
    mod('LightningMax', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShield', percent: num, actor: 'parent' }, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['adds (\\d+)% of your maximum mana as fire damage to attacks with this weapon', (num: any) => ([
    mod('FireMin', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num }, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
    mod('FireMax', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num }, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['gain added chaos damage equal to (\\d+)% of ward', (num: any) => ([
    mod('ChaosMin', 'BASE', 1, { type: 'PercentStat', stat: 'Ward', percent: num }),
    mod('ChaosMax', 'BASE', 1, { type: 'PercentStat', stat: 'Ward', percent: num }),
  ])],
  ['spells deal added chaos damage equal to (\\d+)% of your maximum life', (num: any) => ([
    mod('ChaosMin', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'SkillType', skillType: SkillType.Spell }),
    mod('ChaosMax', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'SkillType', skillType: SkillType.Spell }),
  ])],
  ['attacks have added ([a-zA-Z]+) damage equal to (\\d+)% of maximum life', (_: any, dmgType: any, num: any) => {
    const damageType = firstToUpper(dmgType);
    return [
      mod(damageType + 'Min', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: tonumber(num) }, { type: 'SkillType', skillType: SkillType.Attack }),
      mod(damageType + 'Max', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: tonumber(num) }, { type: 'SkillType', skillType: SkillType.Attack }),
    ];
  }],
  ['every 16 seconds you gain iron reflexes for 8 seconds', [
    flag('Condition:HaveArborix'),
  ]],
  ['every 16 seconds you gain elemental overload for 8 seconds', [
    flag('Condition:HaveAugyre'),
  ]],
  ['every 8 seconds, gain avatar of fire for 4 seconds', [
    flag('Condition:HaveVulconus'),
  ]],
  ['gain 0% to 40% increased movement speed at random when hit, until hit again', [
    flag('Condition:HaveGamblesprint'),
  ]],
  ['attribute requirements can be satisfied by (\\d+)% of omniscience', (num: any) => ([
    mod('OmniAttributeRequirements', 'INC', num),
    flag('OmniscienceRequirements'),
  ])],
  ['inherent bonuses from intelligence, strength and dexterity are doubled', [flag('DoubledInherentAttributeBonuses')]],
  ['inherent bonuses gained from attributes are doubled', [flag('DoubledInherentAttributeBonuses')]],
  ['you have far shot while you do not have iron reflexes', [flag('FarShot', { neg: true, type: 'Condition', var: 'HaveIronReflexes' })]],
  ['you have resolute technique while you do not have elemental overload', [mod('Keystone', 'LIST', 'Resolute Technique', { neg: true, type: 'Condition', var: 'HaveElementalOverload' })]],
  ['hits ignore enemy monster fire resistance while you are ignited', [flag('IgnoreFireResistance', { type: 'Condition', var: 'Ignited' })]],
  ['hits ignore enemy fire resistance', [flag('IgnoreFireResistance')]],
  ['hits ignore enemy cold resistance', [flag('IgnoreColdResistance')]],
  ['hits ignore enemy lightning resistance', [flag('IgnoreLightningResistance')]],
  ['your hits can\'t be evaded by blinded enemies', [flag('CannotBeEvaded', { type: 'ActorCondition', actor: 'enemy', var: 'Blinded' })]],
  ['your hits cannot be evaded by pinned enemies', [flag('CannotBeEvaded', { type: 'ActorCondition', actor: 'enemy', var: 'Pinned' })]],
  ['your hits cannot be evaded by heavy stunned enemies', [flag('CannotBeEvaded', { type: 'ActorCondition', actor: 'enemy', var: 'HeavyStunned' })]],
  ['cannot immobilise enemies', [
    flag('CannotElectrocute'),
    flag('CannotFreeze'),
    flag('CannotHeavyStun'),
    flag('CannotPin'),
  ]],
  ['immobilise enemies at (\\d+)% buildup instead of (\\d+)%', (num: any) => ([
    mod('EnemyModifier', 'LIST', { mod: mod('PoiseThreshold', 'MORE', (num - 100)) }),
  ])],
  ['the effect of blind on you is reversed', [flag('BlindEffectReversed')]],
  ['blind does not affect your chance to hit', [flag('IgnoreBlindHitChance')]],
  ['enemies blinded by you while you are blinded have malediction', [mod('EnemyModifier', 'LIST', { mod: flag('HasMalediction', { type: 'Condition', var: 'Blinded' }) }, { type: 'Condition', var: 'Blinded' }, { type: 'Condition', var: 'CannotBeBlinded', neg: true })]],
  ['enemies blinded by you have malediction', [mod('EnemyModifier', 'LIST', { mod: flag('HasMalediction', { type: 'Condition', var: 'Blinded' }) })]],
  ['skills which throw traps have blood magic', [flag('CostLifeInsteadOfMana', { type: 'SkillType', skillType: SkillType.Trapped })]],
  ['skills which throw traps cost life instead of mana', [flag('CostLifeInsteadOfMana', { type: 'SkillType', skillType: SkillType.Trapped })]],
  ['strength provides no bonus to maximum life', [flag('NoStrBonusToLife')]],
  ['strength provides no inherent bonus to maximum life', [flag('NoStrBonusToLife')]],
  ['gain no inherent bonus from strength', [flag('NoStrBonusToLife')]],
  ['intelligence provides no bonus to maximum mana', [flag('NoIntBonusToMana')]],
  ['intelligence provides no inherent bonus to maximum mana', [flag('NoIntBonusToMana')]],
  ['gain no inherent bonus from intelligence', [flag('NoIntBonusToMana')]],
  ['strength\'s inherent bonus is (\\d+)% increased energy shield per (\\d+) strength instead', (num: any, _: any, stat: any) => ([
    mod('EnergyShield', 'INC', num, { type: 'PerStat', stat: 'Str', div: tonumber(stat) }),
    flag('NoStrBonusToLife'),
  ])],
  ['dexterity\'s inherent bonus is (\\d+)% increased armour per (\\d+) dexterity instead', (num: any, _: any, stat: any) => ([
    mod('Armour', 'INC', num, { type: 'PerStat', stat: 'Dex', div: tonumber(stat) }),
    flag('NoDexBonusToAccuracy'),
  ])],
  ['intelligence\'s inherent bonus is (\\d+)% increased evasion rating per (\\d+) intelligence instead', (num: any, _: any, stat: any) => ([
    mod('Evasion', 'INC', num, { type: 'PerStat', stat: 'Int', div: tonumber(stat) }),
    flag('NoIntBonusToMana'),
  ])],
  ['with a ghastly eye jewel socketed, minions have \\+(\\d+) to accuracy rating', (num: any) => ([mod('MinionModifier', 'LIST', { mod: mod('Accuracy', 'BASE', num) }, { type: 'Condition', var: 'HaveGhastlyEyeJewelIn{SlotName}' })])],
  ['with a hypnotic eye jewel socketed, gain arcane surge on hit with spells', (num: any) => ([flag('Condition:ArcaneSurge', { type: 'Condition', var: 'HitSpellRecently' }, { type: 'Condition', var: 'HaveHypnoticEyeJewelIn{SlotName}' })])],
  ['gain \\d+ rage on critical hit with attacks, no more than once every [\\d.]+ seconds', [
    flag('Condition:CanGainRage'),
  ]],
  ['warcry skills\' cooldown time is (\\d+) seconds', (num: any) => ([mod('CooldownRecovery', 'OVERRIDE', num, undefined, 0n, KeywordFlag.Warcry)])],
  ['warcry skills have (\\+\\d+) seconds to cooldown', (num: any) => ([mod('CooldownRecovery', 'BASE', num, undefined, 0n, KeywordFlag.Warcry)])],
  ['(\\d+)% increased total power counted by warcries', (num: any) => ([mod('WarcryPower', 'INC', num)])],
  ['warcries have a minimum of (\\d+) power', (num: any) => ([mod('MinimumWarcryPower', 'BASE', num)])],
  ['stance skills have (\\+\\d+) seconds to cooldown', (num: any) => ([mod('CooldownRecovery', 'BASE', num, { type: 'SkillType', skillType: SkillType.Stance })])],
  ['skills have -([\\d.]+) seconds to cooldown', (num: any) => ([mod('CooldownRecoveryFromTemporalis', 'BASE', -num)])],
  ['using warcries is instant', [flag('InstantWarcry')]],
  ['attacks with axes or swords grant (\\d+) rage on hit, no more than once every second', [
    flag('Condition:CanGainRage', { type: 'Condition', varList: ['UsingAxe', 'UsingSword'] }),
  ]],
  ['regenerate (\\d+) rage per second for every (\\d+) life recovery per second from regeneration', (num: any, _: any, div: any) => ([
    mod('RageRegen', 'BASE', num, { type: 'PercentStat', stat: 'LifeRegen', percent: tonumber(num / div * 100) }),
    flag('Condition:CanGainRage'),
  ])],
  ['regenerate (\\d+) rage per second', (num: any) => ([
    mod('RageRegen', 'BASE', num),
    flag('Condition:CanGainRage'),
  ])],
  ['your maximum energy shield is equal to (\\d+)% of your strength', (n: any) => ([mod('EnergyShield', 'OVERRIDE', 1, { type: 'PercentStat', stat: 'Str', percent: n })])],
  ['maximum energy shield cannot be converted', [flag('EnergyShieldCannotBeConverted')]],
  ['when you lose temporal chains you gain maximum rage', [flag('Condition:CanGainRage')]],
  ['with a murderous eye jewel socketed, melee attacks grant (\\d+) rage on hit, no more than once every second', [flag('Condition:CanGainRage', { type: 'Condition', var: 'HaveMurderousEyeJewelIn{SlotName}' })]],
  ['gain \\d+ rage after spending a total of \\d+ mana', [flag('Condition:CanGainRage')]],
  ['rage grants cast speed instead of attack speed', [flag('Condition:RageCastSpeed')]],
  ['rage grants spell damage instead of attack damage', [flag('Condition:RageSpellDamage')]],
  ['inherent loss of rage is (\\d+)% slower', (num: any) => ([mod('InherentRageLoss', 'INC', -num)])],
  ['inherent loss of rage is (\\d+)% faster', (num: any) => ([mod('InherentRageLoss', 'INC', num)])],
  ['no inherent loss of rage', [flag('InherentRageLossIsPrevented')]],
  ['no inherent loss of rage during effect', [flag('InherentRageLossIsPrevented', { type: 'Condition', var: 'UsingFlask' })]],
  ['inherent rage loss starts (\\d+) seconds? later', (num: any) => ([mod('InherentRageLossDelay', 'BASE', num)])],
  ['your critical damage bonus is (\\d+)%', (num: any) => ([mod('CritMultiplier', 'OVERRIDE', num)])],
  ['base critical hit chance for attacks with weapons is ([\\d.]+)%', (num: any) => ([mod('WeaponBaseCritChance', 'OVERRIDE', num)])],
  ['base critical hit chance of spells is the critical hit chance of y?o?u?r? ?main hand weapon', [flag('BaseCritFromMainHand', undefined, ModFlag.Spell)]], // old wordings
  ['base critical hit chance for spells is (\\d+)%', (num: any) => ([mod('CritChanceBase', 'OVERRIDE', num, { type: 'SkillType', skillType: SkillType.Spell })])],
  ['base spell critical hit chance of spells is equal to that of main hand weapon', [flag('BaseCritFromMainHand', undefined, ModFlag.Spell)]],
  ['critical hit chance is (\\d+)% for hits with this weapon', (num: any) => ([mod('CritChance', 'OVERRIDE', num, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack })])],
  ['hits with this weapon have \\+(\\d+)% to critical damage bonus per enemy power', (num: any) => ([mod('CritMultiplier', 'BASE', num, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }, { type: 'Multiplier', var: 'EnemyPower' })])],
  ['maximum critical hit chance is (\\d+)%', (num: any) => ([
    mod('CritChanceCap', 'OVERRIDE', num),
  ])],
  ['allocates (.+) if you have the matching modifiers? on forbidden (.+)', (_: any, ascendancy: any, side: any) => ([mod('GrantedAscendancyNode', 'LIST', { side: side, name: ascendancy })])],
  ['allocates (\\d+) sinister jewel sockets?', (num: any) => ([mod('GrantedPassive', 'LIST', { type: 'SinisterJewelSockets', count: num })])],
  ['allocates (.+)', (_: any, passive: any) => ([mod('GrantedPassive', 'LIST', passive)])],
  ['battlemage', [flag('Battlemage'), mod('MainHandWeaponDamageAppliesToSpells', 'MAX', 100)]],
  ['transfiguration of body', [flag('TransfigurationOfBody')]],
  ['transfiguration of mind', [flag('TransfigurationOfMind')]],
  ['transfiguration of soul', [flag('TransfigurationOfSoul')]],
  ['enemies have -(\\d+)% to total physical damage reduction against your hits', (num: any) => ([
    mod('EnemyPhysicalDamageReduction', 'BASE', -num),
  ])],
  ['enemies you impale have -(\\d+)% to total physical damage reduction against impale hits', (num: any) => ([
    mod('EnemyImpalePhysicalDamageReduction', 'BASE', -num),
  ])],
  ['hits with this weapon overwhelm (\\d+)% physical damage reduction', (num: any) => ([
    mod('EnemyPhysicalDamageReduction', 'BASE', -num, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['overwhelm (\\d+)% physical damage reduction', (num: any) => ([
    mod('EnemyPhysicalDamageReduction', 'BASE', -num),
  ])],
  ['hits have (\\d+)% chance to ignore enemy physical damage reduction', (num: any) => ([
    mod('ChanceToIgnoreEnemyPhysicalDamageReduction', 'BASE', num),
  ])],
  ['hits with this weapon have (\\d+)% chance to ignore enemy physical damage reduction', (num: any) => ([
    mod('ChanceToIgnoreEnemyPhysicalDamageReduction', 'BASE', num, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['hits with this weapon ignore enemy physical damage reduction', (num: any) => ([
    mod('ChanceToIgnoreEnemyPhysicalDamageReduction', 'BASE', 100, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['hits against you overwhelm (\\d+)% of physical damage reduction', (num: any) => ([
    mod('EnemyPhysicalOverwhelm', 'BASE', num),
  ])],
  ['impale damage dealt to enemies impaled by you overwhelms (\\d+)% physical damage reduction', (num: any) => ([
    mod('EnemyImpalePhysicalDamageReduction', 'BASE', -num),
  ])],
  ['impale damage dealt to enemies impaled by you ignores enemy physical damage reduction', [
    flag('IgnoreEnemyImpalePhysicalDamageReduction'),
  ]],
  ['nearby enemies are crushed while you have ?a?t? least (\\d+) rage', (num: any) => ([
    // MultiplierThreshold is on RageStacks because Rage is only set in CalcPerform if Condition:CanGainRage is true, Bear's Girdle does not flag CanGainRage
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Crushed') }, { type: 'MultiplierThreshold', var: 'RageStack', threshold: num }),
  ])],
  ['you are crushed', [flag('Condition:Crushed')]],
  ['nearby enemies are crushed', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:Crushed') })]],
  ['crush enemies on hit with maces and sceptres', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:Crushed') }, { type: 'Condition', var: 'UsingMace' })]],
  ['crushes enemies on hit', [mod('EnemyModifier', 'LIST', { mod: flag('Condition:Crushed') })]],
  ['you have fungal ground around you while stationary', [
    mod('ExtraAura', 'LIST', { mod: mod('ChaosResist', 'BASE', 25) }, { type: 'Condition', varList: ['OnFungalGround', 'Stationary'] }),
    mod('EnemyModifier', 'LIST', { mod: mod('ChaosResist', 'BASE', -10) }, { type: 'ActorCondition', actor: 'enemy', varList: ['OnFungalGround', 'Stationary'] }),
    mod('EnemyModifier', 'LIST', { mod: mod('ElementalResist', 'BASE', -10) }, { type: 'ActorCondition', actor: 'enemy', varList: ['OnFungalGround', 'Stationary'] }),
  ]],
  ['create fungal ground instead of consecrated ground', [
    flag('Condition:CreateFungalGround'),
  ]],
  ['create profane ground instead of consecrated ground', [
    flag('Condition:CreateProfaneGround'),
  ]],
  ['(\\d+)% chance to create profane ground on critical hit if intelligence is your highest attribute', [
    flag('Condition:CreateProfaneGround', { type: 'Condition', var: 'IntHighestAttribute' }),
  ]],
  ['consecrated path and purifying flame create profane ground instead of consecrated ground', [
    flag('Condition:CreateProfaneGround'),
  ]],
  ['you have consecrated ground around you while stationary if strength is your highest attribute', [
    flag('Condition:OnConsecratedGround', { type: 'Condition', var: 'StrHighestAttribute' }, { type: 'Condition', var: 'Stationary' }),
  ]],
  ['enemies have no critical damage bonus for \\d+ seconds after you blind them', [mod('ReduceCritExtraDamage', 'BASE', 100, { type: 'ActorCondition', actor: 'enemy', var: 'Blinded' })]],
  ['you count as dual wielding while you are unencumbered', [flag('Condition:DualWielding', { type: 'Condition', var: 'Unencumbered' })]],
  ['can attack as though using a quarterstaff while both of your hand slots are empty unarmed attacks that would use your quarterstaff\'s damage gain: physical damage based on their skill level (\\d+)% more attack speed per (\\d+) item evasion rating on equipped armour items \\+(\\d+\\.?\\d*)% to critical hit chance per (\\d+) item energy shield on equipped armour items', (asNum: any, _: any, evNum: any, critNum: any, esNum: any) => ([
    mod('Speed', 'MORE', tonumber(asNum), undefined, ModFlag.Attack, { type: 'Condition', var: 'HollowPalm' }, { type: 'PerStat', stat: 'EvasionOnAllArmourItems', div: tonumber(evNum) }),
    mod('CritChance', 'BASE', tonumber(critNum), undefined, ModFlag.Attack, { type: 'Condition', var: 'HollowPalm' }, { type: 'PerStat', stat: 'EnergyShieldOnAllArmourItems', div: tonumber(esNum) }),
  ])],
  ['can attack as though using a quarterstaff while both of your hand slots are empty unarmed attacks that would use an equipped quarterstaff\'s damage have: base unarmed physical damage replaced with damage based on their skill level (\\d+)% more attack speed per (\\d+) item evasion on equipped armour items \\+(\\d+\\.?\\d*)% to critical hit chance per (\\d+) item energy shield on equipped armour items', (asNum: any, _: any, evNum: any, critNum: any, esNum: any) => ([
    mod('Speed', 'MORE', tonumber(asNum), undefined, ModFlag.Attack, { type: 'Condition', var: 'HollowPalm' }, { type: 'PerStat', stat: 'EvasionOnAllArmourItems', div: tonumber(evNum) }),
    mod('CritChance', 'BASE', tonumber(critNum), undefined, ModFlag.Attack, { type: 'Condition', var: 'HollowPalm' }, { type: 'PerStat', stat: 'EnergyShieldOnAllArmourItems', div: tonumber(esNum) }),
  ])],
  // Facebreaker (and its Fire variant): the gloves grant base weapon damage that empty-handed One Hand Mace attacks use.
  // The base damage is stored separately and copied onto the attack source when a compatible skill uses the item damage.
  // "Boss's Face Broken" is a stacking counter exposed through the Configuration tab (Multiplier:BossFaceBroken).
  ['has (\\d+) to (\\d+) ([a-zA-Z]+) damage, \\+(\\d+) to \\+(\\d+) per boss\'s face broken', (min: any, _: any, max: any, dmgType: any, perMin: any, perMax: any) => {
    const dmg = dmgType.slice(0, 1).toUpperCase() + dmgType.slice(1);
    return [
      mod('Facebreaker' + dmg + 'Min', 'BASE', tonumber(min)),
      mod('Facebreaker' + dmg + 'Max', 'BASE', tonumber(max)),
      mod('Facebreaker' + dmg + 'Min', 'BASE', tonumber(perMin), { type: 'Multiplier', var: 'BossFaceBroken' }),
      mod('Facebreaker' + dmg + 'Max', 'BASE', tonumber(perMax), { type: 'Multiplier', var: 'BossFaceBroken' }),
    ];
  }],
  ['can attack as though using a one handed mace while both of your hand slots are empty', [flag('CanAttackAsOneHandMaceUnarmed')]],
  ['unarmed attacks that would use an equipped one hand mace\'s damage use this item\'s damage', [flag('UseFacebreakerItemDamage')]],
  ['storm and plant spells: deal (\\d+)% more damage cost (\\d+)% less have (\\d+)% less duration', (damageNum: any, _: any, costNum: any, durationNum: any) => ([ // Wildsurge Incantation
    mod('Damage', 'MORE', damageNum, undefined, 0n, KeywordFlag.Spell, { type: 'SkillType', skillTypeList: [SkillType.Storm, SkillType.Plant] }),
    mod('Cost', 'MORE', -tonumber(costNum), undefined, 0n, KeywordFlag.Spell, { type: 'SkillType', skillTypeList: [SkillType.Storm, SkillType.Plant] }),
    mod('Duration', 'MORE', -tonumber(durationNum), undefined, 0n, KeywordFlag.Spell, { type: 'SkillType', skillTypeList: [SkillType.Storm, SkillType.Plant] }),
  ])],
  ['dual wielding does not inherently grant chance to block attack damage', [flag('Condition:NoInherentBlock')]],
  ['inherent attack speed bonus from dual wielding is doubled while wielding two claws', [
    flag('Condition:DoubledInherentDualWieldingSpeed', { type: 'Condition', var: 'DualWieldingClaws' }),
  ]],
  ['inherent bonuses from dual wielding are doubled', [
    flag('Condition:DoubledInherentDualWieldingSpeed'),
    flag('Condition:DoubledInherentDualWieldingBlock'),
  ]],
  ['(\\d+)% reduced enemy chance to block sword attacks', (num: any) => ([mod('reduceEnemyBlock', 'BASE', num, undefined, ModFlag.Sword)])],
  ['you do not inherently take less damage for having fortification', [flag('Condition:NoFortificationMitigation')]],
  ['skills supported by intensify have \\+(\\d) to maximum intensity', (num: any) => ([mod('Multiplier:IntensityLimit', 'BASE', num)])],
  ['spells which can gain intensity have \\+(\\d) to maximum intensity', (num: any) => ([mod('Multiplier:IntensityLimit', 'BASE', num)])],
  ['final repeat of spells has (\\d+)% increased area of effect', (num: any) => ([mod('RepeatFinalAreaOfEffect', 'INC', num, undefined, ModFlag.Spell, 0n, { type: 'Condition', var: 'CastOnFrostbolt', neg: true }, { type: 'Condition', varList: ['averageRepeat', 'alwaysFinalRepeat'] })])],
  ['hexes you inflict have ([+\\-]\\d+) to maximum doom', (num: any) => ([mod('MaxDoom', 'BASE', num)])],
  ['while stationary, gain (\\d+)% increased area of effect every second, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => ([
    mod('AreaOfEffect', 'INC', num, { type: 'Multiplier', var: 'StationarySeconds', globalLimit: tonumber(limit), globalLimitKey: 'ExpansiveMight' }, { type: 'Condition', var: 'Stationary' }),
  ])],
  ['fireball and rolling magma have (\\d+)% more area of effect', (num: any) => ([mod('AreaOfEffect', 'MORE', num, { type: 'SkillName', skillNameList: ['Fireball', 'Rolling Magma'] })])],
  ['attack skills have added lightning damage equal to (\\d+)% of maximum mana', (num: any) => ([
    mod('LightningMin', 'BASE', 1, undefined, ModFlag.Attack, { type: 'PercentStat', stat: 'Mana', percent: num }),
    mod('LightningMax', 'BASE', 1, undefined, ModFlag.Attack, { type: 'PercentStat', stat: 'Mana', percent: num }),
  ])],
  ['arc and crackling lance gains added cold damage equal to (\\d+)% of mana cost, if mana cost is not higher than the maximum you could spend', (num: any) => ([
    mod('ColdMin', 'BASE', 1, { type: 'PercentStat', stat: 'ManaCost', percent: num, floor: true }, { type: 'StatThreshold', stat: 'ManaCostPayablePool', thresholdStat: 'ManaCost' }, { type: 'SkillName', skillNameList: ['Arc', 'Crackling Lance'], includeTransfigured: true }),
    mod('ColdMax', 'BASE', 1, { type: 'PercentStat', stat: 'ManaCost', percent: num, floor: true }, { type: 'StatThreshold', stat: 'ManaCostPayablePool', thresholdStat: 'ManaCost' }, { type: 'SkillName', skillNameList: ['Arc', 'Crackling Lance'], includeTransfigured: true }),
  ])],
  ['forbidden rite and dark pact gains added chaos damage equal to (\\d+)% of mana cost, if mana cost is not higher than the maximum you could spend', (num: any) => ([
    mod('ChaosMin', 'BASE', 1, { type: 'PercentStat', stat: 'ManaCost', percent: num, floor: true }, { type: 'StatThreshold', stat: 'ManaCostPayablePool', thresholdStat: 'ManaCost' }, { type: 'SkillName', skillNameList: ['Forbidden Rite', 'Dark Bargain'], includeTransfigured: true }),
    mod('ChaosMax', 'BASE', 1, { type: 'PercentStat', stat: 'ManaCost', percent: num, floor: true }, { type: 'StatThreshold', stat: 'ManaCostPayablePool', thresholdStat: 'ManaCost' }, { type: 'SkillName', skillNameList: ['Forbidden Rite', 'Dark Bargain'], includeTransfigured: true }),
  ])],
  ['skills gain added chaos damage equal to (\\d+)% of mana cost, if mana cost is not higher than the maximum you could spend', (num: any) => ([
    mod('ChaosMin', 'BASE', 1, { type: 'PercentStat', stat: 'ManaCost', percent: num, floor: true }, { type: 'StatThreshold', stat: 'ManaCostPayablePool', thresholdStat: 'ManaCost' }),
    mod('ChaosMax', 'BASE', 1, { type: 'PercentStat', stat: 'ManaCost', percent: num, floor: true }, { type: 'StatThreshold', stat: 'ManaCostPayablePool', thresholdStat: 'ManaCost' }),
  ])],
  ['herald of thunder\'s storms hit enemies with (\\d+)% increased frequency', (num: any) => ([mod('HeraldStormFrequency', 'INC', num)])],
  ['storms hit enemies with (\\d+)% increased frequency', (num: any) => ([mod('HeraldStormFrequency', 'INC', num)])],
  ['your critical hits have a (\\d+)% chance to deal double damage', (num: any) => ([mod('DoubleDamageChanceOnCrit', 'BASE', num)])],
  ['elemental skills deal triple damage', [mod('TripleDamageChance', 'BASE', 100, { type: 'SkillType', skillTypeList: [SkillType.Cold, SkillType.Fire, SkillType.Lightning] })]],
  ['deal triple damage with elemental skills', [mod('TripleDamageChance', 'BASE', 100, { type: 'SkillType', skillTypeList: [SkillType.Cold, SkillType.Fire, SkillType.Lightning] })]],
  ['skills supported by unleash have \\+(\\d) to maximum number of seals', (num: any) => ([mod('SealCount', 'BASE', num)])],
  ['skills supported by unleash have (\\d+)% increased seal gain frequency', (num: any) => ([mod('SealGainFrequency', 'INC', num)])],
  ['(\\d+)% increased critical hit chance with spells which remove the maximum number of seals', (num: any) => ([mod('MaxSealCrit', 'INC', num)])],
  ['gain elusive on critical hit', [
    flag('Condition:CanBeElusive'),
  ]],
  ['(\\d+)% chance to gain elusive when you block while dual wielding', [flag('Condition:CanBeElusive', { type: 'Condition', var: 'DualWielding' })]],
  ['elusive is removed from you at (\\d+)% effect', (num: any) => ([mod('ElusiveEffectMinThreshold', 'OVERRIDE', num)])],
  ['enemies in your presence have ([a-zA-Z]+) resistance equal to yours', (_: any, res: any) => ([flag('Enemy' + res.replace(/^[a-z]/g, upper) + 'ResistEqualToYours', { type: 'Condition', var: 'EnemyInPresence' })])],
  ['for each nearby corpse, regenerate ([\\d.]+)% life per second, up to ([\\d.]+)%', (num: any, _: any, limit: any) => ([mod('LifeRegenPercent', 'BASE', num, { type: 'Multiplier', var: 'NearbyCorpse', limit: tonumber(limit), limitTotal: true })])],
  ['gain sacrificial zeal when you use a skill, dealing you \\d+% of the skill\'s mana cost as physical damage per second', [
    flag('Condition:SacrificialZeal'),
  ]],
  ['attacks have blood magic', [flag('CostLifeInsteadOfMana', undefined, ModFlag.Attack)]],
  ['attacks cost life instead of mana', [flag('CostLifeInsteadOfMana', undefined, ModFlag.Attack)]],
  ['skills gain a base life cost equal to (\\d+)% of base mana cost', (num: any) => ([
    mod('BaseManaCostAsLifeCost', 'BASE', num),
  ])],
  ['skills gain (\\d+)% of mana cost as extra life cost', (num: any) => ([
    mod('BaseManaCostAsLifeCost', 'BASE', num),
  ])],
  ['skills gain a base energy shield cost equal to (\\d+)% of base mana cost', (num: any) => ([
    mod('ManaCostAsEnergyShieldCost', 'BASE', num),
  ])],
  ['skills cost life instead of (\\d+)% of mana cost', (num: any) => ([
    mod('HybridManaAndLifeCost_Life', 'BASE', num),
  ])],
  ['skill mana costs converted to life costs', [mod('HybridManaAndLifeCost_Life', 'BASE', 100)]],
  ['attack skills cost life instead of (\\d+)% of mana cost', (num: any) => ([
    mod('HybridManaAndLifeCost_Life', 'BASE', num, undefined, ModFlag.Attack),
  ])],
  ['skills from corrupted gems have (\\d+)% of mana costs converted to life costs', (num: any) => ([
    mod('HybridManaAndLifeCost_Life', 'BASE', num, { type: 'Condition', var: 'GemCorrupted' }),
  ])],
  ['skills from corrupted gems have (\\d+)% increased cost efficiency during any flask effect', (num: any) => ([
    mod('CostEfficiency', 'INC', num, { type: 'Condition', var: 'GemCorrupted' }, { type: 'Condition', var: 'UsingFlask' }),
  ])],
  ['non-channelling spells cost an additional (\\d+)% of your maximum life', (num: any) => ([
    mod('LifeCostBase', 'BASE', 1, undefined, 0n, KeywordFlag.Spell, { type: 'PercentStat', percent: num, stat: 'Life', floor: true }, { type: 'SkillType', skillType: SkillType.Channel, neg: true }),
  ])],
  ['attacks cost an additional (\\d+)% of your maximum mana', (num: any) => ([
    mod('ManaCostBase', 'BASE', 1, undefined, 0n, KeywordFlag.Attack, { type: 'PercentStat', percent: num, stat: 'Mana', floor: true }),
  ])],
  ['(\\d+)% increased cost of arc and crackling lance', (num: any) => ([
    mod('Cost', 'INC', num, { type: 'SkillName', skillNameList: ['Arc', 'Crackling Lance'], includeTransfigured: true }),
  ])],
  ['hits overwhelm (\\d+)% of physical damage reduction while you have sacrificial zeal', (num: any) => ([
    mod('EnemyPhysicalDamageReduction', 'BASE', -num, undefined, { type: 'Condition', var: 'SacrificialZeal' }),
  ])],
  ['(\\d+)% chance for hits to ignore enemy physical damage reduction while you have sacrificial zeal', (num: any) => ([
    mod('ChanceToIgnoreEnemyPhysicalDamageReduction', 'BASE', num, undefined, { type: 'Condition', var: 'SacrificialZeal' }),
  ])],
  ['minions attacks overwhelm (\\d+)% physical damage reduction', (num: any) => ([
    mod('MinionModifier', 'LIST', { mod: mod('EnemyPhysicalDamageReduction', 'BASE', -num, { type: 'SkillType', skillType: SkillType.Attack }) }),
  ])],
  ['minions hits have (\\d+)% chance to ignore enemy physical damage reduction', (num: any) => ([
    mod('MinionModifier', 'LIST', { mod: mod('ChanceToIgnoreEnemyPhysicalDamageReduction', 'BASE', num) }),
  ])],
  ['focus has (\\d+)% increased cooldown recovery rate', (num: any) => ([mod('FocusCooldownRecovery', 'INC', num, { type: 'Condition', var: 'Focused' })])],
  ['focus has (\\d+)% reduced cooldown recovery rate', (num: any) => ([mod('FocusCooldownRecovery', 'INC', -num, { type: 'Condition', var: 'Focused' })])],
  ['(\\d+)% more frozen legion and general\'s cry cooldown recovery rate', (num: any) => ([mod('CooldownRecovery', 'MORE', num, { type: 'SkillName', skillNameList: ['Frozen Legion', 'General\'s Cry'], includeTransfigured: true })])],
  ['flamethrower, seismic and lightning spire trap have (\\d+)% increased cooldown recovery rate', (num: any) => ([mod('CooldownRecovery', 'INC', num, { type: 'SkillName', skillNameList: ['Flamethrower Trap', 'Seismic Trap', 'Lightning Spire Trap'], includeTransfigured: true })])],
  ['flamethrower, seismic and lightning spire trap have -(\\d+) cooldown uses?', (num: any) => ([mod('AdditionalCooldownUses', 'BASE', -num, { type: 'SkillName', skillNameList: ['Flamethrower Trap', 'Seismic Trap', 'Lightning Spire Trap'], includeTransfigured: true })])],
  ['skills have \\+(\\d+) to limit', (num: any) => ([mod('SkillLimit', 'BASE', num)])],
  ['([a-zA-Z]+) skills have \\+(\\d+) to limit', (_: any, skillTypeMaybe: any, num: any) => {
    const skillTypeMap: Record<string, string> = {
      storm: 'Storm',
      fissure: 'CreatesFissure',
      orb: 'Orb',
    };
    const skillType = (SkillType as Record<string, any>)[skillTypeMap[skillTypeMaybe]];
    if (skillType) {
      return [mod('SkillLimit', 'BASE', num, { type: 'SkillType', skillType: skillType })];
    } else {
      return undefined;
    }
  }],
  ['flameblast starts with (\\d+) additional stages', (num: any) => ([mod('Multiplier:FlameblastMinimumStage', 'BASE', num, 0n, 0n, { type: 'GlobalEffect', effectType: 'Buff', unscalable: true })])],
  ['incinerate starts with (\\d+) additional stages', (num: any) => ([mod('Multiplier:IncinerateMinimumStage', 'BASE', num, 0n, 0n, { type: 'GlobalEffect', effectType: 'Buff', unscalable: true })])],
  ['\\+([\\d.]+) seconds to flameblast and incinerate cooldown', (num: any) => ([
    mod('ExtraSkillMod', 'LIST', { mod: mod('SkillData', 'LIST', { key: 'cooldown', value: 0 }) }, { type: 'SkillName', skillNameList: ['Incinerate', 'Flameblast'], includeTransfigured: true }),
    mod('CooldownRecovery', 'BASE', num, { type: 'SkillName', skillNameList: ['Incinerate', 'Flameblast'], includeTransfigured: true }),
  ])],
  ['(\\d+)% chance to deal double damage with attacks if attack time is longer than 1 second', (num: any) => ([
    mod('DoubleDamageChance', 'BASE', num, 0n, 0n, { type: 'Condition', var: 'OneSecondAttackTime' }),
  ])],
  ['elusive also grants \\+(\\d+)% to critical damage bonus for skills supported by nightblade', (num: any) => ([mod('NightbladeElusiveCritMultiplier', 'BASE', num)])],
  ['skills supported by nightblade have (\\d+)% increased effect of elusive', (num: any) => ([mod('NightbladeSupportedElusiveEffect', 'INC', num)])],
  ['nearby enemies are scorched', [
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Scorched') }),
    mod('ScorchBase', 'BASE', 10),
  ]],
  ['hits have (\\d+)% chance to ignore enemy monster physical damage reduction', (num: any) => ([
    mod('PartialIgnoreEnemyPhysicalDamageReduction', 'BASE', num),
  ])],
  ['hits ignore non-negative elemental resistances of frozen enemies', [flag('IgnoreNonNegativeEleRes', { type: 'ActorCondition', actor: 'enemy', var: 'Frozen' })]],
  ['final repeat of attack skills deals (\\d+)% more damage', (num: any) => ([mod('RepeatFinalDamage', 'MORE', num, undefined, ModFlag.Attack, 0n)])],
  ['non-travel attack skills repeat an additional time', [mod('RepeatCount', 'BASE', 1, undefined, ModFlag.Attack, 0n, { type: 'Condition', varList: ['averageRepeat', 'alwaysFinalRepeat'] })]],
  ['viper strike and pestilent strike deal (\\d+)% increased attack damage per frenzy charge', (num: any) => ([mod('Damage', 'INC', num, undefined, ModFlag.Attack, { type: 'Multiplier', var: 'FrenzyCharge' }, { type: 'SkillName', skillNameList: ['Viper Strike', 'Pestilent Strike'], includeTransfigured: true })])],
  ['shield charge and chain hook have (\\d+)% increased attack speed per (\\d+) rampage kills', (inc: any, _: any, num: any) => ([mod('Speed', 'INC', inc, undefined, ModFlag.Attack, { type: 'Multiplier', var: 'Rampage', div: tonumber(num), limit: 1000 / tonumber(num), limitTotal: true }, { type: 'SkillName', skillNameList: ['Shield Charge', 'Chain Hook'], includeTransfigured: true })])],
  ['tectonic slam and infernal blow deal (\\d+)% increased attack damage per (\\d+) armour', (inc: any, _: any, num: any) => ([mod('Damage', 'INC', inc, undefined, ModFlag.Attack, { type: 'PerStat', stat: 'Armour', div: tonumber(num) }, { type: 'SkillName', skillNameList: ['Tectonic Slam', 'Infernal Blow'], includeTransfigured: true })])],
  ['frozen sweep deals (\\d+)% less damage', (num: any) => ([mod('Damage', 'MORE', -num, { type: 'SkillName', skillName: 'Frozen Sweep', includeTransfigured: true })])],
  ['ice trap and lightning trap damage penetrates (\\d+)% of enemy elemental resistances', (num: any) => ([
    mod('LightningPenetration', 'BASE', num, { type: 'SkillName', skillNameList: ['Ice Trap', 'Lightning Trap'], includeTransfigured: true }),
    mod('ColdPenetration', 'BASE', num, { type: 'SkillName', skillNameList: ['Ice Trap', 'Lightning Trap'], includeTransfigured: true }),
    mod('FirePenetration', 'BASE', num, { type: 'SkillName', skillNameList: ['Ice Trap', 'Lightning Trap'], includeTransfigured: true }),
  ])],
  ['volatile dead and cremation penetrate (\\d+)% fire resistance per (\\d+) dexterity', (inc: any, _: any, num: any) => ([mod('FirePenetration', 'BASE', inc, { type: 'PerStat', stat: 'Dex', div: tonumber(num) }, { type: 'SkillName', skillNameList: ['Volatile Dead', 'Cremation'], includeTransfigured: true })])],
  ['regenerate (\\d+) mana per second while any enemy is in your righteous fire or scorching ray', (num: any) => ([mod('ManaRegen', 'BASE', num, { type: 'Condition', var: 'InRFOrScorchingRay' })])],
  ['\\+(\\d+)% to wave of conviction damage over time multiplier per ([\\d.]+) seconds of duration expired', (num: any) => ([mod('WaveOfConvictionDurationDotMulti', 'INC', num)])],
  ['when an enemy hit deals elemental damage to you, their resistance to those elements becomes zero for (\\d+) seconds', [flag('Condition:HaveTrickstersSmile')]],
  ['skills have a (\\d+)% longer perfect timing window', (num: any) => ([mod('PerfectTiming', 'INC', num)])],
  ['deal (\\d+)% increased damage with hits to rare or unique enemies for each second they\'ve ever been in your presence, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => ([
    mod('Damage', 'INC', num, undefined, 0n, KeywordFlag.Hit, { type: 'Multiplier', var: 'EnemyPresenceSeconds', actor: 'enemy', limit: tonumber(limit), limitTotal: true }, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' }),
  ])],
  ['attacks have added maximum lightning damage equal to (\\d+)% of maximum mana', (num: any) => ([
    mod('LightningMax', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['(\\d+)% reduced movement speed penalty from using skills while moving', (num: any) => ([mod('MovementSpeedPenalty', 'INC', -num)])],
  ['(\\d+)% reduced movement speed penalty from using (\\D+) skills while moving', (_: any, num: any, spellType: any) => ([mod('MovementSpeedPenalty', 'INC', -num, { type: 'SkillType', skillType: (SkillType as Record<string, any>)[firstToUpper(spellType)] })])],
  ['(\\d+)% reduced movement speed penalty while actively blocking', (num: any) => ([mod('MovementSpeedPenalty', 'INC', -num, { type: 'SkillType', skillType: SkillType.ActiveBlock })])],
  ['(\\d+)% reduced movement speed penalty while blocking', (num: any) => ([mod('MovementSpeedPenalty', 'INC', -num, { type: 'SkillType', skillType: SkillType.ActiveBlock })])],
  ['(\\d+)% reduced movement speed penalty while readied', (num: any) => ([mod('MovementSpeedPenalty', 'INC', -num, { type: 'Condition', var: 'Readied' })])],
  ['(\\d+)% less movement speed penalty from using skills while moving', (num: any) => ([mod('MovementSpeedPenalty', 'MORE', -num)])],
  ['no movement speed penalty while shield is raised', (num: any) => ([
    mod('MovementSpeedPenalty', 'MORE', -100, { type: 'SkillType', skillType: SkillType.ActiveBlock }),
  ])],
  // Conditional Player Quantity / Rarity
  ['(\\d+)% increased quantity of items dropped by slain normal enemies', (num: any) => ([mod('LootQuantityNormalEnemies', 'INC', num)])],
  ['(\\d+)% increased rarity of items dropped by slain magic enemies', (num: any) => ([mod('LootRarityMagicEnemies', 'INC', num)])],
  // Skill-specific enchantment modifiers
  ['(\\d+)% increased decoy totem life', (num: any) => ([mod('TotemLife', 'INC', num, { type: 'SkillName', skillName: 'Decoy Totem' })])],
  ['(\\d+)% increased ice spear critical hit chance in second form', (num: any) => ([mod('CritChance', 'INC', num, { type: 'SkillName', skillName: 'Ice Spear', includeTransfigured: true }, { type: 'SkillPart', skillPartList: [2, 4] })])],
  ['shock nova ring deals (\\d+)% increased damage', (num: any) => ([mod('Damage', 'INC', num, { type: 'SkillName', skillName: 'Shock Nova', includeTransfigured: true }, { type: 'SkillPart', skillPart: 1 })])],
  ['enemies affected by bear trap take (\\d+)% increased damage from trap or mine hits', (num: any) => ([mod('ExtraSkillMod', 'LIST', { mod: mod('EnemyModifier', 'LIST', { mod: mod('TrapMineDamageTaken', 'INC', num, { type: 'GlobalEffect', effectType: 'Debuff' }) }) }, { type: 'SkillName', skillName: 'Bear Trap', includeTransfigured: true })])],
  ['blade vortex has \\+(\\d+)% to critical damage bonus for each blade', (num: any) => ([mod('CritMultiplier', 'BASE', num, { type: 'Multiplier', var: 'BladeVortexBlade' }, { type: 'SkillName', skillName: 'Blade Vortex', includeTransfigured: true })])],
  ['burning arrow has (\\d+)% increased debuff effect', (num: any) => ([mod('DebuffEffect', 'INC', num, { type: 'SkillName', skillName: 'Burning Arrow' })])],
  ['double strike has a (\\d+)% chance to deal double damage to bleeding enemies', (num: any) => ([mod('DoubleDamageChance', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Bleeding' }, { type: 'SkillName', skillName: 'Double Strike', includeTransfigured: true })])],
  ['frost bomb has (\\d+)% increased debuff duration', (num: any) => ([mod('SecondaryDuration', 'INC', num, { type: 'SkillName', skillName: 'Frost Bomb' })])],
  ['incinerate has \\+(\\d+) to maximum stages', (num: any) => ([mod('Multiplier:IncinerateMaxStages', 'BASE', num, { type: 'SkillName', skillName: 'Incinerate' })])],
  ['perforate creates \\+(\\d+) spikes?', (num: any) => ([mod('Multiplier:PerforateMaxSpikes', 'BASE', num)])],
  ['scourge arrow has (\\d+)% chance to poison per stage', (num: any) => ([mod('PoisonChance', 'BASE', num, { type: 'SkillName', skillName: 'Scourge Arrow', includeTransfigured: true }, { type: 'Multiplier', var: 'ScourgeArrowStage' })])],
  ['winter orb has \\+(\\d+) maximum stages', (num: any) => ([mod('Multiplier:WinterOrbMaxStages', 'BASE', num)])],
  ['summoned holy relics have (\\d+)% increased buff effect', (num: any) => ([mod('BuffEffect', 'INC', num, { type: 'SkillName', skillName: 'Summon Holy Relic' })])],
  ['\\+(\\d) to maximum virulence', (num: any) => ([mod('Multiplier:VirulenceStacksMax', 'BASE', num)])],
  ['winter orb has (\\d+)% increased area of effect per stage', (num: any) => ([mod('AreaOfEffect', 'INC', num, { type: 'SkillName', skillName: 'Winter Orb' }, { type: 'Multiplier', var: 'WinterOrbStage' })])],
  ['wintertide brand has \\+(\\d+) to maximum stages', (num: any) => ([mod('Multiplier:WintertideBrandMaxStages', 'BASE', num, { type: 'SkillName', skillName: 'Wintertide Brand' })])],
  ['wave of conviction\'s exposure applies (-\\d+)% elemental resistance', (num: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'purge_expose_resist_%_matching_highest_element_damage', value: num }, { type: 'SkillName', skillName: 'Wave of Conviction' })])],
  ['wave of conviction\'s exposure applies an extra (-\\d+)% to elemental resistance', (num: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'purge_expose_resist_%_matching_highest_element_damage', value: num }, { type: 'SkillName', skillName: 'Wave of Conviction' })])],
  ['arcane cloak spends an additional (\\d+)% of current mana', (num: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'arcane_cloak_consume_%_of_mana', value: num }, { type: 'SkillName', skillName: 'Arcane Cloak' })])],
  ['arcane cloak grants life regeneration equal to (\\d+)% of mana spent per second', (num: any) => ([mod('ExtraSkillMod', 'LIST', { mod: mod('LifeRegen', 'BASE', num / 100, 0n, 0n, { type: 'Multiplier', var: 'ArcaneCloakConsumedMana' }, { type: 'GlobalEffect', effectType: 'Buff' }) }, { type: 'SkillName', skillName: 'Arcane Cloak' })])],
  ['caustic arrow has (\\d+)% chance to inflict withered on hit for (\\d+) seconds base duration', [mod('ExtraSkillMod', 'LIST', { mod: flag('Condition:CanWither') }, { type: 'SkillName', skillName: 'Caustic Arrow', includeTransfigured: true })]],
  ['venom gyre has a (\\d+)% chance to inflict withered for (\\d+) seconds on hit', [mod('ExtraSkillMod', 'LIST', { mod: flag('Condition:CanWither') }, { type: 'SkillName', skillName: 'Venom Gyre' })]],
  ['sigil of power\'s buff also grants (\\d+)% increased critical hit chance per stage', (num: any) => ([mod('CritChance', 'INC', num, 0n, 0n, { type: 'Multiplier', var: 'SigilOfPowerStage', limit: 4 }, { type: 'GlobalEffect', effectType: 'Buff', effectName: 'Sigil of Power' })])],
  ['cobra lash chains (\\d+) additional times', (num: any) => ([mod('ExtraSkillMod', 'LIST', { mod: mod('ChainCountMax', 'BASE', num) }, { type: 'SkillName', skillName: 'Cobra Lash' })])],
  ['general\'s cry has ([+\\-]\\d) to maximum number of mirage warriors', (num: any) => ([mod('GeneralsCryDoubleMaxCount', 'BASE', num)])],
  ['([+\\-]\\d) to maximum blade flurry stages', (num: any) => ([mod('Multiplier:BladeFlurryMaxStages', 'BASE', num), mod('Multiplier:BladeFlurryofIncisionMaxStages', 'BASE', num)])],
  ['steelskin buff can take (\\d+)% increased amount of damage', (num: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'steelskin_damage_limit_+%', value: num }, { type: 'SkillName', skillName: 'Steelskin' })])],
  ['hydrosphere has (\\d+)% increased pulse frequency', (num: any) => ([mod('HydroSphereFrequency', 'INC', num)])],
  ['void sphere has (\\d+)% increased pulse frequency', (num: any) => ([mod('VoidSphereFrequency', 'INC', num)])],
  ['shield crush central wave has (\\d+)% more area of effect', (num: any) => ([mod('AreaOfEffect', 'MORE', num, { type: 'SkillName', skillName: 'Shield Crush', includeTransfigured: true }, { type: 'SkillPart', skillPart: 2 })])],
  ['storm rain has (\\d+)% increased beam frequency', (num: any) => ([mod('StormRainBeamFrequency', 'INC', num)])],
  ['voltaxic burst deals (\\d+)% increased damage per ([\\d.]+) seconds of duration', (num: any) => ([mod('VoltaxicDurationIncDamage', 'INC', num)])],
  ['earthquake deals (\\d+)% increased damage per ([\\d.]+) seconds duration', (num: any) => ([mod('EarthquakeDurationIncDamage', 'INC', num)])],
  ['consecrated ground from holy flame totem applies (\\d+)% increased damage taken to enemies', (num: any) => ([mod('EnemyModifier', 'LIST', { mod: mod('DamageTakenConsecratedGround', 'INC', num, { type: 'Condition', var: 'OnConsecratedGround' }) })])],
  ['consecrated ground from purifying flame applies (\\d+)% increased damage taken to enemies', (num: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'consecrated_ground_enemy_damage_taken_+%', value: num }, { type: 'SkillName', skillName: 'Purifying Flame', includeTransfigured: true })])],
  ['enemies drenched by hydrosphere have cold and lightning exposure, applying (-\\d+)% to resistances', (num: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'water_sphere_cold_lightning_exposure_%', value: num }, { type: 'SkillName', skillName: 'Hydrosphere' })])],
  ['frost shield has \\+(\\d+) to maximum life per stage', (num: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'frost_globe_health_per_stage', value: num }, { type: 'SkillName', skillName: 'Frost Shield' })])],
  ['flame wall grants (\\d+) to (\\d+) added fire damage to projectiles', (_: any, min: any, max: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'flame_wall_minimum_added_fire_damage', value: tonumber(min) }, { type: 'SkillName', skillName: 'Flame Wall' }), mod('ExtraSkillStat', 'LIST', { key: 'flame_wall_maximum_added_fire_damage', value: tonumber(max) }, { type: 'SkillName', skillName: 'Flame Wall' })])],
  ['plague bearer buff grants \\+(\\d+)% to poison damage over time multiplier while infecting', (num: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'corrosive_shroud_poison_dot_multiplier_+_while_aura_active', value: num }, { type: 'SkillName', skillName: 'Plague Bearer' })])],
  ['(\\d+)% increased lightning trap lightning ailment effect', (num: any) => ([mod('ExtraSkillStat', 'LIST', { key: 'shock_effect_+%', value: num }, { type: 'SkillName', skillName: 'Lightning Trap', includeTransfigured: true })])],
  ['wild strike\'s beam chains an additional (\\d+) times', (num: any) => ([mod('ExtraSkillMod', 'LIST', { mod: mod('ChainCountMax', 'BASE', num) }, { type: 'SkillName', skillName: 'Wild Strike', includeTransfigured: true }, { type: 'SkillPart', skillPart: 4 })])],
  ['energy blades have (\\d+)% increased attack speed', (num: any) => ([mod('EnergyBladeAttackSpeed', 'INC', num)])],
  ['ensnaring arrow has (\\d+)% increased debuff effect', (num: any) => ([mod('DebuffEffect', 'INC', num, { type: 'SkillName', skillName: 'Ensnaring Arrow' })])],
  ['unearth spawns corpses with ([+\\-]\\d) level', (num: any) => ([mod('CorpseLevel', 'BASE', num, { type: 'SkillName', skillName: 'Unearth' })])],
  ['seismic trap releases an additional wave', [mod('MaximumWaves', 'BASE', 1, { type: 'SkillName', skillName: 'Seismic Trap', includeTransfigured: true })]],
  ['lightning spire trap strikes an additional area', [mod('MaximumWaves', 'BASE', 1, { type: 'SkillName', skillName: 'Lightning Spire Trap', includeTransfigured: true })]],
  ['explosive trap causes (\\d+) additional smaller explosions', (num: any) => ([mod('SmallExplosions', 'BASE', num, { type: 'SkillName', skillNameList: ['Explosive Trap', 'Explosive Trap of Swells'] })])],
  ['frozen sweep deals (\\d+)% increased damage', (num: any) => ([mod('Damage', 'INC', num, { type: 'SkillName', skillName: 'Frozen Sweep', includeTransfigured: true })])],
  ['(\\d+)% increased attack speed with snipe', (num: any) => ([mod('Speed', 'INC', num, undefined, ModFlag.Attack, { type: 'SkillName', skillName: 'Snipe' })])],
  ['\\+(\\d+) to maximum snipe stages', (num: any) => ([mod('Multiplier:SnipeStagesMax', 'BASE', num, 0n, 0n, { type: 'GlobalEffect', effectType: 'Buff', unscalable: true })])],
  ['chain hook has \\+([\\d.]+) metres? to radius per (\\d+) rage', (num: any, _: any, rage: any) => ([mod('AreaOfEffect', 'BASE', num * 10, { type: 'PerStat', stat: 'Rage', div: tonumber(rage) }, { type: 'SkillName', skillName: 'Chain Hook', includeTransfigured: true })])],
  ['\\+([\\d.]+) metres? to discharge radius', (num: any) => ([mod('AreaOfEffect', 'BASE', num * 10, { type: 'SkillName', skillName: 'Discharge', includeTransfigured: true })])],
  ['increases and reductions to life regeneration rate also apply to mana regeneration rate', [flag('LifeRegenAppliesToManaRegen')]],
  ['increases and reductions to movement speed also apply to energy shield recharge rate', [flag('MovementSpeedAppliesToEnergyShieldRecharge')]],
  // Alternate Quality
  ['quality does not increase physical damage', [mod('AlternateQualityWeapon', 'BASE', 1)]],
  ['(\\d+)% increased critical hit chance per 4% quality', (num: any) => ([mod('AlternateQualityLocalCritChancePer4Quality', 'INC', num)])],
  ['grants (\\d+)% increased accuracy per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('Accuracy', 'INC', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['(\\d+)% increased attack speed per 8% quality', (num: any) => ([mod('AlternateQualityLocalAttackSpeedPer8Quality', 'INC', num)])],
  ['\\+(\\d+) weapon range per 10% quality', (num: any) => ([mod('AlternateQualityLocalWeaponRangePer10Quality', 'BASE', num)])],
  ['\\+([\\d.]+) metres? to weapon range per 10% quality', (num: any) => ([mod('AlternateQualityLocalWeaponRangePer10Quality', 'BASE', num * 10)])],
  ['grants (\\d+)% increased elemental damage per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('ElementalDamage', 'INC', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['grants (\\d+)% increased area of effect per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('AreaOfEffect', 'INC', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['quality does not increase defences', [mod('AlternateQualityArmour', 'BASE', 1)]],
  ['grants \\+(\\d+) to maximum life per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('Life', 'BASE', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['grants \\+(\\d+) to maximum mana per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('Mana', 'BASE', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['grants \\+(\\d+) to strength per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('Str', 'BASE', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['grants \\+(\\d+) to dexterity per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('Dex', 'BASE', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['grants \\+(\\d+) to intelligence per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('Int', 'BASE', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['grants \\+(\\d+)% to fire resistance per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('FireResist', 'BASE', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['grants \\+(\\d+)% to cold resistance per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('ColdResist', 'BASE', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['grants \\+(\\d+)% to lightning resistance per (\\d+)% quality', (num: any, _: any, div: any) => ([mod('LightningResist', 'BASE', num, { type: 'Multiplier', var: 'QualityOn{SlotName}', div: tonumber(div) })])],
  ['\\+(\\d+)% to quality', (num: any) => ([mod('Quality', 'BASE', num)])],
  ['infernal blow debuff deals an additional (\\d+)% of damage per charge', (num: any) => ([mod('DebuffEffect', 'BASE', num, { type: 'SkillName', skillName: 'Infernal Blow', includeTransfigured: true })])],
  // Legion modifiers
  ['remembrancing (\\d+) songworthy deeds by the line of (.+)', (num: any, _: any, name: any) => ([
    mod('JewelData', 'LIST', { key: 'conqueredBy', value: { id: num, conqueror: conquerorList[name.toLowerCase()] } }),
  ])],
  ['glorifying the defilement of (\\d+) souls in tribute to (.+)', (num: any, _: any, name: any) => ([
    mod('JewelData', 'LIST', { key: 'conqueredBy', value: { id: num, conqueror: conquerorList[name.toLowerCase()] } }),
  ])],
  ['passives in radius are conquered by the (\\D+)', []],
  ['historic', []],
  // Display-only modifiers
  ['extra gore', []],
  ['prefixes:', []],
  ['suffixes:', []],
  ['while your passive skill tree connects to a class\' starting location, you gain:', []],
  ['manifeste?d? dancing dervishe?s? disables both weapon slots', []],
  ['manifeste?d? dancing dervishe?s? dies? when rampage ends', []],
  ['survival', []],
  ['you can have two different banners at the same time', []],
  ['[+\\-](\\d+) prefix modifiers? allowed', []],
  ['[+\\-](\\d+) suffix modifiers? allowed', []],
  ['can have a second enchantment modifier', []],
  ['can have (\\d+) additional enchantment modifiers', []],
  ['this item can be anointed by cassia', []],
  ['implicit modifiers cannot be changed', []],
  ['can roll ring modifiers', []],
  ['catalysts can be applied to this item', []],
  ['all sockets are white', []],
  ['[+\\-](\\d+) to any attribute', []],
  ['every (\\d+) seconds, regenerate (\\d+)% of life over one second', (num: any, _: any, percent: any) => ([
    mod('LifeRegenPercent', 'BASE', tonumber(percent), { type: 'Condition', var: 'LifeRegenBurstFull' }),
    mod('LifeRegenPercent', 'BASE', tonumber(percent) / num, { type: 'Condition', var: 'LifeRegenBurstAvg' }),
  ])],
  ['take no extra damage from critical hits', [mod('ReduceCritExtraDamage', 'BASE', 100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true })]],
  ['take no extra damage from critical hits if you\'ve cast (.*?) in the past (\\d+) seconds', (_: any, curse: any) => ([
    mod('ReduceCritExtraDamage', 'BASE', 100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }, { type: 'Condition', var: 'SelfCast' + curse.replace(/^[a-z]/g, upper).replace(/ [a-z]/g, upper).replace(/ /g, '') }),
  ])],
  ['take no extra damage from critical hits if you have a magic ring in left slot', [
    mod('ReduceCritExtraDamage', 'BASE', 100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }, { type: 'Condition', var: 'MagicItemInRing 1' }),
  ]],
  ['you take (\\d+)% reduced extra damage from critical hits while affected by determination', (num: any) => ([
    mod('ReduceCritExtraDamage', 'BASE', num, { type: 'Condition', var: 'AffectedByDetermination' }),
  ])],
  ['you take (\\d+)% reduced extra damage from critical hits', (num: any) => ([mod('ReduceCritExtraDamage', 'BASE', num)])],
  ['you take (\\d+)% increased extra damage from critical hits', (num: any) => ([mod('ReduceCritExtraDamage', 'BASE', -num)])],
  ['you take (\\d+)% reduced extra damage from critical hits while you have no power charges', (num: any) => ([mod('ReduceCritExtraDamage', 'BASE', num, { type: 'StatThreshold', stat: 'PowerCharges', threshold: 0, upper: true })])],
  ['you take (\\d+)% reduced extra damage from critical hits by poisoned enemies', (num: any) => ([mod('ReduceCritExtraDamage', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Poisoned' })])],
  ['you take (\\d+)% reduced extra damage from critical hits by cursed enemies', (num: any) => ([mod('ReduceCritExtraDamage', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })])],
  ['nearby allies have (\\d+)% chance to block attack damage per (\\d+) strength you have', (block: any, _: any, str: any) => ([
    mod('ExtraAura', 'LIST', { onlyAllies: true, mod: mod('BlockChance', 'BASE', block) }, { type: 'PerStat', stat: 'Str', div: tonumber(str) }),
  ])],
  ['you can socket an additional copy of each lineage support gem, in different skills', [mod('MaxLineageCount', 'BASE', 1)]],
  ['you can socket (\\d+) additional copies of each lineage support gem, in different skills', (num: any) => ([mod('MaxLineageCount', 'BASE', num)])],
  ['convert ([\\d.]+)% of maximum life to twice as much armour per ([\\d.]+)% chaos resistance above 0%', (life: any, _: any, res: any) => ([
    mod('LifeConvertToArmour', 'BASE', tonumber(life), { type: 'PerStat', stat: 'ChaosResist', div: tonumber(res) }),
    mod('LifeGainAsArmour', 'BASE', tonumber(life), { type: 'PerStat', stat: 'ChaosResist', div: tonumber(res) }),
  ])],
  ['grants (.+ affinity)', (_: any, match: any) => {
    const affinity = data.affinities[match];
    if (affinity) {
      // Bonus i needs i Equipped Items with a modifier of the affinity's tag
      // Unsupported affinity lines are shown separately in the item tooltip
      const modList: any[] = [];
      const varName = 'AffinityItem' + affinity.tag;
      for (const [i0, affinityLine] of affinity.entries()) {
        const i = i0 + 1;
        const [affinityMods, extra] = parseMod(affinityLine);
        if (affinityLine !== '' && affinityMods && !extra) {
          for (const affinityMod of affinityMods) {
            affinityMod.tags.push({ type: 'MultiplierThreshold', var: varName, threshold: i });
            modList.push(affinityMod);
          }
        }
      }
      return modList;
    }
  }],
  ['grants wildwood empowerment bonuses based on your charms', [
    flag('WildwoodEmpowermentsFromCharms'),
  ]],
  // handled in item parsing
  ['\\d+% [ir][ne][cd][ru][ec][ae][sd]e?d? ?[a-zA-Z\\s]* modifier magnitudes', []],
  ['\\d+% [ir][ne][cd][ru][ec][ae][sd]e?d? effect of [sp][ur][fe]fixes', []],
  ['[a-zA-Z\\s]* modifier magnitudes are doubled', []],
  ['can be modified while corrupted', []],
  ['can tattoo runes onto your body, gaining', [flag('SocketRunesOnCharacter')]],
  ['additional rune-only sockets:', []],
  ['(\\d+) helmet sockets?', []],
  ['(\\d+) body armour sockets?', []],
  ['(\\d+) gloves sockets?', []],
  ['(\\d+) boots sockets?', []],
  ['raven-touched', []],
];
// The keystone loop after the table (ModParser.lua 6594-6596) runs in buildLists of modParser/index.ts, once the game data is loaded.
// not ported: the commented-out "Conditional Immunities" entry, dead code in the Lua as well
// not ported: the loop that wraps every key in "^" and "$", it covers all three parts and is done where they are joined (modParser/index.ts)
