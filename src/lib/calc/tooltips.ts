// The tooltips of Path of Building that the site shows, at commit cce19dded62c: Classes/Tooltip.lua (the lines, not the drawing),
// Classes/ItemsTab.lua AddItemTooltip, Modules/Build.lua AddRequirementsToTooltip, CompareStatList and AddStatComparesToTooltip, and the
// tooltip each option gets in Classes/ConfigTab.lua. No key is held down and Main.lua's settings have their defaults.
import { colorCodes, copyTable, formatNumSep, tostring, weaponSetSlotName } from './common.ts';
import { data } from './data.ts';
import { displayStats, minionDisplayStats, type DisplayStat } from './displayStats.ts';
import { flavourText } from './flavourText.ts';
import { s_format } from './format.ts';
import { arrayPart, itemLib, main } from './itemTools.ts';
import { lessThan, luaSort } from './luaSort.ts';
import { parseMod } from './modParser/index.ts';
import { ModList } from './modStore.ts';

type Any = Record<string, any>;
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;

/** A line, or a separator when it has no text. */
export interface TooltipLine { text?: string; size: number; separatorImage?: boolean }
export class Tooltip {
  lines: TooltipLine[] = [];
  maxWidth: number | undefined;
  tooltipHeader: string | undefined;

  Clear() { this.lines = []; this.maxWidth = undefined; this.tooltipHeader = undefined; }
  AddLine(size: number, text: string | undefined) {
    if (text === undefined) return;
    let activeColour: string | undefined;
    for (let line of text.split('\n')) {
      // not ported: breaking a line that is too wide, that depends on the font. The page breaks lines itself.
      if (this.maxWidth !== undefined) {
        if (activeColour) line = activeColour + line;
        for (const { 0: code } of line.matchAll(/\^(?:x[\da-fA-F]{6}|7)/g)) activeColour = code === '^7' ? undefined : code;
        if (activeColour) line = line + '^7';
      }
      this.lines.push({ size, text: line });
    }
  }
  AddSeparator(size: number) {
    // Prevent back-to-back separator lines
    if (this.lines[this.lines.length - 1]?.separatorImage) return;
    this.lines.push({ size, separatorImage: this.tooltipHeader !== undefined });
  }
}

/** main:StatColor */
const statColor = (stat: any, base?: any, limit?: any) => (truthy(limit) && stat > limit ? colorCodes.NEGATIVE : truthy(base) && stat !== base ? colorCodes.MAGIC : '^7');

// ---- Modules/Build.lua ----

function compareStatList(tooltip: Tooltip, statList: DisplayStat[], actor: any, baseOutput: Any, compareOutput: Any, header: string): number {
  let count = 0;
  for (const statData of statList) {
    if (!statData.stat || (statData.flag && !truthy(actor.mainSkill.activeEffect.statSet.skillFlags[statData.flag])) || statData.childStat || statData.stat === 'SkillDPS') continue;
    const statVal1 = truthy(compareOutput[statData.stat]) ? compareOutput[statData.stat] : 0, statVal2 = truthy(baseOutput[statData.stat]) ? baseOutput[statData.stat] : 0;
    let diff = statVal1 - statVal2;
    if (statData.stat === 'FullDPS' && !truthy(compareOutput[statData.stat])) diff = 0;
    if ((diff > 0.001 || diff < -0.001) && (!statData.condFunc || truthy(statData.condFunc(statVal1, compareOutput)) || truthy(statData.condFunc(statVal2, baseOutput)))) {
      if (count === 0) tooltip.AddLine(14, header);
      const color = (statData.lowerIsBetter && diff < 0) || (!statData.lowerIsBetter && diff > 0) ? colorCodes.POSITIVE : colorCodes.NEGATIVE;
      const val = diff * (statData.pc || statData.mod ? 100 : 1);
      let line = s_format('%s%s %s', color, formatNumSep(s_format('%+' + statData.fmt, val)), statData.label);
      if (statData.compPercent && statVal1 !== 0 && statVal2 !== 0) line = line + s_format(' (%+.1f%%)', (statVal1 / statVal2) * 100 - 100);
      tooltip.AddLine(14, line);
      count = count + 1;
    }
  }
  return count;
}
/** Compares all display stats of two outputs and adds the changed ones, with the header before the first. Returns the number of lines added. */
export function addStatComparesToTooltip(build: any, tooltip: Tooltip, baseOutput: Any, compareOutput: Any, header: string): number {
  const { mainEnv } = build.calcsTab;
  let count = 0;
  if (mainEnv.player.mainSkill.minion && baseOutput.Minion && compareOutput.Minion) {
    count = count + compareStatList(tooltip, minionDisplayStats, mainEnv.minion, baseOutput.Minion, compareOutput.Minion, header + '\n^7Minion:');
    header = count > 0 ? '^7Player:' : header + '\n^7Player:';
  }
  return count + compareStatList(tooltip, displayStats, mainEnv.player, baseOutput, compareOutput, header);
}

function addRequirementsToTooltip(build: any, tooltip: Tooltip, level: any, str: any, dex: any, int: any, strBase: number, dexBase: number, intBase: number) {
  const req: string[] = [], { mainEnv, mainOutput } = build.calcsTab;
  if (truthy(level) && level > 0) req.push(s_format('^x7F7F7FLevel %s%d', statColor(level, undefined, build.characterLevel), level));
  // Convert normal attributes to Omni attributes
  if (mainEnv.modDB.Flag(undefined, 'OmniscienceRequirements')) {
    const omniSatisfy = mainEnv.modDB.Sum('INC', undefined, 'OmniAttributeRequirements');
    const omni = Math.floor(Math.max(0, str ?? 0, dex ?? 0, int ?? 0) * (100 / omniSatisfy));
    if (omni > 0 || omni > mainOutput.Omni) req.push(s_format('%s%d ^x7F7F7FOmni', statColor(omni, 0, mainOutput.Omni), omni));
  } else {
    for (const [value, base, short, long] of [[str, strBase, 'Str', 'Strength'], [dex, dexBase, 'Dex', 'Dexterity'], [int, intBase, 'Int', 'Intelligence']] as [any, number, string, string][]) {
      if (truthy(value) && (value > 7 || value > mainOutput[short])) req.push(s_format('%s%d %s%s', statColor(value, base, mainOutput[short]), value, '^x7F7F7F', truthy(level) ? short : long));
    }
  }
  if (req.length > 0) {
    tooltip.AddLine(18, '^x7F7F7FRequires ' + req.join('^x7F7F7F, '));
    tooltip.AddSeparator(10);
  }
}

// ---- Classes/ItemsTab.lua ----

const catalystQualityFormat = ['Life Modifiers', 'Mana Modifiers', 'Defence Modifiers', 'Physical', 'Fire Modifiers', 'Cold Modifiers', 'Lightning Modifiers', 'Chaos Modifiers', 'Attack Modifiers', 'Caster Modifiers', 'Speed Modifiers', 'Attribute Modifiers', 'Minion Modifiers']
  .map((kind) => `^x7F7F7FQuality (${kind}): ${colorCodes.MAGIC}+%d%% (augmented)`);

/**
 * What the game's own item window says, and what taking the item off or putting it on would change. `slot` is a slot, its name, or
 * nothing. Of the parts for items from the database (dbMode) nothing is here, because no breakdown asks for them.
 */
export function addItemTooltip(build: any, tooltip: Tooltip, item: any, slot?: any) {
  const fontSizeSmall = 16, fontSizeBig = 18, fontSizeTitle = 22;
  const itemsTab = build.itemsTab, calcsTab = build.calcsTab;
  const rarityCode = colorCodes[item.rarity];
  const big = (text: string | undefined) => tooltip.AddLine(fontSizeBig, text);
  tooltip.maxWidth = 600; // Cap very long lines
  tooltip.tooltipHeader = item.rarity;
  // Shared items can use old base names that no longer exist.
  if (!item.base || !item.baseName) {
    tooltip.AddLine(fontSizeTitle, rarityCode + (item.title ?? item.name ?? 'Unknown Item'));
    tooltip.AddSeparator(30);
    tooltip.AddLine(fontSizeTitle, colorCodes.NEGATIVE + 'Item base is not supported by the current version.');
    return;
  }
  // Item name
  const baseName = item.baseName.replace(/ \(.+\)/g, '');
  if (truthy(item.title)) {
    tooltip.AddLine(fontSizeTitle, rarityCode + item.title);
    tooltip.AddLine(fontSizeTitle, rarityCode + baseName);
  } else {
    tooltip.AddLine(fontSizeTitle, rarityCode + item.namePrefix + baseName + item.nameSuffix);
  }
  tooltip.AddSeparator(10);

  const base = item.base, slotObject: any = typeof slot === 'string' ? undefined : slot;
  const slotNum: number = slotObject?.slotNum ?? 1;

  // Find matching flavour entry and extract origin ONCE
  let flavour: { text: string[]; origin?: string } | undefined;
  if (item.rarity === 'UNIQUE' || item.rarity === 'RELIC' || base.type === 'Transcendent Limb') {
    const name = base.type === 'Transcendent Limb' ? 'Transcendent Limb' : item.title === 'Grand Spectrum' ? `Grand Spectrum ${item.baseName}` : item.title;
    if (Object.hasOwn(flavourText, name)) flavour = flavourText[name];
  }

  // Combine base type with origin if available
  let typeStr = base.weapon ? data.weaponTypeInfo[base.type].label ?? base.type : base.type;
  if (flavour?.origin) {
    typeStr = flavour.origin + ' ' + typeStr;
    if (flavour.origin === 'Vaal') item.mutated = true;
  }
  big(s_format('^x7F7F7F%s', typeStr));
  if (item.quality > 0) big(s_format('^x7F7F7FQuality: ' + colorCodes.MAGIC + '+%d%%', item.quality));
  if (truthy(item.charmLimit)) big(s_format('^x7F7F7FCharm Slots: ' + statColor(item.charmLimit, base.charmLimit) + '%d', item.charmLimit));
  if (truthy(item.spiritValue)) big(s_format('^x7F7F7FSpirit: ' + statColor(item.spiritValue, base.spirit) + '%d', item.spiritValue));

  const buffLines = () => {
    for (const modLine of Object.values<any>(item.buffModLines)) big(truthy(modLine.extra) ? colorCodes.UNSUPPORTED + modLine.line + main.notSupportedTooltipText : colorCodes.MAGIC + modLine.line);
  };
  if (base.weapon) {
    // Weapon-specific info
    const weaponData = item.weaponData[slotNum - 1];
    let totalDamageTypes = 0;
    if (truthy(weaponData.PhysicalDPS)) {
      big(s_format('^x7F7F7FPhysical Damage: ' + colorCodes.MAGIC + '%d-%d (%.1f DPS)', weaponData.PhysicalMin, weaponData.PhysicalMax, weaponData.PhysicalDPS));
      totalDamageTypes = totalDamageTypes + 1;
    }
    if (truthy(weaponData.ElementalDPS)) {
      const types = ['Fire', 'Cold', 'Lightning'].filter((type) => truthy(weaponData[type + 'DPS']));
      const elemLine = '^x7F7F7F' + types.map((type) => s_format('%s%d-%d', colorCodes[type.toUpperCase()], weaponData[type + 'Min'], weaponData[type + 'Max'])).join('^x7F7F7F, ');
      big('^x7F7F7F' + (types.length === 1 ? types[0] + ' Damage: ' : 'Elemental Damage: ') + elemLine);
      big(s_format('^x7F7F7FElemental DPS: ' + colorCodes.MAGIC + '%.1f', weaponData.ElementalDPS));
      totalDamageTypes = totalDamageTypes + 1;
    }
    if (truthy(weaponData.ChaosDPS)) {
      big(s_format('^x7F7F7FChaos Damage: ' + colorCodes.CHAOS + '%d-%d ' + colorCodes.MAGIC + '(%.1f DPS)', weaponData.ChaosMin, weaponData.ChaosMax, weaponData.ChaosDPS));
      totalDamageTypes = totalDamageTypes + 1;
    }
    if (totalDamageTypes > 1) big(s_format('^x7F7F7FTotal DPS: ' + colorCodes.MAGIC + '%.1f', weaponData.TotalDPS));
    big(s_format('^x7F7F7FCritical Hit Chance: %s%.2f%%', statColor(weaponData.CritChance, base.weapon.CritChanceBase), weaponData.CritChance));
    big(s_format('^x7F7F7FAttacks per Second: %s%.2f', statColor(weaponData.AttackRate, base.weapon.AttackRateBase), weaponData.AttackRate));
    if (truthy(weaponData.ReloadTime)) big(s_format('^x7F7F7FReload Time: %s%.2f', statColor(weaponData.ReloadTime, base.weapon.ReloadTimeBase), weaponData.ReloadTime));
    if (weaponData.range < 120) big(s_format('^x7F7F7FWeapon Range: %s%.1f ^x7F7F7Fmetres', statColor(weaponData.range, base.weapon.Range), weaponData.range / 10));
  } else if (base.armour) {
    // Armour-specific info
    const armourData = item.armourData, value = (name: string) => item.GetArmourDataValue(name, build.characterLevel);
    if (truthy(base.armour.BlockChance) && armourData.BlockChance > 0) big(s_format('^x7F7F7FChance to Block: %s%d%%', statColor(armourData.BlockChance, base.armour.BlockChance), armourData.BlockChance));
    for (const [label, name] of [['Armour', 'Armour'], ['Evasion Rating', 'Evasion'], ['Energy Shield', 'EnergyShield'], ['Runic Ward', 'Ward']]) {
      const v = value(name);
      if (v > 0) big(s_format(`^x7F7F7F${label}: %s%d`, statColor(v, armourData[name + 'Base']), v));
    }
  } else if (base.flask) {
    // Flask-specific info
    const flaskData = item.flaskData;
    for (const [kind, label] of [['life', 'Life'], ['mana', 'Mana']]) {
      const total = flaskData[kind + 'Total'];
      if (!truthy(total)) continue;
      const gradual = flaskData[kind + 'Gradual'], instant = flaskData[kind + 'Instant'], color = statColor(total, base.flask[kind]);
      if (gradual !== 0) big(s_format(`^x7F7F7FRecovers %s%d ^x7F7F7F${label} over %s%.1f0 ^x7F7F7FSeconds`, color, gradual, statColor(flaskData.duration, base.flask.duration), flaskData.duration));
      if (instant !== 0) big(s_format(`^x7F7F7FRecovers %s%d ^x7F7F7F${label} instantly`, color, instant));
    }
    big(s_format('^x7F7F7FConsumes %s%d ^x7F7F7Fof %s%d ^x7F7F7FCharges on use',
      statColor(flaskData.chargesUsed, base.flask.chargesUsed), flaskData.chargesUsed, statColor(flaskData.chargesMax, base.flask.chargesMax), flaskData.chargesMax));
    buffLines();
  } else if (base.charm) {
    // Charm-specific info
    const charmData = item.charmData;
    big(s_format('^x7F7F7FLasts %s%.2f ^x7F7F7FSeconds', statColor(charmData.duration, base.charm.duration), charmData.duration));
    big(s_format('^x7F7F7FConsumes %s%d ^x7F7F7Fof %s%d ^x7F7F7FCharges on use',
      statColor(charmData.chargesUsed, base.charm.chargesUsed), charmData.chargesUsed, statColor(charmData.chargesMax, base.charm.chargesMax), charmData.chargesMax));
    buffLines();
  } else if (item.type === 'Jewel') {
    // Jewel-specific info
    if (truthy(item.limit)) big('^x7F7F7FLimited to: ^7' + tostring(item.limit));
    if (truthy(item.classRestriction)) big('^x7F7F7FRequires Class ' + (build.spec.curClassName === item.classRestriction ? colorCodes.POSITIVE : colorCodes.NEGATIVE) + item.classRestriction);
    if (truthy(item.jewelRadiusLabel)) {
      let radiusLine = '^x7F7F7FRadius: ^7' + item.jewelRadiusLabel;
      if (base.subType === 'Radius' && item.rarity !== 'UNIQUE' && item.rarity !== 'RELIC' && calcsTab.mainEnv?.modDB) {
        const upgradePct = calcsTab.mainEnv.modDB.Sum('INC', undefined, 'NonUniqueTimeLostJewelRadius');
        if (upgradePct > 0) radiusLine = radiusLine + ' ^x7F7F7F(+' + tostring(upgradePct) + '% from tree)';
      }
      big(radiusLine);
    }
    const radiusData = slotObject && item.jewelRadiusData?.[slotObject.nodeId];
    if (radiusData) {
      const line = [['Str', colorCodes.STRENGTH], ['Dex', colorCodes.DEXTERITY], ['Int', colorCodes.INTELLIGENCE]]
        .filter(([stat]) => truthy(radiusData[stat]) && radiusData[stat] !== 0).map(([stat, code]) => s_format('%s%d %s^7', code, radiusData[stat], stat)).join(', ');
      if (line) big('^x7F7F7FAttributes in Radius: ' + line);
    }
  }

  if (item.catalyst > 0 && item.catalyst <= catalystQualityFormat.length && item.catalystQuality > 0) {
    big(s_format(catalystQualityFormat[item.catalyst - 1], item.catalystQuality));
    tooltip.AddSeparator(10);
  }
  if (item.itemSocketCount > 0) big('^x7F7F7FSockets: ' + Array(item.itemSocketCount).fill('S').join(' '));
  if (item.jewelSocketCount > 0) big('^x7F7F7FSockets: ' + Array(item.jewelSocketCount).fill('J').join(' '));
  tooltip.AddSeparator(10);

  if (truthy(item.talismanTier)) {
    big('^x7F7F7FTalisman Tier ^xFFFFFF' + tostring(item.talismanTier));
    tooltip.AddSeparator(10);
  }

  // Requirements
  const needs = item.requirements;
  addRequirementsToTooltip(build, tooltip, needs.level, needs.strMod, needs.dexMod, needs.intMod, needs.str ?? 0, needs.dex ?? 0, needs.int ?? 0);

  // Modifiers
  // Support for Lich Socket Jewel only for tooltip display, the real calculation is done in the CalcSetup
  let scale = 1;
  const socketNode = slotObject?.nodeId !== undefined ? build.spec.nodes[slotObject.nodeId] : undefined;
  if (socketNode?.containJewelSocket) {
    const jewelEffect = socketNode.modList.Sum('INC', undefined, 'SocketedJewelEffect');
    if (jewelEffect > 0) {
      tooltip.AddSeparator(10);
      big('^x7F7F7FSocketed Jewel Effect: ' + s_format(colorCodes.MAGIC + '+%d%%', jewelEffect));
      tooltip.AddSeparator(10);
    }
    scale = scale + jewelEffect / 100;
  }
  for (const modLines of [item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines] as any[][]) {
    if (!modLines[0]) continue;
    for (const modLine of modLines) {
      const variantCount = item.GetModLineVariantCount(modLine);
      if (!(variantCount > 0)) continue;
      const first = modLine.modList?.[0];
      let shown = modLine;
      if (scale !== 1) {
        shown = { ...modLine };
        const scaledList = new ModList();
        scaledList.ScaleAddList(copyTable(modLine.modList), scale);
        for (const mod of scaledList.list as any[]) {
          const newValue = mod.value && typeof mod.value === 'object' ? (mod.value.mod ? mod.value.mod.value : mod.value.value) : mod.value;
          // Only scale first number in line
          if (typeof newValue === 'number') shown.line = shown.line.replace(/\d*\.?\d+/, () => tostring(Math.abs(newValue)));
        }
      }
      const formattedModLine = itemLib.formatModLine(shown);
      for (let i = 0; i < variantCount; i++) big(formattedModLine);

      if (first?.name === 'WildwoodEmpowermentsFromCharms') {
        const charmNames = Object.entries<string>(calcsTab.mainEnv?.charmEmpowerments ?? {}).filter(([key]) => data.charmEmpowerments[key]).map(([, name]) => name);
        luaSort(charmNames, lessThan);
        tooltip.AddLine(fontSizeSmall, '^x7F7F7F' + (charmNames[0] !== undefined ? 'From your Charms:' : 'No equipped Charms grant Empowerment'));
        for (const name of charmNames) for (const line of arrayPart(data.charmEmpowerments[name.toLowerCase()])) {
          const extra = (parseMod(line) as unknown as [unknown, unknown])[1];
          tooltip.AddLine(fontSizeSmall, (truthy(extra) ? colorCodes.UNSUPPORTED : colorCodes.MAGIC) + name + ': ' + line);
        }
      }

      const affinity = data.affinities[/^grants (.+ affinity)$/.exec(modLine.line.toLowerCase())?.[1] ?? ''];
      if (affinity) {
        const itemCount = calcsTab.mainEnv?.modDB.GetMultiplier('AffinityItem' + affinity.tag) ?? 0;
        tooltip.AddLine(fontSizeSmall, s_format('^x7F7F7FPer Equipped Item with a %s modifier (%d):', affinity.tag.replace(/_/g, ' ').replace(/^[a-z]/, (c: string) => c.toUpperCase()), itemCount));
        arrayPart(affinity).forEach((affinityLine: string, i) => {
          if (affinityLine === '') return;
          const extra = (parseMod(affinityLine) as unknown as [unknown, unknown])[1];
          tooltip.AddLine(fontSizeSmall, (truthy(extra) ? colorCodes.UNSUPPORTED : i + 1 <= itemCount ? colorCodes.MAGIC : '^x7F7F7F') + (i + 1) + ': ' + affinityLine);
        });
      }

      // Show mods from granted passives
      if (first?.name === 'GrantedPassive') {
        for (const node of build.spec.ResolveGrantedPassiveNodes(first.value)) {
          for (const stat of node.sd ?? []) big('^x7F7F7F' + stat);
          if (!node.sd?.length && node.isJewelSocket) big('^x7F7F7F' + (node.name ?? 'Jewel Socket'));
        }
        // Add separator only for anoints
        if (item.implicitModLines) tooltip.AddSeparator(10);
      }
    }
    tooltip.AddSeparator(10);
  }

  // Cluster jewel notables/keystone
  if (item.clusterJewel) {
    tooltip.AddSeparator(10);
    const notables: string[] = item.jewelData.clusterJewelNotables, keystone = item.jewelData.clusterJewelKeystone;
    for (const name of notables.length > 0 ? notables : truthy(keystone) ? [keystone] : []) {
      const node = build.spec.tree.clusterNodeMap[name];
      if (!node) continue;
      big(colorCodes.MAGIC + node.dn);
      for (const stat of node.sd) big('^x7F7F7F' + stat);
    }
    tooltip.AddSeparator(10);
  }

  // Corrupted item label
  if (item.corrupted || item.mirrored || item.doubleCorrupted || item.sanctified) {
    if (item.explicitModLines.length === 0) tooltip.AddSeparator(10);
    if (item.mirrored) big(colorCodes.MAGIC + 'Mirrored');
    if (item.sanctified) big(colorCodes.FRACTURED + 'Sanctified');
    if (item.doubleCorrupted) big(colorCodes.NEGATIVE + 'Twice Corrupted');
    else if (item.corrupted) big(colorCodes.NEGATIVE + 'Corrupted');
    tooltip.AddSeparator(10);
  }

  if (flavour) {
    for (const line of flavour.text) big(colorCodes.UNIQUE + line);
    tooltip.AddSeparator(14);
  }

  // not ported: the tooltip of the granted skill beside this one, it is only made while Shift is held
  if (item.grantedSkills?.length > 0) {
    tooltip.AddSeparator(14);
    tooltip.AddLine(14, colorCodes.TIP + 'Tip: Hold Shift to display a tooltip for the granted skill' + (item.grantedSkills.length > 1 ? 's' : '') + '.');
  }

  // Stat differences
  const [calcFunc, calcBase] = calcsTab.GetMiscCalculator();
  if (base.flask) {
    // Special handling for flasks
    const stats = flaskStats(build, item);
    if (stats.length > 0) {
      tooltip.AddLine(14, '^7Effective flask stats:');
      for (const stat of stats) tooltip.AddLine(14, stat);
    }
    const output = calcFunc({ toggleFlask: item });
    addStatComparesToTooltip(build, tooltip, calcBase, output, calcsTab.mainEnv.flasks.has(item) ? '^7Deactivating this flask will give you:' : '^7Activating this flask will give you:');
    return;
  }
  if (base.charm) {
    // Special handling for charms
    const stats: string[] = [], charmData = item.charmData, modDB = calcsTab.mainEnv.modDB;
    const durInc = modDB.Sum('INC', undefined, 'CharmDuration');
    let effectInc = modDB.Sum('INC', { actor: 'player' }, 'CharmEffect');
    if (item.rarity === 'MAGIC') effectInc = effectInc + modDB.Sum('INC', { actor: 'player' }, 'MagicCharmEffect');
    const effectMod = (1 + (charmData.effectInc + effectInc) / 100) * (1 + (item.quality ?? 0) / 100);
    if (effectMod !== 1) stats.push(s_format('^8Charm effect modifier: ^7%+d%%', effectMod * 100 - 100));
    if (durInc !== 0) stats.push(s_format('^8Charm effect duration: ^7%.1f0s', charmData.duration * (1 + durInc / 100)));
    if (stats.length > 0) {
      tooltip.AddLine(14, '^7Effective charm stats:');
      for (const stat of stats) tooltip.AddLine(14, stat);
    }
    const output = calcFunc({ toggleCharm: item });
    addStatComparesToTooltip(build, tooltip, calcBase, output, calcsTab.mainEnv.charms.has(item) ? '^7Deactivating this charm will give you:' : '^7Activating this charm will give you:');
    return;
  }

  itemsTab.UpdateSockets();
  const weaponSet = calcsTab.mainEnv ? calcsTab.mainEnv.weaponSet : itemsTab.activeItemSet.weaponSet;
  tooltip.AddLine(14, colorCodes.TIP + 'Tip: Press Ctrl+D' + (build.viewMode === 'ITEMS' ? '' : ' in the Items tab') + ' to disable the display of stat differences.');
  const getReplacedItemAndOutput = (compareSlot: any): [any, Any] => {
    const selItem = itemsTab.items[compareSlot.selItemId];
    return [selItem, calcFunc({ repSlotName: compareSlot.slotName, repItem: item !== selItem ? item : undefined })];
  };
  const addCompareForSlot = (compareSlot: any, [selItem, output] = getReplacedItemAndOutput(compareSlot)) => {
    const header = item === selItem ? '^7Removing this item from ' + compareSlot.label + ' will give you:'
      : '^7Equipping this item in ' + compareSlot.label + ' will give you:' + (selItem ? '\n(replacing ' + colorCodes[selItem.rarity] + selItem.name + '^7)' : '');
    addStatComparesToTooltip(build, tooltip, calcBase, output, header);
  };

  // "Show tooltips only for affected slots" is on, so with a slot only that one is compared
  if (slot) {
    let compareSlot = slotObject ?? itemsTab.slots[slot];
    if (compareSlot?.weaponSet) compareSlot = itemsTab.slots[weaponSetSlotName(compareSlot.slotName, weaponSet)];
    if (compareSlot) addCompareForSlot(compareSlot);
    return;
  }

  // Build sorted list of slots to compare with
  const isUnique = item.rarity === 'UNIQUE' || item.rarity === 'RELIC';
  const slots = Object.entries<any>(itemsTab.slots).filter(([slotName, s]) => itemsTab.IsItemValidForSlot(item, slotName) && !s.inactive && (!s.weaponSet || s.weaponSet === weaponSet) && (s.weaponSet || s.shown())).map(([, compareSlot]) => {
    const [selItem, output] = getReplacedItemAndOutput(compareSlot);
    return { selItem, output, compareSlot, isSameUnique: isUnique && !!selItem && item.name === selItem.name };
  });
  // limited uniques: only compare to slots with the same item if more don't fit
  if ((truthy(item.limit) ? slots.filter((s) => s.isSameUnique).length : 0) === item.limit) {
    for (const s of slots) if (s.isSameUnique) addCompareForSlot(s.compareSlot, [s.selItem, s.output]);
    return;
  }
  // either the same unique or same base type
  const similar = (other: any, sameUnique: boolean) => (other && (sameUnique || (!isUnique && other.rarity !== 'UNIQUE' && other.rarity !== 'RELIC' && base.type === other.base.type && base.subType === other.base.subType)) ? 1 : 0);
  // sort by: empty sockets, same base group jewel or unique, DPS, EHP
  const params = (s: (typeof slots)[number]) => [s.compareSlot.selItemId === 0 ? 1 : 0, similar(s.selItem, s.isSameUnique), s.output.FullDPS, s.output.CombinedDPS, s.output.TotalEHP, s.compareSlot.label, s.compareSlot.slotName];
  luaSort(slots, (a, b) => {
    const aParams = params(a), bParams = params(b);
    for (let i = 0; i < aParams.length; i++) {
      if (aParams[i] === undefined || bParams[i] === undefined) continue;
      if (lessThan(bParams[i], aParams[i])) return true;
      if (lessThan(aParams[i], bParams[i])) return false;
    }
    return false;
  });
  for (const s of slots) addCompareForSlot(s.compareSlot, [s.selItem, s.output]);
}

function flaskStats(build: any, item: any): string[] {
  const stats: string[] = [], flaskData = item.flaskData, flask = item.base.flask;
  const modDB = build.calcsTab.mainEnv.modDB, output = build.calcsTab.mainOutput;
  const inc = (name: string): number => modDB.Sum('INC', undefined, name);
  const durInc = inc('FlaskDuration'), effectInc: number = modDB.Sum('INC', { actor: 'player' }, 'FlaskEffect');
  let lifeDur = 0, manaDur = 0;

  if (truthy(flask.life) || truthy(flask.mana)) {
    const rateInc = inc('FlaskRecoveryRate');
    if (truthy(flask.life)) {
      const lifeInc = inc('FlaskLifeRecovery'), lifeMore = modDB.More(undefined, 'FlaskLifeRecovery'), lifeRateInc = inc('FlaskLifeRecoveryRate');
      const instantPerc = flaskData.instantPerc + modDB.Sum('BASE', undefined, 'FlaskInstantRecovery', 'LifeFlaskInstantRecovery');

      // More life recovery while on low life is not affected by flask effect (verified ingame).
      // Since this will be multiplied by the flask effect value below we have to counteract this by removing the flask effect from the value beforehand.
      // This is also the reason why this value needs a separate multiplier and cannot just be calculated into FlaskLifeRecovery.
      const lifeMoreOnLowLife = modDB.More(undefined, 'FlaskLifeRecoveryLowLife');
      const lowLifeMulti = lifeMoreOnLowLife > 1 ? (lifeMoreOnLowLife - 1) / (1 + effectInc / 100) + 1 : 1;

      const inst = ((flaskData.lifeBase * instantPerc) / 100) * (1 + lifeInc / 100) * lifeMore * (1 + effectInc / 100) * lowLifeMulti;
      const base = flaskData.lifeBase * (1 - instantPerc / 100) * (1 + lifeInc / 100) * lifeMore * (1 + effectInc / 100) * (1 + durInc / 100) * lowLifeMulti;
      const grad = base * output.LifeRecoveryRateMod, esGrad = base * output.EnergyShieldRecoveryRateMod;
      lifeDur = (flaskData.duration * (1 + durInc / 100)) / (1 + rateInc / 100) / (1 + lifeRateInc / 100);

      if (!modDB.Flag(undefined, 'LifeFlaskDoesNotApply')) {
        // LocalLifeFlaskAdditionalLifeRecovery flask mods
        if (flaskData.lifeAdditional > 0 && !truthy(build.configTab.input.conditionFullLife)) {
          const totalAdditionalAmount = (flaskData.lifeAdditional / 100) * flaskData.lifeTotal * output.LifeRecoveryRateMod;
          const additionalGrad = (lifeDur / 10) * totalAdditionalAmount, leftoverDur = 10 - lifeDur, leftoverAmount = totalAdditionalAmount - additionalGrad;
          if (inst > 0) {
            if (grad > 0) {
              stats.push(s_format('^8Life recovered: ^7%d ^8(^7%d^8 instantly, plus ^7%d ^8over^7 %.2fs^8, and an additional ^7%d ^8over subsequent ^7%.2fs^8)', inst + grad + totalAdditionalAmount, inst, grad + additionalGrad, lifeDur, leftoverAmount, leftoverDur));
            } else {
              lifeDur = 0;
              stats.push(s_format('^8Life recovered: ^7%d ^8(^7%d^8 instantly, and an additional ^7%d ^8over ^7%.2fs^8)', inst + totalAdditionalAmount, inst, totalAdditionalAmount, 10));
            }
          } else {
            stats.push(s_format('^8Life recovered: ^7%d ^8(^7%d ^8over ^7%.2fs^8, and an additional ^7%d ^8over subsequent ^7%.2fs^8)', grad + totalAdditionalAmount, grad + additionalGrad, lifeDur, leftoverAmount, leftoverDur));
          }
        } else if (inst > 0 && grad > 0) {
          stats.push(s_format('^8Life recovered: ^7%d ^8(^7%d^8 instantly, plus ^7%d ^8over^7 %.2fs^8)', inst + grad, inst, grad, lifeDur));
          // modifiers to recovery amount or duration
        } else if (inst + grad !== flaskData.lifeTotal || (inst === 0 && lifeDur !== flaskData.duration)) {
          if (inst > 0) {
            lifeDur = 0;
            stats.push(s_format('^8Life recovered: ^7%d ^8instantly', inst));
          } else if (grad > 0) {
            stats.push(s_format('^8Life recovered: ^7%d ^8over ^7%.2fs', grad, lifeDur));
          }
        }
      }
      if (modDB.Flag(undefined, 'LifeFlaskAppliesToEnergyShield')) {
        if (inst > 0 && esGrad > 0) stats.push(s_format('^8Energy Shield recovered: ^7%d ^8(^7%d^8 instantly, plus ^7%d ^8over^7 %.2fs^8)', inst + esGrad, inst, esGrad, lifeDur));
        else if (inst > 0 && esGrad === 0) stats.push(s_format('^8Energy Shield recovered: ^7%d ^8instantly', inst));
        else if (inst === 0 && esGrad > 0) stats.push(s_format('^8Energy Shield recovered: ^7%d ^8over ^7%.2fs', esGrad, lifeDur));
      }
    }
    if (truthy(flask.mana)) {
      const manaInc = inc('FlaskManaRecovery'), manaMore = modDB.More(undefined, 'FlaskManaRecovery'), manaRateInc = inc('FlaskManaRecoveryRate');
      const instantPerc = flaskData.instantPerc + modDB.Sum('BASE', undefined, 'FlaskInstantRecovery', 'ManaFlaskInstantRecovery');
      const inst = ((flaskData.manaBase * instantPerc) / 100) * (1 + manaInc / 100) * manaMore * (1 + effectInc / 100);
      const base = flaskData.manaBase * (1 - instantPerc / 100) * (1 + manaInc / 100) * manaMore * (1 + effectInc / 100) * (1 + durInc / 100);
      const grad = base * output.ManaRecoveryRateMod, lifeGrad = base * output.LifeRecoveryRateMod;
      manaDur = (flaskData.duration * (1 + durInc / 100)) / (1 + rateInc / 100) / (1 + manaRateInc / 100);

      if (inst > 0 && grad > 0) {
        stats.push(s_format('^8Mana recovered: ^7%d ^8(^7%d^8 instantly, plus ^7%d ^8over^7 %.2fs^8)', inst + grad, inst, grad, manaDur));
      } else if (inst + grad !== flaskData.manaTotal || (inst === 0 && manaDur !== flaskData.duration)) {
        if (inst > 0) {
          manaDur = 0;
          stats.push(s_format('^8Mana recovered: ^7%d ^8instantly', inst));
        } else if (grad > 0) {
          stats.push(s_format('^8Mana recovered: ^7%d ^8over ^7%.2fs', grad, manaDur));
        }
      }
      if (modDB.Flag(undefined, 'ManaFlaskAppliesToLife') && lifeGrad > 0) stats.push(s_format('^8Life recovered: ^7%d ^8over ^7%.2fs', lifeGrad, manaDur));
    }
  }
  const effectMod = 1 + (flaskData.effectInc + effectInc) / 100;
  if (effectMod !== 1) stats.push(s_format('^8Flask effect modifier: ^7%+d%%', effectMod * 100 - 100));
  /** The sum over a modifier for all flasks and the ones for this kind of flask. */
  const total = (type: string, name: string): number => modDB.Sum(type, undefined, 'Flask' + name) + (truthy(flask.life) ? modDB.Sum(type, undefined, 'LifeFlask' + name) : 0) + (truthy(flask.mana) ? modDB.Sum(type, undefined, 'ManaFlask' + name) : 0);
  const usedInc = total('INC', 'ChargesUsed');
  if (usedInc !== 0) {
    const used = Math.floor(flaskData.chargesUsed * (1 + usedInc / 100));
    stats.push(s_format('^8Charges used: ^7%d ^8of ^7%d ^8(^7%d ^8uses)', used, flaskData.chargesMax, Math.floor(flaskData.chargesMax / used)));
  }
  const gainInc = flaskData.gainInc + total('INC', 'ChargesGained'), gainMod = flaskData.gainMod * (1 + gainInc / 100);
  if (gainMod !== 1) stats.push(s_format('^8Charge gain modifier: ^7%+d%%', gainMod * 100 - 100));

  // charge generation
  const totalChargesGenerated = (flaskData.gainBase + total('BASE', 'ChargesGenerated')) * gainMod;
  if (totalChargesGenerated > 0) stats.push(s_format('^8Charges generated: ^7%.2f^8 per second', totalChargesGenerated));
  const chanceToNotConsumeCharges = Math.min(modDB.Sum('BASE', undefined, 'FlaskChanceNotConsumeCharges'), 100);
  if (chanceToNotConsumeCharges !== 0) stats.push(s_format('^8Chance to not consume charges: ^7%d%%', chanceToNotConsumeCharges));

  // flask uptime
  let hasUptime = !truthy(flask.life) && !truthy(flask.mana), flaskDuration = flaskData.duration * (1 + durInc / 100);
  if (truthy(flask.life) && (truthy(flaskData.lifeEffectNotRemoved) || modDB.Flag(undefined, 'LifeFlaskEffectNotRemoved'))) {
    hasUptime = true;
    flaskDuration = lifeDur;
  } else if (truthy(flask.mana) && (truthy(flaskData.manaEffectNotRemoved) || modDB.Flag(undefined, 'ManaFlaskEffectNotRemoved'))) {
    hasUptime = true;
    flaskDuration = manaDur;
  }
  const flaskChargesUsed = flaskData.chargesUsed * (1 + usedInc / 100);
  if (hasUptime && flaskChargesUsed > 0 && flaskDuration > 0) {
    const averageChargesGenerated = totalChargesGenerated * flaskDuration;
    const percentageMin = Math.min((averageChargesGenerated / flaskChargesUsed) * 100, 100);
    if (percentageMin < 100 && chanceToNotConsumeCharges < 100) {
      const averageChargesUsed = (flaskChargesUsed * (100 - chanceToNotConsumeCharges)) / 100;
      const percentageAvg = Math.min((averageChargesGenerated / averageChargesUsed) * 100, 100);
      stats.push(s_format('^8Flask uptime: ^7%d%%^8 average, ^7%d%%^8 minimum', percentageAvg, percentageMin));
    } else {
      stats.push('^8Flask uptime: ^7100%^8');
    }
  }
  return stats;
}

// ---- Classes/ConfigTab.lua ----

/** Where a condition that an option would set already comes from, when the build has all of them. */
function getConditionSources(build: any, optionMods: Record<'player' | 'enemy', ModList>): string | undefined {
  const env = build.calcsTab.mainEnv, names: string[] = [];
  for (const [actor, mods] of Object.entries(optionMods)) {
    for (const optionMod of mods.list) {
      if (optionMod.type !== 'FLAG' || !optionMod.name.startsWith('Condition:')) continue;
      let granted = false;
      for (const row of env[actor].modDB.Tabulate('FLAG', undefined, optionMod.name)) {
        const source: string | undefined = row.mod.source;
        if (truthy(row.value) && source !== undefined && source !== optionMod.source && source !== 'Base') {
          granted = true;
          const [, sourceType, sourceId] = /^([a-zA-Z]+):?(\d*)/.exec(source) ?? [];
          const node = sourceType === 'Tree' && sourceId ? build.spec.nodes[sourceId] : undefined, item = sourceType === 'Item' && sourceId ? build.itemsTab.items[sourceId] : undefined;
          const name = node?.dn ?? item?.name ?? (sourceType === 'Custom' ? 'Custom modifiers' : source);
          if (!names.includes(name)) names.push(name);
        }
      }
      if (!granted) return undefined;
    }
  }
  return names.length > 0 ? names.join(', ') : undefined;
}

/**
 * What an option says when it is pointed at: what it does and, for a tick box or a list, what the other choice would give.
 * `index` is the choice of a list that is pointed at, and `mode` where it is: BODY for the box and HOVER for the open list.
 * `shown` tells whether the build has a use for the option. Options that are hidden without one only have the text made for them.
 */
export function addOptionTooltip(build: any, tooltip: Tooltip, varData: any, shown: () => boolean, mode: 'BODY' | 'HOVER', index: number) {
  const tab = build.configTab, control = tab.varControls[varData.var];
  const value = varData.type === 'list' ? control.list[index - 1] : undefined;
  if (varData.hideIfInvalid) { varData.tooltipFunc?.(tooltip, mode, index, value); return; }
  tooltip.Clear();
  if (varData.tooltipFunc) {
    varData.tooltipFunc(tooltip, mode, index, value);
  } else {
    const parts: (string | undefined)[] = [typeof varData.tooltip === 'function' ? varData.tooltip(tab.modList, build) : varData.tooltip];
    if (varData.type === 'check' && varData.apply) {
      // Path of Building tries the option out when it makes the tab. Only the names of the modifiers are read, so now is as good.
      const optionMods = { player: new ModList(), enemy: new ModList() }, buildFlag = build.buildFlag;
      varData.apply(true, optionMods.player, optionMods.enemy, build);
      build.buildFlag = buildFlag;
      const sources = getConditionSources(build, optionMods);
      parts.push(sources && colorCodes.TIP + 'Already active from: ' + sources);
    }
    if (varData.ifNode) for (const id of Array.isArray(varData.ifNode) ? varData.ifNode : [varData.ifNode]) parts.push("This option is specific to '" + build.spec.nodes[id].dn + "'.");
    // not ported: the modifiers behind the other conditions of an option, they are only listed in developer mode
    const text = parts.filter(truthy).join('\n');
    if (text !== '') tooltip.AddLine(14, text);
  }
  const inputs = tab.configSets[tab.activeConfigSetId].input, cur = inputs[varData.var], def = tab.GetDefaultState(varData.var, typeof cur);
  if (!shown() && cur !== undefined && cur !== def) {
    tooltip.AddLine(14, colorCodes.NEGATIVE + 'This config option is conditional with missing source and is invalid.');
    return;
  }
  // avoid adding comparisons for number inputs as the input gets applied as soon as the user types, which means comparisons don't make sense here
  if (!tab.calcFunc) [tab.calcFunc, tab.calcBase] = build.calcsTab.GetMiscCalculator();
  if (varData.type !== 'check' && varData.type !== 'list') return;
  const valueMapped = varData.type === 'check' ? !truthy(cur) : value && typeof value === 'object' ? value.val : value;
  if (valueMapped === cur) return;
  const buildFlag = build.buildFlag;
  tooltip.AddSeparator(10);
  inputs[varData.var] = valueMapped;
  tab.BuildModList();
  const output = tab.calcFunc();
  if (cur === undefined) delete inputs[varData.var]; else inputs[varData.var] = cur;
  tab.BuildModList();
  // building the mod lists flags the build for a rebuild, but we don't actually want that as we restore the previous state
  build.buildFlag = buildFlag;
  addStatComparesToTooltip(build, tooltip, tab.calcBase, output, (varData.type === 'check' ? '^7Toggling this' : '^7Selecting this') + ' option will give you:');
  // clear tooltip if it only has our separator
  if (tooltip.lines.length === 1) tooltip.Clear();
}
