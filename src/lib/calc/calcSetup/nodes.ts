// Carries over Path of Building (PoE2) Modules/CalcSetup.lua, lines 1-872, at commit cce19dded62c.
// Initialises the environment for calculations: the modifier database every actor starts with, the modifiers of passive nodes and
// radius jewels, and the helpers initEnv.ts (the rest of CalcSetup.lua) uses for items, gems and skill groups.
import { ModFlag } from '../flags.ts';
import { SkillType } from '../generated.ts';
import { ModList, round, setSource } from '../modStore.ts';
import type { ModStore } from '../modStore.ts';
import { calcLib } from '../calcTools.ts';
import { GlobalCache, copyTable } from '../common.ts';
import { data } from '../data.ts';

/** CalcSetup.lua's module-level mutable locals. initEnv wipes and refills tempTable1 as its scratch list of curse marks. */
export const setupState: { tempTable1: any } = { tempTable1: {} };

/** Lua treats everything but nil and false as true, 0 and "" included. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;

/** Common.lua's wipeTable for what those tables are here: a ModList, a Map or Set (tables keyed by an object), a list or a plain map. */
function wipe(tbl: any): any {
  if (!tbl) return {};
  if (tbl instanceof ModList) {
    // Lua's wipeTable clears every field of the list object, not only its modifiers
    tbl.list.length = 0;
    tbl.multipliers = {};
    tbl.conditions = {};
    tbl.actor = {};
    tbl.parent = undefined;
  } else if (tbl instanceof Map || tbl instanceof Set) tbl.clear();
  else if (Array.isArray(tbl)) tbl.length = 0;
  else for (const k of Object.keys(tbl)) delete tbl[k];
  return tbl;
}

export function addGrantedPassiveNode(env: any, node: any) {
  env.allocNodes[node.id] = env.spec.nodes[node.id] ?? node; // use the conquered node data, if available
  env.grantedPassives[node.id] = true;
  delete env.extraRadiusNodeList[node.id];
}

// Initialise modifier database with stats and conditions common to all actors
export function initModDB(env: any, modDB: ModStore) {
  modDB.NewMod('FireResistMax', 'BASE', data.characterConstants['base_maximum_all_resistances_%'], 'Base');
  modDB.NewMod('ColdResistMax', 'BASE', data.characterConstants['base_maximum_all_resistances_%'], 'Base');
  modDB.NewMod('LightningResistMax', 'BASE', data.characterConstants['base_maximum_all_resistances_%'], 'Base');
  modDB.NewMod('ChaosResistMax', 'BASE', data.characterConstants['base_maximum_all_resistances_%'], 'Base');
  modDB.NewMod('TotemFireResistMax', 'BASE', 75, 'Base');
  modDB.NewMod('TotemColdResistMax', 'BASE', 75, 'Base');
  modDB.NewMod('TotemLightningResistMax', 'BASE', 75, 'Base');
  modDB.NewMod('TotemChaosResistMax', 'BASE', 75, 'Base');
  modDB.NewMod('BaseBlockChanceMax', 'BASE', data.characterConstants['object_inherent_base_maximum_block_%_from_ot'], 'Base');
  modDB.NewMod('BaseSpellBlockChanceMax', 'BASE', data.characterConstants['object_inherent_base_maximum_block_%_from_ot'], 'Base');
  modDB.NewMod('SpellDodgeChanceMax', 'BASE', 75, 'Base');
  modDB.NewMod('ChargeDuration', 'BASE', 15, 'Base');
  modDB.NewMod('PowerChargesMax', 'BASE', data.characterConstants.max_power_charges, 'Base');
  modDB.NewMod('FrenzyChargesMax', 'BASE', data.characterConstants.max_frenzy_charges, 'Base');
  modDB.NewMod('EnduranceChargesMax', 'BASE', data.characterConstants.max_endurance_charges, 'Base');
  modDB.NewMod('MaximumRage', 'BASE', data.gameConstants.BaseMaximumRage, 'Base');
  modDB.NewMod('SiphoningChargesMax', 'BASE', 0, 'Base');
  modDB.NewMod('ChallengerChargesMax', 'BASE', 0, 'Base');
  modDB.NewMod('BlitzChargesMax', 'BASE', 0, 'Base');
  modDB.NewMod('InspirationChargesMax', 'BASE', 5, 'Base');
  modDB.NewMod('CrabBarriersMax', 'BASE', 0, 'Base');
  modDB.NewMod('BrutalChargesMax', 'BASE', 0, 'Base');
  modDB.NewMod('AbsorptionChargesMax', 'BASE', 0, 'Base');
  modDB.NewMod('AfflictionChargesMax', 'BASE', 0, 'Base');
  modDB.NewMod('BloodChargesMax', 'BASE', 5, 'Base');
  modDB.NewMod('ImpaleStacksMax', 'BASE', 5, 'Base');
  modDB.NewMod('IgniteStacksMax', 'BASE', 1, 'Base');
  modDB.NewMod('BleedStacksMax', 'BASE', 1, 'Base');
  modDB.NewMod('PoisonStacksMax', 'BASE', 1, 'Base');
  modDB.NewMod('DodgeRollDistance', 'BASE', 4.6, 'Base');
  modDB.NewMod('DodgeRollTime', 'BASE', 1, 'Base');
  modDB.NewMod('MonsterPower', 'BASE', 20, 'Base'); // Power of a Unique enemy
  modDB.NewMod('TrapThrowingTime', 'BASE', 0.6, 'Base');
  modDB.NewMod('MineLayingTime', 'BASE', 0.3, 'Base');
  modDB.NewMod('WarcryCastTime', 'BASE', 0.8, 'Base');
  modDB.NewMod('TotemPlacementTime', 'BASE', 0.6, 'Base');
  modDB.NewMod('BallistaPlacementTime', 'BASE', 0.35, 'Base');
  modDB.NewMod('ShockStacksMax', 'BASE', 1, 'Base');
  modDB.NewMod('ChillStacksMax', 'BASE', 1, 'Base');
  modDB.NewMod('ScorchStacksMax', 'BASE', 1, 'Base');
  modDB.NewMod('MovementSpeed', 'INC', -30, 'Base', { type: 'Condition', var: 'Maimed' });
  modDB.NewMod('Evasion', 'INC', -15, 'Base', { type: 'Condition', var: 'Maimed' });
  modDB.NewMod('MovementSpeed', 'INC', -30, 'Base', { type: 'Condition', var: 'Hindered' });
  modDB.NewMod('AilmentThreshold', 'BASE', 50, 'Base', { type: 'PercentStat', stat: 'LifeBeforeChaosInoculation', percent: 1 });
  modDB.NewMod('PoiseThreshold', 'BASE', 50, 'Base', { type: 'PercentStat', stat: 'Life', percent: 1 });
  modDB.NewMod('DamageTaken', 'INC', 10, 'Base', { type: 'Condition', var: 'Intimidated' });
  modDB.NewMod('DamageTaken', 'INC', 10, 'Base', { type: 'Condition', var: 'Intimidated', neg: true }, { type: 'Condition', var: 'Party:Intimidated' });
  modDB.NewMod('Damage', 'INC', -10, 'Base', { type: 'Condition', var: 'Intimidated' });
  modDB.NewMod('Damage', 'INC', -10, 'Base', { type: 'Condition', var: 'Intimidated', neg: true }, { type: 'Condition', var: 'Party:Intimidated' });
  modDB.NewMod('DamageTaken', 'INC', 10, 'Base', ModFlag.Spell, { type: 'Condition', var: 'Unnerved' });
  modDB.NewMod('DamageTaken', 'INC', 10, 'Base', ModFlag.Spell, { type: 'Condition', var: 'Unnerved', neg: true }, { type: 'Condition', var: 'Party:Unnerved' });
  modDB.NewMod('Damage', 'MORE', -10, 'Base', { type: 'Condition', var: 'Debilitated' });
  modDB.NewMod('DamageGainAsRandom', 'BASE', 2, 'Faerie Fire', { type: 'Multiplier', var: 'FaerieFireStack', limit: 10, actor: 'enemy' });
  modDB.NewMod('Condition:Burning', 'FLAG', true, 'Base', { type: 'IgnoreCond' }, { type: 'Condition', var: 'Ignited' });
  modDB.NewMod('Condition:Poisoned', 'FLAG', true, 'Base', { type: 'IgnoreCond' }, { type: 'MultiplierThreshold', var: 'PoisonStacks', threshold: 1 });
  modDB.NewMod('ShockBase', 'BASE', data.gameConstants.BaseShockMagnitude, 'Base', { type: 'ActorCondition', actor: 'enemy', var: 'Shocked' });
  modDB.NewMod('ChillBase', 'BASE', 30, 'Base', { type: 'ActorCondition', actor: 'enemy', var: 'Chilled' });
  modDB.NewMod('Blind', 'FLAG', true, 'Base', { type: 'Condition', var: 'Blinded' });
  modDB.NewMod('Chill', 'FLAG', true, 'Base', { type: 'Condition', var: 'Chilled' });
  modDB.NewMod('Freeze', 'FLAG', true, 'Base', { type: 'Condition', var: 'Frozen' });
  modDB.NewMod('Fortify', 'FLAG', true, 'Base', { type: 'Condition', var: 'Fortify' });
  modDB.NewMod('Fortified', 'FLAG', true, 'Base', { type: 'Condition', var: 'Fortified' });
  modDB.NewMod('Fanaticism', 'FLAG', true, 'Base', { type: 'Condition', var: 'Fanaticism' });
  modDB.NewMod('Onslaught', 'FLAG', true, 'Base', { type: 'Condition', var: 'Onslaught' });
  modDB.NewMod('UnholyMight', 'FLAG', true, 'Base', { type: 'Condition', var: 'UnholyMight' });
  modDB.NewMod('ChaoticMight', 'FLAG', true, 'Base', { type: 'Condition', var: 'ChaoticMight' });
  modDB.NewMod('Adrenaline', 'FLAG', true, 'Base', { type: 'Condition', var: 'Adrenaline' });
  modDB.NewMod('LesserMassiveShrine', 'FLAG', true, 'Base', { type: 'Condition', var: 'LesserMassiveShrine' });
  modDB.NewMod('LesserBrutalShrine', 'FLAG', true, 'Base', { type: 'Condition', var: 'LesserBrutalShrine' });
  modDB.NewMod('DiamondShrine', 'FLAG', true, 'Base', { type: 'Condition', var: 'DiamondShrine' });
  modDB.NewMod('MassiveShrine', 'FLAG', true, 'Base', { type: 'Condition', var: 'MassiveShrine' });
  modDB.NewMod('AlchemistsGenius', 'FLAG', true, 'Base', { type: 'Condition', var: 'AlchemistsGenius' });
  modDB.NewMod('LuckyHits', 'FLAG', true, 'Base', { type: 'Condition', var: 'LuckyHits' });
  modDB.NewMod('HeavyStunBuildup', 'MORE', 50, 'Base', { type: 'Condition', var: 'Dazed' });
  modDB.NewMod('ColdCannotHeavyStun', 'FLAG', true);
  modDB.NewMod('Convergence', 'FLAG', true, 'Base', { type: 'Condition', var: 'Convergence' });
  modDB.NewMod('PhysicalDamageReduction', 'BASE', -15, 'Base', { type: 'Condition', var: 'Crushed' });
  modDB.NewMod('CritChanceCap', 'BASE', 100, 'Base');
  modDB.NewMod('PresenceRadius', 'BASE', data.characterConstants.base_presence_radius, 'Base');
  modDB.NewMod('SurroundedRadius', 'BASE', data.misc.SurroundedRadiusBase, 'Base');
  modDB.NewMod('SurroundedMinimum', 'BASE', data.gameConstants.BaseRequiredEnemiesToBeConsideredSurrounded, 'Base');
  modDB.conditions.Buffed = env.mode_buffs;
  modDB.conditions.Combat = env.mode_combat;
  modDB.conditions.Effective = env.mode_effective;
}

export function capitaliseWord(a: string, b: string) {
  return a + b.toLowerCase();
}

export function getCorruptedJewelEffect(env: any, item: any, node: any): number {
  if (!item || item.type !== 'Jewel' || !item.corrupted || !node || node.containJewelSocket || node.sinister || item.base.subType === 'Charm') {
    return 0;
  }
  const rarity = item.rarity.replace(/([a-zA-Z])([A-Z]*)/g, (_all: string, a: string, b: string) => capitaliseWord(a, b));
  return env.modDB.multipliers['Corrupted' + rarity + 'JewelEffect'] ?? 0;
}

export function runRadiusJewelFunc(rad: any, node: any, out: ModList, data: any) {
  const scale = rad.effectScale;
  if (!truthy(scale) || scale === 1) {
    rad.func(node, out, data);
    return;
  }

  const start = out.list.length;
  rad.func(node, out, data);
  if (out.list.length === start) {
    return;
  }

  const scaledList = new ModList();
  for (let i = start; i < out.list.length; i++) {
    scaledList.AddMod(out.list[i]);
  }
  out.list.length = start;
  out.ScaleAddList(scaledList.list, scale);

  for (let i = start; i < out.list.length; i++) {
    const mod: any = out.list[i];
    if (truthy(mod.parsedLine)) {
      let value = mod.value;
      while (value && typeof value === 'object' && value.mod) {
        value = value.mod.value;
      }
      if (value && typeof value === 'object') {
        value = value.value;
      }
      if (typeof value === 'number') {
        // Lua writes a number with at most 14 significant digits
        const text = String(Number(Math.abs(value).toPrecision(14)));
        mod.parsedLine = mod.parsedLine.replace(/\d*\.?\d+/, () => text);
      }
    }
  }
}

export function refreshJewelStatCache(env: any) {
  const normalNode = { type: 'Normal' };
  const attributeNode = { type: 'Normal', isAttribute: true };
  const notableNode = { type: 'Notable' };
  const cachedData = (GlobalCache as any).cachedData[env.mode];
  cachedData.radiusJewelData = {};

  for (const rad of env.radiusJewelList) {
    if (!cachedData.radiusJewelData[rad.nodeId]) {
      cachedData.radiusJewelData[rad.nodeId] = {};
      cachedData.radiusJewelData[rad.nodeId].hash = rad.jewelHash;
      cachedData.radiusJewelData[rad.nodeId].smallModList = new ModList();
      cachedData.radiusJewelData[rad.nodeId].attributeModList = new ModList();
      cachedData.radiusJewelData[rad.nodeId].notableModList = new ModList();
    }
    runRadiusJewelFunc(rad, normalNode, cachedData.radiusJewelData[rad.nodeId].smallModList, rad.data);
    runRadiusJewelFunc(rad, attributeNode, cachedData.radiusJewelData[rad.nodeId].attributeModList, rad.data);
    runRadiusJewelFunc(rad, notableNode, cachedData.radiusJewelData[rad.nodeId].notableModList, rad.data);
  }
}

// Recycle a modlist so that we do not allocate many tables for each node.
export function resetModList(list: ModList): ModList {
  list.list.length = 0;
  list.multipliers = wipe(list.multipliers);
  list.conditions = wipe(list.conditions);
  list.actor = wipe(list.actor);
  list.parent = undefined;
  return list;
}

/** `reuse` is a ModList to recycle instead of allocating. Only safe when the caller discards the result. */
export function buildModListForNode(env: any, node: any, reuse: ModList | undefined, incSmallPassiveSkill: number, includeKeystoneMods?: boolean): ModList {
  let localSmallIncEffect = 0;
  let localNotableIncEffect = 0;
  let modList = reuse ? resetModList(reuse) : new ModList();
  if (node.type === 'Keystone') {
    if (includeKeystoneMods) {
      modList.AddList(node.modList?.list);
    }
    if (node.keystoneMod) {
      modList.AddMod(node.keystoneMod);
    }
  } else {
    modList.AddList(node.modList?.list);
  }

  const cachedData = (GlobalCache as any).cachedData[env.mode];
  if (env.radiusJewelList.length > 0 && !cachedData.radiusJewelData) {
    refreshJewelStatCache(env);
  }
  // Run first pass radius jewels // jewel functions caught by jewelOtherFuncs
  for (const rad of env.radiusJewelList) {
    if (rad.type === 'Other' && rad.nodes[node.id] && rad.nodes[node.id].type !== 'Mastery') {
      if (!rad.item.baseName.includes('Time-Lost') && !rad.item.baseName.includes('Timeless Jewel')) {
        runRadiusJewelFunc(rad, node, modList, rad.data);
      } else if (node.type === 'Normal' || node.type === 'Notable') {
        const cache = cachedData.radiusJewelData[rad.nodeId];
        if (!cache || cache.hash !== rad.jewelHash) {
          refreshJewelStatCache(env);
        }
        if (node.type === 'Normal' && node.isAttribute && cache && cache.attributeModList.list.length > 0) {
          modList.CopyList(cache.attributeModList.list);
        } else if (node.type === 'Normal' && !node.isAttribute && cache && cache.smallModList.list.length > 0) {
          modList.CopyList(cache.smallModList.list);
        } else if (node.type === 'Notable' && cache && cache.notableModList.list.length > 0) {
          modList.CopyList(cache.notableModList.list);
        }
        break;
      }
    }
  }

  // prefilter the modlist so that every :Flag() call does not have to go through the entire mod list
  let hasNoEffect = false, hasAllocNoEffect = false, hasScale = false, hasOtherEffect = false, hasExtraSkill = false, hasExplode = false;
  for (const { name } of modList.list) {
    if (name === 'PassiveSkillHasNoEffect') {
      hasNoEffect = true;
    } else if (name === 'AllocatedPassiveSkillHasNoEffect') {
      hasAllocNoEffect = true;
    } else if (name === 'PassiveSkillEffect') {
      hasScale = true;
    } else if (name === 'PassiveSkillHasOtherEffect') {
      hasOtherEffect = true;
    } else if (name === 'ExtraSkill') {
      hasExtraSkill = true;
    } else if (name === 'CanExplode') {
      hasExplode = true;
    }
  }

  if ((hasNoEffect && modList.Flag(undefined, 'PassiveSkillHasNoEffect')) || (env.allocNodes[node.id] && (hasAllocNoEffect && modList.Flag(undefined, 'AllocatedPassiveSkillHasNoEffect')))) {
    wipe(modList);
    hasScale = false;
    hasOtherEffect = false;
    hasExtraSkill = false;
    hasExplode = false;
  }

  // Apply effect scaling
  if (hasScale) {
    const scale = calcLib.mod(modList, undefined, 'PassiveSkillEffect');
    if (scale !== 1) {
      const scaledList = new ModList();
      scaledList.ScaleAddList(modList.list, scale);
      modList = scaledList;
    }
  }

  // Run second pass radius jewels
  let rescan = false;
  for (const rad of env.radiusJewelList) {
    if (rad.nodes[node.id] && rad.nodes[node.id].type !== 'Mastery' && (rad.type === 'Threshold' || (rad.type === 'Self' && env.allocNodes[node.id]) || (rad.type === 'SelfUnalloc' && !env.allocNodes[node.id]))) {
      runRadiusJewelFunc(rad, node, modList, rad.data);
      rescan = true;
      hasOtherEffect = false;
      hasExtraSkill = false;
      hasExplode = false;
    }
  }

  if (rescan) {
    for (const { name } of modList.list) {
      if (name === 'PassiveSkillHasOtherEffect') {
        hasOtherEffect = true;
      } else if (name === 'ExtraSkill') {
        hasExtraSkill = true;
      } else if (name === 'CanExplode') {
        hasExplode = true;
      }
    }
  }

  if (hasOtherEffect && modList.Flag(undefined, 'PassiveSkillHasOtherEffect')) {
    const newMods = modList.List(undefined, 'NodeModifier');
    for (let i = 0; i < newMods.length; i++) {
      const mod = newMods[i].mod;
      if (i === 0) {
        wipe(modList);
        hasExtraSkill = false;
        hasExplode = false;
      }
      if (mod.name === 'ExtraSkill') {
        hasExtraSkill = true;
      } else if (mod.name === 'CanExplode') {
        hasExplode = true;
      }
      modList.AddMod(mod);
    }
  }

  node.grantedSkills = wipe(node.grantedSkills ?? []);
  if (hasExtraSkill) {
    const list = modList.List(undefined, 'ExtraSkill');
    for (const skill of list) {
      if (skill.name !== 'Unknown') {
        node.grantedSkills.push({
          skillId: skill.skillId,
          level: skill.level,
          noSupports: skill.noSupports,
          source: 'Tree:' + node.id,
        });
      }
    }
  }

  if (hasExplode) {
    if (modList.Flag(undefined, 'CanExplode')) {
      env.explodeSources.push(node);
    }
  }

  for (const mod of modList.list as any[]) {
    let added = false;
    for (let j = mod.tags.length - 1; j >= 0; j--) {
      if (mod.tags[j].type === 'Condition' && mod.tags[j].var && /^WeaponSet/.test(mod.tags[j].var)) {
        added = true;
        if (node.allocMode !== 0) { // only update the conditional for WS1/WS2
          mod.tags[j].var = 'WeaponSet' + node.allocMode;
        } else { // if normal and condition exists, remove it
          mod.tags.splice(j, 1);
        }
      }
    }
    // only add the conditional for WS1/WS2
    if (!added && node.allocMode !== 0) {
      mod.tags.push({ type: 'Condition', var: 'WeaponSet' + node.allocMode });
    } else if (truthy(mod.parsedLine)) {
      const jewelSource = Number(mod.source.match(/\d+/)?.[0]);
      if (env.build.spec.nodes[jewelSource].allocMode !== 0) {
        mod.tags.push({ type: 'Condition', var: 'WeaponSet' + env.build.spec.nodes[jewelSource].allocMode });
      }
    }

    let hasWSCondition = false;
    // if the jewelMod has a WS Condition, only add the incEffect given it matches the activeWeaponSet
    // otherwise the mod came from a jewel that is allocMode 0, so it always applies
    if (mod.name === 'JewelSmallPassiveSkillEffect') {
      for (const modCriteria of mod.tags) {
        if (modCriteria.type === 'Condition' && modCriteria.var && /^WeaponSet/.test(modCriteria.var)) {
          if (Number(modCriteria.var.match(/(\d)/)?.[1]) === env.weaponSet) {
            localSmallIncEffect = localSmallIncEffect + mod.value;
          }
          hasWSCondition = true;
        }
      }
      if (!hasWSCondition) {
        localSmallIncEffect = localSmallIncEffect + mod.value;
      }
    }
    if (mod.name === 'JewelNotablePassiveSkillEffect') {
      for (const modCriteria of mod.tags) {
        if (modCriteria.type === 'Condition' && modCriteria.var && /^WeaponSet/.test(modCriteria.var)) {
          if (Number(modCriteria.var.match(/(\d)/)?.[1]) === env.weaponSet) {
            localNotableIncEffect = localNotableIncEffect + mod.value;
          }
          hasWSCondition = true;
        }
      }
      if (!hasWSCondition) {
        localNotableIncEffect = localNotableIncEffect + mod.value;
      }
    }
  }

  // Apply Inc Node scaling from Hulking Form
  if ((incSmallPassiveSkill + localSmallIncEffect) !== 0 && node.type === 'Normal' && !node.isQuestReward && !node.isAttribute && !node.ascendancyName) {
    const scale = 1 + (incSmallPassiveSkill + localSmallIncEffect) / 100;
    const scaledList = new ModList();
    scaledList.ScaleAddList(modList.list, scale);
    modList = scaledList;
  }

  if (localNotableIncEffect > 0 && node.type === 'Notable' && !node.isQuestReward && !node.isAttribute && !node.ascendancyName) {
    const scale = 1 + localNotableIncEffect / 100;
    const scaledList = new ModList();
    scaledList.ScaleAddList(modList.list, scale);
    modList = scaledList;
  }

  return modList;
}

// Build list of modifiers from the listed tree nodes
export function buildModListForNodeList(env: any, nodeList: Record<string, any>, finishJewels?: boolean, includeKeystoneMods?: boolean): ModList {
  // Initialise radius jewels
  for (const rad of env.radiusJewelList) {
    wipe(rad.data);
    rad.data.modSource = 'Tree:' + rad.nodeId;
  }

  // calculate inc from SmallPassiveSkillEffect
  let inc = 0;
  for (const node of Object.values(nodeList)) {
    inc = inc + node.modList.Sum('INC', undefined, 'SmallPassiveSkillEffect');
  }

  // Add node modifiers
  const modList = new ModList();
  // Outside MAIN mode the per-node list is merged into modList and then
  // dropped, so a single list can be recycled for every node instead of
  // allocating one each time.
  const scratch = env.mode !== 'MAIN' ? new ModList() : undefined;
  for (const node of Object.values(nodeList)) {
    const nodeModList = buildModListForNode(env, node, scratch, inc, includeKeystoneMods);
    modList.AddList(nodeModList.list);
    if (env.mode === 'MAIN') {
      node.finalModList = nodeModList;
    }
  }

  if (finishJewels) {
    // Process extra radius nodes; these are unallocated nodes near conversion or threshold jewels that need to be processed
    for (const node of Object.values(env.extraRadiusNodeList) as any[]) {
      const nodeModList = buildModListForNode(env, node, scratch, inc);
      if (env.mode === 'MAIN') {
        node.finalModList = nodeModList;
      }
    }

    // Finalise radius jewels
    for (const rad of env.radiusJewelList) {
      runRadiusJewelFunc(rad, undefined, modList, rad.data);
      if (env.mode === 'MAIN') {
        if (!rad.item.jewelRadiusData) {
          rad.item.jewelRadiusData = {};
        } // used to calc Attributes in radius in itemsTab
        rad.item.jewelRadiusData[rad.nodeId] = rad.data;
      }
    }
  }

  return modList;
}

export function wipeEnv(env: any, accelerate: any) {
  // Reused skills skip the weapon setup that enables Hollow Palm Technique.
  const hollowPalm = accelerate.skills && env.modDB.conditions.HollowPalm;

  // Always wipe the below as we will be pushing in the modifiers,
  // multipliers and conditions for player and enemy DBs via `parent`
  // extensions of those DBs later which allow us to do a table-pointer
  // link and save time on having to do a copyTable() function.
  wipe(env.modDB.mods);
  wipe(env.modDB.conditions);
  wipe(env.modDB.multipliers);
  wipe(env.enemyDB.mods);
  wipe(env.enemyDB.conditions);
  wipe(env.enemyDB.multipliers);
  if (env.minion) {
    wipe(env.minion.modDB.mods);
    wipe(env.minion.modDB.conditions);
    wipe(env.minion.modDB.multipliers);
  }

  if (hollowPalm) {
    env.modDB.conditions.HollowPalm = true;
  }

  if (accelerate.everything) {
    return;
  }

  // Passive tree node allocations
  // Also in a further pass tracks Legion influenced mods
  if (!accelerate.nodeAlloc) {
    wipe(env.allocNodes);
    // Usually states: `Allocates <NAME>` (e.g., amulet anointment)
    wipe(env.grantedPassives);
    wipe(env.grantedSkillsNodes);
  }

  if (!accelerate.requirementsItems) {
    // Item-related tables
    wipe(env.itemModDB.mods);
    wipe(env.itemModDB.conditions);
    wipe(env.itemModDB.multipliers);
    // 1) Jewels and Jewel-Radius related node modifications
    // 2) Player items
    // 3) Granted Skill from items (e.g., Curse on Hit rings)
    // 4) Flasks
    wipe(env.radiusJewelList);
    wipe(env.extraRadiusNodeList);
    wipe(env.player.itemList);
    wipe(env.grantedSkillsItems);
    wipe(env.flasks);
    wipe(env.charms);
    wipe(env.equippedCharms);

    // Special / Unique Items that have their own ModDB()
    if (env.talismanModList) {
      wipe(env.talismanModList);
    }
    if (env.theIronMass) {
      wipe(env.theIronMass);
    }
    if (env.weaponModList1) {
      wipe(env.weaponModList1);
    }

    // Requirements from Items (Str, Dex, Int)
    wipe(env.requirementsTableItems);
  }

  // Requirements from Gems (Str, Dex, Int)
  if (!accelerate.requirementsGems) {
    wipe(env.requirementsTableGems);
  }

  if (!accelerate.skills) {
    // Player Active Skills generation
    wipe(env.player.activeSkillList);
    env.sourceGemPropertyInfo = new Map(); // keyed by the gem instance

    // Enhances Active Skills with skill ModFlags, KeywordFlags
    // and modifiers that affect skill scaling (e.g., global buffs/effects)
    wipe(env.auxSkillList);
  }
}

export function getGemModList(env: any, groupCfg: any, socketColor?: string, socketNum?: number) {
  const gemCfg: any = copyTable(groupCfg, true);
  gemCfg.socketColor = socketColor;
  gemCfg.socketNum = socketNum;
  return env.modDB.Tabulate('LIST', gemCfg, 'GemProperty');
}

export const skillTypeForKeyword: Record<string, number> = {};
for (const [name, skillType] of Object.entries(SkillType)) {
  skillTypeForKeyword[name.toLowerCase()] = skillType;
}

export function effectIsType(effect: any, keyword: string): any {
  if (effect.gemData) {
    return calcLib.gemIsType(effect, keyword, true);
  }
  // Skills granted without a gem (e.g. by item mods) have no gem tags, so their skill types decide
  const skillTypes = effect.grantedEffect.skillTypes;
  return keyword === 'all' || keyword === 'grants_active_skill'
    || (keyword === 'elemental' && (skillTypes[SkillType.Fire] || skillTypes[SkillType.Cold] || skillTypes[SkillType.Lightning]))
    || (skillTypeForKeyword[keyword] !== undefined && skillTypes[skillTypeForKeyword[keyword]]);
}

export function applyGemMods(effect: any, modList: any[]) {
  for (const mod of modList) {
    let match: any = true;
    const value = mod.value;
    if (value.keywordList) {
      for (const keyword of value.keywordList) {
        if (!effectIsType(effect, keyword)) {
          match = false;
          break;
        }
      }
    } else if (!effectIsType(effect, value.keyword)) {
      match = false;
    }
    if (value.gemRequirements) {
      for (const [req, val] of Object.entries(value.gemRequirements) as [string, number][]) {
        match = match && effect.gemData && effect.gemData[req] > val;
      }
    }
    if (match) {
      effect[value.key] = (effect[value.key] ?? 0) + value.value;
      effect.gemPropertyInfo = effect.gemPropertyInfo ?? [];
      effect.gemPropertyInfo.push(mod);
    }
  }
}

export function applySocketMods(env: any, gem: any, groupCfg: any, socketNum: number, modSource?: string) {
  const socketCfg: any = copyTable(groupCfg, true);
  socketCfg.skillGem = gem;
  socketCfg.socketNum = socketNum;
  for (const value of env.modDB.List(socketCfg, 'SocketProperty')) {
    env.player.modDB.AddMod(setSource(value.value, modSource ?? groupCfg.slotName ?? ''));
  }
}

export function addBestSupport(supportEffect: any, appliedSupportList: any[], mode: string) {
  let add = true;
  for (let index = 0; index < appliedSupportList.length; index++) {
    const otherSupport = appliedSupportList[index];
    // Check if there's another better support already present
    if (supportEffect.grantedEffect.id === otherSupport.grantedEffect.id) {
      add = false;
      if (supportEffect.level > otherSupport.level || (supportEffect.level === otherSupport.level && supportEffect.quality > otherSupport.quality)) {
        if (mode === 'MAIN') {
          otherSupport.superseded = true;
        }
        appliedSupportList[index] = supportEffect;
      } else {
        supportEffect.superseded = true;
      }
      break;
    } else if (supportEffect.grantedEffect.gemFamily && otherSupport.grantedEffect.gemFamily) {
      for (const family of supportEffect.grantedEffect.gemFamily) {
        for (const otherFamily of otherSupport.grantedEffect.gemFamily) {
          if (family === otherFamily) {
            add = false;
            if (mode === 'MAIN') {
              otherSupport.superseded = true;
            }
            appliedSupportList[index] = supportEffect;
            break;
          }
        }
      }
    } else if (supportEffect.grantedEffect.plusVersionOf === otherSupport.grantedEffect.id) {
      add = false;
      if (mode === 'MAIN') {
        otherSupport.superseded = true;
      }
      appliedSupportList[index] = supportEffect;
    } else if (otherSupport.grantedEffect.plusVersionOf === supportEffect.grantedEffect.id) {
      add = false;
      supportEffect.superseded = true;
    }
  }
  if (add) {
    appliedSupportList.push(supportEffect);
  }
}

/** `gemIndex` counts from 1, as the SocketedIn tags do. `processedSockets` is keyed by the gem instance itself, so it is a Map. */
export function processGrantedEffect(grantedEffect: any, gemInstance: any, env: any, groupCfg: any, gemIndex: number, propertyModList: any[], processedSockets: Map<any, boolean>, targetListList: any[][]) {
  if (!grantedEffect || !grantedEffect.support) {
    return;
  }
  const supportEffect: any = {
    grantedEffect: grantedEffect,
    level: gemInstance.level,
    quality: gemInstance.quality,
    srcInstance: gemInstance,
    gemData: gemInstance.gemData,
    superseded: false,
    isSupporting: new Map(),
  };
  if (env.mode === 'MAIN') {
    gemInstance.displayEffect = supportEffect;
    gemInstance.supportEffect = supportEffect;
  }
  if (gemInstance.gemData) {
    const playerItems = env.player.itemList;
    const socketedIn = playerItems[groupCfg.slotName]?.sockets?.[gemIndex - 1];
    applyGemMods(supportEffect, socketedIn ? getGemModList(env, groupCfg, socketedIn.color, gemIndex) : propertyModList);
    if (!processedSockets.get(gemInstance)) {
      processedSockets.set(gemInstance, true);
      applySocketMods(env, gemInstance.gemData, groupCfg, gemIndex, playerItems[groupCfg.slotName]?.name);
      // Keep track of the gem count for each color socketed in this group
      groupCfg.intelligenceGems = (groupCfg.intelligenceGems ?? 0) + (gemInstance.gemData.tags.intelligence ? 1 : 0);
      groupCfg.dexterityGems = (groupCfg.dexterityGems ?? 0) + (gemInstance.gemData.tags.dexterity ? 1 : 0);
      groupCfg.strengthGems = (groupCfg.strengthGems ?? 0) + (gemInstance.gemData.tags.strength ? 1 : 0);
    }
  }
  // Validate support gem level in case there is no active skill (and no full calculation)
  calcLib.validateGemLevel(supportEffect);

  for (const targetList of targetListList) {
    addBestSupport(supportEffect, targetList, env.mode);
  }
}

export function getNormalizedSkillLevel(grantedSkill: any): number {
  // Levels in socketGroup.gemList[1].level are normalized
  // grantedSkill.level is not causing group match miss which causes all things that rely on group order to fail
  const normalizedGrantedSkill: any = {
    grantedEffect: data.skills[grantedSkill.skillId],
    level: grantedSkill.level,
  };
  calcLib.validateGemLevel(normalizedGrantedSkill);
  return normalizedGrantedSkill.level;
}

export function getGrantedSkillLevel(gemData: any, maxLevel: number, characterLevel: number, modDB?: ModStore): number {
  let str = 0, dex = 0, int = 0;
  if (modDB) {
    str = Math.max(round(calcLib.val(modDB, 'Str')), 0);
    dex = Math.max(round(calcLib.val(modDB, 'Dex')), 0);
    int = Math.max(round(calcLib.val(modDB, 'Int')), 0);
  }
  for (let level = maxLevel; level >= 1; level--) {
    const levelData = gemData.grantedEffect.levels[level];
    const levelRequirement = levelData?.levelRequirement;
    if (truthy(levelRequirement) && levelRequirement <= characterLevel && (!modDB
      || (calcLib.getGemStatRequirement(levelRequirement, gemData.reqStr, false) <= str
      && calcLib.getGemStatRequirement(levelRequirement, gemData.reqDex, false) <= dex
      && calcLib.getGemStatRequirement(levelRequirement, gemData.reqInt, false) <= int))) {
      return level;
    }
  }
  // Some granted skills only define higher levels (Pinnacle of Power has only 20)
  let lowest: number | undefined;
  for (const key of Object.keys(gemData.grantedEffect.levels)) {
    const level = Number(key);
    if (!Number.isNaN(level) && (lowest === undefined || level < lowest)) {
      lowest = level;
    }
  }
  return lowest ?? 1;
}

export const defaultAttackSlots = [
  ['Weapon 1', 'Weapon 2'],
  ['Weapon 1 Swap', 'Weapon 2 Swap'],
  ['Weapon 1 Set 3', 'Weapon 2 Set 3'],
];

// True if one of the item's active implicit or explicit modifiers grants the given resistance
// (for "per Equipped Item with a <Type> Resistance Modifier"); "all Elemental Resistances" counts for each element
export function itemHasResistModifier(item: any, resist: string): boolean {
  for (const modLines of [item.implicitModLines, item.explicitModLines]) {
    if (!modLines) break; // ipairs stops at the first nil
    for (const modLine of modLines) {
      if (modLine.modList && item.CheckModLineVariant(modLine)) {
        for (const mod of modLine.modList) {
          if (mod.type === 'BASE' && (mod.name === resist + 'Resist' || (resist !== 'Chaos' && mod.name === 'ElementalResist'))) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

export const thornsStats = ['PhysicalMin', 'PhysicalMax', 'FireMin', 'FireMax', 'ColdMin', 'ColdMax', 'LightningMin', 'LightningMax', 'ChaosMin', 'ChaosMax'];
export function modDBHasThornsDamage(modDB: any): boolean {
  for (const stat of thornsStats) {
    const mods = modDB.mods.get(stat);
    if (mods) {
      for (const mod of mods) {
        if (mod.type === 'BASE' && ((mod.flags ?? 0n) & ModFlag.Thorns) !== 0n) {
          return true;
        }
      }
    }
  }
  return !!modDB.parent && modDBHasThornsDamage(modDB.parent);
}

export function defaultRadiusJewelFunc(node: any, out: ModList, data: any) {
  // Default function just tallies all stats in radius
  if (node) {
    for (const stat of ['Str', 'Dex', 'Int']) {
      data[stat] = (data[stat] ?? 0) + out.Sum('BASE', undefined, stat);
    }
  }
}

export function replaceWeaponSetActiveSkills(targetEnv: any, sourceEnv: any, sourceSet: number) {
  const replacements = new Map<any, any[]>();
  for (const activeSkill of sourceEnv.player.activeSkillList) {
    const group = activeSkill.socketGroup;
    if (group && group.usingSkillSet === sourceSet) {
      if (!replacements.has(group)) {
        replacements.set(group, []);
      }
      replacements.get(group)!.push(activeSkill);
    }
  }
  const replaced = new Set<any>();
  const activeSkillList: any[] = [];
  for (const activeSkill of targetEnv.player.activeSkillList) {
    const group = activeSkill.socketGroup;
    const groupReplacements = replacements.get(group);
    if (groupReplacements) {
      if (!replaced.has(group)) {
        replaced.add(group);
        for (const replacement of groupReplacements) {
          activeSkillList.push(replacement);
        }
      }
    } else {
      activeSkillList.push(activeSkill);
    }
  }
  targetEnv.player.activeSkillList = activeSkillList;
}

export function socketGroupHasGem(socketGroup: any, gemInstance: any): boolean {
  for (const existing of socketGroup.gemList) {
    if ((truthy(gemInstance.gemId) && existing.gemId === gemInstance.gemId)
      || (truthy(gemInstance.skillId) && existing.skillId === gemInstance.skillId)
      || (!truthy(gemInstance.gemId) && !truthy(gemInstance.skillId) && existing.nameSpec === gemInstance.nameSpec)) {
      return true;
    }
  }
  return false;
}

/** `migratedGroups` is keyed by the socket group itself, so it is a Map. */
export function migrateLegacySlotSupports(socketGroup: any, legacyGroups: any[], migratedGroups: Map<any, boolean>) {
  for (const legacyGroup of legacyGroups) {
    for (const gemInstance of legacyGroup.gemList) {
      const grantedEffect = gemInstance.grantedEffect || (gemInstance.gemData && gemInstance.gemData.grantedEffect);
      if (grantedEffect && grantedEffect.support) {
        migratedGroups.set(legacyGroup, true);
        if (!socketGroupHasGem(socketGroup, gemInstance)) {
          socketGroup.gemList.push(copyTable(gemInstance, true));
        }
      }
    }
  }
}

export function getGrantedSkillGroupKey(source?: string, slot?: string, skillId?: string): string {
  return (source ?? '') + '\0' + (slot ?? '') + '\0' + (skillId ?? '');
}

export const grantedSkillGroupStateFields = ['label', 'enabled', 'includeInFullDPS', 'groupCount', 'set1', 'set2', 'set3', 'mainActiveSkill', 'mainActiveSkillCalcs'];
export function isGrantedSkillGroupCustomized(build: any, group: any): boolean {
  const sourceSlot = (group.sourceItem || group.source === 'Default Attack') && truthy(group.slot) && build.itemsTab.slots[group.slot];
  return !!(group.gemList.length > 1 || (truthy(group.label) && /\S/.test(group.label)) || group.enabled === false
    || group.includeInFullDPS || (group.groupCount !== undefined && group.groupCount !== null)
    || (!(sourceSlot && truthy(sourceSlot.weaponSet)) && (group.set1 === false || group.set2 === false || group.set3 === false))
    || (truthy(group.mainActiveSkill) && group.mainActiveSkill !== 1) || (truthy(group.mainActiveSkillCalcs) && group.mainActiveSkillCalcs !== 1));
}

export function cacheGrantedSkillGroupState(build: any, group: any): any {
  if (!isGrantedSkillGroupCustomized(build, group)) {
    return undefined;
  }
  const state: any = { gemList: [] };
  for (const field of grantedSkillGroupStateFields) {
    state[field] = group[field];
  }
  for (let index = 1; index < group.gemList.length; index++) {
    const support: any = copyTable(group.gemList[index], true);
    support.displayEffect = undefined;
    support.supportEffect = undefined;
    state.gemList.push(support);
  }
  return state;
}
