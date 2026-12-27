// What Path of Building's Calcs tab works out for display, without drawing it, at commit cce19dded62c: Classes/CalcsTab.lua (the "View
// Skill Details" section and CheckFlag), Classes/CalcSectionControl.lua (FormatStr) and Classes/CalcBreakdownControl.lua (lines 49-596).
import { calcSections } from './calcSections.ts';
import { colorCodes, copyTable, formatNumSep, formatRound, tonumber, tostring } from './common.ts';
import { data } from './data.ts';
import { KeywordFlag, ModFlag } from './flags.ts';
import { s_format } from './format.ts';
import { SkillType } from './generated.ts';
import { lessThan, luaSort } from './luaSort.ts';
import { round, sourceType as sourceTypeOf } from './modStore.ts';
import { addItemTooltip, type Tooltip } from './tooltips.ts';

type Any = Record<string, any>;
/** Lua treats everything but nil and false as true, 0 and "" included. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;
/** Lua's `..`: only strings and numbers can be joined. The errors matter, a cell whose breakdown fails cannot be opened. */
const cat = (...parts: unknown[]) => parts.map((p) => {
  if (typeof p === 'string') return p;
  if (typeof p === 'number') return tostring(p);
  throw new TypeError(`attempt to concatenate a ${p === undefined || p === null ? 'nil' : typeof p} value`);
}).join('');
/** A value used in a sum in Lua: a number, or a string that holds one. */
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? tonumber(v) : undefined;
  if (n === undefined) throw new TypeError(`attempt to perform arithmetic on a ${v === undefined || v === null ? 'nil' : typeof v} value`);
  return n;
};
/** `t[k]` where t may turn out to be a number or true, which Lua cannot index. */
const field = (t: any, k: string) => { if (typeof t === 'number' || typeof t === 'boolean') throw new TypeError(`attempt to index a ${typeof t} value`); return typeof t === 'string' ? undefined : t[k]; };
/** Lua's string methods, which only strings have. */
const str = (v: unknown): string => { if (typeof v !== 'string') throw new TypeError(`attempt to index a ${v === undefined || v === null ? 'nil' : typeof v} value`); return v; };
/** What gsub accepts as text: a string, or a number written out. */
const text = (v: unknown): string => { if (typeof v !== 'string' && typeof v !== 'number') throw new TypeError(`string expected, got ${typeof v}`); return tostring(v); };
const nested = /^([a-zA-Z]+)\.([a-zA-Z]+)$/;
const SkillTypeName: Record<number, string> = Object.fromEntries(Object.entries(SkillType).map(([k, v]) => [v, k]));

/** One box of the Calcs tab. `subSection` is as calcSections.ts describes it. */
export interface CalcSection { id: string; colour: string; subSection: any[]; flag?: string; notFlag?: string; enabled?: boolean }

const row = (label: string, fields: Any, col: any) => Object.assign([col], { label, ...fields });
// not ported: the rows of this section that hold a dropdown or a check box (Socket Group to Calculation Mode), they have no value to show
const skillSelect = [{ defaultCollapsed: false, label: 'View Skill Details', data: [
  row('Aura and Buff Skills', { flag: 'buffs', textSize: 12 }, Object.assign([{ breakdown: 'SkillBuffs' }], { format: '{output:BuffList}' })),
  row('Combat Buffs', { flag: 'combat', textSize: 12 }, Object.assign([], { format: '{output:CombatList}' })),
  row('Curses and Debuffs', { flag: 'effective', textSize: 12 }, Object.assign([{ breakdown: 'SkillDebuffs' }], { format: '{output:CurseList}' })),
] }];

export type Column = { label: string; key: string; right?: boolean; width?: number };
export type BreakdownSection = { type: 'TEXT'; lines: any[] } | { type: 'TABLE'; label?: string; footer?: string; rowList: any[]; colList: Column[] } | { type: 'RADIUS'; radius: any } | { type: 'GRAPH'; graph: any };

export class CalcsView {
  build: any;
  sectionList: CalcSection[];
  constructor(build: any) {
    this.build = build;
    this.sectionList = [[3, 'SkillSelect', 1, colorCodes.NORMAL, skillSelect], ...calcSections].map(([, id, , colour, subSection]) => ({ id, colour, subSection, flag: subSection[0].data.flag, notFlag: subSection[0].data.notFlag }));
  }

  GetActor(): readonly [actor: any, env: any] {
    const tab = this.build.calcsTab, env = tab.calcsEnv;
    return [(tab.input.showMinion && env.minion) || env.player, env];
  }

  CheckFlag(obj: any, actor?: any, player?: any): boolean {
    actor = actor ?? this.GetActor()[0];
    const activeEffect = actor.mainSkill.activeEffect;
    const skillFlags = (activeEffect.statSetCalcs ?? activeEffect.statSet).skillFlags ?? {};
    const skillData = actor.mainSkill.skillData;
    if (obj.flag && !truthy(skillFlags[obj.flag])) return false;
    if (obj.skillData && !truthy(skillData[obj.skillData])) return false;
    if (obj.flagList) for (const flag of obj.flagList) if (!truthy(skillFlags[flag])) return false;
    const playerActiveEffect = (player ?? this.build.calcsTab.calcsEnv.player).mainSkill.activeEffect;
    if (obj.playerFlag && !truthy((playerActiveEffect.statSetCalcs ?? playerActiveEffect.statSet).skillFlags[obj.playerFlag])) return false;
    if (obj.notFlag && truthy(skillFlags[obj.notFlag])) return false;
    if (obj.notSkillData && truthy(skillData[obj.notSkillData])) return false;
    if (obj.notFlagList) for (const flag of obj.notFlagList) if (truthy(skillFlags[flag])) return false;
    if (obj.haveOutput) {
      const [, ns, name] = nested.exec(obj.haveOutput) ?? [];
      if (ns) {
        if (!truthy(actor.output[ns]) || !truthy(field(actor.output[ns], name)) || actor.output[ns][name] === 0) return false;
      } else if (!truthy(actor.output[obj.haveOutput]) || actor.output[obj.haveOutput] === 0) return false;
    }
    return true;
  }

  /** CalcSectionControl:UpdateSize, for whether the section is on screen at all. */
  UpdateSize(section: CalcSection) {
    section.enabled = this.CheckFlag(section);
    // The rows left out of this section include one that is always there.
    if (!section.enabled || section.id === 'SkillSelect') return;
    section.enabled = false;
    for (const subSec of section.subSection) for (const rowData of subSec.data) if (this.CheckFlag(rowData)) section.enabled = true;
  }

  FormatVal(val: unknown, p: number) {
    const v = num(val);
    return formatNumSep(tostring(Math.floor(v * 10 ** p + 0.5) / 10 ** p));
  }

  FormatStr(format: string, actor: any, colData: any): string {
    const read = (c: string, empty: unknown) => {
      const [, ns, name] = nested.exec(c) ?? [];
      const v = ns ? (truthy(actor.output[ns]) ? field(actor.output[ns], name) : undefined) : actor.output[c];
      return truthy(v) ? v : empty;
    };
    return format.replace(/\{output:([a-zA-Z.:]+)\}/g, (_, c) => text(read(c, '')))
      .replace(/\{(\d+):output:([a-zA-Z.:]+)\}/g, (_, p, c) => this.FormatVal(read(c, 0), Number(p)))
      .replace(/\{(\d+):mod:([\d,]+)\}/g, (_, p, n: string) => {
        const numList = (n.match(/\d+/g) ?? []).map(Number);
        const modType = colData[numList[0] - 1].modType;
        let modTotal = modType === 'MORE' ? 1 : 0;
        for (const at of numList) {
          const sectionData = colData[at - 1];
          const modCfg = (sectionData.cfg && actor.mainSkill[sectionData.cfg + 'Cfg']) || {};
          if (sectionData.modSource) { modCfg.source = sectionData.modSource; modCfg.ignoreSourceInCheckConditions = true; }
          if (sectionData.actor) modCfg.actor = sectionData.actor;
          const modStore = (sectionData.enemy && actor.enemy.modDB) || (sectionData.cfg && actor.mainSkill.skillModList) || actor.modDB;
          const names = Array.isArray(sectionData.modName) ? sectionData.modName : [sectionData.modName];
          const modVal = num(modStore.Combine(sectionData.modType, modCfg, ...names));
          modTotal = modType === 'MORE' ? modTotal * modVal : modTotal + modVal;
        }
        if (modType === 'MORE') modTotal = (modTotal - 1) * 100;
        return this.FormatVal(modTotal, Number(p));
      });
  }

  // ---- CalcBreakdownControl ----

  /** The sections of the breakdown behind a cell: SetBreakdownData, with a width on the columns that have something in them. */
  Breakdown(displayData: any): BreakdownSection[] {
    const [actor, env] = this.GetActor(), sectionList: BreakdownSection[] = [];
    for (const sectionData of displayData) {
      if (this.CheckFlag(sectionData, actor, env.player)) {
        if (sectionData.breakdown) this.AddBreakdownSection(sectionList, sectionData);
        else if (sectionData.modName) this.AddModSection(sectionList, displayData, sectionData);
      }
    }
    for (const section of sectionList) {
      if (section.type === 'TEXT') for (const line of section.lines) text(line);
      else if (section.type === 'TABLE') {
        // not ported: how wide a column is, only whether it gets a width, which decides if it is shown
        for (const col of section.colList) for (const r of section.rowList) if (truthy(r[col.key])) { text(r[col.key]); col.width = col.width ?? 1; }
      }
    }
    return sectionList;
  }

  /** Add sections based on the breakdown data generated by the Calcs module. */
  AddBreakdownSection(sectionList: BreakdownSection[], sectionData: any) {
    const [actor, env] = this.GetActor();
    const [, ns, name] = nested.exec(sectionData.breakdown) ?? [];
    const breakdown = ns ? actor.breakdown[ns] && actor.breakdown[ns][name] : actor.breakdown[sectionData.breakdown];
    if (!breakdown) return;

    const lines: any[] = Array.isArray(breakdown) ? breakdown : [];
    if (lines.length > 0) sectionList.push({ type: 'TEXT', lines });
    if (breakdown.radius) sectionList.push({ type: 'RADIUS', radius: breakdown.radius });
    if (breakdown.graph) sectionList.push({ type: 'GRAPH', graph: breakdown.graph });
    if (breakdown.rowList && breakdown.rowList.length > 0) {
      // sort by the first column (the value)
      const rowList = [...breakdown.rowList];
      const attr = /^Req(Str|Dex|Int)$/.exec(sectionData.breakdown)?.[1];
      if (attr) {
        // calcPerform makes one row for each source that asks for this attribute, in this order.
        const sources = env.requirementsTable.filter((reqSource: any) => truthy(reqSource[attr]) && reqSource[attr] > 0);
        rowList.forEach((r, i) => { const from = sources[i]; if (from?.source === 'Item') r.sourceNameTooltip = (tooltip: Tooltip) => addItemTooltip(this.build, tooltip, from.sourceItem, from.sourceSlot); });
      }
      const colKey = breakdown.colList[0].key;
      // avoid sorting ailment breakdowns
      if (truthy(breakdown.source)) luaSort(rowList, (a, b) => (truthy(a.reqNum) ? lessThan(b.reqNum, a.reqNum) : lessThan(b[colKey], a[colKey])));
      // Generic table
      sectionList.push({ type: 'TABLE', label: breakdown.label, footer: breakdown.footer, rowList, colList: breakdown.colList });
    }
    if (breakdown.reservations && breakdown.reservations.length > 0) {
      // Reservations table, used for life/mana reservation breakdowns
      sectionList.push({ type: 'TABLE', rowList: breakdown.reservations, colList: [
        { label: 'Skill', key: 'skillName' },
        { label: 'Base', key: 'base' },
        { label: 'MCM', key: 'mult' },
        { label: 'More/less', key: 'more' },
        { label: 'Inc/red', key: 'inc' },
        { label: 'Efficiency', key: 'efficiency' },
        { label: 'Efficiency More/less', key: 'efficiencyMore' },
        { label: 'Count', key: 'count' },
        { label: 'Reservation', key: 'total' },
      ] });
    }
    if (breakdown.damageTypes && breakdown.damageTypes.length > 0) {
      sectionList.push({ type: 'TABLE', rowList: breakdown.damageTypes, colList: [
        { label: 'From', key: 'source', right: true },
        { label: 'Base', key: 'base' },
        { label: 'Inc/red', key: 'inc' },
        { label: 'More/less', key: 'more' },
        { label: 'Converted Damage', key: 'convSrc' },
        { label: 'Total', key: 'total' },
        { label: 'Conversion', key: 'convDst' },
      ] });
    }
    if (breakdown.slots && breakdown.slots.length > 0) {
      // Slots table, used for armour/evasion/ES total breakdowns
      let colList: Column[], rowList: any[];
      if (sectionData.gearOnly) {
        // Only show basic table for gear and base ES/Armour/Evasion value
        colList = [
          { label: 'Value', key: 'base', right: true },
          { label: 'Source', key: 'source' },
          { label: 'Name', key: 'sourceLabel' },
        ];
        rowList = breakdown.slots.filter((r: any) => r.item && r.item.armourData);
      } else {
        colList = [
          { label: 'Base', key: 'base', right: true },
          { label: 'Inc/red', key: 'inc' },
          { label: 'More/less', key: 'more' },
          { label: 'Total', key: 'total', right: true },
          { label: 'Source', key: 'source' },
          { label: 'Name', key: 'sourceLabel' },
        ];
        rowList = breakdown.slots;
      }
      luaSort(rowList, (a, b) => lessThan(b.base, a.base));
      sectionList.push({ type: 'TABLE', rowList, colList });
      for (const r of rowList) {
        r.sourceLabel = r.item ? cat(colorCodes[r.item.rarity], r.item.name) : r.sourceName;
        if (r.item) r.sourceLabelTooltip = (tooltip: Tooltip) => addItemTooltip(this.build, tooltip, r.item, r.source);
      }
    }
    // Provided mod list
    if (breakdown.modList && breakdown.modList.length > 0) this.AddModSection(sectionList, undefined, sectionData, breakdown.modList);
  }

  /** Add a table section showing a list of modifiers. */
  AddModSection(sectionList: BreakdownSection[], displayData: any, sectionData: any, modList?: any[]) {
    const [actor] = this.GetActor(), build = this.build;

    // Build list of modifiers to display
    const cfg: any = sectionData.cfg && actor.mainSkill[sectionData.cfg + 'Cfg'] ? copyTable(actor.mainSkill[sectionData.cfg + 'Cfg'], true) : {};
    cfg.source = sectionData.modSource;
    cfg.ignoreSourceInCheckConditions = true;
    cfg.actor = sectionData.actor;
    const names: any[] | undefined = Array.isArray(sectionData.modName) ? sectionData.modName : undefined;
    const modStore = (sectionData.enemy && actor.enemy.modDB) || (sectionData.cfg && actor.mainSkill.skillModList) || actor.modDB;
    // The rows get fields of their own below, so a list that was handed in is copied. The modifiers in it are only read.
    const rowList: any[] = modList ? modList.map((r) => ({ ...r }))
      : (names ?? [sectionData.modName]).flatMap((name) => modStore.Tabulate(sectionData.modType, cfg, name));
    if (rowList.length === 0) return;

    // Create section data
    const section = { type: 'TABLE' as const, label: sectionData.label, rowList, colList: [
      { label: 'Value', key: 'displayValue' },
      { label: 'Stat', key: 'name' },
      { label: 'Skill types', key: 'flags' },
      { label: 'Notes', key: 'tags' },
      { label: 'Source', key: 'source' },
      { label: 'Source Name', key: 'sourceName' },
    ] as Column[] };
    sectionList.push(section);

    const byValue = (a: any, b: any) => lessThan(b.mod.name, a.mod.name) || (a.mod.name === b.mod.name && typeof a.value === 'number' && typeof b.value === 'number' && a.value > b.value);
    // Sort modifiers by type, or by value when there is one type
    if (!modList && !sectionData.modType) luaSort(rowList, (a, b) => (a.mod.type === b.mod.type ? byValue(a, b) : lessThan(a.mod.type, b.mod.type)));
    else luaSort(rowList, byValue);

    const breakdown = sectionData.breakdown || displayData?.[0]?.breakdown;
    /** modLib.getSourceType: a modifier shown here must say where it is from. */
    const getSourceType = (mod: any): string => {
      const type = sourceTypeOf(mod);
      if (type === undefined) throw new Error(`Modifier is missing its source.\nModifier: ${mod.name}\nType: ${mod.type}\nBreakdown: ${breakdown ?? mod.name}`);
      return type;
    };
    const sourceTotals = new Map<string, string[]>();
    if (!modList && !sectionData.modSource) {
      // Build list of totals from each modifier source
      const typeList = [...new Set(rowList.map((r) => r.mod.type))], sources = new Set(rowList.map((r) => getSourceType(r.mod)));
      for (const source of sources) {
        const lines: string[] = [];
        sourceTotals.set(source, lines);
        cfg.source = source;
        for (const modType of typeList) for (const name of names ?? [sectionData.modName]) {
          let total = modStore.Combine(modType, cfg, name);
          if (modType === 'MORE') total = round((total - 1) * 100);
          if (truthy(total) && total !== 0) { const line = this.FormatModValue(total, modType); lines.push(names ? cat(line, ' ', name.replace(/([a-z])([A-Z])/g, '$1 $2')) : line); }
        }
      }
    }

    // Process modifier data
    for (const r of rowList) {
      const mod = r.mod;
      if (!sectionData.modType) {
        // No modifier type specified, so format the value to convey type
        r.displayValue = this.FormatModValue(r.value, mod.type);
      } else {
        section.colList[0].right = true;
        r.displayValue = formatRound(num(r.value), 2);
      }
      // Multiple stat names specified, add this modifier's stat to the table
      if (modList || names) r.name = this.FormatModName(mod.name);
      const type = getSourceType(mod);
      r.source = type;
      if (!modList && !sectionData.modSource) {
        // No modifier source specified, add the source type to the table
        r.sourceTooltip = (tooltip: Tooltip) => { tooltip.AddLine(16, 'Total from ' + type + ':'); for (const line of sourceTotals.get(type)!) tooltip.AddLine(14, line); };
      }
      const after = (pattern: RegExp): string | undefined => pattern.exec(mod.source)?.[1];
      if (type === 'Item') {
        // Modifier is from an item, add item name
        const item = build.itemsTab.items[after(/Item:(\d+):.+/s) ?? ''];
        if (item) {
          r.sourceName = cat(colorCodes[item.rarity], item.name);
          r.sourceNameTooltip = (tooltip: Tooltip) => {
            const socket = mod.sourceSlot === 'Jewel' && mod.sourceSlotNum !== undefined && build.spec.nodes[mod.sourceSlotNum]?.containJewelSocket ? build.itemsTab.sockets[mod.sourceSlotNum] : undefined;
            addItemTooltip(build, tooltip, item, socket ?? mod.sourceSlot);
          };
        }
      } else if (type === 'Tree') {
        // Modifier is from a passive node, add node name
        const nodeId = after(/Tree:(\d+)/);
        if (nodeId !== undefined) {
          const node = build.spec.nodes[nodeId] ?? build.spec.switchableNodes[nodeId] ?? build.spec.tree.nodes[nodeId];
          r.sourceName = node.dn;
          r.sourceNameNode = node;
        }
      } else if (type === 'Skill') {
        // Extract skill name
        r.sourceName = data.skills[after(/Skill:(.+)/s)!].name;
      } else if (['Many Sources', 'Pantheon', 'Spectre', 'Custom', 'Rune'].includes(type)) {
        r.sourceName = after(new RegExp(type + ':(.+)', 's'));
      }

      if (mod.flags !== 0n || mod.keywordFlags !== 0n) {
        // Combine, sort and format modifier flags
        const flagNames: string[] = [];
        // Lua keys this table by the number, so when both are the same number only the second one is there.
        const sets: [bigint, Record<string, bigint>][] = mod.flags === mod.keywordFlags ? [[mod.keywordFlags, KeywordFlag]] : [[mod.flags, ModFlag], [mod.keywordFlags, KeywordFlag]];
        for (const [flags, src] of sets) for (const [name, val] of Object.entries(src)) if ((flags & val) === val) flagNames.push(name);
        r.flags = flagNames.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join(', ');
      }
      r.tags = undefined;
      // Format modifier tags
      let baseVal: string | false = typeof mod.value === 'number' && cat(this.FormatModBase(mod, mod.value), ' ');
      const from = (tag: any) => (truthy(tag.base) ? cat(this.FormatModBase(mod, tag.base), ' + ', Math.abs(num(mod.value)), ' ') : baseVal);
      const not = (tag: any) => (tag.neg ? 'Not ' : '');
      for (const tag of mod.tags) {
        let desc: string;
        if (tag.type === 'Condition' || tag.type === 'ActorCondition') {
          const cond = truthy(tag.var) || truthy(tag.varList) ? cat(': ', not(tag), this.FormatVarNameOrList(tag.var, tag.varList)) : '';
          desc = cat(tag.actor ? tag.actor.slice(0, 1).toUpperCase() + tag.actor.slice(1) + ' ' : '', 'Condition', cond);
        } else if (tag.type === 'Multiplier') {
          desc = cat(from(tag), 'per ', truthy(tag.div) ? cat(tag.div, ' ') : '', this.FormatVarNameOrList(tag.var, tag.varList));
          baseVal = '';
        } else if (tag.type === 'PerStat') {
          desc = cat(from(tag), 'per ', tag.div ?? 1, ' ', tag.actor ? cat(tag.actor, ' ') : '', this.FormatVarNameOrList(tag.stat, tag.statList));
          baseVal = '';
        } else if (tag.type === 'PercentStat') {
          const finalPercent = (num(mod.value) * ((tag.percent ?? 1) / 100)) * 100;
          const base = truthy(tag.base) ? cat(this.FormatModBase(mod, tag.base), ' + ', Math.abs(finalPercent), ' ') : this.FormatModBase(mod, finalPercent);
          desc = cat(base, '% of ', tag.actor ? cat(tag.actor, ' ') : '', this.FormatVarNameOrList(tag.percentVar ?? tag.stat, tag.statList));
          baseVal = '';
        } else if (tag.type === 'MultiplierThreshold' || tag.type === 'StatThreshold') {
          desc = cat('If ', this.FormatVarNameOrList(tag.var ?? tag.stat, tag.varList ?? tag.statList), tag.upper ? ' <= ' : ' >= ', truthy(tag.thresholdPercent) ? cat(tag.thresholdPercent, '% ') : '', tag.threshold ?? this.FormatModName(tag.thresholdVar ?? tag.thresholdStat));
        } else if (tag.type === 'SkillName') {
          desc = cat('Skill: ', tag.skillNameList ? this.join(tag.skillNameList, ' / ') : tag.skillName);
        } else if (tag.type === 'SkillId') {
          desc = cat('Skill: ', data.skills[tag.skillId].name);
        } else if (tag.type === 'SkillType') {
          desc = cat('Skill type: ', not(tag), tag.skillTypeList ? tag.skillTypeList.map((t: number) => this.FormatModName(SkillTypeName[t] ?? tostring(t))).join(' / ') : this.FormatModName(SkillTypeName[tag.skillType]));
        } else if (tag.type === 'GemTag') {
          desc = cat('Gem tag: ', not(tag), this.FormatVarNameOrList(tag.gemTag, tag.gemTagList));
        } else if (tag.type === 'BaseFlag') {
          desc = cat('Base flag: ', not(tag), this.FormatModName(tostring(tag.baseFlag)));
        } else if (tag.type === 'SlotNumber') {
          desc = cat('When in slot #', tag.num);
        } else if (tag.type === 'GlobalEffect') {
          desc = this.FormatModName(tag.effectType);
        } else if (tag.type === 'Limit') {
          if (tag.neg) desc = cat('Limited to ', tag.limitVar ? cat('-', this.FormatModName(tag.limitVar)) : this.FormatModBase(mod, -num(tag.limit)));
          else desc = cat('Limited to ', tag.limitVar ? this.FormatModName(tag.limitVar) : this.FormatModBase(mod, tag.limit));
        } else if (tag.type === 'MonsterTag') {
          desc = cat('Monster Tag: ', tag.monsterTagList ? this.join(tag.monsterTagList, '/') : tag.monsterTag);
        } else {
          desc = this.FormatModName(tag.type);
        }
        r.tags = (r.tags !== undefined ? r.tags + ', ' : '') + desc;
      }
    }
  }

  /** table.concat: a list of strings and numbers. */
  private join(list: any, separator: string): string {
    if (!list) throw new TypeError("bad argument #1 to 'concat' (table expected, got nil)");
    return (Object.values(list) as unknown[]).map((v) => cat(v)).join(separator);
  }
  FormatModName(modName: unknown): string { return str(modName).replace(/([a-z\d]:?)([A-Z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2'); }
  FormatVarNameOrList(name: unknown, varList: any): string { return truthy(name) ? this.FormatModName(name) : this.FormatModName(this.join(varList, ' / ')); }
  FormatModBase(mod: any, base: unknown): string { return mod.type === 'BASE' ? s_format('%+g', Math.abs(num(base))) : cat(Math.abs(num(base)), '%'); }
  FormatModValue(value: any, modType: string): any {
    if (modType === 'BASE') return s_format('%+g base', num(value));
    if (modType === 'INC') return num(value) >= 0 ? cat(value, '% increased') : cat(-value, '% reduced');
    if (modType === 'MORE') return num(value) >= 0 ? cat(value, '% more') : cat(-value, '% less');
    if (modType === 'OVERRIDE') return cat('Override: ', value);
    if (modType === 'FLAG') return truthy(value) ? 'True' : 'False';
    if (modType === 'LIST') return field(value, 'mod') ? 'Modifier: ' + this.FormatModName(value.mod.name) : '?';
    return value;
  }
}
