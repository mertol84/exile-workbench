// Writes a planned build as Path of Building XML, so the calculation reads it exactly as it reads a real character.
import { parseXml, type Xml } from './pob.ts';
import type { PlanAsk, PlanSkill } from './planStats.ts';
import type { WeaponSet } from './weaponSets.ts';

export interface GemRef { gameId: string; variantId: string; support: boolean; /** The highest level a character of this level can use. */ level(character: number): number }
const el = (tag: string, at: Record<string, string | number | undefined> = {}, kids: Xml[] = [], text = ''): Xml => ({ tag, at: Object.fromEntries(Object.entries(at).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]]))), kids, text });
const esc = (s: string) => s.replace(/[&<>"\n\r\t]/g, (c) => `&#${c.charCodeAt(0)};`);
const escText = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
export const writeXml = (x: Xml): string => `<${x.tag}${Object.entries(x.at).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>${escText(x.text)}${x.kids.map(writeXml).join('')}</${x.tag}>`;
const all = (x: Xml | undefined, tag: string) => x?.kids.filter((k) => k.tag === tag) ?? [];
const picked = (list: Xml[], id: string | undefined) => list.find((s) => s.at.id === id) ?? list[0];
const ids = (s = '') => (s.match(/\d+/g) ?? []).map(Number);

/** What the plan needs to know of the site's tree. */
export interface TreeFacts { reward(id: number): boolean; choice(id: number): boolean }

/** The sections of a code that the plan builds on. */
export function readBase(xml: string | null) {
  const root = xml ? all(parseXml(xml), 'PathOfBuilding2')[0] : undefined, part = (tag: string) => all(root, tag)[0];
  const trees = part('Tree'), specs = all(trees, 'Spec'), bag = part('Items'), sk = part('Skills');
  return { root, build: part('Build'), spec: specs[Number(trees?.at.activeSpec ?? 1) - 1] ?? specs[0], bag, worn: picked(all(bag, 'ItemSet'), bag?.at.activeItemSet), skills: all(picked(all(sk, 'SkillSet'), sk?.at.activeSkillSet) ?? sk, 'Skill'), config: part('Config') };
}

const MARKED = /^(source|slot|label|includeInFullDPS|removed.*|mainActiveSkill.*)$/;
/** One gem group for each skill of the plan, with the skills socketed in it. Gems the code already has keep their quality and choices. */
function groups(ask: PlanAsk, from: Xml[], gem: (name: string) => GemRef | undefined, missing: Set<string>) {
  const held = (s: PlanSkill) => ask.skills.filter((x) => x !== s && x.in === s.n), top = ask.skills.filter((s) => s.n && !(s.in && ask.skills.some((x) => x !== s && !x.in && x.n === s.in)));
  const free = from.filter((g) => g.at.enabled !== 'false' && g.at.removed !== 'true'), place = new Map<PlanSkill, { group: number; name: string }>(), out: Xml[] = [];
  const has = (g: Xml, name: string) => all(g, 'Gem').find((x) => x.at.nameSpec === name && x.at.enabled !== 'false');
  for (const s of top) {
    const inside = held(s), fits = free.filter((g) => has(g, s.n)), same = fits.find((g) => s.s.every((n) => has(g, n))) ?? fits[0];
    if (same) free.splice(free.indexOf(same), 1);
    const made = (name: string, mine?: PlanSkill) => {
      const old = same && has(same, name), ref = gem(name);
      if (old) return { ...old, at: { ...old.at, ...(mine?.l && { level: String(mine.l) }), ...(mine?.q !== undefined && { quality: String(mine.q) }) } };
      if (!ref) { missing.add(name); return el('Gem', { nameSpec: name, level: 1, quality: 0, enabled: 'false' }); }
      return el('Gem', { nameSpec: name, gemId: ref.gameId, variantId: ref.variantId, level: mine?.l ?? (ref.support ? 1 : ref.level(ask.level)), quality: mine?.q ?? 0, enabled: 'true', enableGlobal1: 'true', enableGlobal2: 'true', count: 1 });
    };
    // A skill that comes from an item stays marked as such, so it is not counted a second time.
    const at = Object.fromEntries(Object.entries(same?.at ?? {}).filter(([k]) => (same?.at.source ? k !== 'includeInFullDPS' : !MARKED.test(k))));
    const only: Record<string, string> = s.set ? Object.fromEntries([1, 2, 3].map((n) => [`set${n}`, String(n === s.set)])) : { set1: 'true', set2: 'true', set3: 'true' };
    out.push({ tag: 'Skill', text: '', at: { ...at, enabled: 'true', ...only }, kids: [made(s.n, s), ...inside.map((x) => made(x.n, x)), ...s.s.filter(Boolean).map((n) => made(n))] });
    for (const x of [s, ...inside]) place.set(x, { group: out.length, name: x.n });
  }
  return { out, place };
}

export function planXml(ask: PlanAsk, code: string | null, gem: (name: string) => GemRef | undefined, tree: TreeFacts) {
  const base = readBase(code), missing = new Set<string>(), taken = new Set(ask.nodes);
  // Campaign rewards are free passives that the planner does not show.
  const rewards = ids(base.spec?.at.nodes).filter(tree.reward), over = all(base.spec, 'Overrides')[0];
  const variants = all(over, 'VariantOverride').filter((v) => (taken.has(Number(v.at.nodeId)) || rewards.includes(Number(v.at.nodeId))) && !tree.choice(Number(v.at.effectId)));
  const attr = (name: string) => ask.attrs.filter(([, a]) => a === name).map(([id]) => id).join(',');
  const set = (n: WeaponSet) => ask.only.filter(([, s]) => s === n).map(([id]) => id).join(',');
  const spec = el('Spec', { title: 'Plan', treeVersion: base.spec?.at.treeVersion ?? '1_0', nodes: [...ask.nodes, ...rewards].join(',') || '0', classInternalId: ask.cls, ascendancyInternalId: ask.asc ?? '' }, [
    ...([1, 2, 3] as const).filter(set).map((n) => el(`WeaponSet${n}`, { nodes: set(n) })), ...all(base.spec, 'Sockets'),
    el('Overrides', {}, [...variants, el('AttributeOverride', { strNodes: attr('Strength'), dexNodes: attr('Dexterity'), intNodes: attr('Intelligence') })])]);

  const items = all(base.bag, 'Item'), worn = base.worn ? { ...base.worn, kids: [...base.worn.kids] } : el('ItemSet', { id: 1, title: 'Default' });
  let next = Math.max(0, ...items.map((i) => Number(i.at.id) || 0));
  const wanted: Record<string, string> = {};
  for (const [slot, text] of Object.entries(ask.gear)) {
    const old = worn.kids.find((k) => k.tag === 'Slot' && k.at.name === slot);
    worn.kids = worn.kids.filter((k) => k !== old);
    if (text === null) continue;
    items.push(el('Item', { id: ++next }, [], text));
    worn.kids.push(el('Slot', { ...old?.at, name: slot, itemId: next }));
  }
  for (const s of worn.kids) if (s.tag === 'Slot' && Number(s.at.itemId) > 0 && items.some((i) => i.at.id === s.at.itemId)) wanted[s.at.name] = s.at.itemId;

  const config = base.config ?? el('Config', { activeConfigSet: 1 }, [el('ConfigSet', { id: 1, title: 'Default' })]);
  const setting = picked(all(config, 'ConfigSet'), config.at.activeConfigSet) ?? config;
  if (ask.penalty !== undefined) setting.kids = [...setting.kids.filter((k) => k.at.name !== 'resistancePenalty'), el('Input', { name: 'resistancePenalty', number: ask.penalty })];

  // Against a boss the code's own enemy counts. The game's panels go by a normal monster of the character's level.
  if (ask.mode === 'game') setting.kids = [...setting.kids.filter((k) => !/^enemy/.test(k.at.name ?? '')), el('Input', { name: 'enemyIsBoss', string: 'None' })];

  const { out, place } = groups(ask, base.skills, gem, missing);
  const xml = writeXml(el('PathOfBuilding2', {}, [
    el('Build', { level: ask.level, characterLevelAutoMode: 'false', mainSocketGroup: 1 }, base.build?.kids.filter((k) => k.tag === 'Spectre' || k.tag === 'BeastCompanion')),
    el('Items', { activeItemSet: worn.at.id }, [...items, { ...worn, at: { ...worn.at, weaponSet: '1' } }]),
    el('Skills', { activeSkillSet: 1 }, [el('SkillSet', { id: 1 }, out)]), config, el('Tree', { activeSpec: 1 }, [spec])]));
  return { xml, place, missing: [...missing], wanted };
}
