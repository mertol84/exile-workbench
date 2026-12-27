// Path of Building's passive tree, calculation side: Classes/PassiveTree.lua (lines 1-900) and Classes/PassiveSpec.lua (lines 1-3105), at commit cce19dded62c.
// Path of Building Community, copyright (c) 2016 David Gowor, used under the MIT licence.
// The tree itself comes from this site's own export (TreeData in src/lib/tree.ts). Path of Building's nodes carry a few facts that export leaves out;
// they are in TREE_FACTS below. Numbers that Lua counts from 1 and other parts read stay as they are: radius indexes, attribute indexes, variantIndex, ascendClassId.
import type { TreeData } from '../../tree.ts';
import { KeywordFlag, ModFlag } from '../flags.ts';
import { ModList, createMod, formatTag, setSource } from '../modStore.ts';
import type { Mod } from '../modStore.ts';
import { parseMod } from '../modParser/index.ts';
import { data } from '../data.ts';

/** A passive as Path of Building keeps it. A spec's node has its tree node as prototype, as Lua's __index does, so what the spec does not set is read from the tree. */
export type Node = Record<string, any>;
/** One XML element of a Path of Building build. */
export interface XmlNode { elem?: string; attrib: Record<string, any>; children?: (XmlNode | string)[] }
/** What Path of Building's tree knows and the site's does not, by node id. `node` is laid over the node before it is processed. */
export interface TreeFacts {
  /** Base Strength, Dexterity and Intelligence by class name. */
  classBase: Record<string, [number, number, number]>;
  /** The replacements a passive offers a choice of, by their id in TreeData.overrides. */
  variantOptions: Record<number, number[]>;
  /** Fillers shown until a choice is made: the passive the choice is made on. */
  variantBlanks: Record<number, number>;
  /** Choices an attribute passive offers beyond the three attributes, and the passives that unlock them. */
  attributeOptions: { id: number; unlockedBy: number[] }[];
  sinisterSockets: Record<number, string>;
  /** Links between an ascendancy passive and the main tree. */
  links: [number, number][];
  node: Record<number, Node>;
}
const flagged = (ids: number[], fields: Node) => Object.fromEntries(ids.map((id) => [id, fields]));
/** From Path of Building's src/TreeData/1_0/tree.lua. Pass another set to PassiveTree when the tree changes. */
export const TREE_FACTS: TreeFacts = {
  classBase: {
    Ranger: [7, 15, 7], Huntress: [7, 15, 7], Warrior: [15, 7, 7], Duelist: [11, 11, 7], Mercenary: [11, 11, 7],
    Druid: [11, 7, 11], Witch: [7, 7, 15], Sorceress: [7, 7, 15], Shadow: [7, 11, 11], Monk: [7, 11, 11],
  },
  variantOptions: {
    635: [19007, 19993, 20051], 3781: [63530, 48096, 53592, 42427], 7855: [28411, 47471], 11312: [176, 7897], 15622: [53147, 51605, 9043, 53928],
    18158: [60556, 14424, 10155], 22820: [59392, 53229], 30726: [19496, 49529, 52303], 30762: [27836, 24890], 36189: [20710, 21650, 44073, 55212, 4106],
    42151: [15108, 42117, 54955], 42416: [59542, 41875], 52121: [48839, 996], 52395: [664, 26283, 56331], 52660: [51539, 1322, 23584],
    57008: [60964, 14514, 25284], 57141: [38004, 18940, 56618, 58379, 9710], 60287: [32952, 63259, 37397], 61559: [29191, 37405], 61963: [53541, 28333], 64768: [37114, 57480],
  },
  variantBlanks: { 2714: 635, 36093: 635, 56149: 635, 65349: 635 },
  attributeOptions: [46793, 44242, 5375].map((id) => ({ id, unlockedBy: [46454] })),
  sinisterSockets: {
    62152: 'voices_jewel_slot1', 26178: 'voices_jewel_slot2', 23960: 'voices_jewel_slot3__', 39087: 'voices_jewel_slot4', 3367: 'voices_jewel_slot5', 11184: 'DeliriumAnoint_ZarokhsGift_',
  },
  links: [[12795, 4739], [12795, 44871], [57253, 38646], [57253, 3936]],
  node: {
    17788: { containJewelSocket: true },
    ...flagged([110, 8525, 9997, 13772, 16276, 20195, 22908, 25438, 49340, 60913, 61039, 64962], { applyToArmour: true }),
    ...flagged([8478, 13437, 18262, 18378, 32805, 46444, 49122], { applyToArmour: true, isOnlyWeaponSet: true }),
  },
};

/** Everything but nil and false is true in Lua. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== false;
/** Lua's `t[k] = v`, where nil takes the field away and lets the tree node's own value show again. */
function put(t: Node, k: string, v: unknown) { if (v === undefined || v === null) delete t[k]; else t[k] = v; }
/** tonumber(x): undefined for anything that is not a number. */
function tonumber(v: unknown): number | undefined { if (v === undefined || v === null || String(v).trim() === '') return undefined; const n = Number(v); return Number.isNaN(n) ? undefined : n; }
/** copyTableSafe(t, true, true): a shallow copy that keeps what the original inherits from. */
const copyNode = (n: Node): Node => Object.assign(Object.create(Object.getPrototypeOf(n)), n);
const ids = (text: unknown) => (String(text ?? '').match(/\d+/g) ?? []).map(Number);
const childrenOf = (xml: XmlNode): XmlNode[] => (xml.children ?? []).filter((c): c is XmlNode => typeof c === 'object');
const textOf = (xml: XmlNode) => xml.children?.find((c): c is string => typeof c === 'string');

// modLib.formatMod and the helpers it needs, from Modules/ModTools.lua 159-271. modKey is the only thing here that uses them.
function formatFlags(flags: bigint, src: Record<string, bigint>) {
  return Object.keys(src).filter((name) => (flags & src[name]) === src[name]).sort().join(',') || '-';
}
function formatValue(value: any): string {
  if (value === null || typeof value !== 'object') return String(value);
  const paramNames = Object.keys(value).filter((k) => k !== 'type').sort();
  if ('type' in value) paramNames.unshift('type');
  return `{${paramNames.map((p) => (p === 'mod' ? `${p}=[${formatMod(value[p])}]` : `${p}=${formatValue(value[p])}`)).join('/')}}`;
}
const formatMod = (mod: Mod): string => `${formatValue(mod.value)} = ${mod.name}|${mod.type}|${formatFlags(mod.flags, ModFlag)}|${formatFlags(mod.keywordFlags, KeywordFlag)}|${mod.tags.map(formatTag).join(',') || '-'}`;

/** The loop ProcessStats and NodeAdditionOrReplacementFromString share in Lua by repeating it: reads node.sd from startIndex on into node.mods and node.modKey. */
function parseStats(node: Node, startIndex: number, dummy: () => Node) {
  let i = startIndex;
  while (node.sd[i] !== undefined) {
    if (/\n/.test(node.sd[i])) node.sd.splice(i, 1, ...(node.sd[i].match(/[^\n]+/g) ?? []));
    const line = node.sd[i];
    let [list, extra] = parseMod(line) as readonly [any, any];
    if (!truthy(list) || truthy(extra)) {
      // Try to combine it with one or more of the lines that follow this one
      let endI = i + 1;
      while (node.sd[endI] !== undefined) {
        let comb = line;
        for (let ci = i + 1; ci <= endI; ci++) comb = `${comb} ${node.sd[ci]}`;
        [list, extra] = parseMod(comb, true) as readonly [any, any];
        if (truthy(list) && !truthy(extra)) {
          // Success, add dummy mod lists to the other lines that were combined with this one
          for (let ci = i + 1; ci <= endI; ci++) node.mods[ci] = dummy();
          break;
        }
        endI++;
      }
    }
    if (!truthy(list)) node.unknown = true; // Parser had no idea how to read this modifier
    else if (truthy(extra)) node.extra = true; // Parser recognised this as a modifier but couldn't understand all of it
    else for (const mod of list) node.modKey = `${node.modKey}[${formatMod(mod)}]`;
    node.mods[i] = { list: truthy(list) ? list : undefined, extra: truthy(extra) ? extra : undefined };
    i++;
    while (node.mods[i]) i++; // Skip any lines with dummy lists added by the line combining code
  }
}

export class PassiveTree {
  [key: string]: any;
  treeVersion: string;
  /** Keyed by the class's number in the game (Witch is 1), as Path of Building keys them by integerId. */
  classes: Record<number, any> = {};
  nodes: Record<number, Node> = {};
  classNameMap: Record<string, number> = {};
  ascendNameMap: Record<string, any> = {};
  classIntegerIdMap: Record<number, number> = {};
  internalAscendNameMap: Record<string, any> = {};
  classStartNodeNameMap: Record<string, number> = {};
  classNotables: Record<string, string[]> = {};
  ascendancyMap: Record<string, Node> = {};
  keystoneMap: Record<string, Node> = {};
  notableMap: Record<string, Node> = {};
  clusterNodeMap: Record<string, Node> = {};
  sockets: Record<number, Node> = {};
  masteryEffects: Record<number, any> = {};
  constants = { classes: { StrDexIntClass: 0, StrClass: 1, DexClass: 2, IntClass: 3, StrDexClass: 4, StrIntClass: 5, DexIntClass: 6 }, characterAttributes: { Strength: 0, Dexterity: 1, Intelligence: 2 } };
  legion: { nodes: Node[]; additions: Node[] };

  /** legion is Data/TimelessJewelData/LegionPassives.lua as JSON: what timeless jewels turn passives into. */
  constructor(treeData: TreeData, options: { treeVersion?: string; facts?: TreeFacts; legion?: { nodes: Node[]; additions: Node[] } } = {}) {
    this.treeVersion = options.treeVersion ?? '1_0';
    this.legion = options.legion ?? { nodes: [], additions: [] };
    // not ported: downloading and converting tree.lua, the site ships the tree as JSON
    this.fromTreeData(treeData, options.facts ?? TREE_FACTS);

    // Build maps of class name -> class table
    for (const [id, class_] of Object.entries(this.classes)) {
      const classId = Number(id);
      class_.classes = [{ name: 'None' }, ...class_.ascendancies];
      this.classNameMap[class_.name] = classId;
      this.classIntegerIdMap[class_.integerId] = classId;
      for (const [ascendClassId, ascendClass] of class_.classes.entries()) {
        const entry = { classId, class: class_, ascendClassId, ascendClass };
        this.ascendNameMap[ascendClass.id ?? ascendClass.name] = entry;
        if (ascendClass.internalId) this.internalAscendNameMap[ascendClass.internalId] = { ...entry };
      }
    }
    // not ported: orbit constants, assets, sprites and node overlays, they place and draw the tree

    const nodeMap: Record<string, Node> = {};
    for (const node of Object.values(this.nodes)) {
      node.id = node.skill;
      node.g = node.group;
      node.dn = node.name;
      node.stats = node.stats ?? [];
      node.sd = node.stats;
      node.linkedId = [];
      nodeMap[node.id] = node;

      // Determine node type
      if (node.classesStart) {
        node.type = 'ClassStart';
        for (const className of node.classesStart) {
          this.classStartNodeNameMap[className] = node.id;
          const class_ = this.classes[this.classNameMap[className]];
          if (class_) class_.startNodeId = node.id;
        }
      } else if (node.isAscendancyStart) {
        node.type = 'AscendClassStart';
        this.ascendNameMap[node.ascendancyName].ascendClass.startNodeId = node.id;
        if (node.isSwitchable) for (const ascName of Object.keys(node.options)) this.ascendNameMap[ascName].ascendClass.startNodeId = node.id;
      } else if (node.isOnlyImage) {
        node.type = 'OnlyImage';
      } else if (node.isJewelSocket) {
        node.type = 'Socket';
        this.sockets[node.id] = node;
      } else if (node.ks || node.isKeystone) {
        node.type = 'Keystone';
        this.keystoneMap[node.dn] = node;
        this.keystoneMap[node.dn.toLowerCase()] = node;
      } else if (node.not || node.isNotable) {
        node.type = 'Notable';
        if (!node.ascendancyName) {
          // Some nodes have duplicate names in the tree data for some reason, even though they're not on the tree
          // Only add them if they're actually part of a group (i.e. in the tree)
          if (!this.notableMap[node.dn.toLowerCase()]) this.notableMap[node.dn.toLowerCase()] = node;
          else if (node.g) this.notableMap[node.dn.toLowerCase()] = node;
        } else {
          if (node.containJewelSocket) this.sockets[node.id] = node;
          this.ascendancyMap[node.dn.toLowerCase()] = node;
          const className = this.ascendNameMap[node.ascendancyName].class.name;
          this.classNotables[className] ??= [];
          if (className !== 'Scion') this.classNotables[className].push(node.dn);
        }
      } else {
        node.type = 'Normal';
        if (node.ascendancyName === 'Ascendant' && !/Dexterity|Intelligence|Strength|Passive/.test(node.dn)) {
          this.ascendancyMap[node.dn.toLowerCase()] = node;
          const className = this.ascendNameMap[node.ascendancyName].class.name;
          (this.classNotables[className] ??= []).push(node.dn);
        }
      }

      // Find the node group
      if (node.group) {
        node.group.ascendancyName = node.ascendancyName;
        if (node.isAscendancyStart) node.group.isAscendancyStart = true;
      } else if (node.type === 'Notable' || node.type === 'Keystone') {
        this.clusterNodeMap[node.dn] = node;
      }

      this.ProcessNode(node);
    }

    for (const node of Object.values(this.nodes)) for (const connection of node.connections ?? []) {
      const otherId = connection.id, other = nodeMap[otherId];
      if (!other) { console.log(`missing node ${otherId}`); continue; }
      if (node.type === 'OnlyImage' || other.type === 'OnlyImage') continue;
      if (node.id === otherId) continue;
      other.linkedId.push(node.id);
      node.linkedId.push(otherId);
      // not ported: connector polygons, they draw the lines between passives
    }

    // Precalculate the lists of nodes that are within each radius of each socket
    for (const socket of Object.values(this.sockets)) {
      if (socket.name === 'Charm Socket') socket.charmSocket = true;
      else if (!socket.containJewelSocket && !socket.noRadius) {
        socket.nodesInRadius = this.nodesAround(socket);
        socket.attributesInRadius = this.nodesAround(undefined);
      }
    }
    for (const keystone of Object.values(this.keystoneMap)) keystone.nodesInRadius ??= this.nodesAround(keystone);

    for (const class_ of Object.values(this.classes)) {
      const startNode = nodeMap[class_.startNodeId];
      for (const nodeId of startNode.linkedId) {
        const node = nodeMap[nodeId];
        if (node.type === 'Normal') node.modList.NewMod(`Condition:ConnectedTo${class_.name}Start`, 'FLAG', true, `Tree:${nodeId}`);
      }
    }

    // Build ModList for legion jewels
    for (const node of this.legion.nodes) {
      if (node.m) node.type = 'Mastery';
      else if (node.ks) {
        node.type = 'Keystone';
        if (!this.keystoneMap[node.dn]) { // Don't override good tree data with legacy keystones
          this.keystoneMap[node.dn] = node;
        }
      } else if (node.not) node.type = 'Notable';
      else node.type = 'Normal';
      this.ProcessStats(node);
    }
  }

  /** Writes the site's compact tree as the classes and nodes of tree.lua. */
  private fromTreeData(treeData: TreeData, facts: TreeFacts) {
    const ascName: Record<string, string> = {}, baseOf: Record<string, string> = {}, withNodes = new Set(Object.values(treeData.nodes).map((n) => n.a));
    for (const c of treeData.classes) {
      const [base_str, base_dex, base_int] = facts.classBase[c.name] ?? [];
      this.classes[c.index] = { name: c.name, integerId: c.index, base_str, base_dex, base_int, ascendancies: c.ascendancies.map((a) => ({ id: a.name, name: a.name, internalId: a.id })) };
      for (const a of c.ascendancies) { ascName[a.id] = a.name; if (!withNodes.has(a.id)) baseOf[a.name] = a.id.replace(/\D+$/, ''); }
    }
    const className = new Map(treeData.classes.map((c) => [c.index, c.name]));
    // The site adds a "Grants skill: X" line of its own, which often repeats one the game already has. Path of Building's lines have no bullets and no blanks.
    const lines = (s: string[] | undefined) => (s ?? []).filter((line, i, all) => !(line.startsWith('Grants skill: ') && all.slice(0, i).some((l) => l.toLowerCase() === line.toLowerCase())))
      .map((line) => line.replace(/^•\s*/, '')).filter((line) => line !== '');
    const replacement = (id: number) => { const o = treeData.overrides[id] ?? treeData.nodes[id]; return o && { name: o.n, stats: lines(o.s) }; };
    const parents = new Set(Object.values(treeData.nodes).map((n) => n.o));
    const effectOwner = new Map(Object.entries(facts.variantOptions).flatMap(([id, effects]) => effects.map((e) => [e, Number(id)] as const)));

    for (const [key, n] of Object.entries(treeData.nodes)) {
      const id = Number(key);
      // Every passive the site exports is placed on the tree, so each has a group. Its position is already worked out from the group and orbit.
      const node: Node = { skill: id, name: n.n, stats: lines(n.s), x: n.x, y: n.y, group: {}, connections: [] };
      if (n.a) node.ascendancyName = ascName[n.a];
      if (n.c) node.classesStart = n.c.map((c) => className.get(c)).filter((c) => c !== undefined);
      if (n.k === 'ascstart') node.isAscendancyStart = true;
      if (n.k === 'mastery') node.isOnlyImage = true;
      if (n.k === 'keystone') node.isKeystone = true;
      if (n.k === 'notable') node.isNotable = true;
      if (n.k === 'jewel') node.isJewelSocket = true;
      if (n.f) { node.isFreeAllocate = true; if (!n.a) node.isQuestReward = true; }
      if (n.o !== undefined) node.isMultipleChoiceOption = true;
      if (parents.has(id)) node.isMultipleChoice = true;
      if (n.k === 'attr') {
        node.isAttribute = true;
        node.options = [...['Strength', 'Dexterity', 'Intelligence'].map((a) => ({ name: a, stats: [`+5 to ${a}`] })),
          ...facts.attributeOptions.flatMap(({ id: option, unlockedBy }) => { const o = replacement(option); return o ? [{ ...o, unlockedBy }] : []; })];
      }
      const variants = (facts.variantOptions[id] ?? []).flatMap((effectId) => { const o = replacement(effectId); return o ? [{ ...o, effectId }] : []; });
      if (variants.length) { node.isMultipleChoiceVariant = true; node.options = variants; }
      if (n.u) {
        // The site keeps passives and choices that unlock a passive in one list.
        const effectId = n.u.n.find((x) => effectOwner.has(x)), nodes = n.u.n.filter((x) => treeData.nodes[x]);
        if (effectId !== undefined) node.variantRequirement = { effectId, nodeId: effectOwner.get(effectId) };
        else node.unlockConstraint = { ascendancy: n.u.a && ascName[n.u.a], nodes };
      }
      if (facts.variantBlanks[id] !== undefined) node.variantRequirement = { nodeId: facts.variantBlanks[id] };
      if (facts.sinisterSockets[id] !== undefined) Object.assign(node, { sinister: true, noRadius: true, aliasPassiveSocket: facts.sinisterSockets[id] });
      this.nodes[id] = Object.assign(node, facts.node[id]);
    }

    // Passives a class or an ascendancy replaces with its own
    const switchTo = (id: number, name: string, option: Node) => { const node = this.nodes[id]; if (!node) return; node.isSwitchable = true; (node.options ??= {})[name] = option; };
    for (const c of treeData.classes) for (const { name, overrides } of [c, ...c.ascendancies]) for (const [id, to] of Object.entries(overrides ?? {})) {
      const o = replacement(to);
      if (o) switchTo(Number(id), name, { id: to, ...o });
    }
    // Abyssal Lich has no passives of its own: it starts where Lich does
    for (const [name, base] of Object.entries(baseOf)) for (const node of Object.values(this.nodes)) if (node.isAscendancyStart && node.ascendancyName === ascName[base]) switchTo(node.skill, name, { ascendancyName: name });

    const connect = (from: number, to: number) => { if (this.nodes[from] && this.nodes[to]) this.nodes[from].connections.push({ id: to }); };
    for (const [from, to] of treeData.edges) connect(from, to);
    for (const [from, to] of facts.links) connect(from, to);
    // The site leaves out the links between a class's start and those of its ascendancies
    const started = new Set<number>();
    for (const c of treeData.classes) {
      const start = Object.values(this.nodes).find((n) => n.classesStart?.includes(c.name));
      for (const node of Object.values(this.nodes)) if (start && node.isAscendancyStart && !started.has(node.skill) && c.ascendancies.some((a) => a.name === node.ascendancyName)) { started.add(node.skill); connect(start.skill, node.skill); }
    }
  }

  /** The passives around a socket or keystone, by radius index and then by id. Radius indexes start at 1, as everywhere else. */
  private nodesAround(centre: Node | undefined): Record<number, Record<number, Node>> {
    const nodesInRadius: Record<number, Record<number, Node>> = {};
    for (const radiusIndex of data.jewelRadius.keys()) nodesInRadius[radiusIndex + 1] = {};
    if (centre?.x === undefined || centre.y === undefined) return nodesInRadius;
    const minX = centre.x - data.maxJewelRadius, maxX = centre.x + data.maxJewelRadius;
    const minY = centre.y - data.maxJewelRadius, maxY = centre.y + data.maxJewelRadius;
    for (const node of Object.values(this.nodes)) {
      // The site moves ascendancy passives into the middle of the tree. In the game's own layout, which Path of Building uses, none is near a socket or keystone.
      if (node.ascendancyName) continue;
      if (node.x >= minX && node.x <= maxX && node.y >= minY && node.y <= maxY && node !== centre && !node.isBlighted && node.group && !node.isProxy && !node.group.isProxy && !node.isMastery) {
        const vX = node.x - centre.x, vY = node.y - centre.y;
        const distSquared = vX * vX + vY * vY;
        for (const [radiusIndex, radiusInfo] of (data.jewelRadius as any[]).entries()) {
          if (distSquared <= radiusInfo.outerSquared && radiusInfo.innerSquared <= distSquared) nodesInRadius[radiusIndex + 1][node.id] = node;
        }
      }
    }
    return nodesInRadius;
  }

  /** startIndex counts from 0 here. */
  ProcessStats(node: Node, startIndex = 0) {
    if (startIndex === 0) {
      node.modKey = '';
      node.mods = [];
      node.modList = new ModList();
    }
    if (!node.sd) return;

    // Parse node modifier lines
    parseStats(node, startIndex, () => ({ list: [], combined: true }));

    // Build unified list of modifiers from all recognised modifier lines
    for (let i = startIndex; i < node.mods.length; i++) {
      const mod = node.mods[i];
      if (mod.list && mod.extra === undefined) for (const m of mod.list) node.modList.AddMod(setSource(m, `Tree:${node.id}`));
    }
    if (node.type === 'Keystone') node.keystoneMod = createMod('Keystone', 'LIST', node.dn, `Tree${node.id}`);
  }

  /** Common processing code for nodes (used for both real tree nodes and subgraph nodes) */
  ProcessNode(node: Node) {
    // not ported: target size, overlay and oil sprites, they draw the passive. Its position is in the site's data already.
    this.ProcessStats(node);

    // if this node isSwitchable then parse also subnodes
    if (node.isSwitchable || node.isAttribute || node.isMultipleChoiceVariant) {
      for (const switchNode of Object.values(node.options) as Node[]) {
        Object.setPrototypeOf(switchNode, node);
        if (node.isAttribute || node.isMultipleChoiceVariant) switchNode.id = node.id;
        switchNode.dn = switchNode.name;
        switchNode.sd = switchNode.stats;
        this.ProcessStats(switchNode);
      }
    }

    // Cache all choices for display and search without adding their effects to modList.
    if (node.isMultipleChoiceVariant) {
      node.sd = [...node.stats];
      for (const option of node.options) {
        node.sd.push(option.dn);
        node.mods.push({ isVariantName: true });
        for (const [i, line] of option.sd.entries()) if (!node.stats.includes(line)) { node.sd.push(line); node.mods.push(option.mods[i]); }
      }
    }
  }
  // not ported: LoadImage, BuildConnector, BuildArc, CalcOrbitAngles, GetAssetByName, GetNodeTargetSize, they draw the tree
}

const loadedTrees: Record<string, PassiveTree> = {};
/** Makes a tree available to specs that name it by version. */
export function SetTree(tree: PassiveTree) { loadedTrees[tree.treeVersion] = tree; }
/** main:LoadTree. The site ships one tree, so a build saved for an older one is read on the tree there is. */
export function LoadTree(treeVersion: string): PassiveTree {
  const tree = loadedTrees[treeVersion] ?? Object.values(loadedTrees).at(-1);
  if (!tree) throw new Error(`No passive tree loaded for version ${treeVersion}`);
  return tree;
}

const legacyClassIdMap: Record<string, Record<number, number>> = {
  '0_1': { 0: 2, 1: 6, 2: 9, 3: 1, 4: 7, 5: 10 },
  '0_2': { 0: 2, 1: 8, 2: 6, 3: 9, 4: 1, 5: 7, 6: 10 },
  '0_3': { 0: 2, 1: 8, 2: 6, 3: 9, 4: 1, 5: 7, 6: 10 },
};
const voicesSinisterSocketAliases = ['voices_jewel_slot1', 'voices_jewel_slot2', 'voices_jewel_slot3__', 'voices_jewel_slot4', 'voices_jewel_slot5'];
const normalisePassiveName = (name: unknown) => (typeof name === 'string' ? name.toLowerCase().trim() : undefined);

/** Keystones and jewel sockets are always global, so weapon set allocation cannot path through them */
const isUnallocGlobalNode = (node: Node) => !node.alloc && (node.type === 'Keystone' || node.type === 'Socket' || !!node.containJewelSocket);
const pathHasUnallocGlobalNode = (path: Node[]) => path.some(isUnallocGlobalNode);

function getItemForGrantedPassiveSlot(spec: PassiveSpec, itemsTab: any, slot: any, allocNodes: Record<number, Node>, override: any, activeWeaponSet: number, nodesModsList: any): any {
  const slotName: string = slot.slotName;
  if (truthy(slot.nodeId)) {
    if (!allocNodes[slot.nodeId]) return undefined;
    if (slotName === override.repSlotName) return override.repItem;
    let itemId: number | undefined = spec.jewels[slot.nodeId];
    if (!itemId && itemsTab.sockets?.[slot.nodeId]) itemId = itemsTab.sockets[slot.nodeId].selItemId;
    return itemsTab.items[itemId!];
  }
  if (truthy(slot.weaponSet) && slot.weaponSet !== activeWeaponSet) return undefined;
  if (slotName === 'Ring 3' && !nodesModsList.Flag(undefined, 'AdditionalRingSlot')) return undefined;
  if (slotName.includes("Prospero's Coin") && !nodesModsList.Flag(undefined, 'EnableProsperosCoins')) return undefined;
  if (slotName === override.repSlotName) return override.repItem;
  return itemsTab.items[slot.selItemId];
}

export class PassiveSpec {
  [key: string]: any;
  build: any;
  treeVersion!: string;
  tree!: PassiveTree;
  title?: string;
  /** Every passive, keyed by id. */
  nodes: Record<number, Node> = {};
  /** The allocated passives, class and ascendancy starts included, keyed by id. */
  allocNodes: Record<number, Node> = {};
  /** The item id in each jewel socket, keyed by the socket's passive id. */
  jewels: Record<number, number> = {};
  /** What a choice turned a passive into, keyed by its id. */
  hashOverrides: Record<number, Node> = {};
  curClassId?: number;
  curAscendClassId?: number;

  /** treeVersion is a version that was given to SetTree, or the tree itself. */
  constructor(build: any, treeVersion: string | PassiveTree, convert?: boolean) {
    // not ported: UndoHandler, the site keeps its own history
    this.build = build;

    // Initialise and build all tables
    this.Init(treeVersion, convert);

    this.SelectClass(this.tree.constants.classes.DexClass);
  }

  Init(treeVersion: string | PassiveTree, convert?: boolean) {
    this.tree = typeof treeVersion === 'string' ? LoadTree(treeVersion) : treeVersion;
    this.treeVersion = typeof treeVersion === 'string' ? treeVersion : treeVersion.treeVersion;
    this.ignoredNodes = {};
    this.ignoreAllocatingSubgraph = false;

    // There are 3 allocation modes, [0] normal points, [1] weapon set 1, [2] weapon set 2
    this.allocMode = 0;

    const previousTreeNodes: Record<number, Node> = convert ? this.build.spec.nodes : {};

    // Make a local copy of the passive tree that we can modify
    this.nodes = {};
    for (const treeNode of Object.values(this.tree.nodes)) {
      // Exclude proxy or groupless nodes, as well as expansion sockets
      if (treeNode.group && !treeNode.isProxy && !treeNode.group.isProxy && (!treeNode.expansionJewel || !treeNode.expansionJewel.parent)) {
        this.nodes[treeNode.id] = Object.assign(Object.create(treeNode), { linked: [], power: {} });
      }
    }
    for (const node of Object.values(this.nodes)) {
      const id = node.id;
      // init all nodes as normal allocationMode
      node.allocMode = 0;
      // if the node is allocated and between the old and new tree has the same ID but does not share the same name, add to list of nodes to be ignored
      if (convert && previousTreeNodes[id] && this.build.spec.allocNodes[id] && node.name !== previousTreeNodes[id].name) this.ignoredNodes[id] = previousTreeNodes[id];
      for (const otherId of node.linkedId) if (this.nodes[otherId]) node.linked.push(this.nodes[otherId]);
    }

    // Table of intuitive leap-like jewel node modifiers from one type of node to others with the given radius
    // { from = nodeType, radiusIndex = index, to = { nodeType, [...] } }
    this.intuitiveLeapLikeNodes = [];
    this.allocNodes = {};
    // List of nodes allocated in subgraphs, used to maintain allocation when loading, and when rebuilding subgraphs
    this.allocSubgraphNodes = [];
    // List of cluster nodes to allocate
    this.allocExtendedNodes = [];
    this.jewels = {};
    // Tree graphs dynamically generated from cluster jewels
    this.subGraphs = {};
    // Keys are mastery node IDs, values are mastery effect IDs
    this.masterySelections = {};
    this.hashOverrides = {};
    // Author notes attached to allocated nodes, keyed by node id
    this.nodeNotes = {};
  }

  /** Reads a build's <Spec> element. Items must be loaded first. Returns true when the element cannot be read. */
  Load(xml: XmlNode, dbFileName?: string): boolean | undefined {
    const fail = (what: string) => { console.error(`Error parsing '${dbFileName}': ${what}`); return true; };
    this.title = xml.attrib.title;
    const weaponSets: Record<number, number> = {};
    let url: string | undefined;
    for (const node of childrenOf(xml)) {
      if (node.elem === 'URL') {
        // Legacy format
        url = textOf(node);
        if (url === undefined) return fail("'URL' element missing content");
      } else if (node.elem === 'Sockets') {
        for (const child of childrenOf(node)) if (child.elem === 'Socket') {
          if (!truthy(child.attrib.nodeId)) return fail("'Socket' element missing 'nodeId' attribute");
          if (!truthy(child.attrib.itemId)) return fail("'Socket' element missing 'itemId' attribute");
          // Some saved builds contain stale jewel socket item IDs after the referenced item has been removed from the item list.
          // Keep those broken references out of the active tree state so later radius and loadout code doesn't try to index a missing item.
          const jewelIdNum = tonumber(child.attrib.itemId), nodeIdNum = tonumber(child.attrib.nodeId);
          if (nodeIdNum !== undefined && jewelIdNum !== undefined && jewelIdNum > 0 && this.build.itemsTab.items[jewelIdNum]) this.jewels[nodeIdNum] = jewelIdNum;
        }
      } else if (node.elem?.startsWith('WeaponSet')) {
        if (!truthy(node.attrib.nodes)) return fail("'WeaponSet1' element missing 'nodes' attribute");
        const weaponSet = tonumber(node.elem.match(/^WeaponSet(\d)/)?.[1]);
        for (const nodeId of ids(node.attrib.nodes)) if (weaponSet !== undefined) weaponSets[nodeId] = weaponSet;
      } else if (node.elem === 'Notes') {
        for (const child of childrenOf(node)) if (child.elem === 'Note' && truthy(child.attrib.nodeId)) {
          const nid = tonumber(child.attrib.nodeId), text = textOf(child) ?? child.attrib.text;
          if (nid !== undefined && truthy(text) && text !== '') this.nodeNotes[nid] = text;
        }
      }
    }
    if (truthy(xml.attrib.nodes)) {
      let classId = -1, ascendClassId = -1;
      // Legacy format contain classId and ascendClassId as xml attributes
      if (truthy(xml.attrib.classId)) classId = tonumber(xml.attrib.classId) ?? -1;
      if (truthy(xml.attrib.ascendClassId)) ascendClassId = tonumber(xml.attrib.ascendClassId) ?? -1;

      // New format
      if (truthy(xml.attrib.classInternalId)) {
        const classInternalId = tonumber(xml.attrib.classInternalId);
        if (classInternalId !== undefined && this.tree.classIntegerIdMap[classInternalId] !== undefined) classId = this.tree.classIntegerIdMap[classInternalId];
      } else if (classId !== -1 && legacyClassIdMap[this.treeVersion]) {
        classId = legacyClassIdMap[this.treeVersion][classId] ?? classId;
      }
      if (truthy(xml.attrib.ascendancyInternalId)) {
        const ascendancyInternalId = String(xml.attrib.ascendancyInternalId);
        if (ascendancyInternalId === '') ascendClassId = 0;
        else if (this.tree.internalAscendNameMap[ascendancyInternalId]) ascendClassId = this.tree.internalAscendNameMap[ascendancyInternalId].ascendClassId;
      }
      if (classId === -1) return fail("'Spec' element missing 'classId' / 'classInternalId' attribute");
      if (ascendClassId === -1) return fail("'Spec' element missing 'ascendClassId' / 'ascendancyInternalId' attribute");

      const hashList = ids(xml.attrib.nodes);
      const masteryEffects: Record<number, number> = {};
      for (const [, mastery, effect] of String(xml.attrib.masteryEffects ?? '').matchAll(/\{(\d+),(\d+)\}/g)) masteryEffects[Number(mastery)] = Number(effect);
      // Some saved trees encode a choice as an effect on its parent rather than a separate node.
      const importChoice = (parentId: number, choiceId: number) => {
        const parent = this.nodes[parentId], choice = this.nodes[choiceId];
        if (!(parent && parent.isMultipleChoice && choice && choice.isMultipleChoiceOption && hashList.includes(parentId) && parent.linked.includes(choice))) return false;
        for (const option of parent.linked) if (option.isMultipleChoiceOption && hashList.includes(option.id)) return true; // An explicit allocation takes precedence.
        hashList.push(choiceId);
        return true;
      };
      const variantOverrides: Record<number, Node> = {};
      for (const node of childrenOf(xml)) if (node.elem === 'Overrides') for (const child of childrenOf(node)) if (child.elem === 'VariantOverride') {
        const nodeId = tonumber(child.attrib.nodeId)!, effectId = tonumber(child.attrib.effectId)!;
        if (this.SwitchVariantNode(nodeId, effectId)) variantOverrides[nodeId] = this.hashOverrides[nodeId];
        else if (!importChoice(nodeId, effectId)) console.log(`[PassiveSpecClass:Load] Invalid variant override for node ${child.attrib.nodeId}`);
      }
      this.ImportFromNodeList(undefined, classId, ascendClassId, tonumber(xml.attrib.secondaryAscendClassId ?? 0), hashList, weaponSets, variantOverrides, masteryEffects);
      for (const node of childrenOf(xml)) if (node.elem === 'Overrides') for (const child of childrenOf(node)) {
        if (child.elem === 'AttributeOverride') {
          for (const [list, dn] of [[child.attrib.strNodes, 'Strength'], [child.attrib.dexNodes, 'Dexterity'], [child.attrib.intNodes, 'Intelligence']] as const) {
            for (const id of ids(list)) this.SwitchAttributeNode(id, this.GetAttributeIndexForNodeId(id, dn));
          }
          // check if have child elems for other attribute types
          for (const other of childrenOf(child)) if (other.elem === 'other') {
            const otherId = tonumber(other.attrib.id)!;
            this.SwitchAttributeNode(otherId, this.GetAttributeIndexForNodeId(otherId, other.attrib.dn));
          }
        } else if (child.elem !== 'VariantOverride') console.log(`[PassiveSpecClass:Load] Unexpected element found in Overrides: ${child.elem}`);
      }
      this.BuildAllDependsAndPaths();
    } else if (url) {
      return fail('passive tree links are not supported'); // not ported: DecodeURL, a build code always lists its passives
    }
    // not ported: ResetUndo
    return undefined;
  }

  /** Writes the spec into a <Spec> element, the counterpart of Load. */
  Save(xml: XmlNode) {
    const allocNodeIdList: number[] = [], weaponSets: Record<number, number[]> = {};
    xml.children ??= [];
    for (const node of Object.values(this.allocNodes)) { // ids come in ascending order
      const nodeId = node.id;
      if (!(node.isGrantedPassive && node.isFreeAllocate)) allocNodeIdList.push(nodeId);
      const weaponSet = this.nodes[nodeId].allocMode;
      if (weaponSet) (weaponSets[weaponSet] ??= []).push(nodeId);
    }
    const masterySelections = Object.entries(this.masterySelections).map(([mastery, effect]) => `{${mastery},${effect}}`);
    const class_ = this.tree.classes[this.curClassId!];
    xml.attrib = {
      title: this.title, treeVersion: this.treeVersion, classId: String(this.curClassId), ascendClassId: String(this.curAscendClassId),
      classInternalId: String(class_.integerId), ascendancyInternalId: String(class_.classes[this.curAscendClassId!]?.internalId ?? ''), // None ascendancy case will have no internalId
      secondaryAscendClassId: String(this.curSecondaryAscendClassId ?? 'nil'), nodes: allocNodeIdList.join(','), masteryEffects: masterySelections.join(','),
    };
    // not ported: the legacy URL element, it needs EncodeURL
    for (const [weaponSet, nodes] of Object.entries(weaponSets)) xml.children.push({ elem: `WeaponSet${weaponSet}`, attrib: { nodes: nodes.join(',') } });
    // jewel socket contents should not be saved unless they contain a valid jewel
    xml.children.push({ elem: 'Sockets', attrib: {}, children: Object.entries(this.jewels).filter(([, itemId]) => itemId > 0).map(([nodeId, itemId]) => ({ elem: 'Socket', attrib: { nodeId, itemId: String(itemId) } })) });

    const overrides: XmlNode = { elem: 'Overrides', attrib: {}, children: [] };
    const strList: string[] = [], dexList: string[] = [], intList: string[] = [], others: XmlNode[] = [];
    for (const [nodeId, node] of Object.entries(this.hashOverrides)) {
      if (node.isAttribute) {
        if (node.dn === 'Strength') strList.push(nodeId);
        else if (node.dn === 'Dexterity') dexList.push(nodeId);
        else if (node.dn === 'Intelligence') intList.push(nodeId);
        else others.push({ elem: 'other', attrib: { id: nodeId, dn: String(node.dn) } }); // other attribute types not currently supported
      } else if (node.isMultipleChoiceVariant && truthy(node.variantEffectId)) {
        overrides.children!.push({ elem: 'VariantOverride', attrib: { nodeId, effectId: String(node.variantEffectId) } });
      }
    }
    overrides.children!.push({ elem: 'AttributeOverride', attrib: { strNodes: strList.join(','), dexNodes: dexList.join(','), intNodes: intList.join(',') }, children: others });
    xml.children.push(overrides);

    const notes = Object.entries(this.nodeNotes as Record<string, string>).filter(([, note]) => note);
    if (notes.length) xml.children.push({ elem: 'Notes', attrib: {}, children: notes.map(([nodeId, note]) => ({ elem: 'Note', attrib: { nodeId }, children: [note] })) });
  }

  PostLoad() { this.BuildClusterJewelGraphs(); }

  /** Import passive spec from the provided class IDs and node hash list */
  ImportFromNodeList(className: string | undefined, classId: number | undefined, ascendClassId: number | undefined, secondaryAscendClassId: number | undefined, hashList: number[],
    weaponSets: Record<number, number>, hashOverrides: Record<number, Node> = {}, masteryEffects: Record<number, number> = {}, treeVersion?: string) {
    if (treeVersion && treeVersion !== this.treeVersion) this.Init(treeVersion); // not ported: treeTab.showConvert, a prompt in the tree tab
    this.ResetNodes();
    if (className) {
      const { classNameMap, ascendNameMap, internalAscendNameMap } = this.tree;
      classId = classNameMap[className] ?? ascendNameMap[className]?.classId ?? internalAscendNameMap[className]?.classId;
      ascendClassId = ascendNameMap[className]?.ascendClassId ?? internalAscendNameMap[className]?.ascendClassId ?? 0;
    }
    this.SelectClass(classId!);
    this.SelectAscendClass(ascendClassId!);
    this.SelectSecondaryAscendClass(secondaryAscendClassId);
    this.hashOverrides = hashOverrides;
    // move above setting allocNodes so we can compare mastery with selection
    this.masterySelections = {};
    for (const [mastery, effect] of Object.entries(masteryEffects)) if (Number(effect) < 65536) this.masterySelections[mastery] = effect; // ignore ggg codes from profile import
    for (const [key, given] of Object.entries(hashOverrides)) {
      const id = Number(key);
      let override: Node | undefined = given;
      if (truthy(given.variantEffectId)) {
        if (this.SwitchVariantNode(id, given.variantEffectId)) override = this.hashOverrides[id];
        else {
          console.log(`[PassiveSpecClass:ImportFromNodeList] Invalid variant override for node ${id}`);
          delete this.hashOverrides[id];
          override = undefined;
        }
      }
      const node = this.nodes[id];
      if (node && override) this.ReplaceNode(node, override);
    }
    for (const id of hashList) {
      const node = this.nodes[id];
      if (node) {
        // check to make sure the mastery node has a corresponding selection, if not do not allocate
        if (node.type !== 'Mastery' || truthy(this.masterySelections[id])) {
          node.alloc = true;
          node.allocMode = weaponSets[id] ?? 0;
          this.allocNodes[id] = node;
        }
      } else this.allocSubgraphNodes.push(id);
    }
    for (const id of this.allocExtendedNodes) {
      const node = this.nodes[id];
      if (node) {
        node.alloc = true;
        node.allocMode = weaponSets[id] ?? 0;
        this.allocNodes[id] = node;
      }
    }

    this.RestoreVariantsFromAllocations();
    // Rebuild all the node paths and dependencies
    this.BuildAllDependsAndPaths();
  }

  /** Older builds and passive links may carry only the allocated node IDs. */
  RestoreVariantsFromAllocations() {
    const inferredEffects: Record<number, number | false> = {};
    for (const node of Object.values(this.allocNodes)) {
      const requirement = node.variantRequirement;
      if (requirement && truthy(requirement.effectId) && this.allocNodes[requirement.nodeId] && !this.hashOverrides[requirement.nodeId]) {
        const previousEffect = inferredEffects[requirement.nodeId];
        inferredEffects[requirement.nodeId] = previousEffect === undefined || previousEffect === requirement.effectId ? requirement.effectId : false;
      }
    }
    for (const [nodeId, effectId] of Object.entries(inferredEffects)) if (effectId !== false) this.SwitchVariantNode(Number(nodeId), effectId);
  }
  // not ported: AllocateDecodedNodes, AllocateMasteryEffects, DecodePoePlannerURL, DecodeURL, EncodeURL, they read and write passive tree links

  /** Change the current class, preserving currently allocated nodes if they connect to the new class's starting node */
  SelectClass(classId: number) {
    if (this.curClassId !== undefined) {
      // Deallocate the current class's starting node
      const oldStartNodeId = this.curClass.startNodeId;
      this.nodes[oldStartNodeId].alloc = false;
      delete this.allocNodes[oldStartNodeId];
    }

    this.ResetAscendClass();

    this.curClassId = classId;
    const class_ = this.tree.classes[classId];
    this.curClass = class_;
    this.curClassName = class_.name;

    // Allocate the new class's starting node
    const startNode = this.nodes[class_.startNodeId];
    startNode.alloc = true;
    this.allocNodes[startNode.id] = startNode;

    // Reset the ascendancy class
    // This will also rebuild the node paths and dependencies
    this.SelectAscendClass(0);
  }

  ResetAscendClass() {
    if (this.curAscendClassId !== undefined) {
      // Deallocate the current ascendancy class's start node
      const ascendClass = this.curClass.classes[this.curAscendClassId] ?? this.curClass.classes[0];
      const oldStartNodeId = ascendClass.startNodeId;
      if (truthy(oldStartNodeId)) {
        this.nodes[oldStartNodeId].alloc = false;
        delete this.allocNodes[oldStartNodeId];
      }
    }
  }

  SelectAscendClass(ascendClassId: number) {
    this.ResetAscendClass();

    this.curAscendClassId = ascendClassId;
    const ascendClass = this.curClass.classes[ascendClassId] ?? this.curClass.classes[0];
    this.curAscendClass = ascendClass;
    this.curAscendClassName = ascendClass.name;
    this.curAscendClassBaseName = ascendClass.id;

    if (truthy(ascendClass.startNodeId)) {
      // Allocate the new ascendancy class's start node
      const startNode = this.nodes[ascendClass.startNodeId];
      startNode.alloc = true;
      this.allocNodes[startNode.id] = startNode;
    }

    // Rebuild all the node paths and dependencies
    this.BuildAllDependsAndPaths();
  }

  SelectSecondaryAscendClass(ascendClassId: number | undefined) {
    // if Secondary Ascendancy does not exist on this tree version
    if (!this.tree.alternate_ascendancies) return;
    if (this.curSecondaryAscendClassId !== undefined) {
      // Deallocate the current ascendancy class's start node
      const oldStartNodeId = this.tree.alternate_ascendancies[this.curSecondaryAscendClassId]?.startNodeId;
      if (truthy(oldStartNodeId)) {
        this.nodes[oldStartNodeId].alloc = false;
        delete this.allocNodes[oldStartNodeId];
      }
    }

    this.curSecondaryAscendClassId = ascendClassId;
    const ascendClass = this.tree.alternate_ascendancies[ascendClassId!];
    if (ascendClassId === 0) {
      this.curSecondaryAscendClass = undefined;
      this.curSecondaryAscendClassName = 'None';
    } else if (ascendClass) {
      this.curSecondaryAscendClass = ascendClass;
      this.curSecondaryAscendClassName = ascendClass.name;
      if (truthy(ascendClass.startNodeId)) {
        // Allocate the new ascendancy class's start node
        const startNode = this.nodes[ascendClass.startNodeId];
        startNode.alloc = true;
        this.allocNodes[startNode.id] = startNode;
      }
    }

    // Rebuild all the node paths and dependencies
    this.BuildAllDependsAndPaths();
  }

  /** Determines if the given class's start node is connected to the current class's start node */
  IsClassConnected(classId: number): boolean {
    for (const other of this.nodes[this.tree.classes[classId].startNodeId].linked) {
      // For each of the nodes to which the given class's start node connects...
      if (other.alloc) {
        // If the node is allocated, try to find a path back to the current class's starting node
        other.visited = true;
        const visited: Node[] = [];
        const found = this.FindStartFromNode(other, visited, true);
        for (const n of visited) n.visited = false;
        other.visited = false;
        // Found a path, so the given class's start node is definitely connected to the current class's start node
        if (found) return true;
      }
    }
    return false;
  }

  /** Find and allocate the shortest path to connect to a target class's starting node */
  ConnectToClass(classId: number): boolean {
    const classData = this.tree.classes[classId];
    if (!classData) return false;
    const targetStartNode = this.nodes[classData.startNodeId];
    if (!targetStartNode) return false;

    const isMainTreeNode = (node: Node) => node && !node.isProxy && !node.ascendancyName && node.type !== 'ClassStart' && node.type !== 'AscendClassStart';
    const visited = new Set<Node>([targetStartNode]), prev = new Map<Node, Node>(), queue = [targetStartNode];
    let foundNode: Node | undefined;
    for (let head = 0; head < queue.length; head++) {
      const node = queue[head];
      if (node !== targetStartNode && node.alloc && node.connectedToStart && node.type !== 'ClassStart' && node.type !== 'AscendClassStart') { foundNode = node; break; }
      for (const linked of node.linked) if (isMainTreeNode(linked) && !visited.has(linked)) { visited.add(linked); prev.set(linked, node); queue.push(linked); }
    }
    if (!foundNode) return false;

    const pathBack: Node[] = [];
    let current: Node | undefined = foundNode;
    while (current) {
      pathBack.push(current);
      if (current === targetStartNode) break;
      current = prev.get(current);
    }
    if (pathBack[pathBack.length - 1] !== targetStartNode) return false;

    const altPath = [pathBack[0]];
    for (let idx = 1; idx < pathBack.length - 1; idx++) {
      altPath[idx] = pathBack[idx];
      if (!pathBack[idx].alloc) this.AllocNode(pathBack[idx], altPath);
    }
    return true;
  }

  /** Clear the allocated status of all non-class-start nodes */
  ResetNodes() {
    for (const node of Object.values(this.nodes)) {
      const id = node.id;
      if (node.type !== 'ClassStart' && node.type !== 'AscendClassStart') {
        node.alloc = false;
        delete this.allocNodes[id];
        if (node.isMultipleChoiceVariant) {
          delete this.hashOverrides[id];
          this.ReplaceNode(node, this.tree.nodes[id]);
        }
      }
    }
    this.masterySelections = {};
  }

  IsNodeVariantVisible(node: Node): boolean {
    const requirement = node.variantRequirement;
    const parent = this.allocNodes[requirement.nodeId];
    const override = parent && this.hashOverrides[parent.id];
    return requirement.effectId === override?.variantEffectId;
  }

  CanPathThroughAllocMode(allocMode: number, node: Node): boolean {
    // Normal allocation can only use normal nodes, weapon set allocation can also use its own set.
    const nodeMode = node.allocMode ?? 0;
    return nodeMode === 0 || (allocMode > 0 && nodeMode === allocMode);
  }

  /** The nodes from target back to the allocated tree. root is the allocated node it starts from, kept outside the list. */
  GetAllocationPath(target: Node, allocMode: number, allocatedOnly = false, skipRoot?: Node): (Node[] & { root?: Node }) | undefined {
    const hidden = (node: Node) => node.variantRequirement && (!truthy(node.variantRequirement.effectId) || !this.IsNodeVariantVisible(node));
    const locked = (node: Node) => node.unlockConstraint?.nodes.some((nodeId: number) => !this.nodes[nodeId]?.alloc);
    if (hidden(target)) return undefined;
    // Build a shortest path using only roots and allocated nodes that are valid for the requested alloc mode.
    const visited = new Set<Node>(), prev = new Map<Node, Node>(), queue: Node[] = [];
    // Start from every compatible allocated node so the first hit is the shortest valid route.
    for (const node of Object.values(this.allocNodes)) if (node !== skipRoot && this.CanPathThroughAllocMode(allocatedOnly ? 0 : allocMode, node)) { visited.add(node); queue.push(node); }
    for (let o = 0; o < queue.length; o++) {
      const node = queue[o];
      if (node === target) {
        const path: Node[] & { root?: Node } = [];
        let current: Node | undefined = target;
        // Rebuild the path backwards from the target to the allocated root.
        while (current && prev.has(current)) { path.push(current); current = prev.get(current); }
        path.root = current;
        return path;
      }
      if (locked(node)) continue;
      for (const other of node.linked) {
        const canPath = !locked(other) && !hidden(other);
        const otherMode = other.allocMode ?? 0, start = other.type === 'ClassStart' || other.type === 'AscendClassStart';
        const canVisit = (allocatedOnly && other.alloc && this.CanPathThroughAllocMode(allocMode, other) && (otherMode > 0 || !start))
          || (!allocatedOnly && (!other.alloc || this.CanPathThroughAllocMode(allocMode, other)) && !(allocMode > 0 && isUnallocGlobalNode(other)));
        // Keep the normal tree, weapon set 1, and weapon set 2 as separate pathing graphs.
        if (canPath && canVisit && !visited.has(other) && node.type !== 'Mastery' && !start && (node.ascendancyName === other.ascendancyName || (!prev.has(node) && !other.ascendancyName))) {
          visited.add(other);
          prev.set(other, node);
          queue.push(other);
        }
      }
    }
    return undefined;
  }

  GetEffectiveAllocationPath(node: Node, altPath?: Node[]): Node[] | undefined {
    let path: (Node[] & { root?: Node }) | undefined = altPath ?? node.path;
    if (altPath && this.allocMode > 0 && pathHasUnallocGlobalNode(altPath)) return undefined;
    if (altPath || node.intuitiveLeapLikesAffecting.length > 0) return path;
    const pathRoot = node.pathRoot, pathRootMode = pathRoot?.allocMode ?? 0;
    if (this.allocMode > 0) {
      // Weapon set paths cannot start from the other weapon set or pass through keystones/jewel sockets.
      if ((pathRootMode !== 0 && pathRootMode !== this.allocMode) || pathHasUnallocGlobalNode(path!)) path = this.GetAllocationPath(node, this.allocMode);
    } else if (pathRootMode !== 0 && pathRoot.alloc) {
      // Normal allocation through a weapon-set branch promotes that branch back to normal pathing.
      path = [...path!];
      const rootPath = this.GetAllocationPath(pathRoot, pathRootMode, true, pathRoot);
      path.root = rootPath?.root;
      for (const pathNode of rootPath ?? [pathRoot]) if (!path.includes(pathNode)) path.push(pathNode);
    }
    return path;
  }

  /** Allocate the given node, if possible, and all nodes along the path to the node.
   * An alternate path to the node may be provided, otherwise the default path will be used. The path must always contain the given node. */
  AllocNode(node: Node, altPath?: Node[]) {
    // not ported: treeTab.viewer.searchStrCached, it caches the tree search. Same below.
    if (!node.path) return; // Node cannot be connected to the tree as there is no possible path
    const path = this.GetEffectiveAllocationPath(node, altPath);
    if (!path) return;
    if (node.isOnlyWeaponSet && this.allocMode === 0) return; // Node can only be allocated to a weapon set, but we are not in weapon set allocation mode

    // Allocate all nodes along the path
    if (node.intuitiveLeapLikesAffecting.length > 0) {
      if (node.isMultipleChoiceVariant && !this.hashOverrides[node.id]) this.SwitchVariantNode(node.id, node.options[0].effectId);
      node.alloc = true;
      node.allocMode = node.ascendancyName || node.type === 'Keystone' || node.type === 'Socket' || node.containJewelSocket ? 0 : this.allocMode;
      this.allocNodes[node.id] = node;
    } else {
      for (const pathNode of path) {
        pathNode.alloc = true;
        pathNode.allocMode = (pathNode.ascendancyName && !pathNode.isOnlyWeaponSet) || pathNode.type === 'Keystone' || pathNode.type === 'Socket' || pathNode.containJewelSocket ? 0 : this.allocMode;
        // set path attribute nodes to latest chosen attribute or default to Strength if allocating before choosing an attribute
        if (pathNode.isAttribute) this.SwitchAttributeNode(pathNode.id, this.attributeIndex ?? 1);
        else if (pathNode.isMultipleChoiceVariant && !this.hashOverrides[pathNode.id]) this.SwitchVariantNode(pathNode.id, pathNode.options[0].effectId);
        this.allocNodes[pathNode.id] = pathNode;
      }
    }

    if (node.isMultipleChoiceOption) {
      // For multiple choice passives, make sure no other choices are allocated
      const parent = node.linked.find((p: Node) => p.isMultipleChoice && p.alloc && p !== node);
      if (!parent) throw new Error('Multiple choice option allocated without its parent');
      for (const optNode of parent.linked) if (optNode.isMultipleChoiceOption && optNode.alloc && optNode !== node) this.DeallocSingleNode(optNode);
    }

    if (node.isOnlyWeaponSet) {
      // Check if the parent already have a weapon set allocated to dealloc
      const parent = node.linked.find((p: Node) => p.alloc && p !== node);
      if (!parent) throw new Error('Weapon set passive allocated without its parent');
      // search for alloc nodes linked to this parent and dealloc them
      for (const linkedNode of parent.linked) if (linkedNode.alloc && linkedNode.isOnlyWeaponSet && linkedNode !== node && linkedNode.allocMode === node.allocMode) this.DeallocSingleNode(linkedNode);
    }

    // Rebuild all dependencies and paths for all allocated nodes
    this.BuildAllDependsAndPaths();
  }

  DeallocSingleNode(node: Node) {
    node.alloc = false;
    node.allocMode = 0;
    delete this.allocNodes[node.id];
    if (node.isMultipleChoiceVariant) {
      delete this.hashOverrides[node.id];
      this.ReplaceNode(node, this.tree.nodes[node.id]);
    }
    if (node.type === 'Mastery') {
      this.AddMasteryEffectOptionsToNode(node);
      delete this.masterySelections[node.id];
    }
  }

  /** Deallocate the given node, and all nodes which depend on it (i.e. which are only connected to the tree through this node) */
  DeallocNode(node: Node) {
    for (const depNode of node.depends) {
      // reset any switched attribute nodes
      if (depNode.isAttribute || depNode.isMultipleChoiceVariant) delete this.hashOverrides[depNode.id];
      this.DeallocSingleNode(depNode);
    }

    // Rebuild all paths and dependencies for all allocated nodes
    this.BuildAllDependsAndPaths();
  }

  /** Count the number of allocated nodes and allocated ascendancy nodes */
  CountAllocNodes() {
    let used = 0, ascUsed = 0, secondaryAscUsed = 0, sockets = 0, weaponSet1Used = 0, weaponSet2Used = 0, weaponSet3Used = 0;
    for (const node of Object.values(this.allocNodes)) {
      if (node.type !== 'ClassStart' && node.type !== 'AscendClassStart' && node.isFreeAllocate === undefined) {
        if (node.ascendancyName) {
          if (!node.isMultipleChoiceOption) {
            if (this.tree.secondaryAscendNameMap?.[node.ascendancyName]) secondaryAscUsed++;
            else ascUsed++;
          }
        } else used++;
        if (node.type === 'Socket') sockets++;
      }
      if (node.allocMode === 1) weaponSet1Used++;
      else if (node.allocMode === 2) weaponSet2Used++;
      else if (node.allocMode === 3) weaponSet3Used++;
    }
    return [used, ascUsed, secondaryAscUsed, sockets, weaponSet1Used, weaponSet2Used, weaponSet3Used] as const;
  }

  /** Attempt to find a class start node starting from the given node.
   * Unless noAscend == true it will also look for an ascendancy class start node */
  FindStartFromNode(node: Node, visited: Node[], noAscend = false, allocMode: number = node.allocMode ?? 0, alternateClassStartNodes?: Record<number, Node>): boolean {
    // Mark the current node as visited so we don't go around in circles
    node.visited = true;
    visited.push(node);
    // For each node which is connected to this one, check if...
    const nodeAscendancy = node.ascendancyName;
    for (const other of node.linked) {
      // Either:
      //  - the other node is a start node, or
      //  - there is a path to a start node through the other node which didn't pass through any nodes which have already been visited
      const startIndex = visited.length;
      const otherAlloc = other.alloc || alternateClassStartNodes?.[other.id];
      if (otherAlloc && this.CanPathThroughAllocMode(allocMode, other)) {
        const otherType = other.type;
        if (otherType === 'ClassStart' || otherType === 'AscendClassStart' || (!other.visited && node.type !== 'Mastery' && this.FindStartFromNode(other, visited, noAscend, allocMode, alternateClassStartNodes))) {
          if (nodeAscendancy && !other.ascendancyName) {
            // Pathing out of Ascendant, un-visit the outside nodes
            for (const n of visited.splice(startIndex)) n.visited = false;
          } else if (!noAscend || otherType !== 'AscendClassStart') return true;
        }
      }
    }
    return false;
  }

  GetJewel(itemId: number | undefined): any {
    if (!itemId) return undefined;
    const item = this.build.itemsTab.items[itemId];
    if (!item || !item.jewelData) return undefined;
    return item;
  }

  ResolveGrantedPassiveNodes(passive: any): Node[] {
    const out: Node[] = [];
    if (passive && typeof passive === 'object') {
      if (passive.type === 'SinisterJewelSockets') {
        const byAlias: Record<string, Node> = {};
        for (const node of Object.values(this.tree.sockets)) if (node.sinister && node.aliasPassiveSocket) byAlias[node.aliasPassiveSocket] = node;
        for (const alias of voicesSinisterSocketAliases.slice(0, Math.max(0, passive.count ?? 0))) {
          const node = byAlias[alias];
          if (node) out.push(this.nodes[node.id] ?? node);
        }
      }
      return out;
    }

    const passiveName = normalisePassiveName(passive);
    if (passiveName === undefined) return out;

    const notable = this.tree.notableMap[passiveName];
    if (notable) {
      out.push(this.nodes[notable.id] ?? notable);
      return out;
    }

    const node = this.tree.keystoneMap[passiveName] ?? Object.values(this.tree.sockets).find((socket) => normalisePassiveName(socket.dn) === passiveName);
    if (node) out.push(this.nodes[node.id] ?? node);
    return out;
  }

  SetGrantedPassiveNodes(grantedNodeMap: Record<number, Node> = {}): boolean {
    let changed = false;
    for (const node of Object.values(this.allocNodes)) {
      if (node.isGrantedPassive && node.isFreeAllocate && !grantedNodeMap[node.id]) {
        node.alloc = false;
        delete node.isGrantedPassive;
        delete node.isFreeAllocate;
        delete this.allocNodes[node.id];
        changed = true;
      }
    }

    for (const [key, node] of Object.entries(grantedNodeMap)) {
      const nodeId = Number(key), specNode = this.nodes[nodeId] ?? node;
      if (!this.allocNodes[nodeId]) {
        specNode.alloc = true;
        specNode.allocMode = 0;
        specNode.isGrantedPassive = true;
        specNode.isFreeAllocate = true;
        this.allocNodes[nodeId] = specNode;
        changed = true;
      }
    }

    if (changed) this.BuildAllDependsAndPaths();
    return changed;
  }

  CollectGrantedPassiveNodesFromItems(itemsTab: any, baseAllocNodes: Record<number, Node> | undefined, ignoreJewelLimits: boolean | undefined, override: any, nodesModsList: any, activeWeaponSet: number): Record<number, Node> {
    override = override ?? {};
    const granted: Record<number, Node> = {}, allocNodes: Record<number, Node> = {};
    for (const [nodeId, node] of Object.entries(baseAllocNodes ?? this.allocNodes)) if (!(node.isGrantedPassive && node.isFreeAllocate)) allocNodes[Number(nodeId)] = node;
    const jewelLimits: Record<string, number> = {};
    let changed = true, safety = 0;

    while (changed && safety < 8) {
      changed = false;
      safety++;
      for (const slot of Object.values(itemsTab.orderedSlots) as any[]) {
        const item = getItemForGrantedPassiveSlot(this, itemsTab, slot, allocNodes, override, activeWeaponSet, nodesModsList);
        if (!item || !item.modList) continue;
        if (truthy(slot.nodeId) && !itemsTab.IsItemValidForSlot(item, slot.slotName)) continue;
        if (truthy(slot.nodeId) && truthy(item.limit) && !ignoreJewelLimits) {
          const limitKey = item.base.subType === 'Timeless' ? 'Historic' : item.title;
          if (jewelLimits[limitKey] !== undefined && jewelLimits[limitKey] >= item.limit) continue;
          jewelLimits[limitKey] = (jewelLimits[limitKey] ?? 0) + 1;
        }
        for (const mod of (item.modList.list ?? item.modList) as Mod[]) if (mod.name === 'GrantedPassive') {
          for (const node of this.ResolveGrantedPassiveNodes(mod.value)) if (node.type === 'Socket' && !granted[node.id]) {
            const specNode = this.nodes[node.id] ?? node;
            granted[node.id] = specNode;
            allocNodes[node.id] = specNode;
            changed = true;
          }
        }
      }
    }

    return granted;
  }

  /** Determine this node's distance from the class' start. Only allocated nodes can be traversed */
  SetNodeDistanceToClassStart(root: Node) {
    root.distanceToClassStart = 0;
    if (!root.alloc || !root.connectedToStart) return;

    // Stop once the current class' starting node is reached
    const targetNodeId = this.curClass.startNodeId;
    const nodeDistanceToRoot: Record<number, number> = { [root.id]: 0 };
    // Nodes are processed in a queue: first all nodes that are 1 node away from the root, then all nodes that are 2 nodes away, etc
    const queue = [root];
    for (let o = 0; o < queue.length; o++) {
      const node = queue[o], curDist = nodeDistanceToRoot[node.id] + 1;
      for (const other of node.linked) {
        // If this connected node is the correct class start node, then record the distance to the node and return
        if (other.id === targetNodeId) { root.distanceToClassStart = curDist - 1; return; }
        // Otherwise, record the distance to this node if it hasn't already been visited
        if (other.alloc && node.type !== 'Mastery' && other.type !== 'ClassStart' && other.type !== 'AscendClassStart' && nodeDistanceToRoot[other.id] === undefined) {
          nodeDistanceToRoot[other.id] = curDist;
          queue.push(other);
        }
      }
    }
  }

  AddMasteryEffectOptionsToNode(node: Node) {
    node.sd = [];
    if (node.masteryEffects?.length > 0) {
      for (const { effect: id } of node.masteryEffects) {
        const startIndex = node.sd.length;
        node.sd.push(...this.tree.masteryEffects[id].sd);
        this.tree.ProcessStats(node, startIndex);
      }
    } else this.tree.ProcessStats(node);
    node.allMasteryOptions = true;
  }

  NodesInIntuitiveLeapLikeRadius(node: Node): Node[] {
    const result: Node[] = [];
    const add = (inRadius: Record<number, Node> | undefined) => {
      for (const affectedNodeId of Object.keys(inRadius ?? {})) { const affected = this.nodes[Number(affectedNodeId)]; if (affected.alloc) result.push(affected); }
    };
    if (this.jewels[node.id] > 0) {
      const item = this.GetJewel(this.jewels[node.id]);
      if (!item) return result;
      const radiusIndex = item.jewelRadiusIndex;
      if (item.jewelData.intuitiveLeapLike) add(this.nodes[node.id].nodesInRadius?.[radiusIndex]);
      if (item.jewelData.fromNothingKeystone) for (const keyName of Object.keys(item.jewelData.fromNothingKeystones)) add(this.tree.keystoneMap[keyName]?.nodesInRadius?.[radiusIndex]);
    }
    return result;
  }

  /** Multi-source 0-1 BFS to find what other root (i.e., allocated) nodes each node is closest to */
  BuildNodePathsToRootNodes(roots: Node[]) {
    // A double-ended queue. The front can move below 0 when free nodes are pushed there, so it is keyed by number and not an array.
    const q = new Map<number, Node>();
    for (const node of roots) {
      node.pathDist = 0;
      node.path = [];
      node.pathRoot = node;
      q.set(q.size, node);
    }
    let qStart = 0, qEnd = q.size;
    while (qStart < qEnd) {
      // pop front
      const node = q.get(qStart)!;
      q.delete(qStart++);
      if (node.unlockConstraint?.nodes.some((nodeId: number) => !this.nodes[nodeId]?.alloc)) continue;
      const nodeDist = node.pathDist, nodePath = node.path;
      for (const other of node.linked) {
        const weight = other.alloc ? 0 : 1;
        const distViaNode = nodeDist + weight, otherDist = other.pathDist ?? Infinity;
        const preferNormalRoot = distViaNode === otherDist && (node.pathRoot.allocMode ?? 0) === 0 && other.pathRoot && (other.pathRoot.allocMode ?? 0) !== 0;

        // validate if the other node have unlockConstraints met
        const canPath = !other.unlockConstraint?.nodes.some((nodeId: number) => !this.nodes[nodeId]?.alloc);

        if ((distViaNode < otherDist || preferNormalRoot)
          && node.type !== 'Mastery' && other.type !== 'ClassStart' && other.type !== 'AscendClassStart' && (!other.alloc || this.CanPathThroughAllocMode(node.allocMode ?? 0, other)) && (node.ascendancyName === other.ascendancyName || (nodeDist === 0 && !other.ascendancyName)) && canPath
          && (!other.variantRequirement || (truthy(other.variantRequirement.effectId) && this.IsNodeVariantVisible(other)))) {
          // if this node is free, push it to the front so that it can shorten paths, otherwise push to back
          if (weight === 0) q.set(--qStart, other);
          else q.set(qEnd++, other);

          // save path and distance for the node
          other.pathDist = distViaNode;
          other.path = [other, ...nodePath];
          other.pathRoot = node.pathRoot;
        }
      }
    }
  }

  /** Returns the radius index a jewel uses in this spec, accounting for Time-Lost radius upgrades from allocated passives (e.g. Baryanic Leylines) */
  GetJewelRadiusIndex(item: any): number | undefined {
    const radiusIndex = item.jewelRadiusIndex;
    if (truthy(radiusIndex) && item.base && item.base.subType === 'Radius' && item.rarity !== 'UNIQUE' && item.rarity !== 'RELIC') return data.resolveTimeLostRadiusIndex(radiusIndex, this.timeLostJewelRadiusIncrease);
    return radiusIndex;
  }

  /** Rebuilds dependencies and paths for all nodes */
  BuildAllDependsAndPaths() {
    // The loops below take allocated passives away while they run. Lua skips those it has not reached yet, so each is looked up again before it is used.
    const stillAllocated = (id: number): Node | undefined => this.allocNodes[id];
    const jewels = (): [number, number][] => Object.entries(this.jewels).map(([nodeId, itemId]) => [Number(nodeId), itemId]);
    for (const node of Object.values(this.allocNodes)) {
      if (stillAllocated(node.id) && node.variantRequirement && (!truthy(node.variantRequirement.effectId) || !this.IsNodeVariantVisible(node))) this.DeallocSingleNode(node);
    }
    // This table will keep track of which nodes have been visited during each path-finding attempt
    const visited: Node[] = [];
    const attributes = ['Dexterity', 'Intelligence', 'Strength', 'Attribute'];

    // First check for mods that affect intuitive leap-like properties of other nodes
    const intuitiveLeapLikeNodes: any[] = this.intuitiveLeapLikeNodes;
    const alternateClassStartNodes: Record<number, Node> = {};
    const addAlternateStart = (className: string | undefined) => {
      const startNodeId = className === undefined ? undefined : this.tree.classStartNodeNameMap[className];
      const startNode = startNodeId === undefined ? undefined : this.nodes[startNodeId];
      if (startNode) alternateClassStartNodes[startNode.id] = startNode;
    };
    for (const [socketNodeId, itemId] of jewels()) if (this.allocNodes[socketNodeId]) addAlternateStart(this.GetJewel(itemId)?.jewelData.alternateClassStart);
    for (const node of Object.values(this.allocNodes)) for (const className of node.modList.List(undefined, 'AlternateClassStart')) addAlternateStart(className);
    intuitiveLeapLikeNodes.length = 0;
    this.timeLostJewelRadiusIncrease = 0;
    for (const node of Object.values(this.allocNodes)) {
      if (node.ascendancyName) { // avoid processing potentially replaceable nodes
        this.tree.ProcessStats(node);
        if (node.modList.HasMod('LIST', undefined, 'AllocateFromNodeRadius')) intuitiveLeapLikeNodes.push(...node.modList.List(undefined, 'AllocateFromNodeRadius'));
        this.timeLostJewelRadiusIncrease += node.modList.Sum('INC', undefined, 'NonUniqueTimeLostJewelRadius');
      }
    }

    // Check all nodes for other nodes which depend on them (i.e. are only connected to the tree through that node)
    this.switchableNodes = {};
    for (const node of Object.values(this.nodes)) {
      const id = node.id;
      node.depends = [];
      node.intuitiveLeapLikesAffecting = [];
      delete node.conqueredBy;

      // ignore cluster jewel nodes that don't have an id in the tree
      const treeNode = this.tree.nodes[id];
      if (treeNode) {
        let nodeToReplace = treeNode;
        if (treeNode.isSwitchable) {
          nodeToReplace = treeNode.options[this.curClassName] ?? treeNode.options[this.curAscendClassName] ?? treeNode;
          this.switchableNodes[nodeToReplace.id] = node;
        }
        this.ReplaceNode(node, nodeToReplace);
      }

      if (node.type !== 'ClassStart' && node.type !== 'Socket' && !node.ascendancyName) {
        for (const [nodeId, itemId] of jewels()) {
          const item = this.build.itemsTab.items[itemId];
          if (item && truthy(item.jewelRadiusIndex) && this.allocNodes[nodeId] && item.jewelData && !item.jewelData.limitDisabled) {
            const radiusIndex = item.jewelRadiusIndex;
            if (this.nodes[nodeId].nodesInRadius?.[radiusIndex][id] && itemId !== 0) {
              // This node depends on Intuitive Leap-like behaviour
              // This flag:
              // 1. Prevents generation of paths from this node unless it's also connected to the start
              // 2. Prevents allocation of path nodes when this node is being allocated
              if (item.jewelData.intuitiveLeapLike) node.intuitiveLeapLikesAffecting.push(this.nodes[nodeId]);
              if (item.jewelData.conqueredBy) node.conqueredBy = item.jewelData.conqueredBy;
            }
            if (item.jewelData.fromNothingKeystone) {
              for (const [keyName, keyNode] of Object.entries(this.tree.keystoneMap)) {
                if (item.jewelData.fromNothingKeystones[keyName] && keyNode.nodesInRadius?.[radiusIndex][id]) node.intuitiveLeapLikesAffecting.push(this.nodes[nodeId]);
              }
            }
          }
        }
        for (const intuitiveLeapMap of intuitiveLeapLikeNodes) {
          if (intuitiveLeapMap.to.includes(node.type) && intuitiveLeapMap.from === 'Keystone') {
            for (const keyNode of Object.values(this.tree.keystoneMap)) {
              if (this.allocNodes[keyNode.id] && keyNode.nodesInRadius?.[intuitiveLeapMap.radiusIndex][id]) node.intuitiveLeapLikesAffecting.push(this.nodes[keyNode.id]);
            }
          }
          // We don't keep a `nodesInRadius` map for notables, so "Notable" is disabled for now
        }
      }
      if (node.alloc) node.depends[0] = node; // All nodes depend on themselves
    }

    for (const node of Object.values(this.nodes)) {
      // if the node have unlockConstraints, add this node as dependent to the constraint nodes
      // we are running here after wiping all depends above
      if (node.unlockConstraint) for (const nodeId of node.unlockConstraint.nodes) if (this.nodes[nodeId]) this.nodes[nodeId].depends.push(node);

      // set attribute nodes
      const overrideNode = this.hashOverrides[node.id];
      if (overrideNode) {
        // before building path we need to check for hashOverrides still valid
        if (!node.isAttribute || this.IsUnlockedAttributeForNodeId(node.id, overrideNode.dn)) {
          // valid override
          this.ReplaceNode(node, overrideNode);
        } else {
          // invalid override, remove it
          delete this.hashOverrides[node.id];
          this.ReplaceNode(node, this.tree.nodes[node.id]);
        }
      }

      // If node is conquered, replace it or add mods
      if (node.conqueredBy && node.type !== 'Socket') {
        const conqueredBy = node.conqueredBy;
        const legionNodes = this.tree.legion.nodes;
        // not ported: jewel type, seed and replaceHelperFunc, they only serve the notable and small passive seed lookups that Path of Building has commented out
        if (node.type === 'Keystone') {
          const matchStr = `${conqueredBy.conqueror.type}_keystone_${conqueredBy.conqueror.id}`;
          const legionNode = legionNodes.find((n) => n.id === matchStr);
          if (legionNode) this.ReplaceNode(node, legionNode);
        } else if (node.type === 'Normal' && conqueredBy.conqueror.type === 'abyss') {
          if (attributes.includes(node.dn)) this.NodeAdditionOrReplacementFromString(node, ' \n+3 to Tribute');
          else {
            const legionNode = legionNodes[200]; // abyss_small_tribute
            if (legionNode) this.ReplaceNode(node, legionNode);
          }
        }
        this.ReconnectNodeToClassStart(node);
      }
    }

    // Add selected mastery effect mods to mastery nodes
    this.allocatedMasteryCount = 0;
    this.allocatedNotableCount = 0;
    this.allocatedSmithBodyArmourNodeCount = 0;
    this.allocatedMasteryTypes = {};
    this.allocatedMasteryTypeCount = 0;
    for (const node of Object.values(this.nodes)) {
      const id = node.id;
      if (this.ignoredNodes[id] && this.allocNodes[id]) {
        node.alloc = false;
        delete this.allocNodes[id];
        // remove once processed to avoid allocation issue after convert
        delete this.ignoredNodes[id];
      } else if (node.type === 'Mastery' && truthy(this.masterySelections[id])) {
        const effect = this.tree.masteryEffects[this.masterySelections[id]];
        if (effect && this.allocNodes[id]) {
          node.sd = effect.sd;
          node.allMasteryOptions = false;
          node.reminderText = ['Tip: Right click to select a different effect'];
          this.tree.ProcessStats(node);
          this.allocatedMasteryCount++;
          const prevCount = this.allocatedMasteryTypes[node.name] ?? 0;
          this.allocatedMasteryTypes[node.name] = prevCount + 1;
          if (prevCount === 0) this.allocatedMasteryTypeCount++;
        } else {
          // if the tree doesn't recognize the mastery selection or if we have a selection on a mastery that isn't allocated
          node.alloc = false;
          delete this.allocNodes[id];
          delete this.masterySelections[id];
        }
      } else if (node.type === 'Mastery') this.AddMasteryEffectOptionsToNode(node);
      else if (node.type === 'Notable' && node.alloc) {
        this.allocatedNotableCount++;
        if (node.applyToArmour) this.allocatedSmithBodyArmourNodeCount++;
      }
    }

    const potentialDeps: Record<number, Node[]> = {}, intuitiveLeaps: Record<string, Node[]> = {};
    for (const node of Object.values(this.allocNodes)) {
      if (!stillAllocated(node.id)) continue;
      node.visited = true;
      node.connectedToStart = false;
      let anyStartFound = node.type === 'ClassStart' || node.type === 'AscendClassStart' || !!node.isFreeAllocate;
      if (node.isFreeAllocate) node.connectedToStart = true;
      for (const other of node.linked) {
        const otherAlloc = other.alloc || alternateClassStartNodes[other.id];
        if (!(otherAlloc && this.CanPathThroughAllocMode(node.allocMode ?? 0, other) && !node.depends.includes(other))) continue;
        // The other node is allocated and isn't already dependent on this node, so try and find a path to a start node through it
        if (other.type === 'ClassStart' || other.type === 'AscendClassStart') {
          // Well that was easy!
          anyStartFound = true;
          node.connectedToStart = true;
        } else if (this.FindStartFromNode(other, visited, false, node.allocMode ?? 0, alternateClassStartNodes)) {
          // We found a path through the other node, therefore the other node cannot be dependent on this node
          anyStartFound = true;
          node.connectedToStart = true;
          for (const n of visited) n.visited = false;
          visited.length = 0;
        } else {
          // No path was found, so all the nodes visited while trying to find the path must be dependent on this node
          // except for mastery nodes that have linked allocated nodes that weren't visited
          const depIds: Record<number, boolean> = {};
          for (const n of visited) if (n.intuitiveLeapLikesAffecting.length === 0) depIds[n.id] = true;
          for (const n of visited) {
            if (n.type === 'Mastery') {
              const reachable = n.linked.filter((linkedNode: Node) => linkedNode.alloc && this.CanPathThroughAllocMode(n.allocMode ?? 0, linkedNode));
              const otherPath = reachable.length > 1 && reachable.some((linkedNode: Node) => !depIds[linkedNode.id]);
              if (!otherPath) node.depends.push(n);
            } else {
              // If n is dependent on intuitive leap then it may be dependent on this node
              if (n.intuitiveLeapLikesAffecting.length > 0) (potentialDeps[n.id] ??= []).push(node);
              else node.depends.push(n);

              // If n is a jewel socket containing an intuitive leap-like jewel, nodes in its radius (or the radius of the keystone)
              // may be dependent on this node if they're found to be unconnected to the start
              for (const intuitiveLeapMap of intuitiveLeapLikeNodes) {
                if (intuitiveLeapMap.to.includes(node.type) && intuitiveLeapMap.from === n.type) {
                  // Lua reads the tree's own node here, which never carries alloc, so nothing is ever added. Kept as it is.
                  for (const affectedNode of Object.values(n.nodesInRadius[intuitiveLeapMap.radiusIndex]) as Node[]) if (affectedNode.alloc) (intuitiveLeaps[node.id] ??= []).push(affectedNode);
                }
              }
              (intuitiveLeaps[node.id] ??= []).push(...this.NodesInIntuitiveLeapLikeRadius(n));
            }
            n.visited = false;
          }
          visited.length = 0;
        }
      }
      node.visited = false;
      if (!anyStartFound) {
        // No start nodes were found through ANY nodes
        // Therefore this node and all nodes depending on it are orphans and should be pruned
        for (const depNode of node.depends) {
          let prune = true;
          for (const [nodeId, itemId] of jewels()) if (this.allocNodes[nodeId] && itemId !== 0) {
            const item = this.build.itemsTab.items[itemId], jewelData = item?.jewelData;
            if (jewelData && ((jewelData.intuitiveLeapLike && truthy(item.jewelRadiusIndex) && this.nodes[nodeId].nodesInRadius?.[item.jewelRadiusIndex][depNode.id])
              || (jewelData.fromNothingKeystones && this.NodeInKeystoneRadius(jewelData.fromNothingKeystones, depNode.id, item.jewelRadiusIndex)))) {
              // Hold off on the pruning; this node could be supported by Intuitive Leap-like jewel
              prune = false;
              (intuitiveLeaps[nodeId] ??= []).push(depNode);
              break;
            }
          }
          for (const intuitiveLeapMap of intuitiveLeapLikeNodes) if (intuitiveLeapMap.to.includes(depNode.type) && intuitiveLeapMap.from === 'Keystone') {
            for (const keyNode of Object.values(this.tree.keystoneMap)) if (keyNode.nodesInRadius?.[intuitiveLeapMap.radiusIndex][depNode.id]) {
              // Hold off on the pruning; this node could be supported by Intuitive Leap-like jewel
              prune = false;
              (intuitiveLeaps[keyNode.id] ??= []).push(depNode);
            }
          }
          if (prune) this.DeallocSingleNode(depNode);
        }
      }
    }

    // All other dependencies resolved, add dependencies to nodes affected by intuitive leap-like jewels
    // Nodes that are unconnected to the start depend on all nodes that connect the jewel socket to the start
    // Nodes that are connected to the start depend on all nodes that connect them *and* the jewel socket to the start
    // In both cases, the nodes can be affected by multiple jewels at the same time
    for (const [id, deps] of Object.entries(potentialDeps)) {
      const potentialNode = this.nodes[Number(id)], seen = new Set<number>();
      for (const node of deps) {
        const allDep = potentialNode.intuitiveLeapLikesAffecting.every((provider: Node) => node.depends.includes(provider));
        if (allDep && !seen.has(node.id)) { node.depends.push(potentialNode); seen.add(node.id); }
      }
    }
    for (const [id, deps] of Object.entries(intuitiveLeaps)) {
      const node = this.nodes[Number(id)], seen = new Set<number>();
      if (!node) continue; // a timeless jewel's keystone, which is not on the tree
      for (const dep of deps) if (!dep.connectedToStart) {
        const allDep = dep.intuitiveLeapLikesAffecting.every((provider: Node) => node.depends.includes(provider));
        if (allDep && !seen.has(dep.id)) { node.depends.push(dep); seen.add(dep.id); }
      }
    }

    // Reset and rebuild all node paths
    for (const node of Object.values(this.nodes)) {
      node.pathDist = node.alloc && node.intuitiveLeapLikesAffecting.length === 0 ? 0 : 1000;
      delete node.path;
      delete node.pathRoot;
      // Detached quest reward nodes can be allocated on their own
      if (node.isFreeAllocate && node.linked.length === 0 && !node.alloc) {
        node.path = [node];
        node.pathRoot = node;
        node.pathDist = 1;
      }
      if (node.isJewelSocket || node.expansionJewel) node.distanceToClassStart = 0;
    }
    const rootList = Object.values(this.allocNodes).filter((node) => node.intuitiveLeapLikesAffecting.length === 0 || node.connectedToStart);
    this.BuildNodePathsToRootNodes(rootList);
    for (const node of rootList) if (node.isJewelSocket || node.expansionJewel) this.SetNodeDistanceToClassStart(node);
    this.BuildNodePathsToRootNodes(Object.values(alternateClassStartNodes));
  }

  /** Gives a node another node's name, stats and modifiers. Returns 1 when it already has them. */
  ReplaceNode(old: Node, newNode: Node) {
    // not ported: overlay, icon and activeEffectImage, they draw the passive
    // Edited nodes can share a name
    if (old.sd === newNode.sd) return 1;
    old.dn = newNode.dn;
    old.sd = newNode.sd;
    old.mods = newNode.mods;
    old.modKey = newNode.modKey;
    old.modList = new ModList();
    old.modList.AddList(newNode.modList.list);
    put(old, 'keystoneMod', newNode.keystoneMod);
    old.reminderText = newNode.reminderText ?? [];
    return undefined;
  }

  /** Reconnects altered timeless jewel to class start, for Pure Talent */
  ReconnectNodeToClassStart(node: Node) {
    for (const linkedNodeId of node.linkedId) for (const class_ of Object.values(this.tree.classes)) {
      if (linkedNodeId === class_.startNodeId && node.type === 'Normal') node.modList.NewMod(`Condition:ConnectedTo${class_.name}Start`, 'FLAG', true, `Tree:${linkedNodeId}`);
    }
  }

  BuildClusterJewelGraphs() {
    // not ported: removing and building cluster jewel subgraphs (BuildSubgraph), no passive on Path of Exile 2's tree has an expansionJewel
    this.subGraphs = {};
    this.ignoreAllocatingSubgraph = false; // reset after subGraph logic

    // (Re-)allocate subgraph nodes
    for (const nodeId of this.allocSubgraphNodes) {
      const node = this.nodes[nodeId];
      if (node) {
        node.alloc = true;
        if (!this.allocNodes[nodeId]) {
          this.allocNodes[nodeId] = node;
          this.allocExtendedNodes.push(nodeId);
        }
      }
    }
    this.allocSubgraphNodes = [];

    // Rebuild paths to account for new/removed nodes
    this.BuildAllDependsAndPaths();
  }
  // not ported: CreateUndoState, RestoreUndoState, SetWindowTitleWithBuildClass, they belong to the desktop window

  /** Adds a line to or replaces a node given a line to add/replace with */
  NodeAdditionOrReplacementFromString(node: Node, sd: string, replacement = false) {
    const addition: Node = { sd: [sd], mods: [], modList: new ModList(), modKey: '' };
    parseStats(addition, 0, () => ({ list: [] }));

    // Build unified list of modifiers from all recognised modifier lines
    for (const mod of addition.mods) if (mod.list && mod.extra === undefined) for (const m of mod.list) addition.modList.AddMod(setSource(m, `Tree:${node.id}`));
    if (replacement) {
      node.sd = addition.sd;
      node.mods = addition.mods;
      node.modKey = addition.modKey;
    } else {
      node.sd = [...node.sd, ...addition.sd];
      node.mods = [...node.mods, ...addition.mods];
      node.modKey += addition.modKey;
    }
    const modList = new ModList();
    modList.AddList(addition.modList.list);
    if (!replacement) modList.AddList(node.modList.list);
    node.modList = modList;
  }

  NodeInKeystoneRadius(keystoneNames: Record<string, any>, nodeId: number, radiusIndex: number): boolean {
    return Object.values(this.nodes).some((node) => node.name && node.type === 'Keystone' && keystoneNames[node.name.toLowerCase()] && node.nodesInRadius?.[radiusIndex]?.[nodeId]);
  }

  /** Whether one of a choice's unlocking passives is allocated. A choice without any is always open. */
  private unlocked(option: Node): boolean { return !option.unlockedBy || option.unlockedBy.some((id: number) => this.allocNodes[id]); }

  /** Sets what an attribute passive gives. attributeIndex counts from 1: Strength, Dexterity, Intelligence, then the unlocked extras. */
  SwitchAttributeNode(nodeId: number, attributeIndex: number) {
    if (!this.tree.nodes[nodeId]) return; // Make sure node exists on current tree
    const newNode = copyNode(this.tree.nodes[nodeId]);
    if (!newNode.isAttribute) return; // safety check

    // check if attributeIndex is valid
    if (attributeIndex < 1 || attributeIndex > newNode.options.length) return;
    const option = newNode.options[attributeIndex - 1];
    if (!this.unlocked(option)) return;

    this.ReplaceNode(newNode, option);
    this.tree.ProcessStats(newNode);
    this.hashOverrides[nodeId] = newNode;
  }

  /** The place of an attribute among a passive's choices, counted from 1. 0 when it has none. */
  GetAttributeIndexForNodeId(nodeId: number, attributeName: string): number {
    const node = this.tree.nodes[nodeId];
    if (!node?.isAttribute) return 0;
    return node.options.findIndex((option: Node) => option.dn === attributeName) + 1;
  }

  GetUnlockedAttributeListForNodeId(nodeId: number): string[] {
    const node = this.tree.nodes[nodeId];
    if (!node?.isAttribute) return [];
    return node.options.filter((option: Node) => this.unlocked(option)).map((option: Node) => option.dn);
  }

  IsUnlockedAttributeForNodeId(nodeId: number, attributeName: string): boolean {
    const node = this.tree.nodes[nodeId];
    if (!node?.isAttribute) return false;
    const option = node.options.find((o: Node) => o.dn === attributeName);
    return !!option && this.unlocked(option);
  }

  GetNextAttributeIndexForNodeId(nodeId: number, currentAttributeName: string): number {
    const current = this.GetAttributeIndexForNodeId(nodeId, currentAttributeName);
    if (current === 0) return 1;
    const next = this.tree.nodes[nodeId].options.findIndex((option: Node, i: number) => i >= current && this.unlocked(option));
    return next < 0 ? 1 : next + 1;
  }

  SwitchVariantNode(nodeId: number, effectId: number): boolean {
    const treeNode = this.tree.nodes[nodeId];
    if (!treeNode || !treeNode.isMultipleChoiceVariant) return false;
    const index = treeNode.options.findIndex((option: Node) => option.effectId === effectId);
    if (index < 0) return false;
    const newNode = copyNode(treeNode);
    this.ReplaceNode(newNode, treeNode.options[index]);
    newNode.variantEffectId = effectId;
    newNode.variantIndex = index + 1;
    this.hashOverrides[nodeId] = newNode;
    if (this.nodes[nodeId]) this.ReplaceNode(this.nodes[nodeId], newNode);
    return true;
  }
}
