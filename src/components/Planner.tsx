import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { copy, save, useSaved, useStored } from '../lib/store';
import { ATTRIBUTES, Tree, type Attribute, type Build, type TreeData } from '../lib/tree';
import { blocked, costs as costsOf, drop, fromSaved, inUse, onlyIn, prune, ROMAN, route, setPoints, setsOf, spent, take, toSaved, type Mode, type Plan, type WeaponSet } from '../lib/weaponSets';
import { decodeBuild, encodeBuild, idsParam, nested, readIdsParam, readSkillsParam, skillsParam } from '../lib/share';
import { TreeView } from '../lib/treeView';
import { MAX_POINTS } from '../lib/order';
import { url } from '../lib/url';
import { useJewels } from '../lib/jewels';
import { cardOf } from '../lib/card';
import type { SavedBuild as Saved, SavedCharacter } from '../lib/character';
import { decodeCode, gearOf, type Gear } from '../lib/pob';
import { readBase } from '../lib/planXml';
import { handsOf, type DamageMode, type PlanAsk, type PlanResult, type PlanSkill as Skill } from '../lib/planStats';
import { calcPlan } from '../lib/planEngine';
import { ItemCard } from './Inventory';
import { PlanGear } from './PlanGear';
import { PlanStats } from './PlanStats';
import '../styles/planner.css';

interface Gem { n: string; t: 'active' | 'support' | 'spirit'; r: string[] }
/** Passives of a set other than the first that a link carries. */
const LINKED = 60;
const parseHash = (hash: string): Partial<Saved> | null => {
  const p = new URLSearchParams(hash.slice(1));
  if (!p.has('b')) return null;
  const skills = readSkillsParam(p.get('s'), 12, 5);
  const list = (key: string) => readIdsParam(p.get(key), LINKED), first = list('v'), second = list('w'), third = list('y'), level = Math.round(Number(p.get('l')));
  // One digit for each skill: the weapon set it is used with, or 0 for all.
  (p.get('c') ?? '').split('').forEach((c, i) => { if (skills[i] && /[123]/.test(c)) (skills[i] as Skill).set = Number(c) as WeaponSet; });
  return { b: p.get('b')!, skills, notes: (p.get('n') ?? '').slice(0, 2000), ...(first.length && { first }), ...(second.length && { second }), ...(third.length && { third }), ...(level >= 1 && level <= 100 && { level }) };
};

/** A step back: the parts of the build that a change replaced, as they were. */
interface Undo { plan?: Plan; skills?: Skill[]; gear?: Saved['gear']; /** What was removed, to offer it back. */ lost?: string }
const EMPTY: Saved = { b: '', skills: [], notes: '' };
const clearHash = () => history.replaceState(null, '', location.pathname);
const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
const PARTS = { stats: 'Stats', gear: 'Gear', skills: 'Skills', passives: 'Passives', notes: 'Notes' } as const;
type Part = keyof typeof PARTS;
/** What a save holds of a plan. Empty lists are left out, so older builds compare as equal. */
const savedPlan = (p: Plan, data: TreeData) => { const { build, first, second, third } = toSaved(p); return { b: encodeBuild(build, data), first: first.length ? first : undefined, second: second.length ? second : undefined, third: third.length ? third : undefined }; };

export default function Planner() {
  const { data, error } = useJson<TreeData>('/data/tree.json');
  const gems = useJson<Gem[]>('/data/gems.json').data ?? [];
  const tree = useMemo(() => data && new Tree(data), [data]);
  const [saved, setSaved, ready, outside] = useStored<Saved>('build', EMPTY), older = useSaved<Saved>('build-before');
  const current = useRef(saved); current.current = saved;
  const [plan, setPlan] = useState<Plan | null>(null);
  /** A build opened from a link, shown but not saved until the visitor chooses it over their own. */
  const [linked, setLinked] = useState<{ saved: Saved; plan: Plan } | null>(null);
  /** The weapon set in hand, and the one new passives are taken for. */
  const [active, setActive] = useState<WeaponSet>(1), [mode, setMode] = useState<Mode>(0);
  const whole = linked?.plan ?? plan, build = useMemo(() => plan && inUse(plan, active), [plan, active]);
  /** The build with the chosen weapon set in hand. */
  const shown = useMemo(() => whole && inUse(whole, active), [whole, active]), sets = useMemo(() => (whole ? setsOf(whole) : [1, 2] as WeaponSet[]), [whole]);
  const [picked, setPicked] = useState<number | null>(null), [listed, setListed] = useState(true);
  const [undo, setUndo] = useState<Undo[]>([]), [hover, setHover] = useState<number | null>(null), [mouse, setMouse] = useState([0, 0]);
  const [q, setQ] = useState(''), [chosen, setChosen] = useState<Attribute | null>(null), [note, setNote] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<TreeView | undefined>(undefined);
  const pointers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0);
  const card = useRef<HTMLDivElement>(null), toCard = useRef(false);
  /** Which part of the build the sheet beside the tree shows. */
  const [part, setPart] = useState<Part>('stats');
  const attr = chosen ?? (tree && build ? tree.mainAttribute(build.cls) : 'Strength');

  const read = (s: Saved) => { const b = data && decodeBuild(s.b, data); return b ? fromSaved(tree!, b, s.first, s.second, s.third) : null; };
  const worthKeeping = (s: Saved) => !!(read(s)?.nodes.size || s.skills.some((x) => x.n) || s.notes || Object.keys(s.gear ?? {}).length);
  const describe = (s: Saved) => { const b = read(s); return b ? `${tree!.cls(b.cls).name} build with ${points(spent(tree!, b).passive)}` : 'build'; };
  /** Puts a build in the planner. The one it replaces is kept, so this can always be reversed. */
  const swap = (next: Saved, b: Plan) => {
    if (worthKeeping(current.current) && !save('build-before', current.current)) { setNote('Your browser would not keep a copy of your build, so nothing was replaced.'); return; }
    setSaved(next); setPlan(b); setUndo([]); setMode(0); setActive(1); setLinked(null); setPicked(null); setNote(''); clearHash();
  };
  // Open the last build from this browser. A link only replaces it straight away when there is nothing to lose.
  useEffect(() => {
    if (!data || !tree || !ready) return;
    const open = () => {
      const shared = parseHash(location.hash), mine = current.current, own = read(mine);
      const theirs = shared && read({ ...EMPTY, ...shared });
      setPlan((old) => old ?? own ?? { cls: data.classes[0].index, asc: data.classes[0].ascendancies[0].id, nodes: new Set(), attrs: new Map(), only: new Map() });
      setLinked(null); setPicked(null);
      if (!shared) return;
      if (!theirs) { setNote('This build link is incomplete, so your last build is shown.'); clearHash(); return; }
      const next: Saved = { skills: shared.skills!, notes: shared.notes!, ...savedPlan(theirs, data), ...(shared.level && { level: shared.level }) };
      const same = own && JSON.stringify([savedPlan(own, data), mine.skills, mine.notes]) === JSON.stringify([savedPlan(theirs, data), next.skills, next.notes]);
      if (same) clearHash();
      else if (worthKeeping(mine)) setLinked({ saved: next, plan: theirs });
      else swap(next, theirs);
    };
    open();
    addEventListener('hashchange', open);
    return () => removeEventListener('hashchange', open);
  }, [data, tree, ready]);
  useEffect(() => { if (plan && data) setSaved((s) => ({ ...s, ...savedPlan(plan, data) })); }, [plan]);
  // Another tab saved a build. Undo goes, because its steps belong to the build that was here before.
  useEffect(() => {
    const own = outside && plan ? read(saved) : null;
    if (!own) return;
    setUndo([]); setNote('This is the build you saved in another tab.');
    if (JSON.stringify(savedPlan(own, data!)) !== JSON.stringify(savedPlan(plan!, data!))) { setPlan(own); setPicked(null); }
  }, [outside]);

  const remember = (u: Undo) => setUndo([...undo.slice(-49), u]);
  const change = (next: Plan) => { if (!plan || next === plan) return; remember({ plan }); setPlan(next); setNote(''); };
  const click = (id: number) => {
    if (!tree || !plan) return;
    if (plan.nodes.has(id)) return change(drop(tree, id, plan));
    const why = blocked(tree, id, mode), next = why ? plan : take(tree, id, plan, mode);
    if (next === plan) { setNote(why === 'all' ? 'Keystones and jewel sockets count for every weapon set. Choose “All sets” to take this one.' : why === 'one' ? 'A Weapon Mastery belongs to one weapon set. Choose the set first.' : tree.node(id).u ? 'This passive is locked until the passives that unlock it are taken.' : `This passive cannot be reached${mode ? ` for weapon set ${ROMAN[mode]}` : ''} from the passives you have.`); return; }
    const attrs = new Map(next.attrs);
    for (const n of next.nodes) if (!plan.nodes.has(n) && tree.node(n).k === 'attr') attrs.set(n, attr);
    change({ ...next, attrs });
  };
  /** Takes a weapon set in hand. New passives never go to a set that is out of sight. */
  const hold = (set: WeaponSet) => { setActive(set); setMode((m) => (m && m !== set ? set : m)); };
  const aim = (m: Mode) => { setMode(m); if (m) setActive(m); setNote(''); };
  useEffect(() => { if (!sets.includes(active)) { setActive(1); setMode(0); } }, [sets, active]);
  const query = q.trim().toLowerCase();
  const costs = useMemo(() => (tree && whole ? costsOf(tree, whole, mode) : new Map<number, number>()), [tree, whole, mode]);
  const found = useMemo(() => {
    if (!tree || !shown || query.length < 3) return [];
    const cost = (id: number) => (whole!.nodes.has(id) ? 0 : costs.get(id) ?? Infinity);
    return Object.keys(tree.data.nodes).map(Number).filter((id) => { if (!tree.usable(id, shown)) return false; const i = tree.info(id, shown); return `${i.n}\n${i.s.join('\n')}`.toLowerCase().includes(query); })
      .sort((a, b) => cost(a) - cost(b) || a - b);
  }, [tree, query, shown, costs]);
  const target = hover ?? picked;
  const path = useMemo(() => (tree && whole && target !== null && !whole.nodes.has(target) ? route(tree, target, whole, mode) : null), [tree, whole, target, mode]);
  /** The cost of a passive in words, or nothing when it cannot be reached. */
  const price = (id: number) => { const n = costs.get(id); return n === undefined ? '' : tree!.node(id).a ? `${n} Ascendancy ${n === 1 ? 'point' : 'points'}` : mode ? `${n} weapon set ${ROMAN[mode]} ${n === 1 ? 'point' : 'points'}` : points(n); };
  /** Shows a search result on the tree with its details, without taking it. */
  const look = (id: number) => { const n = tree!.node(id); setHover(null); view.current?.go(n.x, n.y, 0.15); toCard.current = true; setPicked(id); if (canvas.current!.clientWidth < 700) setListed(false); if (picked === id) card.current?.focus({ preventScroll: true }); };
  useEffect(() => { if (toCard.current) card.current?.focus({ preventScroll: true }); toCard.current = false; }, [picked]);

  const home = (glide = true) => { if (!tree || !shown) return; setHover(null); const n = tree.node(tree.roots(shown).find((id) => tree.node(id).k === 'start')!); view.current?.go(n.x * 2, n.y * 2, 0.09, glide); };
  const toAscendancy = () => {
    if (!tree || !shown) return;
    setHover(null);
    const ns = Object.values(tree.data.nodes).filter((n) => n.a && n.a === tree.asc(shown)), xs = ns.map((n) => n.x), ys = ns.map((n) => n.y);
    if (ns.length) view.current?.go((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0.16);
  };
  useEffect(() => {
    const c = canvas.current;
    if (!tree || !c || !shown || view.current) return;
    const v = (view.current = new TreeView(c, tree));
    v.set(shown); home(false);
    new ResizeObserver(() => v.draw()).observe(c);
    c.addEventListener('wheel', (e) => { e.preventDefault(); v.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
  }, [tree, shown]);
  useEffect(() => { if (shown) view.current?.set(shown, { path: path ? new Set(path) : undefined, found: new Set(picked === null ? found : [...found, picked]), hover, only: whole!.only }); }, [shown, whole, path, found, hover, picked]);
  // The connected character's jewels sit in their sockets, but not in a build opened from someone's link.
  const jewels = useJewels(), socketed = (id: number | null) => (id !== null && !linked && shown?.nodes.has(id) ? jewels.get(id)?.jewel : undefined);
  useEffect(() => { view.current?.setJewels(new Map(linked ? [] : [...jewels].flatMap(([id, j]) => (j.art ? [[id, j.art] as [number, string]] : [])))); }, [jewels, !!linked, tree, !!shown]);
  const cls = shown?.cls, held = socketed(hover);
  useEffect(() => { if (view.current) home(); }, [cls]);
  useEffect(() => setChosen(null), [build?.cls]);

  const down = (e: PointerEvent) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); if (!pointers.current.size) moved.current = 0; pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: PointerEvent) => {
    const v = view.current, last = pointers.current.get(e.pointerId);
    if (!v) return;
    if (last) {
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
      if (other) { v.zoom(Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, Math.hypot(last.x - other.x, last.y - other.y)), (e.clientX + other.x) / 2, (e.clientY + other.y) / 2); moved.current = 99; }
      else { v.pan(e.clientX - last.x, e.clientY - last.y); moved.current += Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y); }
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const r = canvas.current!.getBoundingClientRect();
    setMouse([e.clientX - r.left, e.clientY - r.top]); setHover(e.pointerType !== 'mouse' || (moved.current > 6 && last) ? null : v.at(e.clientX, e.clientY));
  };
  const keys = (e: KeyboardEvent) => {
    const v = view.current, step = 80, by = ({ ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] } as Record<string, number[]>)[e.key];
    if (!v || e.ctrlKey || e.metaKey || e.altKey) return;
    if (by) v.pan(by[0], by[1]); else if (e.key === '+' || e.key === '=') v.zoom(1.4); else if (e.key === '-') v.zoom(1 / 1.4); else return;
    e.preventDefault(); setHover(null);
  };
  const up = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (moved.current > 6 || !tree || !shown) return;
    const id = view.current?.at(e.clientX, e.clientY, e.pointerType === 'mouse' ? 9 : 22) ?? null, kind = id === null ? null : tree.node(id).k;
    if (id === null || kind === 'start' || kind === 'ascstart') { setPicked(null); return; }
    // A finger cannot hover, so a tap shows the cost first. Taken attribute passives open too, to change the attribute.
    if (e.pointerType !== 'mouse' || linked || (kind === 'attr' && whole!.nodes.has(id))) {
      setPicked(id);
      // On a narrow screen the card fills the bottom of the tree, so lift the passive clear of it.
      const r = canvas.current!.getBoundingClientRect(), v = view.current!, n = tree.node(id);
      if (r.width < 700 && e.clientY > r.top + r.height * 0.5) v.go(v.x, n.y + (r.height * 0.15) / v.scale, v.scale);
    }
    else { setPicked(null); click(id); }
  };

  const setSkills = (skills: Skill[]) => setSaved({ ...saved, skills });
  const last = undo.at(-1);
  const removeSkill = (i: number) => {
    const skill = saved.skills[i];
    if (skill.n || skill.s.length) remember({ skills: saved.skills, lost: skill.n || 'a skill' });
    setSaved({ ...saved, skills: saved.skills.filter((_, n) => n !== i), main: main > i ? main - 1 : main === i ? undefined : saved.main });
  };
  const putItem = (slot: string, item: string | null | undefined) => {
    remember({ gear: saved.gear ?? {} });
    const { [slot]: _, ...rest } = saved.gear ?? {};
    setSaved({ ...saved, gear: item === undefined ? rest : { ...rest, [slot]: item } });
  };
  const back = () => {
    if (!last) return;
    if (last.plan) setPlan(last.plan);
    if (last.skills) setSkills(last.skills);
    if (last.gear) setSaved({ ...saved, gear: last.gear });
    setUndo(undo.slice(0, -1));
  };
  const share = async () => {
    if (!plan || !data) return;
    const { b, first, second, third } = savedPlan(plan, data), p = new URLSearchParams({ b });
    const skills = skillsParam(saved.skills), sides = nested(saved.skills.filter((x) => x.n)).map((x) => x.set ?? 0).join('');
    if (skills) p.set('s', skills);
    if (/[1-3]/.test(sides)) p.set('c', sides);
    if (saved.notes) p.set('n', saved.notes);
    for (const [key, ids] of [['v', first], ['w', second], ['y', third]] as const) if (ids) p.set(key, idsParam(ids));
    p.set('l', String(level));
    const link = `${location.origin}${location.pathname}#${p}`;
    setNote((await copy(link)) ? `Link copied.${worn.size ? ' Your items are not part of it.' : ''}` : link);
  };

  // The connected character supplies the items, campaign rewards and gem qualities.
  const me = useSaved<SavedCharacter>('character'), code = useSaved<string>('pob');
  const [own, setOwn] = useState<Map<string, Gear> | null>(null);
  useEffect(() => {
    if (code === undefined) return;
    let gone = false;
    (async () => {
      const out = new Map<string, Gear>();
      if (code) try {
        const { bag, worn: slots } = readBase(await decodeCode(code)), items = new Map(bag?.kids.filter((k) => k.tag === 'Item').map((i) => [i.at.id, i]));
        for (const s of slots?.kids ?? []) { const item = s.tag === 'Slot' && !/Socket|Flask|Charm/.test(s.at.name) && items.get(s.at.itemId); if (item) out.set(s.at.name, gearOf(s.at.name, item)); }
      } catch { /* a damaged code: the planner goes on without its items */ }
      if (!gone) setOwn(out);
    })();
    return () => { gone = true; };
  }, [code]);
  const worn = useMemo(() => {
    const out = new Map(own ?? []);
    for (const [slot, text] of Object.entries(saved.gear ?? {})) if (text === null) out.delete(slot); else out.set(slot, gearOf(slot, { tag: 'Item', at: {}, kids: [], text }));
    return out;
  }, [own, saved.gear]);
  const pts = tree && whole ? spent(tree, whole) : { passive: 0, ascendancy: 0, sets: { 1: 0, 2: 0, 3: 0 } };
  /** Without a level of its own a build is as high as its passives ask for: 24 points come from quests, the rest from levels. */
  const level = saved.level ?? me?.level ?? Math.min(100, Math.max(1, pts.passive - 23));
  const main = saved.main !== undefined && saved.skills[saved.main]?.n ? saved.main : Math.max(0, saved.skills.findIndex((x) => x.n && x.s.length === Math.max(...saved.skills.map((y) => y.s.length))));

  // The numbers follow every change. The ones from before it are kept, to mark what it did.
  const [damage, setDamage] = useState<DamageMode>('game'), [stats, setStats] = useState<{ now: PlanResult; before: PlanResult | null; of: string } | null>(null), [busy, setBusy] = useState(true), [failed, setFailed] = useState('');
  const ask = useMemo((): PlanAsk | null => (!plan || !tree || linked || !own || code === undefined || me === undefined ? null : {
    code: code || null, cls: tree.cls(plan.cls).name, asc: plan.asc, level, nodes: [...plan.nodes], only: [...plan.only], attrs: [...plan.attrs],
    skills: saved.skills, main, gear: saved.gear ?? {}, sets: setsOf(plan), mode: damage, penalty: saved.penalty,
  }), [plan, tree, linked, own, code, me, level, saved.skills, main, saved.gear, damage, saved.penalty]);
  useEffect(() => {
    if (!ask) return;
    let gone = false;
    setBusy(true);
    const wait = setTimeout(() => calcPlan(ask).then((now) => {
      if (gone || !now) return;
      // Looking at another skill, or counting damage another way, is not a change to the build.
      const of = `${ask.main}/${ask.mode}`;
      setStats((old) => ({ now, of, before: old && old.of === of ? old.now : null })); setFailed(''); setBusy(false);
    }, (e) => { if (!gone) { setFailed(`${e.message} The rest of the planner still works.`); setBusy(false); } }), 120);
    return () => { gone = true; clearTimeout(wait); };
  }, [ask]);

  /** The added-up stats, and those as they were one step back, to mark what the last step changed. */
  const before = useMemo(() => (last?.plan ? inUse(last.plan, active) : null), [last, active]);
  const totals = useMemo(() => (tree && build ? tree.totals(build) : []), [tree, build]);
  const was = useMemo(() => (tree && before ? new Set(tree.totals(before)) : null), [tree, before]);
  const changed = was ? totals.filter((t) => !was.has(t)).length : 0;
  const tip = hover !== null && tree && whole ? tree.info(hover, whole) : null;
  const width = canvas.current?.clientWidth ?? 800, height = canvas.current?.clientHeight ?? 600;
  const chosenCard = () => {
    if (picked === null || !tree || !whole) return null;
    const i = tree.info(picked, whole), taken = whole.nodes.has(picked), side = whole.only.get(picked), why = taken ? null : blocked(tree, picked, mode), cost = price(picked), isAttr = tree.node(picked).k === 'attr';
    const lost = taken ? whole.nodes.size - drop(tree, picked, whole).nodes.size : 0;
    return <div class="picked" ref={card} tabIndex={-1} role="group" aria-label={i.n}>
      <h2>{i.n}</h2>{i.s.map((s) => <p key={s} class="small">{s}</p>)}
      {socketed(picked) && <div class={`socketed rarity-${socketed(picked)!.rarity}`}><strong>{socketed(picked)!.name}</strong>{socketed(picked)!.lines.map((l, n) => <p key={n} class="small">{l}</p>)}</div>}
      {side && <p class={`small of-set set-${side}`}>Weapon set {ROMAN[side]} only</p>}
      {taken && isAttr && !linked && <div class="chips" role="group" aria-label="Attribute this passive gives">{ATTRIBUTES.map((a) => <button key={a} aria-pressed={whole.attrs.get(picked) === a} onClick={() => change({ ...whole, attrs: new Map(whole.attrs).set(picked, a) })}>{a}</button>)}</div>}
      {!taken && !cost && <p class="small muted">{why === 'all' ? 'Counts for every weapon set. Choose “All sets” above the tree to take it.' : why === 'one' ? 'Belongs to one weapon set. Choose the set above the tree first.' : tree.node(picked).u ? 'Locked until the passives that unlock it are taken.' : 'Cannot be reached from the passives you have.'}</p>}
      <div class="row">{!linked && (taken ? <button onClick={() => click(picked)}>{lost > 1 ? `Remove, with ${lost - 1} that ${lost === 2 ? 'depends' : 'depend'} on it` : 'Remove'}</button>
        : cost && <button class="main" onClick={() => click(picked)}>Take for {cost}</button>)}
        <button class="plain" onClick={() => setPicked(null)}>Close</button></div></div>;
  };
  return (
    <div class={linked ? 'planner linked' : 'planner'}>
      <header class="sheet-head">
        <h1 class="sr">Build planner</h1>
        {linked && tree && (() => { const b = linked.plan, l = linked.saved, name = tree.cls(b.cls).name, fresh = !worthKeeping(l), skills = l.skills.filter((x) => x.n); return <section class="stack" aria-labelledby="linked">
          <h2 id="linked">{fresh ? `Start a new ${name} build?` : 'Use the build from this link?'}</h2>
          <p>{fresh ? '' : `It is a ${describe(l)}. `}You already have a {describe(saved)}, which will be kept so you can bring it back.</p>
          {sets.some((n) => onlyIn(b, n).length) && <p class="small">Some passives count for one weapon set only: {sets.filter((n) => onlyIn(b, n).length).map((n) => `${onlyIn(b, n).length} for set ${ROMAN[n]}`).join(', ')}.</p>}
          {older && worthKeeping(older) && <p class="small muted">It will take the place of the {describe(older)} kept earlier.</p>}
          <div class="row"><button class="main" onClick={() => swap(l, b)}>{fresh ? 'Start new build' : 'Use this build'}</button><button onClick={() => { setLinked(null); setPicked(null); clearHash(); }}>Keep mine</button></div>
          {skills.length > 0 && <div><h3>Skills</h3>{skills.map((x, i) => <p key={i} class="small">{[x.n, ...x.s].join(', ')}</p>)}</div>}
          {l.notes && <div><h3>Notes</h3><p class="small" style="white-space:pre-wrap;overflow-wrap:anywhere">{l.notes}</p></div>}
        </section>; })()}
        {!linked && plan && tree && data && <>
          <div class="identity">
            <div class="who"><label><span class="sr">Class</span><select class="title" value={plan.cls} onChange={(e) => { const c = tree.cls(Number(e.currentTarget.value)); if (plan.nodes.size && !confirm('Changing class clears the passives you have taken. Change it?')) { e.currentTarget.value = String(plan.cls); return; } change({ cls: c.index, asc: c.ascendancies[0].id, nodes: new Set(), attrs: new Map(), only: new Map() }); }}>{data.classes.map((c) => <option key={c.index} value={c.index}>{c.name}</option>)}</select></label>
              <label><span class="sr">Ascendancy</span><select class="title asc" value={plan.asc ?? ''} onChange={(e) => change(prune(tree, { ...plan, asc: e.currentTarget.value }))}>{tree.cls(plan.cls).ascendancies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label></div>
            <div class="pl-acts"><button class="main" onClick={share}>Copy link</button>
              <label class="pl-level">Level<input type="number" min={1} max={100} value={level} onChange={(e) => { const n = Math.round(Number(e.currentTarget.value)); if (n >= 1 && n <= 100) setSaved({ ...saved, level: n }); else e.currentTarget.value = String(level); }} /></label></div>
          </div>
          {note && <p class="small" role="status" style="overflow-wrap:anywhere">{note}</p>}
          <div class="pl-sets" role="group" aria-label="Weapon set in hand">{sets.map((n) => { const [hand, off] = handsOf(n).map((slot) => worn.get(slot));
            return <button key={n} type="button" class={`pl-set set-${n}`} aria-pressed={n === active} onClick={() => hold(n)}><span class="pl-roman rn" aria-hidden="true">{ROMAN[n]}</span>
              <span class="pl-held"><span class="sr">Weapon set {ROMAN[n]}: </span><span>{hand?.name ?? off?.name ?? 'No weapon'}</span><span class="small">{hand && off ? off.name : hand?.base || off?.base || 'Empty hands'}</span></span></button>; })}</div>
          <div role="status"><dl class="budget pl-budget">{([['Passives', pts.passive, MAX_POINTS], ...sets.map((n) => [`Set ${ROMAN[n]}`, pts.sets[n], setPoints(plan)] as const), ['Ascendancy', pts.ascendancy, 8]] as const).map(([name, used, max]) => <div key={name} class={used > max ? 'over' : undefined}><dt>{name}</dt>
            <dd><strong>{used}</strong>/{max}{used > max && <span class="sr">, {used - max} too many</span>}<span class="bar"><span style={{ width: `${Math.min(100, (used / max) * 100)}%` }} /></span></dd></div>)}</dl></div>
        </>}
      </header>
      <div class="board">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => pointers.current.delete(e.pointerId)} onPointerLeave={() => setHover(null)} tabIndex={0} role="application" onKeyDown={keys} aria-label="Passive tree. Arrow keys move it, plus and minus zoom. Use the search box to find and take passives." />
        <div class="tools">
          <label><span class="sr">Find passives</span><input type="search" placeholder="Find passives" value={q} onFocus={() => setListed(true)} onInput={(e) => { setQ(e.currentTarget.value); setListed(true); }} /></label>
          <div class="group" role="group" aria-label="Changes">
            <button disabled={!undo.length || !!linked} onClick={back}>Undo</button>
            <button disabled={!plan?.nodes.size || !!linked} aria-label="Reset passives" onClick={() => change({ ...plan!, nodes: new Set(), attrs: new Map(), only: new Map() })}>Reset</button></div>

          <div class="group view" role="group" aria-label="View">
            <button onClick={() => home()}>Class start</button><button onClick={toAscendancy}>Ascendancy</button>
            <button onClick={() => view.current?.zoom(1 / 1.4)} aria-label="Zoom out">−</button><button onClick={() => view.current?.zoom(1.4)} aria-label="Zoom in">+</button></div>
          {!linked && <div class="pl-aim"><span id="aim">New passives count for</span><div class="group" role="group" aria-labelledby="aim"><button aria-pressed={mode === 0} onClick={() => aim(0)}>All sets</button>{sets.map((n) => <button key={n} class={`set-${n}`} aria-pressed={mode === n} onClick={() => aim(n)}>Set {ROMAN[n]}</button>)}</div></div>}
        </div>
        {listed && query.length >= 3 && tree && shown && <div class="results"><p class="small muted" style="padding:.5rem .75rem">{found.length ? `${found.length} ${found.length === 1 ? 'passive' : 'passives'}, nearest first${found.length > 40 ? ', first 40 listed' : ''}` : 'No passives match.'}</p>
          {found.slice(0, 40).map((id) => { const i = tree.info(id, whole!), taken = whole!.nodes.has(id); return <button key={id} class="plain" onClick={() => look(id)}><span class="result"><span>{i.n}</span><span class={taken ? 'taken' : 'muted'}>{taken ? 'Taken' : price(id) || 'No route'}</span></span><span class="small">{i.s.join(', ')}</span></button>; })}</div>}
        {shown && <div class="foot">
          {!linked && !whole!.nodes.size && picked === null && query.length < 3 && <p class="hint"><span class="mouse">Click a passive to take it and the route to it. Drag to move, scroll to zoom.</span><span class="touch">Tap a passive to see what it costs. Drag to move, pinch to zoom.</span></p>}</div>}
        {chosenCard()}
        {held ? <div class={`tip tip-jewel card rarity-${held.rarity}`} style={{ left: `${Math.max(8, Math.min(mouse[0] + 16, width - 330))}px`, ...(mouse[1] > height / 2 ? { bottom: `${height - mouse[1] + 14}px` } : { top: `${mouse[1] + 16}px` }) }}><ItemCard g={held} card={cardOf(held)} art={jewels.get(hover!)?.art}><p class="card-slot">In this jewel socket</p></ItemCard></div> : tip && tip.n && <div class="tip" style={{ left: `${Math.max(8, Math.min(mouse[0] + 16, width - 330))}px`, ...(mouse[1] > height / 2 ? { bottom: `${height - mouse[1] + 14}px` } : { top: `${mouse[1] + 16}px` }) }}>
          <strong>{tip.n}</strong>{tip.s.map((s) => <div key={s}>{s}</div>)}{path && path.length > 0 && <div class="muted">Costs {price(hover!)}</div>}{whole!.only.has(hover!) && <div class={`of-set set-${whole!.only.get(hover!)}`}>Weapon set {ROMAN[whole!.only.get(hover!)!]} only</div>}{!whole!.nodes.has(hover!) && blocked(tree!, hover!, mode) === 'all' && <div class="muted">Counts for every weapon set. Choose “All sets” to take it.</div>}</div>}
        {(error || !shown) && <p class={error ? 'error' : 'muted'} style="position:absolute;inset:50% 0 auto;text-align:center;max-width:none">{error ?? 'Loading the passive tree…'}</p>}
      </div>
      {!linked && <aside class="side" aria-label="Build details">{plan && build && tree && data && <>
        <div class="chips switch" role="group" aria-label="Part of the build">{(Object.keys(PARTS) as Part[]).map((t) => <button key={t} aria-pressed={part === t} onClick={() => setPart(t)}>{PARTS[t]}</button>)}</div>
        {part === 'stats' && <PlanStats result={stats?.now ?? null} before={stats?.before ?? null} busy={busy} error={failed} sets={sets} active={active} choose={hold} skills={saved.skills} main={main} setMain={(n) => setSaved({ ...saved, main: n })}
          mode={damage} setMode={setDamage} penalty={saved.penalty} setPenalty={(n) => setSaved({ ...saved, penalty: n })} connected={!!code} />}
        {part === 'gear' && <>{!code && <p class="small"><a href={url('/character')}>Connect your character</a> to fill these slots with its items.</p>}<PlanGear gear={worn} active={active} changed={saved.gear ?? {}} put={putItem} /></>}
        {part === 'passives' && <>
          <div class="stack" style="gap:.35rem"><span class="small muted" id="gives">New attribute passives give</span><div class="chips" role="group" aria-labelledby="gives">{ATTRIBUTES.map((a) => <button key={a} aria-pressed={attr === a} onClick={() => setChosen(a)}>{a}</button>)}</div></div>
          {sets.map((n) => { const ids = onlyIn(plan, n), big = ids.filter((id) => ['notable', 'keystone'].includes(tree.node(id).k)); return <section key={n} class={`stack pl-only set-${n}`} style="gap:.4rem"><h2>Weapon set <span class="rn">{ROMAN[n]}</span> only</h2>
            {ids.length ? <><p class="small">{ids.length} {ids.length === 1 ? 'passive counts' : 'passives count'} while this set is in hand.</p>{big.length > 0 && <ul class="bare totals">{big.map((id) => <li key={id}>{tree.info(id, plan).n}</li>)}</ul>}
              <div class="row"><button onClick={() => { const nodes = new Set([...plan.nodes].filter((id) => plan.only.get(id) !== n)); change(prune(tree, { ...plan, nodes })); }}>Remove them</button></div></>
              : <p class="small muted">None yet. Choose “Set {ROMAN[n]}” above the tree, then take passives.</p>}</section>; })}
          <section class="stack" style="gap:.5rem"><h2>Stats from passives<span class="pl-of">with weapon set {ROMAN[active]}</span></h2>
            {totals.length ? <ul class="bare totals">{totals.map((t) => <li key={t} class={was && !was.has(t) ? 'differs' : undefined}>{t}</li>)}</ul> : <p class="muted">Take a passive on the tree to see its stats added up here.</p>}
            {changed > 0 && <p class="small muted">The highlighted {changed === 1 ? 'line' : 'lines'} changed with your last step.</p>}</section>
        </>}
        {part === 'skills' && <section class="stack"><h2>Skills</h2>
            <datalist id="skills">{gems.filter((g) => g.t !== 'support').map((g) => <option key={g.t + g.n} value={g.n} />)}</datalist>
            <datalist id="supports">{gems.filter((g) => g.t === 'support').map((g) => <option key={g.n} value={g.n} />)}</datalist>
            {!saved.skills.length && !last?.lost && <p class="muted">List the skills this build uses and the supports in each. They travel with the link, but gem levels do not.</p>}
            {saved.skills.map((sk, i) => { const edit = (c: Partial<Skill>) => setSkills(saved.skills.map((x, n) => (n === i ? { ...x, ...c } : x))); const tips = gems.find((g) => g.t !== 'support' && g.n === sk.n)?.r.filter((r) => !sk.s.includes(r)).slice(0, 6) ?? [];
              const inside = sk.in && saved.skills.some((x) => x !== sk && !x.in && x.n === sk.in);
              return <div key={i} class={inside ? 'skill held' : 'skill'}>{inside && <p class="small muted">Socketed in {sk.in}</p>}<div class="row" style="flex-wrap:nowrap"><input list="skills" aria-label={`Skill ${i + 1}`} placeholder="Skill" style="flex:1" value={sk.n} onInput={(e) => edit({ n: e.currentTarget.value })} /><button class="plain" aria-label={`Remove ${sk.n || `skill ${i + 1}`}`} onClick={() => removeSkill(i)}>Remove</button></div>
                {sk.n && <div class="pl-gem"><label class="field">Gem level<input type="number" min={1} max={40} placeholder={String(stats?.now.levels[sk.n] ?? '')} value={sk.l ?? ''} onChange={(e) => { const v = Math.round(Number(e.currentTarget.value)); edit({ l: v >= 1 && v <= 40 ? v : undefined }); }} /></label>
                  {!inside && <label class="field">Used with<select value={sk.set ?? 0} onChange={(e) => edit({ set: (Number(e.currentTarget.value) || undefined) as WeaponSet | undefined })}><option value={0}>All sets</option>{sets.map((n) => <option key={n} value={n}>Set {ROMAN[n]} only</option>)}</select></label>}
                  <button type="button" aria-pressed={main === i} onClick={() => { setSaved({ ...saved, main: i }); setPart('stats'); }}>Show damage</button></div>}
                {[...sk.s, ...(sk.s.length < 5 ? [''] : [])].map((s, n) => <input key={n} list="supports" aria-label={`Support ${n + 1} for skill ${i + 1}`} placeholder="Add support" value={s} onChange={(e) => { const next = [...sk.s]; next[n] = e.currentTarget.value; edit({ s: next.filter(Boolean) }); }} />)}
                {tips.length > 0 && sk.s.length < 5 && <div class="chips small"><span class="muted">Recommended in game:</span>{tips.map((t) => <button key={t} class="plain" onClick={() => edit({ s: [...sk.s, t] })}>{t}</button>)}</div>}</div>; })}
            {last?.lost && <p class="small" role="status">Removed {last.lost}. <button class="plain" onClick={back}>Undo</button></p>}
            {saved.skills.length < 12 && <button onClick={() => setSkills([...saved.skills, { n: '', s: [] }])}>Add skill</button>}</section>}
        {part === 'notes' && <label class="field">Notes, up to 2,000 characters<textarea rows={12} maxLength={2000} value={saved.notes} onInput={(e) => setSaved({ ...saved, notes: e.currentTarget.value })} /></label>}
        {older && worthKeeping(older) && JSON.stringify(older) !== JSON.stringify(saved) && <p class="small">Your earlier {describe(older)} is kept. <button class="plain" onClick={() => { const b = read(older); if (b) swap(older, b); }}>Bring it back</button></p>}
        <p class="small muted">Saved in this browser as you go.</p>
      </>}</aside>}
    </div>
  );
}
