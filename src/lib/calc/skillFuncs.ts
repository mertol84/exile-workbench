// The functions Path of Building writes inside its data files, carried over from Data/Skills/*.lua at commit cce19dded62c:
// act_dex, act_int, act_str, minion, other and sup_int. spectre, sup_dex and sup_str hold none, and neither do
// Data/SkillStatMap.lua and Data/Minions.lua, whose only function is the one that wraps the whole file.
// The key is `<entry id>/<path to the field>`, list positions 0-based; the JSON data says { "$fn": "<key>" } in the same place.
import { calcLib } from './calcTools.ts';
import { ModFlag } from './flags.ts';

/** Lua treats everything but nil and false as true, 0 included. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;

// Skills/act_str.lua:21835, a local function there that two skills use
function cycloneSandDiskHitTime(activeSkill: any, output: any) {
  const skillData = activeSkill.skillData;
  if (truthy(skillData.sandDiskSpawnInterval) && truthy(skillData.sandDiskHitInterval) && truthy(output.Duration) && output.Duration > 0) {
    skillData.hitTimeOverride = skillData.sandDiskSpawnInterval * skillData.sandDiskHitInterval / output.Duration;
  }
}

export const skillFuncs: Record<string, (...args: any[]) => any> = {
  // ---- Skills/act_dex.lua ----
  // Skills/act_dex.lua:1186
  'DetonatingArrowPlayer/preDamageFunc': (activeSkill, output) => {
    const effect = activeSkill.activeEffect;
    const selected = effect.statSet ?? effect.statSetCalcs;
    const arrow = effect.grantedEffect.statSets[0];
    let stages: any;
    if (selected.statSet === arrow) {
      stages = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:DetonatingArrowStage');
    } else {
      // The explosion only occurs at full charge and has no stage cap of its own.
      stages = (calcLib as any).buildSkillInstanceStats(effect, effect.grantedEffect, arrow).detonating_arrow_max_number_of_stages;
      activeSkill.skillModList.NewMod('Multiplier:DetonatingArrowStage', 'BASE', stages, effect.grantedEffect.modSource);
    }
    activeSkill.skillData.hitTimeMultiplier = stages;
    activeSkill.skillData.channelTimeMultiplier = stages;
  },
  // Skills/act_dex.lua:7303
  'SnipePlayer/preDamageFunc': (activeSkill, output) => {
    activeSkill.skillData.hitTimeMultiplier = activeSkill.skillData.channelPercentOfAttackTime;
    activeSkill.skillData.channelTimeMultiplier = activeSkill.skillData.channelPercentOfAttackTime;
  },

  // ---- Skills/act_int.lua ----
  // Skills/act_int.lua:1864
  'BonestormPlayer/preDamageFunc': (activeSkill, output) => {
    // Lua writes `stages / output.ProjectileCount or 1`; the division binds first, so its `or 1` can never apply and is left out here.
    activeSkill.skillData.hitTimeMultiplier = Math.ceil(activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:BonestormStage') / output.ProjectileCount);
    activeSkill.skillData.channelTimeMultiplier = Math.ceil(activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:BonestormStage') / output.ProjectileCount);
    activeSkill.skillData.dpsMultiplier = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:BonestormStage');
  },
  // Skills/act_int.lua:9056
  'FlameblastPlayer/preDamageFunc': (activeSkill, output) => {
    activeSkill.skillData.channelTimeMultiplier = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:FlameblastStage');
    activeSkill.skillData.hitTimeMultiplier = activeSkill.skillData.channelTimeMultiplier;
  },
  // Skills/act_int.lua:9212
  'FlickerStrikePlayer/preDamageFunc': (activeSkill, output, breakdown) => {
    const additionalStrikes = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'AdditionalFlickersPerPowerCharge');
    activeSkill.skillData.averageBurstHits = 1 + additionalStrikes;
    // Only the additional strikes have more Attack Speed, so average it over the whole sequence
    if (additionalStrikes > 0) {
      const speedMult = 1 + activeSkill.skillData.flickerMoreSpeed / 100;
      const averageMore = (1 + additionalStrikes) / (1 + additionalStrikes / speedMult);
      activeSkill.skillModList.NewMod('Speed', 'MORE', (averageMore - 1) * 100, 'Flicker Strike additional strikes', ModFlag.Attack);
    }
  },
  // Skills/act_int.lua:11042
  'GatheringStormPlayer/preDamageFunc': (activeSkill, output) => {
    activeSkill.skillData.hitTimeMultiplier = activeSkill.skillData.channelPercentOfAttackTime;
    activeSkill.skillData.channelTimeMultiplier = activeSkill.skillData.channelPercentOfAttackTime;
  },
  // Skills/act_int.lua:14178
  'IncineratePlayer/preDamageFunc': (activeSkill, output) => {
    activeSkill.skillData.channelTimeMultiplier = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:IncinerateStage');
  },

  // ---- Skills/act_str.lua ----
  // Skills/act_str.lua:11716
  'PlasmaBlastPlayer/preDamageFunc': (activeSkill, output) => {
    activeSkill.skillData.channelTimeMultiplier = 1;
  },
  // Skills/act_str.lua:15177
  'PerfectStrikePlayer/preDamageFunc': (activeSkill, output) => {
    activeSkill.skillData.hitTimeMultiplier = activeSkill.skillData.channelPercentOfAttackTime;
    activeSkill.skillData.channelTimeMultiplier = activeSkill.skillData.channelPercentOfAttackTime;
  },
  // Skills/act_str.lua:17193
  'ShieldChargePlayer/preDamageFunc': (activeSkill, output) => {
    activeSkill.skillData.hitTimeMultiplier = 1;
    activeSkill.skillData.channelTimeMultiplier = 1;
  },
  // Skills/act_str.lua:19019
  'SuperchargedSlamPlayer/preDamageFunc': (activeSkill, output) => {
    activeSkill.skillData.hitTimeMultiplier = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:SuperchargedSlamStage');
    activeSkill.skillData.channelTimeMultiplier = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:SuperchargedSlamStage');
  },
  // Skills/act_str.lua:21900
  'ArcticCyclonePlayer/preDamageFunc': cycloneSandDiskHitTime,
  // Skills/act_str.lua:23923
  'CyclonePlayer/preDamageFunc': cycloneSandDiskHitTime,
  // Skills/act_str.lua:24752
  'EvisceratePlayer/preDamageFunc': (activeSkill, output, breakdown) => {
    const strikes = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'EviscerateStrikes');
    if (strikes > 0) {
      activeSkill.skillData.averageBurstHits = strikes;
      // The opening animation seems to be a normal speed attack that doesn't hit, followed by the faster Strikes
      const averageMoreSpeed = strikes / (1 + strikes / (1 + activeSkill.skillData.flickersMoreSpeed / 100));
      activeSkill.skillModList.NewMod('Speed', 'MORE', (averageMoreSpeed - 1) * 100, 'Eviscerate Strikes', ModFlag.Attack);
      // Each Strike deals more damage per previous Strike, so average it over the whole sequence
      activeSkill.skillModList.NewMod('Damage', 'MORE', (strikes - 1) * activeSkill.skillData.damagePerFlicker / 2, 'Eviscerate damage per strike', ModFlag.Attack);
    }
  },
  // Skills/act_str.lua:26419
  'PerforatePlayer/preDamageFunc': (activeSkill, output, breakdown) => {
    const interval = activeSkill.skillData.hitTimeOverride;
    if (truthy(activeSkill.skillData.perforateDrill) && truthy(interval) && interval > 0) {
      // The drill seems to last 0.8 sec
      activeSkill.skillData.averageBurstHits = Math.floor(0.8 / interval) + 1;
    }
  },

  // ---- Skills/minion.lua ----
  // Skills/minion.lua:1115
  'MinionInstability/preDamageFunc': (activeSkill, output) => {
    const skillData = activeSkill.skillData;
    skillData.FireBonusMin = output.Life * skillData.selfFireExplosionLifeMultiplier;
    skillData.FireBonusMax = output.Life * skillData.selfFireExplosionLifeMultiplier;
  },

  // ---- Skills/other.lua ----
  // Skills/other.lua:18747
  'TemperWeaponPlayer/preDamageFunc': (activeSkill, output) => {
    activeSkill.skillData.channelTimeMultiplier = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'Multiplier:TemperWeaponStage');
  },
  // Skills/other.lua:21671
  'EnemyExplode/preDamageFunc': (activeSkill, output) => {
    output.ExplodeChance = 0;
    const statSet = activeSkill.activeEffect.statSet ?? activeSkill.activeEffect.statSetCalcs;
    // statSet.index is the number of the chosen stat set as Path of Building stores it, counted from 1.
    if (statSet.index !== 3) {
      const allExplodeMods = activeSkill.skillModList.Tabulate('LIST', activeSkill.skillCfg, 'ExplodeMod');
      for (const tabulated of allExplodeMods) {
        const activeEffectSource = activeSkill.activeEffect.srcInstance.explodeSource.modSource ?? 'Tree:' + activeSkill.activeEffect.srcInstance.explodeSource.id;
        if (tabulated.mod.source === activeEffectSource) {
          const explodeMod = tabulated.value;
          if (explodeMod.type === 'RandomElement') {
            activeSkill.skillData['FireEffectiveExplodePercentage'] = explodeMod.amount / 3;
            activeSkill.skillData['ColdEffectiveExplodePercentage'] = explodeMod.amount / 3;
            activeSkill.skillData['LightningEffectiveExplodePercentage'] = explodeMod.amount / 3;
          } else {
            activeSkill.skillData[explodeMod.type + 'EffectiveExplodePercentage'] = explodeMod.amount;
          }
          output.ExplodeChance = statSet.index === 2 ? 1 : explodeMod.value / 100;
        }
      }
    } else {
      // Maps, so that the amounts stay numbers when they are read back.
      const typeAmountChances = new Map<string, Map<number, number>>();
      const explodeModList = activeSkill.skillModList.List(activeSkill.skillCfg, 'ExplodeMod');
      for (const explodeMod of explodeModList) {
        const amountChance = typeAmountChances.get(explodeMod.type) ?? new Map<number, number>();
        amountChance.set(explodeMod.amount, (amountChance.get(explodeMod.amount) ?? 0) + explodeMod.value / 100);
        typeAmountChances.set(explodeMod.type, amountChance);
      }
      for (const [type, amountChance] of typeAmountChances) {
        let physExplodeChance = 0;
        for (const [amount, chance] of amountChance) {
          const amountXChance = amount * chance;
          if (type === 'RandomElement') {
            activeSkill.skillData['FireEffectiveExplodePercentage'] = (activeSkill.skillData['FireEffectiveExplodePercentage'] ?? 0) + amountXChance / 3;
            activeSkill.skillData['ColdEffectiveExplodePercentage'] = (activeSkill.skillData['ColdEffectiveExplodePercentage'] ?? 0) + amountXChance / 3;
            activeSkill.skillData['LightningEffectiveExplodePercentage'] = (activeSkill.skillData['LightningEffectiveExplodePercentage'] ?? 0) + amountXChance / 3;
          } else {
            activeSkill.skillData[type + 'EffectiveExplodePercentage'] = (activeSkill.skillData[type + 'EffectiveExplodePercentage'] ?? 0) + amountXChance;
          }
          if (type === 'Physical') {
            physExplodeChance = 1 - ((1 - physExplodeChance) * (1 - chance));
          }
          output.ExplodeChance = 1 - ((1 - output.ExplodeChance) * (1 - chance));
        }
        if (type === 'Physical' && physExplodeChance !== 0) {
          activeSkill.skillModList.NewMod('CalcArmourAsThoughDealing', 'MORE', 100 / Math.min(physExplodeChance, 1) - 100);
        }
      }
    }
    output.ExplodeChance = Math.min(output.ExplodeChance * 100, 100);
  },
  // Skills/other.lua:28912
  'InfernalStepPlayer/preDamageFunc': (activeSkill, output, breakdown) => {
    const strikes = activeSkill.skillData.baseFlickers + activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'AdditionalFlickersPerSacrificialFlame');
    activeSkill.skillData.averageBurstHits = strikes;
    const speedMult = 1 + activeSkill.skillData.flickerMoreSpeed / 100;
    // The first strike is at normal speed and the rest have more Attack Speed, so average it over the whole sequence
    if (strikes > 1) {
      const averageMore = strikes / (1 + (strikes - 1) / speedMult);
      activeSkill.skillModList.NewMod('Speed', 'MORE', (averageMore - 1) * 100, 'Infernal Step strikes', ModFlag.Attack);
    }
  },

  // ---- Skills/sup_int.lua ----
  // Skills/sup_int.lua:3160
  'ChaosFrogExplosionPlayer/preDamageFunc': (activeSkill, output) => {
    const interval = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'ToadSpawnInterval');
    if (interval === 0) {
      // An inactive support cannot spawn toads or deal damage, including ailments.
      activeSkill.skillModList.NewMod('DealNoDamage', 'FLAG', true, "Doedre's Undoing");
    }
  },
};
