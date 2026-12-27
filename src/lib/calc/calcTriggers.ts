// Path of Building's trigger rate calculations: Modules/CalcTriggers.lua, lines 1-1216, at commit cce19dded62c.
import { getActiveSkillDisplayName } from './calcActiveSkill.ts';
import { calcSkillCooldown } from './calcOffence.ts';
import { GlobalCache, buildActiveSkill } from './calcs.ts';
import { calcLib } from './calcTools.ts';
import { cacheSkillUUID } from './common.ts';
import { data } from './data.ts';
import { SkillType } from './generated.ts';
import { round } from './modStore.ts';
import type { ActiveSkill, Actor, Env, Output } from './types.ts';

/** Lua treats everything but nil and false as true, 0 included. */
const isTrue = (v: unknown): boolean => v !== undefined && v !== null && v !== false;
import { s_format } from './format.ts';

/** What cacheData in Common.lua stores for a calculated skill. */
export type CachedSkillData = Record<string, any>;

// Mods a skill that triggers others grants to the skills it triggers, such as from its quality or supports
export function addTriggerSkillMods(skill: ActiveSkill, triggerSkill: ActiveSkill) {
  const source = 'Skill:' + triggerSkill.activeEffect.grantedEffect.id;
  for (const value of triggerSkill.skillModList.List(triggerSkill.skillCfg, 'TriggeredSkillMod')) {
    const mod = value.mod;
    skill.skillModList.NewMod(mod.name, mod.type, mod.value, mod.source ?? source, mod.flags, mod.keywordFlags, ...mod.tags);
  }
}

export function isTriggered(skill: ActiveSkill): boolean {
  return isTrue(skill.skillData.triggeredByUnique) || isTrue(skill.skillData.triggered) || isTrue(skill.skillTypes[SkillType.InbuiltTrigger]) || isTrue(skill.skillTypes[SkillType.Triggered])
    || isTrue(skill.activeEffect.grantedEffect.triggered) || isTrue(skill.activeEffect.srcInstance && skill.activeEffect.srcInstance.triggered);
}

export const dmgTypeList = ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos'];

export function getSkillFlags(env: Env, skill: ActiveSkill): Record<string, any> {
  const statSet = (env.mode === 'CALCS' && skill.activeEffect.statSetCalcs) || skill.activeEffect.statSet;
  return (statSet && statSet.skillFlags) || {};
}

// PoE2 Meta gems
//
// A meta gem accumulates Energy from its own condition and triggers every skill
// socketed alongside it once Energy reaches maximum while discarding excess energy.
// Maximum Energy is the sum of the Energy cost of each socketed skill, which is
// derived from that skill's total cast time.

// Energy cost of a single skill socketed in a meta gem.
// Modifiers to Total cast time count double towards the cost.
export function calcSocketedSkillEnergy(skill: ActiveSkill): number {
  const energyPerSecond = 1000 / skill.skillData.energyPerCastTimeMs;
  const baseCastTime = skill.activeEffect.grantedEffect.castTime ?? 0;
  const addedCastTime = skill.skillModList.Sum('BASE', skill.skillCfg, 'TotalCastTime');
  return baseCastTime * energyPerSecond + addedCastTime * energyPerSecond * 2;
}

// The meta gem driving the skill currently being calculated
export function findMetaGemSkill(env: Env, actor: Actor): ActiveSkill | undefined {
  const srcInstance = actor.mainSkill!.triggeredBy.srcInstance;
  for (const skill of env.player.activeSkillList!) {
    if (skill.skillTypes[SkillType.Meta] && skill.socketGroup === actor.mainSkill!.socketGroup && skill.activeEffect.srcInstance === srcInstance) {
      return skill;
    }
  }
  return undefined;
}

// Total Energy needed for one trigger, and the skills that will be triggered.
// Invocations store up to their own maximum Energy and spend the socketed skills' total on each trigger
export function calcMaxEnergy(env: Env, metaSkill: ActiveSkill, breakdown?: string[]): readonly [number, ActiveSkill[]] {
  const isInvocation = metaSkill.skillTypes[SkillType.Invocation];
  let maxEnergy: number = !isInvocation ? metaSkill.skillData.maxEnergy ?? 0 : 0;
  const triggeredSkills: ActiveSkill[] = [];
  for (const skill of env.player.activeSkillList!) {
    if (skill.socketGroup === metaSkill.socketGroup && isTrue(skill.skillData.energyPerCastTimeMs) && !getSkillFlags(env, skill).disable) {
      triggeredSkills.push(skill);
      if (isTrue(metaSkill.skillData.maxEnergyFromSocketedSkills) || isInvocation) {
        const energy = calcSocketedSkillEnergy(skill);
        maxEnergy = maxEnergy + energy;
        if (breakdown) {
          breakdown.push(s_format('+ %.0f ^8(%s)', energy, skill.activeEffect.grantedEffect.name));
        }
      }
    }
  }
  return [maxEnergy, triggeredSkills] as const;
}

export type DamageKind = 'StoredCritAvg' | 'StoredCombinedAvg';

export function sumDamageTypes(output: Output, kind: DamageKind): number {
  let total = 0;
  for (const damageType of dmgTypeList) {
    total = total + (output[damageType + kind] ?? 0);
  }
  return total;
}

// Hit damage before mitigation, as used for ailments.
export function unmitigatedDamage(output: Output, kind: DamageKind, skillData: Record<string, any>): number {
  if (output.MainHand || output.OffHand) {
    const mainHand = output.MainHand ? sumDamageTypes(output.MainHand, kind) : 0;
    const offHand = output.OffHand ? sumDamageTypes(output.OffHand, kind) : 0;
    if (mainHand > 0 && offHand > 0 && !isTrue(skillData.combinesHitsWhenDualWielding)) {
      return (mainHand + offHand) / 2;
    }
    return mainHand + offHand;
  }
  return sumDamageTypes(output, kind);
}

export function getMonsterPower(env: Env): number {
  return env.modDB.Override(undefined, 'MonsterPower') ?? env.modDB.Sum('BASE', undefined, 'MonsterPower');
}

/** Energy per event, events per second, the skill causing them if any, breakdown lines and the source's Energy multiplier. Empty when no source was found. */
export type MetaGemEnergyResult = readonly [energyPerEvent?: number, eventRate?: number, source?: ActiveSkill, breakdown?: string[], sourceEnergyMult?: number];
export type MetaGemEnergyFunc = (env: Env, actor: Actor, metaData: Record<string, any>, energyMult: number, maxEnergy: number, config: MetaGemConfig, capacity?: number) => MetaGemEnergyResult;
export type SourceEnergyResult = readonly [energyPerEvent?: number, eventRate?: number, breakdown?: string[]];

export interface MetaGemConfig {
  /** What gains the Energy, used in breakdowns */
  eventName: string;
  /** Energy per event, events per second, and the skill causing them if any. No Energy means no source was found */
  energy?: MetaGemEnergyFunc;
  /** hitEnergy: skillData key of the meta gem's Energy per Monster Power */
  energyStat?: string;
  /** hitEnergy: only Critical Hits generate Energy */
  onCrit?: boolean;
  /** hitEnergy: which skills can generate Energy */
  sourceCond?: (skill: ActiveSkill) => boolean;
  /** Energy beyond maximum counts towards the next trigger instead of being discarded */
  keepExcessEnergy?: boolean;
  /** hitEnergy: skills that only inflict Ailments as though Hitting can generate Energy */
  allowFakeHit?: boolean;
  /** hitEnergy: Energy per event and events per second for a source, defaults to Energy from hit damage. maxAward caps the base Energy of each event */
  sourceEnergy?: (env: Env, cachedData: CachedSkillData, metaData: Record<string, any>, config: MetaGemConfig, maxAward?: number) => SourceEnergyResult;
}

// Energy gained from our own hits scales with the share of the enemy's Ailment Threshold
// the hit deals, so harder hits generate more
export function calcHitEnergy(env: Env, cachedData: CachedSkillData, metaData: Record<string, any>, config: MetaGemConfig, maxAward?: number): SourceEnergyResult {
  const output = cachedData.Env.player.output;
  let rate = (cachedData.HitSpeed ?? cachedData.Speed ?? 0) * (output.DpsMultiplier ?? 1);
  if (config.onCrit) {
    // Critical Hit chance already accounts for missing
    rate = rate * (output.CritChance ?? 0) / 100;
  } else {
    rate = rate * (output.HitChance ?? 100) / 100;
  }
  const damage = unmitigatedDamage(output, config.onCrit ? 'StoredCritAvg' : 'StoredCombinedAvg', cachedData.ActiveSkill.skillData);
  const power = getMonsterPower(env);
  // Base Energy per hit is capped at Monster Power
  return [Math.min(metaData[config.energyStat!] * power * damage / output.EnemyAilmentThreshold, power, maxAward ?? Infinity), rate] as const;
}

// Sustained Freezes per second from evenly spaced hits. A Frozen target gains no buildup. Each Freeze resets
// buildup and adds a penalty that lasts its full duration, dividing buildup by 1 + the sum of active penalties
// buildup: Freeze buildup per hit against the unmodified threshold, in percent
export function calcFreezeRate(hitRate: number, buildup: number, frozenTime: number): number {
  const penalty = data.gameConstants.FreezeThresholdModifier / 100;
  const penaltyDuration = data.gameConstants.FreezeModifierDuration;
  // We skip the first Freezes, where fewer penalties stack so that we can measure the sustained
  // freeze rate
  const skippedFreezes = 32, measuredFreezes = 32;
  const expiries: number[] = [];
  let hit = 0, measureStart = 0;
  for (let freeze = 1; freeze <= skippedFreezes + measuredFreezes; freeze++) {
    if (freeze === skippedFreezes + 1) {
      measureStart = hit;
    }
    expiries.push(hit / hitRate + penaltyDuration);
    hit = hit + Math.max(Math.ceil(frozenTime * hitRate - 1e-9), 1);
    let total = 0;
    while (true) {
      while (expiries.length > 0 && expiries[0] * hitRate <= hit + 1e-9) {
        expiries.shift();
      }
      const perHit = buildup / (1 + penalty * expiries.length);
      const needed = Math.ceil((100 - total) / perHit - 1e-9);
      // Hits before the next penalty expires all use the same threshold
      const available = expiries.length > 0 ? Math.ceil(expiries[0] * hitRate - hit - 1e-9) : Infinity;
      if (needed <= available) {
        hit = hit + needed - 1;
        break;
      }
      total = total + available * perHit;
      hit = hit + available;
    }
  }
  return measuredFreezes * hitRate / (hit - measureStart);
}

// Energy per Elemental Ailment inflicted with hits, averaged over the Ailments the skill inflicts
// maxAward: Base Energy that can be stored, as an Invocation can't hold more than its maximum
export function calcAilmentEnergy(env: Env, cachedData: CachedSkillData, metaData: Record<string, any>, config: MetaGemConfig, maxAward?: number): SourceEnergyResult {
  // TODO: fake hit Ignites only apply once Flammability reaches 50%: https://www.poe2wiki.net/wiki/Fake_hit
  const output = cachedData.Env.player.output;
  const hitRate = (cachedData.HitSpeed ?? cachedData.Speed ?? 0) * (output.DpsMultiplier ?? 1) * (output.HitChance ?? 100) / 100;
  if (hitRate <= 0) {
    return [];
  }
  const power = getMonsterPower(env);
  const shockRate = hitRate * (output.ShockChance ?? 0) / 100;
  const igniteRate = hitRate * (output.IgniteChancePerHit ?? 0) / 100;
  let freezeRate = 0, frozenTime = 0;
  if ((output.FreezeBuildupAvg ?? 0) > 0) {
    frozenTime = data.gameConstants.FreezeDuration * (output.FreezeDurationMod ?? 1);
    freezeRate = calcFreezeRate(hitRate, output.FreezeBuildupAvg, frozenTime);
  }
  const rate = shockRate + igniteRate + freezeRate;
  if (rate <= 0) {
    return [];
  }
  let shockEnergy = metaData.energyPerPowerOnShock * power;
  let igniteEnergy = Math.min(metaData.energyPerPowerOnIgnite * power * (output.IgniteUnmitigatedDamage ?? 0) / output.EnemyAilmentThreshold, power);
  let freezeEnergy = metaData.energyPerPowerOnFreeze * power;
  maxAward = maxAward ?? Infinity;
  const capped = shockEnergy > maxAward || igniteEnergy > maxAward || freezeEnergy > maxAward;
  shockEnergy = Math.min(shockEnergy, maxAward);
  igniteEnergy = Math.min(igniteEnergy, maxAward);
  freezeEnergy = Math.min(freezeEnergy, maxAward);
  let breakdown: string[] | undefined;
  if (env.player.breakdown) {
    breakdown = [];
    if (shockRate > 0) {
      breakdown.push(s_format('^8%.2f Shocks per second, %.2f base Energy each (Monster Power)', shockRate, shockEnergy));
    }
    if (igniteRate > 0) {
      breakdown.push(s_format('^8%.2f Ignites per second, %.2f base Energy each (Monster Power x unmitigated Ignite damage / enemy Ailment Threshold, up to Monster Power)', igniteRate, igniteEnergy));
    }
    if (freezeRate > 0) {
      breakdown.push(s_format('^8%.2f Freezes per second, %.2f base Energy each (Monster Power x %d)', freezeRate, freezeEnergy, metaData.energyPerPowerOnFreeze));
      breakdown.push(s_format('^8(frozen for %.2fs, each Freeze adds %d%% to the Freeze threshold for %ds, stacking)', frozenTime, data.gameConstants.FreezeThresholdModifier, data.gameConstants.FreezeModifierDuration));
    }
    if (capped) {
      breakdown.push(s_format('^8(each capped at %.2f base Energy, as no more can be stored)', maxAward));
    }
  }
  return [(shockRate * shockEnergy + igniteRate * igniteEnergy + freezeRate * freezeEnergy) / rate, rate, breakdown] as const;
}

// Only skills used by the player themselves, with the weapon set the triggered skill is used in, can trigger things
// allowTriggered: Also accept skills that are themselves triggered
export function isUseSource(env: Env, skill: ActiveSkill, sourceCond?: (skill: ActiveSkill) => boolean, allowTriggered?: boolean): boolean {
  const flags = getSkillFlags(env, skill);
  // SkillType.OtherThingUsesSkill does not exist in Data/Global.lua, so in Lua too this first check never matches
  const usedByPlayer = !(skill.skillTypes[(SkillType as Record<string, number>).OtherThingUsesSkill] || skill.skillTypes[SkillType.UsedByProxy] || flags.totem || flags.trap || flags.mine);
  const weaponSet = skill.socketGroup ? skill.socketGroup.usingSkillSet : undefined;
  const inWeaponSet = !isTrue(weaponSet) || weaponSet === env.weaponSet;
  // Skills whose calculation is waiting on this one can't trigger it, so triggers can't feed each other forever
  const limited = env.limitedSkills && env.limitedSkills[cacheSkillUUID(skill, env)];
  return (!!allowTriggered || !isTriggered(skill)) && usedByPlayer && inWeaponSet && !flags.disable && !limited && (!sourceCond || sourceCond(skill));
}

// allowFakeHit: Also accept skills that only inflict Ailments as though Hitting
// allowTriggered: Also accept skills that are themselves triggered
export function isHitSource(env: Env, skill: ActiveSkill, sourceCond?: (skill: ActiveSkill) => boolean, allowFakeHit?: boolean, allowTriggered?: boolean): boolean {
  const flags = getSkillFlags(env, skill);
  return !!flags.hit && (!!allowFakeHit || !flags.fakeHit) && isUseSource(env, skill, sourceCond, allowTriggered);
}

// Source skill calculations, shared by one calculator override's passes
export function getSourceData(env: Env, skill: ActiveSkill): CachedSkillData | undefined {
  const uuid = cacheSkillUUID(skill, env);
  const cache = GlobalCache.cachedData as Record<string, Record<string, any>>;
  const sourceCache: Record<string, CachedSkillData | undefined> | undefined = env.triggerSourceCache;
  let cachedData = sourceCache && sourceCache[uuid];
  if (!cachedData) {
    if (!cache[env.mode][uuid] || env.mode === 'CALCULATOR') {
      buildActiveSkill(env, env.mode, skill, uuid, { [cacheSkillUUID(env.player.mainSkill!, env)]: true });
    }
    cachedData = cache[env.mode][uuid];
    if (sourceCache) {
      sourceCache[uuid] = cachedData;
    }
  }
  return cachedData;
}

// Energy gains round down to 0.01
export function roundEnergy(energy: number, mult: number): number {
  return Math.floor(energy * mult * 100 + 1e-9) / 100;
}

// Pick the skill whose hits trigger the meta gem most often.
// Energy beyond maximum is discarded, so sources are compared by trigger rate
export function hitEnergy(env: Env, actor: Actor, metaData: Record<string, any>, energyMult: number, maxEnergy: number, config: MetaGemConfig, capacity?: number): MetaGemEnergyResult {
  let source: ActiveSkill | undefined, bestEnergy = 0, bestRate = 0, bestTriggerRate = 0, bestBreakdown: string[] | undefined, bestSourceMult = 1;
  for (const skill of env.player.activeSkillList!) {
    if (isHitSource(env, skill, config.sourceCond, config.allowFakeHit)) {
      const cachedData = getSourceData(env, skill);
      if (cachedData) {
        const sourceSkill: ActiveSkill = cachedData.ActiveSkill;
        const sourceMult = sourceSkill.skillModList.More(sourceSkill.skillCfg, 'EnergyGeneratedFromSkill');
        const maxAward = capacity !== undefined && sourceMult * energyMult > 0 ? capacity / (sourceMult * energyMult) : undefined;
        const [energy, rate, energyBreakdown] = (config.sourceEnergy ?? calcHitEnergy)(env, cachedData, metaData, config, maxAward);
        const energyPerHit = energy !== undefined ? roundEnergy(energy, sourceMult * energyMult) : undefined;
        const triggerRate = energyPerHit !== undefined && energyPerHit > 0 ? rate! / Math.ceil(maxEnergy / energyPerHit - 1e-9) : 0;
        // A source that never triggers, such as one that can't Critically Hit, still beats having none
        if (energy !== undefined && rate !== undefined && (triggerRate > bestTriggerRate || !source)) {
          source = skill; bestEnergy = energy; bestRate = rate; bestTriggerRate = triggerRate; bestBreakdown = energyBreakdown; bestSourceMult = sourceMult;
        }
      }
    }
  }
  if (source) {
    return [bestEnergy, bestRate, source, bestBreakdown, bestSourceMult] as const;
  }
  return [];
}

// Enemy hit types with the outputs for avoiding them. "Average" uses an equal mix of the first four
export const blockHitTypes: { name: string; evade?: string; dodge?: string; block: string }[] = [
  { name: 'Melee', evade: 'MeleeEvadeChance', dodge: 'EffectiveAttackDodgeChance', block: 'EffectiveBlockChance' },
  { name: 'Projectile', evade: 'ProjectileEvadeChance', dodge: 'EffectiveAttackDodgeChance', block: 'EffectiveProjectileBlockChance' },
  { name: 'Spell', evade: 'SpellEvadeChance', dodge: 'EffectiveSpellDodgeChance', block: 'EffectiveSpellBlockChance' },
  { name: 'SpellProjectile', evade: 'SpellProjectileEvadeChance', dodge: 'EffectiveSpellDodgeChance', block: 'EffectiveSpellProjectileBlockChance' },
  { name: 'Untyped', block: 'EffectiveBlockChance' },
];

export function blockEnergy(env: Env, actor: Actor, metaData: Record<string, any>): MetaGemEnergyResult {
  const output = actor.output;
  const enemySkillTime = output.enemySkillTime ?? 0;
  const damageCategory = env.configInput.enemyDamageType ?? 'Average';
  if (enemySkillTime <= 0) {
    return [metaData.energyOnBlock, 0] as const;
  }
  // Hits that are evaded or dodged can't be blocked
  let blockChance = 0, hitTypes = 0;
  for (const hitType of blockHitTypes) {
    if (hitType.name === damageCategory || (damageCategory === 'Average' && hitType.name !== 'Untyped')) {
      // The Lua indexes output with nil for "Untyped", which gives nil
      const hitChance = (1 - ((hitType.evade !== undefined ? output[hitType.evade] : undefined) ?? 0) / 100) * (1 - ((hitType.dodge !== undefined ? output[hitType.dodge] : undefined) ?? 0) / 100);
      blockChance = blockChance + hitChance * (output[hitType.block] ?? 0) / 100;
      hitTypes = hitTypes + 1;
    }
  }
  if (hitTypes === 0) {
    return [metaData.energyOnBlock, 0] as const;
  }
  return [metaData.energyOnBlock, blockChance / hitTypes / enemySkillTime] as const;
}

export function isMeleeAttack(skill: ActiveSkill): boolean {
  return !!(skill.skillTypes[SkillType.Melee] && skill.skillTypes[SkillType.Attack]);
}

// Keyed by the hidden support each meta gem applies to its socketed skills.
// energy returns the Energy gained per event, how often that event happens, and the skill causing it if any.
// Defaults to Energy from the player's hits
export const metaGemConfigs: Record<string, MetaGemConfig | undefined> = {
  SupportMetaCastOnCritPlayer: { eventName: 'Critical Hit', energyStat: 'energyPerPowerOnCrit', onCrit: true },
  SupportMetaCastFireSpellOnHitPlayer: { eventName: 'melee Hit', energyStat: 'energyPerPowerOnMeleeHit', sourceCond: isMeleeAttack },
  SupportMetaCastLightningSpellOnHitPlayer: { eventName: 'melee Hit', energyStat: 'energyPerPowerOnMeleeHit', sourceCond: isMeleeAttack },
  SupportMetaCastOnElementalAilmentPlayer: { eventName: 'Elemental Ailment', sourceEnergy: calcAilmentEnergy, allowFakeHit: true },
  SupportElementalInvocationPlayer: { eventName: 'Elemental Ailment', sourceEnergy: calcAilmentEnergy, allowFakeHit: true },
  SupportMetaCastOnBlockPlayer: { eventName: 'Block', energy: blockEnergy },
  SupportMetaCastCurseOnBlockPlayer: { eventName: 'Block', energy: blockEnergy },
  SupportMetaCastOnDodgePlayer: { eventName: 'dodge roll metre', energy: (env, actor, metaData) => {
    // Roll distance scales with the square root of movement speed, and roll time with the inverse square root of
    // movement and roll speed. Energy is gained at each whole metre, and metres left in a roll after a trigger count towards the next one
    const cfg = { skillCond: { DodgeRolledRecently: true } };
    const movementSpeed = actor.output.MovementSpeedMod ?? 1;
    const rollSpeed = calcLib.mod(env.modDB, cfg, 'DodgeRollSpeed') * movementSpeed;
    if (env.modDB.Flag(undefined, 'Condition:CannotDodgeRoll') || rollSpeed <= 0) {
      return [metaData.energyPerMetreDodgeRolling, 0] as const;
    }
    // Roll distance is truncated to 0.1 metres
    const distance = Math.floor(calcLib.val(env.modDB, 'DodgeRollDistance', cfg) * Math.sqrt(movementSpeed) * 10 + 1e-9) / 10;
    const metres = Math.floor(distance + 1e-9);
    const actionSpeed = actor.output.ActionSpeedMod ?? 1;
    const rollTime = calcLib.val(env.modDB, 'DodgeRollTime', cfg) / Math.sqrt(rollSpeed) / actionSpeed;
    // Assumes rolling continuously
    const rollsPerSecond = 1 / rollTime;
    let breakdown: string[] | undefined;
    if (actor.breakdown) {
      breakdown = [
        s_format('^8(%d whole metres of a %.2fm roll, %.2f rolls per second)', metres, distance, rollsPerSecond),
        s_format('^8(%.3fs roll time, 1s / sqrt(%.2f roll speed x movement speed) / %.2f action speed)', rollTime, rollSpeed, actionSpeed),
      ];
    }
    return [metaData.energyPerMetreDodgeRolling, metres * rollsPerSecond, undefined, breakdown] as const;
  } },
  SupportMetaCastOnCharmUsePlayer: { eventName: 'Charm Charge', energy: (env, actor, metaData) => {
    return [metaData.energyPerCharmCharge, env.modDB.Sum('BASE', undefined, 'Multiplier:CharmChargesUsedPerSecond')] as const;
  } },
};

export function assumeSelfCast(skill: ActiveSkill, message: string) {
  delete skill.skillData.triggered;
  skill.infoMessage = message;
  skill.infoMessage2 = 'DPS reported assuming Self-Cast';
  skill.infoTrigger = '';
}

export function metaGemTriggerHandler(env: Env, actor: Actor, metaSkill: ActiveSkill, config: MetaGemConfig) {
  const output = actor.output;
  const breakdown = actor.breakdown;
  const skill = actor.mainSkill!;
  const triggerName: string = metaSkill.activeEffect.grantedEffect.name;

  const maxEnergyBreakdown: string[] | undefined = breakdown ? [] : undefined;
  const [maxEnergy, triggeredSkills] = calcMaxEnergy(env, metaSkill, maxEnergyBreakdown);
  if (maxEnergy <= 0) {
    assumeSelfCast(skill, s_format('%s has no socketed skills that use Energy', triggerName));
    return;
  }
  // Invocations keep unspent Energy and are assumed to be used as soon as they can trigger everything once
  const isInvocation = !!metaSkill.skillTypes[SkillType.Invocation];
  const keepExcessEnergy = config.keepExcessEnergy || isInvocation;
  const energyLabel = isInvocation ? 'Energy per trigger' : 'maximum Energy';
  const capacity = isInvocation ? round((metaSkill.skillData.maxEnergy ?? 0) * calcLib.mod(metaSkill.skillModList, metaSkill.skillCfg, 'MaximumEnergy')) : undefined;
  if (isInvocation && maxEnergy > capacity!) {
    assumeSelfCast(skill, s_format('%s cannot store enough Energy to trigger its socketed skills', triggerName));
    return;
  }
  const energyMult = calcLib.mod(metaSkill.skillModList, metaSkill.skillCfg, 'EnergyGenerated');
  const [baseEnergyPerEvent, eventRateFound, source, energyBreakdown, sourceMultFound] = (config.energy ?? hitEnergy)(env, actor, metaSkill.skillData, energyMult, maxEnergy, config, capacity);
  if (!isTrue(baseEnergyPerEvent)) {
    assumeSelfCast(skill, s_format('No %s Triggering Skill Found', triggerName));
    return;
  }
  const eventRate = eventRateFound!;
  const sourceMult = sourceMultFound ?? 1;

  const energyPerEvent = roundEnergy(baseEnergyPerEvent!, sourceMult * energyMult);
  if (energyPerEvent * eventRate <= 0) {
    if (!source) {
      assumeSelfCast(skill, s_format('%s gains no Energy from %ss', triggerName, config.eventName));
      return;
    }
    output.SkillTriggerRate = 0;
    skill.skillData.triggered = true;
    skill.skillData.triggerRate = 0;
    skill.skillData.triggerSourceUUID = cacheSkillUUID(source, env);
    skill.infoMessage = triggerName + "'s Trigger: " + source.activeEffect.grantedEffect.name;
    skill.infoTrigger = triggerName;
    addTriggerSkillMods(skill, metaSkill);
    if (breakdown) {
      breakdown.SkillTriggerRate = [s_format('%s gains no Energy from %ss with %s', triggerName, config.eventName, source.activeEffect.grantedEffect.name)];
    }
    return;
  }
  // Each triggered skill separately rolls to refund half of the Energy it spent, and for Invocations
  // to only consume half of its Energy cost
  const refundChance = Math.min(metaSkill.skillModList.Sum('BASE', metaSkill.skillCfg, 'EnergyRefundChance'), 100) / 100;
  const consumeHalfChance = Math.min(metaSkill.skillModList.Sum('BASE', metaSkill.skillCfg, 'EnergyConsumeHalfChance'), 100) / 100;
  // A Map, as the keys are amounts of Energy and have to stay numbers
  let refunds = new Map<number, number>([[0, 1]]);
  if (refundChance > 0 || consumeHalfChance > 0) {
    // calculate all possible combinations of Energy saved and odds for them
    for (const triggeredSkill of triggeredSkills) {
      const cost = calcSocketedSkillEnergy(triggeredSkill);
      const outcomes = [
        [0, (1 - consumeHalfChance) * (1 - refundChance)],
        [cost / 2, consumeHalfChance * (1 - refundChance) + (1 - consumeHalfChance) * refundChance],
        [cost * 3 / 4, consumeHalfChance * refundChance],
      ];
      const nextRefunds = new Map<number, number>();
      for (const [amount, chance] of refunds) {
        for (const outcome of outcomes) {
          if (outcome[1] > 0) {
            nextRefunds.set(amount + outcome[0], (nextRefunds.get(amount + outcome[0]) ?? 0) + chance * outcome[1]);
          }
        }
      }
      refunds = nextRefunds;
    }
  }
  // Excess Energy is usually discarded when the meta gem triggers, so each trigger takes a whole
  // number of events. This is correct for meta gems that don't have large variations in energy
  // event size, but it is disabled for e.g. Cast on Elemental Ailment
  let events = 0, averageCost = 0;
  for (const [refund, chance] of refunds) {
    const eventsToMax = (maxEnergy - refund) / energyPerEvent;
    events += chance * (keepExcessEnergy ? eventsToMax : Math.ceil(eventsToMax - 1e-9));
    averageCost += chance * (maxEnergy - refund);
  }
  output.EnergyPerSecond = energyPerEvent * eventRate;
  output.MaxEnergy = maxEnergy;

  // A triggered skill's own cooldown still caps how often it can go off
  let triggerRateCap = Infinity;
  const [cooldown, rounded] = calcSkillCooldown(skill.skillModList, skill.skillCfg, skill.skillData);
  if (cooldown > 0) {
    triggerRateCap = 1 / cooldown;
    output.TriggerRateCap = triggerRateCap;
    if (breakdown) {
      breakdown.TriggerRateCap = [
        s_format('1 / %.3fs ^8(cooldown%s)', cooldown, rounded ? ', rounded up to nearest server tick' : ''),
        s_format('= %.2f ^8per second', triggerRateCap),
      ];
    }
  }
  // Each use of an Invocation can only trigger as many times as the Energy it can store pays for
  if (isInvocation) {
    const [invocationCooldown, invocationRounded] = calcSkillCooldown(metaSkill.skillModList, metaSkill.skillCfg, metaSkill.skillData);
    const triggersPerUse = Math.floor(capacity! / averageCost + 1e-9);
    if (invocationCooldown > 0 && triggersPerUse / invocationCooldown < triggerRateCap) {
      triggerRateCap = triggersPerUse / invocationCooldown;
      output.TriggerRateCap = triggerRateCap;
      if (breakdown) {
        breakdown.TriggerRateCap = [
          s_format('%d ^8(triggers per use, %.0f stored Energy / %.2f average Energy per trigger)', triggersPerUse, capacity, averageCost),
          s_format('/ %.3fs ^8(%s cooldown%s)', invocationCooldown, triggerName, invocationRounded ? ', rounded up to nearest server tick' : ''),
          s_format('= %.2f ^8per second', triggerRateCap),
        ];
      }
    }
  }

  output.SkillTriggerRate = Math.min(eventRate / events, triggerRateCap);
  skill.skillData.triggered = true;
  skill.skillData.triggerRate = output.SkillTriggerRate;
  if (source) {
    skill.skillData.triggerSourceUUID = cacheSkillUUID(source, env);
    skill.infoMessage = triggerName + "'s Trigger: " + source.activeEffect.grantedEffect.name;
  } else {
    skill.infoMessage = triggerName + ' Trigger';
  }
  skill.infoTrigger = triggerName;
  addTriggerSkillMods(skill, metaSkill);

  if (breakdown) {
    breakdown.MaxEnergy = maxEnergyBreakdown;
    if (isTrue(metaSkill.skillData.maxEnergyFromSocketedSkills) || isInvocation) {
      breakdown.MaxEnergy.unshift('Energy cost of each socketed skill (100 per second of base cast time, 200 per second of added total cast time):');
    }
    breakdown.MaxEnergy.push(s_format('= %.0f ^8(%s)', maxEnergy, energyLabel));
    if (isInvocation) {
      breakdown.MaxEnergy.push(s_format('^8(%s can store up to %.0f Energy)', triggerName, capacity));
    }

    breakdown.EnergyPerSecond = [];
    if (source) {
      breakdown.EnergyPerSecond.push(s_format('%.2f ^8(base Energy per %s from %s)', baseEnergyPerEvent, config.eventName, source.activeEffect.grantedEffect.name));
      if (energyBreakdown) {
        breakdown.EnergyPerSecond.push(s_format('^8(average over %ss inflicted)', config.eventName));
        for (const line of energyBreakdown) {
          breakdown.EnergyPerSecond.push(line);
        }
      } else {
        breakdown.EnergyPerSecond.push(s_format('^8(Monster Power x unmitigated %s damage / enemy Ailment Threshold, up to Monster Power)', config.eventName));
      }
      if (sourceMult !== 1) {
        breakdown.EnergyPerSecond.push(s_format('x %.2f ^8(Energy generated by %s)', sourceMult, source.activeEffect.grantedEffect.name));
      }
    } else {
      breakdown.EnergyPerSecond.push(s_format('%.2f ^8(base Energy per %s)', baseEnergyPerEvent, config.eventName));
      for (const line of energyBreakdown ?? []) {
        breakdown.EnergyPerSecond.push(line);
      }
    }
    if (energyMult !== 1) {
      breakdown.EnergyPerSecond.push(s_format('x %.2f ^8(increased Energy gained)', energyMult));
    }
    if (sourceMult !== 1 || energyMult !== 1) {
      breakdown.EnergyPerSecond.push(s_format('= %.2f ^8(Energy per %s, rounded down to 0.01)', energyPerEvent, config.eventName));
    }
    breakdown.EnergyPerSecond.push(s_format('x %.2f ^8(%ss per second)', eventRate, config.eventName));
    breakdown.EnergyPerSecond.push(s_format('= %.2f ^8(Energy per second)', output.EnergyPerSecond));
    // Energy modifiers are on the meta gem, not the triggered skill the calcs show
    breakdown.EnergyPerSecond.modList = metaSkill.skillModList.Tabulate(undefined, metaSkill.skillCfg, 'EnergyGenerated');

    breakdown.SkillTriggerRate = [
      s_format('%.2f ^8(%ss per second)', eventRate, config.eventName),
    ];
    if (refundChance > 0 || consumeHalfChance > 0) {
      const chances: string[] = [];
      if (consumeHalfChance > 0) {
        chances.push(s_format('%d%% chance per skill to consume half its cost', consumeHalfChance * 100));
      }
      if (refundChance > 0) {
        chances.push(s_format('%d%% chance per skill to refund half of the Energy spent', refundChance * 100));
      }
      breakdown.SkillTriggerRate.push(s_format('/ %.2f ^8(average %ss to reach %.0f %s, %s)', events, config.eventName, maxEnergy, energyLabel, chances.join(', ')));
    } else if (keepExcessEnergy) {
      breakdown.SkillTriggerRate.push(s_format('/ %.2f ^8(%ss to reach %.0f %s, keeping unspent Energy)', events, config.eventName, maxEnergy, energyLabel));
    } else {
      breakdown.SkillTriggerRate.push(s_format('/ %d ^8(%ss to reach %.0f %s)', events, config.eventName, maxEnergy, energyLabel));
    }
    breakdown.SkillTriggerRate.push(s_format('= %.2f ^8per second', eventRate / events));
    if (output.SkillTriggerRate < eventRate / events) {
      breakdown.SkillTriggerRate.push(s_format('capped at %.2f ^8(trigger rate cap)', triggerRateCap));
    }
  }
}

// Triggers based on how often another skill is used or hits, ported from PoB1's defaultTriggerHandler.
export function defaultComparer(cachedData: CachedSkillData, sourceData?: CachedSkillData): any {
  const cachedSpeed = cachedData.HitSpeed ?? cachedData.Speed;
  if (!sourceData) {
    return cachedSpeed;
  }
  return isTrue(cachedSpeed) && cachedSpeed > (sourceData.HitSpeed ?? sourceData.Speed ?? 0);
}

export function critRate(data: CachedSkillData): number {
  return (data.HitSpeed ?? data.Speed ?? 0) * (data.CritChance ?? 0);
}

// A fast skill that rarely crits triggers less often than a slower one that crits more
export function critComparer(cachedData: CachedSkillData, sourceData?: CachedSkillData): boolean {
  return !sourceData || critRate(cachedData) > critRate(sourceData);
}

// Only Critical Hits that deal Elemental Damage can trigger
export function elementalCritComparer(cachedData: CachedSkillData, sourceData?: CachedSkillData): boolean {
  const output = cachedData.Env.player.output;
  return (output.FireHitAverage ?? 0) + (output.ColdHitAverage ?? 0) + (output.LightningHitAverage ?? 0) > 0 && critComparer(cachedData, sourceData);
}

export type Comparer = (cachedData: CachedSkillData, sourceData?: CachedSkillData) => any;

// Identify the trigger action skill for trigger conditions, take highest Attack Per Second
export function findTriggerSkill(env: Env, skill: ActiveSkill, source: ActiveSkill | undefined, sourceData: CachedSkillData | undefined, comparer: Comparer): readonly [ActiveSkill | undefined, CachedSkillData | undefined] {
  const cachedData = getSourceData(env, skill);
  // A speed of 0 from defaultComparer counts as true, as in Lua
  if (cachedData && isTrue(comparer(cachedData, sourceData))) {
    return [skill, cachedData] as const;
  }
  return [source, sourceData] as const;
}

// Replaces PoB1's calcMultiSpellRotationImpact for a single triggered skill.
// Source events during the cooldown are wasted, so the cooldown rounds up to a whole number of events.
// The chance to trigger then adds the expected wait of a geometric distribution, as in PoB1 (#7244)
// noConsumeChance: Chance for a trigger to not start the cooldown
export function calcCooldownAlignmentImpact(sourceRate: number, cooldown: number, chance: number, noConsumeChance: number): number {
  const interval = 1 / sourceRate;
  const eventsPerCooldown = Math.max(Math.ceil(cooldown / interval - 1e-9), 1);
  return 1 / ((eventsPerCooldown - 1) * interval * (1 - noConsumeChance) + interval / chance * 100);
}

export interface TriggerConfig {
  /** Defaults to defaultTriggerHandler */
  triggerHandler?: (env: Env, actor: Actor, config: TriggerConfig) => void;
  /** Picks the best source, defaults to the fastest */
  comparer?: Comparer;
  /** Which of the player's hits can trigger */
  sourceCond?: (skill: ActiveSkill) => boolean;
  /** Triggers when the source is used, so its hit and Critical Hit chance don't matter */
  triggerOnUse?: boolean;
  /** On kill triggers, shown in the breakdown */
  assumingEveryHitKills?: boolean;
  /** Triggered skill keeps hitting for its duration, overlapping with earlier triggers */
  triggerOverlapsDuration?: boolean;
  /** Share of the triggers that use the selected effect */
  rateMult?: (env: Env, actor: Actor) => readonly [rateMult?: number, rateMultName?: string];
  /** Only skills supported by the gem that grants the triggered skill can trigger it */
  fromSupport?: boolean;
  /** Skills that are themselves triggered can trigger it */
  allowTriggered?: boolean;
  /** Chance to trigger comes from TriggerChance modifiers, such as ones that need an Ignited enemy */
  chanceFromMods?: boolean;
  /** Triggering events per second when they aren't the source's uses or hits, with breakdown lines */
  sourceRate?: (env: Env, actor: Actor, sourceData: CachedSkillData) => readonly [number, string[]];
}

// Whether a skill is supported by a gem instance, such as the support gem that grants a triggered skill
export function isSupportedBy(skill: ActiveSkill, srcInstance: any): boolean {
  // Skills granted by the same gem, including the triggered skill itself
  if (skill.activeEffect.srcInstance === srcInstance) {
    return false;
  }
  for (const effect of skill.effectList) {
    if (effect.srcInstance === srcInstance) {
      return true;
    }
  }
  return false;
}

export function isLivingLightningSkill(skill: ActiveSkill): boolean {
  const gemData = skill.activeEffect.gemData;
  const id = gemData && gemData.grantedEffectId;
  return id === 'SupportLivingLightningPlayer' || id === 'SupportLivingLightningPlayerTwo';
}

export function dealsLightningHit(output: Output | undefined): boolean {
  if (!output || (output.HitChance ?? 0) <= 0) {
    return false;
  }
  const critChance = output.CritChance ?? 0;
  return (critChance < 100 && (output.LightningHitAverage ?? 0) > 0)
    || (critChance > 0 && (output.LightningCritAverage ?? 0) > 0);
}

// Of the four skills granted by Living Lightning, only the two bolts are used by a proxy.
export function canTriggerLivingBolt(env: Env, skill: ActiveSkill): boolean {
  if (!skill.skillTypes[SkillType.UsedByProxy]) {
    return false;
  }
  for (const source of env.player.activeSkillList!) {
    // A superseded support can leave its own bolts in the group.
    if (source.socketGroup === skill.socketGroup && !isLivingLightningSkill(source)
      && isSupportedBy(source, skill.activeEffect.srcInstance)) {
      const flags = getSkillFlags(env, source);
      const cached = flags.hit && !flags.fakeHit && !flags.disable ? getSourceData(env, source) : undefined;
      if (cached) {
        const player = cached.Env.player;
        const output = player.output;
        // Matching falls back to the weapon only for skills that are neither attacks nor spells.
        const attack = source.skillTypes[SkillType.Attack] || (!source.skillTypes[SkillType.Spell] && player.modDB.conditions.UsingMartialWeapon);
        // A triggered source can have damage per hit even when it never fires.
        if (output.SkillTriggerRate !== 0 && skill.skillTypes[attack ? SkillType.Attack : SkillType.Spell]
          && (dealsLightningHit(output) || dealsLightningHit(output.MainHand) || dealsLightningHit(output.OffHand))) {
          return true;
        }
      }
    }
  }
  return false;
}

export function defaultTriggerHandler(env: Env, actor: Actor, config: TriggerConfig) {
  const output = actor.output;
  const breakdown = actor.breakdown;
  const skill = actor.mainSkill!;
  const { skillModList, skillCfg, skillData } = skill;
  const triggerName: string = skill.activeEffect.grantedEffect.name;

  let source: ActiveSkill | undefined, sourceData: CachedSkillData | undefined;
  for (const candidate of env.player.activeSkillList!) {
    let isSource: boolean;
    // Skills that trigger on use don't need to Hit, such as Curses and Warcries
    if (config.triggerOnUse) {
      isSource = isUseSource(env, candidate, config.sourceCond, config.allowTriggered);
    } else {
      isSource = isHitSource(env, candidate, config.sourceCond, undefined, config.allowTriggered);
    }
    if (candidate !== skill && isSource && (!config.fromSupport || isSupportedBy(candidate, skill.activeEffect.srcInstance))) {
      [source, sourceData] = findTriggerSkill(env, candidate, source, sourceData, config.comparer ?? defaultComparer);
    }
  }
  if (!source || !sourceData) {
    assumeSelfCast(skill, s_format('No %s Triggering Skill Found', triggerName));
    return;
  }
  addTriggerSkillMods(skill, source);
  skillData.triggered = true;
  skillData.triggerOverlapsDuration = config.triggerOverlapsDuration;
  const sourceName: string = source.activeEffect.grantedEffect.name;
  let trigRate = sourceData.HitSpeed ?? sourceData.Speed;
  // Once per use, not on each of its hits
  if (config.triggerOnUse) {
    trigRate = sourceData.Speed;
  }
  let sourceRateBreakdown: string[] | undefined;
  if (config.sourceRate) {
    [trigRate, sourceRateBreakdown] = config.sourceRate(env, actor, sourceData);
  }

  const icdr = calcLib.mod(skillModList, skillCfg, 'CooldownRecovery');
  const addedCooldown = skillModList.Sum('BASE', skillCfg, 'CooldownRecovery');
  const temporalisCooldown = isTrue(skillData.cooldown) ? skillModList.Sum('BASE', skillCfg, 'CooldownRecoveryFromTemporalis') : 0;
  const cooldownOverride = skillModList.Override(skillCfg, 'CooldownRecovery');
  const baseCooldown = skillData.cooldown;
  const [cooldownFound, rounded, , noCooldownChance, cooldownAdjusted] = calcSkillCooldown(skillModList, skillCfg, skillData);
  let cooldown: number = cooldownFound;
  skillData.ignoresTickRate = isTrue(skillData.ignoresTickRate) || !rounded;
  if (skillData.ignoresTickRate) {
    cooldown = cooldownAdjusted;
  }
  // A chance to not consume the cooldown only matters when averaging cooldowns
  const noConsumeChance: number = env.configInput.cooldownMode === 'AVERAGE' ? noCooldownChance ?? 0 : 0;

  output.TriggerRateCap = Infinity;
  if (cooldown !== 0) {
    output.TriggerRateCap = 1 / (cooldown * (1 - noConsumeChance));
  }

  if (breakdown) {
    breakdown.TriggerRateCap = [];
    if (isTrue(cooldownOverride)) {
      breakdown.TriggerRateCap.push(s_format('%.2f ^8(hard override of cooldown of %s)', cooldownOverride, triggerName));
    } else if (cooldownAdjusted === 0) {
      breakdown.TriggerRateCap.push(triggerName + ' has no base cooldown or cooldown override');
    } else {
      if (isTrue(baseCooldown)) {
        breakdown.TriggerRateCap.push(s_format('%.2f ^8(base cooldown of triggered skill)', baseCooldown));
      } else {
        breakdown.TriggerRateCap.push(triggerName + ' has no base cooldown or cooldown override');
      }
      if (addedCooldown !== 0) {
        breakdown.TriggerRateCap.push(s_format('+ %.2f ^8(flat added cooldown)', addedCooldown));
      }
      if (temporalisCooldown !== 0) {
        breakdown.TriggerRateCap.push(s_format('+ %.2f ^8(seconds to cooldown, minimum 0.1s)', temporalisCooldown));
      }
      breakdown.TriggerRateCap.push(s_format('/ %.2f ^8(increased/reduced cooldown recovery)', icdr));
      breakdown.TriggerRateCap.push(s_format('= %.4f ^8(final cooldown of triggered skill)', cooldownAdjusted));
    }
    breakdown.TriggerRateCap.push('');

    if (!skillData.ignoresTickRate && cooldownAdjusted !== 0) {
      breakdown.TriggerRateCap.push(s_format('%.3f ^8(adjusted for server tick rate)', cooldown));
      if (!isTrue(cooldownOverride)) {
        const unmodifiedCooldown = (baseCooldown ?? 0) + addedCooldown + temporalisCooldown;
        const timeOverBreakpoint = cooldownAdjusted - (cooldown - data.misc.ServerTickTime);
        if (timeOverBreakpoint < unmodifiedCooldown) {
          const divNeeded = unmodifiedCooldown / (unmodifiedCooldown - timeOverBreakpoint - (unmodifiedCooldown - cooldownAdjusted));
          const extraICDRNeeded = Math.ceil((divNeeded - 1) * 100) - (icdr - 1) * 100;
          breakdown.TriggerRateCap.push(s_format('^8(extra ICDR of %d%% would reach next breakpoint)', extraICDRNeeded));
        }
      }
      breakdown.TriggerRateCap.push('');
    }

    if (!(isTrue(baseCooldown) || isTrue(cooldownOverride))) {
      breakdown.TriggerRateCap.push('Assuming cast on every kill/attack/hit');
    } else {
      breakdown.TriggerRateCap.push('Trigger rate:');
      if (noConsumeChance > 0) {
        breakdown.TriggerRateCap.push(s_format('1 / (%.3f * %.2f) ^8(%d%% chance to not consume cooldown)', cooldown, 1 - noConsumeChance, noConsumeChance * 100));
      } else {
        breakdown.TriggerRateCap.push(s_format('1 / %.3f', cooldown));
      }
      breakdown.TriggerRateCap.push(s_format('= %.2f ^8per second', output.TriggerRateCap));
    }
  }

  output.EffectiveSourceRate = trigRate;
  if (breakdown) {
    breakdown.EffectiveSourceRate = [];
    if (config.assumingEveryHitKills) {
      breakdown.EffectiveSourceRate.push(config.triggerOnUse ? 'Assuming every use kills' : 'Assuming every attack kills');
    }
    if (sourceRateBreakdown) {
      for (const line of sourceRateBreakdown) {
        breakdown.EffectiveSourceRate.push(line);
      }
    } else {
      breakdown.EffectiveSourceRate.push(s_format('%.2f ^8(%s %s)', trigRate, sourceName, source.skillTypes[SkillType.Spell] ? 'cast rate' : 'attack rate'));
    }
    breakdown.EffectiveSourceRate.push(s_format('= %.2f ^8(Effective source rate)', trigRate));
  }

  if (trigRate !== 0) {
    let triggerChance = 100;
    const triggerChanceBreakdown: string[] = [];
    let chanceToTrigger: number | undefined = skill.activeEffect.srcInstance ? skill.activeEffect.srcInstance.triggerChance : undefined;
    if (config.chanceFromMods) {
      chanceToTrigger = skillModList.Sum('BASE', skillCfg, 'TriggerChance');
    }

    // Accuracy or Critical Hit chance. Unlike PoB1, Critical Hit chance already includes the hit check,
    // so it replaces hit chance instead of stacking with it
    const onCrit = isTrue(skillData.triggerOnCrit) || skillModList.Flag(skillCfg, 'TriggerOnCrit');
    if ((source.skillTypes[SkillType.Melee] || source.skillTypes[SkillType.Attack] || onCrit) && !config.triggerOnUse) {
      if (onCrit) {
        chanceToTrigger = chanceToTrigger ?? skillData.chanceToTriggerOnCrit ?? sourceData.Env.player.mainSkill.skillData.chanceToTriggerOnCrit;
      }
      const stat = onCrit ? 'CritChance' : 'HitChance';
      let label = onCrit ? 'crit chance' : 'hit chance';
      let chance: number = sourceData[stat] ?? 0;
      if (chance !== 100) {
        // Some skills hit with both weapons at the same time. Each weapon rolls accuracy and crit independently
        if (env.player.weaponData1.type && env.player.weaponData2.type && isTrue(source.skillData.doubleHitsWhenDualWielding)) {
          const sourceOutput = sourceData.Env.player.output;
          chance = 100 - (100 - sourceOutput.MainHand[stat]) * (100 - sourceOutput.OffHand[stat]) / 100;
          label = 'effective ' + label + ' for skills that hit with both weapons';
        }
        triggerChance = triggerChance * chance / 100;
        if (breakdown) {
          triggerChanceBreakdown.push(s_format('x %.2f%% ^8(%s %s)', chance, sourceName, label));
        }
      }
    }

    if (isTrue(chanceToTrigger) && chanceToTrigger !== 100) {
      triggerChance = triggerChance * chanceToTrigger! / 100;
      if (breakdown) {
        triggerChanceBreakdown.push(s_format('x %.2f%% ^8(chance to trigger)', chanceToTrigger));
      }
    }

    if (triggerChance <= 0) {
      output.SkillTriggerRate = 0;
      if (breakdown) {
        breakdown.SkillTriggerRate = ['100% ^8(Base chance)'];
        for (const line of triggerChanceBreakdown) {
          breakdown.SkillTriggerRate.push(line);
        }
        breakdown.SkillTriggerRate.push('= 0% ^8(Effective chance to trigger)');
      }
    // If the current triggered skill ignores tick rate use charge based calcs
    } else if (skillData.ignoresTickRate) {
      // Unlike PoB1, the chance to trigger applies here too
      output.SkillTriggerRate = Math.min(output.TriggerRateCap, trigRate * triggerChance / 100);
      if (breakdown) {
        breakdown.SkillTriggerRate = [
          s_format('min(%.2f, %.2f * %.2f%%)', output.TriggerRateCap, trigRate, triggerChance),
        ];
      }
    } else {
      output.SkillTriggerRate = calcCooldownAlignmentImpact(trigRate, cooldown, triggerChance, noConsumeChance);
      if (breakdown) {
        breakdown.SkillTriggerRate = [
          s_format('%.2f ^8(Effective source rate)', trigRate),
          s_format('/ %.2f ^8(Estimated impact of cooldown alignment and trigger chance)', Math.max(trigRate / output.SkillTriggerRate, 1)),
          s_format('= %.2f ^8per second', output.SkillTriggerRate),
        ];
        if (triggerChance !== 100) {
          breakdown.SkillTriggerRate.unshift('');
          breakdown.SkillTriggerRate.unshift(s_format('= %.2f%% ^8(Effective chance to trigger)', triggerChance));
          for (let i = triggerChanceBreakdown.length - 1; i >= 0; i--) {
            breakdown.SkillTriggerRate.unshift(triggerChanceBreakdown[i]);
          }
          breakdown.SkillTriggerRate.unshift('100% ^8(Base chance)');
        }
      }
    }

    let rateMult: number | undefined, rateMultName: string | undefined;
    if (config.rateMult) {
      [rateMult, rateMultName] = config.rateMult(env, actor);
    }
    if (rateMult !== undefined && rateMult !== 1) {
      output.SkillTriggerRate = output.SkillTriggerRate * rateMult;
      if (breakdown) {
        breakdown.SkillTriggerRate.push(s_format('x %.2f%% ^8(%s)', rateMult * 100, rateMultName));
        breakdown.SkillTriggerRate.push(s_format('= %.2f ^8per second', output.SkillTriggerRate));
      }
    }
  } else {
    if (breakdown) {
      breakdown.SkillTriggerRate = [
        s_format('The trigger needs to be triggered for any skill to be triggered.'),
      ];
    }
    output.SkillTriggerRate = 0;
  }
  skillData.triggerRate = output.SkillTriggerRate;
  output.Speed = skillData.triggerRate;
  skillData.triggerSourceUUID = cacheSkillUUID(source, env);
  skill.infoMessage = triggerName + "'s Trigger: " + sourceName;
  skill.infoTrigger = triggerName;
}

export function isSpell(skill: ActiveSkill): boolean {
  return !!skill.skillTypes[SkillType.Spell];
}

export function isAttack(skill: ActiveSkill): boolean {
  return !!skill.skillTypes[SkillType.Attack];
}

export function isProjectileAttack(skill: ActiveSkill): boolean {
  return !!(skill.skillTypes[SkillType.Projectile] && skill.skillTypes[SkillType.Attack]);
}

// Curses are removed when they expire, when they are replaced (e.g. Cursed Ground with limit), or when Hexblast detonates them
export function doomBlastRate(env: Env, actor: Actor, sourceData: CachedSkillData): readonly [number, string[]] {
  const curseName: string = sourceData.ActiveSkill.activeEffect.grantedEffect.name;
  const curseOutput = sourceData.Env.player.output;
  const castRate: number = sourceData.Speed;
  let rate = castRate, lines = [s_format('%.2f ^8(%s cast rate)', castRate, curseName)];
  if (isTrue(sourceData.ActiveSkill.skillData.curseZone)) {
    return [rate, lines] as const;
  }
  actor.mainSkill!.skillModList.NewMod('ChoosesDoomBlastSource', 'FLAG', true, 'Config');
  let mode: string = env.configInput.doomBlastSource ?? 'expiration';
  if (mode === 'expiration') {
    const expirationRate = 1 / curseOutput.Duration;
    if (expirationRate < castRate) {
      rate = expirationRate;
      lines = [s_format('1 / %.2f ^8(%s duration)', curseOutput.Duration, curseName)];
    } else {
      // If a curse expires before it can be cast again, curse expiration is equivalent to curse replacement
      mode = 'replacement';
    }
  } else if (mode === 'hexblast') {
    let hexblast: ActiveSkill | undefined, hexblastData: CachedSkillData | undefined;
    for (const skill of env.player.activeSkillList!) {
      if (skill.activeEffect.grantedEffect.id === 'HexblastPlayer' && isUseSource(env, skill)) {
        [hexblast, hexblastData] = findTriggerSkill(env, skill, hexblast, hexblastData, defaultComparer);
      }
    }
    if (hexblastData) {
      // Hexblast can detonate the Curse as soon as it applies, without waiting for its bonus at half expiry
      const wait = Math.max(1 / hexblastData.Speed, curseOutput.CurseDelay ?? 0);
      rate = 1 / (1 / castRate + wait);
      lines = [s_format('1 / (%.2f + %.2f) ^8(%s cast time, then Hexblast once the curse applies)', 1 / castRate, wait, curseName)];
    }
  }
  if (mode === 'replacement') {
    actor.mainSkill!.skillModList.NewMod('UsesCurseOverlaps', 'FLAG', true, 'Config');
    const overlaps = Math.max(env.player.modDB.Sum('BASE', undefined, 'Multiplier:CurseOverlaps'), 1);
    if (overlaps > 1) {
      rate = rate * overlaps;
      lines.push(s_format('x %d ^8(curse overlaps)', overlaps));
    }
  }
  return [rate, lines] as const;
}

// Doedre's Undoing. Each active Cursed Ground area spawns a frog
export function frogRate(env: Env, actor: Actor, sourceData: CachedSkillData): readonly [number, string[]] {
  const curse: ActiveSkill = sourceData.ActiveSkill;
  const curseData = curse.skillData;
  const castRate: number = sourceData.Speed;
  const areas = (1 + 2 * (curseData.spellCascadesPerSide ?? 0)) * (sourceData.Env.player.output.Repeats ?? 1);
  const limit = (curseData.curseZoneLimit ?? 1) + curse.skillModList.Sum('BASE', curse.skillCfg, 'SkillLimit');
  const activeAreas = Math.min(castRate * areas * (sourceData.Env.player.output.Duration ?? 0), limit);
  const interval = actor.mainSkill!.skillModList.Sum('BASE', actor.mainSkill!.skillCfg, 'ToadSpawnInterval') / 1000;
  return [interval > 0 ? activeAreas / interval : 0, [
    s_format('min(%.2f x %d x %.2fs, %d) ^8(active Cursed Ground areas: cast rate x areas per cast x duration, limit)', castRate, areas, sourceData.Env.player.output.Duration ?? 0, limit),
    s_format('/ %.2fs ^8(Frog spawn interval)', interval),
  ]] as const;
}

export const elementalExpressionAttributes: Record<string, string | undefined> = {
  'Fiery Explosion': 'Str',
  'Icy Wave': 'Int',
  'Arcing Bolt': 'Dex',
};

// Assume full releases against a single target sustained by one skill at a time.
export function plagueBearer(env: Env, actor: Actor) {
  const nova = actor.mainSkill!, output = actor.output;
  const capacity = actor.modDB.Sum('BASE', undefined, 'PlagueBearerMaxDamage');
  const percent = actor.modDB.Sum('BASE', undefined, 'PlagueBearerStorageRate');
  let bestDPS = 0, source: ActiveSkill | undefined;
  if (capacity > 0 && percent > 0) {
    for (const skill of env.player.activeSkillList!) {
      if (skill.activeEffect.grantedEffect.id !== 'PlagueBearerNovaPlayer' && isHitSource(env, skill, undefined, true)) {
        const cached = getSourceData(env, skill);
        const dps: number = cached ? cached.Env.player.output.PoisonDPSUnmitigated ?? 0 : 0;
        if (dps > bestDPS) {
          bestDPS = dps;
          source = skill;
        }
      }
    }
  }
  output.PlagueBearerStored = source ? capacity : 0;
  output.PlagueBearerStorage = bestDPS * percent / 100;
  nova.skillData.unscalableDamage = true;
  nova.skillData.PhysicalMin = output.PlagueBearerStored;
  nova.skillData.PhysicalMax = output.PlagueBearerStored;
  if (!source) {
    nova.infoMessage = 'No active poison source for Plague Bearer';
    return;
  }
  const name = getActiveSkillDisplayName(source);
  nova.infoMessage = 'Plague Bearer source: ' + name;
  output.PlagueBearerChargeTime = capacity / output.PlagueBearerStorage;
  nova.skillModList.NewMod('AreaOfEffect', 'MORE', nova.skillData.areaPerStoredPercent * 100, nova.activeEffect.grantedEffect.modSource);
  if (actor.breakdown) {
    actor.breakdown.PlagueBearerStorage = [
      'Strongest poison source on one target: ' + name,
      s_format('%.2f ^8(poison DPS before mitigation)', bestDPS),
      s_format('x %g%% ^8(stored per second)', percent),
      s_format('= %.2f', output.PlagueBearerStorage),
    ];
    actor.breakdown.PlagueBearerChargeTime = [
      s_format('%d ^8(maximum stored damage)', capacity),
      s_format('/ %.2f ^8(damage stored per second)', output.PlagueBearerStorage),
      s_format('= %.2fs ^8(time to fully charge)', output.PlagueBearerChargeTime),
    ];
  }
}

export const configTable: Record<string, TriggerConfig | undefined> = {
  PlagueBearerNovaPlayer: { triggerHandler: plagueBearer },
  // Unless the wording excludes them, triggered skills can trigger these. Energy can't be gained from triggered skills
  // Invoker
  ElementalExpressionTriggeredPlayer: {
    comparer: critComparer,
    sourceCond: isMeleeAttack,
    allowTriggered: true,
    // Each Elemental Expression effect has a chance proportional to its attribute
    rateMult: (env, actor) => {
      const activeEffect = actor.mainSkill!.activeEffect;
      const statSet = (env.mode === 'CALCS' && activeEffect.statSetCalcs.statSet) || activeEffect.statSet.statSet;
      const attribute = statSet ? elementalExpressionAttributes[statSet.label] : undefined;
      if (attribute) {
        const output = actor.output;
        const total = (output.Str ?? 0) + (output.Dex ?? 0) + (output.Int ?? 0);
        return [total > 0 ? (output[attribute] ?? 0) / total : 1 / 3, s_format('%s chance, %s / total attributes', statSet.label, attribute)] as const;
      }
      return [];
    },
  },
  // Stormweaver. There is no storm limit, so storms keep hitting for their whole duration and overlap
  ElementalStormPlayer: { comparer: elementalCritComparer, sourceCond: isSpell, triggerOverlapsDuration: true, allowTriggered: true },
  // Martial Artist. Critical Hits with other Skills
  HollowResonancePlayer: { comparer: critComparer, allowTriggered: true },
  // Assumes the Buff is active
  RainOfBladesTriggeredPlayer: { sourceCond: isProjectileAttack, allowTriggered: true },
  // Unique items
  UniqueBreachLightningBoltPlayer: { comparer: critComparer, allowTriggered: true },
  UniqueDuskVigilTriggeredBlazingClusterPlayer: { sourceCond: isSpell, triggerOnUse: true, allowTriggered: true },
  UniqueEarthboundTriggeredSparkPlayer: { assumingEveryHitKills: true, chanceFromMods: true, allowTriggered: true },
  // Support gems
  TriggeredManaFlarePlayer: { fromSupport: true, sourceCond: isSpell, comparer: critComparer },
  TriggeredManaFlareAttackPlayer: { fromSupport: true, sourceCond: isAttack, comparer: critComparer },
  // Sevira's Devotion. Attack Hits
  TriggeredBloodNovaPlayer: { fromSupport: true, sourceCond: isAttack, allowTriggered: true },
  // Impending Doom. Curses you cast yourself trigger it when the Cursed enemy is killed
  DoomBlastPlayer: { fromSupport: true, triggerOnUse: true, assumingEveryHitKills: true },
  // Imminent Doom. Curses you cast yourself trigger it when they are removed
  DoomBlastPlayerTwo: { fromSupport: true, triggerOnUse: true, sourceRate: doomBlastRate },
  ChaosFrogExplosionPlayer: { fromSupport: true, triggerOnUse: true, sourceRate: frogRate },
  // On each enemy Cursed or in the Warcry's area, assuming a single enemy
  TriggeredDecayingHexPlayer: { fromSupport: true, triggerOnUse: true, allowTriggered: true },
  TriggeredCorruptingCryPlayer: { fromSupport: true, triggerOnUse: true, allowTriggered: true },
  TriggeredCorruptingCryTwoPlayer: { fromSupport: true, triggerOnUse: true, allowTriggered: true },
  TriggeredCorruptingCryThreePlayer: { fromSupport: true, triggerOnUse: true, allowTriggered: true },
  // On killing an Ignited, Frozen, Pinned or Electrocuted enemy
  TriggeredFieryDeathPlayer: { fromSupport: true, assumingEveryHitKills: true, chanceFromMods: true, allowTriggered: true },
  TriggeredLightningDetonateDeadPlayer: { fromSupport: true, assumingEveryHitKills: true, chanceFromMods: true, allowTriggered: true },
  TriggeredSupportFrozenSpiteIceFragmentPlayer: { fromSupport: true, assumingEveryHitKills: true, chanceFromMods: true, allowTriggered: true },
  TriggeredBoneShrapnelPlayer: { fromSupport: true, assumingEveryHitKills: true, chanceFromMods: true, allowTriggered: true },
  // Melee Strike Skills you use yourself
  TriggeredVolcanicEruptionPlayer: { fromSupport: true, chanceFromMods: true },
  TriggeredFanTheFlamesPlayer: { fromSupport: true, sourceCond: isAttack, chanceFromMods: true, allowTriggered: true },
  TriggeredFanTheFlamesPlayerTwo: { fromSupport: true, sourceCond: isAttack, chanceFromMods: true, allowTriggered: true },
  TriggeredFanTheFlamesSpellPlayer: { fromSupport: true, sourceCond: isSpell, chanceFromMods: true, allowTriggered: true },
  TriggeredFanTheFlamesSpellPlayerTwo: { fromSupport: true, sourceCond: isSpell, chanceFromMods: true, allowTriggered: true },
  TriggeredBrambleslamPlayer: { fromSupport: true, triggerOnUse: true, allowTriggered: true },
  TriggeredCraterPlayer: { fromSupport: true, triggerOnUse: true, allowTriggered: true },
};

// Results of these skills depend on other skills, so they can't be cached by their own mods
export function hasTriggerConfig(skill: ActiveSkill): boolean {
  return configTable[skill.activeEffect.grantedEffect.id] !== undefined;
}

export function triggers(env: Env, actor: Actor | undefined) {
  if (!actor || getSkillFlags(env, actor.mainSkill!).disable) {
    return;
  }
  const mainSkill = actor.mainSkill!;
  const triggerConfig = configTable[mainSkill.activeEffect.grantedEffect.id];
  if (triggerConfig) {
    const handler = triggerConfig.triggerHandler ?? defaultTriggerHandler;
    handler(env, actor, triggerConfig);
    return;
  }
  // Only Energy based meta gems are handled here. Other triggers such as Blasphemy keep their own flags
  const triggeredBy = mainSkill.triggeredBy;
  if (!(triggeredBy && isTrue(mainSkill.skillData.energyPerCastTimeMs))) {
    return;
  }
  const config = metaGemConfigs[triggeredBy.grantedEffect.id];
  const metaSkill = findMetaGemSkill(env, actor);
  if (config && metaSkill) {
    metaGemTriggerHandler(env, actor, metaSkill, config);
  } else {
    const triggerName = metaSkill ? metaSkill.activeEffect.grantedEffect.name : triggeredBy.grantedEffect.name;
    assumeSelfCast(mainSkill, s_format('%s is not supported yet', triggerName));
  }
}
