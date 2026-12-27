// Path of Building's offence calculations: Modules/CalcOffence.lua, lines 1-6987, at commit cce19dded62c.
// Names, order and results are kept as they are in the Lua, so the two files can be read side by side.
import { calcLib } from './calcTools.ts';
import { colorCodes, floor, formatNumSep, wipeTable } from './common.ts';
import { data } from './data.ts';
import { KeywordFlag, ModFlag } from './flags.ts';
import { SkillType } from './generated.ts';
import { copyTable, round, roundSymmetric } from './modStore.ts';
import type { Mod, Tag } from './modStore.ts';
import { breakdownModule } from './calcBreakdown.ts';
import { applyDmgTakenConversion, armourReductionF, hitChance } from './calcDefence/basics.ts';
import { actionSpeedMod, purpleFlameChaosGainPerFlame } from './calcPerform/actor.ts';

const m_abs = Math.abs;
const m_floor = Math.floor;
const m_ceil = Math.ceil;
const m_min = Math.min;
const m_max = Math.max;
const m_sqrt = Math.sqrt;
const m_pow = Math.pow;
const m_huge = Infinity;

/** Lua counts everything but nil and false as true, 0 and "" included. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;
/** Lua's `a or b`: 0 counts as true, so only nil and false fall through to b. */
const either = (a: any, b: any): any => (truthy(a) ? a : b);
/** Lua's `..` on a number, which writes at most 14 digits. */
const str = (v: any): string => (typeof v === 'number' ? (Number.isFinite(v) ? String(Number(v.toPrecision(14))) : Number.isNaN(v) ? 'nan' : v > 0 ? 'inf' : '-inf') : String(v ?? 'nil'));
/** toFixed as C prints it: an exact half goes to the even digit. */
function fixed(x: number, dec: number): string {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'nan' : x > 0 ? 'inf' : '-inf';
  const long = Math.abs(x).toFixed(dec + 25);
  const tail = long.slice(-25), head = dec === 0 ? long.slice(0, -26) : long.slice(0, -25);
  const sign = x < 0 || Object.is(x, -0) ? '-' : '';
  if (/^50*$/.test(tail) && Number(head[head.length - 1]) % 2 === 0) return sign + head;
  return sign + Math.abs(x).toFixed(dec);
}
import { s_format } from './format.ts';
/** The table breakdown.multiChain reads: its lines in the array part, with label, base, total and noTotal beside them. */
const chain = (named: { label?: any; base?: any; total?: any; noTotal?: any }, ...lines: any[]): any => Object.assign([...lines], named);
/** modLib.hasTag: whether a modifier carries exactly this tag, and where (0-based here, -1 when it does not). */
function hasTag(mod: Mod, searchTag: Tag): readonly [boolean, number] {
  const keys = Object.keys(searchTag);
  for (let i = 0; i < mod.tags.length; i++) {
    const tag = mod.tags[i];
    if (keys.length > 0 && keys.every((key) => truthy(tag[key]) && tag[key] === searchTag[key])) return [true, i];
  }
  return [false, -1];
}

const tempTable1: Record<string, any> = {};
const tempTable2: Record<string, any> = {};
const tempTable3: Record<string, any> = {};
const tempTable4: Record<string, any> = {};

const isElemental: Record<string, boolean | undefined> = { Fire: true, Cold: true, Lightning: true };

// List of all damage types, ordered according to the conversion sequence
export const dmgTypeList = ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos'];
export const dmgTypeFlags: { order: string[]; flags: Record<string, number> } = {
  order: ['Physical', 'Lightning', 'Cold', 'Fire', 'Elemental', 'Chaos'],
  flags: {
    Physical: 0x01,
    Lightning: 0x02,
    Cold: 0x04,
    Fire: 0x08,
    Elemental: 0x0e,
    Chaos: 0x10,
  },
};

// List of base resources
// NOTE: Maybe worth adding Ward to this in the future?
const baseResourceList = ['Life', 'Mana', 'EnergyShield'];

// Magic table for caching the modifier name sets used in calcDamage()
const damageStatsForTypesCache: Record<number, string[]> = {};
function damageStatsForTypes(k: number): string[] {
  if (damageStatsForTypesCache[k]) return damageStatsForTypesCache[k];
  const modNames = ['Damage'];
  for (const type of dmgTypeFlags.order) {
    const flag = dmgTypeFlags.flags[type];
    if ((k & flag) !== 0) {
      modNames.push(type + 'Damage');
    }
  }
  damageStatsForTypesCache[k] = modNames;
  return modNames;
}

let globalOutput: any = undefined;
let globalBreakdown: any = undefined;

export function processDamageConversion(skillModList: any, skillCfg: any, fromType: string, skill?: boolean): readonly [Record<string, number>, number] {
  let total = 0;
  const totalConv: Record<string, number> = wipeTable(tempTable1) as any;

  // Calculate conversion for this damage type
  for (const toType of dmgTypeList) {
    let conv: number;
    if (skill) {
      conv = m_max(skillModList.Sum('BASE', skillCfg,
        'SkillDamageConvertTo' + toType,
        'Skill' + fromType + 'DamageConvertTo' + toType), 0);
    } else {
      conv = m_max(skillModList.Sum('BASE', skillCfg,
        'DamageConvertTo' + toType,
        fromType + 'DamageConvertTo' + toType,
        ...(isElemental[fromType] ? ['ElementalDamageConvertTo' + toType] : []),
        ...(fromType !== 'Chaos' ? ['NonChaosDamageConvertTo' + toType] : [])), 0);
    }

    totalConv[toType] = conv / 100;
    total = total + conv;
  }

  // Scale if over 100%
  if (total > 100) {
    const factor = 100 / total;
    for (const [type, val] of Object.entries(totalConv)) {
      totalConv[type] = val * factor;
    }
    total = 100;
  }

  return [totalConv, total];
}

export const selfHitHandlers: Record<string, (activeSkill: any, output: any, breakdown: any) => readonly [any, any] | undefined> = {
  'Heartbound Loop': (activeSkill, output, breakdown) => {
    if (activeSkill.activeEffect.grantedEffect.name === 'Summon Skeletons') {
      let dmgType: string | undefined, dmgVal: number | undefined;
      for (const value of activeSkill.skillModList.List(undefined, 'HeartboundLoopSelfDamage')) { // Combines dmg taken from both ring accounting for catalysts
        dmgVal = (dmgVal ?? 0) + value.baseDamage;
        dmgType = (' ' + value.damageType).replace(/[^a-zA-Z0-9][a-z]/g, (s) => s.toUpperCase()).slice(1); // This assumes both rings deal the same damage type
      }
      if (truthy(dmgType) && truthy(dmgVal)) {
        // !!!! WARNING !!!! --
        // applyDmgTakenConversion does NOT consider the "And protect me from Harm" yet
        const [dmgBreakdown, totalDmgTaken]: any = applyDmgTakenConversion(activeSkill, output, breakdown, dmgType as string, dmgVal as number);
        dmgBreakdown.unshift(s_format('Heartbound Loop base damage: %d', dmgVal));
        dmgBreakdown.splice(1, 0, s_format(''));
        dmgBreakdown.push(s_format('Total Heartbound Loop damage taken per cast/attack: %.2f * %d ^8(minions per cast)^7 = %.2f', totalDmgTaken, output.SummonedMinionsPerCast, totalDmgTaken * output.SummonedMinionsPerCast));
        return [dmgBreakdown, totalDmgTaken * output.SummonedMinionsPerCast];
      }
    }
    return undefined;
  },
  'Trauma': (activeSkill, output, breakdown) => {
    const dmgType = 'Physical';
    const currentTraumaStacks = m_max(activeSkill.skillModList.Sum('BASE', undefined, 'Multiplier:TraumaStacks'), 1);
    const damagePerTrauma = activeSkill.skillModList.Sum('BASE', undefined, 'TraumaSelfDamageTakenLife');
    const dmgVal = activeSkill.baseSkillModList.Flag(undefined, 'HasTrauma') && damagePerTrauma * currentTraumaStacks;
    if (dmgType && truthy(dmgVal)) {
      // !!!! WARNING !!!! --
      // applyDmgTakenConversion does NOT consider the "And protect me from Harm" yet
      const [dmgBreakdown, totalDmgTaken]: any = applyDmgTakenConversion(activeSkill, output, breakdown, dmgType, dmgVal);
      dmgBreakdown.unshift(s_format('%d ^8(base %s damage)^7 * %.2f ^8(%s trauma)^7 = %.2f %s damage', damagePerTrauma, dmgType, currentTraumaStacks, activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:SustainableTraumaStacks') === currentTraumaStacks ? 'sustainable' : 'current', dmgVal, dmgType));
      dmgBreakdown.splice(1, 0, s_format(''));
      dmgBreakdown.push(s_format('Total Trauma damage taken per cast/attack: %.2f ', totalDmgTaken));
      return [dmgBreakdown, totalDmgTaken];
    }
    return undefined;
  },
  'Sacrificial Flame': (activeSkill, output, breakdown) => {
    const damagePerFlame = activeSkill.skillData.fireDamagePerFlame;
    if (truthy(damagePerFlame)) {
      const flames = m_max(activeSkill.skillModList.Sum('BASE', undefined, 'Multiplier:SacrificialFlame'), 1);
      const [dmgBreakdown, totalDmgTaken]: any = applyDmgTakenConversion(activeSkill, output, breakdown, 'Fire', damagePerFlame * flames);
      dmgBreakdown.unshift(s_format('%d ^8(base Fire damage)^7 * %d ^8(Sacrificial Flames)^7 = %d Fire damage', damagePerFlame, flames, damagePerFlame * flames));
      dmgBreakdown.splice(1, 0, '');
      dmgBreakdown.push(s_format('Total Sacrificial Flame damage taken per use: %.2f', totalDmgTaken));
      return [dmgBreakdown, totalDmgTaken];
    }
    return undefined;
  },
};

export function calcConvertedDamage(activeSkill: any, output: any, cfg: any, damageType: string): readonly [number, number] {
  const skillModList = activeSkill.skillModList;
  // Calculate conversions
  let convertedMin = 0, convertedMax = 0;
  const conversionTable = activeSkill.conversionTable;
  for (const otherType of dmgTypeList) {
    const convMult = conversionTable[otherType][damageType];
    if (convMult > 0) {
      // Damage is being converted/gained from the other damage type
      const min = output[otherType + 'MinBase'], max = output[otherType + 'MaxBase'];
      convertedMin = convertedMin + (min ?? 0) * convMult;
      convertedMax = convertedMax + (max ?? 0) * convMult;
    }
  }
  return [convertedMin, convertedMax];
}

export function calcGainedDamage(activeSkill: any, output: any, cfg: any, damageType: string): readonly [number, number] {
  const gainTable = activeSkill.gainTable;

  let gainedMin = 0, gainedMax = 0;
  for (const otherType of dmgTypeList) {
    const baseMin = output[otherType + 'MinBase'] * activeSkill.conversionTable[otherType].mult;
    const baseMax = output[otherType + 'MaxBase'] * activeSkill.conversionTable[otherType].mult;
    const gainMult = gainTable[otherType][damageType];
    if (truthy(gainMult) && gainMult > 0) {
      // Damage is being converted/gained from the other damage type
      const [convertedMin, convertedMax] = calcConvertedDamage(activeSkill, output, cfg, otherType);
      gainedMin = gainedMin + (baseMin + convertedMin) * gainMult;
      gainedMax = gainedMax + (baseMax + convertedMax) * gainMult;
    }
  }

  return [gainedMin, gainedMax];
}

// Calculate min/max damage for the given damage type
export function calcDamage(activeSkill: any, output: any, cfg: any, breakdown: any, damageType: string, typeFlags: number, convDst?: string): readonly [number, number] {
  // Unscalable hits use the skill's own damage range before enemy mitigation
  const skillData = activeSkill.skillData;
  if (truthy(skillData.unscalableDamage)) {
    return [skillData[damageType + 'Min'] ?? 0, skillData[damageType + 'Max'] ?? 0];
  }
  const skillModList = activeSkill.skillModList;

  typeFlags = typeFlags | dmgTypeFlags.flags[damageType];

  const conversionTable = activeSkill.conversionTable;

  const addMin: number = 0, addMax: number = 0;
  const summedMin = output[damageType + 'SummedMinBase'];
  const summedMax = output[damageType + 'SummedMaxBase'];

  if (summedMin === 0 && summedMax === 0) {
    // No base damage for this type, don't need to calculate modifiers
    if (breakdown && (addMin !== 0 || addMax !== 0)) {
      breakdown.damageTypes.push({
        source: damageType,
        convSrc: (addMin !== 0 || addMax !== 0) && (str(addMin) + ' to ' + str(addMax)),
        total: str(addMin) + ' to ' + str(addMax),
        convDst: convDst && s_format('%d%% to %s', conversionTable[damageType][convDst] * 100, convDst),
      });
    }
    return [addMin, addMax];
  }

  // Combine modifiers
  const modNames = damageStatsForTypes(typeFlags);
  const inc = 1 + skillModList.Sum('INC', cfg, ...modNames) / 100;
  const more = skillModList.More(cfg, ...modNames);
  const moreMinDamage = skillModList.More(cfg, 'Min' + damageType + 'Damage');
  const moreMaxDamage = skillModList.More(cfg, 'Max' + damageType + 'Damage');

  if (breakdown) {
    breakdown.damageTypes.push({
      source: damageType,
      base: str(summedMin) + ' to ' + str(summedMax),
      inc: (inc !== 1 && 'x ' + str(inc)),
      more: (more !== 1 && 'x ' + str(more)),
      convSrc: (addMin !== 0 || addMax !== 0) && (str(addMin) + ' to ' + str(addMax)),
      total: str(round(summedMin * inc * more) + addMin) + ' to ' + str(round(summedMax * inc * more) + addMax),
      convDst: convDst && conversionTable[damageType][convDst] > 0 && s_format('%d%% to %s', conversionTable[damageType][convDst] * 100, convDst),
    });
  }

  return [round(summedMin * inc * more * moreMinDamage + addMin),
    round(summedMax * inc * more * moreMaxDamage + addMax)];
}

/** Calculates the area percentage after the client integer rounding stages. */
export function calcAreaMod(incArea: number, moreArea: number): number {
  const baseAreaPercent = roundSymmetric(incArea * 100);
  const finalAreaPercent = roundSymmetric(m_max(0, moreArea) * 100);
  let areaPercent = baseAreaPercent * finalAreaPercent / 100;
  areaPercent = areaPercent >= 0 ? m_floor(areaPercent) : m_ceil(areaPercent);
  return m_max(0, areaPercent) / 100;
}

/** Calculates skill radius */
export function calcRadius(baseRadius: number, areaMod: number, radiusMod?: number): number {
  let radiusPercent = m_floor(100 * m_sqrt(areaMod));
  // Final radius modifiers apply after Area of Effect has been converted to radius.
  radiusPercent = m_floor(radiusPercent * (radiusMod ?? 1));
  return m_floor(baseRadius * radiusPercent / 100);
}

/** Calculates the tertiary radius for Molten Strike, correctly handling the deadzone. */
export function calcMoltenStrikeTertiaryRadius(baseRadius: number, deadzoneRadius: number, areaMod: number, speedMod: number): number {
  // For now, we assume that PoE only rounds at the end.
  const maxDistIgnoringSpeed = m_sqrt(baseRadius * baseRadius * areaMod - deadzoneRadius * deadzoneRadius * (areaMod - 1));
  const maxDist = m_floor((maxDistIgnoringSpeed - deadzoneRadius) * speedMod + deadzoneRadius);
  return maxDist;
}

/** Calculates modifiers needed to reach the next and previous radius breakpoints. Next: increased, more; previous: reduced, less. */
export function calcRadiusBreakpoints(baseRadius: number, incArea: number, moreArea: number, radiusMod?: number): readonly [any, any, any, any] {
  const radius = calcRadius(baseRadius, calcAreaMod(incArea, moreArea), radiusMod);
  let incAreaBreakpoint: any, redAreaBreakpoint: any, moreAreaBreakpoint: any, lessAreaBreakpoint: any;
  if (radius > 0) {
    let newRadius: number;
    incAreaBreakpoint = 0;
    do {
      incAreaBreakpoint = incAreaBreakpoint + 1;
      newRadius = calcRadius(baseRadius, calcAreaMod(incArea + incAreaBreakpoint / 100, moreArea), radiusMod);
    } while (!(newRadius > radius));
    redAreaBreakpoint = 0;
    do {
      redAreaBreakpoint = redAreaBreakpoint + 1;
      newRadius = calcRadius(baseRadius, calcAreaMod(incArea - redAreaBreakpoint / 100, moreArea), radiusMod);
    } while (!(newRadius < radius));
    moreAreaBreakpoint = 0;
    do {
      moreAreaBreakpoint = moreAreaBreakpoint + 1;
      newRadius = calcRadius(baseRadius, calcAreaMod(incArea, moreArea * (1 + moreAreaBreakpoint / 100)), radiusMod);
    } while (!(newRadius > radius));
    lessAreaBreakpoint = 0;
    do {
      lessAreaBreakpoint = lessAreaBreakpoint + 1;
      newRadius = calcRadius(baseRadius, calcAreaMod(incArea, moreArea * (1 - lessAreaBreakpoint / 100)), radiusMod);
    } while (!(newRadius < radius));
  }
  return [incAreaBreakpoint, moreAreaBreakpoint, redAreaBreakpoint, lessAreaBreakpoint];
}

/** Computes and sets the breakdown for Molten Strike's tertiary radius. */
export function setMoltenStrikeTertiaryRadiusBreakdown(breakdown: any, deadzoneRadius: number, baseRadius: number, label: string, incArea?: number, moreArea?: number, incSpd?: number, moreSpd?: number) {
  // nil -> 1 (no multiplier)
  const incArea1 = incArea ?? 1;
  const moreArea1 = moreArea ?? 1;
  const incSpd1 = incSpd ?? 1;
  const moreSpd1 = moreSpd ?? 1;
  // Helper that calculates the tertiary radius with incremental modifiers to the 4 relevant pools.
  // This helps declutter the code below.
  function calc(extraIncAoePct: number, extraMoreAoePct: number, extraIncSpdPct: number, extraMoreSpdPct: number): readonly [number, number, number] {
    const areaMod = round(round((incArea1 + extraIncAoePct / 100) * moreArea1 * (1 + extraMoreAoePct / 100), 10), 2);
    const speedMod = round(round((incSpd1 + extraIncSpdPct / 100) * moreSpd1 * (1 + extraMoreSpdPct / 100), 10), 2);
    const dist = calcMoltenStrikeTertiaryRadius(baseRadius, deadzoneRadius, areaMod, speedMod);
    return [dist, areaMod, speedMod];
  }
  // Current settings.
  const [currentDist, currentAreaMod, currentSpeedMod] = calc(0, 0, 0, 0);
  // Create the detailed breakdown. This includes:
  //  * the complete formula as an algebraic expression (ignoring rounding),
  //  * the final value,
  //  * breakpoints on the 4 modifier pools (increased vs. more crossed with aoe and projectile speed), and
  //  * the input variables for the algebraic expression.
  const breakdownRadius: any = breakdown.AreaOfEffectRadiusTertiary ?? [];
  breakdown.AreaOfEffectRadiusTertiary = breakdownRadius;
  breakdownRadius.push(label);
  breakdownRadius.push(' = (sqrt(R*R*a - r*r*(a-1)) - r) * s + r');
  breakdownRadius.push(s_format(' = %d', currentDist));
  if (currentDist > 0) {
    // Helper for finding one tertiary radius breakpoint value. This is a little slower than what
    // we do in the generic calcRadiusBreakpoints, but this approach requires a lot less code and
    // should be more maintainable given that we need to search for 8 different breakpoints.
    // sign: +1 (for increased and more breakpoints) or -1 (for reduced and less breakpoints)
    // argIdx: which argument to the calc function we're modifying (counted from 1, as in Lua)
    const findBreakpoint = (sign: number, argIdx: number) => {
      const args: [number, number, number, number] = [0, 0, 0, 0]; // starter args for the calc function
      let newDist: number;
      do {
        args[argIdx - 1] = args[argIdx - 1] + sign; // increment or decrement the desired arg
        [newDist] = calc(...args);
      } while (!((newDist !== currentDist) || (newDist === 0))); // stop once we've hit a new radius breakpoint
      return args[argIdx - 1] * sign; // remove the sign since we want all positive numbers
    };
    breakdownRadius.push(s_format('^8Next AoE breakpoint: %d%% increased or %d%% more', findBreakpoint(1, 1), findBreakpoint(1, 2)));
    breakdownRadius.push(s_format('^8Next Proj. Speed breakpoint: %d%% increased or %d%% more', findBreakpoint(1, 3), findBreakpoint(1, 4)));
    breakdownRadius.push(s_format('^8Previous AoE breakpoint: %d%% increased or %d%% more', findBreakpoint(-1, 1), findBreakpoint(-1, 2)));
    breakdownRadius.push(s_format('^8Previous Proj. Speed breakpoint: %d%% increased or %d%% more', findBreakpoint(-1, 3), findBreakpoint(-1, 4)));
  }
  // This is the input variable table.
  breakdownRadius.label = 'Inputs';
  breakdownRadius.rowList = [];
  breakdownRadius.colList = [
    { label: 'Variable', key: 'name' },
    { label: 'Value', key: 'value' },
    { label: 'Description', key: 'description' },
  ];
  breakdownRadius.rowList.push({ name: 'r', value: s_format('%d', deadzoneRadius), description: 'fixed deadzone radius' });
  breakdownRadius.rowList.push({ name: 'R', value: s_format('%d', baseRadius), description: 'base outer radius' });
  breakdownRadius.rowList.push({ name: 'a', value: s_format('%.2f', currentAreaMod), description: 'net AoE multiplier (scales area)' });
  breakdownRadius.rowList.push({ name: 's', value: s_format('%.2f', currentSpeedMod), description: 'net projectile speed multiplier (scales range)' });
  // Trigger the inclusion of the radius display.
  breakdownRadius.radius = currentDist;
}
/** Calculate and return reload time in seconds for a specific Crossbow skill (boltSkill: the skill that uses the ammo to shoot bolts). */
export function calcCrossbowReloadTime(weaponData: any, boltSkill: any): number | undefined {
  const baseReloadTime = weaponData.ReloadTime;
  if (!truthy(baseReloadTime)) {
    return undefined;
  }

  const reloadTimeMulti = calcLib.mod(boltSkill.skillModList, boltSkill.skillCfg, 'ReloadSpeed', 'Speed');
  return baseReloadTime / reloadTimeMulti;
}
/** Calculate stats from parent Ammo skill that are not available on children, such as mana cost and reload speed: cost, boltCount, reloadTime. */
export function calcCrossbowAmmoStats(actor: any, activeSkill: any): { cost: any; boltCount: number; reloadTime: number | undefined } {
  // Iterate over all skills in activeSkillList. If one is an ammo skill from the same base gem as current skill, take those stats
  for (const skill of actor.activeSkillList) {
    if (skill.skillTypes[SkillType.CrossbowAmmoSkill] && (skill.skillCfg.skillGem === activeSkill.skillCfg.skillGem)) {
      // assign values
      // transfer the actual mods modifying base crossbow bolt count and reload speed from ammo skill to active skill
      for (const mod of skill.baseSkillModList.list) {
        if ((mod.name === 'CrossbowBoltCount') || (mod.name === 'ReloadSpeed')) {
          activeSkill.skillModList.ReplaceMod(mod.name, mod.type, mod.value, mod.source);
        }
      }
      const ammoSkillStats = {
        cost: skill.activeEffect.grantedEffectLevel.cost ?? activeSkill.activeEffect.grantedEffectLevel.cost,
        boltCount: activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'CrossbowBoltCount'),
        reloadTime: calcCrossbowReloadTime(actor.weaponData1, activeSkill),
      };
      return ammoSkillStats;
    }
  }
  // Ensure minimum 1 base bolt count in any case
  activeSkill.skillModList.ReplaceMod('CrossbowBoltCount', 'BASE', 1, activeSkill.activeEffect.grantedEffect.name);
  const dummySkillStats = {
    cost: activeSkill.activeEffect.grantedEffectLevel.cost,
    boltCount: m_max(activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'CrossbowBoltCount'), 1), // ensure minimum one bolt
    reloadTime: calcCrossbowReloadTime(actor.weaponData1, activeSkill),
  };
  return dummySkillStats;
}

/** Returns cooldown, whether it was rounded to server ticks, added cooldown, chance not to consume it, and the cooldown before rounding. */
export function calcSkillCooldown(skillModList: any, skillCfg: any, skillData: any): readonly [number, boolean, number, number, number] {
  const cooldownOverride = skillModList.Override(skillCfg, 'CooldownRecovery');
  const addedCooldown = skillModList.Sum('BASE', skillCfg, 'CooldownRecovery');
  const temporalisCooldown = skillModList.Sum('BASE', skillCfg, 'CooldownRecoveryFromTemporalis');
  const noCooldownChance = skillModList.Sum('BASE', skillCfg, 'CooldownChanceNotConsume');
  let cooldownBase = (skillData.cooldown ?? 0) + addedCooldown;
  if (truthy(skillData.cooldown)) {
    cooldownBase = cooldownBase + temporalisCooldown;
  }
  let cooldown = cooldownOverride ?? cooldownBase / m_max(0, calcLib.mod(skillModList, skillCfg, 'CooldownRecovery'));
  if (truthy(skillData.cooldown) && temporalisCooldown !== 0) {
    cooldown = m_max(cooldown, 0.1);
  }
  // If a skill can store extra uses and has a cooldown, it doesn't round the cooldown value to server ticks
  let rounded = false;
  if ((truthy(skillData.storedUses) && skillData.storedUses > 1) || (truthy(skillData.VaalStoredUses) && skillData.VaalStoredUses > 1) || skillModList.Sum('BASE', skillCfg, 'AdditionalCooldownUses') > 0) {
    // if the skill does not have an innate cooldown, we need to pass the added otherwise things go boom
    // (the Lua writes `skillData.cooldown and nil or addedCooldown`, which is always addedCooldown)
    return [cooldown, rounded, addedCooldown, noCooldownChance, cooldown];
  } else {
    const unroundedCooldown = cooldown;
    cooldown = m_ceil(cooldown * data.misc.ServerTickRate) / data.misc.ServerTickRate;
    rounded = true;
    return [cooldown, rounded, addedCooldown, noCooldownChance, unroundedCooldown];
  }
}

export function calcWarcryCastTime(skillModList: any, skillCfg: any, skillData: any, actor: any): number {
  const baseSpeed = 1 / skillModList.Sum('BASE', skillCfg, 'WarcryCastTime');
  let warcryCastTime = baseSpeed * calcLib.mod(skillModList, skillCfg, 'WarcrySpeed') * actionSpeedMod(actor);
  warcryCastTime = m_min(warcryCastTime, data.misc.ServerTickRate);
  warcryCastTime = 1 / warcryCastTime;
  if (skillModList.Flag(skillCfg, 'InstantWarcry') || truthy(skillData.SupportedByAutoexertion)) {
    warcryCastTime = 0;
  }
  return warcryCastTime;
}

/** Calculates effect of buff/debuff expiration rate on actors */
export function calcBuffExpirationMult(actorDB: any, cfg?: any): number {
  return 1 / m_max(data.misc.BuffExpirationSlowCap, calcLib.mod(actorDB, cfg, 'BuffExpireFaster'));
}

export function calcSkillDuration(skillModList: any, skillCfg: any, skillData: any, env: any, enemyDB: any): number {
  let durationMod = calcLib.mod(skillModList, skillCfg, 'Duration', 'PrimaryDuration', ...(truthy(skillData.mineDurationAppliesToSkill) ? ['MineDuration'] : []));
  durationMod = m_max(durationMod, 0);
  const durationBase = (skillData.duration ?? 0) + skillModList.Sum('BASE', skillCfg, 'Duration', 'PrimaryDuration');
  let duration = durationBase * durationMod;
  let debuffDurationMult = 1;
  if (env.mode_effective) {
    debuffDurationMult = calcBuffExpirationMult(enemyDB, skillCfg);
  }
  if (truthy(skillData.debuff)) {
    duration = duration * debuffDurationMult;
  }
  return duration;
}

export const calcPenResist = (resist: number, minPen: number, pen: number): number => (resist > minPen ? m_max(resist - pen, minPen) : resist);

export function calcHitResist(resist: number, minPen: number, pen: number, cannotElePenIgnore?: any, ignoreNonNegativeEleRes?: any): number {
  if (!truthy(cannotElePenIgnore) && truthy(ignoreNonNegativeEleRes) && resist >= 0) {
    return 0;
  }
  return truthy(cannotElePenIgnore) ? resist : calcPenResist(resist, minPen, pen);
}

// Generic multi-instance effective roll helpers (reusable for leech, ailments, etc.)

/**
 * Calculates the expected effective roll range for effects with limited active instances
 * when `numInstances` could exceed `instanceCap` and [rollMin, rollMax] are uniformly distributed. E.g. leech, ailments, etc.
 * Returns the expected effective roll value and the expected roll position in [0, 1].
 */
export function getEffectiveRoll(rollMin: number, rollMax: number, numInstances: number, instanceCap?: number): readonly [number, number] {
  const cap = instanceCap ?? 1;
  if ((rollMax ?? 0) <= 0 || (numInstances ?? 0) <= 0 || cap <= 0) {
    return [0, 0];
  }
  if (numInstances <= cap) {
    return [(rollMin + rollMax) / 2, 0.5];
  }
  const rollFactor = (numInstances - (cap - 1) / 2) / (numInstances + 1);
  return [rollMin + rollFactor * (rollMax - rollMin), rollFactor];
}

/**
 * Calculates expected average value of active instances (up to `instanceCap`) across `totalInstances` hits,
 * accounting for uniform damage variance and crit dominance.
 * Returns the expected value per active instance, the overlapping instances before capping, the share of active
 * instances coming from crits, and (when `wantBreakdown` is true) the intermediate roll values.
 */
export function calcEffectiveInstanceRoll(hitMin: number, hitMax: number, critMin: number, critMax: number, critChance: number, totalInstances: number, instanceCap?: number, wantBreakdown?: any): readonly [number, number, number, any?] {
  const cap = instanceCap ?? 1;
  if (totalInstances <= 0 || cap <= 0) {
    return [0, 0, 0];
  }

  const critInstances = critMax > 0 ? (totalInstances * critChance) : 0;
  const nonCritInstances = hitMax > 0 ? (totalInstances * (1 - critChance)) : 0;
  const activeInstances = critInstances + nonCritInstances;
  if (activeInstances <= 0) {
    return [0, 0, 0];
  }

  let critActiveChance: number, critEffective: number, critRollFactor: number, nonCritRollInstances: number, nonCritEffective: number, nonCritRollFactor: number;
  if (cap === 1) {
    critActiveChance = 1 - (1 - critInstances / activeInstances) ** m_max(activeInstances, 1);
    [critEffective, critRollFactor] = getEffectiveRoll(critMin, critMax, critInstances, 1);
    nonCritRollInstances = hitMax > 0 ? activeInstances : 0;
    [nonCritEffective, nonCritRollFactor] = getEffectiveRoll(hitMin, hitMax, nonCritRollInstances, 1);
  } else {
    // NOTE: Multi-instance cap (> 1) is not currently relevant for leech,
    // but is kept generic here so it can be reused for multi-stack mechanics (e.g. ailments like Poison).
    const filledSlots = m_min(activeInstances, cap);
    const critSlots = m_min(critInstances, filledSlots);
    const nonCritSlots = filledSlots - critSlots;
    critActiveChance = critSlots / filledSlots;
    [critEffective, critRollFactor] = getEffectiveRoll(critMin, critMax, critInstances, critSlots);
    nonCritRollInstances = nonCritInstances;
    [nonCritEffective, nonCritRollFactor] = getEffectiveRoll(hitMin, hitMax, nonCritInstances, nonCritSlots);
  }
  const effectiveAmount = critActiveChance * critEffective + (1 - critActiveChance) * nonCritEffective;

  if (wantBreakdown) {
    return [effectiveAmount, activeInstances, critActiveChance, {
      critEffective: critEffective,
      nonCritEffective: nonCritEffective,
      critRollFactor: critRollFactor,
      nonCritRollFactor: nonCritRollFactor,
      critInstances: critInstances,
      nonCritRollInstances: nonCritRollInstances,
    }];
  }
  return [effectiveAmount, activeInstances, critActiveChance];
}

// Leech helpers

/** Determine base "% of `dmgType` leeched as `resource`" value */
export function getDmgTypeLeechPercent(resource: string, dmgType: string, skillModList: any, cfg: any, enemyDB: any): number {
  let leech = 0;
  if ((!skillModList.Flag(cfg, 'Condition:No' + resource + 'LeechFrom' + dmgType + 'Damage')) && !(isElemental[dmgType] && skillModList.Flag(cfg, 'No' + resource + 'LeechFromElementalDamage'))) {
    // Check if converted physical leech (most PoE2 leech is physical only by default)
    let convertModName: string | undefined, convertFlag: string | undefined;
    if (isElemental[dmgType] && skillModList.Flag(cfg, resource + 'LeechBasedOnElementalDamage')) {
      convertFlag = resource + 'LeechBasedOnElementalDamage';
      convertModName = 'ElementalDamage' + resource + 'Leech';
    } else if (skillModList.Flag(cfg, resource + 'LeechBasedOn' + dmgType + 'Damage')) {
      convertFlag = resource + 'LeechBasedOn' + dmgType + 'Damage';
      convertModName = dmgType + 'Damage' + resource + 'Leech';
    }
    if (convertModName !== undefined && convertFlag !== undefined) {
      const tempCfg = { ...cfg };
      tempCfg.overrideCond = { ['No' + resource + 'LeechFromPhysicalDamage']: false }; // Need to force Condition to `false`, to calculate original phys leech values
      const physLeechMods = skillModList.Tabulate('BASE', tempCfg, 'PhysicalDamage' + resource + 'Leech');
      for (const entry of physLeechMods) {
        // Add new leech mods for that damage type with the same conditions, source, etc.
        const newMod: Mod = copyTable(entry.mod);
        newMod.name = convertModName;
        // Tags that specifically disable Physical Damage leech need to be removed
        const [hasNoPhysLeech, tagIndex] = hasTag(newMod, { type: 'Condition', var: 'No' + resource + 'LeechFromPhysicalDamage', neg: true });
        if (hasNoPhysLeech) {
          newMod.tags.splice(tagIndex, 1);
        }
        if (!skillModList.ReplaceModInternal(newMod)) { // using `ReplaceModInternal` instead of `ReplaceMod`, so I don't have to unpack the mod first
          skillModList.AddMod(newMod);
        }
      }
    }
    leech = skillModList.Sum('BASE', cfg, 'Damage' + resource + 'Leech', dmgType + 'Damage' + resource + 'Leech', ...(isElemental[dmgType] ? ['ElementalDamage' + resource + 'Leech'] : [])) + enemyDB.Sum('BASE', cfg, 'SelfDamage' + resource + 'Leech') / 100;
  } else if (skillModList.Flag(cfg, 'Condition:No' + resource + 'LeechFrom' + dmgType + 'Damage')) {
    // dmgType leech should not apply, but still needs to exist for possible conversion so adding additional condition tag instead
    const noLeechFlagTag: Tag = { type: 'Condition', var: 'No' + resource + 'LeechFrom' + dmgType + 'Damage', neg: true };
    for (const entry of skillModList.Tabulate('BASE', cfg, dmgType + 'Damage' + resource + 'Leech')) {
      if (!hasTag(entry.mod, noLeechFlagTag)[0]) {
        entry.mod.tags.push(noLeechFlagTag);
      }
    }
  }
  return leech ?? 0;
}

/**
 * Calculates leech amount for highest active instance per a hand/skill, accounts for damage variance and crit share.
 * handOutput is globalOutput, output.MainHand, or output.OffHand; the results are those of calcEffectiveInstanceRoll.
 */
export function calcHandEffectiveLeech(handOutput: any, res: string, wantBreakdown?: any): readonly [number, number, number, any?] {
  if (!handOutput) {
    return [0, 0, 0];
  }
  const duration = handOutput[res + 'LeechDuration'] ?? 0;
  const totalInstances = handOutput[res + 'LeechInstances'] ?? 0;
  if (duration <= 0 || totalInstances <= 0) {
    return [0, 0, 0];
  }
  return calcEffectiveInstanceRoll(
    handOutput[res + 'LeechAmountHitMin'] ?? 0,
    handOutput[res + 'LeechAmountHitMax'] ?? 0,
    handOutput[res + 'LeechAmountCritMin'] ?? 0,
    handOutput[res + 'LeechAmountCritMax'] ?? 0,
    (handOutput.CritChance ?? 0) / 100,
    totalInstances,
    1,
    wantBreakdown,
  );
}

/**
 * Estimates expected highest leech roll across both hands for simultaneous dual-wield hits
 * by pooling both hands' rolls into their averaged range.
 */
export function calcPooledDualWieldLeech(mhOutput: any, ohOutput: any, res: string, mhInstances: number, ohInstances: number): number {
  const pooledInstances = m_max(mhInstances, 1) + m_max(ohInstances, 1);
  const [pooledAmount] = calcEffectiveInstanceRoll(
    ((mhOutput[res + 'LeechAmountHitMin'] ?? 0) + (ohOutput[res + 'LeechAmountHitMin'] ?? 0)) / 2,
    ((mhOutput[res + 'LeechAmountHitMax'] ?? 0) + (ohOutput[res + 'LeechAmountHitMax'] ?? 0)) / 2,
    ((mhOutput[res + 'LeechAmountCritMin'] ?? 0) + (ohOutput[res + 'LeechAmountCritMin'] ?? 0)) / 2,
    ((mhOutput[res + 'LeechAmountCritMax'] ?? 0) + (ohOutput[res + 'LeechAmountCritMax'] ?? 0)) / 2,
    ((mhOutput.CritChance ?? 0) + (ohOutput.CritChance ?? 0)) / 200,
    pooledInstances,
  );
  return pooledAmount;
}

/** An item's weaponData holds one table per hand slot; there is something in the first one when the item is a weapon. */
const hasWeaponData = (item: any): boolean => truthy(item.weaponData) && truthy(item.weaponData[1] ?? item.weaponData[0]);

/** A table with one entry per level, which Lua counts from 1. Data that is stored as a plain list here starts at 0. */
const perLevel = (table: any, level: number): any => (Array.isArray(table) && table[0] !== undefined && table[0] !== null ? table[level - 1] : table[level]);

// Performs all offensive calculations
export function offence(env: any, actor: any, activeSkill: any): void {
  // List of all ailments
  const ailmentTypeList: string[] = data.ailmentTypeList;
  // List of elemental ailments
  const elementalAilmentTypeList: string[] = data.elementalAilmentTypeList;

  const modDB = actor.modDB;
  const enemyDB = actor.enemy.modDB;
  const output: any = actor.output;
  const breakdown: any = actor.breakdown;

  const skillModList = activeSkill.skillModList;
  const skillData = activeSkill.skillData;
  let skillFlags: any;
  if (env.mode === 'CALCS') {
    skillFlags = activeSkill.activeEffect.statSetCalcs.skillFlags;
  } else {
    skillFlags = activeSkill.activeEffect.statSet.skillFlags;
  }
  const skillCfg = activeSkill.skillCfg;
  if (truthy(skillData.showAverage)) {
    skillFlags.showAverage = true;
  } else {
    skillFlags.notAverage = true;
  }

  if (skillFlags.disable) {
    // Skill is disabled
    output.CombinedDPS = 0;
    return;
  }

  // Calculate armour break
  output.ArmourBreakPerHit = calcLib.val(skillModList, 'ArmourBreakPerHit', skillCfg);

  function getSkillNameFromFlag(skillModList: any, flag: string): string | undefined {
    const sourceMod = skillModList.Tabulate('FLAG', undefined, flag);
    const sourceName = sourceMod[0] && sourceMod[0].mod && sourceMod[0].mod.source; // e.g. Skill:SupportExpandPlayer
    const dataSkill = env.data.skills[sourceName.replace(/Skill:/g, '')];
    return dataSkill && dataSkill.name;
  }

  function calcAreaOfEffect(skillModList: any, skillCfg: any, skillData: any, skillFlags: any, output: any, breakdown: any) {
    const [incArea, moreArea] = calcLib.mods(skillModList, skillCfg, 'AreaOfEffect', 'AreaOfEffectPrimary');
    output.AreaOfEffectMod = calcAreaMod(incArea, moreArea);
    const radiusMod = calcLib.mod(skillModList, skillCfg, 'AreaOfEffectRadius');
    if (truthy(skillData.radiusIsWeaponRange)) {
      let range = 0;
      if (skillFlags.weapon1Attack) {
        range = m_max(range, actor.weaponRange1);
      }
      if (skillFlags.weapon2Attack) {
        range = m_max(range, actor.weaponRange2);
      }
      skillData.radius = range + 2;
    }
    if (truthy(skillData.radius)) {
      skillFlags.area = true;
      let baseRadius = skillData.radius + (skillData.radiusExtra ?? 0) + skillModList.Sum('BASE', skillCfg, 'AreaOfEffect');
      output.AreaOfEffectRadius = calcRadius(baseRadius, output.AreaOfEffectMod, radiusMod);
      output.AreaOfEffectRadiusMetres = output.AreaOfEffectRadius / 10;
      if (breakdown) {
        const [incAreaBreakpoint, moreAreaBreakpoint, redAreaBreakpoint, lessAreaBreakpoint] = calcRadiusBreakpoints(baseRadius, incArea, moreArea, radiusMod);
        breakdown.AreaOfEffectRadius = breakdown.area(baseRadius, output.AreaOfEffectMod, output.AreaOfEffectRadius, incAreaBreakpoint, moreAreaBreakpoint, redAreaBreakpoint, lessAreaBreakpoint, skillData.radiusLabel, radiusMod);
      }
      if (truthy(skillData.radiusSecondary)) {
        const [incAreaSecondary, moreAreaSecondary] = calcLib.mods(skillModList, skillCfg, 'AreaOfEffect', 'AreaOfEffectSecondary');
        output.AreaOfEffectModSecondary = calcAreaMod(incAreaSecondary, moreAreaSecondary);
        baseRadius = skillData.radiusSecondary + (skillData.radiusExtra ?? 0);
        output.AreaOfEffectRadiusSecondary = calcRadius(baseRadius, output.AreaOfEffectModSecondary, radiusMod);
        output.AreaOfEffectRadiusSecondaryMetres = output.AreaOfEffectRadiusSecondary / 10;
        if (breakdown) {
          let incAreaBreakpointSecondary: any, moreAreaBreakpointSecondary: any, redAreaBreakpointSecondary: any, lessAreaBreakpointSecondary: any;
          if (!truthy(skillData.projectileSpeedAppliesToMSAreaOfEffect)) {
            [incAreaBreakpointSecondary, moreAreaBreakpointSecondary, redAreaBreakpointSecondary, lessAreaBreakpointSecondary] = calcRadiusBreakpoints(baseRadius, incAreaSecondary, moreAreaSecondary, radiusMod);
          }
          breakdown.AreaOfEffectRadiusSecondary = breakdown.area(baseRadius, output.AreaOfEffectModSecondary, output.AreaOfEffectRadiusSecondary, incAreaBreakpointSecondary, moreAreaBreakpointSecondary, redAreaBreakpointSecondary, lessAreaBreakpointSecondary, skillData.radiusSecondaryLabel, radiusMod);
        }
      }
      if (truthy(skillData.radiusTertiary)) {
        const [incAreaTertiary, moreAreaTertiary] = calcLib.mods(skillModList, skillCfg, 'AreaOfEffect', 'AreaOfEffectTertiary');
        output.AreaOfEffectModTertiary = calcAreaMod(incAreaTertiary, moreAreaTertiary);
        baseRadius = skillData.radiusTertiary + (skillData.radiusExtra ?? 0);
        if (truthy(skillData.projectileSpeedAppliesToMSAreaOfEffect)) {
          const [incSpeedTertiary, moreSpeedTertiary] = calcLib.mods(skillModList, skillCfg, 'ProjectileSpeed');
          output.SpeedModTertiary = round(round(incSpeedTertiary * moreSpeedTertiary, 10), 2);
          output.AreaOfEffectRadiusTertiary = calcMoltenStrikeTertiaryRadius(baseRadius, skillData.radiusSecondary, output.AreaOfEffectModTertiary, output.SpeedModTertiary);
          if (breakdown) {
            setMoltenStrikeTertiaryRadiusBreakdown(
              breakdown, skillData.radiusSecondary, baseRadius, skillData.radiusTertiaryLabel,
              incAreaTertiary, moreAreaTertiary, incSpeedTertiary, moreSpeedTertiary,
            );
          }
        } else if (truthy(skillData.radiusTertiaryBaseMargin)) { // Currently only on explosive trap in the form of "Smaller explosions have between 30% reduced and 30% increased base radius at random"
          const margin = skillData.radiusTertiaryBaseMargin / 100;
          const marginWidth = skillData.radiusTertiaryBaseMargin * 2 + 1;
          // Calculate all the possible base radii
          const baseRadiiOccurrences: Record<number, number> = {};
          for (let deviation = 1 - margin; deviation <= 1 + margin + 0.01; deviation += 0.01) {
            const radiusForDeviation = m_floor(baseRadius * deviation);
            baseRadiiOccurrences[radiusForDeviation] = (baseRadiiOccurrences[radiusForDeviation] ?? 0) + 1;
          }
          // Calculate the modified radius for each base radius
          let sumOfRandomRadii = 0;
          const radiusForBaseRadius: Record<number, number> = {};
          const radiiOccurrences: Record<number, number> = {};
          for (const [key, occurrenceCount] of Object.entries(baseRadiiOccurrences)) {
            const adjustedBaseRadius = Number(key);
            const radiusForDeviation = calcRadius(adjustedBaseRadius, output.AreaOfEffectModTertiary, radiusMod);
            radiusForBaseRadius[adjustedBaseRadius] = radiusForDeviation;
            sumOfRandomRadii = sumOfRandomRadii + radiusForDeviation * occurrenceCount;
            radiiOccurrences[radiusForDeviation] = (radiiOccurrences[radiusForDeviation] ?? 0) + occurrenceCount;
          }
          output.AreaOfEffectRadiusTertiary = sumOfRandomRadii / marginWidth;
          output.AreaOfEffectRadiusTertiaryOccurrences = radiiOccurrences;
          if (breakdown) {
            const out: any = [];
            let incAreaBreakpointTertiary = m_huge, moreAreaBreakpointTertiary = m_huge, redAreaBreakpointTertiary = m_huge, lessAreaBreakpointTertiary = m_huge;
            out.push(skillData.radiusTertiaryLabel);
            out.push(s_format('R ^8(base radius)^7 x %.2f ^8(square root of area of effect modifier)', m_floor(100 * m_sqrt(output.AreaOfEffectModTertiary)) / 100));
            if (radiusMod !== 1) {
              out.push(s_format('x %.2f ^8(final radius modifier)', radiusMod));
            }
            const baseRadii: number[] = [];
            for (const adjustedBaseRadius of Object.keys(baseRadiiOccurrences)) {
              baseRadii.push(Number(adjustedBaseRadius));
            }
            baseRadii.sort((a, b) => a - b);
            for (const adjustedBaseRadius of baseRadii) {
              out.push(s_format('%.1f%% ^8chance of^7 %.1fm ^8base radius resulting in^7 %.1fm ^8final radius', baseRadiiOccurrences[adjustedBaseRadius] / marginWidth * 100, adjustedBaseRadius / 10, radiusForBaseRadius[adjustedBaseRadius] / 10));
              const [incAreaBreakpointTertiaryIntermediate, moreAreaBreakpointTertiaryIntermediate, redAreaBreakpointTertiaryIntermediate, lessAreaBreakpointTertiaryIntermediate] = calcRadiusBreakpoints(adjustedBaseRadius, incAreaTertiary, moreAreaTertiary, radiusMod);
              incAreaBreakpointTertiary = m_min(incAreaBreakpointTertiary, incAreaBreakpointTertiaryIntermediate);
              moreAreaBreakpointTertiary = m_min(moreAreaBreakpointTertiary, moreAreaBreakpointTertiaryIntermediate);
              redAreaBreakpointTertiary = m_min(redAreaBreakpointTertiary, redAreaBreakpointTertiaryIntermediate);
              lessAreaBreakpointTertiary = m_min(lessAreaBreakpointTertiary, lessAreaBreakpointTertiaryIntermediate);
            }
            out.push(s_format('^8Next closest 0.1m breakpoint: %d%% increased AoE / a %d%% more AoE multiplier', incAreaBreakpointTertiary, moreAreaBreakpointTertiary));
            out.push(s_format('^8Previous closest 0.1m breakpoint: %d%% reduced AoE / a %d%% less AoE multiplier', redAreaBreakpointTertiary, lessAreaBreakpointTertiary));
            out.push(s_format('On average, the radius is %.2fm', output.AreaOfEffectRadiusTertiary / 10));
            breakdown.AreaOfEffectRadiusTertiary = out;
          }
        } else {
          output.AreaOfEffectRadiusTertiary = calcRadius(baseRadius, output.AreaOfEffectModTertiary, radiusMod);
          if (breakdown) {
            const [incAreaBreakpointTertiary, moreAreaBreakpointTertiary, redAreaBreakpointTertiary, lessAreaBreakpointTertiary] = calcRadiusBreakpoints(baseRadius, incAreaTertiary, moreAreaTertiary, radiusMod);
            breakdown.AreaOfEffectRadiusTertiary = breakdown.area(baseRadius, output.AreaOfEffectModTertiary, output.AreaOfEffectRadiusTertiary, incAreaBreakpointTertiary, moreAreaBreakpointTertiary, redAreaBreakpointTertiary, lessAreaBreakpointTertiary, skillData.radiusTertiaryLabel, radiusMod);
          }
        }
        output.AreaOfEffectRadiusTertiaryMetres = output.AreaOfEffectRadiusTertiary / 10;
      }
    }
    if (breakdown) {
      breakdown.AreaOfEffectMod = [];
      if (output.AreaOfEffectMod !== 1) {
        breakdown.multiChain(breakdown.AreaOfEffectMod, chain({ total: s_format('= %.2f', output.AreaOfEffectMod) },
          ['%.2f ^8(increased/reduced)', 1 + skillModList.Sum('INC', skillCfg, 'AreaOfEffect') / 100],
          ['%.2f ^8(more/less)', skillModList.More(skillCfg, 'AreaOfEffect')],
        ));
      }
    }
  }

  function calcResistForType(damageType: string, cfg: any): number {
    let resist = enemyDB.Override(cfg, damageType + 'Resist');
    const maxResist = enemyDB.Flag(undefined, 'DoNotChangeMaxResFromConfig') ? data.misc.EnemyMaxResist : m_min(m_max(env.configInput['enemy' + damageType + 'Resist'] ?? data.misc.EnemyMaxResist, data.misc.EnemyMaxResist), data.misc.MaxResistCap);
    if (!truthy(resist)) {
      if (env.modDB.Flag(undefined, 'Enemy' + damageType + 'ResistEqualToYours')) {
        resist = env.player.output[damageType + 'Resist'];
      } else if (env.partyMembers.modDB.Flag(undefined, 'Enemy' + damageType + 'ResistEqualToYours')) {
        resist = env.partyMembers.output[damageType + 'Resist'];
      } else {
        resist = enemyDB.Sum('BASE', cfg, damageType + 'Resist', ...(isElemental[damageType] ? ['ElementalResist'] : [])) * m_max(calcLib.mod(enemyDB, cfg, damageType + 'Resist', ...(isElemental[damageType] ? ['ElementalResist'] : [])), 0);
      }
    }
    return m_max(m_min(resist, maxResist), data.misc.ResistFloor);
  }

  function runSkillFunc(name: string) {
    const func = activeSkill.activeEffect.grantedEffect[name];
    if (func) {
      func(activeSkill, output, breakdown);
    }
  }

  function modHasSkillType(mod: any, skillType: number): boolean {
    for (const tag of mod.tags) {
      if (tag.type === 'SkillType') {
        if (tag.skillType === skillType) {
          return true;
        }
        if (tag.skillTypeList) {
          for (const listedSkillType of tag.skillTypeList) {
            if (listedSkillType === skillType) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  runSkillFunc('initialFunc');

  skillCfg.skillCond['SkillIsTriggered'] = skillData.triggered;
  if (truthy(skillCfg.skillCond['SkillIsTriggered'])) {
    skillFlags.triggered = true;
  }
  skillCfg.skillCond['SkillIsFocused'] = skillData.chanceToTriggerOnFocus;
  if (truthy(skillCfg.skillCond['SkillIsFocused'])) {
    skillFlags.focused = true;
  }

  // Update skill data
  for (const value of skillModList.List(skillCfg, 'SkillData')) {
    if (value.merge === 'MAX') {
      skillData[value.key] = m_max(value.value, skillData[value.key] ?? 0);
    } else {
      skillData[value.key] = value.value;
    }
  }

  // Add addition stat bonuses
  if (skillModList.Flag(undefined, 'TransfigurationOfBody')) {
    skillModList.NewMod('Damage', 'INC', m_floor(skillModList.Sum('INC', undefined, 'Life') * data.misc.Transfiguration), 'Transfiguration of Body', ModFlag.Attack);
  }
  if (skillModList.Flag(undefined, 'TransfigurationOfMind')) {
    skillModList.NewMod('Damage', 'INC', m_floor(skillModList.Sum('INC', undefined, 'Mana') * data.misc.Transfiguration), 'Transfiguration of Mind');
  }
  if (skillModList.Flag(undefined, 'TransfigurationOfSoul')) {
    skillModList.NewMod('Damage', 'INC', m_floor(skillModList.Sum('INC', undefined, 'EnergyShield') * data.misc.Transfiguration), 'Transfiguration of Soul', ModFlag.Spell);
  }

  if (modDB.Flag(undefined, 'Elusive') && skillModList.Flag(undefined, 'SupportedByNightblade')) {
    const elusiveEffect = output.ElusiveEffectMod / 100;
    const nightbladeMulti = skillModList.Sum('BASE', undefined, 'NightbladeElusiveCritMultiplier');
    skillModList.NewMod('CritMultiplier', 'BASE', m_floor(nightbladeMulti * elusiveEffect), 'Nightblade');
  }

  // set other limits
  output.ActiveTrapLimit = skillModList.Sum('BASE', skillCfg, 'ActiveTrapLimit');
  output.ActiveMineLimit = skillModList.Sum('BASE', skillCfg, 'ActiveMineLimit');

  // set flask scaling
  output.LifeFlaskRecovery = env.itemModDB.multipliers['LifeFlaskRecovery'];
  output.LifeFlask1MaxCharges = env.itemModDB.multipliers['LifeFlask1MaxCharges'];
  output.LifeFlask2MaxCharges = env.itemModDB.multipliers['LifeFlask2MaxCharges'];
  output.ManaFlask1MaxCharges = env.itemModDB.multipliers['ManaFlask1MaxCharges'];
  output.ManaFlask2MaxCharges = env.itemModDB.multipliers['ManaFlask2MaxCharges'];

  if (modDB.conditions['AffectedByEnergyBlade']) {
    const dmgMod = calcLib.mod(skillModList, skillCfg, 'EnergyBladeDamage');
    const speedMod = calcLib.mod(skillModList, skillCfg, 'EnergyBladeAttackSpeed');
    for (const [slotName, weaponData] of Object.entries({ 'Weapon 1': 'weaponData1', 'Weapon 2': 'weaponData2' })) {
      if (actor.itemList[slotName] && hasWeaponData(actor.itemList[slotName]) && truthy(actor[weaponData].name) && data.getItemBase(actor[weaponData].name)) {
        const weaponBaseData = data.getItemBase(actor[weaponData].name).weapon;
        actor[weaponData].CritChance = weaponBaseData.CritChanceBase;
        actor[weaponData].AttackRate = weaponBaseData.AttackRateBase * speedMod;
        actor[weaponData].Range = weaponBaseData.Range;
        for (const damageType of dmgTypeList) {
          actor[weaponData][damageType + 'Min'] = (weaponBaseData[damageType + 'Min'] ?? 0) + m_floor(skillModList.Sum('BASE', skillCfg, 'EnergyBladeMin' + damageType) * dmgMod);
          actor[weaponData][damageType + 'Max'] = (weaponBaseData[damageType + 'Max'] ?? 0) + m_floor(skillModList.Sum('BASE', skillCfg, 'EnergyBladeMax' + damageType) * dmgMod);
        }
      }
    }
  }

  // account for Battlemage
  // Note: we check conditions of Main Hand weapon using actor.itemList as actor.weaponData1 is populated with unarmed values when no weapon slotted.
  if (skillModList.Flag(undefined, 'Battlemage') && actor.itemList['Weapon 1'] && hasWeaponData(actor.itemList['Weapon 1'])) {

    const multiplier = (skillModList.Max(skillCfg, 'MainHandWeaponDamageAppliesToSpells') ?? 100) / 100;
    for (const damageType of dmgTypeList) {
      skillModList.NewMod(damageType + 'Min', 'BASE', m_floor((actor.weaponData1[damageType + 'Min'] ?? 0) * multiplier), 'Battlemage', ModFlag.Spell);
      skillModList.NewMod(damageType + 'Max', 'BASE', m_floor((actor.weaponData1[damageType + 'Max'] ?? 0) * multiplier), 'Battlemage', ModFlag.Spell);
    }
  }
  const weapon1info = env.data.weaponTypeInfo[actor.weaponData1.type];
  const weapon2info = env.data.weaponTypeInfo[actor.weaponData2.type];
  // -- account for Spellblade
  // Note: we check conditions of Main Hand weapon using actor.itemList as actor.weaponData1 is populated with unarmed values when no weapon slotted.
  const spellbladeMulti = skillModList.Max(skillCfg, 'OneHandWeaponDamageAppliesToSpells');
  if (truthy(spellbladeMulti) && actor.itemList['Weapon 1'] && hasWeaponData(actor.itemList['Weapon 1']) && weapon1info.melee && weapon1info.oneHand) {
    const multiplier = spellbladeMulti / 100 * (weapon2info ? 0.6 : 1);
    for (const damageType of dmgTypeList) {
      skillModList.NewMod(damageType + 'Min', 'BASE', m_floor((actor.weaponData1[damageType + 'Min'] ?? 0) * multiplier), 'Spellblade Main Hand', ModFlag.Spell);
      skillModList.NewMod(damageType + 'Max', 'BASE', m_floor((actor.weaponData1[damageType + 'Max'] ?? 0) * multiplier), 'Spellblade Main Hand', ModFlag.Spell);
    }
    if (weapon2info) {
      for (const damageType of dmgTypeList) {
        skillModList.NewMod(damageType + 'Min', 'BASE', m_floor((actor.weaponData2[damageType + 'Min'] ?? 0) * multiplier), 'Spellblade Off Hand', ModFlag.Spell);
        skillModList.NewMod(damageType + 'Max', 'BASE', m_floor((actor.weaponData2[damageType + 'Max'] ?? 0) * multiplier), 'Spellblade Off Hand', ModFlag.Spell);
      }
    }
  }
  // Add bonus mods for Tactician's "Watch How I Do It" (technically this could be done in ModParser, but it would always add 10 mods instead of just the necessary ones)
  if (actor.parent && modDB.Flag(undefined, 'GainMainHandDmgFromParent') && actor.parent.itemList['Weapon 1']) {
    let modSource = '';
    for (const value of modDB.Tabulate('FLAG', undefined, 'GainMainHandDmgFromParent')) {
      modSource = value.mod.source;
    }
    const modValue = actor.parent.modDB.Sum('BASE', { source: modSource }, 'Multiplier:MainHandDamageToAllies');
    for (const damageType of dmgTypeList) {
      if (truthy(actor.parent.weaponData1[damageType + 'Min'])) {
        skillModList.NewMod(damageType + 'Min', 'BASE', 1, modSource, { type: 'PercentStat', stat: damageType + 'MinOnWeapon 1', percent: modValue, actor: 'parent' }, { type: 'SkillType', skillType: SkillType.Attack });
      }
      if (truthy(actor.parent.weaponData1[damageType + 'Max'])) {
        skillModList.NewMod(damageType + 'Max', 'BASE', 1, modSource, { type: 'PercentStat', stat: damageType + 'MaxOnWeapon 1', percent: modValue, actor: 'parent' }, { type: 'SkillType', skillType: SkillType.Attack });
      }
    }
  }
  // Apply Gemling's "Integrated Efficiency" Passive
  if (skillModList.Flag(undefined, 'SkillDamageIncreasedPerRedSupport') ||
    skillModList.Flag(undefined, 'SkillSpeedIncreasedPerGreenSupport') ||
    skillModList.Flag(undefined, 'SkillCritChanceIncreasedPerBlueSupport')) {

    let redSupportCount = 0;
    let greenSupportCount = 0;
    let blueSupportCount = 0;
    for (const support of activeSkill.supportList) {
      if (support.gemData.grantedEffect.color === 1) {
        redSupportCount = redSupportCount + 1;
      } else if (support.gemData.grantedEffect.color === 2) {
        greenSupportCount = greenSupportCount + 1;
      } else if (support.gemData.grantedEffect.color === 3) {
        blueSupportCount = blueSupportCount + 1;
      }
    }

    const lookupModData = (flag: string): { source: any; value: any } => {
      const result = actor.modDB.Tabulate('FLAG', undefined, flag);
      return { source: result[0].mod.source, value: result[0].mod.value };
    };
    // Conditionally check each to avoid future issues if a mod is reused in isolation
    let modData: { source: any; value: any } = { source: undefined, value: undefined };
    if (skillModList.Flag(undefined, 'SkillDamageIncreasedPerRedSupport')) {
      modData = lookupModData('SkillDamageIncreasedPerRedSupport');
      skillModList.NewMod('Damage', 'INC', redSupportCount * modData.value, modData.source, 0n, 0n);
    }
    if (skillModList.Flag(undefined, 'SkillSpeedIncreasedPerGreenSupport')) {
      modData = lookupModData('SkillSpeedIncreasedPerGreenSupport');
      skillModList.NewMod('Speed', 'INC', greenSupportCount * modData.value, modData.source, 0n, 0n);
      skillModList.NewMod('WarcrySpeed', 'INC', greenSupportCount * modData.value, modData.source, 0n, 0n);
      skillModList.NewMod('TotemPlacementSpeed', 'INC', greenSupportCount * modData.value, modData.source, 0n, 0n);
    }
    if (skillModList.Flag(undefined, 'SkillCritChanceIncreasedPerBlueSupport')) {
      modData = lookupModData('SkillCritChanceIncreasedPerBlueSupport');
      skillModList.NewMod('CritChance', 'INC', blueSupportCount * modData.value, modData.source, 0n, 0n);
    }
  }
  if (skillModList.Flag(undefined, 'MinionDamageAppliesToPlayer') || skillModList.Flag(skillCfg, 'MinionDamageAppliesToPlayer')) {
    // Minion Damage conversion from Spiritual Aid and The Scourge
    const multiplier = (skillModList.Max(skillCfg, 'ImprovedMinionDamageAppliesToPlayer') ?? 100) / 100;
    for (const value of skillModList.List(skillCfg, 'MinionModifier')) {
      if (value.mod.name === 'Damage' && value.mod.type === 'INC') {
        const mod = value.mod;
        const modifiers = calcLib.getConvertedModTags(mod, multiplier, true);
        skillModList.NewMod('Damage', 'INC', mod.value * multiplier, mod.source, mod.flags, mod.keywordFlags, ...modifiers);
      }
    }
  }
  if (skillModList.Flag(undefined, 'CompanionDamageAppliesToPlayer')) {
    // Companion Damage conversion from Inspiring Ally
    const tempCfg = { ...skillCfg };
    // The shallow copy shares skillTypes with the skill itself; give the temporary cfg its own table,
    // otherwise the skill stays tagged as CreatesCompanion for every later pass that reuses it
    tempCfg.skillTypes = { ...skillCfg.skillTypes };
    tempCfg.skillTypes[SkillType.CreatesCompanion] = true; // Add companion skill tag to cfg so it doesn't fail
    for (const value of skillModList.Tabulate('LIST', tempCfg, 'MinionModifier')) {
      const mod = value.value && value.value.mod;
      if (modHasSkillType(value.mod, SkillType.CreatesCompanion) && mod && mod.name === 'Damage' && mod.type === 'INC') {
        skillModList.NewMod('Damage', 'INC', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
    }
  }
  if (skillModList.Flag(undefined, 'MinionAttackSpeedAppliesToPlayer')) {
    // Minion Damage conversion from Spiritual Command
    const multiplier = (skillModList.Max(skillCfg, 'ImprovedMinionAttackSpeedAppliesToPlayer') ?? 100) / 100;
    // Minion Attack Speed conversion from Spiritual Command
    for (const value of skillModList.List(skillCfg, 'MinionModifier')) {
      if (value.mod.name === 'Speed' && value.mod.type === 'INC' && (value.mod.flags === 0n || (value.mod.flags & ModFlag.Attack) !== 0n)) {
        const modifiers = calcLib.getConvertedModTags(value.mod, multiplier, true);
        skillModList.NewMod('Speed', 'INC', value.mod.value * multiplier, value.mod.source, ModFlag.Attack, value.mod.keywordFlags, ...modifiers);
      }
    }
  }
  if (skillModList.Flag(undefined, 'SpellDamageAppliesToAttacks')) {
    // Spell Damage conversion from Crown of Eyes, Kinetic Bolt, and the Wandslinger notable
    const multiplier = (skillModList.Max(skillCfg, 'ImprovedSpellDamageAppliesToAttacks') ?? 100) / 100;
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Spell }, 'Damage')) {
      const mod = value.mod;
      if ((mod.flags & ModFlag.Spell) !== 0n) {
        const modifiers = calcLib.getConvertedModTags(mod, multiplier);
        skillModList.NewMod('Damage', 'INC', mod.value * multiplier, mod.source, (mod.flags & ~ModFlag.Spell) | ModFlag.Attack, mod.keywordFlags, ...modifiers);
        if (mod.source === 'Strength') { // Prevent double-dipping from converted strength's damage bonus
          skillModList.ReplaceMod('PhysicalDamage', 'INC', 0, 'Strength', ModFlag.Melee);
          skillModList.ReplaceMod('PhysicalDamage', 'INC', 0, 'Strength', ModFlag.Attack | ModFlag.Projectile);
        }
      }
    }
  }

  // Apply thorns-derived modifiers to hits
  if (skillModList.Flag(undefined, 'ThornsDamageApplyToAttackDamage')) {
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Thorns }, 'Damage')) {
      const mod = value.mod;
      skillModList.NewMod('Damage', 'INC', mod.value, mod.source, (mod.flags & ~ModFlag.Thorns) | ModFlag.Attack, mod.keywordFlags, ...mod.tags);
    }
  }

  if (skillModList.Flag(undefined, 'CastSpeedAppliesToAttacks')) {
    // Get all increases for this; assumption is that multiple sources would not stack, so find the max
    const multiplier = (skillModList.Max(skillCfg, 'ImprovedCastSpeedAppliesToAttacks') ?? 100) / 100;
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Cast }, 'Speed')) {
      const mod = value.mod;
      // Add a new mod for all mods that are cast only
      // Replace this with a single mod for the sum?
      if ((mod.flags & ModFlag.Cast) !== 0n) {
        const modifiers = calcLib.getConvertedModTags(mod, multiplier);
        skillModList.NewMod('Speed', 'INC', mod.value * multiplier, mod.source, (mod.flags & ~ModFlag.Cast) | ModFlag.Attack, mod.keywordFlags, ...modifiers);
      }
    }
  }
  if (skillModList.Flag(undefined, 'CastSpeedAppliesToProjectileSpeed')) {
    // Bow mastery projectile speed to damage with bows conversion
    const multiplier = (skillModList.Max(skillCfg, 'ImprovedCastSpeedAppliesToProjectileSpeed') ?? 100) / 100;
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Cast }, 'Speed')) {
      const mod = value.mod;
      const modifiers = calcLib.getConvertedModTags(mod, multiplier);
      skillModList.NewMod('ProjectileSpeed', mod.type, mod.value * multiplier, mod.source, mod.flags & ~ModFlag.Cast, mod.keywordFlags, ...modifiers);
    }
  }
  if (skillModList.Flag(undefined, 'ProjectileSpeedAppliesToBowDamage')) {
    // Bow mastery projectile speed to damage with bows conversion
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Bow }, 'ProjectileSpeed')) {
      const mod = value.mod;
      skillModList.NewMod('Damage', mod.type, mod.value, mod.source, ModFlag.Bow | ModFlag.Hit, mod.keywordFlags, ...mod.tags);
    }
  }
  if (skillModList.Flag(undefined, 'WarcryDamageAppliesToSkill')) {
    // Fortifying Cry mod
    for (const value of skillModList.Tabulate('INC', { keywordFlags: KeywordFlag.Warcry }, 'Damage')) {
      const mod = value.mod;
      if ((mod.keywordFlags & KeywordFlag.Warcry) !== 0n) {
        skillModList.NewMod('Damage', mod.type, mod.value, mod.source, mod.flags, mod.keywordFlags & ~KeywordFlag.Warcry, ...mod.tags);
      }
    }
    for (const value of skillModList.Tabulate('MORE', { keywordFlags: KeywordFlag.Warcry }, 'Damage')) {
      const mod = value.mod;
      if ((mod.keywordFlags & KeywordFlag.Warcry) !== 0n) {
        skillModList.NewMod('Damage', mod.type, mod.value, mod.source, mod.flags, mod.keywordFlags & ~KeywordFlag.Warcry, ...mod.tags);
      }
    }
  }
  if (skillModList.Flag(undefined, 'PinBuildupInsteadOfHeavyStunBuildup')) {
    // Fortifying Cry mod
    for (const value of skillModList.Tabulate('INC', {}, 'EnemyHeavyStunBuildup')) {
      const mod = value.mod;
      skillModList.NewMod('EnemyPinBuildup', mod.type, mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
    }
    for (const value of skillModList.Tabulate('MORE', {}, 'EnemyHeavyStunBuildup')) {
      const mod = value.mod;
      skillModList.NewMod('EnemyPinBuildup', mod.type, mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
    }
  }
  if (skillModList.Flag(undefined, 'FreezeBuildupInsteadOfStunBuildup')) {
    // Kaltenhalt
    for (const value of skillModList.Tabulate('INC', {}, 'EnemyHeavyStunBuildup')) {
      const mod = value.mod;
      skillModList.NewMod('EnemyFreezeBuildup', mod.type, mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
    }
    for (const value of skillModList.Tabulate('MORE', {}, 'EnemyHeavyStunBuildup')) {
      const mod = value.mod;
      skillModList.NewMod('EnemyFreezeBuildup', mod.type, mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
    }
  }
  if (skillModList.Flag(undefined, 'ProjectileSpeedAppliesToProjectileDamage')) {
    // Projectile speed to projectile damage conversion
    for (const value of skillModList.Tabulate('INC', {}, 'ProjectileSpeed')) {
      const mod = value.mod;
      skillModList.NewMod('Damage', mod.type, mod.value, mod.source, ModFlag.Projectile, mod.keywordFlags, ...mod.tags);
    }
  }
  if (skillModList.Flag(undefined, 'ClawDamageAppliesToUnarmed')) {
    // Claw Damage conversion from Rigwald's Curse
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Claw | ModFlag.Hit, keywordFlags: KeywordFlag.Hit }, 'Damage')) {
      const mod = value.mod;
      if ((mod.flags & ModFlag.Claw) !== 0n) {
        skillModList.NewMod('Damage', mod.type, mod.value, mod.source, (mod.flags & ~ModFlag.Claw) | ModFlag.Unarmed | ModFlag.Melee, mod.keywordFlags, ...mod.tags);
      }
    }
  }
  if (skillModList.Flag(undefined, 'ClawAttackSpeedAppliesToUnarmed')) {
    // Claw Attack Speed conversion from Rigwald's Curse
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Claw | ModFlag.Attack | ModFlag.Hit }, 'Speed')) {
      const mod = value.mod;
      if ((mod.flags & ModFlag.Claw) !== 0n && (mod.flags & ModFlag.Attack) !== 0n) {
        skillModList.NewMod('Speed', mod.type, mod.value, mod.source, (mod.flags & ~ModFlag.Claw) | ModFlag.Unarmed, mod.keywordFlags, ...mod.tags);
      }
    }
  }
  if (skillModList.Flag(undefined, 'ClawCritChanceAppliesToUnarmed')) {
    // Claw Crit Chance conversion from Rigwald's Curse
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Claw | ModFlag.Hit }, 'CritChance')) {
      const mod = value.mod;
      if ((mod.flags & ModFlag.Claw) !== 0n) {
        skillModList.NewMod('CritChance', mod.type, mod.value, mod.source, (mod.flags & ~ModFlag.Claw) | ModFlag.Unarmed, mod.keywordFlags, ...mod.tags);
      }
    }
  }
  if (skillModList.Flag(undefined, 'ClawCritChanceAppliesToMinions')) {
    // Claw Crit Chance conversion from Law of the Wilds
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Claw | ModFlag.Hit }, 'CritChance')) {
      const mod = value.mod;
      if ((mod.flags & ModFlag.Claw) !== 0n) {
        env.minion.modDB.NewMod('CritChance', mod.type, mod.value, mod.source, 0n, 0n);
      }
    }
  }
  if (skillModList.Flag(undefined, 'ClawCritMultiplierAppliesToMinions')) {
    // Claw Crit Multi conversion from Law of the Wilds
    for (const value of skillModList.Tabulate('BASE', { flags: ModFlag.Claw | ModFlag.Hit }, 'CritMultiplier')) {
      const mod = value.mod;
      if ((mod.flags & ModFlag.Claw) !== 0n) {
        env.minion.modDB.NewMod('CritMultiplier', mod.type, mod.value, mod.source, 0n, 0n);
      }
    }
  }
  if (skillModList.Flag(undefined, 'CritChanceIncreasedByUncappedLightningRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'CritChanceIncreasedByUncappedLightningRes')) {
      const mod = value.mod;
      skillModList.NewMod('CritChance', 'INC', output.LightningResistTotal, mod.source, 0n, 0n);
      break;
    }
  }
  if (skillModList.Flag(undefined, 'CritChanceIncreasedByLightningRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'CritChanceIncreasedByLightningRes')) {
      const mod = value.mod;
      skillModList.NewMod('CritChance', 'INC', output.LightningResist, mod.source, 0n, 0n);
      break;
    }
  }
  if (skillModList.Flag(undefined, 'CritChanceIncreasedByOvercappedLightningRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'CritChanceIncreasedByOvercappedLightningRes')) {
      const mod = value.mod;
      skillModList.NewMod('CritChance', 'INC', output.LightningResistOverCap, mod.source, 0n, 0n);
      break;
    }
  }
  if (skillModList.Flag(undefined, 'CritChanceIncreasedBySpellSuppressChance')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'CritChanceIncreasedBySpellSuppressChance')) {
      const mod = value.mod;
      skillModList.NewMod('CritChance', 'INC', output.SpellSuppressionChance, mod.source, 0n, 0n);
      break;
    }
  }
  if (skillModList.Flag(undefined, 'LightRadiusAppliesToAccuracy')) {
    // Light Radius conversion from Corona Solaris
    for (const value of skillModList.Tabulate('INC', {}, 'LightRadius')) {
      const mod = value.mod;
      skillModList.NewMod('Accuracy', 'INC', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
    }
  }
  const lightRadiusToArea = skillModList.Sum('BASE', skillCfg, 'LightRadiusAppliesToAreaOfEffect');
  const lightRadiusToIgnite = skillModList.Flag(skillCfg, 'LightRadiusAppliesToIgniteMagnitude');
  if (lightRadiusToArea !== 0 || lightRadiusToIgnite) {
    for (const value of skillModList.Tabulate('INC', skillCfg, 'LightRadius')) {
      const mod = value.mod;
      if (lightRadiusToArea !== 0) {
        skillModList.NewMod('AreaOfEffect', 'INC', m_floor(mod.value * lightRadiusToArea / 100), mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
      if (lightRadiusToIgnite) {
        skillModList.NewMod('AilmentMagnitude', 'INC', mod.value, mod.source, mod.flags, mod.keywordFlags | KeywordFlag.Ignite, ...mod.tags);
      }
    }
  }
  if (skillModList.Flag(undefined, 'LightRadiusAppliesToDamage')) {
    // Light Radius conversion from Wreath of Phrecia
    for (const value of skillModList.Tabulate('INC', {}, 'LightRadius')) {
      const mod = value.mod;
      skillModList.NewMod('Damage', 'INC', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
    }
  }
  if (skillModList.Flag(undefined, 'CastSpeedAppliesToTrapThrowingSpeed')) {
    // Cast Speed conversion from Slavedriver's Hand
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Cast }, 'Speed')) {
      const mod = value.mod;
      if (mod.flags === 0n || (mod.flags & ModFlag.Cast) !== 0n) {
        skillModList.NewMod('TrapThrowingSpeed', 'INC', mod.value, mod.source, mod.flags & ~ModFlag.Cast & ~ModFlag.Attack, mod.keywordFlags, ...mod.tags);
      }
    }
  }
  if (truthy(skillData.arrowSpeedAppliesToAreaOfEffect)) {
    // Arrow Speed conversion for Galvanic Arrow
    for (const value of skillModList.Tabulate('INC', { flags: ModFlag.Bow }, 'ProjectileSpeed')) {
      const mod = value.mod;
      skillModList.NewMod('AreaOfEffect', 'INC', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
    }
  }
  if (activeSkill.skillTypes[SkillType.Barrageable] && skillModList.Flag(undefined, 'SequentialProjectiles') && !skillModList.Flag(undefined, 'OneShotProj') && !skillModList.Flag(undefined, 'NoAdditionalProjectiles') && !skillModList.Flag(undefined, 'TriggeredBySnipe')) {
    const barrageRepeats = skillModList.Sum('BASE', skillCfg, 'BarrageRepeats');
    if (barrageRepeats > 0) {
      // The original attack is already included at full damage.
      const repeatDamage = calcLib.mod(skillModList, skillCfg, 'BarrageRepeatDamage');
      skillModList.NewMod('DPS', 'MORE', barrageRepeats * repeatDamage * 100, 'Barrage Repeats');
    } else {
      const additionalProjectiles = (skillModList.Sum('BASE', skillCfg, 'ProjectileCount') + 2 * skillModList.Sum('BASE', skillCfg, 'TwoAdditionalProjectilesChance') / 100 + skillModList.Sum('BASE', skillCfg, 'SurpassingProjectileChance') / 100 - 1) * skillModList.More(skillCfg, 'ProjectileCount');
      if (additionalProjectiles > 0) {
        let barrageAttackTimePenalty = skillModList.Sum('BASE', skillCfg, 'BarrageAttackTimePenalty');
        if (barrageAttackTimePenalty === 0) { barrageAttackTimePenalty = 100; } // If not otherwise specified on the skill, each additional projectile adds 100% of attack time
        skillModList.ReplaceMod('SkillAttackTime', 'MORE', barrageAttackTimePenalty * additionalProjectiles, activeSkill.activeEffect.grantedEffect.name + s_format(': %d%% attack time per add. projectile', barrageAttackTimePenalty));
        skillModList.NewMod('DPS', 'MORE', skillModList.Sum('BASE', skillCfg, 'ProjectileCount') + 2 * skillModList.Sum('BASE', skillCfg, 'TwoAdditionalProjectilesChance') / 100 + skillModList.Sum('BASE', skillCfg, 'SurpassingProjectileChance') / 100, 'Barrage Repeats');
      }
    }
  }
  function repeatSkillTypesCheck(activeSkillTypes: any): boolean {
    const excludeSkillTypes = [SkillType.Instant, SkillType.Channel, SkillType.Triggered, SkillType.Retaliation, SkillType.NonRepeatable];
    for (const type of excludeSkillTypes) {
      if (activeSkillTypes[type]) {
        return false;
      }
    }
    return !skillModList.Flag(undefined, 'CannotRepeat') && !!(activeSkillTypes[SkillType.Attack] || activeSkillTypes[SkillType.Spell]);
  }
  output.Repeats = 1 + (repeatSkillTypesCheck(activeSkill.skillTypes) ? skillModList.Sum('BASE', skillCfg, 'RepeatCount') : 0);
  if (output.Repeats > 1) {
    output.RepeatCount = output.Repeats;
    // handle all the multipliers from Repeats
    if (env.configInput.repeatMode !== 'NONE') {
      for (const value of skillModList.Tabulate('INC', skillCfg, 'RepeatAreaOfEffect')) {
        const mod = value.mod;
        let modValue = mod.value;
        if (env.configInput.repeatMode === 'AVERAGE') {
          modValue = modValue * (output.Repeats - 1) / output.Repeats;
        }
        skillModList.NewMod('AreaOfEffect', 'INC', modValue, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
      for (const value of skillModList.Tabulate('INC', skillCfg, 'RepeatFinalAreaOfEffect')) {
        const mod = value.mod;
        let modValue = mod.value;
        if (env.configInput.repeatMode === 'AVERAGE') {
          modValue = modValue / output.Repeats;
        }
        skillModList.NewMod('AreaOfEffect', 'INC', modValue, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
      for (const value of skillModList.Tabulate('INC', skillCfg, 'RepeatPerRepeatAreaOfEffect')) {
        const mod = value.mod;
        let modValue = mod.value * (output.Repeats - 1);
        if (env.configInput.repeatMode === 'AVERAGE') {
          modValue = modValue / 2;
        }
        skillModList.NewMod('AreaOfEffect', 'INC', modValue, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
      for (const value of skillModList.Tabulate('BASE', skillCfg, 'RepeatFinalDoubleDamageChance')) {
        const mod = value.mod;
        let modValue = mod.value;
        if (env.configInput.repeatMode === 'AVERAGE') {
          modValue = modValue / output.Repeats;
        }
        skillModList.NewMod('DoubleDamageChance', 'BASE', modValue, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
      let DamageFinalMoreValueTotal = 1;
      let DamageMoreValueTotal = 0;
      for (const value of skillModList.Tabulate('MORE', skillCfg, 'RepeatFinalDamage')) {
        const mod = value.mod;
        let modValue = mod.value;
        DamageFinalMoreValueTotal = DamageFinalMoreValueTotal * (1 + modValue / 100);
        DamageMoreValueTotal = DamageMoreValueTotal + modValue;
        if (env.configInput.repeatMode === 'AVERAGE' && !skillModList.Flag(undefined, 'OnlyFinalRepeat')) {
          modValue = modValue / output.Repeats;
        }
        skillModList.NewMod('Damage', 'MORE', modValue, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
      for (const value of skillModList.Tabulate('MORE', skillCfg, 'RepeatPerRepeatDamage')) {
        const mod = value.mod;
        let modValue = mod.value * (output.Repeats - 1);
        if (env.configInput.repeatMode === 'AVERAGE') {
          if (DamageFinalMoreValueTotal !== 1) {
            // sum from 0 to num Repeats the damage each one does, multiplied by the other repeat multipliers,
            // divide the total by the average other repeat multipliers and divide by number of repeats
            // eg greater echo with 20Q div echo is (100 + 130 + 160 + 190*1.6)/1.15/4 - 100 = 50.87% more damage
            modValue = ((100 + mod.value * (output.Repeats - 2) / 2) * (output.Repeats - 1) + (100 + mod.value * (output.Repeats - 1)) * DamageFinalMoreValueTotal) / (output.Repeats + DamageMoreValueTotal / 100) - 100;
          } else {
            modValue = modValue / 2;
          }
        }
        skillModList.NewMod('Damage', 'MORE', modValue, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }

      let lastMod: any = undefined;
      DamageFinalMoreValueTotal = DamageMoreValueTotal;
      for (const repeatCount of [[2, 'One'], [3, 'Two'], [4, 'Three']] as [number, string][]) {
        if (repeatCount[0] > output.Repeats) {
          break;
        } else if (env.configInput.repeatMode === 'AVERAGE') {
          for (const value of skillModList.Tabulate('MORE', skillCfg, 'Repeat' + repeatCount[1] + 'Damage')) {
            DamageMoreValueTotal = DamageMoreValueTotal + value.mod.value;
            lastMod = value.mod;
          }
        } else if (repeatCount[0] === output.Repeats) {
          for (const value of skillModList.Tabulate('MORE', skillCfg, 'Repeat' + repeatCount[1] + 'Damage')) {
            skillModList.NewMod('Damage', 'MORE', value.mod.value, value.mod.source, value.mod.flags, value.mod.keywordFlags, ...value.mod.tags);
          }
        }
      }
      if (env.configInput.repeatMode === 'AVERAGE') {
        if (lastMod) {
          skillModList.NewMod('Damage', 'MORE', (DamageMoreValueTotal / output.Repeats + 100) / (1 + DamageFinalMoreValueTotal / output.Repeats / 100) - 100, lastMod.source, lastMod.flags, lastMod.keywordFlags, ...lastMod.tags);
        }
      }
      if (skillModList.Flag(undefined, 'FinalRepeatSumsDamage')) {
        for (const value of skillModList.Tabulate('FLAG', skillCfg, 'FinalRepeatSumsDamage')) {
          skillModList.NewMod('Damage', 'MORE', (100 * output.Repeats + DamageFinalMoreValueTotal) / (1 + DamageFinalMoreValueTotal / 100) - 100, value.mod.source, value.mod.flags, value.mod.keywordFlags, ...value.mod.tags);
        }
      }
      if (skillFlags.trap || skillFlags.mine) {
        skillModList.NewMod('DPS', 'MORE', (output.Repeats - 1) * 100, 'Repeat Count');
      }
    }
  }
  if (truthy(skillData.gainPercentBaseWandDamageToSpells)) {
    const mult = skillData.gainPercentBaseWandDamageToSpells / 100;
    if (actor.weaponData1.type === 'Wand' && actor.weaponData2.type === 'Wand') {
      for (const damageType of dmgTypeList) {
        skillModList.NewMod(damageType + 'Min', 'BASE', m_floor(((actor.weaponData1[damageType + 'Min'] ?? 0) + (actor.weaponData2[damageType + 'Min'] ?? 0)) / 2 * mult), 'Spellslinger', ModFlag.Spell);
        skillModList.NewMod(damageType + 'Max', 'BASE', m_floor(((actor.weaponData1[damageType + 'Max'] ?? 0) + (actor.weaponData2[damageType + 'Max'] ?? 0)) / 2 * mult), 'Spellslinger', ModFlag.Spell);
      }
    } else if (actor.weaponData1.type === 'Wand') {
      for (const damageType of dmgTypeList) {
        skillModList.NewMod(damageType + 'Min', 'BASE', m_floor((actor.weaponData1[damageType + 'Min'] ?? 0) * mult), 'Spellslinger', ModFlag.Spell);
        skillModList.NewMod(damageType + 'Max', 'BASE', m_floor((actor.weaponData1[damageType + 'Max'] ?? 0) * mult), 'Spellslinger', ModFlag.Spell);
      }
    } else if (actor.weaponData2.type === 'Wand') {
      for (const damageType of dmgTypeList) {
        skillModList.NewMod(damageType + 'Min', 'BASE', m_floor((actor.weaponData2[damageType + 'Min'] ?? 0) * mult), 'Spellslinger', ModFlag.Spell);
        skillModList.NewMod(damageType + 'Max', 'BASE', m_floor((actor.weaponData2[damageType + 'Max'] ?? 0) * mult), 'Spellslinger', ModFlag.Spell);
      }
    }
  }
  if (truthy(skillData.gainPercentBaseDaggerDamageToSpells)) {
    const mult = skillData.gainPercentBaseDaggerDamageToSpells / 100;
    if (actor.weaponData1.type === 'Dagger' && actor.weaponData2.type === 'Dagger') {
      for (const damageType of dmgTypeList) {
        skillModList.NewMod(damageType + 'Min', 'BASE', m_floor(((actor.weaponData1[damageType + 'Min'] ?? 0) + (actor.weaponData2[damageType + 'Min'] ?? 0)) / 2 * mult), 'Blade Blast of Dagger Detonation', ModFlag.Spell);
        skillModList.NewMod(damageType + 'Max', 'BASE', m_floor(((actor.weaponData1[damageType + 'Max'] ?? 0) + (actor.weaponData2[damageType + 'Max'] ?? 0)) / 2 * mult), 'Blade Blast of Dagger Detonation', ModFlag.Spell);
      }
    } else if (actor.weaponData1.type === 'Dagger') {
      for (const damageType of dmgTypeList) {
        skillModList.NewMod(damageType + 'Min', 'BASE', m_floor((actor.weaponData1[damageType + 'Min'] ?? 0) * mult), 'Blade Blast of Dagger Detonation', ModFlag.Spell);
        skillModList.NewMod(damageType + 'Max', 'BASE', m_floor((actor.weaponData1[damageType + 'Max'] ?? 0) * mult), 'Blade Blast of Dagger Detonation', ModFlag.Spell);
      }
    } else if (actor.weaponData2.type === 'Dagger') {
      for (const damageType of dmgTypeList) {
        skillModList.NewMod(damageType + 'Min', 'BASE', m_floor((actor.weaponData2[damageType + 'Min'] ?? 0) * mult), 'Blade Blast of Dagger Detonation', ModFlag.Spell);
        skillModList.NewMod(damageType + 'Max', 'BASE', m_floor((actor.weaponData2[damageType + 'Max'] ?? 0) * mult), 'Blade Blast of Dagger Detonation', ModFlag.Spell);
      }
    }
  }
  // Crossbow calculations
  // Calculate ammo stats for bolt skills
  if (activeSkill.skillTypes[SkillType.CrossbowSkill] && !(activeSkill.skillTypes[SkillType.Grenade] || activeSkill.skillTypes[SkillType.CrossbowAmmoSkill])) {
    const ammoStats = calcCrossbowAmmoStats(actor, activeSkill);
    if (truthy(ammoStats.cost) && ammoStats.cost !== activeSkill.activeEffect.grantedEffectLevel.cost) {
      activeSkill.activeEffect.grantedEffectLevel.cost = ammoStats.cost; // inherit base mana cost
    }
    skillData.boltCount = ammoStats.boltCount;
    skillData.reloadTime = ammoStats.reloadTime;
  }

  if (activeSkill.skillTypes[SkillType.Grenade]) {
    const detonateTwice = m_min(skillModList.Sum('BASE', skillCfg, 'GrenadeActivateTwice'), 100);
    modDB.NewMod('DPS', 'MORE', detonateTwice, 'Grenade Activate Twice');
  }

  // Dual wield DPS multiplier
  if (skillFlags.bothWeaponAttack && truthy(skillData.doubleHitsWhenDualWielding)) {
    skillModList.NewMod('DPS', 'MORE', 100, 'Hits with both weapons');
  }

  if (skillModList.Flag(undefined, 'HasSeals') && !skillModList.Flag(undefined, 'NoRepeatBonuses')) {
    // Applies seal bonuses based on seal count
    const totalCastSpeed = 1 / activeSkill.activeEffect.grantedEffect.castTime * calcLib.mod(skillModList, skillCfg, 'Speed');
    output.SealCooldown = activeSkill.activeEffect.grantedEffect.castTime * skillModList.Sum('BASE', skillCfg, 'SealGainFrequency') / calcLib.mod(skillModList, skillCfg, 'SealGainFrequency') / 100;
    output.SealMax = skillModList.Sum('BASE', skillCfg, 'SealCount');
    output.TimeMaxSeals = output.SealCooldown * output.SealMax;

    if (skillModList.Flag(undefined, 'DamageSeal')) {
      output.AverageBurstHits = output.SealMax;
    }
    if (skillModList.Flag(undefined, 'DamageSeal') && !truthy(skillData.hitTimeOverride)) {
      const skillName = getSkillNameFromFlag(skillModList, 'DamageSeal') ?? 'Support';
      if (skillModList.Flag(undefined, 'UseMaxUnleash')) {
        for (const value of skillModList.Tabulate('INC', {}, 'MaxSealCrit')) {
          const mod = value.mod;
          skillModList.NewMod('CritChance', 'INC', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
        }
        env.player.mainSkill.skillModList.NewMod('DPS', 'MORE', (output.SealMax * calcLib.mod(skillModList, skillCfg, 'SealRepeatPenalty')) * 100, skillName);
        env.player.mainSkill.skillData.hitTimeOverride = m_max(output.TimeMaxSeals, totalCastSpeed * 1.1);
      } else {
        env.player.mainSkill.skillModList.NewMod('DPS', 'MORE', round(1 / output.SealCooldown / (totalCastSpeed * 1.1) * calcLib.mod(skillModList, skillCfg, 'SealRepeatPenalty') * 100, 2), skillName);
      }
    }
    if (skillModList.Flag(undefined, 'AreaSeal')) {
      const skillName = getSkillNameFromFlag(skillModList, 'AreaSeal') ?? 'Support';
      const sealArea = (calcLib.mod(skillModList, skillCfg, 'SealRepeatPenalty') - 1) * 100;
      if (skillModList.Flag(undefined, 'UseMaxUnleash')) {
        env.player.mainSkill.skillModList.NewMod('AreaOfEffect', 'INC', output.SealMax * sealArea, skillName);
        env.player.mainSkill.skillData.hitTimeOverride = m_max(output.TimeMaxSeals, totalCastSpeed * 1.1);
      } else {
        env.player.mainSkill.skillModList.NewMod('AreaOfEffect', 'INC', round(1 / output.SealCooldown / totalCastSpeed * sealArea, 2), skillName);
      }
    }

    if (breakdown) {
      breakdown.SealGainTime = [];
      breakdown.multiChain(breakdown.SealGainTime, chain({
        label: 'Gain frequency:',
        base: ['%.2fs ^8(base cast time)', activeSkill.activeEffect.grantedEffect.castTime],
        total: s_format('= %.2fs ^8per Seal', output.SealCooldown),
      },
        ['%.2f ^8(increased/reduced gain frequency)', 1 + skillModList.Sum('INC', skillCfg, 'SealGainFrequency') / 100],
        ['%d%% ^8(of cast time)', skillModList.Sum('BASE', skillCfg, 'SealGainFrequency')],
        ['%.2f ^8(increased/reduced cast speed)', 1 / calcLib.mod(skillModList, skillCfg, 'Speed')],
      ));
    }
  }
  if (skillModList.Sum('BASE', skillCfg, 'PhysicalDamageGainAsRandom', 'PhysicalDamageConvertToRandom', 'PhysicalDamageGainAsColdOrLightning', 'DamageGainAsRandom') > 0) {
    skillFlags.randomPhys = true;
    const physMode = env.configInput.physMode ?? 'AVERAGE';
    for (const value of skillModList.Tabulate('BASE', skillCfg, 'DamageGainAsRandom')) {
      const mod = value.mod;
      const effVal = mod.value / 3;
      if (physMode === 'AVERAGE') {
        skillModList.NewMod('DamageGainAsFire', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
        skillModList.NewMod('DamageGainAsCold', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
        skillModList.NewMod('DamageGainAsLightning', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'FIRE') {
        skillModList.NewMod('DamageGainAsFire', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'COLD') {
        skillModList.NewMod('DamageGainAsCold', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'LIGHTNING') {
        skillModList.NewMod('DamageGainAsLightning', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
    }
    for (const value of skillModList.Tabulate('BASE', skillCfg, 'PhysicalDamageGainAsRandom')) {
      const mod = value.mod;
      const effVal = mod.value / 3;
      if (physMode === 'AVERAGE') {
        skillModList.NewMod('PhysicalDamageGainAsFire', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
        skillModList.NewMod('PhysicalDamageGainAsCold', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
        skillModList.NewMod('PhysicalDamageGainAsLightning', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'FIRE') {
        skillModList.NewMod('PhysicalDamageGainAsFire', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'COLD') {
        skillModList.NewMod('PhysicalDamageGainAsCold', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'LIGHTNING') {
        skillModList.NewMod('PhysicalDamageGainAsLightning', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
    }
    for (const value of skillModList.Tabulate('BASE', skillCfg, 'PhysicalDamageConvertToRandom')) {
      const mod = value.mod;
      const effVal = mod.value / 3;
      if (physMode === 'AVERAGE') {
        skillModList.NewMod('PhysicalDamageConvertToFire', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
        skillModList.NewMod('PhysicalDamageConvertToCold', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
        skillModList.NewMod('PhysicalDamageConvertToLightning', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'FIRE') {
        skillModList.NewMod('PhysicalDamageConvertToFire', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'COLD') {
        skillModList.NewMod('PhysicalDamageConvertToCold', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'LIGHTNING') {
        skillModList.NewMod('PhysicalDamageConvertToLightning', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
    }
    for (const value of skillModList.Tabulate('BASE', skillCfg, 'PhysicalDamageGainAsColdOrLightning')) {
      const mod = value.mod;
      const effVal = mod.value / 2;
      if (physMode === 'AVERAGE' || physMode === 'FIRE') {
        skillModList.NewMod('PhysicalDamageGainAsCold', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
        skillModList.NewMod('PhysicalDamageGainAsLightning', 'BASE', effVal, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'COLD') {
        skillModList.NewMod('PhysicalDamageGainAsCold', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      } else if (physMode === 'LIGHTNING') {
        skillModList.NewMod('PhysicalDamageGainAsLightning', 'BASE', mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
      }
    }
  }
  // momentum stacks
  if (skillModList.Flag(undefined, 'SupportedByMomentum')) {
    const maxMomentumStacks = skillModList.Sum('BASE', skillCfg, 'MomentumStacksMax');
    const extraMomentumStacks = skillModList.Sum('BASE', skillCfg, 'MomentumStacksExtra');
    if (maxMomentumStacks > 0) {
      if (!modDB.HasMod('BASE', undefined, 'Multiplier:MomentumStacks')) {
        modDB.NewMod('Multiplier:MomentumStacks', 'BASE', m_min((maxMomentumStacks + extraMomentumStacks) / 2, maxMomentumStacks), 'Config', { type: 'Condition', var: 'Combat' });
      } else if (modDB.Sum('BASE', undefined, 'Multiplier:MomentumStacks') > maxMomentumStacks) {
        modDB.ReplaceMod('Multiplier:MomentumStacks', 'BASE', maxMomentumStacks, 'Config', { type: 'Condition', var: 'Combat' });
      }
    } else if (modDB.HasMod('BASE', undefined, 'Multiplier:MomentumStacks')) {
      modDB.ReplaceMod('Multiplier:MomentumStacks', 'BASE', 0, 'Config');
    }
  }

  const isAttack = skillFlags.attack;

  runSkillFunc('preSkillTypeFunc');

  // Calculate skill type stats
  if (skillFlags.minion) {
    if (activeSkill.minion && truthy(activeSkill.minion.minionData.limit)) {
      output.ActiveMinionLimit = m_floor(env.modDB.Override(undefined, activeSkill.minion.minionData.limit) ?? (calcLib.val(skillModList, activeSkill.minion.minionData.limit, skillCfg) + calcLib.val(skillModList, 'ActiveMinionLimit', skillCfg)));
    }
    output.SummonedMinionsPerCast = m_floor(calcLib.val(skillModList, 'MinionPerCastCount', skillCfg));
    if (output.SummonedMinionsPerCast === 0) {
      output.SummonedMinionsPerCast = 1;
    }
  }
  if (skillFlags.chaining) {
    if (skillModList.Flag(skillCfg, 'CannotChain') || skillModList.Flag(skillCfg, 'NoAdditionalChains')) {
      output.ChainMaxString = 'Cannot chain';
    } else {
      output.ChainMax = (skillModList.Sum('BASE', skillCfg, 'ChainCountMax', ...(!skillFlags.projectile ? ['BeamChainCountMax'] : [])) + skillModList.Sum('BASE', skillCfg, 'ChainChance') / 100) * skillModList.More(skillCfg, 'ChainCountMax', ...(!skillFlags.projectile ? ['BeamChainCountMax'] : []));
      output.TerrainChain = m_min(skillModList.Sum('BASE', skillCfg, 'TerrainChainChance'), 100);
      if (skillModList.Flag(skillCfg, 'AdditionalProjectilesAddChainsInstead')) {
        output.ChainMax = output.ChainMax + (skillModList.Sum('BASE', skillCfg, 'ProjectileCount') + 2 * skillModList.Sum('BASE', skillCfg, 'TwoAdditionalProjectilesChance') / 100 + skillModList.Sum('BASE', skillCfg, 'SurpassingProjectileChance') / 100 - 1) * skillModList.More(skillCfg, 'ProjectileCount');
      }
      output.ChainMaxString = output.ChainMax;
      output.Chain = m_min(output.ChainMax, skillModList.Sum('BASE', skillCfg, 'ChainCount'));
      output.ChainRemaining = m_max(0, output.ChainMax - output.Chain);
    }
  }
  if (skillFlags.projectile) {
    if (skillModList.Flag(undefined, 'PointBlank')) {
      skillModList.NewMod('Damage', 'MORE', 30, 'Point Blank', ModFlag.Attack | ModFlag.Projectile, { type: 'DistanceRamp', ramp: [[10, 1], [35, 0], [120, -1]] });
    }
    if (skillModList.Flag(undefined, 'FarShot')) {
      skillModList.NewMod('Damage', 'MORE', 100, 'Far Shot', ModFlag.Attack | ModFlag.Projectile, { type: 'DistanceRamp', ramp: [[10, -0.2], [25, 0], [70, 0.6]] });
    }
    if (skillModList.Flag(skillCfg, 'NoAdditionalProjectiles')) {
      // The base stat is stored relative to the default projectile.
      output.ProjectileCount = 1 + (truthy(skillData.fixedProjectileCount) ? skillData.extraBaseProjectiles ?? 0 : 0);
    } else {
      const projBase = skillModList.Sum('BASE', skillCfg, 'ProjectileCount') + 2 * skillModList.Sum('BASE', skillCfg, 'TwoAdditionalProjectilesChance') / 100 + skillModList.Sum('BASE', skillCfg, 'SurpassingProjectileChance') / 100;
      const projMore = skillModList.More(skillCfg, 'ProjectileCount');
      output.ProjectileCount = projBase * projMore;
    }
    if (skillModList.Flag(skillCfg, 'AdditionalProjectilesAddBouncesInstead')) {
      const projBase = skillModList.Sum('BASE', skillCfg, 'ProjectileCount') + 2 * skillModList.Sum('BASE', skillCfg, 'TwoAdditionalProjectilesChance') / 100 + skillModList.Sum('BASE', skillCfg, 'SurpassingProjectileChance') / 100 + skillModList.Sum('BASE', skillCfg, 'BounceCount') - 1;
      const projMore = skillModList.More(skillCfg, 'ProjectileCount');
      output.BounceCount = projBase * projMore;
    }
    if (skillModList.Flag(skillCfg, 'CannotSplit') || activeSkill.skillTypes[SkillType.ProjectileNumber]) {
      if (breakdown) {
        const SplitCount = skillModList.Sum('BASE', skillCfg, 'SplitCount') + enemyDB.Sum('BASE', skillCfg, 'SelfSplitCount');
        if (SplitCount > 0) {
          output.SplitCountString = 'Cannot split';
        }
      }
    } else {
      output.SplitCount = skillModList.Sum('BASE', skillCfg, 'SplitCount') + enemyDB.Sum('BASE', skillCfg, 'SelfSplitCount');
      if (skillModList.Flag(skillCfg, 'AdditionalProjectilesAddSplitsInstead')) {
        output.SplitCount = output.SplitCount + (skillModList.Sum('BASE', skillCfg, 'ProjectileCount') + 2 * skillModList.Sum('BASE', skillCfg, 'TwoAdditionalProjectilesChance') / 100 + skillModList.Sum('BASE', skillCfg, 'SurpassingProjectileChance') / 100 - 1) * skillModList.More(skillCfg, 'ProjectileCount');
      }
      if (skillModList.Flag(skillCfg, 'AdditionalChainsAddSplitsInstead')) {
        output.SplitCount = output.SplitCount + skillModList.Sum('BASE', skillCfg, 'ChainCountMax');
      }
      output.SplitCountString = output.SplitCount;
    }
    if (skillModList.Flag(skillCfg, 'CannotFork')) {
      output.ForkCountString = 'Cannot fork';
    } else if (skillModList.Flag(skillCfg, 'ForkOnce')) {
      skillFlags.forking = true;
      if (skillModList.Flag(skillCfg, 'ForkTwice')) {
        output.ForkCountMax = m_min(skillModList.Sum('BASE', skillCfg, 'ForkCountMax'), 2);
      } else {
        output.ForkCountMax = m_min(skillModList.Sum('BASE', skillCfg, 'ForkCountMax'), 1);
      }
      output.ForkedCount = m_min(output.ForkCountMax, skillModList.Sum('BASE', skillCfg, 'ForkedCount'));
      output.ForkCountString = output.ForkCountMax;
      output.ForkRemaining = m_max(0, output.ForkCountMax - output.ForkedCount);
    } else {
      output.ForkCountString = '0';
    }
    if (skillModList.Flag(skillCfg, 'CannotPierce')) {
      output.PierceCount = 0;
      output.PierceCountString = 'Cannot pierce';
    } else {
      if (skillModList.Flag(skillCfg, 'PierceAllTargets') || enemyDB.Flag(undefined, 'AlwaysPierceSelf')) {
        output.PierceCount = 100;
        output.PierceCountString = 'All targets';
      } else {
        output.PierceCount = skillModList.Sum('BASE', skillCfg, 'PierceCount') + skillModList.Sum('BASE', skillCfg, 'PierceChance') / 100;
        output.PierceCountString = output.PierceCount;
      }
      if (output.PierceCount > 0) {
        skillFlags.piercing = true;
      }
      output.PiercedCount = m_min(output.PierceCount, skillModList.Sum('BASE', skillCfg, 'PiercedCount'));
    }
    output.ProjectileSpeedMod = calcLib.mod(skillModList, skillCfg, 'ProjectileSpeed');
    if (breakdown) {
      breakdown.ProjectileSpeedMod = breakdown.mod(skillModList, skillCfg, 'ProjectileSpeed');
    }
    output.TwoAdditionalProjectiles = m_min(skillModList.Sum('BASE', skillCfg, 'TwoAdditionalProjectilesChance'), 100);
  }
  if (skillFlags.melee) {
    if (skillFlags.weapon1Attack) {
      actor.weaponRange1 = truthy(actor.weaponData1.range) ? (actor.weaponData1.range + skillModList.Sum('BASE', activeSkill.weapon1Cfg, 'MeleeWeaponRange') + 10 * skillModList.Sum('BASE', activeSkill.weapon1Cfg, 'MeleeWeaponRangeMetre')) : (6 + skillModList.Sum('BASE', skillCfg, 'UnarmedRange') + 10 * skillModList.Sum('BASE', skillCfg, 'UnarmedRangeMetre'));
    }
    if (skillFlags.weapon2Attack) {
      actor.weaponRange2 = truthy(actor.weaponData2.range) ? (actor.weaponData2.range + skillModList.Sum('BASE', activeSkill.weapon2Cfg, 'MeleeWeaponRange') + 10 * skillModList.Sum('BASE', activeSkill.weapon2Cfg, 'MeleeWeaponRangeMetre')) : (6 + skillModList.Sum('BASE', skillCfg, 'UnarmedRange') + 10 * skillModList.Sum('BASE', skillCfg, 'UnarmedRangeMetre'));
    }
    if (activeSkill.skillTypes[SkillType.MeleeSingleTarget]) {
      let range = 100;
      if (skillFlags.weapon1Attack) {
        range = m_min(range, actor.weaponRange1);
      }
      if (skillFlags.weapon2Attack) {
        range = m_min(range, actor.weaponRange2);
      }
      output.WeaponRange = range + 2;
      output.WeaponRangeMetre = output.WeaponRange / 10;
      if (breakdown) {
        breakdown.WeaponRange = {
          radius: output.WeaponRange,
        };
      }

      const baseStrikeCount = 1;
      output.StrikeTargets = baseStrikeCount + skillModList.Sum('BASE', skillCfg, 'AdditionalStrikeTarget');
    }
  }
  if (skillFlags.area || truthy(skillData.radius) || (skillFlags.mine && activeSkill.skillTypes[SkillType.Aura])) {
    calcAreaOfEffect(skillModList, skillCfg, skillData, skillFlags, output, breakdown);
  }
  if (activeSkill.skillTypes[SkillType.Aura]) {
    output.AuraEffectMod = calcLib.mod(skillModList, skillCfg, 'AuraEffect', ...(!truthy(skillData.auraCannotAffectSelf) ? ['SkillAuraEffectOnSelf'] : [])) * calcLib.mod(skillModList, skillCfg, 'Magnitude');
    if (breakdown) {
      breakdown.AuraEffectMod = breakdown.mod(skillModList, skillCfg, 'AuraEffect', 'Magnitude', ...(!truthy(skillData.auraCannotAffectSelf) ? ['SkillAuraEffectOnSelf'] : []));
    }
  }
  if (activeSkill.skillTypes[SkillType.HasReservation] && !activeSkill.skillTypes[SkillType.ReservationBecomesCost]) {
    for (const pool of ['Spirit']) {
      output[pool + 'ReservedMod'] = 0;
      if (calcLib.mod(skillModList, skillCfg, 'ReservationMultiplier') > 0 && calcLib.mod(skillModList, skillCfg, pool + 'Reserved', 'Reserved') > 0) {
        output[pool + 'ReservedMod'] = calcLib.mod(skillModList, skillCfg, pool + 'Reserved', 'Reserved') * floor(calcLib.mod(skillModList, skillCfg, 'ReservationMultiplier'), 4) / m_max(0, calcLib.mod(skillModList, skillCfg, pool + 'ReservationEfficiency', 'ReservationEfficiency'));
      }
      if (breakdown) {
        const inc = skillModList.Sum('INC', skillCfg, pool + 'Reserved', 'Reserved', 'ReservationMultiplier');
        const more = skillModList.More(skillCfg, pool + 'Reserved', 'Reserved', 'ReservationMultiplier');
        if (inc !== 0 && more !== 1) {
          breakdown[pool + 'ReservedMod'] = [
            s_format('%.2f ^8(increased/reduced)', 1 + inc / 100),
            s_format('x %.2f ^8(more/less)', more),
            s_format('/ %.2f ^8(reservation efficiency)', calcLib.mod(skillModList, skillCfg, pool + 'ReservationEfficiency', 'ReservationEfficiency')),
            s_format('= %.2f', output[pool + 'ReservedMod']),
          ];
        }
      }
    }
  }
  if (activeSkill.skillTypes[SkillType.AppliesCurse]) {
    output.CurseEffectMod = calcLib.mod(skillModList, skillCfg, 'CurseEffect');
    if (breakdown) {
      breakdown.CurseEffectMod = breakdown.mod(skillModList, skillCfg, 'CurseEffect');
    }

    const curseActivationMod = calcLib.mod(skillModList, skillCfg, 'CurseActivation');
    const curseDelayMod = calcLib.mod(skillModList, skillCfg, 'CurseDelay');
    output.CurseDelayBase = (skillData.curseDelay ?? 0) + skillModList.Sum('BASE', skillCfg, 'CurseDelayBase');
    output.CurseDelay = output.CurseDelayBase / curseActivationMod * curseDelayMod;
    output.CurseDelay = m_ceil(output.CurseDelay * data.misc.ServerTickRate) / data.misc.ServerTickRate;
    if (breakdown && output.CurseDelay !== output.CurseDelayBase) {
      breakdown.CurseDelay = [
        s_format('%.2fs ^8(base)', output.CurseDelayBase),
      ];
      if (curseDelayMod !== 1) {
        breakdown.CurseDelay.push(s_format('x %.4f ^8(delay modifier)', curseDelayMod));
      }
      if (curseActivationMod !== 1) {
        breakdown.CurseDelay.push(s_format('/ %.4f ^8(activation modifier)', curseActivationMod));
      }
      breakdown.CurseDelay.push(s_format('rounded up to nearest server tick'));
      breakdown.CurseDelay.push(s_format('= %.3fs', output.CurseDelay));
    }
  }
  if (activeSkill.skillTypes[SkillType.Mark]) {
    output.MarkEffectMod = calcLib.mod(skillModList, skillCfg, 'MarkEffect');
    if (breakdown) {
      breakdown.MarkEffectMod = breakdown.mod(skillModList, skillCfg, 'MarkEffect');
    }
  }
  if (activeSkill.skillTypes[SkillType.PerfectTiming]) {
    const perfectTimingMod = calcLib.mod(skillModList, skillCfg, 'PerfectTiming');
    const baseTiming = skillModList.Sum('BASE', skillCfg, 'PerfectTimingBase');
    output.PerfectTiming = baseTiming * perfectTimingMod;
    if (breakdown) {
      breakdown.PerfectTiming = [
        s_format('%.3fs ^8(Base Timing)', baseTiming),
        s_format('x %.2f ^8(effect modifiers)', perfectTimingMod),
        s_format('\n'),
        s_format('= %.3fs ^8(Perfect Timing Window)', output.PerfectTiming),
      ];
    }
  }
  if (skillModList.Flag(skillCfg, 'RevivingMinion')) {
    const MinionRevivalSpeedMod = calcLib.mod(skillModList, skillCfg, 'MinionRevivalSpeed');
    const baseMinionRevivalTime = skillModList.Override(skillCfg, 'BaseReviveTime') ?? (activeSkill.skillTypes[SkillType.CreatesCompanion] ? data.misc.CompanionRevivalTimeBase ?? data.misc.MinionRevivalTimeBase : data.misc.MinionRevivalTimeBase);

    output.MinionRevivalSpeed = baseMinionRevivalTime * (1 / MinionRevivalSpeedMod);
    if (breakdown) {
      breakdown.MinionRevivalSpeed = [
        s_format('%.3fs ^8(Base Revival Time)', baseMinionRevivalTime),
        s_format('x 1 / %.2f ^8(effect modifiers)', MinionRevivalSpeedMod),
        s_format('\n'),
        s_format('= %.3fs ^8(Total Revival Time)', output.MinionRevivalSpeed),
      ];
    }
  }
  if (activeSkill.skillTypes[SkillType.Warcry]) {
    const full_duration = calcSkillDuration(skillModList, skillCfg, activeSkill.skillData, env, enemyDB);
    const [actual_cooldown] = calcSkillCooldown(skillModList, skillCfg, activeSkill.skillData);
    const uptime = env.modDB.Flag(undefined, 'Condition:WarcryMaxHit') ? 1 : m_min(full_duration / actual_cooldown, 1);
    const unscaledEffect = calcLib.mod(skillModList, skillCfg, 'WarcryEffect', 'BuffEffect');
    output.WarcryEffectMod = unscaledEffect * uptime;
    if (breakdown) {
      breakdown.WarcryEffectMod = [
        s_format('%.2f ^8(effect modifiers)', unscaledEffect),
      ];
      if (env.modDB.Flag(undefined, 'Condition:WarcryMaxHit') || uptime !== 1) {
        if (env.modDB.Flag(undefined, 'Condition:WarcryMaxHit')) {
          breakdown.WarcryEffectMod.push('* 100% uptime (WarcryMaxHit Override)');
        } else if (uptime !== 1) {
          breakdown.WarcryEffectMod.push(s_format('* %.2f%% ^8(uptime)', uptime * 100));
        }
        breakdown.WarcryEffectMod.push(s_format('= %.1f%%', output.WarcryEffectMod * 100));
      }
    }
  }
  if (skillModList.Flag(skillCfg, 'CanCreateHazards')) {
    output.HazardRearmChance = skillModList.Sum('BASE', skillCfg, 'HazardRearmChance');
    skillModList.NewMod('DPS', 'MORE', output.HazardRearmChance, 'Chance To Rearm');
    if (breakdown) {
      output.HazardRearmChance = skillModList.Sum('BASE', skillCfg, 'HazardRearmChance');
    }
  }
  if (activeSkill.skillTypes[SkillType.Link]) {
    output.LinkEffectMod = calcLib.mod(skillModList, skillCfg, 'LinkEffect', 'BuffEffect');
    if (breakdown) {
      breakdown.LinkEffectMod = breakdown.mod(skillModList, skillCfg, 'LinkEffect', 'BuffEffect');
    }
  }
  if (activeSkill.skillTypes[SkillType.GeneratesRemnants]) {
    const remnantEffectMod = calcLib.mod(skillModList, skillCfg, 'RemnantEffect');
    output.RemnantsAffectAllies = skillModList.Flag(skillCfg, 'RemnantsAffectAllies') || undefined;
    output.RemnantEffectMod = remnantEffectMod;
    if (breakdown) {
      breakdown.RemnantEffectMod = breakdown.mod(skillModList, skillCfg, 'RemnantEffect');
    }
    const baseLifeGain = skillModList.Sum('BASE', skillCfg, 'LifeGainPerRemnant');
    if (baseLifeGain > 0) {
      output.LifeGainPerRemnant = m_floor(baseLifeGain * remnantEffectMod);
      if (breakdown) {
        breakdown.LifeGainPerRemnant = [
          s_format('%d ^8(base life per remnant)', baseLifeGain),
          s_format('x %.2f ^8(remnant effect modifier)', remnantEffectMod),
          s_format('= %d ^8(life per remnant)', output.LifeGainPerRemnant),
        ];
      }
    }
    const baseManaGain = skillModList.Sum('BASE', skillCfg, 'ManaGainPerRemnant');
    if (baseManaGain > 0) {
      output.ManaGainPerRemnant = m_floor(baseManaGain * remnantEffectMod);
      if (breakdown) {
        breakdown.ManaGainPerRemnant = [
          s_format('%d ^8(base mana per remnant)', baseManaGain),
          s_format('x %.2f ^8(remnant effect modifier)', remnantEffectMod),
          s_format('= %d ^8(mana per remnant)', output.ManaGainPerRemnant),
        ];
      }
    }
    const baseChaosGainPerFlame = skillModList.Sum('BASE', skillCfg, 'BreachFlameChaosGain');
    if (baseChaosGainPerFlame > 0) {
      const [chaosGain, flameMultiplier]: any = purpleFlameChaosGainPerFlame(skillModList, skillCfg, baseChaosGainPerFlame, remnantEffectMod, output.RemnantsAffectAllies);
      output.ChaosGainPerFlame = chaosGain;
      if (breakdown) {
        breakdown.ChaosGainPerFlame = [
          s_format('%d%% ^8(base chaos gain per flame)', baseChaosGainPerFlame),
          s_format('x %.2f ^8(remnant effect modifier)', remnantEffectMod),
        ];
        if (flameMultiplier === 2) {
          breakdown.ChaosGainPerFlame.push('x 2 ^8(doubled effect of Flames of Chayula on you)');
        }
        breakdown.ChaosGainPerFlame.push(s_format('= %d%% ^8(damage gained as chaos per flame)', chaosGain));
      }
    }
    const baseLifeLeech = skillModList.Sum('BASE', skillCfg, 'BreachFlameLifeLeech');
    if (baseLifeLeech > 0) {
      output.BreachFlameLifeLeech = m_floor(baseLifeLeech * remnantEffectMod);
      if (breakdown) {
        breakdown.BreachFlameLifeLeech = [
          s_format('%d%% ^8(base life leech per flame)', baseLifeLeech),
          s_format('x %.2f ^8(remnant effect modifier)', remnantEffectMod),
          s_format('= %d%% ^8(life leech per flame)', output.BreachFlameLifeLeech),
        ];
      }
    }
    const baseManaLeech = skillModList.Sum('BASE', skillCfg, 'BreachFlameManaLeech');
    if (baseManaLeech > 0) {
      output.BreachFlameManaLeech = m_floor(baseManaLeech * remnantEffectMod);
      if (breakdown) {
        breakdown.BreachFlameManaLeech = [
          s_format('%d%% ^8(base mana leech per flame)', baseManaLeech),
          s_format('x %.2f ^8(remnant effect modifier)', remnantEffectMod),
          s_format('= %d%% ^8(mana leech per flame)', output.BreachFlameManaLeech),
        ];
      }
    }
  }
  if (activeSkill.skillTypes[SkillType.IceCrystal]) {
    const IceCrystalLifeMod = calcLib.mod(skillModList, skillCfg, 'IceCrystalLife');
    const baseIceCrystal = skillModList.Sum('BASE', skillCfg, 'IceCrystalLifeBase');
    output.IceCrystalLife = baseIceCrystal * IceCrystalLifeMod;
    if (breakdown) {
      breakdown.IceCrystalLife = [
        s_format('%.f ^8(Base Crystal Life)', baseIceCrystal),
        s_format('x %.2f ^8(effect modifiers)', IceCrystalLifeMod),
        s_format('\n'),
        s_format('= %.f ^8(Ice Crystal Life)', output.IceCrystalLife),
      ];
    }
  }
  if ((skillFlags.trap || skillFlags.mine) && !(truthy(skillData.trapCooldown) || truthy(skillData.cooldown))) {
    skillFlags.notAverage = true;
    skillFlags.showAverage = false;
    skillData.showAverage = false;
  }
  if (skillFlags.trap) {
    let baseSpeed = 1 / skillModList.Sum('BASE', skillCfg, 'TrapThrowingTime');
    const timeMod = calcLib.mod(skillModList, skillCfg, 'SkillTrapThrowingTime');
    if (timeMod > 0) {
      baseSpeed = baseSpeed * (1 / timeMod);
    }
    output.TrapThrowingSpeed = baseSpeed * calcLib.mod(skillModList, skillCfg, 'TrapThrowingSpeed') * output.ActionSpeedMod;
    let trapThrowCount = calcLib.val(skillModList, 'TrapThrowCount', skillCfg);
    if (truthy(skillData.trapCooldown) || truthy(skillData.cooldown)) {
      trapThrowCount = 1;
    }
    output.TrapThrowCount = env.modDB.Override(undefined, 'TrapThrowCount') ?? trapThrowCount;
    output.TrapThrowingSpeed = m_min(output.TrapThrowingSpeed, data.misc.ServerTickRate);
    output.TrapThrowingTime = 1 / output.TrapThrowingSpeed;
    skillData.timeOverride = output.TrapThrowingTime / output.TrapThrowCount;
    if (breakdown) {
      breakdown.TrapThrowingSpeed = [];
      breakdown.multiChain(breakdown.TrapThrowingSpeed, chain({
        label: 'Throwing rate:',
        base: ['%.2f ^8(base throwing rate)', baseSpeed],
        total: s_format('= %.2f ^8per second', output.TrapThrowingSpeed),
      },
        ['%.2f ^8(increased/reduced throwing speed)', 1 + skillModList.Sum('INC', skillCfg, 'TrapThrowingSpeed') / 100],
        ['%.2f ^8(more/less throwing speed)', skillModList.More(skillCfg, 'TrapThrowingSpeed')],
        ['%.2f ^8(action speed modifier)', output.ActionSpeedMod],
      ));
    }
    if (breakdown && timeMod > 0) {
      breakdown.TrapThrowingTime = [];
      breakdown.multiChain(breakdown.TrapThrowingTime, chain({
        label: 'Throwing time:',
        base: ['%.2f ^8(base throwing time)', 1 / (output.TrapThrowingSpeed * timeMod)],
        total: s_format('= %.2f ^8seconds per throw', output.TrapThrowingTime),
      },
        ['%.2f ^8(total modifier)', timeMod],
      ));
    }

    const baseCooldown = truthy(skillData.trapCooldown) ? skillData.trapCooldown : skillData.cooldown;
    if (truthy(baseCooldown) || skillModList.Sum('BASE', skillCfg, 'CooldownRecovery') > 0) {
      if (truthy(baseCooldown)) {
        const temporalisCooldown = skillModList.Sum('BASE', skillCfg, 'CooldownRecoveryFromTemporalis');
        output.TrapCooldown = (baseCooldown + temporalisCooldown) / calcLib.mod(skillModList, skillCfg, 'CooldownRecovery');
        if (temporalisCooldown !== 0) {
          output.TrapCooldown = m_max(output.TrapCooldown, 0.1);
        }
        output.TrapCooldown = m_ceil(output.TrapCooldown * data.misc.ServerTickRate) / data.misc.ServerTickRate;
      } else { // Assign Trap Cooldown if the trap/skill does not have cooldown but gain cooldown elsewhere
        const [cooldown] = calcSkillCooldown(skillModList, skillCfg, skillData);
        output.TrapCooldown = cooldown;
      }
      if (breakdown) {
        breakdown.TrapCooldown = [
          s_format('%.2fs ^8(base)', skillData.trapCooldown ?? skillData.cooldown ?? 4),
          s_format('/ %.2f ^8(increased/reduced cooldown recovery)', 1 + skillModList.Sum('INC', skillCfg, 'CooldownRecovery') / 100),
          'rounded up to nearest server tick',
          s_format('= %.3fs', output.TrapCooldown),
        ];
      }
    }
    const [incArea, moreArea] = calcLib.mods(skillModList, skillCfg, 'TrapTriggerAreaOfEffect');
    const areaMod = calcAreaMod(incArea, moreArea);
    output.TrapTriggerRadius = calcRadius(data.misc.TrapTriggerRadiusBase, areaMod);
    output.TrapTriggerRadiusMetre = output.TrapTriggerRadius / 10;
    if (breakdown) {
      const [incAreaBreakpoint, moreAreaBreakpoint, redAreaBreakpoint, lessAreaBreakpoint] = calcRadiusBreakpoints(data.misc.TrapTriggerRadiusBase, incArea, moreArea);
      breakdown.TrapTriggerRadius = breakdown.area(data.misc.TrapTriggerRadiusBase, areaMod, output.TrapTriggerRadius, incAreaBreakpoint, moreAreaBreakpoint, redAreaBreakpoint, lessAreaBreakpoint);
    }
  } else if (truthy(skillData.cooldown) || skillModList.Sum('BASE', skillCfg, 'CooldownRecovery') > 0) {
    const cooldownMode = env.configInput.cooldownMode ?? 'BASE';
    const [cooldown, rounded, , noCooldownChance] = calcSkillCooldown(skillModList, skillCfg, skillData);
    const effectiveCooldownMultiplier = 1 - noCooldownChance;
    const effectiveCooldown = cooldown * effectiveCooldownMultiplier;

    const averageCooldown = cooldownMode === 'AVERAGE' && noCooldownChance > 0;
    output.Cooldown = cooldown;
    output.EffectiveCooldown = averageCooldown ? effectiveCooldown : cooldown;

    if (breakdown) {
      breakdown.Cooldown = [
        s_format('%.2fs ^8(base)', (skillData.cooldown ?? 0) + skillModList.Sum('BASE', skillCfg, 'CooldownRecovery')),
        s_format('/ %.2f ^8(increased/reduced cooldown recovery)', 1 + skillModList.Sum('INC', skillCfg, 'CooldownRecovery') / 100),
      ];

      if (averageCooldown) {
        breakdown.EffectiveCooldown = [
          s_format('Effective Cooldown:'),
          ...breakdown.Cooldown,
        ];
        breakdown.EffectiveCooldown.push(s_format('* %.2f ^8(effect of %d%% chance to not consume cooldown)', effectiveCooldownMultiplier, noCooldownChance * 100));
        breakdown.EffectiveCooldown.push(s_format('= %.3fs', output.EffectiveCooldown));
      }

      if (rounded) {
        breakdown.Cooldown.push(s_format('rounded up to nearest server tick'));
      }
      breakdown.Cooldown.push(s_format('= %.3fs', output.Cooldown));
    }
  }
  if (truthy(skillData.storedUses)) {
    const baseUses = skillData.storedUses;
    const additionalUses = skillModList.Sum('BASE', skillCfg, 'AdditionalCooldownUses');
    output.StoredUses = baseUses + additionalUses;
    if (breakdown) {
      breakdown.StoredUses = [s_format('%d ^8(skill use%s)', baseUses, baseUses === 1 ? '' : 's')];
      if (additionalUses !== 0) {
        breakdown.StoredUses.push(s_format('+ %d ^8(additional use%s)', additionalUses, additionalUses === 1 ? '' : 's'));
        breakdown.StoredUses.push(s_format('= %d ^8(total use%s)', output.StoredUses, output.StoredUses === 1 ? '' : 's'));
      }
    }
  }
  if (skillFlags.mine) {
    let baseSpeed = 1 / skillModList.Sum('BASE', skillCfg, 'MineLayingTime');
    const timeMod = calcLib.mod(skillModList, skillCfg, 'SkillMineThrowingTime');
    if (timeMod > 0) {
      baseSpeed = baseSpeed * (1 / timeMod);
    }
    output.MineLayingSpeed = baseSpeed * calcLib.mod(skillModList, skillCfg, 'MineLayingSpeed') * output.ActionSpeedMod;
    // Calculate additional mine throw
    let mineThrowCount = calcLib.val(skillModList, 'MineThrowCount', skillCfg);
    if (truthy(skillData.trapCooldown) || truthy(skillData.cooldown)) {
      mineThrowCount = 1;
    }
    output.MineThrowCount = env.modDB.Override(undefined, 'MineThrowCount') ?? mineThrowCount;
    if (output.MineThrowCount >= 1) {
      // Throwing Mines takes 10% more time for each *additional* Mine thrown
      output.MineLayingSpeed = output.MineLayingSpeed / (1 + (output.MineThrowCount - 1) * 0.1);
    }

    output.MineLayingSpeed = m_min(output.MineLayingSpeed, data.misc.ServerTickRate);
    output.MineLayingTime = 1 / output.MineLayingSpeed;

    // Trap mine interaction where the Character throws mines, mine throws traps
    if (skillFlags.trap) {
      skillData.timeOverride = output.MineLayingTime / output.MineThrowCount / output.TrapThrowCount;
    } else {
      skillData.timeOverride = output.MineLayingTime / output.MineThrowCount;
    }

    if (breakdown) {
      breakdown.MineLayingTime = [];
      breakdown.multiChain(breakdown.MineLayingTime, chain({
        label: 'Throwing rate:',
        base: ['%.2f ^8(base throwing rate)', baseSpeed],
        total: s_format('= %.2f ^8per second', output.MineLayingSpeed),
      },
        ['%.2f ^8(increased/reduced throwing speed)', 1 + skillModList.Sum('INC', skillCfg, 'MineLayingSpeed') / 100],
        ['%.2f ^8(more/less throwing speed)', skillModList.More(skillCfg, 'MineLayingSpeed')],
        ['%.2f ^8(action speed modifier)', output.ActionSpeedMod],
        ['%.2f ^8(additional mine thrown)', 1 / (1 + (output.MineThrowCount - 1) * 0.1)],
      ));
    }
    if (breakdown && timeMod > 0) {
      breakdown.MineThrowingTime = [];
      breakdown.multiChain(breakdown.MineThrowingTime, chain({
        label: 'Throwing time:',
        base: ['%.2f ^8(base throwing time)', 1 / (output.MineLayingSpeed * timeMod)],
        total: s_format('= %.2f ^8seconds per throw', output.MineLayingTime),
      },
        ['%.2f ^8(total modifier)', timeMod],
      ));
    }

    const [incArea, moreArea] = calcLib.mods(skillModList, skillCfg, 'MineDetonationAreaOfEffect');
    const areaMod = calcAreaMod(incArea, moreArea);
    output.MineDetonationRadius = calcRadius(data.misc.MineDetonationRadiusBase, areaMod);
    output.MineDetonationRadiusMetre = output.MineDetonationRadius / 10;
    if (breakdown) {
      const [incAreaBreakpoint, moreAreaBreakpoint, redAreaBreakpoint, lessAreaBreakpoint] = calcRadiusBreakpoints(data.misc.MineDetonationRadiusBase, incArea, moreArea);
      breakdown.MineDetonationRadius = breakdown.area(data.misc.MineDetonationRadiusBase, areaMod, output.MineDetonationRadius, incAreaBreakpoint, moreAreaBreakpoint, redAreaBreakpoint, lessAreaBreakpoint);
    }
    if (activeSkill.skillTypes[SkillType.Aura]) {
      output.MineAuraRadius = calcRadius(data.misc.MineAuraRadiusBase, output.AreaOfEffectMod);
      output.MineAuraRadiusMetre = output.MineAuraRadius / 10;
      if (breakdown) {
        const [incArea, moreArea] = calcLib.mods(skillModList, skillCfg, 'AreaOfEffect');
        const [incAreaBreakpoint, moreAreaBreakpoint, redAreaBreakpoint, lessAreaBreakpoint] = calcRadiusBreakpoints(data.misc.MineAuraRadiusBase, incArea, moreArea);
        breakdown.MineAuraRadius = breakdown.area(data.misc.MineAuraRadiusBase, output.AreaOfEffectMod, output.MineAuraRadius, incAreaBreakpoint, moreAreaBreakpoint, redAreaBreakpoint, lessAreaBreakpoint);
      }
    }
  }
  if (skillFlags.totem) {
    let baseSpeed: number; // a leaked global in the Lua, read nowhere else
    if (skillFlags.ballista) {
      baseSpeed = 1 / skillModList.Sum('BASE', skillCfg, 'BallistaPlacementTime');
    } else {
      baseSpeed = 1 / skillModList.Sum('BASE', skillCfg, 'TotemPlacementTime');
    }
    output.TotemPlacementSpeed = baseSpeed * calcLib.mod(skillModList, skillCfg, 'TotemPlacementSpeed') * output.ActionSpeedMod;
    output.TotemPlacementTime = 1 / output.TotemPlacementSpeed;
    if (breakdown) {
      breakdown.TotemPlacementTime = [];
      breakdown.multiChain(breakdown.TotemPlacementTime, chain({
        label: 'Placement speed:',
        base: ['%.2f ^8(base placement speed)', baseSpeed],
        total: s_format('= %.2f ^8per second', output.TotemPlacementSpeed),
      },
        ['%.2f ^8(increased/reduced placement speed)', 1 + skillModList.Sum('INC', skillCfg, 'TotemPlacementSpeed') / 100],
        ['%.2f ^8(more/less placement speed)', skillModList.More(skillCfg, 'TotemPlacementSpeed')],
        ['%.2f ^8(action speed modifier)', output.ActionSpeedMod],
      ));
    }
    output.ActiveTotemLimit = skillModList.Override(skillCfg, 'ActiveTotemLimit', 'ActiveBallistaLimit') ?? (skillModList.Sum('BASE', skillCfg, 'ActiveTotemLimit', 'ActiveBallistaLimit') * calcLib.mod(skillModList, skillCfg, 'ActiveTotemLimit'));
    output.TotemsSummoned = env.modDB.Override(undefined, 'TotemsSummoned') ?? output.ActiveTotemLimit;
    if (breakdown) {
      breakdown.ActiveTotemLimit = [
        'Totems Summoned: ' + str(output.TotemsSummoned) + (truthy(env.configInput.TotemsSummoned) ? ' ^8(overridden from the Configuration tab)' : ' ^8(can be overridden in the Configuration tab)'),
      ];
    }
    output.TotemLifeMod = calcLib.mod(skillModList, skillCfg, 'TotemLife');
    output.TotemLife = round(m_floor(perLevel(env.data.monsterAllyLifeTable, skillData.totemLevel) * env.data.totemLifeMult[activeSkill.skillTotemId]) * output.TotemLifeMod);
    output.TotemEnergyShield = skillModList.Sum('BASE', skillCfg, 'TotemEnergyShield');
    output.TotemBlockChance = skillModList.Sum('BASE', skillCfg, 'TotemBlockChance');
    output.TotemArmour = skillModList.Sum('BASE', skillCfg, 'TotemArmour');
    if (breakdown) {
      breakdown.TotemLifeMod = breakdown.mod(skillModList, skillCfg, 'TotemLife');
      breakdown.TotemLife = [
        'Totem level: ' + str(skillData.totemLevel),
        str(perLevel(env.data.monsterAllyLifeTable, skillData.totemLevel)) + ' ^8(base life for a level ' + str(skillData.totemLevel) + ' monster)',
        'x ' + str(env.data.totemLifeMult[activeSkill.skillTotemId]) + ' ^8(life multiplier for this totem type)',
        'x ' + str(output.TotemLifeMod) + ' ^8(totem life modifier)',
        '= ' + str(output.TotemLife),
      ];
      breakdown.TotemEnergyShield = breakdown.mod(skillModList, skillCfg, 'TotemEnergyShield');
      breakdown.TotemBlockChance = breakdown.mod(skillModList, skillCfg, 'TotemBlockChance');
      breakdown.TotemArmour = breakdown.mod(skillModList, skillCfg, 'TotemArmour');
    }
  }
  if (skillFlags.brand) {
    output.BrandAttachmentRange = data.misc.BrandAttachmentRangeBase * calcLib.mod(skillModList, skillCfg, 'BrandAttachmentRange');
    output.BrandAttachmentRangeMetre = output.BrandAttachmentRange / 10;
    output.ActiveBrandLimit = skillModList.Sum('BASE', skillCfg, 'ActiveBrandLimit');
    if (breakdown) {
      breakdown.BrandAttachmentRange = { radius: output.BrandAttachmentRange };
    }
  }

  if (skillFlags.warcry) {
    output.WarcryCastTime = calcWarcryCastTime(skillModList, skillCfg, skillData, actor);
  }

  if (skillFlags.corpse) {
    output.CorpseLevel = skillModList.Sum('BASE', skillCfg, 'CorpseLevel');
    output.BaseCorpseLife = perLevel(env.data.monsterLifeTable, output.CorpseLevel ?? 1) * (env.data.monsterVarietyLifeMult[skillData.corpseMonsterVariety] ?? 1) * (perLevel(env.data.mapLevelLifeMult, env.enemyLevel) ?? 1);
    output.CorpseLifeInc = 1 + (skillModList.Sum('INC', skillCfg, 'CorpseLife') ?? 0) / 100;
    output.CorpseLife = output.BaseCorpseLife * output.CorpseLifeInc;
    if (breakdown) {
      breakdown.CorpseLife = [
        s_format('%d ^8(base life of a level %d monster)', perLevel(env.data.monsterLifeTable, output.CorpseLevel ?? 1), output.CorpseLevel ?? 'n/a'),
        s_format('x %.2f ^8(%s variety multiplier)', env.data.monsterVarietyLifeMult[skillData.corpseMonsterVariety] ?? 1, skillData.corpseMonsterVariety),
        s_format('x %.2f ^8(map level %d monster life multiplier from config)', perLevel(env.data.mapLevelLifeMult, env.enemyLevel) ?? 1, env.enemyLevel),
        s_format(' = %d ^8(base corpse life)', output.BaseCorpseLife),
        s_format(''),
        s_format('x %.2f ^8(corpse maximum life increases)', output.CorpseLifeInc),
        s_format(' = %d', output.CorpseLife),
      ];
    }
  }

  // Skill duration
  let debuffDurationMult = 1;
  if (env.mode_effective) {
    debuffDurationMult = 1 / m_max(data.misc.BuffExpirationSlowCap, calcLib.mod(enemyDB, skillCfg, 'BuffExpireFaster'));
  }
  {
    const mineDuration = truthy(skillData.mineDurationAppliesToSkill) ? ['MineDuration'] : [];
    output.DurationMod = calcLib.mod(skillModList, skillCfg, 'Duration', 'PrimaryDuration', ...mineDuration);
    output.DurationMod = m_max(output.DurationMod, 0);
    if (breakdown) {
      breakdown.DurationMod = breakdown.mod(skillModList, skillCfg, 'Duration', 'PrimaryDuration', ...mineDuration);
      if (breakdown.DurationMod && truthy(skillData.durationSecondary)) {
        breakdown.DurationMod.unshift('Primary duration:');
      }
    }
    let durationBase = (skillData.duration ?? 0) + skillModList.Sum('BASE', skillCfg, 'Duration', 'PrimaryDuration');
    if (durationBase > 0 && !(activeSkill.minion && skillModList.Flag(skillCfg, activeSkill.minion.type + 'PermanentDuration'))) {
      output.Duration = durationBase * output.DurationMod;
      if (truthy(skillData.debuff)) {
        output.Duration = output.Duration * debuffDurationMult;
      }
      output.Duration = m_ceil(output.Duration * data.misc.ServerTickRate) / data.misc.ServerTickRate;
      if (breakdown && output.Duration !== durationBase) {
        breakdown.Duration = [
          s_format('%.2fs ^8(base)', durationBase),
        ];
        if (output.DurationMod !== 1) {
          breakdown.Duration.push(s_format('x %.4f ^8(duration modifier)', output.DurationMod));
        }
        if (truthy(skillData.debuff) && debuffDurationMult !== 1) {
          breakdown.Duration.push(s_format('/ %.3f ^8(debuff expires slower/faster)', 1 / debuffDurationMult));
        }
        breakdown.Duration.push(s_format('rounded up to nearest server tick'));
        breakdown.Duration.push(s_format('= %.3fs', output.Duration));
      }
    }
    durationBase = (skillData.durationSecondary ?? 0) + skillModList.Sum('BASE', skillCfg, 'Duration', 'SecondaryDuration');
    if (durationBase > 0) {
      let durationMod = calcLib.mod(skillModList, skillCfg, 'Duration', 'SecondaryDuration', ...mineDuration);
      durationMod = m_max(durationMod, 0);
      output.DurationSecondary = durationBase * durationMod;
      if (truthy(skillData.debuffSecondary)) {
        output.DurationSecondary = output.DurationSecondary * debuffDurationMult;
      }
      output.DurationSecondary = m_ceil(output.DurationSecondary * data.misc.ServerTickRate) / data.misc.ServerTickRate;
      if (breakdown && output.DurationSecondary !== durationBase) {
        breakdown.SecondaryDurationMod = breakdown.mod(skillModList, skillCfg, 'Duration', 'SecondaryDuration', ...mineDuration);
        if (breakdown.SecondaryDurationMod) {
          breakdown.SecondaryDurationMod.unshift('Secondary duration:');
        }
        breakdown.DurationSecondary = [
          s_format('%.2fs ^8(base)', durationBase),
        ];
        if (output.DurationMod !== 1) {
          breakdown.DurationSecondary.push(s_format('x %.4f ^8(duration modifier)', durationMod));
        }
        if (truthy(skillData.debuffSecondary) && debuffDurationMult !== 1) {
          breakdown.DurationSecondary.push(s_format('/ %.3f ^8(debuff expires slower/faster)', 1 / debuffDurationMult));
        }
        breakdown.DurationSecondary.push(s_format('rounded up to nearest server tick'));
        breakdown.DurationSecondary.push(s_format('= %.3fs', output.DurationSecondary));
      }
    }
    durationBase = (skillData.durationTertiary ?? 0) + skillModList.Sum('BASE', skillCfg, 'Duration', 'TertiaryDuration');
    if (durationBase > 0) {
      let durationMod = calcLib.mod(skillModList, skillCfg, 'Duration', 'TertiaryDuration', ...mineDuration);
      durationMod = m_max(durationMod, 0);
      output.DurationTertiary = durationBase * durationMod;
      if (truthy(skillData.debuffTertiary)) {
        output.DurationTertiary = output.DurationTertiary * debuffDurationMult;
      }
      output.DurationTertiary = m_ceil(output.DurationTertiary * data.misc.ServerTickRate) / data.misc.ServerTickRate;
      if (breakdown && output.DurationTertiary !== durationBase) {
        breakdown.TertiaryDurationMod = breakdown.mod(skillModList, skillCfg, 'Duration', 'TertiaryDuration', ...mineDuration);
        if (breakdown.TertiaryDurationMod) {
          breakdown.TertiaryDurationMod.unshift('Tertiary duration:');
        }
        breakdown.DurationTertiary = [
          s_format('%.2fs ^8(base)', durationBase),
        ];
        if (output.DurationMod !== 1) {
          breakdown.DurationTertiary.push(s_format('x %.4f ^8(duration modifier)', durationMod));
        }
        if (truthy(skillData.debuffTertiary) && debuffDurationMult !== 1) {
          breakdown.DurationTertiary.push(s_format('/ %.3f ^8(debuff expires slower/faster)', 1 / debuffDurationMult));
        }
        breakdown.DurationTertiary.push(s_format('rounded up to nearest server tick'));
        breakdown.DurationTertiary.push(s_format('= %.3fs', output.DurationTertiary));
      }
    }
    durationBase = (skillData.auraDuration ?? 0);
    if (durationBase > 0) {
      let durationMod = calcLib.mod(skillModList, skillCfg, 'Duration');
      durationMod = m_max(durationMod, 0);
      output.AuraDuration = durationBase * durationMod;
      output.AuraDuration = m_ceil(output.AuraDuration * data.misc.ServerTickRate) / data.misc.ServerTickRate;
      if (breakdown && output.AuraDuration !== durationBase) {
        breakdown.AuraDuration = [
          s_format('%.2fs ^8(base)', durationBase),
          s_format('x %.4f ^8(duration modifier)', durationMod),
          'rounded up to nearest server tick',
          s_format('= %.3fs', output.AuraDuration),
        ];
      }
    }
    durationBase = (skillData.reserveDuration ?? 0);
    if (durationBase > 0) {
      let durationMod = calcLib.mod(skillModList, skillCfg, 'Duration');
      durationMod = m_max(durationMod, 0);
      output.ReserveDuration = durationBase * durationMod;
      output.ReserveDuration = m_ceil(output.ReserveDuration * data.misc.ServerTickRate) / data.misc.ServerTickRate;
      if (breakdown && output.ReserveDuration !== durationBase) {
        breakdown.ReserveDuration = [
          s_format('%.2fs ^8(base)', durationBase),
          s_format('x %.4f ^8(duration modifier)', durationMod),
          'rounded up to nearest server tick',
          s_format('= %.3fs', output.ReserveDuration),
        ];
      }
    }
    durationBase = (skillData.soulPreventionDuration ?? 0);
    if (durationBase > 0) {
      let durationMod = calcLib.mod(skillModList, skillCfg, 'SoulGainPreventionDuration', ...(truthy(skillData.skillEffectAppliesToSoulGainPrevention) ? ['Duration'] : []), ...mineDuration);
      durationMod = m_max(durationMod, 0);
      output.SoulGainPreventionDuration = durationBase * durationMod;
      output.SoulGainPreventionDuration = m_max(m_ceil(output.SoulGainPreventionDuration * data.misc.ServerTickRate), 1) / data.misc.ServerTickRate;
      if (breakdown && output.SoulGainPreventionDuration !== durationBase) {
        breakdown.SoulGainPreventionDuration = [
          s_format('%.2fs ^8(base)', durationBase),
          s_format('x %.4f ^8(duration modifier)', durationMod),
          s_format('rounded up to nearest server tick'),
          s_format('= %.3fs', output.SoulGainPreventionDuration),
        ];
      }
    }
    output.TotemDurationMod = calcLib.mod(skillModList, skillCfg, 'TotemDuration');
    output.TotemDurationMod = m_max(output.TotemDurationMod, 0);
    const TotemDurationBase = skillModList.Sum('BASE', skillCfg, 'TotemDuration');
    output.TotemDuration = m_ceil(TotemDurationBase * output.TotemDurationMod * data.misc.ServerTickRate) / data.misc.ServerTickRate;
    if (breakdown) {
      breakdown.TotemDurationMod = breakdown.mod(skillModList, skillCfg, 'TotemDuration');
      breakdown.TotemDuration = [
        s_format('%.2fs ^8(base)', TotemDurationBase),
      ];
      if (output.TotemDurationMod !== 1) {
        breakdown.TotemDuration.push(s_format('x %.4f ^8(duration modifier)', output.TotemDurationMod));
      }
      breakdown.TotemDuration.push(s_format('rounded up to nearest server tick'));
      breakdown.TotemDuration.push(s_format('= %.3fs', output.TotemDuration));
    }
  }

  // Skill uptime
  {
    if (!activeSkill.skillTypes[SkillType.Vaal]) { // exclude vaal skills as we currently don't support soul generation or gain prevention.
      const cooldown = output.Cooldown ?? 0;
      for (const durationType of ['Duration', 'DurationSecondary', 'DurationTertiary', 'AuraDuration', 'reserveDuration']) {
        const duration = output[durationType] ?? 0;
        if (duration !== 0 && cooldown !== 0) {
          let uptime = 1;
          if (skillModList.Flag(skillCfg, 'NoCooldownRecoveryInDuration')) {
            uptime = duration / (cooldown + duration);
          } else {
            uptime = duration / (cooldown);
          }
          uptime = m_min(uptime, 1);
          output[durationType + 'Uptime'] = uptime * 100;
          if (breakdown) {
            if (skillModList.Flag(skillCfg, 'NoCooldownRecoveryInDuration')) {
              breakdown[durationType + 'Uptime'] = [
                s_format('%.2fs / (%.2fs + %.2fs)', duration, cooldown, duration),
                s_format('= %d%%', output[durationType + 'Uptime']),
              ];
            } else {
              breakdown[durationType + 'Uptime'] = [
                s_format('%.2fs / %.2fs', duration, cooldown),
                s_format('= %d%%', output[durationType + 'Uptime']),
              ];
            }
          }
        }
      }
    }
  }

  if (activeSkill.skillTypes[SkillType.DetonatesAfterTime]) {
    const base = activeSkill.skillModList.Sum('BASE', skillCfg, 'DetonationTime');
    const [inc, more] = calcLib.mods(skillModList, skillCfg, 'DetonationTime');
    output.DetonationTime = base * inc * more;
    if (breakdown) {
      breakdown.DetonationTime = [];
      breakdown.multiChain(breakdown.DetonationTime, chain({
        base: ['%.2fs ^8(base)', base],
        total: s_format('= %.2fs', output.DetonationTime),
      },
        ['%.2f ^8(increased/reduced detonation time)', inc],
        ['%.2f ^8(more/less detonation time)', more],
      ));
    }
    // Limit on the active patches that each detonate once (e.g. Earthquake's Jagged Ground), "+X to Limit" included
    if (truthy(skillData.hitRateLimitedByDetonation)) {
      const baseLimit = skillModList.Sum('BASE', skillCfg, 'ActiveEarthquakeLimit');
      const additionalLimit = skillModList.Sum('BASE', skillCfg, 'SkillLimit');
      output.ActiveEarthquakeLimit = m_floor(baseLimit + additionalLimit);
      if (breakdown) {
        breakdown.ActiveEarthquakeLimit = [
          s_format('%g ^8(base limit)', baseLimit),
          s_format('+ %g ^8(additional limit)', additionalLimit),
          s_format('= %d', output.ActiveEarthquakeLimit),
        ];
      }
    }
  }

  if (skillModList.Sum('BASE', skillCfg, 'CorruptedBlood') > 0) {
    const base = skillModList.Sum('BASE', skillCfg, 'CorruptedBlood');
    const [inc, more] = calcLib.mods(skillModList, skillCfg, 'CorruptedBlood');
    output.CorruptedBlood = base * inc * more;
    const multiplyByPower = skillModList.Flag(skillCfg, 'CorruptedBloodMultiplyByMonsterPower');
    let monsterPower: any;
    if (multiplyByPower) {
      monsterPower = skillModList.Override(skillCfg, 'MonsterPower') ?? skillModList.Sum('BASE', skillCfg, 'MonsterPower');
      output.CorruptedBlood *= monsterPower;
    }
    if (breakdown) {
      breakdown.CorruptedBlood = [];
      breakdown.multiChain(breakdown.CorruptedBlood, chain({
        base: ['%.2f ^8(base)', base],
        total: s_format('= %.2f', output.CorruptedBlood),
      },
        ['%.2f ^8(increased/reduced corrupted blood)', inc],
        ['%.2f ^8(more/less corrupted blood)', more],
        ['%d ^8(multiplied by monster power)', monsterPower],
      ));
    }
  }

  // Calculate costs (may be slightly off due to rounding differences)
  const costs: any = {
    order: ['Mana', 'Life', 'ES', 'Ward', 'Soul', 'Rage', 'ManaPercent', 'ESPercent', 'LifePercent', 'WardPercent', 'ManaPerMinute', 'ESPerMinute', 'LifePerMinute', 'WardPerMinute', 'ManaPercentPerMinute', 'ESPercentPerMinute', 'LifePercentPerMinute'],

    Mana: { type: 'Mana', upfront: true, percent: false, text: 'mana', baseCost: 0, baseCostRaw: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    Life: { type: 'Life', upfront: true, percent: false, text: 'life', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    ES: { type: 'ES', upfront: true, percent: false, text: 'ES', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    Ward: { type: 'Ward', upfront: true, percent: false, text: 'runic ward', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    Soul: { type: 'Soul', upfront: true, percent: false, unaffectedByGenericCostMults: true, text: 'soul', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    Rage: { type: 'Rage', upfront: true, percent: false, text: 'rage', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    ManaPercent: { type: 'Mana', upfront: true, percent: true, text: 'mana', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    ESPercent: { type: 'ES', upfront: true, percent: true, text: 'ES', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    LifePercent: { type: 'Life', upfront: true, percent: true, text: 'life', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    WardPercent: { type: 'Ward', upfront: true, percent: true, text: 'runic ward', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    ManaPerMinute: { type: 'Mana', upfront: false, percent: false, text: 'mana/s', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    LifePerMinute: { type: 'Life', upfront: false, percent: false, text: 'life/s', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    WardPerMinute: { type: 'Ward', upfront: false, percent: false, text: 'runic ward/s', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    ManaPercentPerMinute: { type: 'Mana', upfront: false, percent: true, text: 'mana/s', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    LifePercentPerMinute: { type: 'Life', upfront: false, percent: true, text: 'life/s', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    ESPerMinute: { type: 'ES', upfront: false, percent: false, text: 'ES/s', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
    ESPercentPerMinute: { type: 'ES', upfront: false, percent: true, text: 'ES/s', baseCost: 0, totalCost: 0, baseCostNoMult: 0, finalBaseCost: 0 },
  };

  // Skills without a base cost have no cost, so added costs (e.g. Archmage) don't apply. A base cost of 0 is still a cost.
  const baseCosts = activeSkill.activeEffect.grantedEffectLevel.cost;
  if (!skillModList.Flag(skillCfg, 'HasNoCost') && baseCosts && Object.keys(baseCosts).length > 0) {
    // Support cost multipliers are calculated first and rounded down after 4 digits
    let mult = floor(skillModList.More(skillCfg, 'SupportManaMultiplier'), 4);
    // First pass to calculate base costs. Used for cost conversion (e.g. Petrified Blood)
    const additionalLifeCost = skillModList.Sum('BASE', skillCfg, 'BaseManaCostAsLifeCost') / 100; // Extra cost (e.g. Petrified Blood) calculations
    const additionalESCost = skillModList.Sum('BASE', skillCfg, 'ManaCostAsEnergyShieldCost') / 100; // Extra cost (e.g. Replica Covenant) calculations
    const hybridLifeCost = m_min(skillModList.Sum('BASE', skillCfg, 'HybridManaAndLifeCost_Life'), 100) / 100; // Blood Magic, Lifetap and tree mods capped at 100
    const wardCostPctOfLife = skillModList.Sum('BASE', skillCfg, 'WardCostAsPercentOfLifeCost') / 100; // Extra cost (e.g. Scouring Flame) calculations
    const wardCostPctOfMana = skillModList.Sum('BASE', skillCfg, 'WardCostAsPercentOfManaCost') / 100;
    for (const resource of costs.order) {
      const val = costs[resource];
      const skillCost = skillModList.Override(skillCfg, 'Base' + resource + 'CostOverride') ?? (activeSkill.activeEffect.grantedEffectLevel.cost ? activeSkill.activeEffect.grantedEffectLevel.cost[resource] : undefined);
      let baseCost = round(truthy(skillCost) ? skillCost / data.costs[resource].Divisor : 0, 2);
      const baseCostNoMult = skillModList.Sum('BASE', skillCfg, resource + 'CostNoMult') ?? 0; // Flat cost from gem e.g. Divine Blessing
      let divineBlessingCorrection = 0;
      if (val.upfront) {
        baseCost = baseCost + skillModList.Sum('BASE', skillCfg, resource + 'CostBase'); // Rage Cost or Cost an additional x% max Life/ES
        val.totalCost = skillModList.Sum('BASE', skillCfg, resource + 'Cost', 'Cost');
        if (resource === 'Mana' && activeSkill.skillTypes[SkillType.ReservationBecomesCost] && val.percent === false) { // Divine Blessing / Totem auras
          const reservedFlat = activeSkill.skillData[val.text + 'ReservationFlat'] ?? activeSkill.activeEffect.grantedEffectLevel[val.text + 'ReservationFlat'] ?? 0;
          baseCost = baseCost + reservedFlat;
          const reservedPercent = activeSkill.skillData[val.text + 'ReservationPercent'] ?? activeSkill.activeEffect.grantedEffectLevel[val.text + 'ReservationPercent'] ?? 0;
          baseCost = baseCost + m_floor((output[resource] ?? 0) * reservedPercent / 100);
          // Divine Blessing / Totem aura skills that have a percent reservation, round instead of floor the value. This corrects the final result if it would round up
          divineBlessingCorrection = round((output[resource] ?? 0) * reservedPercent / 100 * mult) - m_floor((output[resource] ?? 0) * reservedPercent / 100 * mult);
        }
      }
      val.baseCost = val.baseCost + baseCost;
      val.baseCostNoMult = val.baseCostNoMult + baseCostNoMult;
      const finalBaseCostRaw = val.baseCost * mult + val.baseCostNoMult + divineBlessingCorrection;
      val.finalBaseCost = m_floor(finalBaseCostRaw);
      val.baseCostRaw = truthy(val.baseCostRaw) ? (val.baseCost * mult + val.baseCostNoMult + divineBlessingCorrection) : undefined;
      if (val.type === 'Life') {
        const manaType = resource.replace(/Life/g, 'Mana');
        if (skillModList.Flag(skillCfg, 'CostLifeInsteadOfMana')) { // Blood Magic / Lifetap in PoE 1, not used in PoE 2 yet
          val.baseCost = val.baseCost + costs[manaType].baseCost;
          val.baseCostNoMult = val.baseCostNoMult + costs[manaType].baseCostNoMult;
          val.finalBaseCost = val.finalBaseCost + costs[manaType].finalBaseCost;
          if (val.upfront) {
            const manaTotalCost = skillModList.Sum('BASE', skillCfg, manaType + 'Cost');
            val.totalCost = val.totalCost + m_max(0, manaTotalCost);
            costs[manaType].totalCost = costs[manaType].totalCost - manaTotalCost;
          }
          costs[manaType].baseCost = 0;
          costs[manaType].baseCostRaw = 0;
          costs[manaType].finalBaseCost = 0;
          costs[manaType].baseCostNoMult = 0;
        } else if (additionalLifeCost > 0 || hybridLifeCost > 0) {
          val.baseCost = costs[manaType].baseCost;
          val.finalBaseCost = round(finalBaseCostRaw + round(costs[manaType].finalBaseCost * hybridLifeCost) + m_floor(val.baseCost * mult) * additionalLifeCost);
          if (val.upfront && hybridLifeCost > 0) {
            // Positive flat Mana cost is converted and rounded separately from the base cost.
            val.totalCost = val.totalCost + round(m_max(0, skillModList.Sum('BASE', skillCfg, manaType + 'Cost')) * hybridLifeCost);
          }
        }
      } else if (val.type === 'ES') {
        const manaType = resource.replace(/ES/g, 'Mana');
        if (skillModList.Flag(skillCfg, 'SpellCostESInsteadOfMana') && activeSkill.skillTypes[SkillType.Spell]) { // Mysticism
          val.baseCost = val.baseCost + costs[manaType].baseCost;
          val.baseCostNoMult = val.baseCostNoMult + costs[manaType].baseCostNoMult;
          val.finalBaseCost = val.finalBaseCost + costs[manaType].finalBaseCost;
          if (val.upfront) {
            const manaTotalCost = skillModList.Sum('BASE', skillCfg, manaType + 'Cost');
            val.totalCost = val.totalCost + m_max(0, manaTotalCost);
            costs[manaType].totalCost = costs[manaType].totalCost - manaTotalCost;
          }
          costs[manaType].baseCost = 0;
          costs[manaType].baseCostRaw = 0;
          costs[manaType].finalBaseCost = 0;
          costs[manaType].baseCostNoMult = 0;
        } else if (additionalESCost > 0) {
          val.baseCost = costs[manaType].baseCost;
          val.finalBaseCost = round(finalBaseCostRaw + round(costs[manaType].finalBaseCost * additionalESCost));
        }
      } else if (val.type === 'Ward' && resource === 'Ward') {
        let wardCostFromOtherCosts = 0;
        if (wardCostPctOfMana !== 0) {
          wardCostFromOtherCosts = wardCostFromOtherCosts + round(costs['Mana'].finalBaseCost * wardCostPctOfMana);
        }
        if (wardCostPctOfLife !== 0) {
          wardCostFromOtherCosts = wardCostFromOtherCosts + round(costs['Life'].finalBaseCost * wardCostPctOfLife);
        }
        if (wardCostFromOtherCosts > 0) {
          val.baseCost = val.baseCost + wardCostFromOtherCosts;
          val.finalBaseCost = val.finalBaseCost + wardCostFromOtherCosts;
        }
      } else if (val.type === 'Rage') {
        if (skillModList.Flag(skillCfg, 'CostRageInsteadOfSouls')) { // Hateforge
          val.baseCost = costs.Soul.baseCost;
          val.baseCostNoMult = val.baseCostNoMult + costs.Soul.baseCostNoMult;
          val.finalBaseCost = costs.Soul.baseCost;
          mult = 1;
          costs.Soul.baseCost = 0;
          costs.Soul.baseCostNoMult = 0;
          costs.Soul.finalBaseCost = 0;
        }
      }
    }
    for (const orderedResource of costs.order) {
      const val = costs[orderedResource];
      const resource = val.upfront ? orderedResource : orderedResource.replace(/Minute/g, 'Second');
      const hasCost = val.baseCost > 0 || val.totalCost > 0 || val.baseCostNoMult > 0 || val.finalBaseCost > 0;
      output[resource + 'HasCost'] = hasCost;
      const costName = resource + 'Cost';
      const costNameRaw = costName + 'Raw';
      let moreType = 1;
      let moreCost = 1;
      let inc = 0;
      const costEfficiency = calcLib.mod(skillModList, skillCfg, val.type + 'CostEfficiency', 'CostEfficiency');
      if (!val.unaffectedByGenericCostMults) {
        output[costName] = val.finalBaseCost;
        moreType = skillModList.More(skillCfg, val.type + 'Cost');
        moreCost = skillModList.More(skillCfg, 'Cost');
        inc = skillModList.Sum('INC', skillCfg, val.type + 'Cost', 'Cost');
        output[costNameRaw] = truthy(val.baseCostRaw) ? m_max(0, m_max(0, (1 + inc / 100) * val.baseCostRaw * moreType * moreCost / costEfficiency) + val.totalCost) : undefined;
        if (inc < 0) {
          output[costName] = m_max(0, m_ceil((1 + inc / 100) * output[costName]));
        } else {
          output[costName] = m_max(0, m_floor((1 + inc / 100) * output[costName]));
        }
        if (moreType < 1) {
          output[costName] = m_max(0, m_ceil(moreType * output[costName]));
        } else {
          output[costName] = m_max(0, m_floor(moreType * output[costName]));
        }
        if (moreCost < 1) {
          output[costName] = m_max(0, m_ceil(moreCost * output[costName]));
        } else {
          output[costName] = m_max(0, m_floor(moreCost * output[costName]));
        }
        // Apply cost efficiency (similar to reservation efficiency)
        output[costName] = m_max(0, output[costName] / costEfficiency);
        if (val.upfront && !val.percent) {
          // The game stores upfront resource costs as whole numbers after efficiency.
          output[costName] = round(output[costName]);
        }
        output[costName] = m_max(0, output[costName] + val.totalCost);
        if (val.type === 'Mana' && hybridLifeCost > 0) { // Life/Mana Mastery
          output[costName] = m_max(0, m_floor((1 - hybridLifeCost) * output[costName]));
          output[costNameRaw] = truthy(output[costNameRaw]) ? m_max(0, (1 - hybridLifeCost) * output[costNameRaw]) : undefined;
        }
      } else {
        moreType = skillModList.More(skillCfg, val.type + 'Cost');
        inc = skillModList.Sum('INC', skillCfg, val.type + 'Cost');
        output[costName] = m_floor(val.baseCost + val.baseCostNoMult);
        output[costName] = m_max(0, (1 + inc / 100) * output[costName]);
        output[costName] = m_max(0, moreType * output[costName]);
        // Apply cost efficiency for unaffected costs too
        output[costName] = m_max(0, output[costName] / costEfficiency);
        if (val.upfront && !val.percent) {
          // The game stores upfront resource costs as whole numbers after efficiency.
          output[costName] = round(output[costName]);
        }
        output[costName] = m_max(0, output[costName] + val.totalCost);
        output[costNameRaw] = truthy(val.baseCostRaw) ? m_max(0, m_max(0, (1 + inc / 100) * (val.baseCostRaw + val.baseCostNoMult) * moreType / costEfficiency) + val.totalCost) : undefined;
      }
      if (breakdown && hasCost) {
        breakdown[costName] = [
          s_format('%.2f' + (val.percent ? '%%' : '') + ' ^8(base ' + val.text + ' cost)', val.baseCost),
        ];
        if (mult !== 1) {
          breakdown[costName].push(s_format('x %.4f ^8(cost multiplier)', mult));
        }
        if (val.baseCostNoMult !== 0) {
          breakdown[costName].push(s_format('+ %d ^8(additional ' + val.text + ' cost)', val.baseCostNoMult));
        }
        if (val.type === 'Life' && (hybridLifeCost + additionalLifeCost) !== 0 && !skillModList.Flag(skillCfg, 'CostLifeInsteadOfMana')) {
          breakdown[costName].push(s_format('x %.2f ^8(mana cost conversion)', hybridLifeCost + additionalLifeCost));
        }
        if (val.type === 'ES' && additionalESCost !== 0 && !skillModList.Flag(skillCfg, 'CostLifeInsteadOfMana')) {
          breakdown[costName].push(s_format('x %.2f ^8(mana cost conversion)', additionalESCost));
        }
        if (inc !== 0) {
          breakdown[costName].push(s_format('x %.2f ^8(increased/reduced ' + val.text + ' cost)', 1 + inc / 100));
        }
        if (moreCost !== 1) {
          breakdown[costName].push(s_format('x %.2f ^8(more/less cost)', moreCost));
        }
        if (moreType !== 1) {
          breakdown[costName].push(s_format('x %.2f ^8(more/less ' + val.text + ' cost)', moreType));
        }
        if (costEfficiency !== 1) {
          breakdown[costName].push(s_format('/ %.2f ^8(' + val.text + ' cost efficiency)', costEfficiency));
        }
        if (val.totalCost !== 0) {
          breakdown[costName].push(s_format('%+d ^8(total ' + val.text + ' cost)', val.totalCost));
        }
        if (val.type === 'Mana' && hybridLifeCost > 0) {
          breakdown[costName].push(s_format('x %.2f ^8(%d%% paid for with life)', (1 - hybridLifeCost), hybridLifeCost * 100));
        }
        breakdown[costName].push(s_format('= %' + (val.upfront ? 'd' : '.2f') + (val.percent ? '%%' : ''), output[costName]));
      }
    }
  }
  // Eldritch Battery adds maximum Energy Shield to the Mana available for payable-cost damage.
  output.ManaCostPayablePool = (output.ManaUnreserved ?? 0) + (modDB.Flag(undefined, 'EnergyShieldProtectsMana') ? output.EnergyShield ?? 0 : 0);

  // account for Sacrificial Zeal
  // Note: Sacrificial Zeal grants Added Spell Physical Damage equal to 25% of the Skill's Mana Cost, and causes you to take Physical Damage over Time, for 4 seconds
  if (skillModList.Flag(undefined, 'Condition:SacrificialZeal') && output.ManaHasCost) {
    const multiplier = 0.25;
    skillModList.NewMod('PhysicalMin', 'BASE', m_floor(output.ManaCost * multiplier), 'Sacrificial Zeal', ModFlag.Spell);
    skillModList.NewMod('PhysicalMax', 'BASE', m_floor(output.ManaCost * multiplier), 'Sacrificial Zeal', ModFlag.Spell);
  }

  runSkillFunc('preDamageFunc');

  // Handle corpse and enemy explosions
  const monsterLife = skillData.corpseLife ?? (truthy(env.enemyLevel) ? perLevel(data.monsterLifeTable, env.enemyLevel) ?? 100 : 100);
  if (truthy(skillData.explodeCorpse) && (truthy(skillData.corpseLife) || truthy(env.enemyLevel))) {
    const damageType = skillData.corpseExplosionDamageType ?? 'Physical';
    skillData[damageType + 'BonusMin'] = monsterLife * (skillData.corpseExplosionLifeMultiplier ?? skillData.selfFireExplosionLifeMultiplier);
    skillData[damageType + 'BonusMax'] = monsterLife * (skillData.corpseExplosionLifeMultiplier ?? skillData.selfFireExplosionLifeMultiplier);
  }
  if (skillFlags.monsterExplode) {
    for (const damageType of dmgTypeList) {
      const percentage = skillData[damageType + 'EffectiveExplodePercentage'];
      const base = (percentage ?? 0) * monsterLife / 100;
      skillData[damageType + 'Min'] = base;
      skillData[damageType + 'Max'] = base;
    }
  }

  // Cache global damage disabling flags
  const canDealDamageOverTime = !skillModList.Flag(skillCfg, 'DealNoDamageOverTime');
  const canDeal: Record<string, boolean> = {};
  const damageDisableMods: any = breakdown && {};
  for (const damageType of dmgTypeList) {
    canDeal[damageType] = !skillModList.Flag(skillCfg, 'DealNo' + damageType, 'DealNoDamage');
    if (damageDisableMods && !canDeal[damageType]) {
      damageDisableMods[damageType] = skillModList.Tabulate('FLAG', skillCfg, 'DealNo' + damageType, 'DealNoDamage');
    }
  }

  // Calculate damage conversion percentages
  activeSkill.conversionTable = wipeTable(activeSkill.conversionTable);
  activeSkill.gainTable = wipeTable(activeSkill.gainTable);

  // Initialize conversion tables
  for (const type of dmgTypeList) {
    activeSkill.conversionTable[type] = {};
    activeSkill.gainTable[type] = {};
    for (const otherType of dmgTypeList) {
      activeSkill.conversionTable[type][otherType] = 0;
    }
  }

  // First step: Process skill conversion
  for (const damageType of dmgTypeList) {
    const [skillConv, skillTotal] = processDamageConversion(skillModList, skillCfg, damageType, true);
    for (const [toType, amount] of Object.entries(skillConv)) {
      activeSkill.conversionTable[damageType][toType] = amount;
    }
    activeSkill.conversionTable[damageType].mult = 1 - m_min(skillTotal / 100, 1);
  }

  // Second step: Process global conversion and gains
  for (const damageType of dmgTypeList) {
    const tempConversions: Record<string, any> = {};

    // Handle global conversion of unconverted damage first
    if (activeSkill.conversionTable[damageType].mult > 0) {
      const [globalConv, globalTotal] = processDamageConversion(skillModList, skillCfg, damageType);
      if (globalTotal > 0) {
        const unconvertedMult = activeSkill.conversionTable[damageType].mult;
        tempConversions[damageType] = {
          mult: unconvertedMult * (1 - globalTotal / 100),
          conv: {},
        };
        for (const [globalToType, globalAmount] of Object.entries(globalConv)) {
          tempConversions[damageType].conv[globalToType] = unconvertedMult * globalAmount;
        }
      }
    }

    // Process global conversion on skill-converted damage
    for (const [toType, amount] of Object.entries(activeSkill.conversionTable[damageType]) as [string, number][]) {
      if (amount > 0 && toType !== 'mult') {
        const [globalConv, globalTotal] = processDamageConversion(skillModList, skillCfg, toType);
        if (globalTotal > 0) {
          tempConversions[toType] = {
            base: amount * (1 - globalTotal / 100),
            conv: {},
          };
          for (const [globalToType, globalAmount] of Object.entries(globalConv)) {
            tempConversions[toType].conv[globalToType] = amount * globalAmount;
          }
        }
      }
    }

    // Apply all conversions simultaneously: set every remaining share first, then add every conversion.
    // Doing both in one pass made the result depend on pairs() order: an addition to a type was lost
    // when that type's own share was set after it (e.g. a skill's own conversion to Fire plus a global
    // conversion to Fire).
    for (const fromType of dmgTypeList) {
      const data = tempConversions[fromType];
      if (data) {
        if (fromType === damageType) {
          activeSkill.conversionTable[damageType].mult = data.mult;
        } else {
          activeSkill.conversionTable[damageType][fromType] = data.base;
        }
      }
    }
    for (const fromType of dmgTypeList) {
      const data = tempConversions[fromType];
      if (data) {
        for (const toType of dmgTypeList) {
          if (truthy(data.conv[toType])) {
            activeSkill.conversionTable[damageType][toType] =
              (activeSkill.conversionTable[damageType][toType] ?? 0) + data.conv[toType];
          }
        }
      }
    }

    // The game stores each final conversion destination as a whole percent.
    let convertedTotal = 0;
    for (const [toType, amount] of Object.entries(activeSkill.conversionTable[damageType]) as [string, number][]) {
      if (toType !== 'mult') {
        const conversion = round(amount * 100);
        activeSkill.conversionTable[damageType][toType] = conversion / 100;
        convertedTotal = convertedTotal + conversion;
      }
    }
    activeSkill.conversionTable[damageType].mult = 1 - m_min(convertedTotal / 100, 1);

  }

  // Configure damage passes
  const passList: any[] = [];
  if (isAttack) {
    output.MainHand = {};
    output.OffHand = {};
    output.PreciseTechnique = env.keystonesAdded['Precise Technique'];
    const critOverride = skillModList.Override(skillCfg, 'WeaponBaseCritChance');
    if (skillFlags.weapon1Attack) {
      if (breakdown) {
        breakdown.MainHand = (breakdownModule as any)(skillModList, output.MainHand);
      }
      activeSkill.weapon1Cfg.skillStats = output.MainHand;
      let source: any;
      if (skillFlags.replaceUnarmed) {
        source = { AttackRate: 1000 / skillData.attackTime };
      } else if (skillFlags.unarmed) {
        source = copyTable(data.unarmedWeaponData[env.classId]);
      } else {
        source = copyTable(actor.weaponData1);
      }
      if (truthy(source.FacebreakerItemDamage) && activeSkill.activeEffect.grantedEffect.weaponTypes && activeSkill.activeEffect.grantedEffect.weaponTypes['One Hand Mace']) {
        for (const damageType of dmgTypeList) {
          source[damageType + 'Min'] = source['Facebreaker' + damageType + 'Min'] ?? 0;
          source[damageType + 'Max'] = source['Facebreaker' + damageType + 'Max'] ?? 0;
        }
      }
      if (truthy(critOverride) && source.type && source.type !== 'None') {
        source.CritChance = critOverride;
      }
      if (truthy(skillData.CritChance)) {
        source.CritChance = skillData.CritChance;
      }
      passList.push({
        label: 'Main Hand',
        source: source,
        cfg: activeSkill.weapon1Cfg,
        output: output.MainHand,
        breakdown: breakdown && breakdown.MainHand,
      });
    }
    if (skillFlags.weapon2Attack) {
      if (breakdown) {
        breakdown.OffHand = (breakdownModule as any)(skillModList, output.OffHand);
      }
      activeSkill.weapon2Cfg.skillStats = output.OffHand;
      let source: any = copyTable(actor.weaponData2);
      if (skillFlags.unarmed) {
        source = copyTable(data.unarmedWeaponData[env.classId]);
      }
      if (truthy(critOverride) && source.type && source.type !== 'None') {
        source.CritChance = critOverride;
      }
      if (truthy(skillData.CritChance)) {
        source.CritChance = skillData.CritChance;
      }
      if (truthy(skillData.setOffHandPhysicalMin) && truthy(skillData.setOffHandPhysicalMax)) {
        source.PhysicalMin = skillData.setOffHandPhysicalMin;
        source.PhysicalMax = skillData.setOffHandPhysicalMax;
      }
      if (truthy(skillData.setOffHandFireMin) && truthy(skillData.setOffHandFireMax)) {
        source.FireMin = skillData.setOffHandFireMin;
        source.FireMax = skillData.setOffHandFireMax;
      }
      if (truthy(skillData.setOffHandColdMin) && truthy(skillData.setOffHandColdMax)) {
        source.ColdMin = skillData.setOffHandColdMin;
        source.ColdMax = skillData.setOffHandColdMax;
      }
      if (truthy(skillData.attackTime)) {
        source.AttackRate = 1000 / skillData.attackTime;
      }
      passList.push({
        label: 'Off Hand',
        source: source,
        cfg: activeSkill.weapon2Cfg,
        output: output.OffHand,
        breakdown: breakdown && breakdown.OffHand,
      });
    }
  } else {
    passList.push({
      label: 'Skill',
      source: skillData,
      cfg: skillCfg,
      output: output,
      breakdown: breakdown,
    });
  }

  function combineStat(stat: string, mode: string, weightStat?: string) {
    // Combine stats from Main Hand and Off Hand according to the mode
    if (mode === 'OR' || !skillFlags.bothWeaponAttack) {
      output[stat] = either(output.MainHand[stat], output.OffHand[stat]);
    } else if (mode === 'ADD') {
      output[stat] = (output.MainHand[stat] ?? 0) + (output.OffHand[stat] ?? 0);
    } else if (mode === 'AVERAGE') {
      output[stat] = ((output.MainHand[stat] ?? 0) + (output.OffHand[stat] ?? 0)) / 2;
    } else if (mode === 'CRIT') {
      if (skillFlags.bothWeaponAttack && truthy(skillData.combinesHitsWhenDualWielding)) {
        output[stat] = (output.MainHand[stat] ?? 0) + (output.OffHand[stat] ?? 0) - ((output.MainHand[stat] ?? 0) * (output.OffHand[stat] ?? 0) / 100);
      } else {
        output[stat] = ((output.MainHand[stat] ?? 0) + (output.OffHand[stat] ?? 0)) / 2;
      }
    } else if (mode === 'HARMONICMEAN') {
      if (output.MainHand[stat] === 0 || output.OffHand[stat] === 0) {
        output[stat] = 0;
      } else {
        output[stat] = 2 / ((1 / output.MainHand[stat]) + (1 / output.OffHand[stat]));
      }
    } else if (mode === 'CHANCE') {
      if (truthy(output.MainHand[stat]) && truthy(output.OffHand[stat])) {
        const mainChance = output.MainHand[weightStat as string] * output.MainHand.HitChance;
        const offChance = output.OffHand[weightStat as string] * output.OffHand.HitChance;
        const mainPortion = mainChance / (mainChance + offChance);
        const offPortion = offChance / (mainChance + offChance);
        output[stat] = output.MainHand[stat] * mainPortion + output.OffHand[stat] * offPortion;
        if (breakdown) {
          if (!breakdown[stat]) {
            breakdown[stat] = [];
          }
          breakdown[stat].push('Contribution from Main Hand:');
          breakdown[stat].push(s_format('%.1f', output.MainHand[stat]));
          breakdown[stat].push(s_format('x %.3f ^8(portion of instances created by main hand)', mainPortion));
          breakdown[stat].push(s_format('= %.1f', output.MainHand[stat] * mainPortion));
          breakdown[stat].push('Contribution from Off Hand:');
          breakdown[stat].push(s_format('%.1f', output.OffHand[stat]));
          breakdown[stat].push(s_format('x %.3f ^8(portion of instances created by off hand)', offPortion));
          breakdown[stat].push(s_format('= %.1f', output.OffHand[stat] * offPortion));
          breakdown[stat].push('Total:');
          breakdown[stat].push(s_format('%.1f + %.1f', output.MainHand[stat] * mainPortion, output.OffHand[stat] * offPortion));
          breakdown[stat].push(s_format('= %.1f', output[stat]));
        }
      } else {
        output[stat] = either(output.MainHand[stat], output.OffHand[stat]);
      }
    } else if (mode === 'CHANCE_AILMENT') {
      if (truthy(output.MainHand[stat]) && truthy(output.OffHand[stat])) {
        const maxInstance = m_max(output.MainHand[stat], output.OffHand[stat]);
        const minInstance = m_min(output.MainHand[stat], output.OffHand[stat]);
        const maxInstanceStacks = m_min(1, (globalOutput[weightStat as string] ?? 1) / (globalOutput[weightStat + 'Max'] ?? 1));
        output[stat] = maxInstance * maxInstanceStacks + minInstance * (1 - maxInstanceStacks);
        if (breakdown) {
          if (!breakdown[stat]) { breakdown[stat] = []; }
          breakdown[stat].push(s_format(''));
          breakdown[stat].push(s_format('%.2f%% of ailment stacks use maximum damage', maxInstanceStacks * 100));
          breakdown[stat].push(s_format('Max Damage comes from %s', output.MainHand[stat] >= output.OffHand[stat] ? 'Main Hand' : 'Off Hand'));
          breakdown[stat].push(s_format('= %.1f', maxInstance * maxInstanceStacks));
          if (maxInstanceStacks < 1) {
            breakdown[stat].push(s_format('%.2f%% of ailment stacks use non-maximum damage', (1 - maxInstanceStacks) * 100));
            breakdown[stat].push(s_format('= %.1f', minInstance * (1 - maxInstanceStacks)));
          }
          breakdown[stat].push('');
          breakdown[stat].push('Total:');
          if (maxInstanceStacks < 1) {
            breakdown[stat].push(s_format('%.1f + %.1f', maxInstance * maxInstanceStacks, minInstance * (1 - maxInstanceStacks)));
          }
          breakdown[stat].push(s_format('= %.1f', output[stat]));
        }
      } else {
        output[stat] = either(output.MainHand[stat], output.OffHand[stat]);
        if (breakdown) {
          if (!breakdown[stat]) { breakdown[stat] = []; }
          breakdown[stat].push(s_format('All ailment stacks comes from %s', truthy(output.MainHand[stat]) ? 'Main Hand' : 'Off Hand'));
        }
      }
    } else if (mode === 'DPS') {
      output[stat] = (output.MainHand[stat] ?? 0) + (output.OffHand[stat] ?? 0);
      if (!truthy(skillData.combinesHitsWhenDualWielding)) {
        output[stat] = output[stat] / 2;
      }
    }
  }

  // The passes below name their own tables `output` and `breakdown`, as the Lua does; these are the skill's.
  const skillOutput = output, skillBreakdown = breakdown;

  let storedMainHandAccuracy: any = undefined;
  let storedMainHandAccuracyVsEnemy: any = undefined;
  let storedSustainedTraumaBreakdown: any[] = [];
  // Calculate how often you hit (speed, accuracy, block, etc)
  for (const pass of passList) {
    globalOutput = skillOutput; globalBreakdown = skillBreakdown;
    const source = pass.source;
    const output = pass.output;
    const cfg = pass.cfg;
    const breakdown = pass.breakdown;

    // Calculate hit chance
    const base = skillModList.Sum('BASE', cfg, 'Accuracy');
    const baseVsEnemy = skillModList.Sum('BASE', cfg, 'Accuracy', 'AccuracyVsEnemy');
    const inc = skillModList.Sum('INC', cfg, 'Accuracy');
    const incVsEnemy = skillModList.Sum('INC', cfg, 'Accuracy', 'AccuracyVsEnemy');
    const more = skillModList.More(cfg, 'Accuracy');
    const moreVsEnemy = skillModList.More(cfg, 'Accuracy', 'AccuracyVsEnemy');

    const enemyDistance = env.modDB.Sum('BASE', undefined, 'Multiplier:enemyDistance') / 10; // the Lua's `or 25` can never apply
    const enemyDistanceCapped = m_max(m_min(enemyDistance * 10, data.misc.AccuracyFalloffEnd), data.misc.AccuracyFalloffStart);
    const modValue = m_floor(data.misc.MaxAccuracyRangePenalty * calcLib.mod(skillModList, cfg, 'AccuracyPenalty'));
    const accuracyPenalty = 1 - ((enemyDistanceCapped - data.misc.AccuracyFalloffStart) / (data.misc.AccuracyFalloffEnd - data.misc.AccuracyFalloffStart)) * modValue / 100;
    const accuracyPenalties: Record<string, number> = {};
    const distances = [2, 5, 9];
    for (const distance of distances) {
      accuracyPenalties['accuracyPenalty' + distance + 'm'] = 1 - ((distance * 10 - data.misc.AccuracyFalloffStart) / (data.misc.AccuracyFalloffEnd - data.misc.AccuracyFalloffStart)) * modValue / 100; // Fix
    }

    output.Accuracy = m_max(0, m_floor(base * (1 + inc / 100) * more));
    let accuracyVsEnemy = m_max(0, m_floor(baseVsEnemy * (1 + incVsEnemy / 100) * moreVsEnemy));
    const accuracyVsEnemyBase = accuracyVsEnemy;
    const noAccuracyDistancePenalty = modDB.Flag(cfg, 'NoAccuracyDistancePenalty'); // saving this in local variable as it gets used again later
    if (!noAccuracyDistancePenalty) {
      accuracyVsEnemy = m_floor(accuracyVsEnemy * accuracyPenalty);
    }
    if (breakdown) {
      breakdown.Accuracy = [];
      breakdown.multiChain(breakdown.Accuracy, chain({
        base: ['%g ^8(base)', base],
        total: s_format('= %g', output.Accuracy),
      },
        ['%.2f ^8(increased/reduced)', 1 + inc / 100],
        ['%.2f ^8(more/less)', more],
      ));
      if (output.Accuracy !== accuracyVsEnemy) {
        breakdown.Accuracy.push(s_format(''));
        breakdown.multiChain(breakdown.Accuracy, chain({
          label: 'Effective Accuracy vs Enemy',
          base: ['%g ^8(base)', baseVsEnemy],
          total: s_format('= %g', accuracyVsEnemy),
        },
          ['%.2f ^8(distance penalty)', accuracyPenalty],
          ['%.2f ^8(increased/reduced)', 1 + incVsEnemy / 100],
          ['%.2f ^8(more/less)', moreVsEnemy],
        ));
      }
    }
    if (skillModList.Flag(undefined, 'Condition:OffHandAccuracyIsMainHandAccuracy') && pass.label === 'Main Hand') {
      storedMainHandAccuracy = output.Accuracy;
      storedMainHandAccuracyVsEnemy = accuracyVsEnemy;
    } else if (skillModList.Flag(undefined, 'Condition:OffHandAccuracyIsMainHandAccuracy') && pass.label === 'Off Hand' && truthy(storedMainHandAccuracy)) {
      output.Accuracy = storedMainHandAccuracy;
      accuracyVsEnemy = storedMainHandAccuracyVsEnemy;
      if (breakdown) {
        breakdown.Accuracy = [
          'Using Main Hand Accuracy due to Mastery: ' + str(output.Accuracy),
        ];
      }
    }
    // Fake hits cannot miss because they're not actually hits
    if (!isAttack || skillFlags.fakeHit) {
      output.AccuracyHitChance = 100;
    } else {
      const enemyEvasion = m_max(round(calcLib.val(enemyDB, 'Evasion')), 0);
      const hitChanceMod = calcLib.mod(skillModList, cfg, 'HitChance');
      const cannotBeEvaded = skillModList.Flag(cfg, 'CannotBeEvaded') || truthy(skillData.cannotBeEvaded) || (truthy(env.mode_effective) && enemyDB.Flag(undefined, 'CannotEvade'));
      output.AccuracyHitChance = cannotBeEvaded ? 100 : hitChance(enemyEvasion, accuracyVsEnemy) * hitChanceMod;
      // Accounting for mods that enable "Chance to hit with Attacks can exceed 100%"
      const exceedsHitChance = skillModList.Flag(cfg, 'Condition:HitChanceCanExceed100') && truthy(hitChance(enemyEvasion, (m_floor(accuracyVsEnemyBase * accuracyPenalties['accuracyPenalty' + distances[0] + 'm'])) * hitChanceMod)); // Check for flag and at least 100% hit chance at minimum distance
      output.AccuracyHitChanceUncapped = exceedsHitChance && m_max(hitChance(enemyEvasion, accuracyVsEnemy, true) * calcLib.mod(skillModList, cfg, 'HitChance'), output.AccuracyHitChance); // keep higher chance in case of "CannotBeEvaded"
      const handCondition = (pass.label === 'Off Hand') ? 'OffHandAttack' : 'MainHandAttack';
      if (exceedsHitChance && output.AccuracyHitChanceUncapped - 100 > 0) {
        skillModList.NewMod('Multiplier:ExcessHitChance', 'BASE', round(output.AccuracyHitChanceUncapped - 100, 2), 'HitChanceCanExceed100', { type: 'Condition', var: handCondition });
      }
      if (breakdown) {
        breakdown.AccuracyHitChance = [
          'Enemy level: ' + str(env.enemyLevel) + (truthy(env.configInput.enemyLevel) ? ' ^8(overridden from the Configuration tab' : ' ^8(can be overridden in the Configuration tab)'),
          'Enemy evasion: ' + str(enemyEvasion),
          '',
          'Approximate hit chance at:',
        ];
        // Calculating individual hit chances at different distances
        const hitChances: any[] = [];
        hitChances[0] = { distance: enemyDistance };
        const buffers = {
          dist: ['     ', '   ', '  ', ''], // these define the number of required spaces based on string length to have the numbers aligned (it's not a simple length * x due to linting that happens later)
          chance: ['    ', '  ', ''],
        };
        for (const distance of distances) { // put distance values in order, incl. config value
          if (distance < hitChances[hitChances.length - 1].distance) {
            hitChances.splice(hitChances.length - 1, 0, { distance: distance });
          } else if (distance > hitChances[hitChances.length - 1].distance) {
            hitChances.push({ distance: distance });
          }
        }
        for (const entry of hitChances) {
          entry.adjustedAccuracy = (entry.distance === enemyDistance) ? accuracyVsEnemy : m_floor(accuracyVsEnemyBase * (noAccuracyDistancePenalty ? 1 : accuracyPenalties['accuracyPenalty' + entry.distance + 'm'])); // checking here for noAccuracyDistancePenalty again because it's otherwise only used to calculate accuracyVsEnemy, which uses the config distance value
          entry.capped = (entry.distance === enemyDistance) ? output.AccuracyHitChance : cannotBeEvaded ? 100 : m_max(hitChance(enemyEvasion, entry.adjustedAccuracy) * hitChanceMod);
          entry.uncapped = exceedsHitChance && m_max(hitChance(enemyEvasion, entry.adjustedAccuracy, true) * hitChanceMod, entry.capped); // compare to capped to account for cannotBeEvaded
          entry.excess = exceedsHitChance && entry.uncapped > 100 && entry.uncapped - entry.capped;
          entry.distBuffer = buffers.dist[str(entry.distance).length - 1] ?? ''; // buffer defines the number of spaces needed to align the output numbers
          entry.cappedBuffer = buffers.chance[str(entry.capped).length - 1] ?? '';
          entry.excessText = truthy(entry.excess) ? ' ^8(+' + (buffers.chance[str(entry.excess).length] ?? '') + str(entry.excess) + '%)' : '';
          entry.config = (entry.distance === enemyDistance) ? ' ^8(current config)' : '';
          breakdown.AccuracyHitChance.push(entry.distBuffer + str(entry.distance) + 'm: ' + entry.cappedBuffer + str(entry.capped) + '%' + entry.excessText + entry.config);
        }
        // Add note for uncapped hit chance / "Chance to hit with Attacks can exceed 100%"
        if (exceedsHitChance) {
          breakdown.AccuracyHitChance.push(''); // empty line for better readability
          breakdown.AccuracyHitChance.push('^8Note: Your hit chance can exceed 100%.\nExcess values are shown as (+x%)');
          breakdown.AccuracyHitChance.push(''); // empty line for better readability
        }
      }
    }
    // enemy block chance
    output.enemyBlockChance = m_max(m_min((enemyDB.Sum('BASE', cfg, 'BlockChance') ?? 0), 100) - skillModList.Sum('BASE', cfg, 'reduceEnemyBlock'), 0);
    if ((enemyDB.Flag(undefined, 'CannotBlockAttacks') && isAttack) || skillFlags.fakeHit) {
      output.enemyBlockChance = 0;
    }

    output.HitChance = output.AccuracyHitChance * (1 - output.enemyBlockChance / 100);
    if (output.enemyBlockChance > 0 && !isAttack) {
      globalOutput.enemyHasSpellBlock = true;
    }
    if (breakdown && output.enemyBlockChance > 0) {
      if (output.AccuracyHitChance < 100) {
        breakdown.HitChance = [
          'Accuracy Hit Chance: ' + str(output.AccuracyHitChance) + '%',
          'Enemy Block Chance: ' + str(output.enemyBlockChance) + '%',
          'Approximate hit chance: ' + str(output.HitChance) + '%',
        ];
      } else {
        breakdown.HitChance = [
          'Enemy Block Chance: ' + str(output.enemyBlockChance) + '%',
          'Approximate hit chance: ' + str(output.HitChance) + '%',
        ];
      }
    }

    // Check Precise Technique Keystone condition per pass as MH/OH might have different values
    const condName = pass.label.replace(/ /g, '') + 'AccRatingHigherThanMaxLife';
    skillModList.conditions[condName] = (output.Accuracy ?? 0) > env.player.output.Life;

    // Calculate attack/cast speed
    if (activeSkill.activeEffect.grantedEffect.castTime === 0 && !truthy(skillData.castTimeOverride) && !truthy(skillData.triggered)) {
      output.Time = 0;
      output.Speed = 0;
    } else if (truthy(skillData.timeOverride)) {
      output.Time = skillData.timeOverride;
      output.Speed = 1 / output.Time;
    } else if (truthy(skillData.fixedCastTime)) {
      output.Time = activeSkill.activeEffect.grantedEffect.castTime;
      output.Speed = 1 / output.Time;
    } else if (truthy(skillData.triggerTime) && truthy(skillData.triggered)) {
      const activeSkillsLinked = skillModList.Sum('BASE', cfg, 'ActiveSkillsLinkedToTrigger');
      if (activeSkillsLinked > 0) {
        output.Time = skillData.triggerTime / (1 + skillModList.Sum('INC', cfg, 'CooldownRecovery') / 100) * activeSkillsLinked;
      } else {
        output.Time = skillData.triggerTime / (1 + skillModList.Sum('INC', cfg, 'CooldownRecovery') / 100);
      }
      output.TriggerTime = output.Time;
      output.Speed = 1 / output.Time;
    } else if (truthy(skillData.triggerRate) && truthy(skillData.triggered)) {
      output.Time = 1 / skillData.triggerRate;
      output.TriggerTime = output.Time;
      output.Speed = skillData.triggerRate;
      skillData.showAverage = false;
    } else {
      let baseTime: number;
      if (isAttack) {
        // The game feeds the gem's attack speed multiplier into active_skill_attack_speed_+%_final, so the two add
        const attackSpeedMultiplier = (skillData.attackSpeedMultiplier ?? 0) + (skillData.attackSpeedFinal ?? 0);
        if (attackSpeedMultiplier !== 0 && truthy(source.AttackRate)) {
          source.AttackRate = source.AttackRate * (1 + attackSpeedMultiplier / 100);
        }
        // Some skills add a flat amount to the weapon's base attack time; the skill's attack speed multiplier applies to the total
        const additionalAttackTime = (skillData.additionalAttackTime ?? 0) / (1 + attackSpeedMultiplier / 100);
        if (truthy(skillData.castTimeOverridesAttackTime)) {
          // Skill is overriding weapon attack speed
          baseTime = skillData.castTimeOverride ?? activeSkill.activeEffect.grantedEffect.castTime / (1 + (source.AttackSpeedInc ?? 0) / 100);
        } else if (calcLib.mod(skillModList, skillCfg, 'SkillAttackTime') > 0) {
          baseTime = (1 / (source.AttackRate ?? 1) + additionalAttackTime + skillModList.Sum('BASE', cfg, 'Speed')) * calcLib.mod(skillModList, skillCfg, 'SkillAttackTime');
        } else {
          baseTime = 1 / (source.AttackRate ?? 1) + additionalAttackTime + skillModList.Sum('BASE', cfg, 'Speed');
        }
      } else {
        baseTime = (skillData.castTimeOverride ?? activeSkill.activeEffect.grantedEffect.castTime ?? 1) + skillModList.Sum('BASE', cfg, 'Speed');
      }
      const more = skillModList.More(cfg, 'Speed');
      output.Repeats = globalOutput.Repeats ?? 1;

      // Calculates the max number of trauma stacks you can sustain
      if (skillModList.Flag(undefined, 'HasTrauma')) {
        const effectiveAttackRateCap = data.misc.ServerTickRate * output.Repeats;
        const duration = skillModList.Sum('BASE', cfg, 'TraumaDuration') * calcLib.mod(skillModList, skillCfg, 'Duration');
        const traumaPerAttack = 1 + m_min(skillModList.Sum('BASE', cfg, 'ExtraTrauma'), 100) / 100;
        const incAttackSpeedPerTrauma = skillModList.Sum('INC', skillCfg, 'SpeedPerTrauma');
        // compute trauma using an exact form.
        const configTrauma = skillModList.Sum('BASE', skillCfg, 'Multiplier:TraumaStacks');
        const inc = skillModList.Sum('INC', cfg, 'Speed') - incAttackSpeedPerTrauma * configTrauma; // remove trauma attack speed added by config.
        const attackSpeedBeforeInc = 1 / baseTime * globalOutput.ActionSpeedMod * more;
        const incAttackSpeedPerTraumaCap = (effectiveAttackRateCap - attackSpeedBeforeInc * (1 + inc / 100)) / attackSpeedBeforeInc * 100;
        const traumaRateBeforeInc = traumaPerAttack * (output.HitChance / 100) * attackSpeedBeforeInc / output.Repeats;
        let trauma = traumaRateBeforeInc * (1 + inc / 100) / (1 / duration - traumaRateBeforeInc * incAttackSpeedPerTrauma / 100);
        const traumaBreakdown = trauma;
        let invalid = false;
        if (trauma < 0 || incAttackSpeedPerTrauma * trauma > incAttackSpeedPerTraumaCap) { // invalid long term trauma generation as maximum attack rate is once per tick.
          trauma = traumaPerAttack * (output.HitChance / 100) * effectiveAttackRateCap / output.Repeats * duration;
          invalid = true;
        }
        if (skillFlags.bothWeaponAttack) { // halve trauma rate when dual wielding so pass 2 doesn't double your trauma rate
          trauma = trauma / 2;
        }
        skillModList.NewMod('Multiplier:SustainableTraumaStacks', 'BASE', trauma, 'Maximum Sustainable Trauma Stacks');
        if (breakdown) {
          storedSustainedTraumaBreakdown = [];
          if (incAttackSpeedPerTrauma === 0) {
            breakdown.multiChain(storedSustainedTraumaBreakdown, chain({
              label: 'Trauma',
              base: ['%.2f ^8(attack speed)', attackSpeedBeforeInc * (1 + inc / 100)],
              noTotal: true,
            },
              ['%.2f ^8(trauma per attack)', traumaPerAttack],
              ['%.2f ^8(chance to hit)', (output.HitChance / 100)],
              ['%.2f ^8(duration)', duration],
            ));
            if (output.Repeats !== 1) {
              storedSustainedTraumaBreakdown.push(s_format('/ %.2f ^8(repeats)', output.Repeats));
            }
          } else {
            breakdown.multiChain(storedSustainedTraumaBreakdown, chain({
              label: 'Attack Speed before increased Attack Speed',
              base: ['%.2f ^8(base)', 1 / baseTime],
              total: s_format('= %.2f ^8attacks per second', attackSpeedBeforeInc),
            },
              ['%.2f ^8(more/less)', more],
              ['%.2f ^8(action speed modifier)', globalOutput.ActionSpeedMod],
            ));
            storedSustainedTraumaBreakdown.push('');
            breakdown.multiChain(storedSustainedTraumaBreakdown, chain({
              label: 'Trauma per second before increased Attack Speed',
              base: ['%.2f ^8(base)', attackSpeedBeforeInc],
              noTotal: true,
            },
              ['%.2f ^8(trauma per attack)', traumaPerAttack],
              ['%.2f ^8(chance to hit)', (output.HitChance / 100)],
            ));
            if (output.Repeats !== 1) {
              storedSustainedTraumaBreakdown.push(s_format('/ %.2f ^8(repeats)', output.Repeats));
            }
            storedSustainedTraumaBreakdown.push(s_format('= %.2f ^8trauma per second', traumaRateBeforeInc));
            storedSustainedTraumaBreakdown.push('');
            storedSustainedTraumaBreakdown.push('Trauma');
            storedSustainedTraumaBreakdown.push(s_format('%.2f ^8(base)', traumaRateBeforeInc));
            storedSustainedTraumaBreakdown.push(s_format('x %.2f ^8(increased/reduced)', (1 + inc / 100)));
            storedSustainedTraumaBreakdown.push(s_format('/ %.4f ^8(1 / duration - trauma per second * increased attack speed per trauma / 100)', (1 / duration - traumaRateBeforeInc * incAttackSpeedPerTrauma / 100)));
          }
          storedSustainedTraumaBreakdown.push(s_format('= ' + (invalid ? colorCodes.NEGATIVE : '') + '%d ^8trauma', traumaBreakdown));
          if (invalid) {
            storedSustainedTraumaBreakdown.push('');
            storedSustainedTraumaBreakdown.push('Attack Speed exceeds cap; Recalculating');
            breakdown.multiChain(storedSustainedTraumaBreakdown, chain({
              base: ['%.2f ^8(base)', effectiveAttackRateCap],
              noTotal: true,
            },
              ['%.2f ^8(trauma per attack)', traumaPerAttack],
              ['%.2f ^8(chance to hit)', (output.HitChance / 100)],
              ['%.2f ^8(duration)', (duration)],
            ));
            if (output.Repeats !== 1) {
              storedSustainedTraumaBreakdown.push(s_format('/ %.2f ^8(repeats)', output.Repeats));
            }
            storedSustainedTraumaBreakdown.push(s_format('= %d ^8trauma', trauma));
          }
        }
      }
      if (skillModList.Sum('BASE', skillCfg, 'Multiplier:TraumaStacks') === 0) {
        skillModList.NewMod('Multiplier:TraumaStacks', 'BASE', skillModList.Sum('BASE', skillCfg, 'Multiplier:SustainableTraumaStacks'), 'Maximum Sustainable Trauma Stacks');
      }
      const inc = skillModList.Sum('INC', cfg, 'Speed');

      if (skillFlags.warcry) {
        output.Speed = 1 / output.WarcryCastTime;
      } else {
        output.Speed = 1 / (baseTime / round((1 + inc / 100) * more, 2) + skillModList.Sum('BASE', cfg, 'TotalAttackTime') + skillModList.Sum('BASE', cfg, 'TotalCastTime'));

      }
      output.CastRate = output.Speed;
      if (skillFlags.selfCast) {
        // Self-cast skill; apply action speed
        output.Speed = output.Speed * globalOutput.ActionSpeedMod;
        output.CastRate = output.Speed;
      }
      if (truthy(skillData.channelTimeMultiplier)) {
        const minTime = skillData.minChannelTime ?? 0;
        let channelTime = output.Speed;
        if (truthy(skillData.channelTimeOverride)) {
          channelTime = 1 / skillData.channelTimeOverride;
        }
        output.ChannelTime = m_max(skillData.channelTimeMultiplier / channelTime, minTime);
        output.ChannelSpeed = output.Speed ?? output.Time;
      }
      if (skillFlags.totem) {
        // Totem skill. Apply action speed
        const totemActionSpeed = 1 + (modDB.Sum('INC', undefined, 'TotemActionSpeed') / 100);
        output.TotemActionSpeed = totemActionSpeed;
        output.Speed = output.Speed * totemActionSpeed;
        output.CastRate = output.Speed;
      }
      if (truthy(globalOutput.Cooldown)) {
        output.Cooldown = globalOutput.Cooldown;
        if (!skillModList.Flag(skillCfg, 'CooldownDoesNotLimitSkillSpeed')) {
          output.Speed = m_min(output.Speed, 1 / output.Cooldown * output.Repeats);
        }
      }
      if ((truthy(output.Cooldown) && skillFlags.selfCast) || truthy(skillData.maxHitRatePerEnemy) || truthy(skillData.hitTimeOverride) || truthy(skillData.hitRateLimitedByDetonation)) {
        skillFlags.notAverage = true;
        skillFlags.showAverage = false;
        skillData.showAverage = false;
      }
      if (!activeSkill.skillTypes[SkillType.Channel]) {
        output.Speed = m_min(output.Speed, data.misc.ServerTickRate * output.Repeats);
      }
      // Crossbows: Adjust attack speed values for Crossbow skills that need to reload
      if (truthy(skillData.reloadTime) && skillData.reloadTime > 0) {
        output.FiringRate = output.Speed;
        output.BoltCount = skillData.boltCount;
        output.EffectiveBoltCount = output.BoltCount;
        output.ChanceToNotConsumeAmmo = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'ChanceToNotConsumeAmmo');
        output.ChanceToReloadInstantly = m_min(activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'InstantReloadChance'), 100);
        if (output.ChanceToNotConsumeAmmo > 0) {
          if (output.ChanceToNotConsumeAmmo < 100) {
            output.EffectiveBoltCount = output.BoltCount / (1 - (output.ChanceToNotConsumeAmmo / 100));
          } else {
            output.EffectiveBoltCount = 1 / 0; // apparently division by zero is handled as "infinite" just fine
          }
        }
        output.TotalFiringTime = 1 / output.FiringRate * ((output.ChanceToNotConsumeAmmo >= 100) ? 0 : output.EffectiveBoltCount);
        output.ReloadRate = 1 / skillData.reloadTime;
        output.ReloadTime = skillData.reloadTime;
        output.EffectiveReloadTime = output.ReloadTime * (1 - output.ChanceToReloadInstantly / 100);
        output.Speed = (output.ChanceToNotConsumeAmmo >= 100) ? output.FiringRate : (1 / ((output.TotalFiringTime + output.EffectiveReloadTime) / (output.EffectiveBoltCount)));

        // Average bolts reloaded past 4/8 second windows for purposes of calculating Fresh/Rapid Clip support damage bonus
        const boltsReloadedPastFourSeconds = skillModList.Override({ source: 'Config' }, 'Multiplier:BoltsReloadedPastFourSeconds') ?? ((output.ChanceToNotConsumeAmmo >= 100) ? 0 : (output.BoltCount * 4 / (output.TotalFiringTime + output.EffectiveReloadTime))); // assume 0 bolts reloaded when none are consumed
        const boltsReloadedPastEightSeconds = skillModList.Override({ source: 'Config' }, 'Multiplier:BoltsReloadedPastEightSeconds') ?? ((output.ChanceToNotConsumeAmmo >= 100) ? 0 : (output.BoltCount * 8 / (output.TotalFiringTime + output.EffectiveReloadTime))); // assume 0 bolts reloaded when none are consumed
        if (boltsReloadedPastFourSeconds > 0) {
          skillModList.ReplaceMod('Multiplier:BoltsReloadedPastFourSeconds', 'BASE', boltsReloadedPastFourSeconds, activeSkill.activeEffect.grantedEffect.name);
        }
        if (boltsReloadedPastEightSeconds > 0) {
          skillModList.ReplaceMod('Multiplier:BoltsReloadedPastEightSeconds', 'BASE', boltsReloadedPastEightSeconds, activeSkill.activeEffect.grantedEffect.name);
        }
      }
      if (output.Speed === 0) {
        output.Time = 0;
      } else {
        output.Time = 1 / output.Speed;
      }
      if (breakdown) {
        breakdown.Speed = [];
        breakdown.multiChain(breakdown.Speed, chain({
          base: ['%.2f ^8(base)', 1 / baseTime],
          total: s_format('= %.2f ^8casts per second', output.CastRate),
        },
          ['%.2f ^8(increased/reduced)', 1 + inc / 100],
          ['%.2f ^8(more/less)', more],
          ['%.2f ^8(action speed modifier)', (skillFlags.totem ? output.TotemActionSpeed : undefined) ?? (skillFlags.selfCast ? globalOutput.ActionSpeedMod : undefined) ?? 1],
        ));
        // Crossbows: adjust breakdown to account for effect of reload time, bolt count, etc.
        // note: if we are ever allowed to dual wield crossbows, this will need to be adjusted
        // TODO: properly reflect effects of "SkillAttackTime" mods in the breakdown. (This is also not currently done in the standard breakdown.Speed calculation)
        if (truthy(output.ReloadTime) && truthy(source.ReloadTime)) {
          globalBreakdown.FiringRate = [];
          breakdown.multiChain(globalBreakdown.FiringRate, chain({
            base: ['%.2f ^8(base)', 1 / baseTime],
            total: s_format('= %.2f ^8bolts per second', output.FiringRate),
          },
            ['%.2f ^8(increased/reduced)', 1 + inc / 100],
            ['%.2f ^8(more/less)', more],
            ['%.2f ^8(action speed modifier)', (skillFlags.totem ? output.TotemActionSpeed : undefined) ?? (skillFlags.selfCast ? globalOutput.ActionSpeedMod : undefined) ?? 1], // currently no way fir standard crossbow skills to be used by totems, but leaving it in for future compatibility
          ));

          globalBreakdown.TotalFiringTime = [];
          globalBreakdown.TotalFiringTime.push(s_format('  1.00s / %.2f ^8(firing rate)', output.FiringRate));
          globalBreakdown.TotalFiringTime.push(s_format('= %.2fs ^8(time per bolt)', 1 / output.FiringRate));
          globalBreakdown.TotalFiringTime.push(s_format('\n'));
          globalBreakdown.TotalFiringTime.push(s_format('  %.2fs ^8(time per bolt)', 1 / output.FiringRate));
          globalBreakdown.TotalFiringTime.push(s_format('x %.2f ^8(eff. bolt count)', output.EffectiveBoltCount));
          globalBreakdown.TotalFiringTime.push(s_format('= %.2fs ^8(total firing time)', output.TotalFiringTime));

          globalBreakdown.ReloadTime = [];
          const baseReloadTime = source.ReloadTime;
          const incReloadSpeed = skillModList.Sum('INC', skillCfg, 'ReloadSpeed');
          const moreReloadSpeed = skillModList.More(skillCfg, 'ReloadSpeed');
          globalBreakdown.ReloadTime.push(s_format('  1.00s / %.2f ^8(base reload time)', baseReloadTime));
          globalBreakdown.ReloadTime.push(s_format('= %.2f ^8(base reload rate)', 1 / baseReloadTime));
          globalBreakdown.ReloadTime.push(s_format('\n'));
          globalBreakdown.ReloadTime.push(s_format('^8Note: modifiers to attack speed also affect reload speed'));
          globalBreakdown.ReloadTime.push(s_format('x %.2f ^8(increased/reduced)', 1 + (incReloadSpeed / 100) + (inc / 100)));
          globalBreakdown.ReloadTime.push(s_format('x %.2f ^8(more/less)', 1 * moreReloadSpeed * more));
          globalBreakdown.ReloadTime.push(s_format('= %.2f ^8(reload rate)', output.ReloadRate));
          globalBreakdown.ReloadTime.push(s_format('\n'));
          globalBreakdown.ReloadTime.push(s_format('   1.00s / %.2f ^8(reload rate)', output.ReloadRate));
          globalBreakdown.ReloadTime.push(s_format('= %.2fs ^8(reload time)', output.ReloadTime));

          breakdown.Speed = [];
          breakdown.Speed.push(s_format('  %.2fs ^8(total firing time)', output.TotalFiringTime));
          breakdown.Speed.push(s_format('+ %.2fs ^8(eff. reload time)', output.EffectiveReloadTime));
          breakdown.Speed.push(s_format('= %.2fs ^8(total attack time)', output.TotalFiringTime + output.EffectiveReloadTime));
          breakdown.Speed.push(s_format('\n'));
          breakdown.Speed.push(s_format('  %.2fs ^8(total attack time)', output.TotalFiringTime + output.EffectiveReloadTime));
          breakdown.Speed.push(s_format('/ %.2f ^8(eff. bolt count)', output.EffectiveBoltCount));
          breakdown.Speed.push(s_format('= %.2fs ^8(eff. attack time)', 1 / output.Speed));
          breakdown.Speed.push(s_format('\n'));
          breakdown.Speed.push(s_format(' 1 / %.2fs ^8(eff. attack time)', 1 / output.Speed));
          breakdown.Speed.push(s_format('= %.2f ^8(eff. attack rate)', output.Speed));
        }
        // Cooldown:
        if (truthy(output.Cooldown) && (1 / output.Cooldown) < output.CastRate && !skillModList.Flag(skillCfg, 'CooldownDoesNotLimitSkillSpeed')) {
          breakdown.Speed.push(s_format('\n'));
          breakdown.Speed.push(s_format('1 / %.2f ^8(skill cooldown)', output.Cooldown));
          if (output.Repeats > 1) {
            breakdown.Speed.push(s_format('x %d ^8(repeat count)', output.Repeats));
          }
          breakdown.Speed.push(s_format('= %.2f ^8(casts per second)', output.Repeats / output.Cooldown));
          breakdown.Speed.push(s_format('\n'));
          breakdown.Speed.push(s_format('= %.2f ^8(lower of cast rates)', output.Speed));
        }
      }
      if (breakdown && calcLib.mod(skillModList, skillCfg, 'SkillAttackTime') > 0) {
        breakdown.Time = [];
        breakdown.multiChain(breakdown.Time, chain({
          base: ['%.2f ^8(base)', 1 / (output.Speed * calcLib.mod(skillModList, skillCfg, 'SkillAttackTime'))],
          total: s_format('= %.2f ^8seconds per attack', output.Time),
        },
          ['%.2f ^8(total modifier)', calcLib.mod(skillModList, skillCfg, 'SkillAttackTime')],
        ));
      }

    }
    if (truthy(output.PlagueBearerStored)) {
      const useRate = output.Speed;
      const chargeRate = truthy(output.PlagueBearerChargeTime) ? 1 / output.PlagueBearerChargeTime : 0;
      output.Speed = m_min(useRate, chargeRate);
      output.Time = output.Speed > 0 ? 1 / output.Speed : 0;
      if (breakdown) {
        breakdown.Speed = [
          s_format('%.3f ^8(maximum uses per second)', useRate),
          s_format('%.3f ^8(full charges per second)', chargeRate),
          s_format('= %.3f ^8(full releases per second, limited by the lower rate)', output.Speed),
        ];
      }
    }
    if ((truthy(skillData.hitTimeOverride) && !truthy(skillData.triggeredOnDeath)) || truthy(skillData.maxHitRatePerEnemy)) {
      // checks if skill has a max hit rate per enemy and adjust hitTimeOverride
      if (truthy(skillData.maxHitRatePerEnemy) && !truthy(skillData.hitTimeOverride)) {
        skillData.hitTimeOverride = skillData.maxHitRatePerEnemy;
      } else if (truthy(skillData.maxHitRatePerEnemy) && skillData.hitTimeOverride < skillData.maxHitRatePerEnemy) {
        skillData.hitTimeOverride = skillData.maxHitRatePerEnemy;
      }
      output.HitTime = skillData.hitTimeOverride;
      output.HitSpeed = 1 / output.HitTime;
      // Brands always have hitTimeOverride
      if (skillFlags.brand && !skillModList.Flag(undefined, 'UnlimitedBrandDuration')) {
        output.BrandTicks = m_floor(output.Duration * output.HitSpeed);
      }
    } else if (truthy(skillData.hitRateLimitedByDetonation) && truthy(output.Time) && (globalOutput.DetonationTime ?? 0) > 0 && (globalOutput.ActiveEarthquakeLimit ?? 0) > 0 && !truthy(skillData.triggeredOnDeath)) {
      // Each use creates a patch that hits once when it detonates, and none while the limit of patches is reached
      // (e.g. Earthquake's Aftershock), so the hit rate is capped at limit / detonation time
      output.HitTime = m_max(output.Time, globalOutput.DetonationTime / globalOutput.ActiveEarthquakeLimit);
      output.HitSpeed = 1 / output.HitTime;
    } else if (truthy(skillData.hitTimeMultiplier) && truthy(output.Time) && !truthy(skillData.triggeredOnDeath)) {
      output.HitTime = output.Time * skillData.hitTimeMultiplier;
      if (skillFlags.channelRelease && truthy(skillData.minChannelTime)) {
        output.HitTime = m_max(output.HitTime, skillData.minChannelTime);
      }
      if (truthy(output.Cooldown) && truthy(skillData.triggered)) {
        output.HitSpeed = 1 / (m_max(output.HitTime, output.Cooldown));
      } else if (truthy(output.Cooldown) && !skillFlags.channelRelease) {
        output.HitSpeed = 1 / (output.HitTime + output.Cooldown);
      } else {
        output.HitSpeed = 1 / output.HitTime;
      }
    }
  }
  // Other Misc DPS multipliers (like custom source)
  if (env.configInput.repeatMode === 'FINAL' || skillModList.Flag(undefined, 'OnlyFinalRepeat')) {
    skillModList.NewMod('DPS', 'MORE', -100 / (output.Repeats ?? 1), 'Only Final Repeat');
  }
  if (skillModList.Flag(undefined, 'TriggeredBySnipe')) {
    skillFlags.channelRelease = true;
  }
  if (breakdown) {
    breakdown.SustainableTrauma = storedSustainedTraumaBreakdown;
  }
  output.SustainableTrauma = skillModList.Flag(undefined, 'HasTrauma') && skillModList.Sum('BASE', skillCfg, 'Multiplier:SustainableTraumaStacks');
  // Mantra of Flames buff count
  // (the Lua passes `cfg` here, which is not a local at this point, so the question is asked without one)
  modDB.multipliers['BuffOnSelf'] = (modDB.multipliers['BuffOnSelf'] ?? 0) + skillModList.Sum('BASE', undefined, 'Multiplier:TraumaStacks');
  modDB.multipliers['BuffOnSelf'] = (modDB.multipliers['BuffOnSelf'] ?? 0) + skillModList.Sum('BASE', undefined, 'Multiplier:VoltaxicWaitingStages');
  if (isAttack) {
    // Combine hit chance and attack speed
    combineStat('AccuracyHitChance', 'AVERAGE');
    combineStat('HitChance', 'AVERAGE');
    combineStat('AccuracyHitChanceUncapped', 'AVERAGE');
    combineStat('Speed', 'HARMONICMEAN');
    combineStat('HitSpeed', 'OR');
    combineStat('HitTime', 'OR');
    combineStat('TriggerTime', 'OR');
    if (output.Speed === 0) {
      output.Time = 0;
    } else {
      output.Time = 1 / output.Speed;
    }

    if (output.Time > 1) {
      modDB.NewMod('Condition:OneSecondAttackTime', 'FLAG', true);
    }
    if (skillModList.Flag(undefined, 'UseOffhandAttackSpeed')) {
      output.Speed = output.OffHand.Speed;
      output.Time = output.OffHand.Time;
      if (breakdown) {
        breakdown.Speed = [
          'Use Offhand Weapon Attack Speed:',
          s_format('= %.2f', output.Speed),
        ];
      }
    } else if (skillFlags.bothWeaponAttack) {
      if (breakdown) {
        if (truthy(skillData.combinesHitsWhenDualWielding)) {
          breakdown.Speed = [
            'Combined hit from both weapons:',
            s_format('1 / (1 / %.2f + 1 / %.2f)', output.MainHand.Speed, output.OffHand.Speed),
            s_format('= %.2f', output.Speed),
          ];
        } else if (truthy(skillData.doubleHitsWhenDualWielding)) {
          breakdown.Speed = [
            'Simultaneous hits from each weapon:',
            s_format('2 / (1 / %.2f + 1 / %.2f)', output.MainHand.Speed, output.OffHand.Speed),
            s_format('%.2f ^8(hits twice per attack)', output.Speed),
            s_format('= %.2f', output.Speed),
          ];
        } else {
          breakdown.Speed = [
            'Alternating both weapons:',
            s_format('2 / (1 / %.2f + 1 / %.2f)', output.MainHand.Speed, output.OffHand.Speed),
            s_format('= %.2f', output.Speed),
          ];
        }
      }
    }
    if (truthy(skillData.channelTimeMultiplier)) {
      const minTime = skillData.minChannelTime ?? 0;
      let channelTime = output.Speed;
      if (truthy(skillData.channelTimeOverride)) {
        channelTime = 1 / skillData.channelTimeOverride;
      }
      output.ChannelTime = m_max(skillData.channelTimeMultiplier / channelTime, minTime);
      output.ChannelSpeed = output.Speed ?? output.Time;
    }
    if (breakdown) {
      if (skillFlags.bothWeaponAttack) {
        breakdown.HitChance = [
          'Both weapons:',
          s_format('%.2f%% ^8(main hand)', output.MainHand.HitChance),
          s_format('%.2f%% ^8(off hand)', output.OffHand.HitChance),
          s_format('= %.2f%% ^8(average)', output.HitChance),
        ];
      } else {
        const handBreakdown = (skillFlags.weapon1Attack ? breakdown.MainHand : undefined) ?? breakdown.OffHand;
        breakdown.HitChance = handBreakdown.HitChance ?? handBreakdown.AccuracyHitChance;
        breakdown.Speed = breakdown.Speed ?? handBreakdown.Speed;
      }
    }
    if (truthy(skillData.hitTimeOverride) && !truthy(skillData.triggeredOnDeath)) {
      output.HitTime = skillData.hitTimeOverride;
      output.HitSpeed = 1 / output.HitTime;
    } else if (truthy(skillData.hitRateLimitedByDetonation) && truthy(output.Time) && (output.DetonationTime ?? 0) > 0 && (output.ActiveEarthquakeLimit ?? 0) > 0 && !truthy(skillData.triggeredOnDeath)) {
      // Recompute from the combined attack time of both weapons when dual wielding
      output.HitTime = m_max(output.Time, output.DetonationTime / output.ActiveEarthquakeLimit);
      output.HitSpeed = 1 / output.HitTime;
    } else if (truthy(skillData.timeOverride) && !truthy(skillData.triggeredOnDeath)) {
      output.Time = skillData.timeOverride;
    } else if (truthy(skillData.hitTimeMultiplier) && truthy(output.Time) && !truthy(skillData.triggeredOnDeath)) {
      output.HitTime = output.Time * skillData.hitTimeMultiplier;
      if (skillFlags.channelRelease && truthy(skillData.minChannelTime)) {
        output.HitTime = m_max(output.HitTime, skillData.minChannelTime);
      }
      if (truthy(output.Cooldown) && truthy(skillData.triggered)) {
        output.HitSpeed = 1 / (m_max(output.HitTime, output.Cooldown));
      } else if (truthy(output.Cooldown)) {
        output.HitSpeed = 1 / (output.HitTime + output.Cooldown);
      } else {
        output.HitSpeed = m_min(1 / output.HitTime, data.misc.ServerTickRate);
      }
    }
  }
  if (breakdown) {
    if (truthy(skillData.channelTimeMultiplier) && truthy(output.Time) && !truthy(skillData.triggeredOnDeath)) {
      breakdown.ChannelTime = [];
      if (truthy(skillData.minChannelTime)) {
        breakdown.ChannelTime.push(s_format('%.2fs ^8(minimum channel time)', skillData.minChannelTime));
        breakdown.ChannelTime.push(s_format(''));
      }
      if (isAttack) {
        breakdown.ChannelTime.push(s_format('%.2f ^8(attack time per stage)', 1 / output.ChannelSpeed));
      } else {
        breakdown.ChannelTime.push(s_format('%.2f ^8(cast time per stage)', 1 / output.ChannelSpeed));
      }
      breakdown.ChannelTime.push(s_format('x %.2f ^8(channel time multiplier)', skillData.channelTimeMultiplier));
      breakdown.ChannelTime.push(s_format('= %.2f', output.ChannelTime));
    }
    if (truthy(skillData.hitTimeOverride) && !truthy(skillData.triggeredOnDeath)) {
      breakdown.HitSpeed = [];
      breakdown.HitSpeed.push(s_format('1 / %.2f ^8(hit time override)', output.HitTime));
      breakdown.HitSpeed.push(s_format('= %.2f', output.HitSpeed));
    } else if (truthy(skillData.hitRateLimitedByDetonation) && truthy(output.HitSpeed) && !truthy(skillData.triggeredOnDeath)) {
      breakdown.HitTime = [];
      breakdown.HitTime.push(s_format('max(%.3f, %.2fs / %d) ^8max(%s time, detonation time / limit)', output.Time, globalOutput.DetonationTime, globalOutput.ActiveEarthquakeLimit, isAttack ? 'attack' : 'cast'));
      breakdown.HitTime.push(s_format('= %.3f', output.HitTime));
      breakdown.HitSpeed = [];
      breakdown.HitSpeed.push(s_format('1 / %.2f ^8(hit time)', output.HitTime));
      breakdown.HitSpeed.push(s_format('= %.2f', output.HitSpeed));
    } else if (truthy(skillData.hitTimeMultiplier) && truthy(output.Time) && !truthy(skillData.triggeredOnDeath)) {
      breakdown.HitTime = [];
      if (m_floor(skillData.hitTimeMultiplier) !== skillData.hitTimeMultiplier) {
        breakdown.HitTime.push(s_format(colorCodes.CUSTOM + 'NOTE: First stage has a %.2fx channel time multiplier', skillData.hitTimeMultiplier - m_floor(skillData.hitTimeMultiplier)));
      }
      if (isAttack) {
        breakdown.HitTime.push(s_format('%.2f ^8(attack time)', output.Time));
      } else {
        breakdown.HitTime.push(s_format('%.2f ^8(cast time)', output.Time));
      }
      breakdown.HitTime.push(s_format('x %.2f ^8(channel time multiplier)', skillData.hitTimeMultiplier));
      breakdown.HitTime.push(s_format('= %.2f', output.HitTime));
      breakdown.HitSpeed = [];
      if (truthy(output.Cooldown) && truthy(skillData.triggered)) {
        breakdown.HitSpeed.push(s_format('1 / min(%.2f, %.2f) ^8min(hit time, cooldown)', output.HitTime, output.Cooldown));
      } else if (truthy(output.Cooldown)) {
        breakdown.HitSpeed.push(s_format('1 / (%.2f + %.2f) ^8(hit time + cooldown)', output.HitTime, output.Cooldown));
      } else {
        breakdown.HitSpeed.push(s_format('1 / %.2f ^8(hit time)', output.HitTime));
      }
      breakdown.HitSpeed.push(s_format('= %.2f', output.HitSpeed));
    }
  }

  // Grab quantity multiplier
  const quantityMultiplier = m_max(activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'QuantityMultiplier'), 1);
  if (quantityMultiplier > 1) {
    output.QuantityMultiplier = quantityMultiplier;
  }

  if (activeSkill.skillTypes[SkillType.UsableWhileMoving]) {
    const inc = skillModList.Sum('INC', skillCfg, 'MovementSpeedPenalty');
    const more = skillModList.More(skillCfg, 'MovementSpeedPenalty');
    const penaltyMod = m_max(0, skillModList.Override(skillCfg, 'MovementSpeedPenalty') ?? (1 + inc / 100) * more);
    const base = calcLib.mod(skillModList, skillCfg, 'SkillMovementSpeed');
    const total = (1 - base) * penaltyMod;
    output.MovementSpeedWhileUsingSkill = (1 - total) * output.MovementSpeedMod;
    output.MovementSpeedWhileUsingSkillPercent = (1 - total) * 100;
    if (breakdown) {
      breakdown.MovementSpeedWhileUsingSkill = [
        'Minimum Movement Speed while using this skill',
        '^8(This is the lowest movement speed you will reach while using this skill,',
        '^8subject to acceleration and deceleration)',
        '',
        s_format('%d%% ^8(movement speed penalty from using skill)', 100 - base * 100),
        s_format('x %.2f) ^8(increased/reduced penalty)', 1 + inc / 100),
        s_format('x %.2f) ^8(more/less penalty)', more),
        s_format('= %.1f%% ^8(movement speed penalty)', 100 - output.MovementSpeedWhileUsingSkillPercent),
        s_format(''),
        s_format('100%% - %.1f%% ^8(100 - movement speed penalty)', 100 - output.MovementSpeedWhileUsingSkillPercent),
        s_format('= %.1f%% ^8(movement speed while casting)', output.MovementSpeedWhileUsingSkillPercent),
      ];
    }
  }

  // dynamic way of calculating the Ancestral Boost from a single source without duplicating the code
  // uptimeOverride: Ancestral Empowerment
  // combinedCalcs: ignore INC AoE as we will run that in calcCombinedAncestralBoost
  function calcAncestralBoost(skillName: string, moreDmg?: number, uptimeOverride?: number, combinedCalcs?: any) {
    globalOutput.CreateWarcryOffensiveCalcSection = true; // labels for the CalcSection
    const skillNameVar = skillName.replace(/ /g, ''); // Fist Of War -> FistOfWar
    const skillNameLabel = skillName.toLowerCase();

    globalOutput[skillNameVar + 'DamageMultiplier'] = moreDmg ?? 1;
    globalOutput[skillNameVar + 'UptimeRatio'] = uptimeOverride ?? m_min((1 / globalOutput.Speed) / globalOutput[skillNameVar + 'Cooldown'], 1) * 100;
    if (globalBreakdown) {
      globalBreakdown[skillNameVar + 'UptimeRatio'] = [
        s_format('min( (1 / %.2f) ^8(second per attack)', globalOutput.Speed),
        s_format('/ %.2f, 1) ^8(' + skillNameLabel + ' cooldown)', truthy(uptimeOverride) ? (1 / globalOutput.Speed / ((uptimeOverride as number) / 100)) : globalOutput[skillNameVar + 'Cooldown']),
        s_format('= %d%%', globalOutput[skillNameVar + 'UptimeRatio']),
      ];
    }
    globalOutput['Avg' + skillNameVar + 'Damage'] = globalOutput[skillNameVar + 'DamageMultiplier'];
    globalOutput['Avg' + skillNameVar + 'DamageEffect'] = 1 + globalOutput['Avg' + skillNameVar + 'Damage'] * (globalOutput[skillNameVar + 'UptimeRatio'] / 100);
    if (globalBreakdown) {
      globalBreakdown['Avg' + skillNameVar + 'DamageEffect'] = [
        s_format('1 + (%.2f ^8(' + skillNameLabel + ' damage multiplier)', globalOutput[skillNameVar + 'DamageMultiplier']),
        s_format('x %.2f) ^8(' + skillNameLabel + ' uptime ratio)', globalOutput[skillNameVar + 'UptimeRatio'] / 100),
        s_format('= %.2f', globalOutput['Avg' + skillNameVar + 'DamageEffect']),
      ];
    }
    globalOutput['Max' + skillNameVar + 'DamageEffect'] = 1 + globalOutput[skillNameVar + 'DamageMultiplier'];
    if (activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
      output[skillNameVar + 'DamageEffect'] = globalOutput['Max' + skillNameVar + 'DamageEffect'];
    } else {
      output[skillNameVar + 'DamageEffect'] = globalOutput['Avg' + skillNameVar + 'DamageEffect'];
    }
    calcAreaOfEffect(skillModList, skillCfg, skillData, skillFlags, globalOutput, globalBreakdown);
    globalOutput.TheoreticalOffensiveWarcryEffect = globalOutput.TheoreticalOffensiveWarcryEffect * globalOutput['Avg' + skillNameVar + 'DamageEffect'];
    globalOutput.TheoreticalMaxOffensiveWarcryEffect = globalOutput.TheoreticalMaxOffensiveWarcryEffect * globalOutput['Max' + skillNameVar + 'DamageEffect'];
  }

  // combine Ancestral Empowerment with other sources of Slam Ancestral Boost, namely Fist of War, when both active
  function calcCombinedAncestralBoost(skillName: string, moreDmg: number | undefined, uptimeOverride: number | undefined, additionalSkillName: string) {
    globalOutput.CreateWarcryOffensiveCalcSection = true; // labels for the CalcSection
    let skillNameVar = skillName.replace(/ /g, ''); // Fist Of War -> FistOfWar
    const skillNameLabel = skillName.toLowerCase();

    globalOutput[skillNameVar + 'DamageMultiplier'] = moreDmg ?? 1;
    // for CalcSections, set the AncestralEmpowerment damage for mod breakdown
    globalOutput[skillNameVar + 'CombinedDamageMultiplier'] = globalOutput[skillNameVar + 'DamageMultiplier'];
    skillNameVar = skillNameVar + 'Combined';
    const additionalSkillNameVar = additionalSkillName.replace(/ /g, '');
    const additionalSkillNameLabel = additionalSkillName.toLowerCase();

    // a lot of these are doubled up because it would be very long lines otherwise and hopefully this helps legibility
    globalOutput[skillNameVar + 'UptimeRatio'] = uptimeOverride ?? m_min((1 / globalOutput.Speed) / globalOutput[skillNameVar + 'Cooldown'], 1) * 100;
    globalOutput[skillNameVar + 'UptimeRatio'] = m_min(globalOutput[skillNameVar + 'UptimeRatio'] + (globalOutput[additionalSkillNameVar + 'UptimeRatio'] ?? 0), 100);
    if (globalBreakdown) {
      globalBreakdown[skillNameVar + 'UptimeRatio'] = [
        s_format('min( (1 / %.2f) ^8(second per attack)', globalOutput.Speed),
        s_format('/ %.2f, 1) ^8(' + skillNameLabel + ' cooldown)', truthy(uptimeOverride) ? (1 / globalOutput.Speed / ((uptimeOverride as number) / 100)) : globalOutput[skillNameVar + 'Cooldown']),
        '+',
        s_format('min( (1 / %.2f) ^8(second per attack)', globalOutput.Speed),
        s_format('/ %.2f, 1) ^8(' + additionalSkillNameLabel + ' cooldown)', globalOutput[additionalSkillNameVar + 'Cooldown']),
        'capped at 100%',
        s_format('= %d%%', globalOutput[skillNameVar + 'UptimeRatio']),
      ];
    }
    globalOutput['Avg' + skillNameVar + 'Damage'] = globalOutput[skillNameVar + 'DamageMultiplier'];
    globalOutput['Avg' + skillNameVar + 'DamageEffect'] = 1 + globalOutput['Avg' + skillNameVar + 'Damage'] * (globalOutput[skillNameVar + 'UptimeRatio'] / 100);
    if (globalBreakdown) {
      globalBreakdown['Avg' + skillNameVar + 'DamageEffect'] = [
        s_format('1 + (%.2f x %.2f) ^8(combined ancestral boost damage multiplier x uptime ratio)', globalOutput[skillNameVar + 'DamageMultiplier'], globalOutput[skillNameVar + 'UptimeRatio'] / 100),
        s_format('= %.2f', globalOutput['Avg' + skillNameVar + 'DamageEffect']),
      ];
    }
    globalOutput['Max' + skillNameVar + 'DamageEffect'] = 1 + globalOutput[skillNameVar + 'DamageMultiplier'];
    if (activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
      output[skillNameVar + 'DamageEffect'] = globalOutput['Max' + skillNameVar + 'DamageEffect'];
    } else {
      output[skillNameVar + 'DamageEffect'] = globalOutput['Avg' + skillNameVar + 'DamageEffect'];
    }
    calcAreaOfEffect(skillModList, skillCfg, skillData, skillFlags, globalOutput, globalBreakdown);
    globalOutput.TheoreticalOffensiveWarcryEffect = globalOutput.TheoreticalOffensiveWarcryEffect * globalOutput['Avg' + skillNameVar + 'DamageEffect'];
    globalOutput.TheoreticalMaxOffensiveWarcryEffect = globalOutput.TheoreticalMaxOffensiveWarcryEffect * globalOutput['Max' + skillNameVar + 'DamageEffect'];
  }
  // Check if player is supposed to ignore a damage type, or if it's ignored on enemy side
  const useThisResist = (cfg: any, damageType: string): boolean => {
    return !skillModList.Flag(cfg, 'Ignore' + damageType + 'Resistance', ...(isElemental[damageType] ? ['IgnoreElementalResistances'] : [])) && !enemyDB.Flag(undefined, 'SelfIgnore' + damageType + 'Resistance');
  };
  // Calculate damage (exerts, crits, ruthless, DPS, etc)
  for (const pass of passList) {
    globalOutput = skillOutput; globalBreakdown = skillBreakdown;
    const source = pass.source;
    const output = pass.output;
    const cfg = pass.cfg;
    const breakdown = pass.breakdown;

    // Exerted Attack members
    const exertedDoubleDamage = env.modDB.Sum('BASE', cfg, 'ExertDoubleDamageChance');
    const exertingWarcryCount = env.modDB.Sum('BASE', undefined, 'Multiplier:EmpoweringWarcryCount');
    const warcryPower = modDB.Override(undefined, 'WarcryPower') ?? m_max((modDB.Sum('BASE', undefined, 'WarcryPower') ?? 0) * (1 + (modDB.Sum('INC', undefined, 'WarcryPower') ?? 0) / 100), (modDB.Sum('BASE', undefined, 'MinimumWarcryPower') ?? 0));
    globalOutput.OffensiveWarcryEffect = 1;
    globalOutput.MaxOffensiveWarcryEffect = 1;
    globalOutput.TheoreticalOffensiveWarcryEffect = 1;
    globalOutput.TheoreticalMaxOffensiveWarcryEffect = 1;
    globalOutput.RallyingHitEffect = 1;
    globalOutput.AilmentWarcryEffect = 1;
    globalOutput.GlobalWarcryUptimeRatio = 0;

    if (truthy(env.mode_buffs)) {
      // Iterative over all the active skills to account for exerted attacks provided by warcries
      if (!activeSkill.skillTypes[(SkillType as any).NeverExertable] && !activeSkill.skillTypes[SkillType.Triggered] && !activeSkill.skillTypes[(SkillType as any).OtherThingUsesSkill] && !activeSkill.skillTypes[SkillType.Retaliation]) {
        for (const value of actor.activeSkillList) {
          if (value.activeEffect.grantedEffect.name === 'Ancestral Cry' && activeSkill.skillTypes[SkillType.MeleeSingleTarget] && !globalOutput.AncestralCryCalculated) {
            globalOutput.AncestralCryDuration = calcSkillDuration(value.skillModList, value.skillCfg, value.skillData, env, enemyDB);
            globalOutput.AncestralCryCooldown = calcSkillCooldown(value.skillModList, value.skillCfg, value.skillData)[0];
            globalOutput.AncestralCryCastTime = calcWarcryCastTime(value.skillModList, value.skillCfg, value.skillData, actor);
            globalOutput.AncestralExertsCount = env.modDB.Sum('BASE', undefined, 'NumAncestralExerts') ?? 0;
            const baseUptimeRatio = m_min((globalOutput.AncestralExertsCount / globalOutput.Speed) / (globalOutput.AncestralCryCooldown + globalOutput.AncestralCryCastTime), 1) * 100;
            const storedUses = value.skillData.storedUses ?? (0 + value.skillModList.Sum('BASE', value.skillCfg, 'AdditionalCooldownUses'));
            globalOutput.AncestralUpTimeRatio = m_min(100, baseUptimeRatio * storedUses);
            globalOutput.GlobalWarcryUptimeRatio = globalOutput.GlobalWarcryUptimeRatio + globalOutput.AncestralUpTimeRatio;
            if (globalBreakdown) {
              globalBreakdown.AncestralUpTimeRatio = [];
              globalBreakdown.AncestralUpTimeRatio.push(s_format('(%d ^8(number of exerts)', globalOutput.AncestralExertsCount));
              globalBreakdown.AncestralUpTimeRatio.push(s_format('/ %.2f) ^8(attacks per second)', globalOutput.Speed));
              if (globalOutput.AncestralCryCastTime > 0) {
                globalBreakdown.AncestralUpTimeRatio.push(s_format('/ (%.2f ^8(warcry cooldown)', globalOutput.AncestralCryCooldown));
                globalBreakdown.AncestralUpTimeRatio.push(s_format('+ %.2f) ^8(warcry casttime)', globalOutput.AncestralCryCastTime));
              } else {
                globalBreakdown.AncestralUpTimeRatio.push(s_format('/ %.2f ^8(average warcry cooldown)', globalOutput.AncestralCryCooldown));
              }
              globalBreakdown.AncestralUpTimeRatio.push(s_format('= %d%%', globalOutput.AncestralUpTimeRatio));
            }
            globalOutput.AncestralCryCalculated = true;
          } else if (value.activeEffect.grantedEffect.name === 'Infernal Cry' && activeSkill.skillTypes[SkillType.Melee] && !globalOutput.InfernalCryCalculated) {
            globalOutput.CreateWarcryOffensiveCalcSection = true;
            globalOutput.InfernalCryDuration = calcSkillDuration(value.skillModList, value.skillCfg, value.skillData, env, enemyDB);
            globalOutput.InfernalCryCooldown = calcSkillCooldown(value.skillModList, value.skillCfg, value.skillData)[0];
            globalOutput.InfernalCryCastTime = calcWarcryCastTime(value.skillModList, value.skillCfg, value.skillData, actor);
            globalOutput.InfernalEmpoweredCount = env.modDB.Sum('BASE', undefined, 'NumInfernalEmpowers') ?? 0;
            const baseUptimeRatio = m_min((globalOutput.InfernalEmpoweredCount / globalOutput.Speed) / (globalOutput.InfernalCryCooldown + globalOutput.InfernalCryCastTime), 1) * 100;
            const storedUses = value.skillData.storedUses ?? (0 + value.skillModList.Sum('BASE', value.skillCfg, 'AdditionalCooldownUses'));
            globalOutput.InfernalCryUptimeRatio = m_min(100, baseUptimeRatio * storedUses);
            globalOutput.GlobalWarcryUptimeRatio = globalOutput.GlobalWarcryUptimeRatio + globalOutput.InfernalCryUptimeRatio;
            if (globalBreakdown) {
              globalBreakdown.InfernalCryUptimeRatio = [];
              globalBreakdown.InfernalCryUptimeRatio.push(s_format('(%.2f ^8(number of empowered)', globalOutput.InfernalEmpoweredCount));
              globalBreakdown.InfernalCryUptimeRatio.push(s_format('/ %.2f) ^8(attacks per second)', globalOutput.Speed));
              if (globalOutput.InfernalCryCastTime > 0) {
                globalBreakdown.InfernalCryUptimeRatio.push(s_format('/ (%.2f ^8(warcry cooldown)', globalOutput.InfernalCryCooldown));
                globalBreakdown.InfernalCryUptimeRatio.push(s_format('+ %.2f) ^8(warcry cast time)', globalOutput.InfernalCryCastTime));
              } else {
                globalBreakdown.InfernalCryUptimeRatio.push(s_format('/ %.2f ^8(average warcry cooldown)', globalOutput.InfernalCryCooldown));
              }
              globalBreakdown.InfernalCryUptimeRatio.push(s_format('= %d%%', globalOutput.InfernalCryUptimeRatio));
            }
            const infernalGainAsFire = modDB.Sum('BASE', undefined, 'InfernalExtraFireDamage');
            if (infernalGainAsFire > 0) {
              const infernalUptime = activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit') ? 100 : globalOutput.InfernalCryUptimeRatio;
              skillModList.NewMod('DamageGainAsFire', 'BASE', infernalGainAsFire * infernalUptime / 100, 'Uptime Scaled Infernal Cry', ModFlag.Melee);
            }
            globalOutput.InfernalCryCalculated = true;
          } else if (value.activeEffect.grantedEffect.name === 'Intimidating Cry' && activeSkill.skillTypes[SkillType.Melee] && !globalOutput.IntimidatingCryCalculated) {
            globalOutput.CreateWarcryOffensiveCalcSection = true;
            globalOutput.IntimidatingCryDuration = calcSkillDuration(value.skillModList, value.skillCfg, value.skillData, env, enemyDB);
            globalOutput.IntimidatingCryCooldown = calcSkillCooldown(value.skillModList, value.skillCfg, value.skillData)[0];
            globalOutput.IntimidatingCryCastTime = calcWarcryCastTime(value.skillModList, value.skillCfg, value.skillData, actor);
            globalOutput.IntimidatingExertsCount = env.modDB.Sum('BASE', undefined, 'NumIntimidatingExerts') ?? 0;
            const baseUptimeRatio = m_min((globalOutput.IntimidatingExertsCount / globalOutput.Speed) / (globalOutput.IntimidatingCryCooldown + globalOutput.IntimidatingCryCastTime), 1) * 100;
            const storedUses = value.skillData.storedUses ?? (0 + value.skillModList.Sum('BASE', value.skillCfg, 'AdditionalCooldownUses'));
            globalOutput.IntimidatingUpTimeRatio = m_min(100, baseUptimeRatio * storedUses);
            globalOutput.GlobalWarcryUptimeRatio = globalOutput.GlobalWarcryUptimeRatio + globalOutput.IntimidatingUpTimeRatio;
            if (globalBreakdown) {
              globalBreakdown.IntimidatingUpTimeRatio = [];
              globalBreakdown.IntimidatingUpTimeRatio.push(s_format('(%d ^8(number of exerts)', globalOutput.IntimidatingExertsCount));
              globalBreakdown.IntimidatingUpTimeRatio.push(s_format('/ %.2f) ^8(attacks per second)', globalOutput.Speed));
              if (globalOutput.IntimidatingCryCastTime > 0) {
                globalBreakdown.IntimidatingUpTimeRatio.push(s_format('/ (%.2f ^8(warcry cooldown)', globalOutput.IntimidatingCryCooldown));
                globalBreakdown.IntimidatingUpTimeRatio.push(s_format('+ %.2f) ^8(warcry casttime)', globalOutput.IntimidatingCryCastTime));
              } else {
                globalBreakdown.IntimidatingUpTimeRatio.push(s_format('/ %.2f ^8(average warcry cooldown)', globalOutput.IntimidatingCryCooldown));
              }
              globalBreakdown.IntimidatingUpTimeRatio.push(s_format('= %d%%', globalOutput.IntimidatingUpTimeRatio));
            }
            const ddChance = m_min(skillModList.Sum('BASE', cfg, 'DoubleDamageChance') + (truthy(env.mode_effective) ? enemyDB.Sum('BASE', cfg, 'SelfDoubleDamageChance') : 0) + exertedDoubleDamage, 100);
            globalOutput.IntimidatingAvgDmg = 2 * (1 - ddChance / 100); // 1
            if (globalBreakdown) {
              globalBreakdown.IntimidatingAvgDmg = [
                'Average Intimidating Cry Damage:',
                s_format('%.2f%% ^8(base double damage increase to hit 100%%)', (1 - ddChance / 100) * 100),
                s_format('x %d ^8(double damage multiplier)', 2),
                s_format('= %.2f', globalOutput.IntimidatingAvgDmg),
              ];
            }
            globalOutput.IntimidatingHitEffect = 1 + globalOutput.IntimidatingAvgDmg * globalOutput.IntimidatingUpTimeRatio / 100;
            globalOutput.IntimidatingMaxHitEffect = 1 + globalOutput.IntimidatingAvgDmg;
            if (globalBreakdown) {
              globalBreakdown.IntimidatingHitEffect = [
                s_format('1 + (%.2f ^8(average exerted damage)', globalOutput.IntimidatingAvgDmg),
                s_format('x %.2f) ^8(uptime %%)', globalOutput.IntimidatingUpTimeRatio / 100),
                s_format('= %.2f', globalOutput.IntimidatingHitEffect),
              ];
            }

            globalOutput.TheoreticalOffensiveWarcryEffect = globalOutput.TheoreticalOffensiveWarcryEffect * globalOutput.IntimidatingHitEffect;
            globalOutput.TheoreticalMaxOffensiveWarcryEffect = globalOutput.TheoreticalMaxOffensiveWarcryEffect * globalOutput.IntimidatingMaxHitEffect;
            globalOutput.IntimidatingCryCalculated = true;
          } else if (value.activeEffect.grantedEffect.name === 'Rallying Cry' && activeSkill.skillTypes[SkillType.Melee] && !globalOutput.RallyingCryCalculated) {
            globalOutput.CreateWarcryOffensiveCalcSection = true;
            globalOutput.RallyingCryDuration = calcSkillDuration(value.skillModList, value.skillCfg, value.skillData, env, enemyDB);
            globalOutput.RallyingCryCooldown = calcSkillCooldown(value.skillModList, value.skillCfg, value.skillData)[0];
            globalOutput.RallyingCryCastTime = calcWarcryCastTime(value.skillModList, value.skillCfg, value.skillData, actor);
            globalOutput.RallyingExertsCount = env.modDB.Sum('BASE', undefined, 'NumRallyingExerts') ?? 0;
            const baseUptimeRatio = m_min((globalOutput.RallyingExertsCount / globalOutput.Speed) / (globalOutput.RallyingCryCooldown + globalOutput.RallyingCryCastTime), 1) * 100;
            const storedUses = value.skillData.storedUses ?? (0 + value.skillModList.Sum('BASE', value.skillCfg, 'AdditionalCooldownUses'));
            globalOutput.RallyingUpTimeRatio = m_min(100, baseUptimeRatio * storedUses);
            globalOutput.GlobalWarcryUptimeRatio = globalOutput.GlobalWarcryUptimeRatio + globalOutput.RallyingUpTimeRatio;
            if (globalBreakdown) {
              globalBreakdown.RallyingUpTimeRatio = [];
              globalBreakdown.RallyingUpTimeRatio.push(s_format('(%d ^8(number of exerts)', globalOutput.RallyingExertsCount));
              globalBreakdown.RallyingUpTimeRatio.push(s_format('/ %.2f) ^8(attacks per second)', globalOutput.Speed));
              if (globalOutput.RallyingCryCastTime > 0) {
                globalBreakdown.RallyingUpTimeRatio.push(s_format('/ (%.2f ^8(warcry cooldown)', globalOutput.RallyingCryCooldown));
                globalBreakdown.RallyingUpTimeRatio.push(s_format('+ %.2f) ^8(warcry casttime)', globalOutput.RallyingCryCastTime));
              } else {
                globalBreakdown.RallyingUpTimeRatio.push(s_format('/ %.2f ^8(average warcry cooldown)', globalOutput.RallyingCryCooldown));
              }
              globalBreakdown.RallyingUpTimeRatio.push(s_format('= %d%%', globalOutput.RallyingUpTimeRatio));
            }
            globalOutput.RallyingAvgDmg = m_min(env.modDB.Sum('BASE', cfg, 'Multiplier:NearbyAlly'), 5) * (env.modDB.Sum('BASE', undefined, 'RallyingExertMoreDamagePerAlly') / 100);
            if (globalBreakdown) {
              globalBreakdown.RallyingAvgDmg = [
                'Average Rallying Cry Damage:',
                s_format('%.2f ^8(average damage multiplier per ally)', env.modDB.Sum('BASE', undefined, 'RallyingExertMoreDamagePerAlly') / 100),
                s_format('x %d ^8(number of nearby allies (max=5))', m_min(env.modDB.Sum('BASE', cfg, 'Multiplier:NearbyAlly'), 5)),
                s_format('= %.2f', globalOutput.RallyingAvgDmg),
              ];
            }
            globalOutput.RallyingHitEffect = 1 + globalOutput.RallyingAvgDmg * globalOutput.RallyingUpTimeRatio / 100;
            globalOutput.RallyingMaxHitEffect = 1 + globalOutput.RallyingAvgDmg;
            if (globalBreakdown) {
              globalBreakdown.RallyingHitEffect = [
                s_format('1 + (%.2f ^8(average exerted damage)', globalOutput.RallyingAvgDmg),
                s_format('x %.2f) ^8(uptime %%)', globalOutput.RallyingUpTimeRatio / 100),
                s_format('= %.2f', globalOutput.RallyingHitEffect),
              ];
            }
            globalOutput.OffensiveWarcryEffect = globalOutput.OffensiveWarcryEffect * globalOutput.RallyingHitEffect;
            globalOutput.MaxOffensiveWarcryEffect = globalOutput.MaxOffensiveWarcryEffect * globalOutput.RallyingMaxHitEffect;
            globalOutput.TheoreticalOffensiveWarcryEffect = globalOutput.TheoreticalOffensiveWarcryEffect * globalOutput.RallyingHitEffect;
            globalOutput.TheoreticalMaxOffensiveWarcryEffect = globalOutput.TheoreticalMaxOffensiveWarcryEffect * globalOutput.RallyingMaxHitEffect;
            globalOutput.RallyingCryCalculated = true;

          } else if (value.activeEffect.grantedEffect.name === 'Seismic Cry' && activeSkill.skillTypes[SkillType.Slam] && !globalOutput.SeismicCryCalculated) {
            globalOutput.CreateWarcryOffensiveCalcSection = true;
            globalOutput.SeismicCryDuration = calcSkillDuration(value.skillModList, value.skillCfg, value.skillData, env, enemyDB);
            globalOutput.SeismicCryCooldown = calcSkillCooldown(value.skillModList, value.skillCfg, value.skillData)[0];
            globalOutput.SeismicCryCastTime = calcWarcryCastTime(value.skillModList, value.skillCfg, value.skillData, actor);
            globalOutput.SeismicExertsCount = env.modDB.Sum('BASE', undefined, 'NumSeismicExerts') ?? 0;
            const baseUptimeRatio = m_min((globalOutput.SeismicExertsCount / globalOutput.Speed) / (globalOutput.SeismicCryCooldown + globalOutput.SeismicCryCastTime), 1) * 100;
            const storedUses = value.skillData.storedUses ?? (0 + value.skillModList.Sum('BASE', value.skillCfg, 'AdditionalCooldownUses'));
            globalOutput.SeismicUpTimeRatio = m_min(100, baseUptimeRatio * storedUses);
            globalOutput.GlobalWarcryUptimeRatio = globalOutput.GlobalWarcryUptimeRatio + globalOutput.SeismicUpTimeRatio;
            // account for AoE increase
            if (activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
              skillModList.NewMod('AreaOfEffect', 'MORE', env.modDB.Sum('BASE', undefined, 'SeismicMoreAoE'), 'Max Seismic Exert AoE');
            } else {
              skillModList.NewMod('AreaOfEffect', 'MORE', m_floor(env.modDB.Sum('BASE', undefined, 'SeismicMoreAoE') / 100 * globalOutput.SeismicUpTimeRatio), 'Avg Seismic Exert AoE');
            }
            calcAreaOfEffect(skillModList, skillCfg, skillData, skillFlags, globalOutput, globalBreakdown);
            if (globalBreakdown) {
              globalBreakdown.SeismicUpTimeRatio = [];
              globalBreakdown.SeismicUpTimeRatio.push(s_format('(%d ^8(number of exerts)', globalOutput.SeismicExertsCount));
              globalBreakdown.SeismicUpTimeRatio.push(s_format('/ %.2f) ^8(attacks per second)', globalOutput.Speed));
              if (globalOutput.SeismicCryCastTime > 0) {
                globalBreakdown.SeismicUpTimeRatio.push(s_format('/ (%.2f ^8(warcry cooldown)', globalOutput.SeismicCryCooldown));
                globalBreakdown.SeismicUpTimeRatio.push(s_format('+ %.2f) ^8(warcry casttime)', globalOutput.SeismicCryCastTime));
              } else {
                globalBreakdown.SeismicUpTimeRatio.push(s_format('/ %.2f ^8(average warcry cooldown)', globalOutput.SeismicCryCooldown));
              }
              globalBreakdown.SeismicUpTimeRatio.push(s_format('= %d%%', globalOutput.SeismicUpTimeRatio));
            }
            globalOutput.SeismicCryCalculated = true;
          } else if (value.activeEffect.grantedEffect.name === "Battlemage's Cry" && !globalOutput.BattleMageCryCalculated) {
            globalOutput.BattleMageCryDuration = calcSkillDuration(value.skillModList, value.skillCfg, value.skillData, env, enemyDB);
            globalOutput.BattleMageCryCooldown = calcSkillCooldown(value.skillModList, value.skillCfg, value.skillData)[0];
            globalOutput.BattleMageCryCastTime = calcWarcryCastTime(value.skillModList, value.skillCfg, value.skillData, actor);
            if (activeSkill.skillTypes[SkillType.Melee]) {
              globalOutput.BattleCryExertsCount = env.modDB.Sum('BASE', undefined, 'NumBattlemageExerts') ?? 0;
              const baseUptimeRatio = m_min((globalOutput.BattleCryExertsCount / globalOutput.Speed) / (globalOutput.BattleMageCryCooldown + globalOutput.BattleMageCryCastTime), 1) * 100;
              const storedUses = value.skillData.storedUses ?? (0 + value.skillModList.Sum('BASE', value.skillCfg, 'AdditionalCooldownUses'));
              globalOutput.BattlemageUpTimeRatio = m_min(100, baseUptimeRatio * storedUses);
              globalOutput.GlobalWarcryUptimeRatio = globalOutput.GlobalWarcryUptimeRatio + globalOutput.BattlemageUpTimeRatio;
              if (globalBreakdown) {
                globalBreakdown.BattlemageUpTimeRatio = [];
                globalBreakdown.BattlemageUpTimeRatio.push(s_format('(%d ^8(number of exerts)', globalOutput.BattleCryExertsCount));
                globalBreakdown.BattlemageUpTimeRatio.push(s_format('/ %.2f) ^8(attacks per second)', globalOutput.Speed));
                if (globalOutput.BattleMageCryCastTime > 0) {
                  globalBreakdown.BattlemageUpTimeRatio.push(s_format('/ (%.2f ^8(warcry cooldown)', globalOutput.BattleMageCryCooldown));
                  globalBreakdown.BattlemageUpTimeRatio.push(s_format('+ %.2f) ^8(warcry casttime)', globalOutput.BattleMageCryCastTime));
                } else {
                  globalBreakdown.BattlemageUpTimeRatio.push(s_format('/ %.2f ^8(average warcry cooldown)', globalOutput.BattleMageCryCooldown));
                }
                globalBreakdown.BattlemageUpTimeRatio.push(s_format('= %d%%', globalOutput.BattlemageUpTimeRatio));
              }
            }
            globalOutput.BattleMageCryCalculated = true;
          }
        }

        if (activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
          globalOutput.AilmentWarcryEffect = globalOutput.MaxOffensiveWarcryEffect;
          skillData.showAverage = true;
          skillFlags.showAverage = true;
          skillFlags.notAverage = false;
        } else {
          globalOutput.AilmentWarcryEffect = globalOutput.OffensiveWarcryEffect;
        }
      }
    }

    output.FistOfWarDamageEffect = 1;
    output.AncestralCallDamageEffect = 1;
    output.AncestralEmpowermentDamageEffect = 1;
    output.AncestralEmpowermentCombinedDamageEffect = 1;
    if (truthy(env.mode_combat)) {
      const ruthlessEffect = env.configInput.ruthlessSupportMode ?? 'AVERAGE';
      const ruthlessBlowMaxCount = skillModList.Sum('BASE', cfg, 'RuthlessBlowMaxCount');
      let ruthlessBlowChance: any;
      if (ruthlessBlowMaxCount > 0 && (!truthy(skillCfg.skillCond['usedByMirage']) || (skillData.mirageUses ?? 0) > ruthlessBlowMaxCount)) {
        if (ruthlessEffect === 'AVERAGE') {
          ruthlessBlowChance = round(100 / ruthlessBlowMaxCount);
        } else if (ruthlessEffect === 'MAX') {
          ruthlessBlowChance = 100;
          skillModList.NewMod('DPS', 'MORE', -100 + 100 / (ruthlessBlowMaxCount ?? 1), 'Only Ruthless Blows');
        }
      } else {
        ruthlessBlowChance = 0;
      }
      const ruthlessBlowStunMultiplier = skillModList.Sum('BASE', cfg, 'RuthlessBlowStunMultiplier') / 100;
      const ruthlessBlowStunEffect = (ruthlessBlowChance / 100) * ruthlessBlowStunMultiplier;
      skillModList.NewMod('EnemyHeavyStunBuildup', 'MORE', ruthlessBlowStunEffect * 100, 'Ruthless Blows');

      // Condition:AncestrallyBoosted * AncestralBoostEffect (e.g. Fist of War III)
      const ancestrallyBoostedMoreDamageMulti = skillModList.Sum('BASE', cfg, 'AncestralBoostMoreDamage') / 100;

      globalOutput.FistOfWarCooldown = skillModList.Sum('BASE', cfg, 'FistOfWarCooldown') ?? 0;
      if (skillModList.Flag(cfg, 'AncestralEmpowerment') && activeSkill.skillTypes[SkillType.Slam] && !activeSkill.skillTypes[SkillType.Vaal] && !activeSkill.skillTypes[(SkillType as any).OtherThingUsesSkill]) {
        if (globalOutput.FistOfWarCooldown !== 0) { // get the fist of war calcs in output to use in Empowerment
          calcAncestralBoost('Fist Of War', ancestrallyBoostedMoreDamageMulti, undefined, true);
          globalOutput.TheoreticalOffensiveWarcryEffect = 1; // reset effects from FistOfWar calc, we combine later
          globalOutput.TheoreticalMaxOffensiveWarcryEffect = 1;

          calcCombinedAncestralBoost('Ancestral Empowerment', ancestrallyBoostedMoreDamageMulti, 50, 'Fist Of War');
          globalOutput.FistOfWarUptimeRatio = undefined; // hide from CalcSections, but we need it for the combined calc first
        } else {
          calcAncestralBoost('Ancestral Empowerment', ancestrallyBoostedMoreDamageMulti, 50);
        }
      }
      // If Fist of War & Active Skill is a Slam Skill & NOT a Vaal Skill & NOT used by mirage or other
      if (!skillModList.Flag(cfg, 'AncestralEmpowerment') && globalOutput.FistOfWarCooldown !== 0 && activeSkill.skillTypes[SkillType.Slam] && !activeSkill.skillTypes[SkillType.Vaal] && !activeSkill.skillTypes[(SkillType as any).OtherThingUsesSkill]) {
        calcAncestralBoost('Fist Of War', ancestrallyBoostedMoreDamageMulti);
      } else {
        output.FistOfWarDamageEffect = 1;
      }

      globalOutput.AncestralCallCooldown = skillModList.Sum('BASE', cfg, 'AncestralCallCooldown') ?? 0;
      // If Ancestral Call & Active Skill is NOT a Vaal Skill & NOT used by mirage or other & NOT a Channel Skill
      if (globalOutput.AncestralCallCooldown !== 0 && !activeSkill.skillTypes[SkillType.Vaal] && !activeSkill.skillTypes[(SkillType as any).OtherThingUsesSkill] && !activeSkill.skillTypes[SkillType.Channel]) {
        calcAncestralBoost('Ancestral Call', ancestrallyBoostedMoreDamageMulti);
      } else {
        output.AncestralCallDamageEffect = 1;
      }
    }

    // Calculate Empowered Attack Uptime
    // Ancestrally Boosted attacks are also Empowered, so we need to check for the highest uptime among both lists
    // we can use these ratio flags to max the uptime for attacks/skills that guarantee Ancestrally Boosted or Empowered in specific cases like Crescendo III
    const maxEmpoweredUptimeRatio: number | false = (skillModList.Flag(cfg, 'MaxBoostedUptimeRatio') || skillModList.Flag(cfg, 'MaxEmpoweredUptimeRatio')) && 100;
    const warcryList = ['InfernalCryUptimeRatio'];
    const ancestralBoostList = ['AncestralEmpowermentCombinedUptimeRatio', 'AncestralEmpowermentUptimeRatio', 'FistOfWarUptimeRatio', 'AncestralCallUptimeRatio'];
    const combinedList: string[] = [];
    for (const ratio of warcryList) {
      combinedList.push(ratio);
    }
    for (const ratio of ancestralBoostList) {
      combinedList.push(ratio);
    }

    for (const cryTimeRatio of combinedList) {
      globalOutput.ExertedAttackUptimeRatio = maxEmpoweredUptimeRatio || m_max(globalOutput.ExertedAttackUptimeRatio ?? 0, globalOutput[cryTimeRatio] ?? 0);
    }
    if (globalBreakdown) {
      globalBreakdown.ExertedAttackUptimeRatio = [];
      globalBreakdown.ExertedAttackUptimeRatio.push(s_format('Maximum of:'));
      for (const cryTimeRatio of combinedList) {
        if (truthy(globalOutput[cryTimeRatio])) {
          globalBreakdown.ExertedAttackUptimeRatio.push(s_format('%d%% ^8(%s Uptime)', maxEmpoweredUptimeRatio || globalOutput[cryTimeRatio], maxEmpoweredUptimeRatio ? 'Override' : cryTimeRatio.match(/(.+)Up.*/)?.[1] ?? 'Override'));
        }
      }
      globalBreakdown.ExertedAttackUptimeRatio.push(s_format('= %d%%', globalOutput.ExertedAttackUptimeRatio));
    }
    if (globalOutput.ExertedAttackUptimeRatio > 0 && !globalOutput.ExertedAttackUptimeRatioCalculated) {
      const incExertedAttacks = skillModList.Sum('INC', cfg, 'EmpoweredIncrease');
      if (activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
        skillModList.NewMod('Damage', 'INC', incExertedAttacks, 'Empowered Attacks', ModFlag.Attack);
      } else {
        skillModList.NewMod('Damage', 'INC', incExertedAttacks * globalOutput.ExertedAttackUptimeRatio / 100, 'Uptime Scaled Empowered Attacks', ModFlag.Attack);
      }
      globalOutput.ExertedAttackAvgDmg = calcLib.mod(skillModList, skillCfg, 'EmpoweredIncrease');
      globalOutput.ExertedAttackHitEffect = globalOutput.ExertedAttackAvgDmg * globalOutput.ExertedAttackUptimeRatio / 100;
      globalOutput.ExertedAttackMaxHitEffect = globalOutput.ExertedAttackAvgDmg;
      if (globalBreakdown) {
        globalBreakdown.ExertedAttackHitEffect = [
          s_format('(%.2f ^8(average exerted damage)', globalOutput.ExertedAttackAvgDmg),
          s_format('x %.2f) ^8(uptime %%)', globalOutput.ExertedAttackUptimeRatio / 100),
          s_format('= %.2f', globalOutput.ExertedAttackHitEffect),
        ];
      }
      globalOutput.ExertedAttackUptimeRatioCalculated = true;
    }

    const maxBoostedUptimeRatio: number | false = skillModList.Flag(cfg, 'MaxBoostedUptimeRatio') && 100;
    // Calculate Ancestrally Boosted Attack Uptime
    for (const boostUptimeRatio of ancestralBoostList) {
      globalOutput.BoostedAttackUptimeRatio = maxBoostedUptimeRatio || m_max(globalOutput.BoostedAttackUptimeRatio ?? 0, globalOutput[boostUptimeRatio] ?? 0);
    }
    if (globalBreakdown) {
      globalBreakdown.BoostedAttackUptimeRatio = [];
      globalBreakdown.BoostedAttackUptimeRatio.push(s_format('Maximum of:'));
      for (const boostUptimeRatio of ancestralBoostList) {
        if (truthy(globalOutput[boostUptimeRatio])) {
          globalBreakdown.BoostedAttackUptimeRatio.push(s_format('%d%% ^8(%s Uptime)', maxBoostedUptimeRatio || globalOutput[boostUptimeRatio], maxBoostedUptimeRatio ? 'Override' : boostUptimeRatio.match(/(.+)Up.*/)?.[1]));
        }
      }
      globalBreakdown.BoostedAttackUptimeRatio.push(s_format('= %d%%', globalOutput.BoostedAttackUptimeRatio));
    }
    if (globalOutput.BoostedAttackUptimeRatio > 0 && !globalOutput.BoostedAttackUptimeRatioCalculated) {
      const incBoostedAttacks = skillModList.Sum('INC', cfg, 'AncestralBoostDamage');
      const incAoEBoostedAttacks = skillModList.Sum('INC', cfg, 'AncestralBoostAreaOfEffect');
      if (activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
        skillModList.NewMod('Damage', 'INC', incBoostedAttacks, 'Ancestrally Boosted Attacks', ModFlag.Attack);
        skillModList.NewMod('AreaOfEffect', 'INC', incAoEBoostedAttacks, 'Ancestrally Boosted Attacks');
      } else {
        skillModList.NewMod('Damage', 'INC', incBoostedAttacks * globalOutput.BoostedAttackUptimeRatio / 100, 'Uptime Scaled Ancestrally Boosted Attacks', ModFlag.Attack);
        skillModList.NewMod('AreaOfEffect', 'INC', incAoEBoostedAttacks * globalOutput.BoostedAttackUptimeRatio / 100, 'Uptime Scaled Ancestrally Boosted AoE');
      }
      calcAreaOfEffect(skillModList, skillCfg, skillData, skillFlags, globalOutput, globalBreakdown);

      globalOutput.BoostedAttackAvgDmg = calcLib.mod(skillModList, skillCfg, 'AncestralBoostDamage');
      globalOutput.BoostedAttackHitEffect = globalOutput.BoostedAttackAvgDmg * globalOutput.BoostedAttackUptimeRatio / 100;
      globalOutput.BoostedAttackMaxHitEffect = globalOutput.BoostedAttackAvgDmg;
      if (globalBreakdown) {
        globalBreakdown.BoostedAttackHitEffect = [
          s_format('(%.2f ^8(average Boosted damage)', globalOutput.BoostedAttackAvgDmg),
          s_format('x %.2f) ^8(uptime %%)', globalOutput.BoostedAttackUptimeRatio / 100),
          s_format('= %.2f', globalOutput.BoostedAttackHitEffect),
        ];
      }
      globalOutput.BoostedAttackUptimeRatioCalculated = true;
    }

    // Calculate maximum sustainable fuses and explosion rate for Explosive Arrow
    // Does not take into account mines or traps
    if (activeSkill.activeEffect.grantedEffect.name === 'Explosive Arrow') {
      activeSkill.activeEffect.grantedEffect.explosiveArrowFunc(activeSkill, output, globalOutput, globalBreakdown, env);
    }

    // Calculate crit chance, crit multiplier, and their combined effect
    let inevitableCrits: any = false;
    if (skillModList.Flag(cfg, 'NeverCrit')) {
      output.PreEffectiveCritChance = 0;
      output.CritChance = 0;
      output.CritMultiplier = 0;
      output.BonusCritDotMultiplier = 0;
      output.CritEffect = 1;
    } else if (skillModList.Flag(cfg, 'SpellSkillsCannotDealCriticalStrikesExceptOnFinalRepeat')) {
      if ((output.Repeats ?? 1) === 1) {
        output.PreEffectiveCritChance = 0;
        output.CritChance = 0;
        output.CritMultiplier = 0;
        output.BonusCritDotMultiplier = 0;
        output.CritEffect = 1;
      } else if (skillModList.Flag(cfg, 'SpellSkillsAlwaysDealCriticalStrikesOnFinalRepeat')) {
        if (env.configInput.repeatMode === 'None') {
          output.PreEffectiveCritChance = 0;
          output.CritChance = 0;
        } else if (env.configInput.repeatMode === 'AVERAGE') {
          output.PreEffectiveCritChance = 100 / output.Repeats;
          output.CritChance = 100 / output.Repeats;
          if (breakdown) {
            breakdown.CritChance = [
              s_format('100%%'),
              s_format('/ %d ^8(number of repeats)', output.Repeats),
              s_format('= %.2f%% average critical strike chance', output.CritChance),
            ];
          }
        } else {
          output.PreEffectiveCritChance = 100;
          output.CritChance = 100;
        }
        // else -- this shouldn't ever be a case but leaving this here if someone wants to implement it
      }
    } else {
      let critOverride = skillModList.Override(cfg, 'CritChance');
      // destructive link
      if (skillModList.Flag(cfg, 'MainHandCritIsEqualToParent')) {
        critOverride = either(actor.parent.output.MainHand && actor.parent.output.MainHand.CritChance, actor.parent.weaponData1.CritChance);
      } else if (skillModList.Flag(cfg, 'MainHandCritIsEqualToPartyMember')) {
        critOverride = either(actor.partyMembers.output.MainHand && actor.partyMembers.output.MainHand.CritChance, either(actor.partyMembers.weaponData1 && actor.partyMembers.weaponData1.CritChance, 0));
      }
      let baseCrit = critOverride ?? source.CritChance ?? 0;

      const baseCritFromMainHand = skillModList.Flag(cfg, 'BaseCritFromMainHand');
      const baseCritFromParentMainHand = skillModList.Flag(cfg, 'AttackCritIsEqualToParentMainHand');
      const baseCritOverride = skillModList.Override(cfg, 'CritChanceBase');
      if (truthy(baseCritOverride)) {
        baseCrit = baseCritOverride;
      } else if (baseCritFromMainHand) {
        baseCrit = actor.weaponData1.CritChance;
      } else if (baseCritFromParentMainHand) {
        baseCrit = either(actor.parent.weaponData1 && actor.parent.weaponData1.CritChance, baseCrit);
      }

      if (critOverride === 100) {
        output.PreEffectiveCritChance = 100;
        output.PreBifurcateCritChance = 100;
        output.CritChance = 100;
      } else {
        let base = 0;
        let inc = 0;
        let more = 1;
        let enemyCritChance = 0;
        if (!truthy(critOverride)) {
          base = skillModList.Sum('BASE', cfg, 'CritChance');
          enemyCritChance = truthy(env.mode_effective) ? enemyDB.Sum('BASE', undefined, 'SelfCritChance') : 0;
          inc = skillModList.Sum('INC', cfg, 'CritChance') + (truthy(env.mode_effective) ? enemyDB.Sum('INC', undefined, 'SelfCritChance') : 0);
          more = skillModList.More(cfg, 'CritChance');
        }
        // The game uses an integer permyriad chance for each critical strike roll.
        output.CritChance = round(((baseCrit + base) * (1 + inc / 100) * more + enemyCritChance) * 100) / 100;
        const preCapCritChance = output.CritChance;
        output.CritChance = m_min(output.CritChance, skillModList.Override(undefined, 'CritChanceCap') ?? skillModList.Sum('BASE', cfg, 'CritChanceCap'));
        if ((baseCrit + base) > 0) {
          output.CritChance = m_max(output.CritChance, 0);
        }
        output.PreEffectiveCritChance = output.CritChance;
        const preHitCheckCritChance = output.CritChance;
        if (truthy(env.mode_effective)) {
          // Hits that make an accuracy check make a second accuracy check if they roll a crit. If that fails, the crit is nullified and it just stays a normal hit
          // https://www.pathofexile.com/forum/view-thread/11707/filter-account-type/staff/page/10#p748465
          output.CritChance = output.CritChance * output.AccuracyHitChance / 100;
        }
        const preLuckyCritChance = output.CritChance;
        if (truthy(env.mode_effective) && skillModList.Flag(cfg, 'CritChanceLucky')) {
          output.CritChance = (1 - (1 - output.CritChance / 100) ** 2) * 100;
        }
        output.PreBifurcateCritChance = output.CritChance;
        const preBifurcateCritChance = output.CritChance;
        if (truthy(env.mode_effective) && skillModList.Flag(cfg, 'BifurcateCrit')) {
          output.CritChance = (1 - (1 - output.CritChance / 100) ** 2) * 100;
        }
        const preInevitableCritChance = output.CritChance;
        if (truthy(env.mode_effective) && skillModList.Flag(cfg, 'InevitableCriticalHits') && output.CritChance > 0) {
          inevitableCrits = true;
          // Lucky crits use their effective crit chance without an extra roll-down penalty.
          // Bifurcated crits roll twice per roll-down; only both rolls failing advances the penalty.
          const critChance = output.CritChance / 100;
          const nonCritChance = 1 - critChance;

          // Each re-roll stacks the less Critical Damage Bonus additively, until no bonus is left
          let critBonusMultiplier = 0;
          for (let rerolls = 0; rerolls <= 99; rerolls++) {
            const bonus = 1 + data.inevitableCritDamageBonusPerReroll / 100 * rerolls;
            if (bonus <= 0) {
              break;
            }
            critBonusMultiplier = critBonusMultiplier + bonus * m_pow(nonCritChance, rerolls) * critChance;
          }
          if (skillModList.Flag(cfg, 'BifurcateCrit')) {
            // The terminating stage can crit twice, so scale its one-or-more-crit bonus
            // by the expected number of crits on that stage.
            critBonusMultiplier = critBonusMultiplier * 2 * output.PreBifurcateCritChance / output.CritChance;
            output.CritBifurcates = output.PreBifurcateCritChance ** 2 / output.CritChance;
          }

          // This gets rounded when used in damage logic, so round it ahead of time to make the breakdown accurate (and less ugly)
          const lessCritBonus = round((1 - critBonusMultiplier) * -100.0, 0);
          skillModList.NewMod('CritMultiplier', 'MORE', lessCritBonus, 'Tree:55135');

          // For the sake of any logic that depends on it, every hit is considered a crit
          output.CritChance = 100;
        }
        if (breakdown && output.CritChance !== baseCrit) {
          breakdown.CritChance = [];
          const baseCritFromMainHandStr = baseCritFromMainHand ? ' from main weapon' : baseCritFromParentMainHand ? ' from parent main weapon' : '';
          if (base !== 0) {
            breakdown.CritChance.push(s_format('(%g + %g) ^8(base%s)', baseCrit, base, baseCritFromMainHandStr));
          } else {
            breakdown.CritChance.push(s_format('%g ^8(base%s)', baseCrit + base, baseCritFromMainHandStr));
          }
          if (inc !== 0) {
            breakdown.CritChance.push(s_format('x %.2f', 1 + inc / 100) + ' ^8(increased/reduced)');
          }
          if (more !== 1) {
            breakdown.CritChance.push(s_format('x %.2f', more) + ' ^8(more/less)');
          }
          if (enemyCritChance !== 0) {
            breakdown.CritChance.push(s_format('+ %g ^8(Critical Weakness)', enemyCritChance));
          }
          breakdown.CritChance.push(s_format('= %.2f%% ^8(crit chance)', output.PreEffectiveCritChance));
          if (preCapCritChance > 100) {
            const overCap = preCapCritChance - 100;
            breakdown.CritChance.push(s_format('Crit is overcapped by %.2f%% (%d%% increased Critical Hit Chance)', overCap, overCap / more / (baseCrit + base) * 100));
          }
          breakdown.PreEffectiveCritChance = copyTable(breakdown.CritChance);
          if (truthy(env.mode_effective) && output.AccuracyHitChance < 100) {
            breakdown.CritChance.push('');
            breakdown.CritChance.push('Crit confirmation roll:');
            breakdown.CritChance.push(s_format('%.2f%%', preHitCheckCritChance));
            breakdown.CritChance.push(s_format('x %.2f ^8(chance to hit)', output.AccuracyHitChance / 100));
            breakdown.CritChance.push(s_format('= %.2f%%', preLuckyCritChance));
          }
          if (truthy(env.mode_effective) && skillModList.Flag(cfg, 'CritChanceLucky')) {
            breakdown.CritChance.push('Crit Chance is Lucky:');
            breakdown.CritChance.push(s_format('1 - (1 - %.4f) x (1 - %.4f)', preLuckyCritChance / 100, preLuckyCritChance / 100));
            breakdown.CritChance.push(s_format('= %.2f%%', preBifurcateCritChance));
          }
          if (truthy(env.mode_effective) && skillModList.Flag(cfg, 'BifurcateCrit')) {
            breakdown.CritChance.push('Critical Strike Bifurcates:');
            breakdown.CritChance.push(s_format('1 - (1 - %.4f) x (1 - %.4f)', preBifurcateCritChance / 100, preBifurcateCritChance / 100));
            breakdown.CritChance.push(s_format('= %.2f%%', preInevitableCritChance));
          }
          if (inevitableCrits) {
            breakdown.CritChance.push('Inevitable Critical Hits:');
            breakdown.CritChance.push('= 100% ^8(override)');
          }
        }
      }
    }
    if (!truthy(output.CritEffect)) {
      if (skillModList.Flag(cfg, 'NoCritMultiplier')) {
        output.CritMultiplier = 1;
      } else {
        let extraDamage = skillModList.Sum('BASE', cfg, 'CritMultiplier') / 100;
        const extraDamageInc = 1 + skillModList.Sum('INC', cfg, 'CritMultiplier') / 100;
        const extraDamageMore = skillModList.More(cfg, 'CritMultiplier');
        extraDamage = extraDamage * extraDamageInc * extraDamageMore;
        const multiOverride = skillModList.Override(skillCfg, 'CritMultiplier');
        if (truthy(multiOverride)) {
          extraDamage = multiOverride / 100;
        }

        output.PreEffectiveCritMultiplier = 1 + extraDamage;
        // if crit bifurcates are enabled, roll for crit twice and add multiplier for each
        if (truthy(env.mode_effective) && skillModList.Flag(cfg, 'BifurcateCrit') && !inevitableCrits) {
          // get crit chance and calculate odds of critting twice
          const critChancePercentage = output.PreBifurcateCritChance;
          const bifurcateMultiChance = (critChancePercentage ** 2) / 100;
          const effectiveCritChance = output.CritChance;
          const conditionalBifurcateChance = effectiveCritChance > 0 ? bifurcateMultiChance / effectiveCritChance : 0;
          output.CritBifurcates = 1 + conditionalBifurcateChance;
          const damageBonus = extraDamage;
          const bifurcatedBonus = conditionalBifurcateChance * extraDamage;
          if (breakdown) {
            breakdown.CritBifurcates = [
              s_format('%.2f%% ^8(pre-bifurcate crit chance)', critChancePercentage),
              s_format('x %.2f%%', critChancePercentage),
              s_format('= %.2f%% ^8(chance both crit rolls succeed)', bifurcateMultiChance),
              s_format('/ %.2f%% ^8(chance at least one crit roll succeeds)', effectiveCritChance),
              s_format('= %.2f ^8(crit Bifurcates effect)', 1 + conditionalBifurcateChance),
            ];
          }
          extraDamage = damageBonus + bifurcatedBonus;
          skillModList.NewMod('CritMultiplier', 'MORE', floor(conditionalBifurcateChance * 100, 2), 'Bifurcated Crit Damage Bonus');
        }

        if (truthy(env.mode_effective)) {
          const enemyInc = 1 + enemyDB.Sum('INC', undefined, 'SelfCritMultiplier') / 100;
          extraDamage = extraDamage + enemyDB.Sum('BASE', undefined, 'SelfCritMultiplier') / 100;
          extraDamage = round(extraDamage * enemyInc, 2);
          if (breakdown && enemyInc !== 1) {
            breakdown.CritMultiplier = [
              s_format('%d%% ^8(additional extra damage)', (enemyDB.Sum('BASE', undefined, 'SelfCritMultiplier') + skillModList.Sum('BASE', cfg, 'CritMultiplier')) / 100),
              s_format('x %.2f ^8(increased/reduced extra crit damage taken by enemy)', enemyInc),
              s_format('= %d%% ^8(extra crit damage)', extraDamage * 100),
            ];
          }
        }
        output.CritMultiplier = 1 + m_max(0, extraDamage);
      }
      const critChancePercentage = output.CritChance / 100;
      output.CritEffect = 1 - critChancePercentage + critChancePercentage * output.CritMultiplier;
      output.BonusCritDotMultiplier = (skillModList.Sum('BASE', cfg, 'CritMultiplier') - 50) * skillModList.Sum('BASE', cfg, 'CritMultiplierAppliesToDegen') / 10000;
      if (breakdown && output.CritEffect !== 1) {
        breakdown.CritEffect = [
          s_format('(1 - %.4f) ^8(portion of damage from non-crits)', critChancePercentage),
          s_format('+ [ (%.4f x %g) ^8(portion of damage from crits)', critChancePercentage, output.CritMultiplier),
          s_format('= %.3f', output.CritEffect),
        ];
      }
    }

    output.ScaledDamageEffect = 1;

    // Calculate chance and multiplier for dealing triple damage on Normal and Crit
    output.TripleDamageChanceOnCrit = m_min(skillModList.Sum('BASE', cfg, 'TripleDamageChanceOnCrit'), 100);
    // (in the Lua the enemy's SelfTripleDamageChance and the chance on crit stand behind an `or 0 + ...` that is never reached)
    output.TripleDamageChance = m_min(skillModList.Sum('BASE', cfg, 'TripleDamageChance') ?? (0 + (truthy(env.mode_effective) ? enemyDB.Sum('BASE', cfg, 'SelfTripleDamageChance') : 0) + (output.TripleDamageChanceOnCrit * output.CritChance / 100)), 100);
    output.TripleDamageEffect = 2 * output.TripleDamageChance / 100;

    // Calculate chance and multiplier for dealing double damage on Normal and Crit
    output.DoubleDamageChanceOnCrit = m_min(skillModList.Sum('BASE', cfg, 'DoubleDamageChanceOnCrit'), 100);
    output.DoubleDamageChance = m_min(skillModList.Sum('BASE', cfg, 'DoubleDamageChance') + (truthy(env.mode_effective) ? enemyDB.Sum('BASE', cfg, 'SelfDoubleDamageChance') : 0) + (output.DoubleDamageChanceOnCrit * output.CritChance / 100), 100);
    if (truthy(globalOutput.IntimidatingUpTimeRatio) && activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
      output.DoubleDamageChance = 100;
    } else if (truthy(globalOutput.IntimidatingUpTimeRatio)) {
      output.DoubleDamageChance = m_min(output.DoubleDamageChance + globalOutput.IntimidatingUpTimeRatio, 100);
    }
    // Triple Damage overrides Double Damage. If you have both, it's the same as just having Triple
    // We need to subtract the probability of both happening in favor of Triple Damage
    if (output.TripleDamageChance > 0) {
      output.DoubleDamageChance = m_max(output.DoubleDamageChance - output.TripleDamageChance * output.DoubleDamageChance / 100, 0);
    }
    output.DoubleDamageEffect = output.DoubleDamageChance / 100;
    output.ScaledDamageEffect = output.ScaledDamageEffect * (1 + output.DoubleDamageEffect + output.TripleDamageEffect);

    // Calculate chance for slam skills to cause an additional aftershock, which repeats the hit
    // Chance is not capped: each full 100% is a guaranteed aftershock and the remainder is a chance for one more
    // Some slams have a separate stat set for the aftershock (e.g. Earthquake): only that set can cause additional aftershocks
    output.AftershockEffect = 1;
    if (activeSkill.skillTypes[SkillType.Slam] && !truthy(skillData.cannotCauseAftershock)) {
      output.AftershockChance = skillModList.Sum('BASE', cfg, 'AftershockChance');
      output.AftershockEffect = 1 + output.AftershockChance / 100;
    }

    output.DpsMultiplier = (skillData.dpsMultiplier ?? 1) * calcLib.mod(skillModList, skillCfg, 'DPS') * output.AftershockEffect;
    // Triggered skills that keep hitting for their duration overlap instead of replacing each other
    if (truthy(skillData.triggerOverlapsDuration) && truthy(skillData.triggerRate) && truthy(globalOutput.Duration)) {
      globalOutput.TriggerOverlaps = skillData.triggerRate * globalOutput.Duration;
      output.DpsMultiplier = output.DpsMultiplier * globalOutput.TriggerOverlaps;
      if (globalBreakdown) {
        globalBreakdown.TriggerOverlaps = [
          s_format('%.2f ^8(trigger rate)', skillData.triggerRate),
          s_format('x %.2fs ^8(duration)', globalOutput.Duration),
          s_format('= %.2f ^8(average active at once)', globalOutput.TriggerOverlaps),
        ];
      }
    }

    const hitRate = output.HitChance / 100 * (globalOutput.HitSpeed ?? globalOutput.Speed) * output.DpsMultiplier;

    const enemyRarity = enemyDB.Flag(undefined, 'Condition:Unique') ? 'Unique' : enemyDB.Flag(undefined, 'Condition:RareOrUnique') ? 'Rare' : 'Normal';
    // Calculate culling DPS
    let criticalCull = skillModList.Override(cfg, 'CriticalCullPercent') ?? (skillModList.Flag(cfg, 'CritCanCull') ? data.gameConstants['CullingStrike' + enemyRarity + 'Threshold'] ?? 0 : 0);
    if (criticalCull > 0) {
      criticalCull = m_min(criticalCull, criticalCull * (1 - (1 - output.CritChance / 100) ** hitRate));
    }
    const regularCull = skillModList.Override(cfg, 'CullPercent') ?? (skillModList.Flag(cfg, 'CanCull') ? data.gameConstants['CullingStrike' + enemyRarity + 'Threshold'] ?? 0 : 0);
    const incCullPercent = 1 + skillModList.Sum('INC', cfg, 'CullPercent') / 100;
    let maxCullPercent = 0;
    if (!skillFlags.fakeHit) {
      maxCullPercent = m_max(criticalCull, regularCull) * incCullPercent;
    }
    globalOutput.CullPercent = maxCullPercent;
    globalOutput.CullMultiplier = 100 / (100 - globalOutput.CullPercent);

    if (globalBreakdown && maxCullPercent > 0) {
      globalBreakdown.CullingStrike = [];
      if ((skillModList.Override(cfg, 'CullPercent') ?? 0) > 0) {
        globalBreakdown.CullingStrike.push(s_format('%d%% ^8(cull override)', regularCull));
      } else {
        globalBreakdown.CullingStrike.push(s_format('%d%% ^8(cull against %s enemy)', regularCull, enemyRarity.toLowerCase()));
      }
      if (criticalCull > 0) {
        if ((skillModList.Override(cfg, 'CriticalCullPercent') ?? 0) > 0) {
          globalBreakdown.CullingStrike.push(s_format('%d%% ^8(critical cull override)', criticalCull));
        } else {
          globalBreakdown.CullingStrike.push(s_format('%d ^8(critical cull against %s enemy)', criticalCull, enemyRarity));
        }
      }
      globalBreakdown.CullingStrike.push(s_format('x %.2f ^8(increased cull threshold)', incCullPercent));
      globalBreakdown.CullingStrike.push(s_format('= %.2f%%', maxCullPercent));
    }

    // Calculate reservation DPS
    globalOutput.ReservationDpsMultiplier = 100 / (100 - enemyDB.Sum('BASE', undefined, 'LifeReservationPercent'));

    for (const damageType of dmgTypeList) {
      activeSkill.gainTable[damageType] = {};
      for (const toType of dmgTypeList) {
        const globalGain = m_max(skillModList.Sum('BASE', skillCfg,
          'DamageAs' + toType,
          'DamageGainAs' + toType,
          damageType + 'DamageAs' + toType,
          damageType + 'DamageGainAs' + toType,
          ...(isElemental[damageType] ? ['ElementalDamageAs' + toType] : []),
          ...(isElemental[damageType] ? ['ElementalDamageGainAs' + toType] : []),
          ...(damageType !== 'Chaos' ? ['NonChaosDamageAs' + toType] : []),
          ...(damageType !== 'Chaos' ? ['NonChaosDamageGainAs' + toType] : [])), 0);
        const skillGain = m_max(skillModList.Sum('BASE', skillCfg,
          'SkillDamageGainAs' + toType,
          'Skill' + damageType + 'DamageGainAs' + toType,
          ...(isElemental[damageType] ? ['SkillElementalDamageGainAs' + toType] : []),
          ...(damageType !== 'Chaos' ? ['SkillNonChaosDamageGainAs' + toType] : [])), 0);
        if (skillModList.Flag(skillCfg, 'DamageGainIsOnlyCold') && toType !== 'Cold') {
          activeSkill.gainTable[damageType]['Cold'] = (activeSkill.gainTable[damageType]['Cold'] ?? 0) + (globalGain + skillGain) / 100;
        } else {
          activeSkill.gainTable[damageType][toType] = (activeSkill.gainTable[damageType][toType] ?? 0) + (globalGain + skillGain) / 100;
        }
      }
    }

    // Calculate base hit damage
    for (const damageType of dmgTypeList) {
      const damageTypeMin = damageType + 'Min';
      const damageTypeMax = damageType + 'Max';
      const baseMultiplier = activeSkill.activeEffect.grantedEffectLevel.baseMultiplier ?? skillData.baseMultiplier ?? 1;
      const addedMin = skillModList.Sum('BASE', cfg, damageTypeMin) + enemyDB.Sum('BASE', cfg, 'Self' + damageTypeMin);
      const addedMax = skillModList.Sum('BASE', cfg, damageTypeMax) + enemyDB.Sum('BASE', cfg, 'Self' + damageTypeMax);
      const addedMult = calcLib.mod(skillModList, cfg, 'Added' + damageType + 'Damage', 'AddedDamage');
      const baseMin = ((source[damageTypeMin] ?? 0) + (source[damageType + 'BonusMin'] ?? 0) + (addedMin * addedMult)) * baseMultiplier;
      const baseMax = ((source[damageTypeMax] ?? 0) + (source[damageType + 'BonusMax'] ?? 0) + (addedMax * addedMult)) * baseMultiplier;
      output[damageTypeMin + 'Base'] = baseMin;
      output[damageTypeMax + 'Base'] = baseMax;
      if (breakdown) {
        breakdown[damageType] = Object.assign([], { damageTypes: [] });
        if (baseMin !== 0 || baseMax !== 0) {
          breakdown[damageType].push('Base damage:');
          const plus = '';
          if ((source[damageTypeMin] ?? 0) !== 0 || (source[damageTypeMax] ?? 0) !== 0) {
            breakdown[damageType].push(s_format('%d to %d ^8(damage from %s)', source[damageTypeMin], source[damageTypeMax], source.type ? 'weapon' : 'skill'));
          }
          if (addedMin !== 0 || addedMax !== 0) {
            breakdown[damageType].push(s_format('%s%d to %d ^8(added damage)', plus, addedMin, addedMax));
            if (addedMult !== 1) {
              breakdown[damageType].push(s_format('x %.2f ^8(added damage multiplier)', addedMult));
            }
          }
          if (baseMultiplier !== 1) {
            breakdown[damageType].push(s_format('x %.2f ^8(base damage multiplier)', baseMultiplier));
          }
        }
      }
    }

    for (const damageType of dmgTypeList) {
      const damageTypeMin = damageType + 'Min';
      const damageTypeMax = damageType + 'Max';
      const convMult = activeSkill.conversionTable[damageType].mult;
      const [convertedMin, convertedMax] = calcConvertedDamage(activeSkill, output, cfg, damageType);
      const [gainedMin, gainedMax] = calcGainedDamage(activeSkill, output, cfg, damageType);
      const baseMin = output[damageTypeMin + 'Base'];
      const baseMax = output[damageTypeMax + 'Base'];
      const summedMin = baseMin * convMult + convertedMin + gainedMin;
      const summedMax = baseMax * convMult + convertedMax + gainedMax;
      output[damageType + 'SummedMinBase'] = summedMin;
      output[damageType + 'SummedMaxBase'] = summedMax;
      if (breakdown) {
        if (baseMin !== 0 || baseMax !== 0) {
          if (convMult !== 1) {
            breakdown[damageType].push(s_format('x %g ^8(%g%% converted to other damage types)', convMult, (1 - convMult) * 100));
          }
        } else { // this means base damage header wasn't applied in the previous section
          breakdown[damageType].push('Base damage:');
        }
        if (convertedMin !== 0 || convertedMax !== 0) {
          breakdown[damageType].push(s_format('+ %d to %d ^8(damage converted from other damage types)', round(convertedMin), round(convertedMax)));
        }
        if (gainedMin !== 0 || gainedMax !== 0) {
          breakdown[damageType].push(s_format('+ %d to %d ^8(damage gained from other damage types)', round(gainedMin), round(gainedMax)));
        }
        breakdown[damageType].push(s_format('= %.1f to %.1f', summedMin, summedMax));
      }

      output[damageType + 'StoredCombinedAvg'] = 0;
    }

    // Calculate hit damage for each damage type
    let totalHitMin = 0, totalHitMax = 0, totalHitAvg = 0;
    let totalCritMin = 0, totalCritMax = 0, totalCritAvg = 0;

    for (let pass = 1; pass <= 2; pass++) {
      // Pass 1 is critical strike damage, pass 2 is non-critical strike
      cfg.skillCond['CriticalStrike'] = (pass === 1);

      for (const damageType of dmgTypeList) {
        let damageTypeHitMin: any = 0, damageTypeHitMax: any = 0, damageTypeHitAvg: any = 0, damageTypeLuckyChance: any = 0, damageTypeHitAvgLucky: any = 0, damageTypeHitAvgNotLucky: any;
        if (skillFlags.hit && canDeal[damageType]) {
          [damageTypeHitMin, damageTypeHitMax] = calcDamage(activeSkill, output, cfg, pass === 2 && breakdown && breakdown[damageType], damageType, 0);
          if (pass === 2 && breakdown && truthy(skillData.unscalableDamage)) {
            breakdown[damageType] = Object.assign([s_format('%g to %g ^8(unscalable hit damage)', damageTypeHitMin, damageTypeHitMax)], { damageTypes: [] });
          } else if (pass === 2 && breakdown) {
            breakdown[damageType].push('Hit damage:');
            breakdown[damageType].push(s_format('%d to %d ^8(total damage)', damageTypeHitMin, damageTypeHitMax));
            if (output.DoubleDamageEffect !== 0) {
              if (output.TripleDamageEffect !== 0) {
                breakdown[damageType].push(s_format('x %.2f ^8(1 + %.2f + %.2f multiplier from %.1f%% chance to deal double damage and %d%% chance to deal triple damage)', 1 + output.DoubleDamageEffect + output.TripleDamageEffect, output.DoubleDamageEffect, output.TripleDamageEffect, output.DoubleDamageChance, output.TripleDamageChance));
              } else {
                breakdown[damageType].push(s_format('x %.2f ^8(multiplier from %d%% chance to deal double damage)', 1 + output.DoubleDamageEffect, output.DoubleDamageChance));
              }
            } else if (output.TripleDamageEffect !== 0) {
              breakdown[damageType].push(s_format('x %.2f ^8(multiplier from %d%% chance to deal triple damage)', 1 + output.TripleDamageEffect, output.TripleDamageChance));
            }
            if (output.FistOfWarDamageEffect !== 1) {
              breakdown[damageType].push(s_format('x %.2f ^8(fist of war effect modifier)', output.FistOfWarDamageEffect));
            }
            if (output.AncestralCallDamageEffect !== 1) {
              breakdown[damageType].push(s_format('x %.2f ^8(ancestral call effect modifier)', output.AncestralCallDamageEffect));
            }
            if (output.AncestralEmpowermentDamageEffect !== 1) {
              breakdown[damageType].push(s_format('x %.2f ^8(ancestral empowerment effect modifier)', output.AncestralEmpowermentDamageEffect));
            }
            if (output.AncestralEmpowermentCombinedDamageEffect !== 1) {
              breakdown[damageType].push(s_format('x %.2f ^8(ancestral empowerment combined effect modifier)', output.AncestralEmpowermentCombinedDamageEffect));
            }
            if (globalOutput.OffensiveWarcryEffect !== 1 && !activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
              breakdown[damageType].push(s_format('x %.2f ^8(aggregated warcry exerted effect modifier)', globalOutput.OffensiveWarcryEffect));
            }
            if (globalOutput.MaxOffensiveWarcryEffect !== 1 && activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
              breakdown[damageType].push(s_format('x %.2f ^8(aggregated max warcry exerted effect modifier)', globalOutput.MaxOffensiveWarcryEffect));
            }
          }
          if (activeSkill.skillModList.Flag(undefined, 'Condition:WarcryMaxHit')) {
            output.allMult = output.ScaledDamageEffect * output.FistOfWarDamageEffect * output.AncestralCallDamageEffect * output.AncestralEmpowermentDamageEffect * output.AncestralEmpowermentCombinedDamageEffect * globalOutput.MaxOffensiveWarcryEffect;
          } else {
            output.allMult = output.ScaledDamageEffect * output.FistOfWarDamageEffect * output.AncestralCallDamageEffect * output.AncestralEmpowermentDamageEffect * output.AncestralEmpowermentCombinedDamageEffect * globalOutput.OffensiveWarcryEffect;
          }
          let allMult = output.allMult;
          if (pass === 1) {
            // Apply crit multiplier
            allMult = allMult * output.CritMultiplier;
          }
          if (!truthy(skillData.unscalableDamage)) {
            damageTypeHitMin = damageTypeHitMin * allMult;
            damageTypeHitMax = damageTypeHitMax * allMult;
          }
          if (skillModList.Flag(skillCfg, 'LuckyHits')
          || (pass === 2 && damageType === 'Lightning' && skillModList.Flag(skillCfg, 'LightningNoCritLucky'))
          || (pass === 1 && skillModList.Flag(skillCfg, 'CritLucky'))
          || ((damageType === 'Lightning' || damageType === 'Cold' || damageType === 'Fire') && skillModList.Flag(skillCfg, 'ElementalLuckHits'))) {
            damageTypeLuckyChance = 1;
          } else {
            damageTypeLuckyChance = m_min(skillModList.Sum('BASE', skillCfg, damageType + 'LuckyHitsChance', 'LuckyHitsChance'), 100) / 100;
          }
          damageTypeHitAvgNotLucky = (damageTypeHitMin / 2 + damageTypeHitMax / 2);
          damageTypeHitAvgLucky = (damageTypeHitMin / 3 + 2 * damageTypeHitMax / 3);
          damageTypeHitAvg = damageTypeHitAvgNotLucky * (1 - damageTypeLuckyChance) + damageTypeHitAvgLucky * damageTypeLuckyChance;

          // Store pre-resist/armour/penetration hit damage for ailment calculations
          if (pass === 1) {
            output[damageType + 'StoredCombinedAvg'] = output[damageType + 'StoredCombinedAvg'] + damageTypeHitAvg * (output.CritChance / 100);
            output[damageType + 'StoredCritAvg'] = damageTypeHitAvg;
            output[damageType + 'StoredCritMin'] = damageTypeHitMin;
            output[damageType + 'StoredCritMax'] = damageTypeHitMax;
          } else {
            output[damageType + 'StoredCombinedAvg'] = output[damageType + 'StoredCombinedAvg'] + damageTypeHitAvg * (1 - output.CritChance / 100);
            output[damageType + 'StoredHitAvg'] = damageTypeHitAvg;
            output[damageType + 'StoredHitMin'] = damageTypeHitMin;
            output[damageType + 'StoredHitMax'] = damageTypeHitMax;
          }

          if ((damageTypeHitMin !== 0 || damageTypeHitMax !== 0) && truthy(env.mode_effective)) {
            // Apply enemy resistances and damage taken modifiers
            let resist = 0;
            let pen = 0;
            let minPen = 0;
            let sourceRes = damageType;
            let takenInc = enemyDB.Sum('INC', cfg, 'DamageTaken', damageType + 'DamageTaken');
            const takenMore = enemyDB.More(cfg, 'DamageTaken', damageType + 'DamageTaken');

            if (damageType === 'Physical') {
              let enemyArmourMin = 0;
              if (modDB.GetCondition('CanArmourBreakBelowZero', cfg, undefined)) { // check for possibility to break Armour below zero
                enemyArmourMin = -enemyDB.Sum('BASE', { source: 'Config' }, 'Armour');
                // Keep the temporary override on this evaluation's enemy DB.
                if (enemyDB.GetCondition('ArmourBrokenBelowZeroMax') && !truthy(enemyDB.Override(undefined, 'Armour'))) {
                  enemyDB.NewMod('Armour', 'OVERRIDE', enemyArmourMin, 'ArmourBreak', { type: 'Condition', var: 'ArmourBrokenBelowZeroMax' }, { type: 'GlobalEffect', effectType: 'Debuff', effectName: 'ArmourBreak' });
                }
              }
              let enemyArmour = enemyDB.Override(undefined, 'Armour') ?? m_max(calcLib.val(enemyDB, 'Armour'), enemyArmourMin);
              const chanceIgnoreEnemyArmour = m_min(skillModList.Sum('BASE', cfg, 'ChanceToIgnoreEnemyArmour') / 100, 1);
              const ignoreEnemyArmour = skillModList.Flag(cfg, 'IgnoreEnemyArmour') ? enemyArmour : calcLib.val(enemyDB, 'IgnoreArmour'); // check for mods that ignore Armour
              if (truthy(ignoreEnemyArmour) && (enemyArmour > 0)) { enemyArmour = m_max(enemyArmour - ignoreEnemyArmour, 0); } // subtract ignored value up to zero, if Armour is still positive (to allow future support of negative Armour)
              const armourReduction = armourReductionF(enemyArmour, damageTypeHitAvg * skillModList.More(cfg, 'CalcArmourAsThoughDealing'));
              let ChanceToIgnoreEnemyPhysicalDamageReduction = m_min(skillModList.Sum('BASE', cfg, 'ChanceToIgnoreEnemyPhysicalDamageReduction'), 100);
              if (ChanceToIgnoreEnemyPhysicalDamageReduction > 0 && ChanceToIgnoreEnemyPhysicalDamageReduction < 100) {
                if (env.configInput.ChanceToIgnoreEnemyPhysicalDamageReductionMode === 'MAX') {
                  ChanceToIgnoreEnemyPhysicalDamageReduction = 100;
                } else if (env.configInput.ChanceToIgnoreEnemyPhysicalDamageReductionMode === 'MIN') {
                  ChanceToIgnoreEnemyPhysicalDamageReduction = 0;
                }
              }
              if (skillModList.Flag(cfg, 'IgnoreEnemyPhysicalDamageReduction') || ChanceToIgnoreEnemyPhysicalDamageReduction >= 100) {
                resist = 0;
              } else {
                resist = m_min(m_max(-data.misc.NegArmourDmgBonusCap, enemyDB.Sum('BASE', undefined, 'PhysicalDamageReduction') + skillModList.Sum('BASE', cfg, 'EnemyPhysicalDamageReduction') + armourReduction * (1 - chanceIgnoreEnemyArmour)), data.misc.EnemyPhysicalDamageReductionCap);
                resist = resist > 0 ? resist * (1 - (skillModList.Sum('BASE', undefined, 'PartialIgnoreEnemyPhysicalDamageReduction') / 100 + ChanceToIgnoreEnemyPhysicalDamageReduction / 100)) : resist;
              }
            } else {
              resist = calcResistForType(damageType, cfg);
              if (((skillModList.Flag(cfg, 'ChaosDamageUsesLowestResistance') || skillModList.Flag(cfg, 'ChaosDamageUsesHighestResistance')) && damageType === 'Chaos') ||
                 (skillModList.Flag(cfg, 'ElementalDamageUsesLowestResistance') && isElemental[damageType])) {
                // Default to using the current damage type
                let elementUsed = damageType;
                if (isElemental[damageType]) {
                  takenInc = takenInc + enemyDB.Sum('INC', cfg, 'ElementalDamageTaken');
                }
                // Find the lowest resist of all the elements and use that if it's lower
                for (const eleDamageType of dmgTypeList) {
                  if (isElemental[eleDamageType] && useThisResist(cfg, eleDamageType) && damageType !== eleDamageType) {
                    const currentElementResist = calcResistForType(eleDamageType, cfg);
                    // If it's explicitly lower, then use the resist and update which element we're using to account for penetration
                    if (skillModList.Flag(cfg, 'ChaosDamageUsesHighestResistance')) {
                      if (resist < currentElementResist) {
                        resist = currentElementResist;
                        elementUsed = eleDamageType;
                      }
                    } else {
                      if (resist > currentElementResist) {
                        resist = currentElementResist;
                        elementUsed = eleDamageType;
                      }
                    }
                  }
                }
                // Update the penetration based on the element used
                if (isElemental[elementUsed]) {
                  pen = skillModList.Sum('BASE', cfg, elementUsed + 'Penetration', 'ElementalPenetration');
                  minPen = skillModList.Sum('BASE', cfg, elementUsed + 'PenetrationMinimum', 'ElementalPenetrationMinimum');
                } else if (elementUsed === 'Chaos') {
                  pen = skillModList.Sum('BASE', cfg, 'ChaosPenetration');
                }
                sourceRes = elementUsed;
              } else if (isElemental[damageType]) {
                pen = skillModList.Sum('BASE', cfg, damageType + 'Penetration', 'ElementalPenetration');
                minPen = skillModList.Sum('BASE', cfg, damageType + 'PenetrationMinimum', 'ElementalPenetrationMinimum');
                takenInc = takenInc + enemyDB.Sum('INC', cfg, 'ElementalDamageTaken');
              } else if (damageType === 'Chaos') {
                pen = skillModList.Sum('BASE', cfg, 'ChaosPenetration');
              }
            }

            const invertChance = isElemental[damageType] ? m_max(m_min(skillModList.Sum('CHANCE', cfg, 'HitsInvertEleResChance'), 1), 0) : 0;
            sourceRes = env.modDB.Flag(undefined, 'Enemy' + sourceRes + 'ResistEqualToYours') ? 'Your ' + sourceRes + ' Resistance' : (env.partyMembers.modDB.Flag(undefined, 'Enemy' + sourceRes + 'ResistEqualToYours') ? 'Party Member ' + sourceRes + ' Resistance' : sourceRes);
            if (skillFlags.projectile) {
              takenInc = takenInc + enemyDB.Sum('INC', undefined, 'ProjectileDamageTaken');
            }
            if (skillFlags.projectile && skillFlags.attack) {
              takenInc = takenInc + enemyDB.Sum('INC', undefined, 'ProjectileAttackDamageTaken');
            }
            if (skillFlags.trap || skillFlags.mine) {
              takenInc = takenInc + enemyDB.Sum('INC', undefined, 'TrapMineDamageTaken');
            }
            let effMult = (1 + takenInc / 100) * takenMore;
            const useRes = useThisResist(cfg, damageType);
            let effectiveResist = resist;
            const cannotElePenIgnore = isElemental[damageType] && skillModList.Flag(cfg, 'CannotElePenIgnore');
            const ignoreNonNegativeEleRes = isElemental[damageType] && modDB.Flag(cfg, 'IgnoreNonNegativeEleRes');
            const normalHitResist = calcHitResist(resist, minPen, pen, cannotElePenIgnore, ignoreNonNegativeEleRes);
            const invertedHitResist = calcHitResist(-resist, minPen, pen, cannotElePenIgnore, ignoreNonNegativeEleRes);
            const usesResistance = cannotElePenIgnore || useRes;
            if (usesResistance) {
              if (isElemental[damageType] && invertChance > 0) {
                effectiveResist = normalHitResist * (1 - invertChance) + invertedHitResist * invertChance;
              } else {
                effectiveResist = normalHitResist;
              }
              effMult = effMult * (1 - effectiveResist / 100);
            }
            damageTypeHitMin = damageTypeHitMin * effMult;
            damageTypeHitMax = damageTypeHitMax * effMult;
            damageTypeHitAvg = damageTypeHitAvg * effMult;
            output[damageType + 'EffMult'] = effMult;
            if (pass === 2 && breakdown && (effMult !== 1 || pen !== 0 || sourceRes !== damageType || invertChance > 0 || normalHitResist !== resist)) {
              const ignored = !cannotElePenIgnore && ignoreNonNegativeEleRes && resist >= 0 && invertChance === 0;
              const breakdownPen = (cannotElePenIgnore || ignored) ? 0 : pen;
              breakdown[damageType].push(s_format('x %.3f ^8(effective DPS modifier)', effMult));
              breakdown[damageType + 'EffMult'] = breakdown.effMult(damageType, resist, breakdownPen, takenInc, effMult, takenMore, sourceRes, usesResistance && !ignored, invertChance, minPen, effectiveResist, normalHitResist, invertedHitResist);
            }
          }
          if (pass === 2 && breakdown) {
            breakdown[damageType].push(s_format('= %d to %d', damageTypeHitMin, damageTypeHitMax));
          }
        } else {
          if (breakdown) {
            breakdown[damageType] = Object.assign(["You can't deal " + damageType + ' damage'], { modList: damageDisableMods[damageType] });
          }
        }
        if (pass === 1) {
          output[damageType + 'CritMin'] = damageTypeHitMin;
          output[damageType + 'CritMax'] = damageTypeHitMax;
          output[damageType + 'CritAverage'] = damageTypeHitAvg;
          totalCritAvg = totalCritAvg + damageTypeHitAvg;
          totalCritMin = totalCritMin + damageTypeHitMin;
          totalCritMax = totalCritMax + damageTypeHitMax;
        } else {
          output[damageType + 'Min'] = damageTypeHitMin;
          output[damageType + 'Max'] = damageTypeHitMax;
          output[damageType + 'HitAverage'] = damageTypeHitAvg;
          totalHitAvg = totalHitAvg + damageTypeHitAvg;
          totalHitMin = totalHitMin + damageTypeHitMin;
          totalHitMax = totalHitMax + damageTypeHitMax;
        }
      }
    }

    output.TotalMin = totalHitMin;
    output.TotalMax = totalHitMax;

    if (skillModList.Flag(skillCfg, 'ElementalEquilibrium') && !truthy(env.configInput.EEIgnoreHitDamage) && (output.FireHitAverage + output.ColdHitAverage + output.LightningHitAverage > 0)) {
      // Update enemy hit-by-damage-type conditions
      enemyDB.conditions.HitByFireDamage = output.FireHitAverage > 0;
      enemyDB.conditions.HitByColdDamage = output.ColdHitAverage > 0;
      enemyDB.conditions.HitByLightningDamage = output.LightningHitAverage > 0;
    }

    let highestType = 'Physical';

    // For each damage type, calculate percentage of total damage. Also tracks the highest damage type and outputs a Condition:TypeIsHighestDamageType flag for whichever the highest type is
    for (const damageType of dmgTypeList) {
      if (output[damageType + 'HitAverage'] > 0) {
        const portion = output[damageType + 'HitAverage'] / totalHitAvg * 100;
        skillModList.NewMod('Condition:' + damageType + 'HasDamage', 'FLAG', true, 'Config');
        if (output[damageType + 'HitAverage'] > output[highestType + 'HitAverage']) {
          highestType = damageType;
        }
        if (breakdown) {
          breakdown[damageType].push(s_format('Portion of total damage: %d%%', portion));
        }
      }
    }
    if (!skillModList.Flag(undefined, 'IsHighestDamageTypeOVERRIDE')) {
      skillModList.NewMod('Condition:' + highestType + 'IsHighestDamageType', 'FLAG', true, 'Config');
    }

    // Leech (per-hand): Calculate % leeched, capped leechable damage, duration, instances, and Stage 1 base leech
    const ghostReaver = skillModList.Flag(undefined, 'GhostReaver');
    const leechPassData: any = breakdown ? { Hit: {}, Crit: {} } : undefined;

    // Separate crit/non-crit pass from hit damage: leech needs final totalCritAvg/totalHitAvg for the LeechDmgCap
    // share calculation, while still evaluating crit-conditional leech mods and separate crit/non-crit roll ranges.
    for (let leechPass = 1; leechPass <= 2; leechPass++) {
      // Pass 1 is critical strike, pass 2 is non-critical strike (leaves cfg.skillCond["CriticalStrike"] = false)
      const isCrit = (leechPass === 1);
      cfg.skillCond['CriticalStrike'] = isCrit;
      const noLifeLeech = skillFlags.fakeHit || skillModList.Flag(cfg, 'CannotLeechLife') || enemyDB.Flag(undefined, 'CannotLeechLifeFromSelf') || skillModList.Flag(cfg, 'CannotGainLife');
      const noEnergyShieldLeech = skillFlags.fakeHit || skillModList.Flag(cfg, 'CannotLeechEnergyShield') || enemyDB.Flag(undefined, 'CannotLeechEnergyShieldFromSelf') || skillModList.Flag(cfg, 'CannotGainEnergyShield');
      const noManaLeech = skillFlags.fakeHit || skillModList.Flag(cfg, 'CannotLeechMana') || enemyDB.Flag(undefined, 'CannotLeechManaFromSelf') || skillModList.Flag(cfg, 'CannotGainMana');

      // NOTE: Need additional tag here because non-crit values for dmg are just `dmgType .. "Min"` but average values are `dmgType .. "HitAverage"`
      const minMaxTag = isCrit ? 'Crit' : '';
      const passTag = isCrit ? 'Crit' : 'Hit';
      const allDmgActualAvg = isCrit ? totalCritAvg : totalHitAvg;

      for (const res of baseResourceList) {
        output[res + 'LeechAmount' + passTag + 'Avg'] = 0;
        output[res + 'LeechAmount' + passTag + 'Min'] = 0;
        output[res + 'LeechAmount' + passTag + 'Max'] = 0;
      }

      // NOTE: Leech amount is dependent upon the portion of the leeched dmgType compared to overall damage.
      // That obviously heavily depends on not just the roll of the damage type itself, but also the others.
      // For simplicity's sake, I am assuming all other damage types roll their average, rather than e.g.
      // calculating the chance that one type rolls "max" and all others "min" and everything in between, as the chances for that are not evenly distributed
      for (const dmgType of dmgTypeList) {
        if (skillFlags.hit && canDeal[dmgType]) {
          output['LifeLeechFrom' + dmgType] = 0;
          output['ManaLeechFrom' + dmgType] = 0;
          output['EnergyShieldLeechFrom' + dmgType] = 0;

          if (skillFlags.totem) {
            output['LifeLeechFrom' + dmgType] = noLifeLeech ? 0 : skillModList.Sum('BASE', cfg, 'DamageLifeLeechToPlayer');
          } else {
            output['LifeLeechFrom' + dmgType] = noLifeLeech ? 0 : getDmgTypeLeechPercent('Life', dmgType, skillModList, cfg, enemyDB);
            output['ManaLeechFrom' + dmgType] = noManaLeech ? 0 : getDmgTypeLeechPercent('Mana', dmgType, skillModList, cfg, enemyDB);
            output['EnergyShieldLeechFrom' + dmgType] = noEnergyShieldLeech ? 0 : getDmgTypeLeechPercent('EnergyShield', dmgType, skillModList, cfg, enemyDB);
          }

          if (ghostReaver && !noLifeLeech) {
            output['EnergyShieldLeechFrom' + dmgType] = output['EnergyShieldLeechFrom' + dmgType] + output['LifeLeechFrom' + dmgType];
            output['LifeLeechFrom' + dmgType] = 0;
          }

          const dmgTypeAvg = output[dmgType + passTag + 'Average'] ?? 0;
          const dmgTypeMin = output[dmgType + minMaxTag + 'Min'] ?? 0;
          const dmgTypeMax = output[dmgType + minMaxTag + 'Max'] ?? 0;

          // Skip if there's no damage
          if (dmgTypeMax > 0) {
            // Subtract / Add this damage type's variable range only (assume other elements stay same)
            const allDmgAssumedMin = allDmgActualAvg - (dmgTypeAvg - dmgTypeMin);
            const allDmgAssumedMax = allDmgActualAvg + (dmgTypeMax - dmgTypeAvg);

            // Calculate ratio of total damage
            const dmgTypeRatioAvg = dmgTypeAvg / allDmgActualAvg;
            const dmgTypeRatioMin = (allDmgAssumedMin > 0) ? (dmgTypeMin / allDmgAssumedMin) : 0; // protect against div by 0
            const dmgTypeRatioMax = dmgTypeMax / allDmgAssumedMax;

            // Apply ratio to capped damage (leech damage cap exists as of patch 0.5)
            const leechableAvg = m_min(data.misc.LeechDmgCap, allDmgActualAvg) * dmgTypeRatioAvg;
            const leechableMin = m_min(data.misc.LeechDmgCap, allDmgAssumedMin) * dmgTypeRatioMin;
            const leechableMax = m_min(data.misc.LeechDmgCap, allDmgAssumedMax) * dmgTypeRatioMax;

            if (leechPassData) {
              leechPassData[passTag][dmgType] = {
                leechableMin: leechableMin,
                leechableMax: leechableMax,
                shareMin: dmgTypeRatioMin,
                shareMax: dmgTypeRatioMax,
                leechPct: {
                  Life: output['LifeLeechFrom' + dmgType] ?? 0,
                  Mana: output['ManaLeechFrom' + dmgType] ?? 0,
                  EnergyShield: output['EnergyShieldLeechFrom' + dmgType] ?? 0,
                },
              };
            }

            // add resource-specific output values for each pass
            for (const res of baseResourceList) {
              const leechPercent = (output[res + 'LeechFrom' + dmgType] ?? 0) / 100;
              if (leechPercent > 0) {
                output[res + 'LeechAmount' + passTag + 'Avg'] = output[res + 'LeechAmount' + passTag + 'Avg'] + leechableAvg * leechPercent;
                output[res + 'LeechAmount' + passTag + 'Min'] = output[res + 'LeechAmount' + passTag + 'Min'] + leechableMin * leechPercent;
                output[res + 'LeechAmount' + passTag + 'Max'] = output[res + 'LeechAmount' + passTag + 'Max'] + leechableMax * leechPercent;
              }
            }
          }
        }
      }
    }

    const critChance = (output.CritChance ?? 0) / 100;
    // For dual-wielding attacks where weapons hit separately (doubleHits or alternating), globalOutput.Speed is total hits/s across both weapons, so each hand contributes half
    const handHitRate = (skillFlags.bothWeaponAttack && !truthy(skillData.combinesHitsWhenDualWielding)) ? (hitRate / 2) : hitRate;

    // Leech instant proportion, duration, and num instances per resource
    for (const res of baseResourceList) {
      // REVIEW: Crit-dependent instant leech mods are not handled currently, but also don't really exist in-game anymore atm
      output[res + 'LeechInstantProportion'] = m_max(m_min(skillModList.Sum('BASE', cfg, 'Instant' + res + 'Leech') ?? 0, 100), 0) / 100;

      // faster/slower leech clamped to max 99% slower, to avoid div by 0
      const leechRateMod = m_max(calcLib.mod(skillModList, cfg, res + 'LeechRate'), 0.01);
      output[res + 'LeechDuration'] = data.misc.LeechBaseDuration * (1 / leechRateMod);
      output[res + 'LeechInstances'] = truthy(skillData.showAverage) ? 1 : (output[res + 'LeechDuration'] * handHitRate); // # of simultaneously active leech instances for this hand
      output[res + 'LeechAmountAvg'] = critChance * (output[res + 'LeechAmountCritAvg'] ?? 0) + (1 - critChance) * (output[res + 'LeechAmountHitAvg'] ?? 0);
    }

    // Special case handling for "x leech recovers y"
    if (skillModList.Flag(cfg, 'ManaLeechRecoversEnergyShield')) {
      output.EnergyShieldLeechInstantProportion = m_min(output.EnergyShieldLeechInstantProportion + output.ManaLeechInstantProportion, 1);
    }

    // Base leech range & breakdown per resource (Stage 1 output & breakdown)
    for (const res of baseResourceList) {
      if ((output[res + 'LeechInstantProportion'] ?? 0) >= 1) {
        output[res + 'LeechDuration'] = 0;
        output[res + 'LeechInstances'] = 0;
      }
      const [handEffective, activeInst, critActive, rollData] = calcHandEffectiveLeech(output, res, !!breakdown);
      output[res + 'LeechActiveInstances'] = activeInst;
      output[res + 'LeechCritActiveChance'] = critActive;
      output[res + 'LeechBaseEffective'] = (output[res + 'LeechInstantProportion'] ?? 0) >= 1 ? (output[res + 'LeechAmountAvg'] ?? 0) : handEffective;
      const hitMinAmt = output[res + 'LeechAmountHitMin'] ?? 0;
      const hitMaxAmt = output[res + 'LeechAmountHitMax'] ?? 0;
      const critMinAmt = output[res + 'LeechAmountCritMin'] ?? 0;
      const critMaxAmt = output[res + 'LeechAmountCritMax'] ?? 0;
      let baseMin: number, baseMax: number;
      if (critChance >= 1 || (hitMaxAmt <= 0 && critMaxAmt > 0)) {
        baseMin = critMinAmt, baseMax = critMaxAmt;
      } else if (critChance <= 0) {
        baseMin = hitMinAmt, baseMax = hitMaxAmt;
      } else {
        baseMin = m_min(hitMinAmt, critMinAmt);
        baseMax = m_max(hitMaxAmt, critMaxAmt);
      }
      output[res + 'LeechBaseMin'] = baseMin;
      output[res + 'LeechBaseMax'] = baseMax;

      if (breakdown && baseMax > 0) {
        [breakdown[res + 'LeechBase'], breakdown[res + 'LeechBaseCrit']] = breakdown.leechBase(output, res, dmgTypeList, handHitRate, leechPassData, totalCritMax, rollData, skillData.showAverage);
      }
    }

    // Leech (per-hand) end

    // Calculate gain on hit
    if (skillFlags.totem || skillFlags.fakeHit) {
      output.LifeOnHit = 0;
      output.EnergyShieldOnHit = 0;
      output.ManaOnHit = 0;
    } else {
      output.LifeOnHit = !skillModList.Flag(cfg, 'CannotGainLife') && !skillModList.Flag(cfg, 'CannotRecoverLifeOutsideLeech') ? (skillModList.Sum('BASE', cfg, 'LifeOnHit') + enemyDB.Sum('BASE', cfg, 'SelfLifeOnHit')) : 0;
      output.EnergyShieldOnHit = !skillModList.Flag(cfg, 'CannotGainEnergyShield') ? (skillModList.Sum('BASE', cfg, 'EnergyShieldOnHit') + enemyDB.Sum('BASE', cfg, 'SelfEnergyShieldOnHit')) : 0;
      output.ManaOnHit = !skillModList.Flag(cfg, 'CannotGainMana') ? (skillModList.Sum('BASE', cfg, 'ManaOnHit') + enemyDB.Sum('BASE', cfg, 'SelfManaOnHit')) : 0;
    }
    output.LifeOnHitRate = output.LifeOnHit * hitRate;
    output.EnergyShieldOnHitRate = output.EnergyShieldOnHit * hitRate;
    output.ManaOnHitRate = output.ManaOnHit * hitRate;

    // Calculate gain on kill
    if (skillFlags.totem) {
      output.LifeOnKill = 0;
      output.EnergyShieldOnKill = 0;
      output.ManaOnKill = 0;
    } else {
      output.LifeOnKill = !skillModList.Flag(cfg, 'CannotGainLife') && !skillModList.Flag(cfg, 'CannotRecoverLifeOutsideLeech') ? (m_floor(skillModList.Sum('BASE', cfg, 'LifeOnKill'))) : 0;
      output.EnergyShieldOnKill = !skillModList.Flag(cfg, 'CannotGainEnergyShield') ? (m_floor(skillModList.Sum('BASE', cfg, 'EnergyShieldOnKill'))) : 0;
      output.ManaOnKill = !skillModList.Flag(cfg, 'CannotGainMana') ? (m_floor(skillModList.Sum('BASE', cfg, 'ManaOnKill'))) : 0;
    }

    // Enemy Regeneration Rate
    output.EnemyLifeRegen = enemyDB.Sum('INC', cfg, 'LifeRegen');
    output.EnemyManaRegen = enemyDB.Sum('INC', cfg, 'ManaRegen');
    output.EnemyEnergyShieldRegen = enemyDB.Sum('INC', cfg, 'EnergyShieldRegen');

    // Calculate average damage and final DPS
    output.AverageHit = totalHitAvg * (1 - output.CritChance / 100) + totalCritAvg * output.CritChance / 100;
    // Fake hit damage is only used for Ailments
    if (skillFlags.fakeHit) {
      output.AverageHit = 0;
    }
    if (skillFlags.monsterExplode) {
      output.AverageHitToMonsterLifePercentage = output.AverageHit / monsterLife * 100;
      if (truthy(skillData.hitChanceIsExplodeChance)) {
        output.HitChance = output.ExplodeChance;
      }
    }
    output.AverageDamage = output.AverageHit * output.HitChance / 100;
    output.TotalDPS = output.AverageDamage * (globalOutput.HitSpeed ?? globalOutput.Speed) * output.DpsMultiplier * quantityMultiplier;
    if (breakdown) {
      if (output.CritEffect !== 1 && !skillFlags.fakeHit) {
        breakdown.AverageHit = [];
        if (skillModList.Flag(skillCfg, 'LuckyHits')) {
          breakdown.AverageHit.push(s_format('(1/3) x %d + (2/3) x %d = %.1f ^8(average from non-crits)', totalHitMin, totalHitMax, totalHitAvg));
        }
        if (skillModList.Flag(skillCfg, 'CritLucky') || skillModList.Flag(skillCfg, 'LuckyHits')) {
          breakdown.AverageHit.push(s_format('(1/3) x %d + (2/3) x %d = %.1f ^8(average from crits)', totalCritMin, totalCritMax, totalCritAvg));
          breakdown.AverageHit.push('');
        }
        breakdown.AverageHit.push(s_format('%.1f x (1 - %.4f) ^8(damage from non-crits)', totalHitAvg, output.CritChance / 100));
        breakdown.AverageHit.push(s_format('+ %.1f x %.4f ^8(damage from crits)', totalCritAvg, output.CritChance / 100));
        breakdown.AverageHit.push(s_format('= %.1f', output.AverageHit));
      }
      if (output.HitChance < 100) {
        breakdown.AverageDamage = [];
        breakdown.AverageDamage.push(s_format('%s:', pass.label));
        breakdown.AverageDamage.push(s_format('%.1f ^8(average hit)', output.AverageHit));
        breakdown.AverageDamage.push(s_format('x %.2f ^8(chance to hit)', output.HitChance / 100));
        breakdown.AverageDamage.push(s_format('= %.1f', output.AverageDamage));
      }
    }

    // Calculate PvP values

    //setup flags
    skillFlags.isPvP = false;
    skillFlags.notAttackPvP = false;
    skillFlags.attackPvP = false;
    skillFlags.weapon1AttackPvP = false;
    skillFlags.weapon2AttackPvP = false;
    skillFlags.notAveragePvP = false;

    if (truthy(env.configInput.PvpScaling)) {
      skillFlags.isPvP = true;
      skillFlags.attackPvP = skillFlags.attack;
      skillFlags.notAttackPvP = !skillFlags.attack;
      skillFlags.weapon1AttackPvP = skillFlags.weapon1Attack;
      skillFlags.weapon2AttackPvP = skillFlags.weapon2Attack;
      skillFlags.notAveragePvP = skillFlags.notAverage;
      let PvpTvalue: any = either(env.configInput.multiplierPvpTvalueOverride, undefined);
      if (truthy(PvpTvalue)) {
        PvpTvalue = PvpTvalue / 1000;
      } else {
        if (truthy(skillData.cooldown)) {
          PvpTvalue = skillData.cooldown;
        } else if (skillFlags.mine) {
          PvpTvalue = (output.MineLayingTime ?? 1) / globalOutput.ActionSpeedMod;
        } else if (skillFlags.trap) {
          PvpTvalue = (output.TrapThrowingTime ?? 1) / globalOutput.ActionSpeedMod;
        } else {
          PvpTvalue = 1 / ((globalOutput.HitSpeed ?? globalOutput.Speed) / globalOutput.ActionSpeedMod) * skillModList.More(cfg, 'PvpTvalueMultiplier');
        }
        if (PvpTvalue > 2147483647) {
          PvpTvalue = 1;
        }
      }
      const PvpMultiplier = skillModList.More(cfg, 'PvpDamageMultiplier');

      const PvpNonElemental1 = data.misc.PvpNonElemental1;
      const PvpNonElemental2 = data.misc.PvpNonElemental2;
      const PvpElemental1 = data.misc.PvpElemental1;
      const PvpElemental2 = data.misc.PvpElemental2;

      const percentageNonElemental = ((output['PhysicalHitAverage'] + output['ChaosHitAverage']) / (totalHitMin + totalHitMax) * 2);
      const percentageElemental = 1 - percentageNonElemental;
      const portionNonElemental = (output.AverageHit / PvpTvalue / PvpNonElemental2) ** PvpNonElemental1 * PvpTvalue * PvpNonElemental2 * percentageNonElemental;
      const portionElemental = (output.AverageHit / PvpTvalue / PvpElemental2) ** PvpElemental1 * PvpTvalue * PvpElemental2 * percentageElemental;
      output.PvpAverageHit = (portionNonElemental + portionElemental) * PvpMultiplier;
      output.PvpAverageDamage = output.PvpAverageHit * output.HitChance / 100;
      output.PvpTotalDPS = output.PvpAverageDamage * (globalOutput.HitSpeed ?? globalOutput.Speed) * output.DpsMultiplier;

      // fix for these being nan
      if (Number.isNaN(output.PvpAverageHit)) {
        output.PvpAverageHit = 0;
      }
      if (Number.isNaN(output.PvpAverageDamage)) {
        output.PvpAverageDamage = 0;
      }
      if (Number.isNaN(output.PvpTotalDPS)) {
        output.PvpTotalDPS = 0;
      }

      if (breakdown) {
        breakdown.PvpAverageHit = [];
        const percentBoth = (percentageNonElemental > 0) && (percentageElemental > 0);
        breakdown.PvpAverageHit.push(s_format('Pvp Formula is (D/(T*M))^E*T*%s, where D is the damage, T is the time taken,', percentBoth ? 'M*P' : 'M'));
        breakdown.PvpAverageHit.push(s_format(' M is the multiplier%s', percentBoth ? ', E is the exponent and P is the percentage of that type (ele or non ele)' : ' and E is the exponent'));
        if (percentBoth) {
          breakdown.PvpAverageHit.push(s_format('(M= %.1f for ele and %.1f for non-ele)(E= %.2f for ele and %.2f for non-ele)', PvpElemental2, PvpNonElemental2, PvpElemental1, PvpNonElemental1));
          breakdown.PvpAverageHit.push(s_format('(%.1f / (%.2f * %.1f)) ^ %.2f * %.2f * %.1f * %.2f = %.1f', output.AverageHit, PvpTvalue, PvpNonElemental2, PvpNonElemental1, PvpTvalue, PvpNonElemental2, percentageNonElemental, portionNonElemental));
          breakdown.PvpAverageHit.push(s_format('(%.1f / (%.2f * %.1f)) ^ %.2f * %.2f * %.1f * %.2f = %.1f', output.AverageHit, PvpTvalue, PvpElemental2, PvpElemental1, PvpTvalue, PvpElemental2, percentageElemental, portionElemental));
          breakdown.PvpAverageHit.push(s_format('(portionNonElemental + portionElemental)%s', PvpMultiplier !== 1 ? ' * PvP multiplier' : ' '));
          if (PvpMultiplier !== 1) {
            breakdown.PvpAverageHit.push(s_format('(%.1f + %.1f) * %g', portionNonElemental, portionElemental, PvpMultiplier));
          } else {
            breakdown.PvpAverageHit.push(s_format('%.1f + %.1f', portionNonElemental, portionElemental));
          }
        } else if (percentageElemental <= 0) {
          breakdown.PvpAverageHit.push(s_format('(M= %.1f for non-ele)(E= %.2f for non-ele)', PvpNonElemental2, PvpNonElemental1));
          breakdown.PvpAverageHit.push(s_format('(%.1f / (%.2f * %.1f)) ^ %.2f * %.2f * %.1f = %.1f', output.AverageHit, PvpTvalue, PvpNonElemental2, PvpNonElemental1, PvpTvalue, PvpNonElemental2, portionNonElemental));
          if (PvpMultiplier !== 1) {
            breakdown.PvpAverageHit.push(s_format('%.1f * %g ^8(portionNonElemental * PvP multiplier)', portionNonElemental, PvpMultiplier));
          }
        } else if (percentageNonElemental <= 0) {
          breakdown.PvpAverageHit.push(s_format('(M= %.1f for ele)(E= %.2f for ele)', PvpElemental2, PvpElemental1));
          breakdown.PvpAverageHit.push(s_format('(%.1f / (%.2f * %.1f)) ^ %.2f * %.2f * %.1f = %.1f', output.AverageHit, PvpTvalue, PvpElemental2, PvpElemental1, PvpTvalue, PvpElemental2, portionElemental));
          if (PvpMultiplier !== 1) {
            breakdown.PvpAverageHit.push(s_format('%.1f * %g ^8(portionElemental * PvP multiplier)', portionElemental, PvpMultiplier));
          }
        }
        breakdown.PvpAverageHit.push(s_format('= %.1f', output.PvpAverageHit));
        if (isAttack) {
          breakdown.PvpAverageDamage = [];
          breakdown.PvpAverageDamage.push(s_format('%s:', pass.label));
          breakdown.PvpAverageDamage.push(s_format('%.1f ^8(average pvp hit)', output.PvpAverageHit));
          breakdown.PvpAverageDamage.push(s_format('x %.2f ^8(chance to hit)', output.HitChance / 100));
          breakdown.PvpAverageDamage.push(s_format('= %.1f', output.PvpAverageDamage));
        }
      }
    }
  }

  if (isAttack) {
    // Combine crit stats, average damage and DPS
    combineStat('PreEffectiveCritChance', 'AVERAGE');
    combineStat('CritChance', 'CRIT');
    combineStat('PreEffectiveCritMultiplier', 'AVERAGE');
    combineStat('CritMultiplier', 'AVERAGE');
    combineStat('CritBifurcates', 'AVERAGE');
    combineStat('AverageDamage', 'DPS');
    combineStat('PvpAverageDamage', 'DPS');
    combineStat('DpsMultiplier', 'DPS');
    combineStat('AftershockChance', 'AVERAGE');
    combineStat('AftershockEffect', 'AVERAGE');
    combineStat('TotalDPS', 'DPS');
    combineStat('PvpTotalDPS', 'DPS');
    combineStat('LifeOnHit', 'DPS');
    combineStat('LifeOnHitRate', 'DPS');
    combineStat('LifeOnKill', 'DPS');
    combineStat('EnergyShieldOnHit', 'DPS');
    combineStat('EnergyShieldOnHitRate', 'DPS');
    combineStat('EnergyShieldOnKill', 'DPS');
    combineStat('ManaOnHit', 'DPS');
    combineStat('ManaOnHitRate', 'DPS');
    combineStat('ManaOnKill', 'DPS');
    for (const damageType of dmgTypeList) {
      combineStat(damageType + 'StoredCombinedAvg', 'DPS');
    }
    // Crossbows:
    if (activeSkill.skillTypes[SkillType.CrossbowSkill] && !activeSkill.skillTypes[SkillType.Grenade]) {
      // Combine stats related to reload and bolt functionality
      combineStat('FiringRate', 'AVERAGE');
      combineStat('ReloadTime', 'AVERAGE');
      combineStat('EffectiveReloadTime', 'AVERAGE');
      combineStat('ReloadRate', 'AVERAGE');
      combineStat('BoltCount', 'AVERAGE');
      combineStat('EffectiveBoltCount', 'AVERAGE');
      combineStat('TotalFiringTime', 'AVERAGE');
      combineStat('ChanceToNotConsumeAmmo', 'AVERAGE');
      combineStat('ChanceToReloadInstantly', 'AVERAGE');

      // Add stats related to "Chance to not consume a bolt" to breakdown
      if (breakdown) {
        if (truthy(output.ChanceToNotConsumeAmmo)) {
          breakdown.EffectiveBoltCount = [];
          breakdown.EffectiveBoltCount.push(s_format('%d ^8(bolt count)', output.BoltCount));
          breakdown.EffectiveBoltCount.push(s_format('/ (1 - %.2f) ^8(chance to not consume)', m_min(output.ChanceToNotConsumeAmmo / 100, 1)));
          breakdown.EffectiveBoltCount.push(s_format('\n'));
          breakdown.EffectiveBoltCount.push(s_format('= %.2f ^8(effective bolt count)', output.EffectiveBoltCount ?? (1 / 0))); // 1/0 is used as a stand-in for "infinite"
        }
        if (truthy(output.ChanceToReloadInstantly)) {
          breakdown.EffectiveReloadTime = [];
          breakdown.EffectiveReloadTime.push(s_format('%.2f ^8(reload time)', output.ReloadTime));
          breakdown.EffectiveReloadTime.push(s_format('* (1 - %.2f) ^8(chance to reload instantly)', m_min(output.ChanceToReloadInstantly / 100, 1)));
          breakdown.EffectiveReloadTime.push(s_format('\n'));
          breakdown.EffectiveReloadTime.push(s_format('= %.2f ^8(effective reload time)', output.EffectiveReloadTime));
        }

      }
      // Game data specifies "base skill show average damage instead of dps" for many crossbow skills, where that doesn't make sense for PoB (e.g. Explosive Shot)
      skillData.showAverage = false;
      skillFlags.showAverage = false;
      skillFlags.notAverage = true;
    }
    if (breakdown) {
      if (skillFlags.bothWeaponAttack) {
        for (const critStat of ['PreEffectiveCritChance', 'CritChance']) {
          const combinedBreakdown: any = ['Both weapons:'];
          for (const pass of passList) {
            combinedBreakdown.push(pass.label + ':');
            if (pass.breakdown[critStat]) {
              for (const line of pass.breakdown[critStat]) {
                combinedBreakdown.push(line);
              }
            } else {
              combinedBreakdown.push(s_format('%.2f%%', pass.output[critStat]));
            }
          }
          combinedBreakdown.push(s_format('= %.2f%% ^8(average)', output[critStat]));
          breakdown[critStat] = combinedBreakdown;
        }
      } else {
        const handBreakdown = skillFlags.weapon1Attack && breakdown.MainHand || breakdown.OffHand;
        breakdown.PreEffectiveCritChance = handBreakdown.PreEffectiveCritChance;
        breakdown.CritChance = handBreakdown.CritChance;
      }
      const breakdownSource = skillFlags.weapon1Attack ? 'MainHand.CritChance' : 'OffHand.CritChance';
      if (breakdown.PreEffectiveCritChance) {
        breakdown.PreEffectiveCritChance.breakdownSource = breakdownSource;
      }
      if (breakdown.CritChance) {
        breakdown.CritChance.breakdownSource = breakdownSource;
      }
    }
    if (skillFlags.bothWeaponAttack) {
      if (breakdown) {
        breakdown.AverageDamage = [];
        breakdown.AverageDamage.push('Both weapons:');
        if (truthy(skillData.combinesHitsWhenDualWielding)) {
          breakdown.AverageDamage.push(s_format('%.1f + %.1f ^8(skill hits with both weapons at once)', output.MainHand.AverageDamage, output.OffHand.AverageDamage));
        } else if (truthy(skillData.doubleHitsWhenDualWielding)) {
          breakdown.AverageDamage.push(s_format('(%.1f + %.1f) / 2 ^8(skill hits once with each weapon)', output.MainHand.AverageDamage, output.OffHand.AverageDamage));
        } else {
          breakdown.AverageDamage.push(s_format('(%.1f + %.1f) / 2 ^8(skill alternates weapons)', output.MainHand.AverageDamage, output.OffHand.AverageDamage));
        }
        breakdown.AverageDamage.push(s_format('= %.1f', output.AverageDamage));
        if (skillFlags.isPvP) {
          breakdown.PvpAverageDamage = [];
          breakdown.PvpAverageDamage.push('Both weapons:');
          if (truthy(skillData.combinesHitsWhenDualWielding)) {
            breakdown.PvpAverageDamage.push(s_format('%.1f + %.1f ^8(skill hits with both weapons at once)', output.MainHand.PvpAverageDamage, output.OffHand.PvpAverageDamage));
          } else {
            breakdown.PvpAverageDamage.push(s_format('(%.1f + %.1f) / 2 ^8(skill alternates weapons)', output.MainHand.PvpAverageDamage, output.OffHand.PvpAverageDamage));
          }
          breakdown.PvpAverageDamage.push(s_format('= %.1f', output.PvpAverageDamage));
        }
      }
    }
  }

  output.AverageBurstHits = either(skillData.averageBurstHits, (output.Repeats > 1 ? output.Repeats : undefined) ?? output.AverageBurstHits ?? 1);
  if (skillFlags.bothWeaponAttack && truthy(skillData.doubleHitsWhenDualWielding)) {
    // AverageDamage is the average of both weapons, but each strike hits once with each of them
    output.AverageBurstHits = output.AverageBurstHits * 2;
  }
  output.ShowBurst = output.AverageBurstHits > 1;
  const repeatPenalty = skillModList.Flag(undefined, 'HasSeals') && skillModList.Flag(undefined, 'DamageSeal') && !skillModList.Flag(undefined, 'NoRepeatBonuses') ? calcLib.mod(skillModList, skillCfg, 'SealRepeatPenalty') : 1;
  const repeatDamage = output.AverageDamage * (output.AverageBurstHits - 1) * repeatPenalty;
  output.AverageBurstDamage = output.AverageDamage + repeatDamage;
  if (breakdown && output.ShowBurst) {
    const burst: any = [s_format('%.1f ^8(average damage)', output.AverageDamage)];
    if (repeatPenalty !== 1) {
      burst.push(s_format('x %.2f ^8(number of repeats)', output.AverageBurstHits - 1));
      burst.push(s_format('x %.2f ^8(repeat penalty)', repeatPenalty));
      burst.push(s_format('= %.1f ^8(repeat damage total)', repeatDamage));
      burst.push('');
      burst.push(s_format('+ %.1f ^8(first hit)', output.AverageDamage));
    } else {
      burst.push(s_format('x %.2f ^8(number of hits)', output.AverageBurstHits));
    }
    burst.push(s_format('= %.1f ^8(total burst damage)', output.AverageBurstDamage));
    breakdown.AverageBurstDamage = burst;
  }

  if (env.mode === 'CALCS') {
    if (truthy(skillData.showAverage)) {
      output.DisplayDamage = formatNumSep(s_format('%.1f', output.AverageDamage)) + ' average damage';
    } else {
      output.DisplayDamage = formatNumSep(s_format('%.1f', output.TotalDPS)) + ' DPS';
    }
  }
  if (breakdown) {
    if (isAttack) {
      breakdown.TotalDPS = [
        s_format('%.1f ^8(average damage)', output.AverageDamage),
        truthy(output.HitSpeed) ? s_format('x %.2f ^8(hit rate)', output.HitSpeed) : s_format('x %.2f ^8(attack rate)', output.Speed),
      ];
    } else if (truthy(skillData.triggered)) {
      breakdown.TotalDPS = [
        s_format('%.1f ^8(average damage)', output.AverageDamage),
        truthy(output.HitSpeed) ? s_format('x %.2f ^8(hit rate)', output.HitSpeed) : s_format('x %.2f ^8(trigger rate)', output.Speed),
      ];
    } else {
      breakdown.TotalDPS = [
        s_format('%.1f ^8(average hit)', output.AverageDamage),
        truthy(output.HitSpeed) ? s_format('x %.2f ^8(hit rate)', output.HitSpeed) : s_format('x %.2f ^8(cast rate)', output.Speed),
      ];
    }
    let dpsMultiplier = output.DpsMultiplier;
    if (truthy(output.AftershockEffect) && output.AftershockEffect !== 1) {
      breakdown.TotalDPS.push(s_format('x %.2f ^8(%d%% Surpassing chance to cause an Aftershock)', output.AftershockEffect, output.AftershockChance));
      dpsMultiplier = round(dpsMultiplier / output.AftershockEffect, 4);
    }
    if (dpsMultiplier !== 1) {
      breakdown.TotalDPS.push(s_format('x %g ^8(DPS multiplier for this skill)', dpsMultiplier));
    }
    if (quantityMultiplier > 1) {
      breakdown.TotalDPS.push(s_format('x %g ^8(quantity multiplier for this skill)', quantityMultiplier));
    }
    breakdown.TotalDPS.push(s_format('= %.1f', output.TotalDPS));
    if (skillFlags.isPvP) {
      let rateType = 'cast';
      if (isAttack) {
        rateType = 'attack';
      } else if (truthy(skillData.triggered)) {
        rateType = 'trigger';
      }
      breakdown.PvpTotalDPS = [
        s_format('%.1f ^8(average pvp hit)', output.PvpAverageDamage),
        truthy(output.HitSpeed) ? s_format('x %.2f ^8(hit rate)', output.HitSpeed) : s_format('x %.2f ^8(%s rate)', output.Speed, rateType),
      ];
      if (output.DpsMultiplier !== 1) {
        breakdown.PvpTotalDPS.push(s_format('x %g ^8(DPS multiplier for this skill)', output.DpsMultiplier));
      }
      if (quantityMultiplier > 1) {
        breakdown.PvpTotalDPS.push(s_format('x %g ^8(quantity multiplier for this skill)', quantityMultiplier));
      }
      breakdown.PvpTotalDPS.push(s_format('= %.1f', output.PvpTotalDPS));
    }
  }

  if (skillFlags.minion) {
    skillData.summonSpeed = output.SummonedMinionsPerCast * (output.HitSpeed ?? output.Speed) * output.DpsMultiplier;
  }

  // Leech (combined): Combine per-hand leech stats, apply global modifiers, and fill breakdowns
  // Handles dual-wield combination, "LeechAmount" mods, enemy "LeechResistance", recovery rate, and On-Hit totals
  const hitRate = output.HitChance / 100 * (globalOutput.HitSpeed ?? globalOutput.Speed) * (output.DpsMultiplier ?? 1);

  const enemyLeechResistance = perLevel(data.monsterLeechResistanceTable, env.enemyLevel) / 100;
  const enemyLeechResMod = m_max((100 - enemyLeechResistance) / 100, 0);

  const leechBreakdownData: any = breakdown ? {} : undefined;
  for (const res of baseResourceList) {
    const amountMod = m_max(calcLib.mod(skillModList, skillCfg, res + 'LeechAmount'), 0);
    const recoveryRateMod = output[res + 'RecoveryRateMod'] ?? 1;

    // Combine attack-specific
    let effectiveRaw = 0, activeInstances = 0;
    let mhAmount = 0, ohAmount = 0;
    let mhInstances = 0, ohInstances = 0;
    let combinedHitCapped = false;
    let alternatingNonOverlap = false;

    if (isAttack) {
      combineStat(res + 'LeechInstantProportion', 'AVERAGE');
      combineStat(res + 'LeechAmountAvg', 'DPS');
      combineStat(res + 'LeechDuration', 'OR');
      if (skillFlags.bothWeaponAttack && (output[res + 'LeechInstantProportion'] ?? 0) < 1 && (output[res + 'LeechDuration'] ?? 0) <= 0) {
        output[res + 'LeechDuration'] = m_max(output.MainHand[res + 'LeechDuration'] ?? 0, output.OffHand[res + 'LeechDuration'] ?? 0);
      }

      [mhAmount, mhInstances] = calcHandEffectiveLeech(output.MainHand, res);
      [ohAmount, ohInstances] = calcHandEffectiveLeech(output.OffHand, res);

      if (skillFlags.bothWeaponAttack) {
        if (truthy(skillData.combinesHitsWhenDualWielding)) {
          // Both weapons combine into a single hit capped at LeechDmgCap
          const mhHit = output.MainHand.AverageHit ?? 0;
          const ohHit = output.OffHand.AverageHit ?? 0;
          const combinedHit = mhHit + ohHit;
          const cap = data.misc.LeechDmgCap;
          if (combinedHit > cap && mhHit > 0 && ohHit > 0) {
            const mhCapScale = mhHit / m_min(cap, mhHit);
            const ohCapScale = ohHit / m_min(cap, ohHit);
            const combinedScale = cap / combinedHit;
            effectiveRaw = (mhAmount * mhCapScale + ohAmount * ohCapScale) * combinedScale;
            const mhAvg = output.MainHand[res + 'LeechAmountAvg'] ?? 0;
            const ohAvg = output.OffHand[res + 'LeechAmountAvg'] ?? 0;
            output[res + 'LeechAmountAvg'] = (mhAvg * mhCapScale + ohAvg * ohCapScale) * combinedScale;
            combinedHitCapped = true;
          } else {
            effectiveRaw = mhAmount + ohAmount;
          }
          activeInstances = m_max(mhInstances, ohInstances);
        } else if (truthy(skillData.doubleHitsWhenDualWielding)) {
          // Both weapons hit separately on the same attack: strongest instance applies, with pooled roll boost when both hands overlap
          const pooledAmount = (mhAmount > 0 && ohAmount > 0) ? calcPooledDualWieldLeech(output.MainHand, output.OffHand, res, mhInstances, ohInstances) : 0;
          effectiveRaw = m_max(mhAmount, ohAmount, pooledAmount);
          activeInstances = m_max(mhInstances, ohInstances);
          if (truthy(skillData.showAverage)) {
            // Single attack hits with both weapons, so instant leech sums both hands
            output[res + 'LeechAmountAvg'] = (output.MainHand[res + 'LeechAmountAvg'] ?? 0) + (output.OffHand[res + 'LeechAmountAvg'] ?? 0);
          }
        } else {
          // Alternating weapons
          if (truthy(skillData.showAverage)) {
            // Single attack swings one weapon (50% MH / 50% OH), never both
            mhInstances = mhInstances * 0.5;
            ohInstances = ohInstances * 0.5;
          }
          activeInstances = mhInstances + ohInstances;
          if (activeInstances > 0 && (activeInstances < 1 || truthy(skillData.showAverage))) {
            // Non-overlapping alternating hits: each hand runs separately during its share of uptime
            effectiveRaw = (mhAmount * mhInstances + ohAmount * ohInstances) / activeInstances;
            alternatingNonOverlap = true;
          } else {
            // Overlapping alternating hits: strongest active instance applies
            effectiveRaw = m_max(mhAmount, ohAmount);
          }
        }
      } else {
        // Single weapon
        // REVIEW: I believe 1.0 introduces dual wield modes where the mainhand hits twice instead, which is not yet covered here
        if (mhAmount >= ohAmount) {
          effectiveRaw = mhAmount, activeInstances = mhInstances;
        } else {
          effectiveRaw = ohAmount, activeInstances = ohInstances;
        }
      }
    } else {
      // Non-attacks
      [effectiveRaw, activeInstances] = calcHandEffectiveLeech(output, res);
    }

    const duration = output[res + 'LeechDuration'] ?? 0;
    const instantProp = output[res + 'LeechInstantProportion'] ?? 0;
    output[res + 'LeechInstances'] = activeInstances;

    // Hit-based leech (affected by 40k dmg cap & enemy leech resistance)
    const hitAvgScaled = (output[res + 'LeechAmountAvg'] ?? 0) * amountMod * enemyLeechResMod;
    const hitInstantPerHit = hitAvgScaled * instantProp;
    const hitInstantRate = truthy(skillData.showAverage) ? 0 : (hitInstantPerHit * hitRate);
    const hitOverTimeScaled = effectiveRaw * amountMod * enemyLeechResMod;
    const hitOverTimeAmount = hitOverTimeScaled * (1 - instantProp);
    const hitOverTimeRate = duration > 0 ? (hitOverTimeAmount / duration) * recoveryRateMod * m_min(activeInstances, 1) : 0;

    output[res + 'LeechAmountInstant'] = hitInstantPerHit;
    output[res + 'LeechRateInstant'] = hitInstantRate;
    output[res + 'LeechRateOverTime'] = hitOverTimeRate;
    output[res + 'LeechAmountTotal'] = hitOverTimeAmount + hitInstantPerHit;
    output[res + 'LeechRateTotal'] = hitInstantRate + hitOverTimeRate;
    output[res + 'LeechAmountPerHit'] = hitInstantPerHit + (truthy(skillData.showAverage) ? (hitOverTimeAmount * m_min(activeInstances, 1)) : (hitAvgScaled * (1 - instantProp))) * recoveryRateMod;

    if (leechBreakdownData) {
      leechBreakdownData[res] = {
        amountMod: amountMod,
        hitRawAmount: effectiveRaw,
        avgBasePerHit: output[res + 'LeechAmountAvg'] ?? 0,
        hitOverTimeScaled: hitOverTimeScaled,
        hitOverTimeAmount: hitOverTimeAmount,
        hitInstantPerHit: hitInstantPerHit,
        overTimeInstances: activeInstances,
        isDualWield: isAttack && skillFlags.bothWeaponAttack,
        combinesHits: skillData.combinesHitsWhenDualWielding,
        doubleHits: skillData.doubleHitsWhenDualWielding,
        combinedHitCapped: combinedHitCapped,
        alternatingNonOverlap: alternatingNonOverlap,
        mhAmount: mhAmount,
        ohAmount: ohAmount,
        mhAvg: isAttack ? (output.MainHand[res + 'LeechAmountAvg'] ?? 0) : 0,
        ohAvg: isAttack ? (output.OffHand[res + 'LeechAmountAvg'] ?? 0) : 0,
        mhInstances: mhInstances,
        ohInstances: ohInstances,
      };
    }
  }

  // Disable non-instant life leech if necessary
  if (skillModList.Flag(undefined, 'UnaffectedByNonInstantLifeLeech')) {
    output.LifeLeechRateOverTime = 0;
    output.LifeLeechInstances = 0;
    output.LifeLeechAmountTotal = output.LifeLeechAmountInstant;
    output.LifeLeechRateTotal = output.LifeLeechRateInstant;
    output.LifeLeechAmountPerHit = output.LifeLeechAmountInstant;
  }

  // On full life, Immortal Ambition treats life leech as energy shield leech
  if (skillModList.Flag(undefined, 'ImmortalAmbition')) {
    output.EnergyShieldLeechRateTotal = output.EnergyShieldLeechRateTotal + output.LifeLeechRateTotal;
    output.EnergyShieldLeechAmountTotal = output.EnergyShieldLeechAmountTotal + output.LifeLeechAmountTotal;
    output.EnergyShieldLeechAmountPerHit = output.EnergyShieldLeechAmountPerHit + output.LifeLeechAmountPerHit;
    output.LifeLeechRateTotal = 0;
    output.LifeLeechAmountTotal = 0;
    output.LifeLeechAmountPerHit = 0;
  }

  skillFlags.leechLife = output.LifeLeechRateTotal > 0 || output.LifeLeechAmountPerHit > 0;
  skillFlags.leechES = output.EnergyShieldLeechRateTotal > 0 || output.EnergyShieldLeechAmountPerHit > 0;
  skillFlags.leechMana = output.ManaLeechRateTotal > 0 || output.ManaLeechAmountPerHit > 0;

  if (truthy(skillData.showAverage)) {
    output.LifeLeechGainPerHit = output.LifeLeechAmountPerHit + output.LifeOnHit;
    output.EnergyShieldLeechGainPerHit = output.EnergyShieldLeechAmountPerHit + output.EnergyShieldOnHit;
    output.ManaLeechGainPerHit = output.ManaLeechAmountPerHit + output.ManaOnHit;
  } else {
    output.LifeLeechGainRate = output.LifeLeechRateTotal + output.LifeOnHitRate;
    output.EnergyShieldLeechGainRate = output.EnergyShieldLeechRateTotal + output.EnergyShieldOnHitRate;
    output.ManaLeechGainRate = output.ManaLeechRateTotal + output.ManaOnHitRate;
  }
  if (breakdown) {
    const leechFlagMap: Record<string, any> = { Life: skillFlags.leechLife, EnergyShield: skillFlags.leechES, Mana: skillFlags.leechMana };
    for (const res of baseResourceList) {
      if (leechFlagMap[res]) {
        const leechData = leechBreakdownData[res];
        const rawSpeedMod = calcLib.mod(skillModList, skillCfg, res + 'LeechRate');
        breakdown[res + 'LeechDuration'] = breakdown.leechDuration(res, rawSpeedMod);
        breakdown[res + 'LeechAmount'] = breakdown.leechAmount(res, leechData, enemyLeechResistance, env.enemyLevel);
        breakdown[res + 'Leech'] = breakdown.leechRate(res, hitRate, leechData);
      }
      if ((output[res + 'OnHitRate'] ?? 0) > 0) {
        breakdown[res + 'OnHitRate'] = [
          s_format('%.1f ^8(gain per hit)', output[res + 'OnHit'] ?? 0),
          s_format('x %.2f ^8(hits per second)', hitRate),
          s_format('= %.1f ^8per second', output[res + 'OnHitRate']),
        ];
      }
      if (leechFlagMap[res] || (output[res + 'OnHitRate'] ?? 0) > 0 || (output[res + 'OnHit'] ?? 0) > 0) {
        breakdown[res + 'LeechGain'] = breakdown.leechGain(res, hitRate, breakdown[res + 'Leech']);
      }
    }
  }
  // Leech (combined) end

  const ailmentData = data.nonDamagingAilment;
  for (const ailment of ailmentTypeList) {
    skillFlags[ailment.toLowerCase()] = false;
  }
  skillFlags.impale = false;

  // Calculate ailment thresholds
  const enemyThreshold = perLevel(data.monsterAilmentThresholdTable, env.enemyLevel) * calcLib.mod(enemyDB, undefined, 'EnemyAilmentThreshold');
  output['EnemyAilmentThreshold'] = enemyThreshold;


  // Calculate ailments and debuffs (poison, bleed, ignite, impale, exposure, etc)
  for (const pass of passList) {
    globalOutput = skillOutput; globalBreakdown = skillBreakdown;
    const source = pass.source;
    const output = pass.output;
    const cfg = pass.cfg;
    const breakdown = pass.breakdown;

    // Legacy PoE1 ailments (to be removed later): Scorched, Brittle, Sapped, Impale
    output.ImpaleChance = 0;
    output.ImpaleChanceOnCrit = 0;
    output.ScorchChance = 0;
    output.BrittleChance = 0;
    output.SappedChance = 0;
    output.ChaosPoisonChance = 0;

    // address Weapon1H interaction with Ailment for nodes like Coated Arms (PoE1: Sleight of Hand)
    // bit.and on cfg.flags confirms if the skill has the 1H flag
    // if so, bit.or on the targetCfg (e.g. dotCfg) to guarantee for calculations like Sum("INC") and breakdown
    function checkWeapon1HFlags(targetCfg: any): void {
      targetCfg.flags = targetCfg.flags | (cfg.flags & ModFlag.Weapon1H);
    }

    function allowsAilment(ailment: string): boolean {
      return !skillFlags.fakeHit || activeSkill.fakeHitAilment === ailment;
    }

    // Check if the skill can inflict a given ailment
    function canDoAilment(ailmentType: string, damageType: string, defaultDamageTypes?: any): boolean {
      if (!canDeal[damageType] || !allowsAilment(ailmentType)) {
        return false;
      }
      // Unbound expands the eligible hit damage types, subject to the same ailment restrictions.
      const unbound = (ailmentType === 'Shock' || ailmentType === 'Ignite' || ailmentType === 'Chill' || ailmentType === 'Freeze')
        && skillModList.Flag(cfg, 'AllDamageContributesToElementalAilments');
      if ((unbound || (defaultDamageTypes && defaultDamageTypes[damageType])
        || (ailmentData[ailmentType] && damageType === ailmentData[ailmentType].associatedType))) {
        if (skillModList.Flag(cfg, damageType + 'Cannot' + ailmentType) || skillModList.Flag(cfg, 'Cannot' + ailmentType)) {
          return false;
        }
        return true;
      }
      // Process overrides eg. LightningCanFreeze
      if (skillModList.Flag(cfg, damageType + 'Can' + ailmentType) || skillModList.Flag(cfg, 'Can' + ailmentType)) {
        return true;
      }
      return false;
    }

    /** Calculates normal and crit damage to be used in non-damaging ailment calculations: average hit damage, average crit damage */
    function calcAverageUnmitigatedSourceDamage(ailment: string, defaultDamageTypes?: any): readonly [number, number] {
      const canCrit = !skillModList.Flag(cfg, 'AilmentsAreNeverFromCrit');
      let sourceHitDmg = 0, sourceCritDmg = 0;
      for (const dmg_type of dmgTypeList) {
        if (canDoAilment(ailment, dmg_type, defaultDamageTypes)) {
          sourceHitDmg = sourceHitDmg + output[dmg_type + 'HitAverage'];
          if (canCrit) {
            sourceCritDmg = sourceCritDmg + output[dmg_type + 'CritAverage'];
          }
        }
      }
      return [sourceHitDmg, sourceCritDmg];
    }

    /** Calculates damage to be used in damaging ailment calculations: min / max hit, min / max crit damage. `afterMitigation`: apply the enemy's resistances and damage taken modifiers */
    function calcMinMaxUnmitigatedAilmentSourceDamage(ailment: string, defaultDamageTypes?: any, afterMitigation?: boolean): readonly [number, number, number, number] {
      const canCrit = !skillModList.Flag(cfg, 'AilmentsAreNeverFromCrit');
      let hitMin = 0, hitMax = 0;
      let critMin = 0, critMax = 0;
      for (const damageType of dmgTypeList) {
        if (canDoAilment(ailment, damageType, defaultDamageTypes)) {
          let override = skillModList.Override(cfg, ailment + damageType + 'HitDamage');
          const more = skillModList.More(cfg, damageType + ailment + 'Buildup') * ((afterMitigation ? output[damageType + 'EffMult'] : undefined) ?? 1);
          const ailmentHitMin = override ?? output[damageType + 'StoredHitMin'] ?? 0;
          const ailmentHitMax = override ?? output[damageType + 'StoredHitMax'] ?? 0;
          hitMin = hitMin + ailmentHitMin * more;
          hitMax = hitMax + ailmentHitMax * more;
          output[ailment + damageType + 'Min'] = ailmentHitMin * more;
          output[ailment + damageType + 'Max'] = ailmentHitMax * more;
          if (canCrit) {
            override = skillModList.Override(cfg, ailment + damageType + 'CritDamage');
            critMin = critMin + (override ?? output[damageType + 'StoredCritMin'] ?? 0) * more;
            critMax = critMax + (override ?? output[damageType + 'StoredCritMax'] ?? 0) * more;
          }
        }
      }
      return [hitMin, hitMax, critMin, critMax];
    }

    /** Calculates damage to be used in poise related ailment calculations: min / max / avg hit, min / max / avg crit damage */
    function calcMinMaxPoiseSourceDamage(ailment: string, defaultDamageTypes?: any): readonly [number, number, number, number, number, number, number] {
      const canCrit = !skillModList.Flag(cfg, 'AilmentsAreNeverFromCrit');
      let hitMin = 0, hitMax = 0, hitAvg = 0;
      let critMin = 0, critMax = 0, critAvg = 0;
      let poseDamageAvg = 0;
      const critChance = output.CritChance;
      for (const damageType of dmgTypeList) {
        if (canDoAilment(ailment, damageType, defaultDamageTypes)) {
          let override = skillModList.Override(cfg, ailment + damageType + 'HitDamage');
          const more = skillModList.More(cfg, damageType + ailment + 'Buildup');
          const ailmentHitMin = override ?? output[damageType + 'StoredHitMin'] ?? 0;
          const ailmentHitMax = override ?? output[damageType + 'StoredHitMax'] ?? 0;
          const ailmentAverage = override ?? output[damageType + 'HitAverage'] ?? 0;
          const effMulti = output[damageType + 'EffMult'] ?? 1;
          hitMin = hitMin + ailmentHitMin * more * effMulti;
          hitMax = hitMax + ailmentHitMax * more * effMulti;
          hitAvg = hitAvg + ailmentAverage * more;
          output[ailment + damageType + 'Min'] = ailmentHitMin * more;
          output[ailment + damageType + 'Max'] = ailmentHitMax * more;
          output[ailment + damageType + 'Max'] = ailmentAverage * more;
          if (canCrit) {
            override = skillModList.Override(cfg, ailment + damageType + 'CritDamage');
            critMin = critMin + (override ?? output[damageType + 'StoredCritMin'] ?? 0) * more * effMulti;
            critMax = critMax + (override ?? output[damageType + 'StoredCritMax'] ?? 0) * more * effMulti;
            critAvg = critAvg + (override ?? output[damageType + 'CritAverage'] ?? 0) * more;
          }
        }
      }
      if (canCrit) {
        poseDamageAvg = hitAvg * (1 - critChance / 100) + critAvg * critChance / 100;
      } else {
        poseDamageAvg = hitAvg;
      }
      return [hitMin, hitMax, hitAvg, critMin, critMax, critAvg, poseDamageAvg];
    }

    /** Calculate the inflict chance and base damage of a secondary effect (bleed/poison/ignite/shock/freeze) */
    function calcAilmentDamage(ailment: string, sourceCritChance: number, sourceHitDmg: number, sourceCritDmg: number, hideFromBreakdown?: boolean): number {

      const chanceOnHit = output[ailment + 'ChanceOnHit'], chanceOnCrit = output[ailment + 'ChanceOnCrit'];
      // Use sourceCritChance to factor in chance a critical ailment is present
      const chanceFromHit = chanceOnHit * (1 - sourceCritChance / 100);
      const chanceFromCrit = chanceOnCrit * sourceCritChance / 100;
      const chance = chanceFromHit + chanceFromCrit;
      output[ailment + 'Chance'] = chance;
      const baseFromHit = sourceHitDmg * chanceFromHit / (chanceFromHit + chanceFromCrit);
      const baseFromCrit = sourceCritDmg * chanceFromCrit / (chanceFromHit + chanceFromCrit);
      const baseVal = baseFromHit + baseFromCrit;
      const sourceMult = skillModList.More(cfg, ailment + 'AsThoughDealing');
      if (breakdown && chance !== 0 && !hideFromBreakdown) {
        const breakdownChance = breakdown[ailment + 'Chance'] ?? [];
        breakdown[ailment + 'Chance'] = breakdownChance;
        if (breakdownChance.length > 0) {
          breakdownChance.push('');
        }
        if (isAttack) {
          breakdownChance.push(pass.label + ':');
        }
        breakdownChance.push(s_format('Chance on Non-crit: %d%%', chanceOnHit));
        breakdownChance.push(s_format('Chance on Crit: %d%%', chanceOnCrit));
        if (chanceOnHit !== chanceOnCrit) {
          breakdownChance.push('Combined chance:');
          breakdownChance.push(s_format('%d x (1 - %.4f) ^8(chance from non-crits)', chanceOnHit, sourceCritChance / 100));
          breakdownChance.push(s_format('+ %d x %.4f ^8(chance from crits)', chanceOnCrit, sourceCritChance / 100));
          const chancePerHit = chanceOnHit * (1 - sourceCritChance / 100) + chanceOnCrit * sourceCritChance / 100;
          breakdownChance.push(s_format('= %.2f', chancePerHit));
        }
      }
      if (breakdown && baseVal > 0 && !hideFromBreakdown) {
        const breakdownDPS = breakdown[ailment + 'DPS'] ?? [];
        breakdown[ailment + 'DPS'] = breakdownDPS;
        if (breakdownDPS.length > 0) {
          breakdownDPS.push('');
        }
        if (isAttack) {
          breakdownDPS.push(pass.label + ':');
        }
        if (sourceHitDmg === sourceCritDmg || output.CritChance === 0) {
          breakdownDPS.push('Total base DPS per ' + ailment + ':');
          breakdownDPS.push(s_format('%.1f ^8(source damage)', sourceHitDmg));
          if (sourceMult > 1) {
            breakdownDPS.push(s_format('x %.2f ^8(inflicting as though dealing more damage)', sourceMult));
            breakdownDPS.push(s_format('= %.1f', baseVal * sourceMult));
          }
        } else {
          if (baseFromHit > 0) {
            breakdownDPS.push('Damage from Non-crits:');
            breakdownDPS.push(s_format('%.1f ^8(source damage from non-crits)', sourceHitDmg));
            breakdownDPS.push(s_format('x %.3f ^8(portion of instances created by non-crits)', chanceFromHit / (chanceFromHit + chanceFromCrit)));
            if (sourceMult === 1 || baseFromCrit !== 0) {
              breakdownDPS.push(s_format('= %.1f', baseFromHit));
            }
          }
          if (baseFromCrit > 0) {
            breakdownDPS.push('Damage from Crits:');
            breakdownDPS.push(s_format('%.1f ^8(source damage from crits)', sourceCritDmg));
            breakdownDPS.push(s_format('x %.3f ^8(portion of instances created by crits)', chanceFromCrit / (chanceFromHit + chanceFromCrit)));
            if (sourceMult === 1 || baseFromHit !== 0) {
              breakdownDPS.push(s_format('= %.1f', baseFromCrit));
            }
          }
          if (baseFromHit > 0 && baseFromCrit > 0) {
            breakdownDPS.push('Total base DPS per ' + ailment + ':');
            breakdownDPS.push(s_format('%.1f + %.1f', baseFromHit, baseFromCrit));
            if (sourceMult === 1) {
              breakdownDPS.push(s_format('= %.1f', baseVal));
            }
          }
          if (sourceMult > 1) {
            breakdownDPS.push(s_format('x %.2f ^8(inflicting as though dealing more damage)', sourceMult));
            breakdownDPS.push(s_format('= %.1f', baseVal * sourceMult));
          }
        }
      }
      return baseVal;
    }

    /** A condition the ailment's own table does not hold is looked up in the skill's, then in this pass's. */
    const critMetatable: ProxyHandler<Record<string, any>> = {
      get: (target, key) => {
        const own = Reflect.get(target, key);
        return own !== undefined ? own : either(skillCfg.skillCond[key], cfg.skillCond[key]);
      },
    };
    /** Calculate global / breakdown values for a damaging ailment */
    function calcDamagingAilmentOutputs(ailment: string, ailmentDamageType: string, defaultDamageTypes?: any): void {

      if (!canDealDamageOverTime || !canDeal[ailmentDamageType]) {
        return;
      }

      if ((output[ailment + 'ChanceOnHit'] + output[ailment + 'ChanceOnCrit'] + (output[ailmentDamageType + ailment + 'Chance'] ?? 0)) <= 0) {
        return;
      }

      activeSkill[pass.label !== 'Off Hand' ? (ailment.toLowerCase() + 'Cfg') : ('OH' + ailment.toLowerCase() + 'Cfg')] = {
        skillName: skillCfg.skillName,
        skillPart: skillCfg.skillPart,
        skillTypes: skillCfg.skillTypes,
        summonSkillName: skillCfg.summonSkillName,
        slotName: skillCfg.slotName,
        flags: ModFlag.Dot | ModFlag.Ailment | (cfg.flags & ModFlag.WeaponMask) | ((cfg.flags & ModFlag.Melee) !== 0n ? ModFlag.MeleeHit : 0n),
        keywordFlags: (cfg.keywordFlags & ~KeywordFlag.Hit) | (KeywordFlag as any)[ailment] | KeywordFlag.Ailment | (KeywordFlag as any)[ailmentDamageType + 'Dot'],
        skillCond: new Proxy<Record<string, any>>({ CriticalStrike: true }, critMetatable),
        skillDist: skillCfg.skillDist,
      };

      const dotCfg = pass.label !== 'Off Hand' && activeSkill[ailment.toLowerCase() + 'Cfg'] || activeSkill['OH' + ailment.toLowerCase() + 'Cfg'];
      // Assume repeated hits sustain aggravated bleeding for this skill only.
      if (ailment === 'Bleed' && (skillData.aggravateBleedingOnHitChance ?? 0) >= 100) {
        dotCfg.overrideCond = { BleedAggravated: true };
      }
      checkWeapon1HFlags(dotCfg);
      if (breakdown) {
        for (const damageType of dmgTypeList) {
          breakdown[ailment + damageType] = Object.assign([], { damageTypes: [] });
        }
      }

      globalOutput[ailment + 'ChancePerHit'] = output[ailment + 'ChanceOnHit'] * (1 - output.CritChance / 100) + output[ailment + 'ChanceOnCrit'] * output.CritChance / 100;

      // We will be using a weighted average calculation
      let maxStacks = 1;
      const gasCloud = ailment === 'Poison' && skillFlags.gasCloudPoison;
      const necrotic = ailment === 'Poison' && skillFlags.necroticPoison;
      if (gasCloud) {
        globalOutput.GasCloudPoison = true;
      } else if (necrotic) {
        globalOutput.NecroticPoison = true;
        skillFlags.poisonCanStack = true;
        maxStacks = m_huge;
      } else if (skillModList.Flag(skillCfg, ailment + 'CanStack')) {
        skillFlags[ailment.toLowerCase() + 'CanStack'] = true;
        maxStacks = skillModList.Override(cfg, ailment + 'Stacks') ?? ((maxStacks + skillModList.Sum('BASE', cfg, ailment + 'Stacks')) * skillModList.More(cfg, ailment + 'Stacks'));
      }
      globalOutput[ailment + 'StacksMax'] = maxStacks;

      // The ailment duration
      let ailmentTypeMod: string;
      if (ailmentDamageType !== 'Physical' && ailmentDamageType !== 'Chaos') {
        ailmentTypeMod = 'Elemental';
      } else {
        ailmentTypeMod = ailmentDamageType;
      }
      const rateMod = (calcLib.mod(skillModList, cfg, ailment + 'Faster') + enemyDB.Sum('INC', undefined, 'Self' + ailment + 'Faster') / 100) / calcLib.mod(skillModList, cfg, ailment + 'Slower');
      const durationBase = either(truthy(skillData[ailment.toLowerCase() + 'DurationIsSkillDuration']) ? skillData.duration : undefined, env.modDB.Override(undefined, ailment + 'DurationBase') ?? (data.misc as any)[ailment + 'DurationBase']);
      let durationMod = m_max(calcLib.mod(skillModList, dotCfg, 'Enemy' + ailment + 'Duration', 'EnemyAilmentDuration', 'Enemy' + ailmentTypeMod + 'AilmentDuration', 'DamagingAilmentDuration', ...(truthy(skillData[ailment.toLowerCase() + 'DurationIsSkillDuration']) ?
        ['Duration'] : [])) * calcLib.mod(enemyDB, undefined, 'Self' + ailment + 'Duration', 'SelfAilmentDuration', 'Self' + ailmentTypeMod + 'AilmentDuration'), 0);
      durationMod = m_max(durationMod, 0);
      globalOutput[ailment + 'Duration'] = durationBase * durationMod / rateMod * debuffDurationMult;

      // The chance any given hit applies ailment
      const ailmentChance = output[ailment + 'ChanceOnHit'] / 100 * (1 - output.CritChance / 100) + output[ailment + 'ChanceOnCrit'] / 100 * output.CritChance / 100;

      // The average number of ailment that will be active on the enemy at once
      let ailmentStacks = output.HitChance / 100 * ailmentChance * output.DpsMultiplier;
      const configStacks = (gasCloud || necrotic) ? 0 : enemyDB.Sum('BASE', undefined, 'Multiplier:' + ailment + 'Stacks');
      if (gasCloud) {
        // Assume one active poison while the target is inside the cloud.
        ailmentStacks = 1;
      } else if (!truthy(skillData.triggeredOnDeath)) {
        if (truthy(output.Cooldown)) {
          ailmentStacks = ailmentStacks * globalOutput[ailment + 'Duration'] / m_max(output.Cooldown, (output.HitTime ?? output.Time));
        } else if ((globalOutput.HitSpeed ?? globalOutput.Speed) > 0) {
          // assume skills with no cast, attack, or cooldown time are single cast
          ailmentStacks = ailmentStacks * globalOutput[ailment + 'Duration'] * (globalOutput.HitSpeed ?? globalOutput.Speed);
        }

        const activeTotems = env.modDB.Override(undefined, 'TotemsSummoned') ?? (skillModList.Sum('BASE', skillCfg, 'ActiveTotemLimit', 'ActiveBallistaLimit') * calcLib.mod(skillModList, skillCfg, 'ActiveTotemLimit'));
        if (skillFlags.totem) {
          ailmentStacks = ailmentStacks * activeTotems;
        }
        if (configStacks > 0) {
          ailmentStacks = configStacks;
        }
      }
      if (ailmentStacks <= 1 && !truthy(skillData.triggeredOnDeath)) {
        skillModList.NewMod('Condition:Single' + ailment, 'FLAG', true, ailment.toLowerCase());
      }

      // Ratio of ailments applied : max effective ailments
      globalOutput[ailment + 'StackPotential'] = ailmentStacks / maxStacks;
      globalOutput[ailment + 'StackPotentialPercent'] = globalOutput[ailment + 'StackPotential'] * 100;
      if (globalBreakdown && !gasCloud) {
        globalBreakdown[ailment + 'StackPotential'] = [
          s_format(colorCodes.CUSTOM + 'The percentage of your max stacks that are applied on average if you are attacking constantly'),
          s_format(''),
        ];
        if (configStacks > 0) {
          globalBreakdown[ailment + 'StackPotential'].push(s_format('%.2f ^8(ailment stacks config override)', configStacks));
        } else {
          globalBreakdown[ailment + 'StackPotential'].push(s_format('%.2f ^8(chance to hit)', output.HitChance / 100));
          globalBreakdown[ailment + 'StackPotential'].push(s_format('* %.2f ^8(chance to apply)', ailmentChance));
          if (truthy(skillData.triggeredOnDeath)) {
            globalBreakdown[ailment + 'StackPotential'].push(s_format('* 1 ^8Cast on Death override'));
          } else if (truthy(output.Cooldown)) {
            globalBreakdown[ailment + 'StackPotential'].push(s_format('* (%.2f / max(%.2f, %.2f) ^8(Duration / max(Cooldown, Cast Time))', globalOutput[ailment + 'Duration'], output.Cooldown, (output.HitTime ?? output.Time)));
          } else if ((globalOutput.HitSpeed ?? globalOutput.Speed) > 0) {
            globalBreakdown[ailment + 'StackPotential'].push(s_format('* (%.2f / %.2f) ^8(Duration / Attack Time)', globalOutput[ailment + 'Duration'], (globalOutput.HitTime ?? output.Time)));
          }
          if (output.DpsMultiplier !== 1) {
            globalBreakdown[ailment + 'StackPotential'].push(s_format('* %g ^8(DPS multiplier for this skill)', output.DpsMultiplier));
          }
        }
        globalBreakdown[ailment + 'StackPotential'].push(s_format('/ %d ^8(max number of stacks)', maxStacks));
        globalBreakdown[ailment + 'StackPotential'].push(s_format('= %.2f', globalOutput[ailment + 'StackPotential']));
      }

      // the amount of damage each application does as % maximum
      let ailmentRollAverage: number;
      if (globalOutput[ailment + 'StackPotential'] > 1) {
        // shift damage towards top of range as only top applications apply
        ailmentRollAverage = (ailmentStacks - (maxStacks - 1) / 2) / (ailmentStacks + 1) * 100;
      } else {
        // assume middle of range for hit damage
        ailmentRollAverage = 50;
      }
      globalOutput[ailment + 'RollAverage'] = ailmentRollAverage;

      if (globalBreakdown) {
        globalBreakdown[ailment + 'RollAverage'] = [
          s_format(colorCodes.CUSTOM + 'This is the average roll of an ailment affecting the enemy if you are constantly attacking'),
          s_format(colorCodes.CUSTOM + 'Uses a weighted average formula when stack potential is over 100%%'),
          s_format(colorCodes.CUSTOM + 'If hitting constantly, your average strongest ailment currently achieves ^7%.2f%%' + colorCodes.CUSTOM + ' of its max damage', ailmentRollAverage),
          s_format(''),
          s_format('Average Roll:'),
        ];
        if (ailmentStacks >= maxStacks) {
          globalBreakdown[ailment + 'RollAverage'].push(s_format('%.2f - (%.2f - 1)/2', ailmentStacks, maxStacks));
          globalBreakdown[ailment + 'RollAverage'].push(s_format('/ (%.2f + 1)', ailmentStacks));
          globalBreakdown[ailment + 'RollAverage'].push(s_format('= %.2f%%', ailmentRollAverage));
        } else {
          globalBreakdown[ailment + 'RollAverage'].push(s_format('50%% (averaging <= %d applications)', maxStacks));
        }
      }

      const [hitMin, hitMax, critMin, critMax] = calcMinMaxUnmitigatedAilmentSourceDamage(ailment, defaultDamageTypes);
      const hitAvg = hitMin + ((hitMax - hitMin) * ailmentRollAverage / 100);
      const critAvg = critMin + ((critMax - critMin) * ailmentRollAverage / 100);
      if (globalBreakdown) {
        globalBreakdown[ailment + 'DPS'] = [
          s_format('Non-Crit Dmg Derivation:'),
          s_format('%.0f + (%.0f - %.0f) * %.2f%%', hitMin, hitMax, hitMin, ailmentRollAverage),
          s_format('^8min combined sources + (max combined sources - min combined sources) * average roll'),
          s_format('= %.2f', hitAvg),
        ];
        if (hitAvg !== critAvg || output.CritChance > 0) {
          globalBreakdown[ailment + 'DPS'].push('');
          globalBreakdown[ailment + 'DPS'].push('Crit Dmg Derivation:');
          globalBreakdown[ailment + 'DPS'].push(s_format('%.0f + (%.0f - %.0f) * %.2f%%', critMin, critMax, critMin, ailmentRollAverage));
          globalBreakdown[ailment + 'DPS'].push('^8min combined sources + (max combined sources - min combined sources) * average roll');
          globalBreakdown[ailment + 'DPS'].push(s_format('= %.2f', critAvg));
        }
      }

      // Over-stacking stacks increases the chance a critical is present
      const ailmentCritChance = 100 * (1 - m_pow(1 - output.CritChance / 100, m_max(globalOutput[ailment + 'StackPotential'], 1)));
      globalOutput[ailment + 'MagnitudeEffect'] = calcLib.mod(skillModList, dotCfg, 'AilmentMagnitude');
      const ailmentPercentBase = (data.misc as any)[ailment + 'PercentBase'] * globalOutput[ailment + 'MagnitudeEffect'];
      // A single application, unlike baseVal which favours the strongest of overlapping ailments
      const applicationVal = calcAilmentDamage(ailment, output.CritChance, (hitMin + hitMax) / 2, (critMin + critMax) / 2, true) * ailmentPercentBase;
      const baseMinVal = calcAilmentDamage(ailment, ailmentCritChance, hitMin, 0, true) * ailmentPercentBase;
      const baseMaxVal = calcAilmentDamage(ailment, 100, hitMax, critMax, true) * ailmentPercentBase;
      const baseVal = calcAilmentDamage(ailment, ailmentCritChance, hitAvg, critAvg) * ailmentPercentBase;

      if (baseVal > 0) {
        skillFlags[ailment.toLowerCase()] = true;
        let effMult = 1;
        if (truthy(env.mode_effective)) {
          if (skillModList.Flag(cfg, ailment + 'ToChaos')) {
            const resist = calcResistForType('Chaos', dotCfg);
            const takenInc = enemyDB.Sum('INC', dotCfg, 'DamageTaken', 'DamageTakenOverTime', 'ChaosDamageTaken', 'ChaosDamageTakenOverTime');
            const takenMore = enemyDB.More(dotCfg, 'DamageTaken', 'DamageTakenOverTime', 'ChaosDamageTaken', 'ChaosDamageTakenOverTime');
            effMult = (1 - resist / 100) * (1 + takenInc / 100) * takenMore;
            globalOutput[ailment + 'EffMult'] = effMult;
            if (breakdown && effMult !== 1) {
              const sourceRes = env.modDB.Flag(undefined, 'EnemyChaosResistEqualToYours') ? 'Your Chaos Resistance' : (env.partyMembers.modDB.Flag(undefined, 'EnemyChaosResistEqualToYours') ? 'Party Member Chaos Resistance' : 'Chaos');
              globalBreakdown[ailment + 'EffMult'] = breakdown.effMult('Chaos', resist, 0, takenInc, effMult, takenMore, sourceRes, true);
            }
          } else if (skillModList.Flag(cfg, ailment + 'ToFire')) {
            const resist = calcResistForType('Fire', dotCfg);
            const takenInc = enemyDB.Sum('INC', dotCfg, 'DamageTaken', 'DamageTakenOverTime', 'FireDamageTaken', 'FireDamageTakenOverTime');
            const takenMore = enemyDB.More(dotCfg, 'DamageTaken', 'DamageTakenOverTime', 'FireDamageTaken', 'FireDamageTakenOverTime');
            effMult = (1 - resist / 100) * (1 + takenInc / 100) * takenMore;
            globalOutput[ailment + 'EffMult'] = effMult;
            if (breakdown && effMult !== 1) {
              const sourceRes = env.modDB.Flag(undefined, 'EnemyFireResistEqualToYours') ? 'Your Fire Resistance' : (env.partyMembers.modDB.Flag(undefined, 'EnemyFireResistEqualToYours') ? 'Party Member Fire Resistance' : 'Fire');
              globalBreakdown[ailment + 'EffMult'] = breakdown.effMult('Fire', resist, 0, takenInc, effMult, takenMore, sourceRes, true);
            }
          } else {
            const resist = calcResistForType(ailmentDamageType, dotCfg);
            const elementalDamageTaken = isElemental[ailmentDamageType] ? ['ElementalDamageTaken'] : [];
            const takenInc = enemyDB.Sum('INC', dotCfg, 'DamageTaken', 'DamageTakenOverTime', ailmentDamageType + 'DamageTaken', ailmentDamageType + 'DamageTakenOverTime', ...elementalDamageTaken);
            const takenMore = enemyDB.More(dotCfg, 'DamageTaken', 'DamageTakenOverTime', ailmentDamageType + 'DamageTaken', ailmentDamageType + 'DamageTakenOverTime', ...elementalDamageTaken);
            effMult = (1 - resist / 100) * (1 + takenInc / 100) * takenMore;
            globalOutput[ailment + 'EffMult'] = effMult;
            if (breakdown && effMult !== 1) {
              const sourceRes = env.modDB.Flag(undefined, 'Enemy' + ailmentDamageType + 'ResistEqualToYours') ? 'Your ' + ailmentDamageType + ' Resistance'
                : (env.partyMembers.modDB.Flag(undefined, 'Enemy' + ailmentDamageType + 'ResistEqualToYours') ? 'Party Member ' + ailmentDamageType + ' Resistance' : ailmentDamageType);
              globalBreakdown[ailment + 'EffMult'] = breakdown.effMult(ailmentDamageType, resist, 0, takenInc, effMult, takenMore, sourceRes, true);
            }
          }
        }

        const effectMod = calcLib.mod(skillModList, dotCfg, 'AilmentEffect');
        globalOutput[ailment + 'UnmitigatedDamage'] = applicationVal * effectMod * rateMod * globalOutput[ailment + 'Duration'];
        const activeAilments = m_min(ailmentStacks, maxStacks);
        const unmitigatedDPS = baseVal * effectMod * rateMod * activeAilments;
        if (ailment === 'Poison') {
          output.PoisonDPSUnmitigated = unmitigatedDPS;
        }
        const ailmentDPSUncapped = unmitigatedDPS * effMult;
        const ailmentDPSCapped = m_min(ailmentDPSUncapped, data.misc.DotDpsCap);
        const minAilmentDPSUncapped = baseMinVal * effectMod * rateMod * activeAilments * effMult;
        const minAilmentDPSCapped = m_min(minAilmentDPSUncapped, data.misc.DotDpsCap);
        const maxAilmentDPSUncapped = baseMaxVal * effectMod * rateMod * activeAilments * effMult;
        const maxAilmentDPSCapped = m_min(maxAilmentDPSUncapped, data.misc.DotDpsCap);
        output[ailment + 'DPS'] = ailmentDPSCapped;

        if (ailment === 'Ignite') {
          const groundMult = m_max(skillModList.Max(undefined, 'IgniteDpsAsBurningGround') ?? 0, enemyDB.Max(undefined, 'IgniteDpsAsBurningGround') ?? 0);
          if (groundMult > 0) {
            const groundDPSUncapped = baseVal * effectMod * rateMod * effMult * groundMult / 100;
            const groundDPSCapped = m_min(groundDPSUncapped, data.misc.DotDpsCap);
            globalOutput.BurningGroundDPS = groundDPSCapped;
            globalOutput.BurningGroundFromIgnite = true;
            if (globalBreakdown) {
              globalBreakdown.BurningGroundDPS = [
                s_format('%.1f ^8(ignite damage per second)', baseVal * effectMod * rateMod),
                s_format('* %.1f%% ^8(percent as Burning ground)', groundMult),
                s_format('* %.3f ^8(effective DPS modifier)', effMult),
                s_format('= %.1f ^8per second', globalOutput.BurningGroundDPS),
              ];
            }
          }
        } else if (ailment === 'Poison') {
          const groundMult = m_max(skillModList.Max(undefined, 'PoisonDpsAsCausticGround') ?? 0, enemyDB.Max(undefined, 'PoisonDpsAsCausticGround') ?? 0);
          if (groundMult > 0) {
            const groundDPSUncapped = baseVal * effectMod * rateMod * effMult * groundMult / 100;
            const groundDPSCapped = m_min(groundDPSUncapped, data.misc.DotDpsCap);
            globalOutput.CausticGroundDPS = groundDPSCapped;
            globalOutput.CausticGroundFromPoison = true;
            if (globalBreakdown) {
              globalBreakdown.CausticGroundDPS = [
                s_format('%.1f ^8(single poison damage per second)', baseVal * effectMod * rateMod),
                s_format('* %.1f%% ^8(percent as Caustic ground)', groundMult),
                s_format('* %.3f ^8(effective DPS modifier)', effMult),
                s_format('= %.1f ^8per second', globalOutput.CausticGroundDPS),
              ];
            }
          }
        }

        globalOutput[ailment + 'Damage'] = output[ailment + 'DPS'] * globalOutput[ailment + 'Duration'];
        if (skillFlags[ailment.toLowerCase() + 'CanStack']) {
          output[ailment + 'Damage'] = output[ailment + 'DPS'] * globalOutput[ailment + 'Duration'];
          output[ailment + 'StacksMax'] = maxStacks;
          output['Total' + ailment + 'DPS'] = output[ailment + 'DPS'];
        }

        if (breakdown) {
          breakdown[ailment + 'DPS'].push(s_format('x %.2f ^8(ailment deals %d%% per second)', (data.misc as any)[ailment + 'PercentBase'], (data.misc as any)[ailment + 'PercentBase'] * 100));
          breakdown[ailment + 'DPS'].push(s_format('x %.2f ^8(ailment magnitude effect)', globalOutput[ailment + 'MagnitudeEffect']));
          breakdown[ailment + 'DPS'].push(s_format('= %.1f', baseVal, 1));
          breakdown[ailment + 'DPS'].push('');
          breakdown[ailment + 'DPS'].push('Average DPS for all ' + ailment + 's:');
          if (baseVal !== ailmentDPSUncapped) {
            breakdown[ailment + 'DPS'].push(s_format('%.1f ^8(base damage per second)', baseVal));
          }
          if (effectMod !== 1) {
            breakdown[ailment + 'DPS'].push(s_format('x %.2f ^8(ailment effect modifier)', effectMod));
          }
          if (rateMod !== 1) {
            breakdown[ailment + 'DPS'].push(s_format('x %.2f ^8(rate modifier)', rateMod));
          }
          if (activeAilments !== 1) {
            breakdown[ailment + 'DPS'].push(s_format('x %.2f ^8(avg ailment stacks)', activeAilments));
          }
          if (effMult !== 1) {
            breakdown[ailment + 'DPS'].push(s_format('x %.3f ^8(effective DPS modifier from enemy debuffs)', effMult));
          }
          if (output[ailment + 'DPS'] !== ailmentDPSUncapped) {
            breakdown[ailment + 'DPS'].push(s_format('= %.1f ^8(Uncapped raw ailment DPS)', ailmentDPSUncapped));
            breakdown[ailment + 'DPS'].push(s_format('^8(Raw ailment DPS is ' + colorCodes.NEGATIVE + 'overcapped ^8by^7 %.0f ^8:^7 %.1f%%^8)', ailmentDPSUncapped - ailmentDPSCapped, (ailmentDPSUncapped - ailmentDPSCapped) / ailmentDPSCapped * 100));
            breakdown[ailment + 'DPS'].push(s_format('= %d ^8(Capped ailment DPS)', ailmentDPSCapped));
          } else {
            breakdown[ailment + 'DPS'].push(s_format('= %.1f ^8per second', output[ailment + 'DPS']));
          }
          breakdown[ailment + 'DPS'].push(s_format('%.2f%% of Maximum ailment DPS', output[ailment + 'DPS'] / maxAilmentDPSCapped * 100));
          breakdown[ailment + 'DPS'].push('');
          breakdown[ailment + 'DPS'].push('DPS Range:');
          if (maxAilmentDPSCapped === maxAilmentDPSUncapped && minAilmentDPSCapped === minAilmentDPSUncapped) {
            breakdown[ailment + 'DPS'].push(s_format('%.0f to %.0f ^8(ailment DPS Range)', minAilmentDPSUncapped, maxAilmentDPSUncapped));
          } else {
            breakdown[ailment + 'DPS'].push(s_format('%.0f to %.0f ^8(Uncapped ailment DPS Range)', minAilmentDPSUncapped, maxAilmentDPSUncapped));
          }
          if (minAilmentDPSCapped !== minAilmentDPSUncapped) {
            breakdown[ailment + 'DPS'].push(s_format('^8(Raw Min ailment DPS is ' + colorCodes.NEGATIVE + 'overcapped ^8by^7 %.0f ^8:^7 %.1f%%^8)', minAilmentDPSUncapped - minAilmentDPSCapped, (minAilmentDPSUncapped - minAilmentDPSCapped) / minAilmentDPSCapped * 100));
          }
          if (maxAilmentDPSCapped !== maxAilmentDPSUncapped) {
            breakdown[ailment + 'DPS'].push(s_format('^8(Raw Max ailment DPS is ' + colorCodes.NEGATIVE + 'overcapped ^8by^7 %.0f ^8:^7 %.1f%%^8)', maxAilmentDPSUncapped - maxAilmentDPSCapped, (maxAilmentDPSUncapped - maxAilmentDPSCapped) / maxAilmentDPSCapped * 100));
          }
          if (maxAilmentDPSCapped !== maxAilmentDPSUncapped || minAilmentDPSCapped !== minAilmentDPSUncapped) {
            breakdown[ailment + 'DPS'].push(s_format('%.0f to %.0f ^8(Capped ailment DPS Range)', minAilmentDPSCapped, maxAilmentDPSCapped));
          }
          if (skillFlags[ailment.toLowerCase() + 'CanStack']) {
            breakdown[ailment + 'Damage'] = [];
            if (isAttack) {
              breakdown[ailment + 'Damage'].push(pass.label + ':');
            }
            breakdown[ailment + 'Damage'].push(s_format('%.1f ^8(DPS of all stacks)', baseVal));
            breakdown[ailment + 'Damage'].push(s_format('x %.2fs ^8(ailment duration)', globalOutput[ailment + 'Duration']));
            breakdown[ailment + 'Damage'].push(s_format('= %.1f ^8total damage of all stacks', output[ailment + 'Damage']));
          }
          if (globalOutput[ailment + 'Duration'] !== durationBase) {
            globalBreakdown[ailment + 'Duration'] = [
              s_format('%.2fs ^8(base duration)', durationBase),
            ];
            if (durationMod !== 1) {
              globalBreakdown[ailment + 'Duration'].push(s_format('x %.2f ^8(duration modifier)', durationMod));
            }
            if (rateMod !== 1) {
              globalBreakdown[ailment + 'Duration'].push(s_format('/ %.2f ^8(burn rate modifier)', rateMod));
            }
            if (debuffDurationMult !== 1) {
              globalBreakdown[ailment + 'Duration'].push(s_format('/ %.2f ^8(debuff expires slower/faster)', 1 / debuffDurationMult));
            }
            globalBreakdown[ailment + 'Duration'].push(s_format('= %.2fs', globalOutput[ailment + 'Duration']));
          }
        }
      }
    }

    // Knockback (not sure why this is in ailment calc, but I'll calculate it anyway)
    output.KnockbackChanceOnHit = 0;
    output.KnockbackChanceOnCrit = 0;
    if (skillModList.Flag(cfg, 'Knockback')) { // From what I could see, all skills are 0% or 100%, with no enemy mitigation
      output.KnockbackChanceOnHit = 100;
      output.KnockbackChanceOnCrit = 100;
    }

    // Calculate flat chance ailment (Poison, Bleed) chance on crit
    for (const flatAilment of ['Bleed', 'Poison']) {
      if (!skillFlags.hit || !allowsAilment(flatAilment) || skillModList.Flag(cfg, 'Cannot' + flatAilment)) {
        output[flatAilment + 'ChanceOnHit'] = 0;
        output[flatAilment + 'ChanceOnCrit'] = 0;
        skillFlags['inflict' + flatAilment] = false;
      } else {
        for (const val of ['OnHit', 'OnCrit']) {
          const critCfg = { ...cfg };
          critCfg.skillCond.CriticalStrike = val === 'OnCrit'; // force crit config to be true for "OnCrit" chance calculation
          const base = skillModList.Sum('BASE', critCfg, flatAilment + 'Chance', 'AilmentChance') + enemyDB.Sum('BASE', undefined, 'Self' + flatAilment + 'Chance');
          const inc = skillModList.Sum('INC', critCfg, flatAilment + 'Chance', 'AilmentChance');
          const more = skillModList.More(critCfg, flatAilment + 'Chance', 'AilmentChance');
          const chance = m_min(100, skillModList.Override(critCfg, flatAilment + 'Chance') ?? (base * (1 + inc / 100) * more));
          output[flatAilment + 'Chance' + val] = chance;
        }
        skillFlags['inflict' + flatAilment] = true;
      }
    }

    const [unmitigatedColdDamage] = calcAverageUnmitigatedSourceDamage('Chill', data.defaultAilmentDamageTypes['Chill']['ScalesFrom']);
    const chillMinimumThreshold = enemyThreshold / data.gameConstants.ChillEffectMultiplier;
    output['chillMinimumThreshold'] = chillMinimumThreshold;
    if (unmitigatedColdDamage > chillMinimumThreshold) {
      output['ChillChanceOnHit'] = 100;
      output['ChillChanceOnCrit'] = 100;
      skillFlags['inflictChill'] = true;
    } else {
      output['ChillChanceOnHit'] = 0;
      output['ChillChanceOnCrit'] = 0;
      skillFlags['inflictChill'] = false;
    }

    output['FreezeChanceOnHit'] = 0;
    output['FreezeChanceOnCrit'] = 0;
    skillFlags['inflictFreeze'] = false;
    skillFlags['inflictElectrocute'] = false;

    // Calculate poise-related debuffs
    for (const ailment of ['Freeze', 'Electrocute', 'HeavyStun', 'Pin']) {
      const enemyPoiseThreshold = m_floor(perLevel(data.monsterPoiseThresholdTable, env.enemyLevel) * calcLib.mod(enemyDB, undefined, 'PoiseThreshold', ailment + 'Threshold', ...(ailment === 'HeavyStun' ? ['EnemyStunThreshold'] : []), ...((ailment === 'Freeze' || ailment === 'Electrocute') ? ['EnemyAilmentThreshold'] : [])));
      const [hitMin, hitMax, hitAvg, critMin, critMax, critAvg, poiseAvg] = calcMinMaxPoiseSourceDamage(ailment, data.buildupTypes[ailment].ScalesFrom);
      // TODO: average for now, can do more complicated calculation later
      const inc = skillModList.Sum('INC', cfg, ...(!skillModList.Flag(cfg, 'PinBuildupInsteadOf' + ailment + 'Buildup') ? ['Enemy' + ailment + 'Buildup'] : []), 'EnemyImmobilisationBuildup');
      const more = skillModList.More(cfg, 'Enemy' + ailment + 'Buildup', 'EnemyImmobilisationBuildup') * calcLib.mod(enemyDB, undefined, ailment + 'Buildup', 'ImmobilisationBuildup', ...(ailment === 'HeavyStun' ? ['StunBuildup'] : []));
      const poiseBuildup = data.gameConstants[ailment + 'DamageScale'] / enemyPoiseThreshold * (1 + inc / 100) * more * 100;
      const minHit = hitMin * poiseBuildup;
      const maxHit = hitMax * poiseBuildup;
      const hitPoiseBuildup = hitAvg * poiseBuildup;
      const minCrit = critMin * poiseBuildup;
      const maxCrit = critMax * poiseBuildup;
      const critPoiseBuildup = critAvg * poiseBuildup;
      const totalAvgPoiseBuildup = poiseAvg * poiseBuildup;

      if (skillFlags.hit && !skillFlags.fakeHit && !skillModList.Flag(cfg, 'Cannot' + ailment)) {
        globalOutput[ailment + 'BuildupAvg'] = totalAvgPoiseBuildup;
      } else {
        globalOutput[ailment + 'BuildupAvg'] = 0;
      }

      if (breakdown) {
        globalBreakdown[ailment + 'Buildup'] = [
          'Enemy level: ' + str(env.enemyLevel) + (truthy(env.configInput.enemyLevel) ? ' ^8(overridden from the Configuration tab' : ' ^8(can be overridden in the Configuration tab)'),
          'Enemy poise: ' + str(enemyPoiseThreshold),
          '',
        ];
        globalBreakdown[ailment + 'Buildup'].push(s_format('Regular Hit ' + ailment + ' buildup'));
        globalBreakdown[ailment + 'Buildup'].push(s_format('Min: %.1f%%', minHit));
        globalBreakdown[ailment + 'Buildup'].push(s_format('Max: %.1f%%', maxHit));
        globalBreakdown[ailment + 'Buildup'].push(s_format('Avg: %.1f%%', hitPoiseBuildup));
        globalBreakdown[ailment + 'Buildup'].push(s_format(''));
        globalBreakdown[ailment + 'Buildup'].push(s_format('Crit ' + ailment + ' buildup'));
        globalBreakdown[ailment + 'Buildup'].push(s_format('Crit Min: %.1f%%', minCrit));
        globalBreakdown[ailment + 'Buildup'].push(s_format('Crit Max: %.1f%%', maxCrit));
        globalBreakdown[ailment + 'Buildup'].push(s_format('Crit Avg: %.1f%%', critPoiseBuildup));

        globalBreakdown[ailment + 'Buildup'].push(s_format(''));
        globalBreakdown[ailment + 'Buildup'].push(s_format('Average ' + ailment + ' buildup'));
        globalBreakdown[ailment + 'Buildup'].push(s_format('= %.1f%%', totalAvgPoiseBuildup));
      }
    }


    // Calculate scaling threshold ailment chance
    for (const ailment of ['Ignite', 'Shock']) {
      // Flammability uses damage before mitigation, but shock chance uses damage after it
      const [hitMin, hitMax, critMin, critMax] = calcMinMaxUnmitigatedAilmentSourceDamage(ailment, data.defaultAilmentDamageTypes[ailment]['ScalesFrom'], ailment === 'Shock');
      // TODO: average for now, can do more complicated calculation later
      const hitAvg = hitMin + (hitMax - hitMin) / 2;
      const critAvg = critMin + (critMax - critMin) / 2;
      const base = skillModList.Sum('BASE', cfg, 'Enemy' + ailment + 'Chance', 'AilmentChance') + enemyDB.Sum('BASE', undefined, 'Self' + ailment + 'Chance');
      const inc = skillModList.Sum('INC', cfg, 'Enemy' + ailment + 'Chance', 'AilmentChance') + enemyDB.Sum('INC', undefined, 'Self' + ailment + 'Chance');
      const more = skillModList.More(cfg, 'Enemy' + ailment + 'Chance', 'AilmentChance') * enemyDB.More(undefined, 'Self' + ailment + 'Chance');
      let hitElementalAilmentChance = hitAvg / enemyThreshold * data.gameConstants[ailment + 'ChanceMultiplier'];
      hitElementalAilmentChance = (hitElementalAilmentChance + base) * (1 + inc / 100) * more;
      let critElementalAilmentChance = critAvg / enemyThreshold * data.gameConstants[ailment + 'ChanceMultiplier'];
      critElementalAilmentChance = (critElementalAilmentChance + base) * (1 + inc / 100) * more;
      if (ailment === 'Ignite') {
        // Each hit inflicts Flammability of this magnitude, and the chance to Ignite is the total Flammability
        // on the target, including stacks from other hits in the last 8 seconds
        const hitRate = output.HitChance / 100 * (globalOutput.HitSpeed ?? globalOutput.Speed) * output.DpsMultiplier;
        const averageFlammability = hitElementalAilmentChance * (1 - output.CritChance / 100) + critElementalAilmentChance * output.CritChance / 100;
        const otherFlammability = averageFlammability * m_max(hitRate * data.gameConstants.BaseFlammabilityDuration - 1, 0);
        hitElementalAilmentChance = hitElementalAilmentChance + otherFlammability;
        critElementalAilmentChance = critElementalAilmentChance + otherFlammability;
      }

      if (skillFlags.hit && allowsAilment(ailment) && !skillModList.Flag(cfg, 'Cannot' + ailment)) {
        output[ailment + 'ChanceOnHit'] = m_min(100, hitElementalAilmentChance);
        output[ailment + 'ChanceOnCrit'] = m_min(100, critElementalAilmentChance);
      } else {
        output[ailment + 'ChanceOnHit'] = 0;
        output[ailment + 'ChanceOnCrit'] = 0;
      }
      const anyChanceToAilment = output[ailment + 'ChanceOnHit'] + (skillModList.Flag(cfg, 'NeverCrit') ? 0 : output[ailment + 'ChanceOnCrit']);
      if (anyChanceToAilment > 0) {
        skillFlags['inflict' + ailment] = true;
      }
    }

    // Apply elemental exposure from skill
    for (const element of ['Fire', 'Cold', 'Lightning']) {
      if ((skillModList.Sum('BASE', cfg, element + 'ExposureChance') > 0) || skillModList.Flag(cfg, 'InflictExposure')) {
        skillFlags['apply' + element + 'Exposure'] = true;
      }
    }

    // Apply user damage type config
    const ailmentMode = env.configInput.ailmentMode ?? 'AVERAGE';
    if (ailmentMode === 'CRIT') {
      for (const ailment of ailmentTypeList) {
        output[ailment + 'ChanceOnHit'] = 0;
      }
    }

    // Calculate damaging ailment values
    for (const damagingAilment of ['Bleed', 'Poison', 'Ignite']) {
      const damageType = data.defaultAilmentDamageTypes[damagingAilment]['DamageType'];
      if (!canDeal[damageType]) {
        for (const type of dmgTypeList) {
          if (skillModList.Flag(skillCfg, type + 'Can' + damagingAilment)) { // e.g. Avatar of Fire + Blistering Bond -> DealNoPhysical + FireCanBleed
            calcDamagingAilmentOutputs(damagingAilment, type, data.defaultAilmentDamageTypes[damagingAilment]['ScalesFrom']);
          }
        }
      } else {
        calcDamagingAilmentOutputs(damagingAilment, damageType, data.defaultAilmentDamageTypes[damagingAilment]['ScalesFrom']);
      }
    }

    // Calculate non-damaging ailments effect and duration modifiers
    const nonDamagingAilmentsConfig: Record<string, { effList: number[]; effect: (damage: number, effectMod: number) => number; thresh: (damage: number, value: number, effectMod: number) => number; ramping: boolean }> = {
      Chill: {
        effList: [10, 20],
        effect: (damage, effectMod) => data.gameConstants.ChillEffectMultiplier * (damage / enemyThreshold) * effectMod,
        thresh: (damage, value, effectMod) => damage * (data.gameConstants.ChillEffectMultiplier * effectMod / value),
        ramping: false,
      },
      Shock: {
        effList: [10, 20, 40],
        effect: (damage, effectMod) => 50 * ((damage / enemyThreshold) ** 0.4) * effectMod,
        thresh: (damage, value, effectMod) => damage * ((50 * effectMod / value) ** 2.5),
        ramping: true,
      },
    };
    if (activeSkill.skillTypes[SkillType.ChillingArea] || activeSkill.skillTypes[SkillType.NonHitChill]) {
      skillFlags.chill = true;
      const incChill = skillModList.Sum('INC', cfg, 'EnemyChillMagnitude', 'AilmentMagnitude');
      const moreChill = skillModList.More(cfg, 'EnemyChillMagnitude');
      output.ChillEffectMod = (1 + incChill / 100) * moreChill;
      output.ChillDurationMod = 1 + skillModList.Sum('INC', cfg, 'EnemyChillDuration', 'EnemyAilmentDuration', 'EnemyElementalAilmentDuration') / 100;
      output.ChillSourceEffect = m_min(skillModList.Override(undefined, 'ChillMax') ?? ailmentData.Chill.max, m_floor(ailmentData.Chill.default * output.ChillEffectMod));
      if (breakdown) {
        breakdown.DotChill = [];
        breakdown.multiChain(breakdown.DotChill, chain({
          label: s_format('Effect of Chill: ^8(capped at %d%%)', skillModList.Override(undefined, 'ChillMax') ?? ailmentData.Chill.max),
          base: s_format('%d%% ^8(base)', ailmentData.Chill.default),
          total: s_format('= %.0f%%', output.ChillSourceEffect),
        },
          ['%.2f ^8(increased/reduced effect of chill)', 1 + incChill / 100],
          ['%.2f ^8(more/less effect of chill)', moreChill],
        ));
      }
    }
    output.FreezeDurationMod = 1 + skillModList.Sum('INC', cfg, 'EnemyFreezeDuration', 'EnemyAilmentDuration', 'EnemyElementalAilmentDuration') / 100 + enemyDB.Sum('INC', undefined, 'SelfFreezeDuration', 'SelfElementalAilmentDuration', 'SelfAilmentDuration', 'HoarfrostFreezeDuration') / 100;
    if ((output.FreezeChanceOnHit + output.FreezeChanceOnCrit) > 0) {
      if (globalBreakdown) {
        globalBreakdown.FreezeDurationMod = [
          s_format('Ailment mode: %s ^8(can be changed in the Configuration tab)', ailmentMode === 'CRIT' ? 'Crits Only' : 'Average Damage'),
        ];
      }
      const baseVal = calcAilmentDamage('Freeze', output.CritChance, ...calcAverageUnmitigatedSourceDamage('Freeze', data.defaultAilmentDamageTypes['Freeze']['ScalesFrom'])) * skillModList.More(cfg, 'FreezeAsThoughDealing');
      if (baseVal > 0) {
        skillFlags.freeze = true;
        if (breakdown) {
          breakdown.FreezeDPS.push(s_format('For freeze to apply for the minimum of 0.3 seconds, target must have no more than %.0f Ailment Threshold.', baseVal * 20 * output.FreezeDurationMod));
        }
      }
    }
    for (const [ailment, val] of Object.entries(nonDamagingAilmentsConfig)) {
      if ((output[ailment + 'ChanceOnHit'] + output[ailment + 'ChanceOnCrit']) > 0) {
        if (globalBreakdown) {
          globalBreakdown[ailment + 'EffectMod'] = [
            s_format('Ailment mode: %s ^8(can be changed in the Configuration tab)', ailmentMode === 'CRIT' ? 'Crits Only' : 'Average Damage'),
          ];
        }
        const damage = calcAilmentDamage(ailment, output.CritChance, ...calcAverageUnmitigatedSourceDamage(ailment, data.defaultAilmentDamageTypes[ailment]['ScalesFrom'])) * skillModList.More(cfg, ailment + 'AsThoughDealing');
        if (damage > 0) {
          skillFlags[ailment.toLowerCase()] = true;
          const incDur = skillModList.Sum('INC', cfg, 'Enemy' + ailment + 'Duration', 'EnemyElementalAilmentDuration', 'EnemyAilmentDuration') + enemyDB.Sum('INC', undefined, 'Self' + ailment + 'Duration', 'SelfElementalAilmentDuration', 'SelfAilmentDuration');
          const moreDur = skillModList.More(cfg, 'Enemy' + ailment + 'Duration', 'EnemyElementalAilmentDuration', 'EnemyAilmentDuration') * enemyDB.More(undefined, 'Self' + ailment + 'Duration', 'SelfElementalAilmentDuration', 'SelfAilmentDuration');
          output[ailment + 'Duration'] = ailmentData[ailment].duration * (1 + incDur / 100) * moreDur * debuffDurationMult;
          output[ailment + 'EffectMod'] = calcLib.mod(skillModList, cfg, 'Enemy' + ailment + 'Magnitude', 'AilmentMagnitude') * calcLib.mod(enemyDB, cfg, 'Self' + ailment + 'Magnitude', 'AilmentMagnitude');
          if (breakdown) {
            const maximum = globalOutput['Maximum' + ailment] ?? ailmentData[ailment].max;
            const current = m_max(m_min(globalOutput['Current' + ailment] ?? 0, maximum), 0);
            const desired = m_max(m_min(enemyDB.Sum('BASE', undefined, 'Desired' + ailment + 'Val'), maximum), 0);
            if (ailmentData[ailment].min !== 0) {
              val.effList.push(ailmentData[ailment].min);
            }
            if (enemyThreshold > 0) {
              val.effList.push(val.effect(damage, output[ailment + 'EffectMod']));
            }
            if (!val.effList.includes(maximum)) {
              val.effList.push(maximum);
            }
            if (current > 0 && !val.effList.includes(current)) {
              val.effList.push(current);
            }
            if (desired > 0 && !val.effList.includes(desired) && current === 0) {
              val.effList.push(desired);
            }
            breakdown[ailment + 'DPS'].label = 'Resulting ailment effect' + ((current > 0 && val.ramping) ? s_format(' ^8(with a ^7%s%% ^8%s on the enemy)^7', current, ailment) : '');
            breakdown[ailment + 'DPS'].rowList = [];
            breakdown[ailment + 'DPS'].colList = [
              { label: 'Ailment Threshold', key: 'thresh' },
              { label: ailment + ' Effect', key: 'effect' },
            ];
            val.effList.sort((a, b) => a - b);
            for (let value of val.effList) {
              const thresh = val.thresh(damage, value, output[ailment + 'EffectMod']);
              const decCheck = value / m_floor(value);
              const precision = ailmentData[ailment].precision;
              value = m_floor(value * (10 ** precision)) / (10 ** precision);
              const valueFormat = '%.' + str(precision) + 'f%%';
              const threshString = s_format('%d', thresh) + (m_floor(thresh + 0.5) === m_floor(enemyThreshold + 0.5) ? s_format(' ^8(%s)', env.configInput.enemyIsBoss) : '');
              const labels: string[] = [];
              if (decCheck === 1 && value !== 0) {
                if (value === current) {
                  labels.push('current');
                }
                if (value === desired) {
                  labels.push('desired');
                }
                if (value === maximum) {
                  labels.push('maximum');
                }
                if (value === ailmentData[ailment].min) {
                  labels.push('minimum');
                }
              }
              breakdown[ailment + 'DPS'].rowList.push({
                effect: s_format(valueFormat, value) + (labels.length > 0 ? ' ^8(' + labels.join(', ') + ')' : ''),
                thresh: threshString,
              });
            }
          }
          if (breakdown && output[ailment + 'Duration'] !== ailmentData[ailment].duration) {
            breakdown[ailment + 'Duration'] = [];
            if (isAttack) {
              breakdown[ailment + 'Duration'].push(pass.label + ':');
            }
            breakdown[ailment + 'Duration'].push(s_format('%.2fs ^8(base duration)', ailmentData[ailment].duration));
            if (incDur !== 0) {
              breakdown[ailment + 'Duration'].push(s_format('x %.2f ^8(increased/reduced duration)', 1 + incDur / 100));
            }
            if (moreDur !== 1) {
              breakdown[ailment + 'Duration'].push(s_format('x %.2f ^8(more/less duration)', moreDur));
            }
            if (debuffDurationMult !== 1) {
              breakdown[ailment + 'Duration'].push(s_format('/ %.2f ^8(debuff expires slower/faster)', 1 / debuffDurationMult));
            }
            breakdown[ailment + 'Duration'].push(s_format('= %.2fs', output[ailment + 'Duration']));
          }
        }
      }
    }

    // Calculate knockback chance/distance
    output.KnockbackChance = m_min(100, output.KnockbackChanceOnHit * (1 - output.CritChance / 100) + output.KnockbackChanceOnCrit * output.CritChance / 100 + enemyDB.Sum('BASE', undefined, 'SelfKnockbackChance'));
    if (output.KnockbackChance > 0) {
      output.KnockbackDistance = round(4 * calcLib.mod(skillModList, cfg, 'EnemyKnockbackDistance'));
      if (breakdown) {
        breakdown.KnockbackDistance = {
          radius: output.KnockbackDistance,
        };
      }
    }

    // Calculate enemy stun modifiers
    const enemyStunThresholdRed = -skillModList.Sum('INC', cfg, 'EnemyStunThreshold');
    if (enemyStunThresholdRed > 75) {
      output.EnemyStunThresholdMod = 1 - (75 + (enemyStunThresholdRed - 75) * 25 / (enemyStunThresholdRed - 50)) / 100;
    } else {
      output.EnemyStunThresholdMod = 1 - enemyStunThresholdRed / 100;
    }
    const base = skillData.baseStunDuration ?? 0.35;
    const incDur = skillModList.Sum('INC', cfg, 'EnemyStunDuration');
    const incDurCrit = skillModList.Sum('INC', cfg, 'EnemyStunDurationOnCrit');
    const moreDur = skillModList.More(cfg, 'EnemyStunDuration');
    const chanceToDouble = m_min(skillModList.Sum('BASE', cfg, 'DoubleEnemyStunDurationChance') + enemyDB.Sum('BASE', cfg, 'SelfDoubleStunDurationChance'), 100);
    const incRecov = enemyDB.Sum('INC', undefined, 'StunRecovery');
    let minimumStunDuration = base * moreDur / (1 + incRecov / 100);
    let maximumStunDuration = minimumStunDuration;
    output.EnemyStunDuration = minimumStunDuration;
    if (incDurCrit !== 0 && output.CritChance !== 0) {
      if (output.CritChance === 100) {
        minimumStunDuration = minimumStunDuration * (1 + (incDur + incDurCrit) / 100);
        maximumStunDuration = minimumStunDuration;
        output.EnemyStunDuration = minimumStunDuration;
      } else {
        minimumStunDuration = minimumStunDuration * (1 + incDur / 100);
        maximumStunDuration = maximumStunDuration * (1 + (incDur + incDurCrit) / 100);
        output.EnemyStunDuration = output.EnemyStunDuration * (1 + (incDur + incDurCrit * output.CritChance / 100) / 100);
      }
    } else {
      minimumStunDuration = minimumStunDuration * (1 + incDur / 100);
      maximumStunDuration = minimumStunDuration;
      output.EnemyStunDuration = minimumStunDuration;
    }
    if (chanceToDouble !== 0) {
      if (chanceToDouble === 100) {
        minimumStunDuration = minimumStunDuration * 2;
      }
      maximumStunDuration = maximumStunDuration * 2;
      output.EnemyStunDuration = output.EnemyStunDuration * (1 + chanceToDouble / 100);
    }
    if (breakdown) {
      if (output.EnemyStunDuration !== base) {
        breakdown.EnemyStunDuration = [
          s_format('%.2fs ^8(base duration)', base),
        ];
        if (incDur !== 0 || (incDurCrit !== 0 && output.CritChance !== 0)) {
          breakdown.EnemyStunDuration.push(s_format('x %.2f ^8(increased/reduced stun duration)', 1 + (incDur + incDurCrit * output.CritChance / 100) / 100));
        }
        if (moreDur !== 1) {
          breakdown.EnemyStunDuration.push(s_format('x %.2f ^8(more/less stun duration)', moreDur));
        }
        if (chanceToDouble !== 0) {
          breakdown.EnemyStunDuration.push(s_format('x %.2f ^8(chance to double stun duration)', 1 + chanceToDouble / 100));
        }
        if (incRecov !== 0) {
          breakdown.EnemyStunDuration.push(s_format('/ %.2f ^8(increased/reduced enemy stun recovery)', 1 + incRecov / 100));
        }
        breakdown.EnemyStunDuration.push(s_format('= %.2fs', output.EnemyStunDuration));
        if (minimumStunDuration !== maximumStunDuration) {
          breakdown.EnemyStunDuration.push(s_format('(minimum: %.2fs, maximum: %.2fs)', minimumStunDuration, maximumStunDuration));
        }
        const enemyActionSpeed = actionSpeedMod(actor.enemy);
        if (enemyActionSpeed !== 1) {
          breakdown.EnemyStunDuration.push(s_format('/ %.2f ^8(enemy action speed)', enemyActionSpeed));
          breakdown.EnemyStunDuration.push(s_format('= %.2fs (note that for effects that care about duration this is ignored)', output.EnemyStunDuration / enemyActionSpeed));
          if (minimumStunDuration !== maximumStunDuration) {
            breakdown.EnemyStunDuration.push(s_format('(minimum: %.2fs, maximum: %.2fs)', minimumStunDuration / enemyActionSpeed, maximumStunDuration / enemyActionSpeed));
          }
        }
      }
    }

    // Calculate impale chance and modifiers
    if (canDeal.Physical && (output.ImpaleChance + output.ImpaleChanceOnCrit) > 0) {
      skillFlags.impale = true;
      const critChance = output.CritChance / 100;
      const impaleChance = (m_min(output.ImpaleChance / 100, 1) * (1 - critChance) + m_min(output.ImpaleChanceOnCrit / 100, 1) * critChance);
      const maxStacks = skillModList.Sum('BASE', cfg, 'ImpaleStacksMax') * (1 + skillModList.Sum('BASE', cfg, 'ImpaleAdditionalDurationChance') / 100);
      const configStacks = enemyDB.Sum('BASE', cfg, 'Multiplier:ImpaleStacks');
      const impaleStacks = m_min(maxStacks, configStacks);

      const baseStoredDamage = data.misc.ImpaleStoredDamageBase;
      const storedExpectedDamageIncOnBleed = skillModList.Sum('INC', cfg, 'ImpaleEffectOnBleed') * skillModList.Sum('BASE', cfg, 'BleedChance') / 100;
      const storedExpectedDamageInc = (skillModList.Sum('INC', cfg, 'ImpaleEffect') + storedExpectedDamageIncOnBleed) / 100;
      const storedExpectedDamageMore = round(skillModList.More(cfg, 'ImpaleEffect'), 2);
      const storedExpectedDamageModifier = (1 + storedExpectedDamageInc) * storedExpectedDamageMore;
      const impaleStoredDamage = baseStoredDamage * storedExpectedDamageModifier;
      const impaleHitDamageMod = impaleStoredDamage * impaleStacks; // Source: https://www.reddit.com/r/pathofexile/comments/chgqqt/impale_and_armor_interaction/

      const enemyArmour = m_max(calcLib.val(enemyDB, 'Armour'), 0);
      const impaleArmourReduction = armourReductionF(enemyArmour, impaleHitDamageMod * output.PhysicalStoredCombinedAvg);
      let impaleResist = m_min(m_max(0, enemyDB.Sum('BASE', undefined, 'PhysicalDamageReduction') + skillModList.Sum('BASE', cfg, 'EnemyImpalePhysicalDamageReduction') + impaleArmourReduction), data.misc.EnemyPhysicalDamageReductionCap);
      if (skillModList.Flag(cfg, 'IgnoreEnemyImpalePhysicalDamageReduction')) {
        impaleResist = 0;
      }
      const impaleTakenCfg = { flags: ModFlag.Hit };
      const impaleTaken = (1 + enemyDB.Sum('INC', impaleTakenCfg, 'DamageTaken', 'PhysicalDamageTaken', 'ReflectedDamageTaken') / 100)
        * enemyDB.More(impaleTakenCfg, 'DamageTaken', 'PhysicalDamageTaken', 'ReflectedDamageTaken');
      const impaleDMGModifier = impaleHitDamageMod * (1 - impaleResist / 100) * impaleChance * impaleTaken;

      globalOutput.ImpaleStacksMax = maxStacks;
      globalOutput.ImpaleStacks = impaleStacks;
      //ImpaleStoredDamage should be named ImpaleEffect or similar
      //Using the variable name ImpaleEffect breaks the calculations sidebar (?!)
      output.ImpaleStoredDamage = impaleStoredDamage * 100;
      output.ImpaleModifier = 1 + impaleDMGModifier;

      if (breakdown) {
        breakdown.ImpaleStoredDamage = [];
        breakdown.ImpaleStoredDamage.push('10% ^8(base value)');
        breakdown.ImpaleStoredDamage.push(s_format('x %.2f ^8(increased effectiveness)', storedExpectedDamageModifier));
        breakdown.ImpaleStoredDamage.push(s_format('= %.1f%%', output.ImpaleStoredDamage));

        breakdown.ImpaleModifier = [];
        breakdown.ImpaleModifier.push(s_format('%d ^8(number of stacks, can be overridden in the Configuration tab)', impaleStacks));
        breakdown.ImpaleModifier.push(s_format('x %.3f ^8(stored damage)', impaleStoredDamage));
        breakdown.ImpaleModifier.push(s_format('x %.2f ^8(impale chance)', impaleChance));
        breakdown.ImpaleModifier.push(s_format('x %.2f ^8(impale enemy physical damage reduction)', (1 - impaleResist / 100)));
        if (impaleTaken !== 1) {
          breakdown.ImpaleModifier.push(s_format('x %.2f ^8(impale enemy damage taken)', impaleTaken));
        }
        breakdown.ImpaleModifier.push(s_format('= %.3f ^8(impale damage multiplier)', impaleDMGModifier));
      }
    }
  }

  // Combine secondary effect stats
  if (isAttack) {
    combineStat('PoisonDPSUnmitigated', 'CHANCE_AILMENT', 'PoisonStacks');
    for (const ailment of ['Bleed', 'Poison', 'Ignite']) {
      combineStat(ailment + 'Chance', 'AVERAGE');
      combineStat(ailment + 'DPS', 'CHANCE_AILMENT', ailment + 'Stacks');
      if (skillFlags[ailment.toLowerCase() + 'CanStack']) {
        combineStat(ailment + 'Damage', 'CHANCE', ailment + 'Chance');
        combineStat('Total' + ailment + 'DPS', 'DPS');
        combineStat(ailment + 'StacksMax', 'DPS');
      }
    }

    combineStat('ChillEffectMod', 'AVERAGE');
    combineStat('ChillDuration', 'AVERAGE');
    combineStat('ShockChance', 'AVERAGE');
    combineStat('ShockDuration', 'AVERAGE');
    combineStat('ShockEffectMod', 'AVERAGE');
    combineStat('FreezeChance', 'AVERAGE');
    combineStat('FreezeDurationMod', 'AVERAGE');
    combineStat('ImpaleChance', 'AVERAGE');
    combineStat('ImpaleStoredDamage', 'AVERAGE');
    combineStat('ImpaleModifier', 'CHANCE', 'ImpaleChance');
  }

  // Decay debuff (1.0): totals are calculated for the whole build in calcs.perform
  if (truthy(output.DecayUptimeRatio)) {
    skillFlags.decayInteraction = true;
    output.DecayInflicted = activeSkill.decayInflicted;
  }

  if (canDealDamageOverTime && truthy(skillData.decay) && canDeal.Chaos) {
    // Calculate DPS for Decay effect
    skillFlags.decay = true;
    activeSkill.decayCfg = {
      skillName: skillCfg.skillName,
      skillPart: skillCfg.skillPart,
      skillTypes: skillCfg.skillTypes,
      summonSkillName: skillCfg.summonSkillName,
      slotName: skillCfg.slotName,
      flags: ModFlag.Dot,
      keywordFlags: (skillCfg.keywordFlags & ~KeywordFlag.Hit) | KeywordFlag.ChaosDot,
    };
    const dotCfg = activeSkill.decayCfg;
    let effMult = 1;
    if (truthy(env.mode_effective)) {
      const resist = calcResistForType('Chaos', dotCfg);
      const takenInc = enemyDB.Sum('INC', undefined, 'DamageTaken', 'DamageTakenOverTime', 'ChaosDamageTaken', 'ChaosDamageTakenOverTime');
      const takenMore = enemyDB.More(undefined, 'DamageTaken', 'DamageTakenOverTime', 'ChaosDamageTaken', 'ChaosDamageTakenOverTime');
      effMult = (1 - resist / 100) * (1 + takenInc / 100) * takenMore;
      output['DecayEffMult'] = effMult;
      if (breakdown && effMult !== 1) {
        const sourceRes = env.modDB.Flag(undefined, 'EnemyChaosResistEqualToYours') ? 'Your Chaos Resistance' : (env.partyMembers.modDB.Flag(undefined, 'EnemyChaosResistEqualToYours') ? 'Party Member Chaos Resistance' : 'Chaos');
        breakdown.DecayEffMult = breakdown.effMult('Chaos', resist, 0, takenInc, effMult, takenMore, sourceRes, true);
      }
    }
    const inc = skillModList.Sum('INC', dotCfg, 'Damage', 'ChaosDamage');
    const more = skillModList.More(dotCfg, 'Damage', 'ChaosDamage');
    // The Lua passes dotTypeCfg here, which is not declared at this point, so these sums have no config
    const mult = skillModList.Override(undefined, 'DotMultiplier') ?? (skillModList.Sum('BASE', undefined, 'DotMultiplier') + skillModList.Sum('BASE', undefined, 'ChaosDotMultiplier'));
    output.DecayDPS = skillData.decay * (1 + inc / 100) * more * (1 + mult / 100) * effMult;
    output.DecayDuration = 8 * debuffDurationMult;
    if (breakdown) {
      breakdown.DecayDPS = [];
      breakdown.dot(breakdown.DecayDPS, skillData.decay, inc, more, mult, undefined, undefined, effMult, output.DecayDPS);
      if (output.DecayDuration !== 8) {
        breakdown.DecayDuration = [
          s_format('%.2fs ^8(base duration)', 8),
        ];
        if (debuffDurationMult !== 1) {
          breakdown.DecayDuration.push(s_format('/ %.2f ^8(debuff expires slower/faster)', 1 / debuffDurationMult));
        }
        breakdown.DecayDuration.push(s_format('= %.2fs', output.DecayDuration));
      }
    }
  }

  const baseDropsBurningGround = modDB.Sum('BASE', undefined, 'DropsBurningGround');
  if (canDealDamageOverTime && baseDropsBurningGround > 0) {
    if (canDeal.Fire) {
      const dotCfg = {
        flags: ModFlag.Dot,
        keywordFlags: 0n,
      };
      const dotTakenCfg = { ...dotCfg };
      const dotTypeCfg = { ...dotCfg };
      dotTypeCfg.keywordFlags = dotTypeCfg.keywordFlags | KeywordFlag.FireDot;
      let effMult = 1;
      if (truthy(env.mode_effective)) {
        const resist = calcResistForType('Fire', dotTypeCfg);
        const takenInc = enemyDB.Sum('INC', dotTakenCfg, 'DamageTaken', 'DamageTakenOverTime', 'FireDamageTaken', 'FireDamageTakenOverTime', 'ElementalDamageTaken');
        const takenMore = enemyDB.More(dotTakenCfg, 'DamageTaken', 'DamageTakenOverTime', 'FireDamageTaken', 'FireDamageTakenOverTime', 'ElementalDamageTaken');
        effMult = (1 - resist / 100) * (1 + takenInc / 100) * takenMore;
      }
      const inc = modDB.Sum('INC', dotTypeCfg, 'Damage', 'FireDamage', 'ElementalDamage');
      const more = modDB.More(dotTypeCfg, 'Damage', 'FireDamage', 'ElementalDamage');
      const mult = modDB.Override(dotTypeCfg, 'DotMultiplier') ?? (modDB.Sum('BASE', dotTypeCfg, 'DotMultiplier') + modDB.Sum('BASE', dotTypeCfg, 'FireDotMultiplier'));
      const total = baseDropsBurningGround * (1 + inc / 100) * more * (1 + mult / 100) * effMult;
      if (!truthy(output.BurningGroundDPS) || output.BurningGroundDPS < total) {
        output.BurningGroundDPS = total;
        output.BurningGroundFromIgnite = false;
      }
    }
  }

  // Calculate skill DOT components
  const dotCfg: any = {
    skillName: skillCfg.skillName,
    skillPart: skillCfg.skillPart,
    skillTypes: skillCfg.skillTypes,
    summonSkillName: skillCfg.summonSkillName,
    slotName: skillCfg.slotName,
    flags: ModFlag.Dot | skillCfg.flags,
    keywordFlags: skillCfg.keywordFlags & ~KeywordFlag.Hit,
  };
  if ((dotCfg.flags | ModFlag.Area) === dotCfg.flags && !truthy(skillData.dotIsArea)) {
    dotCfg.flags = dotCfg.flags & ~ModFlag.Area;
  }
  if ((dotCfg.flags | ModFlag.Projectile) === dotCfg.flags && !truthy(skillData.dotIsProjectile)) {
    dotCfg.flags = dotCfg.flags & ~ModFlag.Projectile;
  }
  if ((dotCfg.flags | ModFlag.Spell) === dotCfg.flags && !truthy(skillData.dotIsSpell)) {
    dotCfg.flags = dotCfg.flags & ~ModFlag.Spell;
  }
  if ((dotCfg.flags | ModFlag.Attack) === dotCfg.flags && !truthy(skillData.dotIsAttack)) {
    dotCfg.flags = dotCfg.flags & ~ModFlag.Attack;
  }
  if ((dotCfg.flags | ModFlag.Hit) === dotCfg.flags && !truthy(skillData.dotIsHit)) {
    dotCfg.flags = dotCfg.flags & ~ModFlag.Hit;
  }

  // spell_damage_modifiers_apply_to_skill_dot does not apply to enemy damage taken
  const dotTakenCfg = { ...dotCfg };
  if (truthy(skillData.dotIsSpell)) {
    dotTakenCfg.flags = dotTakenCfg.flags & ~ModFlag.Spell;
  }

  activeSkill.dotCfg = dotCfg;
  output.TotalDotInstance = 0;

  if (canDealDamageOverTime) {
    runSkillFunc('preDotFunc');
  }

  // Section Handles Generic Damage over time [DOT]
  for (const damageType of dmgTypeList) {
    const dotTypeCfg = { ...dotCfg };
    dotTypeCfg.keywordFlags = dotTypeCfg.keywordFlags | (KeywordFlag as any)[damageType + 'Dot'];
    activeSkill['dot' + damageType + 'Cfg'] = dotTypeCfg;
    let baseVal: number;
    let decayBonus: any;
    if (canDeal[damageType]) {
      baseVal = skillData[damageType + 'Dot'] ?? 0;
      if (truthy(skillData[damageType + 'DotIfDecay'])) {
        // Extra damage while the target has Decay; this skill removes Decay, so it lasts only as long as the Decay does
        skillFlags.removesDecay = true;
        decayBonus = skillData[damageType + 'DotIfDecay'];
        output.DecayBonusUptime = (output.DecayUptimeRatio ?? 0) / 100;
        baseVal = baseVal + decayBonus * output.DecayBonusUptime;
      }
    } else {
      baseVal = 0;
    }
    if (canDealDamageOverTime && (baseVal > 0 || (output[damageType + 'Dot'] ?? 0) > 0)) {
      skillFlags.dot = true;
      let effMult = 1;
      //Section handles Enemy Damage Taken based on Configs
      if (truthy(env.mode_effective)) {
        let resist = 0;
        const takenInc = enemyDB.Sum('INC', dotTakenCfg, 'DamageTaken', 'DamageTakenOverTime', damageType + 'DamageTaken', damageType + 'DamageTakenOverTime') + (isElemental[damageType] ? enemyDB.Sum('INC', dotTakenCfg, 'ElementalDamageTaken') : 0);
        const takenMore = enemyDB.More(dotTakenCfg, 'DamageTaken', 'DamageTakenOverTime', damageType + 'DamageTaken', damageType + 'DamageTakenOverTime') * (isElemental[damageType] ? enemyDB.More(dotTakenCfg, 'ElementalDamageTaken') : 1);
        if (damageType === 'Physical') {
          resist = m_max(0, m_min(enemyDB.Sum('BASE', undefined, 'PhysicalDamageReduction'), data.misc.EnemyPhysicalDamageReductionCap));
        } else {
          resist = calcResistForType(damageType, dotTypeCfg);
        }
        effMult = (1 - resist / 100) * (1 + takenInc / 100) * takenMore;
        output[damageType + 'DotEffMult'] = effMult;
        if (breakdown && effMult !== 1) {
          const sourceRes = env.modDB.Flag(undefined, 'Enemy' + damageType + 'ResistEqualToYours') ? 'Your ' + damageType + ' Resistance' : (env.partyMembers.modDB.Flag(undefined, 'Enemy' + damageType + 'ResistEqualToYours') ? 'Party Member ' + damageType + ' Resistance' : damageType);
          breakdown[damageType + 'DotEffMult'] = breakdown.effMult(damageType, resist, 0, takenInc, effMult, takenMore, sourceRes, true);
        }
      }
      //Variables below calculate DOT damage
      let inc = skillModList.Sum('INC', dotTypeCfg, 'Damage', damageType + 'Damage', ...(isElemental[damageType] ? ['ElementalDamage'] : []));
      if (skillModList.Flag(undefined, 'dotIsHeraldOfAsh')) {
        inc = inc - skillModList.Sum('INC', skillCfg, 'Damage', damageType + 'Damage', ...(isElemental[damageType] ? ['ElementalDamage'] : []));
      }
      const more = skillModList.More(dotTypeCfg, 'Damage', damageType + 'Damage', ...(isElemental[damageType] ? ['ElementalDamage'] : []));
      const mult = skillModList.Override(dotTypeCfg, 'DotMultiplier') ?? (skillModList.Sum('BASE', dotTypeCfg, 'DotMultiplier') + skillModList.Sum('BASE', dotTypeCfg, damageType + 'DotMultiplier'));
      const aura = activeSkill.skillTypes[SkillType.Aura] && !activeSkill.skillTypes[SkillType.RemoteMined] ? calcLib.mod(skillModList, dotTypeCfg, 'AuraEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude') : undefined;
      const total = baseVal * (1 + inc / 100) * more * (1 + mult / 100) * (aura ?? 1) * effMult;
      if (output[damageType + 'Dot'] === 0 || !truthy(output[damageType + 'Dot'])) {
        output[damageType + 'Dot'] = total;
        output.TotalDotInstance = m_min(output.TotalDotInstance + total, data.misc.DotDpsCap);
      } else {
        output.TotalDotInstance = m_min(output.TotalDotInstance + total + (output[damageType + 'Dot'] ?? 0), data.misc.DotDpsCap);
      }
      if (breakdown) {
        breakdown[damageType + 'Dot'] = [];
        if (truthy(decayBonus)) {
          breakdown[damageType + 'Dot'].push('Base damage per second:');
          breakdown[damageType + 'Dot'].push(s_format('%.1f ^8(base damage)', baseVal - decayBonus * output.DecayBonusUptime));
          breakdown[damageType + 'Dot'].push(s_format('+ %.1f ^8(extra damage while target has Decay)', decayBonus));
          breakdown[damageType + 'Dot'].push(s_format('x %.2f ^8(Decay uptime)', output.DecayBonusUptime));
          breakdown[damageType + 'Dot'].push(s_format('= %.1f', baseVal));
        }
        breakdown.dot(breakdown[damageType + 'Dot'], baseVal, inc, more, mult, undefined, aura, effMult, total);
      }
    }
  }

  if (skillModList.Flag(undefined, 'DotCanStack')) {
    skillFlags.DotCanStack = true;
    let speed = output.Speed;
    // Check if skill is being triggered via Mine (e.g., Blastchain Mine Support) or Trap
    // if "yes", you cannot use output.Speed but rather should use output.MineLayingSpeed or output.TrapThrowingSpeed
    if ((dotCfg.keywordFlags & KeywordFlag.Mine) !== 0n) {
      speed = output.MineLayingSpeed;
    } else if ((dotCfg.keywordFlags & KeywordFlag.Trap) !== 0n) {
      speed = output.TrapThrowingSpeed;
    }
    output.TotalDot = m_min(output.TotalDotInstance * speed * output.Duration * output.DpsMultiplier * quantityMultiplier, data.misc.DotDpsCap);
    output.TotalDotCalcSection = output.TotalDot;
    if (breakdown) {
      breakdown.TotalDot = [
        s_format('%.1f ^8(Damage per Instance)', output.TotalDotInstance),
        s_format('x %.2f ^8(hits per second)', speed),
        s_format('x %.2f ^8(skill duration)', output.Duration),
      ];
      if (output.DpsMultiplier !== 1) {
        breakdown.TotalDot.push(s_format('x %g ^8(DPS multiplier for this skill)', output.DpsMultiplier));
      }
      if (quantityMultiplier > 1) {
        breakdown.TotalDot.push(s_format('x %g ^8(quantity multiplier for this skill)', quantityMultiplier));
      }
      breakdown.TotalDot.push(s_format('= %.1f', output.TotalDot));
    }
  } else if (skillModList.Flag(undefined, 'dotIsBurningGround')) {
    output.TotalDot = 0;
    output.TotalDotCalcSection = output.TotalDotInstance;
    if (!truthy(output.BurningGroundDPS) || output.BurningGroundDPS < output.TotalDotInstance) {
      output.BurningGroundDPS = m_max(output.BurningGroundDPS ?? 0, output.TotalDotInstance);
      output.BurningGroundFromIgnite = false;
    }
  } else if (skillModList.Flag(undefined, 'dotIsCausticGround')) {
    output.TotalDot = 0;
    output.TotalDotCalcSection = output.TotalDotInstance;
    if (!truthy(output.CausticGroundDPS) || output.CausticGroundDPS < output.TotalDotInstance) {
      output.CausticGroundDPS = m_max(output.CausticGroundDPS ?? 0, output.TotalDotInstance);
      output.CausticGroundFromPoison = false;
    }
  } else {
    if (skillModList.Flag(undefined, 'DotCanStackAsTotems') && skillFlags.totem) {
      skillFlags.DotCanStack = true;
    }
    output.TotalDot = output.TotalDotInstance;
    output.TotalDotCalcSection = output.TotalDotInstance;
  }

  //Calculates and displays cost per second for skills that don't already have one (link skills)
  for (const resource of costs.order) {
    const val = costs[resource];
    const EB = env.modDB.Flag(undefined, 'EnergyShieldProtectsMana');
    if (val.upfront && truthy(output[resource + 'HasCost']) && output[resource + 'Cost'] > 0 && !(truthy(output[resource + 'PerSecondHasCost']) && !(EB && truthy(skillModList.Sum('BASE', skillCfg, 'ManaCostAsEnergyShieldCost')))) && (output.Speed > 0 || truthy(output.Cooldown))) {
      let usedResource = resource;

      if (EB && resource === 'Mana') {
        usedResource = 'ES';
      }

      const repeats = output.Repeats ?? 1;
      let useSpeed = 1;
      let timeType: string;
      if (skillFlags.trap || skillFlags.mine) {
        const preSpeed = output.TrapThrowingSpeed ?? output.MineLayingSpeed;
        const cooldown = output.TrapCooldown ?? output.Cooldown;
        useSpeed = (truthy(cooldown) && cooldown > 0 ? 1 / cooldown : preSpeed);
        timeType = skillFlags.trap ? 'trap throwing' : 'mine laying';
      } else if (skillFlags.totem) {
        useSpeed = (truthy(output.Cooldown) && output.Cooldown > 0 ? (output.TotemPlacementSpeed > 0 ? output.TotemPlacementSpeed : 1 / output.Cooldown) : output.TotemPlacementSpeed) / repeats;
        timeType = 'totem placement';
      } else if (skillModList.Flag(undefined, 'HasSeals') && skillModList.Flag(undefined, 'DamageSeal') && skillModList.Flag(undefined, 'UseMaxUnleash')) {
        useSpeed = env.player.mainSkill.skillData.hitTimeOverride / repeats;
        timeType = 'full unleash';
      } else if (truthy(output.EffectiveReloadTime)) { // Crossbows: Account for mana cost only happening on reload (once all bolts are fired)
        useSpeed = (!truthy(output.EffectiveBoltCount)) ? 0 : (1 / (output.TotalFiringTime + output.EffectiveReloadTime));
        timeType = 'effective reload';
      } else {
        useSpeed = (truthy(output.Cooldown) && output.Cooldown > 0 ? (output.Speed > 0 ? output.Speed : 1 / output.Cooldown) : output.Speed) / repeats;
        timeType = truthy(skillData.triggered) ? 'trigger' : (skillFlags.totem ? 'totem placement' : skillFlags.attack ? 'attack' : 'cast');
      }

      output[usedResource + 'PerSecondHasCost'] = true;
      output[usedResource + 'PerSecondCost'] = (output[usedResource + 'PerSecondCost'] ?? 0) + output[resource + 'Cost'] * useSpeed;

      if (breakdown) {
        breakdown[usedResource + 'PerSecondCost'] = copyTable(breakdown[resource + 'Cost']);
        breakdown[usedResource + 'PerSecondCost'].pop();
        breakdown[usedResource + 'PerSecondCost'].push(s_format('x %.2f ^8(' + timeType + ' speed)', useSpeed));
        breakdown[usedResource + 'PerSecondCost'].push(s_format('= %.2f per second', output[usedResource + 'PerSecondCost']));
      }
    }
  }

  // Self hit dmg calcs
  {
    for (const sourceFunc of Object.values(selfHitHandlers)) {
      const [selfHitBreakdown, dmgTaken] = sourceFunc(activeSkill, output, breakdown) ?? [];
      if (truthy(dmgTaken)) {
        output.SelfHitDamage = (output.SelfHitDamage ?? 0) + dmgTaken;
      }
      if (breakdown && selfHitBreakdown) {
        breakdown.SelfHitDamage = breakdown.SelfHitDamage ?? [];
        for (const line of selfHitBreakdown) {
          breakdown.SelfHitDamage.push(line);
        }
        breakdown.SelfHitDamage.push('');
      }
    }

    // Special handling for self hit skills
    // These need to be handled higher up in this file using runFuncs for correct DPS calcs
    // The Lua walks this table with ipairs, which only visits numbered entries, so the loop never runs
    const selfHitSkills: Record<string | number, string> = { FRDamageTaken: 'Forbidden Rite' };
    for (let selfHitSkill = 1; selfHitSkills[selfHitSkill] !== undefined; selfHitSkill++) {
      if (truthy(output[selfHitSkill])) {
        output.SelfHitDamage = (output.SelfHitDamage ?? 0) + output[selfHitSkill];
      }
      if (breakdown && breakdown[selfHitSkill]) {
        breakdown.SelfHitDamage = breakdown.SelfHitDamage ?? [];
        for (const line of breakdown[selfHitSkill]) {
          breakdown.SelfHitDamage.push(line);
        }
        breakdown.SelfHitDamage.push('');
      }
    }

    if (breakdown && breakdown.SelfHitDamage) {
      breakdown.SelfHitDamage.pop(); // Remove new line at the end
    }
  }

  // Calculate combined DPS estimate, including DoTs
  const baseDPS = output[truthy(skillData.showAverage) ? 'AverageDamage' : 'TotalDPS'];
  output.CombinedDPS = baseDPS;
  output.CombinedAvg = baseDPS;
  if (skillFlags.dot) {
    output.WithDotDPS = baseDPS + (output.TotalDot ?? 0);
  }

  for (const ailment of ['Bleed', 'Poison', 'Ignite']) {
    if (skillFlags[ailment.toLowerCase()]) {
      if (skillFlags[ailment.toLowerCase() + 'CanStack']) {
        if (truthy(skillData.showAverage)) {
          output.CombinedAvg = output.CombinedDPS + output[ailment + 'Damage'];
        } else {
          output['With' + ailment + 'DPS'] = baseDPS + output['Total' + ailment + 'DPS'];
        }
      } else if (truthy(skillData.showAverage)) {
        output['With' + ailment + 'DPS'] = baseDPS + output[ailment + 'Damage'];
        output.CombinedAvg = output.CombinedAvg + output[ailment + 'Damage'];
      } else {
        output['With' + ailment + 'DPS'] = baseDPS + output[ailment + 'DPS'];
      }
    } else {
      output['With' + ailment + 'DPS'] = baseDPS;
    }
  }
  if (skillFlags.monsterExplode) {
    output.CombinedAvgToMonsterLife = output.CombinedAvg / monsterLife * 100;
  }
  // Parry Stats
  // NOTE: This section is mainly for skill-specific breakdowns. Actual application of damage modifier is handled in `CalcPerform`
  const parryDebuffMagnitudeMod = calcLib.mod(skillModList, skillCfg, 'ParryDebuffMagnitude');
  if (truthy(skillData.parryDebuffBaseMagnitude) && truthy(parryDebuffMagnitudeMod) && parryDebuffMagnitudeMod !== 1) {
    output.ParryDebuffMagnitudeMod = parryDebuffMagnitudeMod;
    if (breakdown) {
      const inc = skillModList.Sum('INC', skillCfg, 'ParryDebuffMagnitude');
      const more = skillModList.More(skillCfg, 'ParryDebuffMagnitude') * calcLib.mod(skillModList, skillCfg, 'DebuffEffect');
      breakdown.ParryDebuffMagnitudeMod = [
        s_format('Modifiers to Parry Debuff Magnitude:'),
        s_format(''),
        s_format('x %.2f ^8(increased magnitude)', 1 + inc / 100),
        s_format('x %.2f ^8(more magnitude)', more + 1),
        s_format('= %.2f', parryDebuffMagnitudeMod),
        s_format(''),
        s_format('Resulting Parry Debuff Magnitude:'),
        s_format('%.2f%% more damage taken ^8(base magnitude)', skillData.parryDebuffBaseMagnitude),
        s_format('x %.2f', parryDebuffMagnitudeMod),
        s_format('= %.2f%% more damage taken', skillData.parryDebuffBaseMagnitude * parryDebuffMagnitudeMod),
        s_format('^8Note: Only the highest Parry Debuff magnitude will be counted'),
      ];
    }
  }
  if (truthy(skillData.parryDebuffDuration) && skillData.parryDebuffDuration > 0) {
    const expirationMult = calcBuffExpirationMult(enemyDB, skillCfg);
    //skillModList:NewMod("ParryDebuffDuration", "BASE", skillData.parryDebuffDuration, "Base value from skill")
    output.ParryDebuffDuration = skillData.parryDebuffDuration * calcLib.mod(skillModList, skillCfg, 'ParryDebuffDuration') * (expirationMult ?? 0);
    if (breakdown) {
      breakdown.ParryDebuffDuration = [
        s_format('Duration of parry debuff on enemy:\n'),
        s_format(''),
        s_format('%.2fs ^8(base duration)', skillData.parryDebuffDuration),
        s_format('x %.2f ^8(modifier)', calcLib.mod(skillModList, skillCfg, 'ParryDebuffDuration')),
      ];
      if (truthy(expirationMult) && expirationMult !== 1) {
        breakdown.ParryDebuffDuration.push(s_format('x %.2f ^8(buff expiration multiplier)', expirationMult));
      }
      breakdown.ParryDebuffDuration.push(s_format('= %.2fs', output.ParryDebuffDuration));
    }
  }
  if (truthy(skillData.parryRangeNonProj) || truthy(skillData.parryRangeProj)) {
    output.ParryRangeNonProj = (skillData.parryRangeNonProj ?? 0) * calcLib.mod(skillModList, skillCfg, 'ParryRangeNonProj');
    output.ParryRangeProj = (skillData.parryRangeProj ?? 0) * calcLib.mod(skillModList, skillCfg, 'ParryRangeProj');
    if (breakdown) {
      if (output.ParryRangeNonProj > 0) {
        breakdown.ParryRangeNonProj = [
          s_format('Max Parry distance vs. non-projectiles:'),
          s_format(''),
          s_format('%.1f m ^8(base parry range for non-projectiles)', skillData.parryRangeNonProj),
          s_format('x %.1f ^8(modifier)', calcLib.mod(skillModList, skillCfg, 'ParryRangeNonProj')),
          s_format('= %.1f m', output.ParryRangeNonProj),
        ];
      }
      if (output.ParryRangeProj > 0) {
        breakdown.ParryRangeProj = [
          s_format('Max Parry distance vs. projectiles:\n'),
          s_format(''),
          s_format('%.1f m ^8(base parry range for projectiles)', skillData.parryRangeProj),
          s_format('x %.1f ^8(modifier)', calcLib.mod(skillModList, skillCfg, 'ParryRangeProj')),
          s_format('= %.1f m', output.ParryRangeProj),
        ];
      }
    }
  }
  if (skillFlags.impale) {
    let mainHandImpaleDPS: any, offHandImpaleDPS: any;
    if (skillFlags.attack && truthy(skillData.combinesHitsWhenDualWielding) && skillFlags.bothWeaponAttack) {
      // separately combine
      mainHandImpaleDPS = output.MainHand.impaleStoredHitAvg * ((output.MainHand.ImpaleModifier ?? 1) - 1) * output.MainHand.HitChance / 100 * output.DpsMultiplier;
      offHandImpaleDPS = output.OffHand.impaleStoredHitAvg * ((output.OffHand.ImpaleModifier ?? 1) - 1) * output.OffHand.HitChance / 100 * output.DpsMultiplier;
      output.ImpaleDPS = mainHandImpaleDPS + offHandImpaleDPS;
    } else {
      output.ImpaleDPS = output.PhysicalStoredCombinedAvg * ((output.ImpaleModifier ?? 1) - 1) * output.HitChance / 100 * output.DpsMultiplier;
    }
    if (truthy(skillData.showAverage)) {
      output.WithImpaleDPS = output.AverageDamage + output.ImpaleDPS;
      output.CombinedAvg = output.CombinedAvg + output.ImpaleDPS;
    } else {
      skillFlags.notAverage = true;
      output.ImpaleDPS = output.ImpaleDPS * (output.HitSpeed ?? output.Speed);
      output.WithImpaleDPS = output.TotalDPS + output.ImpaleDPS;
    }
    if (quantityMultiplier > 1) {
      output.ImpaleDPS = output.ImpaleDPS * quantityMultiplier;
    }
    output.CombinedDPS = output.CombinedDPS + output.ImpaleDPS;
    if (breakdown) {
      breakdown.ImpaleDPS = [];
      if (skillFlags.attack && truthy(skillData.combinesHitsWhenDualWielding) && skillFlags.bothWeaponAttack) {
        breakdown.ImpaleDPS.push(s_format('Main Hand:'));
        breakdown.ImpaleDPS.push(s_format('%.2f ^8(MH average physical hit before mitigation)', output.MainHand.impaleStoredHitAvg));
        breakdown.ImpaleDPS.push(s_format('x %.2f ^8(MH chance to hit)', output.MainHand.HitChance / 100));
        breakdown.ImpaleDPS.push(s_format('x %.2f ^8(MH impale damage multiplier)\n', ((output.MainHand.ImpaleModifier ?? 1) - 1)));
        breakdown.ImpaleDPS.push(s_format('= %.2f', mainHandImpaleDPS));
        breakdown.ImpaleDPS.push(s_format('Off Hand:'));
        breakdown.ImpaleDPS.push(s_format('%.2f ^8(OH average physical hit before mitigation)', output.OffHand.impaleStoredHitAvg));
        breakdown.ImpaleDPS.push(s_format('x %.2f ^8(OH chance to hit)', output.OffHand.HitChance / 100));
        breakdown.ImpaleDPS.push(s_format('x %.2f ^8(OH impale damage multiplier)', ((output.OffHand.ImpaleModifier ?? 1) - 1)));
        breakdown.ImpaleDPS.push(s_format('= %.2f', offHandImpaleDPS));
        breakdown.ImpaleDPS.push(s_format('Combined total:'));
        breakdown.ImpaleDPS.push(s_format('%.2f + %.2f', mainHandImpaleDPS, offHandImpaleDPS));
      } else {
        breakdown.ImpaleDPS.push(s_format('%.2f ^8(average physical hit before mitigation)', output.PhysicalStoredCombinedAvg));
        breakdown.ImpaleDPS.push(s_format('x %.2f ^8(chance to hit)', output.HitChance / 100));
        breakdown.ImpaleDPS.push(s_format('x %.2f ^8(impale damage multiplier)', ((output.ImpaleModifier ?? 1) - 1)));
      }
      if (skillFlags.notAverage) {
        breakdown.ImpaleDPS.push(truthy(output.HitSpeed) ? s_format('x %.2f ^8(hit rate)', output.HitSpeed) : s_format('x %.2f ^8(%s rate)', output.Speed, skillFlags.attack ? 'attack' : 'cast'));
      }
      if (output.DpsMultiplier !== 1) {
        breakdown.ImpaleDPS.push(s_format('x %g ^8(dps multiplier for this skill)', output.DpsMultiplier));
      }
      if (quantityMultiplier > 1) {
        breakdown.ImpaleDPS.push(s_format('x %g ^8(quantity multiplier for this skill)', quantityMultiplier));
      }
      breakdown.ImpaleDPS.push(s_format('= %.1f', output.ImpaleDPS));
    }
  }

  let bestCull = 1;
  const TotalDotDPS = (output.TotalDot ?? 0)
    + (output.TotalPoisonDPS ?? output.PoisonDPS ?? 0)
    + (output.CausticGroundDPS ?? 0)
    + (output.TotalIgniteDPS ?? output.IgniteDPS ?? 0)
    + (output.BurningGroundDPS ?? 0)
    + (output.TotalBleedDPS ?? output.BleedDPS ?? 0)
    + (output.DecayDPS ?? 0);

  output.TotalDotDPS = m_min(TotalDotDPS, data.misc.DotDpsCap);
  if (output.TotalDotDPS !== TotalDotDPS) {
    output.showTotalDotDPS = true;
  }
  if (!truthy(skillData.showAverage)) {
    output.CombinedDPS = output.CombinedDPS + output.TotalDotDPS;
  }

  bestCull = m_max(bestCull, output.CullMultiplier);
  output.CullingDPS = output.CombinedDPS * (bestCull - 1);
  output.ReservationDPS = output.CombinedDPS * (output.ReservationDpsMultiplier - 1);
  output.CombinedDPS = output.CombinedDPS * bestCull * output.ReservationDpsMultiplier;
}
