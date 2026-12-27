// Path of Building's build model without its windows: Modules/Build.lua (Init, Load, LoadDB, OnFrame, EstimatePlayerProgress),
// Classes/SkillsTab.lua, Classes/ItemsTab.lua, Classes/ItemSlotControl.lua, Classes/ConfigTab.lua, Classes/CalcsTab.lua (input and BuildOutput),
// Classes/PartyTab.lua (Load, ParseBuffs), Classes/TreeTab.lua (Load, SetActiveSpec), Classes/ImportTab.lua (Load) and
// Modules/ModTools.lua 95-142 (parseTags, parseFormattedSourceMod), at commit cce19dded62c.
//
// Numbers that Path of Building saves or shows keep counting from 1: mainSocketGroup, calcsTab.input.skill_number, mainActiveSkill,
// stat set indexes, weapon sets, set ids, activeSpec and a control's selIndex. Lists count from 0, so the main group is
// `skillsTab.socketGroupList[build.mainSocketGroup - 1]`. Levels of a granted effect are looked up by the level itself.
//
// not ported: controls, drawing, tooltips, undo states, Save, clipboard, trade, item crafting and the import dialogs, because they are the window and not the build.
// not ported: SyncLoadouts and the other loadout functions, because they only fill a dropdown; every set can be switched by itself.
import { parseXml, type Xml } from '../../pob.ts';
import { buildActiveSkill, buildOutput, getMiscCalculator } from '../calcs.ts';
import { initEnv } from '../calcSetup/initEnv.ts';
import { calcLib } from '../calcTools.ts';
import { baseWeaponSlotName, cacheSkillUUID, colorCodes, copyTable, GlobalCache, GlobalGemAssignments, isValueInTable, sanitiseText, weaponSetSlotName, wipeGlobalCache, wipeTable } from '../common.ts';
import { configOptions } from '../configOptions.ts';
import { data as gameData } from '../data.ts';
import { KeywordFlag, ModFlag } from '../flags.ts';
import { Item } from '../item.ts';
import { ModDB, ModList, setSource } from '../modStore.ts';
import type { Mod, Tag } from '../modStore.ts';
import { parseMod } from '../modParser/index.ts';
import { PassiveSpec, SetTree } from './spec.ts';
import type { PassiveTree, XmlNode } from './spec.ts';

type Any = Record<string, any>;
const data: any = gameData;
const varList: any[] = configOptions as any[];

/** Lua treats everything but nil and false as true, 0 and "" included. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;
/** Lua's tonumber: undefined, and not NaN, for text that is not a number. */
const tonumber = (v: unknown): number | undefined => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
};
/** Lua's tostring, which keeps 14 significant digits of a number. */
const tostring = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(Number(v.toPrecision(14))) : String(v));
const StripEscapes = (text: string) => text.replace(/\^\d/g, '').replace(/\^x[\da-fA-F]{6}/g, '');
/** `#t` for a table with number keys: how many follow each other from 1. */
const countFrom1 = (t: Any) => { let n = 0; while (t[n + 1] !== undefined && t[n + 1] !== null) n++; return n; };
/** The part of a Lua table that has no names, for a table that also has named fields. */
const listPart = (t: any): any[] => {
  if (!t) return [];
  if (Array.isArray(t)) return t;
  const out: any[] = [];
  for (let i = 1; t[i] !== undefined; i++) out.push(t[i]);
  return out;
};
/** `data.gemForSkill[grantedEffect]`. */
const gemForSkill = (grantedEffect: any): string | undefined => (grantedEffect ? data.gemForSkill.get(grantedEffect) : undefined);

// ---- Modules/ModTools.lua ----

export function parseTags(line: string | undefined): Tag[] {
  if (line === undefined || line === '-') return [];
  const Tags: Tag[] = [];
  for (const tagGroup of line.split(',')) {
    if (tagGroup !== '') {
      const tagSet: Any = {};
      for (const tag of tagGroup.split('/')) {
        if (tag !== '') {
          const m = tag.match(/^([a-zA-Z]+)=(.+)/);
          if (m) {
            const tagName = m[1];
            let tagValue: any = m[2];
            // list of all the tag parts that should be numbers
            if (tagName === 'threshold') tagValue = tonumber(tagValue);
            tagSet[tagName] = tagValue === 'true' ? true : tagValue;
          } else {
            console.log('Error tag invalid: ' + tag);
          }
        }
      }
      Tags.push(tagSet as Tag);
    }
  }
  return Tags;
}

export function parseFormattedSourceMod(line: string): Mod | undefined {
  const modStrings = line.split('|');
  if (!line.endsWith('|')) modStrings.push(''); // Lua's gmatch finds one more, empty, match at the end
  if (modStrings.length >= 4) {
    return {
      value: modStrings[0] === 'true' ? true : tonumber(modStrings[0]) ?? 0,
      source: modStrings[1],
      name: modStrings[2],
      type: modStrings[3] as Mod['type'],
      flags: (ModFlag as Record<string, bigint>)[modStrings[4]] ?? 0n,
      keywordFlags: (KeywordFlag as Record<string, bigint>)[modStrings[5]] ?? 0n,
      tags: parseTags(modStrings[6]),
    };
  }
  return undefined;
}

// ---- Classes/PartyTab.lua ----

export class PartyTab {
  build: Build;
  actor: any;
  enemyModList: ModList;
  buffExports: Any;
  enableExportBuffs: boolean;

  constructor(build: Build) {
    this.build = build;
    this.actor = { Aura: {}, Curse: {}, Warcry: {}, Link: {}, modDB: new ModDB(), output: {} };
    this.actor.modDB.actor = this.actor;
    this.enemyModList = new ModList();
    this.buffExports = {};
    this.enableExportBuffs = false;
  }

  Load(xml: Xml) {
    for (const node of xml.kids) {
      if (node.tag === 'ImportedBuffs') {
        if (node.at.name === undefined) {
          console.log('missing name');
        } else if (node.at.name === 'PartyMemberStats') {
          this.ParseBuffs(this.actor.modDB, node.text, 'PartyMemberStats', this.actor.output);
        } else if (node.at.name === 'Aura') {
          this.ParseBuffs(this.actor.Aura, node.text, 'Aura');
        } else if (node.at.name === 'Curse') {
          this.ParseBuffs(this.actor.Curse, node.text, 'Curse');
        } else if (node.at.name === 'Warcry Skills') {
          this.ParseBuffs(this.actor.Warcry, node.text, 'Warcry');
        } else if (node.at.name === 'Link Skills') {
          this.ParseBuffs(this.actor.Link, node.text, 'Link');
        } else if (node.at.name === 'EnemyConditions') {
          this.ParseBuffs(this.enemyModList, node.text, 'EnemyConditions');
        } else if (node.at.name === 'EnemyMods') {
          this.ParseBuffs(this.enemyModList, node.text, 'EnemyMods');
        }
      }
    }
  }

  // not ported: the summary text ParseBuffs writes into its label, it is only shown in the Party tab
  ParseBuffs(list: any, buf: string, buffType: string, label?: any) {
    if (buffType === 'EnemyConditions') {
      for (const line of buf.split('\n')) {
        if (line !== '') list.NewMod(line.replace(/Condition:/g, 'Condition:Party:'), 'FLAG', true, 'Party');
      }
    } else if (buffType === 'EnemyMods') {
      for (const line of buf.split('\n')) {
        if (line.includes('|')) {
          const mod = parseFormattedSourceMod(line);
          if (mod) {
            mod.source = 'Party' + mod.source;
            list.AddMod(mod);
          }
        }
      }
    } else if (buffType === 'PartyMemberStats') {
      if (list) {
        for (const line of buf.split('\n')) {
          if (line.includes('=')) {
            // label is output for this type, as a special case
            const two = line.match(/^([a-zA-Z0-9 ]*?[a-zA-Z0-9]+)\.([a-zA-Z0-9 ]*?[a-zA-Z0-9]+)=(.+)$/);
            if (two) {
              const [, k1, k2, v] = two;
              if (typeof label[k1] !== 'object') label[k1] = {};
              label[k1][k2] = tonumber(v);
            } else if (line.includes('|')) {
              const m = line.match(/([a-zA-Z0-9 ]*?[a-zA-Z0-9]+)\|(.+)=(.+)/);
              if (!m) continue; // Lua stops with an error on such a line
              const k = m[1];
              let v = tonumber(m[3]) as number;
              for (const tag of m[2].split('|')) {
                if (tag === 'percent') v = v / 100;
                else if (tag === 'max') v = Math.max(v, label[k] ?? 1);
              }
              label[k] = v;
            } else {
              const m = line.match(/([a-zA-Z0-9 ]*?[a-zA-Z0-9]+)=(.+)/);
              if (m) label[m[1]] = tonumber(m[2]);
            }
          } else if (line !== '') {
            list.NewMod(line, 'FLAG', true, 'Party');
          }
        }
      }
    } else {
      let mode = 'Name';
      if (buffType === 'Curse') mode = 'CurseLimit';
      let currentName = '';
      let currentEffect: any;
      let isMark = false;
      let currentModType = buffType === 'Link' ? 'Link' : buffType === 'Warcry' ? 'Warcry' : 'Unknown';
      for (let line of buf.split('\n')) {
        if (line !== '---' && line.includes('---')) {
          // comment but not divider, skip the line
        } else if (mode === 'CurseLimit' && line !== '') {
          list.limit = tonumber(line);
          mode = 'Name';
        } else if (mode === 'Name' && line !== '') {
          currentName = line.replace(/_Debuff/g, '');
          currentEffect = 0;
          if (line === 'extraAura' || line === 'otherEffects') {
            currentModType = line;
            mode = 'Stats';
          } else {
            mode = 'Effect';
            currentModType = 'Unknown';
          }
        } else if (mode === 'Effect') {
          currentEffect = tonumber(line);
          if (buffType === 'Curse') mode = 'isMark';
          else mode = 'Stats';
        } else if (mode === 'isMark') {
          isMark = line === 'true';
          mode = 'Stats';
        } else if (line === '---') {
          mode = 'Name';
        } else if (line.includes('|') && currentName !== 'SKIP' && !line.includes('MinionModifier|LIST')) {
          if (currentModType === 'otherEffects') {
            const m = line.match(/([a-zA-Z0-9 ']*?[a-zA-Z0-9]+)\|([a-zA-Z0-9]+)\|(.+)/);
            if (!m) continue; // Lua stops with an error on such a line
            currentName = m[1];
            currentEffect = m[2];
            line = m[3];
          }
          const mod = parseFormattedSourceMod(line);
          if (mod) {
            for (const tag of mod.tags) {
              if (tag.type === 'GlobalEffect' && currentModType !== 'Link' && currentModType !== 'Warcry' && currentModType !== 'otherEffects') currentModType = tag.effectType;
            }
            list[currentModType] = list[currentModType] ?? {};
            let listElement = list[currentModType];
            if (currentName.slice(0, 4) === 'Vaal') {
              list[currentModType].Vaal = list[currentModType].Vaal ?? {};
              listElement = list[currentModType].Vaal;
            }
            if (!listElement[currentName]) {
              listElement[currentName] = { modList: new ModList(), effectMult: currentEffect };
              if (isMark) listElement[currentName].isMark = true;
            } else if (listElement[currentName].effectMult !== currentEffect) {
              if (listElement[currentName].effectMult < currentEffect) listElement[currentName] = { modList: new ModList(), effectMult: currentEffect };
              else currentName = 'SKIP';
            }
            if (currentName !== 'SKIP') {
              if (mod.source!.includes('Item')) {
                mod.source = 'Party - ' + mod.source!.match(/Item:(\d+):(.+)/)?.[2];
              }
              if (mod.source!.includes('Skill')) {
                const skillId = mod.source!.match(/Skill:(.+)/)?.[1];
                if (skillId !== undefined && !data.skills[skillId]) {
                  const minimisedName = currentName.replace(/ [a-z]/g, (s) => s.toUpperCase()).replace(/ /g, '');
                  if (data.skills[minimisedName]) mod.source = 'Skill:' + minimisedName;
                  else mod.source = skillId;
                }
              }
              if (buffType === 'Link') {
                mod.name = mod.name.replace(/Parent/g, 'PartyMember');
                for (const modTag of mod.tags) if (modTag.actor && modTag.actor === 'parent') modTag.actor = 'partyMembers';
              }
              listElement[currentName].modList.AddMod(mod);
            }
          }
        }
      }
    }
  }

  setBuffExports(buffExports: Any) {
    if (!this.enableExportBuffs) return;
    this.buffExports = { ...buffExports };
  }
  // not ported: exportBuffs, it writes the text that is saved for other players
}

// ---- Classes/ConfigTab.lua ----

/** What the calculations and the options' own functions use of a control in the Configuration tab. */
export class ConfigControl {
  _className: string;
  varData: any;
  configTab: ConfigTab;
  state: any;
  placeholder: any;
  buf = '';
  list: any[];
  /** Counts from 1, like `defaultIndex`. */
  selIndex = 1;
  enabled = true;

  constructor(configTab: ConfigTab, varData: any) {
    this.configTab = configTab;
    this.varData = varData;
    this.list = varData.list ?? [];
    this._className = varData.type === 'check' ? 'CheckBoxControl'
      : varData.type === 'count' || varData.type === 'integer' || varData.type === 'countAllowZero' || varData.type === 'float' || varData.type === 'text' ? 'EditControl'
        : varData.type === 'list' ? 'DropDownControl' : 'Control';
  }
  SetText(text: unknown) { this.buf = tostring(text); }
  SetPlaceholder(text: unknown, notify?: boolean) {
    this.placeholder = tostring(text);
    if (notify && this._className === 'EditControl') {
      const placeholder = this.configTab.configSets[this.configTab.activeConfigSetId].placeholder;
      placeholder[this.varData.var] = this.varData.type === 'text' ? this.placeholder : tonumber(this.placeholder);
      this.configTab.build.buildFlag = true;
    }
  }
  SelByValue(value: any, key: string) {
    const index = this.list.findIndex((v) => (v && typeof v === 'object' ? v[key] === value : v === value));
    if (index >= 0) this.selIndex = index + 1;
  }
  GetSelValue() { return this.list[this.selIndex - 1]; }
  GetSelValueByKey(key: string) { return this.list[this.selIndex - 1]?.[key]; }
}

export class ConfigTab {
  build: Build;
  input: Any = {};
  placeholder: Any = {};
  defaultState: Any = {};
  configSets: Record<number, any> = {};
  configSetOrderList: number[] = [1];
  activeConfigSetId = 1;
  enemyLevel = 1;
  varControls: Record<string, ConfigControl> = {};
  modList = new ModList();
  enemyModList = new ModList();
  modFlag = false;
  /** A calculator function and the output it starts from, which the build sets each time it is worked out. */
  calcFunc: any;
  calcBase: any;

  constructor(build: Build) {
    this.build = build;
    this.CreateConfigSet(1);
    this.SetActiveConfigSet(1, true);
    this.enemyLevel = 1;
    for (const varData of varList) {
      // not ported: which options are shown and their tooltips, that is the window
      if (varData.section === undefined && varData.var !== undefined) {
        const control = new ConfigControl(this, varData);
        const set = this.configSets[this.activeConfigSetId];
        if (varData.defaultState !== undefined) set.input[varData.var] = varData.defaultState;
        control.state = varData.defaultState;
        this.varControls[varData.var] = control;
        if (varData.defaultPlaceholderState !== undefined) set.placeholder[varData.var] = varData.defaultPlaceholderState;
        control.placeholder = varData.defaultPlaceholderState;
        if (varData.defaultIndex) {
          set.input[varData.var] = varData.list[varData.defaultIndex - 1].val;
          control.selIndex = varData.defaultIndex;
        }
        if (varData.type === 'check') {
          this.defaultState[varData.var] = varData.defaultState || false;
        } else if (varData.type === 'count' || varData.type === 'integer' || varData.type === 'countAllowZero' || varData.type === 'float') {
          this.defaultState[varData.var] = varData.defaultState ?? 0;
        } else if (varData.type === 'list') {
          this.defaultState[varData.var] = varData.list[(varData.defaultIndex ?? 1) - 1].val;
        } else if (varData.type === 'text') {
          this.defaultState[varData.var] = varData.defaultState ?? '';
        } else {
          this.defaultState[varData.var] = varData.defaultState;
        }
      }
    }
  }

  Load(xml: Xml) {
    this.activeConfigSetId = 1;
    this.configSets = {};
    this.configSetOrderList = [1];

    const setInputAndPlaceholder = (node: Xml, configSetId: number) => {
      const name = node.at.name;
      if (node.tag === 'Input') {
        if (name === undefined) throw new Error("Error parsing the build: 'Input' element missing name attribute");
        const input = this.configSets[configSetId].input;
        if (node.at.number !== undefined) {
          input[name] = tonumber(node.at.number);
        } else if (node.at.string !== undefined) {
          if (name === 'enemyIsBoss') {
            input[name] = node.at.string.toLowerCase().replace(/([a-z])([a-zA-Z0-9]*)/g, (_, a, b) => a.toUpperCase() + b)
              .replace(/Uber Atziri/g, 'Boss').replace(/Shaper/g, 'Pinnacle').replace(/Sirus/g, 'Pinnacle');
            // backwards compat <=3.20, Uber Atziri Flameblast -> Atziri Flameblast
          } else if (name === 'presetBossSkills') {
            input[name] = node.at.string.replace(/^Uber /, '');
          } else {
            input[name] = node.at.string;
          }
        } else if (node.at.boolean !== undefined) {
          input[name] = node.at.boolean === 'true';
        } else {
          throw new Error("Error parsing the build: 'Input' element missing number, string or boolean attribute");
        }
      } else if (node.tag === 'Placeholder') {
        if (name === undefined) throw new Error("Error parsing the build: 'Placeholder' element missing name attribute");
        if (node.at.number !== undefined) {
          this.configSets[configSetId].placeholder[name] = tonumber(node.at.number);
        } else if (node.at.string !== undefined) {
          this.configSets[configSetId].input[name] = node.at.string; // into input, as in the Lua
        } else {
          throw new Error("Error parsing the build: 'Placeholder' element missing number");
        }
      }
    };
    const blockOf = (node: Xml) => ({
      title: node.at.title ?? 'Default',
      enabled: node.at.enabled === 'true' || node.at.enabled === undefined,
      text: node.text,
    });

    // Catch special case of empty Config
    if (!xml.kids.length) this.CreateConfigSet(1, 'Default');
    xml.kids.forEach((node, index) => {
      if (node.tag !== 'ConfigSet') {
        if (!this.configSets[1]) this.CreateConfigSet(1, 'Default');
        if (node.tag === 'CustomModifierBlock') this.configSets[1].customModsList.push(blockOf(node));
        else setInputAndPlaceholder(node, 1);
      } else {
        const configSetId = tonumber(node.at.id) as number;
        this.CreateConfigSet(configSetId, node.at.title ?? 'Default');
        this.configSetOrderList[index] = configSetId;
        this.configSets[configSetId].customModsList = [];
        for (const child of node.kids) {
          if (child.tag === 'CustomModifierBlock') this.configSets[configSetId].customModsList.push(blockOf(child));
          else setInputAndPlaceholder(child, configSetId);
        }
      }
    });

    // Migration check for legacy builds
    for (const configSetId of this.configSetOrderList) {
      const configSet = this.configSets[configSetId];
      if (!configSet) continue; // a list that starts with old, loose options leaves gaps, where Lua's ipairs stops
      const legacyText = configSet.input?.customMods ?? '';
      const blocks = configSet.customModsList;
      if (legacyText !== '' && (!blocks || blocks.length === 0 || (blocks.length === 1 && (blocks[0].text ?? '') === ''))) {
        configSet.customModsList = [{ title: 'Default', enabled: true, text: legacyText }];
      } else if (!blocks || blocks.length === 0) {
        configSet.customModsList = [{ title: 'Default', enabled: true, text: '' }];
      }
      if (configSet.input) {
        if (truthy(configSet.input.reservedDarkness)) {
          configSet.input.reservedNightguard = truthy(configSet.input.reservedNightguard) ? configSet.input.reservedNightguard : configSet.input.reservedDarkness;
          delete configSet.input.reservedDarkness;
        }
        delete configSet.input.customMods;
      }
    }

    this.SetActiveConfigSet(tonumber(xml.at.activeConfigSet) ?? 1);
  }

  GetDefaultState(name: string, varType?: string) {
    const placeholder = this.configSets[this.activeConfigSetId].placeholder[name];
    if (placeholder !== undefined) return placeholder;
    if (this.defaultState[name] !== undefined) return this.defaultState[name];
    if (varType === 'number') return 0;
    if (varType === 'boolean') return false;
    if (varType === 'string') return '';
    return undefined;
  }

  UpdateControls() {
    const set = this.configSets[this.activeConfigSetId];
    for (const [name, control] of Object.entries(this.varControls)) {
      if (control._className === 'EditControl') {
        control.SetText(truthy(set.input[name]) ? set.input[name] : '');
        if (truthy(set.placeholder[name])) control.SetPlaceholder(set.placeholder[name]);
      } else if (control._className === 'CheckBoxControl') {
        control.state = set.input[name];
      } else if (control._className === 'DropDownControl') {
        control.SelByValue(truthy(set.input[name]) ? set.input[name] : this.GetDefaultState(name), 'val');
      }
    }
  }

  UpdateLevel() {
    const { input, placeholder } = this.configSets[this.activeConfigSetId];
    if (truthy(input.enemyLevel) && input.enemyLevel > 0) {
      this.enemyLevel = Math.min(data.misc.MaxEnemyLevel, input.enemyLevel);
    } else if (truthy(placeholder.enemyLevel) && placeholder.enemyLevel > 0) {
      this.enemyLevel = Math.min(data.misc.MaxEnemyLevel, placeholder.enemyLevel);
    } else {
      this.enemyLevel = Math.min(data.misc.MaxEnemyLevel, this.build.characterLevel);
    }
  }
  // not ported: GetConditionSources, it only writes a tooltip

  BuildModList() {
    const modList = new ModList();
    this.modList = modList;
    const enemyModList = new ModList();
    this.enemyModList = enemyModList;
    const { input, placeholder } = this.configSets[this.activeConfigSetId];
    this.UpdateLevel(); // enemy level handled here because it's needed to correctly set boss stats
    for (const varData of varList) {
      if (varData.apply) {
        const value = input[varData.var];
        if (varData.type === 'check') {
          if (truthy(value)) varData.apply(true, modList, enemyModList, this.build);
        } else if (varData.type === 'count' || varData.type === 'integer' || varData.type === 'countAllowZero' || varData.type === 'float') {
          if (truthy(value) && (value !== 0 || varData.type !== 'count')) {
            varData.apply(value, modList, enemyModList, this.build);
          } else if (truthy(placeholder[varData.var]) && (placeholder[varData.var] !== 0 || varData.type !== 'count')) {
            varData.apply(placeholder[varData.var], modList, enemyModList, this.build);
          }
        } else if (varData.type === 'list') {
          if (truthy(value)) varData.apply(value, modList, enemyModList, this.build);
        } else if (varData.type === 'text') {
          if (truthy(value)) varData.apply(value, modList, enemyModList, this.build);
        }
      }
    }
    const addLines = (text: string, source: string) => {
      for (const line of text.split('\n')) {
        const strippedLine = StripEscapes(line).trim();
        const [mods, extra] = parseMod(strippedLine) as unknown as [Mod[] | undefined, string | undefined];
        if (mods && !truthy(extra)) {
          for (const mod of mods) if (mod) modList.AddMod(setSource(mod, source));
        }
      }
    };
    // Apply Custom Modifier groups
    const customModsList = this.configSets[this.activeConfigSetId].customModsList;
    let hasBlockText = false;
    if (customModsList) {
      for (const block of customModsList) {
        if (block.enabled !== false && block.text) {
          hasBlockText = true;
          addLines(block.text, 'Custom:' + (block.title ?? 'Default'));
        }
      }
    }
    // Fallback for tests/headless
    if (!hasBlockText && input.customMods) addLines(input.customMods, 'Custom');
  }

  ImportCalcSettings() {
    const input = this.configSets[this.activeConfigSetId].input;
    const calcsInput = this.build.calcsTab.input;
    const move = (old: string, name: string) => {
      if (calcsInput[old] === undefined) delete input[name];
      else input[name] = calcsInput[old];
      delete calcsInput[old];
    };
    move('Cond_LowLife', 'conditionLowLife');
    move('Cond_FullLife', 'conditionFullLife');
    move('Cond_LowMana', 'conditionLowMana');
    move('Cond_FullMana', 'conditionFullMana');
    move('buff_power', 'usePowerCharges');
    move('buff_frenzy', 'useFrenzyCharges');
    move('buff_endurance', 'useEnduranceCharges');
    move('CondBuff_Onslaught', 'buffOnslaught');
    move('CondBuff_Phasing', 'buffPhasing');
    move('CondBuff_Fortify', 'buffFortify');
    move('CondBuff_UsingFlask', 'conditionUsingFlask');
    move('buff_pendulum', 'usePendulum');
    move('CondEff_EnemyCursed', 'conditionEnemyCursed');
    move('CondEff_EnemyBleeding', 'conditionEnemyBleeding');
    move('CondEff_EnemyPoisoned', 'conditionEnemyPoisoned');
    move('CondEff_EnemyBurning', 'conditionEnemyBurning');
    move('CondEff_EnemyIgnited', 'conditionEnemyIgnited');
    move('CondEff_EnemyChilled', 'conditionEnemyChilled');
    move('CondEff_EnemyFrozen', 'conditionEnemyFrozen');
    move('CondEff_EnemyShocked', 'conditionEnemyShocked');
    move('effective_physicalRed', 'enemyPhysicalReduction');
    move('effective_fireResist', 'enemyFireResist');
    move('effective_coldResist', 'enemyColdResist');
    move('effective_lightningResist', 'enemyLightningResist');
    move('effective_chaosResist', 'enemyChaosResist');
    move('effective_enemyIsBoss', 'enemyIsBoss');
    this.BuildModList();
    this.UpdateControls();
  }

  CreateConfigSet(configSetId?: number, title?: string) {
    const configSet: any = { id: configSetId, title, input: {}, placeholder: {}, customModsList: [{ title: 'Default', enabled: true, text: '' }] };
    if (configSetId === undefined) configSet.id = countFrom1(this.configSets) + 1;
    // there are default values for input and placeholder that every new config set needs to have
    for (const varData of varList) {
      if (varData.var !== undefined) {
        if (varData.defaultState !== undefined) configSet.input[varData.var] = varData.defaultState;
        if (varData.defaultPlaceholderState !== undefined) configSet.placeholder[varData.var] = varData.defaultPlaceholderState;
        if (varData.defaultIndex) configSet.input[varData.var] = varData.list[varData.defaultIndex - 1].val;
      }
    }
    this.configSets[configSet.id] = configSet;
    return configSet;
  }

  /** Creates a new config set, adds it to the order list and sets the modFlag. */
  NewConfigSet(configSetId?: number, title?: string) {
    const configSet = this.CreateConfigSet(configSetId, title);
    this.configSetOrderList.push(configSet.id);
    this.modFlag = true;
    return configSet;
  }

  CopyConfigSet(configSetId: number, newConfigSetName?: string) {
    const configSet = this.configSets[configSetId];
    const newConfigSet: any = copyTable(configSet);
    newConfigSet.id = countFrom1(this.configSets) + 1;
    newConfigSet.title = newConfigSetName ?? (configSet.title ?? 'Default') + ' (Copy)';
    this.configSets[newConfigSet.id] = newConfigSet;
    this.configSetOrderList.push(newConfigSet.id);
    this.modFlag = true;
    return newConfigSet;
  }

  RenameConfigSet(configSetId: number, newTitle: string) {
    const configSet = this.configSets[configSetId];
    if (!configSet) return;
    configSet.title = newTitle;
    this.modFlag = true;
  }

  /** `orderListIndex` counts from 0. */
  DeleteConfigSet(configSetId: number, orderListIndex: number) {
    this.configSetOrderList.splice(orderListIndex, 1);
    delete this.configSets[configSetId];
    this.modFlag = true;
  }

  /** Changes the active config set. */
  SetActiveConfigSet(configSetId?: number, init?: boolean) {
    // Initialize config sets if needed
    if (this.configSetOrderList[0] === undefined) {
      this.configSetOrderList[0] = 1;
      this.CreateConfigSet(1);
    }
    if (configSetId === undefined) configSetId = this.activeConfigSetId;
    if (!this.configSets[configSetId]) configSetId = this.configSetOrderList[0];
    this.input = this.configSets[configSetId].input;
    this.placeholder = this.configSets[configSetId].placeholder;
    this.activeConfigSetId = configSetId;
    if (!init) {
      this.UpdateControls();
      this.BuildModList();
    }
    this.build.buildFlag = true;
  }
}

// ---- Classes/ItemsTab.lua and Classes/ItemSlotControl.lua ----

const characterRuneSlotList = [
  ['Helmet Rune #1', 'helmet', 'Helmet Rune 1'],
  ['Body Armour Rune #1', 'body armour', 'Body Rune 1'],
  ['Body Armour Rune #2', 'body armour', 'Body Rune 2'],
  ['Gloves Rune #1', 'gloves', 'Gloves Rune 1'],
  ['Boots Rune #1', 'boots', 'Boots Rune 1'],
];

const baseSlots = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3', 'Belt', 'Charm 1', 'Charm 2', 'Charm 3', 'Charm 4', 'Charm 5', 'Charm 6', 'Flask 1', 'Flask 2', 'Arm 1', 'Arm 2', 'Leg 1', 'Leg 2', "Prospero's Coin 1", "Prospero's Coin 2"];
const jewelSocketSlots = new Set(['Weapon 1', 'Weapon 2', 'Helmet', 'Gloves', 'Body Armour', 'Boots', 'Belt', 'Ring 1', 'Ring 2', 'Ring 3']);

const loadWeaponSet = (attrib: Record<string, string>) => tonumber(attrib.weaponSet) ?? (attrib.useSecondWeaponSet === 'true' ? 2 : 1);

const noRune: any = { name: 'None', label: 'None', lines: ['None'], modLines: [], mods: [], req: 1, order: -1, slot: 'None', group: -1, isSocketBound: false };
let runeModLines: any[] | undefined;
/** Every rune with its modifiers. Read on first use, as only one passive makes the calculations need it. */
export function getRuneModLines(): any[] {
  if (runeModLines) return runeModLines;
  runeModLines = [noRune];
  for (const [name, runeMods] of Object.entries<any>(data.itemMods.Runes)) {
    // Some runes have multiple mod lines; insert each as separate entry
    for (const [slotType, runeMod] of Object.entries<any>(runeMods)) {
      // Bonded stats are stored separately for calculation, but remain part of the
      // visible rune description and are prefixed only at this presentation boundary.
      const lines: string[] = [];
      const modLines: any[] = [];
      for (const line of listPart(runeMod)) {
        lines.push(line);
        modLines.push({ line, bonded: false });
      }
      for (const line of listPart(runeMod.bonded)) {
        lines.push('Bonded: ' + line);
        modLines.push({ line, bonded: true });
      }
      const mods: Mod[] = [];
      for (const line of listPart(runeMod)) {
        const [modList] = parseMod(line);
        for (const mod of modList ?? []) mods.push(setSource(mod, 'Rune:' + name));
      }
      const order = runeMod.statOrder?.[0] ?? runeMod.bonded?.statOrder?.[0] ?? 0;
      runeModLines.push({ name, label: listPart(runeMod)[0], lines, modLines, mods, req: runeMod.levelReq, order, slot: slotType, type: runeMod.type, group: lines.length, isSocketBound: runeMod.isSocketBound, localMod: runeMod.localMod, limit: runeMod.limit, canSocketInChakraSlots: runeMod.canSocketInChakraSlots, canSocketInUniqueItems: runeMod.canSocketInUniqueItems, canSocketInJewellery: runeMod.canSocketInJewellery });
    }
  }
  runeModLines.sort((a, b) => (a.order === b.order ? a.req - b.req : a.group === b.group ? a.order - b.order : a.group - b.group));
  return runeModLines;
}

/** A rune socketed in the character. The dropdown of the Items tab, without the dropdown. */
export class RuneSlot {
  slotName: string;
  slotType: string;
  label: string;
  /** Counts from 1, where 1 is "None". */
  selIndex = 1;
  runeList: any[] | undefined;

  constructor(slotName: string, slotType: string, label: string) {
    this.slotName = slotName;
    this.slotType = slotType;
    this.label = label;
  }
  /** Runes that fit Martial Artist slots and have global effects. */
  get list(): any[] {
    return (this.runeList ??= [noRune, ...getRuneModLines().filter((rune) => rune.canSocketInChakraSlots && !rune.isSocketBound && (rune.slot === this.slotType || rune.slot === 'armour'))]);
  }
  GetSelValue() { return this.selIndex === 1 ? noRune : this.list[this.selIndex - 1]; }
  SelByValue(value: any, key: string) {
    if (value === noRune[key]) { this.selIndex = 1; return; }
    const index = this.list.findIndex((rune) => rune[key] === value);
    if (index >= 0) this.selIndex = index + 1;
  }
}

export class ItemSlotControl {
  itemsTab: ItemsTab;
  slotName: string;
  slotNum: number | undefined;
  label: string;
  nodeId: number | undefined;
  selItemId = 0;
  active: boolean | undefined;
  inactive: boolean | undefined;
  note: string | undefined;
  weaponSet: number | undefined;
  parentSlot: ItemSlotControl | undefined;
  jewelSocketList: ItemSlotControl[] = [];
  shown: () => boolean;

  constructor(itemsTab: ItemsTab, slotName: string, slotLabel?: string, nodeId?: number) {
    this.itemsTab = itemsTab;
    this.slotName = slotName;
    this.slotNum = tonumber(baseWeaponSlotName(slotName).match(/\d+$/)?.[0] ?? slotName.match(/\d+/)?.[0]);
    this.label = slotLabel ?? slotName;
    this.nodeId = nodeId;
    this.shown = () => !this.inactive;
  }
  IsShown() { return this.shown(); }

  SetSelItemId(selItemId: number) {
    if (this.nodeId !== undefined) {
      const spec: any = this.itemsTab.build.spec;
      if (spec) {
        spec.jewels[this.nodeId] = selItemId;
        if (selItemId !== this.selItemId) spec.BuildClusterJewelGraphs();
      }
    } else {
      this.itemsTab.activeItemSet[this.slotName].selItemId = selItemId;
    }
    this.selItemId = selItemId;
  }

  /** Empties the slot when its item is gone or does not fit, and counts the jewel sockets of the item in it. */
  Populate() {
    // not ported: the dropdown's list of items that fit this slot
    const items = this.itemsTab.items;
    if (!this.selItemId || !items[this.selItemId] || !this.itemsTab.IsItemValidForSlot(items[this.selItemId], this.slotName)) this.SetSelItemId(0);

    // Update Jewel Sockets
    let jewelSocketCount = 0;
    if (this.selItemId > 0) jewelSocketCount = items[this.selItemId].jewelSocketCount ?? 0;
    this.jewelSocketList.forEach((jewelSocket, i) => { jewelSocket.inactive = i + 1 > jewelSocketCount; });
    if (this.nodeId === undefined) this.itemsTab.activeItemSet[this.slotName].note = this.note;
  }
}

export class ItemsTab {
  build: Build;
  items: Record<number, any> = {};
  itemOrderList: number[] = [];
  slots: Record<string, ItemSlotControl> = {};
  orderedSlots: ItemSlotControl[] = [];
  /** Place of each slot in orderedSlots, counted from 1. */
  slotOrder: Record<string, number> = {};
  runeSlots: Record<string, RuneSlot> = {};
  runeSlotOrder: string[] = [];
  /** Jewel sockets of the passive tree, by node id. */
  sockets: Record<number, ItemSlotControl> = {};
  activeSocketList: number[] = [];
  initSockets = true;
  itemSets: Record<number, any> = {};
  itemSetOrderList: number[] = [1];
  activeItemSetId = 1;
  activeItemSet: any;
  /** Kept by initEnv from one run to the next. */
  lastWeaponFlagState: any;
  lastSlot: ItemSlotControl | undefined;
  showStatDifferences = true;
  modFlag = false;

  constructor(build: Build) {
    this.build = build;
    const addSlot = (slot: ItemSlotControl) => {
      this.slots[slot.slotName] = slot;
      this.orderedSlots.push(slot);
      this.slotOrder[slot.slotName] = this.orderedSlots.length;
    };
    const addJewelSockets = (parentSlot: ItemSlotControl, shownFunc: () => boolean) => {
      for (let i = 1; i <= 6; i++) {
        const jewel = new ItemSlotControl(this, parentSlot.slotName + ' Jewel Socket ' + i, 'Jewel #' + i);
        addSlot(jewel);
        jewel.parentSlot = parentSlot;
        jewel.weaponSet = parentSlot.weaponSet;
        jewel.shown = () => !jewel.inactive && shownFunc();
        parentSlot.jewelSocketList[i - 1] = jewel;
      }
    };
    const flag = (name: string) => !!this.build.calcsTab?.mainEnv?.modDB.Flag(undefined, name);
    for (const slotName of baseSlots) {
      const slot = new ItemSlotControl(this, slotName);
      addSlot(slot);
      let weaponSetSlots: ItemSlotControl[] | undefined;
      if (slotName.includes('Weapon')) {
        // Add alternate weapon slots
        weaponSetSlots = [slot];
        for (let set = 2; set <= 3; set++) {
          const setSlot = new ItemSlotControl(this, weaponSetSlotName(slotName, set), slotName);
          addSlot(setSlot);
          weaponSetSlots.push(setSlot);
        }
        weaponSetSlots.forEach((setSlot, i) => {
          setSlot.weaponSet = i + 1;
          setSlot.shown = () => this.activeItemSet.weaponSet === i + 1;
        });
      } else if (slotName.startsWith('Charm') && slot.slotNum! > 3) {
        slot.shown = () => slot.slotNum! <= (this.activeItemSet.charmLimit ?? 0);
      } else if (slotName === 'Ring 3') {
        slot.shown = () => flag('AdditionalRingSlot');
      } else if (slotName.includes("Prospero's Coin")) {
        slot.shown = () => flag('EnableProsperosCoins');
      }
      if (jewelSocketSlots.has(slotName)) {
        // Add Jewel Socket slots
        if (weaponSetSlots) for (const setSlot of weaponSetSlots) addJewelSockets(setSlot, setSlot.shown);
        else addJewelSockets(slot, () => slot.shown());
      }
    }

    for (const [slotName, slotType, label] of characterRuneSlotList) {
      this.runeSlots[slotName] = new RuneSlot(slotName, slotType, label);
      this.runeSlotOrder.push(slotName);
    }

    const socketOrder = Object.values<any>((build.latestTree as any).nodes).filter((node) => node.type === 'Socket' || node.containJewelSocket);
    socketOrder.sort((a, b) => a.id - b.id);
    for (const node of socketOrder) {
      const socketControl = new ItemSlotControl(this, 'Jewel ' + node.id, 'Socket', node.id);
      this.sockets[node.id] = socketControl;
      addSlot(socketControl);
    }

    // Initialise item sets
    this.CreateItemSet(1, 'Default');
    this.SetActiveItemSet(1);

    this.PopulateSlots();
    this.lastSlot = this.slots[baseSlots[baseSlots.length - 1]];
  }

  Load(xml: Xml) {
    this.activeItemSetId = 0;
    this.itemSets = {};
    this.itemSetOrderList = [];
    for (const node of xml.kids) {
      if (node.tag === 'Item') {
        const item: any = new Item('');
        item.id = tonumber(node.at.id);
        item.variant = tonumber(node.at.variant);
        for (const n of ['', '2', '3', '4', '5']) {
          if (node.at['variantAlt' + n] !== undefined) {
            item['hasAltVariant' + n] = true;
            item['variantAlt' + n] = tonumber(node.at['variantAlt' + n]);
          }
        }
        if (node.text.trim() !== '') item.ParseRaw(node.text);
        for (const child of node.kids) {
          if (child.tag === 'ModRange') {
            let id = tonumber(child.at.id) ?? 0;
            const range = tonumber(child.at.range) ?? 1;
            // 'ModRange' elements are legacy: they count through the item's separate lists of lines
            for (const list of [item.buffModLines, item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines]) {
              if (id <= list.length) {
                if (list[id - 1]) list[id - 1].range = range;
                break;
              }
              id = id - list.length;
            }
          }
        }
        // backwards compat or fallback if the item doesn't have "Sockets: J ..." on Load
        // maybe at some point we won't need this at all
        const fallBackJewelSocketCount: Record<string, number> = { 'Tabula Rasa': 6, "Sekhema's Resolve": 1 };
        if (item.base) {
          if (fallBackJewelSocketCount[item.title] && item.jewelSocketCount === 0) item.jewelSocketCount = fallBackJewelSocketCount[item.title];
          item.BuildModList();
          this.items[item.id] = item;
          this.itemOrderList.push(item.id);
        }
        // Below is OBE and left for legacy compatibility (all Slots are part of ItemSets now)
      } else if (node.tag === 'Slot') {
        const slot = this.slots[node.at.name ?? ''];
        if (slot) {
          slot.selItemId = tonumber(node.at.itemId) ?? 0;
          if (/Flask|Charm/.test(slot.slotName)) slot.active = node.at.active === 'true';
        }
      } else if (node.tag === 'ItemSet') {
        const itemSet = this.CreateItemSet(tonumber(node.at.id), node.at.title ?? 'Default');
        itemSet.weaponSet = loadWeaponSet(node.at);
        for (const child of node.kids) {
          if (child.tag === 'Slot') {
            const slotName = child.at.name ?? '';
            if (itemSet[slotName]) {
              itemSet[slotName].selItemId = tonumber(child.at.itemId);
              itemSet[slotName].active = child.at.active === 'true';
              itemSet[slotName].pbURL = child.at.itemPbURL ?? '';
              itemSet[slotName].note = child.at.note;
            }
          } else if (child.tag === 'RuneSlot') {
            const slot = itemSet[child.at.slotName ?? ''];
            if (slot) slot.runeName = child.at.runeName ?? 'None';
          } else if (child.tag === 'SocketIdURL') {
            itemSet[tonumber(child.at.nodeId) as number] = { pbURL: child.at.itemPbURL ?? '' };
          }
        }
        this.itemSetOrderList.push(itemSet.id);
      }
      // not ported: TradeSearchWeights, they belong to the trade search
    }
    if (this.itemSetOrderList[0] === undefined) {
      this.activeItemSet = this.CreateItemSet(1, 'Default');
      this.activeItemSet.weaponSet = loadWeaponSet(xml.at);
      this.itemSetOrderList[0] = 1;
    }
    this.SetActiveItemSet(tonumber(xml.at.activeItemSet) ?? 1);
    if (xml.at.showStatDifferences !== undefined) this.showStatDifferences = xml.at.showStatDifferences === 'true';
  }

  /** The third weapon set is only available with "Gain an additional Weapon Set". */
  GetWeaponSetCount(modDB?: any): number {
    const mainEnv = this.build.calcsTab?.mainEnv;
    modDB = modDB ?? mainEnv?.modDB;
    return this.activeItemSet?.weaponSet === 3 || (modDB && modDB.Flag(undefined, 'AdditionalWeaponSet')) ? 3 : 2;
  }

  /** Creates a new item set. */
  CreateItemSet(itemSetId?: number, name?: string): any {
    const itemSet: any = { id: itemSetId, title: name, weaponSet: 1 };
    if (itemSetId === undefined) {
      itemSet.id = 1;
      while (this.itemSets[itemSet.id]) itemSet.id = itemSet.id + 1;
    }
    for (const [slotName, slot] of Object.entries(this.slots)) if (slot.nodeId === undefined) itemSet[slotName] = { selItemId: 0 };
    for (const slotName of Object.keys(this.runeSlots)) itemSet[slotName] = { runeName: 'None' };
    this.itemSets[itemSet.id] = itemSet;
    return itemSet;
  }

  NewItemSet(itemSetId?: number, name?: string) {
    const itemSet = this.CreateItemSet(itemSetId, name);
    this.itemSetOrderList.push(itemSet.id);
    this.modFlag = true;
    return itemSet;
  }

  CopyItemSet(sourceItemSetId: number, newItemSetName?: string) {
    const newSet: any = copyTable(this.itemSets[sourceItemSetId]);
    newSet.id = countFrom1(this.itemSets) + 1;
    newSet.title = newItemSetName ?? newSet.title + ' (Copy)';
    this.itemSetOrderList.push(newSet.id);
    this.modFlag = true;
    this.itemSets[newSet.id] = newSet;
    return newSet;
  }

  RenameItemSet(itemSetId: number, newTitle: string) {
    const itemSet = this.itemSets[itemSetId];
    if (!itemSet) return;
    itemSet.title = newTitle;
    this.modFlag = true;
  }

  /** `orderListIndex` counts from 0. */
  DeleteItemSet(itemSetId: number, orderListIndex: number) {
    this.itemSetOrderList.splice(orderListIndex, 1);
    delete this.itemSets[itemSetId];
    this.modFlag = true;
  }

  /** Changes the active item set. */
  SetActiveItemSet(itemSetId: number) {
    const prevSet = this.activeItemSet;
    if (this.itemSetOrderList[0] === undefined) this.NewItemSet(1, 'Default');
    if (!this.itemSets[itemSetId]) itemSetId = this.itemSetOrderList[0];
    this.activeItemSetId = itemSetId;
    this.activeItemSet = this.itemSets[itemSetId];
    const curSet = this.activeItemSet;
    for (const [slotName, slot] of Object.entries(this.slots)) {
      if (slot.nodeId === undefined) {
        if (prevSet) {
          // Update the previous set
          prevSet[slotName].selItemId = slot.selItemId;
          prevSet[slotName].active = slot.active;
          prevSet[slotName].note = slot.note;
        }
        // Equip the incoming set's item
        slot.selItemId = curSet[slotName].selItemId;
        slot.active = curSet[slotName].active;
        slot.note = curSet[slotName].note;
      }
    }
    for (const [slotName, slot] of Object.entries(this.runeSlots)) {
      // Update the previous set
      if (prevSet) prevSet[slotName] = { runeName: slot.GetSelValue().name };
      // Equip incoming set's rune
      slot.SelByValue(curSet[slotName]?.runeName ?? 'None', 'name');
    }
    this.build.buildFlag = true;
    this.PopulateSlots();
  }

  /** Equips the given item in the given item set. `second` puts it in the second slot of a pair if it fits there, as Shift does. */
  EquipItemInSet(item: any, itemSetId: number, second = false) {
    const itemSet = this.itemSets[itemSetId];
    let slotName: string = item.GetPrimarySlot();
    // Redirect to weapon set
    if (this.slots[slotName].weaponSet !== undefined) slotName = weaponSetSlotName(slotName, itemSet.weaponSet);
    if (item.id === undefined || !this.items[item.id]) {
      item = new Item(item.raw);
      this.AddItem(item, true);
    }
    const altSlot = slotName.replace(/1/g, '2');
    // Redirect to second slot if possible
    if (second && this.IsItemValidForSlot(item, altSlot, itemSet)) slotName = altSlot;
    if (itemSet === this.activeItemSet) {
      this.slots[slotName].SetSelItemId(item.id);
    } else {
      itemSet[slotName].selItemId = item.id;
      if (itemSet[altSlot].selItemId !== 0 && !this.IsItemValidForSlot(this.items[itemSet[altSlot].selItemId], altSlot, itemSet)) itemSet[altSlot].selItemId = 0;
    }
    this.PopulateSlots();
    this.build.buildFlag = true;
  }

  PopulateSlots() {
    for (const slot of Object.values(this.slots)) slot.Populate();
  }

  /** Updates which of the tree's jewel sockets can be used. */
  UpdateSockets() {
    // Build a list of active sockets
    this.activeSocketList = [];
    for (const [id, slot] of Object.entries(this.sockets)) {
      const nodeId = Number(id);
      if ((this.build.spec as any).allocNodes[nodeId]) {
        this.activeSocketList.push(nodeId);
        slot.inactive = false;
      } else {
        slot.inactive = true;
      }
    }
    this.activeSocketList.sort((a, b) => a - b);
    // Update the state of the active socket controls
    this.lastSlot = this.slots[baseSlots[baseSlots.length - 1]];
    this.activeSocketList.forEach((nodeId, index) => {
      this.sockets[nodeId].label = 'Socket #' + (index + 1);
      this.lastSlot = this.sockets[nodeId];
    });
    this.initSockets = false;
  }

  /** Returns the slot and equipped jewel for the given node ID. */
  GetSocketAndJewelForNodeID(nodeId: number) {
    return [this.sockets[nodeId], this.sockets[nodeId] ? this.items[this.sockets[nodeId].selItemId] : undefined] as const;
  }

  /** Adds the given item to the build's item list. `index` counts from 0. */
  AddItem(item: any, noAutoEquip?: boolean, index?: number) {
    if (item.id === undefined) {
      // Find an unused item ID
      item.id = 1;
      while (this.items[item.id]) item.id = item.id + 1;
      if (index !== undefined) this.itemOrderList.splice(index, 0, item.id);
      else this.itemOrderList.push(item.id); // Add it to the end of the display order list

      if (!noAutoEquip) {
        // Autoequip it
        for (const slot of this.orderedSlots) {
          if (slot.nodeId === undefined && slot.selItemId === 0 && slot.IsShown() && this.IsItemValidForSlot(item, slot.slotName)) {
            slot.SetSelItemId(item.id);
            break;
          }
        }
      }
    }

    // Add it to the list
    const replacing = this.items[item.id];
    this.items[item.id] = item;
    item.BuildModList();

    if (replacing && (replacing.clusterJewel || item.clusterJewel || replacing.baseName === 'Timeless Jewel')) {
      // We're replacing an existing item, and either the new or old one is a cluster jewel
      // Item is currently equipped, so we need to rebuild the graphs
      const spec = this.build.spec as any;
      if (Object.values(spec.jewels).includes(item.id)) spec.BuildClusterJewelGraphs();
    }
  }
  // not ported: AddDisplayItem and everything else about the display item, that is the item editor

  /** Sorts the build's item list. */
  SortItemList() {
    const less = (a: number, b: number): boolean => {
      const itemA = this.items[a];
      const itemB = this.items[b];
      const primSlotA = itemA.GetPrimarySlot();
      const primSlotB = itemB.GetPrimarySlot();
      if (primSlotA !== primSlotB) {
        if (!this.slotOrder[primSlotA]) return false;
        if (!this.slotOrder[primSlotB]) return true;
        return this.slotOrder[primSlotA] < this.slotOrder[primSlotB];
      }
      const [equipSlotA, equipSetA] = this.GetEquippedSlotForItem(itemA);
      const [equipSlotB, equipSetB] = this.GetEquippedSlotForItem(itemB);
      if (equipSlotA && equipSlotB) {
        if (equipSlotA !== equipSlotB) return this.slotOrder[equipSlotA.slotName] < this.slotOrder[equipSlotB.slotName];
        if (equipSetA && !equipSetB) return false;
        if (!equipSetA && equipSetB) return true;
        if (equipSetA && equipSetB) return this.itemSetOrderList.indexOf(equipSetA.id) < this.itemSetOrderList.indexOf(equipSetB.id);
      } else if (equipSlotA) {
        return true;
      } else if (equipSlotB) {
        return false;
      }
      return itemA.name < itemB.name;
    };
    this.itemOrderList.sort((a, b) => (less(a, b) ? -1 : less(b, a) ? 1 : 0));
  }

  /** Deletes an item. */
  DeleteItem(item: any) {
    for (const [slotName, slot] of Object.entries(this.slots)) {
      if (slot.selItemId === item.id) {
        slot.SetSelItemId(0);
        this.build.buildFlag = true;
      }
      if (slot.nodeId === undefined) {
        for (const itemSet of Object.values(this.itemSets)) {
          if (itemSet[slotName].selItemId === item.id) {
            itemSet[slotName].selItemId = 0;
            this.build.buildFlag = true;
          }
        }
      }
    }
    const at = this.itemOrderList.indexOf(item.id);
    if (at >= 0) this.itemOrderList.splice(at, 1);
    for (const spec of this.build.treeTab.specList as any[]) {
      let rebuildClusterJewelGraphs = false;
      for (const [nodeId, itemId] of Object.entries(spec.jewels)) {
        if (itemId === item.id) {
          spec.jewels[nodeId] = 0;
          rebuildClusterJewelGraphs = true;
          // Deallocate all nodes that required this jewel
          if (spec.nodes[nodeId]) {
            // The Lua uses the place in the list as the node's id here, so allocNodes keeps these nodes until the graphs are rebuilt
            (spec.nodes[nodeId].depends as any[]).forEach((depNode, i) => {
              depNode.alloc = false;
              delete spec.allocNodes[i + 1];
            });
            spec.nodes[nodeId].alloc = false;
            delete spec.allocNodes[nodeId];
          }
        }
      }
      if (rebuildClusterJewelGraphs) spec.BuildClusterJewelGraphs();
    }
    delete this.items[item.id];
    this.PopulateSlots();
  }

  /** Returns the first slot in which the given item is equipped, and the item set when it is not the active one. */
  GetEquippedSlotForItem(item: any): [ItemSlotControl?, any?] {
    for (const slot of this.orderedSlots) {
      if (!slot.inactive) {
        if (slot.selItemId === item.id) return [slot];
        for (const itemSetId of this.itemSetOrderList) {
          const itemSet = this.itemSets[itemSetId];
          if (itemSetId !== this.activeItemSetId && itemSet[slot.slotName] && itemSet[slot.slotName].selItemId === item.id) return [slot, itemSet];
        }
      }
    }
    return [];
  }

  GetComparisonSlotNameForItem(item: any, includeOtherSets?: boolean): string {
    let weaponSet: number | undefined;
    if (includeOtherSets) {
      // Buy Similar can use equipment from any item set.
      const [equippedSlot] = this.GetEquippedSlotForItem(item);
      if (equippedSlot) return equippedSlot.slotName;
    } else {
      // Modifier comparisons replace an item in the main skill's calculated weapon set.
      weaponSet = this.build.calcsTab.mainEnv?.weaponSet ?? this.activeItemSet.weaponSet;
      for (const slot of this.orderedSlots) {
        if (item.id !== undefined && !slot.inactive && slot.selItemId === item.id && (slot.weaponSet === undefined || slot.weaponSet === weaponSet)) return slot.slotName;
      }
    }
    if (item.type === 'Jewel') {
      for (const slot of this.orderedSlots) {
        let shown = slot.IsShown();
        if (weaponSet !== undefined && slot.weaponSet !== undefined) shown = slot.weaponSet === weaponSet;
        if (!slot.inactive && slot.selItemId === 0 && shown && this.IsItemValidForSlot(item, slot.slotName)) return slot.slotName;
      }
    }
    const primarySlot: string = item.GetPrimarySlot();
    return weaponSet !== undefined ? weaponSetSlotName(primarySlot, weaponSet) : primarySlot;
  }

  /**
   * Check if the given item could be equipped in the given slot, taking into account possible conflicts with currently equipped items
   * For example, a shield is not valid for Weapon 2 if Weapon 1 is a staff, and a wand is not valid for Weapon 2 if Weapon 1 is a dagger
   */
  IsItemValidForSlot(item: any, slotName: string, itemSet?: any, flagState?: any): boolean {
    itemSet = itemSet ?? this.activeItemSet;
    const numbered = slotName.match(/^([a-zA-Z' ]+) (\d+)$/);
    const slotType = numbered ? numbered[1] : slotName;
    const slotId = numbered ? Number(numbered[2]) : undefined;
    const tags = item.base?.tags ?? {};
    if (slotType === 'Jewel') {
      // Special checks for jewel sockets
      const spec = this.build.spec as any;
      const node = spec.tree.nodes[slotId!] ?? spec.nodes[slotId!];
      if (!node || item.type !== 'Jewel') {
        return false;
      } else if (node.sinister && (item.rarity === 'UNIQUE' || item.rarity === 'RELIC')) {
        // Sinister Jewel Sockets can only accept non-unique jewels
        return false;
      } else if (node.containJewelSocket) {
        // Lich socket can only accept basic non-unique jewels
        // Need to change this to use ModParser if GGG add different conditional ascendancy jewel sockets
        return !(item.rarity === 'UNIQUE' || item.rarity === 'RELIC' || (item.base && truthy(item.base.subType)));
      } else if (node.charmSocket || item.base.subType === 'Charm') {
        // Charm sockets can only have charms, and charms can only be in charm sockets
        return !!node.charmSocket && item.base.subType === 'Charm';
      } else if (item.clusterJewel && !node.expansionJewel) {
        // Don't allow cluster jewels in inner sockets
        return false;
      } else if (!node.expansionJewel || node.expansionJewel.size === 2) {
        // Outer sockets can fit anything
        return true;
      }
      // Only allow jewels that fit in this socket
      return !item.clusterJewel || item.clusterJewel.sizeIndex <= node.expansionJewel.size;
    } else if (item.type === 'Flask' && slotType === 'Flask') {
      const flaskType = item.base.subType;
      if ((flaskType === 'Life' && slotName.includes('Flask 1')) || (flaskType === 'Mana' && slotName.includes('Flask 2'))) {
        return true;
      } else if ((flaskType === 'Life' && slotName.includes('Flask 2')) || (flaskType === 'Mana' && slotName.includes('Flask 1'))) {
        const belt = this.items[itemSet.Belt.selItemId];
        return !!(belt && belt.baseModList.Flag(undefined, 'LifeManaFlaskAnySlot'));
      }
    } else if (item.base.subType === 'Transcendent Arm' && slotType === 'Arm') {
      return true;
    } else if (item.base.subType === 'Transcendent Leg' && slotType === 'Leg') {
      return true;
    } else if (item.type === slotType) {
      return true;
    } else if (item.type === 'Jewel' && slotName.includes('Jewel Socket') && item.rarity !== 'UNIQUE') {
      const parentSlotName = slotName.replace(/ Jewel Socket \d/g, ''); // Ring 1 Jewel Socket 1 -> Ring 1
      const slotItem = itemSet[parentSlotName] && this.items[itemSet[parentSlotName].selItemId];
      // Sekhema's Resolve restricts which base jewel can be socketed, other items (Tabula only for now) have no restriction
      if (slotItem && (!slotItem.canSocketJewelBase || slotItem.canSocketJewelBase[item.baseName])) return true;
    } else if (slotName === 'Weapon' || baseWeaponSlotName(slotName) === 'Weapon 1') {
      return !!(tags.onehand || tags.twohand);
    } else if (baseWeaponSlotName(slotName) === 'Weapon 2') {
      const weapon1Sel = itemSet[weaponSetSlotName('Weapon 1', this.slots[slotName].weaponSet!)].selItemId ?? 0;
      const weapon1Base: any = this.items[weapon1Sel]?.base; // undefined is Lua's "Unarmed"
      // Calcs tab isn't loaded yet when the items tab gets loaded, so assume we have Giant's Blood until proven wrong
      let giantsBlood = true, instrumentsOfPower = true, lordOfTheWilds = true, arcaneArchery = true;
      const modDB = this.build.calcsTab?.mainEnv?.modDB;
      if (flagState) {
        giantsBlood = flagState.giantsBlood;
        instrumentsOfPower = flagState.instrumentsOfPower;
        lordOfTheWilds = flagState.lordOfTheWilds;
        arcaneArchery = flagState.arcaneArchery;
      } else if (modDB) {
        giantsBlood = modDB.Flag(undefined, 'GiantsBlood');
        instrumentsOfPower = modDB.Flag(undefined, 'InstrumentsOfPower');
        lordOfTheWilds = modDB.Flag(undefined, 'LordOfTheWilds');
        arcaneArchery = modDB.Flag(undefined, 'ArcaneArchery');
      }
      if (weapon1Base?.type === 'Bow') {
        return item.type === 'Quiver' || (!!arcaneArchery && item.type === 'Wand');
      } else if (weapon1Base?.type === 'Talisman' && lordOfTheWilds) {
        return item.type === 'Sceptre' && item.rarity !== 'UNIQUE' && item.rarity !== 'RELIC';
      } else if (weapon1Base?.type === 'Staff' && instrumentsOfPower) {
        return item.type === 'Focus';
      } else if (!weapon1Base || weapon1Base.tags.onehand || (giantsBlood && (weapon1Base.tags.axe || weapon1Base.tags.mace || weapon1Base.tags.sword))) {
        return !!(item.type === 'Targe' || item.type === 'Buckler' || item.type === 'Crest Shield' || item.type === 'Tower Shield' || item.type === 'Focus' || item.type === 'Sceptre'
          || (tags.one_hand_weapon && weapon1Base?.type !== 'Wand' && weapon1Base?.type !== 'Sceptre' && item.type !== 'Spear')
          || (giantsBlood && (tags.axe || tags.mace || tags.sword)));
      }
    }
    return false;
  }

  /**
   * Keep the original three slots available for planning, but unequip excess
   * charms when this set loses capacity. Never leave an item in a hidden slot.
   */
  ReconcileCharmSlots(limit: number): boolean {
    const itemSet = this.activeItemSet;
    let keep = Math.max(3, limit);
    if (itemSet.charmLimit !== undefined && limit < itemSet.charmLimit) keep = limit;
    itemSet.charmLimit = limit;
    let changed = false;
    for (let index = keep + 1; index <= 6; index++) {
      const slot = this.slots['Charm ' + index];
      if (slot.selItemId !== 0) {
        slot.SetSelItemId(0);
        slot.active = false;
        itemSet[slot.slotName].active = false;
        slot.Populate();
        changed = true;
      }
    }
    return changed;
  }

  /** Ensure weapon 2 slots remain valid if keystone-dependent restrictions change. */
  ValidateWeaponSlots(flagState: any): boolean {
    let activeSetChanged = false;
    const itemSet = this.activeItemSet;
    if (itemSet) {
      const slotName = weaponSetSlotName('Weapon 2', itemSet.weaponSet);
      const slotData = itemSet[slotName];
      if (slotData && slotData.selItemId) {
        const item = this.items[slotData.selItemId];
        if (!item || !this.IsItemValidForSlot(item, slotName, itemSet, flagState)) {
          if (this.slots[slotName]) this.slots[slotName].SetSelItemId(0);
          else slotData.selItemId = 0;
          activeSetChanged = true;
        }
      }
    }
    return activeSetChanged;
  }
}

// ---- Classes/SkillsTab.lua ----

/** The validity of each group per weapon set, taken from one finished calculation. */
function cacheWeaponSetContext(skillsTab: SkillsTab, context: any) {
  if (!context) return;
  const groupSkillIndex = new Map<any, number>();
  for (const activeSkill of context.weaponSetValidationSkillList ?? context.player.activeSkillList) {
    const socketGroup = activeSkill.socketGroup;
    if (socketGroup) {
      if (activeSkill.skillData.reservesInAllWeaponSets) socketGroup.forcedBoth = true;
      groupSkillIndex.set(socketGroup, (groupSkillIndex.get(socketGroup) ?? 0) + 1);
      const selectedIndex = context.mode === 'CALCS' && truthy(socketGroup.mainActiveSkillCalcs) ? socketGroup.mainActiveSkillCalcs : socketGroup.mainActiveSkill;
      if (groupSkillIndex.get(socketGroup) === (selectedIndex ?? 1)) {
        const effect = activeSkill.activeEffect;
        const flags = (context.mode === 'CALCS' && effect.statSetCalcs?.skillFlags) || effect.statSet?.skillFlags;
        const cache = skillsTab.weaponSetValidityCache!;
        if (!cache.has(socketGroup)) cache.set(socketGroup, {});
        cache.get(socketGroup)![context.weaponSet] = !(flags && flags.disable);
      }
    }
  }
}

const cloneSocketGroup = (socketGroup: any) => ({ ...socketGroup, gemList: socketGroup.gemList.map((gem: any) => ({ ...gem })) });

/** A letter in a gem name matches both cases, other signs match themselves. (Lua would read a sign such as "-" as part of the pattern.) */
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
const eitherCase = (a: string) => '[' + a.toUpperCase() + a.toLowerCase() + ']';

export class SkillsTab {
  build: Build;
  socketGroupList: any[] = [];
  sortGemsByDPS = true;
  sortGemsByDPSField = 'CombinedDPS';
  showSupportGemTypes = 'ALL';
  showLegacyGems = false;
  defaultGemLevel = 'normalMaximum';
  defaultGemQuality = 0;
  defaultCorruptionLevel = 0;
  defaultCorruptionState = false;
  skillSets: Record<number, any> = {};
  skillSetOrderList: number[] = [1];
  activeSkillSetId = 1;
  displayGroup: any;
  modFlag = false;
  /** Lua keys this by the group itself. */
  weaponSetValidityCache: Map<any, Record<number, boolean>> | undefined;
  weaponSetValidityRevision: number | undefined;
  weaponSetValidityInProgress = false;

  constructor(build: Build) {
    this.build = build;
    // Initialise skill sets
    this.CreateSkillSet(1);
    this.SetActiveSkillSet(1);
  }

  LoadSkill(node: Xml, skillSetId: number) {
    if (node.tag !== 'Skill') return;
    const at = node.at;
    const bool = (v: string | undefined) => (v === undefined ? undefined : v === 'true');

    const socketGroup: any = {};
    socketGroup.enabled = at.active === 'true' || at.enabled === 'true';
    socketGroup.includeInFullDPS = bool(at.includeInFullDPS);
    socketGroup.groupCount = tonumber(at.groupCount);
    socketGroup.label = at.label;
    socketGroup.source = at.source;
    // Ordinary groups no longer expose a slot selector, but retain legacy slot data
    // until CalcSetup migrates old same-slot supports into generated source groups.
    socketGroup.slot = at.slot;
    socketGroup.set1 = bool(at.set1);
    socketGroup.set2 = bool(at.set2);
    if (at.set3 !== undefined) {
      socketGroup.set3 = at.set3 === 'true';
    } else if (socketGroup.set1 === false || socketGroup.set2 === false) {
      // Saved before set 3 existed: enable set 3 if both previous sets were enabled
      socketGroup.set3 = false;
    }
    socketGroup.mainActiveSkill = tonumber(at.mainActiveSkill) ?? 1;
    socketGroup.mainActiveSkillCalcs = tonumber(at.mainActiveSkillCalcs) ?? 1;
    socketGroup.gemList = [];
    for (const child of node.kids) {
      const gem = child.at;
      const gemInstance: any = {};
      gemInstance.nameSpec = sanitiseText(gem.nameSpec ?? '');
      if (gem.gemId !== undefined) {
        let gemData: any;
        const possibleVariants = this.build.data.gemsByGameId[gem.gemId];
        if (possibleVariants) {
          // If it is a known gem, try to determine which variant is used
          if (gem.variantId !== undefined && possibleVariants[gem.variantId]) {
            // New save format from 3.23 that stores the specific variation (transfiguration)
            gemData = possibleVariants[gem.variantId];
          } else {
            // If a gem has changed names between updates, assumed it's the first gem in the list
            gemData = Object.values(possibleVariants)[0];
          }
        }
        if (gemData) {
          gemInstance.gemId = gemData.id;
          gemInstance.skillId = gemData.grantedEffectId;
          if (gemData.nameSpec !== undefined) gemInstance.nameSpec = gemData.nameSpec;
        }
      } else if (gem.skillId !== undefined) {
        const grantedEffect = this.build.data.skills[gem.skillId];
        if (grantedEffect) {
          gemInstance.gemId = gemForSkill(grantedEffect);
          gemInstance.skillId = grantedEffect.id;
          gemInstance.nameSpec = grantedEffect.name;
        }
      }
      gemInstance.level = tonumber(gem.level);
      gemInstance.quality = tonumber(gem.quality);
      // Optional author note for the PoE2 .build export (Shift+Right-Click on the gem to set).
      gemInstance.note = gem.note;
      gemInstance.enabled = gem.enabled === undefined || gem.enabled === 'true';
      gemInstance.enableGlobal1 = gem.enableGlobal1 === undefined || gem.enableGlobal1 === 'true';
      gemInstance.enableGlobal2 = gem.enableGlobal2 === 'true';
      gemInstance.count = tonumber(gem.count) ?? 1;
      gemInstance.skillPart = tonumber(gem.skillPart);
      gemInstance.skillPartCalcs = tonumber(gem.skillPartCalcs);
      gemInstance.skillStageCount = tonumber(gem.skillStageCount);
      gemInstance.skillStageCountCalcs = tonumber(gem.skillStageCountCalcs);
      gemInstance.skillMineCount = tonumber(gem.skillMineCount);
      gemInstance.skillMineCountCalcs = tonumber(gem.skillMineCountCalcs);
      gemInstance.skillMinion = gem.skillMinion;
      gemInstance.skillMinionCalcs = gem.skillMinionCalcs;
      gemInstance.skillMinionItemSet = tonumber(gem.skillMinionItemSet);
      gemInstance.skillMinionItemSetCalcs = tonumber(gem.skillMinionItemSetCalcs);
      gemInstance.skillMinionSkill = tonumber(gem.skillMinionSkill);
      gemInstance.skillMinionSkillCalcs = tonumber(gem.skillMinionSkillCalcs);
      gemInstance.corrupted = gem.corrupted === 'true';
      gemInstance.corruptLevel = tonumber(gem.corruptLevel) ?? 0;
      // The Lua first sets { index = statSetIndex } here and then replaces it, so the attribute has no effect
      gemInstance.statSet = {};
      gemInstance.statSetCalcs = {};
      gemInstance.skillMinionSkillStatSetIndexLookup = {};
      gemInstance.skillMinionSkillStatSetIndexLookupCalcs = {};
      for (const sub of child.kids) {
        const effect = sub.at.grantedEffect;
        if (effect === undefined) continue;
        if (sub.tag === 'StatSetIndex') {
          gemInstance.statSet[effect] = tonumber(sub.at.index);
        } else if (sub.tag === 'StatSetCalcsIndex') {
          gemInstance.statSetCalcs[effect] = tonumber(sub.at.index);
        } else if (sub.tag === 'MinionSkillIndexLookup' || sub.tag === 'MinionSkillIndexLookupCalcs') {
          const lookup: Record<number, number | undefined> = {};
          for (const map of sub.kids) lookup[tonumber(map.at.skillIndex) as number] = tonumber(map.at.statSetIndex);
          gemInstance[sub.tag === 'MinionSkillIndexLookup' ? 'skillMinionSkillStatSetIndexLookup' : 'skillMinionSkillStatSetIndexLookupCalcs'][effect] = lookup;
        }
      }
      socketGroup.gemList.push(gemInstance);
    }
    if (at.skillPart !== undefined && socketGroup.gemList[0]) socketGroup.gemList[0].skillPart = tonumber(at.skillPart);
    this.ProcessSocketGroup(socketGroup);
    if (at.removed === 'true') {
      const key = (at.removedSource ?? '') + '\0' + (at.removedSlot ?? '') + '\0' + (at.removedSkillId ?? '');
      this.skillSets[skillSetId].removedSocketGroupList[key] = socketGroup;
    } else {
      this.skillSets[skillSetId].socketGroupList.push(socketGroup);
    }
  }

  Load(xml: Xml) {
    this.activeSkillSetId = 0;
    this.skillSets = {};
    this.skillSetOrderList = [];
    // Handle legacy configuration settings when loading `defaultGemLevel`
    const known = ['normalMaximum', 'corruptedMaximum', 'characterLevel'];
    if (xml.at.matchGemLevelToCharacterLevel === 'true') this.defaultGemLevel = 'characterLevel';
    else if (known.includes(xml.at.defaultGemLevel)) this.defaultGemLevel = xml.at.defaultGemLevel;
    else this.defaultGemLevel = 'normalMaximum';
    this.defaultGemQuality = Math.max(Math.min(tonumber(xml.at.defaultGemQuality) ?? 0, 23), 0);
    if (xml.at.sortGemsByDPS !== undefined) this.sortGemsByDPS = xml.at.sortGemsByDPS === 'true';
    if (xml.at.showLegacyGems !== undefined) this.showLegacyGems = xml.at.showLegacyGems === 'true';
    this.showSupportGemTypes = xml.at.showSupportGemTypes ?? 'ALL';
    this.sortGemsByDPSField = xml.at.sortGemsByDPSField ?? 'CombinedDPS';
    for (const node of xml.kids) {
      if (node.tag === 'Skill') {
        // Old format, initialize skill sets if needed
        if (this.skillSetOrderList[0] === undefined) {
          this.skillSetOrderList[0] = 1;
          this.CreateSkillSet(1);
        }
        this.LoadSkill(node, 1);
      }
      if (node.tag === 'SkillSet') {
        const skillSet = this.CreateSkillSet(tonumber(node.at.id));
        skillSet.title = node.at.title;
        this.skillSetOrderList.push(skillSet.id);
        for (const subNode of node.kids) this.LoadSkill(subNode, skillSet.id);
      }
    }
    this.SetActiveSkillSet(tonumber(xml.at.activeSkillSet) ?? 1);
  }

  /** Find the skill gem matching the given specification. Returns an error message or the gem. */
  FindSkillGem(nameSpec: string): [string | undefined, any?] {
    // Search for gem name using increasingly broad search patterns
    const letters = (s: string, f: (a: string) => string) => s.replace(/[^a-zA-Z]+|[a-zA-Z]/g, (a) => (/[a-zA-Z]/.test(a) ? f(a) : literal(a)));
    const joined = nameSpec.replace(/ /g, '');
    const patternList = [
      '^ ' + letters(nameSpec, eitherCase) + '$', // Exact match (case-insensitive)
      '^' + letters(nameSpec, (a) => ' ' + a + '[a-z]+') + '$', // Simple abbreviation ("CtF" -> "Cold to Fire")
      '^ ' + letters(joined, (a) => (/[a-z]/.test(a) ? '[a-z]*' + a : a)) + '[a-z]+$', // Abbreviated words ("CldFr" -> "Cold to Fire")
      '^' + letters(joined, (a) => '.*' + a), // Global abbreviation ("CtoF" -> "Cold to Fire")
      '^' + letters(joined, (a) => '.*' + eitherCase(a)), // Case insensitive global abbreviation ("ctof" -> "Cold to Fire")
    ].map((p) => new RegExp(p));
    for (const pattern of patternList) {
      let foundGemData: any;
      for (const gemData of Object.values<any>(this.build.data.gems)) {
        if (!gemData.uniqueTriggered && !gemData.grantedEffect.fromItem && !gemData.grantedEffect.fromTree && pattern.test(' ' + gemData.name)) {
          if (foundGemData) return ["Ambiguous gem name '" + nameSpec + "': matches '" + foundGemData.name + "', '" + gemData.name + "'"];
          foundGemData = gemData;
        }
      }
      if (foundGemData) return [undefined, foundGemData];
    }
    return ["Unrecognised gem name '" + nameSpec + "'"];
  }

  ProcessGemLevel(gemData: any): number {
    if (!gemData) return 1;
    const grantedEffect = gemData.grantedEffect;
    const naturalMaxLevel = gemData.naturalMaxLevel;
    if (this.defaultGemLevel === 'awakenedMaximum') {
      return naturalMaxLevel + 1;
    } else if (this.defaultGemLevel === 'corruptedMaximum') {
      if (grantedEffect.plusVersionOf) return naturalMaxLevel;
      this.defaultCorruptionLevel = 1;
      this.defaultCorruptionState = true;
      return naturalMaxLevel;
    } else if (this.defaultGemLevel === 'normalMaximum') {
      this.defaultCorruptionLevel = 0;
      this.defaultCorruptionState = false;
      return naturalMaxLevel;
    }
    // self.defaultGemLevel == "characterLevel"
    this.defaultCorruptionLevel = 0;
    this.defaultCorruptionState = false;
    let maxGemLevel = naturalMaxLevel;
    if (!grantedEffect.levels[maxGemLevel]) maxGemLevel = countFrom1(grantedEffect.levels);
    const characterLevel = this.build?.characterLevel ?? 1;
    for (let gemLevel = maxGemLevel; gemLevel >= 1; gemLevel--) {
      if (grantedEffect.levels[gemLevel].levelRequirement <= characterLevel) return gemLevel;
    }
    return 1;
  }

  /** Processes the given socket group, filling in information that will be used for display or calculations. */
  ProcessSocketGroup(socketGroup: any) {
    // Loop through the skill gem list
    const data = this.build.data;
    for (const gemInstance of socketGroup.gemList) {
      gemInstance.color = '^8';
      gemInstance.nameSpec = gemInstance.nameSpec ?? '';
      const prevDefaultLevel = gemInstance.gemData?.naturalMaxLevel ?? (gemInstance.new ? 20 : undefined);
      gemInstance.gemData = undefined;
      gemInstance.grantedEffect = undefined;
      if (truthy(gemInstance.gemId)) {
        // Specified by gem ID
        // Used for skills granted by skill gems
        gemInstance.errMsg = undefined;
        gemInstance.gemData = data.gems[gemInstance.gemId];
        if (gemInstance.gemData) {
          if (!/^(Companion|Spectre):/.test(gemInstance.nameSpec)) gemInstance.nameSpec = gemInstance.gemData.name;
          gemInstance.skillId = gemInstance.gemData.grantedEffectId;
        }
      } else if (truthy(gemInstance.skillId)) {
        // Specified by skill ID
        // Used for skills granted by items and passive tree nodes
        gemInstance.errMsg = undefined;
        const grantedEffect = data.skills[gemInstance.skillId];
        const gemId = gemForSkill(grantedEffect);
        if (gemId !== undefined) {
          gemInstance.gemData = data.gems[gemId];
          gemInstance.nameSpec = gemInstance.gemData.name;
        } else {
          gemInstance.grantedEffect = grantedEffect;
        }
        if (gemInstance.triggered && gemInstance.grantedEffect) {
          if (gemInstance.grantedEffect.levels[gemInstance.level]) gemInstance.grantedEffect.levels[gemInstance.level].cost = {};
        }
      } else if (/\S/.test(gemInstance.nameSpec)) {
        // Specified by gem/skill name, try to match it
        // Used to migrate pre-1.4.20 builds
        [gemInstance.errMsg, gemInstance.gemData] = this.FindSkillGem(gemInstance.nameSpec);
        gemInstance.gemId = gemInstance.gemData?.id;
        gemInstance.skillId = gemInstance.gemData?.grantedEffectId;
        if (gemInstance.gemData) gemInstance.nameSpec = gemInstance.gemData.name;
      } else {
        gemInstance.errMsg = undefined;
        gemInstance.gemData = undefined;
        gemInstance.skillId = undefined;
      }
      if (gemInstance.gemData && gemInstance.gemData.grantedEffect.hideFromSideBar) {
        gemInstance.errMsg = gemInstance.nameSpec + ' cannot be used as an active skill';
        gemInstance.gemData = undefined;
      }
      if (gemInstance.gemData || gemInstance.grantedEffect) {
        const grantedEffect = gemInstance.grantedEffect ?? gemInstance.gemData.grantedEffect;
        const colors = colorCodes as Record<string, string>;
        if (grantedEffect.color === 1) gemInstance.color = colors.STRENGTH;
        else if (grantedEffect.color === 2) gemInstance.color = colors.DEXTERITY;
        else if (grantedEffect.color === 3) gemInstance.color = colors.INTELLIGENCE;
        else gemInstance.color = colors.NORMAL;
        if (prevDefaultLevel !== undefined && gemInstance.gemData && gemInstance.gemData.naturalMaxLevel !== prevDefaultLevel) {
          gemInstance.level = gemInstance.gemData.naturalMaxLevel;
          gemInstance.naturalMaxLevel = gemInstance.level;
        } else if (gemInstance.new) {
          gemInstance.level = gemInstance.gemData.naturalMaxLevel;
          gemInstance.naturalMaxLevel = gemInstance.level;
          gemInstance.new = undefined;
        }
        calcLib.validateGemLevel(gemInstance);
        if (gemInstance.gemData) {
          gemInstance.reqLevel = grantedEffect.levels[gemInstance.level].levelRequirement;
          gemInstance.reqStr = calcLib.getGemStatRequirement(gemInstance.reqLevel, gemInstance.gemData.reqStr, grantedEffect.support);
          gemInstance.reqDex = calcLib.getGemStatRequirement(gemInstance.reqLevel, gemInstance.gemData.reqDex, grantedEffect.support);
          gemInstance.reqInt = calcLib.getGemStatRequirement(gemInstance.reqLevel, gemInstance.gemData.reqInt, grantedEffect.support);
        }
      }
    }
    const sourceSlot = this.sourceSlotOf(socketGroup);
    let anyEnabled = false;
    for (let set = 1; set <= 3; set++) {
      const key = 'set' + set;
      if (sourceSlot && sourceSlot.weaponSet !== undefined) {
        socketGroup[key] = sourceSlot.weaponSet === set;
        anyEnabled = true;
      } else {
        socketGroup[key] = socketGroup.forcedBoth || socketGroup[key] !== false;
        anyEnabled = anyEnabled || socketGroup[key];
      }
    }
    if (!anyEnabled) for (let set = 1; set <= 3; set++) socketGroup['set' + set] = true;
  }

  /** The equipment slot that a group made by an item belongs to. The Lua writes this out in each place. */
  private sourceSlotOf(socketGroup: any): ItemSlotControl | undefined {
    return socketGroup && (socketGroup.sourceItem || socketGroup.source === 'Default Attack') && socketGroup.slot !== undefined ? this.build.itemsTab.slots[socketGroup.slot] : undefined;
  }

  IsSocketGroupWeaponSetLocked(socketGroup: any): boolean {
    const sourceSlot = this.sourceSlotOf(socketGroup);
    return !!sourceSlot && sourceSlot.weaponSet !== undefined;
  }

  /** The active weapon set if the group can be used in it, otherwise the first set it can be used in. */
  GetSocketGroupWeaponSet(socketGroup: any): number {
    const activeSet: number = this.build.itemsTab.activeItemSet.weaponSet;
    if (!socketGroup || socketGroup['set' + activeSet] !== false) return activeSet;
    for (let set = 1; set <= 3; set++) if (socketGroup['set' + set] !== false) return set;
    return activeSet;
  }

  IsSocketGroupInAllWeaponSets(socketGroup: any): boolean {
    for (let set = 1; set <= this.build.itemsTab.GetWeaponSetCount(); set++) if (socketGroup['set' + set] === false) return false;
    return true;
  }

  GetSocketGroupWeaponSetLabel(socketGroup: any): string {
    const count = this.build.itemsTab.GetWeaponSetCount();
    if (!socketGroup || this.IsSocketGroupInAllWeaponSets(socketGroup)) return count === 3 ? 'All' : 'Both';
    const sets: number[] = [];
    // Fall back to unavailable sets so a group locked to one is still labelled
    for (const limit of [count, 3]) {
      for (let set = 1; set <= limit; set++) if (socketGroup['set' + set] !== false) sets.push(set);
      if (sets.length > 0) break;
    }
    return (sets.length === 1 ? 'Set ' : 'Sets ') + sets.join(', ');
  }

  /** True once validity is known for every available weapon set. */
  HasWeaponSetValidity(validity: Record<number, boolean> | undefined): boolean {
    if (!validity) return false;
    for (let set = 1; set <= this.build.itemsTab.GetWeaponSetCount(); set++) if (validity[set] === undefined) return false;
    return true;
  }

  CacheSocketGroupWeaponSetValidity(env: any) {
    if (!this.weaponSetValidityCache || this.weaponSetValidityRevision !== this.build.outputRevision) {
      this.weaponSetValidityRevision = this.build.outputRevision;
      this.weaponSetValidityCache = new Map();
      for (const socketGroup of this.socketGroupList) socketGroup.forcedBoth = false;
    }
    if (!env || env.outputRevision !== this.build.outputRevision) return;
    cacheWeaponSetContext(this, env);
    if (env.weaponSetEnvs) for (const context of Object.values<any>(env.weaponSetEnvs)) cacheWeaponSetContext(this, context);
  }

  /** Disables the sets the group cannot be used in. Valid sets keep their state, unless that would leave none enabled. */
  ApplySocketGroupWeaponSetValidity(socketGroup: any, validity: Record<number, boolean>): boolean {
    const count = this.build.itemsTab.GetWeaponSetCount();
    let anyValid = false, anyValidEnabled = false;
    for (let set = 1; set <= count; set++) {
      anyValid = anyValid || validity[set];
      anyValidEnabled = anyValidEnabled || (validity[set] && socketGroup['set' + set]);
    }
    let changed = false;
    for (let set = 1; set <= count; set++) {
      const key = 'set' + set;
      const state = !anyValid || (validity[set] && (socketGroup[key] || !anyValidEnabled));
      changed = changed || socketGroup[key] !== state;
      socketGroup[key] = state;
    }
    return changed;
  }

  ReconcileSocketGroupWeaponSets(env: any, validateSocketGroup?: any): boolean {
    this.CacheSocketGroupWeaponSetValidity(env);
    const count = this.build.itemsTab.GetWeaponSetCount();
    let changed = false;
    for (const socketGroup of this.socketGroupList) {
      if (socketGroup.enabled && !this.IsSocketGroupWeaponSetLocked(socketGroup)) {
        if (socketGroup.forcedBoth) {
          for (let set = 1; set <= count; set++) {
            changed = !socketGroup['set' + set] || changed;
            socketGroup['set' + set] = true;
          }
        } else {
          let validity = this.weaponSetValidityCache?.get(socketGroup);
          if (validateSocketGroup === true || socketGroup === validateSocketGroup || validity?.[env.weaponSet] === false) {
            for (let set = 1; set <= count; set++) this.IsSocketGroupWeaponSetValid(socketGroup, set);
            validity = this.weaponSetValidityCache!.get(socketGroup);
          }
          if (this.HasWeaponSetValidity(validity)) changed = this.ApplySocketGroupWeaponSetValidity(socketGroup, validity!) || changed;
        }
      }
    }
    return changed;
  }

  IsSocketGroupWeaponSetValid(socketGroup: any, weaponSet: number): boolean {
    if (!socketGroup || !this.build.calcsTab || this.weaponSetValidityInProgress) return true;
    this.CacheSocketGroupWeaponSetValidity(this.build.calcsTab.mainEnv);
    const cache = this.weaponSetValidityCache!;
    if (!cache.has(socketGroup)) cache.set(socketGroup, {});
    if (cache.get(socketGroup)![weaponSet] !== undefined) return cache.get(socketGroup)![weaponSet];
    const groupIndex = this.socketGroupList.indexOf(socketGroup) + 1;
    if (!groupIndex) return true;
    this.weaponSetValidityInProgress = true;
    let valid = true;
    try {
      const [env] = initEnv(this.build as any, 'CALCULATOR', { weaponSet, mainSocketGroup: groupIndex, skipWeaponSetContexts: true }) as unknown as [any];
      if (env && env.player.mainSkill) {
        this.CacheSocketGroupWeaponSetValidity(env);
        valid = cache.get(socketGroup)![weaponSet] !== false;
      }
    } catch (error) {
      console.log(`Error validating weapon set ${weaponSet} for socket group ${groupIndex}: ${error}`);
    }
    this.weaponSetValidityInProgress = false;
    cache.get(socketGroup)![weaponSet] = valid;
    return valid;
  }

  /** Set the skill to be displayed/edited. */
  SetDisplayGroup(socketGroup?: any) {
    this.displayGroup = socketGroup;
    if (socketGroup) {
      this.ProcessSocketGroup(socketGroup);
      this.EnsureSocketGroupDisplaySkills(socketGroup);
    }
    this.UpdateGlobalGemCountAssignments();
  }

  /** Reuse the calculation cache to resolve deferred default attacks only when inspected. */
  EnsureSocketGroupDisplaySkills(socketGroup: any) {
    const env = this.build.calcsTab?.mainEnv;
    if (socketGroup.source !== 'Default Attack' || !env || env.outputRevision !== this.build.outputRevision) return;
    for (const skill of env.player.activeSkillList) {
      if (skill.socketGroup === socketGroup && !(GlobalCache as any).cachedData.MAIN[cacheSkillUUID(skill, env)]) buildActiveSkill(env, 'MAIN', skill);
    }
  }

  /** Creates a new skill set without adding to order list. */
  CreateSkillSet(skillSetId?: number, title?: string): any {
    const skillSet: any = { id: skillSetId, title, socketGroupList: [], removedSocketGroupList: {} };
    if (skillSetId === undefined) skillSet.id = countFrom1(this.skillSets) + 1;
    this.skillSets[skillSet.id] = skillSet;
    return skillSet;
  }

  /** Creates a new skill set with title, adds to order list and sets modFlag. */
  NewSkillSet(skillSetId?: number, title?: string) {
    const skillSet = this.CreateSkillSet(skillSetId, title);
    this.skillSetOrderList.push(skillSet.id);
    this.modFlag = true;
    return skillSet;
  }

  CopySkillSet(sourceSkillSetId: number, newSkillSetName?: string) {
    const skillSet = this.skillSets[sourceSkillSetId];
    const newSkillSet = { ...skillSet };
    newSkillSet.title = newSkillSetName ?? (skillSet.title ?? 'Default') + ' (Copy)';
    newSkillSet.socketGroupList = skillSet.socketGroupList.map(cloneSocketGroup);
    newSkillSet.removedSocketGroupList = Object.fromEntries(Object.entries(skillSet.removedSocketGroupList).map(([key, group]) => [key, cloneSocketGroup(group)]));
    newSkillSet.id = countFrom1(this.skillSets) + 1;
    this.skillSets[newSkillSet.id] = newSkillSet;
    this.skillSetOrderList.push(newSkillSet.id);
    this.modFlag = true;
    return newSkillSet;
  }

  RenameSkillSet(skillSetId: number, newTitle: string) {
    const skillSet = this.skillSets[skillSetId];
    if (!skillSet) return;
    skillSet.title = newTitle;
    this.modFlag = true;
  }

  /** `orderListIndex` counts from 0. */
  DeleteSkillSet(skillSetId: number, orderListIndex: number) {
    this.skillSetOrderList.splice(orderListIndex, 1);
    delete this.skillSets[skillSetId];
    this.modFlag = true;
  }

  /** Changes the active skill set. */
  SetActiveSkillSet(skillSetId?: number) {
    // Initialize skill sets if needed
    if (this.skillSetOrderList[0] === undefined) {
      this.skillSetOrderList[0] = 1;
      this.CreateSkillSet(1);
    }
    if (skillSetId === undefined) skillSetId = this.activeSkillSetId;
    if (!this.skillSets[skillSetId]) skillSetId = this.skillSetOrderList[0];
    this.socketGroupList = this.skillSets[skillSetId].socketGroupList;
    this.activeSkillSetId = skillSetId;
    this.build.buildFlag = true;
    this.SetDisplayGroup(this.socketGroupList[0]);
  }

  /** Loop over all socket groups and gem instances to update global gem count assignments. */
  UpdateGlobalGemCountAssignments() {
    const assignments = GlobalGemAssignments as Record<string, any>;
    wipeTable(assignments);
    let countSocketGroups = 0;
    for (const socketGroup of this.socketGroupList) {
      let countGroup = false;
      if (socketGroup.enabled) {
        for (const gemInstance of socketGroup.gemList) {
          if (gemInstance.enabled && !countGroup) {
            const grantedEffect = gemInstance.grantedEffect ?? gemInstance.gemData?.grantedEffect;
            // Support gems never occupy a skill slot by themselves, so they must not
            // decide whether this group is counted. Without this, adding any support
            // to a group whose active skill is provided by an item or the tree (the
            // default weapon attack, a skill granted by a unique) flips the group to
            // counted, because the loop re-evaluates on every gem.
            if (!grantedEffect?.support) countGroup = !(gemInstance.fromItem || gemInstance.fromTree || grantedEffect?.fromItem || grantedEffect?.fromTree);
          }
          if (gemInstance.gemData && gemInstance.enabled) {
            const name = gemInstance.gemData.name;
            if (assignments[name]) {
              assignments[name].count = assignments[name].count + 1;
            } else {
              assignments[name] = {
                count: 1,
                support: gemInstance.gemData.grantedEffect?.support || false,
                lineage: gemInstance.gemData.grantedEffect?.isLineage || false,
                groups: [],
              };
            }
            if (socketGroup.displayLabel) assignments[name].groups.push(socketGroup.displayLabel);
          }
        }
      }
      if (countGroup) countSocketGroups = countSocketGroups + 1;
    }
    assignments.GemGroupCount = countSocketGroups;
  }
}

// ---- Classes/CalcsTab.lua ----

export class CalcsTab {
  build: Build;
  input: Any = { skill_number: 1, misc_buffMode: 'EFFECTIVE' };
  mainEnv: any;
  mainOutput: any;
  calcsEnv: any;
  calcsOutput: any;
  miscCalculator: any;
  modFlag = false;

  constructor(build: Build) { this.build = build; }

  Load(xml: Xml) {
    for (const node of xml.kids) {
      if (node.tag === 'Input') {
        if (node.at.name === undefined) throw new Error("Error parsing the build: 'Input' element missing name attribute");
        if (node.at.number !== undefined) this.input[node.at.name] = tonumber(node.at.number);
        else if (node.at.string !== undefined) this.input[node.at.name] = node.at.string;
        else if (node.at.boolean !== undefined) this.input[node.at.name] = node.at.boolean === 'true';
        else throw new Error("Error parsing the build: 'Input' element missing number, string or boolean attribute");
      }
      // not ported: Section, it says which parts of the Calcs tab are folded
    }
  }

  /** Build the calculation output tables. */
  BuildOutput(validateWeaponSets?: any) {
    const build = this.build as any;
    // Set default final mod list for all nodes; some may not be set during the main pass
    for (const node of Object.values<any>(build.spec.nodes)) node.finalModList = node.modList;

    this.mainEnv = buildOutput(build, 'MAIN');
    const charmsChanged = build.itemsTab.ReconcileCharmSlots(this.mainEnv.player.output.CharmLimit);
    if (build.skillsTab.ReconcileSocketGroupWeaponSets(this.mainEnv, validateWeaponSets) || charmsChanged) {
      wipeGlobalCache();
      this.mainEnv = buildOutput(build, 'MAIN');
      build.skillsTab.CacheSocketGroupWeaponSetValidity(this.mainEnv);
    }
    this.mainOutput = this.mainEnv.player.output;
    this.calcsEnv = buildOutput(build, 'CALCS');
    this.calcsOutput = this.calcsEnv.player.output;

    // Retrieve calculator functions
    this.miscCalculator = getMiscCalculator(build);
  }
  // not ported: BuildPower, PowerBuilder and the other node power functions, they colour the tree and no calculation reads them

  GetMiscCalculator() { return [this.miscCalculator[0], this.miscCalculator[1]] as const; }
}

// ---- Classes/TreeTab.lua ----

/** The element in the form PassiveSpec reads, with its text as the last child. */
const specXml = (xml: Xml): XmlNode => ({ elem: xml.tag, attrib: xml.at, children: [...xml.kids.map(specXml), ...(xml.text.trim() === '' ? [] : [xml.text])] });

/** The part of the Tree tab that holds the passive trees of the build. */
export class TreeTab {
  build: Build;
  specList: PassiveSpec[];
  /** Counts from 1. */
  activeSpec = 1;
  showConvert = false;
  viewer = { searchStrCached: '' };
  modFlag = false;

  constructor(build: Build) {
    this.build = build;
    this.specList = [new PassiveSpec(build, build.latestTree)];
    this.SetActiveSpec(1);
  }

  Load(xml: Xml) {
    // not ported: a tree of an older version, the site has one passive tree and every Spec is read with it
    if (xml.tag === 'Spec') {
      // Import single spec from old build
      this.specList = [new PassiveSpec(this.build, this.build.latestTree)];
      this.specList[0].Load(specXml(xml));
      this.activeSpec = 1;
      this.build.spec = this.specList[0];
      return;
    }
    this.specList = [];
    for (const node of xml.kids) {
      if (node.tag === 'Spec') {
        const newSpec = new PassiveSpec(this.build, this.build.latestTree);
        newSpec.Load(specXml(node));
        this.specList.push(newSpec);
      }
    }
    if (!this.specList[0]) this.specList[0] = new PassiveSpec(this.build, this.build.latestTree);
    this.SetActiveSpec(tonumber(xml.at.activeSpec) ?? 1);
  }

  PostLoad() {
    for (const spec of this.specList as any[]) spec.PostLoad();
  }

  SetActiveSpec(specId: number) {
    const prevSpec = this.build.spec as any;
    this.activeSpec = Math.min(specId, this.specList.length);
    const curSpec = this.specList[this.activeSpec - 1] as any;
    data.setJewelRadiiGlobally(curSpec.treeVersion);
    this.build.spec = curSpec;
    this.build.buildFlag = true;
    for (const slot of Object.values(this.build.itemsTab.slots)) {
      if (slot.nodeId !== undefined) {
        // Update the previous spec's jewel for this slot
        if (prevSpec) prevSpec.jewels[slot.nodeId] = slot.selItemId;
        // Socket the jewel for the new spec, or unsocket the old jewel from the previous spec
        slot.selItemId = curSpec.jewels[slot.nodeId] ?? 0;
      }
    }
    // Update item slots if items have been loaded already
    if (this.build.itemsTab.itemOrderList[0] !== undefined) this.build.itemsTab.PopulateSlots();
  }
}

// ---- Modules/Build.lua ----

const liveTargetVersion = '0_1';

export class Build {
  buildName = 'Unnamed build';
  data: any = data;
  latestTree: PassiveTree;
  targetVersion: string = liveTargetVersion;
  characterLevel = 1;
  characterLevelAutoMode = true;
  /** Counts from 1. */
  mainSocketGroup = 1;
  viewMode = 'TREE';
  spectreList: string[] = [];
  beastList: string[] = [];
  /** Counts up each time the build is worked out, so results of an older run can be told apart. */
  outputRevision = 1;
  /** True when something changed that OnFrame has not worked out yet. */
  buildFlag = false;
  modFlag = false;
  Act = 1;
  acts = [
    { level: 1, questPoints: 0 },
    { level: 16, questPoints: 4 },
    { level: 33, questPoints: 8 },
    { level: 46, questPoints: 12 },
    { level: 54, questPoints: 16 },
    { level: 61, questPoints: 20 },
    { level: 65, questPoints: 24 },
  ];
  maxActs: number;
  maxWeaponSets: number;
  partyTab: PartyTab;
  configTab: ConfigTab;
  itemsTab: ItemsTab;
  treeTab: TreeTab;
  skillsTab: SkillsTab;
  calcsTab: CalcsTab;
  /** The active passive tree, set by treeTab. */
  spec!: PassiveSpec;
  // not ported: timelessData, it holds the settings of the timeless jewel search

  /** buildMode:Init. Without `xml` this is an empty level 1 build. */
  constructor(tree: PassiveTree, xml?: string) {
    this.latestTree = tree;
    SetTree(tree);
    this.maxActs = this.acts.length;
    this.maxWeaponSets = this.acts[this.maxActs - 1].questPoints;
    const xmlSectionList = xml === undefined ? [] : this.LoadDB(xml);

    // Initialise build components
    data.setJewelRadiiGlobally((tree as any).treeVersion);
    this.partyTab = new PartyTab(this);
    this.configTab = new ConfigTab(this);
    this.itemsTab = new ItemsTab(this);
    this.treeTab = new TreeTab(this);
    this.skillsTab = new SkillsTab(this);
    this.calcsTab = new CalcsTab(this);

    //special rebuild to properly initialise boss placeholders
    this.configTab.BuildModList();

    // Load sections from the build file
    // not ported: Notes, TreeView and the rest of Import, no calculation reads them
    const savers: Record<string, { Load(node: Xml): void }> = {
      Config: this.configTab,
      Party: this.partyTab,
      Items: this.itemsTab,
      Skills: this.skillsTab,
      Calcs: this.calcsTab,
      Import: { Load: (node) => { this.partyTab.enableExportBuffs = node.at.exportParty === 'true'; } },
    };
    // Passive trees contain jewel sockets, so they are loaded last, when the items are known.
    const deferredPassiveTrees: Xml[] = [];
    for (const node of xmlSectionList) {
      if (node.tag === 'Tree' || node.tag === 'Spec') deferredPassiveTrees.push(node);
      else savers[node.tag]?.Load(node);
    }
    for (const node of deferredPassiveTrees) this.treeTab.Load(node);
    this.treeTab.PostLoad();

    // Check for old calcs tab settings
    if (Object.keys(this.configTab.input).length === 0) this.configTab.ImportCalcSettings();

    // The Lua works the build out here. OnFrame does that, so that a build can also be read without calculating.
    this.buildFlag = true;
  }

  /** Reads the Build section and returns all sections for later. */
  LoadDB(xmlText: string): Xml[] {
    const root = parseXml(xmlText).kids.find((node) => node.tag === 'PathOfBuilding2');
    if (!root) throw new Error("Error parsing the build: 'PathOfBuilding2' root element missing");
    // Load Build section first
    const info = root.kids.find((node) => node.tag === 'Build');
    if (info) this.Load(info);
    return root.kids;
  }

  Load(xml: Xml) {
    // not ported: the question whether to convert a build of another game version, it is always converted, so targetVersion stays the current one
    if (xml.at.viewMode !== undefined) this.viewMode = xml.at.viewMode;
    this.characterLevel = Math.max(1, Math.min(100, tonumber(xml.at.level) ?? 1));
    this.characterLevelAutoMode = xml.at.characterLevelAutoMode === 'true';
    this.mainSocketGroup = tonumber(xml.at.mainSkillIndex) ?? tonumber(xml.at.mainSocketGroup) ?? 1;
    this.spectreList = [];
    this.beastList = [];
    for (const child of xml.kids) {
      if (child.tag === 'Spectre') {
        if (child.at.id !== undefined && data.minions[child.at.id]) this.spectreList.push(child.at.id);
      } else if (child.tag === 'BeastCompanion') {
        if (child.at.id !== undefined && data.minions[child.at.id]) this.beastList.push(child.at.id);
      }
    }
  }

  /**
   * What buildMode:OnFrame does without drawing: works the build out again if something changed. In automatic level mode the
   * calculated points can change the level, which sets buildFlag again, so call it until buildFlag is false.
   */
  OnFrame() {
    if (this.buildFlag) {
      // Wipe Global Cache
      wipeGlobalCache();

      // Rebuild calculation output tables
      this.outputRevision = this.outputRevision + 1;
      this.buildFlag = false;
      this.calcsTab.BuildOutput();
      this.EstimatePlayerProgress(); // called by RefreshStatList in the Lua
      [this.configTab.calcFunc, this.configTab.calcBase] = this.calcsTab.GetMiscCalculator();
    }
  }

  // not ported: the texts EstimatePlayerProgress writes, such as "You have too many passive points allocated"
  EstimatePlayerProgress() {
    if (this.spec) {
      const [PointsUsed, , , , weaponSet1Used, weaponSet2Used, weaponSet3Used] = (this.spec as any).CountAllocNodes() as number[];
      const weaponSetUsed = [weaponSet1Used, weaponSet2Used, weaponSet3Used];
      const weaponSetCount = Math.max(this.itemsTab.GetWeaponSetCount(), weaponSet3Used > 0 ? 3 : 2);
      // A weapon set point is spent once for a node in every set, so only the most used set costs points
      let weaponSetPointsShared = -Math.max(weaponSet1Used, weaponSet2Used, weaponSet3Used);
      for (let set = 1; set <= weaponSetCount; set++) weaponSetPointsShared = weaponSetPointsShared + weaponSetUsed[set - 1];
      const extra = this.calcsTab.mainOutput?.ExtraPoints ?? 0;
      let level = 1, act = 0;

      do {
        act = act + 1;
        level = Math.min(Math.max(PointsUsed + 1 - this.acts[act - 1].questPoints - extra - weaponSetPointsShared, this.acts[act - 1].level), 100);
      } while (!(act === this.maxActs || level <= this.acts[act].level));

      if (this.characterLevelAutoMode && this.characterLevel !== level) {
        this.characterLevel = level;
        this.configTab.BuildModList();
      }
      this.Act = act;
    }
  }
}

/** Reads the XML inside a Path of Building code (see decodeCode in pob.ts). Call `build.OnFrame()` for the results. */
export function loadBuildFromXml(xml: string, tree: PassiveTree): Build {
  return new Build(tree, xml);
}
