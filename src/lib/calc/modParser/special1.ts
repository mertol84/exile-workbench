// Modules/ModParser.lua lines 2393-3805 at commit cce19dded62c: the first part of specialModList, up to the entry that starts at 3799.
// Each pattern is regular-expression source text. A value is the list of modifiers, or a function that is given what Lua's
// was: the first capture as a number, then every capture as text.
import { data } from '../data.ts';
import { KeywordFlag, ModFlag } from '../flags.ts';
import { SkillType } from '../generated.ts';
import { createMod, type Mod, type ModType, type Tag } from '../modStore.ts';
import { combineToUpper, explodeFunc, extraSupport, firstToUpper, flag as listsFlag, gemIdLookup, getSimpleConv, grantedExtraSkill, parseLeechRateMod, statusToEffectMap, tonumber as listsToNumber, triggerExtraSkill, triggeredSkillVariant } from './lists.ts';

/** modLib.createMod: a source, flags and keyword flags by position (undefined where Lua has nil), then tags. */
const mod = (name: string, type: ModType | 'CHANCE', value: any, ...rest: (string | bigint | Tag | undefined)[]) => {
  while (rest.length && rest[rest.length - 1] === undefined) rest.pop(); // a nil at the end leaves nothing in a Lua table
  return createMod(name, type as ModType, value, ...(rest as (string | bigint | Tag)[]));
};
const flag = listsFlag as (name: string, ...rest: (string | bigint | Tag | undefined)[]) => Mod;
const tonumber = listsToNumber as (v: any) => any;

export const specialModList1: [string, any][] = [
  // Explode mods
  ['enemies you kill have a (\\d+)% chance to explode, dealing a (.+) of their maximum life as (.+) damage', (chance: any, _: any, amount: any, type: any) =>	// Obliteration, Unspeakable Gifts (chaos cluster), synth implicit mod, current crusader body mod, Ngamahu Warmonger tattoo
    explodeFunc(chance, amount, type)],
  ['enemies you kill have ?a? ?(\\d+)% chance to explode, dealing (\\d+)% of their maximum life as (.+) damage', (chance: any, _: any, amount: any, type: any) => // Hinekora, Death's Fury 3.22
    explodeFunc(chance, amount, type)],
  ['enemies you or your totems kill have (\\d+)% chance to explode, dealing (\\d+)% of their maximum life as (.+) damage', (chance: any, _: any, amount: any, type: any) => // Hinekora, Death's Fury 3.23
    explodeFunc(chance, amount, type)],
  ['enemies you kill with empowered attacks have a (\\d+)% chance to explode, dealing a (.+) of their maximum life as (.+) damage', (chance: any, _: any, amount: any, type: any) =>	// Obliteration, Unspeakable Gifts (chaos cluster), synth implicit mod, current crusader body mod, Ngamahu Warmonger tattoo
    explodeFunc(chance, amount, type)],
  ['enemies you kill while using pride have (\\d+)% chance to explode, dealing a (.+) of their maximum life as (.+) damage', (chance: any, _: any, amount: any, type: any) =>	// Sublime Vision
    explodeFunc(chance, amount, type, { type: 'Condition', var: 'AffectedByPride' })],
  ['enemies you kill during effect have a (\\d+)% chance to explode, dealing a (.+) of their maximum life as damage of a random element', (chance: any, _: any, amount: any) =>	// Oriath's End
    explodeFunc(chance, amount, 'randomElement', { type: 'Condition', var: 'UsingFlask' })],
  ['lose (\\d+)% life per second while you have no runic ward during effect', (num: any) =>
    ([ mod('LifeDegenPercent', 'BASE', num, { type: 'Condition', var: 'NoRunicWard' }, { type: 'Condition', var: 'UsingFlask' }) ])],
  ['enemies you kill while affected by glorious madness have a (\\d+)% chance to explode, dealing a (.+) of their life as (.+) damage', (chance: any, _: any, amount: any, type: any) =>	// Beacon of Madness
    explodeFunc(chance, amount, type, { type: 'Condition', var: 'AffectedByGloriousMadness' })],
  ['enemies killed with wand hits have a (\\d+)% chance to explode, dealing a (.+) of their life as (.+) damage', (chance: any, _: any, amount: any, type: any) =>	// Explosive Force (wand clusters)
    explodeFunc(chance, amount, type, { type: 'Condition', var: 'UsingWand' })],
  ['cursed enemies you or your minions kill have a (\\d+)% chance to explode, dealing a (.+) of their maximum life as (.+) damage', (chance: any, _: any, amount: any, type: any) =>	// Profane Bloom
    explodeFunc(chance, amount, type, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })],
  ['cursed enemies killed by you, or by allies in your presence, have a (\\d+)% chance to explode, dealing a (.+) of their maximum life as (.+) damage', (chance: any, _: any, amount: any, type: any) =>	// Rupture The Soul (Lich Ascendancy)
    explodeFunc(chance, amount, type, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })],
  ['enemies you kill explode, dealing (\\d+)% of their life as (.+) damage', (amount: any, _: any, type: any) =>	// legacy synth, legacy crusader
    explodeFunc(100, amount, type)],
  ['causes enemies to explode on critical kill, for (\\d+)% of their life as (.+) damage', (amount: any, _: any, type: any) => // Crumbling Maul implicit
    explodeFunc(100, amount, type)],
  ['enemies on fungal ground you kill explode, dealing (\\d+)% of their life as (.+) damage', (amount: any, _: any, type: any) =>	// Sporeguard
    explodeFunc(100, amount, type, { type: 'ActorCondition', actor: 'enemy', var: 'OnFungalGround' })],
  ['enemies killed with attack or spell hits explode, dealing (\\d+)% of their life as (.+) damage', (amount: any, _: any, type: any) =>	// Shaper 2H mace mod
    explodeFunc(100, amount, type)],
  ['shocked enemies you kill explode, dealing (\\d+)% of their life as (.+) damage which cannot shock', (amount: any, _: any, type: any) =>	// Inpulsa's Broken Heart
    explodeFunc(100, amount, type, { type: 'ActorCondition', actor: 'enemy', var: 'Shocked' })],
  ['bleeding enemies you kill explode, dealing (\\d+)% of their maximum life as (.+) damage', (amount: any, _: any, type: any) =>	// Haemophilia
    explodeFunc(100, amount, type, { type: 'ActorCondition', actor: 'enemy', var: 'Bleeding' })],
  ['burning enemies you kill have a (\\d+)% chance to explode, dealing a (.+) of their maximum life as (.+) damage', (chance: any, _: any, amount: any, type: any) =>	// Explosive Impact
    explodeFunc(chance, amount, type, { type: 'ActorCondition', actor: 'enemy', var: 'Burning' })],
  ['non*?aura curses you inflict are not removed from dying enemies', [ ]],
  ['enemies near corpses affected by your curses are blinded', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:Blinded') }, { type: 'MultiplierThreshold', var: 'NearbyCorpse', threshold: 1 }, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' }) ]],
  ['enemies killed near corpses affected by your curses explode, dealing (\\d+)% of their life as (.+) damage', (amount: any, _: any, type: any) =>	// Asenath's Gentle Touch
    explodeFunc(100, amount, type, { type: 'MultiplierThreshold', var: 'NearbyCorpse', threshold: 1 }, { type: 'ActorCondition', actor: 'enemy', var: 'Cursed' })],
  ['enemies taunted by your warcries explode on death, dealing (\\d+)% of their maximum life as (.+) damage', (amount: any, _: any, type: any) =>	// Al Dhih
    explodeFunc(100, amount, type, { type: 'ActorCondition', actor: 'enemy', var: 'Taunted' }, { type: 'Condition', var: 'UsedWarcryRecently' })],
  ['warcries explode corpses dealing (\\d+)% of their life as (.+) damage', (amount: any, _: any, type: any) =>	// Warcaller's Bellow
    explodeFunc(100, amount, type)],
  ['totems explode on death, dealing (\\d+)% of their life as (.+) damage', (amount: any, _: any, type: any) =>	// Crucible weapon mod
    explodeFunc(100, amount, type)],
  ['nearby corpses explode when you warcry, dealing (\\d+)% of their life as (.+) damage', (amount: any, _: any, type: any) =>	// Ruthless Berserker node
    explodeFunc(100, amount, type)],
  ['(\\d+)% chance for enemies you kill to explode, dealing (\\d+)% of their maximum life as (.+) damage', (chance: any, _: any, amount: any, type: any) =>	// Zealous Inquisition (Witchhunter Ascendancy)
    explodeFunc(chance, amount, type)],
  // Keystones
  ['dodge roll cannot avoid damage', [ ]],
  ['(\\d+)% faster dodge roll', (num: any) => ([ mod('DodgeRollSpeed', 'INC', num) ])],
  ['take (\\d+)% less damage from hits while dodge rolling', (num: any) => ([ mod('DamageTakenWhenHit', 'MORE', -num, { type: 'Condition', var: 'InDodgeRoll' }) ])],
  ['(\\d+)% more skill speed while off hand is empty and you have a one-handed martial weapon equipped in your main hand', (num: any) => ([
    mod('Speed', 'MORE', num, {type: 'Condition', var: 'UsingOneHandedWeapon'}, {type: 'Condition', var: 'OffHandIsEmpty'}),
    mod('WarcrySpeed', 'MORE', num, {type: 'Condition', var: 'UsingOneHandedWeapon'}, {type: 'Condition', var: 'OffHandIsEmpty'}),
    mod('TotemPlacementSpeed', 'MORE', num, {type: 'Condition', var: 'UsingOneHandedWeapon'}, {type: 'Condition', var: 'OffHandIsEmpty'}),
  ])],
  ['(\\d+) rage regenerated for every (\\d+) mana regeneration per second', (num: any, _: any, div: any) => ([
    mod('RageRegen', 'BASE', num, {type: 'PerStat', stat: 'ManaRegen', div: tonumber(div) }) ,
    flag('Condition:CanGainRage'),
  ])],
  ['([a-zA-Z0-9]+) recovery from regeneration is not applied', (_: any, type: any) => ([ flag('UnaffectedBy' + firstToUpper(type) + 'Regen') ])],
  ['([a-zA-Z0-9]+) recovery from non-instant leech is not applied', (_: any, type: any) => ([ flag('UnaffectedByNonInstant' + firstToUpper(type) + 'Leech') ])],
  ['modifiers to chance to suppress spell damage instead apply to chance to dodge spell hits at 50% of their value', [
    flag('ConvertSpellSuppressionToSpellDodge'),
    mod('SpellSuppressionChance', 'OVERRIDE', 0, 'Acrobatics'),
  ]],
  ['maximum chance to dodge spell hits is (\\d+)%', (num: any) => ([ mod('SpellDodgeChanceMax', 'OVERRIDE', num, 'Acrobatics') ])],
  ['inherent life granted by strength is halved', [ flag('HalvesLifeFromStrength')]],
  ['dexterity provides no bonus to evasion rating', [ flag('NoDexBonusToEvasion') ]],
  ['dexterity provides no inherent bonus to evasion rating', [ flag('NoDexBonusToEvasion') ]],
  ["your hits can't be evaded", [ flag('CannotBeEvaded') ]],
  ["minion hits can't be evaded", [ mod('MinionModifier', 'LIST', { mod: flag('CannotBeEvaded') }) ]],
  ['never deal critical hits', [ flag('NeverCrit'), flag('Condition:NeverCrit') ]],
  ['minions never deal critical hits', [ mod('MinionModifier', 'LIST', { mod: flag('NeverCrit') }), mod('MinionModifier', 'LIST', { mod: flag('Condition:NeverCrit') }) ]],
  ['never deal critical hits with spells', [ flag('NeverCrit', undefined, ModFlag.Spell), flag('Condition:NeverCrit', undefined, ModFlag.Spell) ]],
  ['never deal critical hits with attacks', [ flag('NeverCrit', undefined, ModFlag.Attack), flag('Condition:NeverCrit', undefined, ModFlag.Attack) ]],
  ['cannot deal critical hits', [ flag('NeverCrit'), flag('Condition:NeverCrit') ]],
  ['cannot deal critical hits with spells', [ flag('NeverCrit', undefined, ModFlag.Spell), flag('Condition:NeverCrit', undefined, ModFlag.Spell) ]],
  ['cannot deal critical hits with attacks', [ flag('NeverCrit', undefined, ModFlag.Attack), flag('Condition:NeverCrit', undefined, ModFlag.Attack) ]],
  ['no critical damage bonus', [ flag('NoCritMultiplier') ]],
  ['ailments never count as being from critical hits', [ flag('AilmentsAreNeverFromCrit') ]],
  ['converts all evasion rating to armour', [ flag('IronReflexes'), mod('EvasionConvertToArmour', 'BASE', 100) ]],
  ['30% chance to dodge attack hits\\. 50% less armour, 30% less energy shield, 30% less chance to block spell and attack damage', [
    mod('AttackDodgeChance', 'BASE', 30),
    mod('Armour', 'MORE', -50),
    mod('EnergyShield', 'MORE', -30),
    mod('BlockChance', 'MORE', -30),
    mod('SpellBlockChance', 'MORE', -30),
  ]],
  ['(\\d+)% global chance to blind enemies on hit', (num: any) => ([ mod('BlindChance', 'BASE', num) ])],
  ['blind chilled enemies on hit', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:Blinded') }, { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' }) ]],
  ['(\\d+)% increased blind effect', (num: any) => ([ mod('EnemyModifier', 'LIST', { mod: mod('BlindEffect', 'INC', num) }), ])],
  ['(\\d+)% increased effect of blind from melee weapons', (num: any) => ([ mod('EnemyModifier', 'LIST', { mod: mod('BlindEffect', 'INC', num) }), ])],
  ['\\+(\\d+)% chance to block spell damage for each (\\d+)% overcapped chance to block attack damage', (num: any, _: any, div: any) => ([ mod('SpellBlockChance', 'BASE', num, { type: 'PerStat', stat: 'BlockChanceOverCap', div: tonumber(div) }) ])],
  ['maximum life becomes 1, immune to chaos damage', [
    flag('ChaosInoculation'),
    mod('ChaosDamageTaken', 'MORE', -100)
  ]],
  ['immune to chaos damage', [
    flag('ChaosInoculation'),
    mod('ChaosDamageTaken', 'MORE', -100)
  ]],
  ['immune to chaos damage and bleeding', [
    flag('ChaosInoculation'),
    mod('ChaosDamageTaken', 'MORE', -100),
    flag('BleedImmune'),
  ]],
  ['leech ([a-zA-Z ]+) (\\d+)% faster', (_: any, resStr: any, numStr: any) => parseLeechRateMod(resStr, numStr, 'INC', false)],
  ['leech ([a-zA-Z ]+) (\\d+)% slower', (_: any, resStr: any, numStr: any) => parseLeechRateMod(resStr, numStr, 'INC', true)],
  ['leech ([a-zA-Z ]+) (\\d+)% more quickly', (_: any, resStr: any, numStr: any) => parseLeechRateMod(resStr, numStr, 'MORE', false)],
  ['leech ([a-zA-Z ]+) (\\d+)% less quickly', (_: any, resStr: any, numStr: any) => parseLeechRateMod(resStr, numStr, 'MORE', true)],
  ['leech (\\d+)% faster', (num: any) => ([ mod('LifeLeechRate', 'INC', num), mod('ManaLeechRate', 'INC', num), mod('EnergyShieldLeechRate', 'INC', num) ])],
  ['life regeneration is applied to energy shield instead', [ flag('ZealotsOath') ]],
  ['mana recovery from regeneration is also applied to runic ward', [ flag('ManaRegenerationRecoversWard') ]],
  ['excess life recovery from regeneration is applied to energy shield', [ flag('ZealotsOath', { type: 'Condition', var: 'FullLife' }) ]],
  ['life regeneration has no effect', [ flag('NoLifeRegen') ]],
  ['life recharges instead of energy shield', [
    flag('EnergyShieldRechargeAppliesToLife'),
    flag('NoEnergyShieldRecharge'),
  ]],
  ['life recharges', [ flag('EnergyShieldRechargeAppliesToLife') ]],
  ['deal no non-fire damage', [ flag('DealNoPhysical'), flag('DealNoLightning'), flag('DealNoCold'), flag('DealNoChaos') ]],
  ['blade vortex and blade blast deal no non-physical damage', [
    flag('DealNoLightning', { type: 'SkillName', skillNameList: [ 'Blade Vortex', 'Blade Blast' ], includeTransfigured: true }),
    flag('DealNoCold', { type: 'SkillName', skillNameList: [ 'Blade Vortex', 'Blade Blast' ], includeTransfigured: true }),
    flag('DealNoFire', { type: 'SkillName', skillNameList: [ 'Blade Vortex', 'Blade Blast' ], includeTransfigured: true }),
    flag('DealNoChaos', { type: 'SkillName', skillNameList: [ 'Blade Vortex', 'Blade Blast' ], includeTransfigured: true }) ]],
  ['(\\d+)% of physical, cold and lightning damage converted to fire damage', (num: any) => ([
    mod('PhysicalDamageConvertToFire', 'BASE', num),
    mod('LightningDamageConvertToFire', 'BASE', num),
    mod('ColdDamageConvertToFire', 'BASE', num),
  ])],
  ['all elemental damage converted to chaos damage', [
    mod('ColdDamageConvertToChaos', 'BASE', 100),
    mod('FireDamageConvertToChaos', 'BASE', 100),
    mod('LightningDamageConvertToChaos', 'BASE', 100),
  ]],
  ['all damage is taken from mana before life', [ mod('DamageTakenFromManaBeforeLife', 'BASE', 100) ]],
  ['removes all mana\\. spend life instead of mana for skills', [ mod('Mana', 'OVERRIDE', 0 ), flag('CostLifeInsteadOfMana') ]],
  ['removes all mana', [ mod('Mana', 'OVERRIDE', 0 ) ]],
  ['you have no mana', [ mod('Mana', 'OVERRIDE', 0 ) ]],
  ['d?o?u?b?l?e?s? ?mana costs ?a?r?e? ?d?o?u?b?l?e?d?', [ mod('ManaCost', 'MORE', 100) ]],
  ['removes all energy shield', [ mod('EnergyShield', 'OVERRIDE', 0 ) ]],
  ['converts all energy shield to mana', [ mod('EnergyShieldConvertToMana', 'BASE', 100) ]],
  ['convert (\\d+)% of maximum energy shield to maximum mana', (num: any) => ([ mod('EnergyShieldConvertToMana', 'BASE', num) ])],
  ['convert all armour to evasion rating', [ mod('ArmourConvertToEvasion', 'BASE', 100) ]],
  ['skills cost life instead of mana', [ flag('CostLifeInsteadOfMana') ]],
  ['skills reserve life instead of mana', [ flag('BloodMagicReserved') ]],
  ['non-aura skills cost no mana or life while focus?sed', [
    mod('ManaCost', 'MORE', -100, { type: 'Condition', var: 'Focused' }, { type: 'SkillType', skillType: SkillType.Aura, neg: true }),
    mod('LifeCost', 'MORE', -100, { type: 'Condition', var: 'Focused' }, { type: 'SkillType', skillType: SkillType.Aura, neg: true })
  ]],
  ['spend life instead of mana for effects of skills', [ ]],
  ['skills cost \\+(\\d+) rage', (num: any) => ([ mod('RageCostBase', 'BASE', num) ])],
  ['skills have \\+(\\d+) to rage cost', (num: any) => ([ mod('RageCostBase', 'BASE', num), flag('Condition:CanGainRage') ])],
  ['non-aura vaal skills require (\\d+)% reduced souls per use during effect', (num: any) => ([ mod('SoulCost', 'INC', -num, { type: 'Condition', var: 'UsingFlask' }, { type: 'SkillType', skillType: SkillType.Aura, neg: true }, { type: 'SkillType', skillType: SkillType.Vaal }) ])],
  ['non-aura vaal skills require (\\d+)% reduced souls per use', (num: any) => ([ mod('SoulCost', 'INC', -num, { type: 'SkillType', skillType: SkillType.Aura, neg: true }, { type: 'SkillType', skillType: SkillType.Vaal }) ])],
  ['vaal skills used during effect have (\\d+)% reduced soul gain prevention duration', (num: any) => ([ mod('SoulGainPreventionDuration', 'INC', -num, { type: 'Condition', var: 'UsingFlask' }, { type: 'SkillType', skillType: SkillType.Vaal }) ])],
  ['vaal volcanic fissure and vaal molten strike have (\\d+)% reduced soul gain prevention duration', (num: any) => ([ mod('SoulGainPreventionDuration', 'INC', -num, { type: 'SkillName', skillNameList: [ 'Volcanic Fissure', 'Molten Strike' ], includeTransfigured: true }, { type: 'SkillType', skillType: SkillType.Vaal }) ])],
  ['vaal attack skills cost rage instead of requiring souls to use', [ flag('CostRageInsteadOfSouls', undefined, ModFlag.Attack, { type: 'SkillType', skillType: SkillType.Vaal }) ]],
  ['vaal attack skills you use yourself cost rage instead of requiring souls', [ flag('CostRageInsteadOfSouls', undefined, ModFlag.Attack, { type: 'SkillType', skillType: SkillType.Vaal }) ]],
  ['you cannot gain rage during soul gain prevention', [ mod('RageRegen', 'MORE', -100, { type: 'Condition', var: 'SoulGainPrevention' }) ]],
  ['hits that deal elemental damage remove exposure to those elements and inflict exposure to other elements exposure inflicted this way applies (-\\d+)% to resistances', (num: any) => ([
    flag('ElementalEquilibrium'),
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', num, { type: 'Condition', varList:[ 'HitByColdDamage','HitByLightningDamage' ] }) }),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', num, { type: 'Condition', varList:[ 'HitByFireDamage','HitByLightningDamage' ] }) }),
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', num, { type: 'Condition', varList:[ 'HitByFireDamage','HitByColdDamage' ] }) }),
  ])],
  ['enemies you hit with elemental damage temporarily get (\\+\\d+)% resistance to those elements and (-\\d+)% resistance to other elements', (plus: any, _: any, minus: any) => {
    minus = tonumber(minus);
    return [
      flag('ElementalEquilibrium'),
      flag('ElementalEquilibriumLegacy'),
      mod('EnemyModifier', 'LIST', { mod: mod('FireResist', 'BASE', plus, { type: 'Condition', var: 'HitByFireDamage' }) }),
      mod('EnemyModifier', 'LIST', { mod: mod('FireResist', 'BASE', minus, { type: 'Condition', var: 'HitByFireDamage', neg: true }, { type: 'Condition', varList: ['HitByColdDamage', 'HitByLightningDamage'] }) }),
      mod('EnemyModifier', 'LIST', { mod: mod('ColdResist', 'BASE', plus, { type: 'Condition', var: 'HitByColdDamage' }) }),
      mod('EnemyModifier', 'LIST', { mod: mod('ColdResist', 'BASE', minus, { type: 'Condition', var: 'HitByColdDamage', neg: true }, { type: 'Condition', varList: ['HitByFireDamage', 'HitByLightningDamage'] }) }),
      mod('EnemyModifier', 'LIST', { mod: mod('LightningResist', 'BASE', plus, { type: 'Condition', var: 'HitByLightningDamage' }) }),
      mod('EnemyModifier', 'LIST', { mod: mod('LightningResist', 'BASE', minus, { type: 'Condition', var: 'HitByLightningDamage', neg: true }, { type: 'Condition', varList: ['HitByFireDamage', 'HitByColdDamage'] }) }),
    ];
  }],
  ['projectile attack hits deal up to 30% more damage to targets at the start of their movement, dealing less damage to targets as the projectile travels farther', [ flag('PointBlank') ]],
  ['life leech is converted to energy shield leech', [ flag('GhostReaver') ]],
  ['minions explode when reduced to low life, dealing 33% of their maximum life as fire damage to surrounding enemies', [ mod('ExtraMinionSkill', 'LIST', { skillId: 'MinionInstability' }) ]],
  ['minions explode when reduced to low life, dealing 33% of their life as fire damage to surrounding enemies', [ mod('ExtraMinionSkill', 'LIST', { skillId: 'MinionInstability' }) ]],
  ['all bonuses from ?a?n? equipped amulet apply to your minions instead of you', [ ]], // The node itself is detected by the code that handles it
  ['spend energy shield before mana for skill m?a?n?a? ?costs', [ ]],
  ["you have perfect agony if you've dealt a critical hit recently", [ mod('Keystone', 'LIST', 'Perfect Agony', { type: 'Condition', var: 'CritRecently' }) ]],
  ['energy shield protects mana instead of life', [ flag('EnergyShieldProtectsMana') ]],
  ['modifiers to critical damage bonus also apply to damage over time multiplier for ailments from critical hits at (\\d+)% of their value', (num: any) => ([ mod('CritMultiplierAppliesToDegen', 'BASE', num) ])],
  ['damage over time multiplier for ailments is equal to critical damage bonus', [ flag('DotMultiplierIsCritMultiplier') ]],
  ['your bleeding does not deal extra damage while the enemy is moving', [ flag('Condition:NoExtraBleedDamageToMovingEnemy') ]],
  ['your bleeding does not deal extra damage while the enemy is moving and cannot be aggravated', [ flag('Condition:NoExtraBleedDamageToMovingEnemy'), flag('Condition:CannotAggravate') ]],
  ['you and enemies in your presence count as moving while affected by elemental ailments', [
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Moving', { type: 'Condition', varList: [ 'Frozen','Chilled','Shocked','Ignited','Scorched','Brittle','Sapped' ] }) }),
    flag('Condition:Moving', { type: 'Condition', varList: [ 'Frozen','Chilled','Shocked','Ignited','Scorched','Brittle','Sapped' ] }),
  ]],
  ['you can inflict bleeding on an enemy up to (\\d+) times?', (num: any) => ([
    mod('BleedStacksMax', 'OVERRIDE', num),
    flag('Condition:HaveCrimsonDance'),
  ])],
  ['base ([a-zA-Z]+) duration is (\\d+) seconds?', (_: any, ailment: any, num: any) => ([ // Crimson Assault (but also supports poison & ignite variants with same wording)
    mod(firstToUpper(ailment.replace(/ing/g, '')) + 'DurationBase', 'OVERRIDE', tonumber(num)),
  ])],
  ['bleeding you inflict is aggravated', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:BleedAggravated') }) ]],
  ['bleeding you inflict on pinned enemies is aggravated', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:BleedAggravated', { type: 'Condition', var: 'Pinned' } ) }) ]],
  ['your minions spread caustic ground on death, dealing 20% of their maximum life as chaos damage per second', [ mod('ExtraMinionSkill', 'LIST', { skillId: 'SiegebreakerCausticGround' }) ]],
  ['your minions spread burning ground on death, dealing 20% of their maximum life as fire damage per second', [ mod('ExtraMinionSkill', 'LIST', { skillId: 'ReplicaSiegebreakerBurningGround' }) ]],
  ['you can have an additional brand attached to an enemy', [ mod('BrandsAttachedLimit', 'BASE', 1) ]],
  ['gain (\\d+) grasping vines each second while stationary', (num: any) => ([
    mod('Multiplier:GraspingVinesCount', 'BASE', num, { type: 'Multiplier', var: 'StationarySeconds', limit: 10, limitTotal: true }, { type: 'Condition', var: 'Stationary' }),
  ])],
  ['all damage inflicts poison against enemies affected by at least (\\d+) grasping vines', (num: any) => ([
    mod('PoisonChance', 'BASE', 100, { type: 'MultiplierThreshold', var: 'GraspingVinesAffectingEnemy', threshold: num }),
    flag('FireCanPoison', { type: 'MultiplierThreshold', var: 'GraspingVinesAffectingEnemy', threshold: num }),
    flag('ColdCanPoison', { type: 'MultiplierThreshold', var: 'GraspingVinesAffectingEnemy', threshold: num }),
    flag('LightningCanPoison', { type: 'MultiplierThreshold', var: 'GraspingVinesAffectingEnemy', threshold: num }),
  ])],
  ['attack projectiles always inflict bleeding and maim, and knock back enemies', [
    mod('BleedChance', 'BASE', 100, undefined, (ModFlag.Attack | ModFlag.Projectile)),
    mod('EnemyKnockbackChance', 'BASE', 100, undefined, (ModFlag.Attack | ModFlag.Projectile)),
  ]],
  ['projectiles cannot pierce, fork or chain', [
    flag('CannotPierce', undefined, ModFlag.Projectile),
    flag('CannotChain', undefined, ModFlag.Projectile),
    flag('CannotFork', undefined, ModFlag.Projectile),
  ]],
  ['critical hits inflict scorch, brittle and sapped', [ flag('CritAlwaysAltAilments') ]],
  ['you take (\\d+)% of damage from blocked hits', (num: any) => ([ mod('BlockEffect', 'BASE', num) ])],
  ['ignore attribute requirements', [ flag('IgnoreAttributeRequirements') ]],
  ['ignore strength requirements of main hand weapon', [ flag('IgnoreMainHandStrRequirement') ]],
  ['gain no inherent bonuses from attributes', [ flag('NoAttributeBonuses') ]],
  ['gain no inherent bonuses from strength', [ flag('NoStrengthAttributeBonuses') ]],
  ['gain no inherent bonuses from dexterity', [ flag('NoDexterityAttributeBonuses') ]],
  ['gain no inherent bonuses from intelligence', [ flag('NoIntelligenceAttributeBonuses') ]],
  ['all damage taken bypasses energy shield', [
    mod('PhysicalEnergyShieldBypass', 'OVERRIDE', 100),
    mod('LightningEnergyShieldBypass', 'OVERRIDE', 100),
    mod('ColdEnergyShieldBypass', 'OVERRIDE', 100),
    mod('FireEnergyShieldBypass', 'OVERRIDE', 100),
    mod('ChaosEnergyShieldBypass', 'OVERRIDE', 100), // Allows override of "chaos damage does not bypass energy shield" and similar mods
  ]],
  ['physical damage taken bypasses energy shield', [
    mod('PhysicalEnergyShieldBypass', 'BASE', 100),
  ]],
  ['(\\d+)% of damage taken bypasses energy shield', (num: any) => ([
    mod('PhysicalEnergyShieldBypass', 'BASE', num),
    mod('LightningEnergyShieldBypass', 'BASE', num),
    mod('ColdEnergyShieldBypass', 'BASE', num),
    mod('FireEnergyShieldBypass', 'BASE', num),
    mod('ChaosEnergyShieldBypass', 'BASE', num),
  ])],
  ['auras from your skills do not affect allies', [ flag('SelfAuraSkillsCannotAffectAllies') ]],
  ['auras from your skills have (\\d+)% more effect on you', (num: any) => ([ mod('SkillAuraEffectOnSelf', 'MORE', num) ])],
  ['auras from your skills have (\\d+)% increased effect on you', (num: any) => ([ mod('SkillAuraEffectOnSelf', 'INC', num) ])],
  ['increases and reductions to mana regeneration rate instead apply to rage regeneration rate', [ flag('ManaRegenToRageRegen') ]],
  ['increases and reductions to maximum energy shield instead apply to ward', [ flag('EnergyShieldToWard') ]],
  ['all damage taken bypasses runic ward', [ mod('WardBypass', 'BASE', 100) ]],
  ['maximum energy shield is (\\d+)', (num: any) => ([ mod('EnergyShield', 'OVERRIDE', num ) ])],
  ['cannot have energy shield', [ flag('CannotHaveES') ]],
  ['regenerate ([\\d\\.]+) life per second per maximum energy shield', (num: any) => ([
    mod('LifeRegen', 'BASE', num, { type: 'PerStat', stat: 'MaximumEnergyShield', div: 1 })
  ])],
  ['while not on full life, sacrifice ([\\d\\.]+)% of ?m?a?x?i?m?u?m? mana per second to recover that much life', (num: any) => ([
    mod('ManaDegenPercent', 'BASE', num, { type: 'Condition', var: 'FullLife', neg: true }),
    mod('LifeRecovery', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num }, { type: 'Condition', var: 'FullLife', neg: true })
  ])],
  ['(\\d+)% increased maximum energy shield', (num: any) => ([ mod('EnergyShield', 'INC', num, { type: 'Global' }) ])], // Override as increased maximum is always global
  ['you are blind', [ flag('Condition:Blinded', { type: 'Condition', var: 'CannotBeBlinded', neg: true }) ]],
  ['armour applies to fire, cold and lightning damage taken from hits instead of physical damage', [
    mod('ArmourAppliesToFireDamageTaken', 'BASE', 100),
    mod('ArmourAppliesToColdDamageTaken', 'BASE', 100),
    mod('ArmourAppliesToLightningDamageTaken', 'BASE', 100),
    flag('ArmourDoesNotApplyToPhysicalDamageTaken')
  ]],
  ['(\\d+)% of armour applies to fire, cold and lightning damage taken from hits', (num: any) => ([
    mod('ArmourAppliesToFireDamageTaken', 'BASE', num),
    mod('ArmourAppliesToColdDamageTaken', 'BASE', num),
    mod('ArmourAppliesToLightningDamageTaken', 'BASE', num),
  ])],
  ['armour applies to elemental damage', [
    mod('ArmourAppliesToFireDamageTaken', 'BASE', 100),
    mod('ArmourAppliesToColdDamageTaken', 'BASE', 100),
    mod('ArmourAppliesToLightningDamageTaken', 'BASE', 100),
  ]],
  ['\\+?(\\d+)% of armour (a?l?s?o? ?)applies to elemental damage', (num: any) => ([
    mod('ArmourAppliesToFireDamageTaken', 'BASE', num),
    mod('ArmourAppliesToColdDamageTaken', 'BASE', num),
    mod('ArmourAppliesToLightningDamageTaken', 'BASE', num),
  ])],
  ['armour also applies to ([a-zA-Z]+) damage taken from hits', (_: any, dmgType: any) => ([ mod('ArmourAppliesTo' + firstToUpper(dmgType) + 'DamageTaken', 'BASE', 100) ])],
  ['armour also applies to ([a-zA-Z]+) damage', (_: any, dmgType: any) => ([ mod('ArmourAppliesTo' + firstToUpper(dmgType) + 'DamageTaken', 'BASE', 100) ])],
  ['\\+?(\\d+)% of armour also applies to ([a-zA-Z]+) damage taken from hits', (num: any, _: any, dmgType: any) => ([ mod('ArmourAppliesTo' + firstToUpper(dmgType) + 'DamageTaken', 'BASE', num) ])],
  ['\\+?(\\d+)% of armour also applies to ([a-zA-Z]+) damage', (num: any, _: any, dmgType: any) => ([ mod('ArmourAppliesTo' + firstToUpper(dmgType) + 'DamageTaken', 'BASE', num) ])],
  ['\\+?(\\d+)% of armour also applies to ([a-zA-Z]+) damage while on full energy shield', (num: any, _: any, dmgType: any) => ([ mod('ArmourAppliesTo' + firstToUpper(dmgType) + 'DamageTaken', 'BASE', num, { type: 'Condition', var: 'FullEnergyShield' }) ])],
  ['maximum damage reduction for any damage type is (\\d+)%', (num: any) => ([ mod('DamageReductionMax', 'MAX', num) ])],
  ['maximum ([a-zA-Z]+) damage reduction is (\\d+)%', (_: any, dmgType: any, numStr: any) => ([ mod(firstToUpper(dmgType) + 'DamageReductionMax', 'MAX', tonumber(numStr)) ])],
  ['gain additional elemental damage reduction equal to half your chaos resistance', [
    mod('ElementalDamageReduction', 'BASE', 1, { type: 'PerStat', stat: 'ChaosResist', div: 2 })
  ]],
  ['life recovery from flasks also applies to energy shield', [ flag('LifeFlaskAppliesToEnergyShield') ]],
  ['maximum amount of guard is based on maximum energy shield instead', [ flag('GuardMaximumBasedOnEnergyShield') ]],
  ['life recovery from flasks applies to energy shield instead', [ flag('LifeFlaskAppliesToEnergyShield'), flag('LifeFlaskDoesNotApply') ]],
  ['(\\d+)% life recovery from flasks also applies to runic ward', (num: any) => ([ mod('LifeFlaskRecoveryAppliesToWard', 'BASE', num) ])],
  ["using a mana flask grants guard equal to (\\d+)% of flask's recovery amount for 4 seconds", (num: any) => ([ mod('GuardFromManaFlaskRecovery', 'BASE', num) ])],
  ['life flasks applied to you grant guard for 4 seconds equal to (\\d+)% of the life recovery they apply', (num: any) => ([ mod('GuardFromLifeFlaskRecovery', 'BASE', num) ])],
  ['also grants (\\d+) guard', (num: any) => ([ mod('GuardAbsorbRate', 'BASE', 100), mod('GuardAbsorbLimit', 'MAX', num) ])],
  ['non-instant mana recovery from flasks is also recovered as life', [ flag('ManaFlaskAppliesToLife') ]],
  ['life leech effects recover energy shield instead while on full life', [ flag('ImmortalAmbition', { type: 'Condition', var: 'FullLife' }, { type: 'Condition', var: 'LeechingLife' }) ]],
  ['shepherd of souls', [ mod('Damage', 'MORE', -30, { type: 'SkillType', skillType: SkillType.Vaal, neg: true }) ]],
  ['(\\d+)% more attack damage if accuracy rating is higher than maximum life', (num: any) => ([
    mod('Damage', 'MORE', num, 'Damage', ModFlag.Attack, { type: 'Condition', var: 'MainHandAccRatingHigherThanMaxLife' }, { type: 'Condition', var: 'MainHandAttack' }),
    mod('Damage', 'MORE', num, 'Damage', ModFlag.Attack, { type: 'Condition', var: 'OffHandAccRatingHigherThanMaxLife' }, { type: 'Condition', var: 'OffHandAttack' }),
  ])],
  ['your hexes have infinite duration', [ mod('Duration', 'BASE', Infinity, { type: 'SkillType', skillType: SkillType.AppliesCurse }) ]],
  ['your curses have infinite duration', [ mod('Duration', 'BASE', Infinity, { type: 'SkillType', skillType: SkillType.AppliesCurse }) ]],
  ["(\\d+)% chance to defend with double your armour for each time you've been hit by an enemy recently, up to (\\d+)%", (numChance: any, _: any, cap: any) => ([
    mod('ArmourDefense', 'MAX', 100, 'Armour Mastery: Max Calc', { type: 'Condition', var: 'ArmourMax' }),
    mod('ArmourDefense', 'MAX', Math.min(numChance / 100, 1.0) * 100, 'Armour Mastery: Average Calc', { type: 'Condition', var: 'ArmourAvg' }, { type: 'Multiplier', var: 'BeenHitRecently', limit: cap / numChance }),
    mod('ArmourDefense', 'MAX', Math.min(Math.floor(numChance / 100), 1.0) * 100, 'Armour Mastery: Min Calc', { type: 'Condition', var: 'ArmourMax', neg: true }, { type: 'Condition', var: 'ArmourAvg', neg: true }, { type: 'Multiplier', var: 'BeenHitRecently', limit: cap / numChance }),
  ])],
  ['you can wield two-handed axes, maces and swords in one hand', [ flag('GiantsBlood') ]],
  ['you can equip a wand while wielding a bow', [ flag('ArcaneArchery') ]],
  ['you can equip a focus while wielding a staff', [ flag('InstrumentsOfPower') ]],
  ['you can equip a non-unique sceptre while wielding a talisman', [ flag('LordOfTheWilds') ]],
  ['gain armour equal to (\\d+)% of total strength requirements of equipped boots, gloves and helmet', (num: any) => ([
    mod('Armour', 'BASE', 1, { type: 'PercentStat', stat: 'StrRequirementsOnBoots', percent: num }),
    mod('Armour', 'BASE', 1, { type: 'PercentStat', stat: 'StrRequirementsOnGloves', percent: num }),
    mod('Armour', 'BASE', 1, { type: 'PercentStat', stat: 'StrRequirementsOnHelmet', percent: num }),
  ])],
  ['(\\d+)% of strength requirements from boots, gloves and helmets also added to armour', (num: any) => ([
    mod('Armour', 'BASE', 1, { type: 'PercentStat', stat: 'StrRequirementsOnBoots', percent: num }),
    mod('Armour', 'BASE', 1, { type: 'PercentStat', stat: 'StrRequirementsOnGloves', percent: num }),
    mod('Armour', 'BASE', 1, { type: 'PercentStat', stat: 'StrRequirementsOnHelmet', percent: num }),
  ])],
  ['iron grip', () => ([
    mod('Damage', 'INC', 1, undefined, ModFlag.Spell, { type: 'PerStat', stat: 'Str', div: 2 } ),
    flag('NoStrBonusToLife') ])],
  ['iron will', () => ([
    mod('Damage', 'INC', 1, undefined, (ModFlag.Projectile | ModFlag.Attack), { type: 'PerStat', stat: 'Str', div: 2 } ),
    flag('NoStrBonusToLife') ])],
  ['([a-zA-Z]+) spells convert (\\d+)% of ([a-zA-Z]+) damage to ([a-zA-Z]+) damage', (_: any, spellType: any, num: any, fromType: any, toType: any) => ([ mod(firstToUpper(fromType) + 'DamageConvertTo' + firstToUpper(toType), 'BASE', tonumber(num), { type: 'SkillType', skillType: SkillType.Spell }, { type: 'SkillType', skillType: (SkillType as any)[firstToUpper(spellType)] }) ])], // Blackflame Covenant
  ['([a-zA-Z]+) skills convert (\\d+)% of ([a-zA-Z]+) damage to ([a-zA-Z]+) damage', (_: any, skillType: any, num: any, fromType: any, toType: any) => ([ mod(firstToUpper(fromType) + 'DamageConvertTo' + firstToUpper(toType), 'BASE', tonumber(num), { type: 'SkillType', skillType: (SkillType as any)[firstToUpper(skillType)] }) ])], // Fury of the King
  ['([a-zA-Z]+) damage from ([a-zA-Z]+) spells contributes to flammability and ignite magnitudes', (_: any, sourceType: any, spellType: any) => ([ flag(firstToUpper(sourceType) + 'CanIgnite', { type: 'SkillType', skillType: SkillType.Spell }, { type: 'SkillType', skillType: (SkillType as any)[firstToUpper(spellType)] })])],
  ['ignite inflicted with ([a-zA-Z]+) spells deals chaos damage instead of fire damage', (_: any, spellType: any) => ([
    flag('IgniteToChaos', { type: 'SkillType', skillType: SkillType.Spell },{ type: 'SkillType', skillType: (SkillType as any)[firstToUpper(spellType)]}),
    mod('SkillData', 'LIST', { key: 'IgniteToChaos', value: true }, { type: 'SkillType', skillType: SkillType.Spell },{ type: 'SkillType', skillType: (SkillType as any)[firstToUpper(spellType)]}),
  ])],
  ['chaos incarnate', [
    mod('NonChaosDamageConvertToChaos', 'BASE', 100, { type: 'SkillType', skillType: SkillType.Attack }),
    flag('ChaosCanIgnite', { type: 'SkillType', skillType: SkillType.Attack }),
    flag('IgniteToChaos', { type: 'SkillType', skillType: SkillType.Attack }),
    mod('SkillData', 'LIST', { key: 'IgniteToChaos', value: true }, { type: 'SkillType', skillType: SkillType.Attack }),
  ]],
  ['mana leech recovers based on elemental damage types instead of physical damage', [
    flag('ManaLeechBasedOnElementalDamage'),
    flag('Condition:NoManaLeechFromPhysicalDamage'),
  ]],
  ['hits treat ([a-zA-Z]+) enemy monster elemental resistance values as inverted', (_: any, word: any) => {
    const condition = statusToEffectMap[word];
    if (condition) {
      return [mod('HitsInvertEleResChance', 'CHANCE', 100, { type: 'ActorCondition', actor: 'enemy', var: firstToUpper(word) })];
    }
  }],
  // Legacy support
  ['(\\d+)% chance to defend with double armour', (numChance: any) => ([
    mod('ArmourDefense', 'MAX', 100, 'Armour Mastery: Max Calc', { type: 'Condition', var: 'ArmourMax' }),
    mod('ArmourDefense', 'MAX', Math.min(numChance / 100, 1.0) * 100, 'Armour Mastery: Average Calc', { type: 'Condition', var: 'ArmourAvg' }),
    mod('ArmourDefense', 'MAX', Math.min(Math.floor(numChance / 100), 1.0) * 100, 'Armour Mastery: Min Calc', { type: 'Condition', var: 'ArmourMax', neg: true }, { type: 'Condition', var: 'ArmourAvg', neg: true }),
  ])],
  // Masteries
  ['hits have (\\d+)% chance to treat enemy monster elemental resistance values as inverted', (num: any) => ([
    mod('HitsInvertEleResChance', 'CHANCE', num / 100, undefined)
  ])],
  ['off hand accuracy is equal to main hand accuracy while wielding a sword', [ flag('Condition:OffHandAccuracyIsMainHandAccuracy', { type: 'Condition', var: 'UsingSword' }) ]],
  ['(\\d+)% increased accuracy rating at close range', (num: any) => ([ mod('AccuracyVsEnemy', 'INC', num, { type: 'Condition', var: 'AtCloseRange' } ) ])],
  ['(\\d+)% more accuracy rating at close range', (num: any) => ([ mod('AccuracyVsEnemy', 'MORE', num, { type: 'Condition', var: 'AtCloseRange' } ) ])],
  ['(\\d+)% increased accuracy rating against unique enemies', (num: any) => ([ mod('AccuracyVsEnemy', 'INC', num, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' } ) ])],
  ['(\\d+)% more accuracy rating against unique enemies', (num: any) => ([ mod('AccuracyVsEnemy', 'MORE', num, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' } ) ])],
  ['(\\d+)% chance to defend with (\\d+)% of armour', (numChance: any, _: any, numArmourMultiplier: any) => ([
    mod('ArmourDefense', 'MAX', tonumber(numArmourMultiplier) - 100, 'Armour Mastery: Max Calc', { type: 'Condition', var: 'ArmourMax' }),
    mod('ArmourDefense', 'MAX', Math.min(numChance / 100, 1.0) * (tonumber(numArmourMultiplier) - 100), 'Armour Mastery: Average Calc', { type: 'Condition', var: 'ArmourAvg' }),
    mod('ArmourDefense', 'MAX', Math.min(Math.floor(numChance / 100), 1.0) * (tonumber(numArmourMultiplier) - 100), 'Armour Mastery: Min Calc', { type: 'Condition', var: 'ArmourMax', neg: true }, { type: 'Condition', var: 'ArmourAvg', neg: true }),
  ])],
  ['defend with (\\d+)% of armour', (num: any) => ([
    mod('ArmourDefense', 'MAX', num - 100),
  ])],
  ['defend with (\\d+)% of armour during effect', (num: any) => ([
    mod('ArmourDefense', 'MAX', num - 100),
  ])],
  ['defend with (\\d+)% of armour while not on low energy shield', (num: any) => ([
    mod('ArmourDefense', 'MAX', num - 100, 'Armour and Energy Shield Mastery', { type: 'Condition', var: 'LowEnergyShield', neg: true }),
  ])],
  ['defend with (\\d+)% of armour while you have energy shield', (num: any) => ([
    mod('ArmourDefense', 'MAX', num - 100, { type: 'Condition', var: 'HaveEnergyShield' }),
  ])],
  ['(\\d+)% increased armour and energy shield from equipped body armour if equipped helmet, gloves and boots all have armour and energy shield', (num: any) => ([
    mod('Body ArmourESAndArmour', 'INC', num,
      { type: 'StatThreshold', stat: 'ArmourOnGloves', threshold: 1},
      { type: 'StatThreshold', stat: 'EnergyShieldOnGloves', threshold: 1},
      { type: 'StatThreshold', stat: 'ArmourOnHelmet', threshold: 1},
      { type: 'StatThreshold', stat: 'EnergyShieldOnHelmet', threshold: 1},
      { type: 'StatThreshold', stat: 'ArmourOnBoots', threshold: 1},
      { type: 'StatThreshold', stat: 'EnergyShieldOnBoots', threshold: 1}
    )
  ])],
  ['brands have (\\d+)% increased area of effect if (\\d+)% of attached duration expired', (num: any) => ([ mod('AreaOfEffect', 'INC', num, { type: 'Condition', var: 'BrandLastHalf' }, { type: 'SkillType', skillType: SkillType.Brand }) ])],
  ['corrupted blood cannot be inflicted on you', [ flag('CorruptedBloodImmune') ]],
  ['cannot be light stunned', [ flag('StunImmune') ]],
  ['you cannot be hindered', [ flag('HinderImmune') ]],
  ['you cannot be maimed', [ flag('MaimImmune') ]],
  ['you cannot be impaled', [ flag('ImpaleImmune') ]],
  ['cannot dodge roll or sprint', [ flag('Condition:CannotDodgeRoll'), flag('Condition:CannotSprint') ]],
  ['you cannot sprint', [ flag('Condition:CannotSprint') ]],
  // Exerted Attacks
  ['exerted attacks deal (\\d+)% increased damage', (num: any) => ([ mod('ExertIncrease', 'INC', num, undefined, ModFlag.Attack, 0n) ])],
  ['exerted attacks have (\\d+)% chance to deal double damage', (num: any) => ([ mod('ExertDoubleDamageChance', 'BASE', num, undefined, ModFlag.Attack, 0n) ])],
  // Empowered Attacks
  ['empowered attacks deal (\\d+)% increased damage', (num: any) => ([ mod('EmpoweredIncrease', 'INC', num, undefined, ModFlag.Attack, 0n, { type: 'Condition', var: 'Empowered'}) ])],
  // Ancestrally Boosted
  ['ancestrally boosted attacks deal (\\d+)% increased damage', (num: any) => ([ mod('AncestralBoostDamage', 'INC', num, undefined, ModFlag.Attack, 0n) ])],
  ['(\\d+)% increased area of effect of ancestrally boosted attacks', (num: any) => ([ mod('AncestralBoostAreaOfEffect', 'INC', num, undefined, ModFlag.Attack, 0n) ])],
  ['every second slam skill you use yourself is ancestrally boosted', [
    flag('AncestralEmpowerment', { type: 'SkillType', skillType: SkillType.Slam }),
    flag('Condition:AncestrallyBoosted', { type: 'SkillType', skillType: SkillType.Slam }),
  ]],
  // Aftershocks (Surpassing: every full 100% is a guaranteed Aftershock)
  ['(\\d+)% surpassing chance for slam skills to cause an aftershock', (num: any) => ([ mod('AftershockChance', 'BASE', num, { type: 'SkillType', skillType: SkillType.Slam }) ])],
  ['(\\d+)% surpassing chance for slam skills you use yourself to cause an aftershock', (num: any) => ([ mod('AftershockChance', 'BASE', num, { type: 'SkillType', skillType: SkillType.Slam }) ])], // Earthbreaker (Titan Ascendancy)
  ['(\\d+)% surpassing chance for mace slam skills you use yourself to cause an aftershock', (num: any) => ([ mod('AftershockChance', 'BASE', num, undefined, ModFlag.Mace, 0n, { type: 'SkillType', skillType: SkillType.Slam }) ])],
  ['(\\d+)% surpassing chance for shapeshift slam skills you use yourself to cause an aftershock', (num: any) => ([ mod('AftershockChance', 'BASE', num, { type: 'SkillType', skillType: SkillType.Slam }, { type: 'SkillType', skillType: SkillType.Shapeshift }) ])],
  ['(\\d+)% surpassing chance for empowered slams to cause an aftershock', (num: any) => ([ mod('AftershockChance', 'BASE', num, { type: 'SkillType', skillType: SkillType.Slam }, { type: 'Condition', var: 'Empowered' }) ])],
  ['slam skills you use yourself cause an additional aftershock', [ mod('AftershockChance', 'BASE', 100, { type: 'SkillType', skillType: SkillType.Slam }) ]], // Hrimnor's Hymn
  // Leech Related
  ['life leech is instant', [ mod('InstantLifeLeech', 'BASE', 100), ]],
  ['mana leech is instant', [ mod('InstantManaLeech', 'BASE', 100), ]],
  ['mana leech effects also recover energy shield', [ flag('ManaLeechRecoversEnergyShield') ]],
  ['leech ([\\d\\.]+)% of ([a-zA-Z]+) damage as mana', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageManaLeech', 'BASE', num),
  ])],
  ['leech ([\\d\\.]+)% of ([a-zA-Z]+) damage as life', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageLifeLeech', 'BASE', num),
  ])],
  ['leech ([\\d\\.]+)% of ([a-zA-Z]+) damage as energy shield', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageEnergyShieldLeech', 'BASE', num),
  ])],
  ['leeches ([\\d\\.]+)% of ([a-zA-Z]+) damage as mana', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageManaLeech', 'BASE', num, undefined, ModFlag.Attack, 0n),
  ])],
  ['leeches ([\\d\\.]+)% of ([a-zA-Z]+) damage as life', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageLifeLeech', 'BASE', num, undefined, ModFlag.Attack, 0n),
  ])],
  ['leeches ([\\d\\.]+)% of ([a-zA-Z]+) damage as energy shield', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageEnergyShieldLeech', 'BASE', num, undefined, ModFlag.Attack, 0n),
  ])],
  ['leeche?s? ([\\d\\.]+)% of ([a-zA-Z]+) attack damage as mana', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageManaLeech', 'BASE', num, undefined, ModFlag.Attack, 0n),
  ])],
  ['leeche?s? ([\\d\\.]+)% of ([a-zA-Z]+) attack damage as life', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageLifeLeech', 'BASE', num, undefined, ModFlag.Attack, 0n),
  ])],
  ['leech ([\\d\\.]+)% of ([a-zA-Z]+) attack damage as life against ignited enemies', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageLifeLeech', 'BASE', num, undefined, ModFlag.Attack, 0n, { type: 'ActorCondition', actor: 'enemy', var: 'Ignited' }),
  ])],
  ['opening blows leech ([\\d\\.]+)% of ([a-zA-Z]+) attack damage as life', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageLifeLeech', 'BASE', num, undefined, ModFlag.Attack, KeywordFlag.Hit, { type: 'Condition', var: 'OpeningBlow' }),
  ])],
  ['leeche?s? ([\\d\\.]+)% of ([a-zA-Z]+) attack damage as energy shield', (num: any, _: any, dmgType: any) => ([
    mod(firstToUpper(dmgType) + 'DamageEnergyShieldLeech', 'BASE', num, undefined, ModFlag.Attack, 0n),
  ])],
  ['([a-zA-Z]+\\s?[a-zA-Z]*) leech recovers based on y?o?u?r? ?([a-zA-Z]+) damage as well as physical damage', (_: any, resource: any, dmgType: any) => {
    const resourceTable: Record<string, string> = {
      'life': 'Life',
      'mana': 'Mana',
      'energy shield': 'EnergyShield',
    };
    if (resourceTable[resource]) {
      return [flag(resourceTable[resource] + 'LeechBasedOn' + firstToUpper(dmgType) + 'Damage')];
    } else {
      return []; // { nil } in Lua: an empty list
    }
  }],
  ['([a-zA-Z]+\\s?[a-zA-Z]*) leech recovers based on y?o?u?r? ?([a-zA-Z]+) damage instead of physical damage', (_: any, resource: any, dmgType: any) => {
    const resourceTable: Record<string, string> = {
      'life': 'Life',
      'mana': 'Mana',
      'energy shield': 'EnergyShield',
    };
    if (resourceTable[resource]) {
      return [flag(resourceTable[resource] + 'LeechBasedOn' + firstToUpper(dmgType) + 'Damage'), flag('Condition:No' + resourceTable[resource] + 'LeechFromPhysicalDamage')];
    } else {
      return []; // { nil } in Lua: an empty list
    }
  }],
  ['leech recovers based on y?o?u?r? ?([a-zA-Z]+) damage as well as physical damage', (_: any, dmgType: any) =>
    ([
      flag('LifeLeechBasedOn' + firstToUpper(dmgType) + 'Damage'),
      flag('ManaLeechBasedOn' + firstToUpper(dmgType) + 'Damage'),
      flag('EnergyShieldLeechBasedOn' + firstToUpper(dmgType) + 'Damage'),
    ])],
  ['leech recovers based on y?o?u?r? ?([a-zA-Z]+) damage instead of physical damage', (_: any, dmgType: any) =>
    ([
      flag('LifeLeechBasedOn' + firstToUpper(dmgType) + 'Damage'), flag('Condition:NoLifeLeechFromPhysicalDamage'),
      flag('ManaLeechBasedOn' + firstToUpper(dmgType) + 'Damage'), flag('Condition:NoManaLeechFromPhysicalDamage'),
      flag('EnergyShieldLeechBasedOn' + firstToUpper(dmgType) + 'Damage'), flag('Condition:NoEnergyShieldLeechFromPhysicalDamage'),
    ])],
  // Amazon
  ['chance to hit with attacks can exceed 100%', [flag('Condition:HitChanceCanExceed100', { type: 'SkillType', skillType: SkillType.Attack})]],
  ['gain additional critical hit chance equal to (\\d+)% of excess chance to hit with attacks', (num: any) => ([ mod('CritChance', 'BASE', 0.01 * num, { type: 'Multiplier', var: 'ExcessHitChance' }, { type: 'SkillType', skillType: SkillType.Attack})])],
  ['attacks using your weapons have added ([a-zA-Z]+) damage equal to (\\d+)% of the accuracy rating on the weapon', (_: any, dmgType: any, num: any) => ([
    mod(firstToUpper(dmgType) + 'Min', 'BASE', 1, undefined, ModFlag.Attack, { type: 'PercentStat', stat: 'AccuracyOnWeapon 1', percent: num }, { type: 'SkillType', skillType: SkillType.NonWeaponAttack, neg: true } , { type: 'Condition', var: 'MainHandAttack' }),
    mod(firstToUpper(dmgType) + 'Max', 'BASE', 1, undefined, ModFlag.Attack, { type: 'PercentStat', stat: 'AccuracyOnWeapon 1', percent: num }, { type: 'SkillType', skillType: SkillType.NonWeaponAttack, neg: true } , { type: 'Condition', var: 'MainHandAttack' }),
    mod(firstToUpper(dmgType) + 'Min', 'BASE', 1, undefined, ModFlag.Attack, { type: 'PercentStat', stat: 'AccuracyOnWeapon 2', percent: num }, { type: 'SkillType', skillType: SkillType.NonWeaponAttack, neg: true } , { type: 'Condition', var: 'OffHandAttack' }),
    mod(firstToUpper(dmgType) + 'Max', 'BASE', 1, undefined, ModFlag.Attack, { type: 'PercentStat', stat: 'AccuracyOnWeapon 2', percent: num }, { type: 'SkillType', skillType: SkillType.NonWeaponAttack, neg: true } , { type: 'Condition', var: 'OffHandAttack' }),
  ])],
  ['evasion rating from equipped helmet, gloves and boots is doubled', [ mod('Evasion', 'MORE', 100, { type: 'SlotName', slotNameList: [ 'Helmet', 'Boots', 'Gloves' ] })	]],
  ['evasion rating from equipped body armour is halved', [ mod('Evasion', 'MORE', -50, { type: 'SlotName', slotName: 'Body Armour' }) ]],
  // Ascendant
  ['grants (\\d+) passive skill points?', (num: any) => ([ mod('ExtraPoints', 'BASE', num) ])],
  ["can allocate passives from the ([a-zA-Z]+)'s starting point", (_: any, className: any) => ([ mod('AlternateClassStart', 'LIST', firstToUpper(className)) ])],
  ["can allocate passive skills from the ([a-zA-Z]+)'s starting point", (_: any, className: any) => ([ mod('AlternateClassStart', 'LIST', firstToUpper(className)) ])],
  ['projectiles gain damage as they travel farther, dealing up to (\\d+)% increased damage with hits to targets', (num: any) => ([ mod('Damage', 'INC', num, undefined, (ModFlag.Hit | ModFlag.Projectile), { type: 'DistanceRamp', ramp: [ [35,0],[70,1] ] }) ])],
  ['(\\d+)% chance to gain elusive on kill', [
    flag('Condition:CanBeElusive'),
  ]],
  ['immun[ei]t?y? to elemental ailments while on consecrated ground', [ flag('ElementalAilmentImmune', { type: 'Condition', var: 'OnConsecratedGround' }), ]],
  // Assassin
  ['poison you inflict with critical hits deals (\\d+)% more damage', (num: any) => ([ mod('Damage', 'MORE', num, undefined, 0n, KeywordFlag.Poison, { type: 'Condition', var: 'CriticalStrike' }) ])],
  ['(\\d+)% chance to gain elusive on critical hit', [
    flag('Condition:CanBeElusive'),
  ]],
  ['(\\d+)% more damage while there is at most one rare or unique enemy nearby', (num: any) => ([ mod('Damage', 'MORE', num, undefined, 0n, { type: 'Condition', var: 'AtMostOneNearbyRareOrUniqueEnemy' }) ])],
  ['(\\d+)% reduced damage taken while there are at least two rare or unique enemies nearby', (num: any) => ([ mod('DamageTaken', 'INC', -num, undefined, 0n, { type: 'MultiplierThreshold', var: 'NearbyRareOrUniqueEnemies', threshold: 2 }) ])],
  ['you take no extra damage from critical hits while elusive', [ mod('ReduceCritExtraDamage', 'BASE', 100, { type: 'Condition', var: 'Elusive' }) ]],
  // Berserker
  ['gain \\d+ rage when you kill an enemy', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage when you use a warcry', [
    flag('Condition:CanGainRage'),
  ]],
  ['you and nearby party members gain \\d+ rage when you warcry', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage on hit with attacks, no more than once every [\\d\\.]+ seconds', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage on attack hit', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage on hit with axes or swords', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage on melee hit', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage on melee weapon hit', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage on ([\\D]+)', [
    flag('Condition:CanGainRage'),
  ]],
  ['grants \\d+ rage on ([\\D]+)', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage on hit with axes', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage when hit by an enemy', [
    flag('Condition:CanGainRage'),
  ]],
  ['gain \\d+ rage on hit with retaliation skills', [
    flag('Condition:CanGainRage'),
  ]],
  ['while a unique enemy is in your presence, gain \\d+ rage on hit with attacks, no more than once every [\\d\\.]+ seconds', [
    flag('Condition:CanGainRage', { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' }),
  ]],
  ['while a pinnacle atlas boss is in your presence, gain \\d+ rage on hit with attacks, no more than once every [\\d\\.]+ seconds', [
    flag('Condition:CanGainRage', { type: 'ActorCondition', actor: 'enemy', var: 'PinnacleBoss' }),
  ]],
  ['no rage effect', [ mod('RageEffect', 'OVERRIDE', 0) ]],
  ['inherent effects from having rage are tripled', [ mod('RageEffect', 'MORE', 200) ]],
  ['inherent effects from having rage are doubled', [ mod('RageEffect', 'MORE', 100) ]],
  ['cannot be stunned while you have at least (\\d+) rage', (num: any) => ([ flag('StunImmune', { type: 'MultiplierThreshold', var: 'Rage', threshold: num }) ])],
  ['lose ([\\d\\.]+)% of life per second per rage while you are not losing rage', (num: any) => ([ mod('LifeDegen', 'BASE', 1, { type: 'PercentStat', stat: 'Life', percent: num }, { type: 'Multiplier', var: 'RageEffect' }) ])],
  ["if you've warcried recently, you and nearby allies have (\\d+)% increased attack speed", (num: any) => ([ mod('ExtraAura', 'LIST', { mod: mod('Speed', 'INC', num, undefined, ModFlag.Attack) }, { type: 'Condition', var: 'UsedWarcryRecently' }) ])],
  ['gain (\\d+)% increased armour per (\\d+) power for 8 seconds when you warcry, up to a maximum of (\\d+)%', (num: any, _: any, div: any, limit: any) => ([
    mod('Armour', 'INC', num, { type: 'Multiplier', var: 'WarcryPower', div: tonumber(div), globalLimit: tonumber(limit), globalLimitKey: 'WarningCall' }, { type: 'Condition', var: 'UsedWarcryInPast8Seconds' })
  ])],
  ['warcries grant (\\d+) rage per (\\d+) power if you have less than (\\d+) rage', [
    flag('Condition:CanGainRage'),
  ]],
  ['warcries grant (\\d+) rage per (\\d+) enemy power, up to (\\d+)', [
    flag('Condition:CanGainRage'),
  ]],
  ['exerted attacks deal (\\d+)% more attack damage if a warcry sacrificed rage recently', (num: any) => ([ mod('ExertAttackIncrease', 'MORE', num, undefined, ModFlag.Attack, 0n) ])],
  ['deal (\\d+)% less damage', (num: any) => ([ mod('Damage', 'MORE', -num) ])],
  ['warcries exert twice as many attacks', [ mod('ExtraExertedAttacks', 'MORE', 100) ]],
  //Blood Mage
  ['skills gain a base life cost equal to base mana cost', [ mod('BaseManaCostAsLifeCost', 'BASE', 100) ]],
  ['gain energy shield from equipped body armour as extra maximum life', [
    mod('Life', 'BASE', 1, { type: 'PerStat', stat: 'EnergyShieldOnBody Armour', div: 1 }),
  ]],
  ['gain additional maximum life equal to (\\d+)% of the (i?t?e?m? ?)energy shield on equipped body armour', (num: any) => ([
    mod('Life', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShieldOnBody Armour', percent: num }),
  ])],
  ['bleeding you inflict on cursed targets is aggravated', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:BleedAggravated', { type: 'Condition', var: 'Cursed' }) }) ]],
  ['critical hits ignore monster armour', [ flag('IgnoreEnemyArmour', { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['(\\d+)% of life loss from hits is prevented, then that much life is lost over 4 seconds instead', (num: any) => ([ mod('LifeLossPrevented', 'BASE', num) ])],
  // Champion
  ['cannot be stunned while you have fortify', [ flag('StunImmune', { type: 'Condition', var: 'Fortified' }) ]],
  ['cannot be stunned while fortified', [ flag('StunImmune', { type: 'Condition', var: 'Fortified' }) ]],
  ['you cannot be stunned while at maximum endurance charges', [ flag('StunImmune', { type: 'StatThreshold', stat: 'EnduranceCharges', thresholdStat: 'EnduranceChargesMax' }) ]],
  ['fortify', [ flag('Condition:Fortified') ]],
  ['you have (\\d+) fortification', (num: any) => ([ mod('MinimumFortification', 'BASE', num) ])],
  ['nearby allies count as having fortification equal to yours', [ mod('ExtraAura', 'LIST', { onlyAllies: true, mod: mod('YourFortifyEqualToParent', 'FLAG', true, { type: 'GlobalEffect', effectType: 'Global', unscalable: true } ) }) ]],
  ['enemies taunted by you cannot evade attacks', [ mod('EnemyModifier', 'LIST', { mod: flag('CannotEvade', { type: 'Condition', var: 'Taunted' }) }) ]],
  ['targets that are blinded, maimed, and bleeding cannot evade your hits', [ mod('EnemyModifier', 'LIST', { mod: flag('CannotEvade', { type: 'ActorCondition', var: 'Blinded' }, { type: 'ActorCondition', var: 'Maimed' }, { type: 'ActorCondition', var: 'Bleeding' }) }) ]],
  ["if you've impaled an enemy recently, you and nearby allies have \\+(\\d+) to armour", (num: any) => ([ mod('ExtraAura', 'LIST', { mod: mod('Armour', 'BASE', num) }, { type: 'Condition', var: 'ImpaledRecently' }) ])],
  ['your hits permanently intimidate enemies that are on full life', [ mod('EnemyModifier', 'LIST', { mod: flag('Condition:Intimidated', { type: 'Condition', var: 'ChampionIntimidate' }) }) ]],
  ['you and allies affected by your placed banners regenerate ([\\d\\.]+)% of life per second for each stage', (num: any) => ([
    mod('ExtraAura', 'LIST', { mod: mod('LifeRegenPercent', 'BASE', num, { type: 'Condition', var: 'AffectedByPlacedBanner' }, { type: 'Multiplier', var: 'BannerValour' }) })
  ])],
  ['you and allies near your banner regenerate ([\\d\\.]+)% of life per second for each valour consumed for that banner', (num: any) => ([
    mod('ExtraAura', 'LIST', { mod: mod('LifeRegenPercent', 'BASE', num, { type: 'Condition', var: 'AffectedByPlacedBanner' }, { type: 'Multiplier', var: 'BannerValour' }) })
  ])],
  // Chieftain
  ['enemies near your totems take (\\d+)% increased physical and fire damage', (num: any) => ([
    mod('EnemyModifier', 'LIST', { mod: mod('PhysicalDamageTaken', 'INC', num) }),
    mod('EnemyModifier', 'LIST', { mod: mod('FireDamageTaken', 'INC', num) }),
  ])],
  ['every (\\d+) seconds, gain (\\d+)% of physical damage as extra fire damage for (\\d+) seconds', (frequency: any, _: any, num: any, duration: any) => ([
    mod('PhysicalDamageGainAsFire', 'BASE', tonumber(num), { type: 'Condition', var: 'NgamahuFlamesAdvance' }),
  ])],
  ['(\\d+)% more damage for each endurance charge lost recently, up to (\\d+)%', (num: any, _: any, limit: any) => ([
    mod('Damage', 'MORE', num, { type: 'Multiplier', var: 'EnduranceChargesLostRecently', limit: tonumber(limit), limitTotal: true }),
  ])],
  ["(\\d+)% more damage if you've lost an endurance charge in the past 8 seconds", (num: any) => ([ mod('Damage', 'MORE', num, { type: 'Condition', var: 'LostEnduranceChargeInPast8Sec' })	])],
  ['non-unique jewels cause increases and reductions to other damage types in a ([a-zA-Z]+) radius to be transformed to apply to ([a-zA-Z]+) damage', (_: any, radius: any, dmgType: any) => ([
    mod('ExtraJewelFunc', 'LIST', { radius: firstToUpper(radius), type: 'Other', func: (node: any, out: any, data: any) => {
      // Ignore Timeless Jewels
      if (node && !node.conqueredBy) {
        getSimpleConv(['PhysicalDamage', 'FireDamage', 'ColdDamage', 'LightningDamage', 'ChaosDamage', 'ElementalDamage'], dmgType.replace(/^[a-z]/, (c: string) => c.toUpperCase()) + 'Damage', 'INC', true)(node, out, data);
      }
    } }, { type: 'ItemCondition', itemSlot: '{SlotName}', rarityCond: 'UNIQUE', neg: true }),
  ])],
  ['non-unique jewels cause small and notable passive skills in a ([a-zA-Z]+) radius to also grant \\+(\\d+) to ([a-zA-Z]+)', (_: any, radius: any, val: any, attr: any) => ([
    mod('ExtraJewelFunc', 'LIST', { radius: radius.replace(/^[a-z]/, (c: string) => c.toUpperCase()), type: 'Other', func: (node: any, out: any, data: any) => {
      if (node && !node.conqueredBy && (node.type === 'Notable' || node.type === 'Normal')) {
        out.NewMod(firstToUpper(attr).match(/^[a-zA-Z][a-z][a-z]/)?.[0], 'BASE', tonumber(val), data.modSource);
      }
    } }, { type: 'ItemCondition', itemSlot: '{SlotName}', rarityCond: 'UNIQUE', neg: true }),
  ])],
  // Chronomancer
  ['enemies in your presence are slowed by (\\d+)%', (num: any) => ([mod('EnemyModifier', 'LIST', {mod: mod('ActionSpeed', 'INC', num * -1)}, { type: 'Condition', var: 'EnemyInPresence' })])],
  // Deadeye
  ['projectiles pierce all nearby targets', [ flag('PierceAllTargets') ]],
  ['you have no accuracy penalty at distance', [ flag('NoAccuracyDistancePenalty') ]],
  ['enemies have an accuracy penalty against you based on distance', [ flag('EnemyAccuracyDistancePenalty') ]],
  ['has no accuracy penalty from range', [ flag('NoAccuracyDistancePenalty', { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['gain \\+(\\d+) life when you hit a bleeding enemy', (num: any) => ([ mod('LifeOnHit', 'BASE', num, undefined, ModFlag.Hit, { type: 'ActorCondition', actor: 'enemy', var: 'Bleeding' }) ])],
  ['(\\d+)% increased blink arrow and mirror arrow cooldown recovery speed', (num: any) => ([
    mod('CooldownRecovery', 'INC', num, { type: 'SkillName', skillNameList: [ 'Blink Arrow', 'Mirror Arrow' ], includeTransfigured: true }),
  ])],
  ['critical hits which inflict bleeding also inflict rupture', [
    flag('Condition:CanInflictRupture', { type: 'Condition', neg: true, var: 'NeverCrit' }),
  ]],
  ['projectiles deal (\\d+)% more damage for each remaining chain', (num: any) => ([ mod('Damage', 'MORE', num, undefined, ModFlag.Projectile, { type: 'PerStat', stat: 'ChainRemaining' }) ])],
  ['projectiles deal (\\d+)% increased damage with hits and ailments for each remaining chain', (num: any) => ([ mod('Damage', 'INC', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'PerStat', stat: 'ChainRemaining' }, { type: 'SkillType', skillType: SkillType.Projectile }) ])],
  ['projectiles deal (\\d+)% increased damage for each remaining chain', (num: any) => ([ mod('Damage', 'INC', num, undefined, ModFlag.Projectile, { type: 'PerStat', stat: 'ChainRemaining' }) ])],
  ['far shot', [ flag('FarShot') ]],
  ['projectiles gain damage as they travel farther, dealing up to (\\d+)% more damage with hits and ailments', (num: any) => ([ mod('Damage', 'MORE', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'DistanceRamp', ramp: [ [35,0],[70,1] ] }) ])],
  ['(\\d+)% increased mirage archer duration', (num: any) => ([ mod('MirageArcherDuration', 'INC', num), ])],
  ['([\\-\\+]\\d+) to maximum number of summoned mirage archers', (num: any) => ([ mod('MirageArcherMaxCount', 'BASE', num),	])],
  ['([\\-\\+]\\d+) to maximum number of sacred wisps', (num: any) => ([ mod('SacredWispsMaxCount', 'BASE', num),	])],
  ['projectiles deal (\\d+)% more hit damage to targets in the first ([\\d\\.]+) metres of their movement, scaling [du][op]w?n? with distance travelled to reach (\\d+)% after ([\\d\\.]+) metres', (num: any, _: any, strFirstDist: any, strLowPrct: any, strSecondDist: any) => ([
    mod('Damage', 'MORE', 100, undefined, (ModFlag.Hit | ModFlag.Projectile), { type: 'DistanceRamp', ramp: [ [ 10*tonumber(strFirstDist), num / 100], [10*tonumber(strSecondDist), tonumber(strLowPrct) / 100] ] }),
  ])],
  ['benefits from consuming ([a-zA-Z]+) charges for your skills have (\\d+)% chance to be doubled', (_: any, type: any, num: any) => ([
    mod('Multiplier:Consumed' + firstToUpper(type) + 'ChargeEffect', 'BASE', tonumber(num))
  ])],
  // Spirit Walker
  ["companions gain added attack damage equal to (\\d+)% of your main hand weapon's damage", (num: any) => ([
    mod('MinionModifier', 'LIST', { mod: flag('GainMainHandDmgFromParent') }, { type: 'SkillType', skillType: SkillType.CreatesCompanion }),
    mod('Multiplier:MainHandDamageToAllies', 'BASE', num),
  ])],
  // Disciple of Varashta
  ['(\\d+)% of your current energy shield is added to your armour for determining your physical damage reduction from armour', (num: any) => ([
    mod('EnergyShieldAppliesToPhysicalDamageTaken', 'BASE', num),
  ])],
  // Elementalist
  ['gain (\\d+)% increased area of effect for \\d+ seconds', (num: any) => ([ mod('AreaOfEffect', 'INC', num, { type: 'Condition', var: 'PendulumOfDestructionAreaOfEffect' }) ])],
  ['gain (\\d+)% increased elemental damage for \\d+ seconds', (num: any) => ([ mod('ElementalDamage', 'INC', num, { type: 'Condition', var: 'PendulumOfDestructionElementalDamage' }) ])],
  ["for each element you've been hit by damage of recently, (\\d+)% increased damage of that element", (num: any) => ([
    mod('FireDamage', 'INC', num, { type: 'Condition', var: 'HitByFireDamageRecently' }),
    mod('ColdDamage', 'INC', num, { type: 'Condition', var: 'HitByColdDamageRecently' }),
    mod('LightningDamage', 'INC', num, { type: 'Condition', var: 'HitByLightningDamageRecently' }),
  ])],
  ["for each element you've been hit by damage of recently, (\\d+)% reduced damage taken of that element", (num: any) => ([
    mod('FireDamageTaken', 'INC', -num, { type: 'Condition', var: 'HitByFireDamageRecently' }),
    mod('ColdDamageTaken', 'INC', -num, { type: 'Condition', var: 'HitByColdDamageRecently' }),
    mod('LightningDamageTaken', 'INC', -num, { type: 'Condition', var: 'HitByLightningDamageRecently' }),
  ])],
  ['gain convergence when you hit a unique enemy, no more than once every \\d+ seconds', [
    flag('Condition:CanGainConvergence'),
  ]],
  ["(\\d+)% increased area of effect while you don't have convergence", (num: any) => ([ mod('AreaOfEffect', 'INC', num, { type: 'Condition', neg: true, var: 'Convergence' }) ])],
  ['exposure you inflict applies an extra (-?\\d+)% to the affected resistance', (num: any) => ([ mod('ExtraExposure', 'BASE', -num) ])],
  ['exposure you inflict lowers the affected resistance by an additional (-?\\d+)%', (num: any) => ([ mod('ExtraExposure', 'BASE', num) ])],
  ['exposure you inflict lowers resistances by an additional (-?\\d+)%', (num: any) => ([ mod('ExtraExposure', 'BASE', num) ])],
  ['cannot take reflected elemental damage', [ mod('ElementalReflectedDamageTaken', 'MORE', -100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) ]],
  ['every \\d+ seconds:', [ ]],
  ['gain chilling conflux for \\d seconds', [
    flag('PhysicalCanChill', { type: 'Condition', var: 'ChillingConflux' }),
    flag('LightningCanChill', { type: 'Condition', var: 'ChillingConflux' }),
    flag('FireCanChill', { type: 'Condition', var: 'ChillingConflux' }),
    flag('ChaosCanChill', { type: 'Condition', var: 'ChillingConflux' }),
  ]],
  ['gain shocking conflux for \\d seconds', [
    mod('EnemyShockChance', 'BASE', 100, { type: 'Condition', var: 'ShockingConflux' }),
    flag('PhysicalCanShock', { type: 'Condition', var: 'ShockingConflux' }),
    flag('ColdCanShock', { type: 'Condition', var: 'ShockingConflux' }),
    flag('FireCanShock', { type: 'Condition', var: 'ShockingConflux' }),
    flag('ChaosCanShock', { type: 'Condition', var: 'ShockingConflux' }),
  ]],
  ['gain igniting conflux for \\d seconds', [
    mod('EnemyIgniteChance', 'BASE', 100, { type: 'Condition', var: 'IgnitingConflux' }),
    flag('PhysicalCanIgnite', { type: 'Condition', var: 'IgnitingConflux' }),
    flag('LightningCanIgnite', { type: 'Condition', var: 'IgnitingConflux' }),
    flag('ColdCanIgnite', { type: 'Condition', var: 'IgnitingConflux' }),
    flag('ChaosCanIgnite', { type: 'Condition', var: 'IgnitingConflux' }),
  ]],
  ['gain chilling, shocking and igniting conflux for \\d seconds', [ ]],
  ['you have igniting, chilling and shocking conflux while affected by glorious madness', [
    flag('PhysicalCanChill', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('LightningCanChill', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('FireCanChill', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('ChaosCanChill', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    mod('EnemyIgniteChance', 'BASE', 100, { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('PhysicalCanIgnite', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('LightningCanIgnite', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('ColdCanIgnite', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('ChaosCanIgnite', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    mod('EnemyShockChance', 'BASE', 100, { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('PhysicalCanShock', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('ColdCanShock', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('FireCanShock', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
    flag('ChaosCanShock', { type: 'Condition', var: 'AffectedByGloriousMadness' }),
  ]],
  ['immun[ei]t?y? to elemental ailments while affected by glorious madness', [ flag('ElementalAilmentImmune', { type: 'Condition', var: 'AffectedByGloriousMadness' }), ]],
  ['immun[ei]t?y? to elemental ailments while focus?sed', [ flag('ElementalAilmentImmune', { type: 'Condition', var: 'Focused' }), ]],
  ['summoned golems are immune to elemental damage', [
    mod('MinionModifier', 'LIST', { mod: flag('Elemancer') }, { type: 'SkillType', skillType: SkillType.Golem }),
    mod('MinionModifier', 'LIST', { mod: mod('ElementalDamageTaken', 'MORE', -100) }, { type: 'SkillType', skillType: SkillType.Golem }),
  ]],
  ['(\\d+)% increased golem damage per summoned golem', (num: any) => ([ mod('MinionModifier', 'LIST', { mod: mod('Damage', 'INC', num) }, { type: 'SkillType', skillType: SkillType.Golem }, { type: 'PerStat', stat: 'ActiveGolemLimit' }) ])],
  ['shocks from your hits always increase damage taken by at least (\\d+)%', (num: any) => ([ mod('ShockMinimum', 'BASE', num) ])],
  ['chills from your hits always reduce action speed by at least (\\d+)%', (num: any) => ([ mod('ChillBase', 'BASE', num) ])],
  ['(\\d+)% more damage with ignites you inflict with hits for which the highest damage type is fire', (num: any) => ([
    mod('Damage', 'MORE', num, undefined, 0n, KeywordFlag.Ignite, { type: 'Condition', var: 'FireIsHighestDamageType' }) ,
    flag('ChecksHighestDamage'),
  ])],
  ['(\\d+)% more effect of cold ailments you inflict with hits for which the highest damage type is cold', (num: any) => ([
    mod('EnemyChillMagnitude', 'MORE', num, { type: 'Condition', var: 'ColdIsHighestDamageType' }),
    flag('ChecksHighestDamage'),
  ])],
  ['(\\d+)% more effect of lightning ailments you inflict with hits if the highest damage type is lightning', (num: any) => ([
    mod('EnemyShockMagnitude', 'MORE', num, { type: 'Condition', var: 'LightningIsHighestDamageType' }),
    flag('ChecksHighestDamage'),
  ])],
  ['your chills can reduce action speed by up to a maximum of (\\d+)%', (num: any) => ([ mod('ChillMax', 'OVERRIDE', num) ])],
  ['your hits always ignite', [ mod('EnemyIgniteChance', 'BASE', 100) ]],
  ['hits always ignite', [ mod('EnemyIgniteChance', 'BASE', 100) ]],
  ['your hits always shock', [ mod('EnemyShockChance', 'BASE', 100) ]],
  ['hits always shock', [ mod('EnemyShockChance', 'BASE', 100) ]],
  ['always freeze, shock and ignite', [
    mod('EnemyFreezeChance', 'BASE', 100),
    mod('EnemyShockChance', 'BASE', 100) ,
    mod('EnemyIgniteChance', 'BASE', 100),
  ]],
  // Can..ailment applies to all damageTypes vs PhysicalCan..ailment, FireCan..ailment etc
  ['all damage ?w?i?t?h? ?h?i?t?s? can ([a-zA-Z]+)', (_: any, ailment: any) => ([
    flag('Can' + firstToUpper(ailment)),
  ])],
  ['all damage from hits contributes to shock chance', [
    flag('PhysicalCanShock'),
    flag('FireCanShock'),
    flag('ColdCanShock'),
    flag('ChaosCanShock'),
  ]],
  // Three Dragons
  ['fire damage from hits contributes to shock chance instead of flammability and ignite magnitudes', [
    flag('FireCanShock'),
    flag('FireCannotIgnite'),
  ]],
  ['cold damage from hits contributes to flammability and ignite magnitudes instead of chill magnitude or freeze buildup', [
    flag('ColdCanIgnite'),
    flag('ColdCannotChill'),
    flag('ColdCannotFreeze'),
  ]],
  ['lightning damage from hits contributes to freeze buildup instead of shock chance', [
    flag('LightningCanFreeze'),
    flag('LightningCannotShock'),
  ]],
  ['all damage from hits contributes to ([a-zA-Z]+) magnitude', (_: any, ailment: any) => ([
    flag('Can' + firstToUpper(ailment)),
  ])],
  ['all damage from hits with this weapon contributes to ([a-zA-Z]+) magnitude', (_: any, ailment: any) => ([
    flag('Can' + firstToUpper(ailment), { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['all damage from hits against ([a-zA-Z]+) targets contributes to ([a-zA-Z]+) magnitude', (_: any, ailment: any, ailment2: any) => ([
    flag('Can' + firstToUpper(ailment2), { type: 'ActorCondition', actor: 'enemy', var: firstToUpper(ailment) }),
  ])],
  ['other aegis skills are disabled', [
    flag('DisableSkill', { type: 'SkillType', skillType: SkillType.Aegis }),
    flag('EnableSkill', { type: 'SkillName', skillId: 'Primal Aegis' }),
  ]],
  ['primal aegis can take (\\d+) elemental damage per allocated notable passive skill', (num: any) => ([ mod('ElementalAegisValue', 'MAX', num, 0n, 0n, { type: 'Multiplier', var: 'AllocatedNotable' }, { type: 'GlobalEffect', effectType: 'Buff', unscalable: true }) ])],
  // Gladiator
  ['chance to block spell damage is equal to chance to block attack damage', [ flag('SpellBlockChanceIsBlockChance') ]],
  ['maximum chance to block spell damage is equal to maximum chance to block attack damage', [ flag('SpellBlockChanceMaxIsBlockChanceMax') ]],
  ["attack damage is lucky if you[' ]h?a?ve blocked in the past (\\d+) seconds", [
    mod('LuckyHitsChance', 'BASE', 100, undefined, ModFlag.Attack, { type: 'Condition', var: 'BlockedRecently' })
  ]],
  ["attack damage while dual wielding is lucky if you[' ]h?a?ve blocked in the past (\\d+) seconds", [
    mod('LuckyHitsChance', 'BASE', 100, undefined, ModFlag.Attack, { type: 'Condition', var: 'BlockedRecently' }, { type: 'Condition', var: 'DualWielding' })
  ]],
  ["hits ignore enemy monster physical damage reduction if you[' ]h?a?ve blocked in the past (\\d+) seconds", [
    flag('IgnoreEnemyPhysicalDamageReduction', { type: 'Condition', var: 'BlockedRecently' })
  ]],
  ['(\\d+)% more attack and movement speed per challenger charge', (num: any) => ([
    mod('Speed', 'MORE', num, undefined, ModFlag.Attack, 0n, { type: 'Multiplier', var: 'ChallengerCharge' }),
    mod('MovementSpeed', 'MORE', num, { type: 'Multiplier', var: 'ChallengerCharge' }),
  ])],
  ["gain (\\d+)% chance to block from equipped shield instead of the shield's value", (num: any) => ([
    mod('ReplaceShieldBlock', 'OVERRIDE', num, { type: 'Condition', var: 'UsingShield' } )
  ])],
  ["gain (\\d+)% base chance to block from equipped shield instead of the shield's value", (num: any) => ([
    mod('ReplaceShieldBlock', 'OVERRIDE', num, { type: 'Condition', var: 'UsingShield' } )
  ])],
  ["deal (\\d+)% more damage with hits and ailments to rare and unique enemies for each second they've ever been in your presence, up to a maximum of (\\d+)%", (num: any, _: any, limit: any) => ([
    mod('Damage', 'MORE', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'Multiplier', var: 'EnemyPresenceSeconds', actor: 'enemy', limit: tonumber(limit) }, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' }),
  ])],
  ["deal (\\d+)% more damage with hits and ailments to rare and unique enemies for every (\\d+) seconds they've ever been in your presence, up to a maximum of (\\d+)%", (num: any, _: any, div: any, limit: any) => ([
    mod('Damage', 'MORE', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'Multiplier', var: 'EnemyPresenceSeconds', actor: 'enemy', limit: tonumber(limit), div: div }, { type: 'ActorCondition', actor: 'enemy', var: 'RareOrUnique' }),
  ])],
  ['(\\d+)% more damage with hits and ailments against enemies that are on low life while you are wielding an axe', (num: any) => ([
    mod('Damage', 'MORE', num, undefined, 0n, (KeywordFlag.Hit | KeywordFlag.Ailment), { type: 'ActorCondition', actor: 'enemy', var: 'LowLife' }, { type: 'Condition', var: 'UsingAxe' }),
  ])],
  ['retaliation skills have (\\d+)% increased speed', (num: any) => ([
    mod('Speed', 'INC', num, { type: 'SkillType', skillType: SkillType.Retaliation }),
    mod('WarcrySpeed', 'INC', num, undefined, 0n, KeywordFlag.Warcry, { type: 'SkillType', skillType: SkillType.Retaliation }),
  ])],
  // Guardian
  ['grants armour equal to (\\d+)% of your reserved life to you and nearby allies', (num: any) => ([ mod('GrantReservedLifeAsAura', 'LIST', { mod: mod('Armour', 'BASE', num / 100) }) ])],
  ['grants armour equal to (\\d+)% of your reserved mana to you and nearby allies', (num: any) => ([ mod('GrantReservedManaAsAura', 'LIST', { mod: mod('Armour', 'BASE', num / 100) }) ])],
  ['grants maximum energy shield equal to (\\d+)% of your reserved mana to you and nearby allies', (num: any) => ([ mod('GrantReservedManaAsAura', 'LIST', { mod: mod('EnergyShield', 'BASE', num / 100) }) ])],
  ['warcries cost no mana', [ mod('ManaCost', 'MORE', -100, undefined, 0n, KeywordFlag.Warcry) ]],
  ['\\+(\\d+)% chance to block attack damage for \\d seconds? every \\d seconds', (num: any) => ([ mod('BlockChance', 'BASE', num, { type: 'Condition', var: 'BastionOfHopeActive' }) ])],
  ["if you've blocked in the past \\d+ seconds, you and nearby allies cannot be stunned", [ mod('ExtraAura', 'LIST', { mod: flag('StunImmune')}, { type: 'Condition', var: 'BlockedRecently' }, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) ]],
  ["if you've attacked recently, you and nearby allies have \\+(\\d+)% chance to block attack damage", (num: any) => ([ mod('ExtraAura', 'LIST', { mod: mod('BlockChance', 'BASE', num) }, { type: 'Condition', var: 'AttackedRecently' }) ])],
  ["if you've cast a spell recently, you and nearby allies have \\+(\\d+)% chance to block spell damage", (num: any) => ([ mod('ExtraAura', 'LIST', { mod: mod('SpellBlockChance', 'BASE', num) }, { type: 'Condition', var: 'CastSpellRecently' }) ])],
  ['while there is at least one nearby ally, you and nearby allies deal (\\d+)% more damage', (num: any) => ([ mod('ExtraAura', 'LIST', { mod: mod('Damage', 'MORE', num) }, { type: 'MultiplierThreshold', var: 'NearbyAlly', threshold: 1 }) ])],
  ['while there are at least five nearby allies, you and nearby allies have onslaught', [ mod('ExtraAura', 'LIST', { mod: flag('Onslaught') }, { type: 'MultiplierThreshold', var: 'NearbyAlly', threshold: 5 }) ]],
  ['linked targets and allies in your link beams have \\+(\\d+)% to all maximum elemental resistances', (num: any) => ([
    mod('ExtraAura', 'LIST', { onlyAllies: true, mod: mod('ElementalResistMax', 'BASE', num, { type: 'Condition', var: 'AffectedByLink', neg: true }) }, { type: 'MultiplierThreshold', var: 'LinkedTargets', threshold: 1 }),
    mod('ExtraLinkEffect', 'LIST', { mod: mod('ElementalResistMax', 'BASE', num, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) }),
  ])],
  ['enemies in your link beams cannot apply elemental ailments', [ flag('ElementalAilmentImmune', { type: 'ActorCondition', actor: 'enemy', var: 'BetweenYouAndLinkedTarget' }), ]],
  ["(\\d+)% of damage from hits is taken from your sentinel of radiance's life before you", (num: any) => ([ mod('takenFromRadianceSentinelBeforeYou', 'BASE', num) ])],
  // Hierophant
  ['you and your totems regenerate ([\\d\\.]+)% of life per second for each summoned totem', (num: any) => ([
    mod('LifeRegenPercent', 'BASE', num, { type: 'PerStat', stat: 'TotemsSummoned' }),
    mod('LifeRegenPercent', 'BASE', num, { type: 'PerStat', stat: 'TotemsSummoned' }, 0n, KeywordFlag.Totem),
  ])],
  ['enemies take (\\d+)% increased damage for each of your brands attached to them', (num: any) => ([ mod('EnemyModifier', 'LIST', { mod: mod('DamageTaken', 'INC', num, { type: 'Multiplier', var: 'BrandsAttached' }) }) ])],
  ['non-damaging ailments have (\\d+)% reduced effect on you while you have arcane surge', (num: any) => {
    const mods: any[] = [];
    for (const ailment of data.nonDamagingAilmentTypeList) {
      mods.push(mod('Self' + ailment + 'Effect', 'INC', -num, { type: 'Condition', var: 'AffectedByArcaneSurge' }));
    }
    return mods;
  }],
  ['immun[ei]t?y? to elemental ailments while you have arcane surge', [ flag('ElementalAilmentImmune', { type: 'Condition', var: 'AffectedByArcaneSurge' }), ]],
  ['brands have (\\d+)% more activation frequency if (\\d+)% of attached duration expired', (num: any) => ([ mod('BrandActivationFrequency', 'MORE', num, { type: 'Condition', var: 'BrandLastQuarter' }) ])],
  ['arcane surge grants (\\d+)% more spell damage to you', (num: any) => ([ mod('ArcaneSurgeDamage', 'MAX', num) ])],
  // Inquisitor
  ['critical hits ignore enemy monster elemental resistances', [ flag('IgnoreElementalResistances', { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['non-critical hits penetrate (\\d+)% of enemy elemental resistances', (num: any) => ([ mod('ElementalPenetration', 'BASE', num, { type: 'Condition', var: 'CriticalStrike', neg: true }) ])],
  ['consecrated ground you create applies (\\d+)% increased damage taken to enemies', (num: any) => ([ mod('EnemyModifier', 'LIST', { mod: mod('DamageTakenConsecratedGround', 'INC', num, { type: 'Condition', var: 'OnConsecratedGround' }) }) ])],
  ['you have consecrated ground around you while stationary', [ flag('Condition:OnConsecratedGround', { type: 'Condition', var: 'Stationary' }) ]],
  ['consecrated ground you create grants immun[ei]t?y? to elemental ailments to you and allies', [ mod('ExtraAura', 'LIST', { mod: flag('ElementalAilmentImmune', { type: 'Condition', var: 'OnConsecratedGround' }) }), ]],
  ['gain fanaticism for 4 seconds on reaching maximum fanatic charges', [
    flag('Condition:CanGainFanaticism'),
  ]],
  ['(\\d+)% increased critical hit chance per point of strength or intelligence, whichever is lower', (num: any) => ([
    mod('CritChance', 'INC', num, { type: 'PerStat', stat: 'Str' }, { type: 'Condition', var: 'IntHigherThanStr' }),
    mod('CritChance', 'INC', num, { type: 'PerStat', stat: 'Int' }, { type: 'Condition', neg: true, var: 'IntHigherThanStr' })
  ])],
  ['consecrated ground you create causes life regeneration to also recover energy shield for you and allies', [ mod('ExtraAura', 'LIST', { mod: flag('LifeRegenerationRecoversEnergyShield', { type: 'Condition', var: 'OnConsecratedGround' }) }), ]],
  ["(\\d+)% more attack damage for each non-instant spell you've cast in the past 8 seconds, up to a maximum of (\\d+)%", (num: any, _: any, max: any) => ([
    mod('Damage', 'MORE', num, undefined, ModFlag.Attack, { type: 'Multiplier', var: 'CastLast8Seconds', limit: max, limitTotal: true }),
  ])],
  // Juggernaut
  ['armour received from body armour is doubled', [ flag('Unbreakable') ]],
  ['armour from equipped body armour is doubled', [ flag('Unbreakable') ]],
  ['action speed cannot be modified to below base value', [ mod('MinimumActionSpeed', 'MAX', 100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) ]],
  ['movement speed cannot be modified to below base value', [ flag('MovementSpeedCannotBeBelowBase') ]],
  ['you cannot be slowed to below base speed', [ mod('MinimumActionSpeed', 'MAX', 100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) ]],
  ['cannot be slowed to below base speed', [ mod('MinimumActionSpeed', 'MAX', 100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) ]],
  ['gain accuracy rating equal to your strength', [ mod('Accuracy', 'BASE', 1, { type: 'PerStat', stat: 'Str' }) ]],
  ['gain accuracy rating equal to twice your strength', [ mod('Accuracy', 'BASE', 2, { type: 'PerStat', stat: 'Str' }) ]],
  // Lich
  ['your life cannot change while you have energy shield', [ flag('EternalLife') ]],
  ['while you are not on low mana, you and allies in your presence have unholy might', [ mod('ExtraAura', 'LIST', { mod: flag('Condition:UnholyMight')}, { type: 'Condition', var: 'LowMana', neg: true }) ]],
  ['(\\d+)% increased magnitude of unholy might buffs you grant per (\\d+) maximum mana', (num: any, _: any, num2: any) => ([ mod('ExtraAura', 'LIST', { mod: mod('Multiplier:UnholyMightMagnitude', 'BASE', num, { type: 'PerStat', stat: 'Mana', div: tonumber(num2), actor: 'parent'}), 1: { type: 'GlobalEffect', effectName: 'BlackenedHeart', effectType: 'Aura', unscalable: true}}) ])], // the Lua closes the bracket late: this tag lands in the value as [1], not on the modifier
  ['non-channelling spells cost an additional (\\d+)% of maximum energy shield', (num: any) => ([ mod('ESCostBase', 'BASE', 1, undefined, 0n, KeywordFlag.Spell, { type: 'PercentStat', percent: num, stat: 'EnergyShield', floor: true }, { type: 'SkillType', skillType: SkillType.Channel, neg: true } )])],
  ['non-channelling spells consume a power charge if able to deal (\\d+)% more damage', (num: any) => ([ mod('Damage', 'MORE', num, undefined, 0n,KeywordFlag.Spell, { type: 'SkillType', skillType: SkillType.Channel, neg: true }, { type: 'MultiplierThreshold', var: 'RemovablePowerCharge', threshold: 1 })])],
  ['spells consume a power charge if able to deal (\\d+)% more damage', (num: any) => ([ mod('Damage', 'MORE', num, undefined, 0n, KeywordFlag.Spell, { type: 'MultiplierThreshold', var: 'RemovablePowerCharge', threshold: 1 })])],
  ['no inherent mana regeneration', [ flag('Condition:NoInherentManaRegen') ]],
  ['\\+1 ring slot', [ flag('AdditionalRingSlot') ]],
  ["you can equip up to 2 prospero's coins", [ flag('EnableProsperosCoins') ]],
  ['regenerate (\\D+) equal to (\\d+)% of maximum (\\D+) per second', (_: any, resource1: any, num: any, resource2: any) => ([ mod( combineToUpper(resource1) + 'Regen', 'BASE', 1, { type: 'PercentStat', stat: combineToUpper(resource2), percent: num } )])],
  ['can socket a non-unique basic jewel into the phylactery', [ ]],
  ['spells for which this sacrifice was fully made deal (\\d+)% more damage', (num: any) => ([
    flag('EldritchEmpowerment'),
    mod('Damage', 'MORE', num, undefined, ModFlag.Spell, { type: 'Condition', var: 'EldritchEmpowermentSacrifice'}),
  ])],
  ['skeletal minions you would create instead grant you umbral souls for each minion you would have created', [
    flag('UmbralWell'),
  ]],
  ['your offerings affect you instead of your minions', [
    mod('ExtraSkillMod', 'LIST', { mod: mod('SkillData', 'LIST', { key: 'buffNotPlayer', value: false } )}, { type: 'SkillName', skillNameList: [ 'Bone Offering', 'Pain Offering', 'Soul Offering' ] }),
    mod('ExtraSkillMod', 'LIST', { mod: mod('SkillData', 'LIST', { key: 'buffMinions', value: false } )}, { type: 'SkillName', skillNameList: [ 'Bone Offering', 'Pain Offering', 'Soul Offering' ] }),
  ]],
  ['offerings created by culling enemies have (\\d+)% increased effect per power of culled enemy', (num: any) => ([
    flag('UnwillingOffering'),
    mod('ExtraSkillMod', 'LIST', { mod: mod('BuffEffect', 'INC', num, { type: 'Multiplier', var: 'UnwillingOfferingPower', limit: 20 }) }, { type: 'SkillName', skillNameList: [ 'Bone Offering', 'Pain Offering', 'Soul Offering' ] }),
  ])],
  // Mercenary
  // +2 Weapon Set Passive Skill Points
  ['\\+(\\d) weapon set passive skill points', (num: any) => ([ mod('WeaponSetPassivePoints', 'BASE', num) ])],
  ['(\\d+) passive skill points become weapon set skill points', (num: any) => ([ mod('PassivePointsToWeaponSetPoints', 'BASE', num) ])],
  ['gain an additional weapon set', [ flag('AdditionalWeaponSet') ]],
  // Necromancer
  ['your offering skills also affect you', [ mod('ExtraSkillMod', 'LIST', { mod: mod('SkillData', 'LIST', { key: 'buffNotPlayer', value: false }) }, { type: 'SkillName', skillNameList: [ 'Bone Offering', 'Flesh Offering', 'Spirit Offering', 'Blood Offering' ] }) ]],
  ['your offerings have (\\d+)% reduced effect on you', (num: any) => ([ mod('ExtraSkillMod', 'LIST', { mod: mod('BuffEffectOnPlayer', 'INC', -num) }, { type: 'SkillName', skillNameList: [ 'Bone Offering', 'Flesh Offering', 'Spirit Offering', 'Blood Offering' ] }) ])],
  ['your offerings have (\\d+)% increased effect on you', (num: any) => ([ mod('ExtraSkillMod', 'LIST', { mod: mod('BuffEffectOnPlayer', 'INC', num) }, { type: 'SkillName', skillNameList: [ 'Bone Offering', 'Flesh Offering', 'Spirit Offering', 'Blood Offering' ] }) ])],
  ["if you've consumed a corpse recently, you and your minions have (\\d+)% increased area of effect", (num: any) => ([ mod('AreaOfEffect', 'INC', num, { type: 'Condition', var: 'ConsumedCorpseRecently' }), mod('MinionModifier', 'LIST', { mod: mod('AreaOfEffect', 'INC', num) }, { type: 'Condition', var: 'ConsumedCorpseRecently' }) ])],
  ['with at least one nearby corpse, you and nearby allies deal (\\d+)% more damage', (num: any) => ([ mod('ExtraAura', 'LIST', { mod: mod('Damage', 'MORE', num) }, { type: 'MultiplierThreshold', var: 'NearbyCorpse', threshold: 1 }) ])],
  ['with at least one nearby corpse, nearby enemies deal (\\d+)% reduced damage', (num: any) => ([ mod('EnemyModifier', 'LIST', { mod: mod('Damage', 'INC', -num) }, { type: 'MultiplierThreshold', var: 'NearbyCorpse', threshold: 1 }) ])],
  ['for each nearby corpse, you and nearby allies regenerate ([\\d\\.]+)% of energy shield per second, up to ([\\d\\.]+)% per second', (num: any, _: any, limit: any) => ([ mod('ExtraAura', 'LIST', { mod: mod('EnergyShieldRegenPercent', 'BASE', num) }, { type: 'Multiplier', var: 'NearbyCorpse', limit: tonumber(limit), limitTotal: true }) ])],
  ['for each nearby corpse, you and nearby allies regenerate (\\d+) mana per second, up to (\\d+) per second', (num: any, _: any, limit: any) => ([ mod('ExtraAura', 'LIST', { mod: mod('ManaRegen', 'BASE', num) }, { type: 'Multiplier', var: 'NearbyCorpse', limit: tonumber(limit), limitTotal: true }) ])],
  ['(\\d+)% increased attack and cast speed for each corpse consumed recently, up to a maximum of (\\d+)%', (num: any, _: any, limit: any) => ([ mod('Speed', 'INC', num, { type: 'Multiplier', var: 'CorpseConsumedRecently', limit: tonumber(limit / num) }) ])],
  ['enemies near corpses you spawned recently are chilled and shocked', () => ([
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Chilled') }, { type: 'Condition', var: 'SpawnedCorpseRecently' }),
    mod('EnemyModifier', 'LIST', { mod: flag('Condition:Shocked') }, { type: 'Condition', var: 'SpawnedCorpseRecently' }),
    mod('ChillBase', 'BASE', data.nonDamagingAilment['Chill'].default, { type: 'Condition', var: 'SpawnedCorpseRecently' }),
    mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default, { type: 'Condition', var: 'SpawnedCorpseRecently' }),
  ])],
  ['regenerate (\\d+)% of energy shield over 2 seconds when you consume a corpse', (num: any) => ([ mod('EnergyShieldRegenPercent', 'BASE', num / 2, { type: 'Condition', var: 'ConsumedCorpseInPast2Sec' }) ])],
  ['regenerate (\\d+)% of mana over 2 seconds when you consume a corpse', (num: any) => ([ mod('ManaRegen', 'BASE', 1, { type: 'PercentStat', stat: 'Mana', percent: num / 2 }, { type: 'Condition', var: 'ConsumedCorpseInPast2Sec' }) ])],
  ['corpses you spawn have (\\d+)% increased maximum life', (num: any) => ([ mod('CorpseLife', 'INC', num) ])],
  ['corpses you spawn have (\\d+)% reduced maximum life', (num: any) => ([ mod('CorpseLife', 'INC', -num) ])],
  ['minions gain added physical damage equal to (\\d+)% of maximum energy shield on your equipped helmet', (num: any) => ([
    mod('MinionModifier', 'LIST', { mod: mod('PhysicalMin', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShieldOnHelmet', actor: 'parent', percent: num }) }),
    mod('MinionModifier', 'LIST', { mod: mod('PhysicalMax', 'BASE', 1, { type: 'PercentStat', stat: 'EnergyShieldOnHelmet', actor: 'parent', percent: num }) }),

  ])],
  // Occultist
  ['when you kill an enemy, for each curse on that enemy, gain (\\d+)% of non-chaos damage as extra chaos damage for 4 seconds', (num: any) => ([
    mod('NonChaosDamageGainAsChaos', 'BASE', num, { type: 'Condition', var: 'KilledRecently' }, { type: 'Multiplier', var: 'CurseOnEnemy' }),
  ])],
  ['cannot be stunned while you have energy shield', [ flag('StunImmune', { type: 'Condition', var: 'HaveEnergyShield' }) ]],
  ['every second, inflict withered on nearby enemies for (\\d+) seconds', [ flag('Condition:CanWither') ]],
  ['unwithered enemies are withered for 8 seconds when they enter your presence', [ flag('Condition:CanWither') ]],
  ['nearby hindered enemies deal (\\d+)% reduced damage over time', (num: any) => ([ mod('EnemyModifier', 'LIST', { mod: mod('DamageOverTime', 'INC', -num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Hindered' }) ])],
  ['nearby chilled enemies deal (\\d+)% reduced damage with hits', (num: any) => ([ mod('EnemyModifier', 'LIST', { mod: mod('Damage', 'INC', -num) }, { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' }) ])],
  // Pathfinder
  ['always poison on hit while using a flask', [ mod('PoisonChance', 'BASE', 100, { type: 'Condition', var: 'UsingFlask' }) ]],
  ['poisons you inflict during any flask effect have (\\d+)% chance to deal (\\d+)% more damage', (num: any, _: any, more: any) => ([ mod('Damage', 'MORE', tonumber(more) * num / 100, undefined, 0n, KeywordFlag.Poison, { type: 'Condition', var: 'UsingFlask' }) ])],
  ['immun[ei]t?y? to elemental ailments during any flask effect', [ flag('ElementalAilmentImmune', { type: 'Condition', var: 'UsingFlask' }), ]],
  ['grant bonuses to non-channelling skills you use by consuming (\\d+) charges from a flask of each of the following types, if possible:', [ ]],
  ['if diamond flask charges are consumed, (\\d+)% increased critical hit chance', (num: any) => ([
    mod('CritChance', 'INC', num, { type: 'SkillType', skillType: SkillType.Triggered, neg: true }, { type: 'SkillType', skillType: SkillType.Channel, neg: true }, { type: 'Condition', var: 'UsingDiamondFlask' })
  ])],
  ['if bismuth flask charges are consumed, penetrate (\\d+)% elemental resistances', (num: any) => ([
    mod('ElementalPenetration', 'BASE', num, { type: 'SkillType', skillType: SkillType.Triggered, neg: true }, { type: 'SkillType', skillType: SkillType.Channel, neg: true }, { type: 'Condition', var: 'UsingBismuthFlask' })
  ])],
  ['if amethyst flask charges are consumed, (\\d+)% of physical damage as extra chaos damage', (num: any) => ([
    mod('PhysicalDamageGainAsChaos', 'BASE', num, { type: 'SkillType', skillType: SkillType.Triggered, neg: true }, { type: 'SkillType', skillType: SkillType.Channel, neg: true }, { type: 'Condition', var: 'UsingAmethystFlask' })
  ])],
  ['double the number of your poisons that targets can be affected by at the same time', (num: any) => ([ flag('PoisonCanStack'), mod('PoisonStacks', 'MORE', 100) ])],
  ['your speed is unaffected by slows', [ flag('UnaffectedBySlows') ]],
  ['(\\d+)% of evasion rating also grants elemental damage reduction', (num: any) => ([
    mod('EvasionAppliesToFireDamageTaken', 'BASE', num),
    mod('EvasionAppliesToColdDamageTaken', 'BASE', num),
    mod('EvasionAppliesToLightningDamageTaken', 'BASE', num),
  ])],
  ['(\\d+)% of evasion rating also grants chaos damage reduction', (num: any) => ([ mod('EvasionAppliesToChaosDamageTaken', 'BASE', num) ])],
  ['cannot be heavy stunned while sprinting', [ flag('StunImmune', { type: 'Condition', var: 'Sprinting' }) ]],
  ['attribute passive skills can instead grant (\\d+)% increased damage', []],
  ['attribute passive skills can instead grant (\\d+)% increased defences', []],
  ['attribute passive skills can instead grant (\\d+)% increased cost efficiency', []],
  // Raider
  ['nearby enemies have (\\d+)% less accuracy rating while you have phasing', (num: any) => ([ mod('EnemyModifier', 'LIST', { mod: mod('Accuracy', 'MORE', -num) }, { type: 'Condition', var: 'Phasing' }) ])],
  ['immun[ei]t?y? to elemental ailments while phasing', [ flag('ElementalAilmentImmune', { type: 'Condition', var: 'Phasing' }), ]],
  ['nearby enemies have fire, cold and lightning exposure while you have phasing, applying -(\\d+)% to those resistances', (num: any) => ([
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', num) }, { type: 'Condition', var: 'Phasing' }),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', num) }, { type: 'Condition', var: 'Phasing' }),
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', num) }, { type: 'Condition', var: 'Phasing' }),
  ])],
  ['nearby enemies have fire, cold and lightning exposure while you have phasing', [
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', 30) }, { type: 'Condition', var: 'Phasing' }),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', 30) }, { type: 'Condition', var: 'Phasing' }),
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', 30) }, { type: 'Condition', var: 'Phasing' }),
  ]],
  // Saboteur
  ['hits have (\\d+)% chance to deal (\\d+)% more area damage', (num: any, _: any, more: any) => ([
    mod('Damage', 'MORE', (num*more/100), undefined, (ModFlag.Area | ModFlag.Hit))
  ])],
  ['immun[ei]t?y? to ignite and shock', [
    flag('IgniteImmune'),
    flag('ShockImmune'),
  ]],
  ['you gain (\\d+)% increased damage for each trap', (num: any) => ([ mod('Damage', 'INC', num, { type: 'PerStat', stat: 'ActiveTrapLimit' }) ])],
  ['you gain (\\d+)% increased area of effect for each mine', (num: any) => ([ mod('AreaOfEffect', 'INC', num, { type: 'PerStat', stat: 'ActiveMineLimit' }) ])],
  // Slayer
  ['cannot be stunned while leeching', [ flag('StunImmune', { type: 'Condition', var: 'Leeching' }), ]],
  ['you are immune to bleeding while leeching', [ flag('BleedImmune', { type: 'Condition', var: 'Leeching' }), ]],
  ['life leech effects are not removed at full life', [ flag('CanLeechLifeOnFullLife') ]],
  ['life leech effects are not removed when unreserved life is filled', [ flag('CanLeechLifeOnFullLife') ]],
  ['energy shield leech effects from attacks are not removed at full energy shield', [ flag('CanLeechEnergyShieldOnFullEnergyShield') ]],
  ['cannot take reflected physical damage', [ mod('PhysicalReflectedDamageTaken', 'MORE', -100, { type: 'GlobalEffect', effectType: 'Global', unscalable: true }) ]],
  ['gain (\\d+)% increased movement speed for 20 seconds when you kill an enemy', (num: any) => ([ mod('MovementSpeed', 'INC', num, { type: 'Condition', var: 'KilledRecently' }) ])],
  ['gain (\\d+)% increased attack speed for 20 seconds when you kill a rare or unique enemy', (num: any) => ([ mod('Speed', 'INC', num, undefined, ModFlag.Attack, 0n, { type: 'Condition', var: 'KilledUniqueEnemy' }) ])],
  ['kill enemies that have (\\d+)% or lower life when hit by your skills', (num: any) => ([ mod('CullPercent', 'MAX', num) ])],
  ['you are unaffected by bleeding while leeching', [ mod('SelfBleedEffect', 'MORE', -100, { type: 'Condition', var: 'Leeching' }) ]],
  // Tactician
  ["allies in your presence gain added attack damage equal to (\\d+)% of your main hand weapon's damage", (num: any) => ([
    mod('ExtraAura', 'LIST', { onlyAllies: true, mod: flag('GainMainHandDmgFromParent') }),
    mod('Multiplier:MainHandDamageToAllies', 'BASE', num),
  ])],
  ['projectile damage builds pin', [ flag('CanPin', undefined, ModFlag.Projectile) ]],
  ['totems you place grant embankment auras', [ flag('Condition:StrategicEmbankments') ]],
  // Witchhunter
  ['grants skill: sorcery ward', [
    flag('Condition:SorceryWard'),
    mod('ExtraSkill', 'LIST', { skillId: 'SorceryWardPlayer', level: 1 }),
  ]],
  ["sorcery ward's barrier can also take physical and chaos damage from hits", [ flag('Condition:CeremonialAblution') ]],
  // Warrior - Smith of Kitava
  ['body armour grants armour also applies to ([a-zA-Z]+) damage taken from hits', (_: any, dmgType: any) => ([
    mod('ArmourAppliesTo' + firstToUpper(dmgType) + 'DamageTaken', 'BASE', 100, { type: 'ItemCondition', itemSlot: 'Body Armour', rarityCond: 'NORMAL' })
  ])],
  ['body armour grants \\+(\\d+)% of armour also applies to ([a-zA-Z]+) damage', (num: any, _: any, dmgType: any) => ([
    mod('ArmourAppliesTo' + firstToUpper(dmgType) + 'DamageTaken', 'BASE', num, { type: 'ItemCondition', itemSlot: 'Body Armour', rarityCond: 'NORMAL' })
  ])],
  ['body armour grants hits against you have (\\d+)% reduced critical damage bonus', (num: any) => ([
    mod('ReduceCritExtraDamage', 'BASE', num, { type: 'ItemCondition', itemSlot: 'Body Armour', rarityCond: 'NORMAL' })
  ])],
  ['body armour grants unaffected by ignite', [ mod('SelfIgniteEffect', 'MORE', -100, { type: 'ItemCondition', itemSlot: 'Body Armour', rarityCond: 'NORMAL'}) ]],
  ['body armour grants unaffected by damaging ailments', [
    mod('SelfBleedEffect', 'MORE', -100, { type: 'ItemCondition', itemSlot: 'Body Armour', rarityCond: 'NORMAL'}),
    mod('SelfIgniteEffect', 'MORE', -100, { type: 'ItemCondition', itemSlot: 'Body Armour', rarityCond: 'NORMAL'}),
    mod('SelfPoisonEffect', 'MORE', -100, { type: 'ItemCondition', itemSlot: 'Body Armour', rarityCond: 'NORMAL'}),
  ]],
  // Silks of Veneration // limit is 150% because of overflowed ES
  ['current energy shield also grants elemental damage reduction', [
    mod('EnergyShieldAppliesToColdDamageTaken', 'BASE', 1, { type: 'Multiplier', var: 'CurrentEnergyShield', limit: 150 }, { type: 'Condition', var: 'UseCurrentEnergyShield'}),
    mod('EnergyShieldAppliesToFireDamageTaken', 'BASE', 1, { type: 'Multiplier', var: 'CurrentEnergyShield', limit: 150 }, { type: 'Condition', var: 'UseCurrentEnergyShield'}),
    mod('EnergyShieldAppliesToLightningDamageTaken', 'BASE', 1, { type: 'Multiplier', var: 'CurrentEnergyShield', limit: 150 }, { type: 'Condition', var: 'UseCurrentEnergyShield'}),
  ]],
  // Mutable Star // assumed 150% limit because overflow, could not verify in wiki
  ['defend against hits as though you had (\\d+)% more armour per (\\d+)% current energy shield', (armour: any, _: any, perCurrentES: any) => ([
    mod('ArmourDefense', 'MAX', armour, { type: 'Multiplier', var: 'CurrentEnergyShield', div: perCurrentES, limit: 150 }, { type: 'Condition', var: 'UseCurrentEnergyShield'}),
  ])],
  // Warrior - Titan
  ['(\\d+)% increased effect of small passive skills', (num: any) => ([ mod('SmallPassiveSkillEffect', 'INC', num) ])],
  ['carry a chest which adds (\\d+) inventory slots', [ ]],
  // Warrior - Warbringer
  ['ignore warcry cooldowns', [ mod('CooldownRecovery', 'OVERRIDE', 0, { type: 'SkillType', skillType: SkillType.Warcry}) ]],
  ['break armour equal to (\\d+)% of hit damage dealt', [ flag('Condition:CanArmourBreak', { type: 'GlobalEffect', effectType: 'Buff', effectName: 'ArmourBreak' })]], // 'Anvil's Weight'
  ['you can break enemy armour to below 0', [ flag('Condition:CanArmourBreakBelowZero', { type: 'GlobalEffect', effectType: 'Buff', effectName: 'ImplodingImpacts' })]], // 'Imploding Impacts'
  ['fully broken armour you inflict increases all damage taken from hits instead', [ flag('FullyBrokenArmourIncreasesAllDamageFromHits', { type: 'GlobalEffect', effectType: 'Buff', effectName: 'ImplodingImpacts' })]],
  ['trigger ancestral spirits when you summon a totem', [ ]],
  // Trickster
  ['(\\d+)% chance to gain (\\d+)% of non-chaos damage with hits as extra chaos damage', (num: any, _: any, perc: any) => ([ mod('NonChaosDamageGainAsChaos', 'BASE', num / 100 * tonumber(perc)) ])],
  ['movement skills cost no mana', [ mod('ManaCost', 'MORE', -100, undefined, 0n, KeywordFlag.Movement) ]],
  ['cannot be stunned while you have ghost shrouds', (num: any) => ([ flag('StunImmune', { type: 'MultiplierThreshold', var: 'GhostShroud', threshold: 1 }), ])],
  ['your action speed is at least (\\d+)% of base value', (num: any) => ([ mod('MinimumActionSpeed', 'MAX', num) ])],
  ["nearby enemy monsters' action speed is at most (\\d+)% of base value", (num: any) => ([ mod('EnemyModifier', 'LIST', { mod: mod('MaximumActionSpeedReduction', 'MAX', 100 - num) }) ])],
  ['prevent \\+(\\d+)% of suppressed spell damage while on full energy shield', (num: any) => ([ mod('SpellSuppressionEffect', 'BASE', num, { type: 'Condition', var: 'FullEnergyShield' }) ])],
  ['energy shield leech effects are not removed when energy shield is filled', [ flag('CanLeechEnergyShieldOnFullEnergyShield') ]],
  ['take (\\d+)% less damage from hits for (\\d+) seconds', (num: any, _: any, duration: any) => ([
    mod('DamageTakenWhenHit', 'MORE', -num, { type: 'Condition', var: 'HeartstopperHIT' }),
    mod('DamageTakenWhenHit', 'MORE', -num * tonumber(duration) / 10, { type: 'Condition', var: 'HeartstopperAVERAGE' })
  ])],
  ['take (\\d+)% less damage over time for (\\d+) seconds', (num: any, _: any, duration: any) => ([
    mod('DamageTakenOverTime', 'MORE', -num, { type: 'Condition', var: 'HeartstopperDOT' }),
    mod('DamageTakenOverTime', 'MORE', -num * tonumber(duration) / 10, { type: 'Condition', var: 'HeartstopperAVERAGE' })
  ])],
  // Warden
  ['hits that would ignite instead scorch', [ flag('IgniteCanScorch'), flag('CannotIgnite') ]],
  ['you can inflict an additional scorch on each enemy', [ flag('ScorchCanStack'), mod('ScorchStacksMax', 'BASE', 1) ]],
  ['maximum effect of shock is (\\d+)% increased damage taken', (num: any) => ([ mod('ShockMax', 'OVERRIDE', num) ])],
  ['you can apply up to (\\d+) shocks to each enemy', (num: any) => ([ flag('ShockCanStack'), mod('ShockStacksMax', 'OVERRIDE', num) ])],
  ['hits that fail to freeze due to insufficient freeze duration inflict hoarfrost', [ flag('HitsCanInflictHoarfrost') ]],
  ['your hits always inflict freeze, shock and ignite while unbound', [
    mod('EnemyFreezeChance', 'BASE', 100, { type: 'Condition', var: 'Unbound'}),
    mod('EnemyShockChance', 'BASE', 100, { type: 'Condition', var: 'Unbound'}) ,
    mod('EnemyIgniteChance', 'BASE', 100, { type: 'Condition', var: 'Unbound'}),
  ]],
  ['(\\d+)% more elemental damage while unbound', (num: any) => ([ mod('ElementalDamage', 'MORE', num, { type: 'Condition', var: 'Unbound'})])],
  // Warlock
  ['spells you cast yourself gain added physical damage equal to (\\d+)% of life cost, if life cost is not higher than the maximum you could spend', (num: any) => ([
    mod('PhysicalMin', 'BASE', 1, { type: 'PercentStat', stat: 'LifeCost', percent: num, floor: true }, { type: 'StatThreshold', stat: 'LifeUnreserved', thresholdStat: 'LifeCost' }),
    mod('PhysicalMax', 'BASE', 1, { type: 'PercentStat', stat: 'LifeCost', percent: num, floor: true }, { type: 'StatThreshold', stat: 'LifeUnreserved', thresholdStat: 'LifeCost' }),
  ])],
  ['attacks gain added physical damage equal to (\\d+)% of their life cost', (num: any) => ([
    mod('PhysicalMin', 'BASE', 1, undefined, ModFlag.Attack, { type: 'PercentStat', stat: 'LifeCost', percent: num, floor: true }),
    mod('PhysicalMax', 'BASE', 1, undefined, ModFlag.Attack, { type: 'PercentStat', stat: 'LifeCost', percent: num, floor: true }),
  ])],
  ['gain maximum life instead of maximum energy shield from equipped armour items', [ flag('ConvertArmourESToLife') ]],
  // Mercenary - Gemling
  ['attribute requirements of gems can be satisi?fied by your highest attribute', [ flag('GemAttributeRequirementsSatisfiedByHighestAttribute') ]],
  ['gem quality grants socketed skills an additional effect', [ flag('GemlingQuality') ]],
  ['you can use two copies of the same support gem in different skills', [ mod('MaxSupportGemCopies', 'OVERRIDE', 2) ]],
  ['you can use each type of support gem an additional time in different skills', [ mod('MaxSupportGemCopies', 'OVERRIDE', 2) ]],
  ['skills have (\\d+)% increased critical hit chance per connected blue support gem', (num: any) => ([
    mod('SkillCritChanceIncreasedPerBlueSupport', 'FLAG', num)
  ])],
  ['skills deal (\\d+)% increased damage per connected red support gem', (num: any) => ([
    mod('SkillDamageIncreasedPerRedSupport', 'FLAG', num)
  ])],
  ['skills have (\\d+)% increased skill speed per connected green support gem', (num: any) => ([
    mod('SkillSpeedIncreasedPerGreenSupport', 'FLAG', num)
  ])],
  ['for each colour of socketed support gem that is most numerous, gain:', [ ]],
  ['red: hits against you have no critical damage bonus', [
    mod('ReduceCritExtraDamage', 'BASE', 100, { type: 'Condition', var: 'MostNumerousRedSocketedSupports' })
  ]],
  ['blue: skills have (\\d+)% less cost', (count: any) => ([
    mod('Cost', 'MORE', -count, { type: 'Condition', var: 'MostNumerousBlueSocketedSupports' })
  ])],
  ['green: (\\d+)% less movement speed penalty from using skills while moving', (num: any) => ([
    mod('MovementSpeedPenalty', 'MORE', -num, { type: 'Condition', var: 'MostNumerousGreenSocketedSupports' })
  ])],
  // Monk - Stormweaver
  ['targets can be affected by two of your shocks at the same time', [ flag('ShockCanStack'), mod('ShockStacksMax', 'OVERRIDE', 2) ]],
  ['targets can be affected by two of your chills at the same time', [ flag('ChillCanStack'), mod('ChillStacksMax', 'OVERRIDE', 2) ]],
  ['your chills can slow targets by up to a maximum of (\\d+)%', (num: any) => ([ mod('ChillMax', 'OVERRIDE', num)])],
  ['\\+(\\d+) to limit for elemental skills', (num: any) => ([
    mod('SkillLimit', 'BASE', num, { type: 'SkillType', skillTypeList: [ SkillType.Cold, SkillType.Fire, SkillType.Lightning ]})
  ])],
  // Monk - Chayula
  ['base maximum nightguard is (\\d+)', (num: any) => ([ flag('PlayerHasNightguard'), mod('Nightguard', 'BASE', num) ])],
  ['removes all spirit', [ mod('Spirit', 'OVERRIDE', 0) ]],
  ['(\\d+)% chance to gain (\\d+)% of damage with hits as extra ([a-zA-Z]+) damage', (num: any, _: any, num2: any, strType: any) => ([
    mod('DamageGainAs' + firstToUpper(strType), 'BASE', tonumber(num2) * (num / 100), undefined, ModFlag.Hit, 0n),
  ])],
  ['effect and duration of flames of chayula on you is doubled', [ flag('BreachFlameEffectDoubled') ]],
  ['all flames of chayula that you manifest are red', [ flag('BreachFlameOnlyRed') ]],
  ['all flames of chayula that you manifest are blue', [ flag('BreachFlameOnlyBlue') ]],
  ['all flames of chayula that you manifest are purple', [ flag('BreachFlameOnlyPurple') ]],
  ['mana leech recovers based on other damage types damage as well as physical damage', [ // legacy wording
    flag('ManaLeechBasedOnElementalDamage'),
    flag('ManaLeechBasedOnChaosDamage'),
  ]],
  ['grants unravelling', [
    flag('Unravelling')
  ]],
  // Monk - Invoker
  ['critical hits ignore non-negative enemy monster elemental resistances', [ flag('IgnoreNonNegativeEleRes', { type: 'Condition', var: 'CriticalStrike' }) ]],
  ['(\\d+)% chance on shocking enemies to created shocked ground', () => ([ mod('ShockBase', 'BASE', data.nonDamagingAilment['Shock'].default, { type: 'ActorCondition', actor: 'enemy', var: 'OnShockedGround' }) ])],
  ['on freezing enemies create chilled ground', () => ([ mod('ChillBase', 'BASE', data.nonDamagingAilment['Chill'].default, { type: 'ActorCondition', actor: 'enemy', var: 'OnChilledGround' }) ])],
  ['physical damage reduction from armour is based on your combined armour and evasion rating', [ mod('EvasionAppliesToPhysicalDamageTaken', 'BASE', 100) ]],
  // Chronomancer
  ['skills have (\\d+)% chance to not consume a cooldown when used', (num: any) => ([
    mod('CooldownChanceNotConsume', 'BASE', num / 100, { type: 'SkillType', skillType: SkillType.Cooldown })
  ])],
  ['every (\\d+) seconds, gain (\\d+)% more cast speed for (\\d+) seconds', (interval: any, _: any, num: any, duration: any) => ([
    mod('Speed', 'MORE', tonumber(num), undefined, ModFlag.Cast, { type: 'GlobalEffect', effectType: 'Buff', effectName: 'Quicksand Hourglass' }, { type: 'Condition', var: 'QuicksandHourglass' }),
    flag('Condition:CanGainQuicksandHourglass')
  ])],
  // Witch -- Infernalist
  ['demonflame has no maximum', [ mod('Multiplier:DemonFlameMaximum', 'BASE', 999) ]],
  // Druid -- Shaman
  ['enemies in your presence have exposure', [
    mod('EnemyModifier', 'LIST', { mod: mod('FireExposure', 'BASE', 30, { type: 'ActorCondition', actor: 'enemy', var: 'EnemyInPresence' }) }),
    mod('EnemyModifier', 'LIST', { mod: mod('ColdExposure', 'BASE', 30, { type: 'ActorCondition', actor: 'enemy', var: 'EnemyInPresence' }) }),
    mod('EnemyModifier', 'LIST', { mod: mod('LightningExposure', 'BASE', 30, { type: 'ActorCondition', actor: 'enemy', var: 'EnemyInPresence' }) }),
  ]],
  // Druid -- Oracle
  ['inevitable critical hits', [ flag('InevitableCriticalHits') ]],
  ['inevitable attack critical hits', [ flag('InevitableCriticalHits', undefined, ModFlag.Attack) ]],
  ['walk the paths not taken', [ ]],
  ['gain the benefits of bonded modifiers on runes and idols', [
    flag('CanUseBonded'),
  ]],
  ['other idols socketed in this item gain the benefits of their bonded modifiers', [
    flag('SocketedIdolsUseBondedModifiers'),
  ]],
  ['idols socketed in this item gain the benefits of their bonded modifiers', [
    flag('SocketedIdolsUseBondedModifiers'),
  ]],
  // Item local modifiers
  ['has no spirit', [ flag('NoSpirit') ]],
  ['has no sockets', [ flag('NoSockets') ]],
  ['has ([\\+\\-]\\d+) to evasion rating per player level', (num: any) => ([ mod('EvasionPerLevel', 'BASE', num) ])],
  ['has ([\\+\\-]\\d+) to maximum energy shield per player level', (num: any) => ([ mod('EnergyShieldPerLevel', 'BASE', num) ])],
  ['has ([\\+\\-]\\d+) to maximum runic ward per player level', (num: any) => ([ mod('WardPerLevel', 'BASE', num) ])],
  ['has ([\\+\\-]\\d+) to evasion rating per 2 player levels', (num: any) => ([ mod('EvasionPerLevel', 'BASE', num / 2) ])],
  ['has ([\\+\\-]\\d+) to maximum energy shield per 2 player levels', (num: any) => ([ mod('EnergyShieldPerLevel', 'BASE', num / 2) ])],
  ['has ([\\+\\-]\\d+) to maximum runic ward per 2 player levels', (num: any) => ([ mod('WardPerLevel', 'BASE', num / 2) ])],
  ['reflects your other ring', [
    // Display only. For Kalandra's Touch.
  ]],
  ['reflects opposite ring', [
    // Display only. For Kalandra's Touch.
  ]],
  ['maximum quality is (\\d+)%', [
    // Display only. For Breach Rings and Serle's Grit.
  ]],
  ['\\+(\\d+)% to maximum quality', [
    // Display only. For Breach Rings and the Breachlord's prefix.
  ]],
  ['can have (\\d+) additional instilled modifiers?', (num: any) => ([
    // For Strugglescream. Handled in Item.lua
  ])],
  ['can have an additional instilled modifier', (num: any) => ([
    // Handled in Item.lua
  ])],
  ['only soul cores can be socketed in this item', [ flag('SocketedSoulCoresOnly') ]],
  ['only runes can be socketed in this item', [ flag('SocketedRunesOnly') ]],
  ['this item gains bonuses from socketed items as though it was a? ?(.+)', [ ]], // Handled in Item.lua
  ['this item gains bonuses from socketed soul cores as though it was also a? ?(.+)', [ ]], // Handled in Item.lua
  ['has (\\d+) sockets?', (num: any) => ([ mod('SocketCount', 'BASE', num) ])],
  ['has (\\d+) augment sockets?', (num: any) => ([ mod('SocketCount', 'BASE', num) ])],
  ['no physical damage', [ mod('WeaponData', 'LIST', { key: 'PhysicalMin' }), mod('WeaponData', 'LIST', { key: 'PhysicalMax' }), mod('WeaponData', 'LIST', { key: 'PhysicalDPS' }) ]],
  ['cannot load or fire ammunition', [ mod('WeaponData', 'LIST', { key: 'cannotUseGemTag', value: 'ammunition' }) ]],
  ['has (\\d+)% increased elemental damage', (num: any) => ([ mod('LocalElementalDamage', 'INC', num) ])],
  ['all attacks with this weapon are critical hits', [ mod('WeaponData', 'LIST', { key: 'CritChance', value: 100 }) ]],
  ["this weapon's critical hit chance is (\\d+)%", (num: any) => ([ mod('WeaponData', 'LIST', { key: 'CritChance', value: num }) ])],
  ['counts as dual wielding', [ mod('WeaponData', 'LIST', { key: 'countsAsDualWielding', value: true }) ]],
  ['counts as all one handed melee weapon types', [ mod('WeaponData', 'LIST', { key: 'countsAsAll1H', value: true }) ]],
  ['no block chance', [ mod('ArmourData', 'LIST', { key: 'BlockChance', value: 0 }) ]],
  ['no chance to block', [ mod('ArmourData', 'LIST', { key: 'BlockChance', value: 0 }) ]],
  ['has no energy shield', [ mod('ArmourData', 'LIST', { key: 'EnergyShield', value: 0 }) ]],
  ["hits can't be evaded", [ flag('CannotBeEvaded', { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['always hits', [ flag('CannotBeEvaded', { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['causes bleeding on hit', [ mod('BleedChance', 'BASE', 100, { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['dazes on hit', [ mod('DazeChance', 'BASE', 100, { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['poisonous hit', [ mod('PoisonChance', 'BASE', 100, { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['attacks with this weapon deal double damage', [ mod('DoubleDamageChance', 'BASE', 100, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }) ]],
  ['hits with this weapon gain (\\d+)% of physical damage as extra cold or lightning damage', (num: any) => ([
    mod('PhysicalDamageGainAsColdOrLightning', 'BASE', num / 2, undefined, ModFlag.Hit, { type: 'Condition', var: 'DualWielding' }, { type: 'SkillType', skillType: SkillType.Attack }),
    mod('PhysicalDamageGainAsColdOrLightning', 'BASE', num, undefined, ModFlag.Hit, { type: 'Condition', var: 'DualWielding', neg: true}, { type: 'SkillType', skillType: SkillType.Attack })
  ])],
  ['hits with this weapon shock enemies as though dealing (\\d+)% more damage', (num: any) => ([ mod('ShockAsThoughDealing', 'MORE', num, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }) ])],
  ['hits with this weapon freeze enemies as though dealing (\\d+)% more damage', (num: any) => ([ mod('FreezeAsThoughDealing', 'MORE', num, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }) ])],
  ['hits with this weapon penetrate infinite ([a-zA-Z]+) resistance of ([a-zA-Z]+) monsters', (_: any, element: any, condition: any) => ([
    mod(firstToUpper(element) + 'Penetration', 'BASE', Infinity, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }, { type: 'ActorCondition', actor: 'enemy', var: firstToUpper(condition) })
  ])],
  ['ignites inflicted with this weapon deal (\\d+)% more damage', (num: any) => ([
    mod('Damage', 'MORE', num, undefined, 0n, KeywordFlag.Ignite, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ])],
  ['hits with this weapon always ignite, freeze, and shock', [
    mod('EnemyIgniteChance', 'BASE', 100, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
    mod('EnemyFreezeChance', 'BASE', 100, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
    mod('EnemyShockChance', 'BASE', 100, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }),
  ]],
  ['hits with this weapon always ignite targets that are on full life', [ mod('EnemyIgniteChance', 'BASE', 100, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }, { type: 'ActorCondition', actor: 'enemy', var: 'FullLife' }) ]],
  ['attacks with this weapon deal double damage to chilled enemies', [ mod('DoubleDamageChance', 'BASE', 100, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }, { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' }) ]],
  ['life leech from hits with this weapon applies instantly', [ mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['life leech from hits with this weapon is instant', [ mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['mana leech from hits with this weapon is instant', [ mod('InstantManaLeech', 'BASE', 100, { type: 'Condition', var: '{Hand}Attack' }) ]],
  ['life leech from melee damage is instant', [ mod('InstantLifeLeech', 'BASE', 100, undefined, ModFlag.Melee) ]],
  ['gain life from leech instantly from hits with this weapon', [ mod('InstantLifeLeech', 'BASE', 100, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }) ]],
  ['(\\d+)% of leech from hits with this weapon is instant per enemy power', (num: any) => ([ mod('InstantLifeLeech', 'BASE', num, undefined, ModFlag.Hit, { type: 'Condition', var: '{Hand}Attack' }, { type: 'SkillType', skillType: SkillType.Attack }, { type: 'Multiplier', var: 'EnemyPower'}) ])],
  ['life and mana flasks can be equipped in either slot', [ flag('LifeManaFlaskAnySlot') ]],
  ['instant recovery', [  mod('FlaskInstantRecovery', 'BASE', 100) ]],
  ['life recovery from flasks is instant', [ mod('LifeFlaskInstantRecovery', 'BASE', 100) ]],
  ['life flasks used while on low life apply recovery instantly', [ mod('LifeFlaskInstantRecovery', 'BASE', 100, { type: 'Condition', var: 'LowLife' }) ]],
  ['mana flasks used while on low mana apply recovery instantly', [ mod('ManaFlaskInstantRecovery', 'BASE', 100, { type: 'Condition', var: 'LowMana' }) ]],
  ['(\\d+)% of recovery applied instantly', (num: any) => ([ mod('FlaskInstantRecovery', 'BASE', num) ])],
  ['(\\d+)% of flask recovery applied instantly', (num: any) => ([ mod('FlaskInstantRecovery', 'BASE', num) ])],
  ['has no attribute requirements', [ flag('NoAttributeRequirements') ]],
  // Skill modifiers
  ['([\\+\\-]\\d+)%? to level of ([a-zA-Z\\s]+) skills', (num: any, _: any, name: any) => ([ mod('SupportedGemProperty', 'LIST', { keyword: 'grants_active_skill', key: 'level', value: num }, 0n, 0n, { type: 'SkillName', skillName: firstToUpper(name) } ),])],
  ['([\\+\\-]\\d+)% to quality of all skills', (num: any) => ([ mod('GemProperty', 'LIST', { keyword: 'grants_active_skill', key: 'quality', value: num, keyOfScaledMod: 'value'  }) ])],
  ["([\\+\\-]\\d+)%? to ([a-zA-Z]+) of all ?([a-zA-Z\\-' ]*) skills? ?w?i?t?h? ?a?n? ?([a-zA-Z]+) ?r?e?q?u?i?r?e?m?e?n?t?", (num: any, _: any, property: any, type: any, gemReq: any) => {
    if (type === '') type = 'all';
    let gemReqType: string | undefined;
    if (gemReq === 'intelligence') {
      gemReqType = 'reqInt';
    } else if (gemReq === 'dexterity') {
      gemReqType = 'reqDex';
    } else if (gemReq === 'strength') {
      gemReqType = 'reqStr';
    }

    let gemRequirements: Record<string, number> | undefined;
    if (gemReqType) {
      gemRequirements = {};
      gemRequirements[gemReqType] = 1; // Check if the gem has at least 1 of this attribute requirement.
    }

    if (gemIdLookup[type] || gemIdLookup['load ' + type] || gemIdLookup[type + ' minion']) {
      return [mod('GemProperty', 'LIST', { keyword: type, key: 'level', value: num, keyOfScaledMod: 'value', gemRequirements })];
    }
    const wordList: string[] = [];
    for (const tag of type.match(/[a-zA-Z0-9]+/g) ?? []) {
      wordList.push(tag);
    }
    if (wordList.length === 1) {
      return [mod('GemProperty', 'LIST', { keyword: wordList[0], key: property, value: num, keyOfScaledMod: 'value', gemRequirements })];
    }
    return [mod('GemProperty', 'LIST', { keywordList: wordList, key: property, value: num, keyOfScaledMod: 'value', gemRequirements })];
  }],
  ['grants level (\\d+) snipe skill', (num: any) => ([
    mod('ExtraSkill', 'LIST', { skillId: 'Snipe', level: num }),
    mod('ExtraSupport', 'LIST', { skillId: 'ChannelledSnipeSupport', level: num }, { type: 'SocketedIn', slotName: '{SlotName}' }),
  ])],
  // Meta gem Energy
  ['meta skills gain (\\d+)% increased energy', (num: any) => ([ mod('EnergyGenerated', 'INC', num, { type: 'SkillType', skillType: SkillType.Meta }) ])],
  ['meta skills gain (\\d+)% reduced energy', (num: any) => ([ mod('EnergyGenerated', 'INC', -num, { type: 'SkillType', skillType: SkillType.Meta }) ])],
  ['meta skills gain (\\d+)% more energy', (num: any) => ([ mod('EnergyGenerated', 'MORE', num, { type: 'SkillType', skillType: SkillType.Meta }) ])],
  ["meta skills gain (\\d+)% increased energy if you've dealt a critical hit recently", (num: any) => ([ mod('EnergyGenerated', 'INC', num, { type: 'SkillType', skillType: SkillType.Meta }, { type: 'Condition', var: 'CritRecently' }) ])],
  ['meta skills gain (\\d+)% increased energy while on full mana', (num: any) => ([ mod('EnergyGenerated', 'INC', num, { type: 'SkillType', skillType: SkillType.Meta }, { type: 'Condition', var: 'FullMana' }) ])],
  ['(\\d+)% chance for trigger skills to refund half of energy spent', (num: any) => ([ mod('EnergyRefundChance', 'BASE', num, { type: 'SkillType', skillType: SkillType.Triggers }) ])],
  ['trigger skills refund half of energy spent', [ mod('EnergyRefundChance', 'BASE', 100, { type: 'SkillType', skillType: SkillType.Triggers }) ]],
  ['invocated skills have (\\d+)% increased maximum energy', (num: any) => ([ mod('MaximumEnergy', 'INC', num, { type: 'SkillType', skillType: SkillType.Invocation }) ])],
  ['invocated spells have (\\d+)% chance to consume half as much energy', (num: any) => ([ mod('EnergyConsumeHalfChance', 'BASE', num, { type: 'SkillType', skillType: SkillType.Invocation }) ])],
  // Global gem modifiers
  ['gems socketed in red sockets have [\\+\\-](\\d+) to level', (num: any) => ([ mod('GemProperty', 'LIST', { keyword: 'all', key: 'level', value: num, keyOfScaledMod: 'value'  }, { type: 'SocketedIn', slotName: '{SlotName}', socketColor: 'R' }) ])],
  ['gems socketed in green sockets have [\\+\\-](\\d+)% to quality', (num: any) => ([ mod('GemProperty', 'LIST', { keyword: 'all', key: 'quality', value: num, keyOfScaledMod: 'value'  }, { type: 'SocketedIn', slotName: '{SlotName}', socketColor: 'G' }) ])],
  ['\\+(\\d+)% to fire resistance when socketed with a red gem', (num: any) => ([ mod('SocketProperty', 'LIST', { value: mod('FireResist', 'BASE', num) }, { type: 'SocketedIn', slotName: '{SlotName}', keyword: 'strength', sockets: [1] }) ])],
  ['\\+(\\d+)% to cold resistance when socketed with a green gem', (num: any) => ([ mod('SocketProperty', 'LIST', { value: mod('ColdResist', 'BASE', num) }, { type: 'SocketedIn', slotName: '{SlotName}', keyword: 'dexterity', sockets: [1] }) ])],
  ['\\+(\\d+)% to lightning resistance when socketed with a blue gem', (num: any) => ([ mod('SocketProperty', 'LIST', { value: mod('LightningResist', 'BASE', num) }, { type: 'SocketedIn', slotName: '{SlotName}', keyword: 'intelligence', sockets: [1] }) ])],
  //Doomsower, Lion Sword
  ['attack skills gain (\\d+)% of physical damage as extra fire damage per socketed red gem', (num: any) => ([ mod('SocketProperty', 'LIST', { value: mod('PhysicalDamageGainAsFire', 'BASE', num, undefined, ModFlag.Attack) }, { type: 'SocketedIn', slotName: '{SlotName}', keyword: 'strength', sockets: [1,2,3,4,5,6] }) ])],
  ['you have vaal pact while all socketed gems are red', [ mod('GroupProperty', 'LIST', { value: mod('Keystone', 'LIST', 'Vaal Pact') }, { type: 'SocketedIn', slotName: '{SlotName}', socketColor: 'R', sockets: 'all' }) ]],
  // Mahuxotl's Machination Steel Kite Shield
  ['everlasting sacrifice', [
    flag('Condition:EverlastingSacrifice')
  ]],
  // Self hit dmg
  ['take (\\d+) (.+) damage when you ignite an enemy', (dmg: any, _: any, dmgType: any) => ([
    mod('EyeOfInnocenceSelfDamage', 'LIST', {baseDamage: dmg, damageType: dmgType})
  ])],
  ['when you attack, take (\\d+)% of life as (.+) damage for each warcry exerting the attack', (dmgMult: any, _: any, dmgType: any) => ([
    mod('EchoesOfCreationSelfDamage', 'LIST', {dmgMult: dmgMult, damageType: dmgType})
  ])],
  ['(\\d+) (.+) damage taken on minion death', (dmg: any, _: any, dmgType: any) => ([
    mod('HeartboundLoopSelfDamage', 'LIST', {baseDamage: dmg, damageType: dmgType})
  ])],
  ['take (\\d+) (.+) damage when herald of thunder hits an enemy', (dmg: any, _: any, dmgType: any) => ([
    mod('StormSecretSelfDamage', 'LIST', {baseDamage: dmg, damageType: dmgType})
  ])],
  ['your skills deal you (\\d+)% of mana cost as (.+) damage', (dmgMult: any, _: any, dmgType: any) => ([
    mod('ScoldsBridleSelfDamage', 'LIST', {dmgMult: dmgMult, damageType: dmgType})
  ])],
  // Extra skill/support
  ['grants skill: spear throw', [ ]], // Display-only; granted by CharacterMeleeSkills.
  ['trigger (.+) on melee critical hit', (_: any, skill: any) => triggerExtraSkill(skill, undefined, {onCrit: true})],
  ['trigger (.+) on critical hit with spells', (_: any, skill: any) => triggerExtraSkill(skill, undefined, {onCrit: true})],
  ['trigger (.+) skill on .+', (_: any, skill: any) => triggeredSkillVariant(skill)],
  ['trigger (.+) every [\\d\\.]+ metres travelled', (_: any, skill: any) => triggeredSkillVariant(skill)],
  ['grants skill: (\\D+)', (_: any, skill: any) => grantedExtraSkill(skill, 1)],
  ['grants skill: level (\\d+) (.+)', (num: any, _: any, skill: any) => grantedExtraSkill(skill, num)],
  ['curse enemies with (\\D+) on [a-zA-Z]+', (_: any, skill: any) => triggerExtraSkill(skill, 1, {noSupports: true, useDefaultCurseStats: true})],
  ['socketed [a-zA-Z+]* ?gems a?r?e? ?supported by level (\\d+) (.+)', (num: any, _: any, support: any) => extraSupport(support, num)],
  ['skills from equipped (.+) are supported by level (\\d+) (.+)', (_: any, slot: any, level: any, support: any) => extraSupport(support, level, slot)],
  ['socketed support gems can also support skills from y?o?u?r? ?e?q?u?i?p?p?e?d? ?([a-zA-Z\\s]+)', (_: any, itemSlotName: any) => {
    let targetItemSlotName = 'Body Armour';
    if (itemSlotName === 'main hand') {
      targetItemSlotName = 'Weapon 1';
    }
    return [mod('LinkedSupport', 'LIST', { targetSlotName: targetItemSlotName })];
  }],
];
