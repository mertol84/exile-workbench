// Carries over src/Modules/CalcDefence.lua lines 2270–4475 (calcs.buildDefenceEstimations) at commit cce19dded62c:
// enemy damage, damage taken, effective hit pool, maximum hit taken, recoup and degens.
import { armourReduction, calcLifeHitPoolWithLossPrevention, dmgTypeList, hitSourceList, incomingDamageBreakdown, isElemental, numberOfHitsToDie, reducePoolsByDamage, takenHitFromDamage } from './basics.ts';
import { calcLib } from '../calcTools.ts';
import { colorCodes, copyTable, wipeTable } from '../common.ts';
import { data } from '../data.ts';
import { KeywordFlag, ModFlag } from '../flags.ts';
import { round } from '../modStore.ts';
import type { ModStore } from '../modStore.ts';
import type { Actor, Env } from '../types.ts';

/** Lua treats everything but nil and false as true, 0 included. */
const truthy = (v: any) => v !== undefined && v !== null && v !== false;
/** Lua's pairs: a key set to nil is not there. */
const pairs = (t: Record<string, any>): [string, any][] => Object.entries(t).filter(([, v]) => v !== undefined && v !== null);
/** Lua's tonumber: nil, not NaN, for what is not a number. */
const tonumber = (v: any): number | undefined => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
};
/** A Lua table with both lines (its array part) and named fields such as label and rowList. */
const withFields = (lines: any[], fields: Record<string, any>): any => Object.assign(lines, fields);
/** %.nf as C prints it: an exact tie goes to the even digit, where toFixed rounds it up. */
function fixed(x: number, dec: number): string {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  const abs = Math.abs(x);
  let s = abs >= 1e21 ? BigInt(abs) + (dec ? `.${'0'.repeat(dec)}` : '') : abs.toFixed(dec);
  if (abs < 1e21) {
    const long = abs.toFixed(dec + 30), rest = long.slice(-30), cut = long.slice(0, -30).replace(/\.$/, '');
    if (/^50*$/.test(rest) && Number(cut[cut.length - 1]) % 2 === 0) s = cut;
  }
  return (x < 0 || Object.is(x, -0) ? '-' : '') + s;
}
import { s_format, m_min, m_max } from '../format.ts';

/** Performs all extra defensive calculations ( eg EHP, maxHit ) */
export function buildDefenceEstimations(env: Env, actor: Actor) {
  const modDB: ModStore = actor.modDB;
  const enemyDB: ModStore = actor.enemy!.modDB;
  const output = actor.output;
  const breakdown = actor.breakdown;

  const condList = modDB.conditions;

  const damageCategoryConfig = env.configInput.enemyDamageType ?? 'Average';

  // chance to not be hit calculations
  if (damageCategoryConfig !== 'DamageOverTime') {
    const worstOf = env.configInput.EHPUnluckyWorstOf ?? 1;
    output.MeleeNotHitChance = 100 - (1 - output.MeleeEvadeChance / 100) * (1 - output.EffectiveAttackDodgeChance / 100) * (1 - output.AvoidAllDamageFromHitsChance / 100) * 100;
    output.ProjectileNotHitChance = 100 - (1 - output.ProjectileEvadeChance / 100) * (1 - output.EffectiveAttackDodgeChance / 100) * (1 - output.AvoidAllDamageFromHitsChance / 100) * (1 - (output.specificTypeAvoidance ? 0 : output.AvoidProjectilesChance) / 100) * 100;
    output.SpellNotHitChance = 100 - (1 - output.SpellEvadeChance / 100) * (1 - output.EffectiveSpellDodgeChance / 100) * (1 - output.AvoidAllDamageFromHitsChance / 100) * 100;
    output.SpellProjectileNotHitChance = 100 - (1 - output.SpellProjectileEvadeChance / 100) * (1 - output.EffectiveSpellDodgeChance / 100) * (1 - output.AvoidAllDamageFromHitsChance / 100) * (1 - (output.specificTypeAvoidance ? 0 : output.AvoidProjectilesChance) / 100) * 100;
    output.UntypedNotHitChance = 100 - (1 - output.AvoidAllDamageFromHitsChance / 100) * 100;
    output.AverageNotHitChance = (output.MeleeNotHitChance + output.ProjectileNotHitChance + output.SpellNotHitChance + output.SpellProjectileNotHitChance) / 4;
    output.AverageEvadeChance = (output.MeleeEvadeChance + output.ProjectileEvadeChance + output.SpellNotHitChance + output.SpellProjectileNotHitChance) / 4;
    output.ConfiguredNotHitChance = output[`${damageCategoryConfig}NotHitChance`];
    output.ConfiguredEvadeChance = output[`${damageCategoryConfig}EvadeChance`] ?? 0;
    // unlucky config to lower the value of block, dodge, evade etc for ehp
    if (worstOf > 1) {
      output.ConfiguredNotHitChance = output.ConfiguredNotHitChance / 100 * output.ConfiguredNotHitChance;
      output.ConfiguredEvadeChance = output.ConfiguredEvadeChance / 100 * output.ConfiguredEvadeChance;
      if (worstOf === 4) {
        output.ConfiguredNotHitChance = output.ConfiguredNotHitChance / 100 * output.ConfiguredNotHitChance;
        output.ConfiguredEvadeChance = output.ConfiguredEvadeChance / 100 * output.ConfiguredEvadeChance;
      }
    }
  }

  // Enemy damage input and modifications
  output.totalEnemyDamage = 0;
  output.totalEnemyDamageIn = 0;
  if (damageCategoryConfig === 'DamageOverTime') {
    for (const damageType of dmgTypeList) {
      output[`${damageType}EnemyPen`] = 0;
      output[`${damageType}EnemyDamageMult`] = calcLib.mod(enemyDB, undefined, 'Damage', `${damageType}Damage`, ...(isElemental[damageType] ? ['ElementalDamage'] : [])); // missing taunt from allies
      output[`${damageType}EnemyOverwhelm`] = 0;
      output[`${damageType}EnemyDamage`] = 0;
    }
  } else {
    if (breakdown) {
      breakdown.totalEnemyDamage = {
        label: 'Total damage from the enemy',
        rowList: [],
        colList: [
          { label: 'Type', key: 'type' },
          { label: 'Value', key: 'value' },
          { label: 'Mult', key: 'mult' },
          { label: 'Crit', key: 'crit' },
          { label: 'Conversion', key: 'convMult' },
          { label: 'Final', key: 'final' },
          { label: 'From', key: 'from' },
        ],
      };
    }
    let enemyCritChance = enemyDB.Flag(undefined, 'NeverCrit') ? 0 : enemyDB.Flag(undefined, 'AlwaysCrit') ? 100 : m_max(m_min((modDB.Override(undefined, 'enemyCritChance') ?? env.configInput.enemyCritChance ?? env.configPlaceholder.enemyCritChance ?? 0) * (1 + modDB.Sum('INC', undefined, 'EnemyCritChance') / 100 + enemyDB.Sum('INC', undefined, 'CritChance') / 100) * (1 - output.ConfiguredEvadeChance / 100), 100), 0);
    if (modDB.Flag(undefined, 'EnemyUnluckyCrit')) {
      enemyCritChance = enemyCritChance / 100 * enemyCritChance;
    }
    output.EnemyCritChance = enemyCritChance;
    const enemyCritDamage = m_max(((env.configInput.enemyCritDamage ?? env.configPlaceholder.enemyCritDamage ?? 0) + enemyDB.Sum('BASE', undefined, 'CritMultiplier')) * calcLib.mod(enemyDB, { flags: ModFlag.Hit }, 'CritMultiplier'), 0);
    output.EnemyCritEffect = 1 + enemyCritChance / 100 * (enemyCritDamage / 100) * (1 - output.CritExtraDamageReduction / 100);
    const enemyCfg: any = { keywordFlags: ~KeywordFlag.MatchAll }; // Match all keywordFlags parameter for enemy min-max damage mods
    const enemyDamageConversion: any = {};
    for (const damageType of dmgTypeList) {
      const enemyDamageMult = calcLib.mod(enemyDB, undefined, 'Damage', `${damageType}Damage`, ...(isElemental[damageType] ? ['ElementalDamage'] : [])); // missing taunt from allies
      let enemyDamage = tonumber(env.configInput[`enemy${damageType}Damage`]);
      let enemyPen = tonumber(env.configInput[`enemy${damageType}Pen`]);
      let enemyOverwhelm = tonumber(env.configInput[`enemy${damageType}Overwhelm`]);
      const sourceStr = enemyDamage === undefined ? 'Default' : 'Config';

      if (enemyDamage === undefined) {
        enemyDamage = tonumber(env.configPlaceholder[`enemy${damageType}Damage`]) ?? 0;
      }
      if (enemyPen === undefined) {
        enemyPen = tonumber(env.configPlaceholder[`enemy${damageType}Pen`]) ?? 0;
      }
      if (enemyOverwhelm === undefined) {
        enemyOverwhelm = tonumber(env.configPlaceholder[`enemy${damageType}enemyOverwhelm`]) ?? 0;
      }

      // Add min-max enemy damage from mods
      enemyDamage = enemyDamage + (enemyDB.Sum('BASE', enemyCfg, `${damageType}Min`) + enemyDB.Sum('BASE', enemyCfg, `${damageType}Max`)) / 2;

      // Conversion and Gain As Mods
      let conversionTotal = 0;
      if (damageType === 'Physical') {
        const conversions: any = { total: 0, totalSkill: 0 };
        for (const damageTypeTo of dmgTypeList) {
          conversions[`${damageTypeTo}skill`] = enemyDB.Sum('BASE', enemyCfg, `${damageType}DamageSkillConvertTo${damageTypeTo}`);
          conversions[damageTypeTo] = enemyDB.Sum('BASE', enemyCfg, `${damageType}DamageConvertTo${damageTypeTo}`);
          conversions.totalSkill = conversions.totalSkill + conversions[`${damageTypeTo}skill`];
          conversions.total = conversions.total + conversions[damageTypeTo];
        }
        // Cap the amount of conversion to 100%
        if (conversions.totalSkill > 100) {
          const mult = 100 / conversions.totalSkill;
          conversions.totalSkill = conversions.totalSkill * mult;
          conversions.total = 0;
          for (const damageTypeTo of dmgTypeList) {
            conversions[`${damageTypeTo}skill`] = conversions[`${damageTypeTo}skill`] * mult;
            conversions[damageTypeTo] = 0;
          }
        } else if (conversions.total + conversions.totalSkill > 100) {
          const mult = (100 - conversions.totalSkill) / conversions.total;
          conversions.total = conversions.total * mult;
          for (const damageTypeTo of dmgTypeList) {
            conversions[damageTypeTo] = conversions[damageTypeTo] * mult;
          }
        }
        conversionTotal = conversions.total + conversions.totalSkill;
        // Calculate the amount converted/gained as
        for (const damageTypeTo of dmgTypeList) {
          const gainAsPercent = (enemyDB.Sum('BASE', enemyCfg, `${damageType}DamageGainAs${damageTypeTo}`, `DamageGainAs${damageTypeTo}`) + conversions[`${damageTypeTo}skill`] + conversions[damageTypeTo]) / 100;
          if (gainAsPercent > 0) {
            enemyDamageConversion[damageTypeTo] = enemyDamageConversion[damageTypeTo] ?? {};
            enemyDamageConversion[damageTypeTo][damageType] = enemyDamage * gainAsPercent;
          }
        }
      }

      enemyOverwhelm = enemyOverwhelm + enemyDB.Sum('BASE', undefined, 'PhysicalOverwhelm') + modDB.Sum('BASE', undefined, 'EnemyPhysicalOverwhelm');

      output[`${damageType}EnemyPen`] = enemyPen;
      output[`${damageType}EnemyDamageMult`] = enemyDamageMult;
      output[`${damageType}EnemyOverwhelm`] = enemyOverwhelm;
      output.totalEnemyDamageIn = output.totalEnemyDamageIn + enemyDamage;
      output[`${damageType}EnemyDamage`] = enemyDamage * (1 - conversionTotal / 100) * enemyDamageMult * output.EnemyCritEffect;
      let conversionExtra = -enemyDamage * enemyDamageMult * output.EnemyCritEffect + output[`${damageType}EnemyDamage`];
      if (enemyDamageConversion[damageType]) {
        for (const [damageTypeFrom, enemyDamage] of pairs(enemyDamageConversion[damageType])) {
          const enemyDamageMult = calcLib.mod(enemyDB, undefined, 'Damage', `${damageType}Damage`, `${damageTypeFrom}Damage`, ...(isElemental[damageType] ? ['ElementalDamage'] : []), ...(isElemental[damageTypeFrom] ? ['ElementalDamage'] : [])); // missing taunt from allies
          output[`${damageType}EnemyDamage`] = output[`${damageType}EnemyDamage`] + enemyDamage * enemyDamageMult * output.EnemyCritEffect;
          conversionExtra = conversionExtra + enemyDamage * enemyDamageMult * output.EnemyCritEffect;
        }
      }
      output.totalEnemyDamage = output.totalEnemyDamage + output[`${damageType}EnemyDamage`];
      if (breakdown) {
        breakdown[`${damageType}EnemyDamage`] = [
          s_format('from %s: %d', sourceStr, enemyDamage),
          s_format('* %.2f (modifiers to enemy damage)', enemyDamageMult),
          s_format('* %.3f (enemy crit effect)', output.EnemyCritEffect),
        ];
        if (conversionExtra !== 0) {
          breakdown[`${damageType}EnemyDamage`].push(s_format('%s %d (enemy damage conversion)', conversionExtra > 0 ? '+' : '-', conversionExtra >= 0 ? conversionExtra : -conversionExtra));
        }
        breakdown[`${damageType}EnemyDamage`].push(s_format('= %d', output[`${damageType}EnemyDamage`]));
        breakdown.totalEnemyDamage.rowList.push({
          type: s_format('%s', damageType),
          value: s_format('%d', enemyDamage),
          mult: s_format('%.2f', enemyDamageMult),
          crit: s_format('%.2f', output.EnemyCritEffect),
          convMult: s_format('%s%d', conversionExtra > 0 ? '+' : (conversionExtra < 0 ? '-' : ''), conversionExtra >= 0 ? conversionExtra : -conversionExtra),
          final: s_format('%d', output[`${damageType}EnemyDamage`]),
          from: s_format('%s', sourceStr),
        });
      }
    }
  }

  // Damage Taken as
  {
    actor.damageShiftTable = wipeTable(actor.damageShiftTable);
    actor.damageOverTimeShiftTable = wipeTable(actor.damageOverTimeShiftTable);
    for (const damageType of dmgTypeList) {
      // Build damage shift tables
      const shiftTable: any = {};
      const dotShiftTable: any = {};
      let destTotal = 0;
      let dotDestinationTotal = 0;
      for (const destType of dmgTypeList) {
        if (destType !== damageType) {
          dotShiftTable[destType] = modDB.Sum('BASE', undefined, `${damageType}DamageTakenAs${destType}`, ...(isElemental[damageType] ? [`ElementalDamageTakenAs${destType}`] : []));
          dotDestinationTotal = dotDestinationTotal + dotShiftTable[destType];
          shiftTable[destType] = dotShiftTable[destType] + modDB.Sum('BASE', undefined, `${damageType}DamageFromHitsTakenAs${destType}`, ...(isElemental[damageType] ? [`ElementalDamageFromHitsTakenAs${destType}`] : []));
          destTotal = destTotal + shiftTable[destType];
        }
      }
      dotShiftTable[damageType] = m_max(100 - dotDestinationTotal, 0);
      actor.damageOverTimeShiftTable[damageType] = dotShiftTable;
      shiftTable[damageType] = m_max(100 - destTotal, 0);
      actor.damageShiftTable[damageType] = shiftTable;

      // add same type damage
      output[`${damageType}TakenDamage`] = output[`${damageType}EnemyDamage`] * actor.damageShiftTable[damageType][damageType] / 100;
      if (breakdown) {
        breakdown[`${damageType}TakenDamage`] = {
          label: 'Taken',
          rowList: [],
          colList: [
            { label: 'Type', key: 'type' },
            { label: 'Value', key: 'value' },
          ],
        };
        breakdown[`${damageType}TakenDamage`].rowList.push({
          type: s_format('%s', damageType),
          value: s_format('%d', output[`${damageType}TakenDamage`]),
        });
      }
    }
    // converted damage types
    for (const damageType of dmgTypeList) {
      for (const damageConvertedType of dmgTypeList) {
        if (damageType !== damageConvertedType) {
          const damage = output[`${damageType}EnemyDamage`] * actor.damageShiftTable[damageType][damageConvertedType] / 100;
          output[`${damageConvertedType}TakenDamage`] = output[`${damageConvertedType}TakenDamage`] + damage;
          if (breakdown && damage > 0) {
            breakdown[`${damageConvertedType}TakenDamage`].rowList.push({
              type: s_format('%s', damageType),
              value: s_format('%d', damage),
            });
          }
        }
      }
    }
    // total
    output.totalTakenDamage = 0;
    if (breakdown) {
      breakdown.totalTakenDamage = {
        label: 'Total damage taken from the enemy after taken as',
        rowList: [],
        colList: [
          { label: 'Type', key: 'type' },
          { label: 'Value', key: 'value' },
        ],
      };
    }
    for (const damageType of dmgTypeList) {
      output.totalTakenDamage = output.totalTakenDamage + output[`${damageType}TakenDamage`];
      if (breakdown) {
        breakdown.totalTakenDamage.rowList.push({
          type: s_format('%s', damageType),
          value: s_format('%d', output[`${damageType}TakenDamage`]),
        });
      }
    }
  }

  // Damage taken multipliers/Degen calculations
  output.AnyTakenReflect = false;
  for (const damageType of dmgTypeList) {
    let baseTakenInc = modDB.Sum('INC', undefined, 'DamageTaken', `${damageType}DamageTaken`);
    let baseTakenMore = modDB.More(undefined, 'DamageTaken', `${damageType}DamageTaken`);
    if (isElemental[damageType]) {
      baseTakenInc = baseTakenInc + modDB.Sum('INC', undefined, 'ElementalDamageTaken');
      baseTakenMore = baseTakenMore * modDB.More(undefined, 'ElementalDamageTaken');
    }
    { // Hit
      let takenInc = baseTakenInc + modDB.Sum('INC', undefined, 'DamageTakenWhenHit', `${damageType}DamageTakenWhenHit`);
      let takenMore = baseTakenMore * modDB.More(undefined, 'DamageTakenWhenHit', `${damageType}DamageTakenWhenHit`);
      if (isElemental[damageType]) {
        takenInc = takenInc + modDB.Sum('INC', undefined, 'ElementalDamageTakenWhenHit');
        takenMore = takenMore * modDB.More(undefined, 'ElementalDamageTakenWhenHit');
      }
      output[`${damageType}TakenHitMult`] = m_max((1 + takenInc / 100) * takenMore, 0);

      for (const hitType of hitSourceList) {
        const baseTakenIncType = takenInc + modDB.Sum('INC', undefined, `${hitType}DamageTaken`);
        const baseTakenMoreType = takenMore * modDB.More(undefined, `${hitType}DamageTaken`);
        output[`${hitType}TakenHitMult`] = m_max((1 + baseTakenIncType / 100) * baseTakenMoreType, 0);
        output[`${damageType}${hitType}TakenHitMult`] = output[`${hitType}TakenHitMult`];
      }
      {
        // Reflect
        takenInc = takenInc + modDB.Sum('INC', undefined, 'ReflectedDamageTaken', `${damageType}ReflectedDamageTaken`);
        takenMore = takenMore * modDB.More(undefined, 'ReflectedDamageTaken', `${damageType}ReflectedDamageTaken`);
        if (isElemental[damageType]) {
          takenInc = takenInc + modDB.Sum('INC', undefined, 'ElementalReflectedDamageTaken');
          takenMore = takenMore * modDB.More(undefined, 'ElementalReflectedDamageTaken');
        }
        output[`${damageType}TakenReflect`] = m_max((1 + takenInc / 100) * takenMore, 0);
        if (output[`${damageType}TakenReflect`] !== output[`${damageType}TakenHitMult`]) {
          output.AnyTakenReflect = false; // true --this needs a rework as well
        }
      }
    }
    { // Dot
      let takenInc = baseTakenInc + modDB.Sum('INC', undefined, 'DamageTakenOverTime', `${damageType}DamageTakenOverTime`);
      let takenMore = baseTakenMore * modDB.More(undefined, 'DamageTakenOverTime', `${damageType}DamageTakenOverTime`);
      if (isElemental[damageType]) {
        takenInc = takenInc + modDB.Sum('INC', undefined, 'ElementalDamageTakenOverTime');
        takenMore = takenMore * modDB.More(undefined, 'ElementalDamageTakenOverTime');
      }
      const resist = modDB.Flag(undefined, `SelfIgnore${damageType}Resistance`) ? 0 : output[`${damageType}ResistOverTime`] ?? output[`${damageType}Resist`];
      const reduction = modDB.Flag(undefined, `SelfIgnoreBase${damageType}DamageReduction`) ? 0 : output[`Base${damageType}DamageReduction`];
      output[`${damageType}TakenDotMult`] = m_max((1 - resist / 100) * (1 - reduction / 100) * (1 + takenInc / 100) * takenMore, 0);
      if (breakdown) {
        breakdown[`${damageType}TakenDotMult`] = [];
        breakdown.multiChain(breakdown[`${damageType}TakenDotMult`], withFields([
          ['%.2f ^8(resistance)', 1 - resist / 100],
          ['%.2f ^8(%s damage reduction)', 1 - reduction / 100, damageType.toLowerCase()],
          ['%.2f ^8(increased/reduced damage taken)', 1 + takenInc / 100],
          ['%.2f ^8(more/less damage taken)', takenMore],
        ], {
          label: 'DoT Multiplier:',
          total: s_format('= %.2f', output[`${damageType}TakenDotMult`]),
        }));
      }
    }
  }

  // Incoming hit damage multipliers
  output.totalTakenHit = 0;
  if (breakdown) {
    breakdown.totalTakenHit = withFields([], {
      label: 'Total damage taken after mitigation',
      rowList: [],
      colList: [
        { label: 'Type', key: 'type' },
        { label: 'Incoming', key: 'incoming' },
        { label: 'Mult', key: 'mult' },
        { label: 'Value', key: 'value' },
      ],
    });
  }
  const enemyImpaleChance = (enemyDB.Sum('BASE', { flags: ((damageCategoryConfig === 'Melee' || damageCategoryConfig === 'Projectile' || damageCategoryConfig === 'Average') ? ModFlag.Attack : undefined) ?? 0n, keywordFlags: 0n }, 'ImpaleChance') ?? 0) * (damageCategoryConfig === 'Average' ? 0.5 : 1) * (1 - (output.ImpaleAvoidChance ?? 0));
  for (const damageType of dmgTypeList) {
    // Calculate incoming damage multiplier
    const resist = modDB.Flag(undefined, `SelfIgnore${damageType}Resistance`) ? 0 : output[`${damageType}ResistWhenHit`] ?? output[`${damageType}Resist`];
    const reduction = modDB.Flag(undefined, `SelfIgnoreBase${damageType}DamageReduction`) ? 0 : output[`Base${damageType}DamageReductionWhenHit`] ?? output[`Base${damageType}DamageReduction`];
    const enemyPen = modDB.Flag(undefined, `SelfIgnore${damageType}Resistance`, `EnemyCannotPen${damageType}Resistance`) ? 0 : output[`${damageType}EnemyPen`];
    const enemyOverwhelm = modDB.Flag(undefined, `SelfIgnore${damageType}DamageReduction`) ? 0 : output[`${damageType}EnemyOverwhelm`];
    const damage = output[`${damageType}TakenDamage`];
    let impaleDamage = (enemyImpaleChance > 0 ? (damageType === 'Physical' ? (damage * data.misc.ImpaleStoredDamageBase) : 0) : undefined) ?? 0;

    // armour/PDR calculations
    let armourReduct = 0;
    let impaleArmourReduct = 0;
    let percentOfArmourApplies = 0;
    if (!modDB.Flag(undefined, `ArmourDoesNotApplyTo${damageType}DamageTaken`)) {
      percentOfArmourApplies = modDB.Sum('BASE', undefined, `ArmourAppliesTo${damageType}DamageTaken`);
    }
    if (isElemental[damageType] && !modDB.Flag(undefined, 'ArmourDoesNotApplyToElementalDamageTaken')) {
      percentOfArmourApplies = percentOfArmourApplies + modDB.Sum('BASE', undefined, 'ArmourAppliesToElementalDamageTaken');
    }
    let effectiveAppliedArmour = (output.Armour * percentOfArmourApplies / 100) * (1 + output.ArmourDefense);
    const effectiveArmourFromArmour = effectiveAppliedArmour;
    const effectiveArmourFromOther: any = {};
    const percentOfEvasionApplies = !modDB.Flag(undefined, `EvasionDoesNotApplyTo${damageType}DamageTaken`) ? modDB.Sum('BASE', undefined, `EvasionAppliesTo${damageType}DamageTaken`) : 0;
    const percentOfEnergyShieldApplies = !modDB.Flag(undefined, `EnergyShieldDoesNotApplyTo${damageType}DamageTaken`) ? modDB.Sum('BASE', undefined, `EnergyShieldAppliesTo${damageType}DamageTaken`) : 0;
    if (percentOfEvasionApplies > 0) {
      effectiveArmourFromOther.Evasion = m_max(output.Evasion * percentOfEvasionApplies / 100, 0);
    }
    if (percentOfEnergyShieldApplies > 0) {
      effectiveArmourFromOther.EnergyShield = m_max(output.EnergyShield * percentOfEnergyShieldApplies / 100, 0);
    }
    const mapArmourFromOther: any = {
      EnergyShield: percentOfEnergyShieldApplies,
      Evasion: percentOfEvasionApplies,
    };
    for (const [source, amount] of pairs(effectiveArmourFromOther)) {
      // should this be done BEFORE percentOfArmourApplies and ArmourDefense is used? Probably needs GGG confirmation
      effectiveAppliedArmour = effectiveAppliedArmour + amount;
    }

    const resMult = 1 - (resist > 0 ? m_max(resist - enemyPen, 0) : resist) / 100;
    let reductMult = 1;
    let takenFlat = modDB.Sum('BASE', undefined, 'DamageTaken', `${damageType}DamageTaken`, 'DamageTakenWhenHit', `${damageType}DamageTakenWhenHit`);
    if (damageCategoryConfig === 'Melee' || damageCategoryConfig === 'Projectile') {
      takenFlat = takenFlat + modDB.Sum('BASE', undefined, 'DamageTakenFromAttacks', `${damageType}DamageTakenFromAttacks`, `${damageType}DamageTakenFrom${damageCategoryConfig}Attacks`);
    } else if (damageCategoryConfig === 'Spell' || damageCategoryConfig === 'SpellProjectile') {
      takenFlat = takenFlat + modDB.Sum('BASE', undefined, 'DamageTakenFromSpells', `${damageType}DamageTakenFromSpells`, `${damageType}DamageTakenFromSpellProjectiles`);
    } else if (damageCategoryConfig === 'Average') {
      takenFlat = takenFlat + modDB.Sum('BASE', undefined, 'DamageTakenFromAttacks', `${damageType}DamageTakenFromAttacks`) / 2 + modDB.Sum('BASE', undefined, `${damageType}DamageTakenFromProjectileAttacks`) / 4 + modDB.Sum('BASE', undefined, 'DamageTakenFromSpells', `${damageType}DamageTakenFromSpells`) / 2 + modDB.Sum('BASE', undefined, 'DamageTakenFromSpellProjectiles', `${damageType}DamageTakenFromSpellProjectiles`) / 4;
    }
    output[`${damageType}takenFlat`] = takenFlat;
    if (effectiveAppliedArmour > 0) {
      armourReduct = armourReduction(effectiveAppliedArmour, damage);
      armourReduct = m_min(output[`${damageType}DamageReductionMax`], armourReduct);
      if (impaleDamage > 0) {
        impaleArmourReduct = m_min(output[`${damageType}DamageReductionMax`], armourReduction(effectiveAppliedArmour, impaleDamage));
      }
    }
    const totalReduct = m_min(output[`${damageType}DamageReductionMax`], armourReduct + reduction);
    reductMult = 1 - m_max(m_min(output[`${damageType}DamageReductionMax`], totalReduct - enemyOverwhelm), 0) / 100;
    output[`${damageType}DamageReduction`] = 100 - reductMult * 100;
    if (impaleDamage > 0) {
      impaleDamage = impaleDamage * resMult * (1 - m_max(m_min(output[`${damageType}DamageReductionMax`], m_min(output[`${damageType}DamageReductionMax`], impaleArmourReduct + reduction) - enemyOverwhelm), 0) / 100);
      impaleDamage = impaleDamage * enemyImpaleChance / 100 * 5 * output[`${damageType}TakenReflect`];
    }
    if (breakdown) {
      breakdown[`${damageType}DamageReduction`] = [];
      if (armourReduct !== 0) {
        if ((percentOfArmourApplies !== (damageType === 'Physical' ? 100 : 0)) && (percentOfArmourApplies > 0)) {
          breakdown[`${damageType}DamageReduction`].push(s_format('%d%% percent of Armour applies', percentOfArmourApplies));
          breakdown[`${damageType}DamageReduction`].push(s_format('Armour contributing to reduction: %d', effectiveArmourFromArmour));
        }
        if (effectiveArmourFromArmour === effectiveAppliedArmour) {
          breakdown[`${damageType}DamageReduction`].push(s_format('Reduction from Armour: %d%%', armourReduct));
        } else {
          for (const [source, amount] of pairs(effectiveArmourFromOther)) {
            const label = source.replace(/([a-z])([A-Z])/g, '$1 $2');
            breakdown[`${damageType}DamageReduction`].push(s_format('%d%% percent of %s applies', mapArmourFromOther[source], label));
            breakdown[`${damageType}DamageReduction`].push(s_format('%s contributing to reduction: %d', label, amount));
          }
          breakdown[`${damageType}DamageReduction`].push(s_format('Combined Defence used for reduction: %d', effectiveAppliedArmour));
          breakdown[`${damageType}DamageReduction`].push(s_format('Reduction from combined Defence: %d%%', armourReduct));
        }
        if (resMult !== 1) {
          breakdown[`${damageType}DamageReduction`].push(s_format('Enemy Hit Damage After Resistance: %d ^8(total incoming damage)', damage * resMult));
        } else {
          breakdown[`${damageType}DamageReduction`].push(s_format('Enemy Hit Damage: %d ^8(total incoming damage)', damage));
        }
        breakdown[`${damageType}DamageReduction`].graph = {
          baseDR: reduction,
          maxDR: output[`${damageType}DamageReductionMax`],
          overwhelm: enemyOverwhelm,
          armour: effectiveAppliedArmour,
          configHit: damage,
        };
      }
      if (reduction !== 0) {
        breakdown[`${damageType}DamageReduction`].push(s_format('Base %s Damage Reduction: %d%%', damageType, reduction));
      }
      if (enemyOverwhelm !== 0) {
        breakdown[`${damageType}DamageReduction`].push(s_format('Enemy Overwhelm %s Damage: %d%%', damageType, enemyOverwhelm));
      }
      if ((armourReduct !== 0 ? 1 : 0) + (reduction !== 0 ? 1 : 0) + (enemyOverwhelm !== 0 ? 1 : 0) >= 2) {
        breakdown[`${damageType}DamageReduction`].push(s_format('Total %s Damage Reduction: %d%%', damageType, 100 - reductMult * 100));
      }
    }
    let takenMult = output[`${damageType}TakenHitMult`];
    let spellSuppressMult = 1;
    if (damageCategoryConfig === 'Melee' || damageCategoryConfig === 'Projectile') {
      takenMult = output[`${damageType}AttackTakenHitMult`];
    } else if (damageCategoryConfig === 'Spell' || damageCategoryConfig === 'SpellProjectile') {
      takenMult = output[`${damageType}SpellTakenHitMult`];
      spellSuppressMult = output.EffectiveSpellSuppressionChance === 100 ? (1 - output.SpellSuppressionEffect / 100) : 1;
    } else if (damageCategoryConfig === 'Average') {
      takenMult = (output[`${damageType}SpellTakenHitMult`] + output[`${damageType}AttackTakenHitMult`]) / 2;
      spellSuppressMult = output.EffectiveSpellSuppressionChance === 100 ? (1 - output.SpellSuppressionEffect / 100 / 2) : 1;
    }
    const deflectMulti = output.DeflectChance === 100 ? (1 - output.DeflectEffect / 100) : 1;
    output[`${damageType}EffectiveAppliedArmour`] = effectiveAppliedArmour;
    output[`${damageType}ResistTakenHitMulti`] = resMult;
    const afterReductionMulti = takenMult * spellSuppressMult * deflectMulti;
    output[`${damageType}AfterReductionTakenHitMulti`] = afterReductionMulti;
    const baseMult = resMult * reductMult;
    output[`${damageType}BaseTakenHitMult`] = baseMult * afterReductionMulti;
    const takenMultReflect = output[`${damageType}TakenReflect`];
    const finalReflect = baseMult * takenMultReflect;
    output[`${damageType}TakenHit`] = m_max(damage * baseMult + takenFlat, 0) * afterReductionMulti + impaleDamage;
    output[`${damageType}TakenHitMult`] = (damage > 0) ? (output[`${damageType}TakenHit`] / damage) : 0;
    output.totalTakenHit = output.totalTakenHit + output[`${damageType}TakenHit`];
    if (output.AnyTakenReflect) {
      output[`${damageType}TakenReflectMult`] = finalReflect;
    }
    if (breakdown) {
      breakdown[`${damageType}TakenHitMult`] = [];
      if (reduction !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('Base %s Damage Taken: %.2f', damageType, 1 - reduction / 100));
      }
      if (armourReduct !== 0) {
        if ((percentOfArmourApplies !== (damageType === 'Physical' ? 100 : 0)) && (percentOfArmourApplies > 0)) {
          breakdown[`${damageType}TakenHitMult`].push(s_format('%d%% percent of Armour applies', percentOfArmourApplies));
        }
        if (effectiveArmourFromArmour === effectiveAppliedArmour) {
          breakdown[`${damageType}TakenHitMult`].push(s_format('Reduction from Armour: %.2f', 1 - armourReduct / 100));
        } else {
          if (effectiveArmourFromArmour > 0) {
            breakdown[`${damageType}TakenHitMult`].push(s_format('Armour contributing to reduction: %d', effectiveArmourFromArmour));
          }
          for (const [source, amount] of pairs(effectiveArmourFromOther)) {
            const label = source.replace(/([a-z])([A-Z])/g, '$1 $2');
            breakdown[`${damageType}TakenHitMult`].push(s_format('%d%% percent of %s applies', mapArmourFromOther[source], label));
            breakdown[`${damageType}TakenHitMult`].push(s_format('%s contributing to reduction: %d', label, amount));
          }
          breakdown[`${damageType}TakenHitMult`].push(s_format('Combined Defence used for reduction: %d', effectiveAppliedArmour));
          breakdown[`${damageType}TakenHitMult`].push(s_format('Reduction from combined Defence: %.2f', 1 - armourReduct / 100));
        }
      }
      if (enemyOverwhelm !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('+ Enemy Overwhelm %s Damage: %.2f', damageType, enemyOverwhelm / 100));
      }
      if (reduction !== 0 || armourReduct !== 0 || enemyOverwhelm !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('= %.2f', reductMult));
      }
      if (resist !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('Resistance: %.2f', 1 - resist / 100));
      }
      if (enemyPen !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('+ Enemy Pen: %.2f', enemyPen / 100));
      }
      if (resist <= 0 && enemyPen !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('= %.2f ^8(Negative resistance unaffected by penetration)', resMult));
      } else if ((resist - enemyPen) < 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('= %.2f ^8(Penetration cannot bring resistances below 0)', resMult));
      } else if (resist !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('= %.2f', resMult));
      }
      if (resMult !== 1 && reductMult !== 1) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('%.2f x %.2f = %.3f', resMult, reductMult, baseMult));
      }
      if (takenFlat !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('+ Flat: %d', takenFlat));
      }
      if (takenMult !== 1) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('x Taken: %.3f', takenMult));
      }
      if (spellSuppressMult !== 1) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('x Spell Suppression: %.3f', spellSuppressMult));
      }
      if (deflectMulti !== 1) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('x Deflection: %.3f', deflectMulti));
      }
      if (impaleDamage !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('+ Impale: %.1f', impaleDamage));
      }
      if (takenFlat !== 0 || afterReductionMulti !== 1 || impaleDamage !== 0) {
        breakdown[`${damageType}TakenHitMult`].push(s_format('= %.3f', output[`${damageType}TakenHitMult`]));
      }
      if (output.AnyTakenReflect) {
        breakdown[`${damageType}TakenReflectMult`] = [
          s_format('Resistance: %.3f', 1 - resist / 100),
        ];
        if (enemyPen > 0) {
          breakdown[`${damageType}TakenReflectMult`].push(s_format('Enemy Pen: %.2f', enemyPen));
        }
        breakdown[`${damageType}TakenReflectMult`].push(s_format('Taken: %.3f', takenMultReflect));
        breakdown[`${damageType}TakenReflectMult`].push(s_format('= %.3f', finalReflect));
      }
    }
  }

  // stun
  {
    let stunThresholdBase = 0;
    let stunThresholdSource: any;
    if (modDB.Flag(undefined, 'StunThresholdBasedOnEnergyShieldInsteadOfLife')) {
      const stunThresholdMult = modDB.Sum('BASE', undefined, 'StunThresholdEnergyShieldPercent');
      stunThresholdBase = output.EnergyShield * stunThresholdMult / 100;
      stunThresholdSource = `${stunThresholdMult}% of Energy Shield`;
    } else if (modDB.Flag(undefined, 'StunThresholdBasedOnManaInsteadOfLife')) {
      const stunThresholdMult = modDB.Sum('BASE', undefined, 'StunThresholdManaPercent');
      stunThresholdBase = output.Mana * stunThresholdMult / 100;
      stunThresholdSource = `${stunThresholdMult}% of Mana`;
    } else if (output.ChaosInoculation) {
      stunThresholdBase = output.LifeBeforeChaosInoculation;
      stunThresholdSource = 'Life before Chaos Inoculation';
    } else {
      stunThresholdBase = output.Life;
      stunThresholdSource = 'Life';
    }
    const useMana = modDB.Flag(undefined, 'IndomitableWill');
    const pool = (useMana ? output.Mana : undefined) ?? output.EnergyShield;
    const percent = modDB.Sum('BASE', undefined, 'StunThresholdFromEnergyShield');
    const stunThresholdESBase = Math.floor(pool * percent / 100);
    const StunThresholdInc = 1 + modDB.Sum('INC', undefined, 'StunThreshold') / 100;
    const StunThresholdMore = modDB.More(undefined, 'StunThreshold');
    const StunThresholdModBase = modDB.Sum('BASE', undefined, 'StunThreshold');
    output.StunThreshold = (stunThresholdBase + StunThresholdModBase + stunThresholdESBase) * StunThresholdInc * StunThresholdMore;

    let notAvoidChance = modDB.Flag(undefined, 'StunImmune') ? 0 : 100 - m_min(modDB.Sum('BASE', undefined, 'AvoidStun'), 100);
    if (output.EnergyShield > output.totalTakenHit && !env.modDB.Flag(undefined, 'EnergyShieldProtectsMana')) {
      notAvoidChance = notAvoidChance * 0.5;
    }
    output.StunAvoidChance = 100 - notAvoidChance;

    if (breakdown) {
      breakdown.StunThreshold = [s_format('%d ^8(base from %s)', stunThresholdBase, stunThresholdSource)];
      for (const source of ['Tree', 'Item', 'Skill']) {
        const sourceVal = modDB.Sum('BASE', { source: source }, 'StunThreshold');
        if (sourceVal > 0) {
          breakdown.StunThreshold.push(s_format('+ %d ^8(base from %s)', sourceVal, source));
        }
      }
      if (percent !== 0) {
        breakdown.StunThreshold.push(s_format('+ %d ^8(%g%% of %g %s, rounded down)', stunThresholdESBase, percent, pool, useMana ? 'Mana' : 'Energy Shield'));
      }
      if (StunThresholdInc !== 1) {
        breakdown.StunThreshold.push(s_format('* %.2f ^8(increased threshold)', StunThresholdInc));
      }
      if (StunThresholdMore !== 1) {
        breakdown.StunThreshold.push(s_format('* %.2f ^8(more threshold)', StunThresholdMore));
      }
      if (StunThresholdInc !== 1 || StunThresholdMore !== 1) {
        breakdown.StunThreshold.push(s_format('= %d', output.StunThreshold));
      }
      breakdown.StunAvoidChance = [
        `${colorCodes.CUSTOM}NOTE: Having any energy shield when the hit occurs grants 50% chance to avoid stun.`,
        `${colorCodes.CUSTOM}POB only applies this modifier when ES > Total incoming damage.`,
      ];
    }
    if (output.StunAvoidChance >= 100) {
      output.StunDuration = 0;
      output.BlockDuration = 0;
      if (breakdown) {
        breakdown.StunDuration = ['Cannot be Stunned'];
        breakdown.BlockDuration = ['Cannot be Stunned'];
      }
    } else {
      const stunDuration = 1 + modDB.Sum('INC', undefined, 'StunDuration') / 100;
      const baseStunDuration = (actor === env.minion ? (modDB.Override(undefined, 'StunDuration') ?? data.misc.MinionBaseStunDuration) : undefined) ?? data.misc.StunBaseDuration;
      const stunRecovery = 1 + modDB.Sum('INC', undefined, 'StunRecovery') / 100;
      const stunAndBlockRecovery = 1 + modDB.Sum('INC', undefined, 'StunRecovery', 'BlockRecovery') / 100;
      output.StunDuration = Math.ceil(baseStunDuration * stunDuration / stunRecovery * data.misc.ServerTickRate) / data.misc.ServerTickRate;
      output.BlockDuration = Math.ceil(baseStunDuration * stunDuration / stunAndBlockRecovery * data.misc.ServerTickRate) / data.misc.ServerTickRate;
      if (breakdown) {
        breakdown.StunDuration = [s_format('%.2fs ^8(base)', baseStunDuration)];
        breakdown.BlockDuration = [s_format('%.2fs ^8(base)', baseStunDuration)];
        if (stunDuration !== 1) {
          breakdown.StunDuration.push(s_format('* %.2f ^8(increased duration)', stunDuration));
          breakdown.BlockDuration.push(s_format('* %.2f ^8(increased duration)', stunDuration));
        }
        if (stunRecovery !== 1) {
          breakdown.StunDuration.push(s_format('/ %.2f ^8(increased/reduced recovery)', stunRecovery));
        }
        if (stunAndBlockRecovery !== 1) {
          breakdown.BlockDuration.push(s_format('/ %.2f ^8(increased/reduced block recovery)', stunAndBlockRecovery));
        }
        breakdown.StunDuration.push(s_format('rounded up to nearest server tick'));
        breakdown.StunDuration.push(s_format('= %.2fs', output.StunDuration));

        breakdown.BlockDuration.push(s_format('rounded up to nearest server tick'));
        breakdown.BlockDuration.push(s_format('= %.2fs', output.BlockDuration));
      }
    }
    output.InterruptStunAvoidChance = m_min(modDB.Sum('BASE', undefined, 'AvoidInterruptStun'), 100);
    let effectiveEnemyDamage = output.totalTakenHit + output.PhysicalTakenHit * 0.25;
    if (damageCategoryConfig !== 'Average') {
      effectiveEnemyDamage = effectiveEnemyDamage * data.misc.PhysicalStunMult * (1 + data.misc.MeleeStunMult * 3) / 4;
    } else if (damageCategoryConfig !== 'Melee') {
      effectiveEnemyDamage = effectiveEnemyDamage * data.misc.PhysicalStunMult;
    }
    const baseStunChance = m_min(data.misc.StunBaseMult * effectiveEnemyDamage / output.StunThreshold, 100);
    output.SelfStunChance = (baseStunChance >= data.misc.MinStunChanceNeeded ? baseStunChance : 0) * notAvoidChance / 100;
    if (breakdown) {
      breakdown.SelfStunChance = [
        s_format('%d%% ^8(stun multiplier)', data.misc.StunBaseMult),
        s_format('* %.1f ^8(effective enemy stun damage)', effectiveEnemyDamage),
        s_format('/ %d ^8(stun threshold)', output.StunThreshold),
      ];
      if (baseStunChance < data.misc.MinStunChanceNeeded) {
        breakdown.SelfStunChance.push(s_format('= %.2f%%', baseStunChance));
        breakdown.SelfStunChance.push(s_format('Stun Chance has to be at least %d%% to stun.', data.misc.MinStunChanceNeeded));
      } else {
        if (notAvoidChance !== 100) {
          breakdown.SelfStunChance.push(s_format('* %.2f ^8(1 - chance to avoid stun)', notAvoidChance / 100));
        }
        breakdown.SelfStunChance.push(s_format('= %.2f%%', output.SelfStunChance));
      }
    }
  }

  // Life Recoverable
  output.LifeRecoverable = output.LifeUnreserved;
  if (env.configInput.conditionLowLife) {
    output.LifeRecoverable = m_min(output.Life * (output.LowLifePercentage ?? data.misc.LowPoolThreshold) / 100, output.LifeUnreserved);
    if (output.LifeRecoverable < output.LifeUnreserved) {
      output.CappingLife = true;
    }
  }

  // Dissolution of the flesh life pool change
  if (modDB.Flag(undefined, 'DamageInsteadReservesLife')) {
    output.LifeRecoverable = (output.LifeCancellableReservation / 100) * output.Life;
  }

  output.LifeRecoverable = m_max(output.LifeRecoverable, 1);

  // Prevented life loss taken over 4 seconds (and Petrified Blood)
  {
    const recoverable = output.LifeRecoverable;
    const preventedLifeLoss = m_min(modDB.Sum('BASE', undefined, 'LifeLossPrevented'), 100);
    output.preventedLifeLoss = preventedLifeLoss;
    const initialLifeLossBelowHalfPrevented = modDB.Sum('BASE', undefined, 'LifeLossBelowHalfPrevented');
    output.preventedLifeLossBelowHalf = (1 - output.preventedLifeLoss / 100) * initialLifeLossBelowHalfPrevented;
    let portionLife = 1;
    if (!env.configInput.conditionLowLife) {
      // portion of life that is lowlife
      portionLife = m_min(output.Life * 0.5 / recoverable, 1);
      output.preventedLifeLossTotal = output.preventedLifeLoss + output.preventedLifeLossBelowHalf * portionLife;
    } else {
      output.preventedLifeLossTotal = output.preventedLifeLoss + output.preventedLifeLossBelowHalf;
    }
    output.LifeHitPool = calcLifeHitPoolWithLossPrevention(recoverable, output.Life, preventedLifeLoss, initialLifeLossBelowHalfPrevented);

    if (breakdown) {
      breakdown.preventedLifeLossTotal = [
        s_format('Total life protected:'),
      ];
      if (output.preventedLifeLoss !== 0) {
        breakdown.preventedLifeLossTotal.push(s_format('%.2f ^8(portion taken over 4 seconds instead)', output.preventedLifeLoss / 100));
      }
      if (output.preventedLifeLossBelowHalf !== 0) {
        if (portionLife !== 1) {
          if (output.preventedLifeLoss !== 0) {
            breakdown.preventedLifeLossTotal.push(s_format(''));
          }
          breakdown.preventedLifeLossTotal.push(s_format('%s%.2f ^8(initial portion taken by petrified blood)', output.preventedLifeLoss !== 0 ? '+ ' : '', initialLifeLossBelowHalfPrevented / 100));
          if (output.preventedLifeLoss !== 0) {
            breakdown.preventedLifeLossTotal.push(s_format('* %.2f ^8(portion not already taken over time)', 1 - output.preventedLifeLoss / 100));
          }
          breakdown.preventedLifeLossTotal.push(s_format('* %.2f ^8(portion of life on low life)', portionLife));
          breakdown.preventedLifeLossTotal.push(s_format('= %.2f ^8(final portion taken by petrified blood)', output.preventedLifeLossBelowHalf * portionLife / 100));
          breakdown.preventedLifeLossTotal.push(s_format(''));
        } else {
          breakdown.preventedLifeLossTotal.push(s_format('%s%.2f ^8(%s taken by petrified blood)', output.preventedLifeLoss !== 0 ? '+ ' : '', initialLifeLossBelowHalfPrevented / 100, output.preventedLifeLoss !== 0 ? 'initial portion' : 'portion'));
          if (output.preventedLifeLoss !== 0) {
            breakdown.preventedLifeLossTotal.push(s_format('* %.2f ^8(portion not already taken over time)', 1 - output.preventedLifeLoss / 100));
            breakdown.preventedLifeLossTotal.push(s_format('= %.2f ^8(final portion taken by petrified blood)', output.preventedLifeLossBelowHalf / 100));
          }
        }
      }
      breakdown.preventedLifeLossTotal.push(s_format('%.2f ^8(portion taken from life)', 1 - output.preventedLifeLossTotal / 100));
    }
  }

  // Energy Shield bypass
  output.AnyBypass = false;
  output.MinimumBypass = 100;
  for (const damageType of dmgTypeList) {
    if (modDB.Flag(undefined, 'UnblockedDamageDoesBypassES')) {
      output[`${damageType}EnergyShieldBypass`] = 100;
      output.AnyBypass = true;
    } else {
      output[`${damageType}EnergyShieldBypass`] = modDB.Override(undefined, `${damageType}EnergyShieldBypass`) ?? modDB.Sum('BASE', undefined, `${damageType}EnergyShieldBypass`) ?? 0;
      if (output[`${damageType}EnergyShieldBypass`] !== 0) {
        output.AnyBypass = true;
      }
    }
    output[`${damageType}EnergyShieldBypass`] = m_max(m_min(output[`${damageType}EnergyShieldBypass`], 100), 0);
    output.MinimumBypass = m_min(output.MinimumBypass, output[`${damageType}EnergyShieldBypass`]);
  }

  output.ehpSectionAnySpecificTypes = false;
  // Mind over Matter
  output.OnlySharedMindOverMatter = false;
  output.AnySpecificMindOverMatter = false;
  output.sharedMindOverMatter = m_min(modDB.Sum('BASE', undefined, 'DamageTakenFromManaBeforeLife'), 100);
  if (output.sharedMindOverMatter > 0) {
    output.OnlySharedMindOverMatter = true;
    let sourcePool = m_max(output.ManaUnreserved ?? 0, 0);
    let sourceHitPool = sourcePool;
    let manatext = 'unreserved mana';
    const esBypass = output.MinimumBypass / 100;
    if (modDB.Flag(undefined, 'EnergyShieldProtectsMana') && esBypass < 1) {
      manatext = `${manatext} + non-bypassed energy shield`;
      if (esBypass > 0) {
        const manaProtected = m_min(sourcePool / esBypass - sourcePool, output.EnergyShieldRecoveryCap);
        sourcePool = m_max(sourcePool - manaProtected, -output.LifeRecoverable) + m_min(sourcePool + output.LifeRecoverable, manaProtected) / esBypass;
        sourceHitPool = m_max(sourceHitPool - manaProtected, -output.LifeHitPool) + m_min(sourceHitPool + output.LifeHitPool, manaProtected) / esBypass;
      } else {
        sourcePool = sourcePool + output.EnergyShieldRecoveryCap;
        sourceHitPool = sourcePool;
      }
    }
    let poolProtected = sourcePool / (output.sharedMindOverMatter / 100) * (1 - output.sharedMindOverMatter / 100);
    const hitPoolProtected = sourceHitPool / (output.sharedMindOverMatter / 100) * (1 - output.sharedMindOverMatter / 100);
    if (output.sharedMindOverMatter >= 100) {
      poolProtected = Infinity;
      output.sharedManaEffectiveLife = output.LifeRecoverable + sourcePool;
      output.sharedMoMHitPool = output.LifeHitPool + sourceHitPool;
    } else {
      output.sharedManaEffectiveLife = m_max(output.LifeRecoverable - poolProtected, 0) + m_min(output.LifeRecoverable, poolProtected) / (1 - output.sharedMindOverMatter / 100);
      output.sharedMoMHitPool = m_max(output.LifeHitPool - hitPoolProtected, 0) + m_min(output.LifeHitPool, hitPoolProtected) / (1 - output.sharedMindOverMatter / 100);
    }
    if (breakdown) {
      if (truthy(output.sharedMindOverMatter)) {
        breakdown.sharedMindOverMatter = [
          s_format('Total life protected:'),
          s_format('%d ^8(%s)', sourcePool, manatext),
          s_format('/ %.2f ^8(portion taken from mana)', output.sharedMindOverMatter / 100),
          s_format('x %.2f ^8(portion taken from life)', 1 - output.sharedMindOverMatter / 100),
          s_format('= %d', poolProtected),
          s_format('Effective life: %d', output.sharedManaEffectiveLife),
        ];
      }
    }
  } else {
    output.sharedManaEffectiveLife = output.LifeRecoverable;
    output.sharedMoMHitPool = output.LifeHitPool;
  }
  for (const damageType of dmgTypeList) {
    output[`${damageType}MindOverMatter`] = m_min(modDB.Sum('BASE', undefined, `${damageType}DamageTakenFromManaBeforeLife`), 100 - output.sharedMindOverMatter);
    if (output[`${damageType}MindOverMatter`] > 0 || (output[`${damageType}EnergyShieldBypass`] > output.MinimumBypass && output.sharedMindOverMatter > 0)) {
      const MindOverMatter = output[`${damageType}MindOverMatter`] + output.sharedMindOverMatter;
      output.ehpSectionAnySpecificTypes = true;
      output.AnySpecificMindOverMatter = true;
      output.OnlySharedMindOverMatter = false;
      let sourcePool = m_max(output.ManaUnreserved ?? 0, 0);
      let sourceHitPool = sourcePool;
      let manatext = 'unreserved mana';
      if (modDB.Flag(undefined, 'EnergyShieldProtectsMana') && output[`${damageType}EnergyShieldBypass`] < 100) {
        manatext = `${manatext} + non-bypassed energy shield`;
        if (output[`${damageType}EnergyShieldBypass`] > 0) {
          const manaProtected = output.EnergyShieldRecoveryCap / (1 - output[`${damageType}EnergyShieldBypass`] / 100) * (output[`${damageType}EnergyShieldBypass`] / 100);
          sourcePool = m_max(sourcePool - manaProtected, -output.LifeRecoverable) + m_min(sourcePool + output.LifeRecoverable, manaProtected) / (output[`${damageType}EnergyShieldBypass`] / 100);
          sourceHitPool = m_max(sourceHitPool - manaProtected, -output.LifeHitPool) + m_min(sourceHitPool + output.LifeHitPool, manaProtected) / (output[`${damageType}EnergyShieldBypass`] / 100);
        } else {
          sourcePool = sourcePool + output.EnergyShieldRecoveryCap;
          sourceHitPool = sourcePool;
        }
      }
      let poolProtected = sourcePool / (MindOverMatter / 100) * (1 - MindOverMatter / 100);
      const hitPoolProtected = sourceHitPool / (MindOverMatter / 100) * (1 - MindOverMatter / 100);
      if (MindOverMatter >= 100) {
        poolProtected = Infinity;
        output[`${damageType}ManaEffectiveLife`] = output.LifeRecoverable + sourcePool;
        output[`${damageType}MoMHitPool`] = output.LifeHitPool + sourceHitPool;
      } else {
        output[`${damageType}ManaEffectiveLife`] = m_max(output.LifeRecoverable - poolProtected, 0) + m_min(output.LifeRecoverable, poolProtected) / (1 - MindOverMatter / 100);
        output[`${damageType}MoMHitPool`] = m_max(output.LifeHitPool - hitPoolProtected, 0) + m_min(output.LifeHitPool, hitPoolProtected) / (1 - MindOverMatter / 100);
      }
      if (breakdown) {
        if (truthy(output[`${damageType}MindOverMatter`])) {
          breakdown[`${damageType}MindOverMatter`] = [
            s_format('Total life protected:'),
            s_format('%d ^8(%s)', sourcePool, manatext),
            s_format('/ %.2f ^8(portion taken from mana)', MindOverMatter / 100),
            s_format('x %.2f ^8(portion taken from life)', 1 - MindOverMatter / 100),
            s_format('= %d', poolProtected),
            s_format('Effective life: %d', output[`${damageType}ManaEffectiveLife`]),
          ];
        }
      }
    } else {
      output[`${damageType}ManaEffectiveLife`] = output.sharedManaEffectiveLife;
      output[`${damageType}MoMHitPool`] = output.sharedMoMHitPool;
    }
  }

  // Guard
  output.AnyGuard = false;
  output.sharedGuardAbsorbRate = m_min(modDB.Sum('BASE', undefined, 'GuardAbsorbRate'), 100);
  if (output.sharedGuardAbsorbRate > 0) {
    output.OnlySharedGuard = true;
    const guardLimit = modDB.Max(undefined, 'GuardAbsorbLimit') ?? 0;
    const guardCapFromEnergyShield = modDB.Flag(undefined, 'GuardMaximumBasedOnEnergyShield');
    const guardCap = 2 * ((guardCapFromEnergyShield ? output.EnergyShield : undefined) ?? output.Life);
    output.sharedGuardAbsorb = m_min(guardLimit, guardCap);
    const lifeProtected = output.sharedGuardAbsorb / (output.sharedGuardAbsorbRate / 100) * (1 - output.sharedGuardAbsorbRate / 100);
    if (breakdown && output.sharedGuardAbsorbRate >= 100) {
      breakdown.sharedGuardAbsorb = [
        s_format('%d ^8(guard)', guardLimit),
        s_format('%d ^8(maximum guard: 200%% of maximum %s)', guardCap, guardCapFromEnergyShield ? 'energy shield' : 'life'),
        s_format('= %d', output.sharedGuardAbsorb),
      ];
    } else if (breakdown) {
      breakdown.sharedGuardAbsorb = [
        s_format('Total life protected:'),
        s_format('%d ^8(guard limit)', output.sharedGuardAbsorb),
        s_format('/ %.2f ^8(portion taken from guard)', output.sharedGuardAbsorbRate / 100),
        s_format('x %.2f ^8(portion taken from life and energy shield)', 1 - output.sharedGuardAbsorbRate / 100),
        s_format('= %d', lifeProtected),
      ];
    }
  }
  for (const damageType of dmgTypeList) {
    output[`${damageType}GuardAbsorbRate`] = m_min(modDB.Sum('BASE', undefined, `${damageType}GuardAbsorbRate`), 100);
    if (output[`${damageType}GuardAbsorbRate`] > 0) {
      output.ehpSectionAnySpecificTypes = true;
      output.AnyGuard = true;
      output.OnlySharedGuard = false;
      output[`${damageType}GuardAbsorb`] = calcLib.val(modDB, `${damageType}GuardAbsorbLimit`);
      const lifeProtected = output[`${damageType}GuardAbsorb`] / (output[`${damageType}GuardAbsorbRate`] / 100) * (1 - output[`${damageType}GuardAbsorbRate`] / 100);
      if (breakdown) {
        breakdown[`${damageType}GuardAbsorb`] = [
          s_format('Total life protected:'),
          s_format('%d ^8(guard limit)', output[`${damageType}GuardAbsorb`]),
          s_format('/ %.2f ^8(portion taken from guard)', output[`${damageType}GuardAbsorbRate`] / 100),
          s_format('x %.2f ^8(portion taken from life and energy shield)', 1 - output[`${damageType}GuardAbsorbRate`] / 100),
          s_format('= %d', lifeProtected),
        ];
      }
    }
  }

  // aegis
  output.AnyAegis = false;
  output.sharedAegis = modDB.Max(undefined, 'AegisValue') ?? 0;
  output.sharedElementalAegis = modDB.Max(undefined, 'ElementalAegisValue') ?? 0;
  if (output.sharedAegis > 0) {
    output.AnyAegis = true;
  }
  if (output.sharedElementalAegis > 0) {
    output.ehpSectionAnySpecificTypes = true;
    output.AnyAegis = true;
  }
  for (const damageType of dmgTypeList) {
    const aegisValue = modDB.Max(undefined, `${damageType}AegisValue`) ?? 0;
    if (aegisValue > 0) {
      output.ehpSectionAnySpecificTypes = true;
      output.AnyAegis = true;
      output[`${damageType}Aegis`] = aegisValue;
    } else {
      output[`${damageType}Aegis`] = 0;
    }
    if (isElemental[damageType]) {
      output[`${damageType}AegisDisplay`] = output[`${damageType}Aegis`] + output.sharedElementalAegis;
    }
  }

  // taken from allies before you, eg. frost shield
  {
    // frost shield
    output.FrostShieldLife = modDB.Sum('BASE', undefined, 'FrostGlobeHealth');
    output.FrostShieldDamageMitigation = modDB.Sum('BASE', undefined, 'FrostGlobeDamageMitigation');

    const lifeProtected = output.FrostShieldLife / (output.FrostShieldDamageMitigation / 100) * (1 - output.FrostShieldDamageMitigation / 100);
    if (breakdown) {
      breakdown.FrostShieldLife = [
        s_format('Total life protected:'),
        s_format('%d ^8(frost shield limit)', output.FrostShieldLife),
        s_format('/ %.2f ^8(portion taken from frost shield)', output.FrostShieldDamageMitigation / 100),
        s_format('x %.2f ^8(portion taken from life and energy shield)', 1 - output.FrostShieldDamageMitigation / 100),
        s_format('= %d', lifeProtected),
      ];
    }

    // from spectres
    output.SpectreAllyDamageMitigation = modDB.Sum('BASE', undefined, 'TakenFromSpectresBeforeYou');
    if (output.SpectreAllyDamageMitigation !== 0) {
      output.TotalSpectreLife = modDB.Override(undefined, 'TotalSpectreLife') ?? modDB.Sum('BASE', undefined, 'TotalSpectreLife');
      if (breakdown) {
        breakdown.TotalSpectreLife = [];
        if (truthy(modDB.Override(undefined, 'TotalSpectreLife'))) {
          breakdown.TotalSpectreLife.push(s_format('%d ^8(from config)', output.TotalSpectreLife));
        } else {
          for (const spectre of actor.spectreLifeList ?? []) {
            breakdown.TotalSpectreLife.push(s_format('%d ^8(%s)', spectre.life, spectre.name));
          }
        }
      }
    }

    // from totems
    output.TotemAllyDamageMitigation = modDB.Sum('BASE', undefined, 'TakenFromTotemsBeforeYou');
    if (output.TotemAllyDamageMitigation !== 0) {
      output.TotalTotemLife = modDB.Sum('BASE', undefined, 'TotalTotemLife');
    }

    // from VaalRejuveTotem
    output.VaalRejuvenationTotemAllyDamageMitigation = modDB.Sum('BASE', undefined, 'takenFromVaalRejuvenationTotemsBeforeYou') + output.TotemAllyDamageMitigation;
    if (output.VaalRejuvenationTotemAllyDamageMitigation !== output.TotemAllyDamageMitigation) {
      output.TotalVaalRejuvenationTotemLife = modDB.Sum('BASE', undefined, 'TotalVaalRejuvenationTotemLife');
    }

    // from Sentinel of Radiance
    output.RadianceSentinelAllyDamageMitigation = modDB.Sum('BASE', undefined, 'takenFromRadianceSentinelBeforeYou');
    if (output.RadianceSentinelAllyDamageMitigation !== 0) {
      output.TotalRadianceSentinelLife = modDB.Sum('BASE', undefined, 'TotalRadianceSentinelLife');
    }

    // from companions
    const companionMitigation = modDB.Sum('BASE', undefined, 'TakenFromCompanionBeforeYou');
    const companionMitigationFromDeflected = modDB.Sum('BASE', undefined, 'TakenFromCompanionBeforeYouFromDeflected');
    output.CompanionAllyDamageMitigation = companionMitigation + companionMitigationFromDeflected * (output.DeflectChance ?? 0) / 100;
    if (output.CompanionAllyDamageMitigation !== 0) {
      const lifeOverride = modDB.Override(undefined, 'TotalCompanionLife');
      output.TotalCompanionLife = lifeOverride ?? modDB.Sum('BASE', undefined, 'TotalCompanionLife');
      let globalWeight = 1;
      if (actor.companionLifeList && !truthy(lifeOverride)) {
        // Life contribution is weighted according to how much of redirection stat actually applies to each companion
        let supportedLife = 0;
        for (const companion of actor.companionLifeList) {
          if (truthy(companion.loyaltyRedirect)) {
            supportedLife = supportedLife + companion.life;
            globalWeight = 1 - companion.loyaltyRedirect / output.CompanionAllyDamageMitigation;
          }
        }
        output.TotalCompanionLife = supportedLife + (output.TotalCompanionLife - supportedLife) * globalWeight;
      }
      if (breakdown) {
        breakdown.TotalCompanionLife = [];
        if (truthy(lifeOverride)) {
          breakdown.TotalCompanionLife.push(s_format('%d ^8(from config)', output.TotalCompanionLife));
        } else {
          for (const companion of actor.companionLifeList ?? []) {
            if (!truthy(companion.loyaltyRedirect) && globalWeight < 1) {
              breakdown.TotalCompanionLife.push(s_format('%d x %.1f%% = %.1f ^8(%s)', companion.life, globalWeight * 100, companion.life * globalWeight, companion.name));
            } else {
              breakdown.TotalCompanionLife.push(s_format('%d ^8(%s)', companion.life, companion.name));
            }
          }
        }
        if (companionMitigationFromDeflected !== 0) {
          breakdown.CompanionAllyDamageMitigation = [
            s_format('%d%% ^8(taken from hits)', companionMitigation),
            s_format('+ %d%% x %.2f ^8(taken from deflected hits, scaled by deflect chance)', companionMitigationFromDeflected, (output.DeflectChance ?? 0) / 100),
            s_format('= %.1f%%', output.CompanionAllyDamageMitigation),
          ];
        }
      }
    }

    // from Allied Energy Shield
    output.SoulLinkMitigation = modDB.Sum('BASE', undefined, 'TakenFromParentESBeforeYou');
    if (output.SoulLinkMitigation !== 0) {
      output.AlliedEnergyShield = actor.parent!.output.EnergyShieldRecoveryCap ?? 0;
    } else {
      output.SoulLinkMitigation = modDB.Sum('BASE', undefined, 'TakenFromPartyMemberESBeforeYou');
      if (output.SoulLinkMitigation !== 0) {
        output.AlliedEnergyShield = actor.partyMembers.output.EnergyShieldRecoveryCap ?? 0;
      }
    }
  }

  // Vaal Arctic Armour
  {
    output.VaalArcticArmourLife = modDB.Sum('BASE', undefined, 'VaalArcticArmourMaxHits');
    output.VaalArcticArmourMitigation = m_min(-modDB.Sum('MORE', undefined, 'VaalArcticArmourMitigation') / 100, 1);
  }

  // total pool
  const ward = (modDB.Sum('BASE', undefined, 'WardBypass') === 0 ? output.Ward : undefined) ?? 0;
  for (const damageType of dmgTypeList) {
    output[`${damageType}TotalPool`] = output[`${damageType}ManaEffectiveLife`];
    output[`${damageType}TotalHitPool`] = output[`${damageType}MoMHitPool`];
    const esBypass = output[`${damageType}EnergyShieldBypass`] / 100;
    const chaosESMultiplier = damageType === 'Chaos' && !modDB.Flag(undefined, 'ChaosNotDoubleESDamage') ? 2 : 1;
    if (modDB.Flag(undefined, 'EternalLife')) {
      output[`${damageType}TotalPool`] = output[`${damageType}TotalPool`] + output.EnergyShieldRecoveryCap / (1 - esBypass) / chaosESMultiplier;
      output[`${damageType}TotalHitPool`] = output[`${damageType}TotalHitPool`] + output.EnergyShieldRecoveryCap / (1 - esBypass) / chaosESMultiplier;
    } else if (esBypass < 1) {
      if (esBypass > 0) {
        const poolProtected = output.EnergyShieldRecoveryCap / (1 - esBypass) * esBypass / chaosESMultiplier;
        output[`${damageType}TotalPool`] = m_max(output[`${damageType}TotalPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalPool`], poolProtected) / esBypass;
        output[`${damageType}TotalHitPool`] = m_max(output[`${damageType}TotalHitPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalHitPool`], poolProtected) / esBypass;
      } else {
        output[`${damageType}TotalPool`] = output[`${damageType}TotalPool`] + output.EnergyShieldRecoveryCap / chaosESMultiplier;
        output[`${damageType}TotalHitPool`] = output[`${damageType}TotalHitPool`] + output.EnergyShieldRecoveryCap / chaosESMultiplier;
      }
    }
    const poolBeforeWard = output[`${damageType}TotalPool`];
    output[`${damageType}TotalPool`] = poolBeforeWard + ward;
    if (breakdown) {
      breakdown[`${damageType}TotalPool`] = [
        s_format('Life: %d', output.LifeRecoverable),
      ];
      if (output[`${damageType}ManaEffectiveLife`] !== output.LifeRecoverable) {
        breakdown[`${damageType}TotalPool`].push(s_format('Mana through MoM: %d', output[`${damageType}ManaEffectiveLife`] - output.LifeRecoverable));
      }
      if (modDB.Flag(undefined, 'EternalLife')) {
        breakdown[`${damageType}TotalPool`].push(s_format('Energy Shield: %d%s', output.EnergyShieldRecoveryCap / chaosESMultiplier, (damageType === 'Chaos' && !modDB.Flag(undefined, 'ChaosNotDoubleESDamage')) || ''));
        breakdown[`${damageType}TotalPool`].push(s_format('Life change prevented by Eternal Life: %d', poolBeforeWard - output[`${damageType}ManaEffectiveLife`] - output.EnergyShieldRecoveryCap / chaosESMultiplier));
      } else if (esBypass < 1) {
        breakdown[`${damageType}TotalPool`].push(s_format('Non-bypassed Energy Shield: %d', poolBeforeWard - output[`${damageType}ManaEffectiveLife`]));
      }
      if (ward > 0) {
        breakdown[`${damageType}TotalPool`].push(s_format('Runic Ward: %d', ward));
      }
      breakdown[`${damageType}TotalPool`].push(s_format('Total Pool: %d', output[`${damageType}TotalPool`]));
    }
  }

  if (damageCategoryConfig !== 'DamageOverTime') {
    // number of damaging hits needed to be taken to die
    {
      const DamageIn: any = {};
      for (const damageType of dmgTypeList) {
        DamageIn[damageType] = output[`${damageType}TakenHit`];
      }
      DamageIn.LimitEHPSpeedup = output.preventedLifeLossTotal > 0;
      output.NumberOfDamagingHits = numberOfHitsToDie(output, actor, DamageIn);
    }

    {
      const DamageIn: any = {};
      let BlockChance = output.EffectiveBlockChance / 100;
      if (damageCategoryConfig !== 'Melee' && damageCategoryConfig !== 'Untyped') {
        BlockChance = output[`Effective${damageCategoryConfig}BlockChance`] / 100;
      }
      const blockEffect = 1 - BlockChance * output.BlockEffect / 100;
      let suppressChance = 0;
      let suppressionEffect = 1;
      let ExtraAvoidChance = 0;
      let averageAvoidChance = 0;
      if (!env.configInput.DisableEHPGainOnBlock) {
        DamageIn.LifeWhenHit = output.LifeOnBlock * BlockChance;
        DamageIn.ManaWhenHit = output.ManaOnBlock * BlockChance;
        DamageIn.EnergyShieldWhenHit = output.EnergyShieldOnBlock * BlockChance;
        DamageIn.WardWhenHit = output.WardOnBlock * BlockChance;
        if (damageCategoryConfig === 'Spell' || damageCategoryConfig === 'SpellProjectile') {
          DamageIn.EnergyShieldWhenHit = DamageIn.EnergyShieldWhenHit + output.EnergyShieldOnSpellBlock * BlockChance;
        } else if (damageCategoryConfig === 'Average') {
          DamageIn.EnergyShieldWhenHit = DamageIn.EnergyShieldWhenHit + output.EnergyShieldOnSpellBlock / 2 * BlockChance;
        }
      }
      // suppression
      if (damageCategoryConfig === 'Spell' || damageCategoryConfig === 'SpellProjectile' || damageCategoryConfig === 'Average') {
        suppressChance = output.EffectiveSpellSuppressionChance / 100;
      }
      // We include suppression in damage reduction if it is 100% otherwise we handle it here.
      if (suppressChance < 1) {
        if (damageCategoryConfig === 'Average') {
          suppressChance = suppressChance / 2;
        }
        DamageIn.EnergyShieldWhenHit = (DamageIn.EnergyShieldWhenHit ?? 0) + output.EnergyShieldOnSuppress * suppressChance;
        DamageIn.LifeWhenHit = (DamageIn.LifeWhenHit ?? 0) + output.LifeOnSuppress * suppressChance;
        suppressionEffect = 1 - suppressChance * output.SpellSuppressionEffect / 100;
      } else {
        DamageIn.EnergyShieldWhenHit = (DamageIn.EnergyShieldWhenHit ?? 0) + output.EnergyShieldOnSuppress * (damageCategoryConfig === 'Average' ? 0.5 : 1);
        DamageIn.LifeWhenHit = (DamageIn.LifeWhenHit ?? 0) + output.LifeOnSuppress * (damageCategoryConfig === 'Average' ? 0.5 : 1);
      }
      const effectiveDeflectMulti = output.DeflectChance < 100 ? 1 - output.DeflectChance * output.DeflectEffect / 10000 : 1;
      // extra avoid chance
      if (damageCategoryConfig === 'Projectile' || damageCategoryConfig === 'SpellProjectile') {
        ExtraAvoidChance = ExtraAvoidChance + output.AvoidProjectilesChance;
      } else if (damageCategoryConfig === 'Average') {
        ExtraAvoidChance = ExtraAvoidChance + output.AvoidProjectilesChance / 2;
      }
      // gain when hit (currently just gain on block/suppress)
      if (!env.configInput.DisableEHPGainOnBlock) {
        if ((DamageIn.LifeWhenHit ?? 0) !== 0 || (DamageIn.ManaWhenHit ?? 0) !== 0 || DamageIn.EnergyShieldWhenHit !== 0 || DamageIn.WardWhenHit !== 0) {
          DamageIn.GainWhenHit = true;
        }
      } else {
        DamageIn.LifeWhenHit = 0;
        DamageIn.ManaWhenHit = 0;
        DamageIn.EnergyShieldWhenHit = 0;
        DamageIn.WardWhenHit = 0;
      }
      for (const damageType of dmgTypeList) {
        // Emperor's Vigilance (this needs to fail with divine flesh as it can't override it, hence the check for high bypass)
        if (modDB.Flag(undefined, 'BlockedDamageDoesntBypassES') && (output[`${damageType}EnergyShieldBypass`] < 100 && damageType !== 'Chaos')) {
          DamageIn[`${damageType}EnergyShieldBypass`] = output[`${damageType}EnergyShieldBypass`] * (1 - BlockChance);
        }
        let AvoidChance = 0;
        if (output.specificTypeAvoidance) {
          AvoidChance = m_min(output[`Avoid${damageType}DamageChance`] + ExtraAvoidChance, data.misc.AvoidChanceCap);
          // unlucky config to lower the value of block, dodge, evade etc for ehp
          const worstOf = env.configInput.EHPUnluckyWorstOf ?? 1;
          if (worstOf > 1) {
            AvoidChance = AvoidChance / 100 * AvoidChance;
            if (worstOf === 4) {
              AvoidChance = AvoidChance / 100 * AvoidChance;
            }
          }
          averageAvoidChance = averageAvoidChance + AvoidChance;
        }
        DamageIn[damageType] = output[`${damageType}TakenHit`] * (blockEffect * suppressionEffect * effectiveDeflectMulti * (1 - AvoidChance / 100));
      }
      // recoup initialisation
      if (output.anyRecoup > 0) {
        DamageIn.TrackRecoupable = true;
        for (const damageType of dmgTypeList) {
          output[`${damageType}RecoupableDamageTaken`] = 0;
        }
      }
      // taken over time degen initialisation
      if (output.preventedLifeLossTotal > 0) {
        DamageIn.TrackLifeLossOverTime = true;
        output.LifeLossLostOverTime = 0;
        output.LifeBelowHalfLossLostOverTime = 0;
      }
      DamageIn.LimitEHPSpeedup = DamageIn.TrackRecoupable ?? DamageIn.TrackLifeLossOverTime ?? DamageIn.GainWhenHit;
      averageAvoidChance = averageAvoidChance / 5;
      output.ConfiguredDamageChance = 100 * (blockEffect * suppressionEffect * effectiveDeflectMulti * (1 - averageAvoidChance / 100));
      output.NumberOfMitigatedDamagingHits = (output.ConfiguredDamageChance !== 100 || DamageIn.TrackRecoupable || DamageIn.TrackLifeLossOverTime || DamageIn.GainWhenHit) ? numberOfHitsToDie(output, actor, DamageIn) : output.NumberOfDamagingHits;
      if (breakdown) {
        breakdown.ConfiguredDamageChance = [
          s_format('%.2f ^8(chance for block to fail)', 1 - BlockChance),
        ];
        if (output.ShowBlockEffect) {
          breakdown.ConfiguredDamageChance.push(s_format('x %.2f ^8(block effect)', output.BlockEffect / 100));
        }
        if (suppressionEffect !== 1) {
          breakdown.ConfiguredDamageChance.push(s_format('x %.3f ^8(suppression effect)', suppressionEffect));
        }
        if (effectiveDeflectMulti !== 1) {
          breakdown.ConfiguredDamageChance.push(s_format('x %.3f ^8(deflect effect)', effectiveDeflectMulti));
        }
        if (averageAvoidChance > 0) {
          breakdown.ConfiguredDamageChance.push(s_format('x %.2f ^8(chance for avoidance to fail)', 1 - averageAvoidChance / 100));
        }
        breakdown.ConfiguredDamageChance.push(s_format('= %.1f%% ^8(of damage taken from a%s hit)', output.ConfiguredDamageChance, `${damageCategoryConfig === 'Average' ? 'n ' : (damageCategoryConfig === 'Untyped' ? 'n ' : ' ')}${damageCategoryConfig}`));
      }
    }

    // chance to not be hit breakdown
    {
      output.TotalNumberOfHits = output.NumberOfMitigatedDamagingHits / (1 - output.ConfiguredNotHitChance / 100);
      if (breakdown) {
        breakdown.ConfiguredNotHitChance = [];
        if (damageCategoryConfig === 'Melee' || damageCategoryConfig === 'Projectile') {
          if (output[`${damageCategoryConfig}EvadeChance`] > 0) {
            breakdown.ConfiguredNotHitChance.push(s_format('%.2f ^8(chance for evasion to fail)', 1 - output[`${damageCategoryConfig}EvadeChance`] / 100));
          }
          if (output.AttackDodgeChance > 0) {
            breakdown.ConfiguredNotHitChance.push(s_format('x %.2f ^8(chance for dodge to fail)', 1 - output.AttackDodgeChance / 100));
          }
          if (damageCategoryConfig === 'Projectile' && !output.specificTypeAvoidance && output.AvoidProjectilesChance > 0) {
            breakdown.ConfiguredNotHitChance.push(s_format('x %.2f ^8(chance for avoidance to fail)', 1 - output.AvoidProjectilesChance / 100));
          }
        } else if (damageCategoryConfig === 'Spell' || damageCategoryConfig === 'SpellProjectile') {
          if (output[`${damageCategoryConfig}EvadeChance`] > 0) {
            breakdown.ConfiguredNotHitChance.push(s_format('%.2f ^8(chance for evasion to fail)', 1 - output[`${damageCategoryConfig}EvadeChance`] / 100));
          }
          if (output.SpellDodgeChance > 0) {
            breakdown.ConfiguredNotHitChance.push(s_format('%.2f ^8(chance for dodge to fail)', 1 - output.SpellDodgeChance / 100));
          }
          if (damageCategoryConfig === 'SpellProjectile' && !output.specificTypeAvoidance && output.AvoidProjectilesChance > 0) {
            breakdown.ConfiguredNotHitChance.push(s_format('x %.2f ^8(chance for avoidance to fail)', 1 - output.AvoidProjectilesChance / 100));
          }
        } else if (damageCategoryConfig === 'Average') {
          if (output.MeleeEvadeChance > 0 || output.ProjectileEvadeChance > 0 || output.SpellNotHitChance > 0 || output.SpellProjectileNotHitChance > 0) {
            breakdown.ConfiguredNotHitChance.push(s_format('%.2f ^8(chance for evasion to fail)', 1 - (output.MeleeEvadeChance + output.ProjectileEvadeChance + output.SpellNotHitChance + output.SpellProjectileNotHitChance) / 4 / 100));
          }
          if (output.AttackDodgeChance > 0 || output.SpellDodgeChance > 0) {
            breakdown.ConfiguredNotHitChance.push(s_format('x%.2f ^8(chance for dodge to fail)', 1 - (output.AttackDodgeChance + output.SpellDodgeChance) / 2 / 100));
          }
          if (!output.specificTypeAvoidance && output.AvoidProjectilesChance > 0) {
            breakdown.ConfiguredNotHitChance.push(s_format('x %.2f ^8(chance for avoidance to fail)', 1 - output.AvoidProjectilesChance / 2 / 100));
          }
        }
        if (output.AvoidAllDamageFromHitsChance > 0) {
          breakdown.ConfiguredNotHitChance.push(s_format('x %.2f ^8(chance for damage avoidance to fail)', 1 - output.AvoidAllDamageFromHitsChance / 100));
        }
        const worstOf = env.configInput.EHPUnluckyWorstOf ?? 1;
        if (worstOf > 1) {
          breakdown.ConfiguredNotHitChance.push(s_format('unlucky worst of %d', worstOf));
        }
        breakdown.ConfiguredNotHitChance.push(s_format('= %d%% ^8(chance to be hit by a%s hit)', 100 - output.ConfiguredNotHitChance, `${damageCategoryConfig === 'Average' ? 'n ' : (damageCategoryConfig === 'Untyped' ? 'n ' : ' ')}${damageCategoryConfig}`));
        breakdown.TotalNumberOfHits = [
          s_format('%.2f ^8(Number of mitigated hits)', output.NumberOfMitigatedDamagingHits),
          s_format('/ %.2f ^8(Chance to even be hit)', 1 - output.ConfiguredNotHitChance / 100),
          s_format('= %.2f ^8(total average number of hits you can take)', output.TotalNumberOfHits),
        ];
      }
    }

    // effective hit pool
    output.TotalEHP = output.TotalNumberOfHits * output.totalEnemyDamageIn;
    if (breakdown) {
      breakdown.TotalEHP = [
        s_format('%.2f ^8(total average number of hits you can take)', output.TotalNumberOfHits),
        s_format('x %d ^8(total incoming damage)', output.totalEnemyDamageIn),
        s_format('= %d ^8(total damage you can take)', output.TotalEHP),
      ];
    }

    // survival time
    {
      output.EHPSurvivalTime = output.TotalNumberOfHits * output.enemySkillTime;
      if (breakdown) {
        breakdown.EHPSurvivalTime = [
          s_format('%.2f ^8(total average number of hits you can take)', output.TotalNumberOfHits),
          s_format('x %.2f ^8enemy attack/cast time', output.enemySkillTime),
          s_format('= %.2f seconds ^8(total time it would take to die)', output.EHPSurvivalTime),
        ];
      }
    }
  }

  // recoup
  if (output.anyRecoup > 0 && damageCategoryConfig !== 'DamageOverTime') {
    let totalDamage = 0;
    let totalElementalDamage = 0;
    const totalPhysicalDamageMitigated = output.NumberOfMitigatedDamagingHits * (output.PhysicalTakenDamage - output.PhysicalTakenHit);
    const extraPseudoRecoup: any = {};
    for (const damageType of dmgTypeList) {
      totalDamage = totalDamage + output[`${damageType}RecoupableDamageTaken`];
      if (isElemental[damageType]) {
        totalElementalDamage = totalElementalDamage + output[`${damageType}RecoupableDamageTaken`];
      }
    }
    const recoupTypeList = ['Life', 'Mana', 'EnergyShield'];
    for (const [i, recoupType] of recoupTypeList.entries()) {
      const recoupTime = (modDB.Flag(undefined, `4Second${recoupType}Recoup`) || modDB.Flag(undefined, '4SecondRecoup')) ? 4 : 8;
      output[`Total${recoupType}RecoupRecovery`] = (output[`${recoupType}Recoup`] ?? 0) / 100 * totalDamage;
      if ((output[`Elemental${recoupType}Recoup`] ?? 0) > 0 && totalElementalDamage > 0) {
        output[`Total${recoupType}RecoupRecovery`] = output[`Total${recoupType}RecoupRecovery`] + output[`Elemental${recoupType}Recoup`] / 100 * totalElementalDamage;
      }
      for (const damageType of dmgTypeList) {
        if ((output[`${damageType}${recoupType}Recoup`] ?? 0) > 0 && output[`${damageType}RecoupableDamageTaken`] > 0) {
          output[`Total${recoupType}RecoupRecovery`] = output[`Total${recoupType}RecoupRecovery`] + output[`${damageType}${recoupType}Recoup`] / 100 * output[`${damageType}RecoupableDamageTaken`];
        }
      }
      output[`Total${recoupType}PseudoRecoup`] = (output[`PhysicalDamageMitigated${recoupType}PseudoRecoup`] ?? 0) / 100 * totalPhysicalDamageMitigated;
      const PseudoRecoupDuration = output[`PhysicalDamageMitigated${recoupType}PseudoRecoupDuration`] ?? 4;
      // Pious Path
      if (output[`Total${recoupType}PseudoRecoup`] !== 0) {
        for (let j = i + 1; j < recoupTypeList.length; j++) {
          if (modDB.Flag(undefined, `${recoupType}RegenerationRecovers${recoupTypeList[j]}`) && !modDB.Flag(undefined, `UnaffectedBy${recoupTypeList[j]}Regen`) && !modDB.Flag(undefined, `No${recoupTypeList[j]}Regen`) && !modDB.Flag(undefined, `CannotGain${recoupTypeList[j]}`)) {
            extraPseudoRecoup[recoupTypeList[j]] = [output[`Total${recoupType}PseudoRecoup`] * output[`${recoupTypeList[j]}RecoveryRateMod`] / output[`${recoupType}RecoveryRateMod`], PseudoRecoupDuration];
          }
        }
      }
      output[`Total${recoupType}PseudoRecoup`] = (!modDB.Flag(undefined, `UnaffectedBy${recoupType}Regen`) ? output[`Total${recoupType}PseudoRecoup`] : undefined) ?? 0;
      output[`${recoupType}RecoupRecoveryMax`] = output[`Total${recoupType}RecoupRecovery`] / recoupTime + output[`Total${recoupType}PseudoRecoup`] / PseudoRecoupDuration + (extraPseudoRecoup[recoupType] ? (extraPseudoRecoup[recoupType][0] / extraPseudoRecoup[recoupType][1]) : 0);
      output[`${recoupType}RecoupRecoveryAvg`] = output[`Total${recoupType}RecoupRecovery`] / (output.EHPSurvivalTime + recoupTime) + output[`Total${recoupType}PseudoRecoup`] / (output.EHPSurvivalTime + PseudoRecoupDuration) + (extraPseudoRecoup[recoupType] ? (extraPseudoRecoup[recoupType][0] / (output.EHPSurvivalTime + extraPseudoRecoup[recoupType][1])) : 0);
      if (breakdown) {
        let multipleTypes = 0;
        breakdown[`${recoupType}RecoupRecoveryMax`] = [];
        if ((output[`${recoupType}Recoup`] ?? 0) > 0) {
          breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('%d ^8(total damage taken during ehp calcs)', totalDamage));
          breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('* %.2f ^8(percent of damage recouped)', output[`${recoupType}Recoup`] / 100));
          multipleTypes = multipleTypes + 1;
        }
        if ((output[`Elemental${recoupType}Recoup`] ?? 0) > 0 && totalElementalDamage > 0) {
          if (multipleTypes > 0) {
            breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format(''));
          }
          breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('%s%d ^8(total elemental damage taken during ehp calcs)', multipleTypes > 0 ? '+' : '', totalDamage));
          breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('* %.2f ^8(percent of damage recouped)', output[`Elemental${recoupType}Recoup`] / 100));
          multipleTypes = multipleTypes + 1;
        }
        for (const damageType of dmgTypeList) {
          if ((output[`${damageType}${recoupType}Recoup`] ?? 0) > 0 && output[`${damageType}RecoupableDamageTaken`] > 0) {
            if (multipleTypes > 0) {
              breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format(''));
            }
            breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('%s%d ^8(total %s damage taken during ehp calcs)', multipleTypes > 0 ? '+' : '', totalDamage, damageType));
            breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('* %.2f ^8(percent of damage recouped)', output[`${damageType}${recoupType}Recoup`] / 100));
            multipleTypes = multipleTypes + 1;
          }
        }
        breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('= %d ^8(total damage recoup amount)', output[`Total${recoupType}RecoupRecovery`]));
        breakdown[`${recoupType}RecoupRecoveryAvg`] = copyTable(breakdown[`${recoupType}RecoupRecoveryMax`]);
        breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('/ %.2f ^8(over %d seconds)', recoupTime, recoupTime));
        if (output[`Total${recoupType}PseudoRecoup`] > 0) {
          breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('+ %.2f ^8(total damage mitigated pseudo recoup amount)', output[`Total${recoupType}PseudoRecoup`]));
          breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('/ %.2f ^8(over %d seconds)', PseudoRecoupDuration, PseudoRecoupDuration));
        }
        if (extraPseudoRecoup[recoupType]) {
          breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('+ %.2f ^8(total damage mitigated pseudo recoup amount)', extraPseudoRecoup[recoupType][0]));
          breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('/ %.2f ^8(over %d seconds)', extraPseudoRecoup[recoupType][1], extraPseudoRecoup[recoupType][1]));
        }
        breakdown[`${recoupType}RecoupRecoveryMax`].push(s_format('= %.2f per second ^8', output[`${recoupType}RecoupRecoveryMax`]));
        breakdown[`${recoupType}RecoupRecoveryAvg`].push(s_format('/ %.2f ^8(total time of the recoup (survival time + %d seconds))', output.EHPSurvivalTime + recoupTime, recoupTime));
        if (output[`Total${recoupType}PseudoRecoup`] > 0) {
          breakdown[`${recoupType}RecoupRecoveryAvg`].push(s_format('+ %.2f ^8(total damage mitigated pseudo recoup amount)', output[`Total${recoupType}PseudoRecoup`]));
          breakdown[`${recoupType}RecoupRecoveryAvg`].push(s_format('/ %.2f ^8(total time of the recoup (survival time + %d seconds)', output.EHPSurvivalTime + PseudoRecoupDuration, PseudoRecoupDuration));
        }
        if (extraPseudoRecoup[recoupType]) {
          breakdown[`${recoupType}RecoupRecoveryAvg`].push(s_format('+ %.2f ^8(total damage mitigated pseudo recoup amount)', extraPseudoRecoup[recoupType][0]));
          breakdown[`${recoupType}RecoupRecoveryAvg`].push(s_format('/ %.2f ^8(total time of the recoup (survival time + %d seconds)', output.EHPSurvivalTime + extraPseudoRecoup[recoupType][1], extraPseudoRecoup[recoupType][1]));
        }
        breakdown[`${recoupType}RecoupRecoveryAvg`].push(s_format('= %.2f per second ^8', output[`${recoupType}RecoupRecoveryAvg`]));
      }
    }
  }

  // petrified blood "degen"
  if (output.preventedLifeLossTotal > 0 && (truthy(output.LifeLossLostOverTime) && truthy(output.LifeBelowHalfLossLostOverTime))) {
    const LifeLossBelowHalfLost = modDB.Sum('BASE', undefined, 'LifeLossBelowHalfLost') / 100;
    const LifeLossLost = modDB.Sum('BASE', undefined, 'LifeLossLost') / 100;
    output.LifeLossLostMax = (output.LifeLossLostOverTime * LifeLossLost + output.LifeBelowHalfLossLostOverTime * LifeLossBelowHalfLost) / 4;
    output.LifeLossLostAvg = (output.LifeLossLostOverTime * LifeLossLost + output.LifeBelowHalfLossLostOverTime * LifeLossBelowHalfLost) / (output.EHPSurvivalTime + 4);
    if (breakdown) {
      breakdown.LifeLossLostMax = [];
      if (output.LifeLossLostOverTime !== 0) {
        breakdown.LifeLossLostMax.push(s_format('( %d ^8(total damage prevented by Grasping Wounds / Sacrifice of Flesh)', output.LifeLossLostOverTime));
        if (LifeLossLost !== 0) {
          breakdown.LifeLossLostMax.push(s_format('* %.2f ^8(percent of damage taken from Sacrifice of Flesh)', LifeLossLost));
        }
      }
      if (output.LifeBelowHalfLossLostOverTime !== 0) {
        breakdown.LifeLossLostMax.push(s_format('%s %d ^8(total damage prevented by petrified blood)', output.LifeLossLostOverTime !== 0 ? '+' : '(', output.LifeBelowHalfLossLostOverTime));
        breakdown.LifeLossLostMax.push(s_format('* %.2f ^8(percent of damage taken from petrified blood)', LifeLossBelowHalfLost));
      }
      breakdown.LifeLossLostMax.push(s_format(') / %.2f ^8(over 4 seconds)', 4));
      breakdown.LifeLossLostMax.push(s_format('= %.2f per second', output.LifeLossLostMax));
      breakdown.LifeLossLostAvg = [];
      if (output.LifeLossLostOverTime !== 0) {
        breakdown.LifeLossLostAvg.push(s_format('( %d ^8(total damage prevented by Grasping Wounds / Sacrifice of Flesh)', output.LifeLossLostOverTime));
        if (LifeLossLost !== 0) {
          breakdown.LifeLossLostAvg.push(s_format('* %.2f ^8(percent of damage taken from Sacrifice of Flesh)', LifeLossLost));
        }
      }
      if (output.LifeBelowHalfLossLostOverTime !== 0) {
        breakdown.LifeLossLostAvg.push(s_format('%s %d ^8(total damage prevented by petrified blood)', output.LifeLossLostOverTime !== 0 ? '+' : '(', output.LifeBelowHalfLossLostOverTime));
        breakdown.LifeLossLostAvg.push(s_format('* %.2f ^8(percent of damage taken from petrified blood)', LifeLossBelowHalfLost));
      }
      breakdown.LifeLossLostAvg.push(s_format(') / %.2f ^8(total time of the degen (survival time + 4 seconds))', output.EHPSurvivalTime + 4));
      breakdown.LifeLossLostAvg.push(s_format('= %.2f per second', output.LifeLossLostAvg));
    }
  }

  // net recovery over time from enemy hits
  if ((output.LifeRecoupRecoveryAvg ?? 0) > 0 || output.preventedLifeLossTotal > 0) {
    output.netLifeRecoupAndLossLostOverTimeMax = (output.LifeRecoupRecoveryMax ?? 0) - (output.LifeLossLostMax ?? 0);
    output.netLifeRecoupAndLossLostOverTimeAvg = (output.LifeRecoupRecoveryAvg ?? 0) - (output.LifeLossLostAvg ?? 0);
    if ((output.LifeRecoupRecoveryAvg ?? 0) > 0 && output.preventedLifeLossTotal > 0) {
      output.showNetRecoup = true;
      if (breakdown) {
        breakdown.netLifeRecoupAndLossLostOverTimeMax = [
          s_format('%.2f ^8(total life recouped per second)', output.LifeRecoupRecoveryMax),
          s_format('- %.2f ^8(total life taken over time per second)', output.LifeLossLostMax),
          s_format('= %.2f per second', output.netLifeRecoupAndLossLostOverTimeMax),
        ];
        breakdown.netLifeRecoupAndLossLostOverTimeAvg = [
          s_format('%.2f ^8(total life recouped per second)', output.LifeRecoupRecoveryAvg),
          s_format('- %.2f ^8(total life taken over time per second)', output.LifeLossLostAvg),
          s_format('= %.2f per second', output.netLifeRecoupAndLossLostOverTimeAvg),
        ];
      }
    }
  }

  // pvp
  if (env.configInput.PvpScaling) {
    const PvpTvalue = output.enemySkillTime;
    const PvpMultiplier = (env.configInput.enemyMultiplierPvpDamage ?? 100) / 100;

    const PvpNonElemental1 = data.misc.PvpNonElemental1;
    const PvpNonElemental2 = data.misc.PvpNonElemental2;
    const PvpElemental1 = data.misc.PvpElemental1;
    const PvpElemental2 = data.misc.PvpElemental2;

    const percentageNonElemental = (output.PhysicalTakenHit + output.ChaosTakenHit) / output.totalTakenHit;
    const percentageElemental = 1 - percentageNonElemental;
    const portionNonElemental = (output.totalTakenHit / PvpTvalue / PvpNonElemental2) ** PvpNonElemental1 * PvpTvalue * PvpNonElemental2 * percentageNonElemental;
    const portionElemental = (output.totalTakenHit / PvpTvalue / PvpElemental2) ** PvpElemental1 * PvpTvalue * PvpElemental2 * percentageElemental;
    output.PvPTotalTakenHit = ((portionNonElemental ?? 0) + (portionElemental ?? 0)) * PvpMultiplier;

    if (breakdown) {
      breakdown.PvPTotalTakenHit = [];
      const percentBoth = (percentageNonElemental > 0) && (percentageElemental > 0);
      breakdown.PvPTotalTakenHit.push(s_format('Pvp Formula is (D/(T*M))^E*T*%s, where D is the damage, T is the time taken,', percentBoth ? 'M*P' : 'M'));
      breakdown.PvPTotalTakenHit.push(s_format(' M is the multiplier%s', percentBoth ? ', E is the exponent and P is the percentage of that type (ele or non ele)' : ' and E is the exponent'));
      if (percentBoth) {
        breakdown.PvPTotalTakenHit.push(s_format('(M= %.1f for ele and %.1f for non-ele)(E= %.2f for ele and %.2f for non-ele)', PvpElemental2, PvpNonElemental2, PvpElemental1, PvpNonElemental1));
        breakdown.PvPTotalTakenHit.push(s_format('(%.1f / (%.2f * %.1f)) ^ %.2f * %.2f * %.1f * %.2f = %.1f', output.totalTakenHit, PvpTvalue, PvpNonElemental2, PvpNonElemental1, PvpTvalue, PvpNonElemental2, percentageNonElemental, portionNonElemental));
        breakdown.PvPTotalTakenHit.push(s_format('(%.1f / (%.2f * %.1f)) ^ %.2f * %.2f * %.1f * %.2f = %.1f', output.totalTakenHit, PvpTvalue, PvpElemental2, PvpElemental1, PvpTvalue, PvpElemental2, percentageElemental, portionElemental));
        breakdown.PvPTotalTakenHit.push(s_format('(portionNonElemental + portionElemental)%s', PvpMultiplier !== 1 ? ' * PvP multiplier' : ' '));
        if (PvpMultiplier !== 1) {
          breakdown.PvPTotalTakenHit.push(s_format('(%.1f + %.1f) * %g', portionNonElemental, portionElemental, PvpMultiplier));
        } else {
          breakdown.PvPTotalTakenHit.push(s_format('%.1f + %.1f', portionNonElemental, portionElemental));
        }
      } else if (percentageElemental <= 0) {
        breakdown.PvPTotalTakenHit.push(s_format('(M= %.1f for non-ele)(E= %.2f for non-ele)', PvpNonElemental2, PvpNonElemental1));
        breakdown.PvPTotalTakenHit.push(s_format('(%.1f / (%.2f * %.1f)) ^ %.2f * %.2f * %.1f = %.1f', output.totalTakenHit, PvpTvalue, PvpNonElemental2, PvpNonElemental1, PvpTvalue, PvpNonElemental2, portionNonElemental));
        if (PvpMultiplier !== 1) {
          breakdown.PvPTotalTakenHit.push(s_format('%.1f * %g ^8(portionNonElemental * PvP multiplier)', portionNonElemental, PvpMultiplier));
        }
      } else if (percentageNonElemental <= 0) {
        breakdown.PvPTotalTakenHit.push(s_format('(M= %.1f for ele)(E= %.2f for ele)', PvpElemental2, PvpElemental1));
        breakdown.PvPTotalTakenHit.push(s_format('(%.1f / (%.2f * %.1f)) ^ %.2f * %.2f * %.1f = %.1f', output.totalTakenHit, PvpTvalue, PvpElemental2, PvpElemental1, PvpTvalue, PvpElemental2, portionElemental));
        if (PvpMultiplier !== 1) {
          breakdown.PvPTotalTakenHit.push(s_format('%.1f * %g ^8(portionElemental * PvP multiplier)', portionElemental, PvpMultiplier));
        }
      }
      breakdown.PvPTotalTakenHit.push(s_format('= %.1f', output.PvPTotalTakenHit));
    }
  }

  // maximum hit taken
  {
    // fix total pools, as they aren't used anymore
    for (const damageType of dmgTypeList) {
      // ward
      if (modDB.Sum('BASE', undefined, 'WardBypass') === 0) {
        output[`${damageType}TotalHitPool`] = output[`${damageType}TotalHitPool`] + output.Ward;
      }
      // aegis
      output[`${damageType}TotalHitPool`] = output[`${damageType}TotalHitPool`] + m_max(m_max(output[`${damageType}Aegis`], output.sharedAegis), (isElemental[damageType] ? output[`${damageType}AegisDisplay`] : undefined) ?? 0);
      // guard skill
      // the 0 + makes this the shared rate alone, and the shared limit below, as in Lua
      const GuardAbsorbRate = output.sharedGuardAbsorbRate ?? 0 + output[`${damageType}GuardAbsorbRate`];
      if (GuardAbsorbRate > 0) {
        const GuardAbsorb = output.sharedGuardAbsorb ?? 0 + output[`${damageType}GuardAbsorb`];
        if (GuardAbsorbRate >= 100) {
          output[`${damageType}TotalHitPool`] = output[`${damageType}TotalHitPool`] + GuardAbsorb;
        } else {
          const poolProtected = GuardAbsorb / (GuardAbsorbRate / 100) * (1 - GuardAbsorbRate / 100);
          output[`${damageType}TotalHitPool`] = m_max(output[`${damageType}TotalHitPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalHitPool`], poolProtected) / (1 - GuardAbsorbRate / 100);
        }
      }
      // from allies before you
      // frost shield
      if (output.FrostShieldLife > 0) {
        const poolProtected = output.FrostShieldLife / (output.FrostShieldDamageMitigation / 100) * (1 - output.FrostShieldDamageMitigation / 100);
        output[`${damageType}TotalHitPool`] = m_max(output[`${damageType}TotalHitPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalHitPool`], poolProtected) / (1 - output.FrostShieldDamageMitigation / 100);
      }
      // spectres
      if (truthy(output.TotalSpectreLife) && output.TotalSpectreLife > 0) {
        const poolProtected = output.TotalSpectreLife / (output.SpectreAllyDamageMitigation / 100) * (1 - output.SpectreAllyDamageMitigation / 100);
        output[`${damageType}TotalHitPool`] = m_max(output[`${damageType}TotalHitPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalHitPool`], poolProtected) / (1 - output.SpectreAllyDamageMitigation / 100);
      }
      // totems
      if (truthy(output.TotalTotemLife) && output.TotalTotemLife > 0) {
        const poolProtected = output.TotalTotemLife / (output.TotemAllyDamageMitigation / 100) * (1 - output.TotemAllyDamageMitigation / 100);
        output[`${damageType}TotalHitPool`] = m_max(output[`${damageType}TotalHitPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalHitPool`], poolProtected) / (1 - output.TotemAllyDamageMitigation / 100);
      }
      if (truthy(output.TotalVaalRejuvenationTotemLife) && output.TotalVaalRejuvenationTotemLife > 0) {
        const poolProtected = output.TotalVaalRejuvenationTotemLife / (output.VaalRejuvenationTotemAllyDamageMitigation / 100) * (1 - output.VaalRejuvenationTotemAllyDamageMitigation / 100);
        output[`${damageType}TotalHitPool`] = m_max(output[`${damageType}TotalHitPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalHitPool`], poolProtected) / (1 - output.VaalRejuvenationTotemAllyDamageMitigation / 100);
      }
      if (truthy(output.TotalRadianceSentinelLife) && output.TotalRadianceSentinelLife > 0) {
        const poolProtected = output.TotalRadianceSentinelLife / (output.RadianceSentinelAllyDamageMitigation / 100) * (1 - output.RadianceSentinelAllyDamageMitigation / 100);
        output[`${damageType}TotalHitPool`] = m_max(output[`${damageType}TotalHitPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalHitPool`], poolProtected) / (1 - output.RadianceSentinelAllyDamageMitigation / 100);
      }
      // companions
      if (truthy(output.TotalCompanionLife) && output.TotalCompanionLife > 0) {
        if (output.CompanionAllyDamageMitigation >= 100) {
          output[`${damageType}TotalHitPool`] = output[`${damageType}TotalHitPool`] + output.TotalCompanionLife;
        } else {
          const poolProtected = output.TotalCompanionLife / (output.CompanionAllyDamageMitigation / 100) * (1 - output.CompanionAllyDamageMitigation / 100);
          output[`${damageType}TotalHitPool`] = m_max(output[`${damageType}TotalHitPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalHitPool`], poolProtected) / (1 - output.CompanionAllyDamageMitigation / 100);
        }
      }
      // soul link
      if (truthy(output.AlliedEnergyShield) && output.AlliedEnergyShield > 0) {
        const poolProtected = output.AlliedEnergyShield / (output.SoulLinkMitigation / 100) * (1 - output.SoulLinkMitigation / 100);
        output[`${damageType}TotalHitPool`] = m_max(output[`${damageType}TotalHitPool`] - poolProtected, 0) + m_min(output[`${damageType}TotalHitPool`], poolProtected) / (1 - output.SoulLinkMitigation / 100);
      }
    }

    for (const damageType of dmgTypeList) {
      let partMin = Infinity;
      let useConversionSmoothing = false;
      for (const damageConvertedType of dmgTypeList) {
        const convertPercent = actor.damageShiftTable[damageType][damageConvertedType];
        const takenFlat = output[`${damageConvertedType}takenFlat`];
        if (convertPercent > 0 || takenFlat !== 0) {
          let hitTaken = 0;
          const effectiveAppliedArmour = output[`${damageConvertedType}EffectiveAppliedArmour`];
          const damageConvertedMulti = convertPercent / 100;
          const totalHitPool = output[`${damageConvertedType}TotalHitPool`];
          const totalTakenMulti = output[`${damageConvertedType}AfterReductionTakenHitMulti`] * (1 - output.VaalArcticArmourMitigation);
          if (damageConvertedMulti <= 0) {
            const takenWithoutIncoming = m_max(takenFlat, 0) * totalTakenMulti;
            hitTaken = takenWithoutIncoming >= totalHitPool ? 0 : Infinity;
          } else if (effectiveAppliedArmour === 0 && convertPercent === 100) { // use a simpler calculation for no armour DR
            const totalResistMult = output[`${damageConvertedType}ResistTakenHitMulti`];
            const drMulti = totalResistMult * (1 - output[`${damageConvertedType}DamageReduction`] / 100);
            hitTaken = m_max(totalHitPool / damageConvertedMulti / drMulti - takenFlat, 0) / totalTakenMulti;
          } else {
            // get relevant raw reductions and reduction modifiers
            const totalResistMult = output[`${damageConvertedType}ResistTakenHitMulti`];

            const reductionPercent = modDB.Flag(undefined, `SelfIgnoreBase${damageConvertedType}DamageReduction`) ? 0 : output[`Base${damageConvertedType}DamageReductionWhenHit`] ?? output[`Base${damageConvertedType}DamageReduction`];
            const enemyOverwhelmPercent = modDB.Flag(undefined, `SelfIgnore${damageConvertedType}DamageReduction`) ? 0 : output[`${damageConvertedType}EnemyOverwhelm`];
            const flatDR = reductionPercent / 100;

            // We know the damage and armour calculation chain. The important part for max hit calculations is:
            // 		armourDR = AppliedArmour / (AppliedArmour + data.misc.ArmourRatio * RAW * DamageConvertedMulti)
            // 		drMulti = 1 - max(min(armourDR + FlatDR, MaxReduction) - Overwhelm, 0)	-- min and max is complicated to actually math out so skip caps first and tack it on later. Result should be close enough
            // 		dmgAfterRes = RAW * DamageConvertedMulti * drMulti * ResistanceMulti
            // 		damageTaken = (dmgAfterRes + takenFlat) * TakenMulti
            // If we consider damageTaken to be the total hit pool of the actor, we can go backwards in the chain until we find the max hit - the RAW damage.
            // Unfortunately the above is slightly simplified and is missing a line that *really* complicates stuff for exact calculations:
            // 		damageTaken = damageTakenAsPhys + damageTakenAsFire + damageTakenAsCold + damageTakenAsLightning + damageTakenAsChaos
            // Trying to solve that for RAW might require solving a polynomial equation of 6th degree, so this solution settles for solving the parts independently and then approximating the final result
            //
            // To solve only one part the above can be expressed as this:
            // 		RAW * RAW * data.misc.ArmourRatio * DamageConvertedMulti * (1 - FlatDR + Overwhelm)
            // 		+ RAW * (AppliedArmour * (1 - FlatDR + Overwhelm) - AppliedArmour - (damageTaken / TakenMulti - takenFlat) / (DamageConvertedMulti * ResistanceMulti) * data.misc.ArmourRatio * DamageConvertedMulti)
            // 		- (damageTaken / TakenMulti - takenFlat) / (DamageConvertedMulti * ResistanceMulti) * AppliedArmour = 0
            // Which means that
            // 		RAW = [quadratic]

            const oneMinusFlatPlusOverwhelm = 1 - flatDR + enemyOverwhelmPercent / 100;
            const HP_tTM_tF_DCM_tRM = (totalHitPool / totalTakenMulti - takenFlat) / (damageConvertedMulti * totalResistMult);

            const a = data.misc.ArmourRatio * damageConvertedMulti * oneMinusFlatPlusOverwhelm;
            const b = effectiveAppliedArmour * oneMinusFlatPlusOverwhelm - effectiveAppliedArmour - HP_tTM_tF_DCM_tRM * data.misc.ArmourRatio * damageConvertedMulti;
            const c = -HP_tTM_tF_DCM_tRM * effectiveAppliedArmour;

            const RAW = a !== 0 ? (Math.sqrt(m_max(b * b - 4 * a * c, 0)) - b) / (2 * a) : Infinity;

            // tack on some caps
            const noDRMaxHit = totalHitPool / damageConvertedMulti / totalResistMult / totalTakenMulti * (1 - takenFlat * totalTakenMulti / totalHitPool);
            const maxDRMaxHit = noDRMaxHit / (1 - (output[`${damageType}DamageReductionMax`] - enemyOverwhelmPercent) / 100);
            hitTaken = Math.floor(m_max(m_min(RAW, maxDRMaxHit), noDRMaxHit));
            useConversionSmoothing = useConversionSmoothing || convertPercent !== 100;
          }
          partMin = m_min(partMin, hitTaken);
        }
      }

      const enemyDamageMult = output[`${damageType}EnemyDamageMult`];

      let finalMaxHit: any;
      if (partMin === Infinity) {
        finalMaxHit = Infinity;
      } else if (useConversionSmoothing) {
        let passIncomingDamage = partMin;
        let previousOverkill: any;
        for (let n = 1; n <= data.misc.maxHitSmoothingPasses; n++) {
          const [, passDamages] = takenHitFromDamage(passIncomingDamage, damageType, actor);
          const passPools = reducePoolsByDamage(undefined, passDamages, actor);
          const passOverkill = passPools.OverkillDamage - passPools.hitPoolRemaining;
          let passRatio = 0;
          for (const [partType] of pairs(passDamages)) {
            const partPool = output[`${partType}TotalHitPool`] ?? 0;
            if (partPool > 0) {
              passRatio = m_max(passRatio, (passOverkill + partPool) / partPool);
            }
          }
          if (passRatio <= 0) {
            passRatio = 1;
          }
          let stepSize = 1;
          if (n > 1 && truthy(previousOverkill) && previousOverkill !== 0 && previousOverkill === previousOverkill) {
            stepSize = m_min(Math.abs((passOverkill - previousOverkill) / previousOverkill), 2);
          }
          const stepAdjust = stepSize > 1 ? -passOverkill / stepSize : n > 1 ? -passOverkill * stepSize : 0;
          previousOverkill = passOverkill;
          passIncomingDamage = (passIncomingDamage + stepAdjust) / Math.sqrt(passRatio);
          if (passOverkill < 1 && passOverkill > -1) {
            break;
          }
        }

        finalMaxHit = round(passIncomingDamage / enemyDamageMult);
      } else {
        finalMaxHit = round(partMin / enemyDamageMult);
      }

      const maxHitCurType = `${damageType}MaximumHitTaken`;
      output[maxHitCurType] = finalMaxHit;

      if (breakdown) {
        breakdown[maxHitCurType] = withFields([], {
          label: 'Maximum hit damage breakdown',
          rowList: [],
          colList: [
            { label: 'Type', key: 'type' },
            { label: 'Pool', key: 'pool' },
            { label: 'Incoming', key: 'incoming' },
            { label: 'Multi', key: 'multi' },
            { label: 'Taken', key: 'taken' },
          ],
        });

        let [fullTaken, takenDamages] = takenHitFromDamage(finalMaxHit * enemyDamageMult, damageType, actor);
        fullTaken = fullTaken === fullTaken ? fullTaken : 0;

        for (const [takenType, takenAmt] of pairs(takenDamages)) {
          const conversion = actor.damageShiftTable[damageType][takenType];
          const incoming = finalMaxHit * enemyDamageMult * conversion / 100;
          const nanToZero = takenAmt === takenAmt ? takenAmt : 0;
          takenDamages[takenType] = nanToZero;
          breakdown[maxHitCurType].rowList.push({
            type: s_format('%d%% as %s', conversion, takenType),
            pool: s_format('%d', output[`${takenType}TotalHitPool`]),
            incoming: s_format('%.0f', incoming),
            multi: s_format('x%.3f', nanToZero / incoming),
            taken: s_format('%.0f', nanToZero),
          });
        }

        const fullMulti = fullTaken / finalMaxHit / enemyDamageMult;
        breakdown[maxHitCurType].push('^8Maximum hit is calculated in reverse -');
        breakdown[maxHitCurType].push('^8from health pools, via damage reductions, to the max hit:');
        breakdown[maxHitCurType].push(s_format('%d ^8(used pool)', fullTaken));
        if (round(fullMulti, 2) !== 1) {
          breakdown[maxHitCurType].push(s_format('/ %.2f ^8(modifiers to damage taken)', fullMulti));
        }
        if (enemyDamageMult !== 1) {
          breakdown[maxHitCurType].push(s_format('/ %.2f ^8(modifiers to enemy damage)', enemyDamageMult));
        }
        breakdown[maxHitCurType].push(s_format('= %.0f ^8maximum survivable enemy damage%s', finalMaxHit, useConversionSmoothing ? ' (approximate)' : ''));

        breakdown[maxHitCurType].push('^8Such a hit would drain the following resources:');
        breakdown[maxHitCurType] = incomingDamageBreakdown(breakdown[maxHitCurType], reducePoolsByDamage(undefined, takenDamages, actor), output);
        if (breakdown[`${damageType}DamageReduction`]?.graph) {
          breakdown[`${damageType}DamageReduction`].graph.maxHit = finalMaxHit;
        }
      }
    }

    // second minimum used for power calcs, as there are issues using average or minimum
    let minimum = Infinity;
    let SecondMinimum = Infinity;
    for (const damageType of dmgTypeList) {
      if (output[`${damageType}MaximumHitTaken`] < minimum) {
        SecondMinimum = minimum;
        minimum = output[`${damageType}MaximumHitTaken`];
      } else if (output[`${damageType}MaximumHitTaken`] < SecondMinimum) {
        SecondMinimum = output[`${damageType}MaximumHitTaken`];
      }
    }
    output.SecondMinimalMaximumHitTaken = SecondMinimum;
  }

  // effective health pool vs dots
  for (const damageType of dmgTypeList) {
    output[`${damageType}DotEHP`] = output[`${damageType}TotalPool`] / output[`${damageType}TakenDotMult`];
    if (breakdown) {
      breakdown[`${damageType}DotEHP`] = [
        s_format('Total Pool: %d', output[`${damageType}TotalPool`]),
        s_format('Dot Damage Taken modifier: %.2f', output[`${damageType}TakenDotMult`]),
        s_format('Total Effective Dot Pool: %d', output[`${damageType}DotEHP`]),
      ];
    }
  }

  // degens
  {
    output.TotalBuildDegen = 0;
    for (const damageType of dmgTypeList) {
      const baseVal = modDB.Sum('BASE', undefined, `${damageType}Degen`);
      if (baseVal > 0) {
        for (const [damageConvertedType, convertPercent] of pairs(actor.damageOverTimeShiftTable[damageType])) {
          if (convertPercent > 0) {
            const total = baseVal * (convertPercent / 100) * output[`${damageConvertedType}TakenDotMult`];
            output[`${damageConvertedType}BuildDegen`] = (output[`${damageConvertedType}BuildDegen`] ?? 0) + total;
            output.TotalBuildDegen = output.TotalBuildDegen + total;
            if (breakdown) {
              breakdown.TotalBuildDegen = breakdown.TotalBuildDegen ?? {
                rowList: [],
                colList: [
                  { label: 'Base Type', key: 'type' },
                  { label: 'Final Type', key: 'type2' },
                  { label: 'Base', key: 'base' },
                  { label: 'Taken As Percent', key: 'conv' },
                  { label: 'Multiplier', key: 'mult' },
                  { label: 'Total', key: 'total' },
                ],
              };
              breakdown.TotalBuildDegen.rowList.push({
                type: damageType,
                type2: damageConvertedType,
                base: s_format('%.1f', baseVal),
                conv: s_format('x %.2f%%', convertPercent),
                mult: s_format('x %.2f', output[`${damageConvertedType}TakenDotMult`]),
                total: s_format('%.1f', total),
              });
              breakdown[`${damageConvertedType}BuildDegen`] = breakdown[`${damageConvertedType}BuildDegen`] ?? {
                rowList: [],
                colList: [
                  { label: 'Base Type', key: 'type' },
                  { label: 'Base', key: 'base' },
                  { label: 'Taken As Percent', key: 'conv' },
                  { label: 'Multiplier', key: 'mult' },
                  { label: 'Total', key: 'total' },
                ],
              };
              breakdown[`${damageConvertedType}BuildDegen`].rowList.push({
                type: damageType,
                base: s_format('%.1f', baseVal),
                conv: s_format('x %.2f%%', convertPercent),
                mult: s_format('x %.2f', output[`${damageConvertedType}TakenDotMult`]),
                total: s_format('%.1f', total),
              });
            }
          }
        }
      }
    }
    if (output.TotalBuildDegen === 0) {
      output.TotalBuildDegen = undefined;
    } else {
      output.NetLifeRegen = output.LifeRegenRecovery;
      output.NetManaRegen = output.ManaRegenRecovery;
      output.NetEnergyShieldRegen = output.EnergyShieldRegenRecovery;
      output.NetWardRegen = output.WardRegenRecovery;
      let totalLifeDegen = 0;
      let totalManaDegen = 0;
      let totalEnergyShieldDegen = 0;
      if (breakdown) {
        breakdown.NetLifeRegen = withFields([], {
          label: 'Total Life Degen',
          rowList: [],
          colList: [
            { label: 'Type', key: 'type' },
            { label: 'Degen', key: 'degen' },
          ],
        });
        breakdown.NetManaRegen = withFields([], {
          label: 'Total Mana Degen',
          rowList: [],
          colList: [
            { label: 'Type', key: 'type' },
            { label: 'Degen', key: 'degen' },
          ],
        });
        breakdown.NetEnergyShieldRegen = withFields([], {
          label: 'Total Energy Shield Degen',
          rowList: [],
          colList: [
            { label: 'Type', key: 'type' },
            { label: 'Degen', key: 'degen' },
          ],
        });
      }
      for (const damageType of dmgTypeList) {
        if (truthy(output[`${damageType}BuildDegen`])) {
          let energyShieldDegen = 0;
          let lifeDegen = 0;
          let manaDegen = 0;
          const takenFromMana = output[`${damageType}MindOverMatter`] + output.sharedMindOverMatter;
          if (output.EnergyShieldRegenRecovery > 0) {
            if (modDB.Flag(undefined, 'EnergyShieldProtectsMana')) {
              lifeDegen = output[`${damageType}BuildDegen`] * (1 - takenFromMana / 100);
              energyShieldDegen = output[`${damageType}BuildDegen`] * (1 - output[`${damageType}EnergyShieldBypass`] / 100) * (takenFromMana / 100);
            } else {
              lifeDegen = output[`${damageType}BuildDegen`] * (output[`${damageType}EnergyShieldBypass`] / 100) * (1 - takenFromMana / 100);
              energyShieldDegen = output[`${damageType}BuildDegen`] * (1 - output[`${damageType}EnergyShieldBypass`] / 100);
            }
            manaDegen = output[`${damageType}BuildDegen`] * (output[`${damageType}EnergyShieldBypass`] / 100) * (takenFromMana / 100);
          } else {
            lifeDegen = output[`${damageType}BuildDegen`] * (1 - takenFromMana / 100);
            manaDegen = output[`${damageType}BuildDegen`] * (takenFromMana / 100);
          }
          totalLifeDegen = totalLifeDegen + lifeDegen;
          totalManaDegen = totalManaDegen + manaDegen;
          totalEnergyShieldDegen = totalEnergyShieldDegen + energyShieldDegen;
          if (breakdown) {
            breakdown.NetLifeRegen.rowList.push({
              type: s_format('%s', damageType),
              degen: s_format('%.2f', lifeDegen),
            });
            breakdown.NetManaRegen.rowList.push({
              type: s_format('%s', damageType),
              degen: s_format('%.2f', manaDegen),
            });
            breakdown.NetEnergyShieldRegen.rowList.push({
              type: s_format('%s', damageType),
              degen: s_format('%.2f', energyShieldDegen),
            });
          }
        }
      }
      output.NetLifeRegen = output.NetLifeRegen - totalLifeDegen;
      output.NetManaRegen = output.NetManaRegen - totalManaDegen;
      output.NetEnergyShieldRegen = output.NetEnergyShieldRegen - totalEnergyShieldDegen;
      output.TotalNetRegen = output.NetLifeRegen + output.NetManaRegen + output.NetEnergyShieldRegen + output.NetWardRegen;
      if (breakdown) {
        breakdown.NetLifeRegen.push(s_format('%.1f ^8(total life regen)', output.LifeRegenRecovery));
        breakdown.NetLifeRegen.push(s_format('- %.1f ^8(total life degen)', totalLifeDegen));
        breakdown.NetLifeRegen.push(s_format('= %.1f', output.NetLifeRegen));
        breakdown.NetManaRegen.push(s_format('%.1f ^8(total mana regen)', output.ManaRegenRecovery));
        breakdown.NetManaRegen.push(s_format('- %.1f ^8(total mana degen)', totalManaDegen));
        breakdown.NetManaRegen.push(s_format('= %.1f', output.NetManaRegen));
        breakdown.NetWardRegen = [s_format('%.1f ^8(total runic ward regen)', output.WardRegenRecovery)];
        breakdown.NetEnergyShieldRegen.push(s_format('%.1f ^8(total energy shield regen)', output.EnergyShieldRegenRecovery));
        breakdown.NetEnergyShieldRegen.push(s_format('- %.1f ^8(total energy shield degen)', totalEnergyShieldDegen));
        breakdown.NetEnergyShieldRegen.push(s_format('= %.1f', output.NetEnergyShieldRegen));
        breakdown.TotalNetRegen = [
          s_format('Net Life Regen: %.1f', output.NetLifeRegen),
          s_format('+ Net Mana Regen: %.1f', output.NetManaRegen),
          s_format('+ Net Energy Shield Regen: %.1f', output.NetEnergyShieldRegen),
          s_format('+ Net Runic Ward Regen: %.1f', output.NetWardRegen),
          s_format('= Total Net Regen: %.1f', output.TotalNetRegen),
        ];
      }
    }
    const enemyCritAilmentEffect = 1 + (output.EnemyCritChance ?? 0) / 100 * 0.5 * (1 - output.CritExtraDamageReduction / 100);
    // this is just used so that ailments don't always showup if the enemy has no other way of applying the ailment and they have a low crit chance
    const enemyCritThreshold = 10.1;
    const enemyBleedChance = 0;
    let enemyIgniteChance = 0;
    if (output.SelfIgniteEffect !== 0 && output.IgniteAvoidChance < 100 && output.SelfIgniteDuration !== 0 && damageCategoryConfig !== 'DamageOverTime') {
      enemyIgniteChance = enemyDB.Sum('BASE', undefined, 'IgniteChance', 'ElementalAilmentChance', 'AilmentChance');
      const enemyCritAilmentChance = (!modDB.Flag(undefined, 'CritsOnYouDontAlwaysApplyElementalAilments') ? (((output.EnemyCritChance > enemyCritThreshold || enemyIgniteChance > 0) ? output.EnemyCritChance : undefined) ?? 0) : undefined) ?? 0;
      enemyIgniteChance = (enemyCritAilmentChance + (1 - enemyCritAilmentChance / 100) * enemyIgniteChance) * (1 - output.IgniteAvoidChance / 100);
    }
    let enemyPoisonChance = 0;
    if (output.SelfPoisonEffect !== 0 && output.PoisonAvoidChance < 100 && output.SelfPoisonDuration !== 0 && damageCategoryConfig !== 'DamageOverTime') {
      enemyPoisonChance = enemyDB.Sum('BASE', undefined, 'PoisonChance') * (1 - output.PoisonAvoidChance / 100);
    }
    if (damageCategoryConfig === 'DamageOverTime' || (enemyIgniteChance + enemyPoisonChance + enemyBleedChance) > 0) {
      output.TotalDegen = output.TotalBuildDegen ?? 0;
      if (damageCategoryConfig === 'DamageOverTime') {
        for (const damageType of dmgTypeList) {
          let source = 'Config';
          let baseVal = tonumber(env.configInput[`enemy${damageType}Damage`]);
          if (baseVal === undefined) {
            source = 'Default';
            baseVal = tonumber(env.configPlaceholder[`enemy${damageType}Damage`]) ?? 0;
          }
          if (baseVal > 0) {
            for (const [damageConvertedType, convertPercent] of pairs(actor.damageOverTimeShiftTable[damageType])) {
              if (convertPercent > 0) {
                const total = baseVal * (convertPercent / 100) * output[`${damageConvertedType}TakenDotMult`];
                output[`${damageConvertedType}EnemyDegen`] = (output[`${damageConvertedType}EnemyDegen`] ?? 0) + total;
                output.TotalDegen = output.TotalDegen + total;
                if (breakdown) {
                  breakdown.TotalDegen = breakdown.TotalDegen ?? {
                    rowList: [],
                    colList: [
                      { label: 'Source', key: 'source' },
                      { label: 'Base Type', key: 'type' },
                      { label: 'Final Type', key: 'type2' },
                      { label: 'Base', key: 'base' },
                      { label: 'Taken As Percent', key: 'conv' },
                      { label: 'Multiplier', key: 'mult' },
                      { label: 'Total', key: 'total' },
                    ],
                  };
                  breakdown.TotalDegen.rowList.push({
                    source: source,
                    type: damageType,
                    type2: damageConvertedType,
                    base: s_format('%.1f', baseVal),
                    conv: s_format('x %.2f%%', convertPercent),
                    mult: s_format('x %.2f', output[`${damageConvertedType}TakenDotMult`]),
                    total: s_format('%.1f', total),
                  });
                  breakdown[`${damageConvertedType}EnemyDegen`] = breakdown[`${damageConvertedType}EnemyDegen`] ?? {
                    rowList: [],
                    colList: [
                      { label: 'Source', key: 'source' },
                      { label: 'Base Type', key: 'type' },
                      { label: 'Base', key: 'base' },
                      { label: 'Taken As Percent', key: 'conv' },
                      { label: 'Multiplier', key: 'mult' },
                      { label: 'Total', key: 'total' },
                    ],
                  };
                  breakdown[`${damageConvertedType}EnemyDegen`].rowList.push({
                    source: source,
                    type: damageType,
                    base: s_format('%.1f', baseVal),
                    conv: s_format('x %.2f%%', convertPercent),
                    mult: s_format('x %.2f', output[`${damageConvertedType}TakenDotMult`]),
                    total: s_format('%.1f', total),
                  });
                }
              }
            }
          }
        }
      } else if ((enemyIgniteChance + enemyPoisonChance + enemyBleedChance) > 0) {
        const ailmentList: any = {};
        if (enemyBleedChance > 0) {
          ailmentList.Bleed = { damageType: 'Physical', sourceTypes: ['Physical'] };
        }
        if (enemyIgniteChance > 0) {
          ailmentList.Ignite = { damageType: 'Fire', sourceTypes: enemyDB.Flag(undefined, 'AllDamageIgnites') ? dmgTypeList : ['Fire'] };
        }
        if (enemyPoisonChance > 0) {
          ailmentList.Poison = { damageType: 'Chaos', sourceTypes: ['Physical', 'Chaos'] };
        }
        for (const [source, ailment] of pairs(ailmentList)) {
          let baseVal = 0;
          for (const damageType of ailment.sourceTypes) {
            baseVal = baseVal + output[`${damageType}TakenDamage`];
          }
          baseVal = baseVal * data.misc[`${source}PercentBase`] * (enemyCritAilmentEffect / output.EnemyCritEffect) * output[`Self${source}Effect`] / 100;
          if (baseVal > 0) {
            for (const [damageConvertedType, convertPercent] of pairs(actor.damageOverTimeShiftTable[ailment.damageType])) {
              if (convertPercent > 0) {
                const total = baseVal * (convertPercent / 100) * output[`${damageConvertedType}TakenDotMult`];
                output[`${damageConvertedType}EnemyDegen`] = (output[`${damageConvertedType}EnemyDegen`] ?? 0) + total;
                output.TotalDegen = output.TotalDegen + total;
                if (breakdown) {
                  breakdown.TotalDegen = breakdown.TotalDegen ?? {
                    rowList: [],
                    colList: [
                      { label: 'Source', key: 'source' },
                      { label: 'Base Type', key: 'type' },
                      { label: 'Final Type', key: 'type2' },
                      { label: 'Base', key: 'base' },
                      { label: 'Taken As Percent', key: 'conv' },
                      { label: 'Multiplier', key: 'mult' },
                      { label: 'Total', key: 'total' },
                    ],
                  };
                  breakdown.TotalDegen.rowList.push({
                    source: source,
                    type: ailment.damageType,
                    type2: damageConvertedType,
                    base: s_format('%.1f', baseVal),
                    conv: s_format('x %.2f%%', convertPercent),
                    mult: s_format('x %.2f', output[`${damageConvertedType}TakenDotMult`]),
                    total: s_format('%.1f', total),
                  });
                  breakdown[`${damageConvertedType}EnemyDegen`] = breakdown[`${damageConvertedType}EnemyDegen`] ?? {
                    rowList: [],
                    colList: [
                      { label: 'Source', key: 'source' },
                      { label: 'Base Type', key: 'type' },
                      { label: 'Base', key: 'base' },
                      { label: 'Taken As Percent', key: 'conv' },
                      { label: 'Multiplier', key: 'mult' },
                      { label: 'Total', key: 'total' },
                    ],
                  };
                  breakdown[`${damageConvertedType}EnemyDegen`].rowList.push({
                    source: source,
                    type: ailment.damageType,
                    base: s_format('%.1f', baseVal),
                    conv: s_format('x %.2f%%', convertPercent),
                    mult: s_format('x %.2f', output[`${damageConvertedType}TakenDotMult`]),
                    total: s_format('%.1f', total),
                  });
                }
              }
            }
          }
        }
      }
      if (output.TotalDegen === (output.TotalBuildDegen ?? 0)) {
        output.TotalDegen = undefined;
      } else {
        output.ComprehensiveNetLifeRegen = output.LifeRegenRecovery;
        output.ComprehensiveNetManaRegen = output.ManaRegenRecovery;
        output.ComprehensiveNetWardRegen = output.WardRegenRecovery;
        output.ComprehensiveNetEnergyShieldRegen = output.EnergyShieldRegenRecovery;
        let totalLifeDegen = 0;
        let totalManaDegen = 0;
        let totalEnergyShieldDegen = 0;
        if (breakdown) {
          breakdown.ComprehensiveNetLifeRegen = withFields([], {
            label: 'Total Life Degen',
            rowList: [],
            colList: [
              { label: 'Type', key: 'type' },
              { label: 'Degen', key: 'degen' },
            ],
          });
          breakdown.ComprehensiveNetManaRegen = withFields([], {
            label: 'Total Mana Degen',
            rowList: [],
            colList: [
              { label: 'Type', key: 'type' },
              { label: 'Degen', key: 'degen' },
            ],
          });
          breakdown.ComprehensiveNetEnergyShieldRegen = withFields([], {
            label: 'Total Energy Shield Degen',
            rowList: [],
            colList: [
              { label: 'Type', key: 'type' },
              { label: 'Degen', key: 'degen' },
            ],
          });
        }
        for (const damageType of dmgTypeList) {
          const typeDegen = (output[`${damageType}BuildDegen`] ?? 0) + (output[`${damageType}EnemyDegen`] ?? 0);
          if (typeDegen !== 0) {
            let energyShieldDegen = 0;
            let lifeDegen = 0;
            let manaDegen = 0;
            const takenFromMana = output[`${damageType}MindOverMatter`] + output.sharedMindOverMatter;
            if (output.EnergyShieldRegenRecovery > 0) {
              if (modDB.Flag(undefined, 'EnergyShieldProtectsMana')) {
                lifeDegen = typeDegen * (1 - takenFromMana / 100);
                energyShieldDegen = typeDegen * (1 - output[`${damageType}EnergyShieldBypass`] / 100) * (takenFromMana / 100);
              } else {
                lifeDegen = typeDegen * (output[`${damageType}EnergyShieldBypass`] / 100) * (1 - takenFromMana / 100);
                energyShieldDegen = typeDegen * (1 - output[`${damageType}EnergyShieldBypass`] / 100);
              }
              manaDegen = typeDegen * (output[`${damageType}EnergyShieldBypass`] / 100) * (takenFromMana / 100);
            } else {
              lifeDegen = typeDegen * (1 - takenFromMana / 100);
              manaDegen = typeDegen * (takenFromMana / 100);
            }
            totalLifeDegen = totalLifeDegen + lifeDegen;
            totalManaDegen = totalManaDegen + manaDegen;
            totalEnergyShieldDegen = totalEnergyShieldDegen + energyShieldDegen;
            if (breakdown) {
              breakdown.ComprehensiveNetLifeRegen.rowList.push({
                type: s_format('%s', damageType),
                degen: s_format('%.2f', lifeDegen),
              });
              breakdown.ComprehensiveNetManaRegen.rowList.push({
                type: s_format('%s', damageType),
                degen: s_format('%.2f', manaDegen),
              });
              breakdown.ComprehensiveNetEnergyShieldRegen.rowList.push({
                type: s_format('%s', damageType),
                degen: s_format('%.2f', energyShieldDegen),
              });
            }
          }
        }
        output.ComprehensiveNetLifeRegen = output.ComprehensiveNetLifeRegen + (output.LifeRecoupRecoveryAvg ?? 0) - totalLifeDegen - (output.LifeLossLostAvg ?? 0);
        output.ComprehensiveNetManaRegen = output.ComprehensiveNetManaRegen + (output.ManaRecoupRecoveryAvg ?? 0) - totalManaDegen;
        output.ComprehensiveNetEnergyShieldRegen = output.ComprehensiveNetEnergyShieldRegen + (output.EnergyShieldRecoupRecoveryAvg ?? 0) - totalEnergyShieldDegen;
        output.ComprehensiveTotalNetRegen = output.ComprehensiveNetLifeRegen + output.ComprehensiveNetManaRegen + output.ComprehensiveNetWardRegen + output.ComprehensiveNetEnergyShieldRegen;
        if (breakdown) {
          breakdown.ComprehensiveNetLifeRegen.push(s_format('%.1f ^8(total life regen)', output.LifeRegenRecovery));
          if ((output.LifeRecoupRecoveryAvg ?? 0) !== 0) {
            breakdown.ComprehensiveNetLifeRegen.push(s_format('+ %.1f ^8(average life recoup)', output.LifeRecoupRecoveryAvg ?? 0));
          }
          breakdown.ComprehensiveNetLifeRegen.push(s_format('- %.1f ^8(total life degen)', totalLifeDegen));
          if ((output.LifeLossLostAvg ?? 0) !== 0) {
            breakdown.ComprehensiveNetLifeRegen.push(s_format('- %.1f ^8(average life lost over time)', output.LifeLossLostAvg ?? 0));
          }
          breakdown.ComprehensiveNetLifeRegen.push(s_format('= %.1f', output.ComprehensiveNetLifeRegen));
          breakdown.ComprehensiveNetManaRegen.push(s_format('%.1f ^8(total mana regen)', output.ManaRegenRecovery));
          if ((output.ManaRecoupRecoveryAvg ?? 0) !== 0) {
            breakdown.ComprehensiveNetManaRegen.push(s_format('+ %.1f ^8(average mana recoup)', output.ManaRecoupRecoveryAvg ?? 0));
          }
          breakdown.ComprehensiveNetManaRegen.push(s_format('- %.1f ^8(total mana degen)', totalManaDegen));
          breakdown.ComprehensiveNetManaRegen.push(s_format('= %.1f', output.ComprehensiveNetManaRegen));
          breakdown.ComprehensiveNetWardRegen = [s_format('%.1f ^8(total runic ward regen)', output.WardRegenRecovery)];
          breakdown.ComprehensiveNetEnergyShieldRegen.push(s_format('%.1f ^8(total energy shield regen)', output.EnergyShieldRegenRecovery));
          if ((output.EnergyShieldRecoupRecoveryAvg ?? 0) !== 0) {
            breakdown.ComprehensiveNetEnergyShieldRegen.push(s_format('+ %.1f ^8(average energy shield recoup)', output.EnergyShieldRecoupRecoveryAvg ?? 0));
          }
          breakdown.ComprehensiveNetEnergyShieldRegen.push(s_format('- %.1f ^8(total energy shield degen)', totalEnergyShieldDegen));
          breakdown.ComprehensiveNetEnergyShieldRegen.push(s_format('= %.1f', output.ComprehensiveNetEnergyShieldRegen));
          breakdown.ComprehensiveTotalNetRegen = [
            s_format('Net Life Regen: %.1f', output.ComprehensiveNetLifeRegen),
            s_format('+ Net Mana Regen: %.1f', output.ComprehensiveNetManaRegen),
            s_format('+ Net Runic Ward Regen: %.1f', output.ComprehensiveNetWardRegen),
            s_format('+ Net Energy Shield Regen: %.1f', output.ComprehensiveNetEnergyShieldRegen),
            s_format('= Total Net Regen: %.1f', output.ComprehensiveTotalNetRegen),
          ];
        }
      }
    }
  }

  // region Add breakdown to enemy incoming damage
  if (breakdown) {
    const takenHit: any = {};
    for (const damageType of dmgTypeList) {
      takenHit[damageType] = output[`${damageType}TakenHit`] > 0 ? output[`${damageType}TakenHit`] : undefined;
      breakdown.totalTakenHit.rowList.push({
        type: s_format('%s', damageType),
        incoming: s_format('%.1f incoming damage', output[`${damageType}TakenDamage`]),
        mult: s_format('x %.3f damage mult', output[`${damageType}TakenHitMult`]),
        value: s_format('%d', Math.ceil(output[`${damageType}TakenHit`])),
      });
    }
    const poolsRemaining = reducePoolsByDamage(undefined, takenHit, actor);

    breakdown.totalTakenHit.push('Such a hit would drain the following resources:');
    breakdown.totalTakenHit = incomingDamageBreakdown(breakdown.totalTakenHit, poolsRemaining, output);

    for (const damageType of dmgTypeList) {
      const breakdownTable: any = [];
      const resourcesLost = poolsRemaining.resourcesLostToTypeDamage[damageType];
      let resourcesLostSum = 0;

      breakdownTable.push(s_format('Final %s Damage taken:', damageType));
      breakdownTable.push(s_format('%.1f incoming damage', output[`${damageType}TakenDamage`]));
      breakdownTable.push(s_format('x %.3f damage mult', output[`${damageType}TakenHitMult`]));
      breakdownTable.push(s_format('= %.1f', output[`${damageType}TakenHit`]));

      breakdownTable.push('This part of the hit drains the following resources:');
      if (truthy(resourcesLost.frostShield)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.frostShield;
        breakdownTable.push(s_format(`\t%d ${colorCodes.GEM}Frost Shield Life`, resourcesLost.frostShield));
      }
      if (truthy(resourcesLost.spectres)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.spectres;
        breakdownTable.push(s_format(`\t%d ${colorCodes.GEM}Total Spectre Life`, resourcesLost.spectres));
      }
      if (truthy(resourcesLost.totems)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.totems;
        breakdownTable.push(s_format(`\t%d ${colorCodes.GEM}Total Totem Life`, resourcesLost.totems));
      }
      if (truthy(resourcesLost.vaalRejuvenationTotems)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.vaalRejuvenationTotems;
        breakdownTable.push(s_format(`\t%d ${colorCodes.GEM}Total Vaal Rejuvenation Totem Life`, resourcesLost.vaalRejuvenationTotems));
      }
      if (truthy(resourcesLost.radianceSentinel)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.radianceSentinel;
        breakdownTable.push(s_format(`\t%d ${colorCodes.GEM}Total Sentinel of Radiance Life`, resourcesLost.radianceSentinel));
      }
      if (truthy(resourcesLost.soulLink)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.soulLink;
        breakdownTable.push(s_format(`\t%d ${colorCodes.GEM}Total Allied Energy shield`, resourcesLost.soulLink));
      }
      if (truthy(resourcesLost.aegis)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.aegis;
        breakdownTable.push(s_format(`\t%d ${colorCodes.GEM}%s Aegis charge`, resourcesLost.aegis, damageType));
      }
      if (truthy(resourcesLost.sharedElementalAegis)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.sharedElementalAegis;
        breakdownTable.push(s_format(`\t%d ${colorCodes.GEM}Elemental Aegis charge`, resourcesLost.sharedElementalAegis));
      }
      if (truthy(resourcesLost.sharedAegis)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.sharedAegis;
        breakdownTable.push(s_format(`\t%d ${colorCodes.GEM}Shared Aegis charge`, resourcesLost.sharedAegis));
      }
      if (truthy(resourcesLost.guard)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.guard;
        breakdownTable.push(s_format(`\n\t%d ${colorCodes.SCOURGE}%s Guard charge`, resourcesLost.guard, damageType));
      }
      if (truthy(resourcesLost.sharedGuard)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.sharedGuard;
        breakdownTable.push(s_format(`\t%d ${colorCodes.SCOURGE}Shared Guard charge`, resourcesLost.sharedGuard));
      }
      if (truthy(resourcesLost.energyShield)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.energyShield;
        breakdownTable.push(s_format(`\t%d ${colorCodes.ES}Energy Shield%s`, resourcesLost.energyShield, (damageType === 'Chaos' && !modDB.Flag(undefined, 'ChaosNotDoubleESDamage')) || ''));
      }
      if (truthy(resourcesLost.eternalLifePrevented)) {
        breakdownTable.push(s_format(`\t%d ${colorCodes.POSITIVE}Life change prevented by Eternal Life`, resourcesLost.eternalLifePrevented));
      }
      if (truthy(resourcesLost.mana)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.mana;
        breakdownTable.push(s_format(`\t%d ${colorCodes.MANA}Mana`, resourcesLost.mana));
      }
      if (truthy(resourcesLost.lifeLossPrevented) && resourcesLost.lifeLossPrevented > 0) {
        resourcesLostSum = resourcesLostSum + resourcesLost.lifeLossPrevented;
        breakdownTable.push(s_format(`\t%d ${colorCodes.LIFE}Life ^7Loss Prevented`, resourcesLost.lifeLossPrevented));
      }
      if (truthy(resourcesLost.life) && resourcesLost.life > 0) {
        resourcesLostSum = resourcesLostSum + resourcesLost.life;
        breakdownTable.push(s_format(`\t%d ${colorCodes.LIFE}Life`, resourcesLost.life));
      }
      if (truthy(resourcesLost.runicWard)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.runicWard;
        breakdownTable.push(s_format(`\t%d ${colorCodes.WARD}Runic Ward`, resourcesLost.runicWard));
      }
      if (truthy(resourcesLost.overkill)) {
        resourcesLostSum = resourcesLostSum + resourcesLost.overkill;
        breakdownTable.push(s_format(`\t%d ${colorCodes.NEGATIVE}Overkill damage`, resourcesLost.overkill));
      }
      breakdownTable.push(s_format('\t^8(%d total)', resourcesLostSum));
      breakdown[`${damageType}TakenHit`] = breakdownTable;
    }
  }
  // endregion
}
