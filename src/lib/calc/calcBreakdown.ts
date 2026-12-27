// Carries over Path of Building's Modules/CalcBreakdown.lua (lines 1-671) at commit cce19dded62c: the generators of the breakdown lines.
// Colour codes such as ^8 stay in the text; the page strips or styles them.
import { colorCodes } from './common.ts';
import { data } from './data.ts';
import { s_format } from './format.ts';
export { s_format };

/** Lua treats everything but nil and false as true, 0 and "" included. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;

/**
 * The multipliers of a chain, Lua's `ipairs(chain)`. Lua mixes them with the named fields in one table; here a chain is an object with
 * the named fields (label, base, total, noTotal) and the multipliers under number keys (from 0 or 1), or an array that carries the named fields.
 */
function chainLines(chain: any): any[] {
  const lines: any[] = [];
  for (let i = Array.isArray(chain) || truthy(chain[0]) ? 0 : 1; chain[i] !== undefined && chain[i] !== null; i++) lines.push(chain[i]);
  return lines;
}

export function breakdownModule(modDB: any, output: any, actor?: any): Record<string, any> {
  const breakdown: Record<string, any> = {};

  breakdown.multiChain = function (out: any, chain: any): number {
    const base: number | undefined = (chain.base && chain.base[1]) ?? undefined;
    let multiplier = 1;
    let lines = 0; // lines is the total number of non 1 multipliers.
    if (truthy(chain.label)) {
      out.push(chain.label);
    }
    if (base !== undefined) {
      out.push(s_format(...(chain.base as [string, ...any[]])));
    }
    if (base !== 0) {
      for (const mult of chainLines(chain)) {
        if (truthy(mult[1]) && mult[1] !== 1) {
          multiplier = multiplier * mult[1];
          out.push('x ' + s_format(...(mult as [string, ...any[]])));
          lines = lines + 1;
        }
      }
    }
    if (truthy(chain.total)) {
      out.push(chain.total);
    } else if ((!truthy(chain.noTotal) && (lines > 0 && base !== undefined)) || (lines > 1 && base === undefined)) {
      out.push(s_format('= %.2f', multiplier * (base ?? 1)));
    }
    return lines;
  };

  breakdown.simple = function (extraBase: number | undefined, cfg: any, total: number, ...names: any[]): string[] | undefined {
    extraBase = extraBase ?? 0;
    const base = modDB.Sum('BASE', cfg, names[0]);
    if ((base + extraBase) !== 0) {
      const inc = modDB.Sum('INC', cfg, ...names);
      const more = modDB.More(cfg, ...names);
      if (inc !== 0 || more !== 1 || (base !== 0 && extraBase !== 0)) {
        const out: string[] = [];
        if (base !== 0 && extraBase !== 0) {
          out[0] = s_format('(%g + %g) ^8(base)', extraBase, base);
        } else {
          out[0] = s_format('%g ^8(base)', base + extraBase);
        }
        if (inc !== 0) {
          out.push(s_format('x %.2f ^8(increased/reduced)', 1 + inc / 100));
        }
        if (more !== 1) {
          out.push(s_format('x %.2f ^8(more/less)', more));
        }
        out.push(s_format('= %g', total));
        return out;
      }
    }
    return undefined;
  };

  breakdown.mod = function (modList: any, cfg: any, ...names: any[]): string[] | undefined {
    const inc = modList.Sum('INC', cfg, ...names);
    const more = modList.More(cfg, ...names);
    if (inc !== 0 && more !== 1) {
      return [
        s_format('%.2f ^8(increased/reduced)', 1 + inc / 100),
        s_format('x %.2f ^8(more/less)', more),
        s_format('= %.2f', (1 + inc / 100) * more),
      ];
    }
    return undefined;
  };

  breakdown.slot = function (source: any, sourceName: any, cfg: any, base: number, total: number | undefined, ...names: any[]): void {
    const inc = modDB.Sum('INC', cfg, ...names);
    const more = modDB.More(cfg, ...names);
    breakdown[names[0]].slots.push({
      base: base,
      inc: (inc !== 0) && s_format(' x %.2f', 1 + inc / 100),
      more: (more !== 1) && s_format(' x %.2f', more),
      total: s_format('%.2f', total ?? (base * (1 + inc / 100) * more)),
      source: source,
      sourceName: sourceName,
      item: !truthy(sourceName) && actor.itemList[source],
    });
  };

  breakdown.area = function (base: number, areaMod: number, total: number, incBreakpoint?: number, moreBreakpoint?: number, redBreakpoint?: number, lessBreakpoint?: number, label?: string, radiusMod?: number): any {
    const out: any = [];
    if (label !== undefined && label !== null) {
      out.push(label);
    }
    if (base !== total) {
      out.push(s_format('%.1fm ^8(base radius)', base / 10));
      out.push(s_format('x %.2f ^8(square root of area of effect modifier)', Math.floor(100 * Math.sqrt(areaMod)) / 100));
      if (truthy(radiusMod) && radiusMod !== 1) {
        out.push(s_format('x %.2f ^8(final radius modifier)', radiusMod));
      }
      out.push(s_format('= %.1fm', total / 10));
    }
    if (truthy(incBreakpoint) && truthy(moreBreakpoint) && truthy(redBreakpoint) && truthy(lessBreakpoint)) {
      out.push(s_format('^8Next 0.1m breakpoint: %d%% increased AoE / a %d%% more AoE multiplier', incBreakpoint, moreBreakpoint));
      out.push(s_format('^8Previous 0.1m breakpoint: %d%% reduced AoE / a %d%% less AoE multiplier', redBreakpoint, lessBreakpoint));
    }
    out.radius = total;
    return out;
  };

  breakdown.effMult = function (damageType: string, resist: number, pen: number, taken: number, mult: number, takenMore: number, sourceRes?: any, useRes?: any, invertChance?: number, minPen?: number, effectiveResist?: number, normalHitResist?: number, invertedHitResist?: number): string[] {
    const out: string[] = [];
    const resistForm = (damageType === 'Physical') ? 'physical damage reduction' : 'resistance';
    const resistLabel = resistForm;
    const minPenetration = minPen ?? 0;
    const calcPenResist = function (resist: number) {
      return resist > minPenetration ? Math.max(resist - pen, minPenetration) : resist;
    };
    effectiveResist = effectiveResist ?? calcPenResist(resist);

    if (truthy(sourceRes) && sourceRes !== damageType) {
      out.push(s_format('Enemy %s: %d%% ^8(%s)', resistLabel, resist, sourceRes));
    } else if (resist !== 0) {
      out.push(s_format('Enemy %s: %d%%', resistLabel, resist));
    }
    if (invertChance !== undefined && invertChance !== null && invertChance !== 0 && truthy(useRes)) {
      normalHitResist = normalHitResist ?? calcPenResist(resist);
      invertedHitResist = invertedHitResist ?? calcPenResist(-resist);
      out.push('Effective resistance:');
      out.push(s_format('%g%% ^8(non-inverted hit after penetration)', normalHitResist));
      out.push(s_format('%g%% ^8(inverted hit after penetration)', invertedHitResist));
      out.push(s_format('= %g%% ^8(weighted average from %.0f%% inversion chance)', effectiveResist, invertChance * 100));
    } else if (pen !== 0 || !truthy(useRes)) {
      out.push('Effective resistance:');
      out.push(s_format('%d%% ^8(resistance)', resist));
      if (pen < 0) {
        out.push(s_format('+ %d%% ^8(penetration)', -pen));
      } else if (pen === Infinity) {
        out.push('- infinite ^8(penetration)');
      } else if (pen > 0) {
        out.push(s_format('- %d%% ^8(penetration)', pen));
      }
      if (!truthy(useRes)) {
        out.push(s_format('x %d%% ^8(resistance ignored)', 0));
        out.push(s_format('= %d%%', (0)));
      } else if (resist <= minPenetration) {
        out.push(s_format('= %d%% ^8(negative resistance unaffected by penetration)', resist));
      } else if ((resist - pen) < minPenetration) {
        out.push(s_format('= %d%% ^8(penetration cannot bring resistances below %d%%)', Math.max(resist - pen, minPenetration), minPenetration));
      } else {
        out.push(s_format('= %d%%', (resist - pen)));
      }
    }
    if (truthy(useRes)) {
      breakdown.multiChain(out, {
        label: 'Effective DPS modifier:',
        1: ['%.2f ^8(%s)', 1 - effectiveResist / 100, resistForm],
        2: ['%.2f ^8(increased/reduced damage taken)', 1 + taken / 100],
        3: ['%.2f ^8(more/less damage taken)', takenMore],
        total: s_format('= %.3f', mult),
      });
    } else {
      out.push('Effective DPS modifier:');
      out.push(s_format('= %.3f ^8(increased/reduced damage taken)', mult));
    }
    return out;
  };

  breakdown.dot = function (out: any, baseVal: number, inc: number, more: number, mult: number | undefined, rate: number | undefined, aura: number | undefined, effMult: number | undefined, total: number): void {
    breakdown.multiChain(out, {
      base: ['%.1f ^8(base damage per second)', baseVal],
      1: ['%.2f ^8(increased/reduced)', 1 + inc / 100],
      2: ['%.2f ^8(more/less)', more],
      3: ['%.2f ^8(multiplier)', 1 + (mult ?? 0) / 100],
      4: ['%.2f ^8(rate modifier)', rate],
      5: ['%.3f ^8(aura effect modifier)', aura],
      6: ['%.3f ^8(effective DPS modifier)', effMult],
      total: s_format('= %.1f ^8per second', total),
    });
  };

  breakdown.critDot = function (dotMulti: number, critMulti: number, dotChance: number, critChance: number): string[] {
    const combined = (dotMulti * dotChance) + (critMulti * critChance);
    const out: string[] = [];
    if (dotChance > 0) {
      out.push(s_format('Contribution from Non-crits:'));
      out.push(s_format('%.2f ^8(dot multiplier for non-crits)', dotMulti));
      out.push(s_format('x %.4f ^8(portion of instances created by non-crits)', dotChance));
      out.push(s_format('= %.2f', dotMulti * dotChance));
    }
    if (critChance > 0) {
      out.push(s_format('Contribution from Crits:'));
      out.push(s_format('%.2f ^8(dot multiplier for crits)', critMulti));
      out.push(s_format('x %.4f ^8(portion of instances created by crits)', critChance));
      out.push(s_format('= %.2f', critMulti * critChance));
    }
    if ((dotChance > 0 && critChance > 0) && (dotMulti !== critMulti)) {
      out.push(s_format('Effective DoT Multiplier:'));
      out.push(s_format('%.2f + %.2f', dotMulti * dotChance, critMulti * critChance));
      out.push(s_format('= %.2f', combined));
    }
    return out;
  };

  // Leech breakdowns

  /** Formats a min..max integer range, collapsing equal rounded endpoints to a single number. */
  function formatLeechRange(minVal: number, maxVal: number): string {
    const rMin = Math.floor(minVal + 0.5);
    const rMax = Math.floor(maxVal + 0.5);
    return rMin !== rMax ? s_format('%d - %d', rMin, rMax) : s_format('%d', rMax);
  }

  /**
   * Builds the per-damage-type leech table (`colList`, `rowList`) for a Hit or Crit pass.
   * handOutput: output table (globalOutput, output.MainHand, or output.OffHand); res: "Life" | "Mana" | "EnergyShield";
   * passData: per-pass leechable damage & share table from CalcOffence Part 2; passTag: "Hit" | "Crit"; dmgLabel: "Hit Dmg" or "Crit Dmg".
   */
  function buildLeechDamageTypeTable(handOutput: any, res: string, dmgTypeList: string[], passData: any, passTag: string, dmgLabel: string) {
    const colList = [
      { label: 'Damage Type', key: 'type' },
      { label: dmgLabel, key: 'hitDmg' },
      { label: 'Hit Share', key: 'share' },
      { label: 'Leechable Dmg', key: 'dmg' },
      { label: 'Leech %', key: 'pct' },
      { label: 'Base Leech', key: 'baseLeech' },
    ];
    const rowList: any[] = [];
    const minMaxTag = passTag === 'Crit' ? 'Crit' : '';
    const passTable = passData?.[passTag];
    for (const dmgType of dmgTypeList) {
      const preMin = handOutput[dmgType + minMaxTag + 'Min'] ?? 0;
      const preMax = handOutput[dmgType + minMaxTag + 'Max'] ?? 0;
      if (preMax > 0) {
        const entry = passTable?.[dmgType];
        const leechPct = entry?.leechPct?.[res] ?? handOutput[res + 'LeechFrom' + dmgType] ?? 0;
        const leechDmgMin = entry?.leechableMin ?? 0;
        const leechDmgMax = entry?.leechableMax ?? 0;
        const shareMin = (entry?.shareMin ?? 0) * 100;
        const shareMax = (entry?.shareMax ?? 0) * 100;
        const shareStr = Math.abs(shareMax - shareMin) > 0.05 ? s_format('%.1f%% - %.1f%%', shareMin, shareMax) : s_format('%.1f%%', shareMax);
        const dmgColor = (colorCodes as Record<string, string>)[dmgType.toUpperCase()] ?? colorCodes.NORMAL;
        rowList.push({
          type: dmgColor + dmgType + '^7',
          hitDmg: formatLeechRange(preMin, preMax),
          share: shareStr,
          dmg: leechPct > 0 ? formatLeechRange(leechDmgMin, leechDmgMax) : '0',
          pct: leechPct > 0 ? s_format('%.2f%%', leechPct) : '0%',
          baseLeech: leechPct > 0 ? formatLeechRange(leechDmgMin * leechPct / 100, leechDmgMax * leechPct / 100) : '0',
        });
      }
    }
    return [colList, rowList] as const;
  }

  /**
   * Appends expected uniform-max roll breakdown lines for one leech roll branch.
   * countLine: optional instance count explanation line; rollFactor: precomputed roll position in [0, 1] from CalcOffence;
   * singleLabel: label for the `<= 1` fallback case.
   */
  function appendLeechRollLines(out: any, header: string, countLine: string | undefined, rollMin: number, rollMax: number, instances: number, rollFactor: number | undefined, effectiveAmt: number, singleLabel: string): void {
    if (out.length > 0) {
      out.push('');
    }
    out.push(header);
    if (countLine !== undefined) {
      out.push(countLine);
    }
    const rMin = Math.floor(rollMin + 0.5), rMax = Math.floor(rollMax + 0.5);
    if (rMin !== rMax) {
      const rollPct = (rollFactor ?? 0.5) * 100;
      if (instances > 1) {
        out.push(s_format('%.2f / (%.2f + 1) = %.1f%% ^8(expected roll)', instances, instances, rollPct));
      } else {
        out.push(s_format('50.0%% ^8(expected roll; %s)', singleLabel));
      }
      out.push(s_format('%d + (%d - %d) x %.1f%% ^8(min + (max - min) x expected roll)', rMin, rMax, rMin, rollPct));
    }
    out.push(s_format('= %d', Math.floor(effectiveAmt + 0.5)));
  }

  /**
   * Creates breakdown for Stage 1: per-hand / skill base leech (damage types, 40k cap, base leech before amount/res mods).
   * Returns an optional second breakdown table for Critical Hits when crit and non-crit leech differ.
   * hitRate: effective hits per second for this hand/skill; totalCritMax: total maximum crit hit damage from CalcOffence;
   * rollData: intermediate roll values & factors from `calcHandEffectiveLeech`; showAverage: true when the skill is evaluated per single use.
   */
  breakdown.leechBase = function (handOutput: any, res: string, dmgTypeList: string[], hitRate: number | undefined, passData: any, totalCritMax: number | undefined, rollData: any, showAverage?: boolean): readonly [any, any] {
    const out: any = [];
    const critChance = (handOutput.CritChance ?? 0) / 100;
    const hitAvgTotal = handOutput[res + 'LeechAmountHitAvg'] ?? 0;
    const critAvgTotal = handOutput[res + 'LeechAmountCritAvg'] ?? 0;
    const hitMinTotal = handOutput[res + 'LeechAmountHitMin'] ?? 0;
    const hitMaxTotal = handOutput[res + 'LeechAmountHitMax'] ?? 0;
    const critMinTotal = handOutput[res + 'LeechAmountCritMin'] ?? 0;
    const critMaxTotal = handOutput[res + 'LeechAmountCritMax'] ?? 0;
    const duration = handOutput[res + 'LeechDuration'] ?? 0;
    const activeInstances = handOutput[res + 'LeechActiveInstances'] ?? 0;
    const critActiveChance = handOutput[res + 'LeechCritActiveChance'] ?? 0;
    const critDiffers = critChance > 0 && critChance < 1 && (Math.floor(critAvgTotal + 0.5) !== Math.floor(hitAvgTotal + 0.5) || Math.floor(critMinTotal + 0.5) !== Math.floor(hitMinTotal + 0.5) || Math.floor(critMaxTotal + 0.5) !== Math.floor(hitMaxTotal + 0.5));
    const maxPossibleHit = critChance > 0 ? Math.max(handOutput.TotalMax ?? 0, totalCritMax ?? 0) : (handOutput.TotalMax ?? 0);
    const isFullyInstant = (handOutput[res + 'LeechInstantProportion'] ?? 0) >= 1;

    if (maxPossibleHit > data.misc.LeechDmgCap) {
      out.push(s_format('^8Hit damage is capped at %d for leech', data.misc.LeechDmgCap));
      if (critChance > 0 && critChance < 1 && !critDiffers) {
        out.push('^8Critical hits have no added effect due to damage cap');
      }
      out.push('');
    }

    if (activeInstances > 0 && !showAverage) {
      out.push(activeInstances > 1 ? 'Overlapping Instances:' : 'Active Instances:');
      out.push(s_format('%.2fs ^8(leech duration)', duration));
      out.push(s_format('x %.2f ^8(hits per second)', hitRate ?? 0));
      out.push(s_format('= %.2f', activeInstances));
      if (activeInstances < 1) {
        out.push(s_format('^8(%.1f%% leech uptime; non-overlapping instances use average roll)', activeInstances * 100));
      }
    }

    const baseEff = handOutput[res + 'LeechBaseEffective'] ?? 0;
    if (isFullyInstant) {
      out.push('Effective Base Leech (average hit; 100% instant):');
      out.push(s_format('= %d', Math.floor(baseEff + 0.5)));
    } else if (critDiffers) {
      const totalInst = handOutput[res + 'LeechInstances'] ?? 0;
      const nonCritInst = rollData?.nonCritRollInstances ?? (hitMaxTotal > 0 ? activeInstances : 0);
      const critInst = rollData?.critInstances ?? (critMaxTotal > 0 ? (totalInst * critChance) : 0);
      const nonCritEff = rollData?.nonCritEffective ?? 0;
      const critEff = rollData?.critEffective ?? 0;
      const nonCritCountLine = !showAverage ? s_format('%.2f ^8(active instances when no hit crits)', nonCritInst) : undefined;
      const critCountLine = !showAverage ? s_format('%.2f x %.1f%% = %.2f ^8(crit instances)', totalInst, critChance * 100, critInst) : undefined;
      const nonCritSingleLabel = showAverage ? 'single use' : '<= 1 active instance';
      const critSingleLabel = showAverage ? 'single use' : '<= 1 crit instance';
      appendLeechRollLines(out, 'Non-Crit Base Leech:', nonCritCountLine, hitMinTotal, hitMaxTotal, nonCritInst, rollData?.nonCritRollFactor, nonCritEff, nonCritSingleLabel);
      appendLeechRollLines(out, 'Crit Base Leech:', critCountLine, critMinTotal, critMaxTotal, critInst, rollData?.critRollFactor, critEff, critSingleLabel);
      out.push('');
      out.push('Effective Base Leech:');
      out.push(s_format('%d x %.1f%% ^8(non-crit portion)', Math.floor(nonCritEff + 0.5), (1 - critActiveChance) * 100));
      if (showAverage) {
        out.push(s_format('+ %d x %.1f%% ^8(crit chance)', Math.floor(critEff + 0.5), critActiveChance * 100));
      } else {
        out.push(s_format('+ %d x %.1f%% ^8(chance of >= 1 crit in %.2f instances)', Math.floor(critEff + 0.5), critActiveChance * 100, Math.max(activeInstances, 1)));
      }
      out.push(s_format('= %d', Math.floor(baseEff + 0.5)));
    } else {
      const isCritBranch = critChance >= 1 || (hitMaxTotal <= 0 && critMaxTotal > 0);
      const singleInst = (rollData ? (isCritBranch ? rollData.critInstances ?? rollData.nonCritRollInstances : rollData.nonCritRollInstances) : undefined) ?? activeInstances;
      const singleFactor = (rollData ? (isCritBranch ? rollData.critRollFactor ?? rollData.nonCritRollFactor : rollData.nonCritRollFactor) : undefined) ?? 0.5;
      const singleLabel = showAverage ? 'single use' : '<= 1 active instance';
      appendLeechRollLines(out, 'Effective Base Leech:', undefined, handOutput[res + 'LeechBaseMin'] ?? 0, handOutput[res + 'LeechBaseMax'] ?? 0, singleInst, singleFactor, baseEff, singleLabel);
    }

    let critOut: any = undefined;
    if (critDiffers) {
      out.label = 'Non-Crit Hits';
      [out.colList, out.rowList] = buildLeechDamageTypeTable(handOutput, res, dmgTypeList, passData, 'Hit', 'Hit Dmg');

      critOut = Object.assign([] as any[], { label: 'Critical Hits' });
      [critOut.colList, critOut.rowList] = buildLeechDamageTypeTable(handOutput, res, dmgTypeList, passData, 'Crit', 'Crit Dmg');
    } else {
      const passTag = critChance >= 1 ? 'Crit' : 'Hit';
      [out.colList, out.rowList] = buildLeechDamageTypeTable(handOutput, res, dmgTypeList, passData, passTag, critChance >= 1 ? 'Crit Dmg' : 'Hit Dmg');
    }

    return [out, critOut] as const;
  };

  /**
   * Creates breakdown for leech duration (base 1s divided by faster/slower leech speed modifier).
   * rawSpeedMod: unclamped leech speed multiplier from calcLib.mod(..., "<Res>LeechRate").
   */
  breakdown.leechDuration = function (res: string, rawSpeedMod: number | undefined): string[] {
    const out: string[] = [];
    if ((output[res + 'LeechInstantProportion'] ?? 0) >= 1) {
      out.push('0.00s ^8(100% of leech is instant)');
      return out;
    }
    const duration = output[res + 'LeechDuration'] ?? 0;
    const clampedSpeedMod = Math.max(rawSpeedMod ?? 1, 0.01);
    out.push(s_format('%.2fs ^8(base leech duration)', data.misc.LeechBaseDuration));
    if (clampedSpeedMod !== 1) {
      const clampNote = (rawSpeedMod ?? 1) < 0.01 ? ', clamped at 99% slower' : '';
      out.push(s_format('/ %.2f ^8(leech speed modifier%s)', clampedSpeedMod, clampNote));
    }
    out.push(s_format('= %.2fs', duration));
    return out;
  };

  /**
   * Creates breakdown for Stage 2: combining MH/OH sources and applying leech amount & enemy resistance modifiers.
   * leechData: breakdown data table from CalcOffence Part 4; enemyLeechResistance: percentage (0 to 100);
   * enemyLevel: enemy level used to look up monster leech resistance.
   */
  breakdown.leechAmount = function (res: string, leechData: any, enemyLeechResistance: number, enemyLevel: number | undefined): string[] {
    const out: string[] = [];
    const instantProp = output[res + 'LeechInstantProportion'] ?? 0;
    const instantAmt = output[res + 'LeechAmountInstant'] ?? 0;
    const totalAmt = output[res + 'LeechAmountTotal'] ?? 0;
    const overTimeAmt = Math.max(totalAmt - instantAmt, 0);
    const hasInstant = instantProp > 0 && instantAmt > 0;
    const enemyLeechResMod = Math.max((100 - enemyLeechResistance) / 100, 0);

    const hitScaled = leechData.hitOverTimeScaled ?? 0;

    if (overTimeAmt > 0 && (leechData.hitOverTimeAmount ?? 0) > 0) {
      const combinedRounded = Math.floor(leechData.hitRawAmount + 0.5);
      if (truthy(leechData.isDualWield)) {
        if (truthy(leechData.combinesHits)) {
          out.push('Combined Base Leech (both weapons hit as one):');
          out.push(s_format('%d ^8(Main Hand)', Math.floor(leechData.mhAmount + 0.5)));
          out.push(s_format('+ %d ^8(Off Hand)', Math.floor(leechData.ohAmount + 0.5)));
          if (truthy(leechData.combinedHitCapped)) {
            out.push(s_format('^8(combined hit scaled to %d damage cap)', data.misc.LeechDmgCap));
          }
          out.push(s_format('= %d', combinedRounded));
        } else if (truthy(leechData.alternatingNonOverlap)) {
          const totalInst = (leechData.mhInstances ?? 0) + (leechData.ohInstances ?? 0);
          const mhShare = totalInst > 0 ? ((leechData.mhInstances ?? 0) / totalInst * 100) : 50;
          const ohShare = totalInst > 0 ? ((leechData.ohInstances ?? 0) / totalInst * 100) : 50;
          out.push('Combined Base Leech (alternating, non-overlapping):');
          out.push(s_format('%d x %.1f%% ^8(Main Hand)', Math.floor(leechData.mhAmount + 0.5), mhShare));
          out.push(s_format('+ %d x %.1f%% ^8(Off Hand)', Math.floor(leechData.ohAmount + 0.5), ohShare));
          out.push(s_format('= %d', combinedRounded));
        } else {
          const dwHeader = truthy(leechData.doubleHits) ? 'Combined Base Leech (both weapons hit separately):' : 'Combined Base Leech (alternating weapons):';
          const dwNote = truthy(leechData.doubleHits) ? 'expected strongest simultaneous hit' : 'strongest active instance applies';
          out.push(dwHeader);
          out.push(s_format('%d ^8(Main Hand)', Math.floor(leechData.mhAmount + 0.5)));
          out.push(s_format('%d ^8(Off Hand)', Math.floor(leechData.ohAmount + 0.5)));
          out.push(s_format('= %d ^8(%s)', combinedRounded, dwNote));
        }
        out.push('');
      }
      const hitLabel = hasInstant ? 'Over-Time Leech Amount:'
        : truthy(leechData.isDualWield) ? 'Final Leech Amount:'
        : undefined;
      const hitLines = breakdown.multiChain(out, {
        label: hitLabel,
        base: ['%d ^8(%s)', combinedRounded, truthy(leechData.isDualWield) ? 'combined base leech' : 'effective base leech'],
        1: ['%.2f ^8(leech amount modifier)', leechData.amountMod],
        2: ['%.4f ^8(level %d enemy leech resistance: %.2f%%)', enemyLeechResMod, enemyLevel ?? 1, enemyLeechResistance],
        noTotal: true,
      });
      if (hasInstant) {
        if (hitLines > 0) {
          out.push(s_format('= %.1f', hitScaled));
        }
        out.push(s_format('x %.2f ^8(non-instant portion)', 1 - instantProp));
      }
      out.push(s_format('= %.1f', leechData.hitOverTimeAmount));
    }

    if (hasInstant) {
      if (out.length > 0) {
        out.push('');
      }
      const showAverage = truthy(actor.mainSkill.skillData.showAverage);
      const isDualWieldDoubleHitInstant = showAverage && truthy(leechData.isDualWield) && truthy(leechData.doubleHits);
      if (isDualWieldDoubleHitInstant) {
        out.push('Instant Leech Amount (both weapons hit):');
        out.push(s_format('%d ^8(Main Hand average)', Math.floor((leechData.mhAvg ?? 0) + 0.5)));
        out.push(s_format('+ %d ^8(Off Hand average)', Math.floor((leechData.ohAvg ?? 0) + 0.5)));
        out.push(s_format('= %d', Math.floor(leechData.avgBasePerHit + 0.5)));
        out.push('');
      } else {
        out.push('Instant Leech Amount (average instance):');
        if (!showAverage) {
          out.push('^8(uses average instance, not strongest active instance)');
        }
      }
      const hitInstantLines = breakdown.multiChain(out, {
        base: ['%d ^8(%s)', Math.floor(leechData.avgBasePerHit + 0.5), isDualWieldDoubleHitInstant ? 'combined average base leech' : 'average base leech'],
        1: ['%.2f ^8(leech amount modifier)', leechData.amountMod],
        2: ['%.4f ^8(level %d enemy leech resistance: %.2f%%)', enemyLeechResMod, enemyLevel ?? 1, enemyLeechResistance],
        noTotal: true,
      });
      if (instantProp < 1) {
        if (hitInstantLines > 0) {
          out.push(s_format('= %.1f', (leechData.avgBasePerHit ?? 0) * leechData.amountMod * enemyLeechResMod));
        }
        out.push(s_format('x %.2f ^8(instant portion)', instantProp));
      }
      out.push(s_format('= %.1f', leechData.hitInstantPerHit));

      if (overTimeAmt > 0) {
        out.push('');
        out.push('Total:');
        out.push(s_format('%.1f ^8(over-time)', overTimeAmt));
        out.push(s_format('+ %.1f ^8(instant)', leechData.hitInstantPerHit));
        out.push(s_format('= %.1f', totalAmt));
      }
    }

    return out;
  };

  /** Creates breakdown for Stage 3: leech recovery rate per second. leechData: breakdown data table from CalcOffence Part 4. */
  breakdown.leechRate = function (res: string, hitRate: number, leechData: any): string[] {
    const out: string[] = [];
    const instantAmt = output[res + 'LeechAmountInstant'] ?? 0;
    const instantRate = output[res + 'LeechRateInstant'] ?? 0;
    const overTimeRate = output[res + 'LeechRateOverTime'] ?? 0;
    const totalRate = output[res + 'LeechRateTotal'] ?? 0;
    const instantProp = output[res + 'LeechInstantProportion'] ?? 0;
    const duration = output[res + 'LeechDuration'] ?? 0;
    const recoveryRateMod = output[res + 'RecoveryRateMod'] ?? 1;
    const overTimeAmount = leechData.hitOverTimeAmount ?? 0;
    const activeInstances = leechData.overTimeInstances ?? 0;
    const hitInstantPerHit = leechData.hitInstantPerHit ?? 0;
    const showAverage = truthy(actor.mainSkill.skillData.showAverage);

    if (instantRate > 0) {
      breakdown.multiChain(out, {
        label: 'Instant Leech Rate:',
        base: ['%.1f ^8(instant leech per instance; %d%% instant)', hitInstantPerHit, Math.floor(instantProp * 100 + 0.5)],
        1: ['%.2f ^8(hits per second)', hitRate],
        total: s_format('= %.1f ^8per second', instantRate),
      });
    }
    if (overTimeRate > 0) {
      if (instantRate > 0) {
        out.push('');
      }
      out.push('Over-Time Leech Rate:');
      out.push(s_format('%.1f ^8(%s)', overTimeAmount, showAverage ? 'over-time leech amount' : 'active instance over-time amount'));
      out.push(s_format('/ %.2fs ^8(leech duration)', duration));
      breakdown.multiChain(out, {
        1: ['%.2f ^8(recovery rate modifier)', recoveryRateMod],
        2: ['%.2f ^8(%s)', Math.min(activeInstances, 1), showAverage ? 'chance to apply leech on use' : s_format('uptime with %.2f active instances', activeInstances)],
        total: s_format('= %.1f ^8per second', overTimeRate),
      });
    }
    if (showAverage && instantAmt > 0) {
      if (out.length > 0) {
        out.push('');
      }
      out.push(s_format('^8(%.1f instant leech per use is not included in per-second rate)', instantAmt));
    }
    if (instantRate > 0 && overTimeRate > 0) {
      out.push('');
      out.push('Total Leech Rate:');
      out.push(s_format('%.1f ^8(instant)', instantRate));
      out.push(s_format('+ %.1f ^8(over-time)', overTimeRate));
      out.push(s_format('= %.1f ^8per second', totalRate));
    }
    return out;
  };

  /** Creates combined sidebar breakdown for Leech + Gain on Hit recovery. leechBreakdown: existing leech breakdown from `breakdown.leechRate`. */
  breakdown.leechGain = function (res: string, hitRate: number, leechBreakdown: any): any {
    const out: string[] = [];
    if (truthy(actor.mainSkill.skillData.showAverage)) {
      const leechPerHit = output[res + 'LeechAmountPerHit'] ?? 0;
      const instantAmt = Math.min(output[res + 'LeechAmountInstant'] ?? 0, leechPerHit);
      const overTimePerHit = Math.max(leechPerHit - instantAmt, 0);
      const recoveryRateMod = output[res + 'RecoveryRateMod'] ?? 1;
      const onHit = output[res + 'OnHit'] ?? 0;
      const partCount = (instantAmt > 0 ? 1 : 0) + (overTimePerHit > 0 ? 1 : 0) + (onHit > 0 ? 1 : 0);

      if (instantAmt > 0) {
        out.push('Instant Leech:');
        out.push(s_format('= %.1f', instantAmt));
      }
      if (overTimePerHit > 0) {
        if (out.length > 0) {
          out.push('');
        }
        breakdown.multiChain(out, {
          label: 'Over-Time Leech:',
          base: ['%.1f ^8(over-time leech amount)', overTimePerHit / (recoveryRateMod > 0 ? recoveryRateMod : 1)],
          1: ['%.2f ^8(recovery rate modifier)', recoveryRateMod],
          total: s_format('= %.1f%s', overTimePerHit, partCount === 1 ? ' ^8per hit' : ''),
        });
      }
      if (onHit > 0) {
        if (out.length > 0) {
          out.push('');
        }
        out.push('Gain on Hit:');
        out.push(s_format('= %.1f', onHit));
      }
      if (partCount > 1) {
        out.push('');
        out.push('Total Recovery per Hit:');
        let first = true;
        if (instantAmt > 0) {
          out.push(s_format('%.1f ^8(instant leech)', instantAmt));
          first = false;
        }
        if (overTimePerHit > 0) {
          out.push(s_format('%s%.1f ^8(over-time leech)', first ? '' : '+ ', overTimePerHit));
          first = false;
        }
        if (onHit > 0) {
          out.push(s_format('%s%.1f ^8(gain on hit)', first ? '' : '+ ', onHit));
        }
        out.push(s_format('= %.1f ^8per hit', leechPerHit + onHit));
      }
    } else {
      const leechRate = output[res + 'LeechRateTotal'] ?? 0;
      const instantRate = output[res + 'LeechRateInstant'] ?? 0;
      const overTimeRate = output[res + 'LeechRateOverTime'] ?? 0;
      const onHit = output[res + 'OnHit'] ?? 0;
      const onHitRate = output[res + 'OnHitRate'] ?? 0;
      if (onHitRate <= 0) {
        return leechBreakdown;
      }
      if (leechRate > 0) {
        out.push('Leech Rate:');
        if (instantRate > 0 && overTimeRate > 0) {
          out.push(s_format('%.1f ^8(instant leech)', instantRate));
          out.push(s_format('+ %.1f ^8(over-time leech)', overTimeRate));
        }
        out.push(s_format('= %.1f ^8per second', leechRate));
        out.push('');
      }
      breakdown.multiChain(out, {
        label: 'Gain on Hit Rate:',
        base: ['%.1f ^8(gain per hit)', onHit],
        1: ['%.2f ^8(hits per second)', hitRate],
        total: s_format('= %.1f ^8per second', onHitRate),
      });
      if (leechRate > 0) {
        out.push('');
        out.push('Total Recovery on Hit:');
        out.push(s_format('%.1f ^8(leech)', leechRate));
        out.push(s_format('+ %.1f ^8(gain on hit)', onHitRate));
        out.push(s_format('= %.1f ^8per second', leechRate + onHitRate));
      }
    }
    return out;
  };

  return breakdown;
}
