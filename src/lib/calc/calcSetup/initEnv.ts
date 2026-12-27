// Carries over Path of Building (PoE2) Modules/CalcSetup.lua, lines 873 to the end (calcs.initEnv), at commit cce19dded62c.
//
// How the Lua tables look here:
// - Tables Lua keys by an item, gem, group or node object are Map or Set: env.flasks, env.charms, env.equippedCharms (Map<item, true>),
//   env.itemSlotIndex (Map<item, number>), override.addNodes and override.removeNodes (anything with has() and keys()).
// - Numbers that are saved with a build or shown to the player keep their Lua value and start at 1: mainSocketGroup, skill_number,
//   mainActiveSkill, slot.slotNum, weaponSet, gemIndex, statSet.index, jewelRadiusIndex. Only the list lookup subtracts 1.
import { colorCodes, baseWeaponSlotName, copyTable, getHashFromString, mergeDB, specCopy, tableConcat, wipeTable } from '../common.ts';
import { calcLib } from '../calcTools.ts';
import { data } from '../data.ts';
import { KeywordFlag, ModFlag } from '../flags.ts';
import { SkillType } from '../generated.ts';
import { ModDB, ModList, setSource } from '../modStore.ts';
import { parseMod } from '../modParser/index.ts';
import { Item } from '../item.ts';
import { itemLib } from '../itemTools.ts';
import { buildActiveSkillModList, createActiveSkill, resolveStatSetIndex } from '../calcActiveSkill.ts';
import {
  addBestSupport, addGrantedPassiveNode, applyGemMods, applySocketMods, buildModListForNodeList, cacheGrantedSkillGroupState, defaultAttackSlots,
  defaultRadiusJewelFunc, getCorruptedJewelEffect, getGemModList, getGrantedSkillGroupKey, getGrantedSkillLevel, getNormalizedSkillLevel, initModDB,
  isGrantedSkillGroupCustomized, itemHasResistModifier, migrateLegacySlotSupports, modDBHasThornsDamage, processGrantedEffect,
  replaceWeaponSetActiveSkills, setupState, socketGroupHasGem, wipeEnv,
} from './nodes.ts';

const m_min = Math.min, m_max = Math.max;
/** Lua's idea of true: everything but nil and false, so 0 and "" count. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;
/** Lua's tostring for a number: 14 significant digits. */
const tostring = (v: any): string => (typeof v === 'number' && Number.isFinite(v) ? String(Number(v.toPrecision(14))) : String(v));
/** data.gemForSkill is keyed by the granted effect itself in Lua: a Map here, or an object keyed by the effect's id. */
const gemForSkill = (grantedEffect: any): any => { const byEffect: any = data.gemForSkill; return byEffect instanceof Map ? byEffect.get(grantedEffect) ?? byEffect.get(grantedEffect.id) : byEffect[grantedEffect.id]; };
/** `#levels`: how many levels a granted effect has, whether its levels came as a list or as an object keyed by level. */
const levelCount = (levels: any) => Object.values(levels).filter(truthy).length;

/**
 * Initialise environment:
 * 1. Initialises the player and enemy modifier databases
 * 2. Merges modifiers for all items
 * 3. Builds a list of jewels with radius functions
 * 4. Merges modifiers for all allocated passive nodes
 * 5. Builds a list of active skills and their supports (createActiveSkill)
 * 6. Builds modifier lists for all active skills (buildActiveSkillModList)
 * Returns [env, cachedPlayerDB, cachedEnemyDB, cachedMinionDB].
 */
export function initEnv(build: any, mode: string, override?: any, specEnv?: any): [env: any, cachedPlayerDB: any, cachedEnemyDB: any, cachedMinionDB: any] {
  // accelerator variables
  let cachedPlayerDB: any = specEnv?.cachedPlayerDB || undefined;
  let cachedEnemyDB: any = specEnv?.cachedEnemyDB || undefined;
  let cachedMinionDB: any = specEnv?.cachedMinionDB || undefined;
  let env: any = specEnv?.env || undefined;
  const accelerate: any = specEnv?.accelerate || {};

  // environment variables
  override = override || {};
  let modDB: any;
  let enemyDB: any;
  let classStats: any;

  if (!env) {
    env = {};
    env.build = build;
    env.data = build.data;
    env.configInput = build.configTab.input;
    env.configPlaceholder = build.configTab.placeholder;
    env.calcsInput = build.calcsTab.input;
    env.mode = mode;
    env.buildBreakdown = mode === 'MAIN' || mode === 'CALCS';
    env.spec = override.spec || build.spec;
    env.override = override;
    env.classId = env.spec.curClassId;

    modDB = new ModDB();
    env.modDB = modDB;
    enemyDB = new ModDB();
    env.enemyDB = enemyDB;
    env.itemModDB = new ModDB();

    env.enemyLevel = build.configTab.enemyLevel ?? m_min(data.misc.MaxEnemyLevel, build.characterLevel);

    // Create player/enemy actors
    env.player = {
      modDB: env.modDB,
      level: build.characterLevel,
    };
    env.modDB.actor = env.player;
    env.enemy = {
      modDB: env.enemyDB,
      level: env.enemyLevel,
    };
    enemyDB.actor = env.enemy;
    env.player.enemy = env.enemy;
    env.enemy.enemy = env.player;
    enemyDB.actor.player = env.player;
    env.modDB.actor.player = env.player;

    // Set up requirements tracking
    env.requirementsTableItems = [];
    env.requirementsTableGems = [];

    // Prepare item, skill, flask tables
    env.radiusJewelList = [];
    env.extraRadiusNodeList = {};
    env.player.itemList = {};
    env.grantedSkills = [];
    env.grantedSkillsNodes = [];
    env.grantedSkillsItems = [];
    env.explodeSources = [];
    env.itemWarnings = {};
    env.flasks = new Map<any, true>();
    env.charms = new Map<any, true>();
    env.equippedCharms = new Map<any, true>();

    // tree based
    env.grantedPassives = {};

    // skill-related
    env.player.activeSkillList = [];
    env.auxSkillList = [];
  } else {
    wipeEnv(env, accelerate);
    modDB = env.modDB;
    enemyDB = env.enemyDB;
  }

  // Set buff mode
  let buffMode: any;
  if (mode === 'CALCS') {
    buffMode = env.calcsInput.misc_buffMode;
  } else {
    buffMode = 'EFFECTIVE';
  }
  if (buffMode === 'EFFECTIVE') {
    env.mode_buffs = true;
    env.mode_combat = true;
    env.mode_effective = true;
  } else if (buffMode === 'COMBAT') {
    env.mode_buffs = true;
    env.mode_combat = true;
    env.mode_effective = false;
  } else if (buffMode === 'BUFFED') {
    env.mode_buffs = true;
    env.mode_combat = false;
    env.mode_effective = false;
  } else {
    env.mode_buffs = false;
    env.mode_combat = false;
    env.mode_effective = false;
  }
  classStats = env.spec.tree.characterData?.[env.classId] || env.spec.tree.classes[env.classId];

  if (!cachedPlayerDB) {
    // Initialise modifier database with base values
    for (const stat of ['Str', 'Dex', 'Int']) {
      modDB.NewMod(stat, 'BASE', classStats['base_' + stat.toLowerCase()], 'Base');
    }
    modDB.multipliers['Level'] = m_max(1, m_min(100, build.characterLevel));
    initModDB(env, modDB);
    modDB.NewMod('Life', 'BASE', data.characterConstants['life_per_level'], 'Base', { type: 'Multiplier', var: 'Level', base: 16 });
    modDB.NewMod('Mana', 'BASE', data.characterConstants['mana_per_level'], 'Base', { type: 'Multiplier', var: 'Level', base: 30 });
    modDB.NewMod('ManaRegen', 'BASE', env.data.misc.ManaRegenBase, 'Base', { type: 'PerStat', stat: 'Mana', div: 1 }, { type: 'Condition', var: 'NoInherentManaRegen', neg: true });
    modDB.NewMod('WardRegenPercent', 'BASE', data.gameConstants['BaseWardRegenerationPercentPerMinute'] / 60, 'Base');
    modDB.NewMod('Spirit', 'BASE', 0, 'Base');
    modDB.NewMod('Devotion', 'BASE', 0, 'Base');
    modDB.NewMod('Tribute', 'BASE', 0, 'Base');
    modDB.NewMod('Evasion', 'BASE', data.characterConstants['base_evasion_rating'], 'Base');
    modDB.NewMod('Accuracy', 'BASE', data.characterConstants['accuracy_rating_per_level'], 'Base', { type: 'Multiplier', var: 'Level', base: -data.characterConstants['accuracy_rating_per_level'] });
    modDB.NewMod('CritMultiplier', 'BASE', data.characterConstants['base_critical_hit_damage_bonus'], 'Base');
    modDB.NewMod('DotMultiplier', 'BASE', 50, 'Base', { type: 'Condition', var: 'CriticalStrike' });
    modDB.NewMod('FireResist', 'BASE', env.configInput.resistancePenalty ?? -60, 'Base');
    modDB.NewMod('ColdResist', 'BASE', env.configInput.resistancePenalty ?? -60, 'Base');
    modDB.NewMod('LightningResist', 'BASE', env.configInput.resistancePenalty ?? -60, 'Base');
    modDB.NewMod('ChaosResist', 'BASE', 0, 'Base');
    modDB.NewMod('TotemFireResist', 'BASE', 40, 'Base');
    modDB.NewMod('TotemColdResist', 'BASE', 40, 'Base');
    modDB.NewMod('TotemLightningResist', 'BASE', 40, 'Base');
    modDB.NewMod('TotemChaosResist', 'BASE', 20, 'Base');
    modDB.NewMod('MaximumFortification', 'BASE', data.characterConstants['base_max_fortification'], 'Base');
    modDB.NewMod('MaximumValour', 'BASE', 50, 'Base');
    modDB.NewMod('SoulEaterMax', 'BASE', 45, 'Base');
    modDB.NewMod('Multiplier:IntensityLimit', 'BASE', 3, 'Base');
    modDB.NewMod('Multiplier:DemonFlameMaximum', 'BASE', 10, 'Base');
    modDB.NewMod('Speed', 'INC', 1, 'Base', ModFlag.Attack, { type: 'Multiplier', var: 'SoulEater' });
    modDB.NewMod('Speed', 'INC', 1, 'Base', ModFlag.Cast, { type: 'Multiplier', var: 'SoulEater' });
    modDB.NewMod('WarcrySpeed', 'INC', 1, 'Base', 0n, KeywordFlag.Warcry, { type: 'Multiplier', var: 'SoulEater' });
    modDB.NewMod('ActiveTrapLimit', 'BASE', data.characterConstants['base_number_of_traps_allowed'] ?? data.characterConstants['TrapBaseLimit'] ?? 0, 'Base');
    modDB.NewMod('ActiveMineLimit', 'BASE', data.characterConstants['base_number_of_remote_mines_allowed'] ?? 0, 'Base');
    modDB.NewMod('MineThrowCount', 'BASE', 1, 'Base');
    modDB.NewMod('TrapThrowCount', 'BASE', 1, 'Base');
    modDB.NewMod('ActiveBrandLimit', 'BASE', 3, 'Base');
    modDB.NewMod('EnemyCurseLimit', 'BASE', 1, 'Base');
    modDB.NewMod('EnemyMarkLimit', 'BASE', 1, 'Base');
    modDB.NewMod('SocketedCursesHexLimitValue', 'BASE', 1, 'Base');
    modDB.NewMod('ProjectileCount', 'BASE', 1, 'Base');
    modDB.NewMod('PhysicalHeavyStunBuildup', 'MORE', data.characterConstants['physical_hit_damage_stun_multiplier_+%_final_from_ot'], 'Physical Damage');
    modDB.NewMod('EnemyHeavyStunBuildup', 'MORE', data.characterConstants['melee_hit_damage_stun_multiplier_+%_final_from_ot'], 'Melee Damage', ModFlag.Melee);
    modDB.NewMod('AilmentMagnitude', 'MORE', 100, 'Base', 0n, KeywordFlag.Bleed, { type: 'ActorCondition', actor: 'enemy', varList: ['Moving', 'BleedAggravated'] }, { type: 'Condition', var: 'NoExtraBleedDamageToMovingEnemy', neg: true });
    modDB.NewMod('Condition:BloodStance', 'FLAG', true, 'Base', { type: 'Condition', var: 'SandStance', neg: true });
    modDB.NewMod('Condition:PrideMinEffect', 'FLAG', true, 'Base', { type: 'Condition', var: 'PrideMaxEffect', neg: true });
    modDB.NewMod('MovementSpeed', 'INC', 50, 'Base', { type: 'Condition', var: 'Sprinting' });
    modDB.NewMod('Condition:CanSprint', 'FLAG', true, 'Base', { type: 'Condition', var: 'CannotSprint', neg: true });
    modDB.NewMod('PerBrutalTripleDamageChance', 'BASE', data.characterConstants['chance_to_deal_triple_damage_%_per_brutal_charge'], 'Base');
    modDB.NewMod('PerAfflictionAilmentDamage', 'BASE', 8, 'Base');
    modDB.NewMod('PerAfflictionNonDamageEffect', 'BASE', 8, 'Base');
    modDB.NewMod('PerAbsorptionElementalEnergyShieldRecoup', 'BASE', data.characterConstants['elemental_damage_taken_goes_to_energy_shield_over_4_seconds_%_per_absorption_charge'], 'Base');
    modDB.NewMod('CharmLimit', 'BASE', 0, 'Base');
    modDB.NewMod('ManaDegenPercent', 'BASE', 1, 'Base', { type: 'Multiplier', var: 'EffectiveManaBurnStacks' });
    modDB.NewMod('LifeDegenPercent', 'BASE', 1, 'Base', { type: 'Multiplier', var: 'WeepingWoundsStacks' });
    modDB.NewMod('WeaponSwapSpeed', 'BASE', data.characterConstants['base_weapon_swap_duration_ms'], 'Base'); // 250ms
    modDB.NewMod('Speed', 'INC', 2, 'Base', ModFlag.Attack, { type: 'Multiplier', var: 'Tailwind', limit: 10 });
    modDB.NewMod('Speed', 'INC', 2, 'Base', ModFlag.Cast, { type: 'Multiplier', var: 'Tailwind', limit: 10 });
    modDB.NewMod('MovementSpeed', 'INC', 1, 'Base', { type: 'Multiplier', var: 'Tailwind', limit: 10 });
    modDB.NewMod('DeflectEffect', 'INC', 1, 'Base', { type: 'Multiplier', var: 'Tailwind', limit: 10 });
    modDB.NewMod('Evasion', 'INC', 10, 'Base', { type: 'Multiplier', var: 'Tailwind', limit: 10 });
    modDB.NewMod('SkillSlots', 'BASE', 9, 'Base');
    modDB.NewMod('MaxLineageCount', 'BASE', 1, 'Base');
    modDB.NewMod('Multiplier:AncestralBoostEffect', 'BASE', 1, 'Base', { type: 'Condition', var: 'AncestrallyBoosted' });
    modDB.NewMod('AncestralBoostMoreDamage', 'BASE', 30, 'Base', 0n, 0n, { type: 'Multiplier', var: 'AncestralBoostEffect' }, { type: 'SkillType', skillType: SkillType.Slam }, { type: 'Condition', var: 'AncestrallyBoosted' });
    modDB.NewMod('AncestralBoostAreaOfEffect', 'INC', 25, 'Base', 0n, 0n, { type: 'Multiplier', var: 'AncestralBoostEffect' }, { type: 'SkillType', skillType: SkillType.Slam }, { type: 'Condition', var: 'AncestrallyBoosted' });
    modDB.NewMod('AdditionalStrikeTarget', 'BASE', 2, 'Base', 0n, 0n, { type: 'Multiplier', var: 'AncestralBoostEffect' }, { type: 'SkillType', skillType: SkillType.Slam, neg: true }, { type: 'Condition', var: 'AncestrallyBoosted' });
    modDB.NewMod('Condition:Empowered', 'FLAG', 1, 'Base', { type: 'Condition', var: 'AncestrallyBoosted' });

    // Initialise enemy modifier database
    initModDB(env, enemyDB);
    enemyDB.NewMod('Accuracy', 'BASE', env.data.monsterAccuracyTable[env.enemyLevel], 'Base');
    enemyDB.NewMod('Condition:AgainstDamageOverTime', 'FLAG', true, 'Base', ModFlag.Dot, { type: 'ActorCondition', actor: 'player', var: 'Combat' });

    // Add mods from the config tab
    env.modDB.AddList(build.configTab.modList.list);
    env.enemyDB.AddList(build.configTab.enemyModList.list);

    // Add mods from the party tab
    env.enemyDB.AddList(build.partyTab.enemyModList.list);

    [cachedPlayerDB, cachedEnemyDB, cachedMinionDB] = specCopy(env);
  } else {
    env.modDB.parent = cachedPlayerDB;
    env.enemyDB.parent = cachedEnemyDB;
    if (cachedMinionDB && env.minion) {
      env.minion.modDB.parent = cachedMinionDB;
    }
  }

  if (override.conditions) {
    for (const flag of override.conditions) {
      modDB.conditions[flag] = true;
    }
  }

  // Accelerated Full DPS passes keep env.allocNodes and must use the same adjusted counts.
  const counts = (accelerate.nodeAlloc && env.nodeCounts) || env.spec;
  let allocatedNotableCount = counts.allocatedNotableCount;
  let allocatedSmithBodyArmourNodeCount = counts.allocatedSmithBodyArmourNodeCount;
  let allocatedMasteryCount = counts.allocatedMasteryCount;
  let allocatedMasteryTypeCount = counts.allocatedMasteryTypeCount;
  let allocatedMasteryTypes = counts.allocatedMasteryTypes;

  // Resolve the weapon set from the selected skill. Groups assigned to both sets
  // intentionally follow the set currently selected on the Items tab.
  if (env.mode === 'CALCS') {
    env.mainSocketGroup = m_min(m_max(build.skillsTab.socketGroupList.length, 1), override.mainSocketGroup ?? env.calcsInput.skill_number ?? 1);
    if (!truthy(override.mainSocketGroup)) {
      env.calcsInput.skill_number = env.mainSocketGroup;
    }
  } else {
    env.mainSocketGroup = m_min(m_max(build.skillsTab.socketGroupList.length, 1), override.mainSocketGroup ?? build.mainSocketGroup ?? 1);
    if (!truthy(override.mainSocketGroup)) {
      build.mainSocketGroup = env.mainSocketGroup;
    }
  }
  const mainSocketGroup = build.skillsTab.socketGroupList[env.mainSocketGroup - 1];
  env.weaponSet = override.weaponSet ?? build.skillsTab.GetSocketGroupWeaponSet(mainSocketGroup);
  env.outputRevision = build.outputRevision;
  if (!accelerate.skills) {
    // Accelerated passes keep the composed skill list, which references the paired environment
    env.weaponSetEnvs = undefined;
    env.weaponSetValidationSkillList = undefined;
  }

  if (!accelerate.nodeAlloc) {
    // Build list of passive nodes
    let nodes: any;
    if (override.addNodes || override.removeNodes) {
      allocatedMasteryTypes = copyTable(allocatedMasteryTypes);
      nodes = {};
      if (override.addNodes) {
        for (const node of override.addNodes.keys()) {
          if (!truthy(node.allocMode)) {
            node.allocMode = 0;
          }
          nodes[node.id] = node;
          if (node.type === 'Mastery') {
            allocatedMasteryCount = allocatedMasteryCount + 1;

            if (!truthy(allocatedMasteryTypes[node.name])) {
              allocatedMasteryTypes[node.name] = 1;
              allocatedMasteryTypeCount = allocatedMasteryTypeCount + 1;
            } else {
              const prevCount = allocatedMasteryTypes[node.name];
              allocatedMasteryTypes[node.name] = prevCount + 1;
              if (prevCount === 0) {
                allocatedMasteryTypeCount = allocatedMasteryTypeCount + 1;
              }
            }
          } else if (node.type === 'Notable') {
            allocatedNotableCount = allocatedNotableCount + 1;
            if (node.applyToArmour) {
              allocatedSmithBodyArmourNodeCount = allocatedSmithBodyArmourNodeCount + 1;
            }
          }
        }
      }
      for (const node of Object.values<any>(env.spec.allocNodes)) {
        if (!override.removeNodes || !override.removeNodes.has(node)) {
          nodes[node.id] = node;
        } else if (override.removeNodes.has(node)) {
          if (node.type === 'Mastery') {
            allocatedMasteryCount = allocatedMasteryCount - 1;

            allocatedMasteryTypes[node.name] = allocatedMasteryTypes[node.name] - 1;
            if (allocatedMasteryTypes[node.name] === 0) {
              allocatedMasteryTypeCount = allocatedMasteryTypeCount - 1;
            }
          } else if (node.type === 'Notable') {
            allocatedNotableCount = allocatedNotableCount - 1;
            if (node.applyToArmour) {
              allocatedSmithBodyArmourNodeCount = allocatedSmithBodyArmourNodeCount - 1;
            }
          }
        }
      }
      env.nodeCounts = {
        allocatedNotableCount: allocatedNotableCount,
        allocatedSmithBodyArmourNodeCount: allocatedSmithBodyArmourNodeCount,
        allocatedMasteryCount: allocatedMasteryCount,
        allocatedMasteryTypeCount: allocatedMasteryTypeCount,
        allocatedMasteryTypes: allocatedMasteryTypes,
      };
    } else {
      env.nodeCounts = undefined;
      nodes = copyTable(env.spec.allocNodes, true);
    }
    env.allocNodes = nodes;
    for (const [nodeId, node] of Object.entries<any>(env.allocNodes)) {
      if (node.isGrantedPassive && node.isFreeAllocate) {
        delete env.allocNodes[nodeId];
      }
    }
  }

  const nodesModsList: any = buildModListForNodeList(env, env.allocNodes, true, true);
  env.useAltGemQualityStats = nodesModsList.Flag(undefined, 'GemlingQuality');
  const canUseBonded = nodesModsList.Flag(undefined, 'CanUseBonded');

  if (truthy(allocatedNotableCount) && allocatedNotableCount > 0) {
    modDB.NewMod('Multiplier:AllocatedNotable', 'BASE', allocatedNotableCount);
  }
  if (truthy(allocatedSmithBodyArmourNodeCount) && allocatedSmithBodyArmourNodeCount > 0) {
    modDB.NewMod('Multiplier:AllocatedConnectedNotable', 'BASE', allocatedSmithBodyArmourNodeCount);
  }
  if (truthy(allocatedMasteryCount) && allocatedMasteryCount > 0) {
    modDB.NewMod('Multiplier:AllocatedMastery', 'BASE', allocatedMasteryCount);
  }
  if (truthy(allocatedMasteryTypeCount) && allocatedMasteryTypeCount > 0) {
    modDB.NewMod('Multiplier:AllocatedMasteryType', 'BASE', allocatedMasteryTypeCount);
  }
  if (truthy(allocatedMasteryTypes['Life Mastery']) && allocatedMasteryTypes['Life Mastery'] > 0) {
    modDB.NewMod('Multiplier:AllocatedLifeMastery', 'BASE', allocatedMasteryTypes['Life Mastery']);
  }

  // add Conditional WeaponSet# base on weapon set from item
  modDB.NewMod('Condition:WeaponSet' + env.weaponSet, 'FLAG', true, 'Weapon Set');

  const weaponFlagState = {
    giantsBlood: nodesModsList.Flag(undefined, 'GiantsBlood') || modDB.Flag(undefined, 'GiantsBlood') || false,
    instrumentsOfPower: nodesModsList.Flag(undefined, 'InstrumentsOfPower') || modDB.Flag(undefined, 'InstrumentsOfPower') || false,
    lordOfTheWilds: nodesModsList.Flag(undefined, 'LordOfTheWilds') || modDB.Flag(undefined, 'LordOfTheWilds') || false,
    arcaneArchery: nodesModsList.Flag(undefined, 'ArcaneArchery') || modDB.Flag(undefined, 'ArcaneArchery') || false,
  };
  // Only mutate equipped items in the real build pass; calculator overrides (e.g. node power) are transient.
  if (mode === 'MAIN') {
    const cache = build.itemsTab.lastWeaponFlagState;
    const losingGiantsBlood = cache && cache.giantsBlood && !weaponFlagState.giantsBlood;
    const losingInstrumentsOfPower = cache && cache.instrumentsOfPower && !weaponFlagState.instrumentsOfPower;
    const losingLordOfTheWilds = cache && cache.lordOfTheWilds && !weaponFlagState.lordOfTheWilds;
    const losingArcaneArchery = cache && cache.arcaneArchery && !weaponFlagState.arcaneArchery;
    if (losingGiantsBlood || losingInstrumentsOfPower || losingLordOfTheWilds || losingArcaneArchery) { // Only validate socket when losing Keystone / Ascendancy
      build.itemsTab.ValidateWeaponSlots(weaponFlagState);
    }
    build.itemsTab.lastWeaponFlagState = { giantsBlood: weaponFlagState.giantsBlood, instrumentsOfPower: weaponFlagState.instrumentsOfPower, lordOfTheWilds: weaponFlagState.lordOfTheWilds, arcaneArchery: weaponFlagState.arcaneArchery };
  }

  // Build and merge item modifiers, and create list of radius jewels
  if (!accelerate.requirementsItems) {
    const grantedNodes = env.spec.CollectGrantedPassiveNodesFromItems(build.itemsTab, env.allocNodes, env.configInput.ignoreJewelLimits, override, nodesModsList, env.weaponSet);
    if (mode === 'MAIN') {
      if (build.spec.SetGrantedPassiveNodes(grantedNodes)) {
        build.itemsTab.UpdateSockets();
      }
    }
    for (const node of Object.values<any>(grantedNodes)) {
      addGrantedPassiveNode(env, node);
    }

    // save augment counts so we can track going over count limits
    const augmentCounts: Record<string, number> = {};
    if (modDB.Flag(undefined, 'SocketRunesOnCharacter') || nodesModsList.Flag(undefined, 'SocketRunesOnCharacter')) {
      for (const [runeSlotName, slot] of Object.entries<any>(build.itemsTab.runeSlots)) {
        let rune = slot.GetSelValue();
        if (runeSlotName === override.repSlotName) {
          rune = override.repRune;
        }
        if (rune.name !== 'None') {
          augmentCounts[rune.name] = (augmentCounts[rune.name] ?? 0) + 1;
        }
        for (const mod of rune.mods) {
          env.itemModDB.AddMod(mod);
        }
      }
    }
    const items: Record<string, any> = {};
    const jewelLimits: Record<string, number> = {};
    const giantsBlood = weaponFlagState.giantsBlood;
    const instrumentsOfPower = weaponFlagState.instrumentsOfPower;
    const lordOfTheWilds = weaponFlagState.lordOfTheWilds;
    const weaponSetCount = m_max(build.itemsTab.GetWeaponSetCount(env.modDB), build.itemsTab.GetWeaponSetCount(nodesModsList));
    for (const slot of build.itemsTab.orderedSlots) {
      let slotName: string = slot.slotName;
      if (slot.weaponSet && slot.weaponSet > weaponSetCount) {
        continue;
      }
      // ignore item in Ring 3 if The Unseen Hand is not allocated
      if (slotName === 'Ring 3' && !nodesModsList.Flag(undefined, 'AdditionalRingSlot')) {
        continue;
      }
      if (slotName.includes("Prospero's Coin") && !nodesModsList.Flag(undefined, 'EnableProsperosCoins')) {
        continue;
      }
      let item: any;
      if (slotName === override.repSlotName) {
        item = override.repItem;
      } else if (slot.nodeId && override.spec) {
        item = build.itemsTab.items[env.spec.jewels[slot.nodeId]];
      } else {
        item = build.itemsTab.items[slot.selItemId];
      }
      // Ignore a bow's incompatible wand in transient calculations and stale saved sets.
      if (item && item.type === 'Wand' && slotName.startsWith('Weapon 2') && !weaponFlagState.arcaneArchery) {
        const mainSlotName = slotName.replace(/^Weapon 2/, 'Weapon 1');
        let mainItem: any;
        if (override.repSlotName === mainSlotName) {
          mainItem = override.repItem;
        } else {
          mainItem = build.itemsTab.items[build.itemsTab.slots[mainSlotName].selItemId];
        }
        if (mainItem && mainItem.type === 'Bow') {
          continue;
        }
      }
      // if we are replacing the main hand weapon, we should unequip the off hand weapon if it's not allowed
      const overrideTwoHand = override.repItem && override.repItem.base.type && !(env.data.weaponTypeInfo[override.repItem.base.type] || {}).oneHand;
      if (overrideTwoHand && override.repSlotName === defaultAttackSlots[env.weaponSet - 1][0] && slotName.startsWith('Weapon 2')) {
        const allowLordOfTheWilds = lordOfTheWilds && override.repItem.base.type === 'Talisman' && item && item.base.type === 'Sceptre' && item.rarity !== 'UNIQUE' && item.rarity !== 'RELIC';
        const allowInstrumentsOfPower = instrumentsOfPower && override.repItem.base.type === 'Staff' && item && item.base.type === 'Focus';
        const allowGiantsBlood = giantsBlood && item && item.type !== 'Quiver' && (override.repItem.base.type === 'Two Hand Sword' || override.repItem.base.type === 'Two Hand Axe' || override.repItem.base.type === 'Two Hand Mace');
        const allowArcaneArchery = weaponFlagState.arcaneArchery && override.repItem.base.type === 'Bow' && item && item.base.type === 'Wand';
        const allowQuiver = override.repItem.base.type === 'Bow' && item && item.base.type === 'Quiver';
        const allowOffHand = allowLordOfTheWilds || allowInstrumentsOfPower || allowGiantsBlood || allowQuiver || allowArcaneArchery;
        if (!allowOffHand) {
          continue;
        }
      }
      if (item && item.grantedSkills) {
        // Find skills granted by this item
        for (const skill of item.grantedSkills) {
          const skillData = env.data.skills[skill.skillId];
          const grantedSkill: any = copyTable(skill);
          grantedSkill.nameSpec = skillData ? skillData.name : undefined;
          grantedSkill.sourceItem = item;
          grantedSkill.slotName = slotName;
          if (skill.legacySkillId) {
            grantedSkill.legacySource = skill.source;
            grantedSkill.legacySlot = slotName;
          }
          env.grantedSkillsItems.push(grantedSkill);
        }
      }
      if (item && item.baseModList && item.baseModList.Flag(undefined, 'CanExplode')) {
        env.explodeSources.push(item);
      }

      if (slot.weaponSet && slot.weaponSet !== env.weaponSet) {
        continue;
      }
      if (slot.weaponSet) {
        slotName = baseWeaponSlotName(slotName);
      }
      const node = slot.nodeId ? env.spec.nodes[slot.nodeId] : undefined;
      if (slot.nodeId) {
        // Slot is a jewel socket, check if socket is allocated
        if (!env.allocNodes[slot.nodeId]) {
          continue;
        } else if (item && !build.itemsTab.IsItemValidForSlot(item, slot.slotName)) {
          continue;
        } else if (item) {
          if (item.jewelData) {
            item.jewelData.limitDisabled = undefined;
          }
          if (item && item.type === 'Jewel' && item.name.includes('The Adorned, Diamond')) {
            if (truthy(item.jewelData.corruptedMagicJewelIncEffect)) {
              env.modDB.multipliers['CorruptedMagicJewelEffect'] = item.jewelData.corruptedMagicJewelIncEffect / 100;
            }
            if (truthy(item.jewelData.corruptedRareJewelIncEffect)) {
              env.modDB.multipliers['CorruptedRareJewelEffect'] = item.jewelData.corruptedRareJewelIncEffect / 100;
            }
          }
          if (truthy(item.limit) && !env.configInput.ignoreJewelLimits) {
            const limitKey = item.base.subType === 'Timeless' ? 'Historic' : item.title;
            if (truthy(jewelLimits[limitKey]) && jewelLimits[limitKey] >= item.limit) {
              if (item.jewelData) {
                item.jewelData.limitDisabled = true;
              }
              env.itemWarnings.jewelLimitWarning = env.itemWarnings.jewelLimitWarning || [];
              env.itemWarnings.jewelLimitWarning.push(limitKey);
              continue;
            } else {
              jewelLimits[limitKey] = (jewelLimits[limitKey] ?? 0) + 1;
            }
          }
          if (item && !(node && node.sinister) && (truthy(item.jewelRadiusIndex) || (override && override.extraJewelFuncs && override.extraJewelFuncs.list.length > 0))) {
            // Non-unique Time-Lost Jewels use an upgraded radius tier when the build
            // has e.g. Baryanic Leylines allocated.
            let effectiveRadiusIndex = item.jewelRadiusIndex;
            if (truthy(effectiveRadiusIndex) && item.base && item.base.subType === 'Radius'
              && item.rarity !== 'UNIQUE' && item.rarity !== 'RELIC') {
              effectiveRadiusIndex = data.resolveTimeLostRadiusIndex(effectiveRadiusIndex, nodesModsList.Sum('INC', undefined, 'NonUniqueTimeLostJewelRadius'));
            }
            // Jewel has a radius, add it to the list
            const funcList: any[] = (item.jewelData && item.jewelData.funcList) || [{ type: 'Self', func: defaultRadiusJewelFunc }];
            for (const func of funcList) {
              env.radiusJewelList.push({
                nodes: (node.nodesInRadius && node.nodesInRadius[effectiveRadiusIndex]) || {},
                func: func.func,
                type: func.type,
                item: item,
                nodeId: slot.nodeId,
                attributes: (node.attributesInRadius && node.attributesInRadius[effectiveRadiusIndex]) || {},
                data: {},
                // store this to compare with cache later
                jewelHash: getHashFromString(item.modSource + item.raw),
              });
              if (func.type !== 'Self' && node.nodesInRadius) {
                // Add nearby unallocated nodes to the extra node list
                for (const nodeId of Object.keys(node.nodesInRadius[effectiveRadiusIndex])) {
                  if (!env.allocNodes[nodeId]) {
                    env.extraRadiusNodeList[nodeId] = env.spec.nodes[nodeId];
                  }
                }
              }
            }
            for (const funcData of (override && override.extraJewelFuncs ? override.extraJewelFuncs.List({ item: item }, 'ExtraJewelFunc') : [])) {
              let radius: any;
              for (const [index, radiusData] of (data.jewelRadius as any[]).entries()) {
                if (funcData.radius === radiusData.label) {
                  radius = index + 1; // radius indices start at 1, like item.jewelRadiusIndex
                  break;
                }
              }
              env.radiusJewelList.push({
                nodes: (node.nodesInRadius && node.nodesInRadius[radius]) || {},
                func: funcData.func,
                type: funcData.type,
                item: item,
                nodeId: slot.nodeId,
                attributes: (node.attributesInRadius && node.attributesInRadius[radius]) || {},
                data: {},
              });
              if (funcData.type !== 'Self' && node.nodesInRadius) {
                // Add nearby unallocated nodes to the extra node list
                for (const nodeId of Object.keys(node.nodesInRadius[radius])) {
                  if (!env.allocNodes[nodeId]) {
                    env.extraRadiusNodeList[nodeId] = env.spec.nodes[nodeId];
                  }
                }
              }
            }
          }
        }
      }
      items[slotName] = item;
    }

    for (const rad of env.radiusJewelList) {
      const effect = getCorruptedJewelEffect(env, rad.item, env.spec.nodes[rad.nodeId]);
      if (effect !== 0) {
        rad.effectScale = 1 + effect;
        rad.jewelHash = String(rad.jewelHash ?? getHashFromString(rad.item.modSource + rad.item.raw)) + ':' + tostring(rad.effectScale);
      }
    }

    if (!env.configInput.ignoreItemDisablers) {
      const itemDisabled: Record<string, any> = {};
      const itemDisablers: Record<string, any> = {};
      if (modDB.Flag(undefined, 'CanNotUseHelm')) {
        itemDisabled['Helmet'] = { disabled: true, size: 1 };
      }
      for (const slot of build.itemsTab.orderedSlots) {
        const slotName: string = slot.slotName;
        if (items[slotName]) {
          const srcList = items[slotName].GetActiveModListForSlotNum(slot.slotNum, canUseBonded);
          for (const mod of srcList) {
            // checks if it disables another slot
            for (const tag of mod.tags) {
              if (tag.type === 'DisablesItem') {
                // e.g. Tincture in Flask 5 while using a Micro-Distillery Belt
                if (tag.excludeItemType && items[tag.slotName] && items[tag.slotName].type === tag.excludeItemType) {
                  break;
                }
                itemDisablers[slotName] = tag.slotName;
                itemDisabled[tag.slotName] = slotName;
                break;
              }
            }
          }
        }
      }
      const visited: Record<string, boolean> = {};
      const trueDisabled: Record<string, boolean> = {};
      for (let slot of Object.keys(itemDisablers) as any[]) {
        if (!visited[slot]) {
          // find chain start
          const curChain: Record<string, boolean> = { slot: true }; // the key is the word "slot", as in the Lua
          while (itemDisabled[slot]) {
            slot = itemDisabled[slot];
            if (curChain[slot]) break; // detect cycles
            curChain[slot] = true;
          }

          // step through the chain of disabled items, disabling every other one
          do {
            visited[slot] = true;
            slot = itemDisablers[slot];
            if (!slot) break;
            visited[slot] = true;
            trueDisabled[slot] = true;
            slot = itemDisablers[slot];
          } while (!(!slot || visited[slot]));
        }
      }
      for (const slot of Object.keys(trueDisabled)) {
        delete items[slot];
      }
    }

    env.itemSlotIndex = new Map<any, number>();
    const charmEmpowerments: Record<string, string> = {};
    for (const slot of build.itemsTab.orderedSlots) {
      const slotName: string = slot.slotName;
      let item: any = items[slotName];
      const node = slot.nodeId ? env.spec.nodes[slot.nodeId] : undefined;
      if (item) {
        const slotIndex = Number(slotName.match(/\d+/)?.[0] ?? 0);
        // Repeated flasks/charms keep their earliest active slot.
        if (!(env.flasks.has(item) || env.charms.has(item))) {
          env.itemSlotIndex.set(item, slotIndex);
        } else if (slot.active) {
          env.itemSlotIndex.set(item, m_min(env.itemSlotIndex.get(item), slotIndex));
        }
      }
      if (item && item.type === 'Flask') {
        if (slot.active) {
          env.flasks.set(item, true);
        }
        if (item.base.subType === 'Life') {
          const highestLifeRecovery = env.itemModDB.multipliers['LifeFlaskRecovery'] ?? 0;
          if (item.flaskData.lifeTotal > highestLifeRecovery) {
            env.itemModDB.multipliers['LifeFlaskRecovery'] = item.flaskData.lifeTotal;
          }
        }
        env.itemModDB.multipliers[item.base.subType + slotName.replaceAll(' ', '') + 'MaxCharges'] = item.flaskData.chargesMax;
        item = undefined;
      } else if (item && item.type === 'Charm') {
        env.equippedCharms.set(item, true);
        if (slot.active) {
          env.charms.set(item, true);
        }
        const isUnique = item.rarity === 'UNIQUE' || item.rarity === 'RELIC';
        const charmEmpowermentKey: string | undefined = isUnique ? item.title ?? item.baseName : item.baseName;
        if (truthy(charmEmpowermentKey)) {
          charmEmpowerments[charmEmpowermentKey!.toLowerCase()] = charmEmpowermentKey!;
        }
        item = undefined;
      }
      let scale = 1;
      // unequips Jewel if parentSlot providing the socket is removed
      if (item && item.type === 'Jewel' && slot.parentSlot) {
        // Check if the item in the parent slot has enough Jewel Sockets
        const parentItem = env.player.itemList[slot.parentSlot.slotName];
        const parentSlotHidden = slot.parentSlot.slotName === 'Ring 3' && !(modDB.Flag(undefined, 'AdditionalRingSlot') || nodesModsList.Flag(undefined, 'AdditionalRingSlot'));
        if (parentSlotHidden || !parentItem || parentItem.jewelSocketCount < slot.slotNum) {
          item = undefined;
        } else {
          scale = parentItem.socketedJewelEffectModifier;
          const socketedVar = item.baseName.replaceAll(' ', '') + 'SocketedIn' + slot.parentSlot.slotName;
          env.itemModDB.multipliers[socketedVar] = (env.itemModDB.multipliers[socketedVar] ?? 0) + 1;
        }
      }
      if (slot.nodeId && item && item.type === 'Jewel' && item.jewelData && truthy(item.jewelData.jewelIncEffectFromClassStart) && !(node && node.sinister)) {
        if (node && truthy(node.distanceToClassStart)) {
          scale = scale + node.distanceToClassStart * (item.jewelData.jewelIncEffectFromClassStart / 100);
        }
      }

      let addSourceSlotNum = false;
      if (slot.nodeId && item && item.type === 'Jewel') {
        if (node && node.containJewelSocket) {
          addSourceSlotNum = true;
          const inc = node.modList.Sum('INC', undefined, 'SocketedJewelEffect');
          scale = scale + inc / 100;
        }
      }

      if (item) {
        env.player.itemList[slotName] = item;
        // Merge mods for this item
        let srcList: any[] = item.GetActiveModListForSlotNum(slot.slotNum, canUseBonded);
        const corruptedJewelEffect = slot.nodeId ? getCorruptedJewelEffect(env, item, node) : 0;

        // Remove Spirit Base if CannotGainSpiritFromEquipment flag is true
        if (nodesModsList.Flag(undefined, 'CannotGainSpiritFromEquipment')) {
          srcList = copyTable(srcList, true);
          for (let index = srcList.length - 1; index >= 0; index--) {
            const mod = srcList[index];
            if (mod.name === 'Spirit' && mod.type === 'BASE') {
              srcList.splice(index, 1);
            }
          }
        }

        if (addSourceSlotNum) {
          srcList = copyTable(srcList, false);
          for (const mod of srcList) {
            mod.sourceSlotNum = slot.slotNum;
          }
        }

        if (item.requirements && !accelerate.requirementsItems) {
          env.requirementsTableItems.push({
            source: 'Item',
            sourceItem: item,
            sourceSlot: slotName,
            Str: item.requirements.strMod,
            Dex: item.requirements.dexMod,
            Int: item.requirements.intMod,
          });
        }
        // Rune / Soul Core / Idol Sockets
        let socketed = 0;
        for (let i = 0; i < item.itemSocketCount; i++) {
          const runeName = item.runes[i];
          if (truthy(runeName) && runeName !== 'None') {
            augmentCounts[item.runes[i]] = (augmentCounts[item.runes[i]] ?? 0) + 1;
            socketed = socketed + 1;
            // Track Idols vs non-Idol augments (Runes + Soul Cores) across all equipment
            const runeData = data.itemMods.Runes[runeName];
            let augType: any;
            if (runeData) {
              for (const baseEntry of Object.values<any>(runeData)) {
                if (baseEntry && typeof baseEntry === 'object' && baseEntry.type) {
                  augType = baseEntry.type;
                  break;
                }
              }
            }
            if (augType === 'Idol') {
              env.itemModDB.multipliers['IdolsInEquipment'] = (env.itemModDB.multipliers['IdolsInEquipment'] ?? 0) + 1;
            } else if (augType) {
              env.itemModDB.multipliers['NonIdolAugmentsInEquipment'] = (env.itemModDB.multipliers['NonIdolAugmentsInEquipment'] ?? 0) + 1;
            }
          }
        }
        env.itemModDB.multipliers['RunesSocketedIn' + slotName] = socketed;

        if (item.type === 'Jewel' && item.base.subType === 'Abyss') {
          // Update Abyss Jewel conditions/multipliers
          const cond = 'Have' + item.baseName.replaceAll(' ', '');
          if (!env.itemModDB.conditions[cond]) {
            env.itemModDB.conditions[cond] = true;
            env.itemModDB.multipliers['AbyssJewelType'] = (env.itemModDB.multipliers['AbyssJewelType'] ?? 0) + 1;
          }
          if (slot.parentSlot) {
            env.itemModDB.conditions[cond + 'In' + slot.parentSlot.slotName] = true;
          }
          env.itemModDB.multipliers['AbyssJewel'] = (env.itemModDB.multipliers['AbyssJewel'] ?? 0) + 1;
          if (item.rarity === 'NORMAL') env.itemModDB.multipliers['NormalAbyssJewels'] = (env.itemModDB.multipliers['NormalAbyssJewels'] ?? 0) + 1;
          if (item.rarity === 'MAGIC') env.itemModDB.multipliers['MagicAbyssJewels'] = (env.itemModDB.multipliers['MagicAbyssJewels'] ?? 0) + 1;
          if (item.rarity === 'RARE') env.itemModDB.multipliers['RareAbyssJewels'] = (env.itemModDB.multipliers['RareAbyssJewels'] ?? 0) + 1;
          if (item.rarity === 'UNIQUE' || item.rarity === 'RELIC') env.itemModDB.multipliers['UniqueAbyssJewels'] = (env.itemModDB.multipliers['UniqueAbyssJewels'] ?? 0) + 1;
          env.itemModDB.multipliers[item.baseName.replaceAll(' ', '')] = (env.itemModDB.multipliers[item.baseName.replaceAll(' ', '')] ?? 0) + 1;
        }
        let wandEffect: number | undefined;
        if (item.type === 'Wand') {
          const inc = nodesModsList.Sum('INC', undefined, 'EffectOfBonusesFromWand') + modDB.Sum('INC', undefined, 'EffectOfBonusesFromWand');
          wandEffect = (1 + inc / 100) * nodesModsList.More(undefined, 'EffectOfBonusesFromWand') * modDB.More(undefined, 'EffectOfBonusesFromWand');
        }

        if (item.type === 'Amulet' && env.allocNodes[39935] && env.allocNodes[39935].dn === 'Necromantic Talisman') {
          // Special handling for Necromantic Talisman
          env.talismanModList = new ModList();
          for (const mod of srcList) {
            // add all Amulet mods (no more need to exclude for 'gems socketed in' mods)
            env.talismanModList.ScaleAddMod(mod, scale);
          }
        } else if ((slotName === 'Weapon 1' || slotName === 'Weapon 2') && modDB.conditions['AffectedByEnergyBlade']) {
          const previousItem = env.player.itemList[slotName];
          const type = previousItem && previousItem.weaponData && previousItem.weaponData[0].type;
          const info = env.data.weaponTypeInfo[type];
          if (info && type !== 'Bow') {
            const name = info.oneHand ? 'Energy Blade One Handed' : 'Energy Blade Two Handed';
            const item: any = new Item();
            item.name = name;
            item.base = data.getItemBase(name);
            item.baseName = name;
            item.classRequirementModLines = [];
            item.buffModLines = [];
            item.enchantModLines = [];
            item.implicitModLines = [];
            item.explicitModLines = [];
            item.quality = 0;
            item.rarity = 'NORMAL';
            if (item.baseName.implicit) { // baseName is a string, so this never holds, as in the Lua
              let implicitIndex = 0;
              for (const line of item.baseName.implicit.match(/[^\n]+/g) ?? []) {
                const [modList, extra] = parseMod(line);
                item.implicitModLines.push({ line: line, extra: extra, modList: modList || [], modTags: (item.baseName.implicitModTypes && item.baseName.implicitModTypes[implicitIndex]) || [] });
                implicitIndex = implicitIndex + 1;
              }
            }
            item.NormaliseQuality();
            item.BuildAndParseRaw();
            item.sockets = previousItem.sockets;
            item.itemSocketCount = previousItem.itemSocketCount;
            env.player.itemList[slotName] = item;
          } else {
            env.itemModDB.ScaleAddList(srcList, scale);
          }
        } else if (slotName === 'Weapon 1' && item.name === 'The Iron Mass, Gladius') {
          // Special handling for The Iron Mass
          env.theIronMass = new ModList();
          for (const mod of srcList) {
            // Filter out mods that apply to socketed gems, or which add supports
            let add = true;
            for (const tag of mod.tags) {
              if (tag.type === 'SocketedIn') {
                add = false;
                break;
              }
            }
            if (add) {
              env.theIronMass.ScaleAddMod(mod, scale);
            }
            // Add all the stats to player as well
            env.itemModDB.ScaleAddMod(mod, scale);
          }
        } else if (slotName === 'Weapon 1' && item.grantedSkills[0] && item.grantedSkills[0].skillId === 'UniqueAnimateWeapon') {
          // Special handling for The Dancing Dervish
          env.weaponModList1 = new ModList();
          for (const mod of srcList) {
            // Filter out mods that apply to socketed gems, or which add supports
            let add = true;
            for (const tag of mod.tags) {
              if (tag.type === 'SocketedIn') {
                add = false;
                break;
              }
            }
            if (add) {
              env.weaponModList1.ScaleAddMod(mod, scale);
            } else {
              env.itemModDB.ScaleAddMod(mod, scale);
            }
          }
        } else if (wandEffect !== undefined && wandEffect !== 1) {
          const combinedList = new ModList();
          for (const mod of srcList) {
            combinedList.MergeMod(mod);
          }
          env.itemModDB.ScaleAddList(combinedList.list, scale * wandEffect);
        } else if (item.type === 'Focus' && calcLib.mod(nodesModsList, undefined, 'EffectOfBonusesFromFocus') !== 1) {
          scale = calcLib.mod(nodesModsList, undefined, 'EffectOfBonusesFromFocus') - 1;
          const combinedList = new ModList();
          for (const mod of srcList) {
            combinedList.MergeMod(mod);
          }
          const scaledList = new ModList();
          scaledList.ScaleAddList(combinedList.list, scale);
          for (const mod of scaledList.list) {
            combinedList.MergeMod(mod, true);
          }
          env.itemModDB.AddList(combinedList.list);
        } else if (item.name.includes("Kalandra's Touch")) {
          // Reset mult counters since they don't work for kalandra
          if (item['corrupted']) {
            env.itemModDB.multipliers['CorruptedItem'] = (env.itemModDB.multipliers['CorruptedItem'] ?? 0) - 1;
          } else {
            env.itemModDB.multipliers['NonCorruptedItem'] = (env.itemModDB.multipliers['NonCorruptedItem'] ?? 0) + 1;
          }
          const otherRing = slotName === 'Ring 1' ? items['Ring 2'] : slotName === 'Ring 2' ? items['Ring 1'] : undefined;
          if (otherRing && !otherRing.name.includes("Kalandra's Touch")) {
            skip_mod: for (const mod of otherRing.modList ?? otherRing.slotModList[slot.slotNum - 1] ?? []) {
              // Filter out SocketedIn type mods
              for (const tag of mod.tags) {
                if (tag.type === 'SocketedIn') {
                  continue skip_mod;
                }
              }

              const modCopy: any = copyTable(mod);
              setSource(modCopy, item.modSource);
              env.itemModDB.ScaleAddMod(modCopy, scale);
            }
            // Adjust multipliers based on other ring
            if (item['corrupted']) {
              env.itemModDB.multipliers['CorruptedItem'] = (env.itemModDB.multipliers['CorruptedItem'] ?? 0) + 1;
            } else {
              env.itemModDB.multipliers['NonCorruptedItem'] = (env.itemModDB.multipliers['NonCorruptedItem'] ?? 0) - 1;
            }
          }

          // Only ExtraSkill implicit mods work (none should but this is likely an in game bug)
          for (const mod of srcList) {
            if (mod.name === 'ExtraSkill') {
              env.itemModDB.ScaleAddMod(mod, scale);
            }
          }
        } else if (corruptedJewelEffect !== 0) {
          scale = scale + corruptedJewelEffect;
          const combinedList = new ModList();
          for (const mod of srcList) {
            combinedList.MergeMod(mod);
          }
          env.itemModDB.ScaleAddList(combinedList.list, scale);
        } else {
          env.itemModDB.ScaleAddList(srcList, scale);
        }
        // set conditions on restricted items
        if (item.classRestriction) {
          env.itemModDB.conditions[item.title.replaceAll(' ', '')] = item.classRestriction;
        }
        if (truthy(item.charmLimit)) {
          env.itemModDB.NewMod('CharmLimit', 'BASE', item.charmLimit, item.modSource);
        }
        if (truthy(item.spiritValue) && !nodesModsList.Flag(undefined, 'CannotGainSpiritFromEquipment')) {
          env.itemModDB.NewMod('Spirit', 'BASE', item.spiritValue, item.modSource);
        }
        if (item.type !== 'Jewel' && item.type !== 'Flask' && item.type !== 'Charm') {
          // Update item counts
          let key: string;
          if (item.rarity === 'UNIQUE' || item.rarity === 'RELIC') {
            key = 'UniqueItem';
          } else if (item.rarity === 'RARE') {
            key = 'RareItem';
          } else if (item.rarity === 'MAGIC') {
            key = 'MagicItem';
          } else {
            key = 'NormalItem';
          }
          env.itemModDB.multipliers[key] = (env.itemModDB.multipliers[key] ?? 0) + 1;
          env.itemModDB.conditions[key + 'In' + slotName] = true;
          if (item['corrupted']) {
            env.itemModDB.multipliers['CorruptedItem'] = (env.itemModDB.multipliers['CorruptedItem'] ?? 0) + 1;
          } else {
            env.itemModDB.multipliers['NonCorruptedItem'] = (env.itemModDB.multipliers['NonCorruptedItem'] ?? 0) + 1;
          }

          const typeKey = item.type.replaceAll(' ', '').replace(/.+Handed/g, '') + 'Item';
          env.itemModDB.multipliers[typeKey] = (env.itemModDB.multipliers[typeKey] ?? 0) + 1;
          // Affinities count each item once per tag
          const itemTags: Record<string, boolean> = {};
          for (const modLines of [item.implicitModLines, item.explicitModLines]) {
            for (const modLine of modLines) {
              if (item.CheckModLineVariant(modLine)) {
                for (const tag of modLine.modTags || []) {
                  itemTags[tag] = true;
                }
              }
            }
          }
          for (const tag of Object.keys(itemTags)) {
            env.itemModDB.multipliers['AffinityItem' + tag] = (env.itemModDB.multipliers['AffinityItem' + tag] ?? 0) + 1;
          }
          for (const resist of ['Fire', 'Cold', 'Lightning', 'Chaos']) {
            if (itemHasResistModifier(item, resist)) {
              env.itemModDB.multipliers[resist + 'ResistModItem'] = (env.itemModDB.multipliers[resist + 'ResistModItem'] ?? 0) + 1;
            }
          }
        }
      }
    }
    env.charmEmpowerments = charmEmpowerments;
    // Empowerments are attributed to the thing giving the flag
    let wildwoodSource: any;
    for (const modStore of [env.itemModDB, env.modDB, nodesModsList]) {
      const flagSource = modStore.Tabulate('FLAG', undefined, 'WildwoodEmpowermentsFromCharms')[0];
      if (flagSource) {
        wildwoodSource = flagSource.mod.source;
        break;
      }
    }
    if (truthy(wildwoodSource)) {
      for (const name of Object.keys(charmEmpowerments)) {
        for (const line of data.charmEmpowerments[name] || []) {
          const [modList, extra] = parseMod(line);
          if (modList && !truthy(extra)) {
            for (const mod of modList as any[]) {
              env.itemModDB.AddMod(setSource(mod, wildwoodSource));
            }
          }
        }
      }
    }
    if (override.toggleFlask) {
      if (env.flasks.has(override.toggleFlask)) {
        env.flasks.delete(override.toggleFlask);
      } else {
        env.flasks.set(override.toggleFlask, true);
      }
    }
    if (override.toggleCharm) {
      if (env.charms.has(override.toggleCharm)) {
        env.charms.delete(override.toggleCharm);
      } else {
        env.charms.set(override.toggleCharm, true);
      }
    }
    const augmentLimits: Record<string, { count: number; max: number; names: string[] }> = {};
    for (const [augmentName, count] of Object.entries(augmentCounts)) {
      const dbAugment = data.itemMods.Runes[augmentName] || {};
      const dbMod = Object.values<any>(dbAugment)[0];
      if (dbMod && truthy(dbMod.limit)) {
        let limit = augmentLimits[dbMod.limitId ?? augmentName];
        if (!limit) {
          limit = { count: 0, max: dbMod.limit, names: [] };
          augmentLimits[dbMod.limitId ?? augmentName] = limit;
        }
        limit.count += count;
        limit.names.push(augmentName);
      }
    }
    for (const limit of Object.values(augmentLimits)) {
      if (limit.count > limit.max && env.build.calcsTab.mainEnv) {
        limit.names.sort();
        env.build.calcsTab.mainEnv.itemWarnings.augmentLimitWarning = env.build.calcsTab.mainEnv.itemWarnings.augmentLimitWarning || [];
        env.build.calcsTab.mainEnv.itemWarnings.augmentLimitWarning.push(limit.names.join(', '));
      }
    }
  }

  // Merge env.itemModDB with env.ModDB
  mergeDB(env.modDB, env.itemModDB);

  // Add granted passives (e.g., amulet anoints)
  if (!accelerate.nodeAlloc) {
    for (const passive of env.modDB.List(undefined, 'GrantedPassive')) {
      for (const node of env.spec.ResolveGrantedPassiveNodes(passive)) {
        if (node && (!override.removeNodes || !override.removeNodes.has(node.id))) {
          addGrantedPassiveNode(env, node);
        }
      }
    }
  }

  // Add granted ascendancy node (e.g., Forbidden Flame/Flesh combo)
  const matchedName: Record<string, { side: any; matched: boolean }> = {};
  for (const ascTbl of env.modDB.List(undefined, 'GrantedAscendancyNode')) {
    const name = ascTbl.name;
    if (matchedName[name] && matchedName[name].side !== ascTbl.side && matchedName[name].matched === false) {
      matchedName[name].matched = true;
      const node = env.spec.tree.ascendancyMap[name];
      if (node && (!override.removeNodes || !override.removeNodes.has(node.id))) {
        if (env.itemModDB.conditions['ForbiddenFlesh'] === env.spec.curClassName && env.itemModDB.conditions['ForbiddenFlame'] === env.spec.curClassName) {
          env.allocNodes[node.id] = node;
          env.grantedPassives[node.id] = true;
        }
      }
    } else {
      matchedName[name] = { side: ascTbl.side, matched: false };
    }
  }

  // Merge modifiers for allocated passives
  env.modDB.AddList(buildModListForNodeList(env, env.allocNodes, true).list);

  if (!override || (override && !override.extraJewelFuncs)) {
    // Copy so that the caller's table does not keep this environment alive through the actor
    override = copyTable(override || {}, true);
    override.extraJewelFuncs = new ModList();
    override.extraJewelFuncs.actor = env.player;
    for (const mod of env.modDB.Tabulate('LIST', undefined, 'ExtraJewelFunc')) {
      override.extraJewelFuncs.AddMod(mod.mod);
    }
    if (override.extraJewelFuncs.list.length > 0) {
      return initEnv(build, mode, override, specEnv);
    }
  }

  if (env.player.itemList['Weapon 2'] && env.player.itemList['Weapon 2'].type === 'Quiver') {
    const quiverEffectMod = env.modDB.Sum('INC', undefined, 'EffectOfBonusesFromQuiver') / 100;
    const modList = env.player.itemList['Weapon 2'].GetActiveModListForSlotNum(2, canUseBonded);
    for (const mod of modList) {
      const modCopy: any = copyTable(mod);
      modCopy.source = 'Many Sources:' + colorCodes.SOURCE + tostring(quiverEffectMod * 100) + '% Quiver Bonus Effect';
      modDB.ScaleAddMod(modCopy, quiverEffectMod);
    }
  }

  if (env.player.itemList['Amulet'] && env.player.itemList['Amulet'].type === 'Amulet') {
    const amuletEffectMod = env.modDB.Sum('INC', undefined, 'EffectOfBonusesFromAmulet') / 100;
    const modList = env.player.itemList['Amulet'].GetActiveModListForSlotNum(undefined, canUseBonded);
    for (const mod of modList) {
      const modCopy: any = copyTable(mod);
      modCopy.source = 'Many Sources:' + colorCodes.SOURCE + tostring(amuletEffectMod * 100) + '% Amulet Bonus Effect';
      modDB.ScaleAddMod(modCopy, amuletEffectMod);
    }
  }

  // Find skills granted by tree nodes
  if (!accelerate.nodeAlloc) {
    for (const node of Object.values<any>(env.allocNodes)) {
      if (node.grantedSkills) {
        for (const skill of node.grantedSkills) {
          const grantedSkill: any = copyTable(skill);
          grantedSkill.sourceNode = node;
          env.grantedSkillsNodes.push(grantedSkill);
        }
      }
    }
  }

  // Merge Granted Skills Tables
  env.grantedSkills = tableConcat(env.grantedSkillsNodes, env.grantedSkillsItems);

  const virtuousMoteSkillCount: Record<string, number> = (accelerate.skills && env.virtuousMoteSkillCount) || { Str: 3, Dex: 3, Int: 3 };
  const virtuousMoteSkillCounted = new Set<any>();

  if (!accelerate.skills) {
    if (env.mode === 'MAIN') {
      // Keep all sets available, independently of the Items tab's selected set.
      for (let set = 1; set <= build.itemsTab.GetWeaponSetCount(env.modDB); set++) {
        const slots = defaultAttackSlots[set - 1];
        const mainItem = build.itemsTab.items[build.itemsTab.slots[slots[0]].selItemId];
        const offItem = build.itemsTab.items[build.itemsTab.slots[slots[1]].selItemId];
        const [mainSkills, offSkills, mainDisplay, offDisplay] = itemLib.getDefaultSkills(mainItem, offItem) as any;
        for (const [hand, slot] of slots.entries()) {
          const gems: any[] = hand === 0 ? mainSkills : offSkills;
          for (const gemData of gems) {
            if (gemData) {
              // Dual-wield Parry belonged to the off-hand item, even though the pair grants it in slot 1.
              const fromOffHand = offDisplay && offDisplay.gem === gemData;
              const legacyItem = (fromOffHand && offItem) || (mainDisplay && mainDisplay.gem === gemData && mainItem);
              env.grantedSkills.push({
                skillId: gemData.grantedEffectId, nameSpec: gemData.name, slotName: slot, source: 'Default Attack',
                // Older builds keyed implicit grants by item and parsed every Parry as the two-handed variant.
                legacySource: legacyItem ? legacyItem.modSource : undefined,
                legacySlot: fromOffHand ? slots[1] : slot,
                legacySkillId: gemData.name === 'Parry' ? 'ParrySwordTwoHandPlayer' : undefined,
                level: getGrantedSkillLevel(gemData, gemData.naturalMaxLevel, build.characterLevel),
              });
            }
          }
        }
      }
      // Process extra skills granted by items or tree nodes
      // Lua wipes and reuses tempTable1 here; it is keyed by socket group, so it is a Map
      const markList: Map<any, boolean> = (setupState.tempTable1 = new Map<any, boolean>());
      let mainGroup = build.skillsTab.socketGroupList[build.mainSocketGroup - 1];
      let calcsGroup = build.skillsTab.socketGroupList[build.calcsTab.input.skill_number - 1];
      const mergedGroups = new Set<any>();
      const removedSocketGroupList: Record<string, any> = build.skillsTab.skillSets[build.skillsTab.activeSkillSetId].removedSocketGroupList;
      let legacySupportGroups: Record<string, any[]> | undefined;
      for (const socketGroup of build.skillsTab.socketGroupList) {
        if (!truthy(socketGroup.source) && truthy(socketGroup.slot)) {
          legacySupportGroups = legacySupportGroups || {};
          legacySupportGroups[socketGroup.slot] = legacySupportGroups[socketGroup.slot] || [];
          legacySupportGroups[socketGroup.slot].push(socketGroup);
        }
      }
      let migratedLegacyGroups: Map<any, boolean> | undefined;
      for (const grantedSkill of env.grantedSkills) {
        if (grantedSkill.sourceNode) {
          const grantedEffect = data.skills[grantedSkill.skillId];
          const gemData = data.gems[gemForSkill(grantedEffect)];
          grantedSkill.level = getGrantedSkillLevel(gemData, gemData.naturalMaxLevel, build.characterLevel);
        }
        let normalizedSkillLevel: number | undefined;
        // Check if a matching group already exists
        let group: any, legacyGroup: any;
        for (const socketGroup of build.skillsTab.socketGroupList) {
          const gemInstance = socketGroup.gemList[0];
          if (gemInstance && truthy(grantedSkill.legacySource) && socketGroup.source === grantedSkill.legacySource && socketGroup.slot === grantedSkill.legacySlot
            && ((grantedSkill.legacySkillId && gemInstance.skillId === grantedSkill.legacySkillId) || (grantedSkill.source === 'Default Attack' && gemInstance.skillId === grantedSkill.skillId))) {
            legacyGroup = legacyGroup || socketGroup;
          } else if (gemInstance && gemInstance.skillId === grantedSkill.skillId) {
            if (socketGroup.slot === grantedSkill.slotName && socketGroup.source === grantedSkill.source) {
              group = socketGroup;
            } else if (!legacyGroup && !markList.get(socketGroup) && !truthy(socketGroup.source)
              && (grantedSkill.source !== 'Default Attack' || build.skillsTab.IsSocketGroupInAllWeaponSets(socketGroup)
                || build.skillsTab.GetSocketGroupWeaponSet(socketGroup) === build.itemsTab.slots[grantedSkill.slotName].weaponSet)) {
              let matchingLevel = grantedSkill.source === 'Default Attack' || gemInstance.level === grantedSkill.level;
              if (!matchingLevel) {
                normalizedSkillLevel = normalizedSkillLevel ?? getNormalizedSkillLevel(grantedSkill);
                matchingLevel = gemInstance.level === normalizedSkillLevel;
              }
              const grantedEffect = gemInstance.grantedEffect || (gemInstance.gemData && gemInstance.gemData.grantedEffect);
              if (matchingLevel && grantedEffect && ((grantedSkill.sourceItem && grantedEffect.fromItem) || (grantedSkill.sourceNode && grantedEffect.fromTree)
                || grantedSkill.source === 'Default Attack')) {
                legacyGroup = socketGroup;
              }
            }
          }
        }
        if (group && legacyGroup) {
          // Older dual-wield builds could contain both the item grant and the paired default.
          if (truthy(legacyGroup.source) && isGrantedSkillGroupCustomized(build, group)) {
            [group, legacyGroup] = [legacyGroup, group];
          }
          // Keep the user's group, including its settings and any other active gems.
          for (let index = 1; index < group.gemList.length; index++) {
            if (!socketGroupHasGem(legacyGroup, group.gemList[index])) {
              legacyGroup.gemList.push(copyTable(group.gemList[index], true));
            }
          }
          mergedGroups.add(group);
          if (mainGroup === group) mainGroup = legacyGroup;
          if (calcsGroup === group) calcsGroup = legacyGroup;
          if (build.skillsTab.displayGroup === group) build.skillsTab.displayGroup = legacyGroup;
        }
        group = legacyGroup || group;
        if (group) {
          markList.set(group, true);
        }
        if (!group) {
          let removedKey = getGrantedSkillGroupKey(grantedSkill.source, grantedSkill.slotName, grantedSkill.skillId);
          if (truthy(grantedSkill.legacySource) && !removedSocketGroupList[removedKey]) {
            removedKey = getGrantedSkillGroupKey(grantedSkill.legacySource, grantedSkill.legacySlot, grantedSkill.skillId);
            if (grantedSkill.legacySkillId && !removedSocketGroupList[removedKey]) {
              removedKey = getGrantedSkillGroupKey(grantedSkill.legacySource, grantedSkill.legacySlot, grantedSkill.legacySkillId);
            }
          }
          const cachedState = removedSocketGroupList[removedKey];
          if (cachedState) {
            delete removedSocketGroupList[removedKey];
            group = cachedState;
            group.gemList.unshift({ skillId: grantedSkill.skillId, nameSpec: grantedSkill.nameSpec });
            build.skillsTab.socketGroupList.push(group);
            markList.set(group, true);
          }
        }
        if (!group) {
          // Create a new group for this skill
          group = { label: '', enabled: true, gemList: [], source: grantedSkill.source, slot: grantedSkill.slotName };
          const effect = data.skills[grantedSkill.skillId];
          if (effect && effect.skillTypes[SkillType.MultipleReservation]) {
            const stats: any = calcLib.buildSkillInstanceStats({ level: grantedSkill.level, quality: 0 }, effect, effect.statSets[0]);
            // Start with the requested number of minions without reserving extra Spirit.
            if (truthy(stats.skill_desired_initial_amount) && truthy(stats.first_X_minions_have_0_base_spirit_reservation)) {
              group.groupCount = m_min(stats.skill_desired_initial_amount, stats.first_X_minions_have_0_base_spirit_reservation);
            }
          }
          build.skillsTab.socketGroupList.push(group);
          markList.set(group, true);
        }

        // Update the group
        group.source = grantedSkill.source;
        group.slot = grantedSkill.slotName;
        group.sourceItem = grantedSkill.sourceItem;
        group.sourceNode = grantedSkill.sourceNode;
        const activeGemInstance: any = group.gemList[0] || {
          skillId: grantedSkill.skillId,
          nameSpec: grantedSkill.nameSpec,
        };
        activeGemInstance.fromItem = truthy(grantedSkill.sourceItem) || grantedSkill.source === 'Default Attack';
        activeGemInstance.fromTree = truthy(grantedSkill.sourceNode);
        activeGemInstance.sourceLevel = grantedSkill.sourceItem ? grantedSkill.level : undefined;
        activeGemInstance.skillId = grantedSkill.skillId;
        activeGemInstance.gemId = undefined;
        activeGemInstance.level = grantedSkill.level;
        activeGemInstance.quality = 0;
        activeGemInstance.enabled = true;
        activeGemInstance.count = 1;
        activeGemInstance.corrupted = false;
        activeGemInstance.corruptLevel = 0;
        activeGemInstance.enableGlobal1 = true;
        activeGemInstance.enableGlobal2 = true;
        activeGemInstance.noSupports = grantedSkill.noSupports;
        group.noSupports = grantedSkill.noSupports;
        activeGemInstance.noReservation = grantedSkill.noReservation;
        activeGemInstance.triggered = grantedSkill.triggered;
        activeGemInstance.useDefaultCurseStats = grantedSkill.useDefaultCurseStats;
        activeGemInstance.triggerChance = grantedSkill.triggerChance;
        group.gemList[0] = activeGemInstance;
        // Equipment defaults can inherit supports from a different slot, such as off-hand Parry.
        const supportSlot = (grantedSkill.sourceItem && grantedSkill.slotName) || (grantedSkill.legacySource && grantedSkill.legacySlot);
        if (supportSlot && legacySupportGroups && legacySupportGroups[supportSlot]) {
          migratedLegacyGroups = migratedLegacyGroups || new Map<any, boolean>();
          migrateLegacySlotSupports(group, legacySupportGroups[supportSlot], migratedLegacyGroups);
        }
        build.skillsTab.ProcessSocketGroup(group);
      }
      if (migratedLegacyGroups) {
        for (const legacyGroup of migratedLegacyGroups.keys()) {
          legacyGroup.slot = undefined;
        }
      }

      if (env.explodeSources.length !== 0) {
        // Check if a matching group already exists
        let group: any;
        for (const socketGroup of build.skillsTab.socketGroupList) {
          if (socketGroup.source === 'Explode') {
            group = socketGroup;
            break;
          }
        }
        if (!group) {
          // Create a new group for this skill
          group = { label: 'On Kill Monster Explosion', enabled: true, gemList: [], source: 'Explode', noSupports: true };
          build.skillsTab.socketGroupList.push(group);
        }
        // Hack to remove duplicates
        const explodeBySource: Record<string, any> = {};
        for (const explodeSource of env.explodeSources) {
          explodeBySource[explodeSource.modSource ?? explodeSource.id] = explodeSource;
        }
        // Update the group
        group.explodeSources = explodeBySource;
        const gemsBySource: Record<string, any> = {};
        for (const gem of group.gemList) {
          if (gem.explodeSource) {
            gemsBySource[gem.explodeSource.modSource ?? gem.explodeSource.id] = gem;
          }
        }
        wipeTable(group.gemList);
        for (const explodeSource of Object.values(explodeBySource)) {
          let activeGemInstance: any;
          if (gemsBySource[explodeSource.modSource ?? explodeSource.id]) {
            activeGemInstance = gemsBySource[explodeSource.modSource ?? explodeSource.id];
          } else {
            activeGemInstance = {
              skillId: 'EnemyExplode',
              quality: 0,
              enabled: true,
              level: 1,
              triggered: true,
              explodeSource: explodeSource,
            };
          }
          group.gemList.push(activeGemInstance);
        }
        markList.set(group, true);
        build.skillsTab.ProcessSocketGroup(group);
      }

      {
        let hasThornsDamage = modDBHasThornsDamage(env.modDB);
        if (!hasThornsDamage) {
          for (const socketGroup of build.skillsTab.socketGroupList) {
            if (socketGroup.source !== 'Thorns' && socketGroup.enabled !== false) {
              for (const gem of socketGroup.gemList) {
                const grantedEffect = gem.enabled !== false && env.data.skills[gem.skillId];
                if (grantedEffect && grantedEffect.grantsThornsDamage) {
                  hasThornsDamage = true;
                  break;
                }
              }
            }
            if (hasThornsDamage) {
              break;
            }
          }
        }

        let group: any;
        for (const socketGroup of build.skillsTab.socketGroupList) {
          if (socketGroup.source === 'Thorns') {
            group = socketGroup;
            break;
          }
        }
        if (!hasThornsDamage) {
          if (group) {
            wipeTable(group.gemList);
          }
        } else {
          if (!group) {
            group = { label: 'Thorns', enabled: true, gemList: [], source: 'Thorns', noSupports: true };
            build.skillsTab.socketGroupList.push(group);
          }

          group.thornsSources = env.thornsSources;
          wipeTable(group.gemList);

          const activeGemInstance = {
            skillId: 'ThornsPlayer',
            quality: 0,
            enabled: true,
            level: 1,
            triggered: true,
          };
          group.gemList.push(activeGemInstance);
          markList.set(group, true);
          build.skillsTab.ProcessSocketGroup(group);
        }
      }

      // Remove any socket groups that no longer have a matching item
      let i = 1;
      while (build.skillsTab.socketGroupList[i - 1]) {
        const socketGroup = build.skillsTab.socketGroupList[i - 1];
        if (mergedGroups.has(socketGroup) || (truthy(socketGroup.source) && !markList.get(socketGroup))) {
          const removed = build.skillsTab.socketGroupList.splice(i - 1, 1)[0];
          const sourceGem = removed.gemList[0];
          if (!mergedGroups.has(socketGroup) && sourceGem && removed.source !== 'Explode' && removed.source !== 'Thorns') {
            const cachedState = cacheGrantedSkillGroupState(build, removed);
            if (cachedState) {
              removedSocketGroupList[getGrantedSkillGroupKey(removed.source, removed.slot, sourceGem.skillId)] = cachedState;
            }
          }
          if (build.skillsTab.displayGroup === socketGroup) {
            build.skillsTab.displayGroup = undefined;
          }
        } else {
          if (socketGroup === mainGroup) build.mainSocketGroup = i;
          if (socketGroup === calcsGroup) build.calcsTab.input.skill_number = i;
          i = i + 1;
        }
      }

      // Generated groups can become the selected main group, most notably when an
      // imported build contains only a skill granted by a swapped weapon. Restart
      // before weapon data and modifiers are consumed if that changes the context.
      if (!truthy(override.weaponSet)) {
        const resolvedMainSocketGroup = m_min(m_max(build.skillsTab.socketGroupList.length, 1), override.mainSocketGroup ?? build.mainSocketGroup);
        const resolvedGroup = build.skillsTab.socketGroupList[resolvedMainSocketGroup - 1];
        const resolvedWeaponSet = build.skillsTab.GetSocketGroupWeaponSet(resolvedGroup);
        if (resolvedMainSocketGroup !== env.mainSocketGroup || resolvedWeaponSet !== env.weaponSet) {
          build.mainSocketGroup = resolvedMainSocketGroup;
          const resolvedOverride: any = copyTable(override, true);
          resolvedOverride.mainSocketGroup = resolvedMainSocketGroup;
          resolvedOverride.weaponSet = resolvedWeaponSet;
          return initEnv(build, mode, resolvedOverride, specEnv);
        }
      }
    }

    // Get the weapon data tables for the equipped weapons
    env.player.weaponData1 = (env.player.itemList['Weapon 1'] && env.player.itemList['Weapon 1'].weaponData && env.player.itemList['Weapon 1'].weaponData[0]) || copyTable(env.data.unarmedWeaponData[env.classId]);
    if (env.player.weaponData1.countsAsDualWielding) {
      env.player.weaponData2 = env.player.itemList['Weapon 1'].weaponData[1];
    } else if (!env.player.itemList['Weapon 2']) {
      // Hollow Palm Technique
      if (!env.player.itemList['Weapon 1'] && env.modDB.mods.get('Keystone')) {
        for (const keystone of env.modDB.mods.get('Keystone')) {
          if (keystone.value === 'Hollow Palm Technique') {
            env.player.weaponData2 = copyTable(env.data.unarmedWeaponData[env.classId]);
            for (let i = 1; i <= 2; i++) {
              env.player['weaponData' + i].asThoughUsing = env.player['weaponData' + i].asThoughUsing || {};
              env.player['weaponData' + i].asThoughUsing['Quarterstaff'] = true;
            }
            env.player.modDB.conditions['HollowPalm'] = true; // Had to add condition here because it was otherwise not recognized correctly when "DisableSkill" is processed
            break;
          }
        }
      }
      // Facebreaker: Can Attack as though using a One Handed Mace while both of your hand slots are empty
      if (!env.player.itemList['Weapon 1'] && env.modDB.Flag(undefined, 'CanAttackAsOneHandMaceUnarmed')) {
        env.player.weaponData1.asThoughUsing = env.player.weaponData1.asThoughUsing || {};
        env.player.weaponData1.asThoughUsing['One Hand Mace'] = true;
      }
      if (!env.player.itemList['Weapon 1'] && env.modDB.Flag(undefined, 'UseFacebreakerItemDamage')) {
        env.player.weaponData1.FacebreakerItemDamage = true;
        for (const damageType of ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos']) {
          env.player.weaponData1['Facebreaker' + damageType + 'Min'] = env.modDB.Sum('BASE', undefined, 'Facebreaker' + damageType + 'Min');
          env.player.weaponData1['Facebreaker' + damageType + 'Max'] = env.modDB.Sum('BASE', undefined, 'Facebreaker' + damageType + 'Max');
        }
      }
      env.player.weaponData2 = env.player.weaponData2 || {};
    } else {
      env.player.weaponData2 = (env.player.itemList['Weapon 2'].weaponData && env.player.itemList['Weapon 2'].weaponData[1]) || {};
    }

    // Process supports and put them into the correct buckets
    env.crossLinkedSupportGroups = {};
    for (const mod of env.modDB.Tabulate('LIST', undefined, 'LinkedSupport')) {
      env.crossLinkedSupportGroups[mod.mod.sourceSlot] = env.crossLinkedSupportGroups[mod.mod.sourceSlot] || [];
      env.crossLinkedSupportGroups[mod.mod.sourceSlot].push(mod.value.targetSlotName);
    }

    // Under a slot name: a Map from socket group to its list of supports. Under a socket group without a slot: that list itself.
    const supportLists = new Map<any, any>();
    const groupCfgList: Record<string, Map<any, any>> = {};
    const processedSockets = new Map<any, boolean>();
    // granted effects normally refer to the global tables in data.skills,
    // which means that modifying them will do so permanently until the
    // client is restarted. this avoids that by mapping from the original
    // table to a modified table.
    const fromItemReplacements = new Map<any, any>();
    // Process support gems adding them to applicable support lists
    for (const [groupIndex, group] of build.skillsTab.socketGroupList.entries()) {
      const index = groupIndex + 1;
      group.usingSkillSet = build.skillsTab.GetSocketGroupWeaponSet(group);
      const sourceGem = group.gemList[0];
      if (sourceGem && sourceGem.fromItem && truthy(sourceGem.sourceLevel) && sourceGem.gemData && group.usingSkillSet === env.weaponSet) {
        const level = getGrantedSkillLevel(sourceGem.gemData, sourceGem.sourceLevel, build.characterLevel, env.modDB);
        if (sourceGem.level !== level) {
          sourceGem.level = level;
          const grantedEffect = sourceGem.gemData.grantedEffect;
          sourceGem.reqLevel = grantedEffect.levels[level].levelRequirement;
          sourceGem.reqStr = calcLib.getGemStatRequirement(sourceGem.reqLevel, sourceGem.gemData.reqStr, false);
          sourceGem.reqDex = calcLib.getGemStatRequirement(sourceGem.reqLevel, sourceGem.gemData.reqDex, false);
          sourceGem.reqInt = calcLib.getGemStatRequirement(sourceGem.reqLevel, sourceGem.gemData.reqInt, false);
        }
      }
      // if group is main skill or group is enabled
      if (index === env.mainSocketGroup || group.enabled) {
        const slotName: string | undefined = truthy(group.slot) ? baseWeaponSlotName(group.slot) : undefined;
        groupCfgList[slotName ?? 'noSlot'] = groupCfgList[slotName ?? 'noSlot'] || new Map<any, any>();
        if (!groupCfgList[slotName ?? 'noSlot'].get(group)) {
          groupCfgList[slotName ?? 'noSlot'].set(group, {
            slotName: slotName,
            propertyModList: env.modDB.Tabulate('LIST', { slotName: slotName }, 'GemProperty'),
          });
        }
        const groupCfg = groupCfgList[slotName ?? 'noSlot'].get(group);
        const propertyModList = groupCfg.propertyModList;
        const targetListList: any[][] = [];
        if (truthy(groupCfg.slotName)) {
          if (!supportLists.get(groupCfg.slotName)) supportLists.set(groupCfg.slotName, new Map<any, any[]>());
          if (!supportLists.get(groupCfg.slotName).get(group)) supportLists.get(groupCfg.slotName).set(group, []);
          targetListList.push(supportLists.get(groupCfg.slotName).get(group));
        } else {
          if (!supportLists.get(group)) supportLists.set(group, []);
          targetListList.push(supportLists.get(group));
        }

        // if not unique item that provides skills
        if (!truthy(group.source)) {
          // Add extra supports from the item this group is socketed in
          for (const value of env.modDB.List(groupCfg, 'ExtraSupport')) {
            let grantedEffect = env.data.skills[value.skillId];
            // Some skill gems share the same name as support gems, e.g. Barrage.
            // Since a support gem is expected here, if the first lookup returns a skill, then
            // prepending "Support" to the skillId will find the support version of the gem.
            if (grantedEffect && !grantedEffect.support) {
              grantedEffect = env.data.skills['Support' + value.skillId];
            }
            if (grantedEffect) {
              if (!fromItemReplacements.get(grantedEffect)) {
                const taggedGrantedEffect: any = copyTable(grantedEffect, true);
                taggedGrantedEffect.fromItem = true;
                fromItemReplacements.set(grantedEffect, taggedGrantedEffect);
              }
              grantedEffect = fromItemReplacements.get(grantedEffect);
              for (const targetList of targetListList) {
                targetList.push({
                  grantedEffect: grantedEffect,
                  gemData: env.data.gems[env.data.gemForBaseName[grantedEffect.name.toLowerCase()] ?? env.data.gemForBaseName[(grantedEffect.name + ' Support').toLowerCase()]],
                  level: value.level,
                  quality: 0,
                  enabled: true,
                  isSupporting: new Map<any, any>(),
                });
              }
            }
          }
        }

        for (const [gemListIndex, gemInstance] of group.gemList.entries()) {
          const gemIndex = gemListIndex + 1;
          // Add support gems from this group
          if (env.mode === 'MAIN') {
            gemInstance.displayEffect = undefined;
            gemInstance.supportEffect = undefined;
          }
          if (gemInstance.enabled) {
            if (gemInstance.gemData) {
              processGrantedEffect(gemInstance.gemData.grantedEffect, gemInstance, env, groupCfg, gemIndex, propertyModList, processedSockets, targetListList);
              for (const additional of gemInstance.gemData.additionalGrantedEffects) {
                processGrantedEffect(additional, gemInstance, env, groupCfg, gemIndex, propertyModList, processedSockets, targetListList);
              }
            } else {
              processGrantedEffect(gemInstance.grantedEffect, gemInstance, env, groupCfg, gemIndex, propertyModList, processedSockets, targetListList);
            }
          }
        }
      }
    }

    // Process active skills adding the applicable supports
    const socketGroupSkillListList: Record<string, Map<any, any[]>> = {};
    for (const [groupIndex, group] of build.skillsTab.socketGroupList.entries()) {
      const index = groupIndex + 1;
      if (index === env.mainSocketGroup || group.enabled) {
        const slotName: string | undefined = truthy(group.slot) ? baseWeaponSlotName(group.slot) : undefined;
        if (!groupCfgList[slotName ?? 'noSlot'].get(group)) {
          groupCfgList[slotName ?? 'noSlot'].set(group, {
            slotName: slotName,
            propertyModList: env.modDB.Tabulate('LIST', { slotName: slotName }, 'GemProperty'),
          });
        }
        const groupCfg = groupCfgList[slotName ?? 'noSlot'].get(group);
        const propertyModList = groupCfg.propertyModList;
        socketGroupSkillListList[slotName ?? 'noSlot'] = socketGroupSkillListList[slotName ?? 'noSlot'] || new Map<any, any[]>();
        if (!socketGroupSkillListList[slotName ?? 'noSlot'].get(group)) socketGroupSkillListList[slotName ?? 'noSlot'].set(group, []);
        const socketGroupSkillList: any[] = socketGroupSkillListList[slotName ?? 'noSlot'].get(group)!;
        let slotHasActiveSkill = false;

        // Create active skills
        for (const [gemListIndex, gemInstance] of group.gemList.entries()) {
          const gemIndex = gemListIndex + 1;
          if (gemInstance.enabled && (gemInstance.gemData || gemInstance.grantedEffect)) {
            const grantedEffectList: any[] = (gemInstance.gemData && gemInstance.gemData.grantedEffectList) || [gemInstance.grantedEffect];
            for (const [effectIndex, grantedEffect] of grantedEffectList.entries()) {
              const index = effectIndex + 1;
              // Some command gems have no stat sets to calculate.
              if (!grantedEffect.support && !grantedEffect.hideFromSideBar && grantedEffect.statSets[0]
                && (!grantedEffect.hasGlobalEffect || gemInstance['enableGlobal' + index])) {
                slotHasActiveSkill = true;
                if (gemInstance.gemData && !virtuousMoteSkillCounted.has(gemInstance) && !(group.gemList[gemIndex - 1].fromNode || group.gemList[gemIndex - 1].fromTree || group.gemList[gemIndex - 1].fromItem)) {
                  virtuousMoteSkillCounted.add(gemInstance);
                  const requiredAttributes: string[] = [];
                  if (gemInstance.gemData.reqStr > 0) {
                    requiredAttributes.push('Str');
                  }
                  if (gemInstance.gemData.reqDex > 0) {
                    requiredAttributes.push('Dex');
                  }
                  if (gemInstance.gemData.reqInt > 0) {
                    requiredAttributes.push('Int');
                  }
                  const moteValue = requiredAttributes.length === 1 ? 2 : 1;
                  for (const attr of requiredAttributes) {
                    virtuousMoteSkillCount[attr] = virtuousMoteSkillCount[attr] + moteValue;
                  }
                }
                const activeEffect: any = {
                  grantedEffect: grantedEffect,
                  level: gemInstance.level,
                  quality: gemInstance.quality,
                  qualityId: gemInstance.qualityId,
                  corrupted: gemInstance.corrupted,
                  corruptLevel: gemInstance.corruptLevel,
                  srcInstance: gemInstance,
                  gemData: gemInstance.gemData,
                };
                if (truthy(activeEffect.corruptLevel)) {
                  activeEffect.level = m_max(activeEffect.level + activeEffect.corruptLevel, 1);
                }
                if (env.mode === 'CALCS') {
                  activeEffect.statSetCalcs = { index: resolveStatSetIndex(grantedEffect, gemInstance.statSetCalcs, grantedEffect.id) };
                } else {
                  activeEffect.statSet = { index: resolveStatSetIndex(grantedEffect, gemInstance.statSet, grantedEffect.id) };
                }
                if (gemInstance.gemData) {
                  const playerItems = env.player.itemList;
                  const socketedIn = playerItems[groupCfg.slotName]?.sockets?.[gemIndex - 1];
                  applyGemMods(activeEffect, socketedIn ? getGemModList(env, groupCfg, socketedIn.color, gemIndex) : propertyModList);
                  if (!processedSockets.get(gemInstance)) {
                    processedSockets.set(gemInstance, true);
                    applySocketMods(env, gemInstance.gemData, groupCfg, gemIndex, playerItems[groupCfg.slotName]?.name);
                    // Keep track of the gem count for each color socketed in this group
                    groupCfg.intelligenceGems = (groupCfg.intelligenceGems ?? 0) + (gemInstance.gemData.tags.intelligence ? 1 : 0);
                    groupCfg.dexterityGems = (groupCfg.dexterityGems ?? 0) + (gemInstance.gemData.tags.dexterity ? 1 : 0);
                    groupCfg.strengthGems = (groupCfg.strengthGems ?? 0) + (gemInstance.gemData.tags.strength ? 1 : 0);
                  }
                } else if (group.sourceItem && levelCount(grantedEffect.levels) > 1) {
                  // Item skills without a gem still gain levels from global modifiers; single-level skills have no other level to use
                  applyGemMods(activeEffect, propertyModList);
                }
                if (env.mode === 'MAIN') {
                  gemInstance.displayEffect = activeEffect;
                }
                let appliedSupportList: any[] = [];
                if (!group.noSupports) {
                  appliedSupportList = copyTable(supportLists.get(group) ?? supportLists.get(slotName).get(group), true);
                  // add displayGemList for tooltip to display all gems linked to active skills
                  group.displayGemList = copyTable(group.gemList, true);
                  // then add supports from crossLinked socketGroups
                  for (const [crossLinkedSupportSlot, crossLinkedSupportGroup] of Object.entries<any>(env.crossLinkedSupportGroups)) {
                    for (const crossLinkedSupportedSlot of crossLinkedSupportGroup) {
                      if (crossLinkedSupportedSlot === slotName && supportLists.get(crossLinkedSupportSlot)) {
                        for (const otherSocketGroup of build.skillsTab.socketGroupList) {
                          if (otherSocketGroup.slot && otherSocketGroup.slot === crossLinkedSupportSlot) {
                            for (const gem of otherSocketGroup.gemList) {
                              if (gem.gemData && gem.gemData.grantedEffect && gem.gemData.grantedEffect.support) {
                                group.displayGemList.push(gem);
                              }
                            }
                          }
                        }
                        for (const supportGroup of supportLists.get(crossLinkedSupportSlot).values()) {
                          for (const supportEffect of supportGroup) {
                            addBestSupport(supportEffect, appliedSupportList, env.mode);
                          }
                        }
                      }
                    }
                  }
                }
                const activeSkill = createActiveSkill(activeEffect, appliedSupportList, env, env.player, group);
                if (gemInstance.gemData) {
                  activeSkill.slotName = groupCfg.slotName;
                }
                socketGroupSkillList.push(activeSkill);
                env.player.activeSkillList.push(activeSkill);
              }
            }
            if (gemInstance.gemData && !(accelerate.requirementsGems || group.gemList[gemIndex - 1].fromNode || group.gemList[gemIndex - 1].fromTree || group.gemList[gemIndex - 1].fromItem)) {
              env.requirementsTableGems.push({
                source: 'Gem',
                sourceGem: gemInstance,
                Str: gemInstance.reqStr,
                Dex: gemInstance.reqDex,
                Int: gemInstance.reqInt,
              });
            }
          }
        }

        // Supports with Attack and Spell versions of their skill only grant the versions matching the skills they support,
        // or the first version if they support neither
        const supportedContexts = new Map<any, any>();
        for (const activeSkill of socketGroupSkillList) {
          if (!activeSkill.activeEffect.grantedEffect.supportContext) {
            for (const effect of activeSkill.effectList) {
              if (effect.srcInstance && effect.grantedEffect.support) {
                const contexts = supportedContexts.get(effect.srcInstance) || {};
                supportedContexts.set(effect.srcInstance, contexts);
                contexts.attack = contexts.attack || activeSkill.skillTypes[SkillType.Attack];
                contexts.spell = contexts.spell || activeSkill.skillTypes[SkillType.Spell];
              }
            }
          }
        }
        let removedSkills: Set<any> | undefined;
        const hasContextSkill = new Set<any>();
        for (let i = 0; i < socketGroupSkillList.length; i++) {
          const activeSkill = socketGroupSkillList[i];
          const context = activeSkill.activeEffect.grantedEffect.supportContext;
          if (context) {
            const gem = activeSkill.activeEffect.srcInstance;
            const contexts = supportedContexts.get(gem);
            let keep: any;
            if (contexts && (contexts.attack || contexts.spell)) {
              keep = contexts[context];
            } else {
              keep = !hasContextSkill.has(gem);
            }
            hasContextSkill.add(gem);
            if (!keep) {
              removedSkills = removedSkills || new Set<any>();
              removedSkills.add(activeSkill);
            }
          }
        }
        if (removedSkills) {
          for (const list of [socketGroupSkillList, env.player.activeSkillList]) {
            for (let i = list.length - 1; i >= 0; i--) {
              if (removedSkills.has(list[i])) {
                list.splice(i, 1);
              }
            }
          }
        }

        if (!slotHasActiveSkill && group.displayGemList) {
          group.displayGemList = undefined;
        }
      }
    }

    // Process calculated active skill lists
    for (const [groupIndex, group] of build.skillsTab.socketGroupList.entries()) {
      const index = groupIndex + 1;
      const slotName: string | undefined = truthy(group.slot) ? baseWeaponSlotName(group.slot) : undefined;
      socketGroupSkillListList[slotName ?? 'noSlot'] = socketGroupSkillListList[slotName ?? 'noSlot'] || new Map<any, any[]>();
      if (!socketGroupSkillListList[slotName ?? 'noSlot'].get(group)) socketGroupSkillListList[slotName ?? 'noSlot'].set(group, []);
      const socketGroupSkillList: any[] = socketGroupSkillListList[slotName ?? 'noSlot'].get(group)!;
      if (index === env.mainSocketGroup || group.enabled) {
        if (!groupCfgList[slotName ?? 'noSlot'].get(group)) {
          groupCfgList[slotName ?? 'noSlot'].set(group, {
            slotName: slotName,
            propertyModList: env.modDB.Tabulate('LIST', { slotName: slotName }, 'GemProperty'),
          });
        }
        const groupCfg = groupCfgList[slotName ?? 'noSlot'].get(group);
        for (const value of env.modDB.List(groupCfg, 'GroupProperty')) {
          env.player.modDB.AddMod(setSource(value.value, groupCfg.slotName ?? ''));
        }

        if (index === env.mainSocketGroup && socketGroupSkillList.length > 0) {
          // Select the main skill from this socket group
          let activeSkillIndex: number;
          if (env.mode === 'CALCS') {
            group.mainActiveSkillCalcs = m_min(socketGroupSkillList.length, group.mainActiveSkillCalcs ?? 1);
            activeSkillIndex = group.mainActiveSkillCalcs;
          } else {
            activeSkillIndex = m_min(socketGroupSkillList.length, group.mainActiveSkill ?? 1);
            if (env.mode === 'MAIN') {
              group.mainActiveSkill = activeSkillIndex;
            }
          }
          env.player.mainSkill = socketGroupSkillList[activeSkillIndex - 1];
        }
      }

      if (env.mode === 'MAIN') {
        // Create display label for the socket group if the user didn't specify one
        if (group.label && /\S/.test(group.label)) {
          group.displayLabel = group.label;
        } else {
          group.displayLabel = undefined;
          for (const gemInstance of group.gemList) {
            const grantedEffect = (gemInstance.gemData && gemInstance.gemData.grantedEffect) || gemInstance.grantedEffect;
            const gemName = gemInstance.gemData ? gemInstance.gemData.name : undefined;
            if (grantedEffect && !grantedEffect.support && gemInstance.enabled) {
              if (grantedEffect.name.startsWith('Companion:') || grantedEffect.name.startsWith('Spectre:')) {
                group.displayLabel = (group.displayLabel !== undefined ? group.displayLabel + ', ' : '') + gemInstance.nameSpec;
              } else {
                group.displayLabel = (group.displayLabel !== undefined ? group.displayLabel + ', ' : '') + (gemName ?? grantedEffect.name);
              }
            }
          }
          group.displayLabel = group.displayLabel ?? '<No active skills>';
        }

        // Save the active skill list for display in the socket group tooltip
        if (group.usingSkillSet === env.weaponSet) {
          group.displaySkillList = socketGroupSkillList;
        } else if (!group.displaySkillList) {
          group.displaySkillList = [];
        }
      } else if (env.mode === 'CALCS' && group.usingSkillSet === env.weaponSet) {
        group.displaySkillListCalcs = socketGroupSkillList;
      }

      // Check for enabled energy blade to see if we need to regenerate everything.
      if (!modDB.conditions['AffectedByEnergyBlade'] && group.enabled) {
        for (const gemInstance of group.gemList) {
          const grantedEffect = (gemInstance.gemData && gemInstance.gemData.grantedEffect) || gemInstance.grantedEffect;
          if (grantedEffect && !grantedEffect.support && gemInstance.enabled && grantedEffect.name === 'Energy Blade') {
            override.conditions = override.conditions || [];
            override.conditions.push('AffectedByEnergyBlade');
            return initEnv(build, mode, override, specEnv);
          }
        }
      }
    }

    // UPDATE THIS TO ADD DEFAULT SKILLS FOR EACH WEAPON
    if (!env.player.mainSkill) {
      // Add a default main skill if none are specified
      const defaultEffect = {
        grantedEffect: env.data.skills.MeleeUnarmedPlayer,
        level: 1,
        quality: 0,
        enabled: true,
        statSet: { index: 1 },
        statSetCalcs: { index: 1 },
      };
      env.player.mainSkill = createActiveSkill(defaultEffect, [], env, env.player);
      env.player.activeSkillList.push(env.player.mainSkill);
    }

    // Weapon eligibility is checked before CalcPerform merges keystone modifiers.
    const grenadeWeaponFlag = 'GrenadesUseMainHandMartialWeapon';
    const trarthanIngenuity = env.spec.tree.keystoneMap['Trarthan Ingenuity'];
    env.player.grenadesUseMainHandMartialWeapon = modDB.Flag(undefined, grenadeWeaponFlag)
      || (trarthanIngenuity && modDB.List(undefined, 'Keystone').includes(trarthanIngenuity.dn)
        && trarthanIngenuity.modList.Flag(undefined, grenadeWeaponFlag));

    // some active skills, like those granted by support gems depend on the stats of other gems,
    // which means we have to do them last.
    const deferredActiveSkills: any[] = [];
    // Build skill modifier lists
    for (const activeSkill of env.player.activeSkillList) {
      if (activeSkill.activeEffect.gemData && activeSkill.activeEffect.gemData.grantedEffect.support) {
        deferredActiveSkills.push(activeSkill);
      } else {
        buildActiveSkillModList(env, activeSkill);
      }
    }
    for (const activeSkill of deferredActiveSkills) {
      buildActiveSkillModList(env, activeSkill);
    }

    // Rebuild auxiliary groups assigned exclusively to other weapon sets in
    // those sets' actor contexts. Their skill modifier lists retain that context
    // when their buffs and debuffs are applied to the selected main skill.
    if (!override.skipWeaponSetContexts) {
      const otherSetMainGroups = new Map<number, number>();
      const weaponSetCount = build.itemsTab.GetWeaponSetCount(env.modDB);
      for (const [groupIndex, group] of build.skillsTab.socketGroupList.entries()) {
        const index = groupIndex + 1;
        // Bare default attacks have no auxiliary effects; evaluate their set when selected.
        if (group.enabled && group.usingSkillSet !== env.weaponSet && group.usingSkillSet <= weaponSetCount && !otherSetMainGroups.has(group.usingSkillSet)
          && (group.source !== 'Default Attack' || group.gemList.length > 1 || group.includeInFullDPS)) {
          otherSetMainGroups.set(group.usingSkillSet, index);
        }
      }
      if (otherSetMainGroups.size > 0) {
        const contextMode = env.mode === 'CALCS' ? 'CALCS' : 'CALCULATOR';
        const setEnvs = new Map<number, any>([[env.weaponSet, env]]);
        env.weaponSetEnvs = {};
        for (const [otherSet, otherSetMainGroup] of otherSetMainGroups) {
          const contextOverride: any = copyTable(override, true);
          contextOverride.weaponSet = otherSet;
          contextOverride.mainSocketGroup = otherSetMainGroup;
          contextOverride.skipWeaponSetContexts = true;
          const [weaponSetEnv] = initEnv(build, contextMode, contextOverride);
          env.weaponSetEnvs[otherSet] = weaponSetEnv;
          setEnvs.set(otherSet, weaponSetEnv);
        }
        // Preserve the uncomposed lists for checkbox validation; the composed lists
        // below intentionally replace groups with their assigned-set versions.
        for (const setEnv of setEnvs.values()) {
          setEnv.weaponSetValidationSkillList = setEnv.player.activeSkillList;
        }
        for (const targetEnv of setEnvs.values()) {
          for (const [sourceSet, sourceEnv] of setEnvs) {
            if (sourceEnv !== targetEnv) {
              replaceWeaponSetActiveSkills(targetEnv, sourceEnv, sourceSet);
            }
          }
        }
      }
    }
  } else {
    // Wipe skillData and readd required data the rest of the data will be added by the rest of code this stops iterative calculations on skillData not being reset
    for (const activeSkill of env.player.activeSkillList) {
      const skillData: any = copyTable(activeSkill.skillData, true);
      activeSkill.skillData = {};
      for (const value of activeSkill.actor.modDB.List(activeSkill.skillCfg, 'SkillData')) {
        activeSkill.skillData[value.key] = value.value;
      }
      for (const value of activeSkill.skillModList.List(activeSkill.skillCfg, 'SkillData')) {
        activeSkill.skillData[value.key] = value.value;
      }
      // These mods were modified with special expressions in buildActiveSkillModList() use old one to avoid more calculations
      activeSkill.skillData.manaReservationPercent = skillData.manaReservationPercent;
      activeSkill.skillData.cooldown = skillData.cooldown;
      activeSkill.skillData.storedUses = skillData.storedUses;
      activeSkill.skillData.CritChance = skillData.CritChance;
      activeSkill.skillData.attackTime = skillData.attackTime;
      activeSkill.skillData.attackSpeedMultiplier = skillData.attackSpeedMultiplier;
      activeSkill.skillData.additionalAttackTime = skillData.additionalAttackTime;
      activeSkill.skillData.soulPreventionDuration = skillData.soulPreventionDuration;
      activeSkill.skillData.totemLevel = skillData.totemLevel;
      activeSkill.skillData.damageEffectiveness = skillData.damageEffectiveness;
      activeSkill.skillData.manaReservationPercent = skillData.manaReservationPercent;
    }
  }

  env.virtuousMoteSkillCount = virtuousMoteSkillCount;
  env.modDB.multipliers.StrengthMoteSkillCount = virtuousMoteSkillCount.Str;
  env.modDB.multipliers.DexterityMoteSkillCount = virtuousMoteSkillCount.Dex;
  env.modDB.multipliers.IntelligenceMoteSkillCount = virtuousMoteSkillCount.Int;

  // This needs to be done here at the end as otherwise we will only consider gems in the
  // selected active skill group
  // Calculate skill gem and support gem counts
  // Currently PoB2 doesn't associate weapon skill supports with the actual weapon sets
  // so it ends up counting all support gems when it should only take into account the active weapon set
  const slotSupportGemSocketsCount = { R: 0, G: 0, B: 0 };
  // Loop through socket groups to calculate number of socketed gems
  for (const socketGroup of env.build.skillsTab.socketGroupList) {
    let socketedSupportGems = 0;
    if (socketGroup.enabled && socketGroup.gemList) {
      for (const gem of socketGroup.gemList) {
        if (gem.supportEffect && gem.supportEffect.grantedEffect && !gem.supportEffect.grantedEffect.hidden) {
          socketedSupportGems = socketedSupportGems + 1;
          if (gem.supportEffect.grantedEffect.color === 1) {
            slotSupportGemSocketsCount.R = slotSupportGemSocketsCount.R + 1;
          } else if (gem.supportEffect.grantedEffect.color === 2) {
            slotSupportGemSocketsCount.G = slotSupportGemSocketsCount.G + 1;
          } else if (gem.supportEffect.grantedEffect.color === 3) {
            slotSupportGemSocketsCount.B = slotSupportGemSocketsCount.B + 1;
          }
        }
      }
    }
    // Warn if socketed gems over socket limit
    if (socketedSupportGems > 5) {
      if (env.build.calcsTab.mainEnv) {
        env.build.calcsTab.mainEnv.itemWarnings.socketLimitWarning = env.build.calcsTab.mainEnv.itemWarnings.socketLimitWarning || [];
        env.build.calcsTab.mainEnv.itemWarnings.socketLimitWarning.push(socketGroup.displayLabel);
      }
    }
  }
  env.modDB.multipliers.RedSupportGems = (env.modDB.multipliers.RedSupportGems ?? 0) + slotSupportGemSocketsCount.R;
  env.modDB.multipliers.GreenSupportGems = (env.modDB.multipliers.GreenSupportGems ?? 0) + slotSupportGemSocketsCount.G;
  env.modDB.multipliers.BlueSupportGems = (env.modDB.multipliers.BlueSupportGems ?? 0) + slotSupportGemSocketsCount.B;
  env.requirementsTableGems.push({
    source: 'Support Gems',
    Str: slotSupportGemSocketsCount.R * 5,
    Dex: slotSupportGemSocketsCount.G * 5,
    Int: slotSupportGemSocketsCount.B * 5,
  });

  // Merge Requirements Tables
  env.requirementsTable = tableConcat(env.requirementsTableItems, env.requirementsTableGems);

  // Crystallised Immunity notable support
  if (slotSupportGemSocketsCount.R > slotSupportGemSocketsCount.G && slotSupportGemSocketsCount.R > slotSupportGemSocketsCount.B) {
    env.modDB.conditions['MajorityRedSocketedSupports'] = true;
  } else if (slotSupportGemSocketsCount.G > slotSupportGemSocketsCount.R && slotSupportGemSocketsCount.G > slotSupportGemSocketsCount.B) {
    env.modDB.conditions['MajorityGreenSocketedSupports'] = true;
  } else if (slotSupportGemSocketsCount.B > slotSupportGemSocketsCount.R && slotSupportGemSocketsCount.B > slotSupportGemSocketsCount.G) {
    env.modDB.conditions['MajorityBlueSocketedSupports'] = true;
  }

  // Gem Studded, Gemling notable support
  const mostNumerousSupportCount = m_max(slotSupportGemSocketsCount.R, slotSupportGemSocketsCount.G, slotSupportGemSocketsCount.B);
  if (mostNumerousSupportCount > 0) {
    env.modDB.conditions['MostNumerousRedSocketedSupports'] = slotSupportGemSocketsCount.R === mostNumerousSupportCount;
    env.modDB.conditions['MostNumerousGreenSocketedSupports'] = slotSupportGemSocketsCount.G === mostNumerousSupportCount;
    env.modDB.conditions['MostNumerousBlueSocketedSupports'] = slotSupportGemSocketsCount.B === mostNumerousSupportCount;
  }

  return [env, cachedPlayerDB, cachedEnemyDB, cachedMinionDB];
}
