import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { copy, useStored } from '../lib/store';
import { ATTRIBUTES, Tree, type Attribute, type Build, type TreeData } from '../lib/tree';
import { decodeBuild, encodeBuild } from '../lib/share';
import { TreeView } from '../lib/treeView';

interface Gem { n: string; t: 'active' | 'support' | 'spirit'; r: string[] }
interface Skill { n: string; s: string[] }
interface Saved { b: string; skills: Skill[]; notes: string }
const parseHash = (hash: string): Partial<Saved> | null => {
  const p = new URLSearchParams(hash.slice(1));
  if (!p.has('b')) return null;
  const skills = (p.get('s') ?? '').split('~').filter(Boolean).slice(0, 12).map((g) => { const [n, ...s] = g.split('_'); return { n, s: s.slice(0, 5) }; });
  return { b: p.get('b')!, skills, notes: (p.get('n') ?? '').slice(0, 2000) };
};

export default function Planner() {
  const { data, error } = useJson<TreeData>('/data/tree.json');
  const gems = useJson<Gem[]>('/data/gems.json').data ?? [];
  const tree = useMemo(() => data && new Tree(data), [data]);
  const [saved, setSaved, ready] = useStored<Saved>('build', { b: '', skills: [], notes: '' });
  const [build, setBuild] = useState<Build | null>(null);
  const [undo, setUndo] = useState<Build[]>([]), [hover, setHover] = useState<number | null>(null), [mouse, setMouse] = useState([0, 0]);
  const [q, setQ] = useState(''), [attr, setAttr] = useState<Attribute>('Strength'), [note, setNote] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<TreeView | undefined>(undefined);
  const pointers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0);

  // Open a shared link if there is one, otherwise the last build from this browser.
  useEffect(() => {
    if (!data || !tree || !ready) return;
    const open = () => {
      const shared = parseHash(location.hash);
      const next = decodeBuild(shared?.b ?? saved.b, data);
      if (shared && !next) setNote('This build link is incomplete, so your last build is shown.');
      if (shared && next) setSaved({ b: shared.b!, skills: shared.skills!, notes: shared.notes! });
      if (shared) history.replaceState(null, '', location.pathname);
      setBuild((old) => tree.prune(next ?? old ?? decodeBuild(saved.b, data) ?? { cls: data.classes[0].index, asc: data.classes[0].ascendancies[0].id, nodes: new Set(), attrs: new Map() }));
      setUndo([]);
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
  const query = q.trim().toLowerCase();
  const found = useMemo(() => {
    if (!tree || !build || query.length < 3) return [];
    return Object.keys(tree.data.nodes).map(Number).filter((id) => { if (!tree.usable(id, build)) return false; const i = tree.info(id, build); return `${i.n}\n${i.s.join('\n')}`.toLowerCase().includes(query); });
  }, [tree, query, build]);
  const path = useMemo(() => (tree && build && hover !== null && !build.nodes.has(hover) ? tree.path(hover, build) : null), [tree, build, hover]);

  const home = (glide = true) => { if (!tree || !build) return; const n = tree.node(tree.roots(build).find((id) => tree.node(id).k === 'start')!); view.current?.go(n.x * 2, n.y * 2, 0.09, glide); };
  const toAscendancy = () => {
    if (!tree || !build) return;
    const ns = Object.values(tree.data.nodes).filter((n) => n.a && n.a === tree.asc(build)), xs = ns.map((n) => n.x), ys = ns.map((n) => n.y);
    if (ns.length) view.current?.go((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0.16);
  };
  useEffect(() => {
    const c = canvas.current;
    if (!tree || !c || !build || view.current) return;
    const v = (view.current = new TreeView(c, tree));
    v.set(build); home(false);
    new ResizeObserver(() => v.draw()).observe(c);
    c.addEventListener('wheel', (e) => { e.preventDefault(); v.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
  }, [tree, build]);
  useEffect(() => { if (build) view.current?.set(build, { path: path ? new Set(path) : undefined, found: new Set(found), hover }); }, [build, path, found, hover]);
  const cls = build?.cls;
  useEffect(() => { if (view.current) home(); }, [cls]);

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
    setMouse([e.clientX - r.left, e.clientY - r.top]); setHover(moved.current > 6 && last ? null : v.at(e.clientX, e.clientY));
  };
  const up = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (moved.current <= 6) { const id = view.current?.at(e.clientX, e.clientY); if (id != null) click(id); }
  };

  const setSkills = (skills: Skill[]) => setSaved({ ...saved, skills });
  const share = async () => {
    if (!build || !data) return;
    const p = new URLSearchParams({ b: encodeBuild(build, data) });
    const skills = saved.skills.filter((s) => s.n).map((s) => [s.n, ...s.s.filter(Boolean)].join('_')).join('~');
    if (skills) p.set('s', skills);
    if (saved.notes) p.set('n', saved.notes);
    const url = `${location.origin}${location.pathname}#${p}`;
    setNote((await copy(url)) ? 'Link copied.' : url);
  };
  const tip = hover !== null && tree && build ? tree.info(hover, build) : null, pts = tree && build ? tree.points(build) : { passive: 0, ascendancy: 0 };
  const width = canvas.current?.clientWidth ?? 800, height = canvas.current?.clientHeight ?? 600;
  return (
    <div class="planner">
      <div class="board">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => pointers.current.delete(e.pointerId)} onPointerLeave={() => setHover(null)} aria-label="Passive tree. Use the search box to find and take passives with the keyboard." />
        <div class="tools">
          <label><span class="sr">Find passives</span><input type="search" placeholder="Find passives" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          <button onClick={() => view.current?.zoom(1.4)} aria-label="Zoom in">+</button><button onClick={() => view.current?.zoom(1 / 1.4)} aria-label="Zoom out">−</button>
          <button onClick={() => home()}>Class start</button><button onClick={toAscendancy}>Ascendancy</button>
          <button disabled={!undo.length} onClick={() => { setBuild(undo.at(-1)!); setUndo(undo.slice(0, -1)); }}>Undo</button>
        </div>
        {query.length >= 3 && tree && build && <div class="results"><p class="small muted" style="padding:.5rem .75rem">{found.length ? `${found.length} ${found.length === 1 ? 'passive' : 'passives'}${found.length > 40 ? ', first 40 listed' : ''}` : 'No passives match.'}</p>
          {found.slice(0, 40).map((id) => { const i = tree.info(id, build); return <button key={id} class="plain" aria-pressed={build.nodes.has(id)} onClick={() => { const n = tree.node(id); view.current?.go(n.x, n.y, 0.15); click(id); }}>{i.n}<br /><span class="small">{i.s.join(', ')}</span></button>; })}</div>}
        {tip && tip.n && <div class="tip" style={{ left: `${Math.max(8, Math.min(mouse[0] + 16, width - 330))}px`, ...(mouse[1] > height / 2 ? { bottom: `${height - mouse[1] + 14}px` } : { top: `${mouse[1] + 16}px` }) }}>
          <strong>{tip.n}</strong>{tip.s.map((s) => <div key={s}>{s}</div>)}{path && path.length > 0 && <div class="muted">{path.length === 1 ? 'Costs 1 point' : `${path.length} passives to reach this`}</div>}</div>}
        {(error || !build) && <p class={error ? 'error' : 'muted'} style="position:absolute;inset:50% 0 auto;text-align:center;max-width:none">{error ?? 'Loading the passive tree…'}</p>}
      </div>
      <aside class="side">
        <h1 style="font-size:2rem">Build planner</h1>
        {build && tree && data && <>
          <div class="row">
            <label class="field">Class<select value={build.cls} onChange={(e) => { const c = tree.cls(Number(e.currentTarget.value)); if (build.nodes.size && !confirm('Changing class clears the passives you have taken. Change it?')) { e.currentTarget.value = String(build.cls); return; } change({ cls: c.index, asc: c.ascendancies[0].id, nodes: new Set(), attrs: new Map() }); }}>{data.classes.map((c) => <option key={c.index} value={c.index}>{c.name}</option>)}</select></label>
            <label class="field">Ascendancy<select value={build.asc ?? ''} onChange={(e) => change(tree.prune({ ...build, asc: e.currentTarget.value }))}>{tree.cls(build.cls).ascendancies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          </div>
          <p>{pts.passive} passive {pts.passive === 1 ? 'point' : 'points'} and <span class={pts.ascendancy > 8 ? 'error' : undefined}>{pts.ascendancy} of 8 Ascendancy points</span> used.</p>
          <div class="stack" style="gap:.35rem"><span class="small muted">New attribute passives give</span><div class="chips">{ATTRIBUTES.map((a) => <button key={a} aria-pressed={attr === a} onClick={() => setAttr(a)}>{a}</button>)}</div></div>
          <div class="row"><button class="main" onClick={share}>Copy link</button><button disabled={!build.nodes.size} onClick={() => change({ ...build, nodes: new Set(), attrs: new Map() })}>Reset passives</button></div>
          {note && <p class="small" role="status" style="overflow-wrap:anywhere">{note}</p>}
          <details open><summary>Skills</summary><div class="stack">
            <datalist id="skills">{gems.filter((g) => g.t !== 'support').map((g) => <option key={g.t + g.n} value={g.n} />)}</datalist>
            <datalist id="supports">{gems.filter((g) => g.t === 'support').map((g) => <option key={g.n} value={g.n} />)}</datalist>
            {saved.skills.map((sk, i) => { const edit = (c: Partial<Skill>) => setSkills(saved.skills.map((x, n) => (n === i ? { ...x, ...c } : x))); const tips = gems.find((g) => g.t !== 'support' && g.n === sk.n)?.r.filter((r) => !sk.s.includes(r)).slice(0, 6) ?? [];
              return <div key={i} class="skill"><div class="row" style="flex-wrap:nowrap"><input list="skills" aria-label={`Skill ${i + 1}`} placeholder="Skill" style="flex:1" value={sk.n} onInput={(e) => edit({ n: e.currentTarget.value })} /><button class="plain" onClick={() => setSkills(saved.skills.filter((_, n) => n !== i))}>Remove</button></div>
                {[...sk.s, ...(sk.s.length < 5 ? [''] : [])].map((s, n) => <input key={n} list="supports" aria-label={`Support ${n + 1} for skill ${i + 1}`} placeholder="Add support" value={s} onChange={(e) => { const next = [...sk.s]; next[n] = e.currentTarget.value; edit({ s: next.filter(Boolean) }); }} />)}
                {tips.length > 0 && sk.s.length < 5 && <div class="chips small"><span class="muted">Recommended in game:</span>{tips.map((t) => <button key={t} class="plain" onClick={() => edit({ s: [...sk.s, t] })}>{t}</button>)}</div>}</div>; })}
            {saved.skills.length < 12 && <button onClick={() => setSkills([...saved.skills, { n: '', s: [] }])}>Add skill</button>}</div></details>
          <details open><summary>Stats from passives</summary>{build.nodes.size ? <ul class="bare small">{tree.totals(build).map((t) => <li key={t} style="padding:.15rem 0">{t}</li>)}</ul> : <p class="muted small">Take a passive on the tree to see its stats added up here.</p>}</details>
          <label class="field">Notes<textarea rows={5} maxLength={2000} value={saved.notes} onInput={(e) => setSaved({ ...saved, notes: e.currentTarget.value })} /></label>
          <p class="small muted">Saved in this browser as you go. Damage, items and weapon set passives are not calculated.</p>
        </>}
      </aside>
    </div>
  );
}
