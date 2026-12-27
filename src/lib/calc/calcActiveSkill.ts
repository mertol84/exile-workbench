// Modules/CalcActiveSkill.lua (lines 1-1268, the whole file) from Path of Building for PoE2, at commit cce19dded62c.
// Active skill setup. Path of Building is MIT licensed, Copyright (c) 2016 David Gowor; this translation keeps that notice.
//
// Values that Lua counts from 1 and that builds save or tags compare (statSet.index, skillPart, skillMinionSkill, the keys of
// skillMinionSkillStatSetIndexLookup) still count from 1 here; one is taken off only where they index an array.
// Tables read by gem level, monster level or weapon slot number go through at(), which takes Lua's number whether the table
// arrived as an array (counting from 0) or as a map that kept its Lua keys.
// Tables Lua keys by a gem instance (isSupporting, env.sourceGemPropertyInfo) are Maps.
import { calcLib } from './calcTools.ts';
import { initEnv } from './calcSetup/initEnv.ts';
import { copyTable, floor, round, weaponSetSlotName, wipeTable } from './common.ts';
import { data } from './data.ts';
import { KeywordFlag, ModFlag, matchKeywordFlags } from './flags.ts';
import { SkillType } from './generated.ts';
import { compareModParams, ModDB, ModList } from './modStore.ts';
import type { Mod, Tag } from './modStore.ts';

/** Lua's truth: everything but nil and false, 0 and "" included. */
const truthy = (v: any): boolean => v !== undefined && v !== null && v !== false;
/** Lua's `a and b`, when a false result only has to count as "nothing". */
const when = (cond: any, value: any): any => (truthy(cond) && truthy(value) ? value : undefined);
/** The array part of a table that may also carry named fields, such as a stat map entry { mod, mod, div = 1000 }. */
function listOf(t: any): any[] {
  if (!t) return [];
  if (Array.isArray(t)) return t;
  const out: any[] = [];
  for (let i = 1; t[i] !== undefined; i++) out.push(t[i]);
  return out;
}
/** Lua's t[n] for a table of consecutive numbers: an array here, or a map with its keys unchanged. */
const at = (t: any, n: any): any => (t === undefined || t === null || !truthy(n) ? undefined : Array.isArray(t) ? t[n - 1] : t[n]);
/** #levels, for a table read by level. */
function levelCount(levels: any): number {
  if (Array.isArray(levels)) return levels.length;
  let n = 0;
  while (levels[n + 1] !== undefined) n++;
  return n;
}
/** A source and one tag for NewMod. Without a source Lua leaves a hole before the tag, so the tag is not read either. */
const sourceAndTag = (source: string | undefined, tag: Tag | undefined): (string | Tag)[] => (source === undefined ? [] : tag ? [source, tag] : [source]);
const upperFirst = (s: string) => s.replace(/^[a-z]/, (c) => c.toUpperCase());

// Merge level modifier with given mod list
const mergeLevelCache = new WeakMap<Mod, Map<any, Mod>>();
export function mergeLevelMod(modList: any, mod: Mod, value?: any): void {
  if (!truthy(value)) {
    modList.AddMod(mod);
    return;
  }
  let cache = mergeLevelCache.get(mod);
  if (!cache) {
    cache = new Map();
    mergeLevelCache.set(mod, cache);
  }
  const cached = cache.get(value);
  if (cached) {
    modList.AddMod(cached);
  } else {
    // A shallow copy in Lua has its own array part, so the tag list is copied too (the tags themselves stay shared)
    const newMod: Mod = { ...mod, tags: [...mod.tags] };
    if (newMod.value && typeof newMod.value === 'object') {
      newMod.value = { ...newMod.value };
      if (newMod.value.mod) {
        newMod.value.mod = { ...newMod.value.mod, tags: [...(newMod.value.mod.tags ?? [])] };
        newMod.value.mod.value = value;
      } else {
        newMod.value.value = value;
      }
    } else {
      newMod.value = value;
    }
    cache.set(value, newMod);
    modList.AddMod(newMod);
  }
}

// allow Multiplier mods to be scaled by sources of the multipliedVariableEffect, e.g. var = RemovablePowerCharges, scalar = ConsumedPowerChargeEffect
// e.g. Pinnacle of Power, I had this scaling logic in ModStore prior as tag.scalar but it was not working with the Buff portion
export function checkForScalarMultiplier(modOrGroup: any, modList: any): number {
  let scale = 0;
  if (modOrGroup.scalar) {
    scale = modList.Sum('BASE', undefined, 'Multiplier:' + modOrGroup.scalar);
  } else {
    for (const config of modOrGroup.name ? (modOrGroup.tags as any[]) : listOf(modOrGroup)) {
      if (config.scalar) {
        scale = modList.Sum('BASE', undefined, 'Multiplier:' + config.scalar);
        break;
      }
    }
  }
  return 1 + scale / 100;
}

export function isGlobalEffect(modOrGroup: any): boolean {
  const modList: Mod[] = modOrGroup.name ? [modOrGroup] : listOf(modOrGroup);
  for (const mod of modList) {
    for (const tag of mod.tags) {
      if (tag.type === 'GlobalEffect') {
        return true;
      }
    }
  }
  return false;
}

export function mergeStatSet(set: any, onlyGlobals: boolean | undefined, skillEffect: any, grantedEffect: any, env: any, extraStats: any[] | undefined, modList: any, selectedGlobalStats: Record<string, boolean>): void {
  const stats: Record<string, number> = calcLib.buildSkillInstanceStats(skillEffect, grantedEffect, set, env.useAltGemQualityStats);
  if (extraStats && extraStats[0]) {
    for (const stat of extraStats) {
      stats[stat.key] = (stats[stat.key] ?? 0) + stat.value;
    }
  }
  for (const [stat, statValue] of Object.entries(stats)) {
    const map = set.statMap[stat];
    if (map) {
      // Some mods need different scalars for different stats, but the same value.  Putting them in a group allows this
      for (const modOrGroup of listOf(map)) {
        const isGlobal = isGlobalEffect(modOrGroup);
        if (isGlobal && !onlyGlobals) {
          selectedGlobalStats[stat] = true;
        }
        if ((!onlyGlobals || isGlobal) && !(onlyGlobals && selectedGlobalStats[stat])) {
          const scalar = checkForScalarMultiplier(modOrGroup, modList);
          // Found a mod, since all mods have names
          if (modOrGroup.name) {
            modOrGroup.source = `Skill:${grantedEffect.id}`;
            mergeLevelMod(modList, modOrGroup, truthy(map.value) ? map.value : statValue * (map.mult ?? 1) * scalar / (map.div ?? 1) + (map.base ?? 0));
          } else {
            for (const mod of listOf(modOrGroup)) {
              const scalar = checkForScalarMultiplier(mod, modList);
              mod.source = `Skill:${grantedEffect.id}`;
              mergeLevelMod(modList, mod, truthy(modOrGroup.value) ? modOrGroup.value : statValue * (modOrGroup.mult ?? 1) * scalar / (modOrGroup.div ?? 1) + (modOrGroup.base ?? 0));
            }
          }
        }
      }
    }
  }
}

// Merge skill effect modifiers with given mod list
// If a stat set is provided, merge it and global effects from the other stat sets
export function mergeSkillInstanceMods(env: any, modList: any, skillEffect: any, statSet?: any, extraStats?: any[]): void {
  calcLib.validateGemLevel(skillEffect);
  // Verify that statSet provided is from skillEffect
  if (statSet && !skillEffect.grantedEffect.statSets.includes(statSet)) {
    return;
  }
  const selectedGlobalStats: Record<string, boolean> = {};
  const grantedEffect = skillEffect.grantedEffect;
  for (const set of statSet ? [statSet] : grantedEffect.statSets) {
    mergeStatSet(set, undefined, skillEffect, grantedEffect, env, extraStats, modList, selectedGlobalStats);
    modList.AddList(set.baseMods);
  }
  if (statSet) {
    for (const set of grantedEffect.statSets) {
      if (set !== statSet) {
        mergeStatSet(set, true, skillEffect, grantedEffect, env, extraStats, modList, selectedGlobalStats);
        for (const baseMod of set.baseMods ?? []) {
          if (isGlobalEffect(baseMod)) {
            modList.AddMod(baseMod);
          }
        }
      }
    }
  }
}

// A saved stat set may have been removed. Keep the selection used by the dropdown and future saves in sync.
export function resolveStatSetIndex(grantedEffect: any, selections: any, key: string | number): number {
  const index = selections ? selections[key] : undefined;
  if (truthy(index) && !grantedEffect.statSets[index - 1]) {
    selections[key] = 1;
    return 1;
  }
  return index ?? 1;
}

// Create an active skill using the given active gem and list of support gems
// It will determine the base flag set, and check which of the support gems can support this skill
export function createActiveSkill(activeEffect: any, supportList: any[], env: any, actor: any, socketGroup?: any, summonSkill?: any): any {
  const activeSkill: any = {
    activeEffect,
    supportList,
    actor,
    summonSkill,
    socketGroup,
    skillData: {},
    buffList: [],
  };

  const activeGrantedEffect = activeEffect.grantedEffect;

  // Initialise skill types
  activeSkill.skillTypes = copyTable(activeGrantedEffect.skillTypes);
  if (activeGrantedEffect.minionSkillTypes) {
    activeSkill.minionSkillTypes = copyTable(activeGrantedEffect.minionSkillTypes);
  }

  // Initialise skill flag set ('attack', 'projectile', etc)
  let skillFlags: Record<string, any>;
  let statSet: any;
  if (env.mode === 'CALCS') {
    statSet = activeEffect.grantedEffect.statSets[activeEffect.statSetCalcs.index - 1];
    skillFlags = statSet ? copyTable(statSet.baseFlags) : {};
    activeEffect.statSetCalcs.statSet = statSet;
    activeEffect.statSetCalcs.skillFlags = skillFlags;
  } else {
    statSet = activeEffect.grantedEffect.statSets[activeEffect.statSet.index - 1];
    skillFlags = statSet ? copyTable(statSet.baseFlags) : {};
    activeEffect.statSet.statSet = statSet;
    activeEffect.statSet.skillFlags = skillFlags;
  }
  // An exported hit = false marks a part that deals no hit despite its skill types.
  if (skillFlags.hit === undefined || skillFlags.hit === null) {
    skillFlags.hit = activeSkill.skillTypes[SkillType.Attack] || activeSkill.skillTypes[SkillType.Damage] || activeSkill.skillTypes[SkillType.Projectile];
  }
  // Burning ground and other ignite spells set fakeHit directly in their base flags.
  if (skillFlags.fakeHit) {
    activeSkill.fakeHitAilment = 'Ignite';
  }

  // Process support skills
  activeSkill.effectList = [activeEffect];
  const rejectedSupportsIndices: (number | undefined)[] = [];

  for (const [index, supportEffect] of supportList.entries()) {
    // Pass 1: Add skill types from compatible supports
    if (calcLib.canGrantedEffectSupportActiveSkill(supportEffect.grantedEffect, activeSkill)) {
      for (const skillType of supportEffect.grantedEffect.addSkillTypes) {
        activeSkill.skillTypes[skillType] = true;
      }
    } else {
      rejectedSupportsIndices.push(index);
    }
  }

  // loop over rejected supports until none are added.
  // Makes sure that all skillType flags that should be added are added regardless of support gem order in group
  let notAddedNewSupport = true;
  do {
    notAddedNewSupport = true;
    // Lua's ipairs stops at the first index cleared by an earlier round, so this does too
    for (let index = 0; rejectedSupportsIndices[index] !== undefined; index++) {
      const supportEffect = supportList[rejectedSupportsIndices[index]!];
      if (calcLib.canGrantedEffectSupportActiveSkill(supportEffect.grantedEffect, activeSkill)) {
        notAddedNewSupport = false;
        rejectedSupportsIndices[index] = undefined;
        for (const skillType of supportEffect.grantedEffect.addSkillTypes) {
          activeSkill.skillTypes[skillType] = true;
        }
      }
    }
  } while (!notAddedNewSupport);

  for (const supportEffect of supportList) {
    // Pass 2: Add all compatible supports
    if (calcLib.canGrantedEffectSupportActiveSkill(supportEffect.grantedEffect, activeSkill)) {
      activeSkill.effectList.push(supportEffect);
      // Track how many active skills are supported by this support effect
      if (supportEffect.isSupporting && activeEffect.srcInstance) {
        if (!(supportEffect.isSupporting instanceof Map)) supportEffect.isSupporting = new Map();
        supportEffect.isSupporting.set(activeEffect.srcInstance, true);
        if (supportEffect.srcInstance !== activeEffect.srcInstance || !(activeEffect.gemData && activeEffect.gemData.grantedEffect.support)) {
          supportEffect.activeSkillLevel = activeEffect.level;
        }
      }
      if (supportEffect.grantedEffect.addFlags && !summonSkill) {
        // Support skill adds flags to supported skills (eg. Remote Mine adds 'mine')
        for (const k of Object.keys(supportEffect.grantedEffect.addFlags)) {
          skillFlags[k] = true;
        }
      }
    }
  }

  return activeSkill;
}

const supports = (supportEffect: any, gem: any): boolean => supportEffect.isSupporting instanceof Map && supportEffect.isSupporting.has(gem);

export function getSourceGemPropertyInfo(env: any, activeSkill: any): { value: any; mod: Mod }[] {
  const activeEffect = activeSkill.activeEffect;
  const sourceGem = activeEffect.srcInstance;
  if (!sourceGem || !activeEffect.gemData || activeEffect.gemData.tags.support) {
    return [];
  }

  if (!(env.sourceGemPropertyInfo instanceof Map)) env.sourceGemPropertyInfo = new Map();
  if (!env.sourceGemPropertyInfo.has(sourceGem)) {
    const modList = new ModList(activeSkill.actor.modDB);
    let supportCount = 0;
    for (const supportEffect of activeSkill.supportList) {
      if (supports(supportEffect, sourceGem)) {
        mergeSkillInstanceMods(env, modList, supportEffect);
        if (!supportEffect.grantedEffect.hidden) {
          supportCount = supportCount + 1;
        }
      }
    }
    modList.NewMod('Multiplier:SupportCount', 'BASE', supportCount, 'Support Count');
    env.sourceGemPropertyInfo.set(sourceGem, modList.Tabulate('LIST', {
      skillName: activeEffect.gemData.name,
      skillGem: activeEffect.gemData,
      slotName: activeSkill.slotName,
    }, 'SupportedGemProperty'));
  }
  return env.sourceGemPropertyInfo.get(sourceGem);
}

export function getActiveSkillDisplayName(activeSkill: any): string {
  const skillName: string = activeSkill.activeEffect.grantedEffect.name;
  const skillMinion = activeSkill.minion;
  if (skillMinion && skillMinion.minionData) {
    if (skillName.startsWith('Companion:')) {
      return 'Companion: ' + skillMinion.minionData.name;
    } else if (skillName.startsWith('Spectre:')) {
      return 'Spectre: ' + skillMinion.minionData.name;
    }
  }
  const context: string | undefined = activeSkill.activeEffect.grantedEffect.supportContext;
  if (truthy(context)) {
    return skillName + ' (' + context!.slice(0, 1).toUpperCase() + context!.slice(1) + ')';
  }
  return skillName;
}

// Copy an Active Skill
export function copyActiveSkill(env: any, mode: string, skill: any) {
  const activeEffect: any = {
    grantedEffect: skill.activeEffect.grantedEffect,
    level: skill.activeEffect.srcInstance.level,
    quality: skill.activeEffect.srcInstance.quality,
    srcInstance: skill.activeEffect.srcInstance,
    gemData: skill.activeEffect.srcInstance.gemData,
  };
  const newSkill = createActiveSkill(activeEffect, skill.supportList, env, env.player, skill.socketGroup, skill.summonSkill);
  const [newEnv] = initEnv(env.build, mode, env.override);
  buildActiveSkillModList(newEnv, newSkill);
  newSkill.skillModList = new ModList(newSkill.baseSkillModList);
  if (newSkill.minion) {
    newSkill.minion.modDB = new ModDB();
    newSkill.minion.modDB.actor = newSkill.minion;
    createMinionSkills(env, newSkill);
    newSkill.skillPartName = newSkill.minion.mainSkill.activeEffect.grantedEffect.name;
  }
  return [newSkill, newEnv] as const;
}

// Check for "asThoughUsing..." weaponTypes match, which is mechanically different from "countAs..."
export function checkAsThoughWeaponTypes(weaponData: any, weaponTypes: any[] | undefined): boolean {
  if (!weaponData.asThoughUsing || !weaponTypes) {
    return false;
  } else {
    // check if any 'usingKey' for which 'usingValue = true' is also true in weaponTypes
    for (const [usingKey, usingValue] of Object.entries(weaponData.asThoughUsing)) {
      for (const types of weaponTypes) {
        if (usingValue && types[usingKey]) return true;
      }
    }
  }
  return false;
}

// Get weapon flags and info for given weapon
export function getWeaponFlags(env: any, weaponData: any, weaponTypes: any[] | undefined, gemTags: any): readonly [bigint | undefined, any] {
  const info = env.data.weaponTypeInfo[weaponData.type];
  if (!info) {
    return [undefined, undefined] as const;
  }
  if (weaponData.cannotUseGemTag && gemTags && gemTags[weaponData.cannotUseGemTag]) {
    return [undefined, info] as const;
  }
  if (weaponTypes) {
    for (const types of weaponTypes) {
      if (!types[weaponData.type] &&
      (!weaponData.countsAsAll1H || !(types['Claw'] || types['Dagger'] || types['One Hand Axe'] || types['One Hand Mace'] || types['One Hand Sword']
      || types['Spear'])) && !(weaponData.asThoughUsing && checkAsThoughWeaponTypes(weaponData, weaponTypes))) {
        return [undefined, info] as const;
      }
    }
  }
  let flags: bigint = (ModFlag as Record<string, bigint>)[info.flag];
  if (weaponData.countsAsAll1H) {
    flags = ModFlag.Axe | ModFlag.Claw | ModFlag.Dagger | ModFlag.Mace | ModFlag.Sword | ModFlag.Spear;
  }
  if (weaponData.type !== 'None') {
    flags = flags | ModFlag.Weapon;
    if (info.oneHand) {
      flags = flags | ModFlag.Weapon1H;
    } else {
      flags = flags | ModFlag.Weapon2H;
    }
    if (info.melee) {
      flags = flags | ModFlag.WeaponMelee;
    } else {
      flags = flags | ModFlag.WeaponRanged;
    }
  }
  return [flags, info] as const;
}

// Get stats from totem base skill in case of separate active skills or skills that receive totem status via supports
export function getTotemBaseStats(activeSkill: any): { grantedEffect?: any; gemData?: any; skillLevel?: number } {
  const totemBase: { grantedEffect?: any; gemData?: any; skillLevel?: number } = {};

  if (activeSkill.skillTypes[SkillType.SummonsTotem]) { // Skill that summons totems already has stats on activeEffect
    totemBase.grantedEffect = activeSkill.activeEffect.grantedEffect;
    totemBase.gemData = activeSkill.activeEffect.gemData;
    totemBase.skillLevel = activeSkill.activeEffect.level;
  } else if (activeSkill.skillTypes[SkillType.UsedByTotem]) {
    if (activeSkill.activeEffect.grantedEffect.skillTypes[SkillType.UsedByTotem]) { // is totem skill by default
      totemBase.grantedEffect = activeSkill.activeEffect.gemData.grantedEffect;
      totemBase.gemData = activeSkill.activeEffect.gemData;
      totemBase.skillLevel = activeSkill.activeEffect.level;
    } else if (activeSkill.supportList) { // skill is receives totem status via support
      for (const support of activeSkill.supportList) {
        if (support.grantedEffect.addSkillTypes && !support.superseded && supports(support, activeSkill.activeEffect.srcInstance)) {
          for (const skillType of support.grantedEffect.addSkillTypes) {
            if (skillType === SkillType.UsedByTotem) {
              totemBase.grantedEffect = support.gemData.grantedEffect;
              totemBase.gemData = support.gemData;
              break;
            }
          }
        }
        if (totemBase.gemData || totemBase.grantedEffect) {
          totemBase.skillLevel = support.level;
          break;
        }
      }
    } else {
      // A totem skill that neither `SummonsTotem` nor `UsedByTotem` should not be possible, but I am leaving this here to alert us in case of unexpected future edge cases
      throw new Error("Error: Unexpected SkillType behavior for skill with 'totem' flag");
    }
  }

  return totemBase;
}

/**
 * Applies additional modifiers to skills with the "Empowered" flag.
 * Checks for "ExtraEmpoweredMod" mods and applies them
 * if they match the conditions set by the empowering effect.
 */
export function applyExtraEmpowerMods(activeSkill: any): void {
  const skillModList = activeSkill.skillModList;
  let empoweredMod: Mod | undefined;
  for (const mod of skillModList.list as Mod[]) {
    if (mod.name === 'Empowered') {
      empoweredMod = mod;
      break;
    }
  }
  if (empoweredMod) {
    for (const value of skillModList.List(activeSkill.skillCfg, 'ExtraEmpowerMod')) {
      const mod: Mod = value.mod;
      if ((mod.flags & empoweredMod.flags) === mod.flags && matchKeywordFlags(empoweredMod.flags, mod.keywordFlags)) {
        const newMod: Mod = copyTable(mod);
        for (const etag of empoweredMod.tags) {
          newMod.tags.push(copyTable(etag));
          if (etag.type === 'GlobalEffect') {
            newMod.tags[newMod.tags.length - 1].unscalable = value.unscalable;
          }
        }
        skillModList.AddMod(newMod);
      }
    }
  }
}

// Build list of modifiers for given active skill
export function buildActiveSkillModList(env: any, activeSkill: any): void {
  const skillTypes = activeSkill.skillTypes;
  const activeEffect = activeSkill.activeEffect;
  const activeGrantedEffect = activeEffect.grantedEffect;
  const gemTags = activeEffect.gemData && activeEffect.gemData.tags;
  let activeStatSet: any, skillFlags: Record<string, any>;
  if (env.mode === 'CALCS') {
    activeStatSet = activeEffect.statSetCalcs.statSet;
    skillFlags = activeEffect.statSetCalcs.skillFlags;
  } else {
    activeStatSet = activeEffect.statSet.statSet;
    skillFlags = activeEffect.statSet.skillFlags;
  }
  if (truthy(activeStatSet.infoMessage)) {
    activeSkill.infoMessage = activeStatSet.infoMessage;
  }
  // Active skills granted by support gems inherit the level of the skill that support applied to.
  let supportGrantedInheritedLevel: number | undefined;
  if (activeEffect.gemData && activeEffect.gemData.grantedEffect.support) {
    for (const skill of env.player.activeSkillList) {
      const effect = skill.activeEffect;
      if (effect !== activeEffect && truthy(effect.level) && skill.socketGroup === activeSkill.socketGroup
        && !(effect.gemData && effect.gemData.grantedEffect.support)) {
        // A meta group can contain unrelated active skills. Only inherit from
        // a skill to which this specific support instance was applied.
        for (const supportEffect of skill.effectList) {
          if (supportEffect.grantedEffect.support && supportEffect.srcInstance === activeEffect.srcInstance) {
            supportGrantedInheritedLevel = Math.max(effect.level - (effect.corruptLevel ?? 0), 1);
            activeEffect.level = supportGrantedInheritedLevel;
            activeSkill.skillData.inheritsGemLevel = true;
            break;
          }
        }
        if (supportGrantedInheritedLevel !== undefined) {
          break;
        }
      }
    }
  }
  let effectiveRange = 0;

  // Set mode flags
  if (env.mode_buffs) {
    skillFlags.buffs = true;
  }
  if (env.mode_combat) {
    skillFlags.combat = true;
  }
  if (env.mode_effective) {
    skillFlags.effective = true;
  }

  // Handle multipart skills
  const activeGemParts: any[] | undefined = activeGrantedEffect.parts;
  if (activeGemParts && activeGemParts.length > 1) {
    if (env.mode === 'CALCS' && activeSkill === env.player.mainSkill) {
      activeEffect.srcInstance.skillPartCalcs = Math.min(activeGemParts.length, activeEffect.srcInstance.skillPartCalcs ?? 1);
      activeSkill.skillPart = activeEffect.srcInstance.skillPartCalcs;
    } else {
      activeEffect.srcInstance.skillPart = Math.min(activeGemParts.length, activeEffect.srcInstance.skillPart ?? 1);
      activeSkill.skillPart = activeEffect.srcInstance.skillPart;
    }
    const part = activeGemParts[activeSkill.skillPart - 1];
    for (const [k, v] of Object.entries(part)) {
      if (v === true) {
        skillFlags[k] = true;
      } else if (v === false) {
        delete skillFlags[k];
      }
    }
    activeSkill.skillPartName = part.name;
    skillFlags.multiPart = activeGemParts.length > 1;
  } else if (activeEffect.srcInstance && !(activeEffect.gemData && activeEffect.gemData.additionalGrantedEffects.length >= 1)) {
    activeEffect.srcInstance.skillPart = undefined;
    activeEffect.srcInstance.skillPartCalcs = undefined;
  }
  if ((skillTypes[SkillType.RequiresShield] || skillFlags.shieldAttack) && !activeSkill.summonSkill
    && (!activeSkill.actor.itemList['Weapon 2'] || (activeSkill.actor.itemList['Weapon 2'].type !== 'Targe'
      && activeSkill.actor.itemList['Weapon 2'].type !== 'Buckler'
      && activeSkill.actor.itemList['Weapon 2'].type !== 'Crest Shield'
      && activeSkill.actor.itemList['Weapon 2'].type !== 'Tower Shield'))) {
    // Skill requires a shield to be equipped
    skillFlags.disable = true;
    activeSkill.disableReason = 'This skill requires a Shield';
  }

  const skillStats: Record<string, number> = calcLib.buildSkillInstanceStats(activeEffect, activeGrantedEffect, activeStatSet, env.useAltGemQualityStats);

  // initialize weapon flags
  activeSkill.weapon1Flags = 0n;
  activeSkill.weapon2Flags = 0n;
  // Initialise skill modifier list
  const skillModList = new ModList(activeSkill.actor.modDB);
  activeSkill.skillModList = skillModList;
  activeSkill.baseSkillModList = skillModList;

  const useMainHandMartialWeapon = activeSkill.actor.grenadesUseMainHandMartialWeapon
    && skillTypes[SkillType.Grenade] && skillTypes[SkillType.Attack] && !activeSkill.summonSkill;

  // Handle Spectral Shield Throw
  if (skillFlags.shieldAttack) {
    // Special handling for Spectral Shield Throw
    skillFlags.weapon2Attack = true;
    activeSkill.weapon2Flags = 0n;
  } else {
    // Set weapon flags
    const weaponTypes: any[] = !useMainHandMartialWeapon && !skillTypes[SkillType.RequiresShield] && activeGrantedEffect.weaponTypes ? [activeGrantedEffect.weaponTypes] : [];
    for (const skillEffect of activeSkill.effectList) {
      if (skillEffect.grantedEffect.support && skillEffect.grantedEffect.weaponTypes) {
        weaponTypes.push(skillEffect.grantedEffect.weaponTypes);
      }
    }
    let [weapon1Flags, weapon1Info] = getWeaponFlags(env, activeSkill.actor.weaponData1, weaponTypes, gemTags);
    if (weapon1Flags === undefined && activeSkill.summonSkill) {
      // Minion skills seem to ignore weapon types
      weapon1Flags = (ModFlag as Record<string, bigint>)[env.data.weaponTypeInfo['None'].flag];
      weapon1Info = env.data.weaponTypeInfo['None'];
    }
    const mainHand = useMainHandMartialWeapon && activeSkill.actor.itemList['Weapon 1'];
    const missingMartialWeapon = useMainHandMartialWeapon && !(mainHand && mainHand.base.weapon);
    if (weapon1Flags !== undefined && !missingMartialWeapon) {
      if (skillFlags.attack || skillFlags.dotFromAttack) {
        // Concoctions require an empty main hand but supply their own damage and attack time.
        const baseAttackTime = skillStats.main_hand_base_weapon_attack_duration_ms;
        if (weapon1Flags === ModFlag.Unarmed && skillStats.replace_main_hand_unarmed_attack_stats_with_nothing_type === 1 && (baseAttackTime ?? 0) > 0) {
          skillFlags.replaceUnarmed = true;
          activeSkill.skillData.attackTime = baseAttackTime;
        } else {
          activeSkill.weapon1Flags = skillFlags.unarmed ? ModFlag.Unarmed : weapon1Flags;
        }
        skillFlags.weapon1Attack = true;
        if (weapon1Info.melee && skillFlags.melee) {
          delete skillFlags.projectile;
        } else if (!weapon1Info.melee && skillFlags.projectile) {
          delete skillFlags.melee;
        }
      }
    } else if ((missingMartialWeapon || skillTypes[SkillType.DualWieldOnly] || skillTypes[(SkillType as any).MainHandOnly] || skillFlags.forceMainHand || weapon1Info) && !activeSkill.summonSkill) {
      // Skill requires a compatible main hand weapon
      skillFlags.disable = true;
      activeSkill.disableReason = 'Main Hand weapon is not usable with this skill';
    }
    if (!useMainHandMartialWeapon && !skillTypes[(SkillType as any).MainHandOnly] && !skillFlags.forceMainHand) {
      const [weapon2Flags, weapon2Info] = getWeaponFlags(env, activeSkill.actor.weaponData2, weaponTypes, gemTags);
      if (weapon2Flags !== undefined) {
        if (skillTypes[(SkillType as any).DualWieldRequiresDifferentTypes] && activeSkill.actor.weaponData1.type === activeSkill.actor.weaponData2.type) {
          // Skill requires a different compatible off hand weapon to main hand weapon
          skillFlags.disable = true;
          activeSkill.disableReason = activeSkill.disableReason ?? 'Weapon Types Need to be Different';
        } else if (!skillFlags.replaceUnarmed && (skillFlags.attack || skillFlags.dotFromAttack)) {
          activeSkill.weapon2Flags = skillFlags.unarmed ? ModFlag.Unarmed : weapon2Flags;
          skillFlags.weapon2Attack = true;
        }
      } else if ((skillTypes[SkillType.DualWieldOnly] || weapon2Info) && !activeSkill.summonSkill) {
        // Skill requires a compatible off hand weapon
        skillFlags.disable = true;
        activeSkill.disableReason = activeSkill.disableReason ?? 'Off Hand weapon is not usable with this skill';
      } else if (skillFlags.disable) {
        // Neither weapon is compatible
        activeSkill.disableReason = activeSkill.disableReason ?? 'No usable weapon equipped';
      }
    }
    if (skillFlags.attack) {
      skillFlags.bothWeaponAttack = skillFlags.weapon1Attack && skillFlags.weapon2Attack;
    }
  }

  // Apply skill flags from the selected stat set.
  for (const [stat, statValue] of Object.entries(skillStats)) {
    const map = activeGrantedEffect.statMap[stat];
    if (statValue !== 0 && map) {
      if (map.skillFlag) {
        skillFlags[map.skillFlag] = true;
      }
      if (map.fakeHitAilment) {
        skillFlags.fakeHit = true;
        activeSkill.fakeHitAilment = map.fakeHitAilment;
      }
    }
  }
  // Build skill mod flag set
  let skillModFlags = 0n;
  if (skillFlags.hit) {
    skillModFlags = skillModFlags | ModFlag.Hit;
  }
  if (skillFlags.attack || skillFlags.nonWeaponAttack) {
    skillModFlags = skillModFlags | ModFlag.Attack;
  } else if (skillFlags.thorns) {
    skillModFlags = skillModFlags | ModFlag.Thorns;
  } else {
    skillModFlags = skillModFlags | ModFlag.Cast;
    if (skillFlags.spell) {
      skillModFlags = skillModFlags | ModFlag.Spell;
    }
  }
  if (skillFlags.melee) {
    skillModFlags = skillModFlags | ModFlag.Melee;
  } else if (skillFlags.projectile) {
    skillModFlags = skillModFlags | ModFlag.Projectile;
    skillFlags.chaining = true;
  }
  if (skillFlags.area) {
    skillModFlags = skillModFlags | ModFlag.Area;
  }

  // Build skill keyword flag set
  let skillKeywordFlags = 0n;
  if (skillFlags.hit) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Hit;
  }
  if (skillTypes[SkillType.Aura]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Aura;
  }
  if (skillTypes[SkillType.AppliesCurse]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Curse;
  }
  if (skillTypes[SkillType.Warcry]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Warcry;
  }
  if (skillTypes[SkillType.Movement]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Movement;
  }
  if (skillTypes[SkillType.Vaal]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Vaal;
  }
  if (skillTypes[SkillType.Lightning]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Lightning;
  }
  if (skillTypes[SkillType.Cold]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Cold;
  }
  if (skillTypes[SkillType.Fire]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Fire;
  }
  if (skillTypes[SkillType.Chaos]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Chaos;
  }
  if (skillTypes[SkillType.Physical]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Physical;
  }
  if (skillFlags.weapon1Attack && (activeSkill.weapon1Flags & ModFlag.Bow) !== 0n) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Bow;
  }
  if (skillFlags.brand) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Brand;
  }
  if (skillFlags.arrow) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Arrow;
  }
  if (skillFlags.totem) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Totem;
  } else if (skillFlags.trap) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Trap;
  } else if (skillFlags.mine) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Mine;
  } else if (!skillTypes[SkillType.Triggered]) {
    skillFlags.selfCast = true;
  }
  if (skillTypes[SkillType.ThrowsTrap] || skillTypes[SkillType.TriggeredByTrap]) {
    // Skills that throw a Trap, and the skills those Traps Trigger, are Trap skills
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Trap;
  }
  if (skillTypes[SkillType.Attack]) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Attack;
  }
  if (skillTypes[SkillType.Spell] && !skillFlags.cast) {
    skillKeywordFlags = skillKeywordFlags | KeywordFlag.Spell;
  }

  // Find totem base stats
  if (skillFlags.totem) {
    const totemBase = getTotemBaseStats(activeSkill);
    if (totemBase.grantedEffect && totemBase.gemData) {
      activeSkill.skillData.totemBase = totemBase;
    }
    activeSkill.skillData.totemLevel = at(data.minionLevelTable, totemBase.skillLevel) ?? 1;

    // Get skill totem ID for totem skills
    // This is used to calculate totem life
    activeSkill.skillTotemId = activeGrantedEffect.skillTotemId ?? (activeSkill.skillData.totemBase && activeSkill.skillData.totemBase.grantedEffect.skillTotemId);
    if (!truthy(activeSkill.skillTotemId)) {
      if (activeGrantedEffect.color === 2) {
        activeSkill.skillTotemId = 2;
      } else if (activeGrantedEffect.color === 3) {
        activeSkill.skillTotemId = 3;
      } else {
        activeSkill.skillTotemId = 1;
      }
    }
  }

  // Calculate distance from enemy
  effectiveRange = env.configInput.enemyDistance ?? env.configPlaceholder.enemyDistance;

  // Build config structure for modifier searches
  activeSkill.skillCfg = {
    flags: skillModFlags | (activeSkill.weapon1Flags ?? activeSkill.weapon2Flags ?? 0n),
    keywordFlags: skillKeywordFlags,
    skillName: activeGrantedEffect.name.replace(/^Vaal /, ''), // This allows modifiers that target specific skills to also apply to their Vaal counterpart
    summonSkillName: activeSkill.summonSkill ? activeSkill.summonSkill.activeEffect.grantedEffect.name : undefined,
    skillGem: activeEffect.gemData,
    skillGrantedEffect: activeGrantedEffect,
    skillPart: activeSkill.skillPart,
    skillTypes: activeSkill.skillTypes,
    skillCond: {},
    skillDist: env.mode_effective ? effectiveRange : undefined,
    slotName: activeSkill.slotName,
  };
  // The weapon conditions fall back to the skill's own, including ones added to it later (Lua's __index)
  if (skillFlags.weapon1Attack) {
    activeSkill.weapon1Cfg = { ...activeSkill.skillCfg };
    activeSkill.weapon1Cfg.skillCond = Object.assign(Object.create(activeSkill.skillCfg.skillCond), { MainHandAttack: true });
    activeSkill.weapon1Cfg.flags = skillModFlags | activeSkill.weapon1Flags;
  }
  if (skillFlags.weapon2Attack) {
    activeSkill.weapon2Cfg = { ...activeSkill.skillCfg };
    activeSkill.weapon2Cfg.skillCond = Object.assign(Object.create(activeSkill.skillCfg.skillCond), { OffHandAttack: true });
    activeSkill.weapon2Cfg.flags = skillModFlags | activeSkill.weapon2Flags;
  }

  // The damage fixup stat applies x% less base Attack Damage and x% more base Attack Speed as confirmed by Openarl Jan 4th 2024
  // Implemented in this manner as the stat exists on the minion not the skills
  if (activeSkill.actor && activeSkill.actor.minionData) {
    if (truthy(activeSkill.actor.minionData.damageFixup)) {
      skillModList.NewMod('Damage', 'MORE', -100 * activeSkill.actor.minionData.damageFixup, 'Damage Fixup', ModFlag.Attack);
      skillModList.NewMod('Speed', 'MORE', 100 * activeSkill.actor.minionData.damageFixup, 'Damage Fixup', ModFlag.Attack);
    } else if (activeSkill.actor.minionData.damage !== 1) {
      skillModList.NewMod('AddedDamage', 'MORE', (activeSkill.actor.minionData.damage - 1) * 100, activeSkill.actor.minionData.name + ' Damage Multiplier', ModFlag.Attack, { type: 'SkillName', skillNameList: ['Spectre', 'Companion'], partialMatch: true, summonSkill: true, neg: true });
    }
  }
  if (skillModList.Flag(activeSkill.skillCfg, 'DisableSkill') && !skillModList.Flag(activeSkill.skillCfg, 'EnableSkill')) {
    skillFlags.disable = true;
    activeSkill.disableReason = 'Skills of this type are disabled';
  }

  if (skillFlags.disable) {
    wipeTable(skillFlags);
    skillFlags.disable = true;
    calcLib.validateGemLevel(activeEffect);
    const grantedEffectLevel: any = copyTable(at(activeGrantedEffect.levels, activeEffect.level));
    if (activeStatSet && activeStatSet.levels) {
      for (const [k, v] of Object.entries(at(activeStatSet.levels, activeEffect.level) ?? {})) {
        grantedEffectLevel[k] = v;
      }
    }
    activeEffect.grantedEffectLevel = grantedEffectLevel;
    return;
  }
  // Add support gem modifiers to skill mod list
  for (const skillEffect of activeSkill.effectList) {
    if (skillEffect.grantedEffect.support) {
      mergeSkillInstanceMods(env, skillModList, skillEffect);
      if (skillEffect.grantedEffect.id === 'SupportMetaTotemSpellTotemPlayer') {
        const totemEffect = skillEffect.gemData.grantedEffect;
        const stats: Record<string, number> = calcLib.buildSkillInstanceStats(skillEffect, totemEffect, totemEffect.statSets[0], env.useAltGemQualityStats);
        skillModList.NewMod('ActiveTotemLimit', 'BASE', stats.base_number_of_totems_allowed, 'Skill:' + totemEffect.id);
      }
      const level = at(skillEffect.grantedEffect.levels, skillEffect.level);
      if (truthy(level.manaMultiplier)) {
        skillModList.NewMod('SupportManaMultiplier', 'MORE', level.manaMultiplier, skillEffect.grantedEffect.modSource);
      }
      if (truthy(level.reservationMultiplier)) {
        skillModList.NewMod('ReservationMultiplier', 'MORE', level.reservationMultiplier, skillEffect.grantedEffect.modSource);
      }
      if (truthy(level.manaReservationPercent)) {
        activeSkill.skillData.manaReservationPercent = level.manaReservationPercent;
      }
      if (truthy(level.spiritReservationFlat)) {
        skillModList.NewMod('ExtraSpirit', 'BASE', level.spiritReservationFlat, skillEffect.grantedEffect.modSource);
      }
      if (truthy(level.cooldown)) {
        skillModList.NewMod('CooldownRecovery', 'BASE', level.cooldown, skillEffect.grantedEffect.modSource);
      }
      // Handle multiple triggers situation and if triggered by a trigger skill save a reference to the trigger.
      const match = skillEffect.grantedEffect.addSkillTypes && !skillFlags.disable;
      if (match && skillEffect.grantedEffect.isTrigger) {
        if (activeSkill.triggeredBy) {
          skillFlags.disable = true;
          activeSkill.disableReason = 'This skill is supported by more than one trigger';
        } else {
          activeSkill.triggeredBy = skillEffect;
        }
      }
      if (!skillEffect.grantedEffect.hidden) {
        skillModList.NewMod('Multiplier:SupportCount', 'BASE', 1, 'Support Count');
      }
      if (truthy(level.PvPDamageMultiplier)) {
        skillModList.NewMod('PvpDamageMultiplier', 'MORE', level.PvPDamageMultiplier, skillEffect.grantedEffect.modSource);
      }
      if (truthy(level.storedUses)) {
        activeSkill.skillData.storedUses = level.storedUses;
      }
    }
  }

  // Apply gem/quality modifiers from support gems
  const gemMaxLevel = supportGrantedInheritedLevel ?? activeSkill.activeEffect.srcInstance?.level ?? activeSkill.activeEffect.level;
  const gemMaxLevelSource = supportGrantedInheritedLevel !== undefined ? 'Inherited Max Level' : 'Max Level';
  skillModList.NewMod('GemLevel', 'BASE', gemMaxLevel, gemMaxLevelSource);
  const gemBaseQuality = activeSkill.activeEffect.srcInstance?.quality ?? activeSkill.activeEffect.quality;
  if (truthy(gemBaseQuality)) {
    skillModList.NewMod('GemQuality', 'BASE', gemBaseQuality, 'Gem Quality');
  }
  if (activeSkill.activeEffect.srcInstance && activeSkill.activeEffect.srcInstance.corrupted && !(activeSkill.activeEffect.srcInstance.fromItem || activeSkill.activeEffect.srcInstance.fromTree || activeSkill.activeEffect.grantedEffect.fromItem || activeSkill.activeEffect.grantedEffect.fromTree)) {
    skillModList.NewMod('GemCorruptionLevel', 'BASE', activeSkill.activeEffect.srcInstance.corruptLevel, 'Corruption');
    activeSkill.skillCfg.skillCond['GemCorrupted'] = true;
  }
  for (const supportProperty of getSourceGemPropertyInfo(env, activeSkill)) {
    const value = supportProperty.value;
    if (value.keyword === 'grants_active_skill') {
      activeEffect[value.key] = activeEffect[value.key] + value.value;
      let gemTag: Tag | undefined = supportProperty.mod.tags[0];
      gemTag = gemTag && gemTag.type === 'GemTag' ? gemTag : undefined;
      skillModList.NewMod('GemSupport' + upperFirst(value.key), 'BASE', value.value, ...sourceAndTag(supportProperty.mod.source, gemTag));
    }
  }

  for (const gemProperty of activeSkill.activeEffect.gemPropertyInfo ?? []) {
    const value = gemProperty.value;
    skillModList.NewMod('GemGlobal' + upperFirst(value.key), 'BASE', value.value, ...sourceAndTag(gemProperty.mod.source, gemProperty.mod.tags[0]));
  }

  // Add active gem modifiers
  activeEffect.actorLevel = activeSkill.actor.minionData ? activeSkill.actor.level : undefined;
  mergeSkillInstanceMods(env, skillModList, activeEffect, activeStatSet, skillModList.List(activeSkill.skillCfg, 'ExtraSkillStat'));
  const grantedEffectLevel: any = copyTable(at(activeGrantedEffect.levels, activeEffect.level));
  if (activeStatSet && activeStatSet.levels) {
    for (const [k, v] of Object.entries(at(activeStatSet.levels, activeEffect.level) ?? {})) {
      grantedEffectLevel[k] = v;
    }
  }
  if (activeEffect.srcInstance && activeEffect.srcInstance.noReservation) {
    for (const resource of ['mana', 'life', 'spirit']) {
      grantedEffectLevel[resource + 'ReservationFlat'] = 0;
      grantedEffectLevel[resource + 'ReservationPercent'] = 0;
    }
  }
  activeEffect.grantedEffectLevel = grantedEffectLevel;

  // Add extra modifiers from granted effect level
  const level = activeEffect.grantedEffectLevel;
  if (truthy(level.reservationMultiplier)) {
    skillModList.NewMod('ReservationMultiplier', 'MORE', level.reservationMultiplier, activeGrantedEffect.modSource);
  }
  activeSkill.skillData.CritChance = level.critChance;
  if (truthy(level.damageMultiplier)) {
    skillModList.NewMod('Damage', 'MORE', level.damageMultiplier, activeEffect.grantedEffect.modSource, ModFlag.Attack);
  }
  if (truthy(level.attackTime)) {
    activeSkill.skillData.attackTime = level.attackTime;
  }
  if (truthy(level.attackSpeedMultiplier)) {
    activeSkill.skillData.attackSpeedMultiplier = level.attackSpeedMultiplier;
  }
  if (truthy(level.additionalAttackTime)) {
    activeSkill.skillData.additionalAttackTime = level.additionalAttackTime;
  }
  if (truthy(level.cooldown)) {
    activeSkill.skillData.cooldown = level.cooldown;
  }
  if (truthy(level.storedUses)) {
    activeSkill.skillData.storedUses = level.storedUses;
  }
  if (truthy(level.soulPreventionDuration)) {
    activeSkill.skillData.soulPreventionDuration = level.soulPreventionDuration;
  }
  if (truthy(level.PvPDamageMultiplier)) {
    skillModList.NewMod('PvpDamageMultiplier', 'MORE', level.PvPDamageMultiplier, activeEffect.grantedEffect.modSource);
  }

  // Add extra modifiers from other sources
  activeSkill.extraSkillModList = [];
  for (const value of skillModList.List(activeSkill.skillCfg, 'ExtraSkillMod')) {
    skillModList.AddMod(value.mod);
    activeSkill.extraSkillModList.push(value.mod);
  }

  applyExtraEmpowerMods(activeSkill);

  // Add active mine multiplier
  if (skillFlags.mine) {
    activeSkill.activeMineCount = env.mode === 'CALCS' ? activeEffect.srcInstance.skillMineCountCalcs : activeEffect.srcInstance.skillMineCount;
    if (truthy(activeSkill.activeMineCount) && activeSkill.activeMineCount > 0) {
      skillModList.NewMod('Multiplier:ActiveMineCount', 'BASE', activeSkill.activeMineCount, 'Base');
      env.enemy.modDB.multipliers['ActiveMineCount'] = Math.max(activeSkill.activeMineCount ?? 0, env.enemy.modDB.multipliers['ActiveMineCount'] ?? 0);
    }
  } else if (activeEffect.srcInstance && !(activeEffect.gemData && activeEffect.gemData.additionalGrantedEffects.length >= 1)) {
    activeEffect.srcInstance.skillMineCountCalcs = undefined;
    activeEffect.srcInstance.skillMineCount = undefined;
  }

  // Determine if it possible to have a stage on this skill based upon skill parts.
  let noPotentialStage = true;
  if (activeEffect.grantedEffect.parts) {
    for (const part of activeEffect.grantedEffect.parts) {
      if (truthy(part.stages)) {
        noPotentialStage = false;
        break;
      }
    }
  }

  const stageName = 'Multiplier:' + activeGrantedEffect.name.replace(/\s+/g, '');
  const stagesPerProjectile = skillModList.Sum('BASE', activeSkill.skillCfg, 'MaxStagesPerAdditionalProjectile');
  if (stagesPerProjectile !== 0) {
    const additionalProjectiles = skillModList.Sum('BASE', activeSkill.skillCfg, 'ProjectileCount') * skillModList.More(activeSkill.skillCfg, 'ProjectileCount') - 1;
    skillModList.NewMod(stageName + 'MaxStages', 'BASE', Math.floor(additionalProjectiles * stagesPerProjectile), 'Additional Projectiles');
  }
  if (skillModList.Sum('BASE', activeSkill.skillCfg, stageName + 'MaxStages') > 0) {
    skillFlags.multiStage = true;
    activeSkill.activeStageCount = Math.max((env.mode === 'CALCS' ? activeEffect.srcInstance.skillStageCountCalcs : activeEffect.srcInstance.skillStageCount) ?? 1, 1 + skillModList.Sum('BASE', activeSkill.skillCfg, stageName + 'MinimumStage'));
    const limit = skillModList.Sum('BASE', activeSkill.skillCfg, stageName + 'MaxStages');
    if (limit > 0) {
      if (truthy(activeSkill.activeStageCount) && activeSkill.activeStageCount > 0) {
        skillModList.NewMod(stageName + 'Stage', 'BASE', Math.min(limit, activeSkill.activeStageCount), 'Base');
        activeSkill.activeStageCount = (activeSkill.activeStageCount ?? 0) - 1;
        skillModList.NewMod(stageName + 'StageAfterFirst', 'BASE', Math.min(limit - 1, activeSkill.activeStageCount), 'Base');
      }
    }
  } else if (noPotentialStage && activeEffect.srcInstance && !(activeEffect.gemData && activeEffect.gemData.additionalGrantedEffects.length >= 1)) {
    activeEffect.srcInstance.skillStageCountCalcs = undefined;
    activeEffect.srcInstance.skillStageCount = undefined;
  }

  // Hollow Palm Technique added phys for skills that would use Quarterstaff
  if (activeSkill.actor.modDB.conditions.HollowPalm && !(skillModList.Flag(undefined, 'UseFacebreakerItemDamage') && activeEffect.grantedEffect.weaponTypes && activeEffect.grantedEffect.weaponTypes['One Hand Mace']) && ((activeEffect.grantedEffect.weaponTypes && activeEffect.grantedEffect.weaponTypes.Quarterstaff) || skillModList.Flag(activeSkill.skillCfg, 'UseHollowPalmDamage'))) {
    const gemLevel = activeEffect.level;
    const physMin = at(data.hollowPalmAddedPhys, gemLevel ?? 1)[0];
    const physMax = at(data.hollowPalmAddedPhys, gemLevel ?? 1)[1];
    // Lua passes nil for the keyword flags, which leaves a hole before the { Condition, HollowPalm } tag, so the tag is never read there.
    // It is left out here for the same result; the condition was checked just above.
    skillModList.NewMod('PhysicalMin', 'BASE', physMin, 'Hollow Palm Technique', ModFlag.Attack);
    skillModList.NewMod('PhysicalMax', 'BASE', physMax, 'Hollow Palm Technique', ModFlag.Attack);
  }

  // Extract skill data
  for (const value of env.modDB.List(activeSkill.skillCfg, 'SkillData')) {
    activeSkill.skillData[value.key] = value.value;
  }
  for (const value of skillModList.List(activeSkill.skillCfg, 'SkillData')) {
    activeSkill.skillData[value.key] = value.value;
  }

  // Create minion
  let minionList: any[], monsterDamage: boolean | undefined;
  if (activeGrantedEffect.minionList && activeGrantedEffect.name.startsWith('Spectre')) {
    minionList = copyTable(env.build.spectreList);
    monsterDamage = true;
  } else if (activeGrantedEffect.minionList && activeGrantedEffect.name.startsWith('Companion')) {
    minionList = copyTable(env.build.beastList);
    monsterDamage = true;
  } else if (activeGrantedEffect.minionList && activeGrantedEffect.minionList[0]) {
    minionList = copyTable(activeGrantedEffect.minionList);
  } else {
    minionList = [];
  }
  for (const skillEffect of activeSkill.effectList) {
    if (skillEffect.grantedEffect.support && skillEffect.grantedEffect.addMinionList) {
      for (const minionType of skillEffect.grantedEffect.addMinionList) {
        minionList.push(minionType);
      }
    }
  }
  activeSkill.minionList = minionList;
  if (minionList[0] && !activeSkill.actor.minionData) {
    let minionType: any;
    if (env.mode === 'CALCS' && activeSkill === env.player.mainSkill) {
      const index = Math.max(minionList.indexOf(activeEffect.srcInstance.skillMinionCalcs), 0);
      minionType = minionList[index];
      activeEffect.srcInstance.skillMinionCalcs = minionType;
    } else {
      const index = Math.max(minionList.indexOf(activeEffect.srcInstance.skillMinion), 0);
      minionType = minionList[index];
      activeEffect.srcInstance.skillMinion = minionType;
    }
    if (minionType) {
      const minion: any = {};
      activeSkill.minion = minion;
      skillFlags.haveMinion = true;
      minion.type = minionType;
      minion.minionData = env.data.minions[minionType];
      minion.hostile = (minion.minionData && minion.minionData.hostile) || false;
      if (minion.hostile) {
        minion.parent = env.enemy;
        minion.enemy = env.player;
      } else {
        minion.parent = env.player;
        minion.enemy = env.enemy;
      }
      const skillData = activeSkill.skillData;
      minion.level = when(skillData.minionLevelIsEnemyLevel, env.enemyLevel)
        ?? when(skillData.minionLevelIsTriggeredSkillLevel, at(data.minionLevelTable, activeEffect.srcInstance?.supportEffect?.activeSkillLevel))
        ?? (truthy(skillData.minionLevelIsPlayerLevel) ? Math.min(env.build?.characterLevel ?? skillData.minionLevel ?? activeEffect.grantedEffectLevel.levelRequirement, skillData.minionLevelIsPlayerLevel) : undefined)
        ?? skillData.minionLevel ?? at(data.minionLevelTable, activeSkill.activeEffect.level) ?? 1;
      // fix minion level between 1 and 100
      minion.level = Math.min(Math.max(minion.level, 1), 100);
      minion.itemList = {};
      minion.uses = activeGrantedEffect.minionUses;
      minion.lifeTable = env.data.monsterAllyLifeTable;
      if (minion.minionData.hostile) {
        minion.lifeTable = env.data.monsterLifeTable;
      } else {
        minion.lifeTable = env.data.monsterAllyLifeTable;
      }
      const attackTime = minion.minionData.attackTime;
      const damageTable = monsterDamage || minion.minionData.hostile ? env.data.monsterDamageTable : env.data.monsterAllyDamageTable;
      minion.hiddenDamageFixup = monsterDamage ? round(at(env.data.monsterAllyDamageTable, minion.level) / at(damageTable, minion.level) * data.misc.SpectreBeastDamageFixup, 2) - 1 : 0;
      let damage = floor(at(damageTable, minion.level)) * minion.minionData.damage;
      if (!minion.minionData.baseDamageIgnoresAttackSpeed) { // minions with this flag do not factor attack time into their base damage
        damage = damage * attackTime;
      }
      if (activeGrantedEffect.minionHasItemSet) {
        if (env.mode === 'CALCS' && activeSkill === env.player.mainSkill) {
          if (!env.build.itemsTab.itemSets[activeEffect.srcInstance.skillMinionItemSetCalcs]) {
            activeEffect.srcInstance.skillMinionItemSetCalcs = env.build.itemsTab.itemSetOrderList[0];
          }
          minion.itemSet = env.build.itemsTab.itemSets[activeEffect.srcInstance.skillMinionItemSetCalcs];
        } else {
          if (!env.build.itemsTab.itemSets[activeEffect.srcInstance.skillMinionItemSet]) {
            activeEffect.srcInstance.skillMinionItemSet = env.build.itemsTab.itemSetOrderList[0];
          }
          minion.itemSet = env.build.itemsTab.itemSets[activeEffect.srcInstance.skillMinionItemSet];
        }
      } else if (activeEffect.srcInstance && !(activeEffect.gemData && activeEffect.gemData.additionalGrantedEffects.length >= 1)) {
        activeEffect.srcInstance.skillMinionItemSetCalcs = undefined;
        activeEffect.srcInstance.skillMinionItemSet = undefined;
      }
      if (activeSkill.skillData.minionUseBowAndQuiver && env.player.weaponData1.type === 'Bow') {
        minion.weaponData1 = env.player.weaponData1;
      } else if (env.theIronMass && minionType === 'RaisedSkeleton') {
        minion.weaponData1 = env.player.weaponData1;
      } else {
        minion.weaponData1 = {
          type: minion.minionData.weaponType1 ?? 'None',
          AttackRate: 1 / attackTime,
          CritChance: minion.minionData.critChance,
          PhysicalMin: floor(damage * (1 - minion.minionData.damageSpread)),
          PhysicalMax: floor(damage * (1 + minion.minionData.damageSpread)),
          range: minion.minionData.attackRange,
        };
      }
      minion.weaponData2 = {};
      if (minion.uses) {
        if (minion.uses['Weapon 1']) {
          if (minion.itemSet) {
            const item = env.build.itemsTab.items[minion.itemSet[weaponSetSlotName('Weapon 1', minion.itemSet.weaponSet)].selItemId];
            if (item && item.weaponData) {
              minion.weaponData1 = at(item.weaponData, 1);
            }
          } else {
            minion.weaponData1 = env.player.weaponData1;
          }
        }
        if (minion.uses['Weapon 2']) {
          if (minion.itemSet) {
            const item = env.build.itemsTab.items[minion.itemSet[weaponSetSlotName('Weapon 2', minion.itemSet.weaponSet)].selItemId];
            if (item && item.weaponData) {
              minion.weaponData2 = at(item.weaponData, 2);
            }
          } else {
            minion.weaponData2 = env.player.weaponData2;
          }
        }
      }
    }
  } else if (activeEffect.srcInstance && !(activeEffect.gemData && activeEffect.gemData.additionalGrantedEffects.length >= 1)) {
    activeEffect.srcInstance.skillMinionCalcs = undefined;
    activeEffect.srcInstance.skillMinion = undefined;
    activeEffect.srcInstance.skillMinionItemSetCalcs = undefined;
    activeEffect.srcInstance.skillMinionItemSet = undefined;
    activeEffect.srcInstance.skillMinionSkill = undefined;
    activeEffect.srcInstance.skillMinionSkillCalcs = undefined;
  }

  // Separate global effect modifiers (mods that can affect defensive stats or other skills)
  let i = 0;
  while (skillModList.list[i]) {
    let effectType: string | undefined, effectName: string | undefined, effectTag: Tag | undefined;
    for (const tag of skillModList.list[i].tags) {
      if (tag.type === 'GlobalEffect') {
        effectType = tag.effectType;
        let name: string = tag.effectName ?? activeGrantedEffect.name;
        if (activeSkill.minion && activeSkill.minion.minionData) {
          if (name.includes('{0}')) {
            name = name.replaceAll('{0}', () => activeSkill.minion.minionData.name);
          } else if (activeGrantedEffect.minionList && name.startsWith('Companion')) {
            name = 'Companion: ' + activeSkill.minion.minionData.name;
          } else if (activeGrantedEffect.minionList && name.startsWith('Spectre')) {
            name = 'Spectre: ' + activeSkill.minion.minionData.name;
          }
        }
        effectName = name;
        effectTag = tag;
        break;
      }
    }
    if (effectTag && effectTag.modCond && !skillModList.GetCondition(effectTag.modCond, activeSkill.skillCfg)) {
      skillModList.list.splice(i, 1);
    } else if (effectTag && truthy(effectType)) {
      let buff: any;
      for (const skillBuff of activeSkill.buffList) {
        if (skillBuff.type === effectType && skillBuff.name === effectName) {
          buff = skillBuff;
          break;
        }
      }
      if (!buff) {
        buff = {
          type: effectType,
          name: effectName,
          allowTotemBuff: effectTag.allowTotemBuff,
          cond: effectTag.effectCond,
          enemyCond: effectTag.effectEnemyCond,
          stackVar: effectTag.effectStackVar,
          stackLimit: effectTag.effectStackLimit,
          stackLimitVar: effectTag.effectStackLimitVar,
          applyNotPlayer: effectTag.applyNotPlayer,
          applyMinions: effectTag.applyMinions,
          remnantsAffectAllies: effectTag.remnant && skillModList.Flag(activeSkill.skillCfg, 'RemnantsAffectAllies'),
          modList: [],
        };
        if (skillModList.list[i].source === activeGrantedEffect.modSource) {
          // Inherit buff configuration from the active skill
          buff.activeSkillBuff = true;
          buff.applyNotPlayer = buff.applyNotPlayer || activeSkill.skillData.buffNotPlayer;
          buff.applyMinions = buff.applyMinions || activeSkill.skillData.buffMinions;
          buff.applyAllies = activeSkill.skillData.buffAllies;
          buff.allowTotemBuff = activeSkill.skillData.allowTotemBuff;
        }
        activeSkill.buffList.push(buff);
      }
      let match = false;
      const modList: Mod[] = buff.modList;
      for (let d = 0; d < modList.length; d++) {
        let destMod = modList[d];
        if (compareModParams(skillModList.list[i], destMod) && (destMod.type === 'BASE' || destMod.type === 'INC')) {
          destMod = copyTable(destMod);
          destMod.value = destMod.value + skillModList.list[i].value;
          modList[d] = destMod;
          match = true;
          break;
        }
      }
      if (!match) {
        modList.push(skillModList.list[i]);
      }
      skillModList.list.splice(i, 1);
    } else {
      i = i + 1;
    }
  }

  if (activeSkill.buffList[0]) {
    // Add to auxiliary skill list
    env.auxSkillList.push(activeSkill);
  }
}

// Initialise the active skill's minion skills
export function createMinionSkills(env: any, activeSkill: any): void {
  const activeEffect = activeSkill.activeEffect;
  const minion = activeSkill.minion;
  const minionData = minion.minionData;

  minion.activeSkillList = [];
  const skillIdList: string[] = [];
  for (const skillId of minionData.skillList) {
    if (env.data.skills[skillId]) {
      skillIdList.push(skillId);
    }
  }
  for (const skill of activeSkill.skillModList.List(activeSkill.skillCfg, 'ExtraMinionSkill')) {
    if (!skill.minionList || skill.minionList.includes(minion.type)) {
      skillIdList.push(skill.skillId);
    }
  }
  if (skillIdList.length === 0) {
    // Not ideal, but let's avoid horrible crashes if a spectre has no skills for some reason
    skillIdList.push('MeleeAtAnimationSpeed');
  }
  const minionStatSetLookup = activeSkill.activeEffect.srcInstance.skillMinionSkillStatSetIndexLookup && activeSkill.activeEffect.srcInstance.skillMinionSkillStatSetIndexLookup[activeSkill.activeEffect.grantedEffect.id];
  const minionStatSetLookupCalcs = activeSkill.activeEffect.srcInstance.skillMinionSkillStatSetIndexLookupCalcs && activeSkill.activeEffect.srcInstance.skillMinionSkillStatSetIndexLookupCalcs[activeSkill.activeEffect.grantedEffect.id];
  for (const [index, skillId] of skillIdList.entries()) {
    const skillIndex = index + 1; // saved builds count minion skills from 1
    const activeEffect: any = {
      grantedEffect: env.data.skills[skillId],
      level: 1,
      quality: 0,
    };
    if (env.mode === 'CALCS') {
      activeEffect.statSetCalcs = { index: resolveStatSetIndex(activeEffect.grantedEffect, minionStatSetLookupCalcs, skillIndex) };
    } else {
      activeEffect.statSet = { index: resolveStatSetIndex(activeEffect.grantedEffect, minionStatSetLookup, skillIndex) };
    }
    const count = levelCount(activeEffect.grantedEffect.levels);
    if (count > 1) {
      for (let level = 1; level <= count; level++) {
        const levelData = at(activeEffect.grantedEffect.levels, level);
        if (levelData.levelRequirement > minion.level) {
          break;
        } else {
          activeEffect.level = level;
        }
      }
    }
    const minionSkill = createActiveSkill(activeEffect, activeSkill.supportList, env, minion, undefined, activeSkill);
    buildActiveSkillModList(env, minionSkill);
    let skillFlags: any;
    if (env.mode === 'CALCS') {
      skillFlags = minionSkill.activeEffect.statSetCalcs.skillFlags;
    } else {
      skillFlags = minionSkill.activeEffect.statSet.skillFlags;
    }
    skillFlags.minion = true;
    skillFlags.minionSkill = true;
    skillFlags.haveMinion = true;
    minionSkill.skillData.damageEffectiveness = 1 + (activeSkill.skillData.minionDamageEffectiveness ?? 0) / 100;
    minion.activeSkillList.push(minionSkill);
  }
  let skillIndex: number;
  if (env.mode === 'CALCS') {
    skillIndex = Math.max(Math.min(activeEffect.srcInstance.skillMinionSkillCalcs ?? 1, minion.activeSkillList.length), 1);
    activeEffect.srcInstance.skillMinionSkillCalcs = skillIndex;
  } else {
    skillIndex = Math.max(Math.min(activeEffect.srcInstance.skillMinionSkill ?? 1, minion.activeSkillList.length), 1);
    if (env.mode === 'MAIN') {
      activeEffect.srcInstance.skillMinionSkill = skillIndex;
    }
  }
  minion.mainSkill = minion.activeSkillList[skillIndex - 1];
}
