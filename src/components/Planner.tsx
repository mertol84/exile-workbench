import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { copy, save, useSaved, useStored } from '../lib/store';
import { ATTRIBUTES, Tree, type Attribute, type Build, type TreeData } from '../lib/tree';
import { decodeBuild, encodeBuild, idsParam, readIdsParam, readSkillsParam, skillsParam } from '../lib/share';
import { TreeView } from '../lib/treeView';
import { MAX_POINTS } from '../lib/order';
import { useJewels } from '../lib/jewels';
import { cardOf } from '../lib/card';
import { ItemCard } from './Inventory';

interface Gem { n: string; t: 'active' | 'support' | 'spirit'; r: string[] }
interface Skill { n: string; s: string[]; in?: string }
/** second: passives of the second weapon set that came with the build. They are shown beside it and travel with its link, but are not planned here. */
interface Saved { b: string; skills: Skill[]; notes: string; second?: number[] }
const parseHash = (hash: string): Partial<Saved> | null => {
  const p = new URLSearchParams(hash.slice(1));
  if (!p.has('b')) return null;
  const skills = readSkillsParam(p.get('s'), 12, 5);
  const second = readIdsParam(p.get('w'), 60);
  return { b: p.get('b')!, skills, notes: (p.get('n') ?? '').slice(0, 2000), ...(second.length && { second }) };
};

/** A step back: the build as it was, or a removed skill and where it stood. */
type Undo = Build | { at: number; skill: Skill };
const EMPTY: Saved = { b: '', skills: [], notes: '' };
const clearHash = () => history.replaceState(null, '', location.pathname);
const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
const PARTS = ['passives', 'skills', 'notes'] as const;

export default function Planner() {
  const { data, error } = useJson<TreeData>('/data/tree.json');
  const gems = useJson<Gem[]>('/data/gems.json').data ?? [];
  const tree = useMemo(() => data && new Tree(data), [data]);
  const [saved, setSaved, ready] = useStored<Saved>('build', EMPTY), older = useSaved<Saved>('build-before');
  const current = useRef(saved); current.current = saved;
  const [build, setBuild] = useState<Build | null>(null);
  /** A build opened from a link, shown but not saved until the visitor chooses it over their own. */
  const [linked, setLinked] = useState<{ saved: Saved; build: Build } | null>(null);
  const shown = linked?.build ?? build;
  const [picked, setPicked] = useState<number | null>(null), [listed, setListed] = useState(true);
  const [undo, setUndo] = useState<Undo[]>([]), [hover, setHover] = useState<number | null>(null), [mouse, setMouse] = useState([0, 0]);
  const [q, setQ] = useState(''), [chosen, setChosen] = useState<Attribute | null>(null), [note, setNote] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<TreeView | undefined>(undefined);
  const pointers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0);
  const card = useRef<HTMLDivElement>(null), toCard = useRef(false);
  /** Which part of the build the sheet beside the tree shows. */
  const [part, setPart] = useState<typeof PARTS[number]>('passives');
  const attr = chosen ?? (tree && build ? tree.mainAttribute(build.cls) : 'Strength');

  const read = (s: Saved) => { const b = data && decodeBuild(s.b, data); return b ? tree!.prune(b) : null; };
  const worthKeeping = (s: Saved) => !!(read(s)?.nodes.size || s.skills.some((x) => x.n) || s.notes);
  const describe = (s: Saved) => { const b = read(s); return b ? `${tree!.cls(b.cls).name} build with ${points(tree!.points(b).passive)}` : 'build'; };
  /** Puts a build in the planner. The one it replaces is kept, so this can always be reversed. */
  const swap = (next: Saved, b: Build) => {
    if (worthKeeping(current.current) && !save('build-before', current.current)) { setNote('Your browser would not keep a copy of your build, so nothing was replaced.'); return; }
    setSaved(next); setBuild(b); setUndo([]); setLinked(null); setPicked(null); setNote(''); clearHash();
  };
  // Open the last build from this browser. A link only replaces it straight away when there is nothing to lose.
  useEffect(() => {
    if (!data || !tree || !ready) return;
    const open = () => {
      const shared = parseHash(location.hash), mine = current.current, own = read(mine);
      const theirs = shared && read({ ...EMPTY, ...shared });
      setBuild((old) => old ?? own ?? { cls: data.classes[0].index, asc: data.classes[0].ascendancies[0].id, nodes: new Set(), attrs: new Map() });
      setLinked(null); setPicked(null);
      if (!shared) return;
      if (!theirs) { setNote('This build link is incomplete, so your last build is shown.'); clearHash(); return; }
      const next: Saved = { b: encodeBuild(theirs, data), skills: shared.skills!, notes: shared.notes!, ...(shared.second && { second: shared.second }) };
      const same = own && JSON.stringify([encodeBuild(own, data), mine.skills, mine.notes, mine.second ?? []]) === JSON.stringify([next.b, next.skills, next.notes, next.second ?? []]);
      if (same) clearHash();
      else if (worthKeeping(mine)) setLinked({ saved: next, build: theirs });
      else swap(next, theirs);
    };
    open();
    addEventListener('hashchange', open);
    return () => removeEventListener('hashchange', open);
  }, [data, tree, ready]);
  useEffect(() => { if (build && data) setSaved((s) => ({ ...s, b: encodeBuild(build, data) })); }, [build]);

  const change = (next: Build) => { if (!build || next === build) return; setUndo([...undo.slice(-49), build]); setBuild(next); setNote(''); };
  const click = (id: number) => {
    if (!tree || !build) return;
    if (build.nodes.has(id)) return change(tree.remove(id, build));
    const next = tree.add(id, build);
    if (next === build) { if (tree.node(id).u) setNote('This passive is locked until the passives that unlock it are taken.'); return; }
    const attrs = new Map(next.attrs);
    for (const n of next.nodes) if (!build.nodes.has(n) && tree.node(n).k === 'attr') attrs.set(n, attr);
    change({ ...next, attrs });
  };
  /** The second weapon set's passives that join onto the build shown. The rest wait, in case the build grows back to them. */
  const kept = linked ? linked.saved.second : saved.second;
  const second = useMemo(() => {
    if (!tree || !shown || !kept?.length) return [];
    const all = tree.prune({ ...shown, nodes: new Set([...shown.nodes, ...kept]) }).nodes;
    return [...new Set(kept)].filter((id) => all.has(id) && !shown.nodes.has(id));
  }, [tree, shown, kept]);
  const query = q.trim().toLowerCase();
  const costs = useMemo(() => (tree && shown ? tree.costs(shown) : new Map<number, number>()), [tree, shown]);
  const found = useMemo(() => {
    if (!tree || !shown || query.length < 3) return [];
    const cost = (id: number) => (shown.nodes.has(id) ? 0 : costs.get(id) ?? Infinity);
    return Object.keys(tree.data.nodes).map(Number).filter((id) => { if (!tree.usable(id, shown)) return false; const i = tree.info(id, shown); return `${i.n}\n${i.s.join('\n')}`.toLowerCase().includes(query); })
      .sort((a, b) => cost(a) - cost(b) || a - b);
  }, [tree, query, shown, costs]);
  const target = hover ?? picked;
  const path = useMemo(() => (tree && shown && target !== null && !shown.nodes.has(target) ? tree.path(target, shown) : null), [tree, shown, target]);
  /** The cost of a passive in words, or nothing when it cannot be reached. */
  const price = (id: number) => { const n = costs.get(id); return n === undefined ? '' : tree!.node(id).a ? `${n} Ascendancy ${n === 1 ? 'point' : 'points'}` : points(n); };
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
  useEffect(() => { if (shown) view.current?.set(shown, { path: path ? new Set(path) : undefined, found: new Set(picked === null ? found : [...found, picked]), hover, second: new Set(second) }); }, [shown, path, found, hover, picked, second]);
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
    if (e.pointerType !== 'mouse' || linked || (kind === 'attr' && shown.nodes.has(id))) {
      setPicked(id);
      // On a narrow screen the card fills the bottom of the tree, so lift the passive clear of it.
      const r = canvas.current!.getBoundingClientRect(), v = view.current!, n = tree.node(id);
      if (r.width < 700 && e.clientY > r.top + r.height * 0.5) v.go(v.x, n.y + (r.height * 0.15) / v.scale, v.scale);
    }
    else { setPicked(null); click(id); }
  };

  const setSkills = (skills: Skill[]) => setSaved({ ...saved, skills });
  const last = undo.at(-1), lostSkill = last && 'skill' in last ? last.skill : null;
  const removeSkill = (i: number) => {
    const skill = saved.skills[i];
    if (skill.n || skill.s.length) setUndo([...undo.slice(-49), { at: i, skill }]);
    setSkills(saved.skills.filter((_, n) => n !== i));
  };
  const back = () => {
    if (!last) return;
    if ('skill' in last) setSkills([...saved.skills.slice(0, last.at), last.skill, ...saved.skills.slice(last.at)]); else setBuild(last);
    setUndo(undo.slice(0, -1));
  };
  const share = async () => {
    if (!build || !data) return;
    const p = new URLSearchParams({ b: encodeBuild(build, data) });
    const skills = skillsParam(saved.skills);
    if (skills) p.set('s', skills);
    if (saved.notes) p.set('n', saved.notes);
    if (second.length) p.set('w', idsParam(second));
    const url = `${location.origin}${location.pathname}#${p}`;
    setNote((await copy(url)) ? 'Link copied.' : url);
  };
  /** The added-up stats, and those as they were one step back, to mark what the last step changed. */
  const before = last && !('skill' in last) ? last : null;
  const totals = useMemo(() => (tree && build ? tree.totals(build) : []), [tree, build]);
  const was = useMemo(() => (tree && before ? new Set(tree.totals(before)) : null), [tree, before]);
  const changed = was ? totals.filter((t) => !was.has(t)).length : 0;
  const tip = hover !== null && tree && shown ? tree.info(hover, shown) : null, pts = tree && shown ? tree.points(shown) : { passive: 0, ascendancy: 0 };
  const width = canvas.current?.clientWidth ?? 800, height = canvas.current?.clientHeight ?? 600;
  const chosenCard = () => {
    if (picked === null || !tree || !shown) return null;
    const i = tree.info(picked, shown), taken = shown.nodes.has(picked), cost = price(picked), isAttr = tree.node(picked).k === 'attr';
    const lost = taken ? shown.nodes.size - tree.remove(picked, shown).nodes.size : 0;
    return <div class="picked" ref={card} tabIndex={-1} role="group" aria-label={i.n}>
      <h2>{i.n}</h2>{i.s.map((s) => <p key={s} class="small">{s}</p>)}
      {socketed(picked) && <div class={`socketed rarity-${socketed(picked)!.rarity}`}><strong>{socketed(picked)!.name}</strong>{socketed(picked)!.lines.map((l, n) => <p key={n} class="small">{l}</p>)}</div>}
      {taken && isAttr && !linked && <div class="chips" role="group" aria-label="Attribute this passive gives">{ATTRIBUTES.map((a) => <button key={a} aria-pressed={shown.attrs.get(picked) === a} onClick={() => change({ ...shown, attrs: new Map(shown.attrs).set(picked, a) })}>{a}</button>)}</div>}
      {!taken && !cost && <p class="small muted">Locked until the passives that unlock it are taken.</p>}
      <div class="row">{!linked && (taken ? <button onClick={() => click(picked)}>{lost > 1 ? `Remove, with ${lost - 1} that ${lost === 2 ? 'depends' : 'depend'} on it` : 'Remove'}</button>
        : cost && <button class="main" onClick={() => click(picked)}>Take for {cost}</button>)}
        <button class="plain" onClick={() => setPicked(null)}>Close</button></div></div>;
  };
  return (
    <div class={linked ? 'planner linked' : 'planner'}>
      <header class="sheet-head">
        <h1 class="sr">Build planner</h1>
        {linked && tree && (() => { const b = linked.build, l = linked.saved, name = tree.cls(b.cls).name, fresh = !worthKeeping(l), skills = l.skills.filter((x) => x.n); return <section class="stack" aria-labelledby="linked">
          <h2 id="linked">{fresh ? `Start a new ${name} build?` : 'Use the build from this link?'}</h2>
          <p>{fresh ? '' : `It is a ${describe(l)}. `}You already have a {describe(saved)}, which will be kept so you can bring it back.</p>
          {second.length > 0 && <p class="small">The {points(second.length).replace('point', 'passive')} in blue {second.length === 1 ? 'belongs' : 'belong'} to its second weapon set.</p>}
          {older && worthKeeping(older) && <p class="small muted">It will take the place of the {describe(older)} kept earlier.</p>}
          <div class="row"><button class="main" onClick={() => swap(l, b)}>{fresh ? 'Start new build' : 'Use this build'}</button><button onClick={() => { setLinked(null); setPicked(null); clearHash(); }}>Keep mine</button></div>
          {skills.length > 0 && <div><h3>Skills</h3>{skills.map((x, i) => <p key={i} class="small">{[x.n, ...x.s].join(', ')}</p>)}</div>}
          {l.notes && <div><h3>Notes</h3><p class="small" style="white-space:pre-wrap;overflow-wrap:anywhere">{l.notes}</p></div>}
        </section>; })()}
        {!linked && build && tree && data && <>
          <div class="identity">
            <div class="who"><label><span class="sr">Class</span><select class="title" value={build.cls} onChange={(e) => { const c = tree.cls(Number(e.currentTarget.value)); if (build.nodes.size && !confirm('Changing class clears the passives you have taken. Change it?')) { e.currentTarget.value = String(build.cls); return; } change({ cls: c.index, asc: c.ascendancies[0].id, nodes: new Set(), attrs: new Map() }); }}>{data.classes.map((c) => <option key={c.index} value={c.index}>{c.name}</option>)}</select></label>
              <label><span class="sr">Ascendancy</span><select class="title asc" value={build.asc ?? ''} onChange={(e) => change(tree.prune({ ...build, asc: e.currentTarget.value }))}>{tree.cls(build.cls).ascendancies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label></div>
            <button class="main" onClick={share}>Copy link</button>
          </div>
          {note && <p class="small" role="status" style="overflow-wrap:anywhere">{note}</p>}
          <div role="status"><dl class="budget">{([['Passive points', pts.passive, MAX_POINTS], ['Ascendancy points', pts.ascendancy, 8]] as const).map(([name, used, max]) => <div key={name} class={used > max ? 'over' : undefined}><dt>{name}</dt>
            <dd><strong>{used}</strong> of {max}{used > max && <span class="error">, {used - max} too many</span>}<span class="bar"><span style={{ width: `${Math.min(100, (used / max) * 100)}%` }} /></span></dd></div>)}</dl></div>
        </>}
      </header>
      <div class="board">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => pointers.current.delete(e.pointerId)} onPointerLeave={() => setHover(null)} tabIndex={0} role="application" onKeyDown={keys} aria-label="Passive tree. Arrow keys move it, plus and minus zoom. Use the search box to find and take passives." />
        <div class="tools">
          <label><span class="sr">Find passives</span><input type="search" placeholder="Find passives" value={q} onFocus={() => setListed(true)} onInput={(e) => { setQ(e.currentTarget.value); setListed(true); }} /></label>
          <div class="group" role="group" aria-label="Changes">
            <button disabled={!undo.length || !!linked} onClick={back}>Undo</button>
            <button disabled={!build?.nodes.size || !!linked} aria-label="Reset passives" onClick={() => change({ ...build!, nodes: new Set(), attrs: new Map() })}>Reset</button></div>
          <div class="group view" role="group" aria-label="View">
            <button onClick={() => home()}>Class start</button><button onClick={toAscendancy}>Ascendancy</button>
            <button onClick={() => view.current?.zoom(1 / 1.4)} aria-label="Zoom out">−</button><button onClick={() => view.current?.zoom(1.4)} aria-label="Zoom in">+</button></div>
        </div>
        {listed && query.length >= 3 && tree && shown && <div class="results"><p class="small muted" style="padding:.5rem .75rem">{found.length ? `${found.length} ${found.length === 1 ? 'passive' : 'passives'}, nearest first${found.length > 40 ? ', first 40 listed' : ''}` : 'No passives match.'}</p>
          {found.slice(0, 40).map((id) => { const i = tree.info(id, shown), taken = shown.nodes.has(id); return <button key={id} class="plain" onClick={() => look(id)}><span class="result"><span>{i.n}</span><span class={taken ? 'taken' : 'muted'}>{taken ? 'Taken' : price(id) || 'No route'}</span></span><span class="small">{i.s.join(', ')}</span></button>; })}</div>}
        {shown && <div class="foot">
          {!linked && !shown.nodes.size && picked === null && query.length < 3 && <p class="hint"><span class="mouse">Click a passive to take it and the route to it. Drag to move, scroll to zoom.</span><span class="touch">Tap a passive to see what it costs. Drag to move, pinch to zoom.</span></p>}</div>}
        {chosenCard()}
        {held ? <div class={`tip tip-jewel card rarity-${held.rarity}`} style={{ left: `${Math.max(8, Math.min(mouse[0] + 16, width - 330))}px`, ...(mouse[1] > height / 2 ? { bottom: `${height - mouse[1] + 14}px` } : { top: `${mouse[1] + 16}px` }) }}><ItemCard g={held} card={cardOf(held)} art={jewels.get(hover!)?.art}><p class="card-slot">In this jewel socket</p></ItemCard></div> : tip && tip.n && <div class="tip" style={{ left: `${Math.max(8, Math.min(mouse[0] + 16, width - 330))}px`, ...(mouse[1] > height / 2 ? { bottom: `${height - mouse[1] + 14}px` } : { top: `${mouse[1] + 16}px` }) }}>
          <strong>{tip.n}</strong>{tip.s.map((s) => <div key={s}>{s}</div>)}{path && path.length > 0 && <div class="muted">Costs {price(hover!)}</div>}</div>}
        {(error || !shown) && <p class={error ? 'error' : 'muted'} style="position:absolute;inset:50% 0 auto;text-align:center;max-width:none">{error ?? 'Loading the passive tree…'}</p>}
      </div>
      {!linked && <aside class="side" aria-label="Build details">{build && tree && data && <>
        <div class="chips switch" role="group" aria-label="Part of the build">{PARTS.map((t) => { const n = saved.skills.filter((x) => x.n).length;
          return <button key={t} aria-pressed={part === t} onClick={() => setPart(t)}>{t === 'passives' ? 'Passives' : t === 'skills' ? `Skills${n ? ` (${n})` : ''}` : 'Notes'}</button>; })}</div>
        {part === 'passives' && <>
          <div class="stack" style="gap:.35rem"><span class="small muted" id="gives">New attribute passives give</span><div class="chips" role="group" aria-labelledby="gives">{ATTRIBUTES.map((a) => <button key={a} aria-pressed={attr === a} onClick={() => setChosen(a)}>{a}</button>)}</div></div>
          {second.length > 0 && <section class="stack" style="gap:.5rem"><h2>Second weapon set</h2>
            <p class="small">The {second.length} {second.length === 1 ? 'passive' : 'passives'} in blue came with this build for its second weapon set. They travel with its link, and are not counted in the points or stats here.</p>
            <ul class="bare totals">{second.filter((id) => ['notable', 'keystone'].includes(tree.node(id).k)).map((id) => <li key={id}>{tree.info(id, build).n}</li>)}</ul>
            <div class="row"><button onClick={() => { const { second: _, ...rest } = saved; setSaved(rest); }}>Remove them</button></div></section>}
          <section class="stack" style="gap:.5rem"><h2>Stats from passives</h2>
            {totals.length ? <ul class="bare totals">{totals.map((t) => <li key={t} class={was && !was.has(t) ? 'differs' : undefined}>{t}</li>)}</ul> : <p class="muted">Take a passive on the tree to see its stats added up here.</p>}
            {changed > 0 && <p class="small muted">The highlighted {changed === 1 ? 'line' : 'lines'} changed with your last step.</p>}</section>
        </>}
        {part === 'skills' && <section class="stack"><h2>Skills</h2>
            <datalist id="skills">{gems.filter((g) => g.t !== 'support').map((g) => <option key={g.t + g.n} value={g.n} />)}</datalist>
            <datalist id="supports">{gems.filter((g) => g.t === 'support').map((g) => <option key={g.n} value={g.n} />)}</datalist>
            {!saved.skills.length && !lostSkill && <p class="muted">List the skills this build uses and the supports in each. They travel with the link.</p>}
            {saved.skills.map((sk, i) => { const edit = (c: Partial<Skill>) => setSkills(saved.skills.map((x, n) => (n === i ? { ...x, ...c } : x))); const tips = gems.find((g) => g.t !== 'support' && g.n === sk.n)?.r.filter((r) => !sk.s.includes(r)).slice(0, 6) ?? [];
              const inside = sk.in && saved.skills.some((x) => x !== sk && !x.in && x.n === sk.in);
              return <div key={i} class={inside ? 'skill held' : 'skill'}>{inside && <p class="small muted">Socketed in {sk.in}</p>}<div class="row" style="flex-wrap:nowrap"><input list="skills" aria-label={`Skill ${i + 1}`} placeholder="Skill" style="flex:1" value={sk.n} onInput={(e) => edit({ n: e.currentTarget.value })} /><button class="plain" aria-label={`Remove ${sk.n || `skill ${i + 1}`}`} onClick={() => removeSkill(i)}>Remove</button></div>
                {[...sk.s, ...(sk.s.length < 5 ? [''] : [])].map((s, n) => <input key={n} list="supports" aria-label={`Support ${n + 1} for skill ${i + 1}`} placeholder="Add support" value={s} onChange={(e) => { const next = [...sk.s]; next[n] = e.currentTarget.value; edit({ s: next.filter(Boolean) }); }} />)}
                {tips.length > 0 && sk.s.length < 5 && <div class="chips small"><span class="muted">Recommended in game:</span>{tips.map((t) => <button key={t} class="plain" onClick={() => edit({ s: [...sk.s, t] })}>{t}</button>)}</div>}</div>; })}
            {lostSkill && <p class="small" role="status">Removed {lostSkill.n || 'a skill'}. <button class="plain" onClick={back}>Undo</button></p>}
            {saved.skills.length < 12 && <button onClick={() => setSkills([...saved.skills, { n: '', s: [] }])}>Add skill</button>}</section>}
        {part === 'notes' && <label class="field">Notes, up to 2,000 characters<textarea rows={12} maxLength={2000} value={saved.notes} onInput={(e) => setSaved({ ...saved, notes: e.currentTarget.value })} /></label>}
        {older && worthKeeping(older) && JSON.stringify(older) !== JSON.stringify(saved) && <p class="small">Your earlier {describe(older)} is kept. <button class="plain" onClick={() => { const b = read(older); if (b) swap(older, b); }}>Bring it back</button></p>}
        <p class="small muted">Saved in this browser as you go. Damage, items and weapon set passives are not calculated.</p>
      </>}</aside>}
    </div>
  );
}
