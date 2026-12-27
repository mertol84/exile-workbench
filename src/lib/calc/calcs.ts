// Carries over Path of Building's Modules/Calcs.lua (lines 1-952) at commit cce19dded62c: the management of the calculation system.
// The LoadModule lines at its top are the imports below; calcs.breakdownModule is breakdownModule in calcBreakdown.ts, imported where it is used.
import { getActiveSkillDisplayName } from './calcActiveSkill.ts';
import { s_format } from './calcBreakdown.ts';
import { getActiveSkillCount } from './calcDefence/basics.ts';
import { getSkillBuffs } from './calcPerform/actor.ts';
import { perform } from './calcPerform/perform.ts';
import { initEnv } from './calcSetup/initEnv.ts';
import { canTriggerLivingBolt, hasTriggerConfig, isLivingLightningSkill } from './calcTriggers.ts';
import { GlobalCache, cacheSkillUUID, prettyPrintTable, tableDeepEquals } from './common.ts';
import { data } from './data.ts';
import { KeywordFlag, ModFlag } from './flags.ts';
import { ModList, formatTag } from './modStore.ts';
import type { Mod, Tag } from './modStore.ts';
import type { ActiveSkill, Actor, Env, Output } from './types.ts';

// The one cache lives in common.ts (Lua defines it in Data/Global.lua); calcTriggers.ts reads it from here.
export { GlobalCache } from './common.ts';

/** Lua treats everything but nil and false as true, 0 and "" included. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;
/** What Lua's ipairs gives for a modifier list, which is the list object itself there. */
const modsOf = (list: any): Mod[] => (list instanceof ModList ? list.list : list ?? []);
const ConPrintf = (format: string, ...args: any[]) => console.log(s_format(format, ...args));

/** Get the average value of a table -- note this is unused. Lua adds it to math as math.average. */
export function average(t: Record<string, any> | any[]): number {
  let sum = 0;
  let count = 0;
  for (const v of Object.values(t)) {
    if (typeof v === 'number') {
      sum = sum + v;
      count = count + 1;
    }
  }
  return (sum / count);
}

// The printing side of modLib and of ModDB:Print and ModList:Print, which modStore.ts leaves out; only infoDump needs it.
function formatFlags(flags: bigint, src: Record<string, bigint>): string {
  return Object.keys(src).filter((name) => (flags & src[name]) === src[name]).sort().join(',') || '-';
}
function formatValue(value: any): string {
  if (value === null || typeof value !== 'object') return String(value);
  const paramNames = Object.keys(value).filter((name) => name !== 'type').sort();
  if ('type' in value) paramNames.unshift('type');
  return `{${paramNames.map((name) => (name === 'mod' ? `${name}=[${formatMod(value[name])}]` : `${name}=${formatValue(value[name])}`)).join('/')}}`;
}
const formatTags = (tagList: Tag[]) => tagList.map(formatTag).join(',') || '-';
const formatMod = (mod: Mod): string => `${formatValue(mod.value)} = ${mod.name}|${mod.type}|${formatFlags(mod.flags, ModFlag)}|${formatFlags(mod.keywordFlags, KeywordFlag)}|${formatTags(mod.tags)}`;
function Print(store: any): void {
  if (store instanceof ModList) {
    for (const mod of store.list) {
      ConPrintf('%s|%s', formatMod(mod), mod.source ?? '?');
    }
    return;
  }
  ConPrintf('=== Modifiers ===');
  for (const modName of [...store.mods.keys()].sort()) {
    ConPrintf("'%s':", modName);
    for (const mod of store.mods.get(modName)) {
      ConPrintf('\t%s = %s|%s|%s|%s|%s', formatValue(mod.value), mod.type, formatFlags(mod.flags, ModFlag), formatFlags(mod.keywordFlags, KeywordFlag), formatTags(mod.tags), mod.source ?? '?');
    }
  }
  ConPrintf('=== Conditions ===');
  for (const name of Object.keys(store.conditions).filter((name) => truthy(store.conditions[name])).sort()) {
    ConPrintf('%s', name);
  }
  ConPrintf('=== Multipliers ===');
  for (const name of Object.keys(store.multipliers).filter((name) => store.multipliers[name] > 0).sort()) {
    ConPrintf('%s = %d', name, store.multipliers[name]);
  }
}

/** Print various tables to the console */
export function infoDump(env: Env): void {
  if (env.modDB.parent) {
    Print(env.modDB.parent);
  }
  Print(env.modDB);
  if (env.minion) {
    ConPrintf('=== Minion Mod DB ===');
    Print(env.minion.modDB);
  }
  ConPrintf('=== Enemy Mod DB ===');
  Print(env.enemyDB);
  const mainSkill: any = env.minion?.mainSkill ?? env.player.mainSkill;
  ConPrintf('=== Main Skill ===');
  for (const skillEffect of mainSkill.effectList) {
    ConPrintf('%s %d/%d', skillEffect.grantedEffect.name, skillEffect.level, skillEffect.quality);
  }
  ConPrintf('=== Main Skill Flags ===');
  ConPrintf('Mod: %s', formatFlags(mainSkill.skillCfg.flags, ModFlag));
  ConPrintf('Keyword: %s', formatFlags(mainSkill.skillCfg.keywordFlags, KeywordFlag));
  ConPrintf('=== Main Skill Mods ===');
  Print(mainSkill.skillModList.parent);
  Print(mainSkill.skillModList);
  ConPrintf('=== Main Skill Data ===');
  prettyPrintTable(mainSkill.skillData);
  ConPrintf('== Aux Skills ==');
  for (const [i, aux] of env.auxSkillList.entries()) {
    ConPrintf('Skill #%d:', i + 1);
    for (const skillEffect of aux.effectList) {
      ConPrintf('  %s %d/%d', skillEffect.grantedEffect.name, skillEffect.level, skillEffect.quality);
    }
  }
  ConPrintf('== Output Table ==');
  prettyPrintTable(env.player.output);
}

export interface CalcOverride {
  spec?: any;
  /** A set of passive nodes. Only keyed by node id for anointed nodes. */
  addNodes?: any;
  /** A set of passive nodes. Only keyed by node id for anointed nodes. */
  removeNodes?: any;
  /** The name of the replaced item slot */
  repSlotName?: string;
  repItem?: any;
  /** Item object used as a table key. */
  toggleFlask?: any;
  /** Item object used as a table key. */
  toggleCharm?: any;
  conditions?: string[];
  extraJewelFuncs?: any;
  weaponSet?: number;
  /** Counted from 1, as in the build file. */
  mainSocketGroup?: number;
  skipWeaponSetContexts?: boolean;
  [key: string]: any;
}
export type MiscCalculator = (override?: CalcOverride, useFullDPS?: boolean, fastCalcOptions?: Record<string, any>, skipEHP?: boolean) => Output;

/** Get calculator for other changes (adding/removing nodes, items, gems, etc) */
export function getMiscCalculator(build: any): readonly [MiscCalculator, Output] {
  // Run base calculation pass
  const [env, cachedPlayerDB, cachedEnemyDB, cachedMinionDB]: readonly any[] = initEnv(build, 'CALCULATOR');
  perform(env);
  // Capture per-skill Full DPS results and their input references during the base pass,
  // so accelerated calls can reuse results for skills whose inputs are unchanged
  const fullDPSStore: Record<string, any> = {};
  const fullDPS = calcFullDPS(build, 'CALCULATOR', {}, { cachedPlayerDB: cachedPlayerDB, cachedEnemyDB: cachedEnemyDB, cachedMinionDB: cachedMinionDB, env: undefined, fullDPSCache: { store: fullDPSStore, capture: true } });
  const usedFullDPS = fullDPS.skills.length > 0;
  if (usedFullDPS) {
    env.player.output.SkillDPS = fullDPS.skills;
    env.player.output.FullDPS = fullDPS.combinedDPS;
    env.player.output.FullDotDPS = fullDPS.TotalDotDPS;
  }
  let fastEnv: any;
  return [function (override, useFullDPS, fastCalcOptions, skipEHP) {
    if (fastCalcOptions) {
      if (truthy(fastCalcOptions.fullDPSOnly) && usedFullDPS && useFullDPS) {
        // The caller only reads the FullDPS roll-up (e.g. sorting gems by Full DPS), and
        // calcFullDPS builds its own environments, so the main-skill pass can be skipped entirely.
        // The base-pass cache store lets skills with unchanged inputs reuse their captured results.
        // It only tracks skill inputs, so it is only valid for in-place gem changes without an override
        const fullDPSCache = !override ? { store: fullDPSStore } : undefined;
        const fullDPS = calcFullDPS(build, 'CALCULATOR', override, { cachedPlayerDB: cachedPlayerDB, cachedEnemyDB: cachedEnemyDB, cachedMinionDB: cachedMinionDB, env: undefined, fullDPSCache: fullDPSCache });
        return { SkillDPS: fullDPS.skills, FullDPS: fullDPS.combinedDPS, FullDotDPS: fullDPS.TotalDotDPS };
      }
      // Accelerated pass for hot loops (e.g. gem dropdown DPS sorting): reuse the cached
      // DBs and environment so unchanged state (tree, items, requirements - per the
      // accelerate flags) is carried over instead of being rebuilt for every call.
      // The first call builds the reusable environment from scratch, like calcFullDPS does.
      const accelerate = fastEnv ? fastCalcOptions : undefined;
      fastEnv = (initEnv(build, 'CALCULATOR', override, { cachedPlayerDB: cachedPlayerDB, cachedEnemyDB: cachedEnemyDB, cachedMinionDB: cachedMinionDB, env: fastEnv, accelerate: accelerate }) as readonly any[])[0];
      fastEnv.override = override;
      fastEnv.triggerSourceCache = {};
      perform(fastEnv, fastCalcOptions.skipEHP);
      if (useFullDPS !== false && usedFullDPS) {
        const fullDPS = calcFullDPS(build, 'CALCULATOR', override, { cachedPlayerDB: cachedPlayerDB, cachedEnemyDB: cachedEnemyDB, cachedMinionDB: cachedMinionDB, env: undefined, triggerSourceCache: fastEnv.triggerSourceCache });
        fastEnv.player.output.SkillDPS = fullDPS.skills;
        fastEnv.player.output.FullDPS = fullDPS.combinedDPS;
        fastEnv.player.output.FullDotDPS = fullDPS.TotalDotDPS;
      }
      return fastEnv.player.output;
    }
    const [env, cachedPlayerDB2, cachedEnemyDB2, cachedMinionDB2]: readonly any[] = initEnv(build, 'CALCULATOR', override);
    env.triggerSourceCache = {};
    perform(env, skipEHP);
    if (useFullDPS !== false && usedFullDPS) {
      // prevent upcoming calculation from using Cached Data and thus forcing it to re-calculate new FullDPS roll-up
      // without this, FullDPS increase/decrease when for node/item/gem comparison would be all 0 as it would be comparing
      // A with A (due to cache reuse) instead of A with B
      const fullDPS = calcFullDPS(build, 'CALCULATOR', override, { cachedPlayerDB: cachedPlayerDB2, cachedEnemyDB: cachedEnemyDB2, cachedMinionDB: cachedMinionDB2, env: undefined, triggerSourceCache: env.triggerSourceCache });
      env.player.output.SkillDPS = fullDPS.skills;
      env.player.output.FullDPS = fullDPS.combinedDPS;
      env.player.output.FullDotDPS = fullDPS.TotalDotDPS;
    }
    return env.player.output;
  }, env.player.output] as const;
}

// Output fields harvested from each Full DPS calc pass; captured into plain snapshot
// tables so that cached passes can be merged identically to freshly computed ones
export const harvestFields = ['TotalDPS', 'BleedDPS', 'IgniteDPS', 'BurningGroundDPS', 'PoisonDPS', 'CausticGroundDPS', 'ImpaleDPS', 'DecayDPS', 'TotalDot', 'CullMultiplier'];
export function captureFields(output: Output): Record<string, any> {
  const captured: Record<string, any> = {};
  for (const field of harvestFields) {
    captured[field] = output[field];
  }
  if (truthy(output.GasCloudPoison)) {
    [captured.GasCloudPoisonDPS, captured.PoisonDPS] = [captured.PoisonDPS, undefined];
  } else if (truthy(output.NecroticPoison)) {
    [captured.NecroticPoisonDPS, captured.PoisonDPS] = [captured.PoisonDPS, undefined];
  }
  return captured;
}

export const mergeStatsSpec: { key: string; target: string; mode: 'max' | 'add' | 'cull'; scaled?: boolean }[] = [
  { key: 'BleedDPS', target: 'bleedDPS', mode: 'max' },
  { key: 'IgniteDPS', target: 'igniteDPS', mode: 'max' },
  { key: 'BurningGroundDPS', target: 'burningGroundDPS', mode: 'max' },
  { key: 'PoisonDPS', target: 'poisonDPS', mode: 'max' },
  { key: 'GasCloudPoisonDPS', target: 'gasCloudPoisonDPS', mode: 'max' },
  { key: 'NecroticPoisonDPS', target: 'necroticPoisonDPS', mode: 'add', scaled: true },
  { key: 'CausticGroundDPS', target: 'causticGroundDPS', mode: 'max' },
  { key: 'ImpaleDPS', target: 'impaleDPS', mode: 'add', scaled: true },
  { key: 'DecayDPS', target: 'decayDPS', mode: 'add' },
  { key: 'CullMultiplier', target: 'cullingMulti', mode: 'cull' },
];

/** Merge one captured calc pass into the Full DPS totals */
export function mergeFullDPSPass(fullDPS: Record<string, any>, sources: Record<string, any>, pass: { actors: any[] }): void {
  for (const actor of pass.actors) {
    const out = actor.out;
    if (truthy(out.TotalDPS) && out.TotalDPS > 0) {
      fullDPS.skills.push({ name: actor.name, dps: out.TotalDPS, count: actor.count, trigger: actor.trigger, skillPart: actor.skillPart });
      fullDPS.combinedDPS = fullDPS.combinedDPS + out.TotalDPS * actor.count;
    }
    for (const stat of mergeStatsSpec) {
      const value = out[stat.key];
      if (truthy(value)) {
        if (stat.mode === 'max') {
          if (value > fullDPS[stat.target]) {
            fullDPS[stat.target] = value;
            sources[stat.target] = actor.sourceName;
          }
        } else if (stat.mode === 'add') {
          if (value > 0) {
            fullDPS[stat.target] = fullDPS[stat.target] + value * (stat.scaled ? actor.count ?? 1 : 1);
          }
        } else if (stat.mode === 'cull' && value > 1 && value > fullDPS[stat.target]) {
          fullDPS[stat.target] = value;
        }
      }
    }
    if (truthy(out.TotalDot) && out.TotalDot > 0 && truthy(actor.dotScale)) {
      fullDPS.dotDPS = fullDPS.dotDPS + out.TotalDot * actor.dotScale;
    }
  }
}

// Tolerant modifier equality for the Full DPS input diff: mod tables are pointer-stable
// across initEnv calls within one build revision, except for a few mods constructed per
// pass (e.g. GemLevel, level-scaled support mods), which are compared structurally instead.
export function modsEqual(a: any, b: any): boolean {
  return a === b || (!!a && typeof a === 'object' && !!b && typeof b === 'object' && tableDeepEquals(a, b) && tableDeepEquals(b, a));
}
export function modListsEqual(refList: any, curList: any): boolean {
  const ref = modsOf(refList), cur = modsOf(curList);
  if (ref.length !== cur.length) {
    return false;
  }
  for (let i = 0; i < ref.length; i++) {
    if (!modsEqual(ref[i], cur[i])) {
      return false;
    }
  }
  return true;
}

// Capture the coupling surface of an environment: the state through which one skill's gems
// can influence other skills' results - buffs/auras/curses each skill provides (buffList)
// and exposure it can inflict. While this surface is unchanged, a skill whose own mod list
// is unchanged must produce unchanged results.
const exposureElements = ['Fire', 'Cold', 'Lightning', 'Chaos'];
export interface CouplingSurface { mods: Mod[]; meta: string[]; metaStr: string }
export function captureCouplingSurface(env: Env): CouplingSurface {
  const surface: CouplingSurface = { mods: [], meta: [], metaStr: '' };
  for (const skill of env.player.activeSkillList!) {
    const modList = skill.baseSkillModList;
    for (const buff of getSkillBuffs(env, skill, modList) as any[]) {
      surface.meta.push(String(buff.type ?? 'nil') + '/' + String(buff.name ?? 'nil') + (truthy(buff.remnantsAffectAllies) ? '/allyRemnants' : ''));
      for (const mod of modsOf(buff.modList)) {
        surface.mods.push(mod);
      }
    }
    if (modList) {
      if (modList.HasMod('FLAG', undefined, 'InflictExposure')) {
        surface.meta.push('expoFlag');
      }
      for (const element of exposureElements) {
        if (modList.HasMod('BASE', undefined, element + 'ExposureChance')) {
          surface.meta.push('expo' + element);
        }
      }
    }
  }
  surface.metaStr = surface.meta.join(';');
  return surface;
}
export function surfacesEqual(refSurface: CouplingSurface, curSurface: CouplingSurface): boolean {
  return refSurface.metaStr === curSurface.metaStr && modListsEqual(refSurface.mods, curSurface.mods);
}

export function getSocketGroupOverride(build: any, override: CalcOverride | undefined, socketGroup: any): CalcOverride {
  const skillOverride: CalcOverride = { ...(override ?? {}) };
  skillOverride.weaponSet = socketGroup.usingSkillSet;
  // isValueInArray, counted from 1 because build.mainSocketGroup is
  const index = build.skillsTab.socketGroupList.indexOf(socketGroup);
  skillOverride.mainSocketGroup = index >= 0 ? index + 1 : undefined;
  return skillOverride;
}

export function findActiveSkillInEnv(env: Env, sourceSkill: ActiveSkill): ActiveSkill | undefined {
  for (const candidate of env.player.activeSkillList!) {
    if (candidate.socketGroup === sourceSkill.socketGroup && candidate.activeEffect.srcInstance === sourceSkill.activeEffect.srcInstance
      && candidate.activeEffect.grantedEffect.id === sourceSkill.activeEffect.grantedEffect.id) {
      return candidate;
    }
  }
  return undefined;
}

export function calcFullDPS(build: any, mode: string, override?: CalcOverride, specEnv?: Record<string, any>): Record<string, any> {
  let [fullEnv, cachedPlayerDB, cachedEnemyDB, cachedMinionDB]: readonly any[] = initEnv(build, mode, override, specEnv);
  fullEnv.triggerSourceCache = mode === 'CALCULATOR' ? (specEnv?.triggerSourceCache ?? {}) : undefined;
  let usedEnv: any = undefined;
  // Optional per-skill result cache driven by input diffing (specEnv.fullDPSCache):
  // with capture set, each skill's harvested results are stored in the cache store along
  // with its input references (own mod list + the env's coupling surface); on later calls,
  // a skill whose references are unchanged merges its cached results instead of recalculating
  const fullDPSCache = specEnv?.fullDPSCache;
  const cacheStore = fullDPSCache?.store;
  let surfaceSame = false;
  if (cacheStore) {
    const curSurface = captureCouplingSurface(fullEnv);
    if (fullDPSCache.capture) {
      cacheStore.snapshots = {};
      cacheStore.refs = {};
      cacheStore.surface = curSurface;
    } else {
      surfaceSame = cacheStore.surface !== undefined && surfacesEqual(cacheStore.surface, curSurface);
    }
  }

  const fullDPS: Record<string, any> = {
    combinedDPS: 0,
    TotalDotDPS: 0,
    skills: [],
    poisonDPS: 0,
    gasCloudPoisonDPS: 0,
    necroticPoisonDPS: 0,
    causticGroundDPS: 0,
    impaleDPS: 0,
    igniteDPS: 0,
    burningGroundDPS: 0,
    bleedDPS: 0,
    decayDPS: 0,
    dotDPS: 0,
    cullingMulti: 0,
  };


  const sources: Record<string, any> = {};
  const initialWeaponSet = fullEnv.weaponSet;
  const initialActiveSkillList: ActiveSkill[] = fullEnv.player.activeSkillList;

  for (const [activeSkillIndex, sourceSkill] of initialActiveSkillList.entries()) {
    let activeSkill: ActiveSkill = sourceSkill;
    if (activeSkill.socketGroup && truthy(activeSkill.socketGroup.includeInFullDPS)) {
      let skillEnv: any = fullEnv;
      const groupSet = activeSkill.socketGroup.usingSkillSet;
      const crossSetSkill = groupSet !== initialWeaponSet;
      if (groupSet !== fullEnv.weaponSet) {
        skillEnv = fullEnv.weaponSetEnvs?.[groupSet];
        if (!skillEnv) {
          skillEnv = (initEnv(build, mode, getSocketGroupOverride(build, override, activeSkill.socketGroup)) as readonly any[])[0];
        }
        skillEnv.triggerSourceCache = fullEnv.triggerSourceCache;
      }
      activeSkill = findActiveSkillInEnv(skillEnv, sourceSkill) ?? activeSkill;
      const livingLightning = truthy(isLivingLightningSkill(activeSkill));
      const uuid = cacheStore ? cacheSkillUUID(activeSkill, skillEnv) : undefined;
      const canCacheSkill = !crossSetSkill && !livingLightning && !(truthy(activeSkill.triggeredBy) || truthy(activeSkill.skillData.triggered) || truthy(hasTriggerConfig(activeSkill)));
      let cachedPasses: any[] | undefined;
      if (canCacheSkill && surfaceSame && activeSkill.baseSkillModList) {
        const ref = cacheStore.refs[uuid!];
        if (ref && cacheStore.snapshots[uuid!] && modListsEqual(ref, activeSkill.baseSkillModList)) {
          cachedPasses = cacheStore.snapshots[uuid!];
        }
      }
      let activeSkillCount: any, enabled: any;
      if (!cachedPasses) {
        [activeSkillCount, enabled] = getActiveSkillCount(activeSkill) as readonly any[];
        // Source lookups exclude the skill being evaluated to prevent trigger loops.
        skillEnv.player.mainSkill = activeSkill;
      }
      if (cachedPasses) {
        // This skill's own mod list and the coupling surface are unchanged since the
        // capture pass, so its results cannot have changed: merge the cached passes
        for (const pass of cachedPasses) {
          mergeFullDPSPass(fullDPS, sources, pass);
        }
      } else if (truthy(enabled) && (!livingLightning || truthy(canTriggerLivingBolt(skillEnv, activeSkill)))) {
        let ownRef: Mod[] | undefined;
        if (canCacheSkill && cacheStore && fullDPSCache.capture && activeSkill.baseSkillModList) {
          // Reference the skill's pre-perform mod list for later input diffing
          ownRef = [...modsOf(activeSkill.baseSkillModList)];
        }
        perform(skillEnv, true);
        usedEnv = skillEnv;
        // Capture this pass's results into a plain snapshot, then merge it into the totals;
        // the snapshot lets later calls reuse the results when this skill's inputs are unchanged
        const skillName = getActiveSkillDisplayName(activeSkill);
        const dotCanStack = truthy(activeSkill.activeEffect.statSet.skillFlags.DotCanStack);
        const pass: { actors: any[] } = { actors: [] };
        let minionOut: Record<string, any> | undefined;
        if (activeSkill.minion || usedEnv.minion) {
          minionOut = captureFields(usedEnv.minion.output);
          const minionNamePrefix = activeSkill.minion ? activeSkill.minion.minionData.name + ': ' : usedEnv.minion ? usedEnv.minion.minionData.name + ': ' : '';
          pass.actors.push({
            out: minionOut,
            name: skillName,
            count: activeSkillCount,
            trigger: activeSkill.infoTrigger,
            skillPart: minionNamePrefix + activeSkill.skillPartName,
            sourceName: skillName,
            dotScale: 1,
          });
          // This is a fix to prevent Absolution spell hit from being counted multiple times when increasing minions count
          if (activeSkill.activeEffect.grantedEffect.name === 'Absolution' && skillEnv.modDB.Flag(undefined, 'Condition:AbsolutionSkillDamageCountedOnce')) {
            activeSkillCount = 1;
            activeSkill.infoMessage2 = 'Skill Damage';
          }
        }

        const playerOut = captureFields(usedEnv.player.output);
        const minionContributed = minionOut !== undefined && truthy(minionOut.TotalDPS) && minionOut.TotalDPS > 0;
        pass.actors.push({
          out: playerOut,
          name: skillName,
          count: activeSkillCount,
          trigger: activeSkill.infoTrigger,
          skillPart: minionContributed ? activeSkill.infoMessage2 ?? activeSkill.skillPartName : activeSkill.skillPartName,
          sourceName: skillName,
          dotScale: dotCanStack ? activeSkillCount ?? 1 : 1,
        });
        mergeFullDPSPass(fullDPS, sources, pass);
        if (cacheStore && fullDPSCache.capture && ownRef) {
          cacheStore.snapshots[uuid!] = [pass];
          cacheStore.refs[uuid!] = ownRef;
        }

        let nextSkill: ActiveSkill | undefined;
        for (let nextIndex = activeSkillIndex + 1; nextIndex < initialActiveSkillList.length; nextIndex++) {
          const candidate = initialActiveSkillList[nextIndex];
          if (candidate.socketGroup && truthy(candidate.socketGroup.includeInFullDPS)) {
            nextSkill = candidate;
            break;
          }
        }
        if (nextSkill) {
          if ((skillEnv !== fullEnv && fullEnv.weaponSetEnvs) || nextSkill.socketGroup.usingSkillSet !== fullEnv.weaponSet) {
            // Per-set databases cannot be reused across a set transition, and a pass on
            // the paired environment leaves its database dirty for the composed skill list.
            [fullEnv, cachedPlayerDB, cachedEnemyDB, cachedMinionDB] = initEnv(build, mode, getSocketGroupOverride(build, override, nextSkill.socketGroup)) as readonly any[];
          } else {
            const accelerationTbl = {
              nodeAlloc: true,
              requirementsItems: true,
              requirementsGems: true,
              skills: true,
              everything: true,
            };
            [fullEnv] = initEnv(build, mode, override, { cachedPlayerDB: cachedPlayerDB, cachedEnemyDB: cachedEnemyDB, cachedMinionDB: cachedMinionDB, env: fullEnv, accelerate: accelerationTbl }) as readonly any[];
          }
        }
      }
    }
  }

  // Re-Add ailment DPS components
  fullDPS.TotalDotDPS = 0;
  if (fullDPS.bleedDPS > 0) {
    fullDPS.skills.push({ name: 'Best Bleed DPS', dps: fullDPS.bleedDPS, count: 1, source: sources.bleedDPS ?? '' });
    fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.bleedDPS;
  }
  if (fullDPS.igniteDPS > 0) {
    fullDPS.skills.push({ name: 'Best Ignite DPS', dps: fullDPS.igniteDPS, count: 1, source: sources.igniteDPS ?? '' });
    fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.igniteDPS;
  }
  if (fullDPS.burningGroundDPS > 0) {
    fullDPS.skills.push({ name: 'Best Burning Ground DPS', dps: fullDPS.burningGroundDPS, count: 1, source: sources.burningGroundDPS ?? '' });
    fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.burningGroundDPS;
  }
  if (fullDPS.poisonDPS > 0) {
    fullDPS.skills.push({ name: 'Best Poison DPS', dps: fullDPS.poisonDPS, count: 1, source: sources.poisonDPS ?? '' });
    fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.poisonDPS;
  }
  if (fullDPS.gasCloudPoisonDPS > 0) {
    fullDPS.skills.push({ name: 'Best Gas Cloud DPS', dps: fullDPS.gasCloudPoisonDPS, count: 1, source: sources.gasCloudPoisonDPS });
    fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.gasCloudPoisonDPS;
  }
  if (fullDPS.necroticPoisonDPS > 0) {
    fullDPS.skills.push({ name: 'Necrotic Poison DPS', dps: fullDPS.necroticPoisonDPS, count: 1 });
    fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.necroticPoisonDPS;
  }
  if (fullDPS.causticGroundDPS > 0) {
    fullDPS.skills.push({ name: 'Best Caustic Ground DPS', dps: fullDPS.causticGroundDPS, count: 1, source: sources.causticGroundDPS ?? '' });
    fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.causticGroundDPS;
  }
  if (fullDPS.impaleDPS > 0) {
    fullDPS.skills.push({ name: 'Full Impale DPS', dps: fullDPS.impaleDPS, count: 1 });
    fullDPS.combinedDPS = fullDPS.combinedDPS + fullDPS.impaleDPS;
  }
  if (fullDPS.decayDPS > 0) {
    fullDPS.skills.push({ name: 'Full Decay DPS', dps: fullDPS.decayDPS, count: 1 });
    fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.decayDPS;
  }
  if (fullDPS.dotDPS > 0) {
    fullDPS.skills.push({ name: 'Full DoT DPS', dps: fullDPS.dotDPS, count: 1 });
    fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.dotDPS;
  }
  fullDPS.TotalDotDPS = Math.min(fullDPS.TotalDotDPS, data.misc.DotDpsCap);
  fullDPS.combinedDPS = fullDPS.combinedDPS + fullDPS.TotalDotDPS;
  if (fullDPS.cullingMulti > 0) {
    fullDPS.cullingDPS = fullDPS.combinedDPS * (fullDPS.cullingMulti - 1);
    fullDPS.skills.push({ name: 'Full Culling DPS', dps: fullDPS.cullingDPS, count: 1 });
    fullDPS.combinedDPS = fullDPS.combinedDPS + fullDPS.cullingDPS;
  }

  return fullDPS;
}

/** Process active skill */
export function buildActiveSkill(env: Env, mode: string, skill: ActiveSkill, targetUUID?: string, limitedProcessingFlags?: Record<string, any>): void {
  const socketGroup = skill.socketGroup;
  const skillOverride = socketGroup ? getSocketGroupOverride(env.build, env.override, socketGroup) : env.override;
  const [fullEnv]: readonly any[] = initEnv(env.build, mode, skillOverride);
  fullEnv.buildBreakdown = false;

  // env.limitedSkills contains a map of uuids that should be limited in calculation
  // this is in order to prevent infinite recursion loops
  fullEnv.limitedSkills = fullEnv.limitedSkills ?? {};
  for (const uuid of Object.keys(env.limitedSkills ?? {})) {
    fullEnv.limitedSkills[uuid] = true;
  }
  for (const uuid of Object.keys(limitedProcessingFlags ?? {})) {
    fullEnv.limitedSkills[uuid] = true;
  }

  targetUUID = targetUUID ?? cacheSkillUUID(skill, env);
  for (const activeSkill of fullEnv.player.activeSkillList) {
    const activeSkillUUID = cacheSkillUUID(activeSkill, fullEnv);
    if (activeSkillUUID === targetUUID) {
      fullEnv.player.mainSkill = activeSkill;
      perform(fullEnv, true);
      return;
    }
  }
  console.log('[calcs.buildActiveSkill] Failed to process skill: ' + skill.activeEffect.grantedEffect.name);
}

/** Build output for display in the side bar or calcs tab */
export function buildOutput(build: any, mode: string): Env {
  // Build output for selected main skill
  const [env, cachedPlayerDB, cachedEnemyDB, cachedMinionDB]: readonly any[] = initEnv(build, mode);
  perform(env);

  const output: Output = env.player.output;
  const cachedData: Record<string, any> = GlobalCache.cachedData;

  // Build output across all skills added to FullDPS skills
  const fullDPS = calcFullDPS(build, 'CALCULATOR', {}, { cachedPlayerDB: cachedPlayerDB, cachedEnemyDB: cachedEnemyDB, cachedMinionDB: cachedMinionDB, env: undefined });

  // Add Full DPS data to main `env`
  env.player.output.SkillDPS = fullDPS.skills;
  env.player.output.FullDPS = fullDPS.combinedDPS;
  env.player.output.FullDotDPS = fullDPS.TotalDotDPS;

  if (mode === 'MAIN') {
    for (const skill of env.player.activeSkillList as ActiveSkill[]) {
      const uuid = cacheSkillUUID(skill, env);
      const group = skill.socketGroup;
      // Bare default attacks in the other set need no cost calculation until inspected.
      const deferred = group && group.source === 'Default Attack' && group.gemList.length === 1
        && !truthy(group.includeInFullDPS) && group.usingSkillSet !== env.weaponSet;
      if (!deferred && !cachedData[mode][uuid]) {
        buildActiveSkill(env, mode, skill, uuid);
      }
      if (cachedData[mode][uuid] && (!skill.triggeredBy || skill.triggeredBy.grantedEffect.id !== 'SupportBlasphemyPlayer')) {
        output.EnergyShieldProtectsMana = env.modDB.Flag(undefined, 'EnergyShieldProtectsMana');
        for (const [pool, costResource] of Object.entries({ LifeUnreserved: 'LifeCost', ManaUnreserved: 'ManaCost', Rage: 'RageCost', Ward: 'WardCost', EnergyShield: 'ESCost' })) {
          const cachedCost = cachedData[mode][uuid].Env.player.output[costResource];
          if (truthy(cachedCost)) {
            const totalPool = (output.EnergyShieldProtectsMana && costResource === 'ManaCost' ? output['EnergyShield'] ?? 0 : 0) + (output[pool] ?? 0);
            if (totalPool < cachedCost) {
              const rawPool = pool.replace(/Unreserved$/, '');
              const reservation = cachedData[mode][uuid].Env.player.mainSkill?.skillData[rawPool + 'ReservedPercent'];
              // Skill has both cost and reservation check if there's available pool for raw cost before reservation
              if (!truthy(reservation) || (truthy(reservation) && (totalPool + Math.ceil((output[rawPool] ?? 0) * reservation / 100)) < cachedCost)) {
                if (env.player.mainSkill && env.player.mainSkill.activeEffect.grantedEffect.name === skill.activeEffect.grantedEffect.name) {
                  output[costResource + 'Warning'] = true;
                }
                output[costResource + 'WarningList'] = output[costResource + 'WarningList'] ?? [];
                output[costResource + 'WarningList'].push(skill.activeEffect.grantedEffect.name);
              }
            }
            output.EternalLifeWarning = output.EternalLifeWarning || (env.modDB.Flag(undefined, 'EternalLife') && costResource === 'LifeCost' && cachedCost > 0 && output.EnergyShieldRecoveryCap > 0);
          }
        }
        for (const [pool, costResource] of Object.entries({ LifeUnreservedPercent: 'LifePercentCost', ManaUnreservedPercent: 'ManaPercentCost' })) {
          const cachedCost = cachedData[mode][uuid].Env.player.output[costResource];
          if (truthy(cachedCost)) {
            if ((output[pool] ?? 0) < cachedCost) {
              output[costResource + 'PercentCostWarningList'] = output[costResource + 'PercentCostWarningList'] ?? [];
              output[costResource + 'PercentCostWarningList'].push(skill.activeEffect.grantedEffect.name);
            }
          }
        }
      }
    }

    output.ExtraPoints = env.modDB.Sum('BASE', undefined, 'ExtraPoints');
    output.WeaponSetPassivePoints = env.modDB.Sum('BASE', undefined, 'WeaponSetPassivePoints');
    output.PassivePointsToWeaponSetPoints = env.modDB.Sum('BASE', undefined, 'PassivePointsToWeaponSetPoints');

    const specCfg = {
      source: 'Tree',
    };
    output['Spec:LifeInc'] = env.modDB.Sum('INC', undefined, 'Life');
    output['Spec:ManaInc'] = env.modDB.Sum('INC', specCfg, 'Mana');
    output['Spec:ArmourInc'] = env.modDB.Sum('INC', specCfg, 'Armour', 'ArmourAndEvasion');
    output['Spec:EvasionInc'] = env.modDB.Sum('INC', specCfg, 'Evasion', 'ArmourAndEvasion');
    output['Spec:EnergyShieldInc'] = env.modDB.Sum('INC', specCfg, 'EnergyShield');

    env.skillsUsed = {};
    for (const activeSkill of env.player.activeSkillList) {
      for (const skillEffect of activeSkill.effectList) {
        env.skillsUsed[skillEffect.grantedEffect.name] = true;
      }
      if (activeSkill.minion && activeSkill.minion.activeSkillList) {
        for (const minionSkill of activeSkill.minion.activeSkillList) {
          env.skillsUsed[minionSkill.activeEffect.grantedEffect.id] = true;
        }
      }
    }

    env.conditionsUsed = {};
    env.enemyConditionsUsed = {};
    env.minionConditionsUsed = {};
    env.multipliersUsed = {};
    env.enemyMultipliersUsed = {};
    env.perStatsUsed = {};
    env.enemyPerStatsUsed = {};
    env.tagTypesUsed = {};
    env.modsUsed = {};
    const addTo = function (out: Record<string, Mod[]>, name: string, mod: Mod) {
      // Do not count Base mods as mods being actually used as they are only used as descriptors for mods
      if (mod.source === 'Base') {
        return;
      }
      if (!out[name]) {
        out[name] = [];
      }
      out[name].push(mod);
    };
    const addVarTag = function (out: Record<string, Mod[]>, tag: Tag, mod: Mod) {
      if (tag.varList) {
        for (const name of Object.values(tag.varList) as string[]) {
          addTo(out, name, mod);
        }
      } else {
        addTo(out, tag.var, mod);
      }
    };
    const addStatTag = function (out: Record<string, Mod[]>, tag: Tag, mod: Mod) {
      if (tag.varList) {
        for (const name of Object.values(tag.statList) as string[]) {
          addTo(out, name, mod);
        }
      } else if (tag.stat) {
        addTo(out, tag.stat, mod);
      }
    };
    const addModTags = function (actor: Actor | undefined, mod: Mod) {
      addTo(env.modsUsed, mod.name, mod);

      // Imply enemy conditionals based on damage type
      // Needed to preemptively show config options for elemental ailments
      for (const [dmgType, conditions] of [[/[fi][ig][rn][ei]t?e?/, ['Ignited', 'Burning']], [/[cf][or][le][de]z?e?/, ['Frozen']]] as [RegExp, string[]][]) {
        if (dmgType.test(mod.name.toLowerCase())) {
          for (const name of conditions) {
            addTo(env.enemyConditionsUsed, name, mod);
          }
        }
      }

      for (const tag of mod.tags) {
        addTo(env.tagTypesUsed, tag.type, mod);
        if (tag.type === 'IgnoreCond') {
          break;
        } else if (tag.type === 'Condition') {
          if (actor === env.player) {
            addVarTag(env.conditionsUsed, tag, mod);
          } else {
            addVarTag(env.minionConditionsUsed, tag, mod);
          }
        } else if (tag.type === 'ActorCondition' && tag.var) {
          if (tag.actor === 'enemy') {
            addTo(env.enemyConditionsUsed, tag.var, mod);
          } else {
            addTo(env.conditionsUsed, tag.var, mod);
          }
        } else if (tag.type === 'Multiplier' || tag.type === 'MultiplierThreshold') {
          if (!tag.actor) {
            if (actor === env.player) {
              addVarTag(env.multipliersUsed, tag, mod);
            }
          } else if (tag.actor === 'enemy') {
            addVarTag(env.enemyMultipliersUsed, tag, mod);
          }
        } else if (tag.type === 'PerStat' || tag.type === 'StatThreshold') {
          if (!tag.actor) {
            if (actor === env.player) {
              addStatTag(env.perStatsUsed, tag, mod);
            }
          } else if (tag.actor === 'enemy') {
            addStatTag(env.enemyPerStatsUsed, tag, mod);
          }
        }
      }
    };
    for (const actor of env.minion ? [env.player, env.minion] : [env.player]) {
      for (const modList of actor.modDB.mods.values() as Iterable<Mod[]>) {
        for (const mod of modList) {
          addModTags(actor, mod);
        }
      }
    }
    for (const activeSkill of env.player.activeSkillList) {
      for (const mod of modsOf(activeSkill.baseSkillModList)) {
        addModTags(env.player, mod);
      }
      for (const mod of modsOf(activeSkill.skillModList)) {
        addTo(env.modsUsed, mod.name, mod);
        for (const tag of mod.tags) {
          addTo(env.tagTypesUsed, tag.type, mod);
        }
      }
      if (activeSkill.minion && activeSkill.minion.activeSkillList) {
        for (const minionSkill of activeSkill.minion.activeSkillList) {
          for (const mod of modsOf(minionSkill.baseSkillModList)) {
            addModTags(env.minion, mod);
          }
        }
      }
    }
    for (const modList of env.enemyDB.mods.values() as Iterable<Mod[]>) {
      for (const mod of modList) {
        for (const tag of mod.tags) {
          if (tag.type === 'IgnoreCond') {
            break;
          } else if (tag.type === 'Condition') {
            addVarTag(env.enemyConditionsUsed, tag, mod);
          } else if (tag.type === 'ActorCondition' && tag.var) {
            if (tag.actor === 'enemy' || tag.actor === 'player') {
              addTo(env.conditionsUsed, tag.var, mod);
            } else {
              addTo(env.enemyConditionsUsed, tag.var, mod);
            }
          } else if (tag.type === 'Multiplier' || tag.type === 'MultiplierThreshold') {
            if (!tag.actor) {
              addVarTag(env.enemyMultipliersUsed, tag, mod);
            } else if (tag.actor === 'enemy' || tag.actor === 'player') {
              addVarTag(env.multipliersUsed, tag, mod);
            }
          }
        }
      }
    }
  } else if (mode === 'CALCS') {
    const buffList: string[] = [];
    const combatList: string[] = [];
    const curseList: string[] = [];
    if (output.PowerCharges > 0) {
      combatList.push(s_format('%d Power Charges', output.PowerCharges));
    }
    if (output.AbsorptionCharges > 0) {
      combatList.push(s_format('%d Absorption Charges', output.AbsorptionCharges));
    }
    if (output.FrenzyCharges > 0) {
      combatList.push(s_format('%d Frenzy Charges', output.FrenzyCharges));
    }
    if (output.AfflictionCharges > 0) {
      combatList.push(s_format('%d Affliction Charges', output.AfflictionCharges));
    }
    if (output.EnduranceCharges > 0) {
      combatList.push(s_format('%d Endurance Charges', output.EnduranceCharges));
    }
    if (output.BrutalCharges > 0) {
      combatList.push(s_format('%d Brutal Charges', output.BrutalCharges));
    }
    if (output.SiphoningCharges > 0) {
      combatList.push(s_format('%d Siphoning Charges', output.SiphoningCharges));
    }
    if (output.ChallengerCharges > 0) {
      combatList.push(s_format('%d Challenger Charges', output.ChallengerCharges));
    }
    if (output.BlitzCharges > 0) {
      combatList.push(s_format('%d Blitz Charges', output.BlitzCharges));
    }
    if (build.calcsTab.mainEnv.multipliersUsed['InspirationCharge']) {
      combatList.push(s_format('%d Inspiration Charges', output.InspirationCharges));
    }
    if (output.GhostShrouds > 0) {
      combatList.push(s_format('%d Ghost Shrouds', output.GhostShrouds));
    }
    if (output.CrabBarriers > 0) {
      combatList.push(s_format('%d Crab Barriers', output.CrabBarriers));
    }
    if (build.calcsTab.mainEnv.multipliersUsed['BloodCharge']) {
      combatList.push(s_format('%d Blood Charges', output.BloodCharges));
    }
    if (build.calcsTab.mainEnv.multipliersUsed['SpiritCharge']) {
      combatList.push(s_format('%d Spirit Charges', output.SpiritCharges));
    }
    if (env.player.mainSkill.baseSkillModList.Flag(undefined, 'Cruelty')) {
      combatList.push('Cruelty');
    }
    if (env.modDB.Flag(undefined, 'Fortify')) {
      combatList.push('Fortify');
    }
    if (env.modDB.Flag(undefined, 'Onslaught')) {
      combatList.push('Onslaught');
    }
    if (env.modDB.Flag(undefined, 'UnholyMight')) {
      combatList.push('Unholy Might');
    }
    if (env.modDB.Flag(undefined, 'ChaoticMight')) {
      combatList.push('Chaotic Might');
    }
    if (env.modDB.Flag(undefined, 'Bloodwell')) {
      combatList.push('Bloodwell');
    }
    if (env.modDB.Flag(undefined, 'Tailwind')) {
      combatList.push('Tailwind');
    }
    if (env.modDB.Flag(undefined, 'Adrenaline')) {
      combatList.push('Adrenaline');
    }
    if (env.modDB.Flag(undefined, 'AlchemistsGenius')) {
      combatList.push("Alchemist's Genius");
    }
    if (env.modDB.Flag(undefined, 'HerEmbrace')) {
      combatList.push('Her Embrace');
    }
    if (env.modDB.Flag(undefined, 'LesserMassiveShrine')) {
      combatList.push('Lesser Massive Shrine');
    }
    if (env.modDB.Flag(undefined, 'LesserBrutalShrine')) {
      combatList.push('Lesser Brutal Shrine');
    }
    if (env.modDB.Flag(undefined, 'DiamondShrine')) {
      combatList.push('Diamond Shrine');
    }
    if (env.modDB.Flag(undefined, 'MassiveShrine')) {
      combatList.push('Massive Shrine');
    }
    for (const name of Object.keys(env.buffs)) {
      buffList.push(name);
    }
    if (env.modDB.Flag(undefined, 'Elusive')) {
      combatList.push('Elusive');
    }
    buffList.sort();
    env.player.breakdown.SkillBuffs = { modList: [] };
    for (const name of buffList) {
      for (const mod of modsOf(env.buffs[name])) {
        const value = env.modDB.EvalMod(mod);
        if (truthy(value) && value !== 0) {
          env.player.breakdown.SkillBuffs.modList.push({
            mod: mod,
            value: value,
          });
        }
      }
    }
    env.player.breakdown.SkillDebuffs = { modList: [] };
    for (const name of Object.keys(env.debuffs)) {
      curseList.push(name);
    }
    curseList.sort();
    for (const [index, name] of curseList.entries()) {
      for (const mod of modsOf(env.debuffs[name])) {
        const value = env.enemy.modDB.EvalMod(mod);
        if (truthy(value) && value !== 0) {
          env.player.breakdown.SkillDebuffs.modList.push({
            mod: mod,
            value: value,
          });
        }
      }
      const stackCount = env.debuffs[name].Sum('BASE', undefined, 'Multiplier:' + name + 'Stack');
      if (stackCount > 0) {
        curseList[index] = name + ' (' + stackCount + ' stack' + (stackCount > 1 ? 's' : '') + ')';
      }
    }
    for (const slot of env.curseSlots) {
      curseList.push(slot.name);
      if (slot.modList) {
        for (const mod of modsOf(slot.modList)) {
          const value = env.enemy.modDB.EvalMod(mod);
          if (truthy(value) && value !== 0) {
            env.player.breakdown.SkillDebuffs.modList.push({
              mod: mod,
              value: value,
            });
          }
        }
      }
    }
    output.BuffList = buffList.join(', ');
    output.CombatList = combatList.join(', ');
    output.CurseList = curseList.join(', ');
    if (env.minion) {
      const buffList: string[] = [];
      const combatList: string[] = [];
      if (output.Minion.PowerCharges > 0) {
        combatList.push(s_format('%d Power Charges', output.Minion.PowerCharges));
      }
      if (output.Minion.FrenzyCharges > 0) {
        combatList.push(s_format('%d Frenzy Charges', output.Minion.FrenzyCharges));
      }
      if (output.Minion.EnduranceCharges > 0) {
        combatList.push(s_format('%d Endurance Charges', output.Minion.EnduranceCharges));
      }
      if (env.minion.modDB.Flag(undefined, 'Fortify')) {
        combatList.push('Fortify');
      }
      if (env.minion.modDB.Flag(undefined, 'Onslaught')) {
        combatList.push('Onslaught');
      }
      if (env.minion.modDB.Flag(undefined, 'UnholyMight')) {
        combatList.push('Unholy Might');
      }
      if (env.minion.modDB.Flag(undefined, 'ChaoticMight')) {
        combatList.push('Chaotic Might');
      }
      if (env.minion.modDB.Flag(undefined, 'Tailwind')) {
        combatList.push('Tailwind');
      }
      if (env.minion.modDB.Flag(undefined, 'DiamondShrine')) {
        combatList.push('Diamond Shrine');
      }
      if (env.minion.modDB.Flag(undefined, 'MassiveShrine')) {
        combatList.push('Massive Shrine');
      }
      for (const name of Object.keys(env.minionBuffs)) {
        buffList.push(name);
      }
      buffList.sort();
      env.minion.breakdown.SkillBuffs = { modList: [] };
      for (const name of buffList) {
        for (const mod of modsOf(env.minionBuffs[name])) {
          const value = env.minion.modDB.EvalMod(mod);
          if (truthy(value) && value !== 0) {
            env.minion.breakdown.SkillBuffs.modList.push({
              mod: mod,
              value: value,
            });
          }
        }
      }
      env.minion.breakdown.SkillDebuffs = env.player.breakdown.SkillDebuffs;
      output.Minion.BuffList = buffList.join(', ');
      output.Minion.CombatList = combatList.join(', ');
      output.Minion.CurseList = output.CurseList;
    }

    // infoDump(env)
  }

  return env;
}
