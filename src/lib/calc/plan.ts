// Works out a planned build once for each weapon set, with the calculation in this folder. Runs in planWorker.ts.
import { decodeCode } from '../pob.ts';
import { OUTPUT, type PlanAsk, type PlanItem, type PlanResult, type SetStats } from '../planStats.ts';
import { planXml, type GemRef, type TreeFacts } from '../planXml.ts';
import type { TreeData } from '../tree.ts';
import type { WeaponSet } from '../weaponSets.ts';
import { PassiveSpec, type PassiveTree } from './build/spec.ts';
import { Build } from './build/tabs.ts';
import { buildOutput } from './calcs.ts';
import { wipeGlobalCache } from './common.ts';
import { data } from './data.ts';
import { Item } from './item.ts';

type Any = Record<string, any>;
const on = (v: unknown) => v !== undefined && v !== null && v !== false;

let gems: Map<string, GemRef> | undefined;
/** The gem of this name. A few names belong to two gems, the real one and a copy that a unique item triggers; the real one is wanted. */
function gem(name: string): GemRef | undefined {
  if (!gems) {
    gems = new Map();
    const rank = (id: string) => (/Unique|Triggered/.test(id) ? 1000 : 0) + id.length, order = Object.entries<any>(data.gems).sort(([a], [b]) => rank(a) - rank(b) || (a < b ? -1 : 1));
    for (const [, g] of order) if (!gems.has(g.name)) gems.set(g.name, { gameId: g.gameId, variantId: g.variantId, support: !!g.grantedEffect?.support, level: (character) => {
      const levels: Any = g.grantedEffect.levels;
      for (let l = g.naturalMaxLevel ?? 1; l > 1; l--) if (levels[l] && (levels[l].levelRequirement ?? 0) <= character) return l;
      return 1;
    } });
  }
  return gems.get(name);
}

/**
 * A build from XML. Path of Building works the routes of the whole passive tree out again after every step of loading; only the last time
 * counts, so here it is done once, at the end. tests/plan.test.ts checks that this gives the same results.
 */
export function loadOnce(tree: PassiveTree, xml: string): Build {
  const proto = PassiveSpec.prototype as Any, real = proto.BuildAllDependsAndPaths, waiting = new Set<Any>();
  proto.BuildAllDependsAndPaths = function (this: Any) { waiting.add(this); };
  let build: Build;
  try { build = new Build(tree, xml); } finally { proto.BuildAllDependsAndPaths = real; }
  if (waiting.has(build.spec)) (build.spec as Any).BuildAllDependsAndPaths();
  return build;
}

const factsOf = (t: TreeData): TreeFacts => { const linked = new Set(t.edges.flatMap(([a, b]) => [a, b])); return { reward: (id) => !!t.nodes[id]?.f && !linked.has(id), choice: (id) => t.nodes[id]?.o !== undefined }; };

let last: { xml: string; build: Any } | undefined;
export async function planStats(ask: PlanAsk, tree: PassiveTree, site: TreeData): Promise<PlanResult> {
  const cls = site.classes.find((c) => c.name === ask.cls)!, { xml, place, missing, wanted } = planXml({ ...ask, cls: String(cls.index) }, ask.code ? await decodeCode(ask.code) : null, gem, factsOf(site));
  // Another skill, mode or weapon set does not change the build itself.
  if (last?.xml !== xml) last = { xml, build: loadOnce(tree, xml) };
  const b = last.build, tab = b.calcsTab, list: any[] = b.skillsTab.socketGroupList;
  const chosen = ask.skills[ask.main], at = chosen && place.get(chosen), result: PlanResult = { sets: {}, levels: {}, notes: [] };
  const run = (mode: 'MAIN' | 'CALCS') => { b.outputRevision++; wipeGlobalCache(); return buildOutput(b, mode) as Any; };
  const main = () => {
    for (const node of Object.values<any>(b.spec.nodes)) node.finalModList = node.modList;
    tab.mainEnv = run('MAIN'); tab.mainOutput = tab.mainEnv.player.output;
  };
  tab.input.misc_buffMode = ask.mode === 'fight' ? 'EFFECTIVE' : 'BUFFED';
  for (const set of ask.sets) {
    b.itemsTab.activeItemSet.weaponSet = set;
    // Without a skill of its own, a set shows the plain attack of its weapon.
    const place = () => at?.group ?? list.findIndex((g) => g.source === 'Default Attack' && g[`set${set}`] !== false) + 1;
    b.mainSocketGroup = place() || 1;
    main();
    if (b.skillsTab.ReconcileSocketGroupWeaponSets(tab.mainEnv, at ? list[at.group - 1] : undefined) || (!at && place() && place() !== b.mainSocketGroup)) { b.mainSocketGroup = place() || 1; main(); }
    const group = list[b.mainSocketGroup - 1], skills: any[] = group?.displaySkillList ?? [];
    // A gem that holds other skills has a group of several, and the one asked for is shown.
    const nth = at ? skills.findIndex((s) => s.activeEffect?.srcInstance?.nameSpec === at.name) : 0;
    if (group) group.mainActiveSkillCalcs = group.mainActiveSkill = Math.max(0, nth) + 1;
    tab.input.skill_number = b.mainSocketGroup;
    const env = run('CALCS');
    result.sets[set] = statsOf(env, set, !!at);
    for (const g of list) for (const inst of g.gemList) if (inst.nameSpec && inst.gemData && !inst.gemData.grantedEffect?.support) result.levels[inst.nameSpec] = inst.level;
  }
  const first = result.sets[ask.sets[0]]!.n;
  if (missing.length) result.notes.push(`Not counted, because the calculation does not know ${missing.length === 1 ? 'this gem' : 'these gems'}: ${missing.join(', ')}.`);
  const off = Object.keys(wanted).filter((slot) => /^(Weapon|Helmet|Body|Gloves|Boots|Amulet|Ring|Belt)/.test(slot) && !/Jewel Socket/.test(slot) && !(b.itemsTab.slots[slot]?.selItemId > 0));
  for (const slot of off) result.notes.push(`${b.itemsTab.items[Number(wanted[slot])]?.title ?? b.itemsTab.items[Number(wanted[slot])]?.baseName ?? 'An item'} is not counted, because it cannot be worn there with the rest of the gear.`);
  for (const [k, name] of [['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence']]) if ((first[`Req${k}`] ?? 0) > (first[k] ?? 0)) result.notes.push(`Gear and gems need ${Math.ceil(first[`Req${k}`])} ${name}. This build has ${Math.floor(first[k] ?? 0)}.`);
  if (ask.sets.some((s) => (result.sets[s]!.n.SpiritUnreserved ?? 0) < 0)) result.notes.push('The skills that stay on reserve more Spirit than this build has.');
  return result;
}

function statsOf(env: Any, set: WeaponSet, asked: boolean): SetStats {
  const skill = env.player.mainSkill, by: Any = env.minion?.mainSkill ? env.minion : env.player, out: Any = by.output, me: Any = env.player.output, n: Record<string, number> = {};
  const put = (from: Any, key: string) => {
    // An attack keeps some of its numbers with each hand.
    const v = from[key] ?? from.MainHand?.[key] ?? from.OffHand?.[key];
    if (typeof v === 'number' && Number.isFinite(v)) n[key] = v;
  };
  for (const key of OUTPUT.skill) put(out, key);
  for (const key of OUTPUT.player) put(me, key);
  const effect = by.mainSkill?.activeEffect, flags = (effect?.statSetCalcs ?? effect?.statSet)?.skillFlags ?? {};
  return { n, skill: skill?.activeEffect.grantedEffect.name ?? '', kind: on(flags.attack) ? 'attack' : on(flags.spell) ? 'spell' : 'other', ...(env.minion?.mainSkill && { minion: true as const }), ...(out.MainHand?.AverageHit > 0 && out.OffHand?.AverageHit > 0 && { hands: true as const }), ...(asked && (env.weaponSet !== set || on(flags.disable)) && { off: true as const }) };
}

/** Reads an item copied from the game or from Path of Building. */
export function planItem(text: string): PlanItem {
  let item: Any;
  try { item = new Item(text); } catch { item = {}; }
  if (!item.base) throw new Error('This item could not be read. In the game, point at it, press Ctrl+C, and paste the whole text.');
  item.BuildModList?.();
  return { raw: item.BuildRaw(), name: item.title ?? item.name ?? item.baseName, type: item.type };
}
