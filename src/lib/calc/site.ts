// What the site asks of Path of Building: load a build, change the supports of one skill, and read the sidebar, the Configuration tab
// and the Calcs tab back. Works on the calculation engine in this folder, with the parts of Path of
// Building's window it reads (commit cce19dded62c): Modules/Build.lua RefreshSkillSelectControls, FormatStat, AddDisplayStatList,
// InsertItemWarnings and the warnings of EstimatePlayerProgress, and which options Classes/ConfigTab.lua shows.
import type { PobBreakdown, PobCalcs, PobConfig, PobGraph, PobHands, PobMode, PobOption, PobPart, PobPick, PobPlan, PobRank, PobResult, PobRow, PobSet, PobSetEdit, PobState, PobTip } from '../pobTypes.ts';
import type { PassiveTree } from './build/spec.ts';
import { Build } from './build/tabs.ts';
import { calcLib } from './calcTools.ts';
import { buildOutput, type MiscCalculator } from './calcs.ts';
import { CalcsView } from './calcsView.ts';
import { colorCodes, copyTable, formatNumSep, tonumber, tostring, weaponSetSlotName, wipeGlobalCache } from './common.ts';
import { configOptions } from './configOptions.ts';
import { data } from './data.ts';
import { displayStats, minionDisplayStats, type DisplayStat } from './displayStats.ts';
import { s_format } from './format.ts';
import { SkillType } from './generated.ts';
import { lessThan, luaSort } from './luaSort.ts';
import { addOptionTooltip, Tooltip } from './tooltips.ts';

type Any = Record<string, any>;
/** Lua treats everything but nil and false as true, 0 and "" included. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;
const plain = (s: unknown) => tostring(s).replace(/\^x[\da-fA-F]{6}/g, '').replace(/\^\d/g, '');
/** The answer as the Lua sends it: JSON has no undefined, no infinity (null) and no NaN (null), and dkjson writes 14 digits. */
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value, (_, v) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(14)) : v)));
const hex = (color: string | undefined) => /\^x([\da-fA-F]+)/.exec(color ?? '')?.[1];
/** Lua's pcall, for one value. */
const attempt = <T>(f: () => T): { ok: true; value: T } | { ok: false; value?: undefined } => { try { return { ok: true, value: f() }; } catch { return { ok: false }; } };

/** launch.versionNumber: Path of Building reads its release from a manifest that is not in the pack, so it only knows this. */
const VERSION = '?';

/** What RefreshSkillSelectControls fills in of a dropdown or a field under the main skill. `selIndex` counts from 1. */
interface Choice { list: any[]; selIndex: number; shown: boolean; buf: string }
type ChoiceName = 'statSet' | 'mainSkillPart' | 'mainSkillStageCount' | 'mainSkillMineCount' | 'mainSkillMinion' | 'mainSkillMinionSkill' | 'mainSkillMinionSkillStatSet';
const newControls = (): Record<ChoiceName, Choice> => {
  const one = (): Choice => ({ list: [], selIndex: 1, shown: true, buf: '' });
  return { statSet: one(), mainSkillPart: one(), mainSkillStageCount: one(), mainSkillMineCount: one(), mainSkillMinion: one(), mainSkillMinionSkill: one(), mainSkillMinionSkillStatSet: one() };
};

let build: Build | undefined, view: CalcsView, controls = newControls(), warningLines: string[] = [];
/** An error while working the build out. Path of Building shows it in a window and goes on with what it had, so the results may be old. */
let promptMsg: string | undefined;
let origin = new Map<any, any[]>(), created = new Set<any>();
/** The config sets as they are in the code. */
let pristine: { order: number[]; active: number; sets: Record<number, any> };
let byName: Map<string, any> | undefined;
let ranker: readonly [MiscCalculator, Any] | undefined;
let cells: any[] = [];

const loaded = (): Build => { if (!build) throw new Error('No build is loaded'); return build; };
/** The last error that Path of Building would have put in a window instead of stopping, if any. */
export const engineError = () => promptMsg;

function gemData(name: string): any {
  if (!byName) {
    byName = new Map();
    // A few names belong to two gems: the real one and a copy that a unique item triggers. The real one is wanted, and the same one every time.
    const rank = (id: string) => (id.includes('Unique') || id.includes('Triggered') ? 1000 : 0) + id.length;
    const ids = new Map<string, string>();
    for (const [id, g] of Object.entries<any>(data.gems)) {
      const old = ids.get(g.name);
      if (old === undefined || rank(id) < rank(old) || (rank(id) === rank(old) && id < old)) { ids.set(g.name, id); byName.set(g.name, g); }
    }
  }
  return byName.get(name);
}
function isSupport(inst: any): boolean {
  const g = inst.gemData ?? gemData(inst.nameSpec);
  return !!g?.grantedEffect?.support;
}

// ---- Modules/Build.lua ----

const insertIfNew = (line: string) => { if (!warningLines.includes(line)) warningLines.push(line); };

/** buildMode:OnFrame, the part that works the build out and fills in the choices under the main skill. */
function onFrame() {
  const b = loaded();
  try {
    if (b.buildFlag) { b.OnFrame(); refreshStatList(b); }
    refreshSkillSelectControls(b, controls, b.mainSocketGroup, '');
  } catch (x) { promptMsg ??= String((x as Error)?.message ?? x); }
}
function frame() { loaded().buildFlag = true; onFrame(); }

/** RefreshStatList, for the warnings and the order of the Full DPS skills. The rows themselves are made by statRows. */
function refreshStatList(b: Build) {
  warningLines = [];
  if (b.calcsTab.mainEnv.minion) addDisplayStatList(minionDisplayStats, b.calcsTab.mainEnv.minion);
  addDisplayStatList(displayStats, b.calcsTab.mainEnv.player);
  insertItemWarnings(b);
  insertPointWarnings(b);
}
function addDisplayStatList(statList: DisplayStat[], actor: any) {
  const output = actor.output;
  for (const statData of statList) {
    if (statData.flag && !truthy(actor.mainSkill.activeEffect.statSet.skillFlags[statData.flag])) continue;
    if (!statData.stat) continue;
    let statVal = output[statData.stat];
    if (truthy(statVal) && statData.childStat) statVal = statVal[statData.childStat];
    if (!truthy(statVal)) continue;
    if (statData.condFunc ? truthy(statData.condFunc(statVal, output)) : statVal !== 0) {
      if (statData.stat === 'SkillDPS') luaSort(output.SkillDPS as any[], (a, c) => lessThan(c.dps * c.count, a.dps * a.count));
    }
    if (statData.warnFunc && (!statData.condFunc || truthy(statData.condFunc(statVal, output)))) {
      const v = statData.warnFunc(statVal, output);
      if (truthy(v)) insertIfNew(v as string);
    }
  }
  // Path of Building goes through these in no fixed order.
  for (const [pool, warningFlag] of [['Life', 'LifeCostWarningList'], ['Mana', 'ManaCostWarningList'], ['Runic Ward', 'WardCostWarningList'], ['Rage', 'RageCostWarningList'], ['Energy Shield', 'ESCostWarningList']]) {
    if (output[warningFlag]) insertIfNew('You do not have enough ' + (truthy(output.EnergyShieldProtectsMana) && pool === 'Mana' ? 'Energy Shield and Mana' : pool) + ' to use: ' + output[warningFlag].join(', '));
  }
  for (const [pool, warningFlag] of [['Unreserved life', 'LifePercentCostPercentCostWarningList'], ['Unreserved Mana', 'ManaPercentCostPercentCostWarningList']]) {
    if (output[warningFlag]) insertIfNew('You do not have enough ' + pool + '% to use: ' + output[warningFlag].join(', '));
  }
  if (truthy(output.EternalLifeWarning)) insertIfNew('You cannot pay Life costs of skills while You have Energy Shield and have Eternal Life allocated');
}
function insertItemWarnings(b: Build) {
  let enabledCharms = 0;
  for (const slot of b.itemsTab.orderedSlots as any[]) {
    const item = slot.active && b.itemsTab.items[slot.selItemId];
    if (item && item.type === 'Charm') enabledCharms = enabledCharms + 1;
  }
  const charmLimit = b.calcsTab.mainOutput.CharmLimit, limits = b.calcsTab.mainEnv.itemWarnings;
  if (enabledCharms > charmLimit) insertIfNew(s_format('Enabled charms exceed available charm slots (%d enabled, %d available).', enabledCharms, charmLimit));
  for (const warning of limits.jewelLimitWarning ?? []) insertIfNew('You are exceeding jewel limit with the jewel ' + warning);
  for (const warning of limits.augmentLimitWarning ?? []) insertIfNew('You are exceeding augment limit with: ' + warning);
  for (const warning of limits.socketLimitWarning ?? []) insertIfNew('You have too many gems in your ' + warning + ' socket group');
  for (const warning of limits.lineageSupportGemLimitWarning ?? []) insertIfNew('You have too many ' + warning[0] + ' lineage support gems allocated. Max allowed is ' + tostring(warning[1]) + '.' + (warning[2] ? ' Locations: ' + warning[2].join(', ') : ''));
  for (const warning of limits.gemGroupCountWarning ?? []) insertIfNew('You have too many gem groups allocated. Max allowed is ' + tostring(warning[0]) + '. You have ' + tostring(warning[1]) + ' non-item/non-granted gem groups allocated.');
}
/** The warnings of EstimatePlayerProgress. Build.EstimatePlayerProgress works out the level. */
function insertPointWarnings(b: Build) {
  if (!b.spec) return;
  const [PointsUsed, AscUsed, SecondaryAscUsed, , weaponSet1Used, weaponSet2Used, weaponSet3Used] = (b.spec as any).CountAllocNodes() as number[];
  const weaponSetUsed = [weaponSet1Used, weaponSet2Used, weaponSet3Used];
  const weaponSetCount = Math.max(b.itemsTab.GetWeaponSetCount(), weaponSet3Used > 0 ? 3 : 2);
  // A weapon set point is spent once for a node in every set, so only the most used set costs points
  let weaponSetPointsShared = -Math.max(weaponSet1Used, weaponSet2Used, weaponSet3Used);
  for (let set = 1; set <= weaponSetCount; set++) weaponSetPointsShared = weaponSetPointsShared + weaponSetUsed[set - 1];
  const extra = b.calcsTab.mainOutput?.ExtraPoints ?? 0;
  const extraWeaponSets = b.calcsTab.mainOutput?.PassivePointsToWeaponSetPoints ?? 0;
  const usedMax = 99 + b.maxWeaponSets + extra, ascMax = 8, secondaryAscMax = 8;
  if (PointsUsed - weaponSetPointsShared > usedMax) insertIfNew('You have too many passive points allocated');
  if (AscUsed > ascMax) insertIfNew('You have too many ascendancy points allocated');
  if (SecondaryAscUsed > secondaryAscMax) insertIfNew('You have too many secondary ascendancy points allocated');

  // if you are using more than maxWeaponSets + extraWeaponSets, you are using too many weapon sets
  let warningsWeaponSet = false, weaponSetMostUsed = 0;
  const weaponSetMax = b.maxWeaponSets + extraWeaponSets;
  for (let set = 1; set <= weaponSetCount; set++) {
    if (weaponSetUsed[set - 1] > weaponSetMax) {
      warningsWeaponSet = true;
      insertIfNew(s_format('You have allocated %d too many weapon set %d passives', weaponSetUsed[set - 1] - weaponSetMax, set));
    }
    weaponSetMostUsed = Math.max(weaponSetMostUsed, weaponSetUsed[set - 1]);
  }
  if (!warningsWeaponSet) {
    // The sets with fewer allocated points are the ones with points to spare, since a node allocated in every set is only paid for once.
    for (let set = 1; set <= weaponSetCount; set++) if (weaponSetUsed[set - 1] < weaponSetMostUsed) insertIfNew(s_format('You have %d Weapon set %d passives available', weaponSetMostUsed - weaponSetUsed[set - 1], set));
  }
}

/** Fills in the choices under the main skill. `suffix` is '' for the sidebar and 'Calcs' for the Calcs tab. */
function refreshSkillSelectControls(b: Build, c: Record<ChoiceName, Choice>, mainGroup: number, suffix: '' | 'Calcs') {
  const selByValue = (control: Choice, value: unknown, key: string) => { const at = control.list.findIndex((v) => (v && typeof v === 'object' ? v[key] === value : v === value)); if (at >= 0) control.selIndex = at + 1; };
  // not ported: the socket group and active skill dropdowns, siteCalc sets both itself
  for (const control of Object.values(c)) control.shown = false;
  if (b.skillsTab.socketGroupList.length === 0) return;
  const mainSocketGroup = b.skillsTab.socketGroupList[mainGroup - 1];
  const displaySkillList: any[] = mainSocketGroup['displaySkillList' + suffix], mainActiveSkill: number = mainSocketGroup['mainActiveSkill' + suffix] ?? 1;
  if (!displaySkillList[0]) return;
  const activeSkill = displaySkillList[mainActiveSkill - 1], activeEffect = activeSkill.activeEffect;
  if (!activeEffect) return;
  const src = activeEffect.srcInstance, effect = activeEffect.grantedEffect;
  c.statSet.list = effect.statSets.map((statSet: any, i: number) => ({ val: i + 1, label: statSet.label, grantedEffectId: effect.id }));
  c.statSet.selIndex = src['statSet' + suffix]?.[effect.id] ?? 1;
  c.statSet.shown = true;
  if (effect.parts && effect.parts.length > 1) {
    c.mainSkillPart.shown = true;
    c.mainSkillPart.list = effect.parts.map((part: any, i: number) => ({ val: i + 1, label: part.name }));
    c.mainSkillPart.selIndex = src['skillPart' + suffix] ?? 1;
    const part = effect.parts[c.mainSkillPart.selIndex - 1];
    if (truthy(part.stages)) {
      c.mainSkillStageCount.shown = true;
      c.mainSkillStageCount.buf = tostring(src['skillStageCount' + suffix] ?? part.stagesMin ?? 1);
    }
  }
  activeEffect.statSet = activeEffect.statSet ?? activeEffect.statSetCalcs ?? {};
  activeEffect.statSet.skillFlags = activeEffect.statSet.skillFlags ?? {};
  const skillFlags = activeEffect.statSet.skillFlags;
  if (truthy(skillFlags.mine)) {
    c.mainSkillMineCount.shown = true;
    c.mainSkillMineCount.buf = tostring(src['skillMineCount' + suffix] ?? '');
  }
  if (truthy(skillFlags.multiStage) && !(effect.parts && effect.parts.length > 1)) {
    c.mainSkillStageCount.shown = true;
    c.mainSkillStageCount.buf = tostring(src['skillStageCount' + suffix] ?? activeSkill.skillData.stagesMin ?? 1);
  }
  const minionList = activeSkill.minionList ?? effect.minionList;
  if (truthy(skillFlags.disable) || !(effect.minionList || (minionList && minionList[0]))) return;
  c.mainSkillMinion.list = [];
  if (effect.minionHasItemSet) {
    for (const itemSetId of b.itemsTab.itemSetOrderList) c.mainSkillMinion.list.push({ label: b.itemsTab.itemSets[itemSetId].title ?? 'Default Item Set', itemSetId });
    selByValue(c.mainSkillMinion, src['skillMinionItemSet' + suffix] ?? 1, 'itemSetId');
  } else {
    for (const minionId of minionList ?? []) {
      const minion = b.data.minions[minionId];
      if (minion) c.mainSkillMinion.list.push({ label: minion.name, minionId });
    }
    selByValue(c.mainSkillMinion, src['skillMinion' + suffix] ?? c.mainSkillMinion.list[0], 'minionId');
  }
  c.mainSkillMinion.shown = true;
  c.mainSkillMinionSkill.list = [];
  if (!activeSkill.minion) { c.mainSkillMinion.list.push('<No spectres in build>'); return; }
  const skills: any[] | undefined = activeSkill.minion.activeSkillList;
  if (!skills || !skills[0]) return;
  c.mainSkillMinionSkill.list = skills.map((minionSkill) => minionSkill.activeEffect.grantedEffect.name);
  c.mainSkillMinionSkill.selIndex = src['skillMinionSkill' + suffix] ?? 1;
  c.mainSkillMinionSkill.shown = true;
  c.mainSkillMinionSkillStatSet.list = skills[c.mainSkillMinionSkill.selIndex - 1].activeEffect.grantedEffect.statSets.map((statSet: any) => ({ label: statSet.label, grantedEffectId: effect.id }));
  c.mainSkillMinionSkillStatSet.selIndex = src['skillMinionSkillStatSetIndexLookup' + suffix]?.[effect.id]?.[c.mainSkillMinionSkill.selIndex] ?? 1;
  c.mainSkillMinionSkillStatSet.shown = true;
}

function formatStat(statData: { fmt?: string; pc?: boolean; mod?: boolean; chaosInoc?: boolean; label?: string }, statVal: any, overCapStatVal?: any): string {
  if (statVal && typeof statVal === 'object') return '';
  const val = statVal * (statData.pc || statData.mod ? 100 : 1) - (statData.mod ? 100 : 0);
  let color = statVal >= 0 ? '^7' : statData.chaosInoc ? '^8' : colorCodes.NEGATIVE;
  if (statData.label === 'Unreserved Life' && statVal === 0) color = colorCodes.NEGATIVE;
  let valStr = color + formatNumSep(s_format('%' + statData.fmt, val));
  if (truthy(overCapStatVal) && overCapStatVal > 0) valStr = valStr + '^x808080' + ' (+' + s_format('%d', overCapStatVal) + '%)';
  return valStr;
}

// ---- The pages' questions ----

/** Counts from 1, as mainSocketGroup does. */
function findGroup(skill: string): [number, any] | undefined {
  for (const [i, group] of loaded().skillsTab.socketGroupList.entries()) {
    if (group.enabled !== false && !group.source) {
      for (const inst of origin.get(group) ?? group.gemList) if (inst.nameSpec === skill && inst.enabled !== false) return [i + 1, group];
    }
  }
}
function instance(name: string, level?: number): any {
  const g = gemData(name);
  return { nameSpec: name, level: level ?? 1, quality: 0, enabled: true, count: 1, enableGlobal1: true, enableGlobal2: true, gemId: g?.id, skillId: g?.grantedEffectId };
}

/** The sidebar as Path of Building shows it, with the raw number of each row so two builds can be compared. */
function statRows(rows: PobRow[], list: DisplayStat[], actor: any, prefix: string) {
  const out = actor.output, skill = actor.mainSkill;
  for (const d of list) {
    if (d.flag && !(skill && truthy(skill.activeEffect.statSet.skillFlags[d.flag]))) continue;
    if (d.stat) {
      let v = out[d.stat];
      if (truthy(v) && d.childStat) v = v[d.childStat];
      if (truthy(v) && (d.condFunc ? truthy(d.condFunc(v, out)) : v !== 0) && !d.hideStat) {
        if (d.stat === 'SkillDPS') {
          for (const s of out.SkillDPS) {
            const count = s.count ?? 1;
            rows.push({ label: (count !== 1 ? s_format('%g', count) + 'x ' : '') + plain(s.name), text: plain(formatStat({ fmt: '1.f' }, s.dps * count)), v: s.dps * count, key: prefix + 'SkillDPS:' + plain(s.name) });
          }
        } else if (typeof v === 'number') {
          let text = plain(formatStat(d, v, d.overCapStat ? out[d.overCapStat] : undefined));
          if (d.suffix !== undefined && (!d.suffixCondFunc || truthy(d.suffixCondFunc(v, out)))) {
            const suffix = typeof d.suffix === 'function' ? d.suffix(v, out) : d.suffix;
            if (typeof suffix === 'string') text = text + ' (' + plain(suffix) + ')';
          }
          const warn = truthy(out[d.stat + 'Warning']) || (d.warnFunc && d.warnColor && truthy(d.warnFunc(v, out)));
          rows.push({ label: d.label, text, v, key: prefix + d.stat + (d.childStat ? '.' + d.childStat : '') + '|' + d.label, lower: d.lowerIsBetter ? true : undefined, color: hex(d.color), warn: warn ? true : undefined });
        }
      }
    } else if (d.label && d.condFunc && truthy(d.condFunc(out))) {
      rows.push({ label: d.label, text: plain(tostring(out[d.labelStat!]) + '% (' + tostring(d.val) + ')'), key: prefix + 'label|' + d.label });
    } else if (rows.length > 0 && !rows[rows.length - 1].gap) {
      rows.push({ gap: true });
    }
  }
}
function sidebar(): [PobRow[], string[]] {
  const rows: PobRow[] = [], env = loaded().calcsTab.mainEnv;
  if (env.minion) {
    rows.push({ head: 'Minion' });
    statRows(rows, minionDisplayStats, env.minion, 'minion:');
    rows.push({ head: 'Player' });
  }
  statRows(rows, displayStats, env.player, '');
  return [rows, warningLines.map(plain)];
}

/** Lua's ipairs stops at the first gap, which a build that starts with loose options can leave. */
const upToGap = (list: number[]) => { const at = Array.from(list).indexOf(undefined as any); return at < 0 ? [...list] : list.slice(0, at); };
function configSets(): PobSet[] {
  const tab = loaded().configTab;
  return upToGap(tab.configSetOrderList).map((id) => ({ id, title: plain(tab.configSets[id].title ?? 'Default') }));
}
function describe(): PobState & { version: string } {
  const b = loaded(), groups: PobState['groups'] = [];
  for (const [at, group] of b.skillsTab.socketGroupList.entries()) {
    if (group.enabled !== false && !group.source) {
      const gems: PobState['groups'][number]['gems'] = [];
      for (const inst of origin.get(group) ?? group.gemList) {
        if (inst.enabled !== false && inst.nameSpec) gems.push({ n: inst.nameSpec, l: inst.level, q: inst.quality, s: isSupport(inst) ? true : undefined });
      }
      if (gems.length > 0) groups.push({ i: at + 1, main: at + 1 === b.mainSocketGroup ? true : undefined, gems });
    }
  }
  const spec = b.spec as any;
  return { sets: configSets(), set: b.configTab.activeConfigSetId, groups, level: b.characterLevel, class: spec?.curClassName, ascendancy: spec?.curAscendClassName, version: VERSION };
}

/** Loads the XML inside a Path of Building code, or an empty character for ''. `loadData` in data.ts must have finished. */
export function siteLoad(xml: string, tree: PassiveTree): PobState {
  ranker = undefined;
  origin = new Map(); created = new Set();
  cells = [];
  build = undefined;
  wipeGlobalCache();
  build = xml ? new Build(tree, xml) : new Build(tree);
  view = new CalcsView(build);
  controls = newControls();
  onFrame();
  // Path of Building works a new build out once, also when that changed the level.
  build.buildFlag = false;
  if (promptMsg !== undefined) { const msg = promptMsg; promptMsg = undefined; throw new Error(plain(msg)); }
  const tab = build.configTab;
  pristine = { order: upToGap(tab.configSetOrderList), active: tab.activeConfigSetId, sets: {} };
  for (const id of pristine.order) pristine.sets[id] = copyTable(tab.configSets[id]);
  return json(describe());
}

/** The skill gem that the choices belong to. */
const mainSource = () => {
  const b = loaded(), group = b.skillsTab.socketGroupList[b.mainSocketGroup - 1];
  return group.displaySkillList[group.mainActiveSkill - 1].activeEffect.srcInstance;
};
interface Pick { id: string; control: ChoiceName; label: string; number?: true; /** What Path of Building does when the choice is made. */ change(value: any, index: number): void }
/** The choices under the main skill in Path of Building's sidebar: stat set, skill part, stages, mines, minion and minion skill. */
const PICKS: Pick[] = [
  { id: 'statSet', control: 'statSet', label: 'Part of the skill', change: (value, index) => { const src = mainSource(); src.statSet = src.statSet ?? {}; src.statSet[value.grantedEffectId] = index; } },
  { id: 'part', control: 'mainSkillPart', label: 'Skill part', change: (_, index) => { mainSource().skillPart = index; } },
  { id: 'stages', control: 'mainSkillStageCount', label: 'Stages', number: true, change: (buf) => { mainSource().skillStageCount = tonumber(buf); } },
  { id: 'mines', control: 'mainSkillMineCount', label: 'Active mines', number: true, change: (buf) => { mainSource().skillMineCount = tonumber(buf); } },
  { id: 'minion', control: 'mainSkillMinion', label: 'Minion', change: (value) => {
    const src = mainSource();
    if (value.itemSetId !== undefined) { src.skillMinionItemSet = value.itemSetId; src.skillMinionItemSetCalcs = value.itemSetId; }
    else { src.skillMinion = value.minionId; src.skillMinionCalcs = value.minionId; }
    if (src.nameSpec.startsWith('Spectre:')) src.nameSpec = 'Spectre: ' + value.label;
    else if (src.nameSpec.startsWith('Companion:')) src.nameSpec = 'Companion: ' + value.label;
  } },
  { id: 'minionSkill', control: 'mainSkillMinionSkill', label: 'Minion skill', change: (_, index) => { mainSource().skillMinionSkill = index; } },
  { id: 'minionStatSet', control: 'mainSkillMinionSkillStatSet', label: 'Part of the minion skill', change: (value, index) => {
    const src = mainSource(), all = (src.skillMinionSkillStatSetIndexLookup = src.skillMinionSkillStatSetIndexLookup ?? {});
    all[value.grantedEffectId] = all[value.grantedEffectId] ?? {};
    all[value.grantedEffectId][src.skillMinionSkill] = index;
  } },
];
const optionLabel = (o: any) => plain(o && typeof o === 'object' ? o.label ?? o.val ?? o : o);
function picks(): PobPick[] {
  const out: PobPick[] = [];
  for (const p of PICKS) {
    const c = controls[p.control];
    if (!c.shown) continue;
    if (p.number) out.push({ id: p.id, label: p.label, number: true, value: tonumber(c.buf) });
    else if (c.list.length > 1) out.push({ id: p.id, label: p.label, options: c.list.map(optionLabel), value: c.selIndex });
  }
  return out;
}
function choose(choices: Record<string, number>) {
  let changed = false;
  for (const p of PICKS) {
    const want = choices[p.id], c = controls[p.control];
    if (want === undefined || want === null || !c.shown) continue;
    if (p.number) {
      if (tonumber(c.buf) !== want) { p.change(tostring(want), want); changed = true; }
    } else if (c.list[want - 1] !== undefined && c.selIndex !== want) {
      p.change(c.list[want - 1], want); changed = true;
      // A later choice depends on this one, so the lists are made again before it is read.
      frame();
    }
  }
  if (changed) frame();
}
/** The Calcs tab keeps its own choice of skill, so it is made to follow the sidebar's. */
const SUFFIXED = ['skillPart', 'skillStageCount', 'skillMineCount', 'skillMinion', 'skillMinionItemSet', 'skillMinionSkill', 'skillMinionSkillStatSetIndexLookup'];
function followCalcs(idx: number, group: any) {
  loaded().calcsTab.input.skill_number = idx;
  group.mainActiveSkillCalcs = group.mainActiveSkill;
  const src = group.displaySkillList?.[(group.mainActiveSkill ?? 1) - 1]?.activeEffect?.srcInstance;
  if (src) {
    for (const k of SUFFIXED) src[k + 'Calcs'] = src[k];
    src.statSetCalcs = src.statSet ? copyTable(src.statSet) : undefined;
  }
}

/** A gem such as Cast on Critical, which holds other skills and triggers them. */
const isMeta = (name: string): boolean => !!gemData(name)?.grantedEffect?.skillTypes?.[SkillType.Meta];

/**
 * Makes `skill` the main skill with these supports (null keeps the ones in the build) and returns the sidebar.
 * `held` names the skills socketed in a trigger gem (null keeps the build's), and `show` the one whose numbers are wanted.
 */
export function siteCalc(skill: string, level?: number | null, supports?: string[] | null, choices?: Record<string, number> | null, held?: string[] | null, show?: string | null): PobResult {
  const b = loaded(), skillsTab = b.skillsTab;
  ranker = undefined;
  // Whatever an earlier question changed is undone first: groups made for it go, and the build's own groups get their gems back.
  const list = skillsTab.socketGroupList;
  for (let i = list.length - 1; i >= 0; i--) {
    const g = list[i], own = origin.get(g);
    if (created.has(g)) { list.splice(i, 1); created.delete(g); origin.delete(g); }
    else if (own && g.gemList !== own) { g.gemList = own; skillsTab.ProcessSocketGroup(g); }
  }
  let [idx, group] = findGroup(skill) ?? [0, undefined];
  if (!group) {
    if (!gemData(skill)) throw new Error('Path of Building has no gem named ' + skill);
    group = { label: '', enabled: true, gemList: [instance(skill, level ?? 20)] };
    skillsTab.socketGroupList.push(group);
    idx = skillsTab.socketGroupList.length;
    origin.set(group, [group.gemList[0]]);
    created.add(group);
  }
  if (!origin.has(group)) origin.set(group, group.gemList);
  const meta = isMeta(skill);
  if (!meta) held = undefined;
  const gems: any[] = [], kept: any[] = [], had = new Map<string, any>(), wanted = new Set(held ?? []), seen = new Set<string>();
  for (const inst of origin.get(group)!) {
    if (isSupport(inst)) {
      if (!supports) kept.push(inst); else had.set(inst.nameSpec, inst);
    } else if (inst.nameSpec === skill) {
      if (level !== undefined && level !== null) inst.level = level;
      gems.push(inst);
    } else if (!held || wanted.has(inst.nameSpec)) {
      gems.push(inst); seen.add(inst.nameSpec);
    }
  }
  for (const name of held ?? []) if (!seen.has(name) && gemData(name)) { gems.push(instance(name, 20)); seen.add(name); }
  gems.push(...kept);
  for (const name of supports ?? []) gems.push(had.get(name) ?? instance(name));
  group.gemList = gems;
  skillsTab.ProcessSocketGroup(group);
  b.mainSocketGroup = idx;
  frame();
  // A trigger gem has no numbers of its own, so the first skill in it is shown unless another is asked for.
  const holds: string[] = [];
  let holder: string | undefined;
  for (const inst of gems) {
    if (!isSupport(inst) && inst.nameSpec !== skill) {
      if (meta) holds.push(inst.nameSpec); else if (isMeta(inst.nameSpec)) holder = inst.nameSpec;
    }
  }
  let target = skill;
  if (meta && holds.length > 0) target = show && holds.includes(show) ? show : holds[0];
  for (const [i, s] of (group.displaySkillList ?? []).entries()) {
    const src = s.activeEffect?.srcInstance;
    if (src && src.nameSpec === target) {
      if (group.mainActiveSkill !== i + 1) { group.mainActiveSkill = i + 1; frame(); }
      break;
    }
  }
  if (choices) choose(choices);
  followCalcs(idx, group);
  frame();
  const [rows, warnings] = sidebar();
  const env = b.calcsTab.mainEnv, main = env.player.mainSkill;
  const used: string[] = [];
  for (const e of main?.effectList ?? []) if (e.grantedEffect?.support && e.srcInstance && isSupport(e.srcInstance)) used.push(e.srcInstance.nameSpec);
  return json<PobResult>({ rows, warnings, picks: picks(), minion: env.minion ? true : undefined, skill: main?.activeEffect.grantedEffect.name, used, level: main?.activeEffect.level,
    meta: meta ? true : undefined, holds: meta ? holds : undefined, shown: meta && holds.length > 0 ? target : undefined, trigger: main?.triggeredBy ? holder : undefined });
}

/** The sidebar of the build as it is, for a character without skills. */
export function siteSidebar(): PobResult {
  frame();
  const [rows, warnings] = sidebar();
  return json<PobResult>({ rows, warnings, used: [], picks: [] });
}

/** The buttons over the weapons in PoB's Items tab. The next siteCalc or siteSidebar works the build out with the set that was taken in hand. */
export function siteWeaponSet(set?: number | null): PobHands {
  const { itemsTab, calcsTab } = loaded() as Any, env = calcsTab.mainEnv, count: number = itemsTab.GetWeaponSetCount();
  if (set && set <= count && set !== itemsTab.activeItemSet.weaponSet) { itemsTab.activeItemSet.weaponSet = set; ranker = undefined; }
  const held = (n: number) => ['Weapon 1', 'Weapon 2'].map((slot) => itemsTab.items[itemsTab.activeItemSet[weaponSetSlotName(slot, n)]?.selItemId]).filter(Boolean).map((i) => plain(i.title ?? i.baseName ?? i.name));
  return json({ active: itemsTab.activeItemSet.weaponSet, used: env?.weaponSet ?? itemsTab.activeItemSet.weaponSet, sets: Array.from({ length: count }, (_, i) => ({ held: held(i + 1) })) });
}

/** Which of these supports Path of Building lets support the skill that was last worked out. For a trigger gem that is the skill shown, or the gem itself. */
export function siteFits(names: string[]): { fits: string[] } {
  const b = loaded(), main = b.calcsTab.mainEnv.player.mainSkill, fits: string[] = [];
  const group = b.skillsTab.socketGroupList[b.mainSocketGroup - 1];
  const skills = [main, ...(group.displaySkillList ?? []).filter((s: any) => s !== main)];
  for (const name of names) {
    const effect = gemData(name)?.grantedEffect;
    if (effect?.support && skills.some((s) => attempt(() => calcLib.canGrantedEffectSupportActiveSkill(effect, s)).value)) fits.push(name);
  }
  return json({ fits });
}

// ---- The Configuration tab ----

/** An option may name one thing or a list of them. The list itself is looked up too, as in the Lua, and is never found. */
const anyOf = (ifOption: any, ifFunc: (one: any) => any): boolean => (Array.isArray(ifOption) ? ifOption.some((one) => truthy(ifFunc(one))) : truthy(ifFunc(ifOption)));

/** Whether the build and the main skill have a use for this option: the first `control.shown` in ConfigTab.lua. */
function hasUse(varData: any): boolean {
  const b = loaded(), tab = b.configTab, mainEnv = b.calcsTab.mainEnv, input = tab.configSets[tab.activeConfigSetId].input;
  const implyCond = () => truthy(input[varData.var]) && ((varData.implyCondList ?? []).some((one: any) => one && mainEnv.conditionsUsed[one])
    || !!(varData.implyCond && mainEnv.conditionsUsed[varData.implyCond])
    || !!(varData.implyMinionCond && mainEnv.minionConditionsUsed[varData.implyMinionCond])
    || !!(varData.implyEnemyCond && mainEnv.enemyConditionsUsed[varData.implyEnemyCond]));
  const used = (option: any, ...tables: Any[]) => !option || anyOf(option, (one) => implyCond() || tables.some((t) => t[one]));
  const skillList: any[] = mainEnv.player.activeSkillList;
  // not ported: the search field and the switch that shows every option, both are off
  if (varData.ifNode && !anyOf(varData.ifNode, (one) => {
    const spec = b.spec as any;
    if (spec.allocNodes[one]) return true;
    const node = spec.nodes[one];
    return node && node.type === 'Keystone' && mainEnv.keystonesAdded[node.dn];
  })) return false;
  if (varData.ifOption && !anyOf(varData.ifOption, (one) => input[one])) return false;
  if (!used(varData.ifCond, mainEnv.conditionsUsed)) return false;
  if (!used(varData.ifMinionCond, mainEnv.minionConditionsUsed)) return false;
  if (!used(varData.ifEnemyCond, mainEnv.enemyConditionsUsed)) return false;
  if (!used(varData.ifMult, mainEnv.multipliersUsed)) return false;
  if (!used(varData.ifEnemyMult, mainEnv.enemyMultipliersUsed)) return false;
  if (!used(varData.ifStat, mainEnv.perStatsUsed, mainEnv.enemyMultipliersUsed)) return false;
  if (!used(varData.ifEnemyStat, mainEnv.enemyPerStatsUsed)) return false;
  if (!used(varData.ifTagType, mainEnv.tagTypesUsed)) return false;
  const ifFlag = varData.ifPlayerFlag ?? varData.ifFlag;
  if (ifFlag && !anyOf(ifFlag, (one) => {
    if (varData.ifPlayerFlag && mainEnv.minion) return false;
    // Check both the skill mods for flags and flags that are set via calcPerform
    const has = (actor: any) => truthy(actor.mainSkill.activeEffect.statSet.skillFlags[one]) || actor.mainSkill.skillModList.Flag(undefined, one);
    return has(mainEnv.player) || (mainEnv.minion && has(mainEnv.minion));
  })) return false;
  if (varData.ifMinionFlag && !anyOf(varData.ifMinionFlag, (one) => mainEnv.minion?.modDB?.Flag(undefined, one))) return false;
  if (!used(varData.ifMod, mainEnv.modsUsed)) return false;
  if (varData.ifSkill && !anyOf(varData.ifSkill, (one) => {
    if (!varData.includeTransfigured) return mainEnv.skillsUsed[one];
    return !!calcLib.getGameIdFromGemName(one, true) && Object.keys(mainEnv.skillsUsed).some((skill) => calcLib.isGemIdSame(skill, one, true));
  })) return false;
  // only checking flags of skill in main env. rework may be required
  if (varData.ifSkillType && !anyOf(varData.ifSkillType, (one) => skillList.some((s) => truthy(s.skillTypes[one])))) return false;
  if (varData.ifSkillFlag && !anyOf(varData.ifSkillFlag, (one) => skillList.some((s) => truthy(s.activeEffect.statSet.skillFlags[one])))) return false;
  if (varData.ifSkillData && !anyOf(varData.ifSkillData, (one) => skillList.some((s) => truthy(s.skillData[one])))) return false;
  if (varData.ifGemFamily && !anyOf(varData.ifGemFamily, (one) => skillList.some((s) => s.supportList.some((support: any) => support.gemData && support.gemData.gemFamily === one)))) return false;
  return true;
}
/** Whether Path of Building shows this option: `control.shown` as ConfigTab.lua leaves it. */
function isShown(varData: any): boolean {
  const tab = loaded().configTab, input = tab.configSets[tab.activeConfigSetId].input, shown = hasUse(varData);
  if (varData.hideIfInvalid) return shown;
  // An option that no longer applies stays on screen while it is set to something.
  const cur = input[varData.var], def = tab.GetDefaultState(varData.var, typeof cur);
  return (!shown && cur !== undefined && cur !== def) || shown;
}

/** The options by name. When a name is used twice, Path of Building keeps the control of the last one. */
const configVars = (): Record<string, any> => Object.fromEntries(configOptions.filter((v) => v.var).map((v) => [v.var, v]));

/** The Configuration tab: the options Path of Building would show for this build and skill, section by section. */
export function siteConfig(): PobConfig {
  const b = loaded(), tab = b.configTab, set = tab.configSets[tab.activeConfigSetId], vars = configVars(), sections: PobConfig['sections'] = [];
  let section: PobConfig['sections'][number] | undefined;
  for (const v of configOptions) {
    if (v.section) { section = { label: plain(v.section), options: [] }; sections.push(section); continue; }
    if (!v.var || vars[v.var] !== v || !v.label || v.type === 'text') continue;
    if (!attempt(() => isShown(v)).value) continue;
    const o: PobOption = { var: v.var, type: v.type, label: plain(v.label).replace(/:$/, ''), value: set.input[v.var], placeholder: set.placeholder[v.var] };
    const tip = v.tooltip;
    if (typeof tip === 'string') o.tip = plain(tip);
    else if (typeof tip === 'function') { const made = attempt(() => tip(tab.modList, b)).value; if (typeof made === 'string') o.tip = plain(made); }
    if (v.type === 'list') {
      o.options = v.list.map((item: any) => ({ val: item.val, label: plain(item.label) }));
      if (o.value === undefined) o.value = tab.GetDefaultState(v.var);
    }
    section!.options.push(o);
  }
  const custom = set.customModsList?.[0];
  return json({ sets: configSets(), set: tab.activeConfigSetId, sections: sections.filter((s) => s.options.length > 0), custom: custom?.text ?? set.input.customMods ?? '' });
}
function setOptions(set: any, vars: Record<string, any>, changes: PobSetEdit['set'] | undefined, custom: string | undefined) {
  for (const [name, value] of Object.entries(changes ?? {})) {
    const v = vars[name];
    if (!v) continue;
    if (v.type === 'check') set.input[name] = truthy(value);
    else if (!truthy(value)) delete set.input[name];
    else set.input[name] = value;
  }
  if (custom !== undefined && custom !== null) {
    if (set.customModsList?.[0]) set.customModsList[0].text = custom; else set.input.customMods = custom;
  }
}
/**
 * Puts the config sets as the page wants them, always starting from the ones in the code, so the same plan gives the same result.
 * In `set`, null (or false) for a number or list means Path of Building's default.
 */
export function siteSetConfig(plan: PobPlan): void {
  const tab = loaded().configTab, vars = configVars();
  tab.configSets = {}; tab.configSetOrderList = [];
  for (const id of pristine.order) { tab.configSets[id] = copyTable(pristine.sets[id]); tab.configSetOrderList.push(id); }
  for (const s of plan.sets ?? []) {
    if (s.blank) tab.NewConfigSet(s.id, s.title);
    else if (s.copyOf !== undefined && pristine.sets[s.copyOf]) {
      const copy = copyTable(pristine.sets[s.copyOf]);
      copy.id = s.id;
      tab.configSets[s.id] = copy;
      tab.configSetOrderList.push(s.id);
    }
    const set = tab.configSets[s.id];
    if (set) {
      if (s.title !== undefined) set.title = s.title;
      setOptions(set, vars, s.set, s.custom);
    }
  }
  for (const id of plan.gone ?? []) {
    const at = tab.configSetOrderList.indexOf(id);
    if (at >= 0 && tab.configSetOrderList.length > 1) tab.DeleteConfigSet(id, at);
  }
  tab.SetActiveConfigSet(plan.active ?? pristine.active, false);
  ranker = undefined;
  frame();
}

// ---- The Calcs tab ----

const MODES = new Set<unknown>(['UNBUFFED', 'BUFFED', 'COMBAT', 'EFFECTIVE']);
/**
 * The Calcs tab: every section with its rows, as Path of Building would draw them for the main skill.
 * `mode` is the tab's Calculation Mode. Without one, the mode in use stays. The sidebar is always worked out as Effective DPS.
 */
export function siteCalcs(showMinion: boolean, mode?: PobMode | null): PobCalcs {
  const b = loaded(), tab = b.calcsTab;
  if (MODES.has(mode) && tab.input.misc_buffMode !== mode) {
    tab.input.misc_buffMode = mode;
    tab.calcsEnv = buildOutput(b, 'CALCS');
    tab.calcsOutput = tab.calcsEnv.player.output;
  }
  tab.input.showMinion = !!(showMinion && tab.calcsEnv.minion);
  const actor = tab.input.showMinion ? tab.calcsEnv.minion : tab.calcsEnv.player;
  // The first section fills in its dropdowns when it is laid out, which also gives the skill the stat set the breakdowns read.
  attempt(() => refreshSkillSelectControls(b, newControls(), tab.input.skill_number, 'Calcs'));
  cells = [];
  const sections: PobCalcs['sections'] = [];
  for (const section of view.sectionList) {
    attempt(() => view.UpdateSize(section));
    if (!section.enabled) continue;
    const subs: PobCalcs['sections'][number]['subs'] = [];
    for (const sub of section.subSection) {
      const rows: PobCalcs['sections'][number]['subs'][number]['rows'] = [];
      for (const row of sub.data) {
        if (!view.CheckFlag(row)) continue;
        const list: { text: string; id?: number }[] = [];
        for (const col of row) {
          if (col.format && view.CheckFlag(col)) {
            const shown = attempt(() => view.FormatStr(col.format, actor, col));
            const cell: { text: string; id?: number } = { text: shown.ok ? plain(shown.value) : '' };
            // Only values with something behind them can be opened, as in Path of Building.
            if (col.length > 0 && attempt(() => view.Breakdown(col).length > 0).value) { cells.push(col); cell.id = cells.length; }
            list.push(cell);
          } else {
            // An empty place keeps the values after it under their own column headings.
            list.push({ text: '' });
          }
        }
        while (list.length > 0 && list[list.length - 1].text === '' && list[list.length - 1].id === undefined) list.pop();
        if (list.length > 0) rows.push({ label: truthy(row.label) ? plain(row.label) : undefined, color: hex(row.color), cells: list });
      }
      if (rows.length > 0) {
        const extra = sub.data.extra ? attempt(() => view.FormatStr(sub.data.extra, actor, [])) : undefined;
        subs.push({ label: plain(sub.label ?? ''), extra: extra?.ok ? plain(extra.value) : undefined, rows });
      }
    }
    if (subs.length > 0) sections.push({ subs });
  }
  return json<PobCalcs>({ mode: tab.input.misc_buffMode, sections, minion: tab.calcsEnv.minion ? true : undefined, showMinion: tab.input.showMinion ? true : undefined });
}
/** The lines of a Path of Building tooltip. Colour codes stay in, because they carry meaning there; `gap` is a separator. */
function tipLines(fill: (tip: Tooltip) => void): PobTip['lines'] {
  const tip = new Tooltip(), out: PobTip['lines'] = [];
  fill(tip);
  for (const l of tip.lines) {
    if (l.text !== undefined && !l.text.includes('Press Ctrl')) out.push({ text: l.text, big: l.size >= 20 ? true : undefined });
    else if (l.text === undefined && out.length > 0 && !out[out.length - 1].gap) out.push({ gap: true });
  }
  if (out[out.length - 1]?.gap) out.pop();
  return out;
}
/** A passive and the tree around it. Path of Building shows this when a passive is the source of a modifier. */
function nodeTip(node: any): PobTip {
  const lines: PobTip['lines'] = [{ text: node.dn, big: true }], half = 900;
  for (const line of node.sd ?? []) lines.push({ text: line });
  if (node.x === undefined || node.y === undefined) return { lines };
  const at = (n: any): [number, number] => [(n.x - node.x) / half, (n.y - node.y) / half];
  const near = Object.values<any>((loaded().spec as any).nodes).filter((n) => n.x !== undefined && n.y !== undefined && n.type !== 'OnlyImage' && Math.abs(n.x - node.x) <= half && Math.abs(n.y - node.y) <= half && n.ascendancyName === node.ascendancyName);
  const ids = new Set(near.map((n) => n.id));
  return { lines, map: {
    nodes: near.map((n) => { const [x, y] = at(n); return { x, y, big: n.type === 'Notable' || n.type === 'Keystone' ? true : undefined, on: n.alloc ? true : undefined, here: n.id === node.id ? true : undefined }; }),
    links: near.flatMap((n) => (n.linked ?? []).filter((other: any) => ids.has(other.id) && n.id < other.id).map((other: any) => [...at(n), ...at(other), n.alloc && other.alloc ? 1 : 0])),
  } };
}
let tips: (() => PobTip)[] = [];
/** The number of the tip behind a place in a table, counted from 1, or 0 without one. */
function addTip(row: any, key: string): number {
  const text = row[key + 'Tooltip'], node = row[key + 'Node'];
  if (text) tips.push(() => ({ lines: tipLines(text) }));
  else if (node && truthy(node.dn)) tips.push(() => nodeTip(node));
  else return 0;
  return tips.length;
}
/** A tip of the last siteBreakdown. */
export function siteTip(id: number): PobTip { return json(tips[id - 1]?.() ?? { lines: [] }); }
/**
 * What Path of Building says when an option is pointed at: what it does, and what changing it would give.
 * `index` is one choice of a list, counted from 1; without it the note is for the choice in use.
 */
export function siteOptionTip(name: string, index?: number | null): PobTip {
  const b = loaded(), control = Object.hasOwn(b.configTab.varControls, name) ? b.configTab.varControls[name] : undefined;
  if (!control) return { lines: [] };
  const varData = control.varData, asked = index ?? undefined;
  const i = asked !== undefined && varData.type === 'list' && control.list[asked - 1] ? asked : control.selIndex;
  return json({ lines: tipLines((tip) => addOptionTooltip(b, tip, varData, () => hasUse(varData), asked !== undefined ? 'HOVER' : 'BODY', i)) });
}

/** Modules/BreakdownGraph.lua: the curve that Path of Building draws for each kind of graph. */
interface GraphConfig { label: string; xLog?: true; cap(g: any): number; func(g: any, x: number): number; xLabel: string; yLabel: string; from(g: any): number; to(g: any): number; marks(g: any): { x: number; label: string }[] }
const byAccuracy = { xLabel: 'Enemy Accuracy: %d', from: (g: any) => g.configAccuracy / 10, to: (g: any) => g.configAccuracy * 3, marks: (g: any) => [{ x: g.configAccuracy, label: 'Enemy accuracy' }] };
const graphConfigs: Record<'armour' | 'deflection' | 'evasion', GraphConfig> = {
  armour: { label: 'Damage reduction by size of hit', xLog: true, cap: (g) => g.maxDR / 100, func: (g, hit) => Math.max(Math.min(g.baseDR / 100 + g.armour / (g.armour + 10 * hit), g.maxDR / 100) - g.overwhelm / 100, 0),
    xLabel: 'Hit: %d', yLabel: 'DR: %d%%', from: (g) => g.configHit / 10, to: (g) => g.maxHit * 4, marks: (g) => [{ x: g.configHit, label: 'Enemy hit' }, { x: g.maxHit, label: 'Max hit' }] },
  deflection: { ...byAccuracy, label: 'Deflect chance by enemy accuracy', cap: () => data.misc.DeflectionChanceCap / 100, func: (g, accuracy) => Math.min(data.misc.DeflectionChanceCap / 100, (1 - accuracy / (accuracy + g.deflection * 0.12)) * 1.5), yLabel: 'Def. Chance: %d%%' },
  evasion: { ...byAccuracy, label: 'Evade chance by enemy accuracy', cap: () => data.misc.EvadeChanceCap / 100, func: (g, accuracy) => 1 - Math.min(data.misc.EvadeChanceCap / 100, Math.max(0.05, 1 - (0.95 * g.evasion) / (g.evasion + 4 * accuracy))), yLabel: 'Dodge Chance: %d%%' },
};
function graphOf(g: any): PobGraph | undefined {
  const c = graphConfigs[truthy(g.armour) ? 'armour' : truthy(g.deflection) ? 'deflection' : 'evasion'], count = 120, from = c.from(g), to = c.to(g);
  if (!(from > 0 && to > from && to < Infinity)) return undefined;
  const points: PobGraph['points'] = [];
  for (let i = 0; i <= count; i++) {
    const x = c.xLog ? from * (to / from) ** (i / count) : from + ((to - from) * i) / count, y = c.func(g, x);
    points.push({ x, y, text: s_format(c.xLabel, Math.floor(x)) + ', ' + s_format(c.yLabel, (Math.floor(y * 100) / 100) * 100) });
  }
  return { label: c.label, log: c.xLog, cap: c.cap(g), points, marks: c.marks(g) };
}

/** How one value of the Calcs tab came about: Path of Building's own lines, tables, radius and graph for it. */
function breakdownOf(col: any): PobPart[] {
  const parts: PobPart[] = [];
  tips = [];
  for (const s of view.Breakdown(col)) {
    if (s.type === 'TEXT') parts.push({ lines: Array.from(s.lines, plain) });
    else if (s.type === 'TABLE') {
      const cols = s.colList.filter((c) => c.width !== undefined), hover: number[][] = [];
      const rows = s.rowList.map((row) => {
        const r = cols.map((c) => (row[c.key] !== undefined && row[c.key] !== null ? plain(row[c.key]) : ''));
        hover.push(cols.map((c, i) => (r[i] !== '' ? addTip(row, c.key) : 0)));
        return r;
      });
      parts.push({ label: truthy(s.label) ? plain(s.label) : undefined, footer: truthy(s.footer) ? plain(s.footer) : undefined,
        cols: cols.map((c) => ({ label: plain(c.label), right: c.right ? true : undefined })), rows, tips: hover.some((h) => h.some((n) => n > 0)) ? hover : undefined });
    } else if (s.type === 'RADIUS') parts.push({ radius: s.radius });
    else {
      const graph = attempt(() => graphOf(s.graph)).value;
      if (graph) parts.push({ graph });
    }
  }
  return parts;
}
/** The breakdown behind a cell of the last siteCalcs. */
export function siteBreakdown(id: number): PobBreakdown {
  return json({ parts: cells[id - 1] ? breakdownOf(cells[id - 1]) : [] });
}

/** What each candidate support would do to the main number, on top of the supports that are in now. Uses Path of Building's own quick calculator. */
export function siteRank(names: string[]): PobRank {
  const b = loaded(), group = b.skillsTab.socketGroupList[b.mainSocketGroup - 1];
  // Making the calculator costs one full calculation, so one is kept until the build or the sockets change.
  if (!ranker) ranker = b.calcsTab.GetMiscCalculator();
  const [calcFunc, base] = ranker;
  const fast = { nodeAlloc: true, requirementsItems: true, requirementsGems: true, skipEHP: true };
  const score = (o: Any): number => o.Minion?.CombinedDPS ?? o.CombinedDPS ?? 0, cost = (o: Any): number => o.ManaCost ?? 0;
  const gemList: any[] = group.gemList;
  const list = names.map((n): PobRank['list'][number] => {
    // Path of Building is a release or two behind the game, so it does not know the newest supports.
    const g = gemData(n), missing = { n, missing: true } as PobRank['list'][number];
    if (!g) return missing;
    const inst = instance(n);
    inst.gemData = g;
    gemList.push(inst);
    const o = attempt(() => calcFunc(undefined, false, fast)).value;
    gemList.pop();
    return o ? { n, dps: score(o), cost: cost(o) } : missing;
  });
  return json({ base: { dps: score(base), cost: cost(base) }, list });
}
