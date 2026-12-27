// Path of Building's Modules/Common.lua (the helpers that are not drawing, files, network or the class system) and the
// colour codes, their helpers and GlobalCache from Data/Global.lua, at commit cce19dded62c.
// Lua strings are bytes. Where a function works on raw bytes, the string here holds one byte per character ("binary string").
import { ModDB, round } from './modStore.ts';

export { round };

// not ported: common.curl, common.xml, common.base64, prerequire, profiler, native libraries of the desktop program
// not ported: coroutine.create, coroutine._list, the desktop program's frame scheduling
// not ported: newClass, new, parentCall, parentIndex and the other class functions, TypeScript has classes

/** The number settings Main.lua holds, with its defaults. formatNumSep reads them. */
export const main: { showThousandsSeparators: boolean; thousandsSeparator: string; decimalSeparator: string } = { showThousandsSeparators: true, thousandsSeparator: ',', decimalSeparator: '.' };

/** Lua's tostring: numbers are written as %.14g. */
export function tostring(v: any): string {
  if (v === undefined || v === null) return 'nil';
  if (typeof v !== 'number') return String(v);
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
  if (v === 0) return Object.is(v, -0) ? '-0' : '0';
  const [digits, exp] = v.toExponential(13).split('e'), e = Number(exp);
  if (e < -4 || e >= 14) return `${digits.replace(/\.?0+$/, '')}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  const fixed = v.toFixed(13 - e);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}
/** Lua's tonumber: undefined, not NaN, for text that is no number. */
export function tonumber(v: any, base?: number): number | undefined {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (base !== undefined && base !== 10) {
    const digits = '0123456789abcdefghijklmnopqrstuvwxyz'.slice(0, base), t = s.toLowerCase().replace(/^-/, '');
    return t !== '' && [...t].every((c) => digits.includes(c)) ? parseInt(s, base) : undefined;
  }
  if (/^[+-]?0x[0-9a-f]+$/i.test(s)) return s.startsWith('-') ? -Number(s.slice(1)) : Number(s.replace(/^\+/, ''));
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : undefined;
}

/** Lua's # for a table: the length of a list, or how far the keys 1, 2, 3... of a map go. */
export function tableLength(tbl: any): number {
  if (Array.isArray(tbl)) return tbl.length;
  let n = 0;
  while (tbl[n + 1] !== undefined && tbl[n + 1] !== null) n++;
  return n;
}

const toBytes = (text: string) => { let out = ''; for (const b of new TextEncoder().encode(text)) out += String.fromCharCode(b); return out; };
const byte = (b: string, i: number): number | undefined => { const c = b.charCodeAt(i - 1); return Number.isNaN(c) ? undefined : c; };

export function codePointToUTF8(codePoint: number): string {
  // The character itself: strings here are not UTF-8 bytes
  if (codePoint >= 0xD800 && codePoint <= 0xDFFF) return '?';
  else if (codePoint <= 0x10FFFF) return String.fromCodePoint(codePoint);
  else return '?';
}
/** Takes a binary string of UTF-16LE. The offset counts from 1, as in Lua. */
export function convertUTF16to8(text: string, offset?: number): string {
  offset = offset ?? 1;
  const out: string[] = [];
  let highSurr: number | undefined;
  for (let i = offset; i <= text.length - 1; i += 2) {
    const codeUnit = byte(text, i)! + byte(text, i + 1)! * 256;
    if (codeUnit === 0) break;
    else if (codeUnit >= 0xD800 && codeUnit <= 0xDBFF) highSurr = codeUnit - 0xD800;
    else if (codeUnit >= 0xDC00 && codeUnit <= 0xDFFF) {
      if (highSurr !== undefined) {
        out.push(codePointToUTF8(highSurr * 1024 + codeUnit - 0xDC00 + 0x010000));
        highSurr = undefined;
      }
    } else out.push(codePointToUTF8(codeUnit));
  }
  return out.join('');
}
/** Returns a binary string of UTF-16LE. */
export function codePointToUTF16(codePoint: number): string {
  if (codePoint >= 0xD800 && codePoint <= 0xDFFF) return '?'; // "?\z" in Lua, where \z adds nothing
  else if (codePoint <= 0xFFFF) return String.fromCharCode(codePoint & 0xFF, codePoint >>> 8);
  else if (codePoint <= 0x10FFFF) {
    const highSurr = 0xD800 + ((codePoint - 0x10000) >>> 10);
    const lowSurr = 0xDC00 + ((codePoint - 0x10000) & 0x2FF); // 0x2FF as in the Lua, though 0x3FF looks intended
    return String.fromCharCode(highSurr & 0xFF, highSurr >>> 8, lowSurr & 0xFF, lowSurr >>> 8);
  } else return '?';
}
/** Takes ordinary text and returns a binary string of UTF-16LE. The offset counts UTF-8 bytes from 1, as in Lua. */
export function convertUTF8to16(str: string, offset?: number): string {
  const text = toBytes(str);
  offset = offset ?? 1;
  const out: string[] = [];
  let codePoint = 0;
  let codeUnitRemaining: number | undefined;
  for (let i = offset; i <= text.length; i++) {
    const codeUnit = byte(text, i)!;
    if (codeUnit === 0) break;
    else if (codeUnit <= 0x7F) out.push(String.fromCharCode(codeUnit, 0));
    else if (codeUnit >= 0xC2 && codeUnit <= 0xDF) { codeUnitRemaining = 1; codePoint = codeUnit & 0x1F; }
    else if (codeUnit >= 0xE0 && codeUnit <= 0xEF) { codeUnitRemaining = 2; codePoint = codeUnit & 0x0F; }
    else if (codeUnit >= 0xF0 && codeUnit <= 0xF4) { codeUnitRemaining = 3; codePoint = codeUnit & 0x03; }
    else if (codeUnit >= 0x80 && codeUnit <= 0xBF) {
      if (codeUnitRemaining !== undefined) {
        codePoint = (codePoint << 6) + (codeUnit & 0x3F);
        codeUnitRemaining = codeUnitRemaining - 1;
        if (codeUnitRemaining === 0) {
          out.push(codePointToUTF16(codePoint));
          codeUnitRemaining = undefined;
        }
      } else out.push('?');
    } else out.push('?');
  }
  return out.join('');
}

/** Lua's gsub("%b<>", ""): takes out every <...>, inner pairs included. */
function stripBalanced(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '<') {
      let depth = 1, j = i + 1;
      for (; j < text.length; j++) { if (text[j] === '>') { if (--depth === 0) break; } else if (text[j] === '<') depth++; }
      if (depth === 0) { i = j; continue; }
    }
    out += text[i];
  }
  return out;
}
/** Clean item text by removing or replacing unsupported or redundant characters or sequences */
export function sanitiseText(text: string): string;
export function sanitiseText(text: string | undefined): string | undefined;
export function sanitiseText(text: string | undefined): string | undefined {
  if (text === undefined || text === null) return undefined;
  // Only do these replacements if a char from 128-255 or '<' is found first
  if (!/[^\x00-\x7F]|</.test(text)) return text;
  return stripBalanced(toBytes(text))
    .replace(/\xE2\x80\x90/g, '-') // U+2010 HYPHEN
    .replace(/\xE2\x80\x91/g, '-') // U+2011 NON-BREAKING HYPHEN
    .replace(/\xE2\x80\x92/g, '-') // U+2012 FIGURE DASH
    .replace(/\xE2\x80\x93/g, '-') // U+2013 EN DASH
    .replace(/\xE2\x80\x94/g, '-') // U+2014 EM DASH
    .replace(/\xE2\x80\x95/g, '-') // U+2015 HORIZONTAL BAR
    .replace(/\xE2\x88\x92/g, '-') // U+2212 MINUS SIGN
    .replace(/\xE2\x80\xA2 ?/g, '') // U+2022 BULLET
    .replace(/\xC3\xA4/g, 'a') // U+00E4 LATIN SMALL LETTER A WITH DIAERESIS
    .replace(/\xC3\xB6/g, 'o') // U+00F6 LATIN SMALL LETTER O WITH DIAERESIS
    .replace(/\xC3\xAD/g, 'i') // U+00ED LATIN SMALL LETTER I WITH ACUTE
    .replace(/\xC3\xB3/g, 'o') // U+00F3 LATIN SMALL LETTER O WITH ACUTE
    // single-byte: Windows-1252 and similar
    .replace(/\x96/g, '-') // U+2013 EN DASH
    .replace(/\x97/g, '-') // U+2014 EM DASH
    .replace(/\xE4/g, 'a') // U+00E4 LATIN SMALL LETTER A WITH DIAERESIS
    .replace(/\xF6/g, 'o') // U+00F6 LATIN SMALL LETTER O WITH DIAERESIS
    // unsupported
    .replace(/[\x80-\xFF]/g, '?');
}

/** Convert int to 4 bytes string */
export function intToBytes(int: number): string {
  return String.fromCharCode(int & 0xFF, (int >>> 8) & 0xFF, (int >>> 16) & 0xFF, (int >>> 24) & 0xFF);
}

const toUnsigned = (val: number) => (val < 0 ? val + 0x100000000 : val);
function murmurMix(val: number) {
  val = toUnsigned(val);
  return (val * 0xE995 + ((val * 0x5BD1) & 0xFFFF) * 0x10000) | 0;
}
/** The key is a binary string. */
export function murmurHash2(key: string, seed?: number): number {
  let len = key.length;
  let h = (seed ?? 0) ^ len;
  let o = 1;
  while (len >= 4) {
    let k = bytesToInt(key, o);
    k = murmurMix(k);
    k = k ^ (k >>> 24);
    k = murmurMix(k);
    h = murmurMix(h);
    h = h ^ k;
    o = o + 4;
    len = len - 4;
  }
  if (len > 0) {
    h = h ^ bytesToInt(key, o);
    h = murmurMix(h);
  }
  h = h ^ (h >>> 13);
  h = murmurMix(h);
  h = h ^ (h >>> 15);
  return toUnsigned(h);
}

// These read a binary string. The offset counts from 1, as in Lua.
const bits = (int: number, s: number, e: number) => (int >>> s) & (2 ** (e - s + 1) - 1);
export function bytesToInt(b: string, o?: number): number { return bytesToUInt(b, o) | 0; }
export function bytesToUInt(b: string, o?: number): number {
  o = o ?? 1;
  return (byte(b, o + 0) ?? 0) + (byte(b, o + 1) ?? 0) * 256 + (byte(b, o + 2) ?? 0) * 65536 + (byte(b, o + 3) ?? 0) * 16777216;
}
export function bytesToUShort(b: string, o?: number): number {
  o = o ?? 1;
  return (byte(b, o + 0) ?? 0) + (byte(b, o + 1) ?? 0) * 256;
}
export function bytesToULong(b: string, o?: number): number {
  o = o ?? 1;
  return bytesToUInt(b, o) + bytesToUInt(b, o + 4) * 4294967296;
}
export function bytesToFloat(b: string, o?: number): number {
  const int = bytesToInt(b, o);
  const s = (-1) ** bits(int, 31, 31);
  const e = bits(int, 23, 30) - 127;
  if (e === -127) return 0 * s;
  let m = 1;
  for (let i = 0; i <= 22; i++) m = m + bits(int, i, i) * 2 ** (i - 23);
  return s * m * 2 ** e;
}

// not ported: jsonToLua, it writes Lua source out of JSON; JSON.parse reads it here
// not ported: isMouseInRegion, drawing
// not ported: qFmt, writeLuaTable, they write Lua source to a file

const isTable = (v: any) => v !== null && typeof v === 'object';
/** Make a copy of a table and all subtables, or of the table alone with noRecurse. Like the Lua it drops the class of an object. */
export function copyTable<T>(tbl: T, noRecurse?: boolean): T {
  if (!isTable(tbl)) return tbl;
  const copy = (v: any) => (!noRecurse && isTable(v) ? copyTable(v) : v);
  if (tbl instanceof Map) return new Map([...tbl].map(([k, v]) => [k, copy(v)])) as T;
  const out: any = Array.isArray(tbl) ? [] : {};
  for (const k of Object.keys(tbl as any)) out[k] = copy((tbl as any)[k]);
  return out;
}
const subTableMap = new Map<any, any>();
/** copyTable for tables that point back at themselves. preserveMeta keeps the class of each object. */
export function copyTableSafe<T>(tbl: T, noRecurse?: boolean, preserveMeta?: boolean, isSubTable?: boolean): T {
  const isMap = tbl instanceof Map;
  const out: any = Array.isArray(tbl) ? [] : isMap ? new Map() : preserveMeta ? Object.create(Object.getPrototypeOf(tbl)) : {};
  if (!noRecurse) subTableMap.set(tbl, out);
  const copy = (v: any) => (!noRecurse && isTable(v) ? subTableMap.get(v) ?? copyTableSafe(v, false, preserveMeta, true) : v);
  if (isMap) for (const [k, v] of tbl as Map<any, any>) out.set(k, copy(v));
  else for (const k of Object.keys(tbl as any)) out[k] = copy((tbl as any)[k]);
  if (!noRecurse && !isSubTable) subTableMap.clear();
  return out;
}

export function mergeDB(srcDB: any, modDB: any) {
  if (modDB) {
    srcDB.AddDB(modDB);
    for (const [k, v] of Object.entries(modDB.conditions)) srcDB.conditions[k] = v;
    for (const [k, v] of Object.entries(modDB.multipliers)) srcDB.multipliers[k] = v;
  }
}

export function specCopy(env: any): readonly [ModDB, ModDB, ModDB | undefined] {
  const modDB = new ModDB();
  modDB.AddDB(env.modDB);
  modDB.conditions = copyTable(env.modDB.conditions);
  modDB.multipliers = copyTable(env.modDB.multipliers);
  const enemyDB = new ModDB();
  if (env.enemyDB) {
    enemyDB.AddDB(env.enemyDB);
    enemyDB.conditions = copyTable(env.enemyDB.conditions);
    enemyDB.multipliers = copyTable(env.enemyDB.multipliers);
  }
  let minionDB: ModDB | undefined;
  if (env.minion) {
    minionDB = new ModDB();
    minionDB.AddDB(env.minion.modDB);
    minionDB.conditions = copyTable(env.minion.modDB.conditions);
    minionDB.multipliers = copyTable(env.minion.modDB.multipliers);
  }
  return [modDB, enemyDB, minionDB] as const;
}

/** Wipe all keys from the table and return it, or return a new table if no table provided */
export function wipeTable(tbl?: any): any {
  if (!tbl) return {};
  if (tbl instanceof Map) { tbl.clear(); return tbl; }
  if (Array.isArray(tbl)) tbl.length = 0;
  for (const k of Object.keys(tbl)) delete tbl[k];
  return tbl;
}

/** Search a table for a value, and return the corresponding key. For a list that is its index from 0, so compare the answer with undefined. */
export function isValueInTable(tbl: any, val: any): any {
  if (Array.isArray(tbl)) return isValueInArray(tbl, val);
  for (const [k, v] of Object.entries(tbl)) if (val === v) return k;
  return undefined;
}

/** Search an array for a value, and return the corresponding array index. It counts from 0, and 0 is false here: compare with undefined. */
export function isValueInArray(tbl: readonly any[], val: any): number | undefined {
  const i = tbl.indexOf(val);
  return i < 0 ? undefined : i;
}

/** Returns the array index, from 0, of the first element for which the predicate evaluates to true. Compare with undefined. */
export function isValueInArrayPred(table: readonly any[], predicate: (value: any) => any): number | undefined {
  const i = table.findIndex((v) => { const r = predicate(v); return r !== undefined && r !== null && r !== false; });
  return i < 0 ? undefined : i;
}

const weaponSetSlotSuffix = ['', ' Swap', ' Set 3'];
/** "Weapon 1 Swap Jewel Socket 1" -> "Weapon 1 Jewel Socket 1" */
export function baseWeaponSlotName(slotName: string): string { return slotName.replace(/ Swap/g, '').replace(/ Set 3/g, ''); }
/** ("Weapon 1 Jewel Socket 1", 3) -> "Weapon 1 Set 3 Jewel Socket 1". The set counts from 1, as in Lua. */
export function weaponSetSlotName(slotName: string, weaponSet: number): string {
  return baseWeaponSlotName(slotName).replace(/^Weapon \d/, (m) => m + weaponSetSlotSuffix[weaponSet - 1]);
}

/** Pretty-prints a table */
export function prettyPrintTable(tbl: any, pre?: string, outFile?: { write(text: string): void }) {
  pre = pre ?? '';
  const outNames = Object.keys(tbl);
  outNames.sort();
  for (const name of outNames) {
    if (isTable(tbl[name])) prettyPrintTable(tbl[name], `${pre}${name}.`, outFile);
    else if (outFile) outFile.write(`${pre}${name} = ${tostring(tbl[name])}\n`);
    else console.log(`${pre}${name} = ${tostring(tbl[name])}`);
  }
}

export function tableConcat<A, B>(t1: readonly A[], t2: readonly B[]): (A | B)[] { return [...t1, ...t2]; }

/** Simple table value equality. Only the keys of the first are checked, as in Lua. */
export function tableDeepEquals(t1: any, t2: any): boolean {
  if (t1 === t2) return true;
  if (!isTable(t1) || !isTable(t2) || tableLength(t1) !== tableLength(t2)) return false;
  for (const [k, v1] of Object.entries(t1)) {
    if (v1 === undefined || v1 === null) continue; // a nil is not in a Lua table
    const v2 = t2[k];
    if (!(isTable(v1) ? isTable(v2) && tableDeepEquals(v1, v2) : v1 === v2)) return false;
  }
  return true;
}

/** Goes over a table. The Lua one gives the frame back now and then; there are no frames to keep here. */
export function pairsYield<T>(t: Record<string, T>): [string, T][] { return Object.entries(t); }

/** Goes over a table in the order of its keys. f says whether its first key comes before its second. Keys come out as text. */
export function pairsSortByKey<T>(t: Record<string, T>, f?: (a: any, b: any) => boolean): [string, T][] {
  const sortedKeys = Object.keys(t);
  const numeric = sortedKeys.every((k) => tonumber(k) !== undefined);
  const before = f ?? ((a: string, b: string) => (numeric ? Number(a) < Number(b) : a < b));
  sortedKeys.sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));
  return sortedKeys.map((k) => [k, t[k]]);
}

/** Natural sort comparator: whether a comes before b, as table.sort wants it */
export function naturalSortCompare(a: string, b: string): boolean {
  let aIndex = 0, bIndex = 0;
  while (true) {
    const aMatch = a.slice(aIndex).match(/^([^0-9]*)([0-9]+)/), bMatch = b.slice(bIndex).match(/^([^0-9]*)([0-9]+)/);
    let aStr = aMatch?.[1], bStr = bMatch?.[1];
    const aNum = aMatch?.[2], bNum = bMatch?.[2];
    if (aStr === undefined || bStr === undefined) {
      aStr = a.slice(aIndex);
      bStr = b.slice(bIndex);
    }
    const al = aStr.toUpperCase();
    const bl = bStr.toUpperCase();
    if (al !== bl) return al < bl;
    if (aStr !== bStr) return aStr < bStr;
    if (aNum === undefined || bNum === undefined) return a < b;
    const an = Number(aNum);
    const bn = Number(bNum);
    if (an !== bn) return an < bn;
    if (aNum !== bNum) return aNum < bNum;
    aIndex += aMatch![0].length;
    bIndex += bMatch![0].length;
  }
}

/** Rounds down a number to the nearest <dec> decimal places */
export function floor(val: number, dec?: number): number {
  if (dec !== undefined) {
    const mult = 10 ** dec;
    return Math.floor(val * mult + 0.0001) / mult;
  }
  return Math.floor(val);
}

/** Symmetric round with precision: Rounds towards zero to <dec> decimal places. The one in modStore.ts takes no decimals. */
export function roundSymmetric(val: number, dec?: number): number {
  const factor = dec !== undefined ? 10 ** dec : 1;
  if (val >= 0) return Math.floor(val * factor + 0.5) / factor;
  else return Math.ceil(val * factor - 0.5) / factor;
}

/** Use rounding formula for positive numbers always used in corrupted unique roll ranges this is an incorrect way to round numbers. */
export function alwaysPositiveRound(val: number, dec?: number): number {
  if (dec !== undefined) {
    const factor = 10 ** dec;
    return floorSymmetric(val * factor + 0.5) / factor;
  }
  return floorSymmetric(val + 0.5);
}

/** Symmetric floor with precision: Rounds down towards zero to <dec> decimal places. */
export function floorSymmetric(val: number, dec?: number): number {
  const factor = dec !== undefined ? 10 ** dec : 1;
  return Math.trunc(val * factor) / factor;
}

/** Symmetric ceil with precision: Rounds up away from zero to <dec> decimal places. */
export function ceilSymmetric(val: number, dec?: number): number {
  const factor = dec !== undefined ? 10 ** dec : 1;
  if (val >= 0) return Math.ceil(val * factor) / factor;
  else return Math.floor(val * factor) / factor;
}

/** Returns the n-th triangular number. See https://en.wikipedia.org/wiki/Triangular_number */
export function triangular(n: number): number { return (n * (n + 1)) / 2; }

const reverse = (s: string) => [...s].reverse().join('');
/** Formats "1234.56" -> "1,234.5" */
function formatNumSepInner(m: string): string {
  const colour = m.match(/\^x[0-9a-fA-F]{6}/)?.[0] ?? m.match(/\^\d/)?.[0] ?? '';
  const str = m.replace(/\^x[0-9a-fA-F]{6}/g, '').replace(/\^\d/g, '');
  if (str === '' || (colour === '' && m.includes('^'))) return m; // return if we have an invalid color code or a completely stripped number.
  const [, minus, digits, fraction] = str.match(/(-?)(\d+)(\.?\d*)/)!;
  let integer = digits;
  if (main.showThousandsSeparators) {
    const rev1kSep = reverse(main.thousandsSeparator);
    integer = reverse(reverse(integer).replace(/\d\d\d/g, (d) => d + rev1kSep));
    // There will be leading separators if the number of digits are divisible by 3
    // This checks for their presence and removes them
    if (main.thousandsSeparator !== '') {
      if (integer.startsWith(rev1kSep)) integer = [...integer].slice(1).join('');
    }
  }
  return colour + minus + integer + fraction.replace(/\./g, () => main.decimalSeparator);
}
export function formatNumSep(str: string | number): string {
  return tostring(str).replace(/\^?x?[0-9a-fA-F]?[0-9a-fA-F]?[0-9a-fA-F]?[0-9a-fA-F]?[0-9a-fA-F]?[0-9a-fA-F]?-?\d+\.?\d+/g, formatNumSepInner);
}
/** The Lua passes dec on to formatNumSep, which ignores it. */
export function getFormatNumSep(_dec?: number) { return (val: string | number) => formatNumSep(val); }

/** Formats 1234.56 -> "1234.6" [dec=1] */
export function formatRound(val: number, dec?: number): number {
  dec = dec ?? 0;
  return Math.floor(val * 10 ** dec + 0.5) / 10 ** dec;
}
export function getFormatRound(dec?: number) { return (val: number) => formatRound(val, dec); }

/** Formats 12.3456 -> "1234.6%" [dec=1] */
export function formatPercent(val: number | undefined, dec?: number): string {
  dec = dec ?? 0;
  return `${tostring(Math.floor((val ?? 0) * 100 * 10 ** dec + 0.5) / 10 ** dec)}%`;
}
export function getFormatPercent(dec?: number) { return (val: number | undefined) => formatPercent(val, dec); }

/** Formats 1234.56 -> "1234.5s" [dec=1] */
export function formatSec(val: number, dec?: number): string {
  dec = dec ?? 0;
  if (val === 0) return '0s';
  return `${Number.isFinite(val) ? val.toFixed(dec) : tostring(val)}s`;
}
export function getFormatSec(dec?: number) { return (val: number) => formatSec(val, dec); }

// not ported: copyFile, files

export function zip<A, B>(a: readonly A[], b: readonly B[]): [A, B][] { return a.map((v, i) => [v, b[i]]); }

/** Generate a UUID for a skill. The numbers in it count from 1, as in Lua. */
export function cacheSkillUUID(skill: any, env: any): string {
  const strName = skill.activeEffect.grantedEffect.name.replace(/\s+/g, ''); // strip spaces
  const strSlotName = (skill.socketGroup?.slot?.toUpperCase() ?? 'NO_SLOT').replace(/\s+/g, ''); // strip spaces
  let slotIndx = 1;
  let groupIdx = 1;
  if (skill.socketGroup && skill.socketGroup.gemList && skill.activeEffect.srcInstance) {
    for (const [idx, gem] of skill.socketGroup.gemList.entries()) {
      // we compare table addresses rather than names since two of the same gem
      // can be socketed in the same slot
      if (gem === skill.activeEffect.srcInstance) {
        slotIndx = idx + 1;
        break;
      }
    }
  }

  for (const [i, group] of env.build.skillsTab.socketGroupList.entries()) {
    if (skill.socketGroup === group) {
      groupIdx = i + 1;
      break;
    }
  }

  const weaponSet = skill.socketGroup?.usingSkillSet ?? env.weaponSet;
  return `${strName}_${strSlotName}_${tostring(slotIndx)}_${tostring(groupIdx)}_WS${tostring(weaponSet ?? 0)}`;
}

/** Data/Global.lua: results of skills already calculated, by mode and then by the skill's UUID. */
export const GlobalCache: { cachedData: Record<string, Record<string, any>> } = {
  cachedData: { MAIN: {}, CALCS: {}, CALCULATOR: {}, CACHE: {} },
};
/** Data/Global.lua */
export const GlobalGemAssignments: Record<string, any> = {};

export function cacheData(uuid: string, env: any) {
  GlobalCache.cachedData[env.mode][uuid] = {
    Name: env.player.mainSkill.activeEffect.grantedEffect.name,
    Speed: env.player.output.Speed,
    HitSpeed: env.player.output.HitSpeed,
    ManaCost: env.player.output.ManaCost,
    LifeCost: env.player.output.LifeCost,
    ESCost: env.player.output.ESCost,
    RageCost: env.player.output.RageCost,
    HitChance: env.player.output.HitChance,
    AccuracyHitChance: env.player.output.AccuracyHitChance,
    PreEffectiveCritChance: env.player.output.PreEffectiveCritChance,
    CritChance: env.player.output.CritChance,
    TotalDPS: env.player.output.TotalDPS,
    ActiveSkill: env.player.mainSkill,
    Env: env,
  };
}

/** Wipe all the tables associated with Global Cache */
export function wipeGlobalCache() {
  wipeTable(GlobalCache.cachedData.MAIN);
  wipeTable(GlobalCache.cachedData.CALCS);
  wipeTable(GlobalCache.cachedData.CALCULATOR);
}

/** Check if a specific named gem is enabled in a socket group belonging to a skill */
export function supportEnabled(skillName: string, activeSkill: any): any {
  for (const gemInstance of activeSkill.socketGroup.gemList) if (gemInstance.skillId === skillName) return gemInstance.enabled;
  return true;
}

/** string:split. Splits on one character, a colon by default. The first field is blank if the string starts with the separator; repeated separators count once. */
export function split(self: string, sep?: string): string[] {
  sep = sep ?? ':';
  const fields: string[] = [];
  const pattern = new RegExp(`[^${sep.replace(/[\\\]^-]/g, '\\$&')}]+`, 'g');
  // inject a blank entry if self begins with a colon
  if (self.slice(0, 1) === sep) fields.push('');
  fields.push(...(self.match(pattern) ?? []));
  return fields;
}

/** Ceil function with optional base parameter */
export function ceil_b(x: number, base?: number): number { base = base ?? 1; return base * Math.ceil(x / base); }
/** Floor function with optional base parameter */
export function floor_b(x: number, base?: number): number { base = base ?? 1; return base * Math.floor(x / base); }

export function urlEncode(str: string): string {
  return toBytes(str).replace(/[^a-zA-Z0-9_\-.~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}
export function urlDecode(str: string): string {
  const bytes = toBytes(str).replace(/%([0-9a-fA-F]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16)));
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)));
}

const luaClasses: Record<string, string> = { a: 'a-zA-Z', c: '\\x00-\\x1F\\x7F', d: '0-9', l: 'a-z', p: '!-\\/:-@\\[-`{-~', s: '\\s', u: 'A-Z', w: 'a-zA-Z0-9', x: '0-9a-fA-F' };
/** A Lua pattern that is only known when the program runs, such as search text, as a regular expression. Throws on a broken pattern, and on %b, %f and (). */
export function luaPatternToRegExp(pattern: string, flags = ''): RegExp {
  const literal = (c: string) => c.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
  let out = '', i = 0;
  if (pattern[0] === '^') { out = '^'; i = 1; }
  while (i < pattern.length) {
    const c = pattern[i++];
    let item: string;
    if (c === '(' || c === ')') {
      if (c === '(' && pattern[i] === ')') throw new Error('position captures are not carried over');
      out += c;
      continue;
    } else if (c === '$' && i === pattern.length) { out += '$'; continue; }
    else if (c === '.') item = '[^]';
    else if (c === '%') {
      const e = pattern[i++];
      if (e === undefined) throw new Error("malformed pattern (ends with '%')");
      if (e === 'b' || e === 'f') throw new Error(`%${e} is not carried over`);
      const set = luaClasses[e.toLowerCase()];
      if (/[1-9]/.test(e)) { out += `(?:\\${e})`; continue; }
      item = set ? `[${e === e.toLowerCase() ? '' : '^'}${set}]` : literal(e);
    } else if (c === '[') {
      let set = '', neg = false, first = true;
      if (pattern[i] === '^') { neg = true; i++; }
      while (first || pattern[i] !== ']') {
        const s = pattern[i++];
        first = false;
        if (s === undefined) throw new Error("malformed pattern (missing ']')");
        if (s === '%') {
          const e = pattern[i++];
          if (e === undefined) throw new Error("malformed pattern (missing ']')");
          const cls = luaClasses[e.toLowerCase()];
          if (cls && e !== e.toLowerCase()) {
            if (e !== 'S' && e !== 'D') throw new Error(`%${e} in a set is not carried over`);
            set += `\\${e}`;
          } else set += cls ?? literal(e);
        } else if (pattern[i] === '-' && pattern[i + 1] !== undefined && pattern[i + 1] !== ']') { set += `${literal(s)}-${literal(pattern[i + 1])}`; i += 2; }
        else set += literal(s);
      }
      i++;
      item = `[${neg ? '^' : ''}${set}]`;
    } else item = literal(c);
    const q = pattern[i];
    if (q === '*' || q === '+' || q === '?') { item += q; i++; } else if (q === '-') { item += '*?'; i++; }
    out += item;
  }
  return new RegExp(out, flags);
}

/** string:matchOrPattern. Matches Lua patterns that may also hold (a|b). */
export function matchOrPattern(self: string, pattern: string): boolean {
  // Lua's string.sub for a start from 1 and an end that may count from the back
  const sub = (s: string, i: number, j: number) => s.slice(i - 1, j < 0 ? s.length + j + 1 : Math.max(j, i - 1));
  /** Lua's gmatch("%b()") */
  function balanced(s: string): string[] {
    const found: string[] = [];
    for (let i = 0; i < s.length; i++) if (s[i] === '(') {
      let depth = 1, j = i + 1;
      for (; j < s.length; j++) { if (s[j] === ')') { if (--depth === 0) break; } else if (s[j] === '(') depth++; }
      if (depth === 0) { found.push(s.slice(i, j + 1)); i = j; }
    }
    return found;
  }
  function generateOrPatterns(pattern: string): Set<string> {
    const subGroups: { open: number; close: number; patterns: Set<string> }[] = [];
    // find and call generate patterns on all subGroups
    for (const subGroup of balanced(pattern)) {
      // The Lua means to search on from the last group but always starts at 1, so a group written twice is found at its first place both times
      const open = pattern.indexOf(subGroup) + 1, close = open + subGroup.length - 1;
      subGroups.push({ open, close, patterns: generateOrPatterns(subGroup.slice(1, -1)) });
    }

    // generate complete patterns from the subGroup patterns
    let generatedPatterns = [sub(pattern, 1, (subGroups[0]?.open ?? 0) - 1)];
    for (const [i, subGroup] of subGroups.entries()) {
      const regularNextString = sub(pattern, subGroup.close + 1, (subGroups[i + 1]?.open ?? 0) - 1);
      const tempPatterns: string[] = [];
      for (const subPattern of generatedPatterns) for (const subGroupPattern of subGroup.patterns) tempPatterns.push(subPattern + subGroupPattern + regularNextString);
      generatedPatterns = tempPatterns;
    }

    // apply | operators
    const orPatterns = new Set<string>(); // a set to avoid duplicates.
    for (const generatedPattern of generatedPatterns) for (const orPattern of generatedPattern.match(/[^|]+/g) ?? []) orPatterns.add(orPattern);
    return orPatterns;
  }

  const orPatterns = generateOrPatterns(pattern);
  for (const orPattern of orPatterns) if (luaPatternToRegExp(orPattern).test(self)) return true;
  return false;
}

// not ported: ImportBuild, network; reading a pasted code is in build/tabs.ts

export function escapeGGGString(text: string): string {
  return text
    .replace(/<[^>]+>\{([^}]+)\}/g, '$1')
    .replace(/\[([^|\]]+)\]/g, '$1')
    .replace(/\[[^|]+\|([^|]+)\]/g, '$1');
}

/** common.sha1: the SHA-1 of a text as 40 hex digits. */
export function sha1(text: string): string {
  const data = new TextEncoder().encode(text), size = (((data.length + 8) >> 6) + 1) << 6;
  const block = new Uint8Array(size), view = new DataView(block.buffer);
  block.set(data);
  block[data.length] = 0x80;
  view.setUint32(size - 8, Math.floor(data.length / 0x20000000));
  view.setUint32(size - 4, data.length << 3);
  const rol = (x: number, n: number) => (x << n) | (x >>> (32 - n));
  const h = [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0], w = new Int32Array(80);
  for (let at = 0; at < size; at += 64) {
    for (let i = 0; i < 80; i++) w[i] = i < 16 ? view.getInt32(at + i * 4) : rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5A827999] : i < 40 ? [b ^ c ^ d, 0x6ED9EBA1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8F1BBCDC] : [b ^ c ^ d, 0xCA62C1D6];
      const t = (rol(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rol(b, 30); b = a; a = t;
    }
    [a, b, c, d, e].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
export function getHashFromString(string: string): string { return sha1(string); }

// used for calculating the hash field of a stat
const GGG_STAT_HASH32_SEED = 0xC58F1A7B;
// used for calculating the trade hash from stat hash fields
const GGG_TRADE_SEED = 0x02312233;
/** extraStat: extra stat for time-lost jewels */
export function HashStats(stats: readonly string[], extraStat?: string): number {
  if (extraStat !== undefined) stats = [...stats, extraStat];
  let statHashes = '';
  for (const statName of stats) {
    const newHash = intToBytes(murmurHash2(statName, GGG_STAT_HASH32_SEED));
    statHashes = statHashes + newHash;
  }
  return murmurHash2(statHashes, GGG_TRADE_SEED);
}

// not ported: applyDDSCoords, drawing

// Data/Global.lua
export const colorCodes: Record<string, string> = {
  NORMAL: '^xC8C8C8',
  MAGIC: '^x8888FF',
  RARE: '^xFFFF77',
  UNIQUE: '^xAF6025',
  RELIC: '^x60C060',
  GEM: '^x74CABF',
  GEMINFO: '^x6F9A98',
  PROPHECY: '^xB54BFF',
  CURRENCY: '^xAA9E82',
  CRAFTED: '^xB8DAF1',
  ENCHANTED: '^xB8DAF1',
  CUSTOM: '^x5CF0BB',
  SOURCE: '^x88FFFF',
  UNSUPPORTED: '^xF05050',
  DISABLED: '^x7F7F7F',
  WARNING: '^xFF9922',
  TIP: '^x80A080',
  FIRE: '^xB97123',
  COLD: '^x3F6DB3',
  LIGHTNING: '^xADAA47',
  CHAOS: '^xD02090',
  POSITIVE: '^x33FF77',
  NEGATIVE: '^xDD0022',
  HIGHLIGHT: '^xFF0000',
  OFFENCE: '^xE07030',
  DEFENCE: '^x8080E0',
  SCION: '^xFFF0F0',
  MARAUDER: '^xE05030',
  WARRIOR: '^xE05030',
  RANGER: '^x70FF70',
  HUNTRESS: '^x70FF70',
  WITCH: '^x7070FF',
  SORCERESS: '^x7070FF',
  DUELIST: '^xE0E070',
  MERCENARY: '^xE0E070',
  TEMPLAR: '^xC040FF',
  DRUID: '^xC040FF',
  SHADOW: '^x30C0D0',
  MONK: '^x30C0D0',
  MAINHAND: '^x50FF50',
  MAINHANDBG: '^x071907',
  OFFHAND: '^xB7B7FF',
  OFFHANDBG: '^x070719',
  SHAPER: '^x55BBFF',
  ELDER: '^xAA77CC',
  FRACTURED: '^xA29160',
  MUTATED: '^xAE2E3B',
  ADJUDICATOR: '^xE9F831',
  BASILISK: '^x00CB3A',
  CRUSADER: '^x2946FC',
  EYRIE: '^xAAB7B8',
  CLEANSING: '^xF24141',
  TANGLE: '^x038C8C',
  CHILLBG: '^x151e26',
  FREEZEBG: '^x0c262b',
  SHOCKBG: '^x191732',
  SCORCHBG: '^x270b00',
  BRITTLEBG: '^x00122b',
  SAPBG: '^x261500',
  SCOURGE: '^xFF6E25',
  CRUCIBLE: '^xFFA500',
  GEMDESCRIPTION: '^xBAAD85',
  SPLITPERSONALITY: '^xFFD62A',
  VESTIGIAL: '^xCBA5F1',
  INTANGIBILITY: '^x9BF4BD',
  MEMORY: '^xBFE2FA',
  SPIRIT: '^xF5D076',
};
colorCodes.WEAPONSET1 = colorCodes.NEGATIVE;
colorCodes.WEAPONSET2 = colorCodes.POSITIVE;
colorCodes.WEAPONSET3 = '^x40A0FF';
colorCodes.STRENGTH = colorCodes.MARAUDER;
colorCodes.DEXTERITY = colorCodes.RANGER;
colorCodes.INTELLIGENCE = colorCodes.WITCH;
colorCodes.LIFE = colorCodes.MARAUDER;
colorCodes.MANA = colorCodes.WITCH;
colorCodes.ES = colorCodes.SOURCE;
colorCodes.WARD = colorCodes.RARE;
colorCodes.ARMOUR = colorCodes.NORMAL;
colorCodes.EVASION = colorCodes.POSITIVE;
colorCodes.RAGE = colorCodes.WARNING;
colorCodes.PHYS = colorCodes.NORMAL;
colorCodes.DESECRATED = colorCodes.RELIC;

export const defaultColorCodes: Record<string, string> = copyTable(colorCodes);
export function updateColorCode(code: string, color: string) {
  if (colorCodes[code]) {
    colorCodes[code] = color.replace(/^0/, '^');
    // not ported: rgbColor for HIGHLIGHT, drawing
  }
}

export function hexToRGB(hex: string): [number, number, number] | undefined {
  hex = hex.replace(/\^x/g, ''); // Remove "^x" prefix
  hex = hex.replace(/0x/g, ''); // Remove "0x" prefix
  hex = hex.replace(/#/g, ''); // Remove '#' if present
  if (hex.length !== 6) return undefined;
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export function colorCodeToMarkupColour(code: string): string {
  code = code.replace(/\^x/g, '');
  const r = parseInt(code.slice(0, 2), 16);
  const g = parseInt(code.slice(2, 4), 16);
  const b = parseInt(code.slice(4, 6), 16);
  return `<rgb(${r}, ${g}, ${b})>`;
}

// not ported: OR64, AND64, XOR64, NOT64, strHex64, the flags are BigInts here and use |, &, ^ and ~
