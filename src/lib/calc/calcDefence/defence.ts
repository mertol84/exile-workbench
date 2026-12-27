// Carries over Modules/CalcDefence.lua, lines 819-2101 (calcs.defence), from Path of Building for PoE2 at commit cce19dded62c.
// Path of Building is Copyright (c) 2016 David Gowor and used under the MIT License: the above copyright notice and the
// permission notice in its LICENSE.md apply to this translation too.
import type { Actor, Breakdown, Env, Output } from '../types.ts';
import type { ModStore } from '../modStore.ts';
import { round } from '../modStore.ts';
import { ModFlag } from '../flags.ts';
import { calcLib } from '../calcTools.ts';
import { wipeTable } from '../common.ts';
import { data } from '../data.ts';
import { actionSpeedMod } from '../calcPerform/actor.ts';
import {
  calcRecoup, deflectChance, dmgTypeList, doActorLifeManaSpirit, doActorLifeManaSpiritReservation, doActorNightguard,
  isElemental, monsterHitChance, resistTypeList, tempTable1,
} from './basics.ts';

const m_floor = Math.floor;
const m_modf = Math.trunc;

/** A number as Lua writes it when it is joined to a string (%.14g). */
const str = (x: number) => (Number.isNaN(x) ? 'nan' : x === Infinity ? 'inf' : x === -Infinity ? '-inf' : String(Number(x.toPrecision(14))));
import { s_format, m_min, m_max } from '../format.ts';
/** A Lua table with both a list and named fields, such as the chains breakdown.multiChain reads: a list that carries the fields. */
const withFields = (list: any[], fields: Record<string, any>): any => Object.assign(list, fields);

// Performs all ingame and related defensive calculations
export function defence(env: Env, actor: Actor) {
  const modDB: ModStore = actor.modDB;
  const enemyDB: ModStore = actor.enemy!.modDB;
  const output: Output = actor.output;
  const breakdown: Breakdown = actor.breakdown;
  const itemList: Record<string, any> = actor.itemList!;

  const condList = modDB.conditions;

  // Action Speed
  output.ActionSpeedMod = actionSpeedMod(actor);

  // Armour defence types for conditionals
  for (const slot of ['Helmet', 'Gloves', 'Boots', 'Body Armour', 'Weapon 2', 'Weapon 3']) {
    const item = itemList[slot];
    const armourData = item && item.armourData;
    if (armourData) {
      let wardBase: number = item.GetArmourDataValue('Ward', actor.level);
      if (wardBase > 0) {
        output['WardOnAllArmourItems'] = (output['WardOnAllArmourItems'] ?? 0) + wardBase;
        if (slot === 'Body Armour' && modDB.Flag(undefined, 'DoubleBodyArmourDefence')) {
          wardBase = wardBase * 2;
        }
        output['WardOn' + slot] = wardBase;
      }

      let energyShieldBase: number = item.GetArmourDataValue('EnergyShield', actor.level);
      if (energyShieldBase > 0) {
        output['EnergyShieldOnAllArmourItems'] = (output['EnergyShieldOnAllArmourItems'] ?? 0) + energyShieldBase;
        if (slot === 'Body Armour' && modDB.Flag(undefined, 'DoubleBodyArmourDefence')) {
          energyShieldBase = energyShieldBase * 2;
        }
        output['EnergyShieldOn' + slot] = energyShieldBase;
      }

      let armourBase: number = item.GetArmourDataValue('Armour', actor.level);
      if (armourBase > 0) {
        output['ArmourOnAllArmourItems'] = (output['ArmourOnAllArmourItems'] ?? 0) + armourBase;
        if (slot === 'Body Armour') {
          if (modDB.Flag(undefined, 'DoubleBodyArmourDefence')) {
            armourBase = armourBase * 2;
          }
          if (modDB.Flag(undefined, 'Unbreakable')) {
            armourBase = armourBase * 2;
          }
        }
        output['ArmourOn' + slot] = armourBase;
      }

      let evasionBase: number = item.GetArmourDataValue('Evasion', actor.level);
      if (evasionBase > 0) {
        output['EvasionOnAllArmourItems'] = (output['EvasionOnAllArmourItems'] ?? 0) + evasionBase;
        if (slot === 'Body Armour') {
          if (modDB.Flag(undefined, 'DoubleBodyArmourDefence')) {
            evasionBase = evasionBase * 2;
          }
          if (modDB.Flag(undefined, 'Unbreakable') && modDB.Flag(undefined, 'IronReflexes')) {
            evasionBase = evasionBase * 2;
          }
        }
        output['EvasionOn' + slot] = evasionBase;
      }
      output['LowestOfArmourAndEvasionOn' + slot] = m_min(armourBase, evasionBase);
    }
  }

  // Resistances
  output['PhysicalResist'] = 0;

  // Process Resistance conversion mods
  for (const resFrom of resistTypeList) {
    let maxRes: number | undefined;
    for (const resTo of resistTypeList) {
      const conversionRate = modDB.Sum('BASE', undefined, resFrom + 'MaxResConvertTo' + resTo) / 100;
      if (conversionRate !== 0) {
        if (maxRes === undefined) {
          maxRes = 0;
          for (const mod of modDB.Tabulate('BASE', undefined, resFrom + 'ResistMax')) {
            if (mod.mod.source !== 'Base') {
              maxRes = maxRes + mod.value;
            }
          }
        }
        if (maxRes !== 0) {
          modDB.NewMod(resTo + 'ResistMax', 'BASE', maxRes! * conversionRate, resFrom + ' To ' + resTo + ' Max Resistance Conversion');
        }
      }
    }
  }

  for (const resFrom of resistTypeList) {
    let res: number | undefined;
    for (const resTo of resistTypeList) {
      const conversionRate = modDB.Sum('BASE', undefined, resFrom + 'ResConvertTo' + resTo) / 100;
      if (conversionRate !== 0) {
        if (res === undefined) {
          res = 0;
          for (const mod of modDB.Tabulate('BASE', undefined, resFrom + 'Resist')) {
            if (mod.mod.source !== 'Base') {
              res = res + mod.value;
            }
          }
        }
        if (res !== 0) {
          modDB.NewMod(resTo + 'Resist', 'BASE', res! * conversionRate, resFrom + ' To ' + resTo + ' Resistance Conversion');
        }
        for (const mod of modDB.Tabulate('INC', undefined, resFrom + 'Resist')) {
          modDB.NewMod(resTo + 'Resist', 'INC', mod.value * conversionRate, mod.mod.source!);
        }
        for (const mod of modDB.Tabulate('MORE', undefined, resFrom + 'Resist')) {
          modDB.NewMod(resTo + 'Resist', 'MORE', mod.value * conversionRate, mod.mod.source!);
        }
      }
    }
  }

  // Highest Maximum Elemental Resistance for Melding of the Flesh
  if (modDB.Flag(undefined, 'ElementalResistMaxIsHighestResistMax')) {
    let highestResistMax = 0;
    let highestResistMaxType = '';
    for (const elem of resistTypeList) {
      const resistMax: number = modDB.Override(undefined, elem + 'ResistMax') ?? m_min(data.misc.MaxResistCap, modDB.Sum('BASE', undefined, elem + 'ResistMax', ...(isElemental[elem] ? ['ElementalResistMax'] : [])));
      if (resistMax > highestResistMax && isElemental[elem]) {
        highestResistMax = resistMax;
        highestResistMaxType = elem;
      }
    }
    for (const elem of resistTypeList) {
      if (isElemental[elem]) {
        modDB.NewMod(elem + 'ResistMax', 'OVERRIDE', highestResistMax, highestResistMaxType + ' Melding of the Flesh');
      }
    }
  }

  for (const elem of resistTypeList) {
    let min: number, max: number, total: number | undefined, dotTotal: number | undefined, totemTotal: number | undefined, totemMax: number;
    min = data.misc.ResistFloor;
    total = modDB.Override(undefined, elem + 'Resist');
    totemMax = modDB.Override(undefined, 'Totem' + elem + 'ResistMax') ?? m_min(data.misc.MaxResistCap, modDB.Sum('BASE', undefined, 'Totem' + elem + 'ResistMax', ...(isElemental[elem] ? ['TotemElementalResistMax'] : [])));
    totemTotal = modDB.Override(undefined, 'Totem' + elem + 'Resist');
    if (total === undefined) {
      const base = modDB.Sum('BASE', undefined, elem + 'Resist', ...(isElemental[elem] ? ['ElementalResist'] : []));
      const inc = m_max(calcLib.mod(modDB, undefined, elem + 'Resist', ...(isElemental[elem] ? ['ElementalResist'] : [])), 0);
      total = base * inc;
      const dotBase = modDB.Sum('BASE', { flags: ModFlag.Dot, keywordFlags: 0n }, elem + 'Resist', ...(isElemental[elem] ? ['ElementalResist'] : []));
      dotTotal = dotBase * inc;
    }
    if (totemTotal === undefined) {
      const base = modDB.Sum('BASE', undefined, 'Totem' + elem + 'Resist', ...(isElemental[elem] ? ['TotemElementalResist'] : []));
      totemTotal = base * m_max(calcLib.mod(modDB, undefined, 'Totem' + elem + 'Resist', ...(isElemental[elem] ? ['TotemElementalResist'] : [])), 0);
    }

    // Fractional resistances are truncated
    total = m_modf(total!);
    // Unnatural Resilience needs FireResistTotal before we calc FireResistMax
    output[elem + 'ResistTotal'] = total;
    if (modDB.Flag(undefined, 'MaxBlockChanceModsApplyMaxResist')) {
      const blockMaxBonus = modDB.Override(undefined, 'BlockChanceMax') !== undefined ? 0 : modDB.Sum('BASE', undefined, 'BlockChanceMax');
      max = modDB.Override(undefined, elem + 'ResistMax') ?? m_min(data.misc.MaxResistCap, modDB.Sum('BASE', undefined, elem + 'ResistMax', ...(isElemental[elem] ? ['ElementalResistMax'] : [])) + blockMaxBonus);
    } else {
      max = modDB.Override(undefined, elem + 'ResistMax') ?? m_min(data.misc.MaxResistCap, modDB.Sum('BASE', undefined, elem + 'ResistMax', ...(isElemental[elem] ? ['ElementalResistMax'] : [])));
    }

    dotTotal = dotTotal !== undefined ? m_modf(dotTotal) : total;
    totemTotal = m_modf(totemTotal!);
    min = m_modf(min);
    max = m_modf(max);
    totemMax = m_modf(totemMax);

    const final = m_max(m_min(total, max), min);
    const dotFinal = m_max(m_min(dotTotal, max), min);
    const totemFinal = m_max(m_min(totemTotal, totemMax), min);

    output[elem + 'Resist'] = final;
    output[elem + 'ResistOverCap'] = m_max(0, total - max);
    output[elem + 'ResistOver75'] = m_max(0, final - 75);
    output['Missing' + elem + 'Resist'] = m_max(0, max - final);
    output[elem + 'ResistOverTime'] = dotFinal;
    output['Totem' + elem + 'Resist'] = totemFinal;
    output['Totem' + elem + 'ResistTotal'] = totemTotal;
    output['Totem' + elem + 'ResistOverCap'] = m_max(0, totemTotal - totemMax);
    output['MissingTotem' + elem + 'Resist'] = m_max(0, totemMax - totemFinal);
    if (breakdown) {
      breakdown[elem + 'Resist'] = [
        'Min: ' + str(min) + '%',
        'Max: ' + str(max) + '%',
        'Total: ' + str(total) + '%',
      ];
      breakdown['Totem' + elem + 'Resist'] = [
        'Min: ' + str(min) + '%',
        'Max: ' + str(totemMax) + '%',
        'Total: ' + str(totemTotal) + '%',
      ];
    }
  }

  if (breakdown) {
    // These also hold lines at [1], [2] ... in Lua (doActorLifeManaSpirit adds them), so they are lists that carry `slots`.
    breakdown.Ward = withFields([], { slots: [] });
    breakdown.EnergyShield = withFields([], { slots: [] });
    breakdown.Armour = withFields([], { slots: [] });
    breakdown.Evasion = withFields([], { slots: [] });
    breakdown.Life = withFields([], { slots: [] });
    breakdown.Mana = withFields([], { slots: [] });
    breakdown.Spirit = withFields([], { slots: [] });
  }
  if (actor === env.minion || actor === env.player) {
    doActorLifeManaSpirit(actor, true);
    doActorLifeManaSpiritReservation(actor);
  }

  // Block
  if (modDB.Flag(undefined, 'MaxBlockChanceModsApplyMaxResist')) {
    output.BlockChanceMax = modDB.Override(undefined, 'BlockChanceMax') ?? modDB.Sum('BASE', undefined, 'BaseBlockChanceMax');
  } else {
    output.BlockChanceMax = m_min(modDB.Override(undefined, 'BlockChanceMax') ?? (modDB.Sum('BASE', undefined, 'BaseBlockChanceMax') + modDB.Sum('BASE', undefined, 'BlockChanceMax')), data.misc.BlockChanceCap);
  }
  if (modDB.Flag(undefined, 'MaximumBlockAttackChanceIsEqualToParent')) {
    output.BlockChanceMax = actor.parent!.output.BlockChanceMax;
  } else if (modDB.Flag(undefined, 'MaximumBlockAttackChanceIsEqualToPartyMember')) {
    output.BlockChanceMax = actor.partyMembers.output.BlockChanceMax;
  }
  output.BlockChanceOverCap = 0;
  output.SpellBlockChanceOverCap = 0;
  let baseBlockChance = 0;
  if (itemList['Weapon 2'] && itemList['Weapon 2'].armourData) {
    baseBlockChance = baseBlockChance + (itemList['Weapon 2'].armourData.BlockChance ?? 0);
  }
  if (itemList['Weapon 3'] && itemList['Weapon 3'].armourData) {
    baseBlockChance = baseBlockChance + (itemList['Weapon 3'].armourData.BlockChance ?? 0);
  }
  output.ShieldBlockChance = baseBlockChance;
  baseBlockChance = modDB.Override(undefined, 'ReplaceShieldBlock') ?? baseBlockChance;
  if (modDB.Flag(undefined, 'BlockAttackChanceIsEqualToParent')) {
    output.BlockChance = m_min(actor.parent!.output.BlockChance, output.BlockChanceMax);
  } else if (modDB.Flag(undefined, 'BlockAttackChanceIsEqualToPartyMember')) {
    output.BlockChance = m_min(actor.partyMembers.output.BlockChance, output.BlockChanceMax);
  } else if (modDB.Flag(undefined, 'MaxBlockIfNotBlockedRecently')) {
    output.BlockChance = output.BlockChanceMax;
  } else {
    const inc = modDB.Sum('INC', undefined, 'BlockChance');
    const more = modDB.More(undefined, 'BlockChance');
    const totalBlockChance = round((baseBlockChance + modDB.Sum('BASE', undefined, 'BlockChance')) * (1 + inc / 100) * more);
    output.BlockChance = m_min(totalBlockChance, output.BlockChanceMax);
    output.BlockChanceOverCap = m_max(0, totalBlockChance - output.BlockChanceMax);
  }
  output.ProjectileBlockChance = m_min(output.BlockChance + modDB.Sum('BASE', undefined, 'ProjectileBlockChance') * calcLib.mod(modDB, undefined, 'BlockChance'), output.BlockChanceMax);
  if (modDB.Flag(undefined, 'SpellBlockChanceMaxIsBlockChanceMax')) {
    output.SpellBlockChanceMax = output.BlockChanceMax;
  } else {
    output.SpellBlockChanceMax = m_min(modDB.Override(undefined, 'BlockChanceMax') ?? (modDB.Sum('BASE', undefined, 'BaseSpellBlockChanceMax') + modDB.Sum('BASE', undefined, 'SpellBlockChanceMax') + modDB.Sum('BASE', undefined, 'BlockChanceMax')), data.misc.BlockChanceCap);
  }
  if (modDB.Flag(undefined, 'MaxSpellBlockIfNotBlockedRecently')) {
    output.SpellBlockChance = output.SpellBlockChanceMax;
    output.SpellProjectileBlockChance = output.SpellBlockChanceMax;
  } else if (modDB.Flag(undefined, 'SpellBlockChanceIsBlockChance')) {
    output.SpellBlockChance = output.BlockChance;
    output.SpellProjectileBlockChance = output.ProjectileBlockChance;
    output.SpellBlockChanceOverCap = output.BlockChanceOverCap;
  } else {
    const inc = modDB.Sum('INC', undefined, 'BlockChance');
    const more = modDB.More(undefined, 'BlockChance');
    const totalSpellBlockChance = round(output.BlockChance + modDB.Sum('BASE', undefined, 'SpellBlockChance') * (1 + inc / 100) * more);
    output.SpellBlockChance = m_min(totalSpellBlockChance, output.SpellBlockChanceMax);
    output.SpellBlockChanceOverCap = m_max(0, totalSpellBlockChance - output.SpellBlockChanceMax);
    const spellProjectileBlockChance = m_min(output.SpellBlockChance + modDB.Sum('BASE', undefined, 'ProjectileSpellBlockChance') * calcLib.mod(modDB, undefined, 'SpellBlockChance'), output.SpellBlockChanceMax);
    output.SpellProjectileBlockChance = m_max(spellProjectileBlockChance, output.ProjectileBlockChance, 0);
  }
  if (breakdown) {
    breakdown.BlockChance = [
      'Base: ' + str(baseBlockChance) + '%',
      'Max: ' + str(output.BlockChanceMax) + '%',
      'Total: ' + str(output.BlockChance + output.BlockChanceOverCap) + '%',
    ];
    breakdown.SpellBlockChance = [
      'Max: ' + str(output.SpellBlockChanceMax) + '%',
      'Total: ' + str(output.SpellBlockChance + output.SpellBlockChanceOverCap) + '%',
    ];
  }
  if (modDB.Flag(undefined, 'CannotBlockAttacks') || enemyDB.Flag(undefined, 'CannotBeBlocked')) {
    output.BlockChance = 0;
    output.ProjectileBlockChance = 0;
  }
  if (modDB.Flag(undefined, 'CannotBlockSpells') || enemyDB.Flag(undefined, 'CannotBeBlocked')) {
    output.SpellBlockChance = 0;
    output.SpellProjectileBlockChance = 0;
  }
  {
    for (const blockType of ['BlockChance', 'ProjectileBlockChance', 'SpellBlockChance', 'SpellProjectileBlockChance']) {
      output['Effective' + blockType] = env.mode_effective ? m_max(output[blockType] - enemyDB.Sum('BASE', undefined, 'reduceEnemyBlock'), 0) : output[blockType];
      let luck = 1;
      if (env.mode_effective) {
        luck = luck * (modDB.Flag(undefined, blockType + 'IsLucky') ? 2 : 1) / (modDB.Flag(undefined, blockType + 'IsUnlucky') ? 2 : 1);
      }
      // unlucky config to lower the value of block, dodge, evade etc for ehp
      luck = luck / (env.configInput.EHPUnluckyWorstOf ?? 1);
      while (luck !== 1) {
        if (luck > 1) {
          luck = luck / 2;
          output['Effective' + blockType] = (1 - (1 - output['Effective' + blockType] / 100) ** 2) * 100;
        } else {
          luck = luck * 2;
          output['Effective' + blockType] = output['Effective' + blockType] / 100 * output['Effective' + blockType];
        }
      }
    }
  }
  output.EffectiveAverageBlockChance = (output.EffectiveBlockChance + output.EffectiveProjectileBlockChance + output.EffectiveSpellBlockChance + output.EffectiveSpellProjectileBlockChance) / 4;
  output.BlockEffect = 100 - modDB.Sum('BASE', undefined, 'BlockEffect');
  if (output.BlockEffect !== 0) {
    output.ShowBlockEffect = true;
    output.DamageTakenOnBlock = 100 - output.BlockEffect;
  }

  if (modDB.Flag(undefined, 'ArmourAppliesToEnergyShieldRecharge')) {
    // Armour to ES Recharge conversion from Armour and Energy Shield Mastery
    const multiplier = (modDB.Max(undefined, 'ImprovedArmourAppliesToEnergyShieldRecharge') ?? 100) / 100;
    for (const value of modDB.Tabulate('INC', undefined, 'Armour', 'ArmourAndEvasion', 'Defences')) {
      const mod = value.mod;
      const modifiers = calcLib.getConvertedModTags(mod, multiplier);
      modDB.NewMod('EnergyShieldRecharge', 'INC', m_floor(mod.value * multiplier), mod.source!, mod.flags, mod.keywordFlags, ...modifiers);
    }
  }
  if (modDB.Flag(undefined, 'MovementSpeedAppliesToEnergyShieldRecharge')) {
    // Jiquani's Thesis boots conversion
    for (const value of modDB.Tabulate('INC', {}, 'MovementSpeed')) {
      const mod = value.mod;
      modDB.NewMod('EnergyShieldRecharge', 'INC', mod.value, mod.source!, mod.flags, mod.keywordFlags, ...mod.tags);
    }
  }
  if (modDB.Flag(undefined, 'ManaRegenAppliesToEnergyShieldRecharge')) {
    // Mana Regen conversion from Waveshaper
    for (const value of modDB.Tabulate('INC', {}, 'ManaRegen')) {
      const mod = value.mod;
      modDB.NewMod('EnergyShieldRecharge', 'INC', mod.value, mod.source!, mod.flags, mod.keywordFlags, ...mod.tags);
    }
  }
  if (modDB.Flag(undefined, 'LifeRegenAppliesToManaRegen')) {
    // Life Regen conversion from Kurgal's Gaze
    for (const value of modDB.Tabulate('INC', {}, 'LifeRegen')) {
      const mod = value.mod;
      modDB.NewMod('ManaRegen', 'INC', mod.value, mod.source!, mod.flags, mod.keywordFlags, ...mod.tags);
    }
  }
  if (modDB.Flag(undefined, 'EnergyShieldIncreasedByOvercappedColdRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'EnergyShieldIncreasedByOvercappedColdRes')) {
      const mod = value.mod;
      modDB.NewMod('EnergyShield', 'INC', output.ColdResistOverCap, mod.source!);
      break;
    }
  }
  if (modDB.Flag(undefined, 'EnergyShieldIncreasedByUncappedColdRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'EnergyShieldIncreasedByUncappedColdRes')) {
      const mod = value.mod;
      modDB.NewMod('EnergyShield', 'INC', output.ColdResistTotal, mod.source!);
      break;
    }
  }
  if (modDB.Flag(undefined, 'ArmourIncreasedByUncappedFireRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'ArmourIncreasedByUncappedFireRes')) {
      const mod = value.mod;
      modDB.NewMod('Armour', 'INC', output.FireResistTotal, mod.source!);
      break;
    }
  }
  if (modDB.Flag(undefined, 'ArmourIncreasedByOvercappedFireRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'ArmourIncreasedByOvercappedFireRes')) {
      const mod = value.mod;
      modDB.NewMod('Armour', 'INC', output.FireResistOverCap, mod.source!);
      break;
    }
  }
  if (modDB.Flag(undefined, 'EvasionRatingIncreasedByUncappedColdRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'EvasionRatingIncreasedByUncappedColdRes')) {
      const mod = value.mod;
      modDB.NewMod('Evasion', 'INC', output.ColdResistTotal, mod.source!);
      break;
    }
  }
  if (modDB.Flag(undefined, 'EvasionRatingIncreasedByUncappedLightningRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'EvasionRatingIncreasedByUncappedLightningRes')) {
      const mod = value.mod;
      modDB.NewMod('Evasion', 'INC', output.LightningResistTotal, mod.source!);
      break;
    }
  }
  if (modDB.Flag(undefined, 'EvasionRatingIncreasedByOvercappedColdRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'EvasionRatingIncreasedByOvercappedColdRes')) {
      const mod = value.mod;
      modDB.NewMod('Evasion', 'INC', output.ColdResistOverCap, mod.source!);
      break;
    }
  }
  if (modDB.Flag(undefined, 'EvasionRatingIncreasedByOvercappedLightningRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'EvasionRatingIncreasedByOvercappedLightningRes')) {
      const mod = value.mod;
      modDB.NewMod('Evasion', 'INC', output.LightningResistOverCap, mod.source!);
      break;
    }
  }
  if (modDB.Flag(undefined, 'AilmentThresholdIncreasedByUncappedChaosRes')) {
    for (const value of modDB.Tabulate('FLAG', undefined, 'AilmentThresholdIncreasedByUncappedChaosRes')) {
      const mod = value.mod;
      modDB.NewMod('AilmentThreshold', 'INC', output.ChaosResistTotal, mod.source!);
      break;
    }
  }
  // Primary defences: Energy shield, evasion and armour
  {
    // Pre-calculate Life/Mana/Spirit for mods such as Beidat's hand
    doActorLifeManaSpirit(actor, true);
    const energyShield = 0;
    const armour = 0;
    const evasion = 0;
    let energyShieldBase: number, armourBase: number, evasionBase: number, wardBase: number;
    let gearWard = 0;
    let gearEnergyShield = 0;
    let gearArmour = 0;
    let gearEvasion = 0;
    const slotCfg: any = wipeTable(tempTable1);
    for (const slot of ['Helmet', 'Gloves', 'Boots', 'Body Armour', 'Weapon 2', 'Weapon 3']) {
      const item = itemList[slot];
      const armourData = item && item.armourData;
      if (armourData) {
        slotCfg.slotName = slot;
        wardBase = item.GetArmourDataValue('Ward', actor.level) as number;
        if (wardBase > 0) {
          if (slot === 'Body Armour' && modDB.Flag(undefined, 'DoubleBodyArmourDefence')) {
            wardBase = wardBase * 2;
          }
          if (modDB.Flag(undefined, 'EnergyShieldToWard')) {
            const inc = modDB.Sum('INC', slotCfg, 'Ward', 'Defences', 'EnergyShield');
            const more = modDB.More(slotCfg, 'Ward', 'Defences');
            gearWard = gearWard + wardBase;
            if (breakdown) {
              breakdown['Ward'].slots.push({
                base: wardBase,
                inc: (inc !== 0) && s_format(' x %.2f', 1 + inc / 100),
                more: (more !== 1) && s_format(' x %.2f', more),
                total: s_format('%.2f', wardBase * (1 + inc / 100) * more),
                source: slot,
                item: itemList[slot],
              });
            }
          } else {
            gearWard = gearWard + wardBase;
            if (breakdown) {
              breakdown.slot(slot, undefined, slotCfg, wardBase, undefined, 'Ward', 'Defences');
            }
          }
        }
        energyShieldBase = item.GetArmourDataValue('EnergyShield', actor.level) as number;
        if (energyShieldBase > 0) {
          if (slot === 'Body Armour' && modDB.Flag(undefined, 'DoubleBodyArmourDefence')) {
            energyShieldBase = energyShieldBase * 2;
          }
          if (modDB.Flag(undefined, 'EnergyShieldToWard')) {
            const more = modDB.More(slotCfg, 'EnergyShield', 'Defences');
            gearEnergyShield = gearEnergyShield + energyShieldBase;
            if (breakdown) {
              breakdown['EnergyShield'].slots.push({
                base: energyShieldBase,
                more: (more !== 1) && s_format(' x %.2f', more),
                total: s_format('%.2f', energyShieldBase * more),
                source: slot,
                item: itemList[slot],
              });
            }
          } else if (!modDB.Flag(undefined, 'ConvertArmourESToLife')) {
            gearEnergyShield = gearEnergyShield + energyShieldBase;
            if (breakdown) {
              breakdown.slot(slot, undefined, slotCfg, energyShieldBase, undefined, 'EnergyShield', 'Defences', slot + 'ESAndArmour');
            }
          }
        }
        armourBase = item.GetArmourDataValue('Armour', actor.level) as number;
        if (armourBase > 0) {
          if (slot === 'Body Armour') {
            if (modDB.Flag(undefined, 'DoubleBodyArmourDefence')) {
              armourBase = armourBase * 2;
            }
            if (modDB.Flag(undefined, 'Unbreakable')) {
              armourBase = armourBase * 2;
            }
            if (modDB.Flag(undefined, 'ConvertBodyArmourArmourEvasionToWard')) {
              armourBase = armourBase * (1 - ((modDB.Sum('BASE', undefined, 'BodyArmourArmourEvasionToWardPercent') ?? 0) / 100));
            }
          }
          gearArmour = gearArmour + armourBase;
          if (breakdown) {
            breakdown.slot(slot, undefined, slotCfg, armourBase, undefined, 'Armour', 'ArmourAndEvasion', 'Defences', slot + 'ESAndArmour');
          }
        }
        evasionBase = item.GetArmourDataValue('Evasion', actor.level) as number;
        if (evasionBase > 0) {
          if (slot === 'Body Armour') {
            if (modDB.Flag(undefined, 'DoubleBodyArmourDefence')) {
              evasionBase = evasionBase * 2;
            }
            if (modDB.Flag(undefined, 'Unbreakable') && modDB.Flag(undefined, 'IronReflexes')) {
              evasionBase = evasionBase * 2;
            }
            if (modDB.Flag(undefined, 'ConvertBodyArmourArmourEvasionToWard')) {
              evasionBase = evasionBase * (1 - ((modDB.Sum('BASE', undefined, 'BodyArmourArmourEvasionToWardPercent') ?? 0) / 100));
            }
          }
          gearEvasion = gearEvasion + evasionBase;
          if (breakdown) {
            breakdown.slot(slot, undefined, slotCfg, evasionBase, undefined, 'Evasion', 'ArmourAndEvasion', 'Defences');
          }
        }
      }
    }
    wardBase = modDB.Sum('BASE', undefined, 'Ward');

    if (wardBase > 0) {
      if (modDB.Flag(undefined, 'EnergyShieldToWard')) {
        const inc = modDB.Sum('INC', undefined, 'Ward', 'Defences', 'EnergyShield');
        const more = modDB.More(undefined, 'Ward', 'Defences');
        if (breakdown) {
          breakdown['Ward'].slots.push({
            base: wardBase,
            inc: (inc !== 0) && s_format(' x %.2f', 1 + inc / 100),
            more: (more !== 1) && s_format(' x %.2f', more),
            total: s_format('%.2f', wardBase * (1 + inc / 100) * more),
            source: 'Global',
            item: itemList['Global'],
          });
        }
      } else {
        if (breakdown) {
          breakdown.slot('Global', undefined, undefined, wardBase, undefined, 'Ward', 'Defences');
        }
      }
    }
    energyShieldBase = modDB.Sum('BASE', undefined, 'EnergyShield');
    if (energyShieldBase > 0) {
      if (breakdown) {
        const inc = modDB.Flag(undefined, 'EnergyShieldToWard') ? 0 : modDB.Sum('INC', undefined, 'Defences', 'EnergyShield');
        const more = modDB.More(undefined, 'EnergyShield', 'Defences');
        breakdown['EnergyShield'].slots.push({
          base: energyShieldBase,
          inc: (inc !== 0) && s_format(' x %.2f', 1 + inc / 100),
          more: (more !== 1) && s_format(' x %.2f', more),
          total: s_format('%.2f', energyShieldBase * (1 + inc / 100) * more),
          source: 'Global',
          item: itemList['Global'],
        });
      }
    }
    armourBase = modDB.Sum('BASE', undefined, 'Armour', 'ArmourAndEvasion');
    if (armourBase > 0) {
      if (breakdown) {
        breakdown.slot('Global', undefined, undefined, armourBase, undefined, 'Armour', 'ArmourAndEvasion', 'Defences');
      }
    }
    evasionBase = modDB.Sum('BASE', undefined, 'Evasion', 'ArmourAndEvasion');
    if (evasionBase > 0) {
      if (breakdown) {
        breakdown.slot('Global', undefined, undefined, evasionBase, undefined, 'Evasion', 'ArmourAndEvasion', 'Defences');
      }
    }

    const resourceList: any[] = [
      { name: 'Armour', basePerSlot: {}, globalBase: 0, conversionRate: {}, mods: ['Armour', 'ArmourAndEvasion', 'Defences'], modsTotal: ['ArmourTotal'], defence: true },
      { name: 'Evasion', basePerSlot: {}, globalBase: 0, conversionRate: {}, mods: ['Evasion', 'ArmourAndEvasion', 'Defences'], modsTotal: ['EvasionTotal'], defence: true },
      { name: 'EnergyShield', basePerSlot: {}, globalBase: 0, conversionRate: {}, mods: ['EnergyShield', 'Defences'], modsTotal: ['EnergyShieldTotal'], defence: true },
      { name: 'Life', basePerSlot: {}, globalBase: 0, conversionRate: {}, mods: ['Life'], modsTotal: ['LifeTotal'] },
      { name: 'Mana', basePerSlot: {}, globalBase: 0, conversionRate: {}, mods: ['Mana'], modsTotal: ['ManaTotal'] },
      { name: 'Ward', basePerSlot: {}, globalBase: 0, conversionRate: {}, mods: ['Ward', 'Defences'], modsInc: modDB.Flag(undefined, 'EnergyShieldToWard') && ['EnergyShield'], modsTotal: ['WardTotal'], defence: true },
    ];
    for (const source of resourceList) {
      output[source.name] = (output[source.name] ?? 0);
      let totalConversion = 0;
      for (const target of resourceList) {
        const conversionRate = modDB.Flag(undefined, source.name + 'CannotBeConverted') ? 0 : modDB.Sum('BASE', undefined, source.name + 'ConvertTo' + target.name);
        source.conversionRate[target.name] = m_min(conversionRate, 100);
        totalConversion = totalConversion + source.conversionRate[target.name];
      }
      if (totalConversion > 100) {
        const factor = 100 / totalConversion;
        totalConversion = 100;
        // Lua walks conversionRate with ipairs although its keys are names, so this never runs and the rates stay unscaled. Kept as it is.
        for (let name = 1; source.conversionRate[name] !== undefined; name++) {
          source.conversionRate[name] = source.conversionRate[name] * factor;
        }
      }
      source.totalConversion = totalConversion;
      for (const slot of ['Helmet', 'Gloves', 'Boots', 'Body Armour', 'Weapon 2', 'Weapon 3']) {
        const item = itemList[slot];
        source.basePerSlot[slot] = (item && item.armourData ? item.GetArmourDataValue(source.name, actor.level) : undefined) ?? 0;
        if (source.name === 'Ward' && slot === 'Body Armour' && modDB.Flag(undefined, 'DoubleBodyArmourDefence')) {
          source.basePerSlot[slot] = source.basePerSlot[slot] * 2;
        }
      }
      source.totalBase = modDB.Sum('BASE', undefined, ...source.modsTotal);
    }
    for (const source of resourceList) {
      let globalBase: number = modDB.Sum('BASE', undefined, ...source.mods) + source.globalBase;
      const globalOverride = modDB.Override(undefined, ...source.mods);
      if (globalOverride !== undefined) {
        globalBase = globalOverride;
      }
      const totalBase: number = source.totalBase;
      for (const target of resourceList) {
        if (source.name !== target.name) {
          if (source.defence) {
            const gainRate = modDB.Sum('BASE', undefined, source.name + 'GainAs' + target.name);
            const rate: number = source.conversionRate[target.name] + gainRate;
            if (rate > 0) {
              for (const slot of ['Helmet', 'Gloves', 'Boots', 'Body Armour', 'Weapon 2', 'Weapon 3']) {
                if (source.basePerSlot[slot] > 0) {
                  const targetBase = source.basePerSlot[slot] * rate / 100;
                  if (target.defence) {
                    target.basePerSlot[slot] = target.basePerSlot[slot] + targetBase;
                  } else {
                    target.globalBase = target.globalBase + targetBase;
                  }
                  if (breakdown) {
                    breakdown.slot(slot, source.name + ' to ' + target.name + ' conversion', { slotName: slot }, targetBase, undefined, ...target.mods);
                  }
                  source.basePerSlot[slot] = source.basePerSlot[slot] * (100 - source.totalConversion) / 100;
                }
              }
              const targetBase = globalBase * rate / 100;
              const targetTotalBase = totalBase * rate / 100;
              target.globalBase = target.globalBase + targetBase;
              target.totalBase = target.totalBase + targetTotalBase;
              if (breakdown) {
                breakdown.slot('Global', source.name + ' to ' + target.name + ' conversion', undefined, targetBase, undefined, ...target.mods);
              }
            }
          } else {
            const gainRate = modDB.Sum('BASE', undefined, source.name + 'GainAs' + target.name);
            const rate: number = source.conversionRate[target.name] + gainRate;
            if (rate > 0) {
              const targetBase = round(globalBase * rate / 100);
              const targetTotalBase = round(totalBase * rate / 100);
              target.globalBase = target.globalBase + targetBase;
              target.totalBase = target.totalBase + targetTotalBase;
              if (breakdown) {
                breakdown.slot('Conversion', source.name + ' to ' + target.name, undefined, targetBase, undefined, ...target.mods);
              }
            }
          }
        }
      }
      if (source.defence) {
        source.globalBase = globalBase * (100 - source.totalConversion) / 100;
        source.totalBase = totalBase * (100 - source.totalConversion) / 100;
      }
    }
    for (const res of resourceList) {
      if (res.defence) {
        for (const slot of ['Helmet', 'Gloves', 'Boots', 'Body Armour', 'Weapon 2', 'Weapon 3']) {
          let [inc, more] = calcLib.mods(modDB, { slotName: slot }, ...res.mods);
          inc = inc + (res.modsInc ? modDB.Sum('INC', { slotName: slot }, ...res.modsInc) / 100 : 0);
          output[res.name] = output[res.name] + res.basePerSlot[slot] * inc * more;
        }
        let [inc, more] = calcLib.mods(modDB, undefined, ...res.mods);
        inc = inc + (res.modsInc ? modDB.Sum('INC', undefined, ...res.modsInc) / 100 : 0);
        output[res.name] = output[res.name] + res.globalBase * inc * more + res.totalBase;
      } else {
        modDB.NewMod('Extra' + res.name, 'BASE', res.globalBase, 'Conversion');
        modDB.NewMod(res.name + 'Total', 'BASE', res.totalBase, 'Conversion');
      }
    }

    output.MaximumEnergyShield = modDB.Override(undefined, 'EnergyShield') ?? m_max(round(output.EnergyShield), 0);
    output.EnergyShield = output.MaximumEnergyShield;
    if (modDB.Flag(undefined, 'CannotHaveES')) {
      output.EnergyShield = 0;
    }

    output.Armour = m_max(round(output.Armour), 0);
    output.ArmourDefense = (modDB.Max(undefined, 'ArmourDefense') ?? 0) / 100;
    output.RawArmourDefense = output.ArmourDefense > 0 ? ((1 + output.ArmourDefense) * 100) : undefined;
    output.Evasion = m_max(round(output.Evasion), 0);
    output.MeleeEvasion = m_max(round(output.Evasion * calcLib.mod(modDB, undefined, 'MeleeEvasion')), 0);
    output.ProjectileEvasion = m_max(round(output.Evasion * calcLib.mod(modDB, undefined, 'ProjectileEvasion')), 0);
    output.SpellEvasion = m_max(round(output.Evasion * calcLib.mod(modDB, undefined, 'SpellEvasion')), 0);
    output.SpellProjectileEvasion = m_max(round(output.Evasion * calcLib.mod(modDB, undefined, 'SpellProjectileEvasion')), 0);
    output.LowestOfArmourAndEvasion = m_min(output.Armour, output.Evasion);
    output.Ward = m_max(round(output.Ward), 0);
    output['Gear:Ward'] = gearWard;
    output['Gear:EnergyShield'] = gearEnergyShield;
    output['Gear:Armour'] = gearArmour;
    output['Gear:Evasion'] = gearEvasion;
    output.CappingES = modDB.Flag(undefined, 'ArmourESRecoveryCap') && output.Armour < output.EnergyShield || modDB.Flag(undefined, 'EvasionESRecoveryCap') && output.Evasion < output.EnergyShield || env.configInput['conditionLowEnergyShield'];

    if (output.CappingES) {
      output.EnergyShieldRecoveryCap = modDB.Flag(undefined, 'ArmourESRecoveryCap') && modDB.Flag(undefined, 'EvasionESRecoveryCap') ? m_min(output.Armour, output.Evasion) : modDB.Flag(undefined, 'ArmourESRecoveryCap') ? output.Armour : modDB.Flag(undefined, 'EvasionESRecoveryCap') ? output.Evasion : output.EnergyShield ?? 0;
      output.EnergyShieldRecoveryCap = env.configInput['conditionLowEnergyShield'] ? m_min(output.EnergyShield * data.misc.LowPoolThreshold, output.EnergyShieldRecoveryCap) : output.EnergyShieldRecoveryCap;
    } else {
      output.EnergyShieldRecoveryCap = output.EnergyShield ?? 0;
    }

    let enemyAccuracy = round(calcLib.val(enemyDB, 'Accuracy'));
    if (modDB.Flag(undefined, 'EnemyAccuracyDistancePenalty')) {
      const enemyDistance = m_max(m_min(modDB.Sum('BASE', undefined, 'Multiplier:enemyDistance'), 120), 20);
      const accuracyPenalty = 1 - ((enemyDistance - 20) / 100) * (1 - 0.1);
      enemyAccuracy = m_floor(enemyAccuracy * accuracyPenalty);
    }

    if (modDB.Flag(undefined, 'CannotEvade') || enemyDB.Flag(undefined, 'CannotBeEvaded')) {
      output.EvadeChance = 0;
      output.MeleeEvadeChance = 0;
      output.ProjectileEvadeChance = 0;
      output.SpellEvadeChance = 0;
      output.SpellProjectileEvadeChance = 0;
    } else if (modDB.Flag(undefined, 'AlwaysEvade')) {
      output.EvadeChance = 100;
      output.MeleeEvadeChance = 100;
      output.ProjectileEvadeChance = 100;
      output.SpellEvadeChance = 100;
      output.SpellProjectileEvadeChance = 100;
    } else {
      const evadeChance = modDB.Sum('BASE', undefined, 'EvadeChance');
      const hitChance = calcLib.mod(enemyDB, undefined, 'HitChance');
      const evadeMax: number = modDB.Max(undefined, 'EvadeChanceMax') ?? data.misc.EvadeChanceCap;
      output.EvadeChance = 100 - (monsterHitChance(output.Evasion, enemyAccuracy) - evadeChance) * hitChance;
      output.MeleeEvadeChance = m_max(0, m_min(evadeMax, (100 - (monsterHitChance(output.MeleeEvasion, enemyAccuracy) - evadeChance) * hitChance) * calcLib.mod(modDB, undefined, 'EvadeChance', 'MeleeEvadeChance')));
      output.ProjectileEvadeChance = m_max(0, m_min(evadeMax, (100 - (monsterHitChance(output.ProjectileEvasion, enemyAccuracy) - evadeChance) * hitChance) * calcLib.mod(modDB, undefined, 'EvadeChance', 'ProjectileEvadeChance')));
      output.SpellEvadeChance = m_max(0, m_min(evadeMax, (100 - (monsterHitChance(output.SpellEvasion, enemyAccuracy) - evadeChance) * hitChance) * calcLib.mod(modDB, undefined, 'EvadeChance', 'SpellEvadeChance')));
      output.SpellProjectileEvadeChance = m_max(0, m_min(evadeMax, (100 - (monsterHitChance(output.SpellProjectileEvasion, enemyAccuracy) - evadeChance) * hitChance) * calcLib.mod(modDB, undefined, 'EvadeChance', 'ProjectileEvadeChance', 'SpellProjectileEvadeChance')));
      // Condition for displaying evade chance only if melee or projectile evade chance have the same values
      if (output.MeleeEvadeChance !== output.ProjectileEvadeChance && output.MeleeEvadeChance !== output.SpellEvadeChance && output.MeleeEvadeChance !== output.SpellProjectileEvadeChance) {
        output.splitEvade = true;
      } else {
        output.EvadeChance = output.MeleeEvadeChance;
        output.noSplitEvade = true;
      }
      output.EvadeChance = m_min(output.EvadeChance, evadeMax);
      if (modDB.Flag(undefined, 'UnluckyEvade')) {
        output.EvadeChance = output.EvadeChance * output.EvadeChance / 100;
        output.MeleeEvadeChance = output.MeleeEvadeChance * output.MeleeEvadeChance / 100;
        output.ProjectileEvadeChance = output.ProjectileEvadeChance * output.ProjectileEvadeChance / 100;
        output.SpellEvadeChance = output.SpellEvadeChance * output.SpellEvadeChance / 100;
        output.SpellProjectileEvadeChance = output.SpellProjectileEvadeChance * output.SpellProjectileEvadeChance / 100;
      }
      if (breakdown) {
        breakdown.EvadeChance = withFields([
          s_format('Enemy level: %d ^8(%s the Configuration tab)', env.enemyLevel, env.configInput.enemyLevel != null ? 'overridden from' : 'can be overridden in'),
          s_format('Average enemy accuracy: %d', enemyAccuracy),
          s_format('Approximate evade chance: %d%%', output.EvadeChance),
        ], {});
        breakdown.EvadeChance.graph = {
          configAccuracy: enemyAccuracy,
          evasion: output.MeleeEvasion,
        };
        breakdown.MeleeEvadeChance = withFields([
          s_format('Enemy level: %d ^8(%s the Configuration tab)', env.enemyLevel, env.configInput.enemyLevel != null ? 'overridden from' : 'can be overridden in'),
          s_format('Average enemy accuracy: %d', enemyAccuracy),
          s_format('Effective Evasion: %d', output.MeleeEvasion),
          s_format('Approximate melee evade chance: %d%%', output.MeleeEvadeChance),
        ], {
          graph: {
            configAccuracy: enemyAccuracy,
            evasion: output.MeleeEvasion,
          },
        });
        breakdown.ProjectileEvadeChance = withFields([
          s_format('Enemy level: %d ^8(%s the Configuration tab)', env.enemyLevel, env.configInput.enemyLevel != null ? 'overridden from' : 'can be overridden in'),
          s_format('Average enemy accuracy: %d', enemyAccuracy),
          s_format('Effective Evasion: %d', output.ProjectileEvasion),
          s_format('Approximate projectile evade chance: %d%%', output.ProjectileEvadeChance),
        ], {
          graph: {
            configAccuracy: enemyAccuracy,
            evasion: output.ProjectileEvasion,
          },
        });
        breakdown.SpellEvadeChance = withFields([
          s_format('Enemy level: %d ^8(%s the Configuration tab)', env.enemyLevel, env.configInput.enemyLevel != null ? 'overridden from' : 'can be overridden in'),
          s_format('Average enemy accuracy: %d', enemyAccuracy),
          s_format('Effective Evasion: %d', output.SpellEvasion),
          s_format('Approximate spell evade chance: %d%%', output.SpellEvadeChance),
        ], {
          graph: {
            configAccuracy: enemyAccuracy,
            evasion: output.SpellEvasion,
          },
        });
        breakdown.SpellProjectileEvadeChance = withFields([
          s_format('Enemy level: %d ^8(%s the Configuration tab)', env.enemyLevel, env.configInput.enemyLevel != null ? 'overridden from' : 'can be overridden in'),
          s_format('Average enemy accuracy: %d', enemyAccuracy),
          s_format('Effective Evasion: %d', output.SpellProjectileEvasion),
          s_format('Approximate spell projectile evade chance: %d%%', output.SpellProjectileEvadeChance),
        ], {
          graph: {
            configAccuracy: enemyAccuracy,
            evasion: output.SpellProjectileEvasion,
          },
        });
      }
    }

    output.DeflectionRating = modDB.Sum('BASE', undefined, 'DeflectionRating') + (output.Evasion * modDB.Sum('BASE', undefined, 'EvasionGainAsDeflection') / 100 + output.Armour * modDB.Sum('BASE', undefined, 'ArmourGainAsDeflection') / 100) * calcLib.mod(modDB, undefined, 'DeflectionRating');
    output.DeflectChance = deflectChance(output.DeflectionRating, enemyAccuracy);
    if (modDB.Flag(undefined, 'DeflectIsLucky')) {
      const notDeflect = 1 - output.DeflectChance / 100;
      output.DeflectChance = (1 - notDeflect * notDeflect) * 100;
    }
    output.DeflectEffect = m_min(m_max(data.misc.DeflectEffect + modDB.Sum('BASE', undefined, 'DeflectEffect'), 0), 100);
    if (breakdown) {
      breakdown.DeflectChance = withFields([
        s_format('Enemy level: %d ^8(%s the Configuration tab)', env.enemyLevel, env.configInput.enemyLevel != null ? 'overridden from' : 'can be overridden in'),
        s_format('Average enemy accuracy: %d', enemyAccuracy),
        s_format('Approximate deflect chance: %d%%', output.DeflectChance),
      ], {
        graph: {
          configAccuracy: enemyAccuracy,
          deflection: output.DeflectionRating,
        },
      });
    }
  }

  const spellSuppressionChance = modDB.Sum('BASE', undefined, 'SpellSuppressionChance');
  const totalSpellSuppressionChance: number = modDB.Override(undefined, 'SpellSuppressionChance') ?? spellSuppressionChance;

  // Dodge
  // Acrobatics Spell Suppression to Spell Dodge Chance conversion.
  if (modDB.Flag(undefined, 'ConvertSpellSuppressionToSpellDodge')) {
    modDB.NewMod('SpellDodgeChance', 'BASE', spellSuppressionChance / 2, 'Acrobatics');
  }

  output.SpellSuppressionChance = m_min(totalSpellSuppressionChance, data.misc.SuppressionChanceCap);
  output.SpellSuppressionEffect = m_max(data.misc.SuppressionEffect + modDB.Sum('BASE', undefined, 'SpellSuppressionEffect'), 0);

  {
    output.EffectiveSpellSuppressionChance = enemyDB.Flag(undefined, 'CannotBeSuppressed') ? 0 : output.SpellSuppressionChance;
    let luck = 1;
    if (env.mode_effective) {
      luck = luck * (modDB.Flag(undefined, 'SpellSuppressionChanceIsLucky') ? 2 : 1) / (modDB.Flag(undefined, 'SpellSuppressionChanceIsUnlucky') ? 2 : 1);
    }
    // unlucky config to lower the value of block, dodge, evade etc for ehp
    luck = luck / (env.configInput.EHPUnluckyWorstOf ?? 1);
    while (luck !== 1) {
      if (luck > 1) {
        luck = luck / 2;
        output.EffectiveSpellSuppressionChance = (1 - (1 - output.EffectiveSpellSuppressionChance / 100) ** 2) * 100;
      } else {
        luck = luck * 2;
        output.EffectiveSpellSuppressionChance = output.EffectiveSpellSuppressionChance / 100 * output.EffectiveSpellSuppressionChance;
      }
    }
  }

  output.SpellSuppressionChanceOverCap = m_max(0, totalSpellSuppressionChance - data.misc.SuppressionChanceCap);

  // Dodge
  const totalAttackDodgeChance = modDB.Sum('BASE', undefined, 'AttackDodgeChance');
  const totalSpellDodgeChance = modDB.Sum('BASE', undefined, 'SpellDodgeChance');
  const attackDodgeChanceMax: number = data.misc.DodgeChanceCap;
  const spellDodgeChanceMax: number = modDB.Override(undefined, 'SpellDodgeChanceMax') ?? modDB.Sum('BASE', undefined, 'SpellDodgeChanceMax');
  const enemyReduceDodgeChance = enemyDB.Sum('BASE', undefined, 'reduceEnemyDodge') ?? 0;

  output.AttackDodgeChance = m_min(totalAttackDodgeChance, attackDodgeChanceMax);
  output.EffectiveAttackDodgeChance = enemyDB.Flag(undefined, 'CannotBeDodged') ? 0 : m_min(m_max(totalAttackDodgeChance - enemyReduceDodgeChance, 0), attackDodgeChanceMax);
  output.SpellDodgeChance = m_min(totalSpellDodgeChance, spellDodgeChanceMax);
  output.EffectiveSpellDodgeChance = enemyDB.Flag(undefined, 'CannotBeDodged') ? 0 : m_min(m_max(totalSpellDodgeChance - enemyReduceDodgeChance, 0), spellDodgeChanceMax);
  if (env.mode_effective && modDB.Flag(undefined, 'DodgeChanceIsUnlucky')) {
    output.EffectiveAttackDodgeChance = output.EffectiveAttackDodgeChance / 100 * output.EffectiveAttackDodgeChance;
    output.EffectiveSpellDodgeChance = output.EffectiveSpellDodgeChance / 100 * output.EffectiveSpellDodgeChance;
  }
  output.AttackDodgeChanceOverCap = m_max(0, totalAttackDodgeChance - attackDodgeChanceMax);
  output.SpellDodgeChanceOverCap = m_max(0, totalSpellDodgeChance - spellDodgeChanceMax);

  output.enemySkillTime = (env.configInput.enemySpeed ?? env.configPlaceholder.enemySpeed ?? 700) / (1 + enemyDB.Sum('INC', undefined, 'Speed') / 100) / 1000 / actionSpeedMod(actor.enemy!);

  if (breakdown) {
    breakdown.AttackDodgeChance = [
      'Base: ' + str(totalAttackDodgeChance) + '%',
      'Max: ' + str(attackDodgeChanceMax) + '%',
      'Total: ' + str(output.AttackDodgeChance + output.AttackDodgeChanceOverCap) + '%',
    ];
    breakdown.SpellDodgeChance = [
      'Base: ' + str(totalSpellDodgeChance) + '%',
      'Max: ' + str(spellDodgeChanceMax) + '%',
      'Total: ' + str(output.SpellDodgeChance + output.SpellDodgeChanceOverCap) + '%',
    ];
  }

  // Calculate life/mana pools
  doActorLifeManaSpirit(actor);

  // Calculate life and mana reservations
  doActorLifeManaSpiritReservation(actor);

  // Calculate nightguard and nightguard reservation
  doActorNightguard(actor);

  // Stormweaver's Force of Will adds effect per max mana. Needs to happen before mana regen is calculated
  if (modDB.conditions['AffectedByArcaneSurge'] || modDB.Flag(undefined, 'Condition:ArcaneSurge')) {
    modDB.conditions['AffectedByArcaneSurge'] = true;
    const effect = 1 + modDB.Sum('INC', undefined, 'ArcaneSurgeEffect', 'BuffEffectOnSelf') / 100;
    if (modDB.Flag(undefined, 'ArcaneSurgeLifeRegen')) {
      modDB.NewMod('LifeRegen', 'MORE', (modDB.Max(undefined, 'ArcaneSurgeManaRegen') ?? 20) * effect, 'Arcane Surge');
    } else {
      modDB.NewMod('ManaRegen', 'MORE', (modDB.Max(undefined, 'ArcaneSurgeManaRegen') ?? 20) * effect, 'Arcane Surge');
    }
    modDB.NewMod('Speed', 'INC', (modDB.Max(undefined, 'ArcaneSurgeCastSpeed') ?? 15) * effect, 'Arcane Surge', ModFlag.Cast);
    const arcaneSurgeDamage = modDB.Max(undefined, 'ArcaneSurgeDamage') ?? 0;
    if (arcaneSurgeDamage !== 0) { modDB.NewMod('Damage', 'MORE', arcaneSurgeDamage * effect, 'Arcane Surge', ModFlag.Spell); }
  }

  // Recovery modifiers
  output.LifeRecoveryRateMod = 1;
  if (!modDB.Flag(undefined, 'CannotRecoverLifeOutsideLeech')) {
    output.LifeRecoveryRateMod = calcLib.mod(modDB, undefined, 'LifeRecoveryRate');
  }
  output.ManaRecoveryRateMod = calcLib.mod(modDB, undefined, 'ManaRecoveryRate');
  output.EnergyShieldRecoveryRateMod = calcLib.mod(modDB, undefined, 'EnergyShieldRecoveryRate');

  // Regeneration
  const resources = ['Mana', 'Life', 'Energy Shield', 'Rage', 'Ward'];
  for (const [i, resourceName] of resources.entries()) {
    const resource = resourceName.replace(/ /g, '');
    const pool: number = output[resource] ?? 0;
    let baseRegen = 0;
    let inc = modDB.Sum('INC', undefined, resource + 'Regen', resource + 'RecoveryRate');
    const more = modDB.More(undefined, resource + 'Regen', resource + 'RecoveryRate');
    let regen = 0;
    let regenRate = 0;
    const recoveryRateMod: number = output[resource + 'RecoveryRateMod'] ?? 1;
    if (modDB.Flag(undefined, 'No' + resource + 'Regen') || modDB.Flag(undefined, 'CannotGain' + resource)) {
      output[resource + 'Regen'] = 0;
    } else {
      if (inc !== 0) { // legacy chain breaker increase/decrease regen rate to different resource.
        for (let j = i + 1; j < resources.length; j++) {
          if (modDB.Flag(undefined, resource + 'RegenTo' + resources[j].replace(/ /g, '') + 'Regen')) {
            modDB.NewMod(resources[j].replace(/ /g, '') + 'Regen', 'INC', inc, resourceName + ' instead applies to ' + resources[j]);
            inc = 0;
          }
        }
      }
      baseRegen = modDB.Sum('BASE', undefined, resource + 'Regen') + pool * modDB.Sum('BASE', undefined, resource + 'RegenPercent') / 100;
      regen = baseRegen * (1 + inc / 100) * more;
      if (regen !== 0) { // Pious Path
        for (let j = i + 1; j < resources.length; j++) {
          if (modDB.Flag(undefined, resource + 'RegenerationRecovers' + resources[j].replace(/ /g, ''))) {
            modDB.NewMod(resources[j].replace(/ /g, '') + 'Recovery', 'BASE', regen, resourceName + ' Regeneration Recovers ' + resources[j]);
          }
        }
      }
      regenRate = round(regen, 1);
      output[resource + 'Regen'] = regenRate;
    }
    output[resource + 'RegenInc'] = inc;
    const baseDegen = modDB.Sum('BASE', undefined, resource + 'Degen') + pool * modDB.Sum('BASE', undefined, resource + 'DegenPercent') / 100;
    const degenRate = (baseDegen > 0) ? baseDegen * calcLib.mod(modDB, undefined, resource + 'Degen') : 0;
    output[resource + 'Degen'] = degenRate;
    const recoveryRate = modDB.Sum('BASE', undefined, resource + 'Recovery') * recoveryRateMod;
    output[resource + 'Recovery'] = recoveryRate;
    const overflowRecovery = modDB.Sum('BASE', undefined, 'Overflow' + resource + 'Recovery');
    output[resource + 'RegenRecovery'] = (modDB.Flag(undefined, 'UnaffectedBy' + resource + 'Regen') ? 0 : regenRate) - degenRate + recoveryRate + overflowRecovery;
    if (resource === 'Life' && modDB.Flag(undefined, 'ZealotsOath') && output[resource + 'RegenRecovery'] > 0) {
      modDB.NewMod('OverflowEnergyShieldRecovery', 'BASE', output.LifeRegenRecovery - recoveryRate, "Zealot's Oath");
      output[resource + 'RegenRecovery'] = 0;
    }
    if (output[resource + 'RegenRecovery'] > 0) {
      modDB.NewMod('Condition:CanGain' + resource, 'FLAG', true, resourceName + 'Regen');
    }
    output[resource + 'RegenPercent'] = pool > 0 ? round(output[resource + 'RegenRecovery'] / pool * 100, 1) : 0;
    if (breakdown) {
      breakdown[resource + 'RegenRecovery'] = [];
      breakdown.multiChain(breakdown[resource + 'RegenRecovery'], withFields([
        ['%.2f ^8(increased/reduced)', 1 + inc / 100],
        ['%.2f ^8(more/less)', more],
      ], {
        label: resourceName + ' Regeneration:',
        base: ['%.1f ^8(base)', baseRegen],
        total: s_format('= %.1f ^8per second', regenRate),
      }));
      if (modDB.Flag(undefined, 'UnaffectedBy' + resource + 'Regen')) {
        breakdown[resource + 'RegenRecovery'].push('Unaffected by ' + resourceName + ' Regen');
      }
      if (degenRate !== 0) {
        breakdown[resource + 'RegenRecovery'].push(s_format('- %.1f ^8(degen)', degenRate));
        breakdown[resource + 'RegenRecovery'].push(s_format('= %.1f ^8per second', (modDB.Flag(undefined, 'UnaffectedBy' + resource + 'Regen') ? 0 : regenRate) - degenRate));
      }
      if (recoveryRate !== 0) {
        breakdown[resource + 'RegenRecovery'].push(s_format('+ %.1f ^8(recovery)', recoveryRate));
        breakdown[resource + 'RegenRecovery'].push(s_format('= %.1f ^8per second', output[resource + 'RegenRecovery'] - overflowRecovery));
      }
      if (overflowRecovery !== 0) {
        breakdown[resource + 'RegenRecovery'].push(s_format('+ %.1f ^8(overflow recovery)', overflowRecovery));
        breakdown[resource + 'RegenRecovery'].push(s_format('= %.1f ^8per second', output[resource + 'RegenRecovery']));
      }
      if (resource === 'Life' && modDB.Flag(undefined, 'ZealotsOath')) {
        breakdown[resource + 'RegenRecovery'].push(s_format('Excess recovery applied to Energy Shield', output[resource + 'RegenRecovery']));
      }
    }
  }

  // Energy Shield Recharge
  output.EnergyShieldRechargeAppliesToLife = modDB.Flag(undefined, 'EnergyShieldRechargeAppliesToLife') && !modDB.Flag(undefined, 'CannotRecoverLifeOutsideLeech');
  output.EnergyShieldRechargeAppliesToEnergyShield = !(modDB.Flag(undefined, 'NoEnergyShieldRecharge') || modDB.Flag(undefined, 'CannotGainEnergyShield'));

  if (output.EnergyShieldRechargeAppliesToLife || output.EnergyShieldRechargeAppliesToEnergyShield) {
    const inc = modDB.Sum('INC', undefined, 'EnergyShieldRecharge');
    const more = modDB.More(undefined, 'EnergyShieldRecharge');
    if (output.EnergyShieldRechargeAppliesToLife) {
      const recharge = output.Life * data.misc.EnergyShieldRechargeBase * (1 + inc / 100) * more;
      output.LifeRecharge = round(recharge * output.LifeRecoveryRateMod, 1);
      if (breakdown) {
        breakdown.LifeRecharge = [];
        breakdown.multiChain(breakdown.LifeRecharge, withFields([
          ['%.2f ^8(increased/reduced)', 1 + inc / 100],
          ['%.2f ^8(more/less)', more],
        ], {
          label: 'Recharge rate:',
          base: ['%.1f ^8(%.1f%% per second)', output.Life * data.misc.EnergyShieldRechargeBase, data.misc.EnergyShieldRechargeBase * 100],
          total: s_format('= %.1f ^8per second', recharge),
        }));
        breakdown.multiChain(breakdown.LifeRecharge, withFields([
          ['%.2f ^8(recovery rate modifier)', output.LifeRecoveryRateMod],
        ], {
          label: 'Effective Recharge rate:',
          base: ['%.1f', recharge],
          total: s_format('= %.1f ^8per second', output.LifeRecharge),
        }));
      }
    }
    if (output.EnergyShieldRechargeAppliesToEnergyShield) {
      const recharge = output.EnergyShield * data.misc.EnergyShieldRechargeBase * (1 + inc / 100) * more;
      output.EnergyShieldRecharge = round(recharge * output.EnergyShieldRecoveryRateMod, 1);
      if (breakdown) {
        breakdown.EnergyShieldRecharge = [];
        breakdown.multiChain(breakdown.EnergyShieldRecharge, withFields([
          ['%.2f ^8(increased/reduced)', 1 + inc / 100],
          ['%.2f ^8(more/less)', more],
        ], {
          label: 'Recharge rate:',
          base: ['%.1f ^8(%.1f%% per second)', output.EnergyShield * data.misc.EnergyShieldRechargeBase, data.misc.EnergyShieldRechargeBase * 100],
          total: s_format('= %.1f ^8per second', recharge),
        }));
        breakdown.multiChain(breakdown.EnergyShieldRecharge, withFields([
          ['%.2f ^8(recovery rate modifier)', output.EnergyShieldRecoveryRateMod],
        ], {
          label: 'Effective Recharge rate:',
          base: ['%.1f', recharge],
          total: s_format('= %.1f ^8per second', output.EnergyShieldRecharge),
        }));
      }
    }
    const rechargeBase: number = modDB.Override(undefined, 'EnergyShieldRechargeBase') ?? (data.misc.EnergyShieldRechargeDelay + modDB.Sum('BASE', undefined, 'EnergyShieldRechargeFaster'));
    output.EnergyShieldRechargeDelay = rechargeBase / (1 + modDB.Sum('INC', undefined, 'EnergyShieldRechargeFaster') / 100);
    if (breakdown) {
      if (output.EnergyShieldRechargeDelay !== rechargeBase) {
        breakdown.EnergyShieldRechargeDelay = [
          s_format('%.2fs ^8(base)', rechargeBase),
          s_format('/ %.2f ^8(faster start)', 1 + modDB.Sum('INC', undefined, 'EnergyShieldRechargeFaster') / 100),
          s_format('= %.2fs', output.EnergyShieldRechargeDelay),
        ];
      }
    }
  } else {
    output.EnergyShieldRecharge = 0;
  }

  {
    // base Life/Mana/Energy Shield Recoup calcs
    output['anyRecoup'] = 0;
    const recoupTypeList = ['Life', 'Mana', 'EnergyShield'];
    for (const recoupType of recoupTypeList) {
      const recoup = modDB.Sum('BASE', undefined, recoupType + 'Recoup');
      calcRecoup(output, breakdown, modDB, recoup, recoupType, '');

      if (modDB.Flag(undefined, 'Add' + recoupType + 'RecoupToEnergyShieldRecoup')) { // Sacrosanctum
        const mod = modDB.Tabulate('FLAG', undefined, 'Add' + recoupType + 'RecoupToEnergyShieldRecoup')[0].mod;
        modDB.ReplaceMod('EnergyShieldRecoup', 'BASE', recoup, mod.source!);
      }
    }
    // iterate over each damageType and add to base Life/Mana/Energy Shield Recoup
    for (const recoupType of recoupTypeList) {
      for (const damageType of dmgTypeList) {
        const recoup = modDB.Sum('BASE', undefined, damageType + recoupType + 'Recoup');
        calcRecoup(output, breakdown, modDB, recoup, recoupType, damageType);

        if (modDB.Flag(undefined, 'Add' + recoupType + 'RecoupToEnergyShieldRecoup')) { // Sacrosanctum
          const mod = modDB.Tabulate('FLAG', undefined, 'Add' + recoupType + 'RecoupToEnergyShieldRecoup')[0].mod;
          modDB.ReplaceMod(damageType + 'EnergyShieldRecoup', 'BASE', recoup, mod.source!);
        }
      }
    }
    // pseudo recoup (eg %physical damage prevented from hits regenerated)
    for (const resource of recoupTypeList) {
      if (!modDB.Flag(undefined, 'No' + resource + 'Regen') && !modDB.Flag(undefined, 'CannotGain' + resource)) {
        const PhysicalDamageMitigatedPseudoRecoup = modDB.Sum('BASE', undefined, 'PhysicalDamageMitigated' + resource + 'PseudoRecoup');
        if (PhysicalDamageMitigatedPseudoRecoup > 0) {
          output['PhysicalDamageMitigated' + resource + 'PseudoRecoupDuration'] = modDB.Sum('BASE', undefined, 'PhysicalDamageMitigated' + resource + 'PseudoRecoupDuration');
          if (output['PhysicalDamageMitigated' + resource + 'PseudoRecoupDuration'] === 0) {
            output['PhysicalDamageMitigated' + resource + 'PseudoRecoupDuration'] = 4;
          }
          const inc = modDB.Sum('INC', undefined, resource + 'Regen');
          const more = modDB.More(undefined, resource + 'Regen');
          output['PhysicalDamageMitigated' + resource + 'PseudoRecoup'] = PhysicalDamageMitigatedPseudoRecoup * (1 + inc / 100) * more * output[resource + 'RecoveryRateMod'];
          output['anyRecoup'] = output['anyRecoup'] + output['PhysicalDamageMitigated' + resource + 'PseudoRecoup'];
          if (breakdown) {
            breakdown['PhysicalDamageMitigated' + resource + 'PseudoRecoup'] = [];
            if (output[resource + 'RecoveryRateMod'] !== 1 || inc !== 0 || more !== 1) {
              breakdown['PhysicalDamageMitigated' + resource + 'PseudoRecoup'].push(s_format('%d%% ^8(base)', PhysicalDamageMitigatedPseudoRecoup));
              if (inc !== 0 || more !== 1) {
                breakdown['PhysicalDamageMitigated' + resource + 'PseudoRecoup'].push(s_format('* %.2f ^8(regeneration rate modifier)', (1 + inc / 100) * more));
              }
              if (output[resource + 'RecoveryRateMod'] !== 1) {
                breakdown['PhysicalDamageMitigated' + resource + 'PseudoRecoup'].push(s_format('* %.2f ^8(recovery rate modifier)', output[resource + 'RecoveryRateMod']));
              }
            }
            breakdown['PhysicalDamageMitigated' + resource + 'PseudoRecoup'].push(s_format('= %.1f%% over %d seconds', output['PhysicalDamageMitigated' + resource + 'PseudoRecoup'], output['PhysicalDamageMitigated' + resource + 'PseudoRecoupDuration']));
          }
        }
      }
    }
  }

  // Damage Reduction
  output.DamageReductionMax = modDB.Max(undefined, 'DamageReductionMax') ?? data.misc.DamageReductionCap;
  modDB.NewMod('ArmourAppliesToPhysicalDamageTaken', 'BASE', 100);
  for (const damageType of dmgTypeList) {
    output[damageType + 'DamageReductionMax'] = m_min(modDB.Max(undefined, damageType + 'DamageReductionMax') ?? data.misc.DamageReductionCap, output.DamageReductionMax);

    const base = m_max(0, modDB.Sum('BASE', undefined, damageType + 'DamageReduction', ...(isElemental[damageType] ? ['ElementalDamageReduction'] : [])));
    const typeMax = m_min(base, output[damageType + 'DamageReductionMax']);
    const globalMax = m_min(typeMax, output[damageType + 'DamageReductionMax']);
    output['Base' + damageType + 'DamageReduction'] = globalMax;

    const baseWhenHit = globalMax + modDB.Sum('BASE', undefined, damageType + 'DamageReductionWhenHit');
    const typeMaxWhenHit = m_min(baseWhenHit, output[damageType + 'DamageReductionMax']);
    const globalMaxWhenHit = m_min(typeMaxWhenHit, output[damageType + 'DamageReductionMax']);
    output['Base' + damageType + 'DamageReductionWhenHit'] = globalMaxWhenHit;
  }

  // Miscellaneous: move speed, avoidance, weapon swap speed
  output.MovementSpeedMod = modDB.Override(undefined, 'MovementSpeed') ?? (modDB.Flag(undefined, 'MovementSpeedEqualHighestLinkedPlayers') ? actor.partyMembers.output.MovementSpeedMod : undefined) ?? round((1 + modDB.Sum('BASE', undefined, 'MovementSpeed')) * calcLib.mod(modDB, undefined, 'MovementSpeed'), 3);
  if (modDB.Flag(undefined, 'MovementSpeedCannotBeBelowBase')) {
    output.MovementSpeedMod = m_max(output.MovementSpeedMod, 1);
  }
  output.EffectiveMovementSpeedMod = round(output.MovementSpeedMod * output.ActionSpeedMod, 3);
  if (breakdown) {
    breakdown.EffectiveMovementSpeedMod = [];
    breakdown.multiChain(breakdown.EffectiveMovementSpeedMod, withFields([
      ['%.3f ^8(movement speed modifier)', output.MovementSpeedMod],
      ['%.2f ^8(action speed modifier)', output.ActionSpeedMod],
    ], {
      total: s_format('= %.3f ^8(effective movement speed modifier)', output.EffectiveMovementSpeedMod),
    }));
  }

  if (enemyDB.Flag(undefined, 'Blind')) {
    output.BlindEffectMod = calcLib.mod(enemyDB, undefined, 'BlindEffect', 'BuffEffectOnSelf') * 100;
  }

  output.WeaponSwapSpeed = modDB.Sum('BASE', undefined, 'WeaponSwapSpeed');
  output.WeaponSwapSpeedMod = calcLib.mod(modDB, undefined, 'WeaponSwapSpeed');
  output.WeaponSwapSpeed = output.WeaponSwapSpeed / output.WeaponSwapSpeedMod;

  // recovery on block, needs to be after primary defences
  output.LifeOnBlock = 0;
  output.LifeOnSuppress = 0;
  if (!modDB.Flag(undefined, 'CannotRecoverLifeOutsideLeech')) {
    output.LifeOnBlock = modDB.Sum('BASE', undefined, 'LifeOnBlock');
    output.LifeOnSuppress = modDB.Sum('BASE', undefined, 'LifeOnSuppress');
  }

  output.ManaOnBlock = modDB.Sum('BASE', undefined, 'ManaOnBlock');

  output.WardOnBlock = modDB.Sum('BASE', undefined, 'WardOnBlock');

  output.EnergyShieldOnBlock = modDB.Sum('BASE', undefined, 'EnergyShieldOnBlock');
  output.EnergyShieldOnSpellBlock = modDB.Sum('BASE', undefined, 'EnergyShieldOnSpellBlock');
  output.EnergyShieldOnSuppress = modDB.Sum('BASE', undefined, 'EnergyShieldOnSuppress');

  // damage avoidances
  output.specificTypeAvoidance = false;
  for (const damageType of dmgTypeList) {
    output['Avoid' + damageType + 'DamageChance'] = m_min(modDB.Sum('BASE', undefined, 'Avoid' + damageType + 'DamageChance'), data.misc.AvoidChanceCap);
    if (output['Avoid' + damageType + 'DamageChance'] > 0) {
      output.specificTypeAvoidance = true;
    }
  }
  output.AvoidProjectilesChance = m_min(modDB.Sum('BASE', undefined, 'AvoidProjectilesChance'), data.misc.AvoidChanceCap);
  // hit avoidance
  output.AvoidAllDamageFromHitsChance = m_min(modDB.Sum('BASE', undefined, 'AvoidAllDamageFromHitsChance'), data.misc.AvoidChanceCap);
  // other avoidances etc
  output.BlindAvoidChance = modDB.Flag(undefined, 'BlindImmune') ? 100 : m_min(modDB.Sum('BASE', undefined, 'AvoidBlind'), 100);
  output.ImpaleAvoidChance = modDB.Flag(undefined, 'ImpaleImmune') ? 100 : m_min(modDB.Sum('BASE', undefined, 'AvoidImpale'), 100);
  // Status effect / ailment immunities
  output.CorruptedBloodImmunity = modDB.Flag(undefined, 'CorruptedBloodImmune');
  output.MaimImmunity = modDB.Flag(undefined, 'MaimImmune');
  output.HinderImmunity = modDB.Flag(undefined, 'HinderImmune');
  output.KnockbackImmunity = modDB.Flag(undefined, 'KnockbackImmune');

  if (modDB.Flag(undefined, 'SpellSuppressionAppliesToAilmentAvoidance')) {
    const spellSuppressionToAilmentPercent = (modDB.Sum('BASE', undefined, 'SpellSuppressionAppliesToAilmentAvoidancePercent') ?? 0) / 100;
    // Ancestral Vision
    modDB.NewMod('AvoidElementalAilments', 'BASE', m_floor(spellSuppressionToAilmentPercent * spellSuppressionChance), 'Ancestral Vision');
  }

  // This is only used for breakdown purposes
  if (modDB.Flag(undefined, 'ShockAvoidAppliesToElementalAilments')) {
    const base = modDB.Sum('BASE', undefined, 'AvoidShock');
    if (base !== 0) {
      modDB.NewMod('AvoidShockAppliesToElementalAilments', 'BASE', base, 'Stormshroud');
    }
  }

  {
    const base = modDB.Sum('BASE', undefined, 'AilmentThreshold');
    const [inc, more] = calcLib.mods(modDB, undefined, 'AilmentThreshold');
    const useMana = modDB.Flag(undefined, 'IndomitableWill');
    const pool: number = useMana ? output.Mana : output.EnergyShield;
    const percent = modDB.Sum('BASE', undefined, 'AilmentThresholdFromEnergyShield');
    const added = m_floor(pool * percent / 100);
    output.AilmentThreshold = (base + added) * inc * more;
    if (breakdown) {
      const fromLife = modDB.Sum('BASE', { source: 'Base' }, 'AilmentThreshold');
      const lines = [s_format('%g ^8(base from %s)', fromLife, output.ChaosInoculation ? 'Life before Chaos Inoculation' : 'Life')];
      if (base !== fromLife) {
        lines.push(s_format('%+g ^8(from other modifiers)', base - fromLife));
      }
      if (percent !== 0) {
        lines.push(s_format('+ %d ^8(%g%% of %g %s, rounded down)', added, percent, pool, useMana ? 'Mana' : 'Energy Shield'));
      }
      if (inc !== 1) {
        lines.push(s_format('x %.2f ^8(increased/reduced)', inc));
      }
      if (more !== 1) {
        lines.push(s_format('x %.2f ^8(more/less)', more));
      }
      lines.push(s_format('= %.2f', output.AilmentThreshold));
      breakdown.AilmentThreshold = lines;
    }
  }
  for (const ailment of data.nonElementalAilmentTypeList as string[]) {
    output[ailment + 'AvoidChance'] = modDB.Flag(undefined, ailment + 'Immune') ? 100 : m_floor(m_min(modDB.Sum('BASE', undefined, 'Avoid' + ailment, 'AvoidAilments'), 100));
  }
  for (const ailment of data.elementalAilmentTypeList as string[]) {
    const shockAvoidAppliesToAll = modDB.Flag(undefined, 'ShockAvoidAppliesToElementalAilments') && ailment !== 'Shock';
    output[ailment + 'AvoidChance'] = modDB.Flag(undefined, ailment + 'Immune', 'ElementalAilmentImmune') ? 100 : m_floor(m_min(modDB.Sum('BASE', undefined, 'Avoid' + ailment, 'AvoidAilments', 'AvoidElementalAilments') + (shockAvoidAppliesToAll ? modDB.Sum('BASE', undefined, 'AvoidShock') : 0), 100));
  }

  output.CurseAvoidChance = modDB.Flag(undefined, 'CurseImmune') ? 100 : m_min(modDB.Sum('BASE', undefined, 'AvoidCurse'), 100);
  output.SilenceAvoidChance = modDB.Flag(undefined, 'SilenceImmune') ? 100 : output.CurseAvoidChance;
  output.CritExtraDamageReduction = m_min(modDB.Sum('BASE', undefined, 'ReduceCritExtraDamage'), 100);
  output.LightRadiusMod = calcLib.mod(modDB, undefined, 'LightRadius');
  if (breakdown) {
    breakdown.LightRadiusMod = breakdown.mod(modDB, undefined, 'LightRadius');
  }
  output.CurseEffectOnSelf = m_max(modDB.More(undefined, 'CurseEffectOnSelf') * (100 + modDB.Sum('INC', undefined, 'CurseEffectOnSelf')), 0);
  output.ExposureEffectOnSelf = modDB.More(undefined, 'ExposureEffectOnSelf') * (100 + modDB.Sum('INC', undefined, 'ExposureEffectOnSelf'));
  output.WitherEffectOnSelf = modDB.More(undefined, 'WitherEffectOnSelf') * (100 + modDB.Sum('INC', undefined, 'WitherEffectOnSelf'));

  // Ailment duration on self
  output.DebuffExpirationRate = modDB.Sum('BASE', undefined, 'SelfDebuffExpirationRate');
  output.DebuffExpirationModifier = 10000 / (100 + output.DebuffExpirationRate);
  output.showDebuffExpirationModifier = (output.DebuffExpirationModifier !== 100);
  output.SelfBlindDuration = modDB.More(undefined, 'SelfBlindDuration') * (100 + modDB.Sum('INC', undefined, 'SelfBlindDuration')) * output.DebuffExpirationModifier / 100;

  // This is only used for breakdown purposes
  if (modDB.Flag(undefined, 'IgniteDurationAppliesToElementalAilments')) {
    const inc = modDB.Sum('INC', undefined, 'SelfIgniteDuration');
    const more = modDB.More(undefined, 'SelfIgniteDuration');
    if (inc !== 0) {
      modDB.NewMod('SelfIgniteDurationToElementalAilments', 'INC', inc, 'Firesong');
    }
    if (more !== 1) {
      modDB.NewMod('SelfIgniteDurationToElementalAilments', 'MORE', more, 'Firesong');
    }
  }

  for (const ailment of data.nonElementalAilmentTypeList as string[]) {
    const more = modDB.More(undefined, 'Self' + ailment + 'Duration', 'SelfAilmentDuration');
    const inc = (100 + modDB.Sum('INC', undefined, 'Self' + ailment + 'Duration', 'SelfAilmentDuration')) * 100;
    output['Self' + ailment + 'Duration'] = inc * more / (100 + output.DebuffExpirationRate + modDB.Sum('BASE', undefined, 'Self' + ailment + 'DebuffExpirationRate'));
  }
  for (const ailment of data.elementalAilmentTypeList as string[]) {
    const igniteAppliesToAll = modDB.Flag(undefined, 'IgniteDurationAppliesToElementalAilments') && ailment !== 'Ignite';
    const more = modDB.More(undefined, 'Self' + ailment + 'Duration', 'SelfAilmentDuration', 'SelfElementalAilmentDuration') * (igniteAppliesToAll ? modDB.More(undefined, 'SelfIgniteDuration') : 1);
    const inc = (100 + modDB.Sum('INC', undefined, 'Self' + ailment + 'Duration', 'SelfAilmentDuration', 'SelfElementalAilmentDuration') + (igniteAppliesToAll ? modDB.Sum('INC', undefined, 'SelfIgniteDuration') : 0)) * 100;
    output['Self' + ailment + 'Duration'] = more * inc / (100 + output.DebuffExpirationRate + modDB.Sum('BASE', undefined, 'Self' + ailment + 'DebuffExpirationRate'));
  }
  for (const ailment of data.ailmentTypeList as string[]) {
    output['Self' + ailment + 'Effect'] = calcLib.mod(modDB, undefined, 'Self' + ailment + 'Effect') * (modDB.Flag(undefined, 'Condition:' + ailment + 'edSelf') ? calcLib.mod(modDB, undefined, 'Enemy' + ailment + 'Magnitude', 'AilmentMagnitude') : calcLib.mod(enemyDB, undefined, 'Enemy' + ailment + 'Magnitude', 'AilmentMagnitude')) * 100;
  }
}
