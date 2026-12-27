// Modules/CalcPerform.lua lines 1-1421 of Path of Building for PoE2, at commit cce19dded62c: the helpers calcs.perform (perform.ts) uses.
// Buff merging, Decay, attributes and conditions, misc buffs, charges, action speed and minion setup.
import { calcLib } from '../calcTools.ts';
import { buildActiveSkill } from '../calcs.ts';
import { mergeSkillInstanceMods } from '../calcActiveSkill.ts';
import { initModDB } from '../calcSetup/nodes.ts';
import { GlobalCache, baseWeaponSlotName, cacheSkillUUID, copyTable, weaponSetSlotName } from '../common.ts';
import { data } from '../data.ts';
import { ModFlag } from '../flags.ts';
import { SkillType } from '../generated.ts';
import { compareModParams, createMod, ModList, round, setSource } from '../modStore.ts';
import type { Cfg, Mod, ModDB, ModStore, ModType } from '../modStore.ts';
import type { ActiveSkill, Actor, Breakdown, Env, Output } from '../types.ts';

/** Lua's `if x`: only nil and false are false, 0 and "" are not. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;
/** Lua's `ipairs(x)` and `#x` on something that is a ModList, a plain list, or a list with named fields beside it. */
function listOf(x: any): any[] {
  if (!x) return [];
  if (Array.isArray(x)) return x;
  if (x.list) return x.list;
  // A stat map entry that has fields beside its modifiers may keep Lua's keys 1, 2, ...
  const out: any[] = [];
  for (let i = 1; x[i] !== undefined; i++) out.push(x[i]);
  return out;
}
/** s_format("%.<dec>f", x). C rounds an exact half to the even digit, toFixed rounds it away from zero. */
function fixed(x: number, dec: number): string {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  const shifted = Math.abs(x) * 10 ** dec, floor = Math.floor(shifted);
  if (shifted - floor === 0.5 && floor % 2 === 0 && Number.isInteger(x * 2 ** (dec + 1))) return (x < 0 ? '-' : '') + (floor / 10 ** dec).toFixed(dec);
  return x.toFixed(dec);
}
/** tostring(x) on a number: Lua writes 14 significant digits. */
const numberToString = (x: number) => String(Number(x.toPrecision(14)));

/**
 * Retrieves values specified by key from a cached version of the skill, or computes the cache when it is not there.
 * Returns the values in the order the keys were given.
 */
export function getCachedOutputValue(env: Env, activeSkill: ActiveSkill, ...keys: string[]): any[] {
  const uuid = cacheSkillUUID(activeSkill, env);
  if (!GlobalCache.cachedData[env.mode][uuid] || env.mode === 'CALCULATOR') {
    buildActiveSkill(env, env.mode, activeSkill, uuid, { [uuid]: true });
  }

  const tempValues: any[] = [];
  keys.forEach((v, i) => {
    tempValues[i] = GlobalCache.cachedData[env.mode][uuid].Env.player.output[v];
  });
  return tempValues;
}

/** Merge an instance of a buff, taking the highest value of each modifier. `src` is a ModList or a plain list of modifiers. */
export function mergeBuff(src: ModList | readonly Mod[], destTable: Record<string, any>, destKey: string) {
  if (!destTable[destKey]) {
    destTable[destKey] = new ModList();
  }
  const dest: Mod[] = listOf(destTable[destKey]);
  for (const mod of listOf(src) as Mod[]) {
    let match = false;
    if (mod.type !== 'LIST') {
      for (let index = 0; index < dest.length; index++) {
        const destMod = dest[index];
        if (compareModParams(mod, destMod)) {
          if (typeof destMod.value === 'number' && mod.value > destMod.value) {
            dest[index] = mod;
          }
          match = true;
          break;
        }
      }
    }
    if (!match) {
      dest.push(mod);
    }
  }
}

export function canReceiveRemnantBuffs(minion: Actor | undefined): boolean {
  return !!minion && !minion.hostile
    && (!minion.modDB.Flag(undefined, 'HiddenMonster') || minion.modDB.Flag(undefined, 'CanReceiveRemnantBuffs'));
}

export function isRemnantBuff(modList: ModList | readonly Mod[]): boolean {
  for (const mod of listOf(modList) as Mod[]) {
    for (const tag of mod.tags) {
      if (tag.remnant) {
        return true;
      }
    }
  }
  return false;
}

/** Returns [chaos gain per flame, flame multiplier]. */
export function purpleFlameChaosGainPerFlame(skillModList: ModStore, skillCfg: Cfg | undefined, baseChaosGain: number, remnantEffectMod: number, affectsAllies: boolean | undefined) {
  const flameMultiplier = !affectsAllies && skillModList.Flag(skillCfg, 'BreachFlameEffectDoubled') ? 2 : 1;
  return [Math.floor(baseChaosGain * remnantEffectMod * flameMultiplier), flameMultiplier] as const;
}

export function buildPurpleFlameBuff(env: Env, activeSkill: ActiveSkill, skillModList: ModStore): Record<string, any> | undefined {
  const activeEffect = activeSkill.activeEffect;
  const statSet = env.mode === 'CALCS' && activeEffect.statSetCalcs || activeEffect.statSet;
  if (statSet.skillFlags.disable) {
    return undefined;
  }
  const skillCfg = activeSkill.skillCfg;
  const baseChaosGain = skillModList.Sum('BASE', skillCfg, 'BreachFlameChaosGain');
  if (baseChaosGain <= 0 || skillModList.Flag(skillCfg, 'BreachFlameOnlyRed', 'BreachFlameOnlyBlue')) {
    return undefined;
  }
  const stacks = skillModList.Sum('BASE', skillCfg, 'Multiplier:PurpleFlamesCount');
  if (stacks <= 0) {
    return undefined;
  }
  const affectsAllies = skillModList.Flag(skillCfg, 'RemnantsAffectAllies');
  const effect = calcLib.mod(skillModList, skillCfg, 'RemnantEffect');
  const chaosGain = purpleFlameChaosGainPerFlame(skillModList, skillCfg, baseChaosGain, effect, affectsAllies)[0] * stacks;
  if (chaosGain > 0) {
    const skill = activeEffect.grantedEffect;
    // Resolve stacks and effect on the source skill before sharing the buff.
    return {
      type: 'Buff',
      name: skill.name,
      remnantsAffectAllies: affectsAllies,
      modList: [
        createMod('DamageGainAsChaos', 'BASE', chaosGain, skill.modSource,
          { type: 'GlobalEffect', effectType: 'Buff', effectName: skill.name, remnant: true, unscalable: true }),
      ],
    };
  }
  return undefined;
}

/** Keep calculated buffs out of the skill's persistent list, which is reused across passes. */
export function getSkillBuffs(env: Env, activeSkill: ActiveSkill, skillModList: ModStore | undefined): any[] {
  let buffs: any[] = activeSkill.buffList;
  if (env.mode_buffs && skillModList && activeSkill.skillTypes[SkillType.GeneratesRemnants]) {
    const purpleFlameBuff = buildPurpleFlameBuff(env, activeSkill, skillModList);
    if (purpleFlameBuff) {
      buffs = copyTable(buffs, true);
      buffs.push(purpleFlameBuff);
    }
  }
  return buffs;
}

/** Mageblood Legacies */
export const legacies: Record<string, { effects: { stat: string; type: ModType; value: number }[] }> = {
  LegacyOfAmethyst: {
    effects: [
      { stat: 'ChaosResist', type: 'BASE', value: 45 },
    ],
  },
  LegacyOfBasalt: {
    effects: [
      { stat: 'Armour', type: 'INC', value: 150 },
    ],
  },
  LegacyOfBismuth: {
    effects: [
      { stat: 'ElementalResist', type: 'BASE', value: 45 },
    ],
  },
  LegacyOfDiamond: {
    effects: [
      { stat: 'CritChance', type: 'INC', value: 75 },
    ],
  },
  LegacyOfGold: {
    effects: [
      { stat: 'LootRarity', type: 'INC', value: 45 },
    ],
  },
  LegacyOfGranite: {
    effects: [
      { stat: 'Armour', type: 'BASE', value: 2000 },
    ],
  },
  LegacyOfJade: {
    effects: [
      { stat: 'Evasion', type: 'BASE', value: 2000 },
    ],
  },
  LegacyOfQuicksilver: {
    effects: [
      { stat: 'MovementSpeed', type: 'INC', value: 30 },
    ],
  },
  LegacyOfRuby: {
    effects: [
      { stat: 'FireResist', type: 'BASE', value: 60 },
      { stat: 'FireResistMax', type: 'BASE', value: 5 },
    ],
  },
  LegacyOfSapphire: {
    effects: [
      { stat: 'ColdResist', type: 'BASE', value: 60 },
      { stat: 'ColdResistMax', type: 'BASE', value: 5 },
    ],
  },
  LegacyOfSilver: {
    effects: [
      { stat: 'Speed', type: 'INC', value: 30 },
      { stat: 'WarcrySpeed', type: 'INC', value: 30 },
      { stat: 'TotemPlacementSpeed', type: 'INC', value: 30 },
    ],
  },
  LegacyOfStibnite: {
    effects: [
      { stat: 'Evasion', type: 'INC', value: 150 },
    ],
  },
  LegacyOfSulphur: {
    effects: [
      { stat: 'Damage', type: 'INC', value: 60 },
    ],
  },
  LegacyOfTopaz: {
    effects: [
      { stat: 'LightningResist', type: 'BASE', value: 60 },
      { stat: 'LightningResistMax', type: 'BASE', value: 5 },
    ],
  },
};

// Decay is a non-damaging debuff inflicted by some Chaos skills. Other skills remove it from the target
// to deal extra damage for as long as there is Decay left to remove.
export const decayDataKeys: Record<string, boolean> = { decayPerSecond: true, decayRemovedPerSecond: true };

export function statSetHasDecayStat(statSet: any): boolean {
  function isDecayStat(stat: string): boolean {
    for (const modOrGroup of listOf(statSet.statMap[stat])) {
      for (const mod of modOrGroup.name ? [modOrGroup] : listOf(modOrGroup)) {
        if (mod.name === 'SkillData' && decayDataKeys[mod.value.key]) {
          return true;
        }
      }
    }
    return false;
  }
  for (const stat of statSet.stats ?? []) {
    if (isDecayStat(stat)) {
      return true;
    }
  }
  for (const stat of statSet.constantStats ?? []) {
    if (isDecayStat(stat[0])) {
      return true;
    }
  }
  return false;
}

/** Returns the skill data of the stat set that inflicts or removes Decay, even if another stat set is selected. */
export function getDecaySkillData(env: Env, activeSkill: ActiveSkill): Record<string, any> | undefined {
  const skillData = activeSkill.skillData;
  if (truthy(skillData.decayPerSecond) || truthy(skillData.decayRemovedPerSecond)) {
    return skillData;
  }
  const activeEffect = activeSkill.activeEffect;
  const grantedEffect = activeEffect.grantedEffect;
  if (!grantedEffect || grantedEffect.support || !grantedEffect.statSets) {
    return undefined;
  }
  let cache = activeSkill.decaySkillDataCache;
  if (cache && cache.level === activeEffect.level && cache.quality === activeEffect.quality) {
    return cache.skillData;
  }
  cache = { level: activeEffect.level, quality: activeEffect.quality };
  for (const statSet of grantedEffect.statSets) {
    if (statSetHasDecayStat(statSet)) {
      const modList = new ModList();
      mergeSkillInstanceMods(env, modList, activeEffect, statSet);
      cache.skillData = {};
      for (const value of modList.List(activeSkill.skillCfg, 'SkillData')) {
        cache.skillData[value.key] = value.value;
      }
      break;
    }
  }
  activeSkill.decaySkillDataCache = cache;
  return cache.skillData;
}

/**
 * Totals the Decay inflicted and removed per second by the player's skills, and how much of the time the enemy has Decay left.
 * Decay from multiple uses of the same skill does not stack.
 */
export function doDecay(env: Env) {
  const modDB = env.modDB;
  const output = env.player.output;
  const breakdown = env.player.breakdown;
  const inflictedBySkill: Record<string, number> = {}, removedBySkill: Record<string, number> = {}, skillOrder: { id: string; name: string }[] = [];
  for (const activeSkill of env.player.activeSkillList!) {
    const skillData = getDecaySkillData(env, activeSkill);
    if (skillData) {
      const id: string = activeSkill.activeEffect.grantedEffect.id;
      const inflicted = (skillData.decayPerSecond ?? 0) * calcLib.mod(activeSkill.skillModList, activeSkill.skillCfg, 'DecayInflicted');
      const removed = skillData.decayRemovedPerSecond ?? 0;
      activeSkill.decayInflicted = inflicted;
      activeSkill.decayRemoved = removed;
      if (inflictedBySkill[id] === undefined) {
        skillOrder.push({ id, name: activeSkill.activeEffect.grantedEffect.name });
      }
      inflictedBySkill[id] = Math.max(inflictedBySkill[id] ?? 0, inflicted);
      removedBySkill[id] = Math.max(removedBySkill[id] ?? 0, removed);
    }
  }
  const extraInflicted = modDB.Sum('BASE', undefined, 'DecayInflictedPerSecond');
  let totalInflicted = extraInflicted, totalRemoved = 0;
  for (const skill of skillOrder) {
    totalInflicted = totalInflicted + inflictedBySkill[skill.id];
    totalRemoved = totalRemoved + removedBySkill[skill.id];
  }
  if (totalInflicted === 0 && totalRemoved === 0 && !modDB.Flag(undefined, 'EnemyAlwaysDecayed')) {
    return;
  }
  output.DecayInflictedTotal = totalInflicted;
  output.DecayRemovedTotal = totalRemoved;
  let uptime: number;
  if (modDB.Flag(undefined, 'EnemyAlwaysDecayed')) {
    uptime = 1;
  } else if (totalRemoved > 0) {
    uptime = Math.min(totalInflicted / totalRemoved, 1);
  } else {
    uptime = totalInflicted > 0 ? 1 : 0;
  }
  output.DecayUptimeRatio = uptime * 100;
  if (uptime > 0) {
    env.enemyDB.conditions['Decayed'] = true;
  }
  modDB.NewMod('DecayInteraction', 'FLAG', true, 'Decay');
  if (breakdown) {
    breakdown.DecayInflictedTotal = [];
    for (const skill of skillOrder) {
      if (inflictedBySkill[skill.id] > 0) {
        breakdown.DecayInflictedTotal.push(`${fixed(inflictedBySkill[skill.id], 1)} ^8(${skill.name})`);
      }
    }
    if (extraInflicted > 0) {
      breakdown.DecayInflictedTotal.push(`${fixed(extraInflicted, 1)} ^8(from other sources)`);
    }
    breakdown.DecayInflictedTotal.push(`= ${fixed(totalInflicted, 1)} ^8per second`);
    breakdown.DecayRemovedTotal = [];
    for (const skill of skillOrder) {
      if (removedBySkill[skill.id] > 0) {
        breakdown.DecayRemovedTotal.push(`${fixed(removedBySkill[skill.id], 1)} ^8(${skill.name})`);
      }
    }
    breakdown.DecayRemovedTotal.push(`= ${fixed(totalRemoved, 1)} ^8per second`);
    if (modDB.Flag(undefined, 'EnemyAlwaysDecayed')) {
      breakdown.DecayUptimeRatio = ['100% ^8(enemy is always Decayed)'];
    } else if (totalRemoved > 0) {
      breakdown.DecayUptimeRatio = [
        `${fixed(totalInflicted, 1)} ^8(Decay inflicted per second)`,
        `/ ${fixed(totalRemoved, 1)} ^8(Decay removed per second)`,
        `= ${Math.trunc(output.DecayUptimeRatio)}% ^8(capped at 100%)`,
      ];
    }
  }
}

/** Merge keystone modifiers */
export function mergeKeystones(env: Env) {
  for (const modObj of env.modDB.Tabulate('LIST', undefined, 'Keystone')) {
    if (!env.keystonesAdded[modObj.value] && env.spec.tree.keystoneMap[modObj.value]) {
      env.keystonesAdded[modObj.value] = true;
      const fromTree = modObj.mod.source !== undefined && !modObj.mod.source.toLowerCase().includes('tree');
      for (const mod of listOf(env.spec.tree.keystoneMap[modObj.value].modList) as Mod[]) {
        env.modDB.AddMod(fromTree ? setSource(mod, modObj.mod.source!) : mod);
      }
    }
  }
}

/**
 * Add certain weapon base stats to output for use as "Stat" in mods like Tactician's "Watch How I Do It" Ascendancy notable and Amazon's "Penetrate".
 * Note: This might run into issues with Energy Blade, Shapeshifting or similar mechanics that could "replace" the weapon items, but it's hard to test because PoE2 doesn't have those mechanics yet
 */
export function addWeaponBaseStats(actor: Actor) {
  const output = actor.output, itemList = actor.itemList!;
  const dmgTypeList = ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos']; // Note: we're using local dmgTypeList vars a lot, might be better to eventually just use a global since it presumably won't change
  for (const i of [1, 2]) {
    // Section for martial weapons only for now
    if (itemList[`Weapon ${i}`] && itemList[`Weapon ${i}`].base && itemList[`Weapon ${i}`].base.weapon) {
      // Add base min and max damage
      for (const damageType of dmgTypeList) {
        if (itemList[`Weapon ${i}`] && truthy(actor[`weaponData${i}`][`${damageType}Min`])) {
          output[`${damageType}MinOnWeapon ${i}`] = actor[`weaponData${i}`][`${damageType}Min`];
        }
        if (truthy(actor[`weaponData${i}`][`${damageType}Max`])) {
          output[`${damageType}MaxOnWeapon ${i}`] = actor[`weaponData${i}`][`${damageType}Max`];
        }
      }
      // Add total local accuracy
      output[`AccuracyOnWeapon ${i}`] = itemList[`Weapon ${i}`].baseModList.Sum('BASE', undefined, 'Accuracy');
    }
  }
}

export function hasActiveSkillExposureSource(activeSkill: ActiveSkill, modName: string): boolean {
  return !!((activeSkill.skillModList && activeSkill.skillCfg
    && (activeSkill.skillModList.HasMod('BASE', activeSkill.skillCfg, modName) || activeSkill.skillModList.HasMod('FLAG', activeSkill.skillCfg, 'InflictExposure')))
    || (activeSkill.baseSkillModList
    && (activeSkill.baseSkillModList.HasMod('BASE', undefined, modName) || activeSkill.baseSkillModList.HasMod('FLAG', undefined, 'InflictExposure'))));
}
export function hasExposureSource(modDB: ModStore, env: Env, element: string): boolean {
  const modName = `${element}ExposureChance`;
  if (modDB.Sum('BASE', undefined, modName) > 0 || modDB.HasMod('FLAG', undefined, 'InflictExposure')) {
    return true;
  }
  for (const activeSkill of env.player.activeSkillList!) {
    if (hasActiveSkillExposureSource(activeSkill, modName)) {
      return true;
    }
  }
  return false;
}

/** Generic radius/area calculator for a given key prefix (e.g. "Presence", "Surrounded") */
export function calcBuffRadius(actor: Actor, key: string) {
  const radiusKey = `${key}Radius`, areaKey = `${key}Area`, modKey = `${key}Mod`;
  // Calculate modifications to radius first
  const baseRadius = actor.modDB.Sum('BASE', undefined, radiusKey);
  const incRadius = actor.modDB.Sum('INC', undefined, radiusKey);
  const moreRadius = actor.modDB.More(undefined, radiusKey);
  const scaledRadius: number = actor.modDB.Override(undefined, radiusKey) ?? (baseRadius * (1 + incRadius / 100) * moreRadius);
  // Calculate modifications to area second
  const baseArea = Math.PI * (scaledRadius * scaledRadius);
  const incArea = actor.modDB.Sum('INC', undefined, areaKey);
  const moreArea = actor.modDB.More(undefined, areaKey);
  const scaledArea: number = actor.modDB.Override(undefined, areaKey) ?? (baseArea * (1 + incArea / 100) * moreArea);
  // Convert back to final radius
  const finalRadius = Math.floor(Math.sqrt(scaledArea / Math.PI));
  actor.output[radiusKey] = finalRadius;
  actor.output[`${radiusKey}Metres`] = finalRadius / 10;
  if (scaledRadius / baseRadius !== 1) {
    actor.output[modKey] = scaledRadius / baseRadius;
  }
  if (actor.breakdown) {
    actor.breakdown[radiusKey] = actor.breakdown.area(scaledRadius, (1 + incArea / 100) * moreArea, finalRadius);
    if (baseRadius !== scaledRadius) {
      actor.breakdown[modKey] = [];
      actor.breakdown[modKey].push(`${fixed(baseRadius / 10, 1)}m ^8(base radius)`);
      actor.breakdown[modKey].push(` x ${fixed(1 + incRadius / 100, 2)}  ^8(inc)`);
      actor.breakdown[modKey].push(` x ${fixed(moreRadius, 2)}  ^8(more)`);
      actor.breakdown[modKey].push(` = ${fixed(scaledRadius / 10, 1)}m`);
    }
  }
}

export function calculateAttributes(modDB: ModStore, output: Output, breakdown: Breakdown, condList: Record<string, any>) {
  for (let pass = 1; pass <= 2; pass++) { // Calculate twice because of circular dependency (X attribute higher than Y attribute)
    for (const stat of ['Str', 'Dex', 'Int']) {
      output[stat] = Math.max(round(calcLib.val(modDB, stat)), 0);
      if (breakdown) {
        breakdown[stat] = breakdown.simple(undefined, undefined, output[stat], stat);
      }
    }

    const stats: number[] = [output.Str, output.Dex, output.Int];
    stats.sort((a, b) => a - b);
    output.LowestAttribute = stats[0];
    condList['TwoHighestAttributesEqual'] = stats[1] === stats[2];

    condList['DexHigherThanInt'] = output.Dex > output.Int;
    condList['StrHigherThanInt'] = output.Str > output.Int;
    condList['IntHigherThanDex'] = output.Int > output.Dex;
    condList['StrHigherThanDex'] = output.Str > output.Dex;
    condList['IntHigherThanStr'] = output.Int > output.Str;
    condList['DexHigherThanStr'] = output.Dex > output.Str;

    condList['StrHighestAttribute'] = output.Str >= output.Dex && output.Str >= output.Int;
    condList['IntHighestAttribute'] = output.Int >= output.Str && output.Int >= output.Dex;
    condList['DexHighestAttribute'] = output.Dex >= output.Str && output.Dex >= output.Int;
    condList['IntSingleHighestAttribute'] = output.Int > output.Str && output.Int > output.Dex;
    condList['DexSingleHighestAttribute'] = output.Dex > output.Str && output.Dex > output.Int;
  }
}

/** Calculate attributes, and set conditions */
export function doActorAttribsConditions(env: Env, actor: Actor) {
  const modDB = actor.modDB;
  const output = actor.output;
  const breakdown = actor.breakdown;
  const condList: Record<string, any> = modDB.conditions;
  const itemList = actor.itemList!;

  // Set conditions
  if (itemList['Weapon 2'] && (itemList['Weapon 2'].type === 'Targe' || itemList['Weapon 2'].type === 'Buckler' || itemList['Weapon 2'].type === 'Crest Shield' || itemList['Weapon 2'].type === 'Tower Shield')) {
    condList['UsingShield'] = true;
  } else if (itemList['Weapon 2'] && itemList['Weapon 2'].type === 'Focus') {
    condList['UsingFocus'] = true;
  } else if (!itemList['Weapon 2']) {
    condList['OffHandIsEmpty'] = true;
  }
  if (actor.weaponData1.type === 'None') {
    condList['Unarmed'] = true;
    if (!itemList['Weapon 2'] && !itemList['Gloves']) {
      condList['Unencumbered'] = true;
    }
  } else {
    const info = env.data.weaponTypeInfo[actor.weaponData1.type];
    condList[`Using${info.flag}`] = true;
    if (actor.weaponData1.countsAsAll1H) {
      actor.weaponData1['AddedUsingAxe'] = !condList['UsingAxe'];
      condList['UsingAxe'] = true;
      actor.weaponData1['AddedUsingSword'] = actor.weaponData1.name.includes('Varunastra') || !condList['UsingSword']; // Varunastra is a sword
      condList['UsingSword'] = true;
      actor.weaponData1['AddedUsingDagger'] = !condList['UsingDagger'];
      condList['UsingDagger'] = true;
      actor.weaponData1['AddedUsingMace'] = !condList['UsingMace'];
      condList['UsingMace'] = true;
      actor.weaponData1['AddedUsingClaw'] = !condList['UsingClaw'];
      condList['UsingClaw'] = true;
      actor.weaponData1['AddedUsingSpear'] = !condList['UsingSpear'];
      condList['UsingSpear'] = true;
      // GGG stated that a single Varunastra satisfied requirement for wielding two different weapons
      condList['WieldingDifferentWeaponTypes'] = true;
    }
    if (info.melee) {
      condList['UsingMeleeWeapon'] = true;
    }
    if (info.oneHand) {
      condList['UsingOneHandedWeapon'] = true;
    } else {
      condList['UsingTwoHandedWeapon'] = true;
    }
    const weapon1Base = itemList['Weapon 1'] && itemList['Weapon 1'].base;
    const weapon2Base = itemList['Weapon 2'] && itemList['Weapon 2'].base;
    if ((weapon1Base && weapon1Base.weapon) || (weapon2Base && weapon2Base.weapon)) { // technically checking weapon2 is unnecessary as there is currently no way to only attack with off-hand, but maybe it will come
      condList['UsingMartialWeapon'] = true;
    }
    addWeaponBaseStats(actor);
  }
  const armourSlots = ['Helmet', 'Body Armour', 'Gloves', 'Boots'];
  for (const slotName of armourSlots) {
    if (itemList[slotName]) {
      condList[`Using${slotName}`] = true;
    }
  }
  if (actor.weaponData2.type) {
    if (actor.weaponData2.type !== 'None') {
      const info = env.data.weaponTypeInfo[actor.weaponData2.type];
      condList[`Using${info.flag}`] = true;
      if (actor.weaponData2.countsAsAll1H) {
        actor.weaponData2['AddedUsingAxe'] = !condList['UsingAxe'];
        condList['UsingAxe'] = true;
        actor.weaponData2['AddedUsingSword'] = actor.weaponData2.name.includes('Varunastra') || !condList['UsingSword']; // Varunastra is a sword
        condList['UsingSword'] = true;
        actor.weaponData2['AddedUsingDagger'] = !condList['UsingDagger'];
        condList['UsingDagger'] = true;
        actor.weaponData2['AddedUsingMace'] = !condList['UsingMace'];
        condList['UsingMace'] = true;
        actor.weaponData2['AddedUsingClaw'] = !condList['UsingClaw'];
        condList['UsingClaw'] = true;
        actor.weaponData2['AddedUsingSpear'] = !condList['UsingSpear'];
        condList['UsingSpear'] = true;
        // GGG stated that a single Varunastra satisfied requirement for wielding two different weapons
        condList['WieldingDifferentWeaponTypes'] = true;
      }
      if (info.melee) {
        condList['UsingMeleeWeapon'] = true;
      }
      if (info.oneHand) {
        condList['UsingOneHandedWeapon'] = true;
      } else {
        condList['UsingTwoHandedWeapon'] = true;
      }
    }
  }
  if (actor.weaponData1.type && actor.weaponData2.type) {
    condList['DualWielding'] = true;
    if ((actor.weaponData1.type === 'Claw' || actor.weaponData1.countsAsAll1H) && (actor.weaponData2.type === 'Claw' || actor.weaponData2.countsAsAll1H)) {
      condList['DualWieldingClaws'] = true;
    }
    if ((actor.weaponData1.type === 'Dagger' || actor.weaponData1.countsAsAll1H) && (actor.weaponData2.type === 'Dagger' || actor.weaponData2.countsAsAll1H)) {
      condList['DualWieldingDaggers'] = true;
    }
    if ((env.data.weaponTypeInfo[actor.weaponData1.type].label ?? actor.weaponData1.type) !== (env.data.weaponTypeInfo[actor.weaponData2.type].label ?? actor.weaponData2.type)) {
      const info1 = env.data.weaponTypeInfo[actor.weaponData1.type];
      const info2 = env.data.weaponTypeInfo[actor.weaponData2.type];
      if (info1.oneHand && info2.oneHand) {
        condList['WieldingDifferentWeaponTypes'] = true;
      }
    }
  }
  if (env.mode_combat) {
    const mainSkill = actor.mainSkill!;
    let skillFlags: Record<string, any>;
    if (env.mode === 'CALCS') {
      skillFlags = mainSkill.activeEffect.statSetCalcs.skillFlags;
    } else {
      skillFlags = mainSkill.activeEffect.statSet.skillFlags;
    }
    if (!mainSkill.skillData.triggered && !skillFlags.trap && !skillFlags.mine && !skillFlags.totem) {
      if (skillFlags.attack) {
        condList['AttackedRecently'] = true;
      } else if (skillFlags.spell) {
        condList['CastSpellRecently'] = true;
      }
      if (mainSkill.skillTypes[SkillType.Movement]) {
        condList['UsedMovementSkillRecently'] = true;
      }
      if (skillFlags.minion && skillFlags.duration) {
        condList['UsedMinionSkillRecently'] = true;
      }
      if (mainSkill.skillTypes[SkillType.Vaal]) {
        condList['UsedVaalSkillRecently'] = true;
      }
      if (mainSkill.skillTypes[SkillType.CanGainGlory]) {
        condList['UsedGlorySkillInPast20Sec'] = true;
      }
      if (mainSkill.skillTypes[SkillType.Channel]) {
        condList['Channelling'] = true;
      }
    }

    if (mainSkill.skillTypes[SkillType.Bear]) {
      condList['Shapeshifted'] = true;
      condList['BearForm'] = true;
      modDB.NewMod('ArmourAppliesToFireDamageTaken', 'BASE', 30, 'Bear Form');
      modDB.NewMod('ArmourAppliesToColdDamageTaken', 'BASE', 30, 'Bear Form');
      modDB.NewMod('ArmourAppliesToLightningDamageTaken', 'BASE', 30, 'Bear Form');
      modDB.NewMod('Armour', 'BASE', 10, 'Bear Form', { type: 'Multiplier', var: 'Level', base: 10 });
    }
    if (mainSkill.skillTypes[SkillType.Wolf]) {
      condList['Shapeshifted'] = true;
      condList['WolfForm'] = true;
      modDB.NewMod('MovementSpeed', 'INC', 30, 'Wolf Form');
    }
    if (mainSkill.skillTypes[SkillType.Wyvern]) {
      condList['Shapeshifted'] = true;
      condList['WyvernForm'] = true;
      modDB.NewMod('EnergyShieldRechargeFaster', 'INC', 50, 'Wyvern Form');
      modDB.NewMod('StunThreshold', 'INC', 50, 'Wyvern Form');
      modDB.NewMod('AilmentThreshold', 'INC', 50, 'Wyvern Form');
    }
    if (skillFlags.hit && !skillFlags.fakeHit && !skillFlags.trap && !skillFlags.mine && !skillFlags.totem) {
      condList['HitRecently'] = true;
      if (skillFlags.spell) {
        condList['HitSpellRecently'] = true;
      }
    }
    if (skillFlags.totem) {
      condList['HaveTotem'] = true;
      condList['SummonedTotemRecently'] = true;
      if (skillFlags.hit) {
        condList['TotemsHitRecently'] = true;
        if (skillFlags.spell) {
          condList['TotemsSpellHitRecently'] = true;
        }
      }
    }
    if (skillFlags.mine) {
      condList['DetonatedMinesRecently'] = true;
    }
    if (skillFlags.trap) {
      condList['TriggeredTrapsRecently'] = true;
    }
    if (modDB.Sum('BASE', undefined, 'EnemyScorchChance') > 0 || (modDB.Flag(undefined, 'CritAlwaysAltAilments') && !modDB.Flag(env.player.mainSkill!.skillCfg, 'NeverCrit')) || modDB.Flag(undefined, 'IgniteCanScorch')) {
      condList['CanInflictScorch'] = true;
    }
    if (modDB.Sum('BASE', undefined, 'EnemyBrittleChance') > 0 || (modDB.Flag(undefined, 'CritAlwaysAltAilments') && !modDB.Flag(env.player.mainSkill!.skillCfg, 'NeverCrit'))) {
      condList['CanInflictBrittle'] = true;
    }
    if (modDB.Sum('BASE', undefined, 'EnemySapChance') > 0 || (modDB.Flag(undefined, 'CritAlwaysAltAilments') && !modDB.Flag(env.player.mainSkill!.skillCfg, 'NeverCrit'))) {
      condList['CanInflictSap'] = true;
    }
    // Shrine Buffs: Must be done before life pool calculated for massive shrine
    const shrineEffectMod = 1 + modDB.Sum('INC', undefined, 'BuffEffectOnSelf', 'ShrineBuffEffect') / 100;
    if (modDB.Flag(undefined, 'LesserMassiveShrine')) {
      modDB.NewMod('Life', 'INC', Math.floor(20 * shrineEffectMod), 'Lesser Massive Shrine');
      modDB.NewMod('AreaOfEffect', 'INC', Math.floor(20 * shrineEffectMod), 'Lesser Massive Shrine');
    }
    if (modDB.Flag(undefined, 'LesserBrutalShrine')) {
      modDB.NewMod('Damage', 'INC', Math.floor(20 * shrineEffectMod), 'Lesser Brutal Shrine');
      modDB.NewMod('EnemyStunDuration', 'INC', Math.floor(20 * shrineEffectMod), 'Lesser Brutal Shrine');
      modDB.NewMod('EnemyKnockbackChance', 'INC', 100, 'Lesser Brutal Shrine');
    }
    if (modDB.Flag(undefined, 'DiamondShrine')) {
      modDB.NewMod('CritChance', 'OVERRIDE', 100, 'Diamond Shrine');
    }
    if (modDB.Flag(undefined, 'MassiveShrine')) {
      modDB.NewMod('Life', 'INC', Math.floor(40 * shrineEffectMod), 'Massive Shrine');
      modDB.NewMod('AreaOfEffect', 'INC', Math.floor(40 * shrineEffectMod), 'Massive Shrine');
    }
    if (modDB.Flag(undefined, 'Gigantic')) {
      modDB.NewMod('Life', 'MORE', 20, 'Gigantic');
      modDB.NewMod('Damage', 'MORE', 20, 'Gigantic');
    }
  }
  if (env.mode_effective) {
    if (hasExposureSource(modDB, env, 'Fire')) {
      condList['CanApplyFireExposure'] = true;
      modDB.NewMod('Condition:CanApplyFireExposure', 'FLAG', true, 'Exposure');
    }
    if (hasExposureSource(modDB, env, 'Cold')) {
      condList['CanApplyColdExposure'] = true;
      modDB.NewMod('Condition:CanApplyColdExposure', 'FLAG', true, 'Exposure');
    }
    if (hasExposureSource(modDB, env, 'Lightning')) {
      condList['CanApplyLightningExposure'] = true;
      modDB.NewMod('Condition:CanApplyLightningExposure', 'FLAG', true, 'Exposure');
    }
  }

  // Calculate total attributes
  calculateAttributes(modDB, output, breakdown, condList);
  output.TotalAttr = output.Str + output.Dex + output.Int;

  // Special case for Devotion / Tribute
  output.Devotion = modDB.Sum('BASE', undefined, 'Devotion');
  output.Tribute = modDB.Sum('BASE', undefined, 'Tribute');

  // Add attribute bonuses
  if (!modDB.Flag(undefined, 'NoAttributeBonuses')) {
    let inherentAttributeMultiplier = 1;
    if (modDB.Flag(undefined, 'DoubledInherentAttributeBonuses')) {
      inherentAttributeMultiplier = 2;
    }
    if (!modDB.Flag(undefined, 'NoStrengthAttributeBonuses')) {
      if (!modDB.Flag(undefined, 'NoStrBonusToLife')) {
        if (modDB.Flag(undefined, 'HalvesLifeFromStrength')) {
          modDB.NewMod('Life', 'BASE', output.Str * 1 * inherentAttributeMultiplier, 'Strength');
        } else {
          modDB.NewMod('Life', 'BASE', output.Str * 2 * inherentAttributeMultiplier, 'Strength');
        }
      }
    }
    if (!modDB.Flag(undefined, 'NoDexterityAttributeBonuses')) {
      if (!modDB.Flag(undefined, 'NoDexBonusToAccuracy')) {
        modDB.NewMod('Accuracy', 'BASE', output.Dex * (modDB.Override(undefined, 'DexAccBonusOverride') ?? data.misc.AccuracyPerDexBase) * inherentAttributeMultiplier, 'Dexterity');
      }
    }
    if (!modDB.Flag(undefined, 'NoIntelligenceAttributeBonuses')) {
      if (!modDB.Flag(undefined, 'NoIntBonusToMana')) {
        modDB.NewMod('Mana', 'BASE', output.Int * 2 * inherentAttributeMultiplier, 'Intelligence');
      }
    }
  }
  // Calculate Presence / Surrounded value and set condition
  calcBuffRadius(actor, 'Presence');
  calcBuffRadius(actor, 'Surrounded');
  const enemyDistance = Math.max(modDB.Sum('BASE', undefined, 'Multiplier:enemyDistance'), 0);
  const surroundedMinimum = Math.max(modDB.Sum('BASE', undefined, 'SurroundedMinimum'), 1);
  condList['EnemyInPresence'] = output.PresenceRadius >= enemyDistance;
  condList['Surrounded'] = surroundedMinimum === 1 && output.SurroundedRadius >= enemyDistance;
}

/** Helper function to determine curse priority when processing curses beyond the curse limit */
export function determineCursePriority(curseNameIn: string | undefined, activeSkill?: ActiveSkill): number {
  const curseName = curseNameIn ?? '';
  let source: string = '';
  let slot: string = '';
  let socket = 1;
  if (activeSkill && activeSkill.socketGroup) {
    source = activeSkill.socketGroup.source ?? '';
    slot = activeSkill.socketGroup.slot ?? '';
    for (const [k, v] of (activeSkill.socketGroup.gemList as any[]).entries()) {
      if (v.gemData && v.gemData.name === curseName) {
        // We need to enforce a limit of 8 here to avoid collision with data.cursePriority["CurseFromEquipment"]
        socket = Math.min(k + 1, 8);
        break;
      }
    }
  }
  const basePriority = data.cursePriority[curseName] ?? 0;
  const socketPriority = socket * data.cursePriority['SocketPriorityBase'];
  let slotPriority = data.cursePriority[baseWeaponSlotName(slot)] ?? 0;
  let sourcePriority = 0;
  if (activeSkill && activeSkill.skillTypes && activeSkill.skillTypes[SkillType.Aura]) {
    sourcePriority = data.cursePriority['CurseFromAura'];
  } else if (source !== '') {
    sourcePriority = data.cursePriority['CurseFromEquipment'];
  }
  if (source !== '' && (slotPriority === data.cursePriority['Ring 2'] || slotPriority === data.cursePriority['Ring 3'])) {
    // Implicit and explicit curses from rings have equal priority; only curses from socketed skill gems care about which ring slot they're equipped in
    slotPriority = data.cursePriority['Ring 1'];
  }
  return basePriority + socketPriority + slotPriority + sourcePriority;
}

/** actor.appliedEnemyModifiers is a Set here: Lua keys that table by the modifier itself. */
export function applyEnemyModifiers(actor: Actor, clearCache?: boolean) {
  if (clearCache || !actor.appliedEnemyModifiers) {
    actor.appliedEnemyModifiers = new Set<Mod>();
  }
  const cache: Set<Mod> = actor.appliedEnemyModifiers;
  const enemyDB = actor.enemy!.modDB;
  for (const value of actor.modDB.Tabulate(undefined, undefined, 'EnemyModifier')) {
    const mod: Mod | undefined = value.value && value.value.mod;
    if (mod && !cache.has(mod)) {
      const source = mod.source ?? value.mod.source;
      enemyDB.AddMod(setSource(mod, source as string));
      cache.add(mod);
    }
  }
}

/** Process enemy modifiers and other buffs */
export function doActorMisc(env: Env, actor: Actor) {
  const modDB = actor.modDB;
  const enemyDB = actor.enemy!.modDB;
  const output = actor.output;
  const condList: Record<string, any> = modDB.conditions;
  // Lua reads `skillCfg` here, a global nobody sets, so it is always nil.
  const skillCfg = undefined;

  // Add misc buffs/debuffs
  if (env.mode_combat) {
    if (env.player.mainSkill!.baseSkillModList.Flag(undefined, 'Cruelty')) {
      modDB.multipliers['Cruelty'] = modDB.Override(undefined, 'Cruelty') ?? 40;
    }
    // Minimum Rage
    if (modDB.Sum('BASE', undefined, 'MinimumRage') > (modDB.multipliers['Rage'] ?? 0)) {
      modDB.multipliers['Rage'] = modDB.Sum('BASE', undefined, 'MinimumRage');
    }
    const alliedFortify: number = (modDB.Flag(undefined, 'YourFortifyEqualToParent') ? actor.parent!.output.FortificationStacks : undefined)
      ?? (env.partyMembers && env.partyMembers.modDB.Flag(undefined, 'PartyMemberFortifyEqualToYours') ? env.partyMembers.output.FortificationStacks : undefined) ?? 0;
    // Minimum Fortification from King Maker or Perfect Naval Officer spectres or Ally override
    if (modDB.Sum('BASE', undefined, 'MinimumFortification') > 0 || alliedFortify > 0) {
      condList['Fortified'] = true;
    }
    // Fortify
    if (modDB.Flag(undefined, 'Fortified') || modDB.Sum('BASE', undefined, 'Multiplier:Fortification') > 0) {
      const maxStacks: number = modDB.Override(undefined, 'MaximumFortification') ?? modDB.Sum('BASE', skillCfg, 'MaximumFortification');
      const minStacks = Math.min(modDB.Sum('BASE', undefined, 'MinimumFortification'), maxStacks);
      const stacks: number = modDB.Override(undefined, 'FortificationStacks') ?? (alliedFortify > 0 ? alliedFortify : minStacks > 0 ? minStacks : maxStacks);
      output.FortificationStacks = stacks;
      if (!modDB.Flag(undefined, 'Condition:NoFortificationMitigation')) {
        const effectScale = 1 + modDB.Sum('INC', undefined, 'BuffEffectOnSelf') / 100;
        const effect = Math.floor(effectScale * stacks);
        modDB.NewMod('DamageTakenWhenHit', 'MORE', -effect, 'Fortification');
      }
      if (stacks >= maxStacks) {
        modDB.NewMod('Condition:HaveMaximumFortification', 'FLAG', true, '');
      }
      modDB.multipliers['BuffOnSelf'] = (modDB.multipliers['BuffOnSelf'] ?? 0) + 1;
    }
    if (modDB.Flag(undefined, 'Onslaught')) {
      let effect: number;
      // Loop detects if a Silver flask is used to grant Onslaught. If statement adds flask effect to calculation if one is being used
      let onslaughtFromFlask = false;
      // This value is set to negative and not 0 or else reduced effect would not properly apply
      let flaskEffectInc = -100;
      // env.flasks is keyed by the item itself, so it is a Map or a Set here; both have keys().
      for (const item of env.flasks.keys()) {
        if (item.baseName.includes('Silver Flask')) {
          onslaughtFromFlask = true;

          let curFlaskEffectInc = item.flaskData.effectInc + modDB.Sum('INC', { actor: 'player' }, 'FlaskEffect');
          if (item.rarity === 'MAGIC') {
            curFlaskEffectInc = curFlaskEffectInc + modDB.Sum('INC', { actor: 'player' }, 'MagicUtilityFlaskEffect');
          }

          if (flaskEffectInc < curFlaskEffectInc / 100) {
            flaskEffectInc = curFlaskEffectInc / 100;
          }
        }
      }
      const onslaughtEffectInc = modDB.Sum('INC', undefined, 'OnslaughtEffect', 'BuffEffectOnSelf') / 100;
      if (onslaughtFromFlask) {
        effect = Math.floor(10 * (1 + flaskEffectInc + onslaughtEffectInc));
      } else {
        effect = Math.floor(10 * (1 + onslaughtEffectInc));
      }
      modDB.NewMod('Speed', 'INC', 2 * effect, 'Onslaught', ModFlag.Attack);
      modDB.NewMod('Speed', 'INC', 2 * effect, 'Onslaught', ModFlag.Cast);
      modDB.NewMod('WarcrySpeed', 'INC', 2 * effect, 'Onslaught');
      // TODO: Skill speed effect is vague and says "and similar stats", may apply to more than this
      modDB.NewMod('MovementSpeed', 'INC', effect, 'Onslaught');
    }
    if (modDB.Flag(undefined, 'Fanaticism') && actor.mainSkill && actor.mainSkill.activeEffect.srcInstance.selfCast) {
      const effect = Math.floor(75 * (1 + modDB.Sum('INC', undefined, 'BuffEffectOnSelf') / 100));
      modDB.NewMod('Speed', 'MORE', effect, 'Fanaticism', ModFlag.Cast);
      modDB.NewMod('Cost', 'INC', -effect, 'Fanaticism', ModFlag.Cast);
      modDB.NewMod('AreaOfEffect', 'INC', effect, 'Fanaticism', ModFlag.Cast);
    }
    if (modDB.Flag(undefined, 'UnholyMight')) {
      const effect = 1 + (modDB.Sum('INC', undefined, 'BuffEffectOnSelf') / 100);
      modDB.NewMod('Multiplier:UnholyMightMagnitude', 'BASE', 100, 'Unholy Might'); // Unholy Might Magnitude has to be implemented via Multiplier, because some stat data (Mana) is not yet available here for "perStat" mods
      modDB.NewMod('DamageGainAsChaos', 'BASE', 0.3 * effect, 'Unholy Might', { type: 'Multiplier', var: 'UnholyMightMagnitude' });
    }
    if (modDB.Flag(undefined, 'Mysticism')) {
      const effect = Math.floor(15 * (1 + modDB.Sum('INC', undefined, 'BuffEffectOnSelf', 'MysticismEffect') / 100));
      modDB.NewMod('Damage', 'MORE', effect, 'Mysticism', ModFlag.Spell);
      modDB.NewMod('SpellCostESInsteadOfMana', 'FLAG', true, 'Mysticism');
    }
    if (modDB.Flag(undefined, 'ChaoticMight')) {
      const effect = Math.floor(30 * (1 + modDB.Sum('INC', undefined, 'BuffEffectOnSelf') / 100));
      modDB.NewMod('PhysicalDamageGainAsChaos', 'BASE', effect, 'Chaotic Might');
    }
    if (modDB.Flag(undefined, 'Bloodwell')) {
      const maxCharges = env.itemModDB.multipliers['ManaFlask2MaxCharges'] ?? 0;
      const charges = Math.min(env.modDB.Override(undefined, 'BloodwellChargesConsumed') ?? maxCharges, maxCharges);
      const effectMod = 1 + modDB.Sum('INC', undefined, 'BuffEffectOnSelf') / 100;
      modDB.NewMod('DamageGainAsPhysical', 'BASE', Math.floor(charges * data.gameConstants['BloodwellMagnitudePerChargesMultiplier'] * effectMod), 'Bloodwell');
    }
    if (modDB.Flag(undefined, 'Adrenaline')) {
      const effectMod = 1 + modDB.Sum('INC', undefined, 'BuffEffectOnSelf') / 100;
      modDB.NewMod('Damage', 'INC', Math.floor(100 * effectMod), 'Adrenaline');
      modDB.NewMod('Speed', 'INC', Math.floor(25 * effectMod), 'Adrenaline', ModFlag.Attack);
      modDB.NewMod('Speed', 'INC', Math.floor(25 * effectMod), 'Adrenaline', ModFlag.Cast);
      modDB.NewMod('MovementSpeed', 'INC', Math.floor(25 * effectMod), 'Adrenaline');
      modDB.NewMod('PhysicalDamageReduction', 'BASE', Math.floor(10 * effectMod), 'Adrenaline');
    }
    if (modDB.Flag(undefined, 'Convergence')) {
      const effect = Math.floor(30 * (1 + modDB.Sum('INC', undefined, 'BuffEffectOnSelf') / 100));
      modDB.NewMod('ElementalDamage', 'MORE', effect, 'Convergence');
    }
    if (modDB.Flag(undefined, 'HerEmbrace')) {
      condList['HerEmbrace'] = true;
      modDB.NewMod('AvoidStun', 'BASE', 100, 'Her Embrace');
      modDB.NewMod('PhysicalDamageGainAsFire', 'BASE', 123, 'Her Embrace', ModFlag.Sword);
      modDB.NewMod('AvoidFreeze', 'BASE', 100, 'Her Embrace');
      modDB.NewMod('AvoidChill', 'BASE', 100, 'Her Embrace');
      modDB.NewMod('AvoidIgnite', 'BASE', 100, 'Her Embrace');
      modDB.NewMod('Speed', 'INC', 20, 'Her Embrace', ModFlag.Attack);
      modDB.NewMod('Speed', 'INC', 20, 'Her Embrace', ModFlag.Cast);
      modDB.NewMod('MovementSpeed', 'INC', 20, 'Her Embrace');
    }
    if (modDB.Flag(undefined, 'Condition:PhantasmalMight')) {
      modDB.multipliers['BuffOnSelf'] = (modDB.multipliers['BuffOnSelf'] ?? 0) + (output.ActivePhantasmLimit ?? 1) - 1; // slight hack to not double count the initial buff
    }
    if (modDB.Flag(undefined, 'Elusive')) {
      const maxSkillInc = modDB.Max({ source: 'Skill' }, 'ElusiveEffect') ?? 0;
      let inc = modDB.Sum('INC', undefined, 'ElusiveEffect', 'BuffEffectOnSelf');
      if (actor.mainSkill!.skillModList.Flag(undefined, 'SupportedByNightblade')) {
        inc = inc + modDB.Sum('INC', undefined, 'NightbladeSupportedElusiveEffect');
      }
      inc = inc + maxSkillInc;
      const elusiveEffectMod = (1 + inc / 100) * modDB.More(undefined, 'ElusiveEffect', 'BuffEffectOnSelf') * 100;
      output.ElusiveEffectMod = (elusiveEffectMod + (modDB.Override(undefined, 'ElusiveEffectMinThreshold') ?? 0)) / 2;
      // if we want the max skill to not be noted as its own breakdown table entry, comment out below
      modDB.NewMod('ElusiveEffect', 'INC', maxSkillInc, 'Max Skill Effect');
      // Override elusive effect if set.
      if (truthy(modDB.Override(undefined, 'ElusiveEffect'))) {
        output.ElusiveEffectMod = Math.min(modDB.Override(undefined, 'ElusiveEffect'), elusiveEffectMod);
      }
      const effect = output.ElusiveEffectMod / 100;
      condList['Elusive'] = true;
      modDB.NewMod('AvoidAllDamageFromHitsChance', 'BASE', Math.floor(15 * effect), 'Elusive');
      modDB.NewMod('MovementSpeed', 'INC', Math.floor(30 * effect), 'Elusive');
    }
    if (truthy(modDB.Max(undefined, 'WitherEffectStack'))) {
      modDB.NewMod('Condition:CanWither', 'FLAG', true, 'Config');
      const effect = modDB.Max(undefined, 'WitherEffectStack');
      enemyDB.NewMod('DamageTakenOverTime', 'INC', effect, 'Withered', { type: 'Multiplier', var: 'WitheredStack', limit: 10 });
      const playerEffect = modDB.Max(undefined, 'WitherPlayerEffectStack');
      if (truthy(playerEffect)) {
        const playerStackLimit = enemyDB.Override(undefined, 'WitheredStacksFromYou') ?? 10;
        if (modDB.Flag(undefined, 'WitheredAddsChaosHitDamageTaken')) {
          enemyDB.NewMod('ChaosDamageTaken', 'INC', playerEffect, 'Withered', ModFlag.Hit, { type: 'Multiplier', var: 'WitheredStack', limit: playerStackLimit });
        }
        if (modDB.Flag(undefined, 'WitheredAddsFireHitDamageTaken')) {
          enemyDB.NewMod('FireDamageTaken', 'INC', playerEffect, 'Withered', ModFlag.Hit, { type: 'Multiplier', var: 'WitheredStack', limit: playerStackLimit });
        }
      }
    }
    if (modDB.Flag(undefined, 'Condition:CanInflictIncision')) {
      const effect = 10 * (1 + modDB.Sum('INC', undefined, 'IncisionEffect') / 100);
      enemyDB.NewMod('SelfBleedChance', 'BASE', effect, 'Incision', { type: 'Multiplier', var: 'IncisionStack', limit: 10 });
    }
    if (modDB.Flag(undefined, 'Condition:CanBeWithered')) {
      const effect = 5 * (100 + modDB.Sum('INC', undefined, 'WitherEffectOnSelf')) / 100 * modDB.More(undefined, 'WitherEffectOnSelf');
      modDB.NewMod('DamageTakenOverTime', 'INC', effect, 'Withered', { type: 'Multiplier', var: 'WitheredStack', limit: 10 });
    }
    if (enemyDB.Flag(undefined, 'Condition:ArmourFullyBroken')) {
      const effect = 25 * (1 + modDB.Sum('INC', undefined, 'FullyBrokenArmourEffect') / 100);
      if (modDB.Flag(undefined, 'FullyBrokenArmourIncreasesAllDamageFromHits')) {
        enemyDB.NewMod('DamageTaken', 'INC', effect, 'Fully Broken Armour', ModFlag.Hit);
      } else {
        enemyDB.NewMod('PhysicalDamageTaken', 'INC', effect, 'Fully Broken Armour', ModFlag.Hit);
        if (modDB.Flag(undefined, 'ArmourBreakColdDamageTaken')) {
          enemyDB.NewMod('ColdDamageTaken', 'INC', effect, 'Fully Broken Armour', ModFlag.Hit);
        }
        if (modDB.Flag(undefined, 'ArmourBreakFireDamageTaken')) {
          enemyDB.NewMod('FireDamageTaken', 'INC', effect, 'Fully Broken Armour', ModFlag.Hit);
        }
        if (modDB.Flag(undefined, 'ArmourBreakLightningDamageTaken')) {
          enemyDB.NewMod('LightningDamageTaken', 'INC', effect, 'Fully Broken Armour', ModFlag.Hit);
        }
      }
    }
    if (modDB.Flag(undefined, 'Blind') && !modDB.Flag(undefined, 'CannotBeBlinded')) {
      if (!modDB.Flag(undefined, 'IgnoreBlindHitChance')) {
        let effect = 1 + modDB.Sum('INC', undefined, 'BlindEffect', 'BuffEffectOnSelf') / 100;
        // Override Blind effect if set.
        if (truthy(modDB.Override(undefined, 'BlindEffect'))) {
          effect = Math.min(modDB.Override(undefined, 'BlindEffect') / 100, effect);
        }
        const baseBlind = modDB.Flag(undefined, 'BlindEffectReversed') ? 20 : -20;
        modDB.NewMod('Accuracy', 'MORE', Math.floor(baseBlind * effect), 'Blind');
        modDB.NewMod('Evasion', 'MORE', Math.floor(baseBlind * effect), 'Blind');
      }
    }
    // The enemy's Chill is applied with the other non-damaging ailments
    if (modDB.Flag(undefined, 'Chill') && actor !== env.enemy) {
      const ailmentData = data.nonDamagingAilment;
      const chillValue = modDB.Override(undefined, 'ChillVal') ?? ailmentData.Chill.default;

      const chillSelf = modDB.Flag(undefined, 'Condition:ChilledSelf') ? modDB.Sum('INC', undefined, 'EnemyChillMagnitude') / 100 : 0;
      const totalChillSelfEffect = calcLib.mod(modDB, undefined, 'SelfChillEffect') + chillSelf;

      const effect = Math.min(Math.max(Math.floor(chillValue * totalChillSelfEffect), 0), modDB.Override(undefined, 'ChillMax') ?? ailmentData.Chill.max);

      if (modDB.Flag(undefined, 'SelfChillEffectIsReversed')) {
        modDB.NewMod('ActionSpeed', 'INC', effect, 'Chill');
      } else {
        modDB.NewMod('ActionSpeed', 'INC', -effect * calcLib.mod(modDB, undefined, 'SlowEffectOnSelf'), 'Chill');
      }
    }
    if (modDB.Flag(undefined, 'Freeze')) {
      const effect = Math.max(Math.floor(70 * calcLib.mod(modDB, undefined, 'SelfChillEffect')), 0);
      modDB.NewMod('ActionSpeed', 'INC', -effect, 'Freeze');
    }
    if (modDB.Flag(undefined, 'Unravelling')) {
      modDB.NewMod('ChaosCanFreeze', 'FLAG', true, { type: 'Condition', var: 'ColdUnravel' });
      modDB.NewMod('ChaosCanIgnite', 'FLAG', true, { type: 'Condition', var: 'FireUnravel' });
      modDB.NewMod('ChaosCanShock', 'FLAG', true, { type: 'Condition', var: 'LightningUnravel' });
    }
    if (modDB.Flag(undefined, 'CanLeechLifeOnFullLife') && !modDB.Flag(undefined, 'GhostReaver')) {
      condList['Leeching'] = true;
      condList['LeechingLife'] = true;
    }
    if (modDB.Flag(undefined, 'CanLeechEnergyShieldOnFullEnergyShield')) {
      condList['Leeching'] = true;
      condList['LeechingEnergyShield'] = true;
    }
    if (modDB.Flag(undefined, 'Condition:CanGainRage') || modDB.Sum('BASE', undefined, 'RageRegen') > 0) {
      const maxStacks = modDB.Sum('BASE', skillCfg, 'MaximumRage') * calcLib.mod(modDB, undefined, 'MaximumRage');
      const minStacks = Math.min(modDB.Sum('BASE', undefined, 'MinimumRage'), maxStacks);
      const rageConfig = modDB.Sum('BASE', undefined, 'Multiplier:RageStack');
      const stacks = Math.max(Math.min(rageConfig, maxStacks), minStacks > 0 ? minStacks : 0);
      output.RageEffect = modDB.Override(undefined, 'RageEffect') ?? Math.floor(stacks * calcLib.mod(modDB, undefined, 'RageEffect'));
      modDB.NewMod('Multiplier:RageEffect', 'BASE', output.RageEffect, 'Base');
      output.Rage = stacks;
      output.MaximumRage = maxStacks;
      modDB.NewMod('Multiplier:Rage', 'BASE', output.Rage, 'Base');
      if (modDB.Flag(undefined, 'Condition:RageSpellDamage')) {
        modDB.NewMod('Damage', 'MORE', output.RageEffect, 'Rage', ModFlag.Spell);
      } else {
        modDB.NewMod('Damage', 'MORE', output.RageEffect, 'Rage', ModFlag.Attack);
      }
      if (stacks === maxStacks) {
        modDB.NewMod('Condition:HaveMaximumRage', 'FLAG', true, '');
      }
      output.InherentRageLossDelay = 2 + modDB.Sum('BASE', undefined, 'InherentRageLossDelay');
      output.InherentRageLoss = !modDB.Flag(undefined, 'InherentRageLossIsPrevented') ? 10 * (1 + modDB.Sum('INC', undefined, 'InherentRageLoss') / 100) : 0;
    }
    if ((env.configInput.multiplierManaBurnStacks ?? 0) > 0) {
      let maxManaBurn = modDB.Sum('BASE', undefined, 'MaxManaBurnStacks');
      if (maxManaBurn === 0) {
        maxManaBurn = 9999;
      }
      let manaBurnStacks = Math.min(env.configInput.multiplierManaBurnStacks ?? 0, maxManaBurn);
      modDB.NewMod('Multiplier:ManaBurnStacks', 'BASE', manaBurnStacks, 'Config');
      manaBurnStacks = manaBurnStacks + modDB.Sum('BASE', { actor: 'player' }, 'EffectiveManaBurnStacks');
      if (modDB.Flag(undefined, 'Condition:WeepingWoundsInsteadOfManaBurn')) {
        modDB.NewMod('Multiplier:WeepingWoundsStacks', 'BASE', manaBurnStacks, 'Config');
      } else {
        modDB.NewMod('Multiplier:EffectiveManaBurnStacks', 'BASE', manaBurnStacks, 'Config');
      }
    }
    if (modDB.Sum('BASE', undefined, 'CoveredInAshEffect') > 0) {
      const effect = modDB.Sum('BASE', undefined, 'CoveredInAshEffect');
      enemyDB.NewMod('FireDamageTaken', 'INC', Math.min(effect, 20), 'Covered in Ash');
    }
    if (modDB.Sum('BASE', undefined, 'CoveredInFrostEffect') > 0) {
      const effect = modDB.Sum('BASE', undefined, 'CoveredInFrostEffect');
      enemyDB.NewMod('ColdDamageTaken', 'INC', Math.min(effect, 20), 'Covered in Frost');
    }
    if (modDB.Flag(undefined, 'HasMalediction')) {
      modDB.NewMod('DamageTaken', 'INC', 10, 'Malediction');
      modDB.NewMod('Damage', 'INC', -10, 'Malediction');
    }
    if (modDB.Flag(undefined, 'HasMaddeningPresence')) {
      modDB.NewMod('ActionSpeed', 'INC', -10, 'Maddening Presence');
      modDB.NewMod('Damage', 'INC', -10, 'Maddening Presence');
    }
    if (modDB.Flag(undefined, 'HasShapersPresence')) {
      modDB.NewMod('BuffExpireFaster', 'MORE', -20, 'Shapers Presence');
    }
    if (modDB.Flag(undefined, 'Condition:CanHaveSoulEater')) {
      const max = modDB.Override(undefined, 'SoulEaterMax') ?? modDB.Sum('BASE', undefined, 'SoulEaterMax');
      modDB.NewMod('Multiplier:SoulEater', 'BASE', 1, 'Base', { type: 'Multiplier', var: 'SoulEaterStack', limit: max });
    }
  }

  // Process enemy modifiers
  applyEnemyModifiers(actor);

  // Check enemy "Slowed" conditions
  // NOTE: check is done based on negative speed modifiers as the list of possible slowing effects is very large
  if (actor !== env.player && actor !== env.minion && !modDB.Flag(undefined, 'UnaffectedBySlows')) {
    let slowEffect = modDB.SumNegativeValues('INC', undefined, 'ActionSpeed');
    slowEffect = slowEffect + modDB.SumNegativeValues('INC', undefined, 'MovementSpeed');
    slowEffect = slowEffect + modDB.SumNegativeValues('INC', undefined, 'TemporalChainsActionSpeed');
    if (slowEffect !== 0) {
      modDB.NewMod('Condition:Slowed', 'FLAG', true);
    }
  }
}

/** Process charges */
export function doActorCharges(env: Env, actor: Actor) {
  const modDB = actor.modDB as ModDB;
  const output = actor.output;

  // Calculate current and maximum charges
  output.PowerChargesMin = Math.max(modDB.Sum('BASE', undefined, 'PowerChargesMin'), 0);
  output.PowerChargesMax = modDB.Override(undefined, 'PowerChargesMax') ?? Math.max(modDB.Sum('BASE', undefined, 'PowerChargesMax'), 0);
  output.PowerChargesDuration = Math.floor(modDB.Sum('BASE', undefined, 'ChargeDuration') * calcLib.mod(modDB, undefined, 'PowerChargesDuration', 'ChargeDuration'));
  if (modDB.Flag(undefined, 'MaximumFrenzyChargesIsMaximumPowerCharges')) {
    const source = modDB.mods.get('MaximumFrenzyChargesIsMaximumPowerCharges')![0].source!;
    if (!modDB.HasMod('OVERRIDE', { source: source.match(/[^:]+/)?.[0] }, 'FrenzyChargesMax')) {
      modDB.NewMod('FrenzyChargesMax', 'OVERRIDE', output.PowerChargesMax, source);
    }
  }
  output.FrenzyChargesMin = Math.max(modDB.Sum('BASE', undefined, 'FrenzyChargesMin'), 0);
  output.FrenzyChargesMax = modDB.Override(undefined, 'FrenzyChargesMax') ?? Math.max(modDB.Flag(undefined, 'MaximumFrenzyChargesIsMaximumPowerCharges') ? output.PowerChargesMax : modDB.Sum('BASE', undefined, 'FrenzyChargesMax'), 0);
  output.FrenzyChargesDuration = Math.floor(modDB.Sum('BASE', undefined, 'ChargeDuration') * calcLib.mod(modDB, undefined, 'FrenzyChargesDuration', 'ChargeDuration'));
  if (modDB.Flag(undefined, 'MaximumEnduranceChargesIsMaximumFrenzyCharges')) {
    const source = modDB.mods.get('MaximumEnduranceChargesIsMaximumFrenzyCharges')![0].source!;
    if (!modDB.HasMod('OVERRIDE', { source: source.match(/[^:]+/)?.[0] }, 'EnduranceChargesMax')) {
      modDB.NewMod('EnduranceChargesMax', 'OVERRIDE', output.FrenzyChargesMax, source);
    }
  }
  output.EnduranceChargesMin = Math.max(modDB.Sum('BASE', undefined, 'EnduranceChargesMin'), 0);
  output.EnduranceChargesMax = Math.max(modDB.Override(undefined, 'EnduranceChargesMax')
    ?? (env.partyMembers.modDB.Flag(undefined, 'PartyMemberMaximumEnduranceChargesEqualToYours') ? env.partyMembers.output.EnduranceChargesMax : undefined)
    ?? (modDB.Flag(undefined, 'MaximumEnduranceChargesIsMaximumFrenzyCharges') ? output.FrenzyChargesMax : modDB.Sum('BASE', undefined, 'EnduranceChargesMax')), 0);
  output.EnduranceChargesDuration = Math.floor(modDB.Sum('BASE', undefined, 'ChargeDuration') * calcLib.mod(modDB, undefined, 'EnduranceChargesDuration', 'ChargeDuration'));
  output.SiphoningChargesMax = Math.max(modDB.Sum('BASE', undefined, 'SiphoningChargesMax'), 0);
  output.ChallengerChargesMax = Math.max(modDB.Sum('BASE', undefined, 'ChallengerChargesMax'), 0);
  output.BlitzChargesMax = Math.max(modDB.Sum('BASE', undefined, 'BlitzChargesMax'), 0);
  output.InspirationChargesMax = Math.max(modDB.Sum('BASE', undefined, 'InspirationChargesMax'), 0);
  output.CrabBarriersMax = Math.max(modDB.Sum('BASE', undefined, 'CrabBarriersMax'), 0);
  output.BrutalChargesMin = Math.max(modDB.Flag(undefined, 'MinimumEnduranceChargesEqualsMinimumBrutalCharges') ? (modDB.Flag(undefined, 'MinimumEnduranceChargesIsMaximumEnduranceCharges') ? output.EnduranceChargesMax : output.EnduranceChargesMin) : 0, 0);
  output.BrutalChargesMax = Math.max(modDB.Flag(undefined, 'MaximumEnduranceChargesEqualsMaximumBrutalCharges') ? output.EnduranceChargesMax : 0, 0);
  output.AbsorptionChargesMin = Math.max(modDB.Flag(undefined, 'MinimumPowerChargesEqualsMinimumAbsorptionCharges') ? (modDB.Flag(undefined, 'MinimumPowerChargesIsMaximumPowerCharges') ? output.PowerChargesMax : output.PowerChargesMin) : 0, 0);
  output.AbsorptionChargesMax = Math.max(modDB.Flag(undefined, 'MaximumPowerChargesEqualsMaximumAbsorptionCharges') ? output.PowerChargesMax : 0, 0);
  output.AfflictionChargesMin = Math.max(modDB.Flag(undefined, 'MinimumFrenzyChargesEqualsMinimumAfflictionCharges') ? (modDB.Flag(undefined, 'MinimumFrenzyChargesIsMaximumFrenzyCharges') ? output.FrenzyChargesMax : output.FrenzyChargesMin) : 0, 0);
  output.AfflictionChargesMax = Math.max(modDB.Flag(undefined, 'MaximumFrenzyChargesEqualsMaximumAfflictionCharges') ? output.FrenzyChargesMax : 0, 0);
  output.BloodChargesMax = Math.max(modDB.Sum('BASE', undefined, 'BloodChargesMax'), 0);
  output.SpiritChargesMax = Math.max(modDB.Sum('BASE', undefined, 'SpiritChargesMax'), 0);

  // Initialize Charges
  output.PowerCharges = 0;
  output.FrenzyCharges = 0;
  output.EnduranceCharges = 0;
  output.SiphoningCharges = 0;
  output.ChallengerCharges = 0;
  output.BlitzCharges = 0;
  output.InspirationCharges = 0;
  output.GhostShrouds = 0;
  output.BrutalCharges = 0;
  output.AbsorptionCharges = 0;
  output.AfflictionCharges = 0;
  output.BloodCharges = 0;
  output.SpiritCharges = 0;

  // Conditionally over-write Charge values
  if (modDB.Flag(undefined, 'MinimumFrenzyChargesIsMaximumFrenzyCharges')) {
    output.FrenzyChargesMin = output.FrenzyChargesMax;
  }
  if (modDB.Flag(undefined, 'MinimumEnduranceChargesIsMaximumEnduranceCharges')) {
    output.EnduranceChargesMin = output.EnduranceChargesMax;
  }
  if (modDB.Flag(undefined, 'MinimumPowerChargesIsMaximumPowerCharges')) {
    output.PowerChargesMin = output.PowerChargesMax;
  }
  if (modDB.Flag(undefined, 'Condition:UsePowerCharges')) {
    output.PowerCharges = modDB.Override(undefined, 'PowerCharges') ?? output.PowerChargesMax;
  }
  if (modDB.Flag(undefined, 'PowerChargesConvertToAbsorptionCharges')) {
    // we max with possible Power Charge Override from Config since Absorption Charges won't have their own config entry
    // and are converted from Power Charges
    output.AbsorptionCharges = Math.max(output.PowerCharges, Math.min(output.AbsorptionChargesMax, output.AbsorptionChargesMin));
    output.PowerCharges = 0;
  } else {
    output.PowerCharges = Math.max(output.PowerCharges, Math.min(output.PowerChargesMax, output.PowerChargesMin));
  }
  const removablePowerCharges = Math.max(output.PowerCharges - output.PowerChargesMin, 0);
  const extraConsumablePowerCharges = removablePowerCharges > 0 ? modDB.Sum('BASE', actor.mainSkill!.skillCfg, 'Multiplier:ExtraConsumablePowerCharges') : 0;
  output.RemovablePowerCharges = removablePowerCharges + extraConsumablePowerCharges;
  if (modDB.Flag(undefined, 'Condition:UseFrenzyCharges')) {
    output.FrenzyCharges = modDB.Override(undefined, 'FrenzyCharges') ?? output.FrenzyChargesMax;
  }
  if (modDB.Flag(undefined, 'FrenzyChargesConvertToAfflictionCharges')) {
    // we max with possible Power Charge Override from Config since Absorption Charges won't have their own config entry
    // and are converted from Power Charges
    output.AfflictionCharges = Math.max(output.FrenzyCharges, Math.min(output.AfflictionChargesMax, output.AfflictionChargesMin));
    output.FrenzyCharges = 0;
  } else {
    output.FrenzyCharges = Math.max(output.FrenzyCharges, Math.min(output.FrenzyChargesMax, output.FrenzyChargesMin));
  }
  output.RemovableFrenzyCharges = Math.max(output.FrenzyCharges - output.FrenzyChargesMin, 0);
  if (modDB.Flag(undefined, 'Condition:UseEnduranceCharges')) {
    output.EnduranceCharges = modDB.Override(undefined, 'EnduranceCharges') ?? output.EnduranceChargesMax;
  }
  if (modDB.Flag(undefined, 'EnduranceChargesConvertToBrutalCharges')) {
    // we max with possible Endurance Charge Override from Config since Brutal Charges won't have their own config entry
    // and are converted from Endurance Charges
    output.BrutalCharges = Math.max(output.EnduranceCharges, Math.min(output.BrutalChargesMax, output.BrutalChargesMin));
    output.EnduranceCharges = 0;
  } else {
    output.EnduranceCharges = Math.max(output.EnduranceCharges, Math.min(output.EnduranceChargesMax, output.EnduranceChargesMin));
  }
  output.RemovableEnduranceCharges = Math.max(output.EnduranceCharges - output.EnduranceChargesMin, 0);
  if (modDB.Flag(undefined, 'UseSiphoningCharges')) {
    output.SiphoningCharges = modDB.Override(undefined, 'SiphoningCharges') ?? output.SiphoningChargesMax;
  }
  if (modDB.Flag(undefined, 'UseChallengerCharges')) {
    output.ChallengerCharges = modDB.Override(undefined, 'ChallengerCharges') ?? output.ChallengerChargesMax;
  }
  if (modDB.Flag(undefined, 'UseBlitzCharges')) {
    output.BlitzCharges = modDB.Override(undefined, 'BlitzCharges') ?? output.BlitzChargesMax;
  }
  if (actor === env.player) {
    output.InspirationCharges = modDB.Override(undefined, 'InspirationCharges') ?? output.InspirationChargesMax;
  }
  if (modDB.Flag(undefined, 'UseGhostShrouds')) {
    output.GhostShrouds = modDB.Override(undefined, 'GhostShrouds') ?? 3;
  }
  output.BloodCharges = Math.min(modDB.Override(undefined, 'BloodCharges') ?? output.BloodChargesMax, output.BloodChargesMax);
  output.SpiritCharges = Math.min(modDB.Override(undefined, 'SpiritCharges') ?? 0, output.SpiritChargesMax);

  output.CrabBarriers = Math.min(modDB.Override(undefined, 'CrabBarriers') ?? output.CrabBarriersMax, output.CrabBarriersMax);
  if (modDB.Flag(undefined, 'HaveMaximumPowerCharges')) {
    output.PowerCharges = output.PowerChargesMax;
  }
  if (modDB.Flag(undefined, 'HaveMaximumFrenzyCharges')) {
    output.FrenzyCharges = output.FrenzyChargesMax;
  }
  if (modDB.Flag(undefined, 'HaveMaximumEnduranceCharges')) {
    output.EnduranceCharges = output.EnduranceChargesMax;
  }
  output.TotalCharges = output.PowerCharges + output.FrenzyCharges + output.EnduranceCharges;
  output.RemovableTotalCharges = output.RemovableEnduranceCharges + output.RemovableFrenzyCharges + output.RemovablePowerCharges;
  modDB.multipliers['PowerCharge'] = output.PowerCharges;
  modDB.multipliers['PowerChargeMax'] = output.PowerChargesMax;
  modDB.multipliers['RemovablePowerCharge'] = output.RemovablePowerCharges;
  modDB.multipliers['FrenzyCharge'] = output.FrenzyCharges;
  modDB.multipliers['RemovableFrenzyCharge'] = output.RemovableFrenzyCharges;
  modDB.multipliers['EnduranceCharge'] = output.EnduranceCharges;
  modDB.multipliers['RemovableEnduranceCharge'] = output.RemovableEnduranceCharges;
  modDB.multipliers['TotalCharges'] = output.TotalCharges;
  modDB.multipliers['RemovableTotalCharges'] = output.RemovableTotalCharges;
  modDB.multipliers['SiphoningCharge'] = output.SiphoningCharges;
  modDB.multipliers['ChallengerCharge'] = output.ChallengerCharges;
  modDB.multipliers['BlitzCharge'] = output.BlitzCharges;
  modDB.multipliers['InspirationCharge'] = output.InspirationCharges;
  modDB.multipliers['GhostShroud'] = output.GhostShrouds;
  modDB.multipliers['CrabBarrier'] = output.CrabBarriers;
  modDB.multipliers['BrutalCharge'] = output.BrutalCharges;
  modDB.multipliers['AbsorptionCharge'] = output.AbsorptionCharges;
  modDB.multipliers['AfflictionCharge'] = output.AfflictionCharges;
  modDB.multipliers['BloodCharge'] = output.BloodCharges;
  modDB.multipliers['SpiritCharge'] = output.SpiritCharges;
}

export function actionSpeedMod(actor: Actor): number {
  const modDB = actor.modDB;
  const minimumActionSpeed = modDB.Max(undefined, 'MinimumActionSpeed') ?? 0;
  const maximumActionSpeedReduction = modDB.Max(undefined, 'MaximumActionSpeedReduction');
  let actionSpeedSum: number;
  let tempChainsSum: number;

  // if we are unaffected by slows, only count the positive modifiers to action speed
  if (modDB.Flag(undefined, 'UnaffectedBySlows')) {
    actionSpeedSum = modDB.SumPositiveValues('INC', undefined, 'ActionSpeed');
    tempChainsSum = modDB.SumPositiveValues('INC', undefined, 'TemporalChainsActionSpeed');
  } else {
    actionSpeedSum = modDB.Sum('INC', undefined, 'ActionSpeed');
    tempChainsSum = modDB.Sum('INC', undefined, 'TemporalChainsActionSpeed');
  }

  let actionSpeedMod = 1 + (Math.max(-data.misc.TemporalChainsEffectCap, tempChainsSum) + actionSpeedSum) / 100;
  actionSpeedMod = Math.max(minimumActionSpeed / 100, actionSpeedMod);
  if (maximumActionSpeedReduction !== undefined) {
    actionSpeedMod = Math.min((100 - maximumActionSpeedReduction) / 100, actionSpeedMod);
  }
  return actionSpeedMod;
}

/**
 * Initialises a minion's modifier database with its base stats (life, defences, resists),
 * monster type mods, tamed beast mods and player-granted mods, for the given owning skill
 */
export function initMinionModDB(env: Env, activeSkill: ActiveSkill) {
  let skillFlags: Record<string, any>;
  if (env.mode === 'CALCS') {
    skillFlags = activeSkill.activeEffect.statSetCalcs.skillFlags;
  } else {
    skillFlags = activeSkill.activeEffect.statSet.skillFlags;
  }
  const modDB = env.modDB;
  const minion = activeSkill.minion;
  const minionDB: ModDB = minion.modDB;
  minionDB.multipliers['Level'] = minion.level;
  initModDB(env, minionDB);
  // The per-level tables are keyed by level, as in Lua. mapLevelLifeMult starts at 66.
  let baseLife = minion.lifeTable[minion.level] * minion.minionData.life;
  if (minion.hostile) {
    baseLife = baseLife * (env.data.mapLevelLifeMult[env.enemyLevel] ?? 1);
  }
  minionDB.NewMod('Life', 'BASE', Math.floor(baseLife), 'Base');
  if (truthy(minion.minionData.energyShield)) {
    minionDB.NewMod('LifeConvertToEnergyShield', 'BASE', minion.minionData.energyShield * 100, 'Base');
  }
  // Armour formula is math.floor((10 + 2 * level) * 1.067 ^ level)
  minionDB.NewMod('Armour', 'BASE', round(env.data.monsterArmourTable[minion.level] * (minion.minionData.armour ?? 1)), 'Base');
  // Evasion formula is math.floor((50 + 16 * level + 16 * level * (MonsterType.Evasion / 100)) * (1.0212 ^ level)
  minionDB.NewMod('Evasion', 'BASE', round(env.data.monsterEvasionTable[minion.level] * (minion.minionData.evasion ?? 1)), 'Base');
  if (modDB.Flag(undefined, 'MinionAccuracyEqualsAccuracy')) {
    minionDB.NewMod('Accuracy', 'BASE', calcLib.val(modDB, 'Accuracy') + calcLib.val(modDB, 'Dex') * (modDB.Override(undefined, 'DexAccBonusOverride') ?? data.misc.AccuracyPerDexBase), 'Player');
  } else {
    // Minions no longer need Accuracy as of patch 0.3.0
    minionDB.NewMod('CannotBeEvaded', 'FLAG', 1, 'Minion Attacks always hit');
  }
  minionDB.NewMod('CritMultiplier', 'BASE', env.data.monsterConstants['base_critical_hit_damage_bonus'] + env.data.playerMinionIntrinsicStats['base_critical_hit_damage_bonus'], 'Base');
  if (skillFlags.summonBeast) {
    minionDB.NewMod('FireResist', 'BASE', minion.minionData.companionFireResist, 'Base');
    minionDB.NewMod('ColdResist', 'BASE', minion.minionData.companionColdResist, 'Base');
    minionDB.NewMod('LightningResist', 'BASE', minion.minionData.companionLightningResist, 'Base');
    minionDB.NewMod('ChaosResist', 'BASE', minion.minionData.companionChaosResist, 'Base');
  } else {
    minionDB.NewMod('FireResist', 'BASE', minion.minionData.fireResist, 'Base');
    minionDB.NewMod('ColdResist', 'BASE', minion.minionData.coldResist, 'Base');
    minionDB.NewMod('LightningResist', 'BASE', minion.minionData.lightningResist, 'Base');
    minionDB.NewMod('ChaosResist', 'BASE', minion.minionData.chaosResist, 'Base');
  }
  minionDB.NewMod('ProjectileCount', 'BASE', 1, 'Base');
  minionDB.NewMod('PhysicalHeavyStunBuildup', 'MORE', data.monsterConstants['physical_hit_damage_stun_multiplier_+%_final_from_ot'], 'Physical Damage');
  minionDB.NewMod('EnemyHeavyStunBuildup', 'MORE', data.monsterConstants['melee_hit_damage_stun_multiplier_+%_final_from_ot'], 'Melee Damage', ModFlag.Melee);
  minionDB.NewMod('Damage', 'MORE', minion.hiddenDamageFixup * 100, 'Hidden Level Scaling');
  for (const mod of listOf(minion.minionData.modList)) {
    minionDB.AddMod(mod);
  }
  for (const mod of listOf(activeSkill.extraSkillModList)) {
    minionDB.AddMod(mod);
  }
  if (env.talismanModList) {
    // Adding mods provided by "Necromantic Talisman"
    minionDB.AddList(listOf(env.talismanModList));
  }
  if (env.theIronMass && minion.type === 'RaisedSkeleton') {
    minionDB.AddList(listOf(env.theIronMass));
  }
  if (activeSkill.skillData.minionUseBowAndQuiver) {
    const itemList = env.player.itemList!;
    if (env.player.weaponData1.type === 'Bow') {
      minionDB.AddList(listOf(itemList['Weapon 1'].slotModList[0]));
    }
    if (itemList['Weapon 2'] && itemList['Weapon 2'].type === 'Quiver') {
      const quiverEffectMod = env.player.modDB.Sum('INC', undefined, 'EffectOfBonusesFromQuiver') / 100;
      if (quiverEffectMod > 0) {
        for (const mod of listOf(itemList['Weapon 2'].modList) as Mod[]) {
          const modCopy = copyTable(mod);
          modCopy.source = `Many Sources:${numberToString(quiverEffectMod * 100)}% Quiver Bonus Effect`;
          minionDB.ScaleAddMod(modCopy, quiverEffectMod);
        }
      }
    }
  }
  if (minion.itemSet || minion.uses) {
    for (const [slotKey, slot] of Object.entries(env.build.itemsTab.slots) as [string, any][]) {
      let slotName = slotKey;
      if (minion.uses[slotName]) {
        let item: any;
        if (minion.itemSet) {
          if (truthy(slot.weaponSet)) {
            slotName = weaponSetSlotName(slotName, minion.itemSet.weaponSet);
          }
          item = env.build.itemsTab.items[minion.itemSet[slotName].selItemId];
        } else {
          item = env.player.itemList![slotName];
        }
        if (item) {
          minion.itemList[slotName] = item;
          minionDB.AddList(listOf(item.modList ?? item.slotModList[slot.slotNum - 1]));
        }
      }
    }
  }
  if (modDB.Flag(undefined, 'StrengthAddedToMinions')) {
    minionDB.NewMod('Str', 'BASE', round(calcLib.val(modDB, 'Str')), 'Player');
  }
  if (modDB.Flag(undefined, 'StrengthAddedToCompanions') && activeSkill.skillTypes[SkillType.Companion]) {
    minionDB.NewMod('Str', 'BASE', round(calcLib.val(modDB, 'Str')), 'Sturdy Ally');
  }
  if (modDB.Flag(undefined, 'HalfStrengthAddedToMinions')) {
    minionDB.NewMod('Str', 'BASE', round(calcLib.val(modDB, 'Str') * 0.5), 'Player');
  }
  if (modDB.Flag(undefined, 'DexterityAddedToMinions')) {
    minionDB.NewMod('Dex', 'BASE', round(calcLib.val(modDB, 'Dex')), 'Dead can Dance');
  }
  if (modDB.Flag(undefined, 'DexterityAddedToCompanions') && activeSkill.skillTypes[SkillType.Companion]) {
    minionDB.NewMod('Dex', 'BASE', round(calcLib.val(modDB, 'Dex')), 'Tandem Assault');
  }
}

export function addMinionModifiers(modList: ModStore, skillCfg: Cfg | undefined, minion: Actor) {
  for (const value of modList.List(skillCfg, 'MinionModifier')) {
    if (!value.type || minion.type === value.type) {
      minion.modDB.AddMod(value.mod);
    }
  }
}

export function setSpectreSource(modList: ModList | Mod[], sourceSkill: string | undefined, activeSkill: ActiveSkill, castingMinion: Actor) {
  if (activeSkill.skillFlags.spectre) {
    let source = 'Spectre:';
    if (truthy(sourceSkill)) {
      source = source + sourceSkill + ' - ' + castingMinion.minionData.name;
    } else {
      source = source + castingMinion.minionData.name;
    }
    for (const mod of listOf(modList) as Mod[]) {
      mod.source = source;
    }
  }
}
