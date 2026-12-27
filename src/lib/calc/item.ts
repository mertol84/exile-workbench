// Path of Building's Classes/Item.lua (lines 1-3197), commit cce19dded62c, carried over to TypeScript.
// Ids count from 1 as in Lua, because saved items store them: variant, selectedVersion, selectedBase, variant groups, catalyst,
// jewelRadiusIndex, the slotNum arguments, and the keys of versionList/variantList/baseVariantList/variantGroupList on a mod line and of baseTypeIds.
// Arrays (variantList, versionList, baseList, mod lines, runes, sockets, weaponData, slotModList) are 0-based: variant n is variantList[n - 1].
import { colorCodes, copyTable, escapeGGGString, round, sanitiseText } from './common.ts';
import { data } from './data.ts';
import { KeywordFlag, ModFlag } from './flags.ts';
import { arrayPart, itemLib, luaTonumber, luaTostring, main } from './itemTools.ts';
import { parseMod } from './modParser/index.ts';
import { createMod, ModList, setSource } from './modStore.ts';
import type { Mod, ModType } from './modStore.ts';

type IdSet = Record<number, boolean>;
export type ModLine = Record<string, any>;

const dmgTypeList = ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos'];
const catalystList = ['Flesh', 'Neural', 'Carapace', "Uul-Netol's", "Xoph's", "Tul's", "Esh's", "Chayula's", 'Reaver', 'Sibilant', 'Skittering', 'Adaptive', 'Necrotic'];
const catalystDescriptorList = ['Life', 'Mana', 'Defence', 'Physical', 'Fire', 'Cold', 'Lightning', 'Chaos', 'Attack', 'Caster', 'Speed', 'Attribute', 'Minion'];
const catalystTags = [
  ['life'],
  ['mana'],
  ['defences', 'armour', 'evasion', 'energy_shield'],
  ['physical'],
  ['fire'],
  ['cold'],
  ['lightning'],
  ['chaos'],
  ['attack'],
  ['caster'],
  ['speed'],
  ['attribute'],
  ['minion'],
];

const isNil = (v: unknown): v is undefined | null => v === undefined || v === null;
const isEmpty = (t: object) => Object.keys(t).length === 0;
/** The numeric keys of a table, smallest first (pairsSortByKey). */
const ids = (t: Record<number, any> | undefined) => Object.keys(t ?? {}).map(Number).sort((a, b) => a - b);

const luaClasses: Record<string, string> = { a: 'a-zA-Z', d: '\\d', l: 'a-z', s: '\\s', u: 'A-Z', w: 'a-zA-Z0-9', x: '0-9a-fA-F', p: '!-\\/:-@\\[-`{-~' };
/** A Lua pattern only known at run time, as a regular expression. Undefined when Lua would call it malformed. */
function luaPattern(pattern: string): RegExp | undefined {
  const quote = (c: string) => c.replace(/[\\^$.*+?()[\]{}|\-/]/g, '\\$&');
  let out = '', i = 0;
  if (pattern[0] === '^') { out = '^'; i = 1; }
  while (i < pattern.length) {
    const c = pattern[i];
    let item: string;
    if (c === '(' || c === ')') { out += c; i++; continue; }
    if (c === '$' && i === pattern.length - 1) { out += '$'; i++; continue; }
    if (c === '%') {
      const n = pattern[i + 1];
      if (n === undefined || n === 'b' || n === 'f') return undefined;
      const cls = luaClasses[n], not = luaClasses[n.toLowerCase()];
      item = cls ? `[${cls}]` : not && /[A-Z]/.test(n) ? `[^${not}]` : quote(n);
      i += 2;
    } else if (c === '[') {
      let j = i + 1, set = '';
      if (pattern[j] === '^') { set = '^'; j++; }
      for (let first = true; first || pattern[j] !== ']'; first = false) {
        if (pattern[j] === undefined) return undefined;
        if (pattern[j] === '%') { const n = pattern[j + 1]; if (n === undefined) return undefined; set += luaClasses[n] ?? quote(n); j += 2; }
        else if (pattern[j + 1] === '-' && pattern[j + 2] !== undefined && pattern[j + 2] !== ']') { set += `${quote(pattern[j])}-${quote(pattern[j + 2])}`; j += 3; }
        else { set += quote(pattern[j]); j++; }
      }
      item = `[${set}]`;
      i = j + 1;
    } else { item = c === '.' ? '[^]' : quote(c); i++; }
    const q = pattern[i];
    if (q === '*' || q === '+' || q === '?') { item += q; i++; } else if (q === '-') { item += '*?'; i++; }
    out += item;
  }
  try { return new RegExp(out); } catch { return undefined; }
}
/** str:find(pattern) ~= nil, for a pattern only known at run time. */
const luaFind = (text: string, pattern: string) => luaPattern(pattern)?.test(text) ?? false;

function getCatalystScalar(catalystId: number | undefined, mod: ModLine, quality?: number): number {
  if (mod.unscalable) {
    return 1;
  }
  const tags = mod.modTags;
  if (typeof catalystId !== 'number' || !catalystTags[catalystId - 1] || !Array.isArray(tags) || tags.length === 0) {
    return 1;
  }
  if (isNil(quality)) {
    quality = 20;
  }

  // Create a fast lookup table for all provided tags
  const tagLookup = new Set<string>(tags);
  // these aren't actual mod tags but do sinistral/dextral catalyst
  for (const lineFlag of ['prefix', 'suffix']) {
    if (mod[lineFlag]) {
      tagLookup.add(lineFlag);
    }
  }

  // Find if any of the catalyst's tags match the provided tags
  for (const catalystTag of catalystTags[catalystId - 1]) {
    if (tagLookup.has(catalystTag)) {
      return (100 + quality) / 100;
    }
  }
  return 1;
}

function normaliseModLine(line: string): string {
  return line.replace(/\d+\.?\d*/g, '#')
    .replace(/\(-?#-#\)/g, '#').toLowerCase()
    .replace(/\n/g, ' ');
}

let uniqueModStatOrder: { exact: Map<string, number>; normalised: Map<string, number> } | undefined;

function sortCraftedModLines(modLines: ModLine[]) {
  const sourceOrder = new Map<ModLine, number>();
  modLines.forEach((modLine, index) => sourceOrder.set(modLine, index));
  modLines.sort((a, b) => {
    const aGroup = a.crafted || a.custom ? 3 : a.fractured ? 1 : 2;
    const bGroup = b.crafted || b.custom ? 3 : b.fractured ? 1 : 2;
    if (aGroup !== bGroup) {
      return aGroup - bGroup;
    } else if (aGroup < 3 && a.order !== b.order) {
      return (a.order ?? Infinity) < (b.order ?? Infinity) ? -1 : 1;
    }
    return sourceOrder.get(a)! - sourceOrder.get(b)!;
  });
}

const lineFlags = new Set(['crafted', 'custom', 'disabled', 'enchant', 'fractured', 'implicit', 'desecrated', 'mutated', 'rune', 'unscalable', 'prefix', 'suffix']);
const affixFlags = itemLib.affixFlags;

const implicitLinesOf = (base: any): string[] => (base?.implicit ?? '').match(/[^\n]+/g) ?? [];

function baseHasImplicitLine(item: Item, line: string): boolean {
  for (const base of item.baseCandidates ?? (item.base ? [item.base] : [])) {
    for (const implicitLine of implicitLinesOf(base)) {
      if (implicitLine.startsWith('Grants Skill:') && (implicitLine === line || luaFind(line, '^' + implicitLine.replace(/\(\d+-\d+\)/g, '%d+') + '$'))) {
        return true;
      }
    }
  }
  return false;
}

/** Text with every balanced {...} taken out: gsub("%b{}", ""). */
const withoutBraces = (line: string) => line.replace(/\{(?:[^{}]|\{[^{}]*\})*\}/g, '');

// Copied items list granted skills in their own section, without an "(implicit)" tag
function isGrantedSkillSection(rawLines: string[], l: number): boolean {
  let foundSkill = false;
  while (rawLines[l] !== undefined && rawLines[l] !== '--------') {
    const line = withoutBraces(rawLines[l]);
    if (line !== '') {
      if (!line.startsWith('Grants Skill:')) {
        return false;
      }
      foundSkill = true;
    }
    l = l + 1;
  }
  return foundSkill;
}

// not ported: getTagBasedModifiers (145-294), a developer's check of new game data whose only call is commented out in Lua

function specToNumber(s: string | undefined): number | undefined {
  const n = s?.match(/^([+-]?[\d.]+)/);
  return n ? luaTonumber(n[1]) : undefined;
}

export function parseItemSpec(line: string): [specName?: string, specVal?: string] {
  const spec = line.match(/^([a-zA-Z ()]+:?): (.+)$/);
  let specName = spec?.[1], specVal = spec?.[2];
  if (specName === 'Class:') {
    specName = 'Requires Class';
  } else if (specName === undefined) {
    const requires = line.match(/^(Requires [a-zA-Z]+) (.+)$/);
    specName = requires?.[1]; specVal = requires?.[2];
  }
  return [specName, specVal];
}

export function parseIdSpec(spec: string | undefined, positiveOnly?: boolean): IdSet {
  const found: IdSet = {};
  for (const text of (spec ?? '').match(/\d+/g) ?? []) {
    const id = Number(text);
    if (!positiveOnly || id > 0) {
      found[id] = true;
    }
  }
  return found;
}

// Base implicits can carry tags, e.g. "{variant:1}Grants Skill: Level (1-20) Arctic Armour"
const implicitMatchKey = (line: string) => normaliseModLine(line.replace(/{[^}]*}/g, ''));

const variantSelectionSpecNames = new Set(['Version', 'Variant', 'Base Variant', 'Selected Version', 'Selected Variant Group', 'Selected Variant', 'Selected Base Variant']);

function getAffixLimitChange(line: string): [affixType?: 'prefix' | 'suffix', change?: number] {
  const m = line.match(/([+-]\d+) ([a-zA-Z]+) modifiers? allowed/);
  if (m && (m[2] === 'prefix' || m[2] === 'suffix')) {
    return [m[2], Number(m[1])];
  }
  return [];
}

function addAffixLimitChange(self: Item, line: string) {
  const [affixType, change] = getAffixLimitChange(line);
  const list = affixType === 'prefix' ? self.prefixes : affixType === 'suffix' ? self.suffixes : undefined;
  if (list) {
    list.limit = (list.limit ?? 0) + change!;
  }
}

const valueRangePattern = /(-?\d+\.?\d*)\((-?\d+\.?\d*--?\d+\.?\d*)\)/g;
/** value .. "%(" .. range:gsub("%-", "%%-") .. "%)" as Lua reads it, where a dot in the numbers stands for any character. */
const rolledValue = (value: string, range: string) => new RegExp(value.replace(/\./g, '[^]') + '\\(' + range.replace(/\./g, '[^]') + '\\)', 'g');
const splitRange = (range: string) => range.match(/(-?\d+\.?\d*)-(-?\d+\.?\d*)/)!.slice(1, 3) as [string, string];

export class Item {
  // Every field Path of Building sets on an item, by its name there.
  [key: string]: any;

  constructor(raw?: string, rarity?: string, highQuality?: boolean) {
    if (raw !== undefined && raw !== null) {
      this.ParseRaw(sanitiseText(raw) as string, rarity, highQuality);
    }
  }

  // Iterate over modifiers to see if specific substring is found (for conditional checking)
  FindModifierSubstring(substring: string, itemSlotName: string): boolean {
    const modLines: ModLine[] = [];
    const explicit = substring.split('explicit ').length - 1;
    substring = substring.replaceAll('explicit ', '');

    // merge various modifier lines into one table
    for (const v of this.explicitModLines) modLines.push(v);
    if (explicit < 1) {
      for (const v of this.enchantModLines) modLines.push(v);
      for (const v of this.implicitModLines) modLines.push(v);
    }

    for (const v of modLines) {
      if (!v.disabled && this.CheckModLineVariant(v)) {
        const lower = v.line.toLowerCase();
        if (luaFind(lower, substring) && !luaFind(lower, substring + ' modifier')) {
          let excluded = false;
          for (const specialMod of data.itemTagSpecialExclusionPattern[substring]?.[itemSlotName] ?? []) {
            if (luaFind(lower, specialMod.toLowerCase())) {
              excluded = true;
              break;
            }
          }
          if (!excluded) {
            return true;
          }
        }
        for (const specialMod of data.itemTagSpecial[substring]?.[itemSlotName] ?? []) {
          if (luaFind(lower, specialMod.toLowerCase())) {
            return true;
          }
        }
      }
    }
    return false;
  }

  HasVariantGroups(): boolean {
    return !!this.variantGroups && !isEmpty(this.variantGroups);
  }

  HasIndependentVariants(): boolean {
    return !isNil(this.versionList) && !isNil(this.variantList) && !this.HasVariantGroups();
  }

  UsesVersionedOrGroupedVariants(): boolean {
    return !isNil(this.versionList) || this.HasVariantGroups();
  }

  IsVariantGroupOptionEligible(groupId: number, variantId: number): boolean {
    const versions = this.variantGroups?.[groupId]?.[variantId];
    return !!versions && !!(versions[0] || (!isNil(this.selectedVersion) && versions[this.selectedVersion]));
  }

  GetVariantGroupOptions(groupId: number, excludeSelected?: boolean): number[] {
    const options: number[] = [];
    if (!this.variantGroups || !this.variantGroups[groupId]) {
      return options;
    }
    const used: IdSet = {};
    if (excludeSelected) {
      for (const otherGroupId of ids(this.variantGroups)) {
        if (otherGroupId !== groupId) {
          const variantId = this.variantGroupSelections[otherGroupId];
          if (!isNil(variantId) && this.IsVariantGroupOptionEligible(otherGroupId, variantId)) {
            used[variantId] = true;
          }
        }
      }
    }
    for (let variantId = 1; variantId <= this.variantList.length; variantId++) {
      if (this.IsVariantGroupOptionEligible(groupId, variantId) && !used[variantId]) {
        options.push(variantId);
      }
    }
    return options;
  }

  NormaliseVariantSelections() {
    if (this.versionList && this.versionList.length > 0) {
      this.selectedVersion = Math.max(1, Math.min(this.versionList.length, this.selectedVersion ?? this.versionList.length));
    } else {
      this.selectedVersion = undefined;
    }
    if (this.HasIndependentVariants()) {
      this.variant = Math.max(1, Math.min(this.variantList.length, this.variant ?? this.variantList.length));
    }
    this.variantGroupSelections = this.variantGroupSelections ?? {};
    for (const groupId of ids(this.variantGroupSelections)) {
      if (!this.variantGroups[groupId]) {
        delete this.variantGroupSelections[groupId];
      }
    }

    const used: IdSet = {};
    const needsSelection: number[] = [];
    for (const groupId of ids(this.variantGroups)) {
      if (this.GetVariantGroupOptions(groupId, false).length > 0) {
        const selected = this.variantGroupSelections[groupId];
        if (!isNil(selected) && this.IsVariantGroupOptionEligible(groupId, selected) && !used[selected]) {
          used[selected] = true;
        } else {
          needsSelection.push(groupId);
        }
      }
    }
    for (const groupId of needsSelection) {
      let selected: number | undefined;
      for (const variantId of this.GetVariantGroupOptions(groupId, false)) {
        if (!used[variantId]) {
          selected = variantId;
          break;
        }
      }
      if (selected !== undefined) {
        this.variantGroupSelections[groupId] = selected;
        used[selected] = true;
      } else {
        delete this.variantGroupSelections[groupId];
      }
    }
  }

  // Sets the catalyst from a "Quality (<type> Modifiers): +X%" property
  ParseCatalystQuality(name: string, value: string) {
    this.catalystQuality = specToNumber(value.match(/(\d+)%/)?.[1]);
    for (let i = 1; i <= catalystDescriptorList.length; i++) {
      if (name.match(/Quality \(([a-zA-Z\s]+) Modifiers\)/)?.[1] === catalystDescriptorList[i - 1]) {
        this.catalyst = i;
      }
    }
  }

  GetUniqueDBItem(): any {
    if ((this.rarity === 'UNIQUE' || this.rarity === 'RELIC') && main.uniqueDB) {
      let dbItem = main.uniqueDB.list[this.name];
      if (!dbItem && this.title && this.baseName) {
        const prefix = itemLib.getRuneforgedPrefix(this.baseName);
        const originalBaseName = prefix ? this.baseName.slice(prefix.length + 1) : undefined;
        const title = data.renamedUniques[this.title] ?? this.title;
        dbItem = main.uniqueDB.list[title + ', ' + (originalBaseName ?? this.baseName)];
      }
      return dbItem;
    }
    return undefined;
  }

  // Parse raw item data and extract item name, base type, quality, and modifiers
  ParseRaw(raw: string, rarity?: string, highQuality?: boolean, forcedBaseId?: string): void {
    this.raw = raw;
    this.name = '?';
    this.namePrefix = '';
    this.nameSuffix = '';
    this.base = undefined;
    this.rarity = rarity ?? 'UNIQUE';
    this.charmLimit = undefined;
    this.spiritValue = undefined;
    this.runicItem = undefined;
    this.quality = undefined;
    this.canBeAnointed = undefined;
    this.fractured = undefined;
    this.canHaveCatalyst = undefined;
    this.rawLines = [];
    // Find non-blank lines and trim whitespace
    for (const m of raw.matchAll(/\s*([^\n]*\S)/g)) {
      this.rawLines.push(escapeGGGString(m[1]));
    }
    let mode = rarity ? 'GAME' : 'WIKI';
    let l = 0;
    let itemClass: string | undefined;
    if (this.rawLines[l] !== undefined) {
      if (this.rawLines[l].startsWith('Item Class:')) {
        itemClass = this.rawLines[l]; // Lua's gsub here puts back what it takes out, so the whole line stays
        l = l + 1; // Item class is already determined by the base type
      }
      const lineRarity = this.rawLines[l]?.match(/^Rarity: ([a-zA-Z]+)/)?.[1];
      if (lineRarity) {
        mode = 'GAME';
        if ((colorCodes as any)[lineRarity.toUpperCase()]) {
          this.rarity = lineRarity.toUpperCase();
        }
        if (this.rarity === 'UNIQUE') {
          // Hack for relics
          for (const line of this.rawLines) {
            if (line.includes('Foil Unique')) {
              this.rarity = 'RELIC';
              break;
            }
          }
        }
        l = l + 1;
      }
    }
    if (this.rawLines[l] !== undefined) {
      if (this.rawLines[l] === '--------') {
        l = l + 1;
      }
      // Determine if "Unidentified" item
      let unidentified = false;
      if (this.rarity === 'UNIQUE') {
        const unidentifiedBase = data.getItemBase(this.rawLines[l]);
        const identifiedBase = data.getItemBase(this.rawLines[l + 1]);
        if (unidentifiedBase && !identifiedBase) {
          unidentified = true;
          this.name = 'Unidentified item';
          this.baseName = unidentifiedBase.name;
          this.base = unidentifiedBase;
        } else {
          this.name = this.rawLines[l];
        }
      } else {
        this.name = this.rawLines[l];
      }
      for (const line of this.rawLines) {
        if (line === 'Unidentified') {
          unidentified = true;
          break;
        }
      }

      // Found the name for a rare or unique, but let's parse it if it's a magic or normal or Unidentified item to get the base
      if (!(this.rarity === 'NORMAL' || this.rarity === 'MAGIC' || unidentified)) {
        l = l + 1;
      }
    }
    this.checkSection = false;
    this.sockets = [];
    this.runes = [];
    this.itemSocketCount = 0;
    this.inferredSocketCount = undefined;
    this.jewelSocketCount = 0;
    this.classRequirementModLines = [];
    this.buffModLines = [];
    this.enchantModLines = [];
    this.runeModLines = [];
    this.socketedAugmentTypeOverride = undefined;
    this.socketedSoulCoreTypes = {};
    this.implicitModLines = [];
    this.explicitModLines = [];
    // old items or trade-sourced items have increases to modifiers baked in to the item text, which
    // means that we can't add e.g. quality or mod magnitude effect to them during parsing. we will
    // assume an item to be an advanced copy format if either has mod roll information, a modifier
    // line with a range, or advanced copy lines
    this.advancedCopy = false;
    this.modMagnitudeMods = [];
    let implicitLines = 0;
    let skippedRuneLines = 0;
    this.variantList = undefined;
    this.baseList = undefined;
    this.baseTypeIds = undefined;
    this.versionList = undefined;
    // group ID -> variant ID -> eligible version IDs; version 0 means every version.
    this.variantGroups = {};
    this.variantGroupSelections = this.variantGroupSelections ?? {};
    // Resolve selection metadata first because tagged base lines can precede it.
    // The main parser reuses these parsed tag tables when it builds each ModLine.
    const selectionTagsByLine: Record<number, any> = {};
    this.rawLines.forEach((rawLine: string, lineIndex: number) => {
      const [specName, specVal] = parseItemSpec(rawLine) as [string, string];
      if (specName === 'Version') {
        this.versionList = this.versionList ?? [];
        this.versionList.push(specVal);
      } else if (specName === 'Base Variant') {
        this.baseList = this.baseList ?? [];
        this.selectedBase = this.selectedBase ?? 1;
        this.baseList.push(specVal);
      } else if (specName === 'Variant') {
        this.variantList = this.variantList ?? [];
        // This has to be kept for backwards compatibility
        const name = specVal.match(/{([a-zA-Z0-9_]+)}(.+)/)?.[2];
        this.variantList.push(name ?? specVal);
      } else if (specName === 'Selected Version') {
        this.selectedVersion = specToNumber(specVal);
      } else if (specName === 'Selected Variant Group') {
        const m = specVal.match(/^(\d+)\s*=\s*(\d+)$/);
        if (m) {
          this.variantGroupSelections[Number(m[1])] = Number(m[2]);
        }
      } else if (specName === 'Selected Variant') {
        this.variant = specToNumber(specVal);
      } else if (specName === 'Selected Base Variant') {
        this.selectedBase = specToNumber(specVal);
      }

      const variantSpec = rawLine.match(/{variant:([^}]*)}/)?.[1];
      const versionSpec = rawLine.match(/{version:([^}]*)}/)?.[1];
      const groupSpec = rawLine.match(/{group:([^}]*)}/)?.[1];
      const baseSpec = rawLine.match(/{base:([^}]*)}/)?.[1];
      if (variantSpec !== undefined || versionSpec !== undefined || groupSpec !== undefined || baseSpec !== undefined) {
        selectionTagsByLine[lineIndex] = {
          line: rawLine,
          variantList: variantSpec !== undefined ? parseIdSpec(variantSpec) : undefined,
          versionList: versionSpec !== undefined ? parseIdSpec(versionSpec) : undefined,
          variantGroupList: groupSpec !== undefined ? parseIdSpec(groupSpec, true) : undefined,
          baseList: baseSpec !== undefined ? parseIdSpec(baseSpec) : undefined,
        };
      }
    });
    for (const lineIndex of ids(selectionTagsByLine)) {
      const selectionTags = selectionTagsByLine[lineIndex];
      if (selectionTags.variantGroupList && (!selectionTags.variantList || isEmpty(selectionTags.variantList))) {
        console.log(`Grouped item line has no variant: ${selectionTags.line}`);
      } else if (selectionTags.variantGroupList) {
        for (const groupId of ids(selectionTags.variantGroupList)) {
          const group = this.variantGroups[groupId] ?? {};
          this.variantGroups[groupId] = group;
          for (const variantId of ids(selectionTags.variantList)) {
            if (this.variantList && this.variantList[variantId - 1] !== undefined) {
              const versions = group[variantId] ?? {};
              group[variantId] = versions;
              if (selectionTags.versionList) {
                for (const versionId of ids(selectionTags.versionList)) {
                  if (this.versionList && this.versionList[versionId - 1] !== undefined) {
                    versions[versionId] = true;
                  }
                }
              } else {
                versions[0] = true;
              }
            } else {
              console.log(`Grouped item line references unknown variant ${variantId}: ${selectionTags.line}`);
            }
          }
        }
      }
    }
    if (this.UsesVersionedOrGroupedVariants()) {
      this.NormaliseVariantSelections();
    }
    this.prefixes = [];
    this.suffixes = [];
    this.requirements = {};
    this.requirements.runeLevel = 0;
    this.requirements.str = 0;
    this.requirements.dex = 0;
    this.requirements.int = 0;
    this.baseLines = {};
    this.baseCandidates = undefined;
    let importedLevelReq: number | undefined;
    let savedBaseId = forcedBaseId;
    const reportedAttributeReq: Record<string, number> = {};
    const reportedWeaponStats: Record<string, number | undefined> = {};
    let flaskBuffLines: Set<string> | undefined;
    let charmBuffLines: Set<string> | undefined;
    let deferJewelRadiusIndexAssignment = false;
    let hasSerializedCraftedAffixes = false;
    // Advanced copy affix whose later mod lines add their ranges to it
    let currentAffix: any, currentAffixRanges: number[] = [];
    let gameModeStage = 'FINDIMPLICIT';
    let foundExplicit = false, foundImplicit = false;
    let inGrantedSkillSection = false;
    let linePrefix = '';
    let linePostfix = '';
    while (this.rawLines[l] !== undefined) {
      let line: string = this.rawLines[l];
      body: { // Lua's "goto continue" is "break body"
        if (flaskBuffLines && flaskBuffLines.has(line)) {
          flaskBuffLines.delete(line);
        } else if (charmBuffLines && charmBuffLines.has(line)) {
          charmBuffLines.delete(line);
        } else if (line === '--------') {
          linePrefix = '';
          linePostfix = '';
          currentAffix = undefined;
          this.checkSection = true;
          inGrantedSkillSection = false;
        } else if (line === 'Sanctified') {
          this.sanctified = true;
          this.corruptible = false;
        } else if (line === 'Mirrored') {
          this.mirrored = true;
        } else if (line === 'Corrupted') {
          this.corrupted = true;
        } else if (line === 'Twice Corrupted') {
          this.corrupted = true;
          this.doubleCorrupted = true;
        } else if (line === 'Desecrated Prefix' || line === 'Desecrated Suffix') {
          this.desecrated = true;
        } else if (line === 'Requirements:') {
          // nothing to do
        } else if (/^\([a-zA-Z]+/.test(line)) {
          // Reminder text, nothing to parse
          while (this.rawLines[l] !== undefined && !this.rawLines[l].endsWith(')')) {
            l = l + 1;
          }
        } else if (this.base && this.base.flask && (
          /^Recovers .+ over .+ Seconds?$/.test(line)
          || /^Consumes \d+.*? of \d+.*? Charges on use$/.test(line)
          || /^Currently has \d+ Charges$/.test(line)
        )) {
          // In-game flask state and base properties aren't modifier lines.
        } else if (line.startsWith('{ ')) {
          // We're parsing advanced copy/paste format
          this.advancedCopy = true;
          linePrefix = '';
          linePostfix = '';
          this.crafted = true;
          currentAffix = undefined;
          const header = line.match(/^{ (.*?) - (.*?)  - (\d*).*}$/) ?? line.match(/^{ (.*?) - (.*?) }$/) ?? line.match(/^{ (.*?) }$/);
          const fullModName = header![1], modTags = header![2] as string | undefined;
          const modName = fullModName.match(/^.*Modifier "(.*)"/)?.[1];
          if (modName !== undefined && modName !== '' && this.affixes) {
            this.pendingAffixList = [];
            const backupAffixList: any[] = [];
            for (const [modId, modData] of Object.entries<any>(this.affixes)) {
              // these can produce false positives, and only ever exist on the monk glove base
              if (modId.startsWith('HandWraps') && !this.name.includes('Fists of Stone')) {
                continue;
              }
              if (modData.affix === modName) {
                // Conqueror mods can't natively spawn on items, so we'll use those if we don't find a match otherwise
                const list = this.GetModSpawnWeight(modData) > 0 ? this.pendingAffixList : backupAffixList;
                if (modData.type === 'Prefix') {
                  list.push({ modId, table: this.prefixes });
                } else if (modData.type === 'Suffix') {
                  list.push({ modId, table: this.suffixes });
                }
              }
            }
            if (this.pendingAffixList.length === 0 && backupAffixList.length > 0) {
              this.pendingAffixList = backupAffixList;
            }
            if (this.pendingAffixList.length === 0) {
              // Could be a veiled, temple, or other custom mod, so just keep it around
              linePrefix = '{custom}';
            }
          } else if (fullModName.includes('Enhancement')) {
            linePostfix = ' (enchant)';
          }
          const possibleLineFlags = fullModName.replaceAll('Vaal Unique', 'Mutated').match(/(.*)Modifier.*/)?.[1];
          for (const flag of possibleLineFlags?.match(/[a-zA-Z]+/g) ?? []) {
            const flagLower = flag.toLowerCase();
            if (lineFlags.has(flagLower)) {
              linePrefix = linePrefix + '{' + flagLower + '}';
            }
          }
          if (modTags) {
            linePrefix = linePrefix + '{tags:' + modTags.toLowerCase().replace(/([a-zA-Z]) ([a-zA-Z])/g, '$1_$2') + '}';
          }
        } else {
          line = linePrefix + line + linePostfix;
          const lineIsBaseImplicit = mode === 'GAME' && !this.crafted && baseHasImplicitLine(this, line);
          if (this.checkSection) {
            if (mode === 'GAME' && gameModeStage !== 'EXPLICIT' && gameModeStage !== 'DONE' && isGrantedSkillSection(this.rawLines, l)) {
              // Granted skills are implicits, so the explicits are still to come
              gameModeStage = 'IMPLICIT';
              foundImplicit = true;
              inGrantedSkillSection = true;
            } else if (gameModeStage === 'IMPLICIT') {
              if (foundImplicit && !lineIsBaseImplicit) {
                // There were definitely implicits, so any following non-base-implicit modifiers must be explicits
                gameModeStage = 'EXPLICIT';
                foundExplicit = true;
              } else {
                gameModeStage = 'FINDEXPLICIT';
              }
            } else if (gameModeStage === 'EXPLICIT') {
              gameModeStage = 'DONE';
            } else if (gameModeStage === 'FINDIMPLICIT' && !isNil(this.itemLevel) && !line.includes(' (implicit)')
              && !line.includes(' (enchant)') && !line.includes('Talisman Tier')) {
              gameModeStage = 'EXPLICIT';
              foundExplicit = true;
            }
            this.checkSection = false;
          }
          const levelReq = line.match(/^Requires:? Level (\d+)/)?.[1];
          if (levelReq !== undefined) {
            this.requirements.level = Number(levelReq);
            // e.g. 115 (unmet) Dex
            for (const [, value, attribute] of line.matchAll(/(\d+) ?\(?[a-zA-Z]*\)? ([a-zA-Z][a-zA-Z][a-zA-Z])/g)) {
              reportedAttributeReq[attribute.toLowerCase()] = Number(value);
            }
            break body;
          }
          let [specName, specVal] = parseItemSpec(line) as [string, string];
          if (specName !== undefined) {
            if (specName === 'Unique ID') {
              this.uniqueID = specVal;
              break body;
            } else if (specName === 'Base Type Id') {
              // Base variants save one Id per option as "<option>=<id>"
              const m = specVal.match(/^(\d+)=(.+)$/);
              if (m) {
                this.baseTypeIds = this.baseTypeIds ?? {};
                this.baseTypeIds[Number(m[1])] = m[2];
              } else {
                savedBaseId = savedBaseId ?? specVal;
              }
              break body;
            } else if (specName === 'Item Level') {
              this.itemLevel = specToNumber(specVal);
            } else if (specName === 'Requires Class') {
              this.classRestriction = specVal;
            } else if (specName === 'Charm Slots') {
              this.charmLimit = specToNumber(specVal);
            } else if (specName === 'Spirit') {
              this.spiritValue = specToNumber(specVal);
            } else if (/Quality \([a-zA-Z]+ Modifiers\)/.test(specName)) {
              this.ParseCatalystQuality(specName, specVal);
            } else if (specName === 'Quality') {
              this.quality = specToNumber(specVal);
            } else if (specName === 'Sockets') {
              let group = 0;
              for (const c of specVal) {
                if (c === 'S') {
                  this.sockets.push({ group });
                  group = group + 1;
                } else if (c === 'J') { // e.g. specVal = "Sockets: J J J J J J"
                  this.jewelSocketCount = this.jewelSocketCount + 1;
                }
              }
              this.itemSocketCount = this.sockets.length;
            } else if (specName === 'Rune') {
              this.runes.push(specVal);
            } else if (specName === 'Radius' && this.type === 'Jewel') {
              this.jewelRadiusLabel = specVal.match(/^[a-zA-Z ]+/)?.[0];
              if (specVal.match(/^[a-zA-Z]+/)?.[0] === 'Variable') {
                // Jewel radius is variable and must be read from it's mods instead after they are parsed
                deferJewelRadiusIndexAssignment = true;
              } else {
                for (const [index, radius] of (data.jewelRadius as any[]).entries()) {
                  if (this.jewelRadiusLabel === radius.label) {
                    this.jewelRadiusIndex = index + 1;
                    break;
                  }
                }
              }
            } else if (specName === 'Limited to' && this.type === 'Jewel') {
              this.limit = specToNumber(specVal);
            } else if (variantSelectionSpecNames.has(specName)) {
              // Parsed before item lines so tagged bases and modifiers see the final selection.
            } else if (specName === 'Talisman Tier') {
              this.talismanTier = specToNumber(specVal);
            } else if (specName === 'Armour' || specName === 'Evasion Rating' || specName === 'Evasion' || specName === 'Energy Shield' || specName === 'Ward' || specName === 'Runic Ward') {
              if (specName === 'Evasion Rating') {
                specName = 'Evasion';
              } else if (specName === 'Energy Shield') {
                specName = 'EnergyShield';
              } else if (specName === 'Runic Ward') {
                specName = 'Ward';
              }
              this.armourData = this.armourData ?? {};
              this.armourData[specName] = specToNumber(specVal);
            } else if (specName === 'Level') {
              // Requirements from imported items can't always be trusted
              importedLevelReq = specToNumber(specVal);
            } else if (specName === 'Requires Level') {
              this.requirements.level = specToNumber(specVal);
            } else if (specName === 'LevelReq') {
              this.requirements.level = specToNumber(specVal);
            } else if (specName === 'Has Alt Variant') {
              this.hasAltVariant = true;
            } else if (specName === 'Has Alt Variant Two') {
              this.hasAltVariant2 = true;
            } else if (specName === 'Has Alt Variant Three') {
              this.hasAltVariant3 = true;
            } else if (specName === 'Has Alt Variant Four') {
              this.hasAltVariant4 = true;
            } else if (specName === 'Has Alt Variant Five') {
              this.hasAltVariant5 = true;
            } else if (specName === 'Selected Alt Variant') {
              this.variantAlt = specToNumber(specVal);
            } else if (specName === 'Selected Alt Variant Two') {
              this.variantAlt2 = specToNumber(specVal);
            } else if (specName === 'Selected Alt Variant Three') {
              this.variantAlt3 = specToNumber(specVal);
            } else if (specName === 'Selected Alt Variant Four') {
              this.variantAlt4 = specToNumber(specVal);
            } else if (specName === 'Selected Alt Variant Five') {
              this.variantAlt5 = specToNumber(specVal);
            } else if (specName === 'Allow Duplicate Variants') {
              this.allowDuplicateVariants = specVal === 'true';
            } else if (specName === 'Has Variants' || specName === 'Selected Variants') {
              // Need to skip this line for backwards compatibility
              // with builds that used an old Watcher's Eye implementation
              l = l + 1;
            } else if (specName === 'League') {
              this.league = specVal;
            } else if (specName === 'Crafted') {
              this.crafted = true;
            } else if (specName === 'Implicit') {
              this.implicit = true;
            } else if (specName === 'Prefix' || specName === 'Suffix') {
              hasSerializedCraftedAffixes = true;
              const affixes = specName === 'Prefix' ? this.prefixes : this.suffixes;
              const flags: Record<string, any> = {};
              let m = specVal.match(/^{([a-zA-Z]+)}(.*)/);
              while (m && affixFlags.includes(m[1])) {
                flags[m[1]] = true;
                specVal = m[2];
                m = specVal.match(/^{([a-zA-Z]+)}(.*)/);
              }
              const rolled = specVal.match(/{range:([^}]+)}(.+)/);
              const affix = rolled?.[2];
              let range: any = rolled?.[1];
              if (range !== undefined && range.includes(',')) {
                const ranges: (number | undefined)[] = [];
                for (const value of range.match(/[^,]+/g) ?? []) {
                  ranges.push(luaTonumber(value));
                }
                range = ranges;
              } else {
                range = luaTonumber(range);
              }
              if (range === undefined && (affix ?? specVal) !== 'None') {
                range = main.defaultItemAffixQuality;
              }
              flags.modId = affix ?? specVal;
              flags.range = range;
              affixes.push(flags);
            } else if (specName === 'Implicits') {
              implicitLines = specToNumber(specVal) ?? 0;
              gameModeStage = 'EXPLICIT';
            } else if (specName === 'Unreleased') {
              this.unreleased = specVal === 'true';
            } else if (specName === 'Upgrade') {
              this.upgradePaths = this.upgradePaths ?? [];
              this.upgradePaths.push(specVal);
            } else if (specName === 'Source') {
              this.source = specVal;
            } else if (specName === 'Cluster Jewel Skill') {
              if (this.clusterJewel && this.clusterJewel.skills[specVal]) {
                this.clusterJewelSkill = specVal;
              }
            } else if (specName === 'Cluster Jewel Node Count') {
              if (this.clusterJewel) {
                const num = specToNumber(specVal) ?? this.clusterJewel.maxNodes;
                this.clusterJewelNodeCount = Math.min(Math.max(num, this.clusterJewel.minNodes), this.clusterJewel.maxNodes);
              }
            } else if (specName === 'Catalyst') {
              for (let i = 1; i <= catalystList.length; i++) {
                if (specVal === catalystList[i - 1]) {
                  this.catalyst = i;
                }
              }
            } else if (specName === 'CatalystQuality') {
              this.catalystQuality = specToNumber(specVal);
            } else if (specName === 'Note') {
              this.note = specVal;
            } else if (['Critical Hit Range', 'Attacks per Second', 'Weapon Range', 'Critical Hit Chance', 'Physical Damage', 'Elemental Damage',
              'Chaos Damage', 'Fire Damage', 'Cold Damage', 'Lightning Damage', 'Reload Time', 'Chance to Block', 'Block chance', 'Requires'].includes(specName)) {
              this.hidden_specs = true;
              if (specName === 'Attacks per Second') {
                reportedWeaponStats.AttackRate = specToNumber(specVal);
              } else if (specName === 'Critical Hit Chance') {
                reportedWeaponStats.CritChance = specToNumber(specVal);
              } else if (specName === 'Physical Damage') {
                const m = specVal.match(/^(\d+)-(\d+)/);
                reportedWeaponStats.PhysicalMin = luaTonumber(m?.[1]); reportedWeaponStats.PhysicalMax = luaTonumber(m?.[2]);
              }
            // Anything else is an explicit with a colon in it (Fortress Covenant, Pure Talent, etc) unless it's part of the custom name
            } else if (!lineIsBaseImplicit && !inGrantedSkillSection && !(luaFind(this.name, specName) && luaFind(this.name, specVal))) {
              foundExplicit = true;
              gameModeStage = 'EXPLICIT';
            }
          }
          if (line === 'Prefixes:') {
            foundExplicit = true;
            gameModeStage = 'EXPLICIT';
          }
          if (specName === undefined || foundExplicit || foundImplicit || lineIsBaseImplicit) {
            const modLine: ModLine = { modTags: [] };
            const selectionTags = selectionTagsByLine[l];

            line = line.replace(/{([a-zA-Z]*):?([^}]*)}/g, (_m, k: string, val: string) => {
              if (k === 'variant') {
                modLine.variantList = selectionTags?.variantList ?? parseIdSpec(val);
              } else if (k === 'version') {
                modLine.versionList = selectionTags?.versionList ?? parseIdSpec(val);
              } else if (k === 'base') {
                modLine.baseVariantList = selectionTags?.baseList ?? parseIdSpec(val);
              } else if (k === 'group') {
                modLine.variantGroupList = selectionTags?.variantGroupList ?? parseIdSpec(val, true);
              } else if (k === 'tags') {
                for (const tag of val.match(/[a-zA-Z_]+/g) ?? []) {
                  modLine.modTags.push(tag);
                }
              } else if (k === 'range') {
                this.advancedCopy = true;
                modLine.range = luaTonumber(val);
              } else if (k === 'corruptedRange') {
                modLine.corruptedRange = luaTonumber(val);
              } else if (lineFlags.has(k)) {
                modLine[k] = true;
              }

              return '';
            });
            line = line.replace(/ \(([a-z]+)\)/g, (_m, k: string) => {
              if (lineFlags.has(k)) {
                modLine[k] = true;
              }
              return '';
            });

            if (modLine.rune) {
              modLine.enchant = true;
            }
            if (modLine.enchant) {
              modLine.implicit = true;
            }
            if (lineIsBaseImplicit || inGrantedSkillSection) {
              modLine.implicit = true;
            }
            if (modLine.desecrated) {
              this.desecrated = true;
            }
            if (modLine.mutated) {
              this.mutated = true;
            }
            if (modLine.fractured) {
              this.fractured = true;
            }
            let baseName: string | undefined;
            if (!this.base && (this.rarity === 'NORMAL' || this.rarity === 'MAGIC')) {
              // Exact match (affix-less magic and normal items)
              if (this.name.includes('Energy Blade') && itemClass) { // Special handling for energy blade base.
                this.name = itemClass.includes('One Hand') ? 'Energy Blade One Handed' : 'Energy Blade Two Handed';
              }
              if (data.itemBasesByName[this.name]) {
                baseName = this.name;
              } else {
                let bestMatch: string | undefined, bestStart = 0;
                // Partial match (magic items with affixes)
                for (const itemBaseName of Object.keys(data.itemBasesByName)) {
                  const s = this.name.indexOf(itemBaseName);
                  if (s >= 0 && itemBaseName.length > (bestMatch?.length ?? 0)) {
                    bestMatch = itemBaseName;
                    bestStart = s;
                  }
                }
                if (bestMatch !== undefined) {
                  this.namePrefix = this.name.slice(0, bestStart);
                  this.nameSuffix = this.name.slice(bestStart + bestMatch.length);
                  baseName = bestMatch;
                }
              }
              this.name = this.name.replace(/ \(.+\)/g, '');
            }
            if (baseName === undefined) {
              baseName = line.replace(/^Superior /, '');
            }
            if (!data.itemBasesByName[baseName]) {
              // Older builds saved some same-named bases with a suffix, e.g. "Shrine Sceptre (Purity of Fire)"
              baseName = baseName.replace(/ \(.+\)$/, '');
            }
            const baseCandidates: any[] | undefined = data.itemBasesByName[baseName];
            if (baseCandidates) {
              // Old base names resolve to the renamed base
              baseName = baseCandidates[0].name as string;
              // Items with variants can have multiple bases
              this.baseLines[baseName] = {
                line: baseName,
                variantList: modLine.variantList,
                baseVariantList: modLine.baseVariantList,
                versionList: modLine.versionList,
                variantGroupList: modLine.variantGroupList,
              };
              // Set the actual base if variant matches or doesn't have variants
              const usesVersionedOrGroupedVariants = this.UsesVersionedOrGroupedVariants();
              const baseMatches = usesVersionedOrGroupedVariants ? this.CheckModLineVariant(modLine)
                : (isNil(this.variant) || !modLine.variantList || modLine.variantList[this.variant])
                  && (isNil(this.selectedBase) || !modLine.baseVariantList || modLine.baseVariantList[this.selectedBase]);
              if (baseMatches) {
                this.baseName = baseName;
                if (!(this.rarity === 'NORMAL' || this.rarity === 'MAGIC')) {
                  this.title = this.name;
                }
                // Same-named bases are resolved after all lines are parsed
                this.baseCandidates = baseCandidates.length > 1 ? baseCandidates : undefined;
                this.SetBase(baseCandidates[0]);
                if (this.base.flask && this.base.flask.buff && !flaskBuffLines) {
                  flaskBuffLines = new Set();
                  for (const line of this.base.flask.buff) {
                    flaskBuffLines.add(line);
                    const [modList, extra] = parseMod(line) as any;
                    this.buffModLines.push({ line, extra, modList: modList ?? [] });
                  }
                }
                if (this.base.charm && this.base.charm.buff && !charmBuffLines) {
                  charmBuffLines = new Set();
                  for (const line of this.base.charm.buff) {
                    charmBuffLines.add(line);
                    const [modList, extra] = parseMod(line) as any;
                    this.buffModLines.push({ line, extra, modList: modList ?? [] });
                  }
                }
              }
              // Base lines don't need mod parsing, skip it
              break body;
            }
            if (modLine.implicit) {
              foundImplicit = true;
              gameModeStage = 'IMPLICIT';
            }
            // Bonded is display text, not modifier syntax; known rune lines are rebuilt below.
            if (modLine.rune && !modLine.disabled && /^Bonded:\s+/.test(line)) {
              skippedRuneLines = skippedRuneLines + 1;
              break body;
            }
            let catalystScalar = 1;
            if (/ [-—] Unscalable Value$/.test(line)) {
              line = line.replace(/ - Unscalable Value$/, '').replace(/ — Unscalable Value$/, '');
              modLine.unscalable = true;
            } else {
              catalystScalar = getCatalystScalar(this.catalyst, modLine, this.catalystQuality);
            }
            // Advanced copy uses current(base) for fixed-value modifiers,
            // in addition to the current(min-max) form handled below.
            line = line.replace(/(-?\d+\.?\d*)\((-?\d+\.?\d*)\)/g, '$1').replace(/\(\.\.\.\)/g, '');
            // x(y-z)
            if (/\d\(-?\d+\.?\d*--?\d+\.?\d*\)/.test(line)) {
              this.advancedCopy = true;
            }
            if (this.pendingAffixList && this.pendingAffixList.length > 0) {
              if (this.pendingAffixList.length > 1) {
                // Probably a conqueror or Essence mod since the mod name is the same for all of them
                // Try to match the line against one of the mods there
                const rangeLine = line.replace(/-?\d+\.?\d*\(/g, '(');
                const valueStrippedLine = rangeLine.replace(/-?\d+\.?\d*/g, '#');
                let exactAffix: any;
                let fallbackAffix: any;
                for (const pendingAffix of this.pendingAffixList) {
                  const modData = this.affixes[pendingAffix.modId];
                  for (const modDataLine of arrayPart(modData)) {
                    if (line === modDataLine || rangeLine === modDataLine) {
                      exactAffix = pendingAffix;
                      break;
                    }
                    if (!fallbackAffix && valueStrippedLine === modDataLine.replace(/-?\d+\.?\d*/g, '#')) {
                      fallbackAffix = pendingAffix;
                    }
                  }
                  if (exactAffix) {
                    break;
                  }
                }
                this.pendingAffixList = [exactAffix ?? fallbackAffix ?? this.pendingAffixList[0]];
              }
              // Use rolling Delta/Range in case one range is 1-3 and another is 1-100 so we get the finest precision possible
              let bestPrecisionDelta = -1;
              let bestPrecisionRange = -1;
              const rollRanges: number[] = [];
              const affixMod = this.affixes[this.pendingAffixList[0].modId];
              modLine.order = affixMod ? affixMod.statOrder[0] : undefined;
              for (const [, value, range] of [...line.matchAll(valueRangePattern)]) {
                const [min, max] = splitRange(range);
                const delta = Number(max) - Number(min);
                rollRanges.push(itemLib.getRollRange(value, min, max));
                line = line.replace(rolledValue(value, range), value);
                if (delta > bestPrecisionDelta) {
                  bestPrecisionRange = round((Number(value) - Number(min)) / delta, 3);
                  bestPrecisionDelta = delta;
                }
              }
              currentAffix = {
                modId: this.pendingAffixList[0].modId,
                // Legacy modifiers can roll outside the current data range. Keep the
                // extrapolated range so crafting a different affix doesn't normalise it.
                range: rollRanges.length > 1 ? rollRanges : bestPrecisionDelta > 0 ? bestPrecisionRange : 0.5,
                fractured: modLine.fractured,
              };
              currentAffixRanges = rollRanges;
              this.pendingAffixList[0].table.push(currentAffix);
              this.pendingAffixList = [];
            } else {
              // Use rolling Delta/Range in case one range is 1-3 and another is 1-100 so we get the finest precision possible
              let bestPrecisionDelta = -1;
              let bestPrecisionRange = -1;
              let firstRollRange: number | undefined;
              let hasIndependentRolls = false;

              // Advanced copy only provides the endpoints for enum ranges; keep the selected value.
              line = line.replace(/(\s*)(\((?:[^()]|\([^()]*\))*\))/g, (_m, space: string, range: string) => {
                if (range.includes('-') && !/\d/.test(range)) {
                  return '';
                }
                return space + range;
              });
              const advancedCopyLine = line;

              for (const [, value, range] of [...line.matchAll(valueRangePattern)]) {
                const [min, max] = splitRange(range);
                const delta = Number(max) - Number(min);
                const rollRange = itemLib.getRollRange(value, min, max);
                if (currentAffix) {
                  // Later lines of a mod with several lines, which roll separately from the first line
                  currentAffixRanges.push(rollRange);
                  currentAffix.range = currentAffixRanges.length > 1 ? currentAffixRanges : rollRange;
                }
                if (firstRollRange !== undefined && firstRollRange !== rollRange) {
                  hasIndependentRolls = true;
                }
                firstRollRange = firstRollRange ?? rollRange;
                if (delta > bestPrecisionDelta) {
                  bestPrecisionRange = rollRange;
                  bestPrecisionDelta = delta;
                }
                if (bestPrecisionRange > 1 || bestPrecisionRange < 0) {
                  line = line.replace(rolledValue(value, range), value);
                } else {
                  line = line.replace(rolledValue(value, range), (Number(value) < 0 ? '+' : '') + '(' + min + '-' + max + ')');
                }
              }
              if (hasIndependentRolls) {
                line = advancedCopyLine.replace(/(-?\d+\.?\d*)\(-?\d+\.?\d*--?\d+\.?\d*\)/g, '$1');
              } else if (bestPrecisionRange <= 1 && bestPrecisionRange >= 0) {
                modLine.range = bestPrecisionRange;
              }
            }
            let rangedLine = itemLib.applyRange(line, 1, catalystScalar, modLine.corruptedRange);
            let [modList, extra] = parseMod(rangedLine) as any;
            if ((!modList || !isNil(extra)) && this.rawLines[l + 1] !== undefined) {
              // Try to combine it with the next line
              const nextLine = withoutBraces(this.rawLines[l + 1]).replace(/ ?\([a-z]+\)/g, '');
              const combLine = line + ' ' + nextLine;
              rangedLine = itemLib.applyRange(combLine, 1, catalystScalar, modLine.corruptedRange);
              [modList, extra] = (parseMod as any)(rangedLine, true);
              if (modList && isNil(extra)) {
                line = line + '\n' + nextLine;
                l = l + 1;
              } else {
                [modList, extra] = parseMod(rangedLine) as any;
              }
            }

            const lineLower = modLine.disabled ? '' : line.toLowerCase();
            const modMagnitudePattern = [
              // \d+% increased/reduced explicit/implicit/ *tags* modifier magnitudes
              /(\d+)% ([ir][ne][cd][ru][ec][ae][sd]e?d?) ?([a-zA-Z\s]*) modifier magnitudes/,
              // \d+% increased/reduced effect of suffixes/prefixes
              /(\d+)% ([ir][ne][cd][ru][ec][ae][sd]e?d?) effect of ([sp][ur][fe]fix)es/,
              // eyes of the greatwolf
              /([a-zA-Z\s]*) modifier magnitudes are doubled/,
            ];
            if (lineLower === 'implicit modifiers cannot be changed') {
              this.implicitsCannotBeChanged = true;
            } else if (lineLower === 'this item can be anointed by cassia' || lineLower === 'raven-touched') {
              this.canBeAnointed = true;
            } else if (lineLower === 'catalysts can be applied to this item') {
              this.canHaveCatalyst = true;
            } else if (lineLower === 'can have 1 additional instilled modifier' || lineLower === 'can have an additional instilled modifier') {
              this.canHaveTwoEnchants = true;
            } else if (lineLower === 'can have 2 additional instilled modifiers') {
              this.canHaveTwoEnchants = true;
              this.canHaveThreeEnchants = true;
            } else if (lineLower === 'can have 3 additional instilled modifiers') {
              this.canHaveTwoEnchants = true;
              this.canHaveThreeEnchants = true;
              this.canHaveFourEnchants = true;
            }
            if (!modLine.rune) {
              addAffixLimitChange(this, lineLower);
            }
            modLine.socketedAugmentTypeOverride = lineLower.match(/^this item gains bonuses from socketed items as though it was a? ?([^]+)$/)?.[1];
            modLine.socketedSoulCoreType = lineLower.match(/^this item gains bonuses from socketed soul cores as though it was also a? ?([^]+)$/)?.[1];

            // Items acting as a "Shield" gain the effects for non-parrying shields, which tower shields share
            if (modLine.socketedAugmentTypeOverride === 'shield') {
              modLine.socketedAugmentTypeOverride = !(this.base && this.base.type === 'Shield') ? 'tower shield' : undefined;
            }

            if (modLine.socketedSoulCoreType === 'shield') {
              if (this.base && this.base.tags.shield) {
                modLine.socketedSoulCoreType = undefined;
              } else {
                modLine.socketedSoulCoreType = 'tower shield';
              }
            }

            // some tags might not match up exactly to tag strings. this has a list of exceptions
            const modMagnitudeTagMap = new Map([
              ['defence', 'defences'],
              // 3.29 eyes of the greatwolf
              ['enchantment', 'enchant'],
            ]);
            for (const pattern of modMagnitudePattern) {
              if (!modLine.disabled && pattern.test(rangedLine.toLowerCase())) {
                const rolledLine = itemLib.applyRange(line, modLine.range ?? main.defaultItemAffixQuality ?? 1, catalystScalar, modLine.corruptedRange);
                let [, amount, increaseOrDecrease, modTagsString] = (rolledLine.toLowerCase().match(pattern) ?? []) as (any)[];
                let multiplier: number | undefined;
                // "are doubled" format -> swap variables
                if (amount !== undefined && increaseOrDecrease === undefined && modTagsString === undefined) {
                  modTagsString = amount;
                  amount = 100;
                  increaseOrDecrease = 'increased';
                  multiplier = 2;
                }
                if (amount !== undefined && modTagsString !== undefined && (increaseOrDecrease === 'increased' || increaseOrDecrease === 'reduced')) {
                  const modTags: string[] = [];
                  let modType: string | undefined;
                  const quality = increaseOrDecrease === 'increased' ? Number(amount) : -Number(amount);
                  if (modTagsString === 'explicit physical and chaos damage') {
                    this.modMagnitudeMods.push({ tags: ['damage'], anyTags: ['physical', 'chaos'], quality, modType: 'explicit', sourceLine: modLine });
                  } else {
                    // explicit elemental damage -> tags = {elemental, damage}, modType = explicit
                    for (let word of modTagsString.match(/\S+/g) ?? []) {
                      word = word.toLowerCase();
                      word = modMagnitudeTagMap.get(word) ?? word;
                      if (word === 'implicit' || word === 'explicit' || word === 'enchant') {
                        modType = word;
                      } else {
                        modTags.push(word);
                      }
                    }
                    this.modMagnitudeMods.push({ tags: modTags, quality, multiplier, modType, sourceLine: modLine });
                  }
                  break;
                }
              }
            }
            let modLines: ModLine[];
            if (modLine.rune) {
              modLines = this.runeModLines;
            } else if (modLine.enchant) {
              modLines = this.enchantModLines;
            } else if (line.includes('Requires Class')) {
              modLines = this.classRequirementModLines;
            } else if (modLine.implicit || this.runeModLines.length + skippedRuneLines + this.enchantModLines.length + this.implicitModLines.length < implicitLines) {
              modLines = this.implicitModLines;
            } else {
              modLines = this.explicitModLines;
            }
            modLine.line = line;
            if (this.CheckModLineVariant(modLine)) {
              if (modLine.socketedAugmentTypeOverride !== undefined) {
                this.socketedAugmentTypeOverride = modLine.socketedAugmentTypeOverride;
              } else if (modLine.socketedSoulCoreType !== undefined) {
                this.socketedSoulCoreTypes[modLine.socketedSoulCoreType] = true;
              }
            }
            if (modList) {
              modLine.modList = modList;
              modLine.extra = extra;
              modLine.valueScalar = catalystScalar;
              modLine.range = modLine.range ?? main.defaultItemAffixQuality;
              modLines.push(modLine);
              if (mode === 'GAME') {
                if (gameModeStage === 'FINDIMPLICIT') {
                  gameModeStage = 'IMPLICIT';
                } else if (gameModeStage === 'FINDEXPLICIT') {
                  foundExplicit = true;
                  gameModeStage = 'EXPLICIT';
                } else if (gameModeStage === 'EXPLICIT') {
                  foundExplicit = true;
                }
              } else {
                foundExplicit = true;
              }
            } else if (mode === 'GAME') {
              if (gameModeStage === 'IMPLICIT' || gameModeStage === 'EXPLICIT' || (gameModeStage === 'FINDIMPLICIT' && !data.itemBasesByName[line] && !(this.name === line) && !line.includes('Two-Toned') && !(this.base && (line === this.base.type || (this.base.subType && line === this.base.subType + ' ' + this.base.type))))) {
                modLine.modList = [];
                modLine.extra = line;
                modLines.push(modLine);
              } else if (gameModeStage === 'FINDEXPLICIT') {
                gameModeStage = 'DONE';
              }
            } else if (foundExplicit || gameModeStage === 'EXPLICIT' || this.base) {
              // Outside of game mode every line after the base line is a modifier, so keep unsupported ones
              modLine.modList = [];
              modLine.extra = line;
              modLines.push(modLine);
            }
          }
        }
      }
      l = l + 1;
    }
    if (this.variantList && !this.HasVariantGroups()) {
      const count = this.variantList.length;
      this.variant = Math.min(count, this.variant ?? count);
      if (this.hasAltVariant) {
        this.variantAlt = Math.min(count, this.variantAlt ?? count);
      }
      if (this.hasAltVariant2) {
        this.variantAlt2 = Math.min(count, this.variantAlt2 ?? count);
      }
      if (this.hasAltVariant3) {
        this.variantAlt3 = Math.min(count, this.variantAlt3 ?? count);
      }
      if (this.hasAltVariant4) {
        this.variantAlt4 = Math.min(count, this.variantAlt4 ?? count);
      }
      if (this.hasAltVariant5) {
        this.variantAlt5 = Math.min(count, this.variantAlt5 ?? count);
      }
    }
    if (this.baseCandidates) {
      const base = this.ResolveBaseCandidate(savedBaseId ?? (this.baseTypeIds ? this.baseTypeIds[this.selectedBase] : undefined), this.requirements.level ?? importedLevelReq, reportedAttributeReq, reportedWeaponStats);
      if (base !== this.base) {
        this.SetBase(base);
      }
    }
    if (this.baseName && itemLib.getRuneforgedPrefix(this.baseName)) {
      this.runicItem = true;
    }
    if (this.baseName && !isNil(this.title)) {
      this.name = this.title + ', ' + this.baseName.replace(/ \(.+\)/g, '');
    }
    // this will need more advanced logic for jewel sockets in items to work properly but could just be removed as items like this was only introduced during development.
    if (this.base) {
      if (this.base.weapon || this.base.armour || this.base.tags.wand || this.base.tags.staff || this.base.tags.sceptre || this.itemSocketCount > 0) {
        this.ResolveRunes(mode);
      } else {
        this.sockets = [];
        this.itemSocketCount = 0;
        this.runes = [];
      }
    }
    if (this.advancedCopy && (this.rarity === 'UNIQUE' || this.rarity === 'RELIC') && !this.UsesVersionedOrGroupedVariants()) {
      if (!uniqueModStatOrder) {
        uniqueModStatOrder = { exact: new Map(), normalised: new Map() };
        for (const mod of Object.values<any>(data.itemMods.Exclusive)) {
          arrayPart(mod).forEach((line: string, index) => {
            const exactLine = line.toLowerCase().replace(/\n/g, ' ');
            const statLine = normaliseModLine(line);
            const { exact, normalised } = uniqueModStatOrder!;
            exact.set(exactLine, Math.min(exact.get(exactLine) ?? Infinity, mod.statOrder[index]));
            normalised.set(statLine, Math.min(normalised.get(statLine) ?? Infinity, mod.statOrder[index]));
          });
        }
      }
      for (const modLine of this.explicitModLines) {
        const exactLine = modLine.line.toLowerCase().replace(/\n/g, ' ');
        modLine.order = uniqueModStatOrder.exact.get(exactLine)
          ?? uniqueModStatOrder.normalised.get(normaliseModLine(modLine.line));
      }
    }
    if (this.advancedCopy && this.explicitModLines.length > 1) {
      sortCraftedModLines(this.explicitModLines);
    }
    if (this.advancedCopy || this.crafted) {
      // apply mod magnitude boost to matching mods
      for (const modMagnitudeMod of this.modMagnitudeMods) {
        if (this.UsesVersionedOrGroupedVariants() && !this.CheckModLineVariant(modMagnitudeMod.sourceLine)) {
          continue;
        }
        let modLists: (ModLine[] | undefined)[];
        if (modMagnitudeMod.modType) {
          modLists = [this[modMagnitudeMod.modType + 'ModLines']];
        } else {
          modLists = [this.implicitModLines, this.explicitModLines, this.enchantModLines];
        }
        for (const mods of modLists) {
          for (const mod of mods ?? []) {
            // avoid scaling variant lines which are not active
            if (this.GetModLineVariantCount(mod) === 0 || mod.unscalable) {
              continue;
            }
            // Modifiers that grant skills are not affected by modifier magnitude.
            let grantsSkill = false;
            for (const parsedMod of mod.modList) {
              if (parsedMod.name === 'ExtraSkill') {
                grantsSkill = true;
                break;
              }
            }
            if (!isNil(mod.extra) && !grantsSkill) {
              const line = mod.line.toLowerCase();
              grantsSkill = line.startsWith('grants skill:');
            }
            // Create a fast lookup table for all provided tags
            const tagLookup = new Set<string>(mod.modTags ?? []);
            // these aren't actual mod tags but do appear in mod magnitude mods
            for (const lineFlag of ['desecrated', 'prefix', 'suffix']) {
              if (mod[lineFlag]) {
                tagLookup.add(lineFlag);
              }
            }
            let match = true;
            for (const magnitudeTag of modMagnitudeMod.tags) {
              if (!tagLookup.has(magnitudeTag)) {
                match = false;
              }
            }
            if (modMagnitudeMod.anyTags && !(tagLookup.has(modMagnitudeMod.anyTags[0]) || tagLookup.has(modMagnitudeMod.anyTags[1]))) {
              match = false;
            }
            if (match && !grantsSkill) {
              if (modMagnitudeMod.multiplier !== undefined) {
                mod.valueScalar = (mod.valueScalar ?? 1) * modMagnitudeMod.multiplier;
              } else {
                mod.valueScalar = (mod.valueScalar ?? 1) + modMagnitudeMod.quality / 100;
              }
            }
            if (!isNil(mod.valueScalar) && mod.valueScalar !== 1) {
              const rangedLine = itemLib.applyRange(mod.line, mod.range ?? 1, mod.valueScalar, 1);
              const [modList, extra] = parseMod(rangedLine) as any;
              if (modList) {
                mod.displayValueScalar = 1;
                mod.modList = modList;
                mod.extra = extra;
              }
            }
          }
        }
      }
    }

    for (const runeName of this.runes) {
      const runeData = data.itemMods.Runes[runeName];
      if (runeData) {
        for (const slotData of Object.values<any>(runeData)) {
          this.requirements.runeLevel = Math.max(this.requirements.runeLevel, slotData.levelReq);
        }
      }
    }
    if (this.base) {
      const dbItem = this.GetUniqueDBItem();
      if (dbItem) {
        this.requirements.naturalLevel = Math.max(dbItem.requirements.naturalLevel ?? dbItem.requirements.level, this.base.req.level ?? 0);
      } else {
        if (isNil(this.requirements.level)) {
          if (importedLevelReq !== undefined && this.sockets.length === 0) {
            // Requirements on imported items can only be trusted for items with no sockets
            this.requirements.level = importedLevelReq;
          } else {
            this.requirements.level = this.base.req.level;
          }
        }
        this.requirements.naturalLevel = this.requirements.level;
        // A legacy base may have no uniqueDB entry of its own.
        if (this.baseLines[this.baseName] && this.baseLines[this.baseName].versionList) {
          this.requirements.naturalLevel = Math.max(this.requirements.naturalLevel ?? 0, this.base.req.level ?? 0);
        }
      }
      if (isNil(this.requirements.naturalLevel)) {
        this.requirements.naturalLevel = 0;
      }
      this.requirements.level = this.requirements.level ?? this.requirements.naturalLevel;
      this.requirements.level = Math.max(this.requirements.level, this.requirements.naturalLevel, this.requirements.runeLevel);
    }
    // Count rune capacity after named and inferred runes have been resolved.
    for (const modLine of this.runeModLines) {
      if (!modLine.disabled && !modLine.bonded && this.CheckModLineVariant(modLine)) {
        addAffixLimitChange(this, modLine.line.toLowerCase());
      }
    }
    let trimmedAffixes = false, needsRecraft = false;
    this.affixLimit = 0;
    if (this.crafted) {
      if (!this.affixes) {
        this.crafted = false;
      } else if (this.rarity === 'MAGIC') {
        if (this.prefixes.limit !== undefined || this.suffixes.limit !== undefined) {
          this.prefixes.limit = Math.max(Math.min((this.prefixes.limit ?? 0) + 1, 2), 0);
          this.suffixes.limit = Math.max(Math.min((this.suffixes.limit ?? 0) + 1, 2), 0);
          this.affixLimit = this.prefixes.limit + this.suffixes.limit;
        } else {
          this.affixLimit = 2;
        }
      } else if (this.rarity === 'RARE') {
        this.affixLimit = this.type === 'Jewel' && !(this.base.subType === 'Abyss' && this.corrupted) ? 4 : 6;
        if (this.prefixes.limit !== undefined || this.suffixes.limit !== undefined) {
          this.prefixes.limit = Math.max(Math.min((this.prefixes.limit ?? 0) + this.affixLimit / 2, this.affixLimit), 0);
          this.suffixes.limit = Math.max(Math.min((this.suffixes.limit ?? 0) + this.affixLimit / 2, this.affixLimit), 0);
          this.affixLimit = this.prefixes.limit + this.suffixes.limit;
        }
      } else {
        this.crafted = false;
      }
      if (this.crafted) {
        for (const list of [this.prefixes, this.suffixes]) {
          const limit = list.limit ?? this.affixLimit / 2;
          for (let i = list.length; i >= limit + 1; i--) {
            needsRecraft = needsRecraft || list[i - 1].modId !== 'None';
            list.length = i - 1;
            trimmedAffixes = true;
          }
          for (let i = 0; i < limit; i++) {
            if (!list[i]) {
              list[i] = { modId: 'None' };
            } else if (list[i].modId !== 'None' && !this.affixes[list[i].modId]) {
              for (const [modId, mod] of Object.entries<any>(this.affixes)) {
                if (list[i].modId === mod.affix) {
                  list[i].modId = modId;
                  break;
                }
              }
              if (!this.affixes[list[i].modId]) {
                list[i].modId = 'None';
              }
            }
          }
        }
      }
    }
    if (isNil(this.quality)) {
      this.NormaliseQuality();
      if (highQuality) {
        // Behavior of NormaliseQuality should be looked at because calling it twice has different results.
        // Leaving it alone for now. Just moving it here from Main.lua so BuildAndParseRaw doesn't need to be called.
        this.NormaliseQuality();
      }
    }
    // Advanced copies can infer more affixes than the controls support. Keep their imported lines.
    if (hasSerializedCraftedAffixes && needsRecraft) {
      // Craft reparses the rebuilt item. Each retry has fewer selected affixes.
      return this.Craft();
    }
    this.BuildModList();
    if (deferJewelRadiusIndexAssignment) {
      this.jewelRadiusIndex = this.jewelData.radiusIndex;
    }
    if (this.jewelData && this.jewelData.timeLostJewelRadiusOverride) {
      this.jewelRadiusIndex = this.jewelData.timeLostJewelRadiusOverride;
    }
    if (hasSerializedCraftedAffixes && trimmedAffixes) {
      this.raw = this.BuildRaw();
    }
  }

  /** The part of ParseRaw that names the runes behind the rune lines (Lua 1492-1732), written inline there. */
  ResolveRunes(mode: string) {
    const shouldFixRunesOnItem = this.runes.length === 0;
    let canRebuildRunes = this.runes.length > 0;
    for (const rune of this.runes) {
      if (rune !== 'None' && !data.itemMods.Runes[rune]) {
        canRebuildRunes = false;
        break;
      }
    }

    function getRuneLineParts(modLine: string): [string, number[]] {
      const values: number[] = [];
      const strippedModLine = modLine.replace(/(\d\.?\d*)/g, (val) => {
        values.push(Number(val));
        return '#';
      });
      if (values.length === 0) {
        values.push(1);
      }
      return [strippedModLine, values];
    }

    if (canRebuildRunes) {
      const disabledRuneLines = new Map<string, number>();
      for (const modLine of this.runeModLines) {
        if (modLine.disabled) {
          const [strippedModLine] = getRuneLineParts(modLine.line);
          disabledRuneLines.set(strippedModLine, (disabledRuneLines.get(strippedModLine) ?? 0) + 1);
        }
      }
      this.UpdateRunes();
      for (const modLine of this.runeModLines) {
        const [strippedModLine] = getRuneLineParts(modLine.line);
        const left = disabledRuneLines.get(strippedModLine) ?? 0;
        if (left > 0) {
          modLine.disabled = true;
          disabledRuneLines.set(strippedModLine, left - 1);
        }
      }
    }

    /** Below zero when a comes first: the larger values do. */
    function compareRuneValueSets(a: number[], b: number[]): number {
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const aVal = a[i] ?? 0;
        const bVal = b[i] ?? 0;
        if (aVal !== bVal) {
          return bVal - aVal;
        }
      }
      return 0;
    }

    function runeValueSetsEqual(a: number[], b: number[]): boolean {
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) > 1e-9) {
          return false;
        }
      }
      return true;
    }

    function addRuneValueSets(a: number[], b: number[]): number[] {
      const out: number[] = [];
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        out[i] = (a[i] ?? 0) + (b[i] ?? 0);
      }
      return out;
    }

    function runeValueSetExceeds(valueSet: number[], target: number[]): boolean {
      for (let i = 0; i < Math.max(valueSet.length, target.length); i++) {
        if ((valueSet[i] ?? 0) > (target[i] ?? 0) + 1e-9) {
          return true;
        }
      }
      return false;
    }

    function findRuneCombination(groupedRunes: any[], targetValues: number[], maxRunes: number, maxRuneCounts?: Map<string, number>): [counts?: Record<number, number>, count?: number] {
      const best: { count?: number; counts?: Record<number, number> } = {};
      const counts: Record<number, number> = {};

      function search(startIndex: number, count: number, sum: number[]) {
        if (runeValueSetsEqual(sum, targetValues)) {
          if (best.count === undefined || count < best.count) {
            best.count = count;
            best.counts = { ...counts };
          }
          return;
        }
        if (count >= maxRunes || (best.count !== undefined && count >= best.count)) {
          return;
        }

        for (let index = startIndex; index < groupedRunes.length; index++) {
          if (!maxRuneCounts || (counts[index] ?? 0) < (maxRuneCounts.get(groupedRunes[index].name) ?? 0)) {
            const nextSum = addRuneValueSets(sum, groupedRunes[index].values);
            if (!runeValueSetExceeds(nextSum, targetValues)) {
              counts[index] = (counts[index] ?? 0) + 1;
              search(index, count + 1, nextSum);
              counts[index] = counts[index] - 1;
            }
          }
        }
      }

      search(0, 0, []);
      return [best.counts, best.count];
    }

    const gameSocketedAugmentEffectModifiers: Record<string, number> = {
      SocketedAugmentItemEffect: 0,
      SocketedRuneEffect: 0,
      SocketedSoulCoreEffect: 0,
    };
    if (mode === 'GAME' && shouldFixRunesOnItem) {
      for (const modLines of [this.enchantModLines, this.implicitModLines, this.explicitModLines]) {
        for (const effectModLine of modLines) {
          let effectModList: any[] = effectModLine.modList ?? [];
          for (const mod of effectModList) {
            if (mod.type === 'INC' && gameSocketedAugmentEffectModifiers[mod.name] !== undefined) {
              effectModList = getRangedModList(this, effectModLine) ?? effectModList;
              break;
            }
          }
          for (const mod of effectModList) {
            if (mod.type === 'INC' && gameSocketedAugmentEffectModifiers[mod.name] !== undefined) {
              gameSocketedAugmentEffectModifiers[mod.name] = gameSocketedAugmentEffectModifiers[mod.name] + mod.value / 100;
            }
          }
        }
      }
    }

    const statGroupedRunes = new Map<string, any[]>();
    const [broadItemType, specificItemType] = this.GetSocketedAugmentTypes();
    for (const [runeName, runeMods] of Object.entries<any>(data.itemMods.Runes)) {
      for (const [slotType, slotMod] of Object.entries<any>(runeMods)) {
        const isDirectMatch = slotType === broadItemType || slotType === specificItemType;
        const isSoulCoreMatch = !isDirectMatch && slotMod.type === 'SoulCore' && this.socketedSoulCoreTypes[slotType];
        if (isDirectMatch || isSoulCoreMatch) {
          const effectModifier = gameSocketedAugmentEffectModifiers.SocketedAugmentItemEffect + (gameSocketedAugmentEffectModifiers['Socketed' + slotMod.type + 'Effect'] ?? 0);
          const valueScalar = effectModifier !== 0 ? 1 + effectModifier : undefined;
          const addModToGroupedRunes = (modLine: string) => {
            let line = modLine;
            if (valueScalar !== undefined) {
              const bondedPrefix = line.startsWith('Bonded: ') ? 'Bonded: ' : '';
              line = bondedPrefix + itemLib.applyRange(line.replace(/^Bonded: /, ''), 1, valueScalar);
            }
            const [strippedModLine, values] = getRuneLineParts(line);
            let groupedRunes = statGroupedRunes.get(strippedModLine);
            if (!groupedRunes) {
              groupedRunes = [];
              statGroupedRunes.set(strippedModLine, groupedRunes);
            }
            const existingRune = groupedRunes.find((r) => r.name === runeName);
            if (existingRune) {
              existingRune.values = addRuneValueSets(existingRune.values, values);
            } else {
              groupedRunes.push({ name: runeName, type: slotMod.type, values, effectApplied: effectModifier !== 0 });
            }
          };
          for (const modLine of arrayPart(slotMod)) {
            addModToGroupedRunes(modLine);
          }
          if (slotMod.bonded) {
            for (const modLine of arrayPart(slotMod.bonded)) {
              addModToGroupedRunes('Bonded: ' + modLine);
            }
          }
        }
      }
    }
    for (const runes of statGroupedRunes.values()) {
      runes.sort((a, b) => compareRuneValueSets(a.values, b.values));
    }

    let remainingRunes = this.itemSocketCount;
    const inferredRuneCounts = new Map<string, number>();
    for (const modLine of this.runeModLines) {
      const [strippedModLine, targetValues] = getRuneLineParts(modLine.line);
      const groupedRunes = statGroupedRunes.get(strippedModLine);
      if (groupedRunes && !modLine.bonded) {
        const [result, numRunes] = findRuneCombination(groupedRunes, targetValues, this.itemSocketCount);

        if (result) { // we have found a valid combo for that rune category
          let addedRuneCount = 0;
          groupedRunes.forEach((rune, index) => {
            addedRuneCount = addedRuneCount + Math.max((result[index] ?? 0) - (inferredRuneCounts.get(rune.name) ?? 0), 0);
          });
          if (addedRuneCount <= remainingRunes) {
            remainingRunes = remainingRunes - addedRuneCount;
            modLine.runeCount = numRunes;

            let effectApplied: boolean | undefined;
            groupedRunes.forEach((rune, index) => {
              const runeCount = result[index] ?? 0;
              if (runeCount > 0) {
                modLine.augmentType = rune.type;
                effectApplied = effectApplied || rune.effectApplied;
                if (shouldFixRunesOnItem) {
                  for (let n = (inferredRuneCounts.get(rune.name) ?? 0) + 1; n <= runeCount; n++) {
                    this.runes.push(rune.name);
                  }
                }
                inferredRuneCounts.set(rune.name, Math.max(inferredRuneCounts.get(rune.name) ?? 0, runeCount));
              }
            });
            modLine.socketedRuneEffectAlreadyApplied = effectApplied;
          }
        }
      }
    }
    for (const modLine of this.runeModLines) {
      if (modLine.bonded) {
        const [strippedModLine, targetValues] = getRuneLineParts(modLine.line);
        const groupedRunes = statGroupedRunes.get(strippedModLine);
        const result = groupedRunes ? findRuneCombination(groupedRunes, targetValues, this.itemSocketCount, inferredRuneCounts)[0] : undefined;
        if (groupedRunes && result) {
          groupedRunes.forEach((rune, index) => {
            if ((result[index] ?? 0) > 0) {
              modLine.augmentType = rune.type;
              modLine.socketedRuneEffectAlreadyApplied = rune.effectApplied || modLine.socketedRuneEffectAlreadyApplied;
            }
          });
        }
      }
    }
    if (shouldFixRunesOnItem && this.runes.length > 0) {
      // Advanced item text omits the Rune fields. Once its regular lines identify the
      // socketed augments, rebuild every line from the exported normal/bonded data.
      this.UpdateRunes();
    }
  }

  SetBase(base: any) {
    this.type = base.type;
    this.base = base;
    this.charmLimit = base.charmLimit;
    this.spiritValue = base.spirit;
    this.affixes = itemLib.getAffixPool(base);
    this.corruptible = !this.sanctified && base.type !== 'Flask' && base.type !== 'Charm' && base.type !== 'Transcendent Limb';
    this.requirements.str = base.req.str ?? 0;
    this.requirements.dex = base.req.dex ?? 0;
    this.requirements.int = base.req.int ?? 0;
    this.defaultSocketColor = 'S';
  }

  // Picks the base among same-named candidates that best fits the parsed implicits and requirements
  ResolveBaseCandidate(savedBaseId: string | undefined, reportedLevel: number | undefined, reportedAttributeReq: Record<string, number>, reportedWeaponStats: Record<string, number | undefined>): any {
    for (const base of this.baseCandidates) {
      if (base.id === savedBaseId) {
        return base;
      }
    }
    const implicitKeys = new Set<string>();
    for (const modLine of this.implicitModLines) {
      if (this.CheckModLineVariant(modLine)) {
        implicitKeys.add(implicitMatchKey(modLine.line));
      }
    }
    // Score candidates for matching implicits, levels, and attributes, keeping all that tie for the best score
    let bestBases: any[] = [], bestScore: number | undefined;
    for (const base of this.baseCandidates) {
      let score = 0;
      for (const line of base.implicitLines) {
        score += implicitKeys.has(implicitMatchKey(line)) ? 1 : -1;
      }
      if (!isNil(reportedLevel)) {
        const baseLevel = base.req.level ?? 1;
        if (baseLevel === reportedLevel) {
          score += 1;
        } else if (baseLevel > reportedLevel) {
          score -= 1;
        }
      }
      for (const [attribute, value] of Object.entries(reportedAttributeReq)) {
        score += value === (base.req[attribute] ?? 0) ? 1 : -1;
      }
      if (bestScore === undefined || score > bestScore) {
        bestBases = [base]; bestScore = score;
      } else if (score === bestScore) {
        bestBases.push(base);
      }
    }
    const weaponStats = Object.entries(reportedWeaponStats).filter((e): e is [string, number] => e[1] !== undefined);
    if (bestBases.length === 1 || !bestBases[0].weapon || weaponStats.length === 0) {
      return bestBases[0];
    }
    // Pasted weapon stats include local mods, so compare against a copy of this item on each tied base
    let bestBase: any, bestWeaponScore: number | undefined;
    for (const base of bestBases) {
      const copy = new Item();
      copy.ParseRaw(this.raw, undefined, undefined, base.id);
      const weaponData = copy.weaponData?.[0] ?? {};
      let score = 0;
      for (const [stat, value] of weaponStats) {
        score += Math.abs((weaponData[stat] ?? 0) - value) < 0.01 ? 1 : -1;
      }
      if (bestWeaponScore === undefined || score > bestWeaponScore) {
        bestBase = base; bestWeaponScore = score;
      }
    }
    return bestBase;
  }

  NormaliseQuality() {
    if (this.base && !isNil(this.base.quality)) {
      if (isNil(this.quality)) {
        this.quality = 0;
      } else if (!this.uniqueID && !this.corrupted && !this.mirrored && !(this.base.type === 'Charm') && this.quality < this.base.quality) { // charms cannot be modified by quality currency.
        this.quality = main.defaultItemQuality;
      }
    }
  }

  GetModSpawnWeight(mod: any, includeTags?: Record<string, any>, excludeTags?: Record<string, any>): number {
    let weight = 0;
    if (this.base) {
      for (const [i, key] of (mod.weightKey as string[]).entries()) {
        // The exclusion only guards the added tags here, but guards both below: the Lua reads that way too
        if (this.base.tags[key] || (includeTags && includeTags[key] && !(excludeTags && excludeTags[key]))) {
          weight = mod.weightVal[i];
          break;
        }
      }
      for (const [i, key] of ((mod.weightMultiplierKey ?? []) as string[]).entries()) {
        if ((this.base.tags[key] || (includeTags && includeTags[key])) && !(excludeTags && excludeTags[key])) {
          weight = weight * mod.weightMultiplierVal[i] / 100;
          break;
        }
      }
    }
    return weight;
  }

  BuildRaw(): string {
    const rawLines: string[] = [];
    const usesVersionedOrGroupedVariants = this.UsesVersionedOrGroupedVariants();
    if (this.runeModLines && this.runeModLines[0]) {
      this.ApplySocketedRuneDisplayScalars();
    }
    const num = luaTostring;
    rawLines.push('Rarity: ' + this.rarity);
    if (!isNil(this.title)) {
      rawLines.push(this.title);
      rawLines.push(this.baseName);
    } else {
      rawLines.push((this.namePrefix ?? '') + this.baseName + (this.nameSuffix ?? ''));
    }
    // Items with base variants re-resolve from their tagged implicits instead
    if (this.base && this.base.id && !this.baseList && (data.itemBasesByName[this.baseName] ?? []).length > 1) {
      rawLines.push('Base Type Id: ' + this.base.id);
    }
    if (!isNil(this.charmLimit)) {
      rawLines.push('Charm Slots: ' + num(this.charmLimit));
    }
    if (!isNil(this.spiritValue)) {
      rawLines.push('Spirit: ' + num(this.spiritValue));
    }
    if (this.armourData) {
      for (const [type, label] of [['Armour', 'Armour'], ['Evasion', 'Evasion'], ['EnergyShield', 'Energy Shield'], ['Ward', 'Runic Ward']]) {
        if (!isNil(this.armourData[type]) && this.armourData[type] > 0) {
          rawLines.push(label + ': ' + num(this.armourData[type]));
        }
      }
    }
    if (!isNil(this.uniqueID)) {
      rawLines.push('Unique ID: ' + this.uniqueID);
    }
    if (!isNil(this.league)) {
      rawLines.push('League: ' + this.league);
    }
    if (this.unreleased) {
      rawLines.push('Unreleased: true');
    }
    if (this.crafted) {
      rawLines.push('Crafted: true');
      // Save the affix ID along with its flags so that recrafting doesn't lose existing information
      for (const [affixType, list] of [['Prefix', this.prefixes], ['Suffix', this.suffixes]] as [string, any[]][]) {
        for (const affix of list ?? []) {
          let spec = '';
          for (const flag of affixFlags) {
            if (affix[flag]) {
              spec = spec + '{' + flag + '}';
            }
          }
          if (!isNil(affix.range)) {
            spec = spec + '{range:' + (Array.isArray(affix.range) ? affix.range.map(num).join(',') : num(round(affix.range, 3))) + '}';
          }
          rawLines.push(affixType + ': ' + spec + affix.modId);
        }
      }
    }
    if (!isNil(this.catalyst) && this.catalyst > 0) {
      rawLines.push('Catalyst: ' + catalystList[this.catalyst - 1]);
    }
    if (!isNil(this.catalystQuality)) {
      rawLines.push('CatalystQuality: ' + num(this.catalystQuality));
    }
    if (this.clusterJewel) {
      if (this.clusterJewelSkill) {
        rawLines.push('Cluster Jewel Skill: ' + this.clusterJewelSkill);
      }
      if (!isNil(this.clusterJewelNodeCount)) {
        rawLines.push('Cluster Jewel Node Count: ' + num(this.clusterJewelNodeCount));
      }
    }
    if (!isNil(this.talismanTier)) {
      rawLines.push('Talisman Tier: ' + num(this.talismanTier));
    }
    if (!isNil(this.itemLevel)) {
      rawLines.push('Item Level: ' + num(this.itemLevel));
    }
    const writeModLine = (modLine: ModLine) => {
      let line: string = modLine.line;
      const prependToAllLines = (prefix: string) => {
        line = prefix + line.replaceAll('\n', '\n' + prefix);
      };
      const makeIdSpec = (idList: IdSet) => ids(idList).join(',');
      // confusingly, in-game rune modifiers DO have the scaling baked into the value, while
      // everything else does not. this matches that behaviour in PoB
      if (modLine.augmentType || modLine.rune) {
        const displayValueScalar = !isNil(modLine.displayValueScalar) ? (modLine.valueScalar ?? 1) * modLine.displayValueScalar : undefined;
        line = displayValueScalar !== undefined ? itemLib.applyRange(modLine.line, modLine.range ?? main.defaultItemAffixQuality, displayValueScalar, modLine.corruptedRange) : modLine.line;
      }
      if (!isNil(modLine.range) && /\(-?[\d.]+--?[\d.]+\)/.test(line)) {
        line = '{range:' + num(round(modLine.range, 6)) + '}' + line;
      }
      if (!isNil(modLine.corruptedRange)) {
        line = '{corruptedRange:' + num(round(modLine.corruptedRange, 2)) + '}' + line;
      }
      for (const flag of ['rune', 'enchant', 'custom', 'fractured', 'desecrated', 'mutated', 'disabled', 'crafted', 'prefix', 'suffix', 'unscalable']) {
        if (modLine[flag]) {
          line = '{' + flag + '}' + line;
        }
      }
      const hasNewSelection = modLine.versionList || modLine.variantGroupList;
      if (hasNewSelection && modLine.modTags && modLine.modTags.length > 0) {
        line = '{tags:' + modLine.modTags.join(',') + '}' + line;
      }
      if (modLine.variantGroupList) {
        prependToAllLines('{group:' + makeIdSpec(modLine.variantGroupList) + '}');
      }
      if (modLine.variantList) {
        prependToAllLines('{variant:' + makeIdSpec(modLine.variantList) + '}');
      }
      if (modLine.versionList) {
        prependToAllLines('{version:' + makeIdSpec(modLine.versionList) + '}');
      }
      if (modLine.baseVariantList) {
        prependToAllLines('{base:' + makeIdSpec(modLine.baseVariantList) + '}');
      }
      if (!hasNewSelection && modLine.modTags && modLine.modTags.length > 0) {
        line = '{tags:' + modLine.modTags.join(',') + '}' + line;
      }
      rawLines.push(line);
    };
    if (this.versionList) {
      for (const versionName of this.versionList) {
        rawLines.push('Version: ' + versionName);
      }
      if (!isNil(this.selectedVersion)) {
        rawLines.push('Selected Version: ' + num(this.selectedVersion));
      }
    }
    if (this.baseList) {
      for (const baseName of this.baseList) {
        rawLines.push('Base Variant: ' + baseName);
      }
      for (let index = 1; index <= this.baseList.length; index++) {
        const baseTypeId = this.baseTypeIds?.[index];
        if ((data.itemBasesByName[data.itemBases[baseTypeId]?.name] ?? []).length > 1) {
          rawLines.push('Base Type Id: ' + index + '=' + baseTypeId);
        }
      }
      if (!isNil(this.selectedBase)) {
        rawLines.push('Selected Base Variant: ' + num(this.selectedBase));
      }
    }
    if (this.variantList) {
      for (const variantName of this.variantList) {
        rawLines.push('Variant: ' + variantName);
      }
      if (this.HasIndependentVariants()) {
        rawLines.push('Selected Variant: ' + num(this.variant));
      } else if (usesVersionedOrGroupedVariants) {
        for (const groupId of ids(this.variantGroups)) {
          const variantId = this.variantGroupSelections[groupId];
          if (!isNil(variantId)) {
            rawLines.push('Selected Variant Group: ' + groupId + '=' + num(variantId));
          }
        }
      } else {
        rawLines.push('Selected Variant: ' + num(this.variant));
      }

      for (const baseLine of Object.values<any>(this.baseLines ?? {})) {
        if (baseLine.variantList || baseLine.versionList || baseLine.variantGroupList || baseLine.baseVariantList) {
          writeModLine(baseLine);
        }
      }
      const allowAlternates = !this.HasVariantGroups();
      if (allowAlternates && this.hasAltVariant) {
        rawLines.push('Has Alt Variant: true');
        rawLines.push('Selected Alt Variant: ' + num(this.variantAlt));
      }
      if (allowAlternates && this.hasAltVariant2) {
        rawLines.push('Has Alt Variant Two: true');
        rawLines.push('Selected Alt Variant Two: ' + num(this.variantAlt2));
      }
      if (allowAlternates && this.hasAltVariant3) {
        rawLines.push('Has Alt Variant Three: true');
        rawLines.push('Selected Alt Variant Three: ' + num(this.variantAlt3));
      }
      if (allowAlternates && this.hasAltVariant4) {
        rawLines.push('Has Alt Variant Four: true');
        rawLines.push('Selected Alt Variant Four: ' + num(this.variantAlt4));
      }
      if (allowAlternates && this.hasAltVariant5) {
        rawLines.push('Has Alt Variant Five: true');
        rawLines.push('Selected Alt Variant Five: ' + num(this.variantAlt5));
      }
      if (this.allowDuplicateVariants) {
        rawLines.push('Allow Duplicate Variants: true');
      }
    }
    if (!this.variantList) {
      for (const baseLine of Object.values<any>(this.baseLines ?? {})) {
        if (baseLine.versionList || baseLine.variantGroupList || baseLine.baseVariantList) {
          writeModLine(baseLine);
        }
      }
    }
    if (!isNil(this.quality)) {
      rawLines.push('Quality: ' + num(this.quality));
    }
    // Leave empty, inferred sockets variant-dependent when rebuilding the item.
    if (!isNil(this.itemSocketCount) && this.itemSocketCount > 0 && (this.itemSocketCount !== this.inferredSocketCount || this.runes.length > 0)) {
      rawLines.push('Sockets: ' + Array(this.itemSocketCount).fill('S').join(' '));
      for (let i = 0; i < this.itemSocketCount; i++) {
        rawLines.push('Rune: ' + (this.runes[i] ?? 'None'));
      }
    }
    if (!isNil(this.jewelSocketCount) && this.jewelSocketCount > 0) {
      rawLines.push('Sockets: ' + Array(this.jewelSocketCount).fill('J').join(' '));
    }
    // When changing versions, do not carry the previous base's derived requirement to the new base.
    const oldBase = this.baseLines ? this.baseLines[this.baseName] : undefined;
    const switchingBase = oldBase && oldBase.versionList && !oldBase.versionList[this.selectedVersion];
    if (this.requirements && !isNil(this.requirements.level) && !(switchingBase && this.requirements.level === this.base.req.level)) {
      rawLines.push('LevelReq: ' + num(this.requirements.level));
    }
    if (!isNil(this.jewelRadiusLabel)) {
      rawLines.push('Radius: ' + this.jewelRadiusLabel);
    }
    if (!isNil(this.limit)) {
      rawLines.push('Limited to: ' + num(this.limit));
    }
    if (!isNil(this.classRestriction)) {
      rawLines.push('Requires Class ' + this.classRestriction);
    }
    // The Energy Blade item CalcSetup makes has no rune lines yet; Lua stops with an error there
    this.runeModLines = this.runeModLines ?? [];
    rawLines.push('Implicits: ' + (this.runeModLines.length + this.enchantModLines.length + this.implicitModLines.length));
    for (const modLine of this.runeModLines) {
      writeModLine(modLine);
    }
    for (const modLine of this.enchantModLines) {
      writeModLine(modLine);
    }
    for (const modLine of this.classRequirementModLines) {
      writeModLine(modLine);
    }
    for (const modLine of this.implicitModLines) {
      writeModLine(modLine);
    }
    for (const modLine of this.explicitModLines) {
      writeModLine(modLine);
    }
    if (this.mirrored) {
      rawLines.push('Mirrored');
    }
    if (this.sanctified) {
      rawLines.push('Sanctified');
    }
    if (this.doubleCorrupted) {
      rawLines.push('Twice Corrupted');
    } else if (this.corrupted) {
      rawLines.push('Corrupted');
    }
    return rawLines.join('\n');
  }

  BuildAndParseRaw(): void {
    const raw = this.BuildRaw();
    this.ParseRaw(raw);
  }

  // Rebuild rune modifiers using the item's runes
  UpdateRunes() {
    if (this.requirements && !isNil(this.requirements.naturalLevel)) {
      this.requirements.level = this.requirements.naturalLevel;
    }
    this.runeModLines.length = 0;
    const statOrder = new Map<string, ModLine>();
    // Normal and Bonded stats share display ordering and stacking, but Bonded is only
    // added for display; it is not part of the text sent to the modifier parser.
    // Bonded lines from the Idol that unlocks "Other Idols" are kept apart so the unlock can skip them.
    const addModLine = (mod: any, line: string, order: number | undefined, bonded: boolean, fromIdolUnlockSource?: boolean): ModLine => {
      const orderValue = order ?? 0;
      const displayLine = bonded ? 'Bonded: ' + line : line;
      const orderKey = mod.type + ':' + (bonded ? 'Bonded:' : '') + (fromIdolUnlockSource ? 'IdolUnlockSource:' : '') + orderValue;
      const known = statOrder.get(orderKey);
      if (known) {
        // Combine stats
        const others = displayLine.match(/\d\.?\d*/g) ?? [];
        let at = 0;
        known.line = known.line.replace(/\d\.?\d*/g, (num: string) => luaTostring(Number(num) + Number(others[at++])));
        const parseLine = known.line.replace(/^Bonded:\s*/, '');
        const [modList, extra] = parseMod(parseLine) as any;
        known.modList = modList ?? [];
        known.extra = extra;
        return known;
      }
      const [modList, extra] = parseMod(line) as any;
      const modLine: ModLine = { line: displayLine, order: orderValue, modList: modList ?? [], extra, rune: true, enchant: true, augmentType: mod.type };
      if (bonded) {
        modLine.bonded = true;
        modLine.fromIdolUnlockSource = fromIdolUnlockSource;
      }
      insertByOrder(this.runeModLines, modLine, orderValue);
      statOrder.set(orderKey, modLine);
      return modLine;
    };
    const [baseType, specificType] = this.GetSocketedAugmentTypes();
    const soulCoreTypes = this.socketedSoulCoreTypes;
    for (let i = 0; i < this.itemSocketCount; i++) {
      const name = this.runes[i];
      if (name !== undefined && name !== 'None') {
        const rune = data.itemMods.Runes[name];
        const gatheredMods: any[] = [];
        if (rune) {
          if (baseType && rune[baseType]) {
            gatheredMods.push(rune[baseType]);
          }
          if (rune[specificType]) {
            gatheredMods.push(rune[specificType]);
          }
          for (const soulCoreType of Object.keys(soulCoreTypes)) {
            const soulCoreMod = rune[soulCoreType];
            if (soulCoreType !== baseType && soulCoreType !== specificType && soulCoreMod && soulCoreMod.type === 'SoulCore') {
              gatheredMods.push(soulCoreMod);
            }
          }
        }
        for (const mod of gatheredMods) {
          let unlocksOtherIdols = false;
          arrayPart(mod).forEach((modLine: string, i) => {
            const addedLine = addModLine(mod, modLine, mod.statOrder ? mod.statOrder[i] : undefined, false);
            for (const parsedMod of addedLine.modList) {
              if (parsedMod.name === 'SocketedIdolsUseBondedModifiers') {
                unlocksOtherIdols = true;
              }
            }
          });
          if (mod.bonded) {
            arrayPart(mod.bonded).forEach((modLine: string, i) => {
              addModLine(mod, modLine, mod.bonded.statOrder ? mod.bonded.statOrder[i] : undefined, true, unlocksOtherIdols);
            });
          }
        }
      }
    }
  }

  ApplySocketedRuneDisplayScalars() {
    for (const modLine of this.runeModLines ?? []) {
      let effectModifier = this.socketedAugmentItemEffectModifier ?? 0;
      if (modLine.augmentType === 'SoulCore') {
        effectModifier = effectModifier + (this.socketedSoulCoreEffectModifier ?? 0);
      } else if (modLine.augmentType === 'Rune') {
        effectModifier = effectModifier + (this.socketedRuneEffectModifier ?? 0);
      }
      if (effectModifier !== 0 && !modLine.socketedRuneEffectAlreadyApplied) {
        modLine.displayValueScalar = 1 + effectModifier;
      } else {
        modLine.displayValueScalar = undefined;
      }
    }
  }

  // Return the item's calculated modifiers for a slot, including only Bonded modifiers
  // enabled by the global Rune/Idol unlock or this item's Idol-only unlock.
  // The Idol-only unlock applies to other Idols, not to the Idol that grants it.
  GetActiveModListForSlotNum(slotNum?: number, canUseBonded?: boolean): Mod[] {
    const bondedState = canUseBonded ? 'all' : this.socketedIdolsUseBondedModifiers ? 'idol' : undefined;
    if (this.activeBondedState !== bondedState) {
      let baseList: ModList = this.baseModList;
      let activeBaseList: ModList | undefined;
      if (bondedState) {
        for (const modLine of this.runeModLines ?? []) {
          const canUseBondedMod = modLine.bonded && (bondedState === 'all' || (modLine.augmentType === 'Idol' && !modLine.fromIdolUnlockSource));
          if (canUseBondedMod && modLine.bondedModList && modLine.bondedModList.list[0]) {
            activeBaseList = activeBaseList ?? new ModList();
            activeBaseList.AddList(modLine.bondedModList.list);
          }
        }
      }
      if (activeBaseList) {
        activeBaseList.AddList(baseList.list);
        baseList = activeBaseList;
      }
      this.BuildModListsForSlots(baseList);
      this.activeBondedState = bondedState;
    }
    return this.modList ?? this.slotModList[slotNum! - 1];
  }

  // Rebuild explicit modifiers using the item's affixes
  Craft(): void {
    const savedMods: ModLine[] = [];
    const disabledCapacityLines = new Map<string, boolean>();
    for (const mod of this.explicitModLines) {
      if (mod.custom) {
        savedMods.push(mod);
      } else if (mod.disabled && getAffixLimitChange(mod.line.toLowerCase())[0]) {
        disabledCapacityLines.set(mod.line, true);
      }
    }

    this.explicitModLines.length = 0;
    this.namePrefix = '';
    this.nameSuffix = '';
    this.requirements.level = Math.max(this.base.req.level ?? 0, this.requirements.runeLevel);
    const statOrder = new Map<string, ModLine>();
    for (const list of [this.prefixes, this.suffixes]) {
      for (let i = 0; i < (list.limit ?? this.affixLimit / 2); i++) {
        if (!list[i]) {
          list[i] = { modId: 'None' };
        }
        const affix = list[i];
        const mod = this.affixes[affix.modId];
        if (mod) {
          if (mod.type === 'Prefix') {
            this.namePrefix = mod.affix + ' ' + this.namePrefix;
          } else if (mod.type === 'Suffix') {
            this.nameSuffix = this.nameSuffix + ' ' + mod.affix;
          }
          this.requirements.level = Math.max(this.requirements.level, Math.floor(mod.level * 0.8));
          const [lineRanges] = itemLib.getModLineRanges(mod, affix.range ?? 0.5);

          arrayPart(mod).forEach((modText: string, i) => {
            const line = itemLib.applyRange(modText, lineRanges[i]);
            const order = mod.statOrder[i];
            // Only combine lines with the same wording, as increased and reduced lines
            // share an order

            // This feels like a hack. We should probably be exporting stat values of mods.
            // Then they could be summed, scaled, and described like GGG does it
            const statKey = order + ':' + line.replace(/\d+/g, '#');
            const known = statOrder.get(statKey);
            if (known) {
              // Combine stats
              const others = line.match(/\d+/g) ?? [];
              let at = 0;
              known.line = known.line.replace(/\d+/g, (num: string) => luaTostring(Number(num) + Number(others[at++])));
            } else {
              const modLine = itemLib.newModLine(mod, i, line);
              for (const flag of affixFlags) {
                modLine[flag] = affix[flag];
              }
              insertByOrder(this.explicitModLines, modLine, order);
              statOrder.set(statKey, modLine);
            }
          });
        }
      }
    }

    for (const mod of this.explicitModLines) {
      mod.disabled = disabledCapacityLines.get(mod.line);
    }
    // Restore the custom mods
    for (const mod of savedMods) {
      this.explicitModLines.push(mod);
    }
    if (this.explicitModLines.length > 1) {
      sortCraftedModLines(this.explicitModLines);
    }

    this.BuildAndParseRaw();
  }

  CheckModLineVariant(modLine: ModLine): boolean {
    if (this.UsesVersionedOrGroupedVariants()) {
      if (modLine.versionList && (isNil(this.selectedVersion) || !modLine.versionList[this.selectedVersion])) {
        return false;
      }
      if (modLine.baseVariantList && (isNil(this.selectedBase) || !modLine.baseVariantList[this.selectedBase])) {
        return false;
      }
      if (modLine.variantGroupList) {
        // A tag-only line makes "None" selectable without displaying a blank modifier.
        if (!modLine.variantList || modLine.line === '') {
          return false;
        }
        for (const groupId of ids(modLine.variantGroupList)) {
          const selectedVariant = this.variantGroupSelections[groupId];
          if (!isNil(selectedVariant) && modLine.variantList[selectedVariant]) {
            return true;
          }
        }
        return false;
      }
      if (!this.HasIndependentVariants()) {
        return !modLine.variantList;
      }
    } else if (this.baseList && modLine.baseVariantList && !modLine.baseVariantList[this.selectedBase]) {
      return false;
    }
    return !modLine.variantList
      || !!modLine.variantList[this.variant]
      || !!(this.hasAltVariant && modLine.variantList[this.variantAlt])
      || !!(this.hasAltVariant2 && modLine.variantList[this.variantAlt2])
      || !!(this.hasAltVariant3 && modLine.variantList[this.variantAlt3])
      || !!(this.hasAltVariant4 && modLine.variantList[this.variantAlt4])
      || !!(this.hasAltVariant5 && modLine.variantList[this.variantAlt5]);
  }

  GetModLineVariantCount(modLine: ModLine): number {
    if (!this.CheckModLineVariant(modLine)) {
      return 0;
    }
    if (!this.allowDuplicateVariants || !modLine.variantList || this.HasVariantGroups()) {
      return 1;
    }

    // Mageblood can intentionally select the same variant more than once.
    const variantList = modLine.variantList;
    let count = variantList[this.variant] ? 1 : 0;
    for (let i = 1; i <= 5; i++) {
      const suffix = i === 1 ? '' : i;
      const variant = this['variantAlt' + suffix];
      if (this['hasAltVariant' + suffix] && !isNil(variant) && variantList[variant]) {
        count = count + 1;
      }
    }
    return count;
  }

  GetSocketedAugmentTypes(): [baseType: string | undefined, itemType: string] {
    const itemType = this.base.type.toLowerCase();
    const baseType = this.base.weapon ? 'weapon' : this.base.armour ? 'armour' : this.base.tags.wand || this.base.tags.staff || this.base.tags.sceptre ? 'caster' : undefined;

    if (!isNil(this.socketedAugmentTypeOverride)) {
      return ['armour', this.socketedAugmentTypeOverride];
    }

    return [baseType, itemType];
  }

  // Return the name of the slot this item is equipped in
  GetPrimarySlot(): string {
    if (this.base.weapon || this.base.type === 'Wand' || this.base.type === 'Sceptre' || this.base.type === 'Staff') {
      return 'Weapon 1';
    } else if (this.type === 'Quiver' || this.base.tags.shield) {
      return 'Weapon 2';
    } else if (this.type === 'Ring') {
      return 'Ring 1';
    } else if (this.type === 'Flask') {
      return 'Flask 1';
    } else if (this.base.subType === 'Transcendent Leg') {
      return 'Leg 1';
    } else if (this.base.subType === 'Transcendent Arm') {
      return 'Arm 1';
    } else {
      return this.type;
    }
  }

  GetArmourDataValue(name: string, level?: number): number {
    const armourData = this.armourData;
    if (!armourData) {
      return 0;
    }
    const perLevel = armourData[name + 'PerLevel'] ?? 0;
    if (perLevel === 0) {
      return armourData[name] ?? 0;
    }
    // The game rounds the per-level part down and adds it to the flat value before increases and quality apply
    return round((armourData[name + 'Flat'] + Math.floor(perLevel * (level ?? 0))) * armourData[name + 'Scale']);
  }

  // Build list of modifiers in a given slot number (1 or 2) while applying local modifiers and adding quality
  BuildModListForSlotNum(baseList: ModList, slotNum?: number): Mod[] {
    let slotName = this.GetPrimarySlot();
    if (slotNum === 2) {
      slotName = slotName.replaceAll('1', '2');
    }
    const modList = new ModList();
    for (const baseMod of baseList.list) {
      const mod = copyTable(baseMod) as any;
      let add = true;
      for (const tag of mod.tags) {
        if (tag.type === 'SlotNumber' || tag.type === 'InSlot') {
          if (tag.num !== slotNum) {
            add = false;
            break;
          }
        }
        for (const [k, v] of Object.entries(tag)) {
          if (typeof v === 'string') {
            tag[k] = v.replaceAll('{SlotName}', slotName)
              .replaceAll('{Hand}', slotNum === 1 ? 'MainHand' : 'OffHand')
              .replaceAll('{OtherSlotNum}', slotNum === 1 ? '2' : '1');
          }
        }
      }
      if (add) {
        mod.sourceSlot = slotName;
        modList.AddMod(mod);
      }
    }
    const craftedQuality = calcLocal(modList, 'Quality', 'BASE', 0n);
    if (craftedQuality !== this.craftedQuality) {
      if (!isNil(this.craftedQuality)) {
        this.quality = (this.quality ?? 0) - this.craftedQuality + craftedQuality;
      }
      this.craftedQuality = craftedQuality;
    }
    if (!isNil(this.quality)) {
      modList.NewMod('Multiplier:QualityOn' + slotName, 'BASE', this.quality, 'Quality');
    }
    if (!isNil(this.spiritValue)) {
      if (calcLocal(modList, 'NoSpirit', 'FLAG', 0n)) {
        this.spiritValue = undefined;
      } else {
        const spiritBase = this.base.spirit + calcLocal(modList, 'Spirit', 'BASE', 0n);
        const spiritInc = calcLocal(modList, 'Spirit', 'INC', 0n);
        this.spiritValue = round(spiritBase * (1 + spiritInc / 100));
      }
    }
    if (!isNil(this.charmLimit)) {
      this.charmLimit = this.base.charmLimit + calcLocal(modList, 'CharmLimit', 'BASE', 0n);
    }
    if (this.base.weapon) {
      const weapon = this.base.weapon;
      const weaponData: Record<string, any> = {};
      this.weaponData[slotNum! - 1] = weaponData;
      weaponData.type = this.base.type;
      weaponData.name = this.name;
      weaponData.AttackSpeedInc = calcLocal(modList, 'Speed', 'INC', ModFlag.Attack) + Math.floor(this.quality / 8 * calcLocal(modList, 'AlternateQualityLocalAttackSpeedPer8Quality', 'INC', 0n));
      weaponData.AttackRate = round(weapon.AttackRateBase * (1 + weaponData.AttackSpeedInc / 100), 2);
      weaponData.rangeBonus = calcLocal(modList, 'WeaponRange', 'BASE', 0n) + 10 * calcLocal(modList, 'WeaponRangeMetre', 'BASE', 0n) + Math.floor(this.quality / 10 * calcLocal(modList, 'AlternateQualityLocalWeaponRangePer10Quality', 'BASE', 0n));
      weaponData.range = weapon.Range + weaponData.rangeBonus;
      if (!isNil(weapon.ReloadTimeBase)) {
        weaponData.ReloadSpeedInc = calcLocal(modList, 'ReloadSpeed', 'INC', ModFlag.Attack) + weaponData.AttackSpeedInc;
        weaponData.ReloadTime = round(weapon.ReloadTimeBase / (1 + weaponData.ReloadSpeedInc / 100), 2);
      }
      const LocalIncEle = calcLocal(modList, 'LocalElementalDamage', 'INC', 0n);
      for (const dmgType of dmgTypeList) {
        let min = (weapon[dmgType + 'Min'] ?? 0) + calcLocal(modList, dmgType + 'Min', 'BASE', 0n);
        let max = (weapon[dmgType + 'Max'] ?? 0) + calcLocal(modList, dmgType + 'Max', 'BASE', 0n);
        if (dmgType === 'Physical') {
          const physInc = calcLocal(modList, 'PhysicalDamage', 'INC', 0n);
          let qualityScalar = this.quality;
          if (calcLocal(modList, 'AlternateQualityWeapon', 'BASE', 0n) > 0) {
            qualityScalar = 0;
          }
          min = round(min * (1 + physInc / 100) * (1 + qualityScalar / 100));
          max = round(max * (1 + physInc / 100) * (1 + qualityScalar / 100));
        } else if (dmgType !== 'Chaos') {
          const localInc = calcLocal(modList, 'Local' + dmgType + 'Damage', 'INC', 0n) + LocalIncEle;
          min = round(min * (1 + localInc / 100));
          max = round(max * (1 + localInc / 100));
        }
        if (min > 0 && max > 0) {
          weaponData[dmgType + 'Min'] = min;
          weaponData[dmgType + 'Max'] = max;
          const dps = (min + max) / 2 * weaponData.AttackRate;
          weaponData[dmgType + 'DPS'] = dps;
          if (dmgType !== 'Physical' && dmgType !== 'Chaos') {
            weaponData.ElementalDPS = (weaponData.ElementalDPS ?? 0) + dps;
          }
        }
      }
      weaponData.CritChance = round((weapon.CritChanceBase + calcLocal(modList, 'CritChance', 'BASE', 0n)) * (1 + (calcLocal(modList, 'CritChance', 'INC', 0n) + Math.floor(this.quality / 4 * calcLocal(modList, 'AlternateQualityLocalCritChancePer4Quality', 'INC', 0n))) / 100), 2);
      for (const value of modList.List(undefined, 'WeaponData')) {
        weaponData[value.key] = value.value;
      }
      const attackCondition = () => ({ type: 'Condition', var: slotNum === 1 ? 'MainHandAttack' : 'OffHandAttack' });
      for (const mod of modList.list) {
        // Convert accuracy, crit damage bonus, L/MGoH and PAD Leech modifiers to local
        if (
          ((mod.name === 'Accuracy' && mod.flags === 0n) || (mod.name === 'CritMultiplier' && mod.flags === 0n) || (mod.name === 'ImpaleChance' && mod.flags !== ModFlag.Spell)
          || ((mod.name === 'LifeOnHit' || mod.name === 'ManaOnHit') && mod.flags === ModFlag.Attack)
          || ((mod.name === 'PhysicalDamageLifeLeech' || mod.name === 'PhysicalDamageManaLeech') && mod.flags === ModFlag.Attack)
          ) && (mod.keywordFlags === 0n || mod.keywordFlags === KeywordFlag.Attack) && !mod.tags[0]) {
          mod.tags[0] = attackCondition();
        } else if ((mod.name === 'PoisonChance' || mod.name === 'BleedChance') && mod.flags !== ModFlag.Spell && (!mod.tags[0] || (mod.tags[0].type === 'Condition' && mod.tags[0].var === 'CriticalStrike' && !mod.tags[1]))) {
          mod.tags.push(attackCondition());
        }
      }
      weaponData.TotalDPS = 0;
      for (const dmgType of dmgTypeList) {
        weaponData.TotalDPS = weaponData.TotalDPS + (weaponData[dmgType + 'DPS'] ?? 0);
      }
    } else if (this.base.armour) {
      const armour = this.base.armour;
      const armourData = this.armourData;
      const armourBase = calcLocal(modList, 'Armour', 'BASE', 0n) + (armour.Armour ?? 0);
      const armourEvasionBase = calcLocal(modList, 'ArmourAndEvasion', 'BASE', 0n);
      const evasionBase = calcLocal(modList, 'Evasion', 'BASE', 0n) + (armour.Evasion ?? 0);
      const evasionEnergyShieldBase = calcLocal(modList, 'EvasionAndEnergyShield', 'BASE', 0n);
      const energyShieldBase = calcLocal(modList, 'EnergyShield', 'BASE', 0n) + (armour.EnergyShield ?? 0);
      const armourEnergyShieldBase = calcLocal(modList, 'ArmourAndEnergyShield', 'BASE', 0n);
      const wardBase = calcLocal(modList, 'Ward', 'BASE', 0n) + (armour.Ward ?? 0);
      const evasionPerLevel = calcLocal(modList, 'EvasionPerLevel', 'BASE', 0n);
      const energyShieldPerLevel = calcLocal(modList, 'EnergyShieldPerLevel', 'BASE', 0n);
      const wardPerLevel = calcLocal(modList, 'WardPerLevel', 'BASE', 0n);
      const armourInc = calcLocal(modList, 'Armour', 'INC', 0n);
      const armourEvasionInc = calcLocal(modList, 'ArmourAndEvasion', 'INC', 0n);
      const evasionInc = calcLocal(modList, 'Evasion', 'INC', 0n);
      const evasionEnergyShieldInc = calcLocal(modList, 'EvasionAndEnergyShield', 'INC', 0n);
      const energyShieldInc = calcLocal(modList, 'EnergyShield', 'INC', 0n);
      const wardInc = calcLocal(modList, 'Ward', 'INC', 0n);
      const armourEnergyShieldInc = calcLocal(modList, 'ArmourAndEnergyShield', 'INC', 0n);
      const defencesInc = calcLocal(modList, 'Defences', 'INC', 0n);
      let qualityScalar = this.quality;
      if (calcLocal(modList, 'AlternateQualityArmour', 'BASE', 0n) > 0) {
        qualityScalar = 0;
      }

      armourData.ArmourBase = armour.Armour ?? 0;
      armourData.Armour = round((armourBase + armourEvasionBase + armourEnergyShieldBase) * (1 + (armourInc + armourEvasionInc + armourEnergyShieldInc + defencesInc) / 100) * (1 + (qualityScalar / 100)));
      armourData.EvasionBase = armour.Evasion ?? 0;
      armourData.EvasionFlat = evasionBase + armourEvasionBase + evasionEnergyShieldBase;
      armourData.EvasionScale = (1 + (evasionInc + armourEvasionInc + evasionEnergyShieldInc + defencesInc) / 100) * (1 + (qualityScalar / 100));
      armourData.Evasion = round(armourData.EvasionFlat * armourData.EvasionScale);
      armourData.EnergyShieldBase = armour.EnergyShield ?? 0;
      armourData.EnergyShieldFlat = energyShieldBase + evasionEnergyShieldBase + armourEnergyShieldBase;
      armourData.EnergyShieldScale = (1 + (energyShieldInc + armourEnergyShieldInc + evasionEnergyShieldInc + defencesInc) / 100) * (1 + (qualityScalar / 100));
      armourData.EnergyShield = round(armourData.EnergyShieldFlat * armourData.EnergyShieldScale);
      armourData.WardBase = armour.Ward ?? 0;
      armourData.WardFlat = wardBase;
      armourData.WardScale = (1 + (wardInc + defencesInc) / 100) * (1 + (qualityScalar / 100));
      armourData.Ward = round(armourData.WardFlat * armourData.WardScale);
      armourData.EvasionPerLevel = evasionPerLevel;
      armourData.EnergyShieldPerLevel = energyShieldPerLevel;
      armourData.WardPerLevel = wardPerLevel;

      if (!isNil(armour.BlockChance)) {
        armourData.BlockChance = Math.floor((armour.BlockChance + calcLocal(modList, 'BlockChance', 'BASE', 0n)) * (1 + calcLocal(modList, 'BlockChance', 'INC', 0n) / 100));
      }
      if (!isNil(armour.MovementPenalty)) {
        modList.NewMod('MovementSpeed', 'BASE', -armour.MovementPenalty, this.modSource, { type: 'Condition', var: 'IgnoreMovementPenalties', neg: true });
      }
      for (const value of modList.List(undefined, 'ArmourData')) {
        armourData[value.key] = value.value;
        // An override such as "Has no Energy Shield" replaces the per-level part too
        delete armourData[value.key + 'PerLevel'];
      }
    } else if (this.base.flask) {
      const flask = this.base.flask;
      const flaskData = this.flaskData;
      const durationInc = calcLocal(modList, 'Duration', 'INC', 0n);
      const durationMore = calcLocal(modList, 'Duration', 'MORE', 0n);
      if (!isNil(flask.life) || !isNil(flask.mana)) {
        // Recovery flask
        flaskData.instantPerc = calcLocal(modList, 'FlaskInstantRecovery', 'BASE', 0n);
        const recoveryMod = (1 + calcLocal(modList, 'FlaskRecovery', 'INC', 0n) / 100) * calcLocal(modList, 'FlaskRecovery', 'MORE', 0n);
        const rateMod = 1 + calcLocal(modList, 'FlaskRecoveryRate', 'INC', 0n) / 100;
        flaskData.duration = round(flask.duration * (1 + durationInc / 100) / rateMod * durationMore, 1);
        if (!isNil(flask.life)) {
          flaskData.lifeBase = flask.life * (1 + this.quality / 100) * recoveryMod;
          flaskData.lifeInstant = flaskData.lifeBase * flaskData.instantPerc / 100;
          flaskData.lifeGradual = flaskData.lifeBase * (1 - flaskData.instantPerc / 100);
          flaskData.lifeTotal = flaskData.lifeInstant + flaskData.lifeGradual;
          flaskData.lifeAdditional = calcLocal(modList, 'FlaskAdditionalLifeRecovery', 'BASE', 0n);
          flaskData.lifeEffectNotRemoved = calcLocal(baseList, 'LifeFlaskEffectNotRemoved', 'FLAG', 0n);
        }
        if (!isNil(flask.mana)) {
          flaskData.manaBase = flask.mana * (1 + this.quality / 100) * recoveryMod;
          flaskData.manaInstant = flaskData.manaBase * flaskData.instantPerc / 100;
          flaskData.manaGradual = flaskData.manaBase * (1 - flaskData.instantPerc / 100);
          flaskData.manaTotal = flaskData.manaInstant + flaskData.manaGradual;
          flaskData.manaEffectNotRemoved = calcLocal(baseList, 'ManaFlaskEffectNotRemoved', 'FLAG', 0n);
        }
      }
      flaskData.chargesMax = (flask.chargesMax + calcLocal(modList, 'FlaskCharges', 'BASE', 0n)) * (1 + calcLocal(modList, 'FlaskCharges', 'INC', 0n) / 100);
      flaskData.chargesUsed = Math.floor(flask.chargesUsed * (1 + calcLocal(modList, 'FlaskChargesUsed', 'INC', 0n) / 100));
      flaskData.gainBase = calcLocal(modList, 'FlaskChargesGenerated', 'BASE', 0n);
      flaskData.gainInc = calcLocal(modList, 'FlaskChargesGained', 'INC', 0n);
      flaskData.gainMod = 1 + calcLocal(modList, 'FlaskChargeRecovery', 'INC', 0n) / 100;
      flaskData.effectInc = calcLocal(modList, 'FlaskEffect', 'INC', 0n) + calcLocal(modList, 'LocalEffect', 'INC', 0n);
      for (const value of modList.List(undefined, 'FlaskData')) {
        flaskData[value.key] = value.value;
      }
    } else if (this.base.charm) {
      const charm = this.base.charm;
      const charmData = this.charmData;
      const durationInc = calcLocal(modList, 'Duration', 'INC', 0n);
      const durationMore = calcLocal(modList, 'Duration', 'MORE', 0n);
      charmData.duration = round(charm.duration * (1 + durationInc / 100) * (1 + this.quality / 100) * durationMore, 1);
      charmData.chargesMax = (charm.chargesMax + calcLocal(modList, 'FlaskCharges', 'BASE', 0n)) * (1 + calcLocal(modList, 'FlaskCharges', 'INC', 0n) / 100);
      charmData.chargesUsed = Math.floor(charm.chargesUsed * (1 + calcLocal(modList, 'FlaskChargesUsed', 'INC', 0n) / 100));
      charmData.gainBase = calcLocal(modList, 'FlaskChargesGenerated', 'BASE', 0n);
      charmData.gainInc = calcLocal(modList, 'FlaskChargesGained', 'INC', 0n);
      charmData.gainMod = 1 + calcLocal(modList, 'FlaskChargeRecovery', 'INC', 0n) / 100;
      charmData.effectInc = calcLocal(modList, 'CharmEffect', 'INC', 0n) + calcLocal(modList, 'LocalEffect', 'INC', 0n);
      for (const value of modList.List(undefined, 'CharmData')) {
        charmData[value.key] = value.value;
      }
    } else if (this.type === 'Jewel') {
      if (this.name.includes('Grand Spectrum')) {
        const spectrumMod = createMod('Multiplier:GrandSpectrum', 'BASE', 1, this.name);
        modList.AddMod(spectrumMod);
        modList.NewMod('MinionModifier', 'LIST', { mod: spectrumMod }, this.name);
      }

      const jewelData = this.jewelData;
      // Rebuild the list from scratch: jewelData is only cleared when the item is reparsed,
      // while this runs again whenever the slot mod list is rebuilt (see GetActiveModListForSlotNum),
      // so appending would apply the jewel's radius functions once more on every rebuild
      let funcList: any[] | undefined;
      for (const func of modList.List(undefined, 'JewelFunc')) {
        funcList = funcList ?? [];
        funcList.push(func);
      }
      jewelData.funcList = funcList;
      for (const value of modList.List(undefined, 'JewelData')) {
        jewelData[value.key] = value.value;
      }
      for (const className of modList.List(undefined, 'AlternateClassStart')) {
        jewelData.alternateClassStart = className;
      }
      // Lua tests the list first, but a list is always true there
      jewelData.fromNothingKeystones = {};
      for (const value of modList.List(undefined, 'FromNothingKeystones')) {
        jewelData.fromNothingKeystones[value.key] = value.value;
      }
      if (this.clusterJewel) {
        jewelData.clusterJewelNotables = [];
        for (const name of modList.List(undefined, 'ClusterJewelNotable')) {
          jewelData.clusterJewelNotables.push(name);
        }
        jewelData.clusterJewelAddedMods = [];
        for (const line of modList.List(undefined, 'AddToClusterJewelNode')) {
          jewelData.clusterJewelAddedMods.push(line);
        }

        // Small and Medium Curse Cluster Jewel passive mods are parsed the same so the medium cluster data overwrites small and the skills differ
        // This changes small curse clusters to have the correct clusterJewelSkill so it passes validation below and works as expected in the tree
        if (jewelData.clusterJewelSkill === 'affliction_curse_effect' && !isNil(jewelData.clusterJewelNodeCount) && jewelData.clusterJewelNodeCount < 4) {
          jewelData.clusterJewelSkill = 'affliction_curse_effect_small';
        }

        // Validation
        if (!isNil(jewelData.clusterJewelNodeCount)) {
          jewelData.clusterJewelNodeCount = Math.min(Math.max(jewelData.clusterJewelNodeCount, this.clusterJewel.minNodes), this.clusterJewel.maxNodes);
        }
        if (jewelData.clusterJewelSkill && !this.clusterJewel.skills[jewelData.clusterJewelSkill]) {
          jewelData.clusterJewelSkill = undefined;
        }
        jewelData.clusterJewelValid = jewelData.clusterJewelKeystone
          || ((jewelData.clusterJewelSkill || jewelData.clusterJewelSmallsAreNothingness) && !isNil(jewelData.clusterJewelNodeCount))
          || (!isNil(jewelData.clusterJewelSocketCountOverride) && !isNil(jewelData.clusterJewelNothingnessCount));
      }
    }
    return modList.list.slice();
  }

  BuildModListsForSlots(baseList: ModList) {
    if (this.base.weapon || this.base.type === 'Wand' || this.base.type === 'Sceptre' || this.base.type === 'Staff' || this.type === 'Ring') {
      this.slotModList = [];
      for (let i = 1; i <= (this.type === 'Ring' ? 3 : 2); i++) {
        this.slotModList[i - 1] = this.BuildModListForSlotNum(baseList, i);
      }
    } else {
      this.modList = this.BuildModListForSlotNum(baseList);
    }
  }

  // Build lists of modifiers for each slot the item can occupy
  BuildModList() {
    if (!this.base) {
      return;
    }
    const baseList = new ModList();
    if (this.base.weapon) {
      this.weaponData = [];
    } else if (this.base.armour) {
      this.armourData = this.armourData ?? {};
    } else if (this.base.flask) {
      this.flaskData = {};
      this.buffModList = [];
    } else if (this.base.charm) {
      this.charmData = {};
      this.buffModList = [];
    } else if (this.type === 'Jewel') {
      this.jewelData = {};
    }
    this.baseModList = baseList;
    this.rangeLineList = [];
    this.modSource = 'Item:' + (this.id ?? -1) + ':' + this.name;
    for (const modLine of this.buffModLines) {
      if (isNil(modLine.extra) && this.CheckModLineVariant(modLine)) {
        for (const mod of modLine.modList) {
          mod.source = this.modSource;
          this.buffModList.push(mod);
        }
      }
    }
    // Ranges of affix lines are set with the crafting controls instead of the range list
    const processModLine = (modLine: ModLine, isAffixLine?: boolean) => {
      modLine.bondedModList = undefined;
      if (modLine.disabled) {
        return;
      }
      const variantCount = this.GetModLineVariantCount(modLine);
      if (variantCount > 0) {
        // special section for variant over-ride of pre-modifier item parameters
        if (modLine.line.includes('Requires Class')) {
          this.classRestriction = modLine.line.replace(/{variant:([\d,]+)}/g, '').match(/Requires Class ([^]+)/)?.[1];
        }
        if (!isNil(modLine.socketedAugmentTypeOverride)) {
          this.socketedAugmentTypeOverride = modLine.socketedAugmentTypeOverride;
        } else if (!isNil(modLine.socketedSoulCoreType)) {
          this.socketedSoulCoreTypes[modLine.socketedSoulCoreType] = true;
        }
        // handle understood modifier variable properties
        if (isNil(modLine.extra)) {
          let targetList = baseList;
          if (modLine.bonded) {
            modLine.bondedModList = new ModList();
            targetList = modLine.bondedModList;
          }
          const rangedModList = getRangedModList(this, modLine);
          if (rangedModList) {
            modLine.modList = rangedModList;
            if (!isAffixLine) {
              this.rangeLineList.push(modLine);
            }
          }
          for (const mod of modLine.modList) {
            for (let n = 1; n <= variantCount; n++) {
              targetList.AddMod(setSource(mod, this.modSource));
            }
          }
          if (modLine.modTags && modLine.modTags.length > 0) {
            this.hasModTags = true;
          }
        }
      }
    };
    this.socketedAugmentTypeOverride = undefined;
    this.socketedSoulCoreTypes = {};
    for (const modLine of this.enchantModLines) {
      processModLine(modLine);
    }
    for (const modLine of this.runeModLines) {
      processModLine(modLine);
    }
    for (const modLine of this.classRequirementModLines) {
      processModLine(modLine);
    }
    const displaySkills = data.characterSkillDisplayMods[this.base.type];
    const implicitSkill = displaySkills ? itemLib.getImplicitDisplaySkill(this, displaySkills)[0] : undefined;
    for (const modLine of this.implicitModLines) {
      if (!implicitSkill || displaySkills[modLine.line.toLowerCase()] !== implicitSkill) {
        processModLine(modLine);
      }
    }
    for (const modLine of this.explicitModLines) {
      processModLine(modLine, this.crafted && !modLine.custom);
    }
    this.socketedIdolsUseBondedModifiers = calcLocal(baseList, 'SocketedIdolsUseBondedModifiers', 'FLAG', 0n);
    this.socketedSoulCoreEffectModifier = calcLocal(baseList, 'SocketedSoulCoreEffect', 'INC', 0n) / 100;
    this.socketedRuneEffectModifier = calcLocal(baseList, 'SocketedRuneEffect', 'INC', 0n) / 100;
    this.socketedAugmentItemEffectModifier = calcLocal(baseList, 'SocketedAugmentItemEffect', 'INC', 0n) / 100;
    if (this.runeModLines[0]) {
      this.ApplySocketedRuneDisplayScalars();
    }
    for (const modLine of this.runeModLines) {
      let effectModifier = this.socketedAugmentItemEffectModifier ?? 0;
      if (modLine.augmentType === 'SoulCore') {
        effectModifier = effectModifier + this.socketedSoulCoreEffectModifier;
      } else if (modLine.augmentType === 'Rune') {
        effectModifier = effectModifier + this.socketedRuneEffectModifier;
      }
      const targetList: ModList = (modLine.bonded && modLine.bondedModList) || baseList;
      if (effectModifier !== 0 && this.CheckModLineVariant(modLine) && isNil(modLine.extra) && !modLine.socketedRuneEffectAlreadyApplied) {
        for (const mod of modLine.modList) {
          targetList.ScaleAddMod(mod, effectModifier);
        }
      }
    }
    this.grantedSkills = [];
    const skillVariants: Record<string, string> = {};
    for (const variant of baseList.List(undefined, 'ExtraSkillVariant')) {
      skillVariants[variant.skillId] = variant.variantId;
    }
    // Storm Caster has two granted effects with the same display name. Imported
    // belts without a variant selector can be identified by the paired immunity.
    if (this.title === 'Byrnabas') {
      const element = this.variantList ? this.variantList[this.variantGroupSelections[1] - 1] : undefined;
      const cold = baseList.Flag(undefined, 'ChillImmune');
      const lightning = baseList.Flag(undefined, 'ShockImmune');
      if (element === 'Cold' || (!element && cold && !lightning)) {
        skillVariants.ByrnabasTornadoLightningPlayer = 'ByrnabasTornadoColdPlayer';
      } else if (element === 'Lightning' || (!element && lightning && !cold)) {
        skillVariants.ByrnabasTornadoColdPlayer = 'ByrnabasTornadoLightningPlayer';
      }
    }
    for (const skill of baseList.List(undefined, 'ExtraSkill')) {
      if (skill.name !== 'Unknown') {
        // Preserve explicit levels while resolving ambiguous names such as Parry by item type.
        const effect = displaySkills ? data.skills[skill.skillId] : undefined;
        const display = effect ? displaySkills['grants skill: ' + effect.name.toLowerCase()] : undefined;
        const skillId = skillVariants[skill.skillId] ?? display?.gem?.grantedEffectId ?? skill.skillId;
        this.grantedSkills.push({
          skillId,
          legacySkillId: display && skillId !== skill.skillId ? skill.skillId : undefined,
          level: skill.level,
          noSupports: skill.noSupports,
          noReservation: this.base.grantedSkillsHaveNoReservation || undefined,
          source: this.modSource,
          triggered: skill.triggered,
          useDefaultCurseStats: skill.useDefaultCurseStats,
          triggerChance: skill.triggerChance,
        });
      }
    }
    // Sekhema's Resolve
    if (baseList.Flag(undefined, 'JewelSocketRestriction')) {
      this.canSocketJewelBase = {};
      this.canSocketJewelBase['Diamond'] = calcLocal(baseList, 'CanSocketJewelBaseDiamond', 'FLAG', 0n);
      this.canSocketJewelBase['Sapphire'] = calcLocal(baseList, 'CanSocketJewelBaseSapphire', 'FLAG', 0n);
      this.canSocketJewelBase['Emerald'] = calcLocal(baseList, 'CanSocketJewelBaseEmerald', 'FLAG', 0n);
      this.canSocketJewelBase['Ruby'] = calcLocal(baseList, 'CanSocketJewelBaseRuby', 'FLAG', 0n);
    }

    if (this.name === 'Tabula Rasa, Simple Robe' || this.name === 'Skin of the Loyal, Simple Robe' || this.name === 'Skin of the Lords, Simple Robe' || this.name === 'The Apostate, Cabalist Regalia') {
      // Hack to remove the energy shield and base int requirement
      baseList.NewMod('ArmourData', 'LIST', { key: 'EnergyShield', value: 0 });
      this.requirements.int = 0;
    }
    if (this.name === "Geofri's Sanctuary, Revered Vestments") {
      baseList.NewMod('ArmourData', 'LIST', { key: 'EnergyShield', value: 0 });
    }
    const requirements = this.requirements;
    if (calcLocal(baseList, 'NoAttributeRequirements', 'FLAG', 0n)) {
      requirements.strMod = 0;
      requirements.dexMod = 0;
      requirements.intMod = 0;
    } else if (calcLocal(baseList, 'AttributeRequirementsConverted', 'FLAG', 0n)) {
      const strConversion = calcLocal(baseList, 'AttributeRequirementsConvertedToStrength', 'BASE', 0n) / 100;
      const dexConversion = calcLocal(baseList, 'AttributeRequirementsConvertedToDexterity', 'BASE', 0n) / 100;
      const intConversion = calcLocal(baseList, 'AttributeRequirementsConvertedToIntelligence', 'BASE', 0n) / 100;
      requirements.intBase = intConversion * (requirements.str + requirements.dex) + (requirements.int + calcLocal(baseList, 'IntRequirement', 'BASE', 0n)) - requirements.int * (strConversion + dexConversion);
      requirements.intMod = Math.floor(requirements.intBase * (1 + calcLocal(baseList, 'IntRequirement', 'INC', 0n) / 100));
      requirements.dexBase = dexConversion * (requirements.str + requirements.int) + (requirements.dex + calcLocal(baseList, 'DexRequirement', 'BASE', 0n)) - requirements.dex * (strConversion + intConversion);
      requirements.dexMod = Math.floor(requirements.dexBase * (1 + calcLocal(baseList, 'DexRequirement', 'INC', 0n) / 100));
      requirements.strBase = strConversion * (requirements.int + requirements.dex) + (requirements.str + calcLocal(baseList, 'StrRequirement', 'BASE', 0n)) - requirements.str * (dexConversion + intConversion);
      requirements.strMod = Math.floor(requirements.strBase * (1 + calcLocal(baseList, 'StrRequirement', 'INC', 0n) / 100));
    } else {
      requirements.strMod = Math.floor((requirements.str + calcLocal(baseList, 'StrRequirement', 'BASE', 0n)) * (1 + calcLocal(baseList, 'StrRequirement', 'INC', 0n) / 100));
      requirements.dexMod = Math.floor((requirements.dex + calcLocal(baseList, 'DexRequirement', 'BASE', 0n)) * (1 + calcLocal(baseList, 'DexRequirement', 'INC', 0n) / 100));
      requirements.intMod = Math.floor((requirements.int + calcLocal(baseList, 'IntRequirement', 'BASE', 0n)) * (1 + calcLocal(baseList, 'IntRequirement', 'INC', 0n) / 100));
    }
    // Some variants grant sockets without a Sockets line. Preserve actual counts on imports.
    const socketCount = calcLocal(baseList, 'SocketCount', 'BASE', 0n);
    if (this.itemSocketCount === 0 && socketCount > 0) {
      this.inferredSocketCount = Math.min(socketCount, 6);
      this.itemSocketCount = this.inferredSocketCount;
    }
    if (this.itemSocketCount > 0) {
      // Ensure that there are the correct number of augment sockets present
      const newSockets: { group: number }[] = [];
      let group = 0;
      for (let i = 1; i <= this.itemSocketCount; i++) {
        group = group + 1;
        newSockets.push({ group });
      }
      this.sockets = newSockets;
    }
    this.socketedJewelEffectModifier = 1 + calcLocal(baseList, 'SocketedJewelEffect', 'INC', 0n) / 100;
    this.BuildModListsForSlots(baseList);
    this.activeBondedState = undefined;
  }
}

/** Puts a line before the first one with a higher order, or at the end. */
function insertByOrder(modLines: ModLine[], modLine: ModLine, order: number) {
  const at = modLines.findIndex((other) => other.order > order);
  modLines.splice(at < 0 ? modLines.length : at, 0, modLine);
}

// Calculate local modifiers, and removes them from the modifier list
// To be considered local, a modifier must be an exact flag match, and cannot have any tags (e.g. conditions, multipliers)
// Only the InSlot tag is allowed (for Adds x to x X Damage in X Hand modifiers)
export function calcLocal(modList: ModList, name: string, type: ModType, flags: bigint): any {
  let result: any;
  if (type === 'FLAG') {
    result = false;
  } else if (type === 'MORE') {
    result = 1;
  } else {
    result = 0;
  }
  const list = modList.list;
  let i = 0;
  while (list[i]) {
    const mod = list[i];
    if (mod.name === name && mod.type === type && mod.flags === flags && mod.keywordFlags === 0n && (!mod.tags[0] || mod.tags[0].type === 'InSlot')) {
      if (type === 'FLAG') {
        result = result || mod.value;
      // convert MORE to times multiplier, e.g. 50% more = 1.5x, result = 1.5
      } else if (type === 'MORE') {
        result = result * ((100 + mod.value) / 100);
      } else {
        result = result + mod.value;
      }
      list.splice(i, 1);
    } else {
      i = i + 1;
    }
  }
  return result;
}

export function getRangedModList(_item: Item, modLine: ModLine): Mod[] | undefined {
  if (isNil(modLine.range) || !/\((-?\d+\.?\d*)-(-?\d+\.?\d*)\)/.test(modLine.line)) {
    return undefined;
  }
  const line = itemLib.applyRange(modLine.line.replace(/\n/g, ' '), modLine.range, modLine.valueScalar, modLine.corruptedRange);
  const [list, extra] = parseMod(line) as any;
  if (itemLib.isZeroValueLine(line)) {
    return [];
  }
  return isNil(extra) ? list ?? undefined : undefined;
}
