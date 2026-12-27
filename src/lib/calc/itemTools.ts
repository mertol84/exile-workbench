// Path of Building's Modules/ItemTools.lua (lines 1-701), commit cce19dded62c, carried over to TypeScript.
// Ids that Lua writes into saved items (versions, variants, base choices) keep counting from 1; positions in arrays count from 0.
import { alwaysPositiveRound, colorCodes, copyTable, floorSymmetric, round, roundSymmetric } from './common.ts';
import { data } from './data.ts';
import { parseMod } from './modParser/index.ts';

/** The few fields of Path of Building's `main` object that items read. The unique database is filled in by whoever loads it. */
export const main: { defaultItemAffixQuality: number; defaultItemQuality: number; notSupportedModTooltips: boolean; notSupportedTooltipText: string; uniqueDB?: { list: Record<string, any> }; [key: string]: any } = {
  defaultItemAffixQuality: 0.5,
  defaultItemQuality: 20,
  notSupportedModTooltips: true,
  notSupportedTooltipText: ' ^8(Not supported in PoB yet)',
};

/** Lua's tostring on a number, which is C's "%.14g". */
export function luaTostring(value: any): string {
  if (typeof value !== 'number') return String(value);
  if (Number.isNaN(value)) return 'nan';
  if (!Number.isFinite(value)) return value > 0 ? 'inf' : '-inf';
  if (value === 0) return Object.is(value, -0) ? '-0' : '0';
  const [mantissa, exp] = value.toExponential(13).split('e');
  const e = Number(exp);
  if (e < -4 || e >= 14) {
    const short = mantissa.includes('.') ? mantissa.replace(/\.?0+$/, '') : mantissa;
    return `${short}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  }
  const fixed = value.toFixed(13 - e);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

/** Lua's tonumber: undefined, not NaN, for text that is no number. */
export function luaTonumber(value: any): number | undefined {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isNaN(n) ? undefined : n;
}

/** string.format("%.<dec>f", value) */
const formatFixed = (value: number, dec: number) => (Object.is(value, -0) ? '-' : '') + value.toFixed(dec);

/** The array part of a table that also has named fields, such as the lines of an affix in data.itemMods. */
export function arrayPart(t: any): any[] {
  if (t === undefined || t === null) return [];
  if (Array.isArray(t)) return t;
  if (Array.isArray(t.lines)) return t.lines;
  const out: any[] = [];
  for (let i = 1; t[i] !== undefined && t[i] !== null; i++) out.push(t[i]);
  return out;
}

function getCharacterMeleeSkillClass(item: any): string {
  const base = item && item.base;
  if (base && base.type === 'Buckler') {
    return 'Buckler';
  } else if (base && base.type === 'Targe') {
    return 'Targe';
  } else if (base && base.type === 'Crest Shield') {
    return 'CrestShield';
  } else if (base && base.type === 'Tower Shield') {
    return 'TowerShield';
  } else if (base && base.type === 'Quarterstaff') {
    return 'Warstaff';
  } else if (base && base.type === 'Trap') {
    // CharacterMeleeSkills uses the game's item class ID for traps.
    return 'TrapTool';
  } else if (base && base.weapon) {
    return base.subType ?? base.type;
  }
  return 'Unarmed';
}

function getDisplaySkill(item: any): [display?: any, disabled?: any, granted?: boolean] {
  const skills = item && item.base && (data as any).characterSkillDisplayMods[item.base.type];
  if (!skills) return [];
  // Keep a distinct implicit, but never add the same skill twice or infer a
  // missing base grant when a custom item already supplies a replacement.
  const [implicit, disabled] = itemLib.getImplicitDisplaySkill(item, skills);
  for (const skill of item.grantedSkills) {
    const effect = (data as any).skills[skill.skillId];
    const display = effect && skills['grants skill: ' + effect.name.toLowerCase()];
    if (display && (!implicit || display === implicit)) {
      return [display, true, true];
    }
  }
  if (implicit) return [implicit, disabled];
  // Imports and saved items may omit the built-in skill.
  for (const line of item.base.implicitLines) {
    const display = skills[line.toLowerCase()];
    if (display) return [display];
  }
  return [];
}

const noDefaultSkills: any[] = [];

// Never edit the shared lists from CharacterMeleeSkills. A display mod can
// suppress a disabled grant or add a skill specific to an individual base.
function applyDisplaySkill(skills: any[], display: any, disabled: any): any[] {
  if (!display.gem) return skills;
  if (disabled) {
    const index = skills.indexOf(display.gem);
    if (index >= 0) {
      skills = skills.slice();
      skills.splice(index, 1);
    }
  } else if (!display.fromWeaponPair) {
    skills = skills.slice();
    skills.push(display.gem);
  }
  return skills;
}

const runeforgedPrefixes = ['Runeforged', 'Runemastered', "Runefather's"];

const implicitLinesOf = (base: any): string[] => (base.implicit ?? '').match(/[^\n]+/g) ?? [];

function addRuneforgingBaseMappings(item: any, bases: any[]) {
  // Older records can omit the current variant's base tag and rely on the header.
  // Make that fallback explicit so switching back from a crafted base is stable.
  const currentBaseLine = item.baseLines[item.baseName];
  if (item.variantList && !item.UsesVersionedOrGroupedVariants() && currentBaseLine.variantList) {
    for (let variantId = 1; variantId <= item.variantList.length; variantId++) {
      let hasBase = false;
      for (const baseLine of Object.values<any>(item.baseLines)) {
        if (!baseLine.variantList || baseLine.variantList[variantId]) {
          hasBase = true;
          break;
        }
      }
      if (!hasBase) {
        currentBaseLine.variantList[variantId] = true;
      }
    }
  }
  for (const baseLine of Object.values<any>(item.baseLines)) {
    baseLine.baseVariantList = { 1: true };
  }
  item.baseList = [];
  item.baseTypeIds = {};
  for (let baseId = 1; baseId <= bases.length; baseId++) {
    const base = bases[baseId - 1];
    item.baseList.push(base.variantName);
    item.baseTypeIds[baseId] = base.base.id;
    if (baseId > 1) {
      // Same name crafts share one base line. Parsing resolves them from their implicits
      item.baseLines[base.name] = item.baseLines[base.name] ?? { line: base.name, baseVariantList: {} };
      item.baseLines[base.name].baseVariantList[baseId] = true;
    }
  }
}

function addRuneforgingImplicits(item: any, bases: any[]) {
  const originalBaseImplicits: Record<string, boolean> = {};
  for (const line of implicitLinesOf(item.base)) {
    originalBaseImplicits[line] = true;
  }
  // A legacy implicit can match a craft that still needs the line on newer versions.
  // An empty set means the item already supplies it on every version.
  const missingVersions: Record<string, Record<number, boolean>> = {};
  for (const modLine of item.implicitModLines) {
    let missing = missingVersions[modLine.line];
    if (!modLine.versionList) {
      missingVersions[modLine.line] = {};
    } else {
      if (!missing) {
        missing = {};
        for (let version = 1; version <= item.versionList.length; version++) {
          missing[version] = true;
        }
        missingVersions[modLine.line] = missing;
      }
      for (const version of Object.keys(modLine.versionList)) {
        delete missing[Number(version)];
      }
    }
  }
  // Only update original lines below, not the crafted implicits appended here.
  const originalImplicitCount = item.implicitModLines.length;
  for (let baseId = 2; baseId <= bases.length; baseId++) {
    const baseData = bases[baseId - 1].base;
    const craftImplicits: Record<string, boolean> = {};
    let implicitIndex = 0;
    for (const line of implicitLinesOf(baseData)) {
      implicitIndex += 1;
      craftImplicits[line] = true;
      // Add only new base implicits; keep existing unique overrides intact.
      const versions = missingVersions[line];
      if (!originalBaseImplicits[line] && (!versions || Object.keys(versions).length > 0)) {
        item.implicitModLines.push({
          line,
          versionList: versions,
          range: 1,
          modTags: baseData.implicitModTypes ? baseData.implicitModTypes[implicitIndex - 1] : undefined,
          baseVariantList: { [baseId]: true },
        });
      }
    }
    // Original base implicits apply only to choices that still include them.
    // Other unique implicits retain their existing selection tags and rolls.
    for (let modIndex = 0; modIndex < originalImplicitCount; modIndex++) {
      const modLine = item.implicitModLines[modIndex];
      if (originalBaseImplicits[modLine.line]) {
        modLine.baseVariantList = modLine.baseVariantList ?? { 1: true };
        if (craftImplicits[modLine.line]) modLine.baseVariantList[baseId] = true;
        else delete modLine.baseVariantList[baseId];
      }
    }
  }
}

const antonyms: Record<string, string> = {
  increased: 'reduced',
  reduced: 'increased',
  more: 'less',
  less: 'more',
};

function antonymFunc(_match: string, num: string, word: string): string {
  const antonym = Object.hasOwn(antonyms, word) ? antonyms[word] : undefined;
  return antonym ? num + ' ' + antonym : '-' + num + ' ' + word;
}

/** string.gsub with a limit on the number of replacements. No limit when n is undefined. */
function gsubLimit(input: string, pattern: RegExp, replace: (...captures: string[]) => string, n?: number): string {
  let count = 0;
  return input.replace(pattern, (match, ...args) => {
    if (n !== undefined && count >= n) return match;
    count++;
    return replace(...args);
  });
}

function replaceNthInstance(input: string, pattern: string, replacement: string, n: number): string {
  let count = 0;
  return input.replaceAll(pattern, (match) => {
    count = count + 1;
    if (count === n) {
      return replacement;
    } else {
      return match;
    }
  });
}

const scalabilityKey = (line: string) => line.replaceAll('+#', '#');
const scalabilityOf = (key: string): any[] | undefined => (Object.hasOwn((data as any).modScalability, key) ? (data as any).modScalability[key] : undefined);

// check combinations recursively largest to smallest. The indices count from 1, as in Lua.
function checkSubstitutionCombinations(i: number, numSubstitutions: number, indices: number[], line: string, values: string[]): [string, string[]] | undefined {
  if (indices.length === numSubstitutions) {
    let modifiedLine = line;
    let substituted = 0;
    for (const i of indices) {
      modifiedLine = replaceNthInstance(modifiedLine, '#', values[i - 1], i - substituted);
      substituted = substituted + 1;
    }

    // Check if the modified line matches any scalability data
    const key = scalabilityKey(modifiedLine);
    if (scalabilityOf(key)) {
      // Return modified line and remaining values (those not substituted)
      const remainingValues: string[] = [];
      const used: Record<number, boolean> = {};
      for (const index of indices) {
        used[index] = true;
      }
      values.forEach((value, i) => {
        if (!used[i + 1]) {
          remainingValues.push(value);
        }
      });
      return [modifiedLine, remainingValues];
    }
    return undefined;
  }
  for (let j = i; j <= values.length; j++) {
    indices.push(j);
    const found = checkSubstitutionCombinations(j + 1, numSubstitutions, indices, line, values);
    if (found) {
      return found;
    }
    indices.pop();
  }
  return undefined;
}

/** What each display format divides by, and how many decimals it shows. */
const formatPrecision: Record<string, [precision: number, displayPrecision?: number, ifRequired?: boolean]> = {
  divide_by_two_0dp: [2, 0, true],
  divide_by_three: [3],
  divide_by_four: [4],
  divide_by_five: [5],
  divide_by_six: [6],
  divide_by_ten_0dp: [10, 0],
  divide_by_ten_1dp: [10, 1],
  divide_by_ten_1dp_if_required: [10, 1, true],
  divide_by_twelve: [12],
  divide_by_fifteen_0dp: [15, 0],
  divide_by_twenty: [20],
  divide_by_twenty_then_double_0dp: [10, 0], // might be incorrect?
  divide_by_one_hundred: [100],
  divide_by_one_hundred_and_negate: [100],
  divide_by_one_hundred_0dp: [100, 0],
  divide_by_one_hundred_1dp: [100, 1],
  divide_by_one_hundred_2dp: [100, 2],
  divide_by_one_hundred_2dp_if_required: [100, 2, true],
  divide_by_one_thousand: [1000],
  divide_by_ten_thousand_1dp: [10000, 1],
  per_minute_to_per_second: [60],
  per_minute_to_per_second_0dp: [60, 0],
  per_minute_to_per_second_1dp: [60, 1],
  per_minute_to_per_second_2dp: [60, 2],
  per_minute_to_per_second_2dp_if_required: [60, 2, true],
  milliseconds_to_seconds: [1000],
  milliseconds_to_seconds_halved: [1000],
  milliseconds_to_seconds_0dp: [1000, 0],
  milliseconds_to_seconds_1dp: [1000, 1],
  milliseconds_to_seconds_2dp: [1000, 2],
  locations_to_metres: [10, 1],
  milliseconds_to_seconds_2dp_if_required: [1000, 2, true],
  deciseconds_to_seconds: [10],
};

export const itemLib = {
  // The weapon set owns one implicit. Additional distinct grants stay on the item.
  getImplicitDisplaySkill(item: any, skills: any): [display?: any, disabled?: any] {
    for (const modLine of item.implicitModLines) {
      const display = skills[modLine.line.toLowerCase()];
      if (display && item.CheckModLineVariant(modLine)) {
        return [display, modLine.disabled];
      }
    }
    return [];
  },

  // A specific weapon pair replaces the main-hand fallback. The off-hand skill is independent.
  getDefaultSkills(mainItem: any, offItem: any): [mainSkills: any[], offSkills: any[], mainDisplay: any, offDisplay: any] {
    const d = data as any;
    const mainType = getCharacterMeleeSkillClass(mainItem);
    const offType = getCharacterMeleeSkillClass(offItem);
    const skills = d.characterMeleeSkills[mainType];
    let mainSkills: any[] = (skills && (skills[offType] ?? skills.Any)) ?? noDefaultSkills;
    let offSkills: any[] = d.characterMeleeSkills.Any[offType] ?? noDefaultSkills;
    const [mainDisplay, mainDisabled, mainGranted] = getDisplaySkill(mainItem);
    const [offDisplay, offDisabled] = getDisplaySkill(offItem);
    if (mainDisplay && (!mainDisplay.offHandOnly || mainGranted)) {
      mainSkills = applyDisplaySkill(mainSkills, mainDisplay, mainDisabled);
    }
    if (offItem && offItem.base.tags.shield) {
      // Legacy and runemastered shields can override their class's grant.
      if (!offDisplay || offDisabled) {
        offSkills = noDefaultSkills;
      } else if (offDisplay.gem !== offSkills[0]) {
        offSkills = [offDisplay.gem];
      }
    } else if (offDisplay) {
      // Dual-wield skills can belong to the main-hand pair despite appearing on the off hand.
      if (offDisplay.offHandOnly && offDisplay.fromWeaponPair && mainSkills.includes(offDisplay.gem)) {
        mainSkills = applyDisplaySkill(mainSkills, offDisplay, offDisabled);
      } else {
        offSkills = applyDisplaySkill(offSkills, offDisplay, offDisabled);
      }
    }
    return [mainSkills, offSkills, mainDisplay, offDisplay];
  },

  getRuneforgedPrefix(baseName: string): string | undefined {
    for (const prefix of runeforgedPrefixes) {
      if (baseName.startsWith(prefix + ' ')) {
        return prefix;
      }
    }
    return undefined;
  },

  // Add database crafting choices without discarding legacy bases or unique implicits.
  addRuneforgingBaseVariants(item: any) {
    const d = data as any;
    if (item.rarity !== 'UNIQUE' || !item.base || (item.baseList && item.baseList.length > 0)) {
      return;
    }
    // Choice 1 always represents the original item, including its legacy bases.
    const bases: any[] = [{ name: item.baseName, base: item.base, variantName: 'Regular Base' }];
    const seenBases: Record<string, boolean> = { [item.base.id]: true };
    const craftBases: any[] = [];
    for (const craft of d.runeforgingCrafts[item.baseName] ?? []) {
      const base = d.itemBases[craft.baseTypeId];
      if (base && !seenBases[base.id]) {
        seenBases[base.id] = true;
        craftBases.push(base);
      }
    }
    for (const base of craftBases) {
      let variantName = itemLib.getRuneforgedPrefix(base.name) ?? base.name;
      const sameName: any[] = [];
      for (const other of craftBases) {
        if (other.name === base.name) {
          sameName.push(other);
        }
      }
      if (sameName.length > 1) {
        variantName = variantName + ': ' + d.getItemBaseDistinction(base, sameName);
      }
      bases.push({ name: base.name, base, variantName });
    }
    if (bases.length === 1) {
      return;
    }

    addRuneforgingBaseMappings(item, bases);
    addRuneforgingImplicits(item, bases);
    item.selectedBase = 1;
    item.BuildAndParseRaw();
  },

  // Apply a value scalar to the first n of any numbers present
  applyValueScalar(line: string, valueScalar?: number, baseValueScalar?: number, numbers?: number, precision?: number): string {
    if (typeof valueScalar !== 'number') {
      valueScalar = 1;
    }
    const scalar = valueScalar;
    if (scalar !== 1 || (baseValueScalar !== undefined && baseValueScalar !== 1)) {
      if (precision !== undefined) {
        return gsubLimit(line, /(\d+\.?\d*)/g, (num) => {
          const power = 10 ** precision;
          let numVal = Number(num);
          if (baseValueScalar !== undefined) {
            numVal = round(numVal * baseValueScalar * power) / power;
          }
          numVal = Math.floor(numVal * scalar * power) / power;
          return luaTostring(numVal);
        }, numbers);
      } else {
        return gsubLimit(line, /(\d+)([^.])/g, (num, suffix) => {
          let numVal = Number(num);
          if (baseValueScalar !== undefined) {
            numVal = round(Number(num) * baseValueScalar);
          }
          numVal = Math.floor(numVal * scalar + 0.001);
          return luaTostring(numVal) + suffix;
        }, numbers);
      }
    }
    return line;
  },

  // precision is express a multiplier/divide and displayPrecision is expressed as decimal precision on rounding.
  // ifRequired determines whether trailing zeros are displayed or not.
  formatValue(value: any, baseValueScalar: number | undefined, valueScalar: number | undefined, precision: number, displayPrecision?: number, ifRequired?: boolean): string {
    value = roundSymmetric(Number(value) * precision); // resolve range to internal value
    if (baseValueScalar !== undefined && baseValueScalar !== 1) value = alwaysPositiveRound(value * baseValueScalar); // apply corrupted mult
    if (valueScalar !== undefined && valueScalar !== 1) value = floorSymmetric(value * valueScalar); // apply modifier magnitude
    value = value / precision; // convert back to display space
    if (displayPrecision !== undefined) value = roundSymmetric(value, displayPrecision); // presentation
    if (displayPrecision !== undefined && !ifRequired) { // whitespace is needed
      return formatFixed(value, displayPrecision);
    } else if (displayPrecision !== undefined) {
      return luaTostring(value);
    } else {
      return luaTostring(roundSymmetric(value, Math.min(2, Math.floor(Math.log10(precision) + 0.001)))); // max decimals ingame is 2
    }
  },

  isZeroValueLine(line: string): boolean {
    return /^\+?0%? /.test(line) || (/ \+?0%? /.test(line) && !/0 to [1-9]/.test(line) && !/0% to \d+%/.test(line)) || / 0-0 /.test(line) || / 0 to 0 /.test(line);
  },

  // A number such as 5, -5 or 1.5
  numberPattern: '-?\\d+\\.?\\d*',
  // A range such as (5-8) or (-10--5)
  rangePattern: '\\(-?\\d+\\.?\\d*--?\\d+\\.?\\d*\\)',
  // Line flags that are kept on crafted affixes
  affixFlags: ['fractured', 'desecrated', 'crafted'],

  // Returns where a value rolled within its range, from 0 to 1
  getRollRange(value: any, min: any, max: any): number {
    value = Number(value); min = Number(min); max = Number(max);
    return max > min ? round((value - min) / (max - min), 6) : 0.5;
  },

  // Returns the range of each line of a mod, and the number of values that roll in the mod
  // A single range applies to every value, while a list of ranges has one range for each value, continuing across the lines
  getModLineRanges(mod: any, range: any): [lineRanges: any[], rollCount: number] {
    const lineRanges: any[] = [];
    let rollCount = 0;
    arrayPart(mod).forEach((line: string, i) => {
      const lineRollCount = (line.match(new RegExp(itemLib.rangePattern, 'g')) ?? []).length;
      if (Array.isArray(range)) {
        lineRanges[i] = range.slice(rollCount, rollCount + lineRollCount);
      } else {
        lineRanges[i] = range;
      }
      rollCount = rollCount + lineRollCount;
    });
    return [lineRanges, rollCount];
  },

  // Returns the mods that can be crafted on items of a base
  getAffixPool(base: any): Record<string, any> {
    return (data as any).itemMods[base.type] ?? (data as any).itemMods.Item;
  },

  // Returns the lines that a mod line can roll as when its value is shown as a name, e.g. "Legacy of (1-14)"
  // Each option has the value as index and the line with the name filled in
  getLookupOptions(line: string): { index: number; line: string }[] | undefined {
    const key = line.replace(new RegExp(itemLib.rangePattern, 'g'), '#').replace(/\d+/g, '#');
    const count = key.split('#').length - 1;
    const scalability = count === 1 ? scalabilityOf(key) : undefined;
    const formats = scalability && scalability[0] && scalability[0].formats;
    const lookup = formats && (data as any).statLookups[formats[0]];
    if (!lookup) {
      return undefined;
    }
    const range = line.match(/\((\d+)-(\d+)\)/);
    const min = Number(range ? range[1] : line.match(/\d+/)![0]);
    const options: { index: number; line: string }[] = [];
    for (let index = min; index <= (range ? Number(range[2]) : min); index++) {
      // The game counts these names from 1, and data.ts keeps them as arrays
      const name = Array.isArray(lookup) ? lookup[index - 1] : lookup[index];
      if (name) {
        options.push({ index, line: key.replace(/#/g, () => name) });
      }
    }
    return options;
  },

  // Creates a mod line for a line of a mod. The index is the line's place in the mod, from 0.
  newModLine(mod: any, index: number, line: string): any {
    const modLine: any = { line, order: mod.statOrder[index], type: mod.type, modTags: mod.modTags ?? [], unscalable: mod.unscalable };
    if (mod.type === 'Prefix' || mod.type === 'Suffix') {
      modLine[mod.type.toLowerCase()] = true;
    }
    return modLine;
  },

  // Apply range value (0 to 1) to a modifier that has a range: "(x-x)" or "(x-x) to (x-x)"
  applyRange(line: string, range: any, valueScalar?: number, baseValueScalar?: number): string {
    // stripLines down to # in place of any number and store numbers inside values also remove all + signs are kept if value is positive
    const values: string[] = [];
    let rangeIndex = 0;
    const ranges: number[] | undefined = Array.isArray(range) ? range : undefined;
    const strippedLine = line.replace(/([+-]?)\((-?\d+\.?\d*)-(-?\d+\.?\d*)\)/g, (_m, sign: string, min: string, max: string) => {
      rangeIndex = rangeIndex + 1;
      const valueRange = ranges ? ranges[rangeIndex - 1] ?? 0.5 : range;
      let value = Number(min) + valueRange * (Number(max) - Number(min));
      if (sign === '-') value = value * -1;
      return sign === '+' && value > 0 ? sign + luaTostring(value) : luaTostring(value);
    })
      .replace(/-(\d+\.?\d*%) ([a-zA-Z]+)/g, antonymFunc)
      .replace(/(-?\d+\.?\d*)/g, (value) => {
        values.push(value);
        return '#';
      });

    // Takes a completely strippedLine where all values and ranges are replaced with a # + signs are kept for consistency upon re-substitution.
    // This will then substitute back in the values until a line in scalabilityData is found this start with substituting everything and until none.
    // This means if there is a more generic mod that might be scalable on both parameters but their is a narrower one that isn't it won't be scaled.
    function findScalableLine(line: string, values: string[]): [string, string[]] | undefined {
      for (let i = values.length; i >= 1; i--) {
        const found = checkSubstitutionCombinations(1, i, [], line, values);
        if (found) {
          return found;
        }
      }

      // Check scalability with 0 substitutions
      const key = scalabilityKey(line);
      if (scalabilityOf(key)) {
        return [line, values];
      }

      return undefined;
    }

    const found = findScalableLine(strippedLine, values);

    if (found) { // found scalability data
      let [scalableLine] = found;
      const scalableValues = found[1];
      scalabilityOf(scalabilityKey(scalableLine))!.forEach((scalability: any, i: number) => {
        let precision: number | undefined;
        let displayPrecision: number | undefined;
        let ifRequired: boolean | undefined;
        if (scalability.formats) {
          for (const format of scalability.formats) {
            // Lua's chain of comparisons, as a table. A format sets only what it names, so an earlier format's decimals stay.
            const entry = Object.hasOwn(formatPrecision, format) ? formatPrecision[format] : undefined;
            if (entry) {
              precision = entry[0];
              displayPrecision = entry[1] ?? displayPrecision;
              ifRequired = entry[2] ?? ifRequired;
            }
          }
        }
        if (scalability.isScalable && ((baseValueScalar !== undefined && baseValueScalar !== 1) || (valueScalar !== undefined && valueScalar !== 1))) {
          scalableValues[i] = itemLib.formatValue(scalableValues[i], baseValueScalar, valueScalar, precision ?? 1, displayPrecision, ifRequired);
        } else {
          scalableValues[i] = itemLib.formatValue(scalableValues[i], 1, 1, precision ?? 1, displayPrecision, ifRequired);
        }
      });
      for (const replacement of scalableValues) {
        scalableLine = scalableLine.replace('#', () => replacement);
      }
      return scalableLine;
    } else { // fallback to old method for determining scalability
      let precisionSame = true;
      // Create a line with ranges removed to check if the mod is a high precision mod.
      const testLine = !line.includes('-') ? line
        : line.replace(/(\+?)\((-?\d+\.?\d*)-(-?\d+\.?\d*)\)/g, (_m, plus: string, minText: string, max: string) => {
          const min = Number(minText);
          const maxPrecision = min + range * (Number(max) - min);
          const minPrecision = Math.floor(maxPrecision + 0.5);
          if (minPrecision !== maxPrecision) {
            precisionSame = false;
          }
          return (minPrecision < 0 ? '' : plus) + luaTostring(minPrecision);
        })
          .replace(/-(\d+%) ([a-zA-Z]+)/g, antonymFunc);

      if (precisionSame && (valueScalar === undefined || valueScalar === 1) && (baseValueScalar === undefined || baseValueScalar === 1)) {
        return testLine;
      }

      const d = data as any;
      let precision: number | undefined;
      const [modList, extra] = parseMod(testLine) as any;
      if (modList && (extra === undefined || extra === null)) {
        for (const mod of modList) {
          let subMod = mod;
          if (mod.value && typeof mod.value === 'object' && mod.value.mod) {
            subMod = mod.value.mod;
          }
          if (typeof subMod.value === 'number' && d.highPrecisionMods[subMod.name] && d.highPrecisionMods[subMod.name][subMod.type] !== undefined) {
            precision = d.highPrecisionMods[subMod.name][subMod.type];
          }
        }
      }
      if (precision === undefined && /\d+\.\d*/.test(line)) {
        precision = d.defaultHighPrecision;
      }
      let numbers = 0;
      line = line.replace(/(\+?)\((-?\d+\.?\d*)-(-?\d+\.?\d*)\)/g, (_m, plus: string, min: string, max: string) => {
        numbers = numbers + 1;
        const power = 10 ** (precision ?? 0);
        const numVal = Math.floor((Number(min) + range * (Number(max) - Number(min))) * power + 0.5) / power;
        return (numVal < 0 ? '' : plus) + luaTostring(numVal);
      })
        .replace(/-(\d+%) ([a-zA-Z]+)/g, antonymFunc);

      if (numbers === 0 && /\d+\.?\d*%? /.test(line)) { // If a mod contains x or x% and is not already a ranged value, then assume only the first number will be scalable.
        numbers = 1;
      }

      return itemLib.applyValueScalar(line, valueScalar, baseValueScalar, numbers, precision);
    }
  },

  formatModLine(modLine: any, dbMode?: boolean, skipUnsupported?: boolean): string | undefined {
    const valueScalar = modLine.displayValueScalar !== undefined ? (modLine.valueScalar ?? 1) * modLine.displayValueScalar : modLine.valueScalar;
    let line: string = !dbMode && (modLine.range !== undefined || modLine.displayValueScalar !== undefined) ? itemLib.applyRange(modLine.line, modLine.range ?? main.defaultItemAffixQuality, valueScalar, modLine.corruptedRange) : modLine.line;
    if (itemLib.isZeroValueLine(line)) { // Hack to hide 0-value modifiers
      return undefined;
    }
    const colors = colorCodes as any;
    if (modLine.disabled) {
      return colors.DISABLED + line;
    }
    let colorCode: string;
    if (modLine.extra !== undefined && modLine.extra !== null && !skipUnsupported) {
      colorCode = colors.UNSUPPORTED;
      line = main.notSupportedModTooltips ? line + main.notSupportedTooltipText : line;
      // not ported: the unparsed rest of the line that developer mode adds, there is no launch object here
    } else {
      colorCode = (modLine.fractured && colors.FRACTURED) || (modLine.crafted && colors.CRAFTED) || (modLine.enchant && colors.ENCHANTED) || (modLine.mutated && colors.MUTATED) || (modLine.custom && !modLine.desecrated && colors.CUSTOM) || colors.MAGIC;
    }
    return colorCode + line;
  },

  // not ported: itemLib.wiki, it opens a browser window from a hotkey
};
