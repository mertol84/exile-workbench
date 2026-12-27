// Path of Building's modifier store, written again in TypeScript: Modules/ModTools.lua and Classes/ModStore.lua, ModDB.lua and ModList.lua.
// Names and behaviour are kept, so the calculation modules can be carried over line by line. Where Lua and JavaScript differ
// (0 counts as true in Lua, tables start at 1) the Lua meaning is the one kept.
import { matchKeywordFlags } from './flags.ts';
import { defaultHighPrecision, highPrecisionMods } from './generated.ts';

export type ModType = 'BASE' | 'INC' | 'MORE' | 'FLAG' | 'OVERRIDE' | 'LIST' | 'MAX';
/** A condition or scaling rule on a modifier, such as { type: 'PerStat', stat: 'Str', div: 10 }. */
export interface Tag { type: string; [key: string]: any }
export interface Mod { name: string; type: ModType; value: any; flags: bigint; keywordFlags: bigint; source?: string; tags: Tag[]; converted?: boolean }
/** What a question is asked for: the skill, slot and flags that decide which modifiers apply. */
export interface Cfg { flags?: bigint; keywordFlags?: bigint; source?: string; slotName?: string; skillName?: string; skillTypes?: Record<number, boolean>; [key: string]: any }
export interface Actor { modDB?: ModStore; output?: Record<string, any>; player?: Actor; parent?: Actor; enemy?: Actor; [key: string]: any }

/** Lua treats everything but nil and false as true, 0 included. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;
export const round = (val: number, dec?: number) => (dec ? Math.floor(val * 10 ** dec + 0.5) / 10 ** dec : Math.floor(val + 0.5));
export const roundSymmetric = (val: number) => (val >= 0 ? Math.floor(val + 0.5) : Math.ceil(val - 0.5));
export function copyTable<T>(v: T): T {
  if (Array.isArray(v)) return v.map(copyTable) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copyTable(x)])) as T;
  return v;
}

/** modLib.createMod. After the value come the source, the flags and the keyword flags, each optional, and then tags. */
export function createMod(name: string, type: ModType, value: any, ...rest: (string | bigint | Tag)[]): Mod {
  let source: string | undefined, flags = 0n, keywordFlags = 0n, tagStart = 0;
  if (typeof rest[0] === 'string') { source = rest[0]; tagStart = 1; }
  if (typeof rest[1] === 'bigint') { flags = rest[1]; tagStart = 2; }
  if (typeof rest[2] === 'bigint') { keywordFlags = rest[2]; tagStart = 3; }
  return { name, type, value, flags, keywordFlags, source, tags: rest.slice(tagStart) as Tag[] };
}
/** modLib.formatTag: a tag as text, the same for two tags that mean the same. */
export function formatTag(tag: Tag): string {
  const names = Object.keys(tag).filter((k) => k !== 'type').sort();
  return ['type' in tag ? ['type'] : [], names].flat().map((k) => { const v = tag[k]; return `${k}=${v && typeof v === 'object' ? `{${Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? formatTag(x) : String(x))).join(',') : formatTag(v)}}` : String(v)}`; }).join('/');
}
export const compareModParams = (a: Mod, b: Mod) => a.name === b.name && a.type === b.type && a.flags === b.flags && a.keywordFlags === b.keywordFlags && a.tags.length === b.tags.length
  && a.tags.every((t, i) => t.type === b.tags[i].type && formatTag(t) === formatTag(b.tags[i]));
export function setSource(mod: Mod, source: string) { mod.source = source; if (mod.value && typeof mod.value === 'object' && mod.value.mod) mod.value.mod.source = source; return mod; }
/** The part of a source before the colon: "Item" for "Item:Helmet". */
export const sourceType = (mod: Mod) => mod.source?.match(/[^:]+/)?.[0];

const getActor = (store: ModStore, type: string | undefined): Actor | undefined => (type === undefined ? undefined
  : type === 'player' ? store.actor.player ?? store.actor.parent?.player ?? store.actor.enemy?.player : store.actor[type]);
/** Applies a multiplier or a limit to a value that is a number, or to the number inside a value that wraps a modifier. */
function scaled(value: any, change: (n: number) => number) {
  if (value && typeof value === 'object') { const copy = copyTable(value); if (copy.mod) copy.mod.value = change(copy.mod.value); else copy.value = change(copy.value); return copy; }
  return change(value);
}

export abstract class ModStore {
  parent: ModStore | undefined;
  actor: Actor;
  multipliers: Record<string, number> = {};
  conditions: Record<string, boolean | undefined> = {};
  constructor(parent?: ModStore) { this.parent = parent; this.actor = parent?.actor ?? {}; }

  abstract AddMod(mod: Mod): void;
  /** This store's own modifiers under one name, in the order they were added. */
  protected abstract named(name: string): readonly Mod[];
  abstract ReplaceModInternal(mod: Mod): boolean;
  abstract ConvertModInternal(oldName: string, mod: Mod): boolean;

  AddList(list: readonly Mod[] | undefined) { for (const mod of list ?? []) this.AddMod(mod); }
  CopyList(list: readonly Mod[]) { for (const mod of list) this.AddMod(copyTable(mod)); }
  NewMod(name: string, type: ModType, value: any, ...rest: (string | bigint | Tag)[]) { this.AddMod(createMod(name, type, value, ...rest)); }
  ReplaceMod(name: string, type: ModType, value: any, ...rest: (string | bigint | Tag)[]) { const mod = createMod(name, type, value, ...rest); if (!this.ReplaceModInternal(mod)) this.AddMod(mod); }
  ConvertMod(oldName: string, name: string, type: ModType, value: any, ...rest: (string | bigint | Tag)[]) { const mod = createMod(name, type, value, ...rest); if (!this.ConvertModInternal(oldName, mod)) this.AddMod(mod); }
  ScaleAddMod(mod: Mod, scale: number, roundToNearest = false) {
    if (scale === 1 || mod.tags.some((t) => t.unscalable)) return this.AddMod(mod);
    const copy = copyTable(mod);
    let sub = copy;
    if (copy.value && typeof copy.value === 'object') {
      if (copy.value.mod) sub = copy.value.mod;
      else if (copy.value.keyOfScaledMod) { const k = copy.value.keyOfScaledMod; copy.value[k] = copy.value.key === 'level' ? Math.floor(copy.value[k] * scale) : round(copy.value[k] * scale, 2); }
    }
    if (typeof sub.value === 'number') {
      const precision = highPrecisionMods[sub.name]?.[sub.type] ?? (Math.floor(sub.value) !== sub.value ? defaultHighPrecision : undefined);
      if (precision) sub.value = Math.floor(sub.value * scale * 10 ** precision) / 10 ** precision;
      else sub.value = roundToNearest ? roundSymmetric(sub.value * scale) : Math.trunc(round(sub.value * scale, 2));
    }
    this.AddMod(copy);
  }
  ScaleAddList(list: readonly Mod[], scale: number, roundToNearest = false) { if (scale === 1) this.AddList(list); else for (const mod of list) this.ScaleAddMod(mod, scale, roundToNearest); }

  private fits(mod: Mod, cfg: Cfg | undefined, loose = false) {
    const flags = cfg?.flags ?? 0n, source = cfg?.source;
    return (flags & mod.flags) === mod.flags && matchKeywordFlags(cfg?.keywordFlags ?? 0n, mod.keywordFlags) && (!source || sourceType(mod) === source || (loose && mod.source === source));
  }
  Combine(type: ModType, cfg: Cfg | undefined, ...names: string[]) {
    return type === 'MORE' ? this.More(cfg, ...names) : type === 'FLAG' ? this.Flag(cfg, ...names) : type === 'OVERRIDE' ? this.Override(cfg, ...names) : type === 'LIST' ? this.List(cfg, ...names) : type === 'MAX' ? this.Max(cfg, ...names) : this.Sum(type, cfg, ...names);
  }
  Sum(type: ModType, cfg: Cfg | undefined, ...names: string[]): number { return this.sumIn(this, type, cfg, names); }
  private sumIn(context: ModStore, type: ModType, cfg: Cfg | undefined, names: string[]): number {
    let result = 0;
    const limits: Record<string, number> = {};
    for (const name of names) for (const mod of this.named(name)) if (mod.type === type && this.fits(mod, cfg, true)) result += mod.tags.length ? context.EvalMod(mod, cfg, limits) ?? 0 : mod.value;
    return result + (this.parent?.sumIn(context, type, cfg, names) ?? 0);
  }
  SumPositiveValues(type: ModType, cfg: Cfg | undefined, name: string) { return this.Tabulate(type, cfg, name).reduce((n, t) => (t.value > 0 ? n + t.value : n), 0); }
  SumNegativeValues(type: ModType, cfg: Cfg | undefined, name: string) { return this.Tabulate(type, cfg, name).reduce((n, t) => (t.value < 0 ? n + t.value : n), 0); }
  More(cfg: Cfg | undefined, ...names: string[]): number { return this.moreIn(this, cfg, names); }
  private moreIn(context: ModStore, cfg: Cfg | undefined, names: string[]): number {
    let result = 1, precision: number | undefined;
    const limits: Record<string, number> = {};
    for (const name of names) {
      let product = 1;
      for (const mod of this.named(name)) if (mod.type === 'MORE' && this.fits(mod, cfg)) {
        product *= 1 + (mod.tags.length ? context.EvalMod(mod, cfg, limits) ?? 0 : mod.value ?? 0) / 100;
        const own = highPrecisionMods[mod.name]?.[mod.type];
        precision = precision !== undefined ? Math.max(precision, own ?? precision) : own;
      }
      result = precision !== undefined ? Math.floor(result * product * 10 ** precision) / 10 ** precision : result * round(product, 2);
    }
    return result * (this.parent?.moreIn(context, cfg, names) ?? 1);
  }
  Flag(cfg: Cfg | undefined, ...names: string[]): boolean { return this.flagIn(this, cfg, names); }
  private flagIn(context: ModStore, cfg: Cfg | undefined, names: string[]): boolean {
    const asked = cfg?.ignoreSourceInCheckConditions ? { ...cfg, source: undefined } : cfg;
    for (const name of names) for (const mod of this.named(name)) if (mod.type === 'FLAG' && this.fits(mod, asked) && truthy(mod.tags.length ? context.EvalMod(mod, cfg) : mod.value)) return true;
    return this.parent?.flagIn(context, cfg, names) ?? false;
  }
  Override(cfg: Cfg | undefined, ...names: string[]): any { return this.overrideIn(this, cfg, names); }
  private overrideIn(context: ModStore, cfg: Cfg | undefined, names: string[]): any {
    for (const name of names) for (const mod of this.named(name)) if (mod.type === 'OVERRIDE' && this.fits(mod, cfg)) { const value = mod.tags.length ? context.EvalMod(mod, cfg) : mod.value; if (truthy(value)) return value; }
    return this.parent?.overrideIn(context, cfg, names);
  }
  List(cfg: Cfg | undefined, ...names: string[]): any[] { const result: any[] = []; this.listIn(this, result, cfg, names); return result; }
  private listIn(context: ModStore, result: any[], cfg: Cfg | undefined, names: string[]) {
    for (const name of names) for (const mod of this.named(name)) if (mod.type === 'LIST' && this.fits(mod, cfg)) { const value = mod.tags.length ? context.EvalMod(mod, cfg) : mod.value; if (truthy(value)) result.push(value); }
    this.parent?.listIn(context, result, cfg, names);
  }
  /** Every modifier behind a total with the value it has here. Leave the type out for all types. */
  Tabulate(type: ModType | undefined, cfg: Cfg | undefined, ...names: string[]): { value: any; mod: Mod }[] { const result: { value: any; mod: Mod }[] = []; this.tabulateIn(this, result, type, cfg, names); return result; }
  private tabulateIn(context: ModStore, result: { value: any; mod: Mod }[], type: ModType | undefined, cfg: Cfg | undefined, names: string[]) {
    const limits: Record<string, number> = {};
    for (const name of names) for (const mod of this.named(name)) if ((!type || mod.type === type) && this.fits(mod, cfg)) {
      const value = mod.tags.length ? context.EvalMod(mod, cfg, limits) : mod.value;
      if (truthy(value) && (value !== 0 || mod.type === 'OVERRIDE')) result.push({ value, mod });
    }
    this.parent?.tabulateIn(context, result, type, cfg, names);
  }
  Max(cfg: Cfg | undefined, ...names: string[]): number | undefined {
    let max: number | undefined;
    for (const t of this.Tabulate('MAX', cfg, ...names)) { const val = this.EvalMod(t.mod, cfg); if (val > (max ?? 0)) max = val; }
    return max;
  }
  HasMod(type: ModType, cfg: Cfg | undefined, ...names: string[]): boolean {
    return names.some((name) => this.named(name).some((mod) => mod.type === type && this.fits(mod, cfg))) || (this.parent?.HasMod(type, cfg, ...names) ?? false);
  }

  GetCondition(name: string, cfg?: Cfg, noMod = false): boolean {
    if (cfg?.overrideCond && cfg.overrideCond[name] !== undefined) return cfg.overrideCond[name];
    return !!this.conditions[name] || !!this.parent?.GetCondition(name, cfg, true) || (!noMod && this.Flag(cfg, `Condition:${name}`));
  }
  GetMultiplier(name: string, cfg?: Cfg, noMod = false): number {
    const override = noMod ? undefined : this.Override(cfg, `Multiplier:${name}`);
    if (truthy(override)) return override;
    return (this.multipliers[name] ?? 0) + (this.parent?.GetMultiplier(name, cfg, true) ?? 0) + (noMod ? 0 : this.Sum('BASE', cfg, `Multiplier:${name}`));
  }
  GetStat(stat: string, cfg?: Cfg): number {
    const out = this.actor.output;
    if (stat === 'ManaReservedPercent' || stat === 'LifeReservedPercent') {
      const life = stat === 'LifeReservedPercent', total = out?.[life ? 'Life' : 'Mana'];
      if (!total) return 0;
      // Reservation is read from the skill whose buff carries the modifier, as in Path of Building.
      for (const skill of this.actor.activeSkillList ?? []) {
        const buffs: { name: string }[] = skill.buffList ?? [], named = life ? buffs.some((b) => b.name === cfg?.skillName) : buffs[0]?.name === cfg?.skillName;
        const kind = life ? skill.skillTypes?.[12] : skill.skillTypes?.[39], off = life ? skill.skillFlags?.disable : skill.activeEffect?.statSet?.skillFlags?.disable;
        if (kind && !off && buffs[0] && named) return Math.min(Math.floor(((skill.skillData?.[life ? 'LifeReservedBase' : 'ManaReservedBase'] ?? 0) / total) * 100), 100);
      }
      return 0;
    }
    if (stat === 'ManaUnreserved' && out && Number.isNaN(out[stat])) return out.Mana;
    return out?.[stat] ?? cfg?.skillStats?.[stat] ?? 0;
  }

  /** What a modifier is worth for this question, or undefined when one of its tags rules it out. */
  EvalMod(mod: Mod, cfg?: Cfg, globalLimits?: Record<string, number>): any {
    let value = mod.value;
    const multi = (store: ModStore, tag: Tag) => (tag.varList ? (Object.values(tag.varList) as string[]).reduce((n, v) => n + store.GetMultiplier(v, cfg), 0) : store.GetMultiplier(tag.var, cfg));
    const stats = (store: ModStore, tag: Tag) => (tag.statList ? (tag.statList as string[]).reduce((n, s) => n + store.GetStat(s, cfg), 0) : store.GetStat(tag.stat, cfg));
    const limitOf = (store: ModStore, tag: Tag): number | undefined => (tag.limit !== undefined || tag.limitVar ? tag.limit ?? store.GetMultiplier(tag.limitVar, cfg) : undefined);
    const anyOf = (list: any, one: any, test: (v: any) => any) => (list ? Object.values(list).some((v) => truthy(test(v))) : truthy(test(one)));
    for (const tag of mod.tags) {
      if (tag.type === 'Multiplier') {
        let target: ModStore = this, limitTarget: ModStore = this;
        if (tag.limitActor) { const a = getActor(this, tag.limitActor); if (!a?.modDB) return undefined; limitTarget = a.modDB; }
        if (tag.actor) { const a = getActor(this, tag.actor); if (!a?.modDB) return undefined; target = a.modDB; }
        const div = tag.divVar ? this.GetMultiplier(tag.divVar, cfg) : tag.div ?? 1, limit = limitOf(limitTarget, tag);
        let mult = Math.floor(multi(target, tag) / div + 0.0001);
        if (limit !== undefined && !tag.limitTotal && !tag.limitNegTotal) mult = Math.min(mult, limit);
        if (tag.invert && mult !== 0) mult = 1 / mult;
        value = scaled(value, (n) => { const v = n * mult + (tag.base ?? 0); return limit !== undefined && tag.limitTotal ? Math.min(v, limit) : limit !== undefined && tag.limitNegTotal ? Math.max(v, limit) : v; });
      } else if (tag.type === 'MultiplierThreshold') {
        let target: ModStore = this, thresholdTarget: ModStore = this;
        if (tag.thresholdActor) { const a = getActor(this, tag.thresholdActor); if (!a?.modDB) return undefined; thresholdTarget = a.modDB; }
        if (tag.actor) { const a = getActor(this, tag.actor); if (!a?.modDB) return undefined; target = a.modDB; }
        const mult = multi(target, tag), threshold = tag.threshold ?? (tag.thresholdActor ? thresholdTarget : target).GetMultiplier(tag.thresholdVar, cfg);
        if ((tag.upper && mult > threshold) || (tag.equals && mult !== threshold) || (!tag.upper && mult < threshold)) return undefined;
      } else if (tag.type === 'PerStat') {
        const target = getActor(this, tag.actor)?.modDB ?? this, div = tag.divVar ? this.GetMultiplier(tag.divVar, cfg) : tag.div ?? 1, limit = limitOf(this, tag);
        let mult = Math.floor(stats(target, tag) / div + 0.0001);
        if (limit !== undefined && !tag.limitTotal) mult = Math.min(mult, limit);
        value = scaled(value, (n) => { const v = n * mult + (tag.base ?? 0); return limit !== undefined && tag.limitTotal ? Math.min(v, limit) : v; });
      } else if (tag.type === 'PercentStat') {
        const target = getActor(this, tag.actor)?.modDB ?? this, percent = tag.percent ?? this.GetMultiplier(tag.percentVar, cfg), limit = limitOf(this, tag);
        let mult = stats(target, tag) * (truthy(percent) ? percent / 100 : 1);
        if (tag.floor) mult = Math.floor(mult);
        if (limit !== undefined && !tag.limitTotal) mult = Math.min(mult, limit);
        value = scaled(value, (n) => { const v = Math.ceil(n * mult + (tag.base ?? 0)); return limit !== undefined && tag.limitTotal ? Math.min(v, limit) : v; });
      } else if (tag.type === 'StatThreshold') {
        const stat = stats(this, tag), percent = tag.thresholdPercent ?? (tag.thresholdPercentVar ? this.GetMultiplier(tag.thresholdPercentVar, cfg) : undefined);
        const threshold = (tag.threshold ?? this.GetStat(tag.thresholdStat, cfg)) * (percent !== undefined ? percent / 100 : 1);
        if ((tag.upper && stat > threshold) || (!tag.upper && stat < threshold)) return undefined;
      } else if (tag.type === 'DistanceRamp') {
        const dist = cfg?.skillDist, ramp: [number, number][] = tag.ramp;
        if (!truthy(dist)) return undefined;
        if (dist <= ramp[0][0]) value *= ramp[0][1];
        else if (dist >= ramp[ramp.length - 1][0]) value *= ramp[ramp.length - 1][1];
        else for (let i = 0; i < ramp.length - 1; i++) { const at = ramp[i], next = ramp[i + 1]; if (dist <= next[0]) { value *= at[1] + ((next[1] - at[1]) * (dist - at[0])) / (next[0] - at[0]); break; } }
      } else if (tag.type === 'Limit') {
        const limit = tag.limit ?? this.GetMultiplier(tag.limitVar, cfg);
        value = tag.neg ? Math.max(value, -limit) : Math.min(value, limit);
      } else if (tag.type === 'Condition') {
        const w1 = this.actor.weaponData1, w2 = this.actor.weaponData2, allOneH = w1?.countsAsAll1H ? w1 : w2?.countsAsAll1H ? w2 : undefined;
        let match = false;
        for (const name of (tag.varList ? Object.values(tag.varList) : [tag.var]) as string[]) {
          if (tag.neg && allOneH && allOneH[`Added${name}`] !== undefined && allOneH[`Added${name}`] !== null) { if (!allOneH[`Added${name}`]) return undefined; }
          else if (this.GetCondition(name, cfg) || cfg?.skillCond?.[name]) { match = true; break; }
        }
        if (match === !!tag.neg) return undefined;
      } else if (tag.type === 'ActorCondition') {
        const target = tag.actor ? getActor(this, tag.actor)?.modDB : this;
        let match = false;
        if (target && (tag.var || tag.varList)) match = anyOf(tag.varList, tag.var, (v) => target.GetCondition(v, cfg));
        else if (tag.actor && cfg && tag.actor === cfg.actor) match = true;
        if (match === !!tag.neg) return undefined;
      } else if (tag.type === 'ItemCondition') {
        const slot = String(tag.itemSlot).toLowerCase().replace(/[a-z]\w*/g, (w) => w[0].toUpperCase() + w.slice(1)).trim(), list = this.actor.itemList;
        const other = (item: any) => item?.name?.includes("Kalandra's Touch");
        let items: Record<string, any> = {};
        if (tag.allSlots) items = list ?? {};
        else if (list) {
          if (tag.bothSlots) { let a = list[`${slot} 1`], b = list[`${slot} 2`]; if (other(a)) a = b; if (other(b)) b = a; if (a && b) items = { [`${slot} 1`]: a, [`${slot} 2`]: b }; }
          else { let item = list[slot] ?? cfg?.item; if (other(item)) item = list[slot.replace(/[12]$/, (d) => (d === '1' ? '2' : '1'))]; if (item ?? cfg?.item) items = { [slot]: item ?? cfg?.item }; }
        }
        const matches: boolean[] = [];
        for (const [at, item] of Object.entries(items)) {
          if (tag.searchCond && (((!tag.allSlots || item.type !== 'Jewel') && at !== slot) || !tag.excludeSelf)) matches.push(!!item.FindModifierSubstring?.(String(tag.searchCond).toLowerCase(), at.toLowerCase()));
          if (tag.rarityCond) matches.push(item.rarity === tag.rarityCond);
          if (tag.corruptedCond !== undefined) matches.push(item.corrupted === tag.corruptedCond);
        }
        if (matches.some((m) => m === !!tag.neg) || (!Object.keys(items).length && !tag.neg)) return undefined;
      } else if (tag.type === 'SocketedIn') {
        if (!cfg || (!tag.slotName && !tag.keyword && !tag.socketColor && !tag.slotType)) return undefined;
        const match: boolean[] = [];
        if (tag.slotType) match.push(true); // decided in CalcSetup
        else if (tag.slotName) match.push(tag.slotName === cfg.slotName);
        if (tag.keyword) match.push(!!cfg.skillGem?.tags?.[String(tag.keyword).toLowerCase()]);
        else if (tag.socketColor && tag.sockets !== 'all') match.push(tag.socketColor === cfg.socketColor);
        if (tag.sockets) {
          const count = cfg[tag.socketColor === 'R' ? 'strengthGems' : tag.socketColor === 'G' ? 'dexterityGems' : 'intelligenceGems'] ?? 0;
          if (tag.sockets === 'all') { const total = (cfg.intelligenceGems ?? 0) + (cfg.dexterityGems ?? 0) + (cfg.strengthGems ?? 0); match.push(total === count && total > 0); }
          else if (Array.isArray(tag.sockets) && cfg.socketNum) match.push(tag.sockets.includes(cfg.socketNum));
          else if (typeof tag.sockets === 'number') match.push(count < tag.sockets);
          else return undefined;
        }
        if (match.some((m) => m === !!tag.neg)) return undefined;
      } else if (tag.type === 'SkillName') {
        // Path of Building also matches transfigured gems by game id here; Path of Exile 2 has none, so names are compared.
        const asked = String((tag.summonSkill ? cfg?.summonSkillName : cfg?.skillName) ?? '').toLowerCase();
        const same = (name: string) => (tag.partialMatch ? asked.includes(name.toLowerCase()) : name.toLowerCase() === asked);
        if (anyOf(tag.skillNameList, tag.skillName, (n) => !!n && same(n)) === !!tag.neg) return undefined;
      } else if (tag.type === 'SkillId') {
        if (cfg?.skillGrantedEffect?.id !== tag.skillId) return undefined;
      } else if (tag.type === 'SkillPart') {
        if (!cfg) return undefined;
        if (anyOf(tag.skillPartList, tag.skillPart, (p) => p === cfg.skillPart) === !!tag.neg) return undefined;
      } else if (tag.type === 'SkillType') {
        if (anyOf(tag.skillTypeList, tag.skillType, (t) => cfg?.skillTypes?.[t] || undefined) === !!tag.neg) return undefined;
      } else if (tag.type === 'GemTag') {
        const gemTags = cfg?.skillGem?.tags;
        if (anyOf(tag.gemTagList, tag.gemTag, (t) => gemTags?.[String(t).toLowerCase()] || undefined) === !!tag.neg) return undefined;
      } else if (tag.type === 'BaseFlag') {
        const first = cfg?.skillGem?.grantedEffect?.statSets?.[0], match = !!(first ? first.baseFlags?.[tag.baseFlag] : cfg?.baseFlags?.[tag.baseFlag]);
        if (match === !!tag.neg) return undefined;
      } else if (tag.type === 'SlotName') {
        if (!cfg) return undefined;
        if (anyOf(tag.slotNameList, tag.slotName, (s) => s === cfg.slotName) === !!tag.neg) return undefined;
      } else if (tag.type === 'ModFlagOr') {
        if (cfg?.flags === undefined || (cfg.flags & tag.modFlags) === 0n) return undefined;
      } else if (tag.type === 'KeywordFlagAnd') {
        if (cfg?.keywordFlags === undefined || (cfg.keywordFlags & tag.keywordFlags) !== tag.keywordFlags) return undefined;
      } else if (tag.type === 'MonsterTag') {
        const have: string[] | undefined = this.actor.minionData?.monsterTags && Object.values(this.actor.minionData.monsterTags);
        if (!have) return undefined;
        const match = have.some((h) => anyOf(tag.monsterTagList, tag.monsterTag, (n) => !!n && String(n).toLowerCase() === h.toLowerCase()));
        if (match === !!tag.neg) return undefined;
      }
    }
    if (globalLimits) for (const tag of mod.tags) if (tag.globalLimit && tag.globalLimitKey) {
      value ??= 0;
      const used = globalLimits[tag.globalLimitKey] ?? 0;
      if (used + value > tag.globalLimit) value = tag.globalLimit - used;
      globalLimits[tag.globalLimitKey] = used + value;
    }
    return value;
  }
}

const sameSlot = (a: Mod, b: Mod, name = b.name) => a.name === name && a.type === b.type && a.flags === b.flags && a.keywordFlags === b.keywordFlags && a.source === b.source;
/** Modifiers kept by name, for the large databases of a character or an enemy. */
export class ModDB extends ModStore {
  mods = new Map<string, Mod[]>();
  private at(name: string) { let list = this.mods.get(name); if (!list) this.mods.set(name, (list = [])); return list; }
  protected named(name: string) { return this.mods.get(name) ?? []; }
  AddMod(mod: Mod) { this.at(mod.name).push(mod); }
  AddDB(db: ModDB) { for (const [name, list] of db.mods) this.at(name).push(...list); }
  ReplaceModInternal(mod: Mod): boolean {
    const list = this.at(mod.name), i = list.findIndex((m) => sameSlot(m, mod));
    if (i >= 0) { list[i] = mod; return true; }
    return this.parent?.ReplaceModInternal(mod) ?? false;
  }
  ConvertModInternal(oldName: string, mod: Mod): boolean {
    const list = this.mods.get(oldName), i = list?.findIndex((m) => sameSlot(m, mod, oldName) && !m.converted) ?? -1;
    if (!list || i < 0) return this.parent?.ConvertModInternal(oldName, mod) ?? false;
    list.splice(i, 1); mod.converted = true; this.at(mod.name).push(mod);
    return true;
  }
}
/** Modifiers kept in one list, for the short lists of an item, a passive or a skill. */
export class ModList extends ModStore {
  list: Mod[] = [];
  protected named(name: string) { return this.list.filter((m) => m.name === name); }
  AddMod(mod: Mod) { this.list.push(mod); }
  ReplaceModInternal(mod: Mod): boolean {
    const i = this.list.findIndex((m) => sameSlot(m, mod));
    if (i >= 0) { this.list[i] = mod; return true; }
    return this.parent?.ReplaceModInternal(mod) ?? false;
  }
  ConvertModInternal(oldName: string, mod: Mod): boolean {
    const i = this.list.findIndex((m) => sameSlot(m, mod, oldName));
    if (i < 0) return this.parent?.ConvertModInternal(oldName, mod) ?? false;
    this.list[i] = mod;
    return true;
  }
  /** Adds to a modifier that says the same thing, instead of keeping two. */
  MergeMod(mod: Mod, skipNonAdditive = false) {
    if (mod.type === 'BASE' || mod.type === 'INC' || mod.type === 'MORE') { const i = this.list.findIndex((m) => compareModParams(m, mod)); if (i >= 0) { this.list[i] = { ...this.list[i], value: this.list[i].value + mod.value }; return; } }
    if (!skipNonAdditive) this.AddMod(mod);
  }
  MergeNewMod(name: string, type: ModType, value: any, ...rest: (string | bigint | Tag)[]) { this.MergeMod(createMod(name, type, value, ...rest)); }
}

/** Modules/CalcTools.lua: increases and multipliers for some names, together or apart, and a whole value. */
export const calcLib = {
  mods: (store: ModStore, cfg: Cfg | undefined, ...names: string[]): [number, number] => [1 + store.Sum('INC', cfg, ...names) / 100, store.More(cfg, ...names)],
  mod: (store: ModStore, cfg: Cfg | undefined, ...names: string[]) => (1 + store.Sum('INC', cfg, ...names) / 100) * store.More(cfg, ...names),
  val: (store: ModStore, name: string, cfg?: Cfg) => { const base = store.Sum('BASE', cfg, name); return base !== 0 ? base * calcLib.mod(store, cfg, name) : 0; },
  getConvertedModTags: (mod: Mod, multiplier: number, minionMods = false): Tag[] => mod.tags.map((t) => (minionMods && t.type === 'ActorCondition' && t.actor === 'parent' ? { type: 'Condition', var: t.var }
    : t.limitTotal ? { ...copyTable(t), limit: t.limit * multiplier } : copyTable(t))),
};
