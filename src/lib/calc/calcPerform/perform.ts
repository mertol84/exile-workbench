// Carries over src/Modules/CalcPerform.lua lines 1422-4017 (calcs.perform) of Path of Building for PoE2 at commit cce19dded62c.
// Some Lua locals are declared again in the same scope, or from their own outer value; the second one gets a 2 at the end
// (effectInc2, effectIncMagic2 for charms, skillCfg2, baseEmpowers2, modDB2).
import { breakdownModule } from '../calcBreakdown.ts';
import { createMinionSkills, mergeSkillInstanceMods } from '../calcActiveSkill.ts';
import { doActorLifeManaSpirit, getActiveSkillCount } from '../calcDefence/basics.ts';
import { defence } from '../calcDefence/defence.ts';
import { buildDefenceEstimations } from '../calcDefence/estimations.ts';
import { calcSkillCooldown, calcSkillDuration, offence } from '../calcOffence.ts';
import { calcLib } from '../calcTools.ts';
import { triggers } from '../calcTriggers.ts';
import { cacheData, cacheSkillUUID, colorCodes, copyTable, GlobalGemAssignments, tableConcat, wipeTable } from '../common.ts';
import { data } from '../data.ts';
import { KeywordFlag, ModFlag } from '../flags.ts';
import { SkillType } from '../generated.ts';
import { compareModParams, createMod, formatTag, ModDB, ModList, round, setSource } from '../modStore.ts';
import type { Mod } from '../modStore.ts';
import {
  addMinionModifiers, applyEnemyModifiers, canReceiveRemnantBuffs, determineCursePriority, doActorAttribsConditions, doActorCharges, doActorMisc,
  doDecay, getCachedOutputValue, getSkillBuffs, initMinionModDB, isRemnantBuff, legacies, mergeBuff, mergeKeystones, setSpectreSource,
} from './actor.ts';

/** Lua's idea of true: everything but nil and false, 0 and "" included. */
const isSet = (v: any) => v !== undefined && v !== null && v !== false;
/** Lua's pairs over a map: entries set to nil do not exist. */
const pairs = (t: Record<string, any>): [string, any][] => Object.entries(t).filter(([, v]) => v !== undefined && v !== null);
/** The modifiers of a ModList, or of a plain list of modifiers. In Lua both are read the same way. */
const asList = (t: any): any[] => (Array.isArray(t) ? t : t.list ?? []);
/** Lua's tostring, which writes numbers with 14 digits. */
const luaStr = (v: any): string => (v === undefined || v === null ? 'nil' : typeof v === 'number' && Number.isFinite(v) ? String(Number(v.toPrecision(14))) : String(v));
import { s_format } from '../format.ts';
/** modLib.formatFlags and modLib.formatModParams (Modules/ModTools.lua): a modifier without its value, as text. */
const formatFlags = (flags: bigint, src: Record<string, bigint>) => Object.keys(src).filter((name) => (flags & src[name]) === src[name]).sort().join(',') || '-';
const formatModParams = (mod: Mod) => `${mod.name}|${mod.type}|${formatFlags(mod.flags, ModFlag)}|${formatFlags(mod.keywordFlags, KeywordFlag)}|${mod.tags.map(formatTag).join(',') || '-'}`;

/**
 * Finalises the environment and performs the stat calculations:
 * 1. Merges keystone modifiers
 * 2. Initialises minion skills
 * 3. Initialises the main skill's minion, if present
 * 4. Merges flask effects
 * 5. Sets conditions and calculates attributes (doActorAttribsConditions)
 * 6. Processes buffs and debuffs
 * 7. Processes charges and misc buffs (doActorCharges, doActorMisc)
 * 8. Calculates defence and offence stats (defence, offence)
 */
export function perform(env: any, skipEHP?: boolean) {
  const modDB: ModDB = env.modDB;
  const enemyDB: ModDB = env.enemyDB;

  // Merge keystone modifiers
  env.keystonesAdded = {};
  mergeKeystones(env);

  // Build minion skills
  for (const activeSkill of env.player.activeSkillList) {
    activeSkill.skillModList = new ModList(activeSkill.baseSkillModList);
    if (activeSkill.minion) {
      activeSkill.minion.modDB = new ModDB();
      activeSkill.minion.modDB.actor = activeSkill.minion;
      createMinionSkills(env, activeSkill);
      activeSkill.skillPartName = activeSkill.minion.mainSkill.activeEffect.grantedEffect.name;
    }
  }

  env.player.output = {};
  env.enemy.output = {};
  const output = env.player.output;

  env.partyMembers = env.build.partyTab.actor;
  env.player.partyMembers = env.partyMembers;
  const partyTabEnableExportBuffs = env.build.partyTab.enableExportBuffs && env.mode !== 'CALCULATOR';

  env.minion = env.player.mainSkill.minion;
  if (env.minion) {
    // Initialise minion modifier database
    output.Minion = {};
    env.minion.output = output.Minion;
    initMinionModDB(env, env.player.mainSkill);
  }
  if (env.talismanModList) {
    // Accounting for "Necromantic Talisman"
    delete env.player.itemList.Amulet;
  }
  if (modDB.Flag(undefined, 'AlchemistsGenius')) {
    const effectMod = 1 + modDB.Sum('INC', undefined, 'BuffEffectOnSelf') / 100;
    modDB.NewMod('FlaskEffect', 'INC', Math.floor(10 * effectMod), "Alchemist's Genius");
    modDB.NewMod('FlaskChargesGained', 'INC', Math.floor(20 * effectMod), "Alchemist's Genius");
  }

  let hasGuaranteedBonechill = false;

  // Banners
  if (modDB.Flag(undefined, 'Condition:BannerPlanted')) {
    const max = modDB.Sum('BASE', undefined, 'MaximumValour');
    const stacks = modDB.Sum('BASE', undefined, 'Multiplier:ValourStacks');
    modDB.NewMod('Multiplier:BannerValour', 'BASE', Math.min(stacks, max), 'Base');
  }

  if (modDB.Flag(undefined, 'CryWolfMinimumPower') && modDB.Sum('BASE', undefined, 'WarcryPower') < 10) {
    modDB.NewMod('WarcryPower', 'OVERRIDE', 10, 'Minimum Warcry Power from CryWolf');
  }
  if (modDB.Flag(undefined, 'WarcryInfinitePower')) {
    modDB.NewMod('WarcryPower', 'OVERRIDE', 999999, 'Warcries have infinite power');
  }
  output.WarcryPower = modDB.Override(undefined, 'WarcryPower') ?? modDB.Sum('BASE', undefined, 'WarcryPower') ?? 0;
  modDB.multipliers.WarcryPower = output.WarcryPower;

  applyEnemyModifiers(env.player, true);
  if (env.minion) {
    applyEnemyModifiers(env.minion, true);
  }
  applyEnemyModifiers(env.enemy, true);

  if (enemyDB.Flag(env.player.mainSkill.skillCfg, 'AbyssalWasted')) {
    const conditions = modDB.List(undefined, 'AbyssalWastingImpliesCondition');
    for (const v of conditions) {
      const conditionName = s_format('Condition:%s', v.condition);
      if (v.applyToEnemy) {
        enemyDB.NewMod(v.condition, 'FLAG', true, 'Abyssal Wasting');
        enemyDB.NewMod(conditionName, 'FLAG', true, 'Abyssal Wasting');
      } else {
        modDB.NewMod(v.condition, 'FLAG', true, 'Abyssal Wasting');
        modDB.NewMod(conditionName, 'FLAG', true, 'Abyssal Wasting');
      }
    }
  }

  let minionTypeCount = 0, undeadMinionTypeCount = 0, ammoTypeCount = 0, grenadeTypeCount = 0;
  const minionCount: any = [], minionType: any = {}, undeadMinionType: any = {}, ammoType: any = {}, grenadeType: any = {};
  let loyaltyRedirect: any;
  for (const activeSkill of env.player.activeSkillList) {
    let skillFlags: any;
    if (env.mode === 'CALCS') {
      skillFlags = activeSkill.activeEffect.statSetCalcs.skillFlags;
    } else {
      skillFlags = activeSkill.activeEffect.statSet.skillFlags;
    }
    if (!isSet(loyaltyRedirect) && isSet(activeSkill.skillData.loyaltyRedirect) && activeSkill.minion && !skillFlags.disable) {
      loyaltyRedirect = activeSkill.skillData.loyaltyRedirect;
    }
    if (skillFlags.brand) {
      const attachLimit = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'BrandsAttachedLimit');
      const attached = modDB.Sum('BASE', undefined, 'Multiplier:ConfigBrandsAttachedToEnemy');
      const activeBrands = modDB.Sum('BASE', undefined, 'Multiplier:ConfigActiveBrands');
      const actual = Math.min(attachLimit, attached);
      // Cap the number of active brands by the limit, which is 3 by default
      modDB.multipliers.ActiveBrand = Math.min(activeBrands, modDB.Sum('BASE', undefined, 'ActiveBrandLimit'));
      modDB.multipliers.BrandsAttachedToEnemy = Math.max(actual, modDB.multipliers.BrandsAttachedToEnemy ?? 0);
      enemyDB.multipliers.BrandsAttached = Math.max(actual, enemyDB.multipliers.BrandsAttached ?? 0);
    }
    if (skillFlags.totem) {
      const override = env.player.mainSkill.skillModList.Override(env.player.mainSkill.skillCfg, 'ActiveTotemLimit', 'ActiveBallistaLimit');
      const limit = override ?? env.player.mainSkill.skillModList.Sum('BASE', env.player.mainSkill.skillCfg, 'ActiveTotemLimit', 'ActiveBallistaLimit') * calcLib.mod(env.player.mainSkill.skillModList, env.player.mainSkill.skillCfg, 'ActiveTotemLimit');
      output.ActiveTotemLimit = Math.max(limit, output.ActiveTotemLimit ?? 0);
      output.TotemsSummoned = modDB.Override(undefined, 'TotemsSummoned') ?? output.ActiveTotemLimit;
      enemyDB.multipliers.TotemsSummoned = Math.max(output.TotemsSummoned ?? 0, enemyDB.multipliers.TotemsSummoned ?? 0);
    }
    // TotemCastsWhenNotDetached is to remove blasphemy
    // Note that this doesn't work for triggers yet, insufficient support
    if (skillFlags.hex && !activeSkill.skillTypes[SkillType.TotemCastsWhenNotDetached] && isSet(activeSkill.skillModList.Sum('BASE', undefined, 'MaxDoom'))) {
      const hexDoom = modDB.Sum('BASE', undefined, 'Multiplier:HexDoomStack');
      const maxDoom = activeSkill.skillModList.Sum('BASE', undefined, 'MaxDoom');
      const doomEffect = activeSkill.skillModList.More(undefined, 'DoomEffect');
      // Update the max doom limit
      output.HexDoomLimit = Math.max(maxDoom, output.HexDoomLimit ?? 0);
      // Update the Hex Doom to apply
      activeSkill.skillModList.NewMod('CurseEffect', 'INC', Math.min(hexDoom, maxDoom) * doomEffect, 'Doom');
      modDB.multipliers.HexDoom = Math.min(Math.max(hexDoom, modDB.multipliers.HexDoom ?? 0), output.HexDoomLimit);
    }
    if (activeSkill.activeEffect.grantedEffect.name === 'Vaal Lightning Trap' || activeSkill.activeEffect.grantedEffect.name === 'Shock Ground') {
      // Shock effect applies to shocked ground
      const effect = activeSkill.skillModList.Sum('BASE', undefined, 'ShockedGroundEffect') * (1 + activeSkill.skillModList.Sum('INC', undefined, 'EnemyShockMagnitude') / 100);
      modDB.NewMod('ShockOverride', 'BASE', effect, 'Shocked Ground', { type: 'ActorCondition', actor: 'enemy', var: 'OnShockedGround' });
    }
    if (activeSkill.skillData.supportBonechill && (activeSkill.skillTypes[SkillType.ChillingArea] || activeSkill.skillTypes[SkillType.NonHitChill] || !activeSkill.skillModList.Flag(undefined, 'CannotChill'))) {
      output.HasBonechill = true;
    }
    if (activeSkill.activeEffect.grantedEffect.name === 'Summon Skitterbots') {
      if (!activeSkill.skillModList.Flag(undefined, 'SkitterbotsCannotShock')) {
        const effect = data.nonDamagingAilment.Shock.default * (1 + activeSkill.skillModList.Sum('INC', { source: 'Skill' }, 'EnemyShockMagnitude') / 100);
        modDB.NewMod('ShockOverride', 'BASE', effect, activeSkill.activeEffect.grantedEffect.name);
        enemyDB.NewMod('Condition:Shocked', 'FLAG', true, activeSkill.activeEffect.grantedEffect.name);
      }
      if (!activeSkill.skillModList.Flag(undefined, 'SkitterbotsCannotChill')) {
        const effect = data.nonDamagingAilment.Chill.default * (1 + activeSkill.skillModList.Sum('INC', { source: 'Skill' }, 'EnemyChillMagnitude') / 100);
        modDB.NewMod('ChillOverride', 'BASE', effect, activeSkill.activeEffect.grantedEffect.name);
        enemyDB.NewMod('Condition:Chilled', 'FLAG', true, activeSkill.activeEffect.grantedEffect.name);
        if (activeSkill.skillData.supportBonechill) {
          hasGuaranteedBonechill = true;
        }
      }
    } else if (activeSkill.skillTypes[SkillType.ChillingArea] || activeSkill.skillTypes[SkillType.NonHitChill] && !activeSkill.skillModList.Flag(undefined, 'CannotChill')) {
      const effect = data.nonDamagingAilment.Chill.default * calcLib.mod(activeSkill.skillModList, activeSkill.skillCfg, 'EnemyChillMagnitude');
      modDB.NewMod('ChillOverride', 'BASE', effect, activeSkill.activeEffect.grantedEffect.name);
      enemyDB.NewMod('Condition:Chilled', 'FLAG', true, activeSkill.activeEffect.grantedEffect.name);
      if (activeSkill.skillData.supportBonechill) {
        hasGuaranteedBonechill = true;
      }
    }
    if (activeSkill.minion && activeSkill.minion.minionData && isSet(activeSkill.minion.minionData.limit)) {
      const limit = activeSkill.skillModList.Sum('BASE', undefined, activeSkill.minion.minionData.limit);
      output[activeSkill.minion.minionData.limit] = Math.max(limit, output[activeSkill.minion.minionData.limit] ?? 0);
    }
    if (activeSkill.minion && activeSkill.minion.minionData && isSet(activeSkill.minion.minionData.limit)) {
      const limit = Math.floor(modDB.Override(undefined, activeSkill.minion.minionData.limit) ?? calcLib.val(activeSkill.skillModList, activeSkill.minion.minionData.limit) * activeSkill.skillModList.More(activeSkill.skillCfg, 'ActiveMinionLimit'));
      output[activeSkill.minion.minionData.limit] = Math.max(limit, output[activeSkill.minion.minionData.limit] ?? 0);
      if (!minionCount[activeSkill.minion.minionData.limit]) {
        env.player.modDB.NewMod('Multiplier:SummonedMinion', 'BASE', output[activeSkill.minion.minionData.limit], 'Config', { type: 'Condition', var: 'Combat' });
        env.player.modDB.NewMod('Multiplier:MinionPresenceCount', 'BASE', output[activeSkill.minion.minionData.limit], 'Config', { type: 'Condition', var: 'Combat' });
        minionCount[activeSkill.minion.minionData.limit] = true;
        minionCount.push(activeSkill.minion.minionData.limit);
      }
      if (modDB.Flag(undefined, 'UmbralWell')) { //todo get buffs from file
        const variantId = activeSkill.activeEffect.gemData.variantId;
        const buffValue = activeSkill.skillModList.Sum('BASE', env.player.mainSkill.skillCfg, 'UmbralWellBuffValue');
        if (buffValue > 0) {
          activeSkill.infoMessage = 'Disabled by Umbral Well';
          activeSkill.minion.modDB.NewMod('DealNoDamage', 'FLAG', 1, 'Umbral Well');

          const [count] = getActiveSkillCount(activeSkill);
          const minionName = activeSkill.activeEffect.gemData.name;
          const sourceName = 'Umbral Well';
          if (variantId === 'SkeletalWarrior') {
            modDB.NewMod('Damage', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, ModFlag.Attack /* the nil in the Lua call hides the tag after it */);
          } else if (variantId === 'SkeletalSniper') {
            modDB.NewMod('ProjectileSpeed', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, { type: 'GlobalEffect', effectType: 'Buff' });
          } else if (variantId === 'SkeletalCleric') {
            modDB.NewMod('EnergyShieldRecharge', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, { type: 'GlobalEffect', effectType: 'Buff' });
          } else if (variantId === 'SkeletalArsonist') {
            modDB.NewMod('AreaOfEffect', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, { type: 'GlobalEffect', effectType: 'Buff' });
          } else if (variantId === 'SkeletalStormMage') {
            modDB.NewMod('Damage', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, ModFlag.Spell /* the nil in the Lua call hides the tag after it */);
          } else if (variantId === 'SkeletalFrostMage') {
            modDB.NewMod('EnergyShield', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, { type: 'GlobalEffect', effectType: 'Buff' });
          } else if (variantId === 'SkeletalBrute') {
            modDB.NewMod('EnemyHeavyStunBuildup', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, { type: 'GlobalEffect', effectType: 'Buff' });
          } else if (variantId === 'SkeletalReaver') {
            modDB.NewMod('Speed', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, { type: 'GlobalEffect', effectType: 'Buff' });
            modDB.NewMod('WarcrySpeed', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, { type: 'GlobalEffect', effectType: 'Buff' });
            modDB.NewMod('TotemPlacementSpeed', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, { type: 'GlobalEffect', effectType: 'Buff' });
            modDB.NewMod('ReloadSpeed', 'INC', buffValue * count, `${sourceName} - ${luaStr(buffValue)}% per ${minionName}`, { type: 'GlobalEffect', effectType: 'Buff' });
          }
        }
      }
    }
    if (activeSkill.activeEffect.grantedEffect && activeSkill.skillTypes[SkillType.Minion] && activeSkill.skillTypes[SkillType.Persistent]) {
      const minionTypeId = activeSkill.activeEffect.grantedEffect.id;
      if (!minionType[minionTypeId]) {
        minionTypeCount = minionTypeCount + 1;
        minionType[minionTypeId] = true;
      }
      if (activeSkill.skillTypes[SkillType.CreatesUndeadMinion] && !undeadMinionType[minionTypeId]) {
        undeadMinionTypeCount = undeadMinionTypeCount + 1;
        undeadMinionType[minionTypeId] = true;
      }
    }
    env.modDB.multipliers.PersistentMinionTypes = minionTypeCount;
    env.modDB.multipliers.PersistentUndeadMinionTypes = undeadMinionTypeCount;
    // ConPrintf("minionTypes: %d, undeadMinionTypes %d", minionTypeCount, undeadMinionTypeCount)
    if (activeSkill.skillTypes[SkillType.CrossbowAmmoSkill] && !ammoType[activeSkill.activeEffect.grantedEffect.id]) {
      ammoTypeCount = ammoTypeCount + 1;
      ammoType[activeSkill.activeEffect.grantedEffect.id] = true;
    }
    env.modDB.multipliers.AmmoTypes = ammoTypeCount;
    if (activeSkill.skillTypes[SkillType.Grenade] && !grenadeType[activeSkill.activeEffect.grantedEffect.id]) {
      grenadeTypeCount = grenadeTypeCount + 1;
      grenadeType[activeSkill.activeEffect.grantedEffect.id] = true;
    }
    env.modDB.multipliers.GrenadeTypes = grenadeTypeCount;
    if (activeSkill.activeEffect.grantedEffect && activeSkill.skillTypes[SkillType.CreatesCompanion]) {
      modDB.NewMod('Condition:HaveCompanion', 'FLAG', true, activeSkill.activeEffect.grantedEffect.name);
    }
    if (env.mode_buffs && skillFlags.warcry) {
      if (activeSkill.activeEffect.grantedEffect.name === 'Infernal Cry' && !modDB.Flag(undefined, 'InfernalActive')) {
        env.player.modDB.NewMod('InfernalExtraFireDamage', 'BASE', activeSkill.skillModList.Sum('BASE', env.player.mainSkill.skillCfg, 'InfernalExtraFireDamageMultiplier'));
        modDB.NewMod('InfernalActive', 'FLAG', true); // Prevents effect from applying multiple times
      }
    }
    if (activeSkill.skillData.triggeredOnDeath && !skillFlags.minion) {
      activeSkill.skillData.triggered = true;
      // Set trigger time to 1 min in ms ( == 6000 ). Technically any large value would do.
      activeSkill.skillData.triggerTime = 60 * 1000;
    }
    // The Saviour
    if (activeSkill.activeEffect.grantedEffect.name === 'Reflection' || activeSkill.skillData.triggeredBySaviour) {
      activeSkill.infoMessage = 'Triggered by a Crit from The Saviour';
      activeSkill.infoTrigger = 'Saviour';
    }
  }
  // Stat sorting category calcs
  output.EffectiveLootRarityMod = calcLib.mod(modDB, undefined, 'LootRarity');
  // As in Path of Building: the name is passed as the cfg here, so this is 0 until doActorLifeManaSpirit sets it
  output.Spirit = Math.floor(calcLib.val(modDB, undefined as any, 'Spirit' as any));

  if (minionCount.length === 1) {
    modDB.conditions.OnlyMinion = true;
  }

  // Special Rarity / Quantity Calc for Bisco's
  const lootQuantityNormalEnemies = modDB.Sum('INC', undefined, 'LootQuantityNormalEnemies');
  output.LootQuantityNormalEnemies = lootQuantityNormalEnemies > 0 ? lootQuantityNormalEnemies + modDB.Sum('INC', undefined, 'LootQuantity') : 0;
  const lootRarityMagicEnemies = modDB.Sum('INC', undefined, 'LootRarityMagicEnemies');
  output.LootRarityMagicEnemies = lootRarityMagicEnemies > 0 ? lootRarityMagicEnemies + modDB.Sum('INC', undefined, 'LootRarity') : 0;

  let breakdown: any;
  if (env.buildBreakdown) {
    // Initialise breakdown module
    breakdown = breakdownModule(modDB, output, env.player);
    env.player.breakdown = breakdown;
    if (env.minion) {
      env.minion.breakdown = breakdownModule(env.minion.modDB, env.minion.output, env.minion);
    }
  }

  if (modDB.Flag(undefined, 'ConvertArmourESToLife')) {
    let energyShieldBase: any;
    const tempTable1: any = {};
    const slotCfg = wipeTable(tempTable1);
    for (const slot of ['Helmet', 'Gloves', 'Boots', 'Body Armour', 'Weapon 2', 'Weapon 3']) {
      const item = env.player.itemList[slot];
      const armourData = item ? item.armourData : undefined;
      if (armourData) {
        slotCfg.slotName = slot;
        energyShieldBase = item.GetArmourDataValue('EnergyShield', env.player.level);
        if (energyShieldBase > 0) {
          modDB.NewMod('Life', 'BASE', energyShieldBase, `${slot} ES to Life Conversion`);
        }
      }
    }
  }

  for (let [slot, item] of pairs(env.player.itemList)) {
    const slotEffectMod = modDB.Sum('INC', undefined, `EffectOfBonusesFrom${slot}`) / 100;
    if (slotEffectMod > 0 && slot !== 'Amulet') {
      if (/Kalandra's Touch/.test(item.name)) {
        if (slot === 'Ring 2') {
          item = env.player.itemList['Ring 1'];
        } else if (slot === 'Ring 1') {
          item = env.player.itemList['Ring 2'];
        }
      }
      if (item) {
        const groupedMods: any = {};
        const groupedModOrder: any = [];
        const slotEffectSource = `Many Sources:${colorCodes.SOURCE}${luaStr(slotEffectMod * 100)}% ${slot} Bonus Effect`;
        next_mod:
        for (const mod of asList(item.modList ?? item.slotModList[1])) {
          // Filter out SocketedIn type mods
          for (const tag of mod.tags) {
            if (tag.type === 'SocketedIn') {
              continue next_mod;
            }
          }

          if (typeof mod.value === 'number' && (mod.type === 'BASE' || mod.type === 'INC')) {
            const key = formatModParams(mod);
            let modCopy: any = groupedMods[key];
            if (!modCopy) {
              modCopy = copyTable(mod);
              modCopy.source = slotEffectSource;
              groupedMods[key] = modCopy;
              groupedModOrder.push(modCopy);
            } else {
              modCopy.value = modCopy.value + mod.value;
            }
          } else {
            const modCopy = copyTable(mod);
            modCopy.source = slotEffectSource;
            modDB.ScaleAddMod(modCopy, slotEffectMod);
          }
        }

        for (const mod of groupedModOrder) {
          modDB.ScaleAddMod(mod, slotEffectMod);
        }
      }
    }
  }

  if (modDB.Flag(undefined, 'ConvertBodyArmourArmourEvasionToWard')) {
    let ward: any;
    const item = env.player.itemList['Body Armour'];
    if (item && item.armourData) {
      ward = item.GetArmourDataValue('Evasion', env.player.level) + item.GetArmourDataValue('Armour', env.player.level);
      if (ward > 0) {
        const wardMult = (modDB.Sum('BASE', undefined, 'BodyArmourArmourEvasionToWardPercent') ?? 0) / 100;
        modDB.NewMod('Ward', 'BASE', ward * wardMult, 'Body Armour Armour And Evasion Rating to Ward Conversion');
      }
    }
  }

  if (modDB.Flag(undefined, 'MagebloodEquipped')) {
    const legacyCountByName: any = {};
    let foundLegacies = false;
    for (const [name, def] of pairs(legacies)) {
      const stacks = modDB.Sum('BASE', undefined, name) ?? 0;
      if (stacks > 0) {
        legacyCountByName[name] = stacks;
        foundLegacies = true;
      }
    }
    if (foundLegacies) {
      let totalDuplicates = 0;
      for (const [, stacks] of pairs(legacyCountByName)) {
        if (stacks > 1) {
          totalDuplicates = totalDuplicates + (stacks - 1);
        }
      }
      const effectPerDupe = modDB.Sum('INC', undefined, 'MagesLegacyEffect');
      const globalEffect = 1 + totalDuplicates * (effectPerDupe / 100);
      for (const [name, stacks] of pairs(legacyCountByName)) {
        const def = legacies[name];
        for (const entry of def.effects) {
          const value = Math.floor(globalEffect * entry.value);
          modDB.NewMod(entry.stat, entry.type, value, 'Mageblood');
        }
      }
    }
  }

  const effectInc = modDB.Sum('INC', { actor: 'player' }, 'FlaskEffect');
  const effectIncMagic = modDB.Sum('INC', { actor: 'player' }, 'MagicUtilityFlaskEffect');
  const effectIncNonPlayer = modDB.Sum('INC', undefined, 'FlaskEffect');
  const effectIncMagicNonPlayer = modDB.Sum('INC', undefined, 'MagicUtilityFlaskEffect');
  const flasksApplyToMinion = env.minion && modDB.Flag(env.player.mainSkill.skillCfg, 'FlasksApplyToMinion');
  const quickSilverAppliesToAllies = env.minion && modDB.Flag(env.player.mainSkill.skillCfg, 'QuickSilverAppliesToAllies');
  let nonUniqueFlasksApplyToMinion: any = env.minion && env.minion.modDB.Flag(undefined, 'ParentNonUniqueFlasksAppliedToYou');
  const flaskTotalRateInc = modDB.Sum('INC', undefined, 'FlaskRecoveryRate');
  const flaskDurInc = modDB.Sum('INC', undefined, 'FlaskDuration');

  // flask breakdown
  if (breakdown) {
    const chargesGenerated = modDB.Sum('BASE', undefined, 'FlaskChargesGenerated');
    const utilityChargesGenerated = modDB.Sum('BASE', undefined, 'UtilityFlaskChargesGenerated');
    const lifeChargesGenerated = modDB.Sum('BASE', undefined, 'LifeFlaskChargesGenerated');
    const manaChargesGenerated = modDB.Sum('BASE', undefined, 'ManaFlaskChargesGenerated');

    output.FlaskEffect = effectInc;
    output.FlaskChargeGen = chargesGenerated;
    output.LifeFlaskChargeGen = chargesGenerated + lifeChargesGenerated;
    output.ManaFlaskChargeGen = chargesGenerated + manaChargesGenerated;
    output.UtilityFlaskChargeGen = chargesGenerated + utilityChargesGenerated;
  }

  // Merge flask modifiers
  function calcFlaskRecovery(type: any, item: any) {
    const out: any = [];
    const lType = type.toLowerCase();

    if (!item.flaskData[`${lType}EffectNotRemoved`] && !modDB.Flag(undefined, `${type}FlaskEffectNotRemoved`)) {
      return out;
    }

    const name = item.name;
    const base = item.flaskData[`${lType}Base`];
    const dur = item.flaskData.duration;
    const instPerc = item.flaskData.instantPerc;
    const flaskRecInc = modDB.Sum('INC', undefined, `Flask${type}Recovery`);
    const flaskRecMore = modDB.More(undefined, `Flask${type}Recovery`);
    const flaskRateInc = modDB.Sum('INC', undefined, `Flask${type}RecoveryRate`);
    let flaskTotal = base * (1 - instPerc / 100) * (1 + flaskRecInc / 100) * flaskRecMore * (1 + flaskDurInc / 100);
    const flaskDur = dur * (1 + flaskDurInc / 100) / (1 + flaskTotalRateInc / 100) / (1 + flaskRateInc / 100);

    // More life recovery while on low life is not affected by flask effect (verified ingame).
    // Since this will be multiplied by the flask effect value below we have to counteract this by removing the flask effect from the value beforehand.
    // This is also the reason why this value needs a separate multiplier and cannot just be calculated into FlaskLifeRecovery.
    const lowLifeFlaskRecMore = modDB.More(undefined, 'FlaskLifeRecoveryLowLife');
    if (lowLifeFlaskRecMore > 1) {
      flaskTotal = flaskTotal * (lType === 'life' ? (lowLifeFlaskRecMore - 1) / (1 + effectInc / 100) + 1 : 1);
    }

    if (!modDB.Flag(undefined, `${type}FlaskDoesNotApply`)) {
      out.push(createMod(`${type}Recovery`, 'BASE', flaskTotal / flaskDur, name));
    }

    if (modDB.Flag(undefined, `${type}FlaskAppliesToEnergyShield`)) {
      out.push(createMod('EnergyShieldRecovery', 'BASE', flaskTotal / flaskDur, name));
    }

    if (modDB.Flag(undefined, `${type}FlaskAppliesToLife`)) {
      out.push(createMod('LifeRecovery', 'BASE', flaskTotal / flaskDur, name));
    }
    const wardRecoveryPercent = type === 'Life' ? modDB.Sum('BASE', undefined, 'LifeFlaskRecoveryAppliesToWard') : 0;
    if (wardRecoveryPercent > 0) {
      out.push(createMod('WardRecovery', 'BASE', flaskTotal / flaskDur * wardRecoveryPercent / 100, name));
    }

    return out;
  }

  function addFlaskGuard(type: any, item: any) {
    const percent = modDB.Sum('BASE', undefined, `GuardFrom${type}FlaskRecovery`);
    if (percent > 0) {
      const recovery = item.flaskData[`${type.toLowerCase()}Total`] * (1 + modDB.Sum('INC', undefined, `Flask${type}Recovery`) / 100) * modDB.More(undefined, `Flask${type}Recovery`) * (1 + flaskDurInc / 100);
      modDB.NewMod('GuardAbsorbRate', 'BASE', 100, item.name);
      modDB.NewMod('GuardAbsorbLimit', 'MAX', recovery * percent / 100, item.name);
    }
  }

  function calcFlaskMods(item: any, baseName: any, buffModList: any, modList: any, onlyMinion: any, flaskBuffs: any, flaskBuffsPerBase: any, onlyRecovery: any, checkNonRecoveryFlasksForMinions: any, flaskBuffsNonPlayer: any, flaskBuffsPerBaseNonPlayer: any) {
    let flaskEffectInc = effectInc + item.flaskData.effectInc;
    let flaskEffectIncNonPlayer = effectIncNonPlayer + item.flaskData.effectInc;
    if (item.rarity === 'MAGIC' && !(item.base.flask.life || item.base.flask.mana)) {
      flaskEffectInc = flaskEffectInc + effectIncMagic;
      flaskEffectIncNonPlayer = flaskEffectIncNonPlayer + effectIncMagicNonPlayer;
    }
    const effectMod = 1 + flaskEffectInc / 100;
    const effectModNonPlayer = 1 + flaskEffectIncNonPlayer / 100;

    // Avert thine eyes, lest they be forever scarred
    // I have no idea how to determine which buff is applied by a given flask,
    // so utility flasks are grouped by base, unique flasks are grouped by name, and magic flasks by their modifiers
    if (asList(buffModList)[0]) {
      if (!onlyMinion) {
        const srcList = new ModList();
        srcList.ScaleAddList(asList(buffModList), effectMod);
        mergeBuff(srcList, flaskBuffs, baseName);
        mergeBuff(srcList, flaskBuffsPerBase[item.baseName], baseName);
      }
      if ((!onlyRecovery || checkNonRecoveryFlasksForMinions) && (flasksApplyToMinion || quickSilverAppliesToAllies || nonUniqueFlasksApplyToMinion && item.rarity !== 'UNIQUE' && item.rarity !== 'RELIC')) {
        const srcList = new ModList();
        srcList.ScaleAddList(asList(buffModList), effectModNonPlayer);
        mergeBuff(srcList, flaskBuffsNonPlayer, baseName);
        mergeBuff(srcList, flaskBuffsPerBaseNonPlayer[item.baseName], baseName);
      }
    }

    if (asList(modList)[0]) {
      let srcList: any = new ModList();
      srcList.ScaleAddList(asList(modList), effectMod);
      let key: any;
      if (item.rarity === 'UNIQUE' || item.rarity === 'RELIC') {
        key = item.title;
      } else {
        key = '';
        for (const mod of asList(modList)) {
          key = `${key}${formatModParams(mod)}&`;
        }
      }
      if (!onlyRecovery) {
        mergeBuff(srcList, flaskBuffs, key);
        mergeBuff(srcList, flaskBuffsPerBase[item.baseName], key);
      }
      if ((!onlyRecovery || checkNonRecoveryFlasksForMinions) && (flasksApplyToMinion || quickSilverAppliesToAllies || nonUniqueFlasksApplyToMinion && item.rarity !== 'UNIQUE' && item.rarity !== 'RELIC')) {
        srcList = new ModList();
        srcList.ScaleAddList(asList(modList), effectModNonPlayer);
        mergeBuff(srcList, flaskBuffsNonPlayer, key);
        mergeBuff(srcList, flaskBuffsPerBaseNonPlayer[item.baseName], key);
      }
    }
  }
  function mergeFlasks(flasks: any, onlyRecovery: any, checkNonRecoveryFlasksForMinions: any) {
    const flaskBuffs: any = {};
    const flaskConditions: any = {};
    const flaskBuffsPerBase: any = {};
    const flaskBuffsNonPlayer: any = {};
    const flaskBuffsPerBaseNonPlayer: any = {};

    const slotIndex = env.itemSlotIndex ?? new Map();
    const orderedFlasks: any = [];
    for (const item of flasks.keys()) {
      orderedFlasks.push(item);
    }
    orderedFlasks.sort((a: any, b: any) => {
      const posA = slotIndex.get(a) ?? 0;
      const posB = slotIndex.get(b) ?? 0;
      if (posA !== posB) {
        return posA - posB;
      }
      return (a.id ?? 0) - (b.id ?? 0);
    });
    for (const item of orderedFlasks) {
      flaskBuffsPerBase[item.baseName] = flaskBuffsPerBase[item.baseName] ?? {};
      flaskBuffsPerBaseNonPlayer[item.baseName] = flaskBuffsPerBaseNonPlayer[item.baseName] ?? {};
      // Mana flasks without recovery can be used, but never have an active flask effect
      const hasFlaskEffect = item.flaskData.manaTotal !== 0;
      if (hasFlaskEffect) {
        flaskConditions.UsingFlask = true;
        flaskConditions[`Using${item.baseName.replace(/\s+/g, '')}`] = true;
      }
      if (item.base.flask.life && !modDB.Flag(undefined, 'CannotRecoverLifeOutsideLeech')) {
        flaskConditions.UsingLifeFlask = true;
      }
      if (item.base.flask.mana) {
        flaskConditions[hasFlaskEffect ? 'UsingManaFlask' : 'UsedManaFlaskInPast8Sec'] = true;
      }
      if (!onlyRecovery && !modDB.Flag(undefined, 'FlasksDoNotApplyToPlayer')) {
        if (item.base.flask.life && !modDB.Flag(undefined, 'CannotRecoverLifeOutsideLeech')) {
          addFlaskGuard('Life', item);
        }
        if (item.base.flask.mana) {
          addFlaskGuard('Mana', item);
        }
      }

      if (onlyRecovery) {
        if (item.base.flask.life && !modDB.Flag(undefined, 'CannotRecoverLifeOutsideLeech')) {
          calcFlaskMods(item, 'LifeFlask', calcFlaskRecovery('Life', item), [], undefined, flaskBuffs, flaskBuffsPerBase, onlyRecovery, checkNonRecoveryFlasksForMinions, flaskBuffsNonPlayer, flaskBuffsPerBaseNonPlayer);
        }
        if (item.base.flask.mana) {
          calcFlaskMods(item, 'ManaFlask', calcFlaskRecovery('Mana', item), [], undefined, flaskBuffs, flaskBuffsPerBase, onlyRecovery, checkNonRecoveryFlasksForMinions, flaskBuffsNonPlayer, flaskBuffsPerBaseNonPlayer);
        }
        if (checkNonRecoveryFlasksForMinions) {
          calcFlaskMods(item, item.baseName, item.buffModList, item.modList, true, flaskBuffs, flaskBuffsPerBase, onlyRecovery, checkNonRecoveryFlasksForMinions, flaskBuffsNonPlayer, flaskBuffsPerBaseNonPlayer);
        }
      } else {
        calcFlaskMods(item, item.baseName, item.buffModList, item.modList, undefined, flaskBuffs, flaskBuffsPerBase, onlyRecovery, checkNonRecoveryFlasksForMinions, flaskBuffsNonPlayer, flaskBuffsPerBaseNonPlayer);
      }
    }
    if (!modDB.Flag(undefined, 'FlasksDoNotApplyToPlayer')) {
      for (const [flaskCond, status] of pairs(flaskConditions)) {
        modDB.conditions[flaskCond] = status;
      }
      for (const [, buffModList] of pairs(flaskBuffs)) {
        modDB.AddList(asList(buffModList));
      }
    }
    if (env.minion) {
      if (flasksApplyToMinion || nonUniqueFlasksApplyToMinion) { // nonUniqueAlreadyFiltered
        const minionModDB = env.minion.modDB;
        for (const [flaskCond, status] of pairs(flaskConditions)) {
          minionModDB.conditions[flaskCond] = status;
        }
        for (const [, buffModList] of pairs(flaskBuffsNonPlayer)) {
          minionModDB.AddList(asList(buffModList));
        }
      } else { // Not all flasks apply to minions. Check if some flasks need to be selectively applied
        if (quickSilverAppliesToAllies && flaskBuffsPerBaseNonPlayer['Quicksilver Flask']) {
          const minionModDB = env.minion.modDB;
          minionModDB.conditions.UsingQuicksilverFlask = flaskConditions.UsingQuicksilverFlask;
          minionModDB.conditions.UsingFlask = flaskConditions.UsingFlask;
          for (const [, buffModList] of pairs(flaskBuffsPerBaseNonPlayer['Quicksilver Flask'])) {
            minionModDB.AddList(asList(buffModList));
          }
        }
      }
    }
  }

  const effectInc2 = modDB.Sum('INC', { actor: 'player' }, 'CharmEffect');
  const effectIncMagic2 = modDB.Sum('INC', { actor: 'player' }, 'MagicCharmEffect');
  let charmLimit = Math.min(modDB.Override(undefined, 'CharmLimit') ?? modDB.Sum('BASE', undefined, 'CharmLimit'), 6);

  output.CharmLimit = charmLimit;

  // charm breakdown
  if (breakdown) {
    output.CharmEffect = effectInc2;
  }

  function calcCharmMods(item: any, baseName: any, buffModList: any, modList: any, charmBuffs: any, charmBuffsPerBase: any) {
    let charmEffectInc = effectInc2 + item.charmData.effectInc;
    if (item.rarity === 'MAGIC') {
      charmEffectInc = charmEffectInc + effectIncMagic2;
    }
    const effectMod = 1 + charmEffectInc / 100;

    // same deal as flasks, go look at the comment there
    if (asList(buffModList)[0]) {
      const srcList = new ModList();
      srcList.ScaleAddList(asList(buffModList), effectMod);
      mergeBuff(srcList, charmBuffs, baseName);
      mergeBuff(srcList, charmBuffsPerBase[item.baseName], baseName);
    }

    if (asList(modList)[0]) {
      const srcList = new ModList();
      srcList.ScaleAddList(asList(modList), effectMod);
      let key: any;
      if (item.rarity === 'UNIQUE' || item.rarity === 'RELIC') {
        key = item.title;
      } else {
        key = '';
        for (const mod of asList(modList)) {
          key = `${key}${formatModParams(mod)}&`;
        }
      }
      mergeBuff(srcList, charmBuffs, key);
      mergeBuff(srcList, charmBuffsPerBase[item.baseName], key);
    }
  }
  function mergeCharms(charms: any) {
    const charmBuffs: any = {};
    const charmConditions: any = {};
    const charmBuffsPerBase: any = {};

    const slotIndex = env.itemSlotIndex ?? new Map();
    const orderedCharms: any = [];
    for (const item of charms.keys()) {
      orderedCharms.push(item);
    }
    orderedCharms.sort((a: any, b: any) => {
      const posA = slotIndex.get(a) ?? 0;
      const posB = slotIndex.get(b) ?? 0;
      if (posA !== posB) {
        return posA - posB;
      }
      return (a.id ?? 0) - (b.id ?? 0);
    });
    const cannotUseCharms = modDB.Flag(undefined, 'CannotUseCharms');
    const originalCharmLimit = charmLimit;
    for (const item of orderedCharms) {
      if (charmLimit <= 0) {
        break;
      }
      // Charms that cannot be used still fill their slots
      charmLimit = charmLimit - 1;
      if (!cannotUseCharms) {
        charmBuffsPerBase[item.baseName] = charmBuffsPerBase[item.baseName] ?? {};
        charmConditions.UsingCharm = true;
        charmConditions[`Using${item.baseName.replace(/\s+/g, '')}`] = true;
        calcCharmMods(item, item.baseName, item.buffModList, item.modList, charmBuffs, charmBuffsPerBase);
      }
    }
    let equippedCount = 0;
    if (env.equippedCharms) {
      for (const _ of env.equippedCharms.keys()) {
        equippedCount = equippedCount + 1;
      }
    }
    output.EmptyCharms = Math.max(0, originalCharmLimit - equippedCount);
    for (const [charmCond, status] of pairs(charmConditions)) {
      modDB.conditions[charmCond] = status;
    }
    for (const [, buffModList] of pairs(charmBuffs)) {
      modDB.AddList(asList(buffModList));
    }
  }

  if (env.mode_combat) {
    // This needs to be done in 2 steps to account for effects affecting life recovery from flasks
    // For example Sorrow of the Divine and buffs (like flask recovery watchers eye)
    mergeFlasks(env.flasks, false, true);
    mergeCharms(env.charms);

    // Merge keystones again to catch any that were added by flasks
    mergeKeystones(env);
  }

  // Calculate attributes
  doActorAttribsConditions(env, env.player);
  if (env.minion) {
    if (env.minion.hostile) {
      for (const value of env.modDB.Tabulate(undefined, undefined, 'EnemyModifier')) {
        const mod = isSet(value.value) ? value.value.mod : undefined;
        if (mod) {
          const copy = copyTable(mod, true);
          env.minion.modDB.AddMod(setSource(copy, mod.source ?? value.mod.source));
        }
      }
    } else {
      addMinionModifiers(env.player.mainSkill.skillModList, env.player.mainSkill.skillCfg, env.minion);
      for (const name of env.minion.modDB.List(undefined, 'Keystone')) {
        if (env.spec.tree.keystoneMap[name]) {
          env.minion.modDB.AddList(asList(env.spec.tree.keystoneMap[name].modList));
        }
      }
    }
    doActorAttribsConditions(env, env.minion);
  }

  // Process attribute requirements
  // not ported: getSourceNameTooltipFunc, draws an item tooltip in the GUI
  {
    const reqMultItem = calcLib.mod(modDB, undefined, 'GlobalAttributeRequirements', 'GlobalItemAttributeRequirements');
    const reqMultGem = calcLib.mod(modDB, undefined, 'GlobalAttributeRequirements', 'GlobalGemAttributeRequirements');
    const reqMultWeapon = calcLib.mod(modDB, undefined, 'GlobalAttributeRequirements', 'GlobalItemAttributeRequirements', 'GlobalWeaponAttributeRequirements');
    output.GlobalItemAttributeRequirements = reqMultItem;
    output.GlobalGemAttributeRequirements = reqMultGem;
    output.GlobalWeaponAttributeRequirements = reqMultWeapon;
    const gemAttributeRequirementsSatisfiedByHighestAttribute = modDB.Flag(undefined, 'GemAttributeRequirementsSatisfiedByHighestAttribute');
    const attrTable = ['Str', 'Dex', 'Int'];
    let highestAttributeValue = 0;
    if (gemAttributeRequirementsSatisfiedByHighestAttribute) {
      // find highest attribute
      for (const attr of attrTable) {
        const checkedAttributeValue = output[attr] ?? 0;
        if (checkedAttributeValue > highestAttributeValue) {
          highestAttributeValue = checkedAttributeValue;
        }
      }
    }
    const ignoreAttrReq = modDB.Flag(undefined, 'IgnoreAttributeRequirements');
    const ignoreMainHandStr = modDB.Flag(undefined, 'IgnoreMainHandStrRequirement');
    const strengthSatisfiesMeleeFlag = modDB.Flag(undefined, 'StrengthSatisfiesMeleeWeaponsAndSkills');
    for (const attr of attrTable) {
      const breakdownAttr = attr;
      if (breakdown) {
        breakdown[`Req${attr}`] = {
          source: '',
          rowList: [],
          colList: [
            { label: attr, key: 'req' },
            { label: 'Source', key: 'source' },
            { label: 'Source Name', key: 'sourceName' },
          ],
        };
      }
      const out: any = { val: 0, source: undefined };
      for (const reqSource of env.requirementsTable) {
        if (isSet(reqSource[attr]) && reqSource[attr] > 0) {
          let req = 0;
          if (reqSource.source === 'Item') {
            if (reqSource.sourceItem.base.weapon) {
              if (!(ignoreMainHandStr && attr === 'Str' && reqSource.sourceSlot === 'Weapon 1')) {
                req = Math.floor(reqSource[attr] * reqMultWeapon);
              }
            } else {
              req = Math.floor(reqSource[attr] * reqMultItem);
            }
            output[`${attr}RequirementsOn${reqSource.sourceSlot}`] = req;
          } else if (reqSource.source === 'Gem') {
            req = Math.floor(reqSource[attr] * reqMultGem);
          } else if (reqSource.source === 'Support Gems') {
            req = Math.floor(reqSource[attr]);
          }
          // Jarngreipr // if it's a melee weapon or melee skill gem and your Strength is greater than or equal to the Dex/Int requirement
          const strengthSatisfiesMelee = strengthSatisfiesMeleeFlag ? (reqSource.source === 'Item' && reqSource.sourceItem.base.weapon ? env.data.weaponTypeInfo[reqSource.sourceItem.base.type].melee : reqSource.source === 'Gem' ? reqSource.sourceGem.gemData.tags.melee : undefined) : undefined;
          const satisfyingAttributeValue = gemAttributeRequirementsSatisfiedByHighestAttribute && reqSource.source === 'Gem' ? highestAttributeValue : out.val;
          if (req > (strengthSatisfiesMelee && attr !== 'Str' ? Math.max(satisfyingAttributeValue, output.Str) : satisfyingAttributeValue)) {
            out.val = req;
            out.source = reqSource;
          }
          if (breakdown) {
            const breakdownAttributeValue = gemAttributeRequirementsSatisfiedByHighestAttribute && reqSource.source === 'Gem' ? highestAttributeValue : output[breakdownAttr];
            const reqBool = req > (strengthSatisfiesMelee && breakdownAttr !== 'Str' ? Math.max(breakdownAttributeValue, output.Str) : breakdownAttributeValue);
            const row: any = {
              req: reqBool ? `${colorCodes.NEGATIVE}${luaStr(req)}` : req,
              reqNum: req,
              source: reqSource.source,
            };
            if (reqSource.source === 'Item') {
              const item = reqSource.sourceItem;
              row.sourceName = `${colorCodes[item.rarity]}${item.name}`;
              // not ported: row.sourceNameTooltip, draws an item tooltip in the GUI
            } else if (reqSource.source === 'Gem') {
              row.sourceName = s_format('%s%s ^7%d/%d', reqSource.sourceGem.color, reqSource.sourceGem.nameSpec, reqSource.sourceGem.level, reqSource.sourceGem.quality);
            } else if (reqSource.source === 'Support Gems') {
              const attrName = ({ Str: 'Strength', Dex: 'Dexterity', Int: 'Intelligence' } as Record<string, string>)[attr];
              row.sourceName = `${luaStr(reqSource[attr] / 5)} ${colorCodes[attrName.toUpperCase()]}${attrName} Support Gems`;
            }
            breakdown[`Req${breakdownAttr}`].rowList.push(row);
          }
        }
      }
      if (ignoreAttrReq) {
        out.val = 0;
      }
      output[`Req${attr}String`] = 0;
      const checkedAttributeStr = `Req${breakdownAttr}`;
      const checkedAttributeValue = output[breakdownAttr] ?? 0;
      if (out.val > (output[checkedAttributeStr] ?? 0)) {
        output[`${checkedAttributeStr}String`] = out.val;
        output[checkedAttributeStr] = out.val;
        output[`${checkedAttributeStr}Item`] = out.source;
        if (breakdown) {
          output[`${checkedAttributeStr}String`] = out.val > (gemAttributeRequirementsSatisfiedByHighestAttribute && out.source === 'Gem' ? highestAttributeValue : checkedAttributeValue) ? `${colorCodes.NEGATIVE}${luaStr(out.val)}` : out.val;
        }
      }
    }
  }

  // Calculate number of active heralds and auras affecting self
  if (env.mode_buffs) {
    const heraldList: any = {};
    const auraList: any = {};
    for (const activeSkill of env.player.activeSkillList) {
      if (activeSkill.skillTypes[SkillType.Herald] && !heraldList[activeSkill.skillCfg.skillName]) {
        heraldList[activeSkill.skillCfg.skillName] = true;
        modDB.multipliers.Herald = (modDB.multipliers.Herald ?? 0) + 1;
        modDB.conditions.AffectedByHerald = true;
      } else if (activeSkill.skillTypes[SkillType.Aura] && !activeSkill.skillTypes[SkillType.AuraAffectsEnemies] && !activeSkill.skillData.auraCannotAffectSelf && !auraList[activeSkill.skillCfg.skillName]) {
        auraList[activeSkill.skillCfg.skillName] = true;
        modDB.multipliers.AuraAffectingSelf = (modDB.multipliers.AuraAffectingSelf ?? 0) + 1;
      }
    }
  }

  // Deal with Consecrated Ground
  if (modDB.Flag(undefined, 'Condition:OnConsecratedGround')) {
    const effect = 1 + modDB.Sum('INC', undefined, 'ConsecratedGroundEffect') / 100;
    modDB.NewMod('LifeRegenPercent', 'BASE', 5 * effect, 'Consecrated Ground');
    modDB.NewMod('CurseEffectOnSelf', 'INC', -50 * effect, 'Consecrated Ground');
  }

  if (modDB.Flag(undefined, 'ManaAppliesToShockEffect')) {
    // Maximum Mana conversion from Lightning Mastery
    const multiplier = (modDB.Max(undefined, 'ImprovedManaAppliesToShockEffect') ?? 100) / 100;
    for (const value of modDB.Tabulate('INC', undefined, 'Mana')) {
      const mod = value.mod;
      const modifiers = calcLib.getConvertedModTags(mod, multiplier);
      modDB.NewMod('EnemyShockMagnitude', 'INC', Math.floor(mod.value * multiplier), mod.source as string, mod.flags, mod.keywordFlags, ...modifiers);
    }
  }
  if (modDB.Flag(undefined, 'ManaRegenAppliesToRageRegen')) {
    // Furious Wellspring
    for (const value of modDB.Tabulate('INC', undefined, 'ManaRegen')) {
      const mod = value.mod;
      modDB.NewMod('RageRegen', 'INC', mod.value, mod.source as string, mod.flags, mod.keywordFlags, ...mod.tags);
    }
  }

  // Combine buffs/debuffs
  const buffs: any = {};
  env.buffs = buffs;
  const guards: any = {};
  // used for a stable iteration order
  const guardOrder: any = [];
  const minionBuffs: any = {};
  env.minionBuffs = minionBuffs;
  const debuffs: any = {};
  env.debuffs = debuffs;
  const curses: any = [];
  const minionCurses: any = [];
  minionCurses.limit = 1;
  const linkSkills: any = [];
  const allyBuffs = env.partyMembers.Aura;
  const buffExports: any = { Aura: {}, Curse: {}, Warcry: {}, Link: {}, EnemyMods: {}, EnemyConditions: {}, PlayerMods: {} };
  let hasActiveSpectreSkill = false;
  for (const activeSkill of env.player.activeSkillList) {
    let skillFlags: any = activeSkill.activeEffect.statSet ? activeSkill.activeEffect.statSet.skillFlags : undefined;
    if (env.mode === 'CALCS') {
      skillFlags = activeSkill.activeEffect.statSetCalcs ? activeSkill.activeEffect.statSetCalcs.skillFlags : undefined;
    }
    if (!(skillFlags && skillFlags.disable)) {
      const skillId = activeSkill.activeEffect.grantedEffect.id;
      if (skillId && /^SummonSpectre/.test(skillId)) {
        hasActiveSpectreSkill = true;
        break;
      }
    }
  }
  if (hasActiveSpectreSkill) {
    for (let spectreId = 1; spectreId <= env.spec.build.spectreList.length; spectreId++) {
      const spectreData = data.minions[env.spec.build.spectreList[spectreId - 1]];
      for (let modId = 1; modId <= asList(spectreData.modList).length; modId++) {
        const modData = asList(spectreData.modList)[modId - 1];
        if (modData.name === 'EnemyCurseLimit' || modData.name === 'EnemyMarkLimit') {
          minionCurses.limit = modData.value + 1;
          break;
        } else if (modData.name === 'AllyModifier' && modData.type === 'LIST') {
          buffs.Spectre = buffs.Spectre ?? new ModList();
          minionBuffs.Spectre = minionBuffs.Spectre ?? new ModList();
          for (const [, modValue] of pairs(modData.value)) {
            const copyModValue = copyTable(modValue);
            copyModValue.source = `Spectre:${spectreData.name}`;
            asList(minionBuffs.Spectre).push(copyModValue);
            asList(buffs.Spectre).push(copyModValue);
          }
        } else if (modData.name === 'MinionModifier' && modData.type === 'LIST') {
          minionBuffs.Spectre = minionBuffs.Spectre ?? new ModList();
          for (const [, modValue] of pairs(modData.value)) {
            const copyModValue = copyTable(modValue);
            copyModValue.source = `Spectre:${spectreData.name}`;
            asList(minionBuffs.Spectre).push(copyModValue);
          }
        } else if (modData.name === 'PlayerModifier' && modData.type === 'LIST') {
          buffs.Spectre = buffs.Spectre ?? new ModList();
          for (const [, modValue] of pairs(modData.value)) {
            const copyModValue = copyTable(modValue);
            copyModValue.source = `Spectre:${spectreData.name}`;
            asList(buffs.Spectre).push(copyModValue);
          }
        }
      }
    }
  }

  // To support maximum sustainable stages for the following skills we need to get the data from already
  // computed cached versions to satisfy the order of operations.
  // See: https://github.com/PathOfBuildingCommunity/PathOfBuilding/pull/5164
  for (const activeSkill of env.player.activeSkillList) {
    let disabledFlag: any;
    if (env.mode === 'CALCS') {
      disabledFlag = activeSkill.activeEffect.statSetCalcs.skillFlags.disable;
    } else {
      disabledFlag = activeSkill.activeEffect.statSet.skillFlags.disable;
    }
    if (!disabledFlag && !(env.limitedSkills && env.limitedSkills[cacheSkillUUID(activeSkill, env)])) {
      if ((activeSkill.activeEffect.grantedEffect.name === 'Blight' || activeSkill.activeEffect.grantedEffect.name === 'Blight of Contagion' || activeSkill.activeEffect.grantedEffect.name === 'Blight of Atrophy') && activeSkill.skillPart === 2) {
        const [rate, duration] = getCachedOutputValue(env, activeSkill, 'Speed', 'Duration');
        const baseMaxStages = activeSkill.skillModList.Sum('BASE', env.player.mainSkill.skillCfg, 'BlightBaseMaxStages');
        const maximum = Math.min(Math.floor(rate * duration) - 1, baseMaxStages - 1);
        activeSkill.skillModList.NewMod(`Multiplier:${activeSkill.activeEffect.grantedEffect.name.replace(/\s+/g, '')}MaxStages`, 'BASE', maximum, 'Base');
        activeSkill.skillModList.NewMod(`Multiplier:${activeSkill.activeEffect.grantedEffect.name.replace(/\s+/g, '')}StageAfterFirst`, 'BASE', maximum, 'Base');
      }
      if (activeSkill.activeEffect.grantedEffect.name === 'Penance Brand of Dissipation' && activeSkill.skillPart === 2) {
        const [activation_frequency, duration] = getCachedOutputValue(env, activeSkill, 'HitSpeed', 'Duration'); // HitSpeed is the brand activation frequency
        const ticks = Math.max(Math.min(Math.floor((activation_frequency ?? 0) * duration) - 1, 19), 0);
        activeSkill.skillModList.NewMod('Multiplier:PenanceBrandofDissipationMaxStages', 'BASE', ticks, 'Base');
        activeSkill.skillModList.NewMod('Multiplier:PenanceBrandofDissipationStageAfterFirst', 'BASE', ticks, 'Base');
      }
      if ((activeSkill.activeEffect.grantedEffect.name === 'Scorching Ray' || activeSkill.activeEffect.grantedEffect.name === 'Scorching Ray of Immolation') && activeSkill.skillPart === 2) {
        const maximum = 7;
        activeSkill.skillModList.NewMod(`Multiplier:${activeSkill.activeEffect.grantedEffect.name.replace(/\s+/g, '')}MaxStages`, 'BASE', maximum, 'Base');
        activeSkill.skillModList.NewMod(`Multiplier:${activeSkill.activeEffect.grantedEffect.name.replace(/\s+/g, '')}StageAfterFirst`, 'BASE', maximum, 'Base');
      }
      if (activeSkill.activeEffect.grantedEffect.name === 'Earthquake of Amplification' && activeSkill.skillPart === 2) {
        const [duration] = getCachedOutputValue(env, activeSkill, 'Duration');
        const durationMulti = Math.floor(duration * 10);
        activeSkill.skillModList.NewMod('Multiplier:100msEarthquakeDuration', 'BASE', durationMulti, 'Skill:EarthquakeAltX');
      }
    }
  }

  let appliedCombustion = false;
  const warcryList: any = {};
  const minionCanReceiveRemnantBuffs = canReceiveRemnantBuffs(env.minion);
  for (const activeSkill of env.player.activeSkillList) {
    let skillFlags: any;
    if (env.mode === 'CALCS') {
      skillFlags = activeSkill.activeEffect.statSetCalcs.skillFlags;
    } else {
      skillFlags = activeSkill.activeEffect.statSet.skillFlags;
    }
    const skillModList = activeSkill.skillModList;
    const skillCfg = activeSkill.skillCfg;
    for (const buff of getSkillBuffs(env, activeSkill, skillModList)) {
      if (buff.cond && !skillModList.GetCondition(buff.cond, skillCfg)) {
        // Nothing!
      } else if (buff.enemyCond && !enemyDB.GetCondition(buff.enemyCond)) {
        // Also nothing :/
      } else if (buff.type === 'Buff') {
        if (env.mode_buffs && (!skillFlags.totem || buff.allowTotemBuff)) {
          const skillCfg2 = buff.activeSkillBuff ? skillCfg : undefined;
          const modStore = buff.activeSkillBuff ? skillModList : modDB;
          if (!buff.applyNotPlayer && !buff.remnantsAffectAllies) {
            activeSkill.buffSkill = true;
            modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
            const srcList = new ModList();
            const inc = modStore.Sum('INC', skillCfg2, 'BuffEffect', 'BuffEffectOnSelf', 'BuffEffectOnPlayer') + skillModList.Sum('INC', skillCfg2, `${buff.name.replace(/ /g, '')}Effect`);
            const more = modStore.More(skillCfg2, 'BuffEffect', 'BuffEffectOnSelf') * calcLib.mod(modStore, skillCfg2, 'Magnitude');
            srcList.ScaleAddList(asList(buff.modList), (1 + inc / 100) * more);
            mergeBuff(srcList, buffs, buff.name);
            if (activeSkill.skillData.thisIsNotABuff) {
              buffs[buff.name].notBuff = true;
            }
          }
          if (env.minion && !env.minion.hostile && (buff.applyMinions || buff.applyAllies || buff.remnantsAffectAllies && minionCanReceiveRemnantBuffs || skillModList.Flag(undefined, 'BuffAppliesToAllies') && !env.minion.modDB.Flag(undefined, 'HiddenMonster'))) {
            activeSkill.minionBuffSkill = true;
            env.minion.modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
            const srcList = new ModList();
            const inc = modStore.Sum('INC', skillCfg2, 'BuffEffect') + env.minion.modDB.Sum('INC', undefined, 'BuffEffectOnSelf');
            const more = modStore.More(skillCfg2, 'BuffEffect') * env.minion.modDB.More(undefined, 'BuffEffectOnSelf') * calcLib.mod(modStore, skillCfg2, 'Magnitude');
            srcList.ScaleAddList(asList(buff.modList), (1 + inc / 100) * more);
            mergeBuff(srcList, minionBuffs, buff.name);
          }
          if (partyTabEnableExportBuffs && (buff.remnantsAffectAllies || buff.applyAllies || skillModList.Flag(undefined, 'BuffAppliesToAllies') || skillModList.Flag(undefined, 'BuffAppliesToPartyMembers'))) {
            buffExports.Aura.otherEffects = buffExports.Aura.otherEffects ?? {};
            const otherEffects = buffExports.Aura.otherEffects;
            const inc = modStore.Sum('INC', skillCfg2, 'BuffEffect') + skillModList.Sum('INC', skillCfg2, `${buff.name.replace(/ /g, '')}Effect`);
            const more = modStore.More(skillCfg2, 'BuffEffect') * calcLib.mod(modStore, skillCfg2, 'Magnitude');
            const effectMult = (1 + inc / 100) * more;
            if (buff.remnantsAffectAllies) {
              const srcList = new ModList();
              srcList.ScaleAddList(asList(buff.modList), effectMult);
              // Merge at full export strength so duplicates use their strongest modifier.
              otherEffects[buff.name] = otherEffects[buff.name] ?? { effectMult: 1 };
              mergeBuff(srcList, otherEffects[buff.name], 'modList');
            } else {
              otherEffects[buff.name] = { effectMult, modList: buff.modList };
            }
          }
        }
      } else if (buff.type === 'Guard') {
        if (env.mode_buffs && (!skillFlags.totem || buff.allowTotemBuff)) {
          const skillCfg2 = buff.activeSkillBuff ? skillCfg : undefined;
          const modStore = buff.activeSkillBuff ? skillModList : modDB;
          if (!buff.applyNotPlayer) {
            activeSkill.buffSkill = true;
            const srcList = new ModList();
            const inc = modStore.Sum('INC', skillCfg2, 'BuffEffect', 'BuffEffectOnSelf', 'BuffEffectOnPlayer');
            const more = modStore.More(skillCfg2, 'BuffEffect', 'BuffEffectOnSelf') * calcLib.mod(modStore, skillCfg2, 'Magnitude');
            srcList.ScaleAddList(asList(buff.modList), (1 + inc / 100) * more);
            if (!guards[buff.name]) {
              guardOrder.push(buff.name);
            }
            mergeBuff(srcList, guards, buff.name);
          }
        }
      } else if (buff.type === 'Warcry') {
        if (env.mode_buffs) {
          const skillCfg2 = skillCfg;
          const modStore = skillModList ?? modDB;
          const warcryPower = modDB.Override(undefined, 'WarcryPower') ?? Math.max((modDB.Sum('BASE', undefined, 'WarcryPower') ?? 0) * (1 + (modDB.Sum('INC', undefined, 'WarcryPower') ?? 0) / 100), modDB.Sum('BASE', undefined, 'MinimumWarcryPower') ?? 0);
          const powerCap = skillModList.Sum('BASE', undefined, 'WarcryPowerCap');
          const powerPer = skillModList.Sum('BASE', undefined, 'WarcryPowerPer');
          const baseEmpowers = Math.floor(Math.min(warcryPower, powerCap) / powerPer);
          const warcryName = buff.name.replace(/ Cry/g, '').replace(/'s/g, '').replace(/ /g, '');
          const baseEmpowers2 = modStore.Sum('BASE', env.player.mainSkill.skillCfg, `${warcryName}EmpoweredAttacks`) + baseEmpowers;
          if (baseEmpowers2 > 0) {
            const extraEmpowers = modStore.Sum('BASE', undefined, 'ExtraEmpoweredAttacks') ?? 0;
            const EmpowerMultiplier = modStore.More(undefined, 'ExtraEmpoweredAttacks');
            const totalEmpowers = (baseEmpowers2 + extraEmpowers) * EmpowerMultiplier;
            env.player.modDB.NewMod(`Num${warcryName}Empowers`, 'BASE', totalEmpowers);
            if (!warcryList[buff.name]) {
              env.player.modDB.NewMod('Multiplier:EmpoweringWarcryCount', 'BASE', 1, buff.name);
              warcryList[buff.name] = true;
            }
            if (breakdown) {
              breakdown[`${warcryName}EmpoweringWarcryCount`] = [
                s_format('(%d / %d) ^8(Power / per = base)', Math.min(warcryPower, powerCap), powerPer),
                s_format('= ((%.2f + %.2f) x %.2f) ^8((base + extra) x more)', baseEmpowers2, extraEmpowers, EmpowerMultiplier),
                s_format('= %.2f', totalEmpowers),
              ];
            }
          }
          if (!activeSkill.skillModList.Flag(undefined, 'CannotShareWarcryBuffs')) {
            for (const warcryBuff of asList(buff.modList)) {
              if (warcryBuff.tags[0] && warcryBuff.tags[0].effectType === 'Warcry' && isSet(warcryBuff.tags[0].div)) {
                warcryBuff.tags[0].warcryPowerBonus = Math.floor((isSet(warcryBuff.tags[0].limit) ? Math.min(warcryPower, warcryBuff.tags[0].limit) : warcryPower) / warcryBuff.tags[0].div);
              }
            }
            const full_duration = calcSkillDuration(modStore, skillCfg2, activeSkill.skillData, env, enemyDB);
            const [actual_cooldown] = calcSkillCooldown(modStore, skillCfg2, activeSkill.skillData);
            const uptime = modDB.Flag(undefined, 'Condition:WarcryMaxHit') ? 1 : Math.min(full_duration / actual_cooldown, 1);
            const extraWarcryModList: any = activeSkill.activeEffect.grantedEffect.name === 'Rallying Cry' ? new ModList() : [];
            if (!modDB.Flag(undefined, 'CannotGainWarcryBuffs')) {
              if (!buff.applyNotPlayer) {
                activeSkill.buffSkill = true;
                modDB.conditions[`AffectedBy${warcryName}`] = true;
                const srcList = new ModList();
                const inc = modStore.Sum('INC', skillCfg2, 'BuffEffect', 'BuffEffectOnSelf', 'BuffEffectOnPlayer');
                const more = modStore.More(skillCfg2, 'BuffEffect', 'BuffEffectOnSelf') * calcLib.mod(modStore, skillCfg2, 'Magnitude');
                for (const warcryBuff of asList(buff.modList)) {
                  const mult = (1 + inc / 100) * more * (warcryBuff.tags[0].warcryPowerBonus ?? 1) * uptime;
                  srcList.ScaleAddList([warcryBuff], mult);
                }
                mergeBuff(srcList, buffs, buff.name);
              }
            }
            if (env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster')) {
              activeSkill.minionBuffSkill = true;
              env.minion.modDB.conditions[`AffectedBy${warcryName}`] = true;
              const srcList = new ModList();
              const inc = skillModList.Sum('INC', skillCfg2, 'BuffEffect') + env.minion.modDB.Sum('INC', skillCfg2, 'BuffEffectOnSelf');
              const more = skillModList.More(skillCfg2, 'BuffEffect') * env.minion.modDB.More(skillCfg2, 'BuffEffectOnSelf') * calcLib.mod(skillModList, skillCfg2, 'Magnitude');
              for (const warcryBuff of asList(buff.modList)) {
                const mult = (1 + inc / 100) * more * (warcryBuff.tags[0].warcryPowerBonus ?? 1) * uptime;
                srcList.ScaleAddList([warcryBuff], mult);
              }
              // Special handling for the minion side to add the flat damage bonus
              if (activeSkill.activeEffect.grantedEffect.name === 'Rallying Cry') {
                const warcryPowerBonus = Math.floor(Math.min(warcryPower, 30) / 5);
                const rallyingWeaponEffect = Math.floor(activeSkill.skillModList.Sum('BASE', env.player.mainSkill.skillCfg, 'RallyingCryAllyDamageBonusPer5Power') * warcryPowerBonus);
                const inc = modStore.Sum('INC', skillCfg2, 'BuffEffect') + env.minion.modDB.Sum('INC', skillCfg2, 'BuffEffectOnSelf');
                const rallyingBonusMoreMultiplier = 1 + (activeSkill.skillModList.Sum('BASE', env.player.mainSkill.skillCfg, 'RallyingCryMinionDamageBonusMultiplier') ?? 0);
                // Add all damage types
                const dmgTypeList = ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos'];
                for (const damageType of dmgTypeList) {
                  if (isSet(env.player.weaponData1[`${damageType}Min`])) {
                    extraWarcryModList.NewMod(`${damageType}Min`, 'BASE', env.player.weaponData1[`${damageType}Min`] * rallyingWeaponEffect / 100, 'Rallying Cry', 0n, KeywordFlag.Attack, { type: 'GlobalEffect', effectType: 'Warcry', div: 5, limit: 30 });
                  }
                  if (isSet(env.player.weaponData1[`${damageType}Max`])) {
                    extraWarcryModList.NewMod(`${damageType}Max`, 'BASE', env.player.weaponData1[`${damageType}Max`] * rallyingWeaponEffect / 100, 'Rallying Cry', 0n, KeywordFlag.Attack, { type: 'GlobalEffect', effectType: 'Warcry', div: 5, limit: 30 });
                  }
                }
                srcList.ScaleAddList(asList(extraWarcryModList), (1 + inc / 100) * rallyingBonusMoreMultiplier * uptime);
              }
              mergeBuff(srcList, minionBuffs, buff.name);
            }
            if (partyTabEnableExportBuffs) {
              const newModList = new ModList();
              const inc = skillModList.Sum('INC', skillCfg2, 'BuffEffect');
              const more = skillModList.More(skillCfg2, 'BuffEffect') * calcLib.mod(skillModList, skillCfg2, 'Magnitude');
              newModList.AddList(asList(buff.modList));
              newModList.AddList(asList(extraWarcryModList));
              buffExports.Warcry[buff.name] = { effectMult: (1 + inc / 100) * more * uptime, modList: newModList };
            }
          }
        }
      } else if (buff.type === 'Aura') {
        if (env.mode_buffs) {
          // Check for extra modifiers to apply to aura skills
          const extraAuraModList: any = [];
          for (const value of modDB.List(skillCfg, 'ExtraAuraEffect')) {
            let add = true;
            for (const mod of extraAuraModList) {
              if (compareModParams(mod, value.mod)) {
                mod.value = mod.value + value.mod.value;
                add = false;
                break;
              }
            }
            if (add) {
              extraAuraModList.push(copyTable(value.mod, true));
            }
          }
          if (!activeSkill.skillData.auraCannotAffectSelf) {
            const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect', 'BuffEffectOnSelf', 'AuraEffectOnSelf', 'AuraBuffEffect', 'SkillAuraEffectOnSelf');
            const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect', 'BuffEffectOnSelf', 'AuraEffectOnSelf', 'AuraBuffEffect', 'SkillAuraEffectOnSelf') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
            const mult = (1 + inc / 100) * more;
            if (modDB.Flag(undefined, 'AlliesAurasCannotAffectSelf') || !allyBuffs.Aura || !allyBuffs.Aura[buff.name] || allyBuffs.Aura[buff.name].effectMult / 100 <= mult) {
              activeSkill.buffSkill = true;
              modDB.conditions.AffectedByAura = true;
              if (buff.name.slice(0, 4) === 'Vaal') {
                modDB.conditions[`AffectedBy${buff.name.slice(5).replace(/ /g, '')}`] = true;
              }
              modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
              const srcList = new ModList();
              srcList.ScaleAddList(asList(buff.modList), mult);
              srcList.ScaleAddList(extraAuraModList, mult);
              mergeBuff(srcList, buffs, buff.name);
            }
          }
          if (!(modDB.Flag(undefined, 'SelfAurasCannotAffectAllies') || modDB.Flag(undefined, 'SelfAurasOnlyAffectYou') || modDB.Flag(undefined, 'SelfAuraSkillsCannotAffectAllies'))) {
            if (env.minion && (!env.minion.hostile || modDB.Flag(undefined, 'AurasAffectEnemies')) && !env.minion.modDB.Flag(undefined, 'HiddenMonster')) {
              const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect') + env.minion.modDB.Sum('INC', skillCfg, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
              const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect') * env.minion.modDB.More(skillCfg, 'BuffEffectOnSelf', 'AuraEffectOnSelf') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
              const mult = (1 + inc / 100) * more;
              if (!allyBuffs.Aura || !allyBuffs.Aura[buff.name] || allyBuffs.Aura[buff.name].effectMult / 100 <= mult) {
                activeSkill.minionBuffSkill = true;
                env.minion.modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
                env.minion.modDB.conditions.AffectedByAura = true;
                const srcList = new ModList();
                srcList.ScaleAddList(asList(buff.modList), mult);
                srcList.ScaleAddList(extraAuraModList, mult);
                mergeBuff(srcList, minionBuffs, buff.name);
              }
            }
            const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect');
            const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
            const mult = (1 + inc / 100) * more;
            const newModList = new ModList();
            newModList.AddList(asList(buff.modList));
            newModList.AddList(extraAuraModList);
            if (buffExports.Aura[buff.name]) {
              buffExports.Aura[`${buff.name}_Debuff`] = buffExports.Aura[buff.name];
            }
            buffExports.Aura[buff.name] = { effectMult: mult, modList: newModList };
          }
          let totemFlag: any;
          if (env.mode === 'CALCS') {
            totemFlag = env.player.mainSkill.activeEffect.statSetCalcs.skillFlags.totem;
          } else {
            totemFlag = env.player.mainSkill.activeEffect.statSet.skillFlags.totem;
          }
          if (totemFlag && !(modDB.Flag(undefined, 'SelfAurasCannotAffectAllies') || modDB.Flag(undefined, 'SelfAuraSkillsCannotAffectAllies'))) {
            activeSkill.totemBuffSkill = true;
            env.player.mainSkill.skillModList.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
            env.player.mainSkill.skillModList.conditions.AffectedByAura = true;

            const srcList = new ModList();
            const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect', 'AuraBuffEffect');
            const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect', 'AuraBuffEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
            const lists = [extraAuraModList, buff.modList];
            let scale = (1 + inc / 100) * more;
            scale = Math.max(scale, 0);

            for (const modList of lists) {
              for (const mod of asList(modList)) {
                if (mod.name === 'EnergyShield' || mod.name === 'Armour' || mod.name === 'Evasion' || /Resist?M?a?x?$/.test(mod.name)) {
                  const totemMod = copyTable(mod);
                  totemMod.name = `Totem${totemMod.name}`;
                  if (scale !== 1) {
                    if (typeof totemMod.value === 'number') {
                      totemMod.value = Math.floor(totemMod.value) === totemMod.value ? Math.trunc(round(totemMod.value * scale, 2)) : totemMod.value * scale;
                    } else if (totemMod.value && typeof totemMod.value === 'object' && totemMod.value.mod) {
                      totemMod.value.mod.value = Math.floor(totemMod.value.mod.value) === totemMod.value.mod.value ? Math.trunc(round(totemMod.value.mod.value * scale, 2)) : totemMod.value.mod.value * scale;
                    }
                  }
                  srcList.AddMod(totemMod);
                }
              }
            }
            mergeBuff(srcList, buffs, `Totem ${buff.name}`);
          }
          // check if aura has a debuff added to it, but does not have an auraDebuff
          if (env.mode_effective && modDB.List(skillCfg, 'ExtraAuraDebuffEffect').length > 0 && !modDB.Flag(undefined, 'SelfAurasOnlyAffectYou')) {
            let auraDebuffFound = false;
            for (const buff of activeSkill.buffList) {
              if (buff.type === 'AuraDebuff') {
                auraDebuffFound = true;
                break;
              }
            }
            if (!auraDebuffFound) {
              activeSkill.debuffSkill = true;
              const extraAuraModList: any = [];
              for (const value of modDB.List(skillCfg, 'ExtraAuraDebuffEffect')) {
                let add = true;
                for (const mod of extraAuraModList) {
                  if (compareModParams(mod, value.mod)) {
                    mod.value = mod.value + value.mod.value;
                    add = false;
                    break;
                  }
                }
                if (add) {
                  extraAuraModList.push(copyTable(value.mod, true));
                }
              }
              const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect', 'DebuffEffect');
              const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect', 'DebuffEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
              let mult = (1 + inc / 100) * more;
              const newModList = new ModList();
              newModList.AddList(extraAuraModList);
              buffExports.Aura[`${buff.name}${buffExports.Aura[buff.name] ? '_Debuff' : ''}`] = { effectMult: mult, modList: newModList };
              if (allyBuffs.AuraDebuff && allyBuffs.AuraDebuff[buff.name] && allyBuffs.AuraDebuff[buff.name].effectMult / 100 > mult) {
                mult = 0;
              }
              mergeBuff(newModList, debuffs, buff.name);
            }
          }
        }
      } else if (buff.type === 'Debuff' || buff.type === 'AuraDebuff') {
        let stackCount: any;
        if (buff.stackVar) {
          stackCount = skillModList.Sum('BASE', skillCfg, `Multiplier:${buff.stackVar}`);
          if (isSet(buff.stackLimit)) {
            stackCount = Math.min(stackCount, buff.stackLimit);
          } else if (buff.stackLimitVar) {
            stackCount = Math.min(stackCount, skillModList.Sum('BASE', skillCfg, `Multiplier:${buff.stackLimitVar}`));
          }
        } else {
          stackCount = activeSkill.skillData.stackCount ?? 1;
        }
        if (env.mode_effective && stackCount > 0) {
          activeSkill.debuffSkill = true;
          enemyDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
          modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
          const srcList = new ModList();
          let mult = 1;
          const extraAuraModList: any = [];
          if (buff.type === 'AuraDebuff') {
            for (const value of modDB.List(skillCfg, 'ExtraAuraDebuffEffect')) {
              let add = true;
              for (const mod of extraAuraModList) {
                if (compareModParams(mod, value.mod)) {
                  mod.value = mod.value + value.mod.value;
                  add = false;
                  break;
                }
              }
              if (add) {
                extraAuraModList.push(copyTable(value.mod, true));
              }
            }
            mult = 0;
            if (!modDB.Flag(undefined, 'SelfAurasOnlyAffectYou')) {
              const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect', 'DebuffEffect');
              const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect', 'DebuffEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
              mult = (1 + inc / 100) * more;
              const newModList: any = [];
              for (const mod of asList(buff.modList)) {
                newModList.push(mod);
              }
              for (const mod of extraAuraModList) {
                newModList.push(mod);
              }
              // A full modlist causes issues with copy table for mine auras
              //local newModList = new("ModList"):ModList()
              //newModList:AddList(buff.modList)
              //newModList:AddList(extraAuraModList)
              buffExports.Aura[`${buff.name}${buffExports.Aura[buff.name] ? '_Debuff' : ''}`] = { effectMult: mult, modList: newModList };
              if (allyBuffs.AuraDebuff && allyBuffs.AuraDebuff[buff.name] && allyBuffs.AuraDebuff[buff.name].effectMult / 100 > mult) {
                mult = 0;
              }
            }
          }
          if (buff.type === 'Debuff') {
            const specificDebuffMult = calcLib.mod(skillModList, skillCfg, `${buff.name.replace(/ /g, '')}Magnitude`); // non-skill mods specific to that debuff type
            const skillMagnitudeMult = calcLib.mod(skillModList, skillCfg, 'Magnitude');
            const inc = skillModList.Sum('INC', skillCfg, 'DebuffEffect');
            const more = skillModList.More(skillCfg, 'DebuffEffect') * skillMagnitudeMult * specificDebuffMult;
            mult = (1 + inc / 100) * more;
          }
          srcList.ScaleAddList(asList(buff.modList), mult * stackCount);
          srcList.ScaleAddList(extraAuraModList, mult * stackCount);
          if (isSet(activeSkill.skillData.stackCount) || buff.stackVar) {
            srcList.NewMod(`Multiplier:${buff.name}Stack`, 'BASE', stackCount, buff.name);
          }
          mergeBuff(srcList, debuffs, buff.name);
        }
      } else if (buff.type === 'Curse' || buff.type === 'CurseBuff') {
        const mark = activeSkill.skillTypes[SkillType.Mark];
        modDB.conditions[`SelfCast${buff.name.replace(/ /g, '')}`] = !(activeSkill.skillTypes[SkillType.Triggered] || activeSkill.skillTypes[SkillType.Aura]);
        if (env.mode_effective && (!enemyDB.Flag(undefined, 'Hexproof') || modDB.Flag(undefined, 'CursesIgnoreHexproof') || activeSkill.skillData.ignoreCurseLimit || activeSkill.skillData.ignoreHexproof) || mark) {
          const curse: any = {
            name: buff.name,
            fromPlayer: true,
            priority: determineCursePriority(buff.name, activeSkill),
            isMark: mark,
            ignoreCurseLimit: (modDB.Flag(activeSkill.skillCfg, 'CursesIgnoreCurseLimit') || activeSkill.skillData.ignoreCurseLimit || activeSkill.skillModList.Flag(undefined, 'CursesIgnoreCurseLimit')) && !mark || false,
            socketedCursesHexLimit: modDB.Flag(activeSkill.skillCfg, 'SocketedCursesAdditionalLimit'),
          };
          let inc = skillModList.Sum('INC', skillCfg, 'CurseEffect') + enemyDB.Sum('INC', undefined, 'CurseEffectOnSelf');
          if (activeSkill.skillTypes[SkillType.Aura]) {
            inc = inc + skillModList.Sum('INC', skillCfg, 'AuraEffect');
          }
          let more = skillModList.More(skillCfg, 'CurseEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
          const moreMark = more;
          // This is non-ideal, but the only More for enemy is the boss effect
          if (!curse.isMark) {
            more = more * enemyDB.More(undefined, 'CurseEffectOnSelf');
          }
          let mult = 0;
          if (!(modDB.Flag(undefined, 'SelfAurasOnlyAffectYou') && activeSkill.skillTypes[SkillType.Aura])) { //If your aura only effect you blasphemy does nothing
            mult = (1 + inc / 100) * more;
          }
          if (buff.type === 'Curse') {
            curse.modList = new ModList();
            curse.modList.ScaleAddList(asList(buff.modList), mult, true);
            if (partyTabEnableExportBuffs) {
              buffExports.Curse[buff.name] = { isMark: curse.isMark, effectMult: curse.isMark ? mult : (1 + inc / 100) * moreMark, modList: buff.modList };
            }
          } else {
            // Curse applies a buff; scale by curse effect, then buff effect
            const temp = new ModList();
            temp.ScaleAddList(asList(buff.modList), mult, true);
            curse.buffModList = new ModList();
            const buffInc = modDB.Sum('INC', skillCfg, 'BuffEffectOnSelf');
            const buffMore = modDB.More(skillCfg, 'BuffEffectOnSelf');
            curse.buffModList.ScaleAddList(asList(temp), (1 + buffInc / 100) * buffMore, true);
            if (env.minion) {
              curse.minionBuffModList = new ModList();
              const buffInc = env.minion.modDB.Sum('INC', undefined, 'BuffEffectOnSelf');
              const buffMore = env.minion.modDB.More(undefined, 'BuffEffectOnSelf');
              curse.minionBuffModList.ScaleAddList(asList(temp), (1 + buffInc / 100) * buffMore, true);
            }
          }
          curses.push(curse);
        }
      } else if (buff.type === 'Link') {
        const linksApplyToMinions = env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster') && modDB.Flag(undefined, 'Condition:CanLinkToMinions') && modDB.Flag(undefined, 'Condition:LinkedToMinion') && !env.minion.modDB.Flag(undefined, 'Condition:CannotBeDamaged') && !env.minion.mainSkill.summonSkill.skillTypes[(SkillType as any).MinionsAreUndamageable];
        if (env.mode_buffs && linkSkills.length < 1 && (partyTabEnableExportBuffs || linksApplyToMinions)) {
          // Check for extra modifiers to apply to link skills
          const extraLinkModList: any = [];
          for (const value of modDB.List(skillCfg, 'ExtraLinkEffect')) {
            let add = true;
            for (const mod of extraLinkModList) {
              if (compareModParams(mod, value.mod)) {
                mod.value = mod.value + value.mod.value;
                add = false;
                break;
              }
            }
            if (add) {
              extraLinkModList.push(copyTable(value.mod, true));
              // special handling to add this early
              if (value.mod.name === 'ParentNonUniqueFlasksAppliedToYou') {
                nonUniqueFlasksApplyToMinion = true;
              }
            }
          }
          let inc = skillModList.Sum('INC', skillCfg, 'LinkEffect', 'BuffEffect');
          let more = skillModList.More(skillCfg, 'LinkEffect', 'BuffEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
          let mult = (1 + inc / 100) * more;
          if (partyTabEnableExportBuffs) {
            const newModList = new ModList();
            newModList.AddList(asList(buff.modList));
            newModList.AddList(extraLinkModList);
            buffExports.Link[buff.name] = { effectMult: mult, modList: newModList };
          }
          if (linksApplyToMinions) {
            activeSkill.minionBuffSkill = true;
            env.minion.modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
            env.minion.modDB.conditions.AffectedByLink = true;
            const srcList = new ModList();
            inc = inc + env.minion.modDB.Sum('INC', undefined, 'BuffEffectOnSelf', 'LinkEffectOnSelf');
            more = more * env.minion.modDB.More(undefined, 'BuffEffectOnSelf', 'LinkEffectOnSelf');
            mult = (1 + inc / 100) * more;
            srcList.ScaleAddList(asList(buff.modList), mult);
            srcList.ScaleAddList(extraLinkModList, mult);
            mergeBuff(srcList, minionBuffs, buff.name);
            linkSkills[0] = buff.name;
          }
        }
      }
    }
    if (activeSkill.skillModList.Flag(undefined, 'Condition:CanWither') || activeSkill.minion && env.minion && env.minion.modDB.Flag(undefined, 'Condition:CanWither')) {
      const effect = activeSkill.minion ? 5 : Math.floor(5 * (1 + modDB.Sum('INC', undefined, 'WitherEffect') / 100));
      modDB.NewMod('WitherEffectStack', 'MAX', effect);
      if (!activeSkill.minion) {
        modDB.NewMod('WitherPlayerEffectStack', 'MAX', effect);
      }
    }
    if (activeSkill.skillModList.Flag(undefined, 'ApplyCriticalWeakness')) {
      modDB.NewMod('ApplyCriticalWeakness', 'FLAG', true);
    }
    if (activeSkill.skillModList.Flag(undefined, 'CanParry')) {
      modDB.NewMod('CanParry', 'FLAG', true);
    }
    //Handle combustion
    if (enemyDB.Flag(undefined, 'Condition:Ignited') && (activeSkill.skillTypes[SkillType.Damage] || activeSkill.skillTypes[SkillType.Attack]) && !appliedCombustion) {
      for (const support of activeSkill.supportList) {
        if (support.grantedEffect.name === 'Combustion') {
          if (!activeSkill.skillModList.Flag(activeSkill.skillCfg, 'CannotIgnite')) {
            const value = activeSkill.skillModList.Sum('BASE', activeSkill.skillCfg, 'CombustionFireResist');
            enemyDB.NewMod('FireResist', 'BASE', value, 'Combustion', { type: 'GlobalEffect', effectType: 'Debuff', effectName: 'Combustion' }, { type: 'Condition', var: 'Ignited' });
            appliedCombustion = true;
          }
          break;
        }
      }
    }
    if (activeSkill.minion && activeSkill.minion.activeSkillList) {
      const castingMinion = activeSkill.minion;
      for (const activeMinionSkill of activeSkill.minion.activeSkillList) {
        const skillModList = activeMinionSkill.skillModList;
        const skillCfg = activeMinionSkill.skillCfg;
        for (const buff of activeMinionSkill.buffList) {
          if (buff.type === 'Buff') {
            if (env.mode_buffs && activeMinionSkill.skillData.enable) {
              const skillCfg2 = buff.activeSkillBuff ? skillCfg : undefined;
              const modStore = buff.activeSkillBuff ? skillModList : castingMinion.modDB;
              if (buff.applyAllies) {
                activeMinionSkill.buffSkill = true;
                modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
                const srcList = new ModList();
                const inc = modStore.Sum('INC', skillCfg2, 'BuffEffect', 'BuffEffectOnPlayer') + modDB.Sum('INC', undefined, 'BuffEffectOnSelf');
                const more = modStore.More(skillCfg2, 'BuffEffect', 'BuffEffectOnPlayer') * modDB.More(undefined, 'BuffEffectOnSelf') * calcLib.mod(skillModList, skillCfg2, 'Magnitude');
                srcList.ScaleAddList(asList(buff.modList), (1 + inc / 100) * more);
                mergeBuff(srcList, buffs, buff.name);
                mergeBuff(buff.modList, buffs, buff.name);
                if (activeMinionSkill.skillData.thisIsNotABuff) {
                  buffs[buff.name].notBuff = true;
                }
                if (partyTabEnableExportBuffs) {
                  const inc = modStore.Sum('INC', skillCfg2, 'BuffEffect');
                  const more = modStore.More(skillCfg2, 'BuffEffect');
                  buffExports.Aura.otherEffects = buffExports.Aura.otherEffects ?? {};
                  buffExports.Aura.otherEffects[buff.name] = { effectMult: (1 + inc / 100) * more, modList: buff.modList };
                }
              }
              const envMinionCheck = env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster') ? env.minion === castingMinion || buff.applyAllies : undefined;
              if (buff.applyMinions || envMinionCheck) {
                activeMinionSkill.minionBuffSkill = true;
                if (envMinionCheck) {
                  env.minion.modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
                } else {
                  activeSkill.minion.modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
                }
                const srcList = new ModList();
                const inc = modStore.Sum('INC', skillCfg2, 'BuffEffect', env.minion === castingMinion ? 'BuffEffectOnSelf' : undefined);
                const more = modStore.More(skillCfg2, 'BuffEffect', env.minion === castingMinion ? 'BuffEffectOnSelf' : undefined) * calcLib.mod(modStore, skillCfg2, 'Magnitude');
                srcList.ScaleAddList(asList(buff.modList), (1 + inc / 100) * more);
                mergeBuff(srcList, minionBuffs, buff.name);
                mergeBuff(buff.modList, minionBuffs, buff.name);
                if (activeMinionSkill.skillData.thisIsNotABuff) {
                  buffs[buff.name].notBuff = true;
                }
              }
            }
          } else if (buff.type === 'Aura') {
            if (env.mode_buffs && activeMinionSkill.skillData.enable) {
              // Check for extra modifiers to apply to aura skills
              const extraAuraModList: any = [];
              for (const value of activeSkill.minion.modDB.List(skillCfg, 'ExtraAuraEffect')) {
                let add = true;
                for (const mod of extraAuraModList) {
                  if (compareModParams(mod, value.mod)) {
                    mod.value = mod.value + value.mod.value;
                    add = false;
                    break;
                  }
                }
                if (add) {
                  extraAuraModList.push(copyTable(value.mod, true));
                }
              }
              if (!(activeSkill.minion.modDB.Flag(undefined, 'SelfAurasCannotAffectAllies') || activeSkill.minion.modDB.Flag(undefined, 'SelfAurasOnlyAffectYou') || activeSkill.minion.modDB.Flag(undefined, 'SelfAuraSkillsCannotAffectAllies'))) {
                if (!modDB.Flag(undefined, 'AlliesAurasCannotAffectSelf') && !modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`]) {
                  const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect', 'BuffEffectOnPlayer', 'AuraBuffEffect') + modDB.Sum('INC', skillCfg, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
                  const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect', 'AuraBuffEffect') * modDB.More(skillCfg, 'BuffEffectOnSelf', 'AuraEffectOnSelf') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
                  const mult = (1 + inc / 100) * more;
                  if (!allyBuffs.Aura || !allyBuffs.Aura[buff.name] || allyBuffs.Aura[buff.name].effectMult / 100 <= mult) {
                    activeMinionSkill.buffSkill = true;
                    modDB.conditions.AffectedByAura = true;
                    if (buff.name.slice(0, 4) === 'Vaal') {
                      modDB.conditions[`AffectedBy${buff.name.slice(5).replace(/ /g, '')}`] = true;
                    }
                    modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
                    const srcList = new ModList();
                    srcList.ScaleAddList(asList(buff.modList), mult);
                    srcList.ScaleAddList(extraAuraModList, mult);
                    setSpectreSource(srcList, buff.name, activeSkill, castingMinion);
                    mergeBuff(srcList, buffs, buff.name);
                  }
                }
                if (env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster') && !env.minion.modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] && (env.minion !== activeSkill.minion || !activeSkill.skillData.auraCannotAffectSelf)) {
                  const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect') + env.minion.modDB.Sum('INC', skillCfg, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
                  const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect') * env.minion.modDB.More(skillCfg, 'BuffEffectOnSelf', 'AuraEffectOnSelf') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
                  const mult = (1 + inc / 100) * more;
                  if (!allyBuffs.Aura || !allyBuffs.Aura[buff.name] || allyBuffs.Aura[buff.name].effectMult / 100 <= mult) {
                    activeMinionSkill.minionBuffSkill = true;
                    env.minion.modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
                    env.minion.modDB.conditions.AffectedByAura = true;
                    const srcList = new ModList();
                    srcList.ScaleAddList(asList(buff.modList), mult);
                    srcList.ScaleAddList(extraAuraModList, mult);
                    setSpectreSource(srcList, buff.name, activeSkill, castingMinion);
                    mergeBuff(srcList, minionBuffs, buff.name);
                  }
                }
                const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect');
                const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
                const mult = (1 + inc / 100) * more;
                const newModList = new ModList();
                newModList.AddList(asList(buff.modList));
                newModList.AddList(extraAuraModList);
                setSpectreSource(newModList, buff.name, activeSkill, castingMinion);
                if (buffExports.Aura[buff.name]) {
                  buffExports.Aura[`${buff.name}_Debuff`] = buffExports.Aura[buff.name];
                }
                buffExports.Aura[buff.name] = { effectMult: mult, modList: newModList };
                let totemFlag: any;
                if (env.mode === 'CALCS') {
                  totemFlag = env.player.mainSkill.activeEffect.statSetCalcs.skillFlags.totem;
                } else {
                  totemFlag = env.player.mainSkill.activeEffect.statSet.skillFlags.totem;
                }
                if (totemFlag && !env.player.mainSkill.skillModList.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`]) {
                  activeMinionSkill.totemBuffSkill = true;
                  env.player.mainSkill.skillModList.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
                  env.player.mainSkill.skillModList.conditions.AffectedByAura = true;

                  const srcList = new ModList();
                  const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect', 'AuraBuffEffect');
                  const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect', 'AuraBuffEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
                  const lists = [extraAuraModList, buff.modList];
                  let scale = (1 + inc / 100) * more;
                  scale = Math.max(scale, 0);

                  for (const modList of lists) {
                    for (const mod of asList(modList)) {
                      if (mod.name === 'EnergyShield' || mod.name === 'Armour' || mod.name === 'Evasion' || /Resist?M?a?x?$/.test(mod.name)) {
                        const totemMod = copyTable(mod);
                        totemMod.name = `Totem${totemMod.name}`;
                        if (scale !== 1) {
                          if (typeof totemMod.value === 'number') {
                            totemMod.value = Math.floor(totemMod.value) === totemMod.value ? Math.trunc(round(totemMod.value * scale, 2)) : totemMod.value * scale;
                          } else if (totemMod.value && typeof totemMod.value === 'object' && totemMod.value.mod) {
                            totemMod.value.mod.value = Math.floor(totemMod.value.mod.value) === totemMod.value.mod.value ? Math.trunc(round(totemMod.value.mod.value * scale, 2)) : totemMod.value.mod.value * scale;
                          }
                        }
                        srcList.AddMod(totemMod);
                      }
                    }
                  }
                  setSpectreSource(srcList, undefined, activeSkill, castingMinion);
                  mergeBuff(srcList, buffs, `Totem ${buff.name}`);
                }
              }
            }
          } else if (buff.type === 'Curse') {
            if (env.mode_effective && activeMinionSkill.skillData.enable && (!enemyDB.Flag(undefined, 'Hexproof') || activeMinionSkill.skillTypes[SkillType.Mark])) {
              const curse: any = {
                name: buff.name,
                priority: determineCursePriority(buff.name, activeMinionSkill),
              };
              const inc = skillModList.Sum('INC', skillCfg, 'CurseEffect') + enemyDB.Sum('INC', undefined, 'CurseEffectOnSelf');
              const more = skillModList.More(skillCfg, 'CurseEffect') * enemyDB.More(undefined, 'CurseEffectOnSelf') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
              curse.modList = new ModList();
              curse.modList.ScaleAddList(asList(buff.modList), (1 + inc / 100) * more);
              minionCurses.push(curse);
            }
          } else if (buff.type === 'Debuff' || buff.type === 'AuraDebuff') {
            let stackCount: any;
            if (buff.stackVar) {
              stackCount = skillModList.Sum('BASE', skillCfg, `Multiplier:${buff.stackVar}`);
              if (isSet(buff.stackLimit)) {
                stackCount = Math.min(stackCount, buff.stackLimit);
              } else if (buff.stackLimitVar) {
                stackCount = Math.min(stackCount, skillModList.Sum('BASE', skillCfg, `Multiplier:${buff.stackLimitVar}`));
              }
            } else {
              stackCount = activeMinionSkill.skillData.stackCount ?? 1;
            }
            if (env.mode_effective && stackCount > 0) {
              activeMinionSkill.debuffSkill = true;
              const srcList = new ModList();
              let mult = 1;
              if (buff.type === 'AuraDebuff') {
                mult = 0;
                if (!skillModList.Flag(undefined, 'SelfAurasOnlyAffectYou')) {
                  const inc = skillModList.Sum('INC', skillCfg, 'AuraEffect', 'BuffEffect', 'DebuffEffect');
                  const more = skillModList.More(skillCfg, 'AuraEffect', 'BuffEffect', 'DebuffEffect') * calcLib.mod(skillModList, skillCfg, 'Magnitude');
                  mult = (1 + inc / 100) * more;
                  if (!enemyDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`]) {
                    buffExports.Aura[`${buff.name}${buffExports.Aura[buff.name] ? '_Debuff' : ''}`] = { effectMult: mult, modList: buff.modList };
                    if (allyBuffs.AuraDebuff && allyBuffs.AuraDebuff[buff.name] && allyBuffs.AuraDebuff[buff.name].effectMult / 100 > mult) {
                      mult = 0;
                    }
                  } else {
                    mult = 0;
                  }
                }
              }
              enemyDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
              if (env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster') && env.minion === activeSkill.minion) {
                env.minion.modDB.conditions[`AffectedBy${buff.name.replace(/ /g, '')}`] = true;
              }
              if (buff.type === 'Debuff') {
                const inc = skillModList.Sum('INC', skillCfg, 'DebuffEffect');
                const more = skillModList.More(skillCfg, 'DebuffEffect');
                mult = (1 + inc / 100) * more;
              }
              srcList.ScaleAddList(asList(buff.modList), mult * stackCount);
              if (isSet(activeMinionSkill.skillData.stackCount) || buff.stackVar) {
                srcList.NewMod(`Multiplier:${buff.name}Stack`, 'BASE', activeMinionSkill.skillData.stackCount, buff.name);
              }
              mergeBuff(srcList, debuffs, buff.name);
            }
          }
        }
      }
    }
  }
  if (allyBuffs.otherEffects) {
    for (const [buffName, buff] of pairs(allyBuffs.otherEffects)) {
      const remnantBuff = isRemnantBuff(buff.modList);
      modDB.conditions[`AffectedBy${buffName.replace(/ /g, '')}`] = true;
      const inc = modDB.Sum('INC', undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
      const more = modDB.More(undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
      const srcList = new ModList();
      srcList.ScaleAddList(asList(buff.modList), (buff.effectMult + inc) / 100 * more);
      mergeBuff(srcList, buffs, buffName);
      if (remnantBuff && minionCanReceiveRemnantBuffs || !remnantBuff && env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster')) {
        env.minion.modDB.conditions[`AffectedBy${buffName.replace(/ /g, '')}`] = true;
        const inc = env.minion.modDB.Sum('INC', undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
        const more = env.minion.modDB.More(undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
        const srcList = new ModList();
        srcList.ScaleAddList(asList(buff.modList), (buff.effectMult + inc) / 100 * more);
        mergeBuff(srcList, minionBuffs, buffName);
      }
    }
  }
  if (allyBuffs.Aura) {
    for (const [auraName, aura] of pairs(allyBuffs.Aura)) {
      if (auraName !== 'Vaal') {
        const auraNameCompressed = auraName.replace(/ /g, '');
        if (!modDB.Flag(undefined, 'AlliesAurasCannotAffectSelf') && !modDB.conditions[`AffectedBy${auraNameCompressed}`]) {
          modDB.conditions.AffectedByAura = true;
          modDB.conditions[`AffectedBy${auraNameCompressed}`] = true;
          const srcList = new ModList();
          srcList.ScaleAddList(asList(aura.modList), aura.effectMult / 100);
          mergeBuff(srcList, buffs, auraName);
        }
        if (env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster') && !env.minion.modDB.conditions[`AffectedBy${auraNameCompressed}`]) {
          env.minion.modDB.conditions.AffectedByAura = true;
          env.minion.modDB.conditions[`AffectedBy${auraNameCompressed}`] = true;
          const srcList = new ModList();
          srcList.ScaleAddList(asList(aura.modList), aura.effectMult / 100);
          mergeBuff(srcList, minionBuffs, auraName);
        }
      }
    }
    if (allyBuffs.Aura.Vaal) {
      for (const [auraName, aura] of pairs(allyBuffs.Aura.Vaal)) {
        const auraNameCompressed = auraName.replace(/ /g, '');
        if (!modDB.Flag(undefined, 'AlliesAurasCannotAffectSelf') && !modDB.conditions[`AffectedBy${auraNameCompressed}`]) {
          modDB.conditions.AffectedByAura = true;
          modDB.conditions[`AffectedBy${auraName.slice(5).replace(/ /g, '')}`] = true;
          modDB.conditions[`AffectedBy${auraNameCompressed}`] = true;
          const srcList = new ModList();
          srcList.ScaleAddList(asList(aura.modList), aura.effectMult / 100);
          mergeBuff(srcList, buffs, auraName);
        }
        if (env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster') && !env.minion.modDB.conditions[`AffectedBy${auraNameCompressed}`]) {
          env.minion.modDB.conditions.AffectedByAura = true;
          env.minion.modDB.conditions[`AffectedBy${auraNameCompressed}`] = true;
          const srcList = new ModList();
          srcList.ScaleAddList(asList(aura.modList), aura.effectMult / 100);
          mergeBuff(srcList, minionBuffs, auraName);
        }
      }
    }
  }
  if (allyBuffs.AuraDebuff && env.mode_effective) {
    for (const [auraName, aura] of pairs(allyBuffs.AuraDebuff)) {
      if (auraName !== 'Vaal') {
        const auraNameCompressed = auraName.replace(/ /g, '');
        if (!enemyDB.conditions[`AffectedBy${auraNameCompressed}`]) {
          enemyDB.conditions[`AffectedBy${auraNameCompressed}`] = true;
          modDB.conditions[`AffectedBy${auraNameCompressed}`] = true;
          const srcList = new ModList();
          srcList.ScaleAddList(asList(aura.modList), aura.effectMult / 100);
          mergeBuff(srcList, debuffs, auraName);
        }
      }
    }
    if (allyBuffs.AuraDebuff.Vaal) {
      for (const [auraName, aura] of pairs(allyBuffs.AuraDebuff.Vaal)) {
        const auraNameCompressed = auraName.replace(/ /g, '');
        if (!enemyDB.conditions[`AffectedBy${auraNameCompressed}`]) {
          enemyDB.conditions[`AffectedBy${auraNameCompressed}`] = true;
          modDB.conditions[`AffectedBy${auraNameCompressed}`] = true;
          const srcList = new ModList();
          srcList.ScaleAddList(asList(aura.modList), aura.effectMult / 100);
          mergeBuff(srcList, debuffs, auraName);
        }
      }
    }
  }
  if (env.partyMembers.Warcry && env.partyMembers.Warcry.Warcry) {
    for (const [warcryName, warcry] of pairs(env.partyMembers.Warcry.Warcry)) {
      const warcryNameCompressed = warcryName.replace(/ /g, '');
      if (!modDB.conditions[`AffectedBy${warcryNameCompressed}`]) {
        modDB.conditions.AffectedByWarcry = true;
        modDB.conditions[`AffectedBy${warcryNameCompressed}`] = true;
        const srcList = new ModList();
        for (const warcryBuff of asList(warcry.modList)) {
          srcList.ScaleAddList([warcryBuff], (warcry.effectMult ?? 100) / 100 * (warcryBuff.tags[0].warcryPowerBonus ?? 1));
        }
        mergeBuff(srcList, buffs, warcryName);
      }
      if (env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster') && !env.minion.modDB.conditions[`AffectedBy${warcryNameCompressed}`]) {
        env.minion.modDB.conditions.AffectedByWarcry = true;
        env.minion.modDB.conditions[`AffectedBy${warcryNameCompressed}`] = true;
        const srcList = new ModList();
        for (const warcryBuff of asList(warcry.modList)) {
          srcList.ScaleAddList([warcryBuff], (warcry.effectMult ?? 100) / 100 * (warcryBuff.tags[0].warcryPowerBonus ?? 1));
        }
        mergeBuff(srcList, minionBuffs, warcryName);
      }
    }
  }
  if (env.partyMembers.Link && env.partyMembers.Link.Link) {
    for (const [linkName, link] of pairs(env.partyMembers.Link.Link)) {
      const linkNameCompressed = linkName.replace(/ /g, '');
      if (!modDB.conditions[`AffectedBy${linkNameCompressed}`]) {
        modDB.conditions.AffectedByLink = true;
        modDB.conditions[`AffectedBy${linkNameCompressed}`] = true;
        const srcList = new ModList();
        srcList.ScaleAddList(asList(link.modList), (link.effectMult ?? 100) / 100);
        mergeBuff(srcList, buffs, linkName);
      }
    }
  }

  if (env.mode_combat) {
    // This needs to be done in 2 steps to account for effects affecting life recovery from flasks
    // For example Sorrow of the Divine and buffs (like flask recovery watchers eye)
    mergeFlasks(env.flasks, true, nonUniqueFlasksApplyToMinion);
  }

  // Calculate charges early to enable usage of stats that depend on charge count
  doActorCharges(env, env.player);

  // Process stats from alternate charges
  // None currently in PoE 2

  // Check for extra curses
  for (const [dest, modDB2] of [[curses, modDB], [minionCurses, env.minion ? env.minion.modDB : undefined]]) {
    if (!modDB2) continue; // Lua keeps no entry for nil
    for (const value of modDB2.List(undefined, 'ExtraCurse')) {
      const gemModList = new ModList();
      const grantedEffect = env.data.skills[value.skillId];
      if (grantedEffect) {
        mergeSkillInstanceMods(env, gemModList, {
          grantedEffect,
          level: value.level ?? 1,
          useDefaultCurseStats: !isSet(value.level),
          quality: 0,
        });
        const curseModList: any = [];
        for (const mod of asList(gemModList)) {
          for (const tag of mod.tags) {
            if (tag.type === 'GlobalEffect' && tag.effectType === 'Curse') {
              curseModList.push(mod);
              break;
            }
          }
        }
        if (value.applyToPlayer) {
          // Sources for curses on the player don't usually respect any kind of limit, so there's little point bothering with slots
          if (modDB2.Sum('BASE', undefined, 'AvoidCurse') < 100) {
            modDB2.conditions.Cursed = true;
            modDB2.multipliers.CurseOnSelf = (modDB2.multipliers.CurseOnSelf ?? 0) + 1;
            modDB2.conditions[`AffectedBy${grantedEffect.name.replace(/ /g, '')}`] = true;
            const cfg: any = { skillName: grantedEffect.name };
            const inc = modDB2.Sum('INC', cfg, 'CurseEffectOnSelf') + gemModList.Sum('INC', undefined, 'CurseEffectAgainstPlayer');
            const more = modDB2.More(cfg, 'CurseEffectOnSelf') * gemModList.More(undefined, 'CurseEffectAgainstPlayer');
            modDB2.ScaleAddList(curseModList, Math.max((1 + inc / 100) * more, 0), true);
          }
        } else if (!enemyDB.Flag(undefined, 'Hexproof') || modDB2.Flag(undefined, 'CursesIgnoreHexproof')) {
          const curse: any = {
            name: grantedEffect.name,
            fromPlayer: dest === curses,
            priority: determineCursePriority(grantedEffect.name),
          };
          curse.modList = new ModList();
          curse.modList.ScaleAddList(curseModList, (1 + enemyDB.Sum('INC', undefined, 'CurseEffectOnSelf') / 100) * enemyDB.More(undefined, 'CurseEffectOnSelf'), true);
          dest.push(curse);
        }
      }
    }
  }
  const allyCurses: any = [];
  let allyPartyCurses: any = env.partyMembers.Curse;
  if (allyPartyCurses.Curse) {
    allyCurses.limit = allyPartyCurses.limit;
  } else {
    allyPartyCurses = { Curse: {} };
  }
  for (const [curseName, curse] of pairs(allyPartyCurses.Curse)) {
    const newCurse: any = {
      name: curseName,
      priority: 0,
      modList: new ModList(),
    };
    let mult = curse.effectMult / 100;
    if (curse.isMark) {
      newCurse.isMark = true;
    } else {
      mult = mult * enemyDB.More(undefined, 'CurseEffectOnSelf');
    }
    newCurse.modList.ScaleAddList(asList(curse.modList), mult, true);
    allyCurses.push(newCurse);
  }

  // Set curse limit
  output.EnemyCurseLimit = modDB.Flag(undefined, 'CurseLimitIsMaximumPowerCharges') ? output.PowerChargesMax : modDB.Sum('BASE', undefined, 'EnemyCurseLimit');
  output.EnemyMarkLimit = modDB.Sum('BASE', undefined, 'EnemyMarkLimit');
  curses.limit = output.EnemyCurseLimit + output.EnemyMarkLimit;
  buffExports.CurseLimit = curses.limit;
  // Temp different mark and curse slots to handle limits and priorities of both
  const debuffSlots: any = { curseSlots: [], markSlots: [] };
  for (const source of [curses, minionCurses, allyCurses]) {
    for (const curse of source) {
      // Calculate curses that ignore hex limit after
      if (!curse.ignoreCurseLimit && !curse.socketedCursesHexLimit) {
        let slot: any;
        let skipAddingCurse = false;
        // Check if we need to disable a certain curse aura.
        for (const activeSkill of env.player.activeSkillList) {
          if (activeSkill.buffList[0] && curse.name === activeSkill.buffList[0].name && activeSkill.skillTypes[SkillType.Aura]) {
            if (modDB.Flag(undefined, 'SelfAurasOnlyAffectYou')) {
              skipAddingCurse = true;
            }
            break;
          }
        }

        const currentSlots = curse.isMark ? debuffSlots.markSlots : debuffSlots.curseSlots;
        for (let i = 1; i <= (curse.isMark ? output.EnemyMarkLimit : output.EnemyCurseLimit); i++) {
          if (!currentSlots[i - 1]) {
            slot = i;
            break;
          } else if (currentSlots[i - 1].name === curse.name) {
            if (currentSlots[i - 1].priority < curse.priority) {
              slot = i;
            } else {
              slot = undefined;
            }
            break;
          } else {
            if (currentSlots[i - 1].priority < curse.priority) {
              slot = i;
            }
          }
        }
        if (isSet(slot) && !skipAddingCurse) {
          currentSlots[slot - 1] = curse;
        }
      }
    }
  }

  // Merge curse and mark slots as we now process curse ignoring hex limit
  const curseSlots: any = tableConcat(debuffSlots.curseSlots, debuffSlots.markSlots);
  env.curseSlots = curseSlots;

  for (const source of [curses, minionCurses]) {
    for (const curse of source) {
      if (curse.ignoreCurseLimit) {
        let skipAddingCurse = false;
        for (let i = 1; i <= curseSlots.length; i++) {
          if (curseSlots[i - 1].name === curse.name) {
            // if curse is higher priority, replace current curse with it, otherwise if same or lower priority skip it entirely
            if (curseSlots[i - 1].priority < curse.priority) {
              curseSlots[i - 1] = curse;
            }
            skipAddingCurse = true;
            break;
          }
        }
        if (!skipAddingCurse) {
          curseSlots.push(curse);
        }
      }
      if (curse.socketedCursesHexLimit) {
        const socketedCursesHexLimitValue = modDB.Sum('BASE', undefined, 'SocketedCursesHexLimitValue');
        let skipAddingCurse = false;
        for (let i = 1; i <= curseSlots.length; i++) {
          if (curseSlots[i - 1].name === curse.name) {
            // if curse is higher priority, replace current curse with it, otherwise if same or lower priority skip it entirely
            if (curseSlots[i - 1].priority < curse.priority) {
              curseSlots[i - 1] = curse;
            }
            skipAddingCurse = true;
            break;
          }
          if (i >= socketedCursesHexLimitValue) {
            skipAddingCurse = true;
          }
        }
        if (!skipAddingCurse) {
          curseSlots.push(curse);
        }
      }
    }
  }

  // Process guard buffs
  const guardSlots: any = [];
  let nonVaal = false;
  for (const name of guardOrder) {
    const modList = guards[name];
    if (name === 'Vaal Molten Shell') {
      guardSlots.length = 0;
      nonVaal = false;
      guardSlots.push({ name, modList });
      break;
    } else if (/^Vaal/.test(name)) {
      guardSlots.push({ name, modList });
    } else if (!nonVaal) {
      guardSlots.push({ name, modList });
      nonVaal = true;
    }
  }
  if (nonVaal) {
    modDB.conditions.AffectedByNonVaalGuardSkill = true;
  }
  for (const guard of guardSlots) {
    modDB.conditions.AffectedByGuardSkill = true;
    modDB.conditions[`AffectedBy${guard.name.replace(/ /g, '')}`] = true;
    mergeBuff(guard.modList, buffs, guard.name);
  }

  // Apply buff/debuff modifiers
  for (const [, modList] of pairs(buffs)) {
    modDB.AddList(asList(modList));
    if (!modList.notBuff) {
      modDB.multipliers.BuffOnSelf = (modDB.multipliers.BuffOnSelf ?? 0) + 1;
    }
    if (env.minion) {
      addMinionModifiers(modList, env.player.mainSkill.skillCfg, env.minion);
    }
  }
  if (env.minion) {
    for (const [, modList] of pairs(minionBuffs)) {
      env.minion.modDB.AddList(asList(modList));
    }
  }
  for (const [, modList] of pairs(debuffs)) {
    enemyDB.AddList(asList(modList));
  }
  const cursesInCurseSlots: any = [];
  for (const slot of curseSlots) {
    if (!slot.isMark) {
      cursesInCurseSlots.push(slot);
    }
  }
  modDB.multipliers.CurseOnEnemy = cursesInCurseSlots.length;
  for (const slot of curseSlots) {
    if (slot.isMark) {
      enemyDB.conditions.Marked = true;
    } else {
      enemyDB.conditions.Cursed = true;
    }
    if (slot.modList) {
      enemyDB.AddList(asList(slot.modList));
    }
    if (slot.buffModList) {
      modDB.AddList(asList(slot.buffModList));
    }
    if (slot.minionBuffModList) {
      env.minion.modDB.AddList(asList(slot.minionBuffModList));
    }
  }

  // Fix the configured impale stacks on the enemy
  // 		If the config is missing (blank), then use the maximum number of stacks
  //		If the config is larger than the maximum number of stacks, replace it with the correct maximum
  const maxImpaleStacks = modDB.Sum('BASE', undefined, 'ImpaleStacksMax') * (1 + modDB.Sum('BASE', undefined, 'ImpaleAdditionalDurationChance') / 100);
  if (!enemyDB.HasMod('BASE', undefined, 'Multiplier:ImpaleStacks')) {
    enemyDB.NewMod('Multiplier:ImpaleStacks', 'BASE', maxImpaleStacks, 'Config', { type: 'Condition', var: 'Combat' });
  } else if (enemyDB.Sum('BASE', undefined, 'Multiplier:ImpaleStacks') > maxImpaleStacks) {
    enemyDB.ReplaceMod('Multiplier:ImpaleStacks', 'BASE', maxImpaleStacks, 'Config', { type: 'Condition', var: 'Combat' });
  }

  // Check for extra auras
  buffExports.Aura.extraAura = { effectMult: 1, modList: new ModList() };
  for (const value of modDB.List(undefined, 'ExtraAura')) {
    const modList = [value.mod];
    if (!value.onlyAllies) {
      const inc = modDB.Sum('INC', undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
      const more = modDB.More(undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
      modDB.ScaleAddList(asList(modList), (1 + inc / 100) * more);
      if (!value.notBuff) {
        modDB.multipliers.BuffOnSelf = (modDB.multipliers.BuffOnSelf ?? 0) + 1;
      }
    }
    if (!modDB.Flag(undefined, 'SelfAurasCannotAffectAllies')) {
      if (env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster')) {
        const inc = env.minion.modDB.Sum('INC', undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
        const more = env.minion.modDB.More(undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
        env.minion.modDB.ScaleAddList(asList(modList), (1 + inc / 100) * more);
      }
      buffExports.Aura.extraAura.modList.AddMod(value.mod);
      const totemModBlacklist = value.mod.name && (value.mod.name === 'Speed' || value.mod.name === 'CritMultiplier' || value.mod.name === 'CritChance');
      let totemFlag: any;
      if (env.mode === 'CALCS') {
        totemFlag = env.player.mainSkill.activeEffect.statSetCalcs.skillFlags.totem;
      } else {
        totemFlag = env.player.mainSkill.activeEffect.statSet.skillFlags.totem;
      }
      if (totemFlag && !totemModBlacklist) {
        const totemMod = copyTable(value.mod);
        let totemModName = totemMod.name.replace(/Condition:/g, 'Condition:Totem');
        const matches = (totemMod.name.match(/Condition:/g) ?? []).length;
        if (matches < 1) {
          totemModName = `Totem${totemMod.name}`;
        }
        totemMod.name = totemModName;
        modDB.AddMod(totemMod);
      }
    }
  }
  if (allyBuffs.extraAura) {
    for (const [, buff] of pairs(allyBuffs.extraAura)) {
      const modList = buff.modList;
      const inc = modDB.Sum('INC', undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
      const more = modDB.More(undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
      modDB.ScaleAddList(asList(modList), (1 + inc / 100) * more);
      if (env.minion && !env.minion.modDB.Flag(undefined, 'HiddenMonster')) {
        const inc = env.minion.modDB.Sum('INC', undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
        const more = env.minion.modDB.More(undefined, 'BuffEffectOnSelf', 'AuraEffectOnSelf');
        env.minion.modDB.ScaleAddList(asList(modList), (1 + inc / 100) * more);
      }
    }
  }

  // Check for modifiers to apply to actors affected by player auras or curses
  for (const value of modDB.List(undefined, 'AffectedByAuraMod')) {
    // As in Path of Building: nothing ever fills affectedByAura (Lua would stop with an error here), so no actor gets the modifier
    const affectedByAura = new Map<any, boolean>();
    for (const actor of affectedByAura.keys()) {
      actor.modDB.AddMod(value.mod);
    }
  }

  // Merge keystones again to catch any that were added by buffs
  mergeKeystones(env);

  // Special handling for Dancing Dervish
  if (modDB.Flag(undefined, 'DisableWeapons')) {
    env.player.weaponData1 = copyTable(env.data.unarmedWeaponData[env.classId]);
    modDB.conditions.Unarmed = true;
    if (!env.player.Gloves || env.player.Gloves === 'None') {
      modDB.conditions.Unencumbered = true;
    }
  } else if (env.weaponModList1) {
    modDB.AddList(asList(env.weaponModList1));
  }

  // Process misc buffs/modifiers
  doActorCharges(env, env.player);
  doActorMisc(env, env.player);
  if (env.minion) {
    doActorCharges(env, env.minion);
    doActorMisc(env, env.minion);
  }

  // Total the Decay inflicted on and removed from the enemy
  doDecay(env);

  // Calculate maximum and apply the strongest non-damaging ailments
  const ailmentData = data.nonDamagingAilment;
  const ailments: any = {
    Chill: {
      condition: 'Chilled',
      mods: (num: any) => {
        const mods: any = [];
        // Reduced Slowing Potency, such as on Unique enemies, lessens the slow but not the Chill magnitude
        const slow = num * calcLib.mod(enemyDB, undefined, 'SlowEffectOnSelf');

        if (modDB.Flag(undefined, 'ChillCanStack')) {
          output.CurrentChill = num * Math.min(enemyDB.Sum('BASE', undefined, 'Multiplier:ChillStacks'), modDB.Override(undefined, 'ChillStacksMax') ?? modDB.Sum('BASE', undefined, 'ChillStacksMax'));
          if (breakdown) {
            mods.push(createMod('ActionSpeed', 'INC', -slow, 'Chill Stacks', { type: 'Condition', var: 'Chilled' }, { type: 'Multiplier', var: 'ShockStacks', limit: modDB.Override(undefined, 'ShockStacksMax') ?? modDB.Sum('BASE', undefined, 'ShockStacksMax') }));
          }
        } else {
          mods.push(createMod('ActionSpeed', 'INC', -slow, 'Chill', { type: 'Condition', var: 'Chilled' }));
        }

        if (output.HasBonechill && (hasGuaranteedBonechill || enemyDB.Sum('BASE', undefined, 'ChillVal') > 0)) {
          mods.push(createMod('ColdDamageTaken', 'INC', num, 'Bonechill', { type: 'Condition', var: 'Chilled' }));
        }
        if (modDB.Flag(undefined, 'ChillEffectIncDamageTaken')) {
          mods.push(createMod('DamageTaken', 'INC', num, "Asphyxia's Wrath", { type: 'Condition', var: 'Chilled' }));
        }
        return mods;
      },
    },
    Shock: {
      condition: 'Shocked',
      mods: (num: any) => {
        const mods: any = [];
        if (modDB.Flag(undefined, 'ShockCanStack')) {
          output.ShockStackCount = Math.min(enemyDB.Sum('BASE', undefined, 'Multiplier:ShockStacks'), modDB.Override(undefined, 'ShockStacksMax') ?? modDB.Sum('BASE', undefined, 'ShockStacksMax'));
          mods.push(createMod('DamageTaken', 'INC', num, 'Shock', { type: 'Condition', var: 'Shocked' }, { type: 'Multiplier', var: 'ShockStacks', limit: modDB.Override(undefined, 'ShockStacksMax') ?? modDB.Sum('BASE', undefined, 'ShockStacksMax') }));
          output.CurrentShock = num * Math.min(enemyDB.Sum('BASE', undefined, 'Multiplier:ShockStacks'), modDB.Override(undefined, 'ShockStacksMax') ?? modDB.Sum('BASE', undefined, 'ShockStacksMax'));
          if (breakdown) {
            mods.push(createMod('DamageTakenByShock', 'INC', num, 'Shock Stacks', { type: 'Condition', var: 'Shocked' }, { type: 'Multiplier', var: 'ShockStacks', limit: modDB.Override(undefined, 'ShockStacksMax') ?? modDB.Sum('BASE', undefined, 'ShockStacksMax') }));
          }
        } else {
          mods.push(createMod('DamageTaken', 'INC', num, 'Shock', { type: 'Condition', var: 'Shocked' }));
        }
        return mods;
      },
    },
  };

  // precalculate life for rathpith Spells have 3% increased Magnitude of Ailments per 100 maximum
  // Life cultivated mod
  doActorLifeManaSpirit(env.player, true);
  let hitFlag: any;
  if (env.mode === 'CALCS') {
    hitFlag = env.player.mainSkill.activeEffect.statSetCalcs.skillFlags.hit;
  } else {
    hitFlag = env.player.mainSkill.activeEffect.statSet.skillFlags.hit;
  }
  for (const [ailment, val] of pairs(ailments)) {
    if ((enemyDB.Sum('BASE', undefined, `${ailment}Val`) > 0 || isSet(modDB.Sum('BASE', undefined, `${ailment}Base`, `${ailment}Override`, `${ailment}Minimum`))) && !enemyDB.Flag(undefined, `Condition:Already${val.condition}`)) {
      let override = 0;
      let minimum = 0;
      for (const value of modDB.Tabulate('BASE', undefined, `${ailment}Base`, `${ailment}Override`, `${ailment}Minimum`)) {
        const mod = value.mod;
        let effect: any = mod.value;
        if (mod.name === `${ailment}Override`) {
          enemyDB.NewMod(`Condition:${val.condition}`, 'FLAG', true, mod.source as string);
        }
        if (mod.name === `${ailment}Base` || mod.name === `${ailment}Minimum`) {
          // If the main skill can inflict the ailment, the ailment is inflicted with a hit, and we have a node allocated that checks what our highest damage is, then
          // use the skill's ailment modifiers
          // if not, use the generic modifiers
          // Scorch/Sap/Brittle do not have guaranteed sources from hits, and therefore will only end up in this bit of code if it's not supposed to apply the skillModList, which is bad
          if (ailment !== 'Scorch' && ailment !== 'Sap' && ailment !== 'Brittle' && !env.player.mainSkill.skillModList.Flag(undefined, `Cannot${ailment}`) && hitFlag && modDB.Flag(undefined, 'ChecksHighestDamage')) {
            effect = effect * calcLib.mod(env.player.mainSkill.skillModList, env.player.mainSkill.skillCfg, `Enemy${ailment}Magnitude`, 'AilmentMagnitude') * calcLib.mod(enemyDB, undefined, `Self${ailment}Magnitude`, 'AilmentMagnitude');
          } else {
            effect = effect * calcLib.mod(env.player.mainSkill.skillModList, env.player.mainSkill.skillCfg, `Enemy${ailment}Magnitude`, 'AilmentMagnitude') * calcLib.mod(enemyDB, undefined, `Self${ailment}Magnitude`, 'AilmentMagnitude');
          }
          modDB.NewMod(`${ailment}Override`, 'BASE', effect, mod.source as string, mod.flags, mod.keywordFlags, ...mod.tags);
          if (mod.name === `${ailment}Minimum`) {
            minimum = minimum + effect;
          }
        }
        override = Math.max(Math.max(override, effect ?? 0), minimum);
      }
      let maxAilment = modDB.Override(undefined, `${ailment}Max`) ?? 0;
      if (!isSet(modDB.Override(undefined, `${ailment}Max`))) {
        for (const skill of env.player.activeSkillList) {
          const skillMax = modDB.Override(undefined, `${ailment}Max`) ?? ailmentData[ailment].max + skill.baseSkillModList.Sum('BASE', undefined, `${ailment}Max`);
          maxAilment = skillMax > maxAilment ? skillMax : maxAilment;
        }
      }
      output[`Maximum${ailment}`] = maxAilment;
      output[`Current${ailment}`] = Math.floor(Math.min(Math.max(override, enemyDB.Sum('BASE', undefined, `${ailment}Val`)), output[`Maximum${ailment}`]) * 10 ** ailmentData[ailment].precision) / 10 ** ailmentData[ailment].precision;
      for (const mod of val.mods(output[`Current${ailment}`])) {
        enemyDB.AddMod(mod);
      }
      enemyDB.NewMod(`Condition:Already${val.condition}`, 'FLAG', true, { type: 'Condition', var: val.condition }); // Prevents ailment from applying doubly for minions
    }
  }

  // Update chill and shock multipliers
  const chillEffectMultiplier = enemyDB.Sum('BASE', undefined, 'Multiplier:ChillEffect');
  if (chillEffectMultiplier < output.CurrentChill) {
    enemyDB.NewMod('Multiplier:ChillEffect', 'BASE', output.CurrentChill - chillEffectMultiplier, '');
  }
  const shockEffectMultiplier = enemyDB.Sum('BASE', undefined, 'Multiplier:ShockEffect');
  if (shockEffectMultiplier < output.CurrentShock) {
    enemyDB.NewMod('Multiplier:ShockEffect', 'BASE', output.CurrentShock - shockEffectMultiplier, '');
  }

  doActorCharges(env, env.enemy);
  doActorMisc(env, env.enemy);

  // Handle consecrated ground effects on enemies
  if (enemyDB.Flag(undefined, 'Condition:OnConsecratedGround')) {
    const effect = 1 + modDB.Sum('INC', undefined, 'ConsecratedGroundEffect') / 100;
    enemyDB.NewMod('DamageTaken', 'INC', enemyDB.Sum('INC', undefined, 'DamageTakenConsecratedGround') * effect, 'Consecrated Ground');
  }

  function calcMinionLifePool(env: any, buffs: any, includeSkill: any) {
    let totalLife = 0;
    const lifeList: any = [];
    const seenMinions = new Set<any>();
    for (const activeSkill of env.player.activeSkillList) {
      const skillFlags = env.mode === 'CALCS' ? activeSkill.activeEffect.statSetCalcs.skillFlags : activeSkill.activeEffect.statSet.skillFlags;
      const minion = activeSkill.minion;
      if (minion && !seenMinions.has(minion) && !skillFlags.disable && includeSkill(activeSkill, skillFlags)) {
        seenMinions.add(minion);
        if (minion !== env.minion) {
          minion.output = minion.output ?? {};
          initMinionModDB(env, activeSkill);
          addMinionModifiers(activeSkill.skillModList, activeSkill.skillCfg, minion);
          for (const name of minion.modDB.List(undefined, 'Keystone')) {
            if (env.spec.tree.keystoneMap[name]) {
              minion.modDB.AddList(asList(env.spec.tree.keystoneMap[name].modList));
            }
          }
          for (const [, modList] of pairs(buffs)) {
            addMinionModifiers(modList, activeSkill.skillCfg, minion);
          }
          doActorAttribsConditions(env, minion);
        }
        doActorLifeManaSpirit(minion, true);
        totalLife = totalLife + minion.output.Life;
        lifeList.push({
          name: minion.minionData ? minion.minionData.name : activeSkill.activeEffect.grantedEffect.name,
          life: minion.output.Life,
          loyaltyRedirect: activeSkill.skillData.loyaltyRedirect,
        });
      }
    }
    return [totalLife, lifeList] as const;
  }

  // Total life of spectres, for "% of Damage from Hits is taken from your Spectres' Life before you"
  // The ally life pools only feed the EHP estimations, so they are skipped along with them
  if (!skipEHP && modDB.HasMod('BASE', undefined, 'TakenFromSpectresBeforeYou') && !isSet(modDB.Override(undefined, 'TotalSpectreLife'))) {
    const [totalSpectreLife, spectreLifeList] = calcMinionLifePool(env, buffs, (activeSkill: any, skillFlags: any) => {
      return skillFlags.spectre && !activeSkill.skillTypes[SkillType.MinionsAreUndamagable];
    });
    modDB.NewMod('TotalSpectreLife', 'BASE', totalSpectreLife, 'Spectres');
    env.player.spectreLifeList = spectreLifeList;
  }

  // Total life of damageable companions, for "% of Damage from Hits is taken from your Companion's Life before you"
  const globalCompanionRedirect = modDB.HasMod('BASE', undefined, 'TakenFromCompanionBeforeYou', 'TakenFromCompanionBeforeYouFromDeflected');
  if (!skipEHP && (globalCompanionRedirect || isSet(loyaltyRedirect)) && !isSet(modDB.Override(undefined, 'TotalCompanionLife'))) {
    const [totalCompanionLife, companionLifeList] = calcMinionLifePool(env, buffs, (activeSkill: any) => {
      return activeSkill.skillTypes[SkillType.Companion] && !activeSkill.skillTypes[SkillType.MinionsAreUndamagable] && (globalCompanionRedirect || isSet(activeSkill.skillData.loyaltyRedirect));
    });
    modDB.NewMod('TotalCompanionLife', 'BASE', totalCompanionLife, 'Companions');
    env.player.companionLifeList = companionLifeList;
  }
  // Loyalty and Romira's Requital share damage across all supported companions
  if (isSet(loyaltyRedirect)) {
    modDB.NewMod('TakenFromCompanionBeforeYou', 'BASE', loyaltyRedirect, 'Supported Companions');
  }

  if (enemyDB.Flag(env.player.mainSkill.skillCfg, 'AbyssalWasted')) {
    const effect = 1 + modDB.Sum('INC', undefined, 'AbyssalWastingEffect') / 100;
    const mods = modDB.List(undefined, 'AbyssalWastingAlsoGrants');
    for (const v of mods) {
      const mod = copyTable(v.mod);
      if (!v.unscalable) {
        mod.value = Math.trunc(round(mod.value * effect, 2));
      }
      if (v.applyToEnemy) {
        enemyDB.AddMod(mod);
      } else {
        modDB.AddMod(mod);
      }
    }
  }
  // Defence/offence calculations
  defence(env, env.player);
  function getSkillExposureEffect(source: any, element: any) {
    let effect = 0;
    for (const activeSkill of env.player.activeSkillList) {
      if (source === 'Config') {
        // Config exposure is a generic 30% exposure, so use any active skill that can apply this exposure as the source for skill-specific exposure effect.
        if (activeSkill.skillModList.HasMod('BASE', activeSkill.skillCfg, `${element}ExposureChance`) || activeSkill.skillModList.HasMod('FLAG', activeSkill.skillCfg, 'InflictExposure')) {
          effect = Math.max(effect, activeSkill.skillModList.Sum('INC', { source: 'Skill' }, `${element}ExposureEffect`));
        }
      } else {
        // Direct skill exposure keeps the source from the active/support skill that created the exposure mod.
        for (const skillEffect of activeSkill.effectList ?? []) {
          if (skillEffect.grantedEffect.modSource === source) {
            effect = Math.max(effect, activeSkill.skillModList.Sum('INC', { source: 'Skill' }, `${element}ExposureEffect`));
            break;
          }
        }
      }
    }
    return effect;
  }

  for (const element of ['Fire', 'Cold', 'Lightning']) {
    // if Elemental Equilibrium isn't active we just process Exposure normally
    if (!modDB.Flag(undefined, 'ElementalEquilibrium') || element === 'Fire' && !enemyDB.Flag(undefined, 'Condition:HitByFireDamage') || element === 'Cold' && !enemyDB.Flag(undefined, 'Condition:HitByColdDamage') || element === 'Lightning' && !enemyDB.Flag(undefined, 'Condition:HitByLightningDamage')) {
      let magnitude = 0;
      let source = '';
      const extraExposure = modDB.Sum('BASE', undefined, 'ExtraExposure', `Extra${element}Exposure`);
      const globalExposureEffect = modDB.Sum('INC', undefined, `${element}ExposureEffect`);
      const exposureEffectOnSelf = enemyDB.More(undefined, 'ExposureEffectOnSelf');
      for (const mod of enemyDB.Tabulate('BASE', undefined, `${element}Exposure`)) {
        const skillExposureEffect = getSkillExposureEffect(mod.mod.source, element);
        // Resolve each exposure source independently so skill-specific effect only scales the exposure from that skill.
        let value: any = mod.value;
        value = Math.floor((value + extraExposure) * ((globalExposureEffect + skillExposureEffect) / 100 + 1) * exposureEffectOnSelf);
        if (value > magnitude) {
          magnitude = value;
          source = mod.mod.source as string;
        }
      }
      if (magnitude > 0) {
        const exposureMin = modDB.Override(undefined, 'ExposureMin');
        if (isSet(exposureMin)) {
          magnitude = Math.max(magnitude, exposureMin);
        }
        enemyDB.NewMod(`Condition:Has${element}Exposure`, 'FLAG', true, '');
        enemyDB.NewMod('Condition:HasExposure', 'FLAG', true, '');
        enemyDB.NewMod(`${element}Resist`, 'BASE', -magnitude, source);
        modDB.NewMod('Condition:AppliedExposureRecently', 'FLAG', true, '');
      }
    }
  }
  if (!skipEHP) {
    buildDefenceEstimations(env, env.player);
  }

  triggers(env, env.player);
  offence(env, env.player, env.player.mainSkill);

  if (env.minion) {
    defence(env, env.minion);
    if (!skipEHP) { // main.build.calcsTab.input.showMinion and -- should be disabled unless "calcsTab.input.showMinion" is true
      buildDefenceEstimations(env, env.minion);
    }
    triggers(env, env.minion);
    offence(env, env.minion, env.minion.mainSkill);
  }

  // Export modifiers to enemy conditions and stats for party tab
  if (partyTabEnableExportBuffs) {
    for (const [k, mod] of enemyDB.mods) {
      if (k.includes('Condition') && !k.includes('Party')) {
        buffExports.EnemyConditions[k] = true;
      } else if (k.includes('Resist') && !k.includes('Totem') && !k.includes('Max') || k.includes('Damage') || k.includes('ActionSpeed') || k.includes('SelfCrit') || k.includes('Multiplier') && !k.includes('Max') && !k.includes('Impale')) {
        for (const v of mod as any[]) {
          if (!v.party && v.value !== 0 && v.source !== 'EnemyConfig' && v.source !== 'Base' && !v.source?.includes('Delirious') && !v.source?.startsWith('Party')) {
            let skipValue = false;
            for (const tag of v.tags) {
              if (tag.effectType === 'Curse' || tag.effectType === 'AuraDebuff') {
                skipValue = true;
                break;
              }
            }
            // Whether the modifier a tag refers to is there, with a value
            const has = (name: string) => isSet(enemyDB.mods.get(name)?.[0]?.value);
            if (!skipValue && (!v.tags[0] || (
              (v.tags[0].type !== 'Condition' || (v.tags[0].var && has(`Condition:${v.tags[0].var}`) || v.tags[0].varList && has(`Condition:${v.tags[0].varList[0]}`)))
              && (v.tags[0].type !== 'Multiplier' || has(`Multiplier:${v.tags[0].var}`))))) {
              if (buffExports.EnemyMods[k]) {
                if (!buffExports.EnemyMods[k].MultiStat) {
                  buffExports.EnemyMods[k] = Object.assign([buffExports.EnemyMods[k]], { MultiStat: true });
                }
                buffExports.EnemyMods[k].push(v);
              } else {
                buffExports.EnemyMods[k] = v;
              }
            }
          }
        }
      }
    }

    for (const damageType of ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos']) {
      if (env.modDB.Flag(undefined, `Enemy${damageType}ResistEqualToYours`) && isSet(output[`${damageType}Resist`])) {
        buffExports.PlayerMods[`Enemy${damageType}ResistEqualToYours`] = true;
        buffExports.PlayerMods[`${damageType}Resist=${luaStr(output[`${damageType}Resist`])}`] = true;
      }
    }
    if (env.modDB.Flag(undefined, 'PartyMemberMaximumEnduranceChargesEqualToYours') && isSet(output.EnduranceChargesMax)) {
      buffExports.PlayerMods.PartyMemberMaximumEnduranceChargesEqualToYours = true;
      buffExports.PlayerMods[`EnduranceChargesMax=${luaStr(output.EnduranceChargesMax)}`] = true;
    }

    buffExports.PlayerMods[`MovementSpeedMod|percent|max=${luaStr(output.MovementSpeedMod * 100)}`] = true;

    for (const mod of asList(buffExports.Aura.extraAura.modList)) {
      // leaving comment to make it easier for future similar mods
      //if mod.name:match("Parent") then
      //	ConPrintTable(mod)
      //end
      if (mod.name === 'YourFortifyEqualToParent') {
        buffExports.PlayerMods.PartyMemberFortifyEqualToYours = true;
        buffExports.PlayerMods[`FortificationStacks=${luaStr(output.FortificationStacks ?? 0)}`] = true;
      }
    }

    // preStack Mine auras
    for (let [auraName, aura] of pairs(buffExports.Aura)) {
      if (/Mine/.test(auraName) && !/ Limit/.test(auraName)) {
        buffExports.Aura[auraName] = copyTable(buffExports.Aura[auraName]);
        aura = buffExports.Aura[auraName];
        const stackCount = buffExports.EnemyMods[`Multiplier:${auraName}Stack`] ? buffExports.EnemyMods[`Multiplier:${auraName}Stack`].value : 0;
        delete buffExports.EnemyMods[`Multiplier:${auraName}Stack`];
        if (stackCount === 0) {
          delete buffExports.Aura[auraName];
        } else {
          for (const mod of asList(aura.modList)) {
            for (const tag of mod.tags) {
              if ((tag.effectStackVar ?? '') === 'ActiveMineCount') {
                delete tag.effectStackVar;
                mod.value = mod.value * stackCount;
                break;
              }
            }
          }
        }
        if (buffExports.Aura[`${auraName} Limit`]) {
          buffExports.Aura[`${auraName} Limit`] = copyTable(buffExports.Aura[`${auraName} Limit`]);
          aura = buffExports.Aura[`${auraName} Limit`];
          if (stackCount === 0) {
            delete buffExports.Aura[`${auraName} Limit`];
          } else {
            for (const mod of asList(aura.modList)) {
              for (const tag of mod.tags) {
                if ((tag.effectStackVar ?? '') === 'ActiveMineCount') {
                  delete tag.effectStackVar;
                  mod.value = mod.value * stackCount;
                  break;
                }
              }
            }
          }
        }
      }
    }

    for (const [linkName, link] of pairs(buffExports.Link)) {
      if (linkName === 'Flame Link') {
        buffExports.PlayerMods[`Life=${luaStr(output.Life)}`] = true;
      }
      for (const mod of asList(link.modList)) {
        if (/Parent/.test(mod.name)) {
          if (mod.name === 'MaximumBlockAttackChanceIsEqualToParent') {
            buffExports.PlayerMods[`BlockChanceMax=${luaStr(output.BlockChanceMax)}`] = true;
          } else if (mod.name === 'BlockAttackChanceIsEqualToParent') {
            buffExports.PlayerMods[`BlockChance=${luaStr(output.BlockChance)}`] = true;
          } else if (mod.name === 'TakenFromParentESBeforeYou') {
            buffExports.PlayerMods[`EnergyShieldRecoveryCap=${luaStr(output.EnergyShieldRecoveryCap)}`] = true;
          } else if (mod.name === 'MainHandCritIsEqualToParent') {
            if (output.MainHand) {
              buffExports.PlayerMods[`MainHand.CritChance=${luaStr(output.MainHand.CritChance)}`] = true;
            } else if (env.player.weaponData1) {
              buffExports.PlayerMods[`MainHand.CritChance=${luaStr(env.player.weaponData1.CritChance)}`] = true;
            }
          }
        }
      }
    }
    env.build.partyTab.setBuffExports(buffExports);
  }

  // calculate Gem Level of MainSkill
  if (env.player.mainSkill) {
    const mainSkill = env.player.mainSkill;
    if (mainSkill.activeEffect && isSet(mainSkill.activeEffect.level) && mainSkill.activeEffect.srcInstance) {
      const baseLevel = mainSkill.skillModList.Sum('BASE', mainSkill.skillCfg, 'GemLevel');
      const totalItemLevel = mainSkill.skillModList.Sum('BASE', mainSkill.skillCfg, 'GemGlobalLevel');
      const totalSupportLevel = mainSkill.skillModList.Sum('BASE', mainSkill.skillCfg, 'GemSupportLevel');
      const totalCorruptionLevel = mainSkill.skillModList.Sum('BASE', mainSkill.skillCfg, 'GemCorruptionLevel');

      const inheritsLevel = mainSkill.skillData.inheritsGemLevel;
      output.GemHasLevel = true;
      output.GemLevel = Math.max(inheritsLevel ? baseLevel : baseLevel + totalSupportLevel + totalItemLevel + totalCorruptionLevel, 1);

      if (env.player.breakdown) {
        env.player.breakdown.GemLevel = [];
        env.player.breakdown.GemLevel.push(s_format('%d ^8(level from gem)', baseLevel));
        // support gems inherit levels from the parent gem, which means showing level modifiers is pointless
        if (!inheritsLevel) {
          if (totalSupportLevel > 0) {
            env.player.breakdown.GemLevel.push(s_format('+ %d ^8(level from support)', totalSupportLevel));
          }
          if (totalItemLevel > 0) {
            env.player.breakdown.GemLevel.push(s_format('+ %d ^8(level from items)', totalItemLevel));
          }
          if (totalCorruptionLevel > 0) {
            env.player.breakdown.GemLevel.push(s_format('+ %d ^8(level from corruption)', totalCorruptionLevel));
          } else if (totalCorruptionLevel < 0) {
            env.player.breakdown.GemLevel.push(s_format('%d ^8(level from corruption)', totalCorruptionLevel));
          }
        }
        env.player.breakdown.GemLevel.push(s_format('= %d', output.GemLevel));
      }
    }
    if (mainSkill.activeEffect && isSet(mainSkill.activeEffect.quality) && mainSkill.activeEffect.srcInstance) {
      const baseQuality = mainSkill.skillModList.Sum('BASE', mainSkill.skillCfg, 'GemQuality');
      const totalGlobalQuality = mainSkill.skillModList.Sum('BASE', mainSkill.skillCfg, 'GemGlobalQuality');
      const totalSupportQuality = mainSkill.skillModList.Sum('BASE', mainSkill.skillCfg, 'GemSupportQuality');

      output.GemQuality = baseQuality + totalSupportQuality + totalGlobalQuality;
      if (env.player.breakdown) {
        env.player.breakdown.GemQuality = [];
        env.player.breakdown.GemQuality.push(s_format('%d ^8(quality from gem)', baseQuality));
        if (totalSupportQuality > 0) {
          env.player.breakdown.GemQuality.push(s_format('+ %d ^8(quality from supports)', totalSupportQuality));
        }
        if (totalGlobalQuality > 0) {
          env.player.breakdown.GemQuality.push(s_format('+ %d ^8(quality from global modifiers)', totalGlobalQuality));
        }
        env.player.breakdown.GemQuality.push(s_format('= %d', output.GemQuality));
      }
    }
  }

  // check for warnings to add
  for (const [gemName, gemInfo] of pairs(GlobalGemAssignments)) {
    if (gemName === 'GemGroupCount') {
      const allowedGemGroups = env.modDB.Sum('BASE', undefined, 'SkillSlots');
      if (gemInfo > allowedGemGroups) {
        env.itemWarnings.gemGroupCountWarning = env.itemWarnings.gemGroupCountWarning ?? [];
        env.itemWarnings.gemGroupCountWarning.push([allowedGemGroups, gemInfo]);
      }
    } else {
      const maxLineageCount = modDB.Sum('BASE', undefined, 'MaxLineageCount');
      if (gemInfo.support && gemInfo.lineage && gemInfo.count > maxLineageCount) {
        env.itemWarnings.lineageSupportGemLimitWarning = env.itemWarnings.lineageSupportGemLimitWarning ?? [];
        env.itemWarnings.lineageSupportGemLimitWarning.push([gemName, maxLineageCount, gemInfo.groups]);
      }
    }
  }

  // Cache skill data
  cacheData(cacheSkillUUID(env.player.mainSkill, env), env);
}
