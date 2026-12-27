// Path of Building's Modules/BuildDisplayStats.lua (lines 1-311) at commit cce19dded62c.
// This defines the stats in the side bar, and also which stats show in node/item comparisons.
import { colorCodes } from './common.ts';
import { data } from './data.ts';

/** Lua treats everything but nil and false as true, 0 included. */
const truthy = (v: any) => v !== undefined && v !== null && v !== false;

const defenseIgnoredSections = ['Base from Gear', 'Inc. from Tree'];

/** One sidebar stat row (also drives node/item comparisons). An empty {} is a separator. */
export interface DisplayStat {
  /** Output value name, e.g. "Life", "TotalDPS", "MainHand" */
  stat?: string;
  /** Nested output field when `stat` is a table, e.g. "Accuracy" for MainHand.Accuracy */
  childStat?: string;
  /** Display label shown before the value */
  label?: string;
  /** C-style format spec applied to the value, e.g. "d", ".1f", ".2f%%", "+d%%" */
  fmt?: string;
  /** Override key for the sidebar breakdown, when it differs from the stat name or is conditional */
  breakdown?: string;
  /** Modifier names to show in the breakdown popup. [''] together with breakdown always shows the cell info */
  modNames?: string[];
  /** Breakdown sections which shouldn't be shown */
  ignoredSections?: string[];
  /** Colour escape code for the label (e.g. colorCodes.LIFE) */
  color?: string;
  /** Only show when the main skill has this skill flag */
  flag?: string;
  /** Hide when the main skill has this skill flag */
  notFlag?: string;
  /** Extra condition gating whether the row is shown. The label-only row gets the output as its first argument */
  condFunc?: (value: any, output?: any) => boolean | undefined;
  /** A warning message for the warnings panel, or false for none */
  warnFunc?: (value: any, output?: any) => string | false | undefined;
  /** Colour the value red when `warnFunc` returns a warning */
  warnColor?: boolean;
  /** Parenthesised suffix appended after the value */
  suffix?: string | ((value: any, output: any) => string | undefined);
  /** Gates whether `suffix` is shown */
  suffixCondFunc?: (value: any, output: any) => boolean | undefined;
  /** Output name of the "over cap" counterpart shown alongside (e.g. resistances) */
  overCapStat?: string;
  /** Gates whether the over-cap value is shown */
  overCapStatCondFunc?: (value: any, output: any) => boolean | undefined;
  /** Allow compact formatting (e.g. 712.3K) when the user setting is on */
  compactValue?: boolean;
  /** Include a percentage delta in node/item comparisons */
  compPercent?: boolean;
  /** Treat a decrease as an improvement in comparisons */
  lowerIsBetter?: boolean;
  /** Multiply the value by 100 (fractional value shown as a percentage) */
  pc?: boolean;
  /** Value is a modifier: scale by 100 and subtract 100 (shows the +/- portion) */
  mod?: boolean;
  /** Compute/consider the stat but don't render a sidebar row */
  hideStat?: boolean;
  /** Use the muted "immune" colour instead of red for a zero/negative value */
  chaosInoc?: boolean;
  /** Associated resource pool name (e.g. "ManaUnreserved") for cost rows */
  pool?: string;
  /** Output name rendered inline for a label-only row */
  labelStat?: string;
  /** Static parenthesised note for a label-only row */
  val?: string;
}

export const displayStats: DisplayStat[] = [
  { stat: 'ActiveMinionLimit', label: 'Active Minion Limit', fmt: 'd' },
  { stat: 'AverageHit', label: 'Average Hit', fmt: '.1f', compPercent: true },
  { stat: 'PvpAverageHit', label: 'PvP Average Hit', fmt: '.1f', compPercent: true, flag: 'isPvP' },
  { stat: 'AverageDamage', label: 'Average Damage', fmt: '.1f', compPercent: true, flag: 'attack' },
  { stat: 'AverageDamage', label: 'Average Damage', fmt: '.1f', compPercent: true, flag: 'monsterExplode', condFunc: (v: any, o: any) => o.HitChance !== 100 },
  { stat: 'AverageBurstDamage', label: 'Average Burst Damage', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => truthy(o.AverageBurstHits) && o.AverageBurstHits > 1 && v > 0 },
  { stat: 'PvpAverageDamage', label: 'PvP Average Damage', fmt: '.1f', compPercent: true, flag: 'attackPvP' },
  { stat: 'Speed', label: 'Attack Rate', fmt: '.2f', compPercent: true, flag: 'attack', condFunc: (v: any, o: any) => v > 0 && !truthy(o.ChannelTime) && (o.TriggerTime ?? 0) === 0, breakdown: 'Speed', modNames: ['Speed'], ignoredSections: ['Inc. Cast Speed', 'More Cast Speed'] },
  { stat: 'Speed', label: 'Cast Rate', fmt: '.2f', compPercent: true, flag: 'spell', condFunc: (v: any, o: any) => v > 0 && !truthy(o.ChannelTime) && (o.TriggerTime ?? 0) === 0, modNames: ['Speed'] },
  { stat: 'Speed', label: 'Effective Trigger Rate', fmt: '.2f', compPercent: true, condFunc: (v: any, o: any) => (o.TriggerTime ?? 0) !== 0 },
  { stat: 'WarcryCastTime', label: 'Cast Time', fmt: '.2fs', compPercent: true, lowerIsBetter: true, flag: 'warcry' },
  { stat: 'ChannelTime', label: 'Channel Time', fmt: '.2fs', compPercent: true, flag: 'channelRelease', lowerIsBetter: true, condFunc: (v: any, o: any) => !truthy(o.TriggerTime) },
  { stat: 'HitSpeed', label: 'Hit Rate', fmt: '.2f', compPercent: true, condFunc: (v: any, o: any) => !truthy(o.TriggerTime) },
  { stat: 'ChannelTimeToTrigger', label: 'Channel Time', fmt: '.2fs', compPercent: true, lowerIsBetter: true },
  { stat: 'TrapThrowingTime', label: 'Trap Throwing Time', fmt: '.2fs', compPercent: true, lowerIsBetter: true },
  { stat: 'TrapCooldown', label: 'Trap Cooldown', fmt: '.3fs', lowerIsBetter: true },
  { stat: 'MineLayingTime', label: 'Mine Throwing Time', fmt: '.2fs', compPercent: true, lowerIsBetter: true },
  { stat: 'TrapThrowCount', label: 'Avg. Traps per Throw', fmt: '.2f' },
  { stat: 'MineThrowCount', label: 'Avg. Mines per Throw', fmt: '.2f' },
  { stat: 'TotemPlacementTime', label: 'Totem Placement Time', fmt: '.2fs', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => !truthy(o.TriggerTime) },
  { stat: 'FiringRate', label: 'Firing Rate', fmt: '.2f', compPercent: true, condFunc: (v: any, o: any) => truthy(o.FiringRate) },
  { stat: 'ReloadTime', label: 'Reload Time', fmt: '.2fs', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.ReloadTime) },
  { stat: 'PreEffectiveCritChance', label: 'Crit Chance', fmt: '.2f%%', flag: 'hit', breakdown: 'PreEffectiveCritChance' },
  { stat: 'CritChance', label: 'Effective Crit Chance', fmt: '.2f%%', flag: 'hit', condFunc: (v: any, o: any) => v !== o.PreEffectiveCritChance, breakdown: 'CritChance' },
  { stat: 'CritBifurcates', label: 'Crit Bifurcate Chance', fmt: '.2f%%', flag: 'hit', condFunc: (v: any, o: any) => (o.CritForks ?? 0) > 0 },
  { stat: 'CritMultiplier', label: 'Crit Multiplier', fmt: 'd%%', pc: true, condFunc: (v: any, o: any) => (o.CritChance ?? 0) > 0, breakdown: 'CritMultiplier' },
  { stat: 'HitChance', label: 'Hit Chance', fmt: '.0f%%', flag: 'attack', breakdown: 'HitChance' },
  { stat: 'HitChance', label: 'Hit Chance', fmt: '.0f%%', condFunc: (v: any, o: any) => truthy(o.enemyHasSpellBlock) },
  { stat: 'AccuracyHitChanceUncapped', label: 'Uncap. Hit Chance', fmt: '.0f%%', flag: 'attack', condFunc: (v: any, o: any) => { if (truthy(o.AccuracyHitChanceUncapped)) return o.AccuracyHitChanceUncapped > 100; } },
  { stat: 'TotalDPS', label: 'Hit DPS', fmt: '.1f', compPercent: true, flag: 'notAverage' },
  { stat: 'PvpTotalDPS', label: 'PvP Hit DPS', fmt: '.1f', compPercent: true, flag: 'notAveragePvP' },
  { stat: 'TotalDPS', label: 'Hit DPS', fmt: '.1f', compPercent: true, flag: 'showAverage', condFunc: (v: any, o: any) => (o.TriggerTime ?? 0) !== 0 },
  { stat: 'TotalDot', label: 'DoT DPS', fmt: '.1f', compPercent: true },
  { stat: 'WithDotDPS', label: 'Total DPS inc. DoT', fmt: '.1f', compPercent: true, flag: 'notAverage', condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.PoisonDPS ?? 0) === 0 && (o.IgniteDPS ?? 0) === 0 && (o.ImpaleDPS ?? 0) === 0 && (o.BleedDPS ?? 0) === 0 },
  { stat: 'BleedDPS', label: 'Bleed DPS', fmt: '.1f', compPercent: true, warnFunc: (v: any) => v >= data.misc.DotDpsCap && 'Bleed DPS exceeds in game limit' },
  { stat: 'BleedDamage', label: 'Total Damage per Bleed', fmt: '.1f', compPercent: true, flag: 'showAverage' },
  { stat: 'WithBleedDPS', label: 'Total DPS inc. Bleed', fmt: '.1f', compPercent: true, flag: 'notAverage', condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.TotalDot ?? 0) === 0 && (o.PoisonDPS ?? 0) === 0 && (o.ImpaleDPS ?? 0) === 0 && (o.IgniteDPS ?? 0) === 0 },
  { stat: 'IgniteDPS', label: 'Ignite DPS', fmt: '.1f', compPercent: true, warnFunc: (v: any) => v >= data.misc.DotDpsCap && 'Ignite DPS exceeds in game limit' },
  { stat: 'IgniteDamage', label: 'Total Damage per Ignite', fmt: '.1f', compPercent: true, flag: 'showAverage' },
  { stat: 'BurningGroundDPS', label: 'Burning Ground DPS', fmt: '.1f', compPercent: true, warnFunc: (v: any, o: any) => v >= data.misc.DotDpsCap && 'Burning Ground DPS exceeds in game limit' },
  { stat: 'WithIgniteDPS', label: 'Total DPS inc. Ignite', fmt: '.1f', compPercent: true, flag: 'notAverage', condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.TotalDot ?? 0) === 0 && (o.PoisonDPS ?? 0) === 0 && (o.ImpaleDPS ?? 0) === 0 && (o.BleedDPS ?? 0) === 0 },
  { stat: 'PoisonDPS', label: 'Poison DPS', fmt: '.1f', compPercent: true, warnFunc: (v: any) => v >= data.misc.DotDpsCap && 'Poison DPS exceeds in game limit' },
  { stat: 'CausticGroundDPS', label: 'Caustic Ground DPS', fmt: '.1f', compPercent: true, warnFunc: (v: any, o: any) => v >= data.misc.DotDpsCap && 'Caustic Ground DPS exceeds in game limit' },
  { stat: 'PoisonDamage', label: 'Total Damage per Poison', fmt: '.1f', compPercent: true, flag: 'showAverage' },
  { stat: 'WithPoisonDPS', label: 'Total DPS inc. Poison', fmt: '.1f', compPercent: true, flag: 'notAverage', condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.TotalDot ?? 0) === 0 && (o.IgniteDPS ?? 0) === 0 && (o.ImpaleDPS ?? 0) === 0 && (o.BleedDPS ?? 0) === 0 },
  { stat: 'DecayDPS', label: 'Decay DPS', fmt: '.1f', compPercent: true },
  { stat: 'DecayInflictedTotal', label: 'Decay Inflicted/s', fmt: '.1f', compPercent: true, flag: 'decayInteraction', condFunc: (v: any, o: any) => v > 0 },
  { stat: 'DecayUptimeRatio', label: 'Decay Uptime', fmt: 'd%%', flag: 'removesDecay' },
  { stat: 'TotalDotDPS', label: 'Total DoT DPS', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => truthy(o.showTotalDotDPS) || (v !== o.TotalDot && v !== o.TotalPoisonDPS && v !== o.CausticGroundDPS && v !== (o.TotalIgniteDPS ?? o.IgniteDPS) && v !== o.BurningGroundDPS && v !== o.BleedDPS), warnFunc: (v: any) => v >= data.misc.DotDpsCap && 'DoT DPS exceeds in game limit' },
  { stat: 'ImpaleDPS', label: 'Impale Damage', fmt: '.1f', compPercent: true, flag: 'showAverage' }, // the Lua gives flag twice ('impale' first); the last one counts
  { stat: 'WithImpaleDPS', label: 'Damage inc. Impale', fmt: '.1f', compPercent: true, flag: 'showAverage', condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.TotalDot ?? 0) === 0 && (o.IgniteDPS ?? 0) === 0 && (o.PoisonDPS ?? 0) === 0 && (o.BleedDPS ?? 0) === 0 }, // the Lua gives flag twice ('impale' first); the last one counts
  { stat: 'ImpaleDPS', label: 'Impale DPS', fmt: '.1f', compPercent: true, flag: 'notAverage' }, // the Lua gives flag twice ('impale' first); the last one counts
  { stat: 'WithImpaleDPS', label: 'Total DPS inc. Impale', fmt: '.1f', compPercent: true, flag: 'notAverage', condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.TotalDot ?? 0) === 0 && (o.IgniteDPS ?? 0) === 0 && (o.PoisonDPS ?? 0) === 0 && (o.BleedDPS ?? 0) === 0 }, // the Lua gives flag twice ('impale' first); the last one counts
  { stat: 'CullingDPS', label: 'Culling DPS', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => (o.CullingDPS ?? 0) > 0 },
  { stat: 'ReservationDPS', label: 'Reservation DPS', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => (o.ReservationDPS ?? 0) > 0 },
  { stat: 'CombinedDPS', label: 'Combined DPS', fmt: '.1f', compPercent: true, flag: 'notAverage', condFunc: (v: any, o: any) => v !== ((o.TotalDPS ?? 0) + (o.TotalDot ?? 0)) && v !== o.WithImpaleDPS && (truthy(o.showTotalDotDPS) || (v !== o.WithPoisonDPS && v !== o.WithIgniteDPS && v !== o.WithBleedDPS)) },
  { stat: 'CombinedAvg', label: 'Combined Total Damage', fmt: '.1f', compPercent: true, flag: 'showAverage', condFunc: (v: any, o: any) => (v !== o.AverageDamage && (o.TotalDot ?? 0) === 0) && (v !== o.WithPoisonDPS || v !== o.WithIgniteDPS || v !== o.WithBleedDPS) },
  { stat: 'ExplodeChance', label: 'Total Explode Chance', fmt: '.0f%%' },
  { stat: 'CombinedAvgToMonsterLife', label: 'Enemy Life Equivalent', fmt: '.1f%%' },
  { stat: 'Cooldown', label: 'Skill Cooldown', fmt: '.3fs', lowerIsBetter: true },
  { stat: 'SealCooldown', label: 'Seal Gain Frequency', fmt: '.2fs', lowerIsBetter: true },
  { stat: 'SealMax', label: 'Max Number of Seals', fmt: 'd' },
  { stat: 'TimeMaxSeals', label: 'Time to Gain Max Seals', fmt: '.2fs', lowerIsBetter: true },
  { stat: 'AreaOfEffectRadiusMetres', label: 'AoE Radius', fmt: '.1fm', breakdown: 'AreaOfEffectRadius', modNames: ['AreaOfEffect'] },
  { stat: 'BrandAttachmentRangeMetre', label: 'Attachment Range', fmt: '.1fm', flag: 'brand' },
  { stat: 'BrandTicks', label: 'Activations per Brand', fmt: 'd', flag: 'brand' },
  { stat: 'ManaCost', label: 'Mana Cost', fmt: 'd', color: colorCodes.MANA, pool: 'ManaUnreserved', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.ManaHasCost) },
  { stat: 'ManaPercentCost', label: 'Mana Cost', fmt: 'd%%', color: colorCodes.MANA, pool: 'ManaUnreservedPercent', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.ManaPercentHasCost) },
  { stat: 'ManaPerSecondCost', label: 'Mana Cost per second', fmt: '.2f', color: colorCodes.MANA, pool: 'ManaUnreserved', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.ManaPerSecondHasCost) },
  { stat: 'ManaPercentPerSecondCost', label: 'Mana Cost per second', fmt: '.2f%%', color: colorCodes.MANA, pool: 'ManaUnreservedPercent', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.ManaPercentPerSecondHasCost) },
  { stat: 'LifeCost', label: 'Life Cost', fmt: 'd', color: colorCodes.LIFE, pool: 'LifeUnreserved', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.LifeHasCost) },
  { stat: 'LifePercentCost', label: 'Life Cost', fmt: 'd%%', color: colorCodes.LIFE, pool: 'LifeUnreservedPercent', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.LifePercentHasCost) },
  { stat: 'LifePerSecondCost', label: 'Life Cost per second', fmt: '.2f', color: colorCodes.LIFE, pool: 'LifeUnreserved', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.LifePerSecondHasCost) },
  { stat: 'LifePercentPerSecondCost', label: 'Life Cost per second', fmt: '.2f%%', color: colorCodes.LIFE, pool: 'LifeUnreservedPercent', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.LifePercentPerSecondHasCost) },
  { stat: 'ESCost', label: 'Energy Shield Cost', fmt: 'd', color: colorCodes.ES, pool: 'EnergyShield', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.ESHasCost) },
  { stat: 'ESPercentCost', label: 'Energy Shield Cost', fmt: 'd%%', color: colorCodes.ES, compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.ESPercentHasCost) },
  { stat: 'ESPerSecondCost', label: 'ES Cost per second', fmt: '.2f', color: colorCodes.ES, pool: 'EnergyShield', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.ESPerSecondHasCost) },
  { stat: 'ESPercentPerSecondCost', label: 'ES Cost per second', fmt: '.2f%%', color: colorCodes.ES, compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.ESPercentPerSecondHasCost) },
  { stat: 'WardCost', label: 'Runic Ward Cost', fmt: 'd', color: colorCodes.WARD, pool: 'Ward', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.WardHasCost) },
  { stat: 'WardPercentCost', label: 'Runic Ward Cost', fmt: 'd%%', color: colorCodes.WARD, compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.WardPercentHasCost) },
  { stat: 'WardPerSecondCost', label: 'Runic Ward Cost / s', fmt: '.2f', color: colorCodes.WARD, pool: 'Ward', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.WardPerSecondHasCost) },
  { stat: 'RageCost', label: 'Rage Cost', fmt: 'd', color: colorCodes.RAGE, pool: 'Rage', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.RageHasCost) },
  { stat: 'RagePerSecondCost', label: 'Rage Cost per second', fmt: '.2f', color: colorCodes.RAGE, pool: 'Rage', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.RagePerSecondHasCost) },
  { stat: 'SoulCost', label: 'Soul Cost', fmt: 'd', color: colorCodes.RAGE, pool: 'Soul', compPercent: true, lowerIsBetter: true, condFunc: (v: any, o: any) => truthy(o.SoulHasCost) },
  {},
  { stat: 'Str', label: 'Strength', color: colorCodes.STRENGTH, fmt: 'd', breakdown: 'Str', modNames: [''] },
  { stat: 'ReqStr', label: 'Strength Required', color: colorCodes.STRENGTH, fmt: 'd', lowerIsBetter: true, condFunc: (v: any, o: any) => v > o.Str, warnFunc: (v: any, o: any) => 'You do not meet the Strength requirement of ' + ((o.ReqStrItem.source === 'Item' ? o.ReqStrItem.sourceItem.name : undefined) ?? (o.ReqStrItem.source === 'Gem' ? o.ReqStrItem.sourceGem.nameSpec : undefined) ?? (o.ReqStrItem.source === 'Support Gems' && 'your total Strength support gems.')) },
  { stat: 'Dex', label: 'Dexterity', color: colorCodes.DEXTERITY, fmt: 'd', breakdown: 'Dex', modNames: [''] },
  { stat: 'ReqDex', label: 'Dexterity Required', color: colorCodes.DEXTERITY, fmt: 'd', lowerIsBetter: true, condFunc: (v: any, o: any) => v > o.Dex, warnFunc: (v: any, o: any) => 'You do not meet the Dexterity requirement of ' + ((o.ReqDexItem.source === 'Item' ? o.ReqDexItem.sourceItem.name : undefined) ?? (o.ReqDexItem.source === 'Gem' ? o.ReqDexItem.sourceGem.nameSpec : undefined) ?? (o.ReqDexItem.source === 'Support Gems' && 'your total Dexterity support gems.')) },
  { stat: 'Int', label: 'Intelligence', color: colorCodes.INTELLIGENCE, fmt: 'd', breakdown: 'Int', modNames: [''] },
  { stat: 'ReqInt', label: 'Intelligence Required', color: colorCodes.INTELLIGENCE, fmt: 'd', lowerIsBetter: true, condFunc: (v: any, o: any) => v > o.Int, warnFunc: (v: any, o: any) => 'You do not meet the Intelligence requirement of ' + ((o.ReqIntItem.source === 'Item' ? o.ReqIntItem.sourceItem.name : undefined) ?? (o.ReqIntItem.source === 'Gem' ? o.ReqIntItem.sourceGem.nameSpec : undefined) ?? (o.ReqIntItem.source === 'Support Gems' && 'your total Intelligence support gems.')) },
  {},
  { stat: 'Devotion', label: 'Devotion', color: colorCodes.RARE, fmt: 'd' },
  { stat: 'Tribute', label: 'Tribute', color: colorCodes.RARE, fmt: 'd' },
  {},
  { stat: 'TotalEHP', label: 'Effective Hit Pool', fmt: '.0f', compPercent: true },
  { stat: 'PvPTotalTakenHit', label: 'PvP Hit Taken', fmt: '.1f', flag: 'isPvP', lowerIsBetter: true },
  { stat: 'PhysicalMaximumHitTaken', label: 'Phys Max Hit', fmt: '.0f', color: colorCodes.PHYS, compPercent: true },
  { stat: 'LightningMaximumHitTaken', label: 'Elemental Max Hit', fmt: '.0f', color: colorCodes.LIGHTNING, compPercent: true, condFunc: (v: any, o: any) => o.LightningMaximumHitTaken === o.ColdMaximumHitTaken && o.LightningMaximumHitTaken === o.FireMaximumHitTaken },
  { stat: 'FireMaximumHitTaken', label: 'Fire Max Hit', fmt: '.0f', color: colorCodes.FIRE, compPercent: true, condFunc: (v: any, o: any) => o.LightningMaximumHitTaken !== o.ColdMaximumHitTaken || o.LightningMaximumHitTaken !== o.FireMaximumHitTaken },
  { stat: 'ColdMaximumHitTaken', label: 'Cold Max Hit', fmt: '.0f', color: colorCodes.COLD, compPercent: true, condFunc: (v: any, o: any) => o.LightningMaximumHitTaken !== o.ColdMaximumHitTaken || o.LightningMaximumHitTaken !== o.FireMaximumHitTaken },
  { stat: 'LightningMaximumHitTaken', label: 'Lightning Max Hit', fmt: '.0f', color: colorCodes.LIGHTNING, compPercent: true, condFunc: (v: any, o: any) => o.LightningMaximumHitTaken !== o.ColdMaximumHitTaken || o.LightningMaximumHitTaken !== o.FireMaximumHitTaken },
  { stat: 'ChaosMaximumHitTaken', label: 'Chaos Max Hit', fmt: '.0f', color: colorCodes.CHAOS, compPercent: true },
  {},
  { stat: 'MainHand', childStat: 'Accuracy', label: 'MH Accuracy', fmt: 'd', condFunc: (v: any, o: any) => truthy(o.PreciseTechnique), warnFunc: (v: any, o: any) => v < o.Life && 'You do not have enough Accuracy for Precise Technique', warnColor: true },
  { stat: 'OffHand', childStat: 'Accuracy', label: 'OH Accuracy', fmt: 'd', condFunc: (v: any, o: any) => truthy(o.PreciseTechnique), warnFunc: (v: any, o: any) => v < o.Life && 'You do not have enough Accuracy for Precise Technique', warnColor: true },
  {},
  { stat: 'Nightguard', label: 'Total Nightguard', fmt: 'd', color: colorCodes.CHAOS },
  { stat: 'ReservedNightguard', label: 'Reserved Nightguard', fmt: 'd', color: colorCodes.CHAOS },
  {},
  { stat: 'Spirit', label: 'Total Spirit', fmt: 'd', color: colorCodes.SPIRIT, compPercent: true, ignoredSections: defenseIgnoredSections, modNames: ['Spirit'] },
  { stat: 'SpiritUnreserved', label: 'Unreserved Spirit', fmt: 'd', color: colorCodes.SPIRIT, condFunc: (v: any, o: any) => v < o.Spirit, compPercent: true, warnFunc: (v: any) => v < 0 && 'Your unreserved Spirit is negative', breakdown: 'SpiritReserved' },
  { stat: 'SpiritUnreservedPercent', label: 'Unreserved Spirit', fmt: 'd%%', color: colorCodes.SPIRIT, condFunc: (v: any, o: any) => v < 100, breakdown: 'SpiritReserved' },
  {},
  { stat: 'Life', label: 'Total Life', fmt: 'd', color: colorCodes.LIFE, compPercent: true, modNames: ['Life'], ignoredSections: ['Base from Gear', 'Inc. from Tree'] },
  { stat: 'Spec:LifeInc', label: '%Inc Life', fmt: 'd%%', color: colorCodes.LIFE, condFunc: (v: any, o: any) => v > 0 && o.Life > 1 },
  { stat: 'LifeUnreserved', label: 'Unreserved Life', fmt: 'd', color: colorCodes.LIFE, condFunc: (v: any, o: any) => v < o.Life, compPercent: true, warnFunc: (v: any) => v <= 0 && 'Your unreserved Life is below 1', breakdown: 'LifeReserved', modNames: [''] },
  { stat: 'LifeRecoverable', label: 'Life Recoverable', fmt: 'd', color: colorCodes.LIFE, condFunc: (v: any, o: any) => v < o.LifeUnreserved },
  { stat: 'LifeUnreservedPercent', label: 'Unreserved Life', fmt: 'd%%', color: colorCodes.LIFE, condFunc: (v: any, o: any) => v < 100, breakdown: 'LifeReserved', modNames: [''] },
  { stat: 'LifeRegenRecovery', label: 'Life Regen', fmt: '.1f', color: colorCodes.LIFE, condFunc: (v: any, o: any) => o.LifeRecovery <= 0 && o.LifeRegenRecovery !== 0, breakdown: 'LifeRegenRecovery' },
  { stat: 'LifeRegenRecovery', label: 'Life Recovery', fmt: '.1f', color: colorCodes.LIFE, condFunc: (v: any, o: any) => o.LifeRecovery > 0 && o.LifeRegenRecovery !== 0, breakdown: 'LifeRegenRecovery' },
  { stat: 'LifeLeechGainRate', label: 'Life Leech/On Hit Rate', fmt: '.1f', color: colorCodes.LIFE, compPercent: true, breakdown: 'LifeLeechGain' },
  { stat: 'LifeLeechGainPerHit', label: 'Life Leech/Gain per Hit', fmt: '.1f', color: colorCodes.LIFE, compPercent: true, breakdown: 'LifeLeechGain' },
  { stat: 'LifeLeechAmountTotal', label: 'Life Leech Amount', fmt: '.1f', color: colorCodes.LIFE, compPercent: true, hideStat: true },
  { stat: 'LifeLeechDuration', label: 'Life Leech Duration', fmt: '.2fs', color: colorCodes.LIFE, hideStat: true, condFunc: (v: any, o: any) => (o.LifeLeechRateTotal ?? 0) > 0 || (o.LifeLeechAmountPerHit ?? 0) > 0 },
  {},
  { stat: 'Mana', label: 'Total Mana', fmt: 'd', color: colorCodes.MANA, compPercent: true, modNames: ['Mana'], ignoredSections: ['Base from Gear', 'Inc. from Tree'] },
  { stat: 'Spec:ManaInc', label: '%Inc Mana from Tree', color: colorCodes.MANA, fmt: 'd%%' },
  { stat: 'ManaUnreserved', label: 'Unreserved Mana', fmt: 'd', color: colorCodes.MANA, condFunc: (v: any, o: any) => v < o.Mana, compPercent: true, warnFunc: (v: any) => v < 0 && 'Your unreserved Mana is negative', breakdown: 'ManaReserved' },
  { stat: 'ManaUnreservedPercent', label: 'Unreserved Mana', fmt: 'd%%', color: colorCodes.MANA, condFunc: (v: any, o: any) => v < 100, breakdown: 'ManaReserved' },
  { stat: 'ManaRegenRecovery', label: 'Mana Regen', fmt: '.1f', color: colorCodes.MANA, condFunc: (v: any, o: any) => o.ManaRecovery <= 0 && o.ManaRegenRecovery !== 0 },
  { stat: 'ManaRegenRecovery', label: 'Mana Recovery', fmt: '.1f', color: colorCodes.MANA, condFunc: (v: any, o: any) => o.ManaRecovery > 0 && o.ManaRegenRecovery !== 0 },
  { stat: 'ManaLeechGainRate', label: 'Mana Leech/On Hit Rate', fmt: '.1f', color: colorCodes.MANA, compPercent: true, breakdown: 'ManaLeechGain' },
  { stat: 'ManaLeechGainPerHit', label: 'Mana Leech/Gain per Hit', fmt: '.1f', color: colorCodes.MANA, compPercent: true, breakdown: 'ManaLeechGain' },
  { stat: 'ManaLeechAmountTotal', label: 'Mana Leech Amount', fmt: '.1f', color: colorCodes.MANA, compPercent: true, hideStat: true },
  { stat: 'ManaLeechDuration', label: 'Mana Leech Duration', fmt: '.2fs', color: colorCodes.MANA, hideStat: true, condFunc: (v: any, o: any) => (o.ManaLeechRateTotal ?? 0) > 0 || (o.ManaLeechAmountPerHit ?? 0) > 0 },
  {},
  { stat: 'EnergyShield', label: 'Energy Shield', fmt: 'd', color: colorCodes.ES, compPercent: true, modNames: ['EnergyShield', 'Defences'], ignoredSections: defenseIgnoredSections },
  { stat: 'EnergyShieldRecoveryCap', label: 'Recoverable ES', color: colorCodes.ES, fmt: 'd', condFunc: (v: any, o: any) => truthy(o.CappingES) },
  { stat: 'Spec:EnergyShieldInc', label: '%Inc ES from Tree', color: colorCodes.ES, fmt: 'd%%' },
  { stat: 'EnergyShieldRegenRecovery', label: 'ES Regen', color: colorCodes.ES, fmt: '.1f', condFunc: (v: any, o: any) => o.EnergyShieldRecovery <= 0 && o.EnergyShieldRegenRecovery !== 0 },
  { stat: 'EnergyShieldRegenRecovery', label: 'ES Recovery', color: colorCodes.ES, fmt: '.1f', condFunc: (v: any, o: any) => o.EnergyShieldRecovery > 0 && o.EnergyShieldRegenRecovery !== 0 },
  { stat: 'EnergyShieldLeechGainRate', label: 'ES Leech/On Hit Rate', color: colorCodes.ES, fmt: '.1f', compPercent: true, breakdown: 'EnergyShieldLeechGain' },
  { stat: 'EnergyShieldLeechGainPerHit', label: 'ES Leech/Gain per Hit', color: colorCodes.ES, fmt: '.1f', compPercent: true, breakdown: 'EnergyShieldLeechGain' },
  { stat: 'EnergyShieldLeechAmountTotal', label: 'ES Leech Amount', fmt: '.1f', color: colorCodes.ES, compPercent: true, hideStat: true },
  { stat: 'EnergyShieldLeechDuration', label: 'ES Leech Duration', fmt: '.2fs', color: colorCodes.ES, hideStat: true, condFunc: (v: any, o: any) => (o.EnergyShieldLeechRateTotal ?? 0) > 0 || (o.EnergyShieldLeechAmountPerHit ?? 0) > 0 },
  {},
  { stat: 'Ward', label: 'Runic Ward', fmt: 'd', color: colorCodes.WARD, compPercent: true },
  { stat: 'WardRegenRecovery', label: 'Runic Ward Regen', fmt: '.1f', color: colorCodes.WARD, condFunc: (v: any, o: any) => o.WardRecovery <= 0 && o.WardRegenRecovery !== 0 },
  { stat: 'WardRegenRecovery', label: 'Runic Ward Recovery', fmt: '.1f', color: colorCodes.WARD, condFunc: (v: any, o: any) => o.WardRecovery > 0 && o.WardRegenRecovery !== 0 },
  { stat: 'sharedGuardAbsorb', label: 'Guard', fmt: 'd', color: colorCodes.SCOURGE, compPercent: true },
  {},
  { stat: 'Rage', label: 'Rage', fmt: 'd', color: colorCodes.RAGE, compPercent: true },
  { stat: 'RageRegenRecovery', label: 'Rage Regen', fmt: '.1f', color: colorCodes.RAGE, compPercent: true },
  {},
  { stat: 'TotalBuildDegen', label: 'Total Degen', fmt: '.1f', lowerIsBetter: true },
  { stat: 'TotalNetRegen', label: 'Total Net Recovery', fmt: '+.1f' },
  { stat: 'NetLifeRegen', label: 'Net Life Recovery', fmt: '+.1f', color: colorCodes.LIFE },
  { stat: 'NetManaRegen', label: 'Net Mana Recovery', fmt: '+.1f', color: colorCodes.MANA },
  { stat: 'NetWardRegen', label: 'Net Runic Ward Recovery', fmt: '+.1f', color: colorCodes.WARD },
  { stat: 'NetEnergyShieldRegen', label: 'Net ES Recovery', fmt: '+.1f', color: colorCodes.ES },
  {},
  { stat: 'Evasion', label: 'Evasion rating', fmt: 'd', color: colorCodes.EVASION, compPercent: true, modNames: ['Evasion', 'ArmourAndEvasion', 'Defences'], ignoredSections: defenseIgnoredSections },
  { stat: 'Spec:EvasionInc', label: '%Inc Evasion from Tree', color: colorCodes.EVASION, fmt: 'd%%' },
  { stat: 'EvadeChance', label: 'Evade Chance', fmt: 'd%%', color: colorCodes.EVASION, condFunc: (v: any, o: any) => v > 0 && truthy(o.noSplitEvade) },
  { stat: 'MeleeEvadeChance', label: 'Melee Evade Chance', fmt: 'd%%', color: colorCodes.EVASION, condFunc: (v: any, o: any) => v > 0 && truthy(o.splitEvade) },
  { stat: 'ProjectileEvadeChance', label: 'Projectile Evade Chance', fmt: 'd%%', color: colorCodes.EVASION, condFunc: (v: any, o: any) => v > 0 && truthy(o.splitEvade) },
  { stat: 'SpellEvadeChance', label: 'Spell Evade Chance', fmt: 'd%%', color: colorCodes.EVASION, condFunc: (v: any, o: any) => v > 0 && truthy(o.splitEvade) },
  { stat: 'SpellProjectileEvadeChance', label: 'Spell Proj. Evade Chance', fmt: 'd%%', color: colorCodes.EVASION, condFunc: (v: any, o: any) => v > 0 && truthy(o.splitEvade) },
  { stat: 'DeflectionRating', label: 'Deflection Rating', fmt: 'd', color: colorCodes.EVASION, compPercent: true, modNames: ['EvasionGainAsDeflection', 'ArmourGainAsDeflection', 'DeflectionRating'], breakdown: '' },
  { stat: 'DeflectChance', label: 'Deflect Chance', fmt: 'd%%', color: colorCodes.EVASION, compPercent: true },
  {},
  { stat: 'Armour', label: 'Armour', fmt: 'd', compPercent: true, modNames: ['Armour', 'ArmourAndEvasion', 'Defences', 'ArmourDefense'], ignoredSections: defenseIgnoredSections },
  { stat: 'Spec:ArmourInc', label: '%Inc Armour from Tree', fmt: 'd%%' },
  { stat: 'PhysicalDamageReduction', label: 'Phys. Damage Reduction', fmt: 'd%%', condFunc: () => true },
  {},
  { stat: 'EffectiveBlockChance', label: 'Block Chance', fmt: '.3f%%', overCapStat: 'BlockChanceOverCap', breakdown: 'BlockChance' },
  { stat: 'EffectiveSpellBlockChance', label: 'Spell Block Chance', fmt: '.3f%%', overCapStat: 'SpellBlockChanceOverCap', breakdown: 'SpellBlockChance' },
  { stat: 'AttackDodgeChance', label: 'Attack Dodge Chance', fmt: 'd%%', overCapStat: 'AttackDodgeChanceOverCap' },
  { stat: 'SpellDodgeChance', label: 'Spell Dodge Chance', fmt: 'd%%', overCapStat: 'SpellDodgeChanceOverCap' },
  { stat: 'EffectiveSpellSuppressionChance', label: 'Spell Suppression Chance', fmt: '.2f%%', overCapStat: 'SpellSuppressionChanceOverCap', breakdown: '', modNames: ['SpellSuppressionChance'] },
  {},
  { stat: 'FireResist', label: 'Fire Resistance', fmt: 'd%%', color: colorCodes.FIRE, condFunc: () => true, overCapStat: 'FireResistOverCap' },
  { stat: 'FireResistOverCap', label: 'Fire Res. Over Max', fmt: 'd%%', hideStat: true },
  { stat: 'ColdResist', label: 'Cold Resistance', fmt: 'd%%', color: colorCodes.COLD, condFunc: () => true, overCapStat: 'ColdResistOverCap' },
  { stat: 'ColdResistOverCap', label: 'Cold Res. Over Max', fmt: 'd%%', hideStat: true },
  { stat: 'LightningResist', label: 'Lightning Resistance', fmt: 'd%%', color: colorCodes.LIGHTNING, condFunc: () => true, overCapStat: 'LightningResistOverCap' },
  { stat: 'LightningResistOverCap', label: 'Lightning Res. Over Max', fmt: 'd%%', hideStat: true },
  { stat: 'ChaosResist', label: 'Chaos Resistance', fmt: 'd%%', color: colorCodes.CHAOS, condFunc: (v: any, o: any) => !truthy(o.ChaosInoculation), overCapStat: 'ChaosResistOverCap' },
  { stat: 'ChaosResistOverCap', label: 'Chaos Res. Over Max', fmt: 'd%%', hideStat: true },
  { label: 'Chaos Resistance', val: 'Immune', labelStat: 'ChaosResist', color: colorCodes.CHAOS, condFunc: (o: any) => truthy(o.ChaosInoculation) },
  {},
  { stat: 'EffectiveMovementSpeedMod', label: 'Movement Speed Modifier', fmt: '+.1f%%', mod: true, condFunc: () => true },
  { stat: 'MovementSpeedWhileUsingSkill', label: 'Skill Movement Speed', fmt: '+.1f%%', mod: true, condFunc: () => true },
  {},
  { stat: 'PresenceRadiusMetres', label: 'Presence Radius', fmt: '.1fm', compPercent: true },
  /* potentially useful mods (commented out in the Lua too)
  { stat: 'QuantityMultiplier', label: 'Quantity Multiplier', fmt: '+d%%' },
  { stat: 'StoredUses', label: 'Stored Uses', fmt: 'd' },
  { stat: 'Duration', label: 'Skill Duration', fmt: '.2f', flag: 'duration' },
  { stat: 'DurationSecondary', label: 'Secondary Duration', fmt: '.2f', flag: 'duration' },
  { stat: 'AuraDuration', label: 'Aura Duration', fmt: '.2f' },
  { stat: 'ReserveDuration', label: 'Reserve Duration', fmt: '.2f' },
  { stat: 'SoulGainPreventionDuration', label: 'Soul Gain Prevent.', fmt: '.2f' },
  { stat: 'SustainableTrauma', label: 'Sustainable Trauma', fmt: 'd' },
  { stat: 'ProjectileCount', label: 'Projectile Count', fmt: 'd', flag: 'projectile' },
  { stat: 'PierceCountString', label: 'Pierce Count', fmt: 'd' },
  { stat: 'ForkCountString', label: 'Fork Count', fmt: 'd' },
  { stat: 'ChainMaxString', label: 'Max Chain Count', fmt: 'd' },
  { stat: 'SplitCountString', label: 'Proj, Split Count', fmt: 'd', flag: 'projectile' },
  { stat: 'ProjectileSpeedMod', label: 'Proj. Speed Mod', fmt: '.2f', flag: 'projectile' },
  { stat: 'BounceCount', label: 'Bounces Count', fmt: 'd', flag: 'bounce' },
  { stat: 'AuraEffectMod', label: 'Aura Effect Mod', fmt: '.2f' },
  { stat: 'CurseEffectMod', label: 'Curse Effect Mod', fmt: '.2f' },
  { stat: 'LootQuantity', label: 'Item Quantity', fmt: '+d%%' },
  { stat: 'LootRarity', label: 'Item Rarity', fmt: '+d%%' },
  */
  {},
  { stat: 'FullDPS', label: 'Full DPS', fmt: '.1f', color: colorCodes.CURRENCY, compPercent: true },
  { stat: 'FullDotDPS', label: 'Full Dot DPS', fmt: '.1f', color: colorCodes.CURRENCY, compPercent: true, condFunc: (v: any) => v >= data.misc.DotDpsCap, warnFunc: (v: any) => 'Full Dot DPS exceeds in game limit' },
  {},
  { stat: 'SkillDPS', label: 'Skill DPS', condFunc: () => true },
];

export const minionDisplayStats: DisplayStat[] = [
  { stat: 'AverageDamage', label: 'Average Damage', fmt: '.1f', compPercent: true },
  { stat: 'Speed', label: 'Attack/Cast Rate', fmt: '.2f', compPercent: true, condFunc: (v: any, o: any) => v > 0 && (o.TriggerTime ?? 0) === 0 },
  { stat: 'HitSpeed', label: 'Hit Rate', fmt: '.2f' },
  { stat: 'Speed', label: 'Effective Trigger Rate', fmt: '.2f', compPercent: true, condFunc: (v: any, o: any) => (o.TriggerTime ?? 0) !== 0 },
  { stat: 'TotalDPS', label: 'Hit DPS', fmt: '.1f', compPercent: true },
  { stat: 'TotalDot', label: 'DoT DPS', fmt: '.1f', compPercent: true },
  { stat: 'WithDotDPS', label: 'Total DPS inc. DoT', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.PoisonDPS ?? 0) === 0 && (o.IgniteDPS ?? 0) === 0 && (o.ImpaleDPS ?? 0) === 0 && (o.BleedDPS ?? 0) === 0 },
  { stat: 'BleedDPS', label: 'Bleed DPS', fmt: '.1f', compPercent: true, warnFunc: (v: any) => v >= data.misc.DotDpsCap && 'Minion Bleed DPS exceeds in game limit' },
  { stat: 'WithBleedDPS', label: 'Total DPS inc. Bleed', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.TotalDot ?? 0) === 0 && (o.PoisonDPS ?? 0) === 0 && (o.ImpaleDPS ?? 0) === 0 && (o.IgniteDPS ?? 0) === 0 },
  { stat: 'IgniteDPS', label: 'Ignite DPS', fmt: '.1f', compPercent: true, warnFunc: (v: any) => v >= data.misc.DotDpsCap && 'Minion Ignite DPS exceeds in game limit' },
  { stat: 'WithIgniteDPS', label: 'Total DPS inc. Ignite', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.TotalDot ?? 0) === 0 && (o.PoisonDPS ?? 0) === 0 && (o.ImpaleDPS ?? 0) === 0 && (o.BleedDPS ?? 0) === 0 },
  { stat: 'PoisonDPS', label: 'Poison DPS', fmt: '.1f', compPercent: true, warnFunc: (v: any) => v >= data.misc.DotDpsCap && 'Minion Poison dps exceeds in game limit' },
  { stat: 'PoisonDamage', label: 'Total Damage per Poison', fmt: '.1f', compPercent: true },
  { stat: 'WithPoisonDPS', label: 'Total DPS inc. Poison', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.TotalDot ?? 0) === 0 && (o.IgniteDPS ?? 0) === 0 && (o.ImpaleDPS ?? 0) === 0 && (o.BleedDPS ?? 0) === 0 },
  { stat: 'DecayDPS', label: 'Decay DPS', fmt: '.1f', compPercent: true },
  { stat: 'TotalDotDPS', label: 'Total DoT DPS', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => v !== o.TotalDot && v !== o.ImpaleDPS && v !== o.TotalPoisonDPS && v !== (o.TotalIgniteDPS ?? o.IgniteDPS) && v !== o.BleedDPS, warnFunc: (v: any) => v >= data.misc.DotDpsCap && 'Minion DoT DPS exceeds in game limit' },
  { stat: 'ImpaleDPS', label: 'Impale DPS', fmt: '.1f', compPercent: true, flag: 'impale' },
  { stat: 'WithImpaleDPS', label: 'Total DPS inc. Impale', fmt: '.1f', compPercent: true, flag: 'impale', condFunc: (v: any, o: any) => v !== o.TotalDPS && (o.TotalDot ?? 0) === 0 && (o.IgniteDPS ?? 0) === 0 && (o.PoisonDPS ?? 0) === 0 && (o.BleedDPS ?? 0) === 0 },
  { stat: 'CullingDPS', label: 'Culling DPS', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => (o.CullingDPS ?? 0) > 0 },
  { stat: 'ReservationDPS', label: 'Reservation DPS', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => (o.ReservationDPS ?? 0) > 0 },
  { stat: 'CombinedDPS', label: 'Combined DPS', fmt: '.1f', compPercent: true, condFunc: (v: any, o: any) => v !== ((o.TotalDPS ?? 0) + (o.TotalDot ?? 0)) && v !== o.WithImpaleDPS && v !== o.WithPoisonDPS && v !== o.WithIgniteDPS && v !== o.WithBleedDPS },
  { stat: 'Cooldown', label: 'Skill Cooldown', fmt: '.3fs', lowerIsBetter: true },
  { stat: 'Life', label: 'Total Life', fmt: '.1f', color: colorCodes.LIFE, compPercent: true, modNames: ['Life'], ignoredSections: ['Base from Gear', 'Inc. from Tree'] },
  { stat: 'LifeRegenRecovery', label: 'Life Recovery', fmt: '.1f', color: colorCodes.LIFE },
  { stat: 'LifeLeechGainRate', label: 'Life Leech/On Hit Rate', fmt: '.1f', color: colorCodes.LIFE, compPercent: true },
  { stat: 'EnergyShield', label: 'Energy Shield', fmt: 'd', color: colorCodes.ES, compPercent: true, modNames: ['EnergyShield', 'Defences'], ignoredSections: defenseIgnoredSections },
  { stat: 'EnergyShieldRegenRecovery', label: 'ES Recovery', fmt: '.1f', color: colorCodes.ES },
  { stat: 'EnergyShieldLeechGainRate', label: 'ES Leech/On Hit Rate', fmt: '.1f', color: colorCodes.ES, compPercent: true },
];

// Extra stats saved to the xml if not already saved there, mostly for 3rd party tools
export const extraSaveStats: string[] = [
  'PowerCharges',
  'PowerChargesMax',
  'FrenzyCharges',
  'FrenzyChargesMax',
  'EnduranceCharges',
  'EnduranceChargesMax',
  'ActiveTotemLimit',
  'ActiveMinionLimit',
];
