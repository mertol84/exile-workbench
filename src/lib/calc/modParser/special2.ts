// Path of Building's special modifiers, the middle third of specialModList: Modules/ModParser.lua lines 3806-5199, at commit cce19dded62c.
// Each entry is a pattern (regular-expression source, matched against the lower-cased line) and the modifiers it stands for,
// or a function that makes them from what the pattern captured: the first capture as a number, then every capture as text.
// Where Lua hands on a captured number as text, it is made a number here: Lua converts it in sums, JavaScript would join the two.
// Entries that read `data` are functions too, because the game data may not be loaded yet when this file is.
import { data } from '../data.ts';
import { KeywordFlag, ModFlag } from '../flags.ts';
import { SkillType } from '../generated.ts';
import { createMod } from '../modStore.ts';
import type { Mod, ModType, Tag } from '../modStore.ts';
import { dmgTypes, firstToUpper, flag as createFlag, gemIdLookup, tonumber as toNumber } from './lists.ts';

// ModParser.lua uses modLib.createMod directly: the fourth argument is the source (always nil here), then flags, keyword flags and tags.
type Rest = (string | bigint | Tag | undefined)[];
// A few entries write nil and then a tag: that tag sits behind a hole in the Lua list, where PoB's ipairs never reaches it, so it is left out.
const mod = (name: string, type: string, value: any, ...rest: Rest): Mod => {
  const made = createMod(name, type as ModType, value, ...(rest as (string | bigint | Tag)[]));
  const hole = (made.tags as (Tag | undefined)[]).indexOf(undefined);
  if (hole >= 0) made.tags.length = hole;
  return made;
};
const flag = createFlag as (name: string, ...rest: Rest) => Mod;
const tonumber = toNumber as (v: any) => any;
const upper = (s: string) => s.toUpperCase();

export const specialModList2: [string, any][] = [
  ['socketed projectile spells have \\+([\\d\\.]+) seconds to cooldown', (num: any) => [
    mod('CooldownRecovery', 'BASE', num, { type: 'SocketedIn', slotName: '{SlotName}' }, { type: 'SkillType', skillType: SkillType.Projectile }, { type: 'SkillType', skillType: SkillType.Spell })
  ]],
  ['inflict corrupted blood for ([\\d\\.]+) seconds on block, dealing ([\\d\\.]+)% of your maximum life as physical damage per second', (_: any, duration: any, percent: any) => [
    mod('ExtraSkill', 'LIST', { skillId: 'BloodbarrierPlayer', level: 1, noSupports: true, name: 'Bloodbarrier' }),
    mod('ExtraSkillStat', 'LIST', { key: 'unique_blood_barrier_applies_x_stacks_of_corrupted_blood_on_block', value: 1 }, { type: 'SkillId', skillId: 'BloodbarrierPlayer' }),
    mod('ExtraSkillStat', 'LIST', { key: 'base_skill_effect_duration', value: Math.floor(tonumber(duration) * 1000 + 0.001)}, { type: 'SkillId', skillId: 'BloodbarrierPlayer' }),
    mod('ExtraSkillStat', 'LIST', { key: 'base_physical_damage_%_of_maximum_life_to_deal_per_minute', value: tonumber(percent) }, { type: 'SkillId', skillId: 'BloodbarrierPlayer' }),
  ]],
  ['your hits treat cold resistance as (\\d+)% higher than actual value', (num: any) => [ mod('ColdPenetration', 'BASE', -num, undefined, 0n, KeywordFlag.Hit) ]],
  ['your hits can penetrate elemental resistances down to a minimum of -(\\d+)%', (num: any) => [ mod('ElementalPenetrationMinimum', 'BASE', -num, undefined, 0n, KeywordFlag.Hit) ]],
  // Conversion
  ['increases and reductions to minion damage also affects? you', [ flag('MinionDamageAppliesToPlayer'), mod('ImprovedMinionDamageAppliesToPlayer', 'MAX', 100) ]],
  ['increases and reductions to minion damage also affects? you at (\\d+)% of their value', (num: any) => [ flag('MinionDamageAppliesToPlayer'), mod('ImprovedMinionDamageAppliesToPlayer', 'MAX', num) ]],
  ['increases and reductions to minion damage also affect dominating blow and absolution at (\\d+)% of their value', (num: any) => [
    flag('MinionDamageAppliesToPlayer', { type: 'SkillName', skillNameList: [ 'Dominating Blow', 'Absolution' ], includeTransfigured: true }),
    mod('ImprovedMinionDamageAppliesToPlayer', 'MAX', num, { type: 'SkillName', skillNameList: [ 'Dominating Blow', 'Absolution' ], includeTransfigured: true })
  ]],
  ['increases and reductions to companion damage also apply to you', [ flag('CompanionDamageAppliesToPlayer') ]],
  ['increases and reductions to mana regeneration rate also apply to rage regeneration rate', [ flag('ManaRegenAppliesToRageRegen') ]],
  ['increases and reductions to minion attack speed also affects? you', [ flag('MinionAttackSpeedAppliesToPlayer'), mod('ImprovedMinionAttackSpeedAppliesToPlayer', 'MAX', 100) ]],
  ['increases and reductions to cast speed apply to attack speed at (\\d+)% of their value', (num: any) => [ flag('CastSpeedAppliesToAttacks'), mod('ImprovedCastSpeedAppliesToAttacks', 'MAX', num) ]],
  ['increases and reductions to cast speed apply to attack speed', (num: any) => [ flag('CastSpeedAppliesToAttacks'), mod('ImprovedCastSpeedAppliesToAttacks', 'MAX', 100) ]],
  ['increases and reductions to spell damage also apply to attacks', [ flag('SpellDamageAppliesToAttacks'), mod('ImprovedSpellDamageAppliesToAttacks', 'MAX', 100) ]],
  ['increases and reductions to spell damage also apply to attacks at (\\d+)% of their value', (num: any) => [ flag('SpellDamageAppliesToAttacks'), mod('ImprovedSpellDamageAppliesToAttacks', 'MAX', num) ]],
  ['increases and reductions to spell damage also apply to attacks while wielding a wand', [ flag('SpellDamageAppliesToAttacks', { type: 'Condition', var: 'UsingWand' }), mod('ImprovedSpellDamageAppliesToAttacks', 'MAX', 100, { type: 'Condition', var: 'UsingWand' }) ]],
  ['increases and reductions to maximum mana also apply to shock effect at (\\d+)% of their value', (num: any) => [ flag('ManaAppliesToShockEffect'), mod('ImprovedManaAppliesToShockEffect', 'MAX', num) ]],
  ['modifiers to claw damage also apply to unarmed', [ flag('ClawDamageAppliesToUnarmed') ]],
  ['modifiers to claw damage also apply to unarmed attack damage', [ flag('ClawDamageAppliesToUnarmed') ]],
  ['modifiers to claw damage also apply to unarmed attack damage with melee skills', [ flag('ClawDamageAppliesToUnarmed') ]],
  ['modifiers to claw attack speed also apply to unarmed', [ flag('ClawAttackSpeedAppliesToUnarmed') ]],
  ['modifiers to claw attack speed also apply to unarmed attack speed', [ flag('ClawAttackSpeedAppliesToUnarmed') ]],
  ['modifiers to claw attack speed also apply to unarmed attack speed with melee skills', [ flag('ClawAttackSpeedAppliesToUnarmed') ]],
  ['modifiers to claw critical hit chance also apply to unarmed', [ flag('ClawCritChanceAppliesToUnarmed') ]],
  ['modifiers to claw critical hit chance also apply to unarmed attack critical hit chance', [ flag('ClawCritChanceAppliesToUnarmed') ]],
  ['modifiers to claw critical hit chance also apply to unarmed critical hit chance with melee skills', [ flag('ClawCritChanceAppliesToUnarmed') ]],
  ['increases and reductions to light radius also apply to accuracy', [ flag('LightRadiusAppliesToAccuracy') ]],
  ['increases and reductions to light radius also apply to area of effect at (\\d+)% of their value', (num: any) => [ mod('LightRadiusAppliesToAreaOfEffect', 'BASE', num) ]],
  ['increases and reductions to light radius also apply to ignite magnitude', [ flag('LightRadiusAppliesToIgniteMagnitude') ]],
  ['increases and reductions to light radius also apply to damage', [ flag('LightRadiusAppliesToDamage') ]],
  ['increases and reductions to cast speed also apply to trap throwing speed', [ flag('CastSpeedAppliesToTrapThrowingSpeed') ]],
  ['spells have \\+([\\d\\.]+) seconds? to total cast time', (num: any) => [ mod('TotalCastTime', 'BASE', num, undefined, ModFlag.Spell) ]],
  ['increases and reductions to armour also apply to energy shield recharge rate at (\\d+)% of their value', (num: any) => [ flag('ArmourAppliesToEnergyShieldRecharge'), mod('ImprovedArmourAppliesToEnergyShieldRecharge', 'MAX', num) ]],
  ['increases and reductions to projectile speed also apply to damage with bows', [ flag('ProjectileSpeedAppliesToBowDamage') ]],
  ['increases and reductions to mana regeneration rate also apply to energy shield recharge rate', [ flag('ManaRegenAppliesToEnergyShieldRecharge') ]],
  ['modifiers to maximum ([a-zA-Z]+) resistance also [ga][rp][ap][nl][ty] ?t?o? maximum ([a-zA-Z]+) and ([a-zA-Z]+) resistances?', (_: any, resFrom: any, resTo1: any, resTo2: any) => [
    mod((resFrom.replace(/^[a-z]/, upper)) + 'MaxResConvertTo' + (resTo1.replace(/^[a-z]/, upper)), 'BASE', 100),
    mod((resFrom.replace(/^[a-z]/, upper)) + 'MaxResConvertTo' + (resTo2.replace(/^[a-z]/, upper)), 'BASE', 100),
  ]],
  ['modifiers to ([a-zA-Z]+) resistance also [ga][rp][ap][nl][ty] ?t?o? ([a-zA-Z]+) and ([a-zA-Z]+) resistances? at (\\d+)% of their value', (_: any, resFrom: any, resTo1: any, resTo2: any, rate: any) => [
    mod((resFrom.replace(/^[a-z]/, upper)) + 'ResConvertTo' + (resTo1.replace(/^[a-z]/, upper)), 'BASE', tonumber(rate)),
    mod((resFrom.replace(/^[a-z]/, upper)) + 'ResConvertTo' + (resTo2.replace(/^[a-z]/, upper)), 'BASE', tonumber(rate)),
  ]],
  ['gain (\\d+)% of bow physical damage as extra damage of each element', (num: any) => [
    mod('PhysicalDamageGainAsLightning', 'BASE', num, undefined, ModFlag.Bow),
    mod('PhysicalDamageGainAsCold', 'BASE', num, undefined, ModFlag.Bow),
    mod('PhysicalDamageGainAsFire', 'BASE', num, undefined, ModFlag.Bow),
  ]],
  ['gain (\\d+)% of weapon physical damage as extra damage of each element', (num: any) => [
    mod('PhysicalDamageGainAsLightning', 'BASE', num, undefined, ModFlag.Weapon),
    mod('PhysicalDamageGainAsCold', 'BASE', num, undefined, ModFlag.Weapon),
    mod('PhysicalDamageGainAsFire', 'BASE', num, undefined, ModFlag.Weapon),
  ]],
  ['attacks with this weapon gain (\\d+)% of physical damage as extra damage of each element', (num: any) => [
    mod('PhysicalDamageGainAsLightning', 'BASE', num, undefined, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
    mod('PhysicalDamageGainAsCold', 'BASE', num, undefined, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
    mod('PhysicalDamageGainAsFire', 'BASE', num, undefined, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ]],
  ['gain (\\d+)% of physical damage as extra ([a-zA-Z]+) damage per ([a-zA-Z]+) socketed', (num: any, _: any, dmgType: any, jewel: any) => [
    mod('PhysicalDamageGainAs' + firstToUpper(dmgType), 'BASE', num, { type: 'Multiplier', var: firstToUpper(jewel) + 'SocketedIn{SlotName}' }),
  ]],
  ['gain (\\d+)% of physical damage as each damage types per ([a-zA-Z]+) socketed', (num: any, _: any, jewel: any) => {
    const mods: any[] = [];
    for (const dmgType of [ 'Physical', 'Lightning', 'Cold', 'Fire', 'Chaos' ]) {
    mods.push(mod('PhysicalDamageGainAs' + dmgType, 'BASE', num, { type: 'Multiplier', var: firstToUpper(jewel) + 'SocketedIn{SlotName}' }));
    }
    return mods;
  }],
  ['gain (\\d+)% of physical damage as extra damage of each element per spirit charge', (num: any) => [
    mod('PhysicalDamageGainAsLightning', 'BASE', num, { type: 'Multiplier', var: 'SpiritCharge' }),
    mod('PhysicalDamageGainAsCold', 'BASE', num, { type: 'Multiplier', var: 'SpiritCharge' }),
    mod('PhysicalDamageGainAsFire', 'BASE', num, { type: 'Multiplier', var: 'SpiritCharge' }),
  ]],
  ['gain (\\d+)% of damage as extra damage of all elements', (num: any) => [
    mod('DamageGainAsLightning', 'BASE', num),
    mod('DamageGainAsCold', 'BASE', num),
    mod('DamageGainAsFire', 'BASE', num),
  ]],
  ['attacks with this weapon have added ([a-zA-Z]+) damage equal to (\\d+)% to (\\d+)% of maximum ([a-zA-Z]+)', (_: any, damageType: any, min: any, max: any) => [
    mod(firstToUpper(damageType) + 'Min', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: tonumber(min) }, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
    mod(firstToUpper(damageType) + 'Max', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: tonumber(max) }, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ]],
  ['convert (\\d+)% of ([a-zA-Z]+) damage of ([a-zA-Z]+) skills to ([a-zA-Z]+) damage', (num: any, _: any, fromDmg: any, skillType: any, toDmg: any) => [
    mod(firstToUpper(fromDmg) + 'DamageConvertTo' + firstToUpper(toDmg), 'BASE', num, undefined, (ModFlag as Record<string, bigint>)[firstToUpper(skillType)])
  ]], // Twisted Empyrean
  ['gain (\\d+)% of weapon physical damage as extra damage of an? r?a?n?d?o?m? ?element', (num: any) => [ mod('PhysicalDamageGainAsRandom', 'BASE', num, undefined, ModFlag.Weapon) ]],
  ['gain (\\d+)% of physical damage as extra damage of a random element', (num: any) => [ mod('PhysicalDamageGainAsRandom', 'BASE', num ) ]],
  ['(\\d+)% chance for hits to deal (\\d+)% of physical damage as extra damage of a random element', (num: any, _: any, physPercent: any) => [ mod('PhysicalDamageGainAsRandom', 'BASE', (num * physPercent / 100) ) ]],
  ['gain (\\d+)% of physical damage as a random element if you\'ve cast (.*?) in the past (\\d+) seconds', (num: any, _: any, curse: any) => [ mod('PhysicalDamageGainAsRandom', 'BASE', num, { type: 'Condition', var: 'SelfCast' + curse.replace(/^[a-z]/, upper).replace(/ [a-z]/g, upper).replace(/ /g, '') }) ]],
  ['gain (\\d+)% of physical damage as extra damage of a random element while you are ignited', (num: any) => [ mod('PhysicalDamageGainAsRandom', 'BASE', num, { type: 'Condition', var: 'Ignited' }) ]],
  ['(\\d+)% of physical damage from hits with this weapon is converted to a random element', (num: any) => [ mod('PhysicalDamageConvertToRandom', 'BASE', num ) ]],
  ['(\\d+)% of physical damage converted to a random element', (num: any) => [ mod('PhysicalDamageConvertToRandom', 'BASE', num ) ]],
  ['nearby enemies convert (\\d+)% of their ([a-zA-Z]+) damage to ([a-zA-Z]+)', (num: any, _: any, damageFrom: any, damageTo: any) => [ mod('EnemyModifier', 'LIST', { mod: mod((damageFrom.replace(/^[a-z]/, upper)) + 'DamageConvertTo' + (damageTo.replace(/^[a-z]/, upper)), 'BASE', num ) }), ]],
  ['enemies ignited by you have (\\d+)% of ([a-zA-Z]+) damage they deal converted to ([a-zA-Z]+)', (num: any, _: any, damageFrom: any, damageTo: any) => [ mod('EnemyModifier', 'LIST', { mod: mod((damageFrom.replace(/^[a-z]/, upper)) + 'DamageConvertTo' + (damageTo.replace(/^[a-z]/, upper)), 'BASE', num, { type: 'Condition', var: 'Ignited' }) }), ]],
  ['enemies shocked by you have (\\d+)% of ([a-zA-Z]+) damage they deal converted to ([a-zA-Z]+)', (num: any, _: any, damageFrom: any, damageTo: any) => [ mod('EnemyModifier', 'LIST', { mod: mod((damageFrom.replace(/^[a-z]/, upper)) + 'DamageConvertTo' + (damageTo.replace(/^[a-z]/, upper)), 'BASE', num, { type: 'Condition', var: 'Shocked' }) }), ]],
  ['shield crush and spectral shield throw do not gain added physical damage based on armour or evasion on shield', [ flag('Condition:ShieldThrowCrushNoArmourEvasion', { type: 'SkillName', skillNameList: [ 'Spectral Shield Throw', 'Shield Crush' ], includeTransfigured: true })]],
  ['shield crush and spectral shield throw gains (\\d+) to (\\d+) added lightning damage per (\\d+) energy shield on shield', (_: any, min: any, max: any, num: any) => [
    mod('LightningMin', 'BASE', tonumber(min), undefined, 0n, { type: 'Condition', var: 'OffHandAttack' }, { type: 'PerStat', stat: 'EnergyShieldOnWeapon 2', div: tonumber(num) }, { type: 'SkillName', skillNameList: [ 'Spectral Shield Throw', 'Shield Crush' ], includeTransfigured: true }),
    mod('LightningMax', 'BASE', tonumber(max), undefined, 0n, { type: 'Condition', var: 'OffHandAttack' }, { type: 'PerStat', stat: 'EnergyShieldOnWeapon 2', div: tonumber(num) }, { type: 'SkillName', skillNameList: [ 'Spectral Shield Throw', 'Shield Crush' ], includeTransfigured: true }),
  ]],
  ['(\\d+)% of shield crush and spectral shield throw physical damage converted to lightning damage', (num: any) => [
    mod('SkillPhysicalDamageConvertToLightning', 'BASE', num, undefined, 0n, { type: 'SkillName', skillNameList: [ 'Spectral Shield Throw', 'Shield Crush' ], includeTransfigured: true }),
  ]],
  ['(\\d+)% of exsanguinate and reap physical damage converted to fire damage', (num: any) => [
    mod('SkillPhysicalDamageConvertToFire', 'BASE', num, undefined, 0n, { type: 'SkillName', skillNameList: [ 'Exsanguinate', 'Reap' ], includeTransfigured: true }),
  ]],
  ['-(\\d+)% of toxic rain physical damage converted to chaos damage', (num: any) => [
    mod('SkillPhysicalDamageConvertToChaos', 'BASE', -num, undefined, 0n, { type: 'SkillName', skillName: 'Toxic Rain', includeTransfigured: true }),
  ]],
  ['cobra lash and venom gyre have -(\\d+)% of physical damage converted to chaos damage', (num: any) => [
    mod('SkillPhysicalDamageConvertToChaos', 'BASE', -num, undefined, 0n, { type: 'SkillName', skillNameList: [ 'Cobra Lash', 'Venom Gyre' ] }),
  ]],
  ['(\\d+)% of consecrated path and purifying flame fire damage converted to chaos damage', (num: any) => [
    mod('SkillFireDamageConvertToChaos', 'BASE', num, undefined, 0n, { type: 'SkillName', skillNameList: [ 'Consecrated Path', 'Purifying Flame' ], includeTransfigured: true }),
  ]],
  ['(\\d+)% of manabond and stormbind lightning damage converted to cold damage', (num: any) => [
    mod('SkillLightningDamageConvertToCold', 'BASE', num, undefined, 0n, { type: 'SkillName', skillNameList: [ 'Manabond', 'Stormbind' ], includeTransfigured: true }),
  ]],
  ['exsanguinate debuffs deal fire damage per second instead of physical damage per second', [ flag('Condition:ExsanguinateDebuffIsFireDamage', { type: 'SkillName', skillName: 'Exsanguinate', includeTransfigured: true })]],
  ['reap debuffs deal fire damage per second instead of physical damage per second', [ flag('Condition:ReapDebuffIsFireDamage', { type: 'SkillName', skillName: 'Reap' })]],
  ['convert (\\d+)% of requirements to ([a-zA-Z]+)', (_: any, num: any, attr: any) => [
    flag('AttributeRequirementsConverted'),
    mod('AttributeRequirementsConvertedTo' + attr.replace(/^[a-z]/, upper), 'BASE', tonumber(num)),
  ]],
  // Crit
  ['your critical hit chance is lucky', [ flag('CritChanceLucky') ]],
  ['your critical hit chance is lucky while on low life', [ flag('CritChanceLucky', { type: 'Condition', var: 'LowLife' }) ]],
  ['your critical hit chance is lucky while focus?sed', [ flag('CritChanceLucky', { type: 'Condition', var: 'Focused' }) ]],
  ['your critical hits do not deal extra damage', [ flag('NoCritMultiplier') ]],
  ['critical hits do not deal extra damage', [ flag('NoCritMultiplier') ]],
  ['you have no critical damage bonus', [ flag('NoCritMultiplier') ]],
  ['hits with this weapon have no critical damage bonus', [ flag('NoCritMultiplier', { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['minion critical hits do not deal extra damage', [ mod('MinionModifier', 'LIST', { mod: flag('NoCritMultiplier') }) ]],
  ['lightning damage with non-critical hits is lucky', [ flag('LightningNoCritLucky') ]],
  ['your damage with critical hits is lucky', [ flag('CritLucky') ]],
  ['forks critical hits', [ flag('BifurcateCrit') ]],
  ['bifurcates critical hits', [ flag('BifurcateCrit') ]],
  ['enemy critical hit chance against you is unlucky', [ flag('EnemyUnluckyCrit') ]],
  ['critical hits deal no damage', [ mod('Damage', 'MORE', -100, { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['critical hit chance is increased by uncapped lightning resistance', [ flag('CritChanceIncreasedByUncappedLightningRes') ]],
  ['critical hit chance is increased by lightning resistance', [ flag('CritChanceIncreasedByLightningRes') ]],
  ['critical hit chance is increased by overcapped lightning resistance', [ flag('CritChanceIncreasedByOvercappedLightningRes') ]],
  ['barrage and frenzy have (\\d+)% increased critical hit chance per endurance charge', (num: any) => [ mod('CritChance', 'INC', num, { type: 'Multiplier', var: 'EnduranceCharge' }, { type: 'SkillName', skillNameList: [ 'Barrage', 'Frenzy' ], includeTransfigured: true }) ]],
  ['\\+(\\d+)% to critical damage bonus per power charge', (num: any) => [ mod('CritMultiplier', 'INC', num, { type: 'Multiplier', var: 'PowerCharge' }) ]],
  ['non-critical hits deal (\\d+)% damage', (num: any) => [ mod('Damage', 'MORE', -100 + num, undefined, ModFlag.Hit, { type: 'Condition', var: 'CriticalStrike', neg: true }) ]],
  ['non-critical hits deal no damage', [ mod('Damage', 'MORE', -100, undefined, ModFlag.Hit, { type: 'Condition', var: 'CriticalStrike', neg: true }) ]],
  ['non-critical hits deal (\\d+)% less damage', (num: any) => [ mod('Damage', 'MORE', -num, undefined, ModFlag.Hit, { type: 'Condition', var: 'CriticalStrike', neg: true }) ]],
  ['spell skills always deal critical hits on final repeat', [ flag('SpellSkillsAlwaysDealCriticalStrikesOnFinalRepeat', undefined, ModFlag.Spell) ]],
  ['spell skills cannot deal critical hits except on final repeat', [ flag('SpellSkillsCannotDealCriticalStrikesExceptOnFinalRepeat', undefined, ModFlag.Spell), flag('', { type: 'Condition', var: 'alwaysFinalRepeat' }) ]],
  ['critical hits penetrate (\\d+)% of enemy elemental resistances while affected by zealotry', (num: any) => [ mod('ElementalPenetration', 'BASE', num, { type: 'Condition', var: 'CriticalStrike' }, { type: 'Condition', var: 'AffectedByZealotry' }) ]],
  ['attack critical hits ignore enemy monster elemental resistances', [ flag('IgnoreElementalResistances', { type: 'Condition', var: 'CriticalStrike' }, { type: 'SkillType', skillType: SkillType.Attack }) ]],
  ['critical hits ignore enemy monster lightning resistance', [ flag('IgnoreLightningResistance', { type: 'Condition', var: 'CriticalStrike' })]],
  ['treats enemy monster elemental resistance values as inverted', [ mod('HitsInvertEleResChance', 'CHANCE', 100, { type: 'Condition', var: '{Hand}Attack' }) ]] ,
  ['([\\+\\-]\\d+)% to critical damage bonus if you\'ve shattered an enemy recently', (num: any) => [ mod('CritMultiplier', 'BASE', num, { type: 'Condition', var: 'ShatteredEnemyRecently' }) ]],
  ['(\\d+)% chance to gain a flask charge when you deal a critical hit', (num: any) => [ mod('FlaskChargeOnCritChance', 'BASE', num) ]],
  ['gain a flask charge when you deal a critical hit', [ mod('FlaskChargeOnCritChance', 'BASE', 100) ]],
  ['gain a flask charge when you deal a critical hit while affected by precision', [ mod('FlaskChargeOnCritChance', 'BASE', 100, { type: 'Condition', var: 'AffectedByPrecision' }) ]],
  ['gain a flask charge when you deal a critical hit while at maximum frenzy charges', [ mod('FlaskChargeOnCritChance', 'BASE', 100, { type: 'StatThreshold', stat: 'FrenzyCharges', thresholdStat: 'FrenzyChargesMax' }) ]],
  ['enemies poisoned by you cannot deal critical hits', [ mod('EnemyModifier', 'LIST', { mod: flag('NeverCrit', { type: 'Condition', var: 'Poisoned' }) }), mod('EnemyModifier', 'LIST', { mod: flag('Condition:NeverCrit', { type: 'Condition', var: 'Poisoned' })}) ]],
  ['pinned enemies cannot deal critical hits', [ mod('EnemyModifier', 'LIST', { mod: flag('NeverCrit', { type: 'Condition', var: 'Pinned' }) }), mod('EnemyModifier', 'LIST', { mod: flag('Condition:NeverCrit', { type: 'Condition', var: 'Pinned' })}) ]],
  ['physical spell critical hits build pin', [ flag('CanPin', undefined, ModFlag.Spell, KeywordFlag.Physical, { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['enemies you mark cannot deal critical hits', [ mod('EnemyModifier', 'LIST', { mod: flag('NeverCrit', { type: 'Condition', var: 'Marked' }) }), mod('EnemyModifier', 'LIST', { mod: flag('Condition:NeverCrit', { type: 'Condition', var: 'Marked' })}) ]],
  ['hits against you cannot be critical hits if you\'ve been stunned recently', [ mod('EnemyModifier', 'LIST', { mod: flag('NeverCrit') }, {type: 'Condition', var: 'StunnedRecently' }), mod('EnemyModifier', 'LIST', { mod: flag('Condition:NeverCrit')}, {type: 'Condition', var: 'StunnedRecently' })]],
  ['nearby enemies cannot deal critical hits', [ mod('EnemyModifier', 'LIST', { mod: flag('NeverCrit')  }), mod('EnemyModifier', 'LIST', { mod: flag('Condition:NeverCrit') }) ]],
  ['hits against you are always critical hits', [ mod('EnemyModifier', 'LIST', { mod: flag('AlwaysCrit')  }), mod('EnemyModifier', 'LIST', { mod: flag('Condition:AlwaysCrit') }) ]],
  ['your hits are always critical hits', [ mod('CritChance', 'OVERRIDE', 100) ]],
  ['always deals critical hits against heavy stunned enemies', [ mod('CritChance', 'OVERRIDE', 100, { type: 'ActorCondition', actor: 'enemy', var: 'HeavyStunned' }, { type: 'Condition', var: '{Hand}Attack' } ) ]],
  ['hits have (\\d+)% increased critical hit chance against you', (num: any) => [ mod('EnemyCritChance', 'INC', num) ]],
  ['hits have (\\d+)% reduced critical hit chance against you', (num: any) => [ mod('EnemyCritChance', 'INC', -num) ]],
  ['stuns from critical hits have (\\d+)% increased duration', (num: any) => [ mod('EnemyStunDurationOnCrit', 'INC', num) ]],
  ['break armour on critical hit with spells equal to (\\d+)% of physical damage dealt', [ flag('Condition:CanArmourBreak', { type: 'GlobalEffect', effectType: 'Buff', effectName: 'ArmourBreak' }, { type: 'Condition', neg: true, var: 'NeverCrit' })]],
  // Generic Ailments
  ['enemies take (\\d+)% increased damage for each type of ailment you have inflicted on them', (num: any) => [
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Frozen' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Ignited' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Shocked' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Scorched' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Brittle' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Sapped' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Bleeding' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Poisoned' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Electrocuted' }),
  ]],
  ['non-channelling spells have (\\d+)% increased magnitude of ailments per (\\d+) maximum life', (num: any, _: any, div: any) => [ mod('AilmentMagnitude', 'INC', num, undefined, 0n, KeywordFlag.Spell, { type: 'SkillType', skillType: SkillType.Channel, neg: true }, { type: 'PerStat', stat: 'Life', div: tonumber(div) }) ]],
  ['non-channelling spells have (\\d+)% reduced magnitude of ailments per (\\d+) maximum life', (num: any, _: any, div: any) => [ mod('AilmentMagnitude', 'INC', -num, undefined, 0n, KeywordFlag.Spell, { type: 'SkillType', skillType: SkillType.Channel, neg: true }, { type: 'PerStat', stat: 'Life', div: tonumber(div) }) ]],
  ['(\\d+)% ([a-zA-Z]+) magnitude of elemental ailments you inflict', (num: any, _: any, dir: any) => { const val = dir === 'reduced' ? -num : num; return [
    mod('AilmentMagnitude', 'INC', val, undefined, 0n, KeywordFlag.Ignite),
    mod('EnemyShockMagnitude', 'INC', val),
    mod('EnemyChillMagnitude', 'INC', val),
  ]; }],
  ['(\\d+)% ([a-zA-Z]+) magnitude of elemental ailments you inflict with spells', (num: any, _: any, dir: any) => { const val = dir === 'reduced' ? -num : num; return [
    mod('AilmentMagnitude', 'INC', val, undefined, 0n, (KeywordFlag.Ignite | KeywordFlag.Spell | KeywordFlag.MatchAll)),
    mod('EnemyShockMagnitude', 'INC', val, undefined, 0n, KeywordFlag.Spell),
    mod('EnemyChillMagnitude', 'INC', val, undefined, 0n, KeywordFlag.Spell),
  ]; }],
  // Elemental Ailments
  ['enemies take (\\d+)% increased damage for each elemental ailment type among your ailments on them', (num: any) => [
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Frozen' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Ignited' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Shocked' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Scorched' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Brittle' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Sapped' }),
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Electrocuted' }),
  ]],
  ['(\\d+)% increased damage for each type of elemental ailment on enemy', (num: any) => [
    mod('Damage', 'INC', num, undefined, 0n, 0n, { type: 'ActorCondition', actor: 'enemy', var: 'Electrocuted' }),
    mod('Damage', 'INC', num, undefined, 0n, 0n, { type: 'ActorCondition', actor: 'enemy', var: 'Frozen' }),
    mod('Damage', 'INC', num, undefined, 0n, 0n, { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' }),
    mod('Damage', 'INC', num, undefined, 0n, 0n, { type: 'ActorCondition', actor: 'enemy', var: 'Ignited' }),
    mod('Damage', 'INC', num, undefined, 0n, 0n, { type: 'ActorCondition', actor: 'enemy', var: 'Shocked' }),
  ]],
  ['(\\d+)% increased elemental damage with hits and ailments for each type of elemental ailment on enemy', (num: any) => [
    mod('ElementalDamage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'ActorCondition', actor: 'enemy', var: 'Frozen' }),
    mod('ElementalDamage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' }),
    mod('ElementalDamage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'ActorCondition', actor: 'enemy', var: 'Ignited' }),
    mod('ElementalDamage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'ActorCondition', actor: 'enemy', var: 'Shocked' }),
    mod('ElementalDamage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'ActorCondition', actor: 'enemy', var: 'Scorched' }),
    mod('ElementalDamage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'ActorCondition', actor: 'enemy', var: 'Brittle' }),
    mod('ElementalDamage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'ActorCondition', actor: 'enemy', var: 'Sapped' }),
    mod('ElementalDamage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'ActorCondition', actor: 'enemy', var: 'Electrocuted' }),
  ]],
  ['your shocks can increase damage taken by up to a maximum of (\\d+)%', (num: any) => [ mod('ShockMax', 'OVERRIDE', num) ]],
  ['\\+(\\d+)% to maximum effect of shock', (num: any) => [ mod('ShockMax', 'BASE', num) ]],
  ['your elemental damage can shock', [ flag('ColdCanShock'), flag('FireCanShock') ]],
  ['your fire damage can shock', [ flag('FireCanShock') ]],
  ['all y?o?u?r? ?damage can freeze', [ flag('PhysicalCanFreeze'), flag('LightningCanFreeze'), flag('FireCanFreeze'), flag('ChaosCanFreeze') ]],
  ['all damage with maces and sceptres inflicts chill', [
    flag('PhysicalCanChill', { type: 'Condition', var: 'UsingMace' }),
    flag('LightningCanChill', { type: 'Condition', var: 'UsingMace' }),
    flag('FireCanChill', { type: 'Condition', var: 'UsingMace' }),
    flag('ChaosCanChill', { type: 'Condition', var: 'UsingMace' })
  ]],
  ['([a-zA-Z]+) damage from hits ?a?l?s?o? contributes to ([a-zA-Z]+\\s*[a-zA-Z]*) buildup', (_: any, damage: any, ailment: any) => [
    flag(firstToUpper(damage) + 'Can' + ailment.replace(/^[a-z]/, upper).replace(/ [a-z]/g, upper).replace(/ /g, ''))
  ]],
  ['all damage with this weapon causes ([a-zA-Z]+\\s*[a-zA-Z]*) buildup', (_: any, ailment: any) => [
    flag('Can' + ailment.replace(/^[a-z]/, upper).replace(/ [a-z]/g, upper).replace(/ /g, ''), { type: 'Condition', var: '{Hand}Attack' })
  ]],
  ['all damage from hits with this weapon contributes to ([a-zA-Z]+\\s*[a-zA-Z]*) buildup', (_: any, ailment: any) => [
    flag('Can' + ailment.replace(/^[a-z]/, upper).replace(/ [a-z]/g, upper).replace(/ /g, ''), { type: 'Condition', var: '{Hand}Attack' })
  ]],
  ['([a-zA-Z]+) damage is pinning', (_: any, damage: any) => [
    flag(firstToUpper(damage) + 'CanPin')
  ]],
  ['your cold damage can ignite', [ flag('ColdCanIgnite') ]],
  ['your lightning damage can ignite', [ flag('LightningCanIgnite') ]],
  ['all damage from lightning strike and frost blades hits can ignite', [
    flag('PhysicalCanIgnite', { type: 'SkillName', skillNameList: [ 'Lightning Strike', 'Frost Blades' ], includeTransfigured: true }),
    flag('ColdCanIgnite', { type: 'SkillName', skillNameList: [ 'Lightning Strike', 'Frost Blades' ], includeTransfigured: true }),
    flag('LightningCanIgnite', { type: 'SkillName', skillNameList: [ 'Lightning Strike', 'Frost Blades' ], includeTransfigured: true }),
    flag('ChaosCanIgnite', { type: 'SkillName', skillNameList: [ 'Lightning Strike', 'Frost Blades' ], includeTransfigured: true })
  ]],
  ['all damage from lightning arrow and ice shot hits can ignite', [
    flag('PhysicalCanIgnite', { type: 'SkillName', skillNameList: [ 'Lightning Arrow', 'Ice Shot' ], includeTransfigured: true }),
    flag('ColdCanIgnite', { type: 'SkillName', skillNameList: [ 'Lightning Arrow', 'Ice Shot' ], includeTransfigured: true }),
    flag('LightningCanIgnite', { type: 'SkillName', skillNameList: [ 'Lightning Arrow', 'Ice Shot' ], includeTransfigured: true }),
    flag('ChaosCanIgnite', { type: 'SkillName', skillNameList: [ 'Lightning Arrow', 'Ice Shot' ], includeTransfigured: true })
  ]],
  ['all damage from shock nova and storm call hits can ignite', [
    flag('PhysicalCanIgnite', { type: 'SkillName', skillNameList: [ 'Shock Nova', 'Storm Call' ], includeTransfigured: true }),
    flag('ColdCanIgnite', { type: 'SkillName', skillNameList: [ 'Shock Nova', 'Storm Call' ], includeTransfigured: true }),
    flag('LightningCanIgnite', { type: 'SkillName', skillNameList: [ 'Shock Nova', 'Storm Call' ], includeTransfigured: true }),
    flag('ChaosCanIgnite', { type: 'SkillName', skillNameList: [ 'Shock Nova', 'Storm Call' ], includeTransfigured: true })
  ]],
  ['your fire damage can shock but not ignite', [ flag('FireCanShock'), flag('FireCannotIgnite') ]],
  ['your cold damage can ignite but not freeze or chill', [ flag('ColdCanIgnite'), flag('ColdCannotFreeze'), flag('ColdCannotChill') ]],
  ['your cold damage cannot freeze', [ flag('ColdCannotFreeze') ]],
  ['your cold damage cannot chill', [ flag('ColdCannotChill') ]],
  ['your lightning damage can freeze but not shock', [ flag('LightningCanFreeze'), flag('LightningCannotShock') ]],
  ['your chaos damage can shock', [ flag('ChaosCanShock') ]],
  ['chaos damage from hits also contributes to shock chance', [ flag('ChaosCanShock') ]],
  ['your chaos damage can chill', [ flag('ChaosCanChill') ]],
  ['your chaos damage can ignite', [ flag('ChaosCanIgnite') ]],
  ['chaos damage can ignite, chill and shock', [ flag('ChaosCanIgnite'), flag('ChaosCanChill'), flag('ChaosCanShock') ]],
  ['your physical damage can chill', [ flag('PhysicalCanChill') ]],
  ['physical damage from hits contributes to chill magnitude and freeze buildup', [ flag('PhysicalCanChill'), flag('PhysicalCanFreeze') ]],
  ['your physical damage can shock', [ flag('PhysicalCanShock') ]],
  ['your physical damage can freeze', [ flag('PhysicalCanFreeze') ]],
  ['your lightning damage can freeze', [ flag('LightningCanFreeze') ]],
  ['you always ignite while burning', [ mod('EnemyIgniteChance', 'BASE', 100, { type: 'Condition', var: 'Burning' }) ]],
  ['critical hits do not a?l?w?a?y?s?i?n?h?e?r?e?n?t?l?y? freeze', [ flag('CritsDontAlwaysFreeze') ]],
  ['cannot inflict elemental ailments', [
    flag('CannotIgnite'),
    flag('CannotChill'),
    flag('CannotFreeze'),
    flag('CannotShock'),
    flag('CannotScorch'),
    flag('CannotBrittle'),
    flag('CannotSap'),
  ]],
  ['non-critical hits cannot inflict ailments', [ flag('AilmentsOnlyFromCrit') ]],
  ['flameblast and incinerate cannot inflict elemental ailments', [
    flag('CannotIgnite', { type: 'SkillName', skillNameList: [ 'Flameblast', 'Incinerate' ], includeTransfigured: true }),
    flag('CannotChill', { type: 'SkillName', skillNameList: [ 'Flameblast', 'Incinerate' ], includeTransfigured: true }),
    flag('CannotFreeze', { type: 'SkillName', skillNameList: [ 'Flameblast', 'Incinerate' ], includeTransfigured: true }),
    flag('CannotShock', { type: 'SkillName', skillNameList: [ 'Flameblast', 'Incinerate' ], includeTransfigured: true }),
    flag('CannotScorch', { type: 'SkillName', skillNameList: [ 'Flameblast', 'Incinerate'], includeTransfigured: true }),
    flag('CannotBrittle', { type: 'SkillName', skillNameList: [ 'Flameblast', 'Incinerate' ], includeTransfigured: true }),
    flag('CannotSap', { type: 'SkillName', skillNameList: [ 'Flameblast', 'Incinerate' ], includeTransfigured: true }),
  ]],
  ['you can inflict up to (\\d+) ignites on an enemy', (num: any) => [ flag('IgniteCanStack'), mod('IgniteStacks', 'OVERRIDE', num) ]],
  ['you can inflict an additional ignite on [ea][an]c?h? enemy', [ flag('IgniteCanStack'), mod('IgniteStacks', 'BASE', 1) ]],
  ['targets can be affected by \\+(\\d+) of your poisons at the same time', (num: any) => [ flag('PoisonCanStack'), mod('PoisonStacks', 'BASE', num) ]],
  ['enemies chilled by you take (\\d+)% increased burning damage', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('FireDamageTakenOverTime', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' }) ]],
  ['damaging ailments deal damage (\\d+)% faster', (num: any) => [ mod('IgniteFaster', 'INC', num), mod('BleedFaster', 'INC', num), mod('PoisonFaster', 'INC', num) ]],
  ['damaging ailments you inflict deal damage (\\d+)% faster while affected by malevolence', (num: any) => [
    mod('IgniteFaster', 'INC', num, { type: 'Condition', var: 'AffectedByMalevolence' }),
    mod('BleedFaster', 'INC', num, { type: 'Condition', var: 'AffectedByMalevolence' }),
    mod('PoisonFaster', 'INC', num, { type: 'Condition', var: 'AffectedByMalevolence' }),
  ]],
  ['ignited enemies burn (\\d+)% faster', (num: any) => [ mod('IgniteFaster', 'INC', num) ]],
  ['ignited enemies burn (\\d+)% slower', (num: any) => [ mod('IgniteSlower', 'INC', num) ]],
  ['enemies ignited by an attack burn (\\d+)% faster', (num: any) => [ mod('IgniteFaster', 'INC', num, undefined, ModFlag.Attack) ]],
  ['ignites you inflict with attacks deal damage (\\d+)% faster', (num: any) => [ mod('IgniteFaster', 'INC', num, undefined, ModFlag.Attack) ]],
  ['ignites you inflict deal damage (\\d+)% faster', (num: any) => [ mod('IgniteFaster', 'INC', num) ]],
  ['ignites you inflict deal damage (\\d+)% faster per ignite you have inflicted recently, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => [ mod('IgniteFaster', 'INC', num, { type: 'Multiplier', var: 'IgniteAppliedRecently', limit: tonumber(limit), limitTotal: true }) ]],
  ['ignites you inflict on blinded targets deal damage (\\d+)% faster', (num: any) => [ mod('IgniteFaster', 'INC', num, { type: 'ActorCondition', actor: 'enemy', var: 'Blinded' }) ]],
  ['(\\d+)% chance for ignites inflicted with lightning strike or frost blades to deal (\\d+)% more damage', (num: any, _: any, more: any) => [
    mod('Damage', 'MORE', tonumber(more) * num / 100, undefined, 0n, KeywordFlag.Ignite, { type: 'SkillName', skillNameList: [ 'Lightning Strike', 'Frost Blades' ], includeTransfigured: true }),
  ]],
  ['(\\d+)% chance for ignites inflicted with lightning arrow or ice shot to deal (\\d+)% more damage', (num: any, _: any, more: any) => [
    mod('Damage', 'MORE', tonumber(more) * num / 100, undefined, 0n, KeywordFlag.Ignite, { type: 'SkillName', skillNameList: [ 'Lightning Arrow', 'Ice Shot' ], includeTransfigured: true }),
  ]],
  ['(\\d+)% chance for ignites inflicted with shock nova or storm call to deal (\\d+)% more damage', (num: any, _: any, more: any) => [
    mod('Damage', 'MORE', tonumber(more) * num / 100, undefined, 0n, KeywordFlag.Ignite, { type: 'SkillName', skillNameList: [ 'Shock Nova', 'Storm Call' ], includeTransfigured: true}),
  ]],
  ['enemies ignited by you during f?l?a?s?k? ?effect take (\\d+)% increased damage', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Ignited' }) ]],
  ['enemies ignited by you take chaos damage instead of fire damage from ignite', [ flag('IgniteToChaos') ]],
  ['ignite you inflict deals chaos damage instead of fire damage', [
    flag('IgniteToChaos'),
    mod('SkillData', 'LIST', { key: 'IgniteToChaos', value: true }),
  ]],
  ['enemies chilled by your hits are shocked', () => [
    mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default, { type: 'ActorCondition', actor: 'enemy', var: 'ChilledByYourHits' }),
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Shocked', { type: 'Condition', var: 'ChilledByYourHits' }) })
  ]],
  ['cannot inflict ignite', [ flag('CannotIgnite') ]],
  ['cannot inflict freeze or chill', [ flag('CannotFreeze'), flag('CannotChill') ]],
  ['cannot inflict shock', [ flag('CannotShock') ]],
  ['cannot ignite, chill, freeze or shock', [ flag('CannotIgnite'), flag('CannotChill'), flag('CannotFreeze'), flag('CannotShock') ]],
  ['shock enemies as though dealing (\\d+)% more damage', (num: any) => [ mod('ShockAsThoughDealing', 'MORE', num) ]],
  ['chill enemies as though dealing (\\d+)% more damage', (num: any) => [ mod('ChillAsThoughDealing', 'MORE', num) ]],
  ['inflict non-damaging ailments as though dealing (\\d+)% more damage', (num: any) => [
    mod('ShockAsThoughDealing', 'MORE', num),
    mod('ChillAsThoughDealing', 'MORE', num),
    mod('FreezeAsThoughDealing', 'MORE', num),
    mod('ScorchAsThoughDealing', 'MORE', num),
    mod('BrittleAsThoughDealing', 'MORE', num),
    mod('SapAsThoughDealing', 'MORE', num),
  ]],
  ['non-damaging elemental ailments you inflict have (\\d+)% more effect', (num: any) => [
    mod('EnemyShockMagnitude', 'MORE', num),
    mod('EnemyChillMagnitude', 'MORE', num),
    mod('EnemyFreezeBuildup', 'MORE', num),
  ]],
  ['modifiers to stun buildup apply to freeze buildup instead for ([a-zA-Z]+)', (_: any, skill: any) => [
    flag('FreezeBuildupInsteadOfStunBuildup', { type: 'SkillName', skillName: firstToUpper(skill), includeTransfigured: true }),
    flag('CannotStun', { type: 'SkillName', skillName: firstToUpper(skill), includeTransfigured: true }),
    flag('CannotHeavyStun', { type: 'SkillName', skillName: firstToUpper(skill), includeTransfigured: true }),
  ]],
  ['immun[ei]t?y? to elemental ailments while on consecrated ground if you have at least (\\d+) devotion', (num: any) => [ flag('ElementalAilmentImmune', { type: 'Condition', var: 'OnConsecratedGround' }, { type: 'StatThreshold', stat: 'Devotion', threshold: num }), ]],
  ['freeze enemies as though dealing (\\d+)% more damage', (num: any) => [ mod('FreezeAsThoughDealing', 'MORE', num) ]],
  ['freeze chilled enemies as though dealing (\\d+)% more damage', (num: any) => [ mod('FreezeAsThoughDealing', 'MORE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' }) ]],
  ['manabond and stormbind freeze enemies as though dealing (\\d+)% more damage', (num: any) => [ mod('FreezeAsThoughDealing', 'MORE', num, { type: 'SkillName', skillNameList: [ 'Manabond', 'Stormbind' ], includeTransfigured: true }) ]],
  ['(\\d+)% chance to inflict brittle on enemies when you block their damage', (num: any) => [ mod('EnemyBrittleChance', 'BASE', num) ]],
  ['(\\d+)% chance to inflict sap on enemies when you block their damage', (num: any) => [ mod('EnemySapChance', 'BASE', num) ]],
  ['(\\d+)% chance to inflict scorch on enemies when you block their damage', (num: any) => [ mod('EnemyScorchChance', 'BASE', num) ]],
  ['scorch enemies in close range when you block', [ mod('EnemyScorchChance', 'BASE', 100) ]],
  ['(\\d+)% chance to shock attackers for (\\d+) seconds on block', () => [ mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default) ]],
  ['shock attackers for (\\d+) seconds on block', () => [
    mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default, { type: 'Condition', var: 'BlockedRecently' }),
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Shocked') }, { type: 'Condition', var: 'BlockedRecently' }),
  ]],
  ['shock nearby enemies for (\\d+) seconds when you focus', () => [
    mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default, { type: 'Condition', var: 'Focused' }),
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Shocked') }, { type: 'Condition', var: 'Focused' }),
  ]],
  ['shock yourself for (\\d+) seconds when you focus', () => [
    mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default, { type: 'Condition', var: 'Focused' }),
    flag('Condition:Shocked', { type: 'Condition', var: 'Focused' }),
  ]],
  ['drops shocked ground while moving, lasting (\\d+) seconds', () => [ mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default, { type: 'ActorCondition', actor: 'enemy', var: 'OnShockedGround' }) ]],
  ['while a unique enemy is in your presence, drops shocked ground while moving, lasting (\\d+) seconds', () => [ mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default, { type: 'ActorCondition', actor: 'enemy', var: 'OnShockedGround' }, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' }) ]],
  ['while a pinnacle atlas boss is in your presence, drops shocked ground while moving, lasting (\\d+) seconds', () => [ mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default, { type: 'ActorCondition', actor: 'enemy', var: 'OnShockedGround' }, { type: 'ActorCondition', actor: 'enemy', var: 'PinnacleBoss' }) ]],
  ['\\+(\\d+)% chance to ignite, freeze, shock, and poison cursed enemies', (num: any) => [
    mod('EnemyIgniteChance', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' }),
    mod('EnemyFreezeChance', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' }),
    mod('EnemyShockChance', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' }),
    mod('PoisonChance', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' }),
  ]],
  ['you have scorching conflux, brittle conflux and sapping conflux while your two highest attributes are equal', [
    mod('EnemyScorchChance', 'BASE', 100, { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    mod('EnemyBrittleChance', 'BASE', 100, { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    mod('EnemySapChance', 'BASE', 100, { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('PhysicalCanScorch', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('LightningCanScorch', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('ColdCanScorch', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('ChaosCanScorch', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('PhysicalCanBrittle', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('LightningCanBrittle', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('FireCanBrittle', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('ChaosCanBrittle', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('PhysicalCanSap', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('ColdCanSap', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('FireCanSap', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
    flag('ChaosCanSap', { type: 'Condition', var: 'TwoHighestAttributesEqual' }),
  ]],
  ['all damage from cold snap and creeping frost can sap', [
    flag('PhysicalCanSap', { type: 'SkillName', skillNameList: [ 'Cold Snap', 'Creeping Frost' ], includeTransfigured: true}),
    flag('ColdCanSap', { type: 'SkillName', skillNameList: [ 'Cold Snap', 'Creeping Frost' ], includeTransfigured: true}),
    flag('FireCanSap', { type: 'SkillName', skillNameList: [ 'Cold Snap', 'Creeping Frost' ], includeTransfigured: true}),
    flag('ChaosCanSap', { type: 'SkillName', skillNameList: [ 'Cold Snap', 'Creeping Frost' ], includeTransfigured: true}),
  ]],
  ['always inflict scorch, brittle and sapped with elemental hit and wild strike hits', [
    mod('EnemyScorchChance', 'BASE', 100, { type: 'SkillName', skillNameList: [ 'Elemental Hit', 'Wild Strike' ], includeTransfigured: true}),
    mod('EnemyBrittleChance', 'BASE', 100, { type: 'SkillName', skillNameList: [ 'Elemental Hit', 'Wild Strike' ], includeTransfigured: true}),
    mod('EnemySapChance', 'BASE', 100, { type: 'SkillName', skillNameList: [ 'Elemental Hit', 'Wild Strike' ], includeTransfigured: true}),
  ]],
  ['critical hits do not inherently apply non-damaging ailments', [
    flag('CritsDontAlwaysChill'),
    flag('CritsDontAlwaysFreeze'),
    flag('CritsDontAlwaysShock'),
  ]],
  ['critical hits do not inherently ignite', [
    flag('CritsDontAlwaysIgnite')
  ]],
  ['always scorch while affected by anger', [ mod('EnemyScorchChance', 'BASE', 100, { type: 'Condition', var: 'AffectedByAnger' }) ]],
  ['always inflict brittle while affected by hatred', [ mod('EnemyBrittleChance', 'BASE', 100, { type: 'Condition', var: 'AffectedByHatred' }) ]],
  ['always sap while affected by wrath', [ mod('EnemySapChance', 'BASE', 100, { type: 'Condition', var: 'AffectedByWrath' }) ]],
  ['(\\d+)% chance to sap enemies in chilling areas', (num: any) => [ mod('EnemySapChance', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'InChillingArea' }) ]],
  ['(\\d+)% chance for cold snap and creeping frost to sap enemies in chilling areas', (num: any) => [ mod('EnemySapChance', 'BASE', num, { type: 'SkillName', skillNameList: [ 'Cold Snap', 'Creeping Frost' ], includeTransfigured: true }, { type: 'ActorCondition', actor: 'enemy', var: 'InChillingArea' })]],
  ['drops burning ground while moving, dealing (\\d+) fire damage per second for \\d+ seconds', (num: any) => [ mod('DropsBurningGround', 'BASE', num) ]],
  ['take (\\d+) fire damage per second while flame-touched', (num: any) => [ mod('FireDegen', 'BASE', num, { type: 'Condition', var: 'AffectedByApproachingFlames' }) ]],
  ['gain adrenaline when you become flame-touched', [ flag('Condition:Adrenaline', { type: 'Condition', var: 'AffectedByApproachingFlames' }) ]],
  ['lose adrenaline when you cease to be flame-touched', []],
  ['modifiers to ignite duration on you apply to all elemental ailments', [ flag('IgniteDurationAppliesToElementalAilments') ]],
  ['chance to avoid being shocked applies to all elemental ailments', [ flag('ShockAvoidAppliesToElementalAilments') ]], // typo / old wording change
  ['modifiers to chance to avoid being shocked apply to all elemental ailments', [ flag('ShockAvoidAppliesToElementalAilments') ]],
  ['enemies permanently take (\\d+)% increased damage for each second they\'ve ever been frozen by you, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num, { type: 'Condition', var: 'FrozenByYou' }, { type: 'Multiplier', var: 'FrozenByYouSeconds', limit: limit / num }) }) ]],
  ['enemies permanently take (\\d+)% increased damage for each second they\'ve ever been chilled by you, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num, { type: 'Condition', var: 'ChilledByYou' }, { type: 'Multiplier', var: 'ChilledByYouSeconds', limit: limit / num }) }) ]],
  ['modifiers to chance to suppress spell damage also apply to chance to avoid elemental ailments at (\\d+)% of their value', (num: any) => [
    mod('SpellSuppressionAppliesToAilmentAvoidancePercent', 'BASE', num),
    flag('SpellSuppressionAppliesToAilmentAvoidance')
  ]],
  ['enemies chilled by your hits have damage taken increased by chill effect', [ flag('ChillEffectIncDamageTaken') ]],
  ['enemies chilled by your hits increase damage taken by chill magnitude', [ flag('ChillEffectIncDamageTaken') ]],
  ['elemental damage from hits contributes to flammability, ignite, and chill magnitudes, freeze buildup, and shock chance', [
    flag('FireCanChill'), flag('FireCanFreeze'), flag('FireCanShock'),
    flag('ColdCanIgnite'), flag('ColdCanShock'),
    flag('LightningCanIgnite'), flag('LightningCanChill'), flag('LightningCanFreeze'),
  ]],
  // Bleed
  ['melee attacks cause bleeding', [ mod('BleedChance', 'BASE', 100, undefined, ModFlag.Melee) ]],
  ['attacks cause bleeding when hitting cursed enemies', [ mod('BleedChance', 'BASE', 100, undefined, ModFlag.Attack, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' }) ]],
  ['melee critical hits cause bleeding', [ mod('BleedChance', 'BASE', 100, undefined, ModFlag.Melee, { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['causes bleeding on melee critical hit', [ mod('BleedChance', 'BASE', 100, undefined, ModFlag.Melee, { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['melee critical hits have (\\d+)% chance to cause bleeding', (num: any) => [ mod('BleedChance', 'BASE', num, undefined, ModFlag.Melee, { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['attacks always inflict bleeding while you have cat\'s stealth', [ mod('BleedChance', 'BASE', 100, undefined, ModFlag.Attack, { type: 'Condition', var: 'AffectedByCat\'sStealth' }) ]],
  ['you have crimson dance while you have cat\'s stealth', [ mod('Keystone', 'LIST', 'Crimson Dance', { type: 'Condition', var: 'AffectedByCat\'sStealth' }) ]],
  ['you have crimson dance if you have dealt a critical hit recently', [ mod('Keystone', 'LIST', 'Crimson Dance', { type: 'Condition', var: 'CritRecently' }) ]],
  ['bleeding you inflict deals fire damage instead of physical damage', [
    flag('BleedToFire'),
    mod('SkillData', 'LIST', { key: 'BleedToFire', value: true }),
  ]],
  ['bleeding you inflict deals damage (\\d+)% faster', (num: any) => [ mod('BleedFaster', 'INC', num) ]],
  ['bleeding you inflict on non-bleeding enemies deals (\\d+)% more damage', (num: any) => [
    mod('Damage', 'MORE', num, undefined, 0n, KeywordFlag.Bleed, { type: 'Condition', var: 'SingleBleed' }),
  ]],
  ['(\\d+)% chance for bleeding inflicted with this weapon to deal (\\d+)% more damage', (num: any, _: any, more: any) => [
    mod('Damage', 'MORE', tonumber(more) * num / 100, undefined, 0n, KeywordFlag.Bleed, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ]],
  ['(\\d+)% chance for bleeding inflicted with cobra lash or venom gyre to deal (\\d+)% more damage', (num: any, _: any, more: any) => [
    mod('Damage', 'MORE', tonumber(more) * num / 100, undefined, 0n, KeywordFlag.Bleed, { type: 'SkillName', skillNameList: [ 'Cobra Lash', 'Venom Gyre' ] }),
  ]],
  ['bleeding you inflict deals damage (\\d+)% faster per frenzy charge', (num: any) => [ mod('BleedFaster', 'INC', num, { type: 'Multiplier', var: 'FrenzyCharge' }) ]],
  ['rain of arrows and toxic rain deal (\\d+)% more damage with bleeding', (num: any) => [
    mod('Damage', 'MORE', num, undefined, 0n, KeywordFlag.Bleed, { type: 'SkillName', skillNameList: [ 'Rain of Arrows', 'Toxic Rain' ], includeTransfigured: true }),
  ]],
  ['elemental damage also contributes to bleeding magnitude', [
    flag('FireCanBleed'),
    flag('ColdCanBleed'),
    flag('LightningCanBleed'),
  ]],
  ['([a-zA-Z]+) damage from hits also contributes to flammability and ignite magnitudes', (_: any, type: any) => [
    flag(firstToUpper(type) + 'CanIgnite')
  ]],
  ['([a-zA-Z]+) damage also contributes to bleeding magnitude', (_: any, type: any) => [
    flag(firstToUpper(type) + 'CanBleed')
  ]],
  // Impale and Bleed
  ['(\\d+)% increased effect of impales inflicted by hits that also inflict bleeding', (num: any) => [
    mod('ImpaleEffectOnBleed', 'INC', num, undefined, 0n, KeywordFlag.Hit)
  ]],
  ['(\\d+)% chance for blade vortex and blade blast to impale enemies on hit', (num: any) => [  mod('ImpaleChance', 'BASE', num, { type: 'SkillName', skillNameList: [ 'Blade Vortex', 'Blade Blast' ], includeTransfigured: true }) ]],
  ['critical hits with spells inflict impale', [ mod('ImpaleChance', 'BASE', 100, undefined, ModFlag.Spell, { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['(\\d+)% chance on hitting an enemy for all impales on that enemy to last for an additional hit', (num: any) => [
    mod('ImpaleAdditionalDurationChance', 'BASE', num)
  ]],
  // Poison and Bleed
  ['(\\d+)% increased damage with bleeding inflicted on poisoned enemies', (num: any) => [
    mod('Damage', 'INC', num, undefined, 0n, KeywordFlag.Bleed, { type: 'ActorCondition', actor: 'enemy', var: 'Poisoned' })
  ]],
  // Poison
  ['y?o?u?r? ?fire damage can poison', [ flag('FireCanPoison') ]],
  ['y?o?u?r? ?cold damage can poison', [ flag('ColdCanPoison') ]],
  ['y?o?u?r? ?lightning damage can poison', [ flag('LightningCanPoison') ]],
  ['all damage from hits with this weapon can poison', [
    flag('FireCanPoison', { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
    flag('ColdCanPoison', { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
    flag('LightningCanPoison', { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack })
  ]],
  ['all damage inflicts poison while affected by glorious madness', [
    mod('PoisonChance', 'BASE', 100, { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('FireCanPoison', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('ColdCanPoison', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('LightningCanPoison', { type: 'Condition', var: 'AffectedByGloriousMadness' })
  ]],
  ['all damage from blast rain and artillery ballista hits can poison', [
    flag('FireCanPoison', { type: 'SkillName', skillNameList: [ 'Blast Rain', 'Artillery Ballista' ] }),
    flag('ColdCanPoison', { type: 'SkillName', skillNameList: [ 'Blast Rain', 'Artillery Ballista' ] }),
    flag('LightningCanPoison', { type: 'SkillName', skillNameList: [ 'Blast Rain', 'Artillery Ballista' ] })
  ]],
  ['all damage from hits with freezing pulse and eye of winter can poison', [
    flag('FireCanPoison', { type: 'SkillName', skillNameList: [ 'Freezing Pulse', 'Eye of Winter' ], includeTransfigured: true }),
    flag('ColdCanPoison', { type: 'SkillName', skillNameList: [ 'Freezing Pulse', 'Eye of Winter' ], includeTransfigured: true }),
    flag('LightningCanPoison', { type: 'SkillName', skillNameList: [ 'Freezing Pulse', 'Eye of Winter' ], includeTransfigured: true })
  ]],
  ['all damage from you and allies in your presence contributes to ignite chance and magnitude', [
    mod('ExtraAura', 'LIST', { mod: flag('ColdCanIgnite') }),
    mod('ExtraAura', 'LIST', { mod: flag('LightningCanIgnite') }),
    mod('ExtraAura', 'LIST', { mod: flag('ChaosCanIgnite') }),
    mod('ExtraAura', 'LIST', { mod: flag('PhysicalCanIgnite') }),
  ]],
  ['all damage from you and allies in your presence contributes to flammability and ignite magnitudes', [
    mod('ExtraAura', 'LIST', { mod: flag('ColdCanIgnite') }),
    mod('ExtraAura', 'LIST', { mod: flag('LightningCanIgnite') }),
    mod('ExtraAura', 'LIST', { mod: flag('ChaosCanIgnite') }),
    mod('ExtraAura', 'LIST', { mod: flag('PhysicalCanIgnite') }),
  ]],
  ['your chaos damage poisons enemies', [ mod('ChaosPoisonChance', 'BASE', 100) ]],
  ['your chaos damage has (\\d+)% chance to poison enemies', (num: any) => [ mod('ChaosPoisonChance', 'BASE', num) ]],
  ['melee attacks poison on hit', [ mod('PoisonChance', 'BASE', 100, undefined, ModFlag.Melee) ]],
  ['melee critical hits have (\\d+)% chance to poison the enemy', (num: any) => [ mod('PoisonChance', 'BASE', num, undefined, ModFlag.Melee, { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['critical hits with daggers have a (\\d+)% chance to poison the enemy', (num: any) => [ mod('PoisonChance', 'BASE', num, undefined, ModFlag.Dagger, { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['critical hits with daggers poison the enemy', [ mod('PoisonChance', 'BASE', 100, undefined, ModFlag.Dagger, { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['poison cursed enemies on hit', [ mod('PoisonChance', 'BASE', 100, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' }) ]],
  ['always poison on hit with attacks', [ mod('PoisonChance', 'BASE', 100, undefined, 0n, KeywordFlag.Attack) ]],
  ['physical spell hits inflict bleeding', [ mod('BleedChance', 'BASE', 100, undefined, (ModFlag.Spell | ModFlag.Hit), 0n, { type: 'SkillType', skillType: SkillType.Physical }) ]], ['always poison on hit against cursed enemies', [ mod('PoisonChance', 'BASE', 100, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' }) ]],
  ['wh[ie][ln]e? at maximum frenzy charges, attacks poison enemies', [ mod('PoisonChance', 'BASE', 100, undefined, ModFlag.Attack, { type: 'StatThreshold', stat: 'FrenzyCharges', thresholdStat: 'FrenzyChargesMax' }) ]],
  ['traps and mines have a (\\d+)% chance to poison on hit', (num: any) => [ mod('PoisonChance', 'BASE', num, undefined, 0n, (KeywordFlag.Trap | KeywordFlag.Mine)) ]],
  ['poisons you inflict deal damage (\\d+)% faster', (num: any) => [ mod('PoisonFaster', 'INC', num) ]],
  ['(\\d+)% chance for poisons inflicted with this weapon to deal (\\d+)% more damage', (num: any, _: any, more: any) => [
    mod('Damage', 'MORE', tonumber(more) * num / 100, undefined, 0n, KeywordFlag.Poison, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ]],
  ['(\\d+)% chance for poisons inflicted with blast rain or artillery balls?i?s?ta to deal (\\d+)% more damage', (num: any, _: any, more: any) => [
    mod('Damage', 'MORE', tonumber(more) * num / 100, undefined, 0n, KeywordFlag.Poison, { type: 'SkillName', skillNameList: [ 'Blast Rain', 'Artillery Ballista' ] }),
  ]],
  ['(\\d+)% chance for poisons inflicted with freezing pulse and eye of winter to deal (\\d+)% more damage', (num: any, _: any, more: any) => [
    mod('Damage', 'MORE', tonumber(more) * num / 100, undefined, 0n, KeywordFlag.Poison, { type: 'SkillName', skillNameList: [ 'Freezing Pulse', 'Eye of Winter' ], includeTransfigured: true }),
  ]],

  ['poisons you inflict on non-poisoned enemies deal (\\d+)% increased damage', (num: any) => [
    mod('Damage', 'INC', num, undefined, 0n, KeywordFlag.Poison, { type: 'Condition', var: 'SinglePoison' })
  ]],
  ['poisons inflicted by sunder or ground slam on non-poisoned enemies deal (\\d+)% increased damage', (num: any) => [
    mod('Damage', 'INC', num, undefined, 0n, KeywordFlag.Poison, { type: 'Condition', var: 'SinglePoison' }, { type: 'SkillName', skillNameList: [ 'Sunder', 'Ground Slam' ], includeTransfigured: true })
  ]],
  ['poisons on you expire (\\d+)% slower', (num: any) => [ mod('SelfPoisonDebuffExpirationRate', 'BASE', -num) ]],
  ['any number of poisons from this weapon can affect a target at the same time', [ // Splinter of Lorrata
    flag('PoisonCanStack'),
    mod('PoisonStacks', 'OVERRIDE', Infinity, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.NonWeaponAttack, neg: true })
  ]],
  ['critical hits poison the enemy', [ mod('PoisonChance', 'OVERRIDE', 100, { type: 'Condition', var: 'CriticalStrike' })]],
  ['always poison on hit with this weapon', [ mod('PoisonChance', 'OVERRIDE', 100 , undefined, ModFlag.Weapon, 0n, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.NonWeaponAttack, neg: true })]],
  // Suppression / deflection
  ['gain deflection rating equal to (\\d+)% of evasion rating', (num: any) => [ mod('EvasionGainAsDeflection', 'BASE', num) ]],
  ['gain deflection rating equal to (\\d+)% of armour', (num: any) => [ mod('ArmourGainAsDeflection', 'BASE', num) ]],
  ['prevent \\+(\\d+)% of damage from deflected hits', (num: any) => [ mod('DeflectEffect', 'BASE', num) ]],
  ['chance to deflect is lucky', [ flag('DeflectIsLucky') ]],
  ['chance to deflect is lucky while on low life', [ flag('DeflectIsLucky', { type: 'Condition', var: 'LowLife' }), ]],
  ['y?o?u?r? ?chance to suppress spell damage is lucky', [ flag('SpellSuppressionChanceIsLucky') ]],
  ['y?o?u?r? ?chance to suppress spell damage is unlucky', [ flag('SpellSuppressionChanceIsUnlucky') ]],
  ['prevent \\+(\\d+)% of suppressed spell damage', (num: any) => [ mod('SpellSuppressionEffect', 'BASE', num) ]],
  ['prevent \\+(\\d+)% of suppressed spell damage per hit suppressed recently', (num: any) => [
    mod('SpellSuppressionEffect', 'BASE', num, { type: 'Multiplier', var: 'HitsSuppressedRecently' })
  ]],
  ['inflict fire, cold and lightning exposure on enemies when you suppress their spell damage', [
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }, { type: 'Condition', var: 'SuppressedRecently' }),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }, { type: 'Condition', var: 'SuppressedRecently' }),
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }, { type: 'Condition', var: 'SuppressedRecently' })
  ]],
  ['critical hit chance is increased by chance to suppress spell damage', [ flag('CritChanceIncreasedBySpellSuppressChance') ]],
  ['you take (\\d+)% reduced extra damage from suppressed critical hits', (num: any) => [ mod('ReduceSuppressedCritExtraDamage', 'BASE', num) ]],
  ['\\+(\\d+)% chance to suppress spell damage if your e?q?u?i?p?p?e?d? ?boots, helmet and gloves have evasion', (num: any) => [
    mod('SpellSuppressionChance', 'BASE', tonumber(num),
    { type: 'StatThreshold', stat: 'EvasionOnBoots', threshold: 1},
    { type: 'StatThreshold', stat: 'EvasionOnHelmet', threshold: 1},
    { type: 'StatThreshold', stat: 'EvasionOnGloves', threshold: 1}
    )
  ]],
  ['evasion rating is doubled against projectile attacks', [ mod('ProjectileEvasion', 'MORE', 100) ]],
  ['evasion rating is doubled against melee attacks', [ mod('MeleeEvasion', 'MORE', 100) ]],
  ['\\+(\\d+)% chance to suppress spell damage for each dagger you\'re wielding', (num: any) => [
    mod('SpellSuppressionChance', 'BASE', num, { type: 'Condition', var: 'UsingDagger' } ),
    mod('SpellSuppressionChance', 'BASE', num, { type: 'Condition', var: 'DualWieldingDaggers' }),
  ]],
  // Buffs/debuffs
  ['phasing', [ flag('Condition:Phasing') ]],
  ['onslaught', [ flag('Condition:Onslaught') ]],
  ['rampage', [ flag('Condition:Rampage') ]],
  ['soul eater', [ flag('Condition:CanHaveSoulEater') ]],
  ['unholy might', [ flag('Condition:UnholyMight') ]],
  ['chaotic might', [ flag('Condition:ChaoticMight') ]],
  ['elusive', [ flag('Condition:CanBeElusive') ]],
  ['adrenaline', [ flag('Condition:Adrenaline') ]],
  ['arcane surge', [ flag('Condition:ArcaneSurge') ]],
  ['your aura buffs do not affect allies', [ flag('SelfAurasCannotAffectAllies') ]],
  ['your curses have (\\d+)% increased effect if (\\d+)% of curse duration expired', (num: any, _: any, limit: any) => [
    mod('CurseEffect', 'INC', num, { type: 'MultiplierThreshold', actor: 'enemy', var: 'CurseExpired', threshold: tonumber(limit) }, { type: 'SkillType', skillType: SkillType.AppliesCurse })
  ]],
  ['your curses have (\\d+)% increased magnitudes if (\\d+)% of curse duration expired', (num: any, _: any, limit: any) => [
    mod('Magnitude', 'INC', num, { type: 'MultiplierThreshold', actor: 'enemy', var: 'CurseExpired', threshold: tonumber(limit) }, { type: 'SkillType', skillType: SkillType.AppliesCurse })
  ]],
  ['non-aura hexes expire upon reaching (\\d+)% of base effect non-aura hexes gain (\\d+)% increased effect per second', (limit: any, _: any, num: any) => [
    mod('CurseEffect', 'INC', tonumber(num), { type: 'Multiplier', actor: 'enemy', var: 'CurseDurationExpired', limit: tonumber(limit), limitTotal: true }, { type: 'SkillType', skillType: SkillType.Aura, neg: true }, { type: 'SkillType', skillType: SkillType.Hex })
  ]],
  ['enemies cursed by you have malediction if (\\d+)% of curse duration expired', (num: any) => [
    mod('EnemyModifier', 'LIST', { mod: flag('HasMalediction', { type: 'MultiplierThreshold', var: 'CurseExpired', threshold: tonumber(num) }, { type: 'ActorCondition', var: 'Cursed' }) }),
  ]],
  ['auras from your skills can only affect you', [ flag('SelfAurasOnlyAffectYou') ]],
  ['aura buffs from skills have (\\d+)% increased effect on you for each herald affecting you', (num: any) => [ mod('SkillAuraEffectOnSelf', 'INC', num, { type: 'Multiplier', var: 'Herald' }) ]],
  ['aura buffs from skills have (\\d+)% increased effect on you for each herald affecting you, up to (\\d+)%', (num: any, _: any, limit: any) => [
    mod('SkillAuraEffectOnSelf', 'INC', num, { type: 'Multiplier', var: 'Herald', globalLimit: tonumber(limit), globalLimitKey: 'PurposefulHarbinger' })
  ]],
  ['auras from your skills have (\\d+)% increased effect on you for each herald affecting you, up to (\\d+)%', (num: any, _: any, limit: any) => [
    mod('SkillAuraEffectOnSelf', 'INC', num, { type: 'Multiplier', var: 'Herald', globalLimit: tonumber(limit), globalLimitKey: 'PurposefulHarbinger' })
  ]],
  ['(\\d+)% increased area of effect per power charge, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => [
    mod('AreaOfEffect', 'INC', num, { type: 'Multiplier', var: 'PowerCharge', globalLimit: tonumber(limit), globalLimitKey: 'VastPower' })
  ]],
  ['(\\d+)% increased chaos damage per (\\d+) maximum mana, up to a maximum of (\\d+)%', (num: any, _: any, div: any, limit: any) => [
    mod('ChaosDamage', 'INC', num, { type: 'PerStat', stat: 'Mana', div: tonumber(div), globalLimit: tonumber(limit), globalLimitKey: 'DarkIdeation' })
  ]],
  ['minions have \\+(\\d+)% to damage over time multiplier per ghastly eye jewel affecting you, up to a maximum of \\+(\\d+)%', (num: any, _: any, limit: any) => [
    mod('MinionModifier', 'LIST', { mod: mod('DotMultiplier', 'BASE', num, { type: 'Multiplier', var: 'GhastlyEyeJewel', actor: 'parent', globalLimit: tonumber(limit), globalLimitKey: 'AmanamuGaze' }) })
  ]],
  ['(\\d+)% increased effect of arcane surge on you per hypnotic eye jewel affecting you, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => [
    mod('ArcaneSurgeEffect', 'INC', num, { type: 'Multiplier', var: 'HypnoticEyeJewel', globalLimit: tonumber(limit), globalLimitKey: 'KurgalGaze' })
  ]],
  ['(\\d+)% increased main hand critical hit chance per murderous eye jewel affecting you, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => [
    mod('CritChance', 'INC', num, { type: 'Multiplier', var: 'MurderousEyeJewel', globalLimit: tonumber(limit), globalLimitKey: 'TecrodGazeMainHand' }, { type: 'Condition', var: 'MainHandAttack' })
  ]],
  ['\\+(\\d+)% to off hand critical damage bonus per murderous eye jewel affecting you, up to a maximum of \\+(\\d+)%', (num: any, _: any, limit: any) => [
    mod('CritMultiplier', 'BASE', num, { type: 'Multiplier', var: 'MurderousEyeJewel', globalLimit: tonumber(limit), globalLimitKey: 'TecrodGazeOffHand' }, { type: 'Condition', var: 'OffHandAttack' })
  ]],
  ['nearby allies\' damage with hits is lucky', [ mod('ExtraAura', 'LIST', { onlyAllies: true, mod: mod('LuckyHitsChance', 'BASE', 100) }) ]],
  ['damage with hits is lucky against heavy stunned enemies', [ mod('LuckyHitsChance', 'BASE', 100, { type: 'ActorCondition', actor: 'enemy', var: 'HeavyStunned' }) ]],
  ['damage with hits is lucky against enemies that are on low life', [ mod('LuckyHitsChance', 'BASE', 100, { type: 'ActorCondition', actor: 'enemy', var: 'LowLife' }) ]],
  ['your damage with hits is lucky', [ mod('LuckyHitsChance', 'BASE', 100) ]],
  ['(physical\\|fire\\|cold\\|lightning\\|chaos) damage with hits is lucky', (_: any, damageType: any) => [ mod(firstToUpper(damageType) + 'LuckyHitsChance', 'BASE', 100) ]],
  ['([a-zA-Z0-9]+) damage with hits is lucky', (_: any, damageType: any) => {
    const validTypes: Record<string, any> = {
    Physical: true,
    Fire: true,
    Cold: true,
    Lightning: true,
    Chaos: true,
    };
    damageType = firstToUpper(damageType);
    if (validTypes[damageType]) {
    return [ mod(damageType + 'LuckyHitsChance', 'BASE', 100) ];
    }
  }],
  ['(\\d+)% chance for ([a-zA-Z0-9]*) ?damage with hits to be lucky', (num: any, _: any, damageType: any) => [ mod(firstToUpper(damageType) + 'LuckyHitsChance', 'BASE', num) ]],
  ['elemental damage with hits is lucky while you are shocked', [ flag('ElementalLuckHits', { type: 'Condition', var: 'Shocked' }) ]],
  ['break (\\d+)% of armour on heavy stunning an enemy', [ flag('Condition:CanArmourBreak', { type: 'GlobalEffect', effectType: 'Buff', effectName: 'ArmourBreak' }) ]],
  ['break (\\d+)% increased armour', (num: any) => [ mod('ArmourBreakPerHit', 'INC', num)]],
  ['break (\\d+)% increased armour on enemies affected by ailments', (num: any) => [
    mod('ArmourBreakPerHit', 'INC', num, { type: 'ActorCondition', actor: 'enemy', varList: [ 'Frozen','Chilled','Shocked','Electrocuted','Ignited','Poisoned','Bleeding' ] } )
  ]],
  ['hits break (\\d+)% increased armour on targets with ailments', (num: any) => [
    mod('ArmourBreakPerHit', 'INC', num, { type: 'ActorCondition', actor: 'enemy', varList: [ 'Frozen','Chilled','Shocked','Electrocuted','Ignited','Poisoned','Bleeding' ] } )
  ]],
  ['allies\' aura buffs do not affect you', [ flag('AlliesAurasCannotAffectSelf') ]],
  ['(\\d+)% increased effect of non-curse auras from your skills on enemies', (num: any) => [
    mod('DebuffEffect', 'INC', num, { type: 'SkillType', skillType: SkillType.Aura }, { type: 'SkillType', skillType: SkillType.AppliesCurse, neg: true }),
    mod('AuraEffect', 'INC', num, { type: 'SkillName', skillName: 'Death Aura' }),
  ]],
  ['enemies can have 1 additional curse', [ mod('EnemyCurseLimit', 'BASE', 1) ]],
  ['you can apply an additional curse', [ mod('EnemyCurseLimit', 'BASE', 1) ]],
  ['you can apply an additional curse while affected by malevolence', [ mod('EnemyCurseLimit', 'BASE', 1, { type: 'Condition', var: 'AffectedByMalevolence' }) ]],
  ['you can apply an additional curse while at maximum power charges', [ mod('EnemyCurseLimit', 'BASE', 1, { type: 'StatThreshold', stat: 'PowerCharges', thresholdStat: 'PowerChargesMax' }) ]],
  ['you can apply one fewer curse', [ mod('EnemyCurseLimit', 'BASE', -1) ]],
  ['curses you inflict ignore curse limit', [ mod('EnemyCurseLimit', 'BASE', 99) ]],
  ['magnitudes of curses you inflict are zero', [ mod('CurseEffect', 'MORE', -100) ]],
  ['you can apply an additional mark', [ mod('EnemyMarkLimit', 'BASE', 1) ]],
  ['double activation delay of curses', [ mod('CurseDelay', 'MORE', 100) ]],
  ['curses have no activation delay', [ mod('CurseDelay', 'MORE', -100) ]],
  ['curses on enemies in your chilling areas have (\\d+)% increased effect', (num: any) => [ mod('CurseEffect', 'INC', num, { type: 'ActorCondition', actor: 'enemy', var: 'InChillingArea' }) ]],
  ['hexes you inflict have their effect increased by twice their doom instead', [ mod('DoomEffect', 'MORE', 100) ]],
  ['nearby enemies have an additional (\\d+)% chance to receive a critical hit', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('SelfExtraCritChance', 'BASE', num) }) ]],
  ['nearby enemies have (-\\d+)% to all resistances', (num: any) => [
    mod('EnemyModifier', 'LIST', { mod: mod('ElementalResist', 'BASE', num) }),
    mod('EnemyModifier', 'LIST', { mod: mod('ChaosResist', 'BASE', num) }),
  ]],
  ['enemies ignited or chilled by you have (-\\d+)% to elemental resistances', (num: any) => [
    mod('EnemyModifier', 'LIST', { mod: mod('ElementalResist', 'BASE', num )}, { type: 'ActorCondition', actor: 'enemy', varList: [ 'Ignited', 'Chilled' ] })
  ]],
  ['enemies in your presence have at least (\\d+)% of life reserved', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('LifeReservationPercent', 'BASE', num, { type: 'ActorCondition', actor: 'enemy', var: 'EnemyInPresence' }) }) ]],
  ['targets cursed by you have at least (\\d+)% of life reserved', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('LifeReservationPercent', 'BASE', num, { type: 'Condition', var: 'Cursed' }) }) ]],
  ['enemies in your presence count as being on low life', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:LowLife') }, { type: 'Condition', var: 'EnemyInPresence' }) ]],
  ['enemies in your presence are hindered', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:Hindered') }, { type: 'Condition', var: 'EnemyInPresence' }) ]],
  ['enemies in your presence have fire exposure', [ mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', 30, { type: 'ActorCondition', actor: 'enemy', var: 'EnemyInPresence' }) }) ]],
  ['your hits inflict decay, dealing (\\d+) chaos damage per second for \\d+ seconds', (num: any) => [ mod('SkillData', 'LIST', { key: 'decay', value: num, merge: 'MAX' }) ]],
  ['inflict decay on enemies you curse with hex or mark skills, dealing (\\d+) chaos damage per second for \\d+ seconds', (num: any) => [ // typo never existed except in some items generated by PoB
    mod('SkillData', 'LIST', { key: 'decay', value: num, merge: 'MAX' }, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })
  ]],
  ['inflict decay on enemies you curse with hex skills, dealing (\\d+) chaos damage per second for \\d+ seconds', (num: any) => [
    mod('SkillData', 'LIST', { key: 'decay', value: num, merge: 'MAX' }, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })
  ]],
  ['temporal chains has (\\d+)% reduced effect on you', (num: any) => [ mod('CurseEffectOnSelf', 'INC', -num, { type: 'SkillName', skillName: 'Temporal Chains' }) ]],
  ['unaffected by temporal chains', [ mod('CurseEffectOnSelf', 'MORE', -100, { type: 'SkillName', skillName: 'Temporal Chains' }, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) ]],
  ['([\\+\\-][\\d\\.]+) seconds to cat\'s stealth duration', (num: any) => [ mod('PrimaryDuration', 'BASE', num, { type: 'SkillName', skillName: 'Aspect of the Cat' }) ]],
  ['([\\+\\-][\\d\\.]+) seconds to cat\'s agility duration', (num: any) => [ mod('SecondaryDuration', 'BASE', num, { type: 'SkillName', skillName: 'Aspect of the Cat' }) ]],
  ['([\\+\\-][\\d\\.]+) seconds to avian\'s might duration', (num: any) => [ mod('PrimaryDuration', 'BASE', num, { type: 'SkillName', skillName: 'Aspect of the Avian' }) ]],
  ['([\\+\\-][\\d\\.]+) seconds to avian\'s flight duration', (num: any) => [ mod('SecondaryDuration', 'BASE', num, { type: 'SkillName', skillName: 'Aspect of the Avian' }) ]],
  ['aspect of the spider can inflict spider\'s web on enemies an additional time', [ mod('ExtraSkillMod', 'LIST', { mod: mod('Multiplier:SpiderWebApplyStackMax', 'BASE', 1) }, { type: 'SkillName', skillName: 'Aspect of the Spider' }) ]],
  ['aspect of the avian also grants avian\'s might and avian\'s flight to nearby allies', [ mod('ExtraSkillMod', 'LIST', { mod: flag('BuffAppliesToAllies') }, { type: 'SkillName', skillName: 'Aspect of the Avian' }) ]],
  ['enemies you mark take (\\d+)% increased damage', (num: any) => [
    mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num) }, {type: 'ActorCondition', actor: 'enemy', var: 'Marked' }),
  ]],
  ['you are cursed with level (\\d+) (\\D+)', (num: any, _: any, name: any) => [ mod('ExtraCurse', 'LIST', { skillId: gemIdLookup[name], level: num, applyToPlayer: true }) ]],
  ['you are cursed with (\\D+)', (_: any, skill: any) => [ mod('ExtraCurse', 'LIST', { skillId: gemIdLookup[skill], applyToPlayer: true }) ]],
  ['you are cursed with (\\D+), with (\\d+)% increased effect', (_: any, skill: any, num: any) => [
    mod('ExtraCurse', 'LIST', { skillId: gemIdLookup[skill], applyToPlayer: true }),
    mod('CurseEffectOnSelf', 'INC', tonumber(num), { type: 'SkillName', skillName: (' ' + skill).replace(/[^a-zA-Z0-9][a-z]/g, upper).slice(1) }),
  ]],
  ['you count as on low life', [ flag('Condition:LowLife') ]],
  ['you count as on low life while you are cursed with vulnerability', [ flag('Condition:LowLife', { type: 'Condition', var: 'AffectedByVulnerability' }) ]],
  ['you count as on full life while you are cursed with vulnerability', [ flag('Condition:FullLife', { type: 'Condition', var: 'AffectedByVulnerability' }) ]],
  ['if you consumed a corpse recently, you and nearby allies regenerate (\\d+)% of life per second', (num: any) => [ mod('ExtraAura', 'LIST', { mod: mod('LifeRegenPercent', 'BASE', num) }, { type: 'Condition', var: 'ConsumedCorpseRecently' }) ]],
  ['if you have blocked recently, you and nearby allies regenerate (\\d+)% of life per second', (num: any) => [ mod('ExtraAura', 'LIST', { mod: mod('LifeRegenPercent', 'BASE', num) }, { type: 'Condition', var: 'BlockedRecently' }) ]],
  ['you are at maximum chance to block attack damage if you have not blocked recently', [ flag('MaxBlockIfNotBlockedRecently', { type: 'Condition', var: 'BlockedRecently', neg: true }) ]],
  ['you are at maximum chance to block spell damage if you have not blocked recently', [ flag('MaxSpellBlockIfNotBlockedRecently', { type: 'Condition', var: 'BlockedRecently', neg: true }) ]],
  ['\\+(\\d+)% chance to block attack damage if you have not blocked recently', (num: any) => [ mod('BlockChance', 'BASE', num, { type: 'Condition', var: 'BlockedRecently', neg: true }) ]],
  ['chance to block damage is lucky', [ flag('BlockChanceIsLucky') ]],
  ['y?o?u?r? ?chance to block is lucky', [ flag('BlockChanceIsLucky'), flag('ProjectileBlockChanceIsLucky'),flag('SpellBlockChanceIsLucky'), flag('SpellProjectileBlockChanceIsLucky') ]],
  ['y?o?u?r? ?chance to block is unlucky', [ flag('BlockChanceIsUnlucky'), flag('ProjectileBlockChanceIsUnlucky'), flag('SpellBlockChanceIsUnlucky'), flag('SpellProjectileBlockChanceIsUnlucky') ]],
  ['chance to block attack or spell damage is lucky if you\'ve blocked recently', [
    flag('BlockChanceIsLucky', { type: 'Condition', var: 'BlockedRecently' }),
    flag('ProjectileBlockChanceIsLucky', { type: 'Condition', var: 'BlockedRecently' }),
    flag('SpellBlockChanceIsLucky', { type: 'Condition', var: 'BlockedRecently' }),
    flag('SpellProjectileBlockChanceIsLucky', { type: 'Condition', var: 'BlockedRecently' })
  ]],
  ['([\\d\\.]+)% of evasion rating is regenerated as life per second while focus?sed', (num: any) => [ mod('LifeRegen', 'BASE', 1, { type: 'PercentStat', stat: 'Evasion', percent: num }, { type: 'Condition', var: 'Focused' }) ]],
  ['nearby allies have (\\d+)% increased defences per (\\d+) strength you have', (num: any, _: any, div: any) => [ mod('ExtraAura', 'LIST', { onlyAllies: true, mod: mod('Defences', 'INC', num) }, { type: 'PerStat', stat: 'Str', div: tonumber(div) }) ]],
  ['nearby allies have \\+(\\d+)% to critical damage bonus per (\\d+) dexterity you have', (num: any, _: any, div: any) => [ mod('ExtraAura', 'LIST', { onlyAllies: true, mod: mod('CritMultiplier', 'BASE', num) }, { type: 'PerStat', stat: 'Dex', div: tonumber(div) }) ]],
  ['nearby allies have (\\d+)% increased cast speed per (\\d+) intelligence you have', (num: any, _: any, div: any) => [ mod('ExtraAura', 'LIST', { onlyAllies: true, mod: mod('Speed', 'INC', num, undefined, ModFlag.Cast ) }, { type: 'PerStat', stat: 'Int', div: tonumber(div) }) ]],
  ['quicksilver flasks you use also apply to nearby allies', [ flag('QuickSilverAppliesToAllies') ]],
  ['you gain divinity for \\d+ seconds on reaching maximum divine charges', [
    mod('ElementalDamage', 'MORE', 50, { type: 'Condition', var: 'Divinity' }),
    mod('ElementalDamageTaken', 'MORE', -20, { type: 'Condition', var: 'Divinity' }),
  ]],
  ['your nearby party members maximum endurance charges is equal to yours', [ flag('PartyMemberMaximumEnduranceChargesEqualToYours') ]],
  ['your maximum endurance charges is equal to your maximum frenzy charges', [ flag('MaximumEnduranceChargesIsMaximumFrenzyCharges') ]],
  ['your maximum frenzy charges is equal to your maximum power charges', [ flag('MaximumFrenzyChargesIsMaximumPowerCharges') ]],
  ['your curse limit is equal to your maximum power charges', [ flag('CurseLimitIsMaximumPowerCharges') ]],
  ['consecrated ground you create while affected by zealotry causes enemies to take (\\d+)% increased damage', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('DamageTakenConsecratedGround', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'OnConsecratedGround' }, { type: 'Condition', var: 'AffectedByZealotry' }) ]],
  ['if you\'ve warcried recently, you and nearby allies have (\\d+)% increased attack, cast and movement speed', (num: any) => [
    mod('ExtraAura', 'LIST', { mod: mod('Speed', 'INC', num) }, { type: 'Condition', var: 'UsedWarcryRecently' }),
    mod('ExtraAura', 'LIST', { mod: mod('MovementSpeed', 'INC', num) }, { type: 'Condition', var: 'UsedWarcryRecently' }),
  ]],
  ['(\\d+)% increased movement speed while on full life', (num: any) => [ mod('MovementSpeed', 'INC', num, { type: 'Condition', var: 'FullLife' }) ]],
  ['when you warcry, you and nearby allies gain onslaught for 4 seconds', [ mod('ExtraAura', 'LIST', { mod: flag('Onslaught') }, { type: 'Condition', var: 'UsedWarcryRecently' }) ]],
  ['warcries grant arcane surge to you and allies, with (\\d+)% increased effect per (\\d+) power, up to (\\d+)%', (num: any, _: any, div: any, limit: any) => [
    mod('ExtraAura', 'LIST', { mod: flag('Condition:ArcaneSurge')}, { type: 'Condition', var: 'UsedWarcryRecently' }),
    mod('ArcaneSurgeEffect', 'INC', num, { type: 'PerStat', stat: 'WarcryPower', div: tonumber(div), globalLimit: tonumber(limit), globalLimitKey: 'Brinerot Flag'}, { type: 'Condition', var: 'UsedWarcryRecently' }),
  ]],
  ['gain arcane surge after spending a total of (\\d+) mana', (num: any) => [
    mod('ExtraAura', 'LIST', { mod: flag('Condition:ArcaneSurge')}, { type: 'MultiplierThreshold', var: 'ManaSpentRecently', threshold: num }),
  ]],
  ['gain arcane surge after spending a total of (\\d+) life', (num: any) => [
    mod('ExtraAura', 'LIST', { mod: flag('Condition:ArcaneSurge')}, { type: 'MultiplierThreshold', var: 'LifeSpentRecently', threshold: num }),
  ]],
  ['gain arcane surge when you use a mana flask', [ flag('Condition:ArcaneSurge', { type: 'Condition', var: 'UsingManaFlask' }) ]],
  ['arcane surge grants more life regeneration rate instead of mana regeneration rate', [ flag('ArcaneSurgeLifeRegen') ]],
  ['(\\d+)% chance to gain onslaught on killing hits with this weapon', [ flag('Onslaught', { type: 'Condition', var: 'KilledRecently' }) ]],
  ['gain onslaught for (\\d+) seconds on hit while at maximum frenzy charges', [ flag('Onslaught', { type: 'StatThreshold', stat: 'FrenzyCharges', thresholdStat: 'FrenzyChargesMax' }, { type: 'Condition', var: 'HitRecently' }) ]],
  ['enemies in your chilling areas take (\\d+)% increased lightning damage', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('LightningDamageTaken', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'InChillingArea' }) ]],
  ['warcries count as having (\\d+) additional nearby enemies', (num: any) => [
    mod('Multiplier:WarcryNearbyEnemies', 'BASE', num),
  ]],
  ['enemies taunted by your warcries take (\\d+)% increased damage', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num, { type: 'Condition', var: 'Taunted' }) }, { type: 'Condition', var: 'UsedWarcryRecently' }) ]],
  ['warcries have minimum of (\\d+) power', [ flag('CryWolfMinimumPower') ]],
  ['warcries have infinite power', [ flag('WarcryInfinitePower') ]],
  ['your warcries do not grant buffs or charges to you', [ flag('CannotGainWarcryBuffs') ]],
  ['(\\d+)% chance to inflict corrosion on hit with attacks', [ flag('Condition:CanCorrode') ]],
  ['(\\d+)% chance to inflict withered for (\\d+) seconds on hit', [ flag('Condition:CanWither') ]],
  ['spells have a (\\d+)% chance to inflict withered for (\\d+) seconds on hit', [ flag('Condition:CanWither') ]],
  ['withered you inflict also increase[sd] chaos hit damage taken', [ flag('WitheredAddsChaosHitDamageTaken') ]],
  ['withered you inflict also increase[sd] fire hit damage taken', [ flag('WitheredAddsFireHitDamageTaken') ]],
  ['melee weapon hits inflict (\\d+) withered debuffs for (\\d+) seconds', [ flag('Condition:CanWither') ]],
  ['inflict withered for (\\d+) seconds on hit if you\'ve cast (.*?) in the past (\\d+) seconds', (_: any, __: any, curse: any) => [ flag('Condition:CanWither', { type: 'Condition', var: 'SelfCast' + curse.replace(/^[a-z]/, upper).replace(/ [a-z]/g, upper).replace(/ /g, '') }) ]],
  ['(\\d+)% chance for attack hits to apply t?e?n? ?incision', [ flag('Condition:CanInflictIncision') ]],
  ['(\\d+)% chance to inflict withered for (\\d+) seconds on hit with this weapon', [ flag('Condition:CanWither') ]],
  ['(\\d+)% chance to inflict withered for two seconds on hit if there are (\\d+) or fewer withered debuffs on enemy', [ flag('Condition:CanWither') ]],
  ['inflict withered for (\\d+) seconds on hit with this weapon', [ flag('Condition:CanWither') ]],
  ['minions have (\\d+)% chance to inflict withered on hit', [ flag('Condition:CanWither') ]],
  ['enemies take (\\d+)% increased elemental damage from your hits for each withered you have inflicted on them', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('ElementalDamageTaken', 'INC', num, { type: 'Multiplier', var: 'WitheredStack', limit: 15 }) }) ]],
  ['enemies you apply incision to take (\\d+)% increased physical damage per incision', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('PhysicalDamageTaken', 'INC', num, { type: 'Multiplier', var: 'IncisionStack' }) }) ]],
  ['your hits cannot penetrate or ignore elemental resistances', [ flag('CannotElePenIgnore') ]],
  ['nearby enemies have malediction', [ mod('EnemyModifier', 'LIST', { mod: flag('HasMalediction') }) ]],
  ['gain shaper\'s presence for 10 seconds when you kill a rare or unique enemy', [ mod('ExtraAura', 'LIST', { mod: flag('HasShapersPresence') }, { type: 'Condition', var: 'KilledUniqueEnemy' }) ]],
  ['gain maddening presence for 10 seconds when you kill a rare or unique enemy', [ mod('EnemyModifier', 'LIST', { mod: flag('HasMaddeningPresence') }, { type: 'Condition', var: 'KilledUniqueEnemy' }) ]],
  ['elemental damage you deal with hits is resisted by lowest elemental resistance instead', [ flag('ElementalDamageUsesLowestResistance') ]],
  ['enemies in your presence resist elemental damage based on their lowest resistance', [ flag('ElementalDamageUsesLowestResistance', { type: 'Condition', var: 'EnemyInPresence' }) ]],
  ['enemies in your presence have no elemental resistances', [
    mod('EnemyModifier', 'LIST', { mod: mod('FireResist', 'OVERRIDE', 0, { type: 'ActorCondition', actor: 'enemy', var: 'EnemyInPresence' })}),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdResist', 'OVERRIDE', 0, { type: 'ActorCondition', actor: 'enemy', var: 'EnemyInPresence' })}),
    mod('EnemyModifier', 'LIST', { mod: mod('LightningResist', 'OVERRIDE', 0, { type: 'ActorCondition', actor: 'enemy', var: 'EnemyInPresence' })}),
  ]],
  ['chaos resistance of enemies in your presence is 0', [ mod('EnemyModifier', 'LIST', { mod: mod('ChaosResist', 'OVERRIDE', 0, { type: 'ActorCondition', actor: 'enemy', var: 'EnemyInPresence' })}) ]],
  ['you take (\\d+) chaos damage per second for 3 seconds on kill', (num: any) => [ mod('ChaosDegen', 'BASE', num, { type: 'Condition', var: 'KilledLast3Seconds' }) ]],
  ['regenerate (\\d+) life per second for each (\\d+)% uncapped fire resistance', (num: any, _: any, percent: any) => [ mod('LifeRegen', 'BASE', num, { type: 'PerStat', stat: 'FireResistTotal', div: 1 / percent }) ]],
  ['regenerate (\\d+) life over 1 second for each spell you cast', (num: any) => [ mod('LifeRegen', 'BASE', num, { type: 'Condition', var: 'CastLast1Seconds' }) ]],
  ['and nearby allies regenerate (\\d+) life per second', (num: any) => [ mod('ExtraAura', 'LIST', { mod: mod('LifeRegen', 'BASE', num) }, { type: 'Condition', var: 'KilledPoisonedLast2Seconds' }) ]],
  ['(\\d+)% increased life regeneration rate', (num: any) => [ mod('LifeRegen', 'INC', num) ]],
  ['every (\\d+) seconds, regenerate life equal to (\\d+)% of armour and evasion rating over (\\d+) second', (interval: any, _: any, percent: any, duration: any) => [
    mod('LifeRegen', 'BASE', 1, { type: 'Condition', var: 'LifeRegenBurstFull' }, { type: 'PercentStat', stat: 'Armour', percent: tonumber(percent) }),
    mod('LifeRegen', 'BASE', 1 / interval * duration, { type: 'Condition', var: 'LifeRegenBurstAvg' }, { type: 'PercentStat', stat: 'Armour', percent: tonumber(percent) }),
    mod('LifeRegen', 'BASE', 1, { type: 'Condition', var: 'LifeRegenBurstFull' }, { type: 'PercentStat', stat: 'Evasion', percent: tonumber(percent) }),
    mod('LifeRegen', 'BASE', 1 / interval * duration, { type: 'Condition', var: 'LifeRegenBurstAvg' }, { type: 'PercentStat', stat: 'Evasion', percent: tonumber(percent) }),
  ]],
  ['every (\\d+) seconds, regenerate energy shield equal to (\\d+)% of evasion rating over (\\d+) second', (interval: any, _: any, percent: any, duration: any) => [
    mod('EnergyShieldRegen', 'BASE', 1, { type: 'Condition', var: 'LifeRegenBurstFull' }, { type: 'PercentStat', stat: 'Evasion', percent: tonumber(percent) }),
    mod('EnergyShieldRegen', 'BASE', 1 / interval * duration, { type: 'Condition', var: 'LifeRegenBurstAvg' }, { type: 'PercentStat', stat: 'Evasion', percent: tonumber(percent) }),
  ]],
  ['regenerate (\\d+)% of life per second for each different ailment affecting you', (num: any) => [
    mod('LifeRegenPercent', 'BASE', num , { type: 'Condition', var: 'Bleeding' }),
    mod('LifeRegenPercent', 'BASE', num , { type: 'Condition', var: 'Ignited' }),
    mod('LifeRegenPercent', 'BASE', num , { type: 'Condition', var: 'Scorched' }),
    mod('LifeRegenPercent', 'BASE', num , { type: 'Condition', var: 'Chilled' }),
    mod('LifeRegenPercent', 'BASE', num , { type: 'Condition', var: 'Frozen' }),
    mod('LifeRegenPercent', 'BASE', num , { type: 'Condition', var: 'Brittle' }),
    mod('LifeRegenPercent', 'BASE', num , { type: 'Condition', var: 'Shocked' }),
    mod('LifeRegenPercent', 'BASE', num , { type: 'Condition', var: 'Sapped' }),
    mod('LifeRegenPercent', 'BASE', num , { type: 'Condition', var: 'Poisoned' }),
  ]],
  ['fire skills have a (\\d+)% chance to apply fire exposure on hit', (num: any) => [ mod('FireExposureChance', 'BASE', num) ]],
  ['cold skills have a (\\d+)% chance to apply cold exposure on hit', (num: any) => [ mod('ColdExposureChance', 'BASE', num) ]],
  ['lightning skills have a (\\d+)% chance to apply lightning exposure on hit', (num: any) => [ mod('LightningExposureChance', 'BASE', num) ]],
  ['(\\d+)% chance to inflict cold exposure on hit with cold damage', (num: any) => [ mod('ColdExposureChance', 'BASE', num) ]],
  ['inflict abyssal wasting on hit', [
    mod('EnemyModifier', 'LIST', { mod: flag('AbyssalWasted', undefined, ModFlag.Hit, { type: 'Condition', var: 'Effective' }) }),
  ]],
  ['targets affected by abyssal wasting you inflict are ([a-zA-Z]+)', (_: any, cond: any) => {
    const conditions: Record<string, any> = {
    debilitated: 'Debilitated',
    hindered: 'Hindered',
    blinded: 'Blinded',
    };
    const condType = conditions[cond];
    if (condType) {
    return [ mod('AbyssalWastingImpliesCondition', 'LIST', { condition: condType, applyToEnemy: true }) ];
    } else {
    return undefined;
    }
  }],
  ['abyssal wasting also applies -(\\d+)% to ([a-zA-Z]+) resistance', (n: any, _: any, res: any) => {
    const resType = dmgTypes[res];
    if (resType) {
    const modName = `${resType}Resist`;
    return [ mod('AbyssalWastingAlsoGrants', 'LIST', { mod: mod(modName, 'BASE', -n), applyToEnemy: true }) ];
    } else {
    return undefined;
    }
  }],
  ['abyssal wasting you inflict also prevents targets from dealing critical hits', [
    mod('AbyssalWastingImpliesCondition', 'LIST', { condition: 'Condition:NeverCrit', applyToEnemy: true, }),
    mod('AbyssalWastingImpliesCondition', 'LIST', { condition: 'NeverCrit', applyToEnemy: true }),
  ]],
  ['(\\d+)% chance to inflict withered with hits against targets affected by abyssal wasting', [ mod('AbyssalWastingImpliesCondition', 'LIST', { condition: 'Condition:CanWither' }) ]],
  ['(\\d+)% of ([lm][ia][fn][ea]) leeched from targets affected by abyssal wasting is instant', (n: any, _: any, resource: any) => {
    const modName = `Instant${firstToUpper(resource)}Leech`;
    return [ mod('AbyssalWastingAlsoGrants', 'LIST', { mod: mod(modName, 'BASE', n), unscalable: true, }) ];
  }],
  ['(\\d+)% increased accuracy rating against enemies affected by abyssal wasting', (n: any) =>
    [ mod('AbyssalWastingAlsoGrants', 'LIST', { mod: mod('Accuracy', 'INC', n), unscalable: true }) ]],
  ['(\\d+)% increased chance to inflict ailments against enemies affected by abyssal wasting', (n: any) =>
    [ mod('AbyssalWastingAlsoGrants', 'LIST', { mod: mod('AilmentChance', 'INC', n), unscalable: true, }) ]],
  ['(\\d+)% increased immobilisation buildup against targets affected by abyssal wasting', (n: any) =>
    [ mod('AbyssalWastingAlsoGrants', 'LIST', { mod: mod('EnemyImmobilisationBuildup', 'INC', n), unscalable: true, }) ]],
  ['abyssal wasting you inflict also prevents targets from inflicting elemental ailments', [
    mod('AbyssalWastingAlsoGrants', 'LIST', { mod: mod('AvoidElementalAilments', 'BASE', 100), unscalable: true, }),
  ]],
  ['hits against you have no critical damage bonus while on consecrated ground', [mod('ReduceCritExtraDamage', 'BASE', 100, { type: 'Condition', var: 'OnConsecratedGround' })]],
  ['socketed skills apply fire, cold and lightning exposure on hit', [
    mod('FireExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
    mod('ColdExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
    mod('LightningExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
  ]],
  ['inflict fire, cold, and lightning exposure on hit', [
    mod('FireExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
    mod('ColdExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
    mod('LightningExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
  ]],
  ['inflict fire exposure on hit', [
    mod('FireExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
  ]],
  ['inflict cold exposure on hit', [
    mod('ColdExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
  ]],
  ['inflict lightning exposure on hit', [
    mod('LightningExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
  ]],
  ['nearby enemies have fire exposure', [
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }),
  ]],
  ['nearby enemies have cold exposure', [
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }),
  ]],
  ['nearby enemies have lightning exposure', [
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }),
  ]],
  ['nearby enemies have fire exposure while you are affected by herald of ash', [
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }, { type: 'Condition', var: 'AffectedByHeraldofAsh' }),
  ]],
  ['nearby enemies have cold exposure while you are affected by herald of ice', [
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }, { type: 'Condition', var: 'AffectedByHeraldofIce' }),
  ]],
  ['nearby enemies have lightning exposure while you are affected by herald of thunder', [
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }, { type: 'Condition', var: 'AffectedByHeraldofThunder' }),
  ]],
  ['i?n?f?l?i?c?t? ?([a-zA-Z]*?) exposure on hit if you\'ve cast (.*?) in the past (\\d+) seconds', (_: any, exposureType: any, curse: any) => [
    mod('EnemyModifier', 'LIST', { mod: mod(exposureType.replace(/^[a-z]/, upper) + 'Exposure', 'BASE', 30) }, undefined,  ModFlag.Hit, { type: 'Condition', var: 'SelfCast' + curse.replace(/^[a-z]/, upper).replace(/ [a-z]/g, upper).replace(/ /g, '') }, { type: 'Condition', var: 'Effective' })
  ]],
  ['inflict fire, cold and lightning exposure on nearby enemies when used', [
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }, { type: 'Condition', var: 'UsingFlask' }),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }, { type: 'Condition', var: 'UsingFlask' }),
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', 30) }, { type: 'Condition', var: 'Effective' }, { type: 'Condition', var: 'UsingFlask' }),
  ]],
  ['inflict elemental exposure on hit, lowering total elemental resistances by (\\d+)%', (num: any) => [
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', num) }),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', num) }),
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', num) }),
    flag('Condition:CanApplyFireExposure'),
    flag('Condition:CanApplyColdExposure'),
    flag('Condition:CanApplyLightningExposure'),
  ]],
  ['enemies near your linked targets have fire, cold and lightning exposure', [
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', 30, { type: 'Condition', var: 'NearLinkedTarget' }) }, { type: 'Condition', var: 'Effective' }),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', 30, { type: 'Condition', var: 'NearLinkedTarget' }) }, { type: 'Condition', var: 'Effective' }),
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', 30, { type: 'Condition', var: 'NearLinkedTarget' }) }, { type: 'Condition', var: 'Effective' }),
  ]],
  ['inflict ([a-zA-Z0-9]+) exposure on hit, applying -(\\d+)% to ([a-zA-Z0-9]+) resistance', (_: any, element1: any, num: any, element2: any) => [
    mod(firstToUpper(element1) + 'ExposureChance', 'BASE', 100, { type: 'Condition', var: 'Effective' }),
    mod('EnemyModifier', 'LIST', { mod: mod(firstToUpper(element2) + 'Exposure', 'BASE', tonumber(num)) }, { type: 'Condition', var: 'Effective' }),
  ]],
  ['while a unique enemy is in your presence, inflict ([a-zA-Z0-9]+) exposure on hit, applying -(\\d+)% to ([a-zA-Z0-9]+) resistance', (_: any, element1: any, num: any, element2: any) => [
    mod(firstToUpper(element1) + 'ExposureChance', 'BASE', 100, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' }, { type: 'Condition', var: 'Effective' }),
    mod('EnemyModifier', 'LIST', { mod: mod(firstToUpper(element2) + 'Exposure', 'BASE', tonumber(num), { type: 'Condition', var: 'RareOrUnique' }) }, { type: 'Condition', var: 'Effective' }),
  ]],
  ['while a pinnacle atlas boss is in your presence, inflict ([a-zA-Z0-9]+) exposure on hit, applying -(\\d+)% to ([a-zA-Z0-9]+) resistance', (_: any, element1: any, num: any, element2: any) => [
    mod(firstToUpper(element1) + 'ExposureChance', 'BASE', 100, { type: 'ActorCondition', actor: 'enemy', var: 'PinnacleBoss' }, { type: 'Condition', var: 'Effective' }),
    mod('EnemyModifier', 'LIST', { mod: mod(firstToUpper(element2) + 'Exposure', 'BASE', tonumber(num), { type: 'Condition', var: 'PinnacleBoss' }) }, { type: 'Condition', var: 'Effective' }),
  ]],
  ['fire exposure you inflict applies an extra (-?\\d+)% to fire resistance', (num: any) => [ mod('ExtraFireExposure', 'BASE', -num) ]],
  ['fire exposure you inflict lowers total fire resistance by an extra (\\d+)%', (num: any) => [ mod('ExtraFireExposure', 'BASE', num) ]],
  ['cold exposure you inflict applies an extra (-?\\d+)% to cold resistance', (num: any) => [ mod('ExtraColdExposure', 'BASE', -num) ]],
  ['cold exposure you inflict lowers total cold resistance by an extra (\\d+)%', (num: any) => [ mod('ExtraColdExposure', 'BASE', num) ]],
  ['lightning exposure you inflict applies an extra (-?\\d+)% to lightning resistance', (num: any) => [ mod('ExtraLightningExposure', 'BASE', -num) ]],
  ['lightning exposure you inflict lowers total lightning resistance by an extra (\\d+)%', (num: any) => [ mod('ExtraLightningExposure', 'BASE', num) ]],
  ['exposure you inflict applies at least (-\\d+)% to the affected resistance', (num: any) => [ mod('ExposureMin', 'OVERRIDE', -num) ]],
  ['enemies in your presence gain critical weakness every second', [ flag('ApplyCriticalWeakness') ]],
  ['every second, inflicts critical weakness on enemies in your presence for \\d+ seconds?', [ flag('ApplyCriticalWeakness') ]],
  ['applies critical weakness to enemies every ([\\d\\.]+) seconds?', [ flag('ApplyCriticalWeakness') ]],
  ['inflicts critical weakness on hit', [ flag('ApplyCriticalWeakness') ]],
  ['apply (\\d+) critical weakness to enemies when consuming a mark on them', [ flag('ApplyCriticalWeakness') ]],
  ['critical hits with spells apply (\\d+) stacks? of critical weakness', [ flag('ApplyCriticalWeakness') ]],
  ['modifiers to minimum endurance charges instead apply to minimum brutal charges', [ flag('MinimumEnduranceChargesEqualsMinimumBrutalCharges') ]],
  ['modifiers to minimum frenzy charges instead apply to minimum affliction charges', [ flag('MinimumFrenzyChargesEqualsMinimumAfflictionCharges') ]],
  ['modifiers to minimum power charges instead apply to minimum absorption charges', [ flag('MinimumPowerChargesEqualsMinimumAbsorptionCharges') ]],
  ['maximum brutal charges is equal to maximum endurance charges', [ flag('MaximumEnduranceChargesEqualsMaximumBrutalCharges') ]],
  ['maximum affliction charges is equal to maximum frenzy charges', [ flag('MaximumFrenzyChargesEqualsMaximumAfflictionCharges') ]],
  ['maximum absorption charges is equal to maximum power charges', [ flag('MaximumPowerChargesEqualsMaximumAbsorptionCharges') ]],
  ['gain brutal charges instead of endurance charges', [ flag('EnduranceChargesConvertToBrutalCharges') ]],
  ['gain affliction charges instead of frenzy charges', [ flag('FrenzyChargesConvertToAfflictionCharges') ]],
  ['gain absorption charges instead of power charges', [ flag('PowerChargesConvertToAbsorptionCharges') ]],
  ['regenerate (\\d+)% life over one second when hit while sane', (num: any) => [
    mod('LifeRegenPercent', 'BASE', num, { type: 'Condition', var: 'Insane', neg: true }, { type: 'Condition', var: 'BeenHitRecently' }),
  ]],
  ['you [ac][ro][eu][ n][ct][o ][na]si?d?e?r?e?d? on low ([a-zA-Z]+) while at (\\d+)% of maximum ([a-zA-Z]+) or below ?i?n?s?t?e?a?d?', (_: any, resourceType: any, numStr: any) => [ mod('Low' + resourceType.replace(/^[a-z]/, upper) + 'Percentage', 'BASE', tonumber(numStr) / 100.0) ]],
  ['you [ac][ro][eu][ n][ct][o ][na]si?d?e?r?e?d? on full ([a-zA-Z]+) while at (\\d+)% of maximum ([a-zA-Z]+) or above ?i?n?s?t?e?a?d?', (_: any, resourceType: any, numStr: any) => [ mod('Full' + resourceType.replace(/^[a-z]/, upper) + 'Percentage', 'BASE', tonumber(numStr) / 100.0) ]],
  ['(\\d+)% more maximum life if you have at least (\\d+) life masteries allocated', (num: any, _: any, thresh: any) => [
    mod('Life', 'MORE', num, { type: 'MultiplierThreshold', var: 'AllocatedLifeMastery', threshold: tonumber(thresh) }),
  ]],
  ['left ring slot: cover enemies in ash for 5 seconds when you ignite them', [ mod('CoveredInAshEffect', 'BASE', 20, { type: 'SlotNumber', num: 1 }, { type: 'ActorCondition', actor: 'enemy', var: 'Ignited' }) ]],
  ['right ring slot: cover enemies in frost for 5 seconds when you freeze them', [ mod('CoveredInFrostEffect', 'BASE', 20, { type: 'SlotNumber', num: 2 }, { type: 'ActorCondition', actor: 'enemy', var: 'Frozen' }) ]],
  ['nearby enemies are covered in ash', [ mod('CoveredInAshEffect', 'BASE', 20) ]],
  ['enemies near targets you shatter have (\\d+)% chance to be covered in frost for (\\d+) seconds', [ mod('CoveredInFrostEffect', 'BASE', 20, { type: 'Condition', var: 'ShatteredEnemyRecently' }) ]],
  ['([a-zA-Z\\s]+) has (\\d+)% increased effect', (_: any, skill: any, num: any) => [ mod('BuffEffect', 'INC', tonumber(num), { type: 'SkillId', skillId: gemIdLookup[skill]}) ]],
  ['debuffs on you expire (\\d+)% faster', (num: any) => [ mod('SelfDebuffExpirationRate', 'BASE', num) ]],
  ['buffs on you expire (\\d+)% slower', (num: any) => [ mod('Duration', 'INC', num, { type: 'SkillType', skillType: SkillType.Buff }) ]],
  ['warcries debilitate enemies for (\\d+) seconds?', [ mod('DebilitateChance', 'BASE', 100) ]],
  ['warcries debilitate enemies', [ mod('DebilitateChance', 'BASE', 100) ]],
  ['debilitate enemies for (\\d+) seconds? when you suppress their spell damage', [ mod('DebilitateChance', 'BASE', 100) ]],
  ['debilitate nearby enemies for (\\d+) seconds? when f?l?a?s?k? ?effect ends', [ mod('DebilitateChance', 'BASE', 100) ]],
  ['counterattacks have a (\\d+)% chance to debilitate on hit for (\\d+) seconds?', (num: any) => [ mod('DebilitateChance', 'BASE', num) ]],
  ['retaliation skills debilitate enemies for (\\d+) seconds on hit', (duration: any) => [ mod('DebilitateChance', 'BASE', 100) ]],
  ['eat a soul when you hit a unique enemy, no more than once every second', [ flag('Condition:CanHaveSoulEater') ]],
  ['eat a soul when you hit a rare or unique enemy, no more than once every [\\d\\.]+ seconds', [ flag('Condition:CanHaveSoulEater') ]],
  ['(\\d+)% chance to gain soul eater for (\\d+) seconds on killing blow against rare and unique enemies with double strike or dual strike', [ flag('Condition:CanHaveSoulEater') ]],
  ['maximum (\\d+) eaten souls', (num: any) => [ mod('SoulEaterMax', 'OVERRIDE', num) ]],
  ['([\\+\\-]\\d+) to maximum number of eaten souls', (num: any) => [ mod('SoulEaterMax', 'BASE', num) ]],
  ['(\\d+)% increased attack and cast speed if you\'ve killed recently', (num: any) => [ //This boot enchant gives a buff that applies both stats individually
    mod('Speed', 'INC', num, undefined, ModFlag.Cast, { type: 'Condition', var: 'KilledRecently' }),
    mod('Speed', 'INC', num, undefined, ModFlag.Attack, { type: 'Condition', var: 'KilledRecently' }),
  ]],
  ['gain adrenaline for 1 second when you change stance', [ flag('Condition:Adrenaline', { type: 'Condition', var: 'StanceChangeLastSecond' }) ]],
  ['with a searching eye jewel socketed, maim enemies for (\\d) seconds on hit with attacks', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:Maimed', undefined, ModFlag.Attack) }, { type: 'Condition', var: 'HaveSearchingEyeJewelIn{SlotName}' }) ]],
  ['with a searching eye jewel socketed, blind enemies for (\\d) seconds on hit with attacks', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:Blinded', undefined, ModFlag.Attack) }, { type: 'Condition', var: 'HaveSearchingEyeJewelIn{SlotName}' }) ]],
  ['enemies maimed by you take (\\d+)% increased damage over time', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('DamageTakenOverTime', 'INC', num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Maimed' }) ]],
  ['(\\d+)% increased defences while you have at least four linked targets', (num: any) => [ mod('Defences', 'INC', num, { type: 'MultiplierThreshold', var: 'LinkedTargets', threshold: 4 }) ]],
  ['your movement speed is equal to the highest movement speed among linked players', [ flag('MovementSpeedEqualHighestLinkedPlayers', { type: 'MultiplierThreshold', var: 'LinkedTargets', threshold: 1 }), ]],
  ['(\\d+)% increased movement speed while you have at least two linked targets', (num: any) => [ mod('MovementSpeed', 'INC', num, { type: 'MultiplierThreshold', var: 'LinkedTargets', threshold: 2 }) ]],
  ['link skills have (\\d+)% increased buff effect if you have linked to a target recently', (num: any) => [ mod('BuffEffect', 'INC', num, { type: 'SkillType', skillType: SkillType.Link }, { type: 'Condition', var: 'LinkedRecently' }) ]],
  ['link skills can target damageable minions', [ flag('Condition:CanLinkToMinions') ]],
  ['curses are inflicted on you instead of linked targets', [ mod('ExtraLinkEffect', 'LIST', { mod: flag('CurseImmune'), }), ]],
  ['elemental ailments are inflicted on you instead of linked targets', [ mod('ExtraLinkEffect', 'LIST', { mod: flag('ElementalAilmentImmune') }) ]],
  ['non-unique utility flasks you use apply to linked targets', [ mod('ExtraLinkEffect', 'LIST', { mod: mod('ParentNonUniqueFlasksAppliedToYou', 'FLAG', true, { type: 'GlobalEffect', effectType: 'Global', unscalable: true } ), }) ]],
  ['gain unholy might on block for (\\d) seconds', [ flag('Condition:UnholyMight', { type: 'Condition', var: 'BlockedRecently'}) ]],
  ['require (\\d+) fewer enemies to be surrounded', (num: any) => [ mod('SurroundedMinimum', 'BASE', -num) ]],
  ['infinite parry range', () => [
    mod('ParryRangeNonProj', 'INC', Infinity),
    mod('ParryRangeProj', 'INC', Infinity),
  ]],
  // Traps, Mines
  ['traps and mines deal (\\d+)-(\\d+) additional physical damage', (_: any, min: any, max: any) => [ mod('PhysicalMin', 'BASE', tonumber(min), undefined, 0n, (KeywordFlag.Trap | KeywordFlag.Mine)), mod('PhysicalMax', 'BASE', tonumber(max), undefined, 0n, (KeywordFlag.Trap | KeywordFlag.Mine)) ]],
  ['traps and mines deal (\\d+) to (\\d+) additional physical damage', (_: any, min: any, max: any) => [ mod('PhysicalMin', 'BASE', tonumber(min), undefined, 0n, (KeywordFlag.Trap | KeywordFlag.Mine)), mod('PhysicalMax', 'BASE', tonumber(max), undefined, 0n, (KeywordFlag.Trap | KeywordFlag.Mine)) ]],
  ['each mine applies (\\d+)% increased damage taken to enemies near it, up to (\\d+)%', (num: any, _: any, limit: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num, { type: 'Multiplier', var: 'ActiveMineCount', limit: limit / num }) }) ]],
  ['each mine applies (\\d+)% reduced damage dealt to enemies near it, up to (\\d+)%', (num: any, _: any, limit: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('Damage', 'INC', -num, { type: 'Multiplier', var: 'ActiveMineCount', limit: limit / num }) }) ]],
  ['stormblast, icicle and pyroclast mine have (\\d+)% increased aura effect', (num: any) => [
    mod('AuraEffect', 'INC', num, undefined, 0n, KeywordFlag.Mine, { type: 'SkillName', skillNameList: [ 'Stormblast Mine', 'Icicle Mine', 'Pyroclast Mine' ], includeTransfigured: true }),
  ]],
  ['stormblast, icicle and pyroclast mine deal no damage', (num: any) => [
    flag('DealNoLightning', { type: 'SkillName', skillNameList: [ 'Stormblast Mine', 'Icicle Mine', 'Pyroclast Mine' ], includeTransfigured: true }),
    flag('DealNoCold', { type: 'SkillName', skillNameList: [ 'Stormblast Mine', 'Icicle Mine', 'Pyroclast Mine' ], includeTransfigured: true }),
    flag('DealNoFire', { type: 'SkillName', skillNameList: [ 'Stormblast Mine', 'Icicle Mine', 'Pyroclast Mine' ], includeTransfigured: true }),
    flag('DealNoChaos', { type: 'SkillName', skillNameList: [ 'Stormblast Mine', 'Icicle Mine', 'Pyroclast Mine' ], includeTransfigured: true }),
    flag('DealNoPhysical', { type: 'SkillName', skillNameList: [ 'Stormblast Mine', 'Icicle Mine', 'Pyroclast Mine' ], includeTransfigured: true }),
  ]],
  ['can have up to (\\d+) additional traps? placed at a time', (num: any) => [ mod('ActiveTrapLimit', 'BASE', num) ]],
  ['can have (\\d+) fewer traps placed at a time', (num: any) => [ mod('ActiveTrapLimit', 'BASE', -num) ]],
  ['can have up to (\\d+) additional remote mines? placed at a time', (num: any) => [ mod('ActiveMineLimit', 'BASE', num) ]],
  // Additional trap & mine throw
  ['throw an additional trap', [ mod('TrapThrowCount', 'BASE', 1) ]],
  ['(\\d+)% chance to throw up to (\\d+) additional traps?', (chance: any, _: any, num: any) => [ mod('TrapThrowCount', 'BASE', tonumber(num) * tonumber(chance) / 100.0) ]],
  ['throw an additional mine', [ mod('MineThrowCount', 'BASE', 1) ]],
  ['(\\d+)% chance to throw up to (\\d+) additional mines?', (chance: any, _: any, num: any) => [ mod('MineThrowCount', 'BASE', tonumber(num) * tonumber(chance) / 100.0) ]],
  ['(\\d+)% chance to throw up to (\\d+) additional traps? or mines?', (chance: any, _: any, num: any) => [
    mod('TrapThrowCount', 'BASE', tonumber(num) * tonumber(chance) / 100.0),
    mod('MineThrowCount', 'BASE', tonumber(num) * tonumber(chance) / 100.0),
  ]],
  // Hazards
  ['(\\d+)% increased damage for each hazard triggered recently, up to (\\d+)%', (num: any, _: any, limit: any) => [ mod('Damage', 'INC', tonumber(num), { type: 'Multiplier', var: 'HazardsTriggeredRecently', globalLimit: tonumber(limit), globalLimitKey: 'DmgPerHazardRecently' }) ]],
  ['hazards have (\\d+)% chance to rearm after they are triggered', (num: any) => [ mod('HazardRearmChance', 'BASE', tonumber(num), { type: 'SkillType', skillType: SkillType.Hazard })]],
  // Totems
  ['can have up to (\\d+) additional totems? summoned at a time', (num: any) => [ mod('ActiveTotemLimit', 'BASE', num) ]],
  ['attack skills can have (\\d+) additional totems? summoned at a time', (num: any) => [ mod('ActiveTotemLimit', 'BASE', num, undefined, 0n, KeywordFlag.Attack) ]],
  ['can [hs][au][vm][em]o?n? 1 additional siege ballista totem per (\\d+) dexterity', (num: any) => [ mod('ActiveBallistaLimit', 'BASE', 1, { type: 'SkillName', skillName: 'Siege Ballista', includeTransfigured: true }, { type: 'PerStat', stat: 'Dex', div: num }) ]],
  ['totems fire (\\d+) additional projectiles', (num: any) => [ mod('ProjectileCount', 'BASE', num, undefined, 0n, KeywordFlag.Totem) ]],
  ['([\\d\\.]+)% of damage dealt by y?o?u?r? ?totems is leeched to you as life', (num: any) => [ mod('DamageLifeLeechToPlayer', 'BASE', num, undefined, 0n, KeywordFlag.Totem) ]],
  ['you can cast an additional brand', [ mod('ActiveBrandLimit', 'BASE', 1) ]],
  ['you can cast (\\d+) additional brands', (num: any) => [ mod('ActiveBrandLimit', 'BASE', num) ]],
  ['(\\d+)% increased damage while you are wielding a bow and have a totem', (num: any) => [ mod('Damage', 'INC', num, { type: 'Condition', var: 'HaveTotem' }, { type: 'Condition', var: 'UsingBow' }) ]],
  ['bow attacks consume (\\d+)% of your maximum life flask charges if possible to deal added physical damage equal to (\\d+)% of flask\'s life recovery amount', (num: any, _: any, percent: any) => [
    mod('PhysicalMin', 'BASE', 1, undefined, (ModFlag.Attack | ModFlag.Bow), { type: 'PercentStat', stat: 'LifeFlaskRecovery', percent: tonumber(percent) }),
    mod('PhysicalMax', 'BASE', 1, undefined, (ModFlag.Attack | ModFlag.Bow), { type: 'PercentStat', stat: 'LifeFlaskRecovery', percent: tonumber(percent) }),
  ]],
  ['each totem applies (\\d+)% increased damage taken to enemies near it', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num, { type: 'Multiplier', var: 'TotemsSummoned' }) }) ]],
  ['each totem applies (\\d+)% increased damage taken to enemies in their presence', (num: any) => [ mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num, { type: 'Multiplier', var: 'TotemsSummoned' }) }) ]],
  ['totems gain \\+(\\d+)% to ([a-zA-Z0-9]+) resistance', (num: any, _: any, resistance: any) => [ mod('Totem' + firstToUpper(resistance) + 'Resist', 'BASE', num) ]],
  ['totems gain \\+(\\d+)% to all elemental resistances', (num: any) => [ mod('TotemElementalResist', 'BASE', num) ]],
  ['totems gain \\+(\\d+)% to all maximum elemental resistances', (num: any) => [ mod('TotemElementalResistMax', 'BASE', num) ]],
  ['totems reserve (\\d+) spirit each', (num: any) => [
    flag('AncestralBond'),
    mod('ExtraSpirit', 'BASE', num, { type: 'SkillType', skillType: SkillType.SummonsTotem })
  ]],
  // Minions
  ['minions revive (\\d+)% faster', (num: any) => [ mod('MinionRevivalSpeed', 'INC', num) ]],
  ['minions revive (\\d+)% slower', (num: any) => [ mod('MinionRevivalSpeed', 'INC', -num) ]],
  ['your strength is added to your minions', [ flag('StrengthAddedToMinions') ]],
  ['your dexterity is added to your minions', [ flag('DexterityAddedToMinions') ]],
  ['companions gain your dexterity', [ flag('DexterityAddedToCompanions') ]],
  ['companions gain your strength', [ flag('StrengthAddedToCompanions') ]],
  ['half of your strength is added to your minions', [ flag('HalfStrengthAddedToMinions') ]],
  ['your minions are gigantic', [
    mod('MinionModifier', 'LIST', { mod: flag('Gigantic') }),
  ]],
  ['minions created recently have (\\d+)% increased attack and cast speed', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Speed', 'INC', num) }, { type: 'Condition', var: 'MinionsCreatedRecently' }) ]],
  ['minions created recently have (\\d+)% increased movement speed', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('MovementSpeed', 'INC', num) }, { type: 'Condition', var: 'MinionsCreatedRecently' }) ]],
  ['minions poison enemies on hit', [ mod('MinionModifier', 'LIST', { mod: mod('PoisonChance', 'BASE', 100) }) ]],
  ['minions have (\\d+)% chance to poison enemies on hit', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('PoisonChance', 'BASE', num) }) ]],
  ['(\\d+)% increased minion damage if you have hit recently', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num) }, { type: 'Condition', var: 'HitRecently' }) ]],
  ['(\\d+)% increased minion damage if you\'ve used a minion skill recently', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num) }, { type: 'Condition', var: 'UsedMinionSkillRecently' }) ]],
  ['minions deal (\\d+)% increased damage if you\'ve used a minion skill recently', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num) }, { type: 'Condition', var: 'UsedMinionSkillRecently' }) ]],
  ['minions have (\\d+)% increased attack and cast speed if you or your minions have killed recently', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Speed', 'INC', num) }, { type: 'Condition', varList: [ 'KilledRecently', 'MinionsKilledRecently' ] }) ]],
  ['minions gain (\\d+)% of their maximum life as extra maximum energy shield', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('EnergyShield', 'BASE', 1,{ type: 'PercentStat', stat: 'Life', percent: num}) }) ]],
  ['(\\d+)% increased minion attack speed per (\\d+) dexterity', (num: any, _: any, div: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Speed', 'INC', num, undefined, ModFlag.Attack) }, { type: 'PerStat', stat: 'Dex', div: tonumber(div) }) ]],
  ['(\\d+)% increased minion movement speed per (\\d+) dexterity', (num: any, _: any, div: any) => [ mod('MinionModifier', 'LIST', { mod: mod('MovementSpeed', 'INC', num) }, { type: 'PerStat', stat: 'Dex', div: tonumber(div) }) ]],
  ['minions deal (\\d+)% increased damage per (\\d+) dexterity', (num: any, _: any, div: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num) }, { type: 'PerStat', stat: 'Dex', div: tonumber(div) }) ]],
  ['minions\' resistances are equal to yours', () => [
    mod('MinionModifier', 'LIST', { mod: mod('FireResist', 'OVERRIDE', 1, { type: 'PerStat', stat: 'FireResist', actor: 'parent' }) }),
    mod('MinionModifier', 'LIST', { mod: mod('ColdResist', 'OVERRIDE', 1, { type: 'PerStat', stat: 'ColdResist', actor: 'parent' }) }),
    mod('MinionModifier', 'LIST', { mod: mod('LightningResist', 'OVERRIDE', 1, { type: 'PerStat', stat: 'LightningResist', actor: 'parent' }) }),
    mod('MinionModifier', 'LIST', { mod: mod('ChaosResist', 'OVERRIDE', 1, { type: 'PerStat', stat: 'ChaosResist', actor: 'parent' }) }),
  ]],
  ['minions have (\\d+)% chance to deal double damage while they are on full life', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('DoubleDamageChance', 'BASE', num, { type: 'Condition', var: 'FullLife' }) }) ]],
  ['(\\d+)% increased golem damage for each type of golem you have summoned', (num: any) => [
    mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num, { type: 'ActorCondition', actor: 'parent', var: 'HavePhysicalGolem' }) }, { type: 'SkillType', skillType: SkillType.Golem }),
    mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num, { type: 'ActorCondition', actor: 'parent', var: 'HaveLightningGolem' }) }, { type: 'SkillType', skillType: SkillType.Golem }),
    mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num, { type: 'ActorCondition', actor: 'parent', var: 'HaveColdGolem' }) }, { type: 'SkillType', skillType: SkillType.Golem }),
    mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num, { type: 'ActorCondition', actor: 'parent', var: 'HaveFireGolem' }) }, { type: 'SkillType', skillType: SkillType.Golem }),
    mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num, { type: 'ActorCondition', actor: 'parent', var: 'HaveChaosGolem' }) }, { type: 'SkillType', skillType: SkillType.Golem }),
    mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num, { type: 'ActorCondition', actor: 'parent', var: 'HaveCarrionGolem' }) }, { type: 'SkillType', skillType: SkillType.Golem }),
  ]],
  ['can summon up to (\\d) additional golems? at a time', (num: any) => [ mod('ActiveGolemLimit', 'BASE', num) ]],
  ['\\+(\\d) to maximum number of sentinels of purity', (num: any) => [ mod('ActiveSentinelOfPurityLimit', 'BASE', num) ]],
  ['if you have 3 primordial jewels, can summon up to (\\d) additional golems? at a time', (num: any) => [ mod('ActiveGolemLimit', 'BASE', num, { type: 'MultiplierThreshold', var: 'PrimordialItem', threshold: 3 }) ]],
  ['golems regenerate (\\d)% of their maximum life per second', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('LifeRegenPercent', 'BASE', num) }, { type: 'SkillType', skillType: SkillType.Golem }) ]],
  ['summoned golems regenerate (\\d)% of their life per second', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('LifeRegenPercent', 'BASE', num) }, { type: 'SkillType', skillType: SkillType.Golem }) ]],
  ['summoned carrion golems impale on hit if you have the same number of them as summoned chaos golems', [
    mod('MinionModifier', 'LIST', { mod: mod('ImpaleChance', 'BASE', 100, { type: 'ActorCondition', actor: 'parent', var: 'CarrionEqualChaosGolem' }, { type: 'ActorCondition', actor: 'parent', var: 'HaveChaosGolem' }) }, { type: 'SkillName', skillName: 'Summon Carrion Golem', includeTransfigured: true })
  ]],
  ['summoned chaos golems impale on hit if you have the same number of them as summoned stone golems', [
    mod('MinionModifier', 'LIST', { mod: mod('ImpaleChance', 'BASE', 100, { type: 'ActorCondition', actor: 'parent', var: 'ChaosEqualStoneGolem' }, { type: 'ActorCondition', actor: 'parent', var: 'HavePhysicalGolem' }) }, { type: 'SkillName', skillName: 'Summon Chaos Golem', includeTransfigured: true })
  ]],
  ['summoned stone golems impale on hit if you have the same number of them as summoned carrion golems', [
    mod('MinionModifier', 'LIST', { mod: mod('ImpaleChance', 'BASE', 100, { type: 'ActorCondition', actor: 'parent', var: 'StoneEqualCarrionGolem' }, { type: 'ActorCondition', actor: 'parent', var: 'HaveCarrionGolem' }) }, { type: 'SkillName', skillName: 'Summon Stone Golem', includeTransfigured: true })
  ]],
  ['maximum life of summoned elemental golems is doubled', [ mod('MinionModifier', 'LIST', { mod: mod('Life', 'MORE', 100) }, { type: 'SkillType', skillType: SkillType.Golem }, { type: 'SkillType', skillTypeList: [SkillType.Lightning, SkillType.Cold, SkillType.Fire] }) ]],
  ['golems summoned in the past 8 seconds deal (\\d+)% increased damage', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num, { type: 'ActorCondition', actor: 'parent', var: 'SummonedGolemInPast8Sec' }) }, { type: 'SkillType', skillType: SkillType.Golem }) ]],
  ['raised zombies and spectres gain adrenaline for 8 seconds when raised', [
    mod('MinionModifier', 'LIST', { mod: flag('Condition:Adrenaline') }, { type: 'Condition', var: 'SummonedSpectreInPast8Sec' }, { type: 'SkillName', skillName: 'Raise Spectre', includeTransfigured: true }),
    mod('MinionModifier', 'LIST', { mod: flag('Condition:Adrenaline') }, { type: 'Condition', var: 'SummonedZombieInPast8Sec' }, { type: 'SkillName', skillName: 'Raise Zombie', includeTransfigured: true})
  ]],
  ['gain onslaught for 10 seconds when you cast socketed golem skill', (num: any) => [ flag('Condition:Onslaught', { type: 'Condition', var: 'SummonedGolemInPast10Sec' }) ]],
  ['s?u?m?m?o?n?e?d? ?raging spirits\' hits always ignite', [ mod('MinionModifier', 'LIST', { mod: mod('EnemyIgniteChance', 'BASE', 100) }, { type: 'SkillName', skillName: 'Summon Raging Spirit', includeTransfigured: true }) ]],
  ['raised zombies have avatar of fire', [ mod('MinionModifier', 'LIST', { mod: mod('Keystone', 'LIST', 'Avatar of Fire') }, { type: 'SkillName', skillName: 'Raise Zombie', includeTransfigured: true }) ]],
  ['raised zombies take ([\\d\\.]+)% of their maximum life per second as fire damage', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('FireDegen', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }) }, { type: 'SkillName', skillName: 'Raise Zombie', includeTransfigured: true }) ]],
  ['maximum number of summoned raging spirits is (\\d+)', (num: any) => [ mod('ActiveRagingSpiritLimit', 'OVERRIDE', num) ]],
  ['maximum number of summoned phantasms is (\\d+)', (num: any) => [ mod('ActivePhantasmLimit', 'OVERRIDE', num) ]],
  ['summoned raging spirits have diamond shrine and massive shrine buffs', [
    mod('MinionModifier', 'LIST', { mod: flag('Condition:DiamondShrine') }, { type: 'SkillName', skillName: 'Summon Raging Spirit', includeTransfigured: true }),
    mod('MinionModifier', 'LIST', { mod: flag('Condition:MassiveShrine') }, { type: 'SkillName', skillName: 'Summon Raging Spirit', includeTransfigured: true }),
  ]],
  ['summoned phantasms have diamond shrine and massive shrine buffs', [
    mod('MinionModifier', 'LIST', { mod: flag('Condition:DiamondShrine') }, { type: 'SkillName', skillName: 'Summon Phantasm' }),
    mod('MinionModifier', 'LIST', { mod: flag('Condition:MassiveShrine') }, { type: 'SkillName', skillName: 'Summon Phantasm' }),
  ]],
  ['minions deal no non-physical damage', [
    mod('MinionModifier', 'LIST', { mod: flag('DealNoLightning') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoCold') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoFire') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoChaos') }),
  ]],
  ['minions deal no non-lightning damage', [
    mod('MinionModifier', 'LIST', { mod: flag('DealNoPhysical') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoLCold') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoFire') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoChaos') }),
  ]],
  ['minions deal no non-cold damage', [
    mod('MinionModifier', 'LIST', { mod: flag('DealNoPhysical') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoLightning') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoFire') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoChaos') }),
  ]],
  ['minions deal no non-fire damage', [
    mod('MinionModifier', 'LIST', { mod: flag('DealNoPhysical') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoLightning') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoCold') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoChaos') }),
  ]],
  ['minions deal no non-chaos damage', [
    mod('MinionModifier', 'LIST', { mod: flag('DealNoPhysical') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoLightning') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoCold') }),
    mod('MinionModifier', 'LIST', { mod: flag('DealNoFire') }),
  ]],
  ['minions convert (\\d+)% of (.+) damage to (.+) damage', (num: any, _: any, source: any, target: any) => [
    mod('MinionModifier', 'LIST', { mod: mod(source.replace(/^[a-z]/, upper) + 'DamageConvertTo' + target.replace(/^[a-z]/, upper), 'BASE', num) })
  ]],
  ['summoned skeletons have avatar of fire', [ mod('MinionModifier', 'LIST', { mod: mod('Keystone', 'LIST', 'Avatar of Fire') }, { type: 'SkillName', skillName: 'Summon Skeletons', includeTransfigured: true }) ]],
  ['summoned skeletons take ([\\d\\.]+)% of their maximum life per second as fire damage', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('FireDegen', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }) }, { type: 'SkillName', skillName: 'Summon Skeletons', includeTransfigured: true }) ]],
  ['summoned skeletons have (\\d+)% chance to wither enemies for (\\d+) seconds on hit', [ mod('ExtraSkillMod', 'LIST', { mod: flag('Condition:CanWither') }, { type: 'SkillName', skillName: 'Summon Skeletons', includeTransfigured: true }) ]],
  ['summoned skeletons have (\\d+)% of physical damage converted to chaos damage', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('PhysicalDamageConvertToChaos', 'BASE', num) }, { type: 'SkillName', skillName: 'Summon Skeletons', includeTransfigured: true }) ]],
  ['summoned skeletons gain added chaos damage equal to (\\d+)% of maximum energy shield on your equipped shield', (num: any) => [
    mod('MinionModifier', 'LIST', { mod: mod('ChaosMin', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShieldOnWeapon 2', actor: 'parent', percent: num }) }),
    mod('MinionModifier', 'LIST', { mod: mod('ChaosMax', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShieldOnWeapon 2', actor: 'parent', percent: num }) }),
  ]],
  ['skeletons gain added chaos damage equal to (\\d+)% of maximum energy shield on your equipped shield', (num: any) => [
    mod('MinionModifier', 'LIST', { mod: mod('ChaosMin', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShieldOnWeapon 2', actor: 'parent', percent: num }) }),
    mod('MinionModifier', 'LIST', { mod: mod('ChaosMax', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShieldOnWeapon 2', actor: 'parent', percent: num }) }),
  ]],
  ['minions convert (\\d+)% of (.+) damage to (.+) damage per (.+) socket', (num: any, _: any, source: any, target: any, socketColor: any) => [
    mod('MinionModifier', 'LIST', { mod: mod(source.replace(/^[a-z]/, upper) + 'DamageConvertTo' + target.replace(/^[a-z]/, upper), 'BASE', num) }, { type: 'Multiplier', var: socketColor.replace(/^[a-z]/, upper) + 'SocketIn{SlotName}' })
  ]],
  ['minions have a (\\d+)% chance to impale on hit with attacks', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('ImpaleChance', 'BASE', num ) }) ]],
  ['minions from herald skills deal (\\d+)% more damage', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Damage', 'MORE', num) }, { type: 'SkillType', skillType: SkillType.Herald }) ]],
  ['minions have (\\d+)% increased movement speed for each herald affecting you', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('MovementSpeed', 'INC', num, { type: 'Multiplier', var: 'Herald', actor: 'parent' }) }) ]],
  ['minions deal (\\d+)% increased damage while you are affected by a herald', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num, { type: 'ActorCondition', actor: 'parent', var: 'AffectedByHerald' }) }) ]],
  ['minions have (\\d+)% increased attack and cast speed while you are affected by a herald', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('Speed', 'INC', num, { type: 'ActorCondition', actor: 'parent', var: 'AffectedByHerald' }) }) ]],
  ['minions have unholy might', [
    mod('MinionModifier', 'LIST', { mod: flag('Condition:UnholyMight') }),
  ]],
  ['summoned skeleton warriors a?n?d? ?s?o?l?d?i?e?r?s? ?deal triple damage with this weapon if you\'ve hit with this weapon recently', [
    mod('Dummy', 'DUMMY', 1, { type: 'Condition', var: 'HitRecentlyWithWeapon' }), // Make the Configuration option appear
    mod('MinionModifier', 'LIST', { mod: mod('TripleDamageChance', 'BASE', 100, { type: 'ActorCondition', actor: 'parent', var: 'HitRecentlyWithWeapon' }) }, { type: 'SkillName', skillName: 'Summon Skeletons' }),
  ]],
  ['summoned skeleton warriors a?n?d? ?s?o?l?d?i?e?r?s? ?wield a? ?c?o?p?y? ?o?f? ?this weapon while in your main hand', []], // just make the mod blue, handled in CalcSetup
  ['each summoned phantasm grants you phantasmal might', [ flag('Condition:PhantasmalMight') ]],
  ['minions have (\\d+)% increased critical hit chance per maximum power charge you have', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('CritChance', 'INC', num, { type: 'Multiplier', actor: 'parent', var: 'PowerChargeMax' }) }) ]],
  ['minions\' base attack critical hit chance is equal to the critical hit chance of your main hand weapon', [ mod('MinionModifier', 'LIST', { mod: flag('AttackCritIsEqualToParentMainHand', undefined, ModFlag.Attack) }) ]],
  ['minions can hear the whispers for 5 seconds after they deal a critical hit', [
    mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', 50, { type: 'Condition', neg: true, var: 'NeverCrit' }) }),
    mod('MinionModifier', 'LIST', { mod: mod('Speed', 'INC', 50, undefined, ModFlag.Attack, { type: 'Condition', neg: true, var: 'NeverCrit' }) }),
    mod('MinionModifier', 'LIST', { mod: mod('ChaosDegen', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: 20 }, { type: 'Condition', neg: true, var: 'NeverCrit' }) }),
  ]],
  ['chaos damage t?a?k?e?n? ?does not bypass minions\' energy shield', [ mod('MinionModifier', 'LIST', { mod: flag('ChaosNotBypassEnergyShield') }) ]],
  ['while minions have energy shield, their hits ignore monster elemental resistances', [ mod('MinionModifier', 'LIST', { mod: flag('IgnoreElementalResistances', { type: 'StatThreshold', stat: 'EnergyShield', threshold: 1 }) }) ]],
  ['summoned arbalists\' projectiles pierce (\\d+) additional targets', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('PierceCount', 'BASE', num) }, { type: 'SkillName', skillName: 'Summon Arbalists' }) ]],
  ['summoned arbalists\' projectiles fork', [
    mod('MinionModifier', 'LIST', { mod: flag('ForkOnce') }, { type: 'SkillName', skillName: 'Summon Arbalists' }),
    mod('MinionModifier', 'LIST', { mod: mod('ForkCountMax', 'BASE', 1) }, { type: 'SkillName', skillName: 'Summon Arbalists' })
  ]],
  ['summoned arbalists\' projectiles chain \\+(\\d+) times', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('ChainCountMax', 'BASE', num) }, { type: 'SkillName', skillName: 'Summon Arbalists' }) ]],
  ['summoned arbalists have (\\d+)% chance to inflict (.+) exposure on hit', (num: any, _: any, type: any) => [
    mod(type.replace(/^[a-z]/, upper) + 'ExposureChance', 'BASE', num, { type: 'SkillName', skillName: 'Summon Arbalists' })
  ]],
  ['summoned arbalists convert (\\d+)% of (.+) damage to (.+) damage', (num: any, _: any, source: any, target: any) => [
    mod('MinionModifier', 'LIST', { mod: mod(source.replace(/^[a-z]/, upper) + 'DamageConvertTo' + target.replace(/^[a-z]/, upper), 'BASE', num) }, { type: 'SkillName', skillName: 'Summon Arbalists' })
  ]],
  ['summoned arbalists have (\\d+)% chance to freeze, shock, and ignite', (num: any) => [
    mod('MinionModifier', 'LIST', { mod: mod('EnemyFreezeChance', 'BASE', num) }, { type: 'SkillName', skillName: 'Summon Arbalists' }),
    mod('MinionModifier', 'LIST', { mod: mod('EnemyShockChance', 'BASE', num) }, { type: 'SkillName', skillName: 'Summon Arbalists' }),
    mod('MinionModifier', 'LIST', { mod: mod('EnemyIgniteChance', 'BASE', num) }, { type: 'SkillName', skillName: 'Summon Arbalists' }),
  ]],
  ['skeleton warriors are permanent minions and follow you', [ flag('RaisedSkeletonPermanentDuration', { type: 'SkillName', skillName: 'Summon Skeletons' }) ]], // typo never existed except in some items generated by PoB
  ['summoned skeleton warriors are permanent and follow you', [ flag('RaisedSkeletonPermanentDuration', { type: 'SkillName', skillName: 'Summon Skeletons' }) ]],
  ['minions recoup (\\d+)% of damage taken as life', (num: any) => [ mod('MinionModifier', 'LIST', { mod: mod('LifeRecoup', 'BASE', num) }) ]],
  ['temporary minion skills have \\+(\\d+) to limit of minions summoned', (num: any) => [ mod('ActiveMinionLimit', 'BASE', num, { type: 'BaseFlag', baseFlag: 'duration' }) ]],
  ['every five rage also grants you (\\d+)% increased movement speed', (num: any) => [mod('MovementSpeed', 'INC', num, { type: 'PerStat', stat: 'Rage', div: 5 })]],
  ['every rage also grants you (\\d+)% increased minion damage', (num: any) => [
    mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num, { type: 'Multiplier', var: 'RageEffect', actor: 'player' }) }),
  ]],
  ['every rage also grants you (\\d+)% increased minion attack speed', (num: any) => [
    mod('MinionModifier', 'LIST', { mod: mod('Speed', 'INC', num, undefined, ModFlag.Attack, { type: 'Multiplier', var: 'RageEffect', actor: 'player' }) }),
  ]],
  // Projectiles
  ['skills chain \\+(\\d) times', (num: any) => [ mod('ChainCountMax', 'BASE', num) ]],
  ['arrows chain \\+(\\d) times', (num: any) => [ mod('ChainCountMax', 'BASE', num, undefined, 0n, KeywordFlag.Arrow) ]],
  ['skills chain an additional time while at maximum frenzy charges', [ mod('ChainCountMax', 'BASE', 1, { type: 'StatThreshold', stat: 'FrenzyCharges', thresholdStat: 'FrenzyChargesMax' }) ]],
  ['attacks chain an additional time when in main hand', [ mod('ChainCountMax', 'BASE', 1, undefined, ModFlag.Attack, { type: 'SlotNumber', num: 1 }) ]],
  ['attacks chain an additional time', [ mod('ChainCountMax', 'BASE', 1, undefined, ModFlag.Attack) ]],
  ['attacks chain (\\d+) additional times', (num: any) => [ mod('ChainCountMax', 'BASE', num, undefined, ModFlag.Attack),]],
  ['projectiles chain \\+(\\d) times while you have phasing', (num: any) => [ mod('ChainCountMax', 'BASE', num, undefined, ModFlag.Projectile, { type: 'Condition', var: 'Phasing' }) ]],
  ['projectiles split towards \\+(\\d) targets', (num: any) => [ mod('SplitCount', 'BASE', num) ]],
  ['adds an additional arrow', [ mod('ProjectileCount', 'BASE', 1, undefined, ModFlag.Attack) ]],
  ['(\\d+) additional arrows', (num: any) => [ mod('ProjectileCount', 'BASE', num, undefined, 0n, KeywordFlag.Arrow) ]],
  ['bow attacks fire an additional arrow', [ mod('ProjectileCount', 'BASE', 1, undefined, 0n, KeywordFlag.Arrow) ]],
  ['\\+(\\d+)% surpassing chance to fire an additional arrow', (num: any) => [ mod('SurpassingProjectileChance', 'BASE', num, undefined, 0n, KeywordFlag.Arrow) ]],
  ['\\+(\\d+)% surpassing chance to fire an additional projectile', (num: any) => [ mod('SurpassingProjectileChance', 'BASE', num) ]],
  ['bow attacks fire (\\d+) additional arrows', (num: any) => [ mod('ProjectileCount', 'BASE', num, undefined, 0n, KeywordFlag.Arrow) ]],
  ['bow attacks fire (\\d+) additional arrows if you haven\'t cast dash recently', (num: any) => [ mod('ProjectileCount', 'BASE', num, undefined, 0n, KeywordFlag.Arrow, { type: 'Condition', var: 'CastDashRecently', neg: true }) ]],
  ['wand attacks fire an additional projectile', [ mod('ProjectileCount', 'BASE', 1, undefined, ModFlag.Wand) ]],
  ['loads? an additional bolt', [ mod('CrossbowBoltCount', 'BASE', 1, undefined, ModFlag.Crossbow, { type: 'SkillType', skillType: SkillType.CrossbowSkill }) ]],
  ['loads? (\\d+) additional bolts?', (num: any) => [ mod('CrossbowBoltCount', 'BASE', num, undefined, ModFlag.Crossbow, { type: 'SkillType', skillType: SkillType.CrossbowSkill }) ]],
  ['grenade skills fire an additional projectile', [ mod('ProjectileCount', 'BASE', 1, undefined, ModFlag.Projectile, { type: 'SkillType', skillType: SkillType.Grenade })]],
  ['you can use grenade skills with any main hand martial weapon', [ flag('GrenadesUseMainHandMartialWeapon') ]],
  ['grenades have (\\d+)% chance to activate a second time', (num: any) => [ mod('GrenadeActivateTwice', 'BASE', num, { type: 'SkillType', skillType: SkillType.Grenade })]],
  ['skills fire an additional projectile', [ mod('ProjectileCount', 'BASE', 1) ]],
  ['spells [hf][ai][vr]e an additional projectile', [ mod('ProjectileCount', 'BASE', 1, undefined, ModFlag.Spell) ]],
  ['attacks fire an additional projectile', [ mod('ProjectileCount', 'BASE', 1, undefined, ModFlag.Attack) ]],
  ['attacks fire (\\d+) additional projectiles', (num: any) => [ mod('ProjectileCount', 'BASE', num, undefined, ModFlag.Attack) ]],
  ['attacks have an additional projectile when in off hand', [ mod('ProjectileCount', 'BASE', 1, undefined, ModFlag.Attack, { type: 'SlotNumber', num: 2 }) ]],
  ['caustic arrow and scourge arrow fire (\\d+)% more projectiles', (num: any) => [ mod('ProjectileCount', 'MORE', num, undefined, { type: 'SkillName', skillNameList: [ 'Caustic Arrow', 'Scourge Arrow' ], includeTransfigured: true }) ]],
  ['essence drain and soulrend fire (\\d+) additional projectiles', (num: any) => [ mod('ProjectileCount', 'BASE', num, undefined, { type: 'SkillName', skillNameList: [ 'Essence Drain', 'Soulrend' ], includeTransfigured: true }) ]],
  ['(\\d+)% reduced essence drain and soulrend projectile speed', (num: any) => [ mod('ProjectileSpeed', 'INC', -num, undefined, { type: 'SkillName', skillNameList: [ 'Essence Drain', 'Soulrend' ], includeTransfigured: true }) ]],
  ['tornado shot fires an additional secondary projectile', [ mod('tornadoShotSecondaryProjectiles', 'BASE', 1, undefined, { type: 'SkillName', skillNameList: [ 'Tornado Shot' ] }) ]],
  ['projectiles pierce an additional target', [ mod('PierceCount', 'BASE', 1) ]],
  ['projectiles pierce enemies with fully broken armour', [ mod('PierceCount', 'BASE', 1, { type: 'Condition', var: 'ArmourFullyBroken' }) ]],
  ['projectiles pierce (\\d+) targets?', (num: any) => [ mod('PierceCount', 'BASE', num) ]],
  ['projectiles pierce (\\d+) additional targets?', (num: any) => [ mod('PierceCount', 'BASE', num) ]],
  ['projectiles pierce (\\d+) additional targets while you have phasing', (num: any) => [ mod('PierceCount', 'BASE', num, { type: 'Condition', var: 'Phasing' }) ]],
  ['projectiles pierce all targets while you have phasing', [ flag('PierceAllTargets', { type: 'Condition', var: 'Phasing' }) ]],
  ['projectiles pierce all burning enemies', [ flag('PierceAllTargets', { type: 'ActorCondition', actor: 'enemy', var: 'Burning' }) ]],
  ['arrows pierce an additional target', [ mod('PierceCount', 'BASE', 1, undefined, 0n, KeywordFlag.Arrow) ]],
  ['arrows pierce (\\d+) additional targets', (num: any) => [ mod('PierceCount', 'BASE', num, undefined, 0n, KeywordFlag.Arrow) ]],
  ['arrows pierce one target', [ mod('PierceCount', 'BASE', 1, undefined, 0n, KeywordFlag.Arrow) ]],
  ['arrows pierce (\\d+) targets?', (num: any) => [ mod('PierceCount', 'BASE', num, undefined, 0n, KeywordFlag.Arrow) ]],
  ['always pierce with arrows', [ flag('PierceAllTargets', undefined, 0n, KeywordFlag.Arrow) ]],
  ['arrows always pierce', [ flag('PierceAllTargets', undefined, 0n, KeywordFlag.Arrow) ]],
  ['arrows pierce all targets', [ flag('PierceAllTargets', undefined, 0n, KeywordFlag.Arrow) ]],
  ['arrows that pierce cause bleeding', [ mod('BleedChance', 'BASE', 100, undefined, 0n, KeywordFlag.Arrow, { type: 'StatThreshold', stat: 'PierceCount', threshold: 1 }) ]],
  ['arrows that pierce have (\\d+)% chance to cause bleeding', (num: any) => [ mod('BleedChance', 'BASE', num, undefined, 0n, KeywordFlag.Arrow, { type: 'StatThreshold', stat: 'PierceCount', threshold: 1 }) ]],
  ['arrows that pierce deal (\\d+)% increased damage', (num: any) => [ mod('Damage', 'INC', num, undefined, 0n, KeywordFlag.Arrow, { type: 'StatThreshold', stat: 'PierceCount', threshold: 1 }) ]],
  ['projectiles gain (\\d+)% of non-chaos damage as extra chaos damage per chain', (num: any) => [ mod('NonChaosDamageGainAsChaos', 'BASE', num, undefined, ModFlag.Projectile, { type: 'PerStat', stat: 'Chain' }) ]],
  ['projectiles that have chained gain (\\d+)% of non-chaos damage as extra chaos damage', (num: any) => [ mod('NonChaosDamageGainAsChaos', 'BASE', num, undefined, ModFlag.Projectile, { type: 'StatThreshold', stat: 'Chain', threshold: 1 }) ]],
  ['left ring slot: projectiles from spells cannot chain', [ flag('CannotChain', undefined, (ModFlag.Spell | ModFlag.Projectile), { type: 'SlotNumber', num: 1 }) ]],
  ['left ring slot: projectiles from spells fork', [ flag('ForkOnce', undefined, (ModFlag.Spell | ModFlag.Projectile), { type: 'SlotNumber', num: 1 }), mod('ForkCountMax', 'BASE', 1, undefined, (ModFlag.Spell | ModFlag.Projectile), { type: 'SlotNumber', num: 1 }) ]],
  ['left ring slot: your chilling skitterbot\'s aura applies socketed h?e?x? ?curse instead', [ flag('SkitterbotsCannotChill', { type: 'SlotNumber', num: 1 }) ]],
  ['right ring slot: projectiles from spells chain \\+1 times', [ mod('ChainCountMax', 'BASE', 1, undefined, (ModFlag.Spell | ModFlag.Projectile), { type: 'SlotNumber', num: 2 }) ]],
  ['right ring slot: projectiles from spells cannot fork', [ flag('CannotFork', undefined, (ModFlag.Spell | ModFlag.Projectile), { type: 'SlotNumber', num: 2 }) ]],
  ['right ring slot: your shocking skitterbot\'s aura applies socketed h?e?x? ?curse instead', [ flag('SkitterbotsCannotShock', { type: 'SlotNumber', num: 2 }) ]],
  ['projectiles from spells cannot pierce', [ flag('CannotPierce', undefined, ModFlag.Spell) ]],
  ['projectiles fork', [ flag('ForkOnce', undefined, ModFlag.Projectile), mod('ForkCountMax', 'BASE', 1, undefined, ModFlag.Projectile) ]],
  ['arrows fork', [ flag('ForkOnce', undefined, 0n, KeywordFlag.Arrow), mod('ForkCountMax', 'BASE', 1, undefined, ModFlag.Projectile) ]],
  ['projectiles from attacks fork', [ flag('ForkOnce', undefined, ModFlag.Projectile, { type: 'SkillType', skillType: SkillType.RangedAttack }), mod('ForkCountMax', 'BASE', 1, undefined, ModFlag.Projectile, { type: 'SkillType', skillType: SkillType.RangedAttack }) ]],
  ['projectiles from attacks fork an additional time', [ flag('ForkTwice', undefined, ModFlag.Projectile, { type: 'SkillType', skillType: SkillType.RangedAttack }), mod('ForkCountMax', 'BASE', 1, undefined, ModFlag.Projectile, { type: 'SkillType', skillType: SkillType.RangedAttack }) ]],
  ['projectiles from attacks can fork (\\d+) additional times?', (num: any) => [
    flag('ForkTwice', undefined, ModFlag.Projectile, { type: 'SkillType', skillType: SkillType.RangedAttack }),
    mod('ForkCountMax', 'BASE', num, undefined, ModFlag.Projectile, { type: 'SkillType', skillType: SkillType.RangedAttack })
  ]],
  ['(\\d+)% increased critical hit chance with arrows that fork', (num: any) => [
    mod('CritChance', 'INC', num, undefined, 0n, KeywordFlag.Arrow, { type: 'StatThreshold', stat: 'ForkRemaining', threshold: 1 }, { type: 'StatThreshold', stat: 'PierceCount', threshold: 0, upper: true }) ]],
  ['arrows that pierce have \\+(\\d+)% to critical damage bonus', (num: any) => [
    mod('CritMultiplier', 'BASE', num, undefined, 0n, KeywordFlag.Arrow, { type: 'StatThreshold', stat: 'PierceCount', threshold: 1 }) ]],
  ['arrows pierce all targets after forking', [ flag('PierceAllTargets', undefined, 0n, KeywordFlag.Arrow, { type: 'StatThreshold', stat: 'ForkedCount', threshold: 1 }) ]],
  ['modifiers to number of projectiles instead apply to the number of targets projectiles split towards', [
    flag('NoAdditionalProjectiles'),
    flag('AdditionalProjectilesAddSplitsInstead')
  ]],
  ['modifiers to number of projectiles do not apply to fireball and rolling magma', [ flag('NoAdditionalProjectiles', { type: 'SkillName', skillNameList: [ 'Fireball', 'Rolling Magma' ] }) ]],
  ['attack skills fire an additional projectile while wielding a claw or dagger', [ mod('ProjectileCount', 'BASE', 1, undefined, ModFlag.Attack, { type: 'ModFlagOr', modFlags: (ModFlag.Claw | ModFlag.Dagger) }) ]],
  ['skills fire (\\d+) additional projectiles for 4 seconds after you consume a total of 12 steel shards', (num: any) => [ mod('ProjectileCount', 'BASE', num, { type: 'Condition', var: 'Consumed12SteelShardsRecently' }) ]],
  ['non-projectile chaining lightning skills chain \\+(\\d+) times', (num: any) => [ mod('ChainCountMax', 'BASE', num, { type: 'SkillType', skillType: SkillType.Projectile, neg: true }, { type: 'SkillType', skillType: SkillType.Chains }, { type: 'SkillType', skillType: SkillType.Lightning }) ]],
  ['arrows gain damage as they travel farther, dealing up to (\\d+)% increased damage with hits to targets', (num: any) => [ mod('Damage', 'INC', num, undefined, ModFlag.Hit, KeywordFlag.Arrow, { type: 'DistanceRamp', ramp: [ [35,0],[70,1] ] }) ]],
  ['arrows gain critical hit chance as they travel farther, up to (\\d+)% increased critical hit chance after 7 metres', (num: any) => [ mod('CritChance', 'INC', num, undefined, 0n, KeywordFlag.Arrow, { type: 'DistanceRamp', ramp: [ [35,0],[70,1] ] }) ]],
  ['arrows gain critical damage bonus as they travel farther, up to (\\d+)% increased critical damage bonus after 7 metres', (num: any) => [ mod('CritMultiplier', 'INC', num, undefined, 0n, KeywordFlag.Arrow, { type: 'DistanceRamp', ramp: [ [35,0],[70,1] ] }) ]],
  ['projectiles deal (\\d+)% increased damage with hits to targets at the start of their movement, reducing to (\\d+)% as they travel farther', (num: any) => [ mod('Damage', 'INC', num, undefined, (ModFlag.Hit | ModFlag.Projectile), { type: 'DistanceRamp', ramp: [[35,1],[70,0]] }) ]],
  ['projectiles deal (\\d+)% increased damage with hits and ailments for each time they have chained', (num: any) => [ mod('Damage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'PerStat', stat: 'Chain' }, { type: 'SkillType', skillType: SkillType.Projectile }) ]],
  ['projectiles deal (\\d+)% increased damage with hits and ailments for each enemy pierced', (num: any) => [ mod('Damage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'PerStat', stat: 'PiercedCount' }, { type: 'SkillType', skillType: SkillType.Projectile }) ]],
  ['(\\d+)% increased bonuses gained from equipped quiver', (num: any) => [mod('EffectOfBonusesFromQuiver', 'INC', num)]],
  ['(\\d+)% reduced bonuses gained from equipped wand', (num: any) => [mod('EffectOfBonusesFromWand', 'INC', -num)]],
  ['(\\d+)% less bonuses gained from equipped wand', (num: any) => [mod('EffectOfBonusesFromWand', 'MORE', -num)]],
  ['(\\d+)% reduced bonuses gained from equipped focus', (num: any) => [mod('EffectOfBonusesFromFocus', 'INC', -num)]],
  ['(\\d+)% increased bonuses gained from equipped rings', (num: any) => [
    mod('EffectOfBonusesFromRing 1', 'INC', num),
    mod('EffectOfBonusesFromRing 2', 'INC', num),
    mod('EffectOfBonusesFromRing 3', 'INC', num)
  ]],
  ['(\\d+)% increased bonuses gained from equipped rings and amulets', (num: any) => [
    mod('EffectOfBonusesFromRing 1', 'INC', num),
    mod('EffectOfBonusesFromRing 2', 'INC', num),
    mod('EffectOfBonusesFromRing 3', 'INC', num),
    mod('EffectOfBonusesFromAmulet', 'INC', num),
  ]],
  ['(\\d+)% increased bonuses gained from ([lr][ei][fg][th]t?) equipped ring', (num: any, _: any, side: any) => [
    mod('EffectOfBonusesFromRing' + (side === 'left' ? ' 1' : ' 2'), 'INC', num)
  ]],
  ['(\\d+)% chance for spell skills to fire 2 additional projectiles', (num: any) => [ mod('TwoAdditionalProjectilesChance', 'BASE', num, undefined , ModFlag.Spell) ]],
  // Strike Skills
  ['non-vaal strike skills target (\\d+) additional nearby enem[yi]e?s?', (num: any) => [ mod('AdditionalStrikeTarget', 'BASE', num, { type: 'SkillType', skillType: SkillType.MeleeSingleTarget}, { type: 'SkillType', skillType: SkillType.Vaal, neg: true}) ]],
  // Leech/Gain on Hit/Kill
  ['cannot leech life', [ flag('CannotLeechLife') ]],
  ['cannot leech mana', [ flag('CannotLeechMana') ]],
  ['cannot leech when on low life', [
    flag('CannotLeechLife', { type: 'Condition', var: 'LowLife' }),
    flag('CannotLeechMana', { type: 'Condition', var: 'LowLife' })
  ]],
  ['cannot leech life from critical hits', [ flag('CannotLeechLife', { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['leech applies instantly on critical hit', [
    mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
    mod('InstantManaLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' }),
    mod('InstantEnergyShieldLeech', 'BASE', 100, { type: 'Condition', var: 'CriticalStrike' })
  ]],
];
