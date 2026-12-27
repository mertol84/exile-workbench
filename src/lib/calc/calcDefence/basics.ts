// Path of Building's Modules/CalcDefence.lua, lines 1-818 and 2102-2269, at commit cce19dded62c:
// the shared formulas, the pools and their reservation, and how a hit is taken and drains the pools.
// calcs.defence is in defence.ts and calcs.buildDefenceEstimations in estimations.ts.
import { colorCodes, floor } from '../common.ts';
import { data } from '../data.ts';
import { SkillType } from '../generated.ts';
import { copyTable, round } from '../modStore.ts';
import type { ModStore } from '../modStore.ts';
import type { ActiveSkill, Actor, Breakdown, Output } from '../types.ts';

export const tempTable1: Record<string, any> = {};

export const isElemental: Record<string, boolean | undefined> = { Fire: true, Cold: true, Lightning: true };

// List of all damage types, ordered according to the conversion sequence
export const hitSourceList = ['Attack', 'Spell'];
export const dmgTypeList = ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos'];

export const resistTypeList = ['Fire', 'Cold', 'Lightning', 'Chaos'];

/** C's "%.<dec>f". It rounds an exact half to the even digit, where toFixed rounds it up. */
function fixed(x: number, dec: number): string {
  const text = x.toFixed(dec);
  if (!Number.isFinite(x) || Math.abs(x) >= 1e21) return text;
  const exact = x.toFixed(dec + 25), cut = exact.length - 25;
  if (!/^50*$/.test(exact.slice(cut))) return text;
  const down = exact.slice(0, cut).replace(/\.$/, '');
  return Number(down[down.length - 1]) % 2 === 0 ? down : text;
}
/** C's "%.<digits>g": that many significant digits, without trailing zeros. */
function general(x: number, digits: number): string {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  if (x === 0) return '0';
  const strip = (s: string) => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);
  const [mantissa, e] = x.toExponential(digits - 1).split('e'), exp = Number(e);
  if (exp < -4 || exp >= digits) return `${strip(mantissa)}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  return strip(x.toFixed(digits - 1 - exp));
}
import { s_format, m_min, m_max } from '../format.ts';
export { s_format };
/** Lua's tostring, which is also what `..` does to a number: at most 14 significant digits. */
export const tostring = (v: any): string => (typeof v === 'number' ? general(v, 14) : v === undefined || v === null ? 'nil' : String(v));
/** `t[key] = value`, where nil takes the key away so that later loops over the table do not see it. */
function put(t: Record<string, any>, key: string, value: any) { if (value === undefined) delete t[key]; else t[key] = value; }
/** The lines of one breakdown. Lua keeps lines and named fields such as `slots` in one table; here that is an array with extra fields. */
function linesOf(breakdown: Record<string, any>, key: string): string[] {
  if (!Array.isArray(breakdown[key])) breakdown[key] = Object.assign([], breakdown[key]);
  return breakdown[key];
}
// supportEffect.isSupporting is keyed by the gem itself in Lua. That needs a Map or a Set here; a plain object cannot hold it.
const supportingCount = (isSupporting: any): number => (isSupporting instanceof Map || isSupporting instanceof Set ? isSupporting.size : Object.keys(isSupporting).length);
const isSupportingGem = (isSupporting: any, srcInstance: any): boolean => (isSupporting instanceof Map ? !!isSupporting.get(srcInstance) : isSupporting instanceof Set ? isSupporting.has(srcInstance) : !!isSupporting[srcInstance]);

// Calculate hit chance
export function hitChance(evasion: number, accuracy: number, uncapped?: boolean): number {
  if (accuracy < 0) {
    return 5;
  }
  const rawChance = (accuracy * 1.25) / (accuracy + evasion * 0.3) * 100;
  return uncapped ? m_max(round(rawChance), 5) : m_max(m_min(round(rawChance), 100), 5);
}
// Calculate monster hit chance
export function monsterHitChance(evasion: number, accuracy: number): number {
  if (accuracy < 0) {
    return 5;
  }
  const rawChance = (1 - (0.95 * evasion) / (evasion + 4 * accuracy)) * 100;
  return m_max(m_min(round(rawChance), 100), 5);
}
// Calculate Deflect chance
export function deflectChance(deflection: number, accuracy: number): number {
  if (deflection < 1) {
    return 0;
  }
  const chanceToNotDeflect = accuracy / (accuracy + deflection * 0.12) * 150 - 50;
  return m_max(m_min(100 - round(chanceToNotDeflect), data.misc.DeflectionChanceCap), 0);
}
// Calculate damage reduction from armour, float
export function armourReductionF(armour: number, raw: number): number {
  if (armour === 0 && raw === 0) {
    return 0;
  } else if (armour < 0) { // account for Armour break below zero
    armour = -armour; // revert value to positive for calculation
    return -((armour / (armour + raw * data.misc.ArmourRatio) * 100));
  }
  return (armour / (armour + raw * data.misc.ArmourRatio) * 100);
}

// Calculate damage reduction from armour, int
export function armourReduction(armour: number, raw: number): number {
  return round(armourReductionF(armour, raw));
}

// Calculate life/mana/spirit pools
export function doActorLifeManaSpirit(actor: Actor, skipBreakdown?: boolean): void {
  const modDB = actor.modDB;
  const output = actor.output;
  const breakdown = !skipBreakdown ? actor.breakdown : undefined;
  const condList = modDB.conditions;

  const lowLifePerc = modDB.Sum('BASE', undefined, 'LowLifePercentage');
  output.LowLifePercentage = 100.0 * (lowLifePerc > 0 ? lowLifePerc : data.misc.LowPoolThreshold);
  const fullLifePerc = modDB.Sum('BASE', undefined, 'FullLifePercentage');
  output.FullLifePercentage = 100.0 * (fullLifePerc > 0 ? fullLifePerc : 1.0);

  output.ChaosInoculation = modDB.Flag(undefined, 'ChaosInoculation');

  for (const res of ['Life', 'Mana', 'Spirit']) {
    const base = modDB.Sum('BASE', undefined, res);
    const extra = modDB.Sum('BASE', undefined, 'Extra' + res);
    const total = modDB.Sum('BASE', undefined, res + 'Total');
    const inc = modDB.Sum('INC', undefined, res);
    const more = modDB.More(undefined, res);
    const conv = m_min(modDB.Sum('BASE', undefined, res + 'ConvertToEnergyShield', res + 'ConvertToArmour', res + 'ConvertToEvasion'), 100);
    let override = modDB.Override(undefined, res);
    output[res + 'HasOverride'] = override !== undefined && override !== null;
    // Override is manually applied later. Some game mechanics use Life even if CI is allocated
    if (res === 'Life' && output.ChaosInoculation) {
      override = undefined;
    }
    const minResource = res === 'Spirit' ? 0 : 1;
    output[res] = override ?? m_max(round((base * (1 - conv / 100) + extra) * (1 + inc / 100) * more + total), minResource);
    if (breakdown) {
      if (inc !== 0 || more !== 1 || conv !== 0 || extra !== 0 || total !== 0) {
        const lines = linesOf(breakdown, res);
        lines[0] = s_format('%g ^8(base)', base);
        if (conv !== 0) {
          lines.push(s_format('x %.2f ^8(converted from)', 1 - conv / 100));
        }
        if (extra !== 0) {
          lines.push(s_format('+ %g ^8(converted to)', extra));
        }
        if (conv !== 0 || extra !== 0) {
          lines.push(s_format('= %g', round(base * (1 - conv / 100) + extra)));
        }
        if (inc !== 0) {
          lines.push(s_format('x %.2f ^8(increased/reduced)', 1 + inc / 100));
        }
        if (more !== 1) {
          lines.push(s_format('x %.2f ^8(more/less)', more));
        }
        if (total !== 0) {
          lines.push(s_format('+ %g ^8(total)', total));
        }
        if (inc !== 0 || more !== 1 || total !== 0) {
          lines.push(s_format('= %g', output[res]));
        }
      }
    }
  }
  output.LifeBeforeChaosInoculation = output.Life;
  if (output.ChaosInoculation) {
    output.Life = 1;
    if (breakdown) {
      linesOf(breakdown, 'Life').push(s_format('= %g ^8(Chaos Inoculation)', output.Life));
    }
    condList['FullLife'] = true;
  }
  output.LowestOfMaximumLifeAndMaximumMana = m_min(output.Life, output.Mana);
}

// Calculate Nightguard and Nightguard Reservation
export function doActorNightguard(actor: Actor): void {
  const modDB = actor.modDB;
  const output = actor.output;
  const inc = modDB.Sum('INC', undefined, 'Nightguard');
  const base = modDB.Sum('BASE', undefined, 'Nightguard');
  output.Nightguard = base * (1 + inc / 100);

  const reserved = modDB.Sum('BASE', undefined, 'ReservedNightguard');
  output.ReservedNightguard = m_min(reserved, output.Nightguard);
  output.UnreservedNightguard = output.Nightguard - output.ReservedNightguard;
}

// Return the gem count of the specified skill and it's enabled status
export function getActiveSkillCount(activeSkill: ActiveSkill): readonly [number, boolean] {
  if (!activeSkill.socketGroup) {
    return [1, true] as const;
  } else if (activeSkill.socketGroup.groupCount !== undefined && activeSkill.socketGroup.groupCount !== null) {
    return [activeSkill.socketGroup.groupCount, true] as const;
  } else {
    const gemList = activeSkill.socketGroup.gemList;
    for (const gemData of Object.values<any>(gemList)) {
      if (gemData.gemData) {
        if (gemData.gemData.vaalGem) {
          if (activeSkill.activeEffect.grantedEffect === gemData.gemData.grantedEffectList[0]) {
            return [gemData.count ?? 1, gemData.enableGlobal1 === true] as const;
          } else if (activeSkill.activeEffect.grantedEffect === gemData.gemData.grantedEffectList[1]) {
            return [gemData.count ?? 1, gemData.enableGlobal2 === true] as const;
          }
        } else {
          // isValueInArray in Lua: only whether it is there counts, not at which index
          if ((activeSkill.activeEffect.grantedEffect === gemData.gemData.grantedEffect && !gemData.gemData.grantedEffect.support) || gemData.gemData.additionalGrantedEffects.includes(activeSkill.activeEffect.grantedEffect)) {
            return [gemData.count ?? 1, true] as const;
          }
        }
      }
    }
  }
  return [1, true] as const;
}

// Calculate life/mana/spirit reservation
export function doActorLifeManaSpiritReservation(actor: Actor): void {
  const modDB = actor.modDB;
  const output = actor.output;
  const condList = modDB.conditions;
  const breakdown = actor.breakdown;

  actor.reserved_LifeBase = 0;
  actor.reserved_LifePercent = modDB.Sum('BASE', undefined, 'ExtraLifeReserved');
  actor.reserved_ManaBase = 0;
  actor.reserved_ManaPercent = 0;
  actor.reserved_SpiritBase = 0;
  actor.reserved_SpiritPercent = 0;
  actor.uncancellable_LifeReservation = modDB.Sum('BASE', undefined, 'ExtraLifeReserved');
  actor.uncancellable_ManaReservation = modDB.Sum('BASE', undefined, 'ExtraManaReserved');
  actor.uncancellable_SpiritReservation = modDB.Sum('BASE', undefined, 'ExtraSpiritReserved');
  if (breakdown) {
    breakdown.LifeReserved = { reservations: [] };
    breakdown.ManaReserved = { reservations: [] };
    breakdown.SpiritReserved = { reservations: [] };
  }
  for (const activeSkill of actor.activeSkillList!) {
    const activeInWeaponSet = activeSkill.actor === actor || activeSkill.skillData.reservesInAllWeaponSets;
    const isTotemAndAncestralBond = activeSkill.skillTypes[SkillType.SummonsTotem] && modDB.Flag(undefined, 'AncestralBond');
    if (activeInWeaponSet && ((activeSkill.skillTypes[SkillType.HasReservation] || activeSkill.skillData.SupportedByAutoexertion) && !activeSkill.skillTypes[SkillType.ReservationBecomesCost] || isTotemAndAncestralBond)) {
      const skillModList = activeSkill.skillModList;
      const skillCfg = activeSkill.skillCfg;
      const mult = floor(skillModList.More(skillCfg, 'ReservationMultiplier'), 4);
      const pool: Record<string, any> = { Mana: {}, Life: {}, Spirit: {} };
      if (activeSkill.skillCfg.skillName.startsWith('Companion:') && activeSkill.activeEffect.srcInstance.displayEffect && activeSkill.minion) {
        activeSkill.skillData.spiritReservationPercent = activeSkill.minion.minionData.companionReservation;
        activeSkill.activeEffect.srcInstance.displayEffect.grantedEffect.name = 'Companion: ' + activeSkill.minion.minionData.name; // for breakdown
        activeSkill.activeEffect.srcInstance.nameSpec = 'Companion: ' + activeSkill.minion.minionData.name; // for socket group
        activeSkill.activeEffect.srcInstance.displayEffect.nameSpec = 'Companion: ' + activeSkill.minion.minionData.name; // for tooltip
      }
      if (activeSkill.skillCfg.skillName.startsWith('Spectre:') && activeSkill.activeEffect.srcInstance.displayEffect && activeSkill.minion) {
        activeSkill.skillData.spiritReservationFlat = activeSkill.minion.minionData.spectreReservation;
        activeSkill.activeEffect.srcInstance.displayEffect.grantedEffect.name = 'Spectre: ' + activeSkill.minion.minionData.name; // for breakdown
        activeSkill.activeEffect.srcInstance.nameSpec = 'Spectre: ' + activeSkill.minion.minionData.name; // for socket group
        activeSkill.activeEffect.srcInstance.displayEffect.nameSpec = 'Spectre: ' + activeSkill.minion.minionData.name; // for tooltip
      }
      pool.Mana.baseFlat = activeSkill.skillData.manaReservationFlat ?? activeSkill.activeEffect.grantedEffectLevel.manaReservationFlat ?? 0;
      pool.Spirit.baseFlat = activeSkill.skillData.spiritReservationFlat ?? activeSkill.activeEffect.grantedEffectLevel.spiritReservationFlat ?? 0;
      pool.Spirit.baseFlat = pool.Spirit.baseFlat + skillModList.Sum('BASE', skillCfg, 'ExtraSpirit');
      if (skillModList.Flag(skillCfg, 'ManaCostGainAsReservation') && activeSkill.activeEffect.grantedEffectLevel.cost) {
        pool.Spirit.baseFlat = skillModList.Sum('BASE', skillCfg, 'ManaCostBase') + (activeSkill.activeEffect.grantedEffectLevel.cost.Mana ?? 0);
      }
      pool.Spirit.basePercent = activeSkill.skillData.spiritReservationPercent ?? activeSkill.activeEffect.grantedEffectLevel.spiritReservationPercent ?? 0;
      pool.Mana.basePercent = activeSkill.skillData.manaReservationPercent ?? activeSkill.activeEffect.grantedEffectLevel.manaReservationPercent ?? 0;
      pool.Life.baseFlat = activeSkill.skillData.lifeReservationFlat ?? activeSkill.activeEffect.grantedEffectLevel.lifeReservationFlat ?? 0;
      if (skillModList.Flag(skillCfg, 'LifeCostGainAsReservation') && activeSkill.activeEffect.grantedEffectLevel.cost) {
        pool.Life.baseFlat = skillModList.Sum('BASE', skillCfg, 'LifeCostBase') + (activeSkill.activeEffect.grantedEffectLevel.cost.Life ?? 0);
      }
      pool.Life.basePercent = activeSkill.skillData.lifeReservationPercent ?? activeSkill.activeEffect.grantedEffectLevel.lifeReservationPercent ?? 0;
      if (activeSkill.skillTypes[SkillType.IsBlasphemy] && activeSkill.activeEffect.srcInstance.supportEffect && activeSkill.activeEffect.srcInstance.supportEffect.isSupporting) {
        const instances = supportingCount(activeSkill.activeEffect.srcInstance.supportEffect.isSupporting);
        for (const [name, values] of Object.entries(pool)) {
          values.baseFlat = values.baseFlat + (activeSkill.skillData['blasphemyReservationFlat' + name] ?? 0) * instances;
        }
      }
      // No way to match through skill types as they are all generic.
      if (activeSkill.activeEffect.srcInstance?.nameSpec === 'Enduring Legacy' && activeSkill.activeEffect.srcInstance.supportEffect && activeSkill.activeEffect.srcInstance.supportEffect.isSupporting) {
        const instances = supportingCount(activeSkill.activeEffect.srcInstance.supportEffect.isSupporting);
        for (const [name, values] of Object.entries(pool)) {
          values.baseFlat = values.baseFlat + (activeSkill.skillData['enduringLegacyReservationFlat' + name] ?? 0) * instances;
        }
        // Supported Banners reserve no Spirit of their own. They follow Enduring Legacy in activeSkillList
        for (const supportedSkill of actor.activeSkillList!) {
          if (isSupportingGem(activeSkill.activeEffect.srcInstance.supportEffect.isSupporting, supportedSkill.activeEffect.srcInstance)) {
            supportedSkill.skillData.spiritReservationFlat = 0;
            supportedSkill.skillData.spiritReservationPercent = 0;
          }
        }
      }
      if (skillModList.Flag(skillCfg, 'BloodMagicReserved')) {
        pool.Life.baseFlat = pool.Life.baseFlat + pool.Mana.baseFlat;
        pool.Mana.baseFlat = 0;
        put(activeSkill.skillData, 'LifeReservationFlatForced', activeSkill.skillData['ManaReservationFlatForced']);
        put(activeSkill.skillData, 'ManaReservationFlatForced', undefined);
        pool.Life.basePercent = pool.Life.basePercent + pool.Mana.basePercent;
        pool.Mana.basePercent = 0;
        put(activeSkill.skillData, 'LifeReservationPercentForced', activeSkill.skillData['ManaReservationPercentForced']);
        put(activeSkill.skillData, 'ManaReservationPercentForced', undefined);
      }
      const spiritToLifeReservation = skillModList.Sum('BASE', skillCfg, 'LifeReservePercentPerSpirit');
      if (spiritToLifeReservation > 0) {
        pool.Life.basePercent = pool.Life.basePercent + pool.Spirit.baseFlat * spiritToLifeReservation;
        pool.Spirit.baseFlat = 0;
        pool.Life.basePercent = pool.Life.basePercent + pool.Spirit.basePercent * spiritToLifeReservation;
        pool.Spirit.basePercent = 0;
      }
      for (const [name, values] of Object.entries(pool)) {
        values.more = skillModList.More(skillCfg, name + 'Reserved', 'Reserved');
        values.inc = skillModList.Sum('INC', skillCfg, name + 'Reserved', 'Reserved');
        values.efficiency = m_max(skillModList.Sum('INC', skillCfg, name + 'ReservationEfficiency', 'ReservationEfficiency'), -100);
        values.efficiencyMore = skillModList.More(skillCfg, name + 'ReservationEfficiency', 'ReservationEfficiency');
        // used for Arcane Cloak calculations in ModStore.GetStat
        actor[name + 'Efficiency'] = values.efficiency;
        const flatForced = activeSkill.skillData[name + 'ReservationFlatForced'];
        if (flatForced !== undefined && flatForced !== null && flatForced !== false) {
          values.reservedFlat = flatForced;
        } else {
          const baseFlatVal = values.baseFlat * mult;
          values.reservedFlat = 0;
          if (values.more > 0 && values.inc > -100 && baseFlatVal !== 0) {
            values.reservedFlat = m_max(round(baseFlatVal * (100 + values.inc) / 100 * values.more / (1 + values.efficiency / 100) / values.efficiencyMore, 0), 0);
          }
        }
        const percentForced = activeSkill.skillData[name + 'ReservationPercentForced'];
        if (percentForced !== undefined && percentForced !== null && percentForced !== false) {
          values.reservedPercent = percentForced;
        } else {
          const basePercentVal = values.basePercent * mult;
          values.reservedPercent = 0;
          if (values.more > 0 && values.inc > -100 && basePercentVal !== 0) {
            values.reservedPercent = m_max(round(basePercentVal * (100 + values.inc) / 100 * values.more / (1 + values.efficiency / 100) / values.efficiencyMore, 2), 0);
          }
        }
        if (activeSkill.activeMineCount !== undefined && activeSkill.activeMineCount !== null) {
          values.reservedFlat = values.reservedFlat * activeSkill.activeMineCount;
          values.reservedPercent = values.reservedPercent * activeSkill.activeMineCount;
        }
        if (activeSkill.skillTypes[SkillType.MultipleReservation] || isTotemAndAncestralBond) {
          const [activeSkillCount] = getActiveSkillCount(activeSkill);
          values.count = activeSkillCount;
          const minionFreeSpiritCount = skillModList.Sum('BASE', skillCfg, 'MinionFreeSpiritCount');
          values.reservedFlat = values.reservedFlat * m_max(activeSkillCount - minionFreeSpiritCount, 0);
        }
        // Blood Sacrament increases reservation per stage channelled
        if (activeSkill.skillCfg.skillName === 'Blood Sacrament' && activeSkill.activeStageCount !== undefined && activeSkill.activeStageCount !== null) {
          values.reservedFlat = values.reservedFlat * (activeSkill.activeStageCount + 1);
          values.reservedPercent = values.reservedPercent * (activeSkill.activeStageCount + 1);
        }
        if (values.reservedFlat !== 0) {
          activeSkill.skillData[name + 'ReservedBase'] = values.reservedFlat;
          actor['reserved_' + name + 'Base'] = actor['reserved_' + name + 'Base'] + values.reservedFlat;
          if (breakdown) {
            breakdown[name + 'Reserved'].reservations.push({
              skillName: activeSkill.activeEffect.grantedEffect.name,
              base: values.baseFlat,
              mult: mult !== 1 && ('x ' + tostring(mult)),
              more: values.more !== 1 && ('x ' + tostring(values.more)),
              inc: values.inc !== 0 && ('x ' + tostring(1 + values.inc / 100)),
              efficiency: values.efficiency !== 0 && ('x ' + tostring(round(100 / (100 + values.efficiency), 4))),
              efficiencyMore: values.efficiencyMore !== 1 && ('x ' + tostring(values.efficiencyMore)),
              count: values.count !== undefined ? 'x ' + tostring(values.count) : undefined,
              total: values.reservedFlat,
            });
          }
        }
        if (values.reservedPercent !== 0) {
          activeSkill.skillData[name + 'ReservedPercent'] = values.reservedPercent;
          activeSkill.skillData[name + 'ReservedBase'] = (values.reservedFlat ?? 0) + Math.ceil(output[name] * values.reservedPercent / 100);
          actor['reserved_' + name + 'Percent'] = actor['reserved_' + name + 'Percent'] + values.reservedPercent;
          if (breakdown) {
            breakdown[name + 'Reserved'].reservations.push({
              skillName: activeSkill.activeEffect.grantedEffect.name,
              base: tostring(values.basePercent) + '%',
              mult: mult !== 1 && ('x ' + tostring(mult)),
              more: values.more !== 1 && ('x ' + tostring(values.more)),
              inc: values.inc !== 0 && ('x ' + tostring(1 + values.inc / 100)),
              efficiency: values.efficiency !== 0 && ('x ' + tostring(round(100 / (100 + values.efficiency), 4))),
              efficiencyMore: values.efficiencyMore !== 1 && ('x ' + tostring(values.efficiencyMore)),
              total: tostring(values.reservedPercent) + '%',
            });
          }
        }
        if (skillModList.Flag(skillCfg, 'HasUncancellableReservation')) {
          actor['uncancellable_' + name + 'Reservation'] = actor['uncancellable_' + name + 'Reservation'] + values.reservedPercent;
        }
      }
    }
  }

  for (const pool of ['Life', 'Mana', 'Spirit']) {
    const max = output[pool];
    const lowPerc = modDB.Sum('BASE', undefined, 'Low' + pool + 'Percentage');
    const reserved = (actor['reserved_' + pool + 'Base'] ?? 0) + Math.ceil(max * (actor['reserved_' + pool + 'Percent'] ?? 0) / 100);
    const uncancellableReservation = actor['uncancellable_' + pool + 'Reservation'] ?? 0;
    output[pool + 'Reserved'] = m_min(reserved, max);
    output[pool + 'Unreserved'] = max - reserved;
    output[pool + 'UncancellableReservation'] = m_min(uncancellableReservation, 0);
    output[pool + 'CancellableReservation'] = 100 - uncancellableReservation;
    if (max > 0) {
      output[pool + 'ReservedPercent'] = m_min(reserved / max * 100, 100);
      output[pool + 'UnreservedPercent'] = (max - reserved) / max * 100;
      // Reserving the only point of Life under Chaos Inoculation cannot grant Low Life.
      const ciLife = pool === 'Life' && output.ChaosInoculation && max === 1;
      if (!ciLife && (max - reserved) / max <= (lowPerc > 0 ? lowPerc : data.misc.LowPoolThreshold)) {
        condList['Low' + pool] = true;
      }
    }
    for (const value of modDB.List(undefined, 'GrantReserved' + pool + 'AsAura')) {
      const auraMod = copyTable(value.mod);
      auraMod.value = Math.floor(auraMod.value * m_min(reserved, max));
      modDB.NewMod('ExtraAura', 'LIST', { mod: auraMod });
    }
  }
}

// Based on code from FR and BS found in act_*.txt
/**
 * @param sourceType type of incoming damage - it will be converted (taken as) from this type if applicable
 * @param baseDmg for which to calculate the damage
 * @returns table of taken damage parts, and number, sum of damages
 */
export function applyDmgTakenConversion(activeSkill: ActiveSkill, output: Output, breakdown: Breakdown | boolean, sourceType: string, baseDmg: number): readonly [string[], number] {
  const damageBreakdown: string[] = [];
  let totalDamageTaken = 0;
  const shiftTable: Record<string, number> = {};
  let totalTakenAs = 0;
  for (const damageType of dmgTypeList) {
    shiftTable[damageType] = activeSkill.skillModList.Sum('BASE', undefined, sourceType + 'DamageTakenAs' + damageType, sourceType + 'DamageFromHitsTakenAs' + damageType, ...(isElemental[sourceType] ? ['ElementalDamageTakenAs' + damageType, 'ElementalDamageFromHitsTakenAs' + damageType] : []));
    totalTakenAs = totalTakenAs + shiftTable[damageType];
  }
  for (const damageType of dmgTypeList) {
    const damageTakenAs = damageType === sourceType ? m_max(1 - totalTakenAs / 100, 0) : shiftTable[damageType] / 100;

    if (damageTakenAs !== 0) {
      const damage = baseDmg * damageTakenAs;

      let baseTakenInc = activeSkill.skillModList.Sum('INC', undefined, 'DamageTaken', damageType + 'DamageTaken', 'DamageTakenWhenHit', damageType + 'DamageTakenWhenHit');
      let baseTakenMore = activeSkill.skillModList.More(undefined, 'DamageTaken', damageType + 'DamageTaken', 'DamageTakenWhenHit', damageType + 'DamageTakenWhenHit');
      if (damageType === 'Lightning' || damageType === 'Cold' || damageType === 'Fire') {
        baseTakenInc = baseTakenInc + activeSkill.skillModList.Sum('INC', undefined, 'ElementalDamageTaken', 'ElementalDamageTakenWhenHit');
        baseTakenMore = baseTakenMore * activeSkill.skillModList.More(undefined, 'ElementalDamageTaken', 'ElementalDamageTakenWhenHit');
      }
      const damageTakenMods = m_max((1 + baseTakenInc / 100) * baseTakenMore, 0);
      const reduction = activeSkill.skillModList.Flag(undefined, 'SelfIgnore' + 'Base' + damageType + 'DamageReduction') ? 0 : output['Base' + damageType + 'DamageReductionWhenHit'] ?? output['Base' + damageType + 'DamageReduction'];
      const resist = activeSkill.skillModList.Flag(undefined, 'SelfIgnore' + damageType + 'Resistance') ? 0 : output[damageType + 'ResistWhenHit'] ?? output[damageType + 'Resist'];
      let armourReduct = 0;
      const resMult = 1 - resist / 100;
      let reductMult = 1;

      const percentOfArmourApplies = !activeSkill.skillModList.Flag(undefined, 'ArmourDoesNotApplyTo' + damageType + 'DamageTaken') ? activeSkill.skillModList.Sum('BASE', undefined, 'ArmourAppliesTo' + damageType + 'DamageTaken') : 0;
      const percentOfEvasionApplies = !activeSkill.skillModList.Flag(undefined, 'EvasionDoesNotApplyTo' + damageType + 'DamageTaken') ? activeSkill.skillModList.Sum('BASE', undefined, 'EvasionAppliesTo' + damageType + 'DamageTaken') : 0;
      const percentOfEnergyShieldApplies = !activeSkill.skillModList.Flag(undefined, 'EnergyShieldDoesNotApplyTo' + damageType + 'DamageTaken') ? activeSkill.skillModList.Sum('BASE', undefined, 'EnergyShieldAppliesTo' + damageType + 'DamageTaken') : 0;
      if (percentOfArmourApplies > 0 || percentOfEvasionApplies > 0 || percentOfEnergyShieldApplies > 0) {
        const effArmourFromArmour = (output.Armour * percentOfArmourApplies / 100) * (1 + output.ArmourDefense);
        const effArmourFromEvasion = (output.Evasion * percentOfEvasionApplies / 100);
        const effArmourFromEnergyShield = (output.EnergyShield * percentOfEnergyShieldApplies / 100);
        const effArmour = effArmourFromArmour + effArmourFromEvasion + effArmourFromEnergyShield;

        armourReduct = round(effArmour !== 0 && damage !== 0 ? armourReductionF(effArmour, damage) : 0);
        armourReduct = m_min(output[damageType + 'DamageReductionMax'], armourReduct);
      }
      reductMult = (1 - m_max(m_min(output[damageType + 'DamageReductionMax'], armourReduct + reduction), 0) / 100) * damageTakenMods;
      const combinedMult = resMult * reductMult;
      const finalDamage = damage * combinedMult;
      totalDamageTaken = totalDamageTaken + finalDamage;

      if (breakdown) {
        damageBreakdown.push(damageType + ' Damage Taken');
        if (damageTakenAs !== 1) {
          damageBreakdown.push(s_format('^8=^7 %d^8 (Base Damage)^7 * %.2f^8 (Damage taken as %s)', baseDmg, damageTakenAs, damageType));
        }
        if (combinedMult !== 1) {
          damageBreakdown.push(s_format('^8=^7 %d^8 (%s Damage)^7 * %.4f^8 (Damage taken multi)', damage, damageType, combinedMult));
        }
        damageBreakdown.push(s_format('^8=^7 %d^8 (%s Damage taken)', finalDamage, damageType));
        damageBreakdown.push(s_format(''));
      }
    }
  }
  return [damageBreakdown, totalDamageTaken] as const;
}
export function damageMitigationMultiplierForType(output: Output, modDB: ModStore, damageType: string, damage: number, type: string): number {
  const effectiveAppliedArmour = output[type + 'EffectiveAppliedArmour'];
  const armourDRPercent = armourReductionF(effectiveAppliedArmour, damage);
  const flatDRPercent = modDB.Flag(undefined, 'SelfIgnore' + 'Base' + type + 'DamageReduction') ? 0 : output['Base' + type + 'DamageReductionWhenHit'] ?? output['Base' + type + 'DamageReduction'];
  const totalDRPercent = m_min(output[damageType + 'DamageReductionMax'], armourDRPercent + flatDRPercent);
  const enemyOverwhelmPercent = modDB.Flag(undefined, 'SelfIgnore' + type + 'DamageReduction') ? 0 : output[type + 'EnemyOverwhelm'];
  const totalDRMulti = 1 - m_max(m_min(output[damageType + 'DamageReductionMax'], totalDRPercent - enemyOverwhelmPercent), 0) / 100;
  const totalResistMult = output[type + 'ResistTakenHitMulti'];
  return totalResistMult * totalDRMulti;
}

/**
 * Calculates the taken damages from enemy outgoing damage
 * @param rawDamage raw incoming damage number, after enemy damage multiplier
 * @param damageType type of incoming damage - it will be converted (taken as) from this type if applicable
 * @param actor actor (with output and modDB) for which to calculate the damage
 * @returns sum of damages and a table of taken damage parts
 */
export function takenHitFromDamage(rawDamage: number, damageType: string, actor: Actor): readonly [number, Record<string, number>] {
  const output = actor.output;
  const modDB = actor.modDB;
  let receivedDamageSum = 0;
  const damages: Record<string, number> = {};
  for (const [damageConvertedType, convertPercent] of Object.entries<number>(actor.damageShiftTable[damageType])) {
    const takenFlat = output[damageConvertedType + 'takenFlat'];
    if (convertPercent > 0 || takenFlat !== 0) {
      const convertedDamage = rawDamage * convertPercent / 100;
      const vaalArctic = m_min(-modDB.Sum('MORE', undefined, 'VaalArcticArmourMitigation') / 100, 1);
      const reducedDamage = round(m_max(convertedDamage * damageMitigationMultiplierForType(output, modDB, damageType, convertedDamage, damageConvertedType) + takenFlat, 0) * output[damageConvertedType + 'AfterReductionTakenHitMulti']) * (1 - vaalArctic);
      receivedDamageSum = receivedDamageSum + reducedDamage;
      put(damages, damageConvertedType, reducedDamage > 0 || convertPercent > 0 ? reducedDamage : undefined);
    }
  }
  return [receivedDamageSum, damages] as const;
}

export function calcLifeHitPoolWithLossPrevention(life: number, maxLife: number, lifeLossPrevented: number, lifeLossBelowHalfPrevented: number): number {
  const halfLife = maxLife * 0.5;
  const aboveLow = m_max(life - halfLife, 0);
  return aboveLow / (1 - lifeLossPrevented / 100) + m_min(life, halfLife) / (1 - lifeLossBelowHalfPrevented / 100) / (1 - lifeLossPrevented / 100);
}

/** The allies that take damage before you, which reducePoolsByDamage and numberOfHitsToDie both start from. */
function alliesFromOutput(output: Output): Record<string, any> {
  const alliesTakenBeforeYou: Record<string, any> = {};
  if (output.FrostShieldLife !== undefined) {
    alliesTakenBeforeYou['frostShield'] = { remaining: output.FrostShieldLife, percent: output.FrostShieldDamageMitigation / 100 };
  }
  if (output.TotalSpectreLife !== undefined) {
    alliesTakenBeforeYou['spectres'] = { remaining: output.TotalSpectreLife, percent: output.SpectreAllyDamageMitigation / 100 };
  }
  if (output.TotalTotemLife !== undefined) {
    alliesTakenBeforeYou['totems'] = { remaining: output.TotalTotemLife, percent: output.TotemAllyDamageMitigation / 100 };
  }
  if (output.TotalVaalRejuvenationTotemLife !== undefined) {
    alliesTakenBeforeYou['vaalRejuvenationTotems'] = { remaining: output.TotalVaalRejuvenationTotemLife, percent: output.VaalRejuvenationTotemAllyDamageMitigation / 100 };
  }
  if (output.TotalRadianceSentinelLife !== undefined) {
    alliesTakenBeforeYou['radianceSentinel'] = { remaining: output.TotalRadianceSentinelLife, percent: output.RadianceSentinelAllyDamageMitigation / 100 };
  }
  if (output.TotalCompanionLife !== undefined) {
    alliesTakenBeforeYou['companion'] = { remaining: output.TotalCompanionLife, percent: output.CompanionAllyDamageMitigation / 100 };
  }
  if (output.AlliedEnergyShield !== undefined) {
    alliesTakenBeforeYou['soulLink'] = { remaining: output.AlliedEnergyShield, percent: output.SoulLinkMitigation / 100 };
  }
  return alliesTakenBeforeYou;
}

/**
 * Helper function that reduces pools according to damage taken
 * @param poolTable special pool values to use. Can be undefined. Values from actor output are used if this is not provided or a value for some key in this is undefined.
 * @param damageTable damage table after all the relevant reductions
 * @param actor actor (with output and modDB) for which to calculate the pools
 * @returns pools reduced by damage
 */
export function reducePoolsByDamage(poolTable: Record<string, any> | undefined, damageTable: Record<string, any>, actor: Actor): Record<string, any> {
  const output = actor.output;
  const modDB = actor.modDB;
  const poolTbl: Record<string, any> = poolTable ?? {};
  const damageTypesIn = Object.keys(damageTable).filter((k) => damageTable[k] !== undefined);

  const alliesTakenBeforeYou: Record<string, any> = poolTbl.AlliesTakenBeforeYou ?? alliesFromOutput(output);

  const damageTakenThatCanBeRecouped: Record<string, number> = poolTbl.damageTakenThatCanBeRecouped ?? {};
  let aegis: Record<string, number> = poolTbl.Aegis;
  if (!aegis) {
    aegis = {
      shared: output.sharedAegis ?? 0,
      sharedElemental: output.sharedElementalAegis ?? 0,
    };
    for (const damageType of damageTypesIn) {
      aegis[damageType] = output[damageType + 'Aegis'] ?? 0;
    }
  }
  let guard: Record<string, number> = poolTbl.Guard;
  if (!guard) {
    guard = { shared: output.sharedGuardAbsorb ?? 0 };
    for (const damageType of damageTypesIn) {
      guard[damageType] = output[damageType + 'GuardAbsorb'] ?? 0;
    }
  }

  let ward: number = poolTbl.Ward ?? output.Ward ?? 0;
  const wardApplies = modDB.Sum('BASE', undefined, 'WardBypass') === 0;

  let energyShield: number = poolTbl.EnergyShield ?? output.EnergyShieldRecoveryCap;
  let mana: number = poolTbl.Mana ?? output.ManaUnreserved ?? 0;
  let life: number = poolTbl.Life ?? output.LifeRecoverable ?? 0;
  const lifeLossBelowHalfPrevented = modDB.Sum('BASE', undefined, 'LifeLossBelowHalfPrevented');
  let LifeLossLostOverTime: number = poolTbl.LifeLossLostOverTime ?? 0;
  let LifeBelowHalfLossLostOverTime: number = poolTbl.LifeBelowHalfLossLostOverTime ?? 0;
  let overkillDamage = 0;
  const resourcesLostToTypeDamage: Record<string, Record<string, any>> = { Physical: {}, Lightning: {}, Cold: {}, Fire: {}, Chaos: {} };
  let MoMPoolRemaining = Infinity;
  let esPoolRemaining = Infinity;

  const damageRemaindersBeforeES: Record<string, number | undefined> = {};
  for (const damageType of dmgTypeList) {
    let damageRemainder: number | undefined = damageTable[damageType];
    if (damageRemainder !== undefined && damageRemainder !== null) {
      const lost = resourcesLostToTypeDamage[damageType];
      for (const [ally, allyValues] of Object.entries(alliesTakenBeforeYou)) {
        if (!allyValues.damageType || allyValues.damageType === damageType) {
          if (allyValues.remaining > 0) {
            const tempDamage = m_min(damageRemainder * allyValues.percent, allyValues.remaining);
            allyValues.remaining = allyValues.remaining - tempDamage;
            damageRemainder = damageRemainder - tempDamage;
            put(lost, ally, tempDamage >= 1 ? tempDamage : undefined);
          }
        }
      }
      // frost shield / soul link / other taken before you does not count as you taking damage
      damageTakenThatCanBeRecouped[damageType] = (damageTakenThatCanBeRecouped[damageType] ?? 0) + damageRemainder;
      if (aegis[damageType] > 0) {
        const tempDamage = m_min(damageRemainder, aegis[damageType]);
        aegis[damageType] = aegis[damageType] - tempDamage;
        damageRemainder = damageRemainder - tempDamage;
        put(lost, 'aegis', tempDamage >= 1 ? tempDamage : undefined);
      }
      if (isElemental[damageType] && aegis.sharedElemental > 0) {
        const tempDamage = m_min(damageRemainder, aegis.sharedElemental);
        aegis.sharedElemental = aegis.sharedElemental - tempDamage;
        damageRemainder = damageRemainder - tempDamage;
        put(lost, 'sharedElementalAegis', tempDamage >= 1 ? tempDamage : undefined);
      }
      if (aegis.shared > 0) {
        const tempDamage = m_min(damageRemainder, aegis.shared);
        aegis.shared = aegis.shared - tempDamage;
        damageRemainder = damageRemainder - tempDamage;
        put(lost, 'sharedAegis', tempDamage >= 1 ? tempDamage : undefined);
      }
      if (guard[damageType] > 0) {
        const tempDamage = m_min(damageRemainder * output[damageType + 'GuardAbsorbRate'] / 100, guard[damageType]);
        guard[damageType] = guard[damageType] - tempDamage;
        damageRemainder = damageRemainder - tempDamage;
        put(lost, 'guard', tempDamage >= 1 ? tempDamage : undefined);
      }
      if (guard.shared > 0) {
        const tempDamage = m_min(damageRemainder * output.sharedGuardAbsorbRate / 100, guard.shared);
        guard.shared = guard.shared - tempDamage;
        damageRemainder = damageRemainder - tempDamage;
        put(lost, 'sharedGuard', tempDamage >= 1 ? tempDamage : undefined);
      }
      damageRemaindersBeforeES[damageType] = damageRemainder > 0 ? damageRemainder : undefined;
    }
  }

  for (let i = dmgTypeList.length - 1; i >= 0; i--) {
    const damageType = dmgTypeList[i];
    let damageRemainder = damageRemaindersBeforeES[damageType];
    if (damageRemainder !== undefined) {
      const lost = resourcesLostToTypeDamage[damageType];
      const esDamageTypeMultiplier = damageType === 'Chaos' && !modDB.Flag(undefined, 'ChaosNotDoubleESDamage') ? 2 : 1;
      const esBypass = output[damageType + 'EnergyShieldBypass'] / 100;
      const lifeHitPool = calcLifeHitPoolWithLossPrevention(life, output.Life, output.preventedLifeLoss, lifeLossBelowHalfPrevented);
      const MoMEffect = m_min(output.sharedMindOverMatter + output[damageType + 'MindOverMatter'], 100) / 100;
      const MoMPool = MoMEffect < 1 ? m_min(lifeHitPool / (1 - MoMEffect) - lifeHitPool, mana) : mana;
      if (energyShield > 0 && modDB.Flag(undefined, 'EternalLife')) {
        const tempDamage = m_min(damageRemainder, energyShield / (1 - esBypass) / esDamageTypeMultiplier);
        energyShield = energyShield - tempDamage * (1 - esBypass) * esDamageTypeMultiplier;
        esPoolRemaining = m_min(esPoolRemaining, energyShield);
        damageRemainder = damageRemainder - tempDamage;
        put(lost, 'energyShield', tempDamage >= 1 ? tempDamage * (1 - esBypass) * esDamageTypeMultiplier : undefined);
        put(lost, 'eternalLifePrevented', tempDamage >= 1 ? tempDamage * esBypass : undefined);
      } else if (energyShield > 0 && esBypass < 1) {
        const MoMEBPool = esBypass > 0 ? m_min((MoMPool + lifeHitPool) / esBypass * esDamageTypeMultiplier - (MoMPool + lifeHitPool), energyShield) : energyShield;
        const tempDamage = m_min(damageRemainder * (1 - esBypass), MoMEBPool / esDamageTypeMultiplier);
        esPoolRemaining = m_min(esPoolRemaining, MoMEBPool - tempDamage * esDamageTypeMultiplier);
        energyShield = energyShield - tempDamage * esDamageTypeMultiplier;
        damageRemainder = damageRemainder - tempDamage;
        put(lost, 'energyShield', tempDamage >= 1 ? tempDamage * esDamageTypeMultiplier : undefined);
      }
      if (MoMEffect > 0 && mana > 0) {
        const MoMDamage = damageRemainder * MoMEffect;
        const tempDamage = m_min(MoMDamage, MoMPool);
        MoMPoolRemaining = m_min(MoMPoolRemaining, MoMPool - tempDamage);
        mana = mana - tempDamage;
        damageRemainder = damageRemainder - tempDamage;
        put(lost, 'mana', tempDamage >= 1 ? tempDamage : undefined);
      } else {
        MoMPoolRemaining = 0;
      }
      if (output.preventedLifeLossTotal > 0) {
        const halfLife = output.Life * 0.5;
        const lifeOverHalfLife = m_max(life - halfLife, 0);
        const preventPercent = output.preventedLifeLoss / 100;
        const poolAboveLow = lifeOverHalfLife / (1 - preventPercent);
        const preventBelowHalfPercent = lifeLossBelowHalfPrevented / 100;
        const damageThatLifeCanStillTake = poolAboveLow + m_max(m_min(life, halfLife), 0) / (1 - preventBelowHalfPercent) / (1 - output.preventedLifeLoss / 100);
        if (damageThatLifeCanStillTake < damageRemainder) {
          overkillDamage = overkillDamage + damageRemainder - damageThatLifeCanStillTake;
          damageRemainder = damageThatLifeCanStillTake;
        }
        if (output.preventedLifeLossBelowHalf !== 0) {
          const damageToSplit = m_min(damageRemainder, poolAboveLow);
          const lostLife = damageToSplit * (1 - preventPercent);
          const preventedLoss = damageToSplit * preventPercent;
          damageRemainder = damageRemainder - damageToSplit;
          LifeLossLostOverTime = LifeLossLostOverTime + preventedLoss;
          life = life - lostLife;
          lost.life = lostLife;
          lost.lifeLossPrevented = preventedLoss;
          if (life <= halfLife) {
            const unspecificallyLowLifePreventedDamage = damageRemainder * preventPercent;
            LifeLossLostOverTime = LifeLossLostOverTime + unspecificallyLowLifePreventedDamage;
            damageRemainder = damageRemainder - unspecificallyLowLifePreventedDamage;
            const specificallyLowLifePreventedDamage = damageRemainder * preventBelowHalfPercent;
            LifeBelowHalfLossLostOverTime = LifeBelowHalfLossLostOverTime + specificallyLowLifePreventedDamage;
            damageRemainder = damageRemainder - specificallyLowLifePreventedDamage;
            lost.lifeLossPrevented = lost.lifeLossPrevented + unspecificallyLowLifePreventedDamage + specificallyLowLifePreventedDamage;
          }
          put(lost, 'lifeLossPrevented', lost.lifeLossPrevented >= 1 ? lost.lifeLossPrevented : undefined);
        } else {
          const tempDamage = damageRemainder * output.preventedLifeLoss / 100;
          LifeLossLostOverTime = LifeLossLostOverTime + tempDamage;
          damageRemainder = damageRemainder - tempDamage;
          put(lost, 'lifeLossPrevented', tempDamage >= 1 ? tempDamage : undefined);
        }
      }
      if (life > 0) {
        const tempDamage = m_min(damageRemainder, life - 1);
        life = life - tempDamage;
        damageRemainder = damageRemainder - tempDamage;
        lost.life = (lost.life ?? 0) + (tempDamage > 0 ? tempDamage : 0);
        if (ward > 0 && wardApplies) {
          const tempDamage = m_min(damageRemainder, ward);
          ward = ward - tempDamage;
          damageRemainder = damageRemainder - tempDamage;
          put(lost, 'runicWard', tempDamage >= 1 ? tempDamage : undefined);
        }
        if (damageRemainder > 0) {
          const tempDamage = m_min(damageRemainder, life);
          life = life - tempDamage;
          damageRemainder = damageRemainder - tempDamage;
          lost.life = (lost.life ?? 0) + (tempDamage > 0 ? tempDamage : 0);
        }
      }
      overkillDamage = overkillDamage + damageRemainder;
      put(lost, 'overkill', damageRemainder >= 1 ? damageRemainder : undefined);
    }
  }
  const hitPoolRemaining = calcLifeHitPoolWithLossPrevention(life, output.Life, output.preventedLifeLoss, lifeLossBelowHalfPrevented) +
    (MoMPoolRemaining !== Infinity ? MoMPoolRemaining : 0) + (esPoolRemaining !== Infinity ? esPoolRemaining : 0) + (wardApplies ? ward : 0);

  return {
    AlliesTakenBeforeYou: alliesTakenBeforeYou,
    Aegis: aegis,
    Guard: guard,
    Ward: ward,
    EnergyShield: energyShield,
    Mana: mana,
    Life: life,
    damageTakenThatCanBeRecouped,
    LifeLossLostOverTime,
    LifeBelowHalfLossLostOverTime,
    OverkillDamage: overkillDamage,
    hitPoolRemaining: Math.floor(hitPoolRemaining),
    resourcesLostToTypeDamage,
  };
}

/**
 * Inserts breakdown of resources drained by a hit
 * @param breakdownTable table to insert items to
 * @param poolsRemaining remaining pools after running reducePoolsByDamage on damage to beak down
 * @param output must already contain things like guard, aegis, ally life...
 * @returns breakdownTable with drained resource list
 */
export function incomingDamageBreakdown(breakdownTable: string[], poolsRemaining: Record<string, any>, output: Output): string[] {
  if (output.FrostShieldLife !== undefined && output.FrostShieldLife > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + 'Frost Shield Life ^7(%d remaining)', output.FrostShieldLife - poolsRemaining.AlliesTakenBeforeYou['frostShield'].remaining, poolsRemaining.AlliesTakenBeforeYou['frostShield'].remaining));
  }
  if (output.TotalSpectreLife !== undefined && output.TotalSpectreLife > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + 'Total Spectre Life ^7(%d remaining)', output.TotalSpectreLife - poolsRemaining.AlliesTakenBeforeYou['spectres'].remaining, poolsRemaining.AlliesTakenBeforeYou['spectres'].remaining));
  }
  if (output.TotalTotemLife !== undefined && output.TotalTotemLife > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + 'Total Totem Life ^7(%d remaining)', output.TotalTotemLife - poolsRemaining.AlliesTakenBeforeYou['totems'].remaining, poolsRemaining.AlliesTakenBeforeYou['totems'].remaining));
  }
  if (output.TotalVaalRejuvenationTotemLife !== undefined && output.TotalVaalRejuvenationTotemLife > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + 'Total Vaal Rejuvenation Totem Life ^7(%d remaining)', output.TotalVaalRejuvenationTotemLife - poolsRemaining.AlliesTakenBeforeYou['vaalRejuvenationTotems'].remaining, poolsRemaining.AlliesTakenBeforeYou['vaalRejuvenationTotems'].remaining));
  }
  if (output.TotalRadianceSentinelLife !== undefined && output.TotalRadianceSentinelLife > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + 'Total Sentinel of Radiance Life ^7(%d remaining)', output.TotalRadianceSentinelLife - poolsRemaining.AlliesTakenBeforeYou['radianceSentinel'].remaining, poolsRemaining.AlliesTakenBeforeYou['radianceSentinel'].remaining));
  }
  if (output.TotalCompanionLife !== undefined && output.TotalCompanionLife > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + 'Total Companion Life ^7(%d remaining)', output.TotalCompanionLife - poolsRemaining.AlliesTakenBeforeYou['companion'].remaining, poolsRemaining.AlliesTakenBeforeYou['companion'].remaining));
  }
  if (output.AlliedEnergyShield !== undefined && output.AlliedEnergyShield > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + 'Total Allied Energy shield ^7(%d remaining)', output.AlliedEnergyShield - poolsRemaining.AlliesTakenBeforeYou['soulLink'].remaining, poolsRemaining.AlliesTakenBeforeYou['soulLink'].remaining));
  }
  for (const damageType of dmgTypeList) {
    if (poolsRemaining.resourcesLostToTypeDamage[damageType].aegis !== undefined) {
      breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + '%s Aegis charge ^7(%d remaining)', poolsRemaining.resourcesLostToTypeDamage[damageType].aegis, damageType, poolsRemaining.Aegis[damageType]));
    }
  }
  if (output.sharedElementalAegis !== undefined && output.sharedElementalAegis !== poolsRemaining.Aegis.sharedElemental) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + 'Elemental Aegis charge ^7(%d remaining)', output.sharedElementalAegis - poolsRemaining.Aegis.sharedElemental, poolsRemaining.Aegis.sharedElemental));
  }
  if (output.sharedAegis !== undefined && output.sharedAegis > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.GEM + 'Shared Aegis charge ^7(%d remaining)', output.sharedAegis - poolsRemaining.Aegis.shared, poolsRemaining.Aegis.shared));
  }
  let eternalLifePrevented = 0;
  for (const damageType of dmgTypeList) {
    eternalLifePrevented = eternalLifePrevented + (poolsRemaining.resourcesLostToTypeDamage[damageType].eternalLifePrevented ?? 0);
    if (poolsRemaining.resourcesLostToTypeDamage[damageType].guard !== undefined) {
      breakdownTable.push(s_format('\n\t%d ' + colorCodes.SCOURGE + '%s Guard charge ^7(%d remaining)', poolsRemaining.resourcesLostToTypeDamage[damageType].guard, damageType, poolsRemaining.Guard[damageType]));
    }
  }
  if (output.sharedGuardAbsorb !== undefined && output.sharedGuardAbsorb > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.SCOURGE + 'Shared Guard charge ^7(%d remaining)', output.sharedGuardAbsorb - poolsRemaining.Guard.shared, poolsRemaining.Guard.shared));
  }
  if (output.EnergyShieldRecoveryCap !== poolsRemaining.EnergyShield && output.EnergyShieldRecoveryCap !== undefined && output.EnergyShieldRecoveryCap > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.ES + 'Energy Shield ^7(%d remaining)', output.EnergyShieldRecoveryCap - poolsRemaining.EnergyShield, poolsRemaining.EnergyShield));
  }
  if (eternalLifePrevented > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.POSITIVE + 'Life change prevented by Eternal Life', eternalLifePrevented));
  }
  if (output.ManaUnreserved !== poolsRemaining.Mana && output.ManaUnreserved !== undefined && output.ManaUnreserved > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.MANA + 'Mana ^7(%d remaining)', output.ManaUnreserved - poolsRemaining.Mana, poolsRemaining.Mana));
  }
  if (poolsRemaining.LifeLossLostOverTime + poolsRemaining.LifeBelowHalfLossLostOverTime > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.LIFE + 'Life ^7Loss Prevented', poolsRemaining.LifeLossLostOverTime + poolsRemaining.LifeBelowHalfLossLostOverTime));
  }
  breakdownTable.push(s_format('\t%d ' + colorCodes.LIFE + 'Life ^7(%d remaining)', output.LifeRecoverable - poolsRemaining.Life, poolsRemaining.Life));
  if (output.Ward !== undefined && output.Ward > 0) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.WARD + 'Runic Ward ^7(%d remaining)', output.Ward - poolsRemaining.Ward, poolsRemaining.Ward));
  }
  if (poolsRemaining.OverkillDamage >= 1) {
    breakdownTable.push(s_format('\t%d ' + colorCodes.NEGATIVE + 'Overkill damage', poolsRemaining.OverkillDamage));
  }

  return breakdownTable;
}

export function calcRecoup(output: Output, breakdown: Breakdown, modDB: ModStore, recoup: number, recoupType: string, damageType: string): void {
  output[damageType + recoupType + 'Recoup'] = recoup * output[recoupType + 'RecoveryRateMod'];
  output['anyRecoup'] = output['anyRecoup'] + output[damageType + recoupType + 'Recoup'];
  if (breakdown) {
    if (output[recoupType + 'RecoveryRateMod'] !== 1) {
      breakdown[damageType + recoupType + 'Recoup'] = [
        s_format('%d%% ^8(base)', recoup),
        s_format('* %.2f ^8(recovery rate modifier)', output[recoupType + 'RecoveryRateMod']),
        s_format('= %.1f%% over %d seconds', output[damageType + recoupType + 'Recoup'], modDB.Flag(undefined, '4Second' + recoupType + 'Recoup') || modDB.Flag(undefined, '4SecondRecoup') ? 4 : 8),
      ];
    } else {
      breakdown[damageType + recoupType + 'Recoup'] = [s_format('%d%% over %d seconds', output[damageType + recoupType + 'Recoup'], modDB.Flag(undefined, '4Second' + recoupType + 'Recoup') || modDB.Flag(undefined, '4SecondRecoup') ? 4 : 8)];
    }
  }
}

// function that iteratively reduces pools until life hits 0 to determine the number of hits it would take with given damage to die
export function numberOfHitsToDie(output: Output, actor: Actor, DamageIn: Record<string, any>): number {
  let numHits = 0;
  DamageIn['cycles'] = DamageIn['cycles'] ?? 1;
  DamageIn['iterations'] = DamageIn['iterations'] ?? 0;

  // Check damage in isn't 0
  for (const damageType of dmgTypeList) {
    numHits = numHits + DamageIn[damageType];
  }
  if (numHits === 0) {
    return Infinity;
  } else {
    numHits = 0;
  }

  let ward: number = output.Ward ?? 0;
  // Don't apply Runic Ward when batching hits, as it only protects the first hit.
  if (DamageIn['cycles'] > 1) {
    ward = 0;
  }
  const aegis: Record<string, number> = {};
  aegis['shared'] = output['sharedAegis'] ?? 0;
  aegis['sharedElemental'] = output['sharedElementalAegis'] ?? 0;
  const guard: Record<string, number> = {};
  guard['shared'] = output.sharedGuardAbsorb ?? 0;
  for (const damageType of dmgTypeList) {
    aegis[damageType] = output[damageType + 'Aegis'] ?? 0;
    guard[damageType] = output[damageType + 'GuardAbsorb'] ?? 0;
  }
  const alliesTakenBeforeYou = alliesFromOutput(output);

  let poolTable: Record<string, any> = {
    AlliesTakenBeforeYou: alliesTakenBeforeYou,
    Aegis: aegis,
    Guard: guard,
    Ward: ward,
    EnergyShield: output.EnergyShieldRecoveryCap,
    Mana: output.ManaUnreserved ?? 0,
    Life: output.LifeRecoverable ?? 0,
    LifeLossLostOverTime: output.LifeLossLostOverTime ?? 0,
    LifeBelowHalfLossLostOverTime: output.LifeBelowHalfLossLostOverTime ?? 0,
    damageTakenThatCanBeRecouped: {},
  };

  if (DamageIn['cycles'] === 1) {
    DamageIn['TrackRecoupable'] = DamageIn['TrackRecoupable'] ?? false;
    DamageIn['TrackLifeLossOverTime'] = DamageIn['TrackLifeLossOverTime'] ?? false;
  } else {
    DamageIn['TrackRecoupable'] = false;
    DamageIn['TrackLifeLossOverTime'] = false;
  }
  let VaalArcticArmourHitsLeft = output.VaalArcticArmourLife;
  if (DamageIn['cycles'] > 1) {
    VaalArcticArmourHitsLeft = 0;
  }

  let iterationMultiplier = 1;
  let damageTotal = 0;
  const maxDamage = data.misc.ehpCalcMaxDamage;
  const maxIterations = data.misc.ehpCalcMaxIterationsToCalc;
  while (poolTable.Life > 0 && DamageIn['iterations'] < maxIterations) {
    DamageIn['iterations'] = DamageIn['iterations'] + 1;
    let Damage: Record<string, any> = {};
    damageTotal = 0;
    const VaalArcticArmourMultiplier = VaalArcticArmourHitsLeft > 0 ? (1 - output['VaalArcticArmourMitigation'] * m_min(VaalArcticArmourHitsLeft / iterationMultiplier, 1)) : 1;
    VaalArcticArmourHitsLeft = VaalArcticArmourHitsLeft - iterationMultiplier;
    for (const damageType of dmgTypeList) {
      const damage = DamageIn[damageType] ?? 0;
      put(Damage, damageType, damage > 0 ? damage * iterationMultiplier * VaalArcticArmourMultiplier : undefined);
      damageTotal = damageTotal + damage;
    }
    if (DamageIn.GainWhenHit && (iterationMultiplier > 1 || DamageIn['cycles'] > 1)) {
      const gainMult = iterationMultiplier * DamageIn['cycles'];
      poolTable.Life = m_min(poolTable.Life + DamageIn.LifeWhenHit * (gainMult - 1), gainMult * (output.LifeRecoverable ?? 0));
      poolTable.Mana = m_min(poolTable.Mana + DamageIn.ManaWhenHit * (gainMult - 1), gainMult * (output.ManaUnreserved ?? 0));
      poolTable.EnergyShield = m_min(poolTable.EnergyShield + DamageIn.EnergyShieldWhenHit * (gainMult - 1), gainMult * output.EnergyShieldRecoveryCap);
      poolTable.Ward = m_min(poolTable.Ward + DamageIn.WardWhenHit * (gainMult - 1), gainMult * (output.Ward ?? 0));
    }
    poolTable = reducePoolsByDamage(poolTable, Damage, actor);

    // If still living and the amount of damage exceeds maximum threshold we survived infinite number of hits.
    if (poolTable.Life > 0 && damageTotal >= maxDamage) {
      return Infinity;
    }
    if (DamageIn.GainWhenHit && poolTable.Life > 0) {
      poolTable.Life = m_min(poolTable.Life + DamageIn.LifeWhenHit, output.LifeRecoverable ?? 0);
      poolTable.Mana = m_min(poolTable.Mana + DamageIn.ManaWhenHit, output.ManaUnreserved ?? 0);
      poolTable.EnergyShield = m_min(poolTable.EnergyShield + DamageIn.EnergyShieldWhenHit, output.EnergyShieldRecoveryCap);
      poolTable.Ward = m_min(poolTable.Ward + (DamageIn.WardWhenHit ?? 0), output.Ward ?? 0);
    }
    iterationMultiplier = 1;
    // to speed it up, run recursively but accelerated
    // MoM/life-loss-prevention mechanics can collapse too many hits into one
    // resulting in eHP jumps so we slow the acceleration.
    const speedUp = DamageIn['LimitEHPSpeedup'] ? 4 : data.misc.ehpCalcSpeedUp;
    DamageIn['cyclesRan'] = DamageIn['cyclesRan'] ?? false;
    if (!DamageIn['cyclesRan'] && poolTable.Life > 0 && DamageIn['iterations'] < maxIterations) {
      Damage = {};
      for (const damageType of dmgTypeList) {
        Damage[damageType] = DamageIn[damageType] * speedUp;
      }
      Damage['LimitEHPSpeedup'] = DamageIn['LimitEHPSpeedup'];
      if (DamageIn.GainWhenHit) {
        Damage.GainWhenHit = true;
        Damage.LifeWhenHit = DamageIn.LifeWhenHit;
        Damage.ManaWhenHit = DamageIn.ManaWhenHit;
        Damage.EnergyShieldWhenHit = DamageIn.EnergyShieldWhenHit;
        Damage.WardWhenHit = DamageIn.WardWhenHit;
      }
      Damage['cycles'] = DamageIn['cycles'] * speedUp;
      Damage['iterations'] = DamageIn['iterations'];
      iterationMultiplier = m_max((numberOfHitsToDie(output, actor, Damage) - 1) * speedUp - 1, 1);
      if (iterationMultiplier === Infinity) { // avoid unnecessary calculations if we know we survive infinite hits.
        return Infinity;
      }
      DamageIn['iterations'] = Damage['iterations'];
      DamageIn['cyclesRan'] = true;
    }
    numHits = numHits + iterationMultiplier;
  }
  if (DamageIn.TrackRecoupable) {
    for (const [damageType, recoupable] of Object.entries<number>(poolTable.damageTakenThatCanBeRecouped)) {
      output[damageType + 'RecoupableDamageTaken'] = output[damageType + 'RecoupableDamageTaken'] + recoupable;
    }
  }
  if (DamageIn['TrackLifeLossOverTime']) {
    output.LifeLossLostOverTime = output.LifeLossLostOverTime + poolTable.LifeLossLostOverTime;
    output.LifeBelowHalfLossLostOverTime = output.LifeBelowHalfLossLostOverTime + poolTable.LifeBelowHalfLossLostOverTime;
  }

  if (poolTable.Life === 0 && DamageIn['cycles'] === 1) { // Don't count overkill damage and only on final pass as to not break speedup.
    numHits = numHits - poolTable.OverkillDamage / damageTotal;
  }
  // Recalculate total hit damage
  damageTotal = 0;
  for (const damageType of dmgTypeList) {
    damageTotal = damageTotal + DamageIn[damageType] * numHits;
  }
  if (poolTable.Life >= 0 && damageTotal >= maxDamage) { // If still living and the amount of damage exceeds maximum threshold we survived infinite number of hits.
    return Infinity;
  }
  if (Number.isNaN(numHits)) {
    return 0;
  }
  return m_max(numHits, 0);
}
