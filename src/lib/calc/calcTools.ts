// Path of Building's Modules/CalcTools.lua, all of it, at commit cce19dded62c. mod, mods, val and getConvertedModTags are in modStore.ts.
import { round, tableLength } from './common.ts';
import { data } from './data.ts';
import { SkillType } from './generated.ts';
import { calcLib as storeLib } from './modStore.ts';

/** Reads a Lua list by its index from 1, whether it arrived as a list or as a map that kept its number keys (as tables with both kinds of keys do). */
const at = (tbl: any, index: number): any => (Array.isArray(tbl) ? tbl[index - 1] : tbl[index]) ?? undefined;
/** The number keys of a table of levels, from 1 for a list. */
const levelsOf = (tbl: any): number[] => (Array.isArray(tbl) ? tbl.map((_, i) => i + 1) : Object.keys(tbl).map(Number));

/** Validate the level of the given gem */
function validateGemLevel(gemInstance: any) {
  const grantedEffect = gemInstance.grantedEffect || gemInstance.gemData.grantedEffect;
  if (!at(grantedEffect.levels, gemInstance.level)) {
    // Try limiting to the level range of the skill
    gemInstance.level = Math.max(1, gemInstance.level);
    if (tableLength(grantedEffect.levels) > 0) gemInstance.level = Math.min(tableLength(grantedEffect.levels), gemInstance.level);
  }
  if (!at(grantedEffect.levels, gemInstance.level) && gemInstance.gemData && gemInstance.gemData.naturalMaxLevel !== undefined && gemInstance.gemData.naturalMaxLevel !== null) {
    gemInstance.level = gemInstance.gemData.naturalMaxLevel;
  }
  if (!at(grantedEffect.levels, gemInstance.level)) {
    // That failed, so just grab any level
    gemInstance.level = levelsOf(grantedEffect.levels)[0];
  }
}

const typeExpressionStack: boolean[] = [];

/** Evaluate a skill type postfix expression */
function doesTypeExpressionMatch(checkTypes: any, skillTypes: any, minionTypes?: any): boolean {
  let stackSize = 0; // the stack is used from 1, as in Lua
  for (const skillType of Object.values(checkTypes) as number[]) {
    if (skillType === SkillType.OR) {
      const other = typeExpressionStack[stackSize];
      stackSize = stackSize - 1;
      typeExpressionStack[stackSize] = typeExpressionStack[stackSize] || other;
    } else if (skillType === SkillType.AND) {
      const other = typeExpressionStack[stackSize];
      stackSize = stackSize - 1;
      typeExpressionStack[stackSize] = typeExpressionStack[stackSize] && other;
    } else if (skillType === SkillType.NOT) {
      typeExpressionStack[stackSize] = !typeExpressionStack[stackSize];
    } else {
      stackSize = stackSize + 1;
      typeExpressionStack[stackSize] = skillTypes[skillType] || (minionTypes && minionTypes[skillType]) || false;
    }
  }
  for (let index = 1; index <= stackSize; index++) if (typeExpressionStack[index]) return true;
  return false;
}

/** Check if given support skill can support the given active skill */
function canGrantedEffectSupportActiveSkill(grantedEffect: any, activeSkill: any): boolean {
  if (activeSkill.activeEffect.grantedEffect.cannotBeSupported) return false;
  if (grantedEffect.supportGemsOnly && !activeSkill.activeEffect.gemData) return false;

  // Special case for things like Forbidden Shako or Hungry Loop with  for example Prismatic Burst and another compatible support
  if (grantedEffect.fromItem && grantedEffect.support && (activeSkill.activeEffect.grantedEffect.fromItem || activeSkill.activeEffect.grantedEffect.modSource.slice(0, 'Item'.length) === 'Item' || (activeSkill.activeEffect.srcInstance && activeSkill.activeEffect.srcInstance.fromItem))) return false;

  const effectiveSkillTypes = (activeSkill.summonSkill && activeSkill.summonSkill.skillTypes) || activeSkill.skillTypes;
  const effectiveMinionTypes = !grantedEffect.ignoreMinionTypes && ((activeSkill.summonSkill && activeSkill.summonSkill.minionSkillTypes) || activeSkill.minionSkillTypes);

  // if the activeSkill is a Minion's skill like "Default Attack", use minion's skillTypes instead for exclusions
  // otherwise compare support to activeSkill directly
  if (at(grantedEffect.excludeSkillTypes, 1) !== undefined && doesTypeExpressionMatch(grantedEffect.excludeSkillTypes, effectiveSkillTypes)) return false;
  if (grantedEffect.isTrigger && activeSkill.actor.enemy.player !== activeSkill.actor) return false;
  return at(grantedEffect.requireSkillTypes, 1) === undefined || doesTypeExpressionMatch(grantedEffect.requireSkillTypes, effectiveSkillTypes, effectiveMinionTypes);
}

/** Check if given gem is of the given type ("all", "strength", "melee", etc) */
function gemIsType(gem: any, type: string, includeTransfigured?: boolean): boolean {
  const gemData = gem.gemData || gem;
  return !!(type === 'all' ||
    (type === 'corrupted' && gem.corrupted) ||
    (type === 'elemental' && (gemData.tags.fire || gemData.tags.cold || gemData.tags.lightning)) ||
    (type === 'aoe' && gemData.tags.area) ||
    (type === 'trap or mine' && (gemData.tags.trap || gemData.tags.mine)) ||
    ((type === 'active skill' || type === 'grants_active_skill' || type === 'skill') && gemData.tags.grants_active_skill && !gemData.tags.support) ||
    (type === 'non-vaal' && !gemData.tags.vaal) ||
    (type === gemData.name.toLowerCase()) ||
    (type === gemData.name.toLowerCase().replace(/^vaal /, '')) ||
    (includeTransfigured && isGemIdSame(gemData.name, type, true)) ||
    ((type !== 'active skill' && type !== 'grants_active_skill' && type !== 'skill') && gemData.tags[type]));
}

/** In-game formula */
function getGemStatRequirement(level: number, multi: number, isSupport?: boolean): number {
  if (multi === 0 || isSupport) return 0;
  const req = round((5 + (level - 3) * 1.7) * (multi / 100) ** 0.9) + 4;
  return req < 8 ? 0 : req;
}

// Unlevelled item curses use the defaults in KeywordPopups.Description (matched by CurseTypes.Id).
// Keep the gem's level 1 stats where the keyword does not specify a value.
const defaultCurseStats: Record<string, Record<string, number>> = {
  DespairPlayer: { 'base_skill_buff_chaos_damage_resistance_%_to_apply': -30 },
  ElementalWeaknessPlayer: { 'base_skill_buff_all_elements_resistance_%_to_apply': -30, base_skill_effect_duration: 20000 },
  EnfeeblePlayer: { 'base_skill_buff_damage_+%_final_to_apply': -20 },
  TemporalChainsPlayer: { 'base_skill_debuff_action_speed_+%_final_to_inflict': -26 },
  VulnerabilityPlayer: { 'base_skill_buff_total_armour_-_to_grant': 191 },
};

/** Build table of stats for the given skill instance statset */
function buildSkillInstanceStats(skillInstance: any, grantedEffect: any, statSet: any, includeAltQualityStats?: boolean): Record<string, number> {
  const stats: Record<string, number> = {};
  if (skillInstance.quality > 0) {
    let qualityStats = grantedEffect.qualityStats;
    if (qualityStats) for (const stat of qualityStats) stats[stat[0]] = (stats[stat[0]] ?? 0) + Math.trunc(stat[1] * skillInstance.quality);
    qualityStats = grantedEffect.altQualityStats;
    if (includeAltQualityStats && qualityStats) for (const stat of qualityStats) stats[stat[0]] = (stats[stat[0]] ?? 0) + Math.trunc(stat[1] * skillInstance.quality);
  }
  const grantedEffectLevel = at(grantedEffect.levels, skillInstance.level) ?? {};
  const statSetLevel = at(statSet.levels, skillInstance.level) ?? at(statSet.levels, 1) ?? {};
  let availableEffectiveness: number | undefined;
  let actorLevel = skillInstance.actorLevel ?? grantedEffectLevel.levelRequirement ?? 1;
  for (const [i, stat] of (statSet.stats as string[]).entries()) {
    const index = i + 1; // as in Lua, for at()
    // Static value used as default (assumes statInterpolation == 1)
    let statValue: number = at(statSetLevel, index) ?? 1;
    if (statSetLevel.statInterpolation) {
      if (at(statSetLevel.statInterpolation, index) === 3) {
        // Effectiveness interpolation
        if (availableEffectiveness === undefined) {
          actorLevel = tableLength(statSet.levels) < 5 ? skillInstance.actorLevel ?? statSetLevel.actorLevel : statSetLevel.actorLevel;
          availableEffectiveness =
            data.gameConstants['SkillDamageBaseEffectiveness'] * (statSet.baseEffectiveness ?? 1)
              * (1 + (statSet.incrementalEffectiveness ?? 0) * (actorLevel - 1))
              * (1 + (statSet.damageIncrementalEffectiveness ?? 0)) ** (actorLevel - 1);
        }
        statValue = round(availableEffectiveness! * at(statSetLevel, index));
      } else if (at(statSetLevel.statInterpolation, index) === 2) {
        // Linear interpolation; I'm actually just guessing how this works

        // Order the levels, since sometimes they skip around
        const orderedLevels = levelsOf(grantedEffect.levels);
        let currentLevelIndex: number | undefined;
        orderedLevels.sort((a, b) => a - b);
        for (const [idx, level] of orderedLevels.entries()) if (skillInstance.level === level) currentLevelIndex = idx;

        if (orderedLevels.length > 1) {
          const nextLevelIndex = Math.min(currentLevelIndex! + 1, orderedLevels.length - 1);
          const next = at(grantedEffect.levels, orderedLevels[nextLevelIndex]);
          const prev = at(grantedEffect.levels, orderedLevels[nextLevelIndex - 1]);
          const nextReq = next.levelRequirement;
          const prevReq = prev.levelRequirement;
          const nextStat = at(next, index);
          const prevStat = at(prev, index);
          statValue = round(prevStat + (nextStat - prevStat) * (actorLevel - prevReq) / (nextReq - prevReq));
        } else {
          statValue = round(at(at(grantedEffect.levels, orderedLevels[currentLevelIndex!]), index));
        }
      }
    }
    stats[stat] = (stats[stat] ?? 0) + statValue;
  }
  if (statSet.constantStats) for (const stat of statSet.constantStats) stats[stat[0]] = (stats[stat[0]] ?? 0) + (stat[1] ?? 0);
  const defaults = (skillInstance.srcInstance || skillInstance).useDefaultCurseStats && defaultCurseStats[grantedEffect.id];
  if (defaults) for (const [stat, value] of Object.entries(defaults as Record<string, number>)) if (stats[stat] !== undefined) stats[stat] = value;
  return stats;
}

/** Get the gameId from the gemName which will be the same as the base gem for transfigured gems */
function getGameIdFromGemName(gemName: any, dropVaal?: boolean): string | undefined {
  if (typeof gemName !== 'string') return undefined;
  const gemId = data.gemForBaseName[gemName.toLowerCase()];
  if (!gemId) return undefined;
  let gameId: string | undefined;
  if (dropVaal && data.gems[gemId].vaalGem) gameId = data.gems[data.gemVaalGemIdForBaseGemId[gemId]].gameId;
  else gameId = data.gems[gemId].gameId;
  return gameId;
}

/** Use getGameIdFromGemName to get gameId from the gemName and passed in type. Return true if they're the same and not nil */
function isGemIdSame(gemName: any, typeName: any, dropVaal?: boolean): boolean {
  const gemNameId = getGameIdFromGemName(gemName, dropVaal);
  const typeId = getGameIdFromGemName(typeName, dropVaal);
  return gemNameId !== undefined && typeId !== undefined && gemNameId === typeId;
}

export const calcLib = {
  ...storeLib,
  validateGemLevel,
  doesTypeExpressionMatch,
  canGrantedEffectSupportActiveSkill,
  gemIsType,
  getGemStatRequirement,
  buildSkillInstanceStats,
  getGameIdFromGemName,
  isGemIdSame,
};
