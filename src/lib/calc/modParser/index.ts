// Path of Building's Modules/ModParser.lua, lines 6621-7678, at commit cce19dded62c: the scanner, the parser and the radius jewel tables.
// The pattern lists are in lists.ts and special1.ts to special3.ts. special3.ts imports from this file too, so nothing here may use
// their values while the modules load: the combined lists are built on the first parseMod call (buildLists).
import { data } from '../data.ts';
import { KeywordFlag, ModFlag } from '../flags.ts';
import { SkillType } from '../generated.ts';
import { copyTable, createMod, ModList } from '../modStore.ts';
import type { Mod, ModType } from '../modStore.ts';
import { combineToUpper, dmgTypes, firstToUpper, formList, getSimpleConv as makeSimpleConv, luaPatternLength, mixed, modFlagList, modNameList, modTagList, preFlagList, statusToEffectMap, tonumber } from './lists.ts';
import { specialModList1 } from './special1.ts';
import { specialModList2 } from './special2.ts';
import { specialModList3 } from './special3.ts';

export { dmgTypes } from './lists.ts';

/** A pattern as regular expression source (plain text in the lists that are scanned in plain mode) and what it stands for. */
export type PatternList = [string, any][];
export type ParseResult = [modList: Mod[] | undefined, extra: string | undefined];
/** What a radius jewel does. It runs for each node in the radius, then once without a node. */
export type JewelFunc = (node: any, out: any, data: any) => void;

const mod = createMod as (name: string, type: ModType, value: any, ...rest: any[]) => Mod;
// The same as flag and getSimpleConv in lists.ts, in a form the tables below can use before lists.ts has loaded.
const flag = (name: string, ...rest: any[]) => mod(name, 'FLAG', true, ...rest);
const getSimpleConv = (srcList: string[], dst: string, type: ModType, remove: boolean, factor?: number): JewelFunc =>
  (node, out, data) => { makeSimpleConv(srcList, dst, type, remove, factor)(node, out, data); };

/** Lua's lower: only A to Z change, so positions in the line stay the same. */
const lower = (s: string) => s.replace(/[A-Z]+/g, (c) => c.toLowerCase());
const upper = (s: string) => s.toUpperCase();

/** A Lua pattern as regular expression source. Used for the patterns made from skill and keystone names. */
function luaPattern(pattern: string): string {
  const classes: Record<string, string> = { d: '\\d', a: '[a-zA-Z]', s: '\\s' };
  let out = '';
  for (let i = 0; i < pattern.length;) {
    const c = pattern[i];
    if (c === '(' || c === ')' || (c === '^' && i === 0)) { out += c; i++; continue; }
    if (c === '%') { out += classes[pattern[i + 1]] ?? pattern[i + 1].replace(/[\\^$.*+?()[\]{}|]/, '\\$&'); i += 2; }
    else { out += c.replace(/[\\^$*+?[\]{}|]/, '\\$&'); i++; }
    if (pattern[i] === '-') { out += '*?'; i++; } else if (pattern[i] === '*' || pattern[i] === '+' || pattern[i] === '?') out += pattern[i++];
  }
  return out;
}

// Modifiers that are recognised but unsupported
export const unsupportedModList: Record<string, boolean> = {
  mirrored: true,
};

// Special lookups used for various modifier forms
export const suffixTypes: PatternList = [
  ['as extra physical damage', 'GainAsPhysical'],
  ['added as physical damage', 'GainAsPhysical'],
  ['gained as extra physical damage', 'GainAsPhysical'],
  ['as extra lightning damage', 'GainAsLightning'],
  ['added as lightning damage', 'GainAsLightning'],
  ['gained as extra lightning damage', 'GainAsLightning'],
  ['as extra cold damage', 'GainAsCold'],
  ['added as cold damage', 'GainAsCold'],
  ['gained as extra cold damage', 'GainAsCold'],
  ['as extra fire damage', 'GainAsFire'],
  ['added as fire damage', 'GainAsFire'],
  ['gained as extra fire damage', 'GainAsFire'],
  ['as extra chaos damage', 'GainAsChaos'],
  ['added as chaos damage', 'GainAsChaos'],
  ['gained as extra chaos damage', 'GainAsChaos'],
  ['as extra damage of a random element', 'GainAsRandom'],
  ['converted to lightning', 'ConvertToLightning'],
  ['converted to lightning damage', 'ConvertToLightning'],
  ['converted to cold damage', 'ConvertToCold'],
  ['converted to fire damage', 'ConvertToFire'],
  ['converted to fire', 'ConvertToFire'],
  ['converted to chaos damage', 'ConvertToChaos'],
  ['added as energy shield', 'GainAsEnergyShield'],
  ['as extra maximum energy shield', 'GainAsEnergyShield'],
  ['as extra maximum runic ward', 'GainAsWard'],
  ['converted to energy shield', 'ConvertToEnergyShield'],
  ['as armour', 'GainAsArmour'],
  ['as extra armour', 'GainAsArmour'],
  ['as physical damage', 'AsPhysical'],
  ['as lightning damage', 'AsLightning'],
  ['as cold damage', 'AsCold'],
  ['as fire damage', 'AsFire'],
  ['as fire', 'AsFire'],
  ['as chaos damage', 'AsChaos'],
  ['leeched as life and mana', 'Leech'],
  ['leeched as life', 'LifeLeech'],
  ['is leeched as life', 'LifeLeech'],
  ['leeched as mana', 'ManaLeech'],
  ['is leeched as mana', 'ManaLeech'],
  ['leeched as energy shield', 'EnergyShieldLeech'],
  ['is leeched as energy shield', 'EnergyShieldLeech'],
];
export const penTypes: PatternList = [
  ['lightning resistance', 'LightningPenetration'],
  ['cold resistance', 'ColdPenetration'],
  ['fire resistance', 'FirePenetration'],
  ['elemental resistance', 'ElementalPenetration'],
  ['elemental resistances', 'ElementalPenetration'],
  ['chaos resistance', 'ChaosPenetration'],
];
export const resourceTypes: Record<string, string | string[]> = {
  life: 'Life',
  mana: 'Mana',
  'energy shield': 'EnergyShield',
  'runic ward': 'Ward',
  'life and mana': ['Life', 'Mana'],
  'life and energy shield': ['Life', 'EnergyShield'],
  'life, mana and energy shield': ['Life', 'Mana', 'EnergyShield'],
  'life, energy shield and mana': ['Life', 'Mana', 'EnergyShield'],
  'mana and life': ['Life', 'Mana'],
  'mana and energy shield': ['Mana', 'EnergyShield'],
  'mana, life and energy shield': ['Life', 'Mana', 'EnergyShield'],
  'mana, energy shield and life': ['Life', 'Mana', 'EnergyShield'],
  'energy shield and life': ['Life', 'EnergyShield'],
  'energy shield and mana': ['Mana', 'EnergyShield'],
  'energy shield, life and mana': ['Life', 'Mana', 'EnergyShield'],
  'energy shield, mana and life': ['Life', 'Mana', 'EnergyShield'],
  rage: 'Rage',
};
{
  const maximumResourceTypes: Record<string, string | string[]> = {};
  for (const [resource, values] of Object.entries(resourceTypes)) maximumResourceTypes[`maximum ${resource}`] = values;
  for (const [resource, values] of Object.entries(maximumResourceTypes)) resourceTypes[resource] = values;
}
export function appendMod(inputTable: Record<string, string | string[]>, string: string): Record<string, string | string[]> {
  const table: Record<string, string | string[]> = {};
  for (const [subLine, mods] of Object.entries(inputTable)) {
    if (typeof mods === 'string') table[subLine] = mods + string;
    else table[subLine] = mods.map((mod) => mod + string);
  }
  return table;
}
export const regenTypes = appendMod(resourceTypes, 'Regen');
export const degenTypes = appendMod(resourceTypes, 'Degen');
export const costTypes: PatternList = Object.entries(appendMod(resourceTypes, 'Cost'));
export const baseCostTypes: PatternList = Object.entries(appendMod(resourceTypes, 'CostNoMult'));
export const flagTypes: PatternList = [
  ['phasing', 'Condition:Phasing'],
  ['onslaught', 'Condition:Onslaught'],
  ['rampage', 'Condition:Rampage'],
  ['soul eater', 'Condition:CanHaveSoulEater'],
  ['adrenaline', 'Condition:Adrenaline'],
  ['elusive', 'Condition:CanBeElusive'],
  ['arcane surge', 'Condition:ArcaneSurge'],
  ['fortify', 'Condition:Fortified'],
  ['fortified', 'Condition:Fortified'],
  ['unholy might', 'Condition:UnholyMight'],
  ['chaotic might', 'Condition:ChaoticMight'],
  ['lesser brutal shrine buff', 'Condition:LesserBrutalShrine'],
  ['lesser massive shrine buff', 'Condition:LesserMassiveShrine'],
  ['tailwind', 'Condition:CanHaveTailwind'],
  ['intimidated', 'Condition:Intimidated'],
  ['crushed', 'Condition:Crushed'],
  ['chilled', 'Condition:Chilled'],
  ['blinded', 'Condition:Blinded'],
  ['no life regeneration', 'NoLifeRegen'],
  ['no inherent mana regeneration', 'Condition:NoInherentManaRegen'],
  ['hexproof', { name: 'CurseEffectOnSelf', value: -100, type: 'MORE' }],
  ['maimed', 'Condition:Maimed'],
  ['hindered,? with (\\d+)% reduced movement speed', 'Condition:Hindered'],
  ['hindered', 'Condition:Hindered'],
  ['unnerved', 'Condition:Unnerved'],
  ['malediction', 'HasMalediction'],
];

// Active skill name lookup, filled by buildLists
export const skillNameList: PatternList = [];
export const preSkillNameList: PatternList = [];
/** Every special modifier: the three parts, anchored to the whole line, and those made from skill names. Filled by buildLists. */
export const specialModList: PatternList = [];
// skills from older versions of the game that cannot be obtained anymore and should be ignored by ModParser's skillNameLists
const deprecatedSkillNames: Record<string, boolean> = { Flammability: true };

let built = false;
function buildLists() {
  // As in Lua's tables, a pattern that is written twice keeps its last value.
  const special = new Map<string, any>(), names = new Map<string, any>(), preNames = new Map<string, any>();
  for (const [k, v] of [...specialModList1, ...specialModList2, ...specialModList3] as PatternList) special.set(`^${k}$`, v);
  // special3.ts adds the keystones as well, but only those known when it loads. The game data may have come later.
  for (const name of Object.values((data as any).keystones as string[])) {
    special.set(`^${luaPattern(lower(name))}$`, [mod('Keystone', 'LIST', name), flag(`Condition:Have${firstToUpper(name).replace(/ [a-z]/g, upper).replace(/ /g, '')}`)]);
  }
  names.set(' corpse cremation ', { tag: { type: 'SkillName', skillName: 'Cremation', includeTransfigured: true } }); // Sigh.
  for (const gemData of Object.values((data as any).gems as Record<string, any>)) {
    const grantedEffect = gemData.grantedEffect;
    const skillName: string = grantedEffect.baseTypeName ?? grantedEffect.name;
    if (!grantedEffect.hidden && !grantedEffect.support && !grantedEffect.fromItem && !deprecatedSkillNames[skillName]) {
      const name = lower(skillName);
      const skillTag = () => ({ type: 'SkillName', skillName, includeTransfigured: true });
      const buffTag = () => ({ type: 'GlobalEffect', effectType: 'Buff' });
      const setName = (pattern: string, value: any) => names.set(luaPattern(pattern), value);
      const setPreName = (pattern: string, value: any) => preNames.set(luaPattern(pattern), value);
      const setSpecial = (pattern: string, value: any) => special.set(luaPattern(pattern), value);
      setName(` ${name} `, { tag: skillTag() });
      setPreName(`^${name} `, { tag: skillTag() });
      setPreName(`^${name} has ?a? `, { tag: skillTag() });
      setPreName(`^${name} deals `, { tag: skillTag() });
      setPreName(`^${name} damage `, { tag: skillTag() });
      if (gemData.tags.totem) {
        setPreName(`^${name} totem deals `, { tag: skillTag() });
        setPreName(`^${name} totem grants `, { addToSkill: skillTag(), tag: buffTag() });
      }
      let hasBuffStatSet = false;
      for (const statSet of grantedEffect.statSets) {
        if (statSet.baseFlags.buff) {
          hasBuffStatSet = true;
          break;
        }
      }
      if (grantedEffect.skillTypes[SkillType.Buff] || hasBuffStatSet) {
        setPreName(`^${name} grants `, { addToSkill: skillTag(), tag: buffTag() });
        setPreName(`^${name} grants a?n? ?additional `, { addToSkill: skillTag(), tag: buffTag() });
      }
      if (gemData.tags.aura || gemData.tags.herald) {
        setName(`while affected by ${name}`, { tag: { type: 'Condition', var: `AffectedBy${skillName.replace(/ /g, '')}` } });
        setName(`while using ${name}`, { tag: { type: 'Condition', var: `AffectedBy${skillName.replace(/ /g, '')}` } });
      }
      if (gemData.tags.curse) {
        setName(`if you've cast ${name} in the past (%d+) seconds`, { tag: { type: 'Condition', var: `SelfCast${skillName.replace(/^[a-z]/, upper).replace(/ [a-z]/g, upper).replace(/ /g, '')}` } });
      }
      if (gemData.tags.mine) {
        setSpecial(`^${name} has (%d+)%% increased throwing speed`, (num: number) => [mod('ExtraSkillMod', 'LIST', { mod: mod('MineLayingSpeed', 'INC', num) }, skillTag())]);
      }
      if (gemData.tags.trap) {
        setSpecial(`(%d+)%% increased ${name} throwing speed`, (num: number) => [mod('ExtraSkillMod', 'LIST', { mod: mod('TrapThrowingSpeed', 'INC', num) }, skillTag())]);
      }
      if (gemData.tags.chaining) {
        setSpecial(`^${name} chains an additional time`, [mod('ExtraSkillMod', 'LIST', { mod: mod('ChainCountMax', 'BASE', 1) }, skillTag())]);
        setSpecial(`^${name} chains an additional (%d+) times`, (num: number) => [mod('ExtraSkillMod', 'LIST', { mod: mod('ChainCountMax', 'BASE', num) }, skillTag())]);
        setSpecial(`^${name} chains (%d+) additional times`, (num: number) => [mod('ExtraSkillMod', 'LIST', { mod: mod('ChainCountMax', 'BASE', num) }, skillTag())]);
      }
      if (gemData.tags.bow) {
        setSpecial(`^${name} fires an additional arrow`, () => [mod('ExtraSkillMod', 'LIST', { mod: mod('ProjectileCount', 'BASE', 1, undefined, 0n, KeywordFlag.Arrow) }, skillTag())]);
        setSpecial(`^${name} fires (%d+) additional arrows?`, (num: number) => [mod('ExtraSkillMod', 'LIST', { mod: mod('ProjectileCount', 'BASE', num, undefined, 0n, KeywordFlag.Arrow) }, skillTag())]);
      }
      if (gemData.tags.projectile) {
        setSpecial(`^${name} pierces an additional target`, [mod('PierceCount', 'BASE', 1, skillTag())]);
        setSpecial(`^${name} pierces (%d+) additional targets?`, (num: number) => [mod('PierceCount', 'BASE', num, skillTag())]);
      }
      if (gemData.tags.bow || gemData.tags.projectile) {
        setSpecial(`^${name} fires an additional projectile`, [mod('ExtraSkillMod', 'LIST', { mod: mod('ProjectileCount', 'BASE', 1) }, skillTag())]);
        setSpecial(`^${name} fires (%d+) additional projectiles`, (num: number) => [mod('ExtraSkillMod', 'LIST', { mod: mod('ProjectileCount', 'BASE', num) }, skillTag())]);
        setSpecial(`^${name} fires (%d+) additional shard projectiles`, (num: number) => [mod('ExtraSkillMod', 'LIST', { mod: mod('ProjectileCount', 'BASE', num) }, skillTag())]);
      }
    }
  }
  for (const entry of special) specialModList.push(entry);
  for (const entry of names) skillNameList.push(entry);
  for (const entry of preNames) preSkillNameList.push(entry);
  built = true;
}

interface Compiled { text: string; value: any; length: number; re?: RegExp; prefix?: string }
const compiledLists = { plain: new WeakMap<PatternList, Compiled[]>(), patterns: new WeakMap<PatternList, Compiled[]>() };
/** The plain text an anchored pattern starts with. Comparing that first saves running most of the regular expressions. */
function literalPrefix(source: string): string | undefined {
  if (source[0] !== '^') return undefined;
  const prefix = /^(?:[\w ,'%:-](?![*?+{]))*/.exec(source.slice(1))![0];
  return source.includes('|') ? undefined : prefix;
}
/** A list ready to scan, made the first time it is scanned. A pattern that is written twice keeps its last value here too. */
function compile(patternList: PatternList, plain: boolean): Compiled[] {
  const cache = plain ? compiledLists.plain : compiledLists.patterns;
  let compiled = cache.get(patternList);
  if (!compiled) {
    compiled = [...new Map(patternList)].map(([text, value]) => (plain ? { text, value, length: text.length } : { text, value, length: luaPatternLength(text), re: new RegExp(text, 's'), prefix: literalPrefix(text) }));
    cache.set(patternList, compiled);
  }
  return compiled;
}

// Scan a line for the earliest and longest match from the pattern list
// If a match is found, returns the corresponding value from the pattern list, plus the remainder of the line and a table of captures
export function scan(line: string, patternList: PatternList, plain = false): [value: any, line: string, caps: string[] | undefined] {
  let bestIndex = -1, bestEndIndex = -1; // the end is the first position after the match
  let bestLength = 0;
  let bestVal: any, bestCaps: string[] | undefined;
  const lineLower = lower(line);
  for (const { text, value, length, re, prefix } of compile(patternList, plain)) {
    let index: number, endIndex: number, caps: string[] = [];
    if (re) {
      if (prefix && !lineLower.startsWith(prefix)) continue;
      const m = re.exec(lineLower);
      if (!m) continue;
      index = m.index;
      endIndex = index + m[0].length;
      caps = m.slice(1, 6);
    } else {
      index = lineLower.indexOf(text);
      if (index < 0) continue;
      endIndex = index + text.length;
    }
    // When even the lengths of the patterns are equal, Lua keeps whichever its table happens to give first. Here that is the first in the list.
    if (bestIndex < 0 || index < bestIndex || (index === bestIndex && (endIndex > bestEndIndex || (endIndex === bestEndIndex && length > bestLength)))) {
      bestIndex = index;
      bestEndIndex = endIndex;
      bestLength = length;
      bestVal = value;
      bestCaps = caps;
    }
  }
  if (bestVal) return [bestVal, line.slice(0, bestIndex) + line.slice(bestEndIndex), bestCaps];
  return [undefined, line, undefined];
}

// Unified list of jewel functions. The key is the lower-case line, or the pattern (re) when the line holds values.
export const jewelFuncList = new Map<string, { func: (...args: any[]) => any; type: string; re?: RegExp }>();

/** The local parseMod of the Lua file. The one exported below adds the cache and tries both orders. */
function parseModInOrder(line: string, order?: number): ParseResult {
  // Check if this is a special modifier
  const lineLower = lower(line);
  for (const patternVal of jewelFuncList.values()) {
    const caps = patternVal.re?.exec(lineLower);
    if (caps) return [[mod('JewelFunc', 'LIST', { func: patternVal.func(...caps.slice(1, 6)), type: patternVal.type })], undefined];
  }
  const jewelFunc = jewelFuncList.get(lineLower);
  if (jewelFunc) return [[mod('JewelFunc', 'LIST', { func: jewelFunc.func, type: jewelFunc.type })], undefined];
  if (unsupportedModList[lineLower]) return [[], line];
  const [specialMod, specialLine, cap] = scan(line, specialModList);
  if (specialMod && specialLine.length === 0) {
    if (typeof specialMod === 'function') {
      const result = specialMod(tonumber(cap![0]), ...cap!) ?? undefined;
      // triggeredSkillVariant gives Lua's "nil, name" as a pair
      if (Array.isArray(result) && result.length === 2 && !result[0] && typeof result[1] === 'string') return [undefined, result[1]];
      return [result, undefined];
    }
    return [copyTable(specialMod), undefined];
  }

  // Check for add-to-cluster-jewel special
  const addToCluster = line.match(/^Added Small Passive Skills also grant: (.+)$/s);
  if (addToCluster) return [[mod('AddToClusterJewelNode', 'LIST', addToCluster[1])], undefined];

  line = line + ' ';

  // Check for a flag/tag specification at the start of the line
  let preFlag: any, preFlagCap: string[] | undefined;
  [preFlag, line, preFlagCap] = scan(line, preFlagList);
  if (typeof preFlag === 'function') preFlag = preFlag(...preFlagCap!);

  // Check for skill name at the start of the line
  let skillTag: any;
  [skillTag, line] = scan(line, preSkillNameList);

  // Scan for modifier form
  let modForm: string | undefined, scannedCap: any[] | undefined;
  [modForm, line, scannedCap] = scan(line, formList);
  if (!modForm) return [undefined, line];
  const formCap: any[] = scannedCap!;

  // Check for tags (per-charge, conditionals)
  let modTag: any, modTag2: any, tagCap: string[] | undefined;
  [modTag, line, tagCap] = scan(line, modTagList);
  if (typeof modTag === 'function') {
    if (/\d+/.test(tagCap![0])) modTag = modTag(tonumber(tagCap![0]), ...tagCap!);
    else modTag = modTag(tagCap![0], ...tagCap!);
  }
  if (modTag) {
    [modTag2, line, tagCap] = scan(line, modTagList);
    if (typeof modTag2 === 'function') {
      if (/\d+/.test(tagCap![0])) modTag2 = modTag2(tonumber(tagCap![0]), ...tagCap!);
      else modTag2 = modTag2(tagCap![0], ...tagCap!);
    }
  }

  // Scan for modifier name and skill name
  let modName: any;
  if (order === 2 && !skillTag) [skillTag, line] = scan(line, skillNameList);
  if (modForm === 'PEN') {
    [modName, line] = scan(line, penTypes, true);
    if (!modName) return [[], line];
    [, line] = scan(line, modNameList, true);
  } else if (modForm === 'BASECOST') {
    [modName, line] = scan(line, baseCostTypes, true);
    if (!modName) return [[], line];
    [, line] = scan(line, modNameList, true);
  } else if (modForm === 'TOTALCOST') {
    [modName, line] = scan(line, costTypes, true);
    if (!modName) return [[], line];
    [, line] = scan(line, modNameList, true);
  } else if (modForm === 'FLAG') {
    [formCap[0], line] = scan(line, flagTypes, false);
    if (!formCap[0]) return [undefined, line];
    [modName, line] = scan(line, modNameList, true);
  } else {
    [modName, line] = scan(line, modNameList, true);
  }
  if (order === 1 && !skillTag) [skillTag, line] = scan(line, skillNameList);

  // Scan for flags
  let modFlag: any;
  [modFlag, line] = scan(line, modFlagList, true);

  // Find modifier value and type according to form
  let modValue: any = tonumber(formCap[0]) ?? formCap[0];
  let modType: any = 'BASE';
  let modSuffix: string | undefined;
  let modExtraTags: any;
  const isTable = (v: any) => typeof v === 'object' && v !== null;
  if (modForm === 'INC') {
    modType = 'INC';
  } else if (modForm === 'RED') {
    modValue = -modValue;
    modType = 'INC';
  } else if (modForm === 'MORE') {
    modType = 'MORE';
  } else if (modForm === 'LESS') {
    modValue = -modValue;
    modType = 'MORE';
  } else if (modForm === 'BASE') {
    [modSuffix, line] = scan(line, suffixTypes, true);
  } else if (modForm === 'GAIN') {
    modType = 'BASE';
    [modSuffix, line] = scan(line, suffixTypes, true);
  } else if (modForm === 'LOSE') {
    modValue = -modValue;
    modType = 'BASE';
    [modSuffix, line] = scan(line, suffixTypes, true);
  } else if (modForm === 'GRANTS') { // local
    modType = 'BASE';
    modExtraTags = { tag: { type: 'Condition', var: '{Hand}Attack' } };
    [modSuffix, line] = scan(line, suffixTypes, true);
  } else if (modForm === 'GRANTS_GLOBAL') {
    modType = 'BASE';
    [modSuffix, line] = scan(line, suffixTypes, true);
  } else if (modForm === 'REMOVES') { // local
    modValue = -modValue;
    modType = 'BASE';
    modExtraTags = { tag: { type: 'Condition', var: '{Hand}Attack' } };
    [modSuffix, line] = scan(line, suffixTypes, true);
  } else if (modForm === 'CHANCE') {
    // nothing to change
  } else if (modForm === 'REGENPERCENT') {
    modName = regenTypes[formCap[1]];
    modSuffix = 'Percent';
  } else if (modForm === 'REGENFLAT') {
    modName = regenTypes[formCap[1]];
  } else if (modForm === 'DEGENPERCENT') {
    modName = degenTypes[formCap[1]];
    modSuffix = 'Percent';
  } else if (modForm === 'DEGENFLAT') {
    modName = degenTypes[formCap[1]];
  } else if (modForm === 'DEGEN') {
    const damageType = dmgTypes[formCap[1]];
    if (!damageType) return [[], line];
    modName = `${damageType}Degen`;
    modSuffix = '';
  } else if (modForm === 'DMG') {
    const damageType = dmgTypes[formCap[2]];
    if (!damageType) return [[], line];
    modValue = [tonumber(formCap[0]), tonumber(formCap[1])];
    modName = [`${damageType}Min`, `${damageType}Max`];
  } else if (modForm === 'DMGATTACKS') {
    const damageType = dmgTypes[formCap[2]];
    if (!damageType) return [[], line];
    modValue = [tonumber(formCap[0]), tonumber(formCap[1])];
    modName = [`${damageType}Min`, `${damageType}Max`];
    modFlag = modFlag ?? { keywordFlags: KeywordFlag.Attack };
  } else if (modForm === 'DMGSPELLS') {
    const damageType = dmgTypes[formCap[2]];
    if (!damageType) return [[], line];
    modValue = [tonumber(formCap[0]), tonumber(formCap[1])];
    modName = [`${damageType}Min`, `${damageType}Max`];
    modFlag = modFlag ?? { keywordFlags: KeywordFlag.Spell };
  } else if (modForm === 'DMGTHORNS') {
    const damageType = dmgTypes[formCap[2]];
    if (!damageType) return [[], line];
    modValue = [tonumber(formCap[0]), tonumber(formCap[1])];
    modName = [`${damageType}Min`, `${damageType}Max`];
    modFlag = modFlag ?? { flags: ModFlag.Thorns };
  } else if (modForm === 'DMGTHORNSBASE') {
    const damageType = dmgTypes[formCap[0]];
    if (!damageType) return [[], line];
    modValue = [1, 1];
    modName = mixed([`${damageType}Min`, `${damageType}Max`], { flags: ModFlag.Thorns });
    modFlag = modFlag ?? { flags: ModFlag.Thorns };
  } else if (modForm === 'DMGTHORNS_LIFE') {
    // "{0}% - {1}%" are the separate minimum and maximum thorns damage stats, not a roll range
    const damageType = dmgTypes[formCap[0]];
    if (!damageType) return [[], line];
    modValue = [1, 1];
    modName = mixed([`${damageType}Min`, `${damageType}Max`], { flags: ModFlag.Thorns });
    modFlag = modFlag ?? { flags: ModFlag.Thorns };
    modExtraTags = mixed([
      { tag: { type: 'PercentStat', stat: 'Life', percent: tonumber(formCap[1]) } },
      { tag: { type: 'PercentStat', stat: 'Life', percent: tonumber(formCap[2]) } },
    ], { tag: true });
  } else if (modForm === 'DMGBOTH') {
    const damageType = dmgTypes[formCap[2]];
    if (!damageType) return [[], line];
    modValue = [tonumber(formCap[0]), tonumber(formCap[1])];
    modName = [`${damageType}Min`, `${damageType}Max`];
    modFlag = modFlag ?? { keywordFlags: KeywordFlag.Attack | KeywordFlag.Spell };
  } else if (modForm === 'FLAG') {
    modName = isTable(modValue) ? modValue.name : modValue;
    modType = isTable(modValue) ? modValue.type ?? 'FLAG' : 'FLAG';
    modValue = isTable(modValue) ? modValue.value ?? true : true;
  } else if (modForm === 'IMMUNE') {
    const effectLine = lower(line.replace(/\s+$/, '')); // remove trailing spaces and lower case
    const countWords = (s: string) => s.match(/\S+/g)?.length ?? 0;
    const numWords = countWords(effectLine);
    const multiEffect = effectLine.includes(' and ');

    const getEffectFromStatus = (statusString: string): string => statusToEffectMap[lower(statusString)] ?? statusString;
    // list of known false positives that should be excluded as they don't provide "immunity"
    const effectBlacklist: Record<string, boolean> = {
      'used manually': true, // "Cannot be used manually" from "Opportunity, Ultimate Life Flask"
    };

    // Check number of words, as 99% of effects consist of only one or two words
    // NOTE: needs exception for wordings like "freeze and chill"
    if (multiEffect) {
      if (numWords > 3) {
        const [, preEff, postEff] = effectLine.match(/^(.*?) and (.*)/s)!;
        const preWordNum = countWords(preEff);
        const postWordNum = countWords(postEff);
        if (preWordNum > 2 || postWordNum > 2) return [[], line]; // more than 2 effects, likely a false positive
      }
    } else if (numWords < 1 || numWords > 2) {
      return [[], line]; // no words or more than 2 unlikely for single effect
    } else if (effectBlacklist[effectLine]) {
      return [[], line];
    }

    // Process effect strings to valid mod names
    let effect: string | string[];
    if (multiEffect) {
      effect = effectLine.match(/^(.*?) and (.*)/s)!.slice(1); // fuzzy match is fine here as length is already checked before
      for (let i = 0; i < effect.length; i++) {
        effect[i] = getEffectFromStatus(effect[i]);
        effect[i] = combineToUpper(effect[i]);
      }
    } else {
      effect = getEffectFromStatus(effectLine);
      effect = combineToUpper(effect);
    }

    if (Array.isArray(effect)) {
      modName = [`${effect[0]}Immune`, `${effect[1]}Immune`];
      modType = isTable(modValue) ? [modValue.type ?? 'FLAG', modValue.type ?? 'FLAG'] : ['FLAG', 'FLAG'];
      modValue = isTable(modValue) ? [modValue.value ?? true, modValue.value ?? true] : [true, true];
    } else {
      modName = `${effect}Immune`;
      modType = isTable(modValue) ? modValue.type ?? 'FLAG' : 'FLAG';
      modValue = isTable(modValue) ? modValue.value ?? true : true;
    }
    line = ''; // rest of the line already processed at this stage
  } else if (modForm === 'OVERRIDE') {
    modType = 'OVERRIDE';
  } else if (modForm === 'DOUBLED') {
    let modNameString: string | undefined;
    // Need to assign two mod names. One actual "MORE" mod and one multiplier with a limit to prevent applying more than once
    if (isTable(modName)) {
      modNameString = modName[0];
      // As in Lua, this changes the entry of modNameList itself, for every line parsed after this one.
      modName[1] = `Multiplier:${modNameString}Doubled`;
    } else {
      modNameString = modName;
      modName = modName && [modName, `Multiplier:${modName}Doubled`];
    }
    if (modName) {
      modType = ['MORE', 'OVERRIDE'];
      modValue = [100, 1];
      modExtraTags = mixed([{ tag: { type: 'Multiplier', var: `${modNameString}Doubled`, globalLimit: 100, globalLimitKey: `${modNameString}DoubledLimit` } }], { tag: true });
    }
  }
  if (!modName) return [[], line];

  // Combine flags and tags
  let flags = 0n;
  let keywordFlags = 0n;
  const tagList: any[] = [];
  let modTagLists: any[][] | undefined; // need this in case of multiple mods with separate tags (modTagList in Lua, which hides the pattern list)
  const misc: Record<string, any> = {};
  for (const data of [modName, preFlag, modFlag, modTag, modTag2, skillTag, modExtraTags]) {
    if (isTable(data)) {
      flags = flags | (data.flags ?? 0n);
      keywordFlags = keywordFlags | (data.keywordFlags ?? 0n);
      if (data.tag) {
        if (data[0]?.tag) { // Special handling for multiple mods with different tags within the same modExtraTags
          modTagLists = [];
          for (const entry of data) modTagLists.push(entry.tag ? [copyTable(entry.tag)] : []);
        } else {
          tagList.push(copyTable(data.tag));
        }
      } else if (data.tagList) {
        if (data[0]?.tagList) { // Special handling for multiple mods with different tags within the same modExtraTags
          modTagLists = [];
          for (const entry of data) modTagLists.push(entry.tagList.map((tag: any) => copyTable(tag)));
        } else {
          for (const tag of data.tagList) tagList.push(copyTable(tag));
        }
      }
      for (const [k, v] of Object.entries(data)) misc[k] = v;
    }
  }

  // Generate modifier list
  const nameList = modName;
  const modList: Mod[] = [];
  for (const [i, name] of (isTable(nameList) ? nameList as string[] : [nameList as string]).entries()) {
    modList[i] = {
      name: name + (modSuffix ?? misc.modSuffix ?? ''),
      type: isTable(modType) ? modType[i] : modType,
      value: isTable(modValue) ? modValue[i] ?? modValue : modValue,
      flags,
      keywordFlags,
      tags: [...tagList],
    };
    if (modTagLists?.[i]) modList[i].tags.push(...modTagLists[i]);
  }
  if (modList[0]) {
    // Special handling for various modifier types
    if (misc.addToAura) {
      if (misc.onlyAddToBanners) {
        for (const [i, effectMod] of modList.entries()) {
          modList[i] = mod('ExtraAuraEffect', 'LIST', { mod: effectMod }, { type: 'Condition', var: 'BannerPlanted' }, { type: 'SkillType', skillType: SkillType.Banner });
        }
      } else {
        // Modifiers that add effects to your auras
        for (const [i, effectMod] of modList.entries()) modList[i] = mod('ExtraAuraEffect', 'LIST', { mod: effectMod });
      }
    } else if (misc.newAura) {
      // Modifiers that add extra auras
      for (const [i, effectMod] of modList.entries()) {
        const tagList = effectMod.tags;
        effectMod.tags = [];
        modList[i] = mod('ExtraAura', 'LIST', { mod: effectMod, onlyAllies: misc.newAuraOnlyAllies }, ...tagList);
      }
    } else if (misc.addToMinion) {
      // Minion modifiers
      for (const [i, effectMod] of modList.entries()) {
        const tagList: any[] = [];
        if (misc.playerTag) tagList.push(misc.playerTag);
        if (misc.addToMinionTag) tagList.push(misc.addToMinionTag);
        if (misc.playerTagList) for (const tag of misc.playerTagList) tagList.push(tag);
        modList[i] = mod('MinionModifier', 'LIST', { mod: effectMod }, ...tagList);
      }
    } else if (misc.addToSkill) {
      // Skill enchants or socketed gem modifiers that add additional effects
      for (const [i, effectMod] of modList.entries()) modList[i] = mod('ExtraSkillMod', 'LIST', { mod: effectMod }, misc.addToSkill);
    } else if (misc.applyToEnemy) {
      for (const [i, effectMod] of modList.entries()) {
        const tagList: any[] = [];
        if (misc.playerTag) tagList.push(misc.playerTag);
        if (misc.playerTagList) for (const tag of misc.playerTagList) tagList.push(tag);
        let newMod = effectMod;
        if (effectMod.tags[0] && misc.actorEnemy) {
          newMod = copyTable(effectMod);
          newMod.tags[0].actor = 'enemy';
        }
        modList[i] = mod('EnemyModifier', 'LIST', { mod: newMod }, ...tagList);
      }
    }
  }
  return [modList, /\S/.test(line) ? line : undefined];
}

// take the lower-cased string from the catch-all for Time-Lost Jewels and upper every not in the list
export function capitalizeWordsInString(string: string): string {
  const wordsToIgnore = [
    'increased', 'with', 'to', 'when', 'by', 'if', 'you', "haven't", 'been', 'deal', 'reduced', 'of', 'on',
    'from', 'your', 'chance', 'inflict',
  ];
  let finalString = '';
  for (const word of string.match(/\S+/g) ?? []) {
    if (wordsToIgnore.includes(word)) finalString = `${finalString} ${word}`;
    else finalString = `${finalString} ${firstToUpper(word)}`;
  }
  return finalString.trim(); // remove whitespace before/after
}

/** Adds the modifiers of a line that a radius jewel grants to a node. Lua writes this out in both entries that use it. */
function addGrantedMods(modLine: string, out: any, data: any) {
  const [modList, extra] = parseModInOrder(modLine);
  // avoid adding mods if mod line wasn't parsed correctly
  if (extra === undefined && modList?.[0]) {
    for (const modListMod of modList as any[]) {
      modListMod.parsedLine = capitalizeWordsInString(modLine);
      modListMod.source = data.modSource;
      if (typeof modListMod.value === 'object' && modListMod.value.mod) modListMod.value.mod.source = data.modSource;
      out.AddMod(modListMod);
    }
  }
}

type JewelFuncTable = [string, (...args: any[]) => any][];
// In the four tables below a key with a capture is regular expression source. Every other key is the line itself, as plain text.
export const jewelOtherFuncs: JewelFuncTable = [
  ['Strength from Passives in Radius is Transformed to Dexterity', getSimpleConv(['Str'], 'Dex', 'BASE', true)],
  ['Dexterity from Passives in Radius is Transformed to Strength', getSimpleConv(['Dex'], 'Str', 'BASE', true)],
  ['Strength from Passives in Radius is Transformed to Intelligence', getSimpleConv(['Str'], 'Int', 'BASE', true)],
  ['Intelligence from Passives in Radius is Transformed to Strength', getSimpleConv(['Int'], 'Str', 'BASE', true)],
  ['Dexterity from Passives in Radius is Transformed to Intelligence', getSimpleConv(['Dex'], 'Int', 'BASE', true)],
  ['Intelligence from Passives in Radius is Transformed to Dexterity', getSimpleConv(['Int'], 'Dex', 'BASE', true)],
  ['Increases and Reductions to Life in Radius are Transformed to apply to Energy Shield', getSimpleConv(['Life'], 'EnergyShield', 'INC', true)],
  ['Increases and Reductions to Energy Shield in Radius are Transformed to apply to Armour at (\\d+)% of their value', (num) => getSimpleConv(['EnergyShield'], 'Armour', 'INC', true, tonumber(num)! / 100)],
  ['Increases and Reductions to Life in Radius are Transformed to apply to Mana at (\\d+)% of their value', (num) => getSimpleConv(['Life'], 'Mana', 'INC', true, tonumber(num)! / 100)],
  ['Increases and Reductions to Physical Damage in Radius are Transformed to apply to Cold Damage', getSimpleConv(['PhysicalDamage'], 'ColdDamage', 'INC', true)],
  ['Increases and Reductions to Cold Damage in Radius are Transformed to apply to Physical Damage', getSimpleConv(['ColdDamage'], 'PhysicalDamage', 'INC', true)],
  ['Increases and Reductions to other Damage Types in Radius are Transformed to apply to Fire Damage', getSimpleConv(['PhysicalDamage', 'ColdDamage', 'LightningDamage', 'ChaosDamage', 'ElementalDamage'], 'FireDamage', 'INC', true)],
  ['Passives granting Lightning Resistance or all Elemental Resistances in Radius also grant Chance to Block Spells at (\\d+)% of its value', (num) => getSimpleConv(['LightningResist', 'ElementalResist'], 'SpellBlockChance', 'BASE', false, tonumber(num)! / 100)],
  ['Passives granting Lightning Resistance or all Elemental Resistances in Radius also grant Chance to Block Spell Damage at (\\d+)% of its value', (num) => getSimpleConv(['LightningResist', 'ElementalResist'], 'SpellBlockChance', 'BASE', false, tonumber(num)! / 100)],
  ['Passives granting Cold Resistance or all Elemental Resistances in Radius also grant Chance to Dodge Attacks at (\\d+)% of its value', (num) => getSimpleConv(['ColdResist', 'ElementalResist'], 'AttackDodgeChance', 'BASE', false, tonumber(num)! / 100)],
  ['Passives granting Cold Resistance or all Elemental Resistances in Radius also grant Chance to Dodge Attack Hits at (\\d+)% of its value', (num) => getSimpleConv(['ColdResist', 'ElementalResist'], 'AttackDodgeChance', 'BASE', false, tonumber(num)! / 100)],
  ['Passives granting Cold Resistance or all Elemental Resistances in Radius also grant Chance to Suppress Spell Damage at (\\d+)% of its value', (num) => getSimpleConv(['ColdResist', 'ElementalResist'], 'SpellSuppressionChance', 'BASE', false, tonumber(num)! / 100)],
  ['Passives granting Fire Resistance or all Elemental Resistances in Radius also grant Chance to Block Attack Damage at (\\d+)% of its value', (num) => getSimpleConv(['FireResist', 'ElementalResist'], 'BlockChance', 'BASE', false, tonumber(num)! / 100)],
  ['Passives granting Fire Resistance or all Elemental Resistances in Radius also grant Chance to Block at (\\d+)% of its value', (num) => getSimpleConv(['FireResist', 'ElementalResist'], 'BlockChance', 'BASE', false, tonumber(num)! / 100)],
  ['Melee and Melee Weapon Type modifiers in Radius are Transformed to Bow Modifiers', (node, out, _data) => {
    if (node) {
      const mask1 = ModFlag.Axe | ModFlag.Claw | ModFlag.Dagger | ModFlag.Mace | ModFlag.Quarterstaff | ModFlag.Sword | ModFlag.Melee;
      const mask2 = ModFlag.Weapon1H | ModFlag.WeaponMelee;
      const mask3 = ModFlag.Weapon2H | ModFlag.WeaponMelee;
      for (const mod of (node.modList.list ?? node.modList) as Mod[]) {
        if ((mod.flags & mask1) !== 0n || (mod.flags & mask2) === mask2 || (mod.flags & mask3) === mask3) {
          out.MergeNewMod(mod.name, mod.type, -mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
          out.MergeNewMod(mod.name, mod.type, mod.value, mod.source, (mod.flags & ~(mask1 | mask2 | mask3)) | ModFlag.Bow, mod.keywordFlags, ...mod.tags);
        } else if (mod.tags[0]) {
          const using: Record<string, boolean> = { UsingAxe: true, UsingClaw: true, UsingDagger: true, UsingMace: true, UsingQuarterstaff: true, UsingSword: true, UsingMeleeWeapon: true };
          for (const tag of mod.tags) {
            if (tag.type === 'Condition' && using[tag.var]) {
              const newTagList = copyTable(mod.tags);
              for (const tag of newTagList) {
                if (tag.type === 'Condition' && using[tag.var]) {
                  tag.var = 'UsingBow';
                  break;
                }
              }
              out.MergeNewMod(mod.name, mod.type, -mod.value, mod.source, mod.flags, mod.keywordFlags, ...mod.tags);
              out.MergeNewMod(mod.name, mod.type, mod.value, mod.source, mod.flags, mod.keywordFlags, ...newTagList);
              break;
            }
          }
        }
      }
    }
  }],
  // Time-Lost Jewels / Against the Darkness ----
  ['^(\\d+)% ([a-zA-Z]+) Effect of Small Passive Skills in Radius$', (num, direction): JewelFunc => {
    const value = direction === 'reduced' ? -tonumber(num)! : tonumber(num);
    return (node, out, data) => {
      if (node && node.type === 'Normal' && !node.isAttribute) {
        out.NewMod('JewelSmallPassiveSkillEffect', 'INC', value, data.modSource, { type: 'GlobalEffect', effectType: 'Global', unscalable: true });
        out.list.at(-1).parsedLine = `${num}% ${direction} Effect`;
      }
    };
  }],
  ['^(\\d+)% increased Effect of Notable Passive Skills in Radius$', (num): JewelFunc => (node, out, data) => {
    if (node && node.type === 'Notable') {
      out.NewMod('JewelNotablePassiveSkillEffect', 'INC', tonumber(num), data.modSource, { type: 'GlobalEffect', effectType: 'Global', unscalable: true });
      out.list.at(-1).parsedLine = `${num}% increased Effect`;
    }
  }],
  ['^([a-zA-Z0-9]+) Passive Skills in Radius also grant (.*)$', (passiveType, mod): JewelFunc => (node, out, data) => {
    if (node && (node.type === firstToUpper(passiveType) || (node.type === 'Normal' && !node.isAttribute && firstToUpper(passiveType) === 'Small'))) {
      addGrantedMods(mod, out, data);
    }
  }],
  ['conquered ([a-zA-Z0-9]+) Passive Skills also grant (.*)$', (passiveType, mod): JewelFunc => (node, out, data) => {
    if (node && (node.type === firstToUpper(passiveType) || (node.type === 'Normal' && !node.isAttribute && firstToUpper(passiveType) === 'Small') || (node.type === 'Normal' && node.isAttribute && firstToUpper(passiveType) === 'Attribute'))) {
      addGrantedMods(mod, out, data);
    }
  }],
  // ------
  ['^(\\d+)% increased Effect of non-Keystone Passive Skills in Radius', (num): JewelFunc => (node, out, data) => {
    if (node && node.type !== 'Keystone' && node.type !== 'ClassStart') out.NewMod('PassiveSkillEffect', 'INC', tonumber(num), data.modSource);
  }],
  ['Notable Passive Skills in Radius grant nothing', (node, out, data) => {
    if (node && node.type === 'Notable') out.NewMod('PassiveSkillHasNoEffect', 'FLAG', true, data.modSource);
  }],
  ['Allocated Small Passive Skills in Radius grant nothing', (node, out, data) => {
    if (node && node.type === 'Normal') out.NewMod('AllocatedPassiveSkillHasNoEffect', 'FLAG', true, data.modSource);
  }],
  ['Notable Passive Skills in Radius are Transformed to instead grant: (\\d+)% increased Mana Cost of Skills and (\\d+)% increased Spell Damage', (num1, num2): JewelFunc => (node, out, data) => {
    if (node && node.type === 'Notable') {
      out.NewMod('PassiveSkillHasOtherEffect', 'FLAG', true, data.modSource);
      out.NewMod('NodeModifier', 'LIST', { mod: mod('ManaCost', 'INC', tonumber(num1), data.modSource) }, data.modSource);
      out.NewMod('NodeModifier', 'LIST', { mod: mod('Damage', 'INC', tonumber(num2), data.modSource, ModFlag.Spell) }, data.modSource);
    }
  }],
  ['Notable Passive Skills in Radius are Transformed to instead grant: Minions take (\\d+)% increased Damage', (num): JewelFunc => (node, out, data) => {
    if (node && node.type === 'Notable') {
      out.NewMod('PassiveSkillHasOtherEffect', 'FLAG', true, data.modSource);
      out.NewMod('NodeModifier', 'LIST', { mod: mod('MinionModifier', 'LIST', { mod: mod('DamageTaken', 'INC', tonumber(num), data.modSource) }) }, data.modSource);
    }
  }],
  ['Notable Passive Skills in Radius are Transformed to instead grant: Minions have (\\d+)% reduced Movement Speed', (num): JewelFunc => (node, out, data) => {
    if (node && node.type === 'Notable') {
      out.NewMod('PassiveSkillHasOtherEffect', 'FLAG', true, data.modSource);
      out.NewMod('NodeModifier', 'LIST', { mod: mod('MinionModifier', 'LIST', { mod: mod('MovementSpeed', 'INC', -tonumber(num)!, data.modSource) }) }, data.modSource);
    }
  }],
];

// Radius jewels that modify the jewel itself based on nearby allocated nodes
export function getPerStat(dst: string, modType: ModType, flags: bigint, stat: string, factor: number): JewelFunc {
  return (node, out, data) => {
    if (node) data[stat] = (data[stat] ?? 0) + out.Sum('BASE', undefined, stat);
    else if (data[stat] !== 0) out.NewMod(dst, modType, Math.floor((data[stat] ?? 0) * factor), data.modSource, flags);
  };
}
export const jewelSelfFuncs: JewelFuncTable = [
  ['Adds 1 to maximum Life per 3 Intelligence in Radius', getPerStat('Life', 'BASE', 0n, 'Int', 1 / 3)],
  ['Adds 1 to Maximum Life per 3 Intelligence Allocated in Radius', getPerStat('Life', 'BASE', 0n, 'Int', 1 / 3)],
  ['1% increased Evasion Rating per 3 Dexterity Allocated in Radius', getPerStat('Evasion', 'INC', 0n, 'Dex', 1 / 3)],
  ['1% increased Claw Physical Damage per 3 Dexterity Allocated in Radius', getPerStat('PhysicalDamage', 'INC', ModFlag.Claw, 'Dex', 1 / 3)],
  ['1% increased Melee Physical Damage while Unarmed per 3 Dexterity Allocated in Radius', getPerStat('PhysicalDamage', 'INC', ModFlag.Unarmed, 'Dex', 1 / 3)],
  ['3% increased Totem Life per 10 Strength in Radius', getPerStat('TotemLife', 'INC', 0n, 'Str', 3 / 10)],
  ['3% increased Totem Life per 10 Strength Allocated in Radius', getPerStat('TotemLife', 'INC', 0n, 'Str', 3 / 10)],
  ['Adds 1 maximum Lightning Damage to Attacks per 1 Dexterity Allocated in Radius', getPerStat('LightningMax', 'BASE', ModFlag.Attack, 'Dex', 1)],
  ['5% increased Chaos damage per 10 Intelligence from Allocated Passives in Radius', getPerStat('ChaosDamage', 'INC', 0n, 'Int', 5 / 10)],
  ['-1 Strength per 1 Strength on Allocated Passives in Radius', getPerStat('Str', 'BASE', 0n, 'Str', -1)],
  ['1% additional Physical Damage Reduction per 10 Strength on Allocated Passives in Radius', getPerStat('PhysicalDamageReduction', 'BASE', 0n, 'Str', 1 / 10)],
  ['2% increased Life Recovery Rate per 10 Strength on Allocated Passives in Radius', getPerStat('LifeRecoveryRate', 'INC', 0n, 'Str', 2 / 10)],
  ['3% increased Life Recovery Rate per 10 Strength on Allocated Passives in Radius', getPerStat('LifeRecoveryRate', 'INC', 0n, 'Str', 3 / 10)],
  ['-1 Intelligence per 1 Intelligence on Allocated Passives in Radius', getPerStat('Int', 'BASE', 0n, 'Int', -1)],
  ['0.4% of Energy Shield Regenerated per Second for every 10 Intelligence on Allocated Passives in Radius', getPerStat('EnergyShieldRegenPercent', 'BASE', 0n, 'Int', 0.4 / 10)],
  ['regenerate 0.4% of energy shield per second for every 10 Intelligence on Allocated Passives in Radius', getPerStat('EnergyShieldRegenPercent', 'BASE', 0n, 'Int', 0.4 / 10)],
  ['2% increased Mana Recovery Rate per 10 Intelligence on Allocated Passives in Radius', getPerStat('ManaRecoveryRate', 'INC', 0n, 'Int', 2 / 10)],
  ['3% increased Mana Recovery Rate per 10 Intelligence on Allocated Passives in Radius', getPerStat('ManaRecoveryRate', 'INC', 0n, 'Int', 3 / 10)],
  ['-1 Dexterity per 1 Dexterity on Allocated Passives in Radius', getPerStat('Dex', 'BASE', 0n, 'Dex', -1)],
  ['2% increased Movement Speed per 10 Dexterity on Allocated Passives in Radius', getPerStat('MovementSpeed', 'INC', 0n, 'Dex', 2 / 10)],
  ['3% increased Movement Speed per 10 Dexterity on Allocated Passives in Radius', getPerStat('MovementSpeed', 'INC', 0n, 'Dex', 3 / 10)],
];
export const jewelSelfUnallocFuncs: JewelFuncTable = [
  ['+5% to Critical Strike Multiplier per 10 Strength on Unallocated Passives in Radius', getPerStat('CritMultiplier', 'BASE', 0n, 'Str', 5 / 10)],
  ['+7% to Critical Strike Multiplier per 10 Strength on Unallocated Passives in Radius', getPerStat('CritMultiplier', 'BASE', 0n, 'Str', 7 / 10)],
  ['2% reduced Life Recovery Rate per 10 Strength on Unallocated Passives in Radius', getPerStat('LifeRecoveryRate', 'INC', 0n, 'Str', -2 / 10)],
  ['+15 to maximum Mana per 10 Dexterity on Unallocated Passives in Radius', getPerStat('Mana', 'BASE', 0n, 'Dex', 15 / 10)],
  ['+100 to Accuracy Rating per 10 Intelligence on Unallocated Passives in Radius', getPerStat('Accuracy', 'BASE', 0n, 'Int', 100 / 10)],
  ['+125 to Accuracy Rating per 10 Intelligence on Unallocated Passives in Radius', getPerStat('Accuracy', 'BASE', 0n, 'Int', 125 / 10)],
  ['2% reduced Mana Recovery Rate per 10 Intelligence on Unallocated Passives in Radius', getPerStat('ManaRecoveryRate', 'INC', 0n, 'Int', -2 / 10)],
  ['+3% to Damage over Time Multiplier per 10 Intelligence on Unallocated Passives in Radius', getPerStat('DotMultiplier', 'BASE', 0n, 'Int', 3 / 10)],
  ['2% reduced Movement Speed per 10 Dexterity on Unallocated Passives in Radius', getPerStat('MovementSpeed', 'INC', 0n, 'Dex', -2 / 10)],
  ['+125 to Accuracy Rating per 10 Dexterity on Unallocated Passives in Radius', getPerStat('Accuracy', 'BASE', 0n, 'Dex', 125 / 10)],
  ['Grants all bonuses of Unallocated Small Passive Skills in Radius', (node, out, data) => {
    if (node) {
      if (node.type === 'Normal') {
        data.modList = data.modList ?? new ModList();

        // Filter out "Condition:ConnectedTo" mods as these nodes are not technically allocated by this jewel func
        for (const mod of out.list as Mod[]) {
          if (!mod.name.startsWith('Condition:ConnectedTo')) data.modList.AddMod(mod);
        }
      }
    } else if (data.modList) {
      out.AddList(data.modList.list);
    }
  }],
];

// Radius jewels with bonuses conditional upon attributes of nearby nodes
export function getThreshold(attrib: string | string[], name: string, modType: ModType, value: any, ...rest: any[]): JewelFunc {
  const baseMod = mod(name, modType, value, '', ...rest);
  return (node, out, data) => {
    if (node) {
      if (typeof attrib === 'object') {
        for (const att of attrib) {
          const nodeVal = out.Sum('BASE', undefined, att);
          data[att] = (data[att] ?? 0) + nodeVal;
          data.total = (data.total ?? 0) + nodeVal;
        }
      } else {
        const nodeVal = out.Sum('BASE', undefined, attrib);
        data[attrib] = (data[attrib] ?? 0) + nodeVal;
        data.total = (data.total ?? 0) + nodeVal;
      }
    } else if ((data.total ?? 0) >= 40) {
      const mod = copyTable(baseMod);
      mod.source = data.modSource;
      if (typeof value === 'object' && value.mod) value.mod.source = data.modSource; // as in Lua: set on the original, after the copy was made
      out.AddMod(mod);
    }
  };
}
// The values captured from these lines arrive as text. Lua turns text into a number when it calculates, so here that is done at once.
export const jewelThresholdFuncs: JewelFuncTable = [
  ['With at least 40 Dexterity in Radius, Frost Blades Melee Damage Penetrates 15% Cold Resistance', getThreshold('Dex', 'ColdPenetration', 'BASE', 15, ModFlag.Melee, { type: 'SkillName', skillName: 'Frost Blades', includeTransfigured: true })],
  ['With at least 40 Dexterity in Radius, Melee Damage dealt by Frost Blades Penetrates 15% Cold Resistance', getThreshold('Dex', 'ColdPenetration', 'BASE', 15, ModFlag.Melee, { type: 'SkillName', skillName: 'Frost Blades', includeTransfigured: true })],
  ['With at least 40 Dexterity in Radius, Frost Blades has 25% increased Projectile Speed', getThreshold('Dex', 'ProjectileSpeed', 'INC', 25, { type: 'SkillName', skillName: 'Frost Blades', includeTransfigured: true })],
  ['With at least 40 Dexterity in Radius, Ice Shot has 25% increased Area of Effect', getThreshold('Dex', 'AreaOfEffect', 'INC', 25, { type: 'SkillName', skillName: 'Ice Shot' })],
  ['Ice Shot Pierces 5 additional Targets with 40 Dexterity in Radius', getThreshold('Dex', 'PierceCount', 'BASE', 5, { type: 'SkillName', skillName: 'Ice Shot' })],
  ['With at least 40 Dexterity in Radius, Ice Shot Pierces 3 additional Targets', getThreshold('Dex', 'PierceCount', 'BASE', 3, { type: 'SkillName', skillName: 'Ice Shot' })],
  ['With at least 40 Dexterity in Radius, Ice Shot Pierces 5 additional Targets', getThreshold('Dex', 'PierceCount', 'BASE', 5, { type: 'SkillName', skillName: 'Ice Shot' })],
  ['With at least 40 Intelligence in Radius, Frostbolt fires 2 additional Projectiles', getThreshold('Int', 'ProjectileCount', 'BASE', 2, { type: 'SkillName', skillName: 'Frostbolt' })],
  ['With at least 40 Intelligence in Radius, Rolling Magma fires an additional Projectile', getThreshold('Int', 'ProjectileCount', 'BASE', 1, { type: 'SkillName', skillName: 'Rolling Magma' })],
  ['With at least 40 Intelligence in Radius, Rolling Magma has 10% increased Area of Effect per Chain', getThreshold('Int', 'AreaOfEffect', 'INC', 10, { type: 'SkillName', skillName: 'Rolling Magma' }, { type: 'PerStat', stat: 'Chain' })],
  ['With at least 40 Intelligence in Radius, Rolling Magma deals 40% more damage per chain', getThreshold('Int', 'Damage', 'MORE', 40, { type: 'SkillName', skillName: 'Rolling Magma' }, { type: 'PerStat', stat: 'Chain' })],
  ['With at least 40 Intelligence in Radius, Rolling Magma deals 50% less damage', getThreshold('Int', 'Damage', 'MORE', -50, { type: 'SkillName', skillName: 'Rolling Magma' })],
  ['With at least 40 Dexterity in Radius, Shrapnel Shot has 25% increased Area of Effect', getThreshold('Dex', 'AreaOfEffect', 'INC', 25, { type: 'SkillName', skillName: 'Shrapnel Shot' })],
  ["With at least 40 Dexterity in Radius, Shrapnel Shot's cone has a 50% chance to deal Double Damage", getThreshold('Dex', 'DoubleDamageChance', 'BASE', 50, { type: 'SkillName', skillName: 'Shrapnel Shot' }, { type: 'SkillPart', skillPart: 2 })],
  ['With at least 40 Dexterity in Radius, Galvanic Arrow deals 50% increased Area Damage', getThreshold('Dex', 'Damage', 'INC', 50, { type: 'SkillName', skillName: 'Galvanic Arrow', includeTransfigured: true }, { type: 'SkillPart', skillPart: 2 })],
  ['With at least 40 Dexterity in Radius, Galvanic Arrow has 25% increased Area of Effect', getThreshold('Dex', 'AreaOfEffect', 'INC', 25, { type: 'SkillName', skillName: 'Galvanic Arrow', includeTransfigured: true })],
  ['With at least 40 Intelligence in Radius, Freezing Pulse fires 2 additional Projectiles', getThreshold('Int', 'ProjectileCount', 'BASE', 2, { type: 'SkillName', skillName: 'Freezing Pulse' })],
  ["With at least 40 Intelligence in Radius, 25% increased Freezing Pulse Damage if you've Shattered an Enemy Recently", getThreshold('Int', 'Damage', 'INC', 25, { type: 'SkillName', skillName: 'Freezing Pulse' }, { type: 'Condition', var: 'ShatteredEnemyRecently' })],
  ['With at least 40 Dexterity in Radius, Ethereal Knives fires 10 additional Projectiles', getThreshold('Dex', 'ProjectileCount', 'BASE', 10, { type: 'SkillName', skillName: 'Ethereal Knives', includeTransfigured: true })],
  ['With at least 40 Dexterity in Radius, Ethereal Knives fires 5 additional Projectiles', getThreshold('Dex', 'ProjectileCount', 'BASE', 5, { type: 'SkillName', skillName: 'Ethereal Knives', includeTransfigured: true })],
  ['With at least 40 Strength in Radius, Molten Strike fires 2 additional Projectiles', getThreshold('Str', 'ProjectileCount', 'BASE', 2, { type: 'SkillName', skillName: 'Molten Strike', includeTransfigured: true })],
  ['With at least 40 Strength in Radius, Molten Strike has 25% increased Area of Effect', getThreshold('Str', 'AreaOfEffect', 'INC', 25, { type: 'SkillName', skillName: 'Molten Strike', includeTransfigured: true })],
  ['With at least 40 Strength in Radius, Molten Strike Projectiles Chain +1 time', getThreshold('Str', 'ChainCountMax', 'BASE', 1, { type: 'SkillName', skillName: 'Molten Strike', includeTransfigured: true })],
  ['With at least 40 Strength in Radius, Molten Strike fires 50% less Projectiles', getThreshold('Str', 'ProjectileCount', 'MORE', -50, { type: 'SkillName', skillName: 'Molten Strike', includeTransfigured: true })],
  ['With at least 40 Strength in Radius, 25% of Glacial Hammer Physical Damage converted to Cold Damage', getThreshold('Str', 'SkillPhysicalDamageConvertToCold', 'BASE', 25, { type: 'SkillName', skillName: 'Glacial Hammer', includeTransfigured: true })],
  ['With at least 40 Strength in Radius, Heavy Strike has a 20% chance to deal Double Damage', getThreshold('Str', 'DoubleDamageChance', 'BASE', 20, { type: 'SkillName', skillName: 'Heavy Strike' })],
  ['With at least 40 Strength in Radius, Heavy Strike has a 20% chance to deal Double Damage.', getThreshold('Str', 'DoubleDamageChance', 'BASE', 20, { type: 'SkillName', skillName: 'Heavy Strike' })],
  ['With at least 40 Strength in Radius, Cleave has +1 to Radius per Nearby Enemy, up to +10', getThreshold('Str', 'AreaOfEffect', 'BASE', 1, { type: 'Multiplier', var: 'NearbyEnemies', limit: 10 }, { type: 'SkillName', skillName: 'Cleave', includeTransfigured: true })],
  ['With at least 40 Strength in Radius, Cleave has +0.1 metres to Radius per Nearby Enemy, up to a maximum of +1 metre', getThreshold('Str', 'AreaOfEffect', 'BASE', 1, { type: 'Multiplier', var: 'NearbyEnemies', limit: 10 }, { type: 'SkillName', skillName: 'Cleave', includeTransfigured: true })],
  ['With at least 40 Strength in Radius, Cleave grants Fortify on Hit', getThreshold('Str', 'ExtraSkillMod', 'LIST', { mod: flag('Condition:Fortified') }, { type: 'SkillName', skillName: 'Cleave', includeTransfigured: true })],
  ['With at least 40 Strength in Radius, Hits with Cleave Fortify', getThreshold('Str', 'ExtraSkillMod', 'LIST', { mod: flag('Condition:Fortified') }, { type: 'SkillName', skillName: 'Cleave', includeTransfigured: true })],
  ['With at least 40 Dexterity in Radius, Dual Strike has a 20% chance to deal Double Damage with the Main-Hand Weapon', getThreshold('Dex', 'DoubleDamageChance', 'BASE', 20, { type: 'SkillName', skillName: 'Dual Strike', includeTransfigured: true }, { type: 'Condition', var: 'MainHandAttack' })],
  ['With at least 40 Dexterity in Radius, Dual Strike has (\\d+)% increased Attack Speed while wielding a Claw', (num) => getThreshold('Dex', 'Speed', 'INC', tonumber(num), { type: 'SkillName', skillName: 'Dual Strike', includeTransfigured: true }, { type: 'Condition', var: 'UsingClaw' })],
  ['With at least 40 Dexterity in Radius, Dual Strike has \\+(\\d+)% to Critical Strike Multiplier while wielding a Dagger', (num) => getThreshold('Dex', 'CritMultiplier', 'BASE', tonumber(num), { type: 'SkillName', skillName: 'Dual Strike', includeTransfigured: true }, { type: 'Condition', var: 'UsingDagger' })],
  ['With at least 40 Dexterity in Radius, Dual Strike has (\\d+)% increased Accuracy Rating while wielding a Sword', (num) => getThreshold('Dex', 'Accuracy', 'INC', tonumber(num), { type: 'SkillName', skillName: 'Dual Strike', includeTransfigured: true }, { type: 'Condition', var: 'UsingSword' })],
  ['With at least 40 Dexterity in Radius, Dual Strike Hits Intimidate Enemies for 4 seconds while wielding an Axe', getThreshold('Dex', 'EnemyModifier', 'LIST', { mod: flag('Condition:Intimidated') }, { type: 'Condition', var: 'UsingAxe' })],
  ["With at least 40 Intelligence in Radius, Raised Zombies' Slam Attack has 100% increased Cooldown Recovery Speed", getThreshold('Int', 'MinionModifier', 'LIST', { mod: mod('CooldownRecovery', 'INC', 100, { type: 'SkillId', skillId: 'ZombieSlam' }) })],
  ["With at least 40 Intelligence in Radius, Raised Zombies' Slam Attack deals 30% increased Damage", getThreshold('Int', 'MinionModifier', 'LIST', { mod: mod('Damage', 'INC', 30, { type: 'SkillId', skillId: 'ZombieSlam' }) })],
  ['With at least 40 Dexterity in Radius, Viper Strike deals 2% increased Attack Damage for each Poison on the Enemy', getThreshold('Dex', 'Damage', 'INC', 2, ModFlag.Attack, { type: 'SkillName', skillName: 'Viper Strike', includeTransfigured: true }, { type: 'Multiplier', actor: 'enemy', var: 'PoisonStack' })],
  ['With at least 40 Dexterity in Radius, Viper Strike deals 2% increased Damage with Hits and Poison for each Poison on the Enemy', getThreshold('Dex', 'Damage', 'INC', 2, 0n, KeywordFlag.Hit | KeywordFlag.Poison, { type: 'SkillName', skillName: 'Viper Strike', includeTransfigured: true }, { type: 'Multiplier', actor: 'enemy', var: 'PoisonStack' })],
  ['With at least 40 Intelligence in Radius, Spark fires 2 additional Projectiles', getThreshold('Int', 'ProjectileCount', 'BASE', 2, { type: 'SkillName', skillName: 'Spark', includeTransfigured: true })],
  ['With at least 40 Intelligence in Radius, Blight has 50% increased Hinder Duration', getThreshold('Int', 'SecondaryDuration', 'INC', 50, { type: 'SkillName', skillName: 'Blight', includeTransfigured: true })],
  ['With at least 40 Intelligence in Radius, Enemies Hindered by Blight take 25% increased Chaos Damage', getThreshold('Int', 'ExtraSkillMod', 'LIST', { mod: mod('ChaosDamageTaken', 'INC', 25, { type: 'GlobalEffect', effectType: 'Debuff', effectName: 'Hinder' }) }, { type: 'SkillName', skillName: 'Blight', includeTransfigured: true }, { type: 'ActorCondition', actor: 'enemy', var: 'Hindered' })],
  ['With 40 Intelligence in Radius, 20% of Glacial Cascade Physical Damage Converted to Cold Damage', getThreshold('Int', 'SkillPhysicalDamageConvertToCold', 'BASE', 20, { type: 'SkillName', skillName: 'Glacial Cascade', includeTransfigured: true })],
  ['With at least 40 Intelligence in Radius, 20% of Glacial Cascade Physical Damage Converted to Cold Damage', getThreshold('Int', 'SkillPhysicalDamageConvertToCold', 'BASE', 20, { type: 'SkillName', skillName: 'Glacial Cascade', includeTransfigured: true })],
  ['With 40 total Intelligence and Dexterity in Radius, Elemental Hit and Wild Strike deal 50% less Fire Damage', getThreshold(['Int', 'Dex'], 'FireDamage', 'MORE', -50, { type: 'SkillName', skillNameList: ['Elemental Hit', 'Wild Strike'], includeTransfigured: true })],
  ['With 40 total Strength and Intelligence in Radius, Elemental Hit and Wild Strike deal 50% less Cold Damage', getThreshold(['Str', 'Int'], 'ColdDamage', 'MORE', -50, { type: 'SkillName', skillNameList: ['Elemental Hit', 'Wild Strike'], includeTransfigured: true })],
  ['With 40 total Dexterity and Strength in Radius, Elemental Hit and Wild Strike deal 50% less Lightning Damage', getThreshold(['Dex', 'Str'], 'LightningDamage', 'MORE', -50, { type: 'SkillName', skillNameList: ['Elemental Hit', 'Wild Strike'], includeTransfigured: true })],
  ['With 40 total Intelligence and Dexterity in Radius, Prismatic Skills deal 50% less Fire Damage', getThreshold(['Int', 'Dex'], 'FireDamage', 'MORE', -50, { type: 'SkillType', skillType: SkillType.RandomElement })],
  ['With 40 total Strength and Intelligence in Radius, Prismatic Skills deal 50% less Cold Damage', getThreshold(['Str', 'Int'], 'ColdDamage', 'MORE', -50, { type: 'SkillType', skillType: SkillType.RandomElement })],
  ['With 40 total Dexterity and Strength in Radius, Prismatic Skills deal 50% less Lightning Damage', getThreshold(['Dex', 'Str'], 'LightningDamage', 'MORE', -50, { type: 'SkillType', skillType: SkillType.RandomElement })],
  ['With 40 total Dexterity and Strength in Radius, Spectral Shield Throw Chains +4 times', getThreshold(['Dex', 'Str'], 'ChainCountMax', 'BASE', 4, { type: 'SkillName', skillName: 'Spectral Shield Throw', includeTransfigured: true })],
  ['With 40 total Dexterity and Strength in Radius, Spectral Shield Throw fires 75% less Shard Projectiles', getThreshold(['Dex', 'Str'], 'ProjectileCount', 'MORE', -75, { type: 'SkillName', skillName: 'Spectral Shield Throw', includeTransfigured: true })],
  ['With at least 40 Intelligence in Radius, Blight inflicts Withered for 2 seconds', getThreshold('Int', 'ExtraSkillMod', 'LIST', { mod: mod('Condition:CanWither', 'FLAG', true) }, { type: 'SkillName', skillName: 'Blight', includeTransfigured: true })],
  ['With at least 40 Intelligence in Radius, Blight has 30% reduced Cast Speed', getThreshold('Int', 'Speed', 'INC', -30, { type: 'SkillName', skillName: 'Blight', includeTransfigured: true })],
  ['With at least 40 Intelligence in Radius, Fireball cannot ignite', getThreshold('Int', 'ExtraSkillMod', 'LIST', { mod: flag('CannotIgnite') }, { type: 'SkillName', skillName: 'Fireball' })],
  ['With at least 40 Intelligence in Radius, Fireball has \\+(\\d+)% chance to inflict scorch', (num) => getThreshold('Int', 'EnemyScorchChance', 'BASE', tonumber(num), { type: 'SkillName', skillName: 'Fireball' })],
  ['With at least 40 Intelligence in Radius, Discharge has 60% less Area of Effect', getThreshold('Int', 'AreaOfEffect', 'MORE', -60, { type: 'SkillName', skillName: 'Discharge', includeTransfigured: true })],
  ['With at least 40 Intelligence in Radius, Discharge Cooldown is 250 ms', getThreshold('Int', 'CooldownRecovery', 'OVERRIDE', 0.25, { type: 'SkillName', skillName: 'Discharge', includeTransfigured: true })],
  ['With at least 40 Intelligence in Radius, Discharge deals 60% less Damage', getThreshold('Int', 'Damage', 'MORE', -60, { type: 'SkillName', skillName: 'Discharge', includeTransfigured: true })],
  ["With at least 40 Intelligence in Radius, (\\d+)% of Damage taken Recouped as Mana if you've Warcried Recently", (num) => getThreshold('Int', 'ManaRecoup', 'BASE', tonumber(num), { type: 'Condition', var: 'UsedWarcryRecently' })],
  ['With at least 40 Intelligence in Radius, Fireball Projectiles gain Radius as they travel farther, up to \\+(\\d+) Radius', (num) => getThreshold('Int', 'AreaOfEffect', 'BASE', tonumber(num), { type: 'DistanceRamp', ramp: [[0, 0], [50, 1]] })],
  ['With at least 40 Intelligence in Radius, Projectiles gain radius as they travel farther, up to a maximum of \\+([\\d\\.]+) metres? to radius', (num) => getThreshold('Int', 'AreaOfEffect', 'BASE', tonumber(num)! * 10, { type: 'DistanceRamp', ramp: [[0, 0], [50, 1]] })],
];

const setJewelFunc = (k: string, func: (...args: any[]) => any, type: string) => jewelFuncList.set(lower(k), { func, type, re: k.includes('(') ? new RegExp(lower(k), 's') : undefined });
// Jewels that modify nodes
for (const [k, v] of jewelOtherFuncs) {
  setJewelFunc(k, (cap1, cap2, cap3, cap4, cap5) => {
    // Need to not modify any nodes already modified by timeless jewels
    // Some functions return a function instead of simply adding mods, so if
    // we don't see a node right away, run the outer function first
    const innerFuncOrNil = v(cap1, cap2, cap3, cap4, cap5);
    // In all (current) cases, there is only one nested layer, so no need for recursion
    return (node: any, out: any, other: any) => innerFuncOrNil(node, out, other);
  }, 'Other');
}
for (const [k, v] of jewelSelfFuncs) setJewelFunc(k, v, 'Self');
for (const [k, v] of jewelSelfUnallocFuncs) setJewelFunc(k, v, 'SelfUnalloc');
// Threshold Jewels
for (const [k, v] of jewelThresholdFuncs) setJewelFunc(k, v, 'Threshold');

// not ported: the list of unsupported lines written to ../unsupported.txt, a debugging aid that is switched off in Lua
/** Every line parsed so far. Lua fills this from Data/ModCache.lua; here it starts empty. */
export const parseModCache: Record<string, ParseResult> = Object.create(null);
/** The modifiers of a line, and the part of the line that was not understood. Compare `extra` with undefined: an empty text still counts, as in Lua. */
export function parseMod(line: string, _isComb?: boolean): ParseResult {
  if (!built) buildLists();
  if (!parseModCache[line]) {
    let [modList, extra] = parseModInOrder(line, 1);
    if (modList && extra !== undefined) [modList, extra] = parseModInOrder(line, 2);
    parseModCache[line] = [modList, extra];
  }
  return copyTable(parseModCache[line]);
}
