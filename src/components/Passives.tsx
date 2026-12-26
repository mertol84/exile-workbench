import '../styles/tree-tools.css';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { save, useSaved } from '../lib/store';
import { Tree, type Build, type TreeData } from '../lib/tree';
import { TreeView } from '../lib/treeView';
import { decodeBuild, encodeBuild } from '../lib/share';
import { url } from '../lib/url';
import type { SavedBuild } from '../lib/character';
import { NeedCharacter } from './Shared';

export const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
/** Names with repeats counted, such as "Evasion (3 times)". */
export const listed = (names: string[]) => [...names.reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map<string, number>())].map(([n, c]) => (c > 1 ? `${n} (${c} times)` : n)).join(', ');

export const INK = { have: '#ecd976', add: '#7cc4ae', drop: '#e0705c', them: '#7fb8e6', both: '#e9e4d4', later: '#a9b9ae' };
/** Passives drawn in one colour. Hollow ones are outlined, so colour is not the only difference. */
export interface Layer { name?: string; color: string; ids: Iterable<number>; hollow?: boolean; faint?: boolean }
const DOT: Record<string, number> = { keystone: 125, notable: 92, jewel: 86, start: 150, ascstart: 70 };
const EDGE = 13300;

/** The passive tree with sets of passives coloured in. The lists beside it hold the same facts as text. */
export function TreeMap({ tree, build, layers, focus = [], ring = [], fit, label, onPick }: { tree: Tree; build: Build; layers: Layer[]; /** Passives to bring into view. */ focus?: number[]; ring?: number[]; /** Passives to frame, or the whole tree when left out. */ fit?: number[]; label: string; onPick?: (id: number) => void }) {
  const base = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), view = useRef<TreeView | undefined>(undefined);
  const now = useRef({ layers, ring, fit, build }); now.current = { layers, ring, fit, build };
  const [tip, setTip] = useState<number | null>(null), [moved, setMoved] = useState(false);
  const free = useRef(false), drag = useRef<{ x: number; y: number; far: number } | null>(null);
  const loose = (on: boolean) => { free.current = on; setMoved(on); };

  const frame = (ids: number[] | undefined, glide = true) => {
    const c = base.current, v = view.current;
    if (!c?.clientWidth || !v) return;
    const at = (ids ?? []).map((id) => tree.node(id)).filter(Boolean);
    const xs = at.length ? at.map((n) => n.x) : [-EDGE, EDGE], ys = at.length ? at.map((n) => n.y) : [-EDGE, EDGE];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], room = at.length ? 700 : 0;
    v.go((x0 + x1) / 2, (y0 + y1) / 2, Math.min(0.14, c.clientWidth / (x1 - x0 + 2 * room), c.clientHeight / (y1 - y0 + 2 * room)), glide);
  };
  const paint = () => {
    const c = over.current, v = view.current;
    if (!c?.clientWidth || !v) return;
    const dpr = devicePixelRatio || 1, w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr), px = 1 / v.scale;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d')!, k = v.scale * dpr, { nodes, edges } = tree.data;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    g.setTransform(k, 0, 0, k, w / 2 - v.x * k, h / 2 - v.y * k);
    const sets = now.current.layers.map((l) => new Set(l.ids)), any = new Set([...tree.roots(now.current.build), ...sets.flatMap((s) => [...s])]);
    const size = (id: number) => { const r = DOT[nodes[id].k]; return Math.max(r ?? 52, (r ? 3.4 : 1.9) * px); };
    const shape = (p: Path2D, id: number, r: number) => { const n = nodes[id]; if (n.k === 'keystone') { p.moveTo(n.x, n.y - r); p.lineTo(n.x + r, n.y); p.lineTo(n.x, n.y + r); p.lineTo(n.x - r, n.y); p.closePath(); } else { p.moveTo(n.x + r, n.y); p.arc(n.x, n.y, r, 0, Math.PI * 2); } };
    now.current.layers.forEach((l, i) => {
      const lines = new Path2D(), dots = new Path2D(), ids = sets[i];
      for (const [a, b, cx, cy] of edges) {
        if (!(ids.has(a) || ids.has(b)) || !any.has(a) || !any.has(b)) continue;
        const p = nodes[a], q = nodes[b];
        lines.moveTo(p.x, p.y);
        if (cx === undefined) { lines.lineTo(q.x, q.y); continue; }
        const s = Math.atan2(p.y - cy, p.x - cx), t = Math.atan2(q.y - cy, q.x - cx);
        lines.arc(cx, cy, Math.hypot(p.x - cx, p.y - cy), s, t, ((t - s) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) > Math.PI);
      }
      for (const id of ids) if (nodes[id]) shape(dots, id, size(id));
      g.globalAlpha = l.faint ? 0.45 : 1; g.strokeStyle = l.color; g.lineWidth = Math.max(34, 1.8 * px);
      g.setLineDash(l.hollow ? [4 * px, 3 * px] : []); g.stroke(lines); g.setLineDash([]);
      g.fillStyle = l.hollow ? '#142021' : l.color; g.fill(dots);
      if (l.hollow) { g.lineWidth = Math.max(26, 1.4 * px); g.stroke(dots); }
    });
    g.globalAlpha = 1;
    const rings = new Path2D();
    for (const id of now.current.ring) if (nodes[id]) shape(rings, id, size(id) + 60 + 3 * px);
    g.strokeStyle = '#fff'; g.lineWidth = Math.max(30, 2 * px); g.stroke(rings);
  };
  useEffect(() => {
    const c = base.current;
    if (!c) return;
    const v = (view.current = new TreeView(c, tree)), draw = v.draw.bind(v);
    let queued = 0;
    // Both canvases move together: whatever redraws the tree redraws the colours.
    v.draw = () => { draw(); queued ||= requestAnimationFrame(() => { queued = 0; paint(); }); };
    const watch = new ResizeObserver(() => { if (free.current) v.draw(); else frame(now.current.fit, false); });
    watch.observe(c);
    return () => { watch.disconnect(); cancelAnimationFrame(queued); };
  }, [tree]);
  useEffect(() => { view.current?.set({ ...build, nodes: new Set() }); }, [tree, build]);
  useEffect(() => { view.current?.draw(); });
  const key = fit?.join() ?? '', to = focus.join();
  useEffect(() => { loose(false); frame(fit, false); }, [tree, key]);
  useEffect(() => {
    const v = view.current, c = base.current;
    if (!v || !c || !focus.length) return;
    const w = c.clientWidth / 2 / v.scale, h = c.clientHeight / 2 / v.scale;
    if (focus.some((id) => { const n = tree.node(id); return Math.abs(n.x - v.x) > w - 200 || Math.abs(n.y - v.y) > h - 200; })) { loose(true); frame([...(fit ?? []), ...focus]); }
  }, [to]);

  const zoom = (f: number) => { loose(true); view.current?.zoom(f); };
  const reset = () => { loose(false); setTip(null); frame(fit); };
  const down = (e: PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, far: 0 }; if (e.pointerType === 'mouse' || free.current) (e.currentTarget as Element).setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    const d = drag.current, v = view.current;
    if (!v) return;
    if (!d) { if (e.pointerType === 'mouse') setTip(v.at(e.clientX, e.clientY)); return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.far += Math.abs(dx) + Math.abs(dy); d.x = e.clientX; d.y = e.clientY;
    if (d.far > 6 && (e.pointerType === 'mouse' || free.current)) { if (!free.current) loose(true); v.pan(dx, dy); }
  };
  const up = (e: PointerEvent) => {
    const d = drag.current; drag.current = null;
    if (!d || d.far > 6) return;
    const id = view.current?.at(e.clientX, e.clientY, e.pointerType === 'mouse' ? 9 : 22) ?? null;
    setTip(id); if (id !== null) onPick?.(id);
  };
  const keys = (e: KeyboardEvent) => {
    const by = ({ ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] } as Record<string, number[]>)[e.key];
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (by) { loose(true); view.current?.pan(by[0], by[1]); } else if (e.key === '+' || e.key === '=') zoom(1.4); else if (e.key === '-') zoom(1 / 1.4); else return;
    e.preventDefault();
  };
  const n = tip === null ? null : tree.node(tip), info = n && (build.cls < 0 ? { n: n.n, s: n.s ?? [] } : tree.info(tip!, build)), named = layers.filter((l) => l.name);
  return <figure class="tt-map">
    <div class="tt-board">
      <canvas ref={base} class="tt-base" aria-hidden="true" />
      <canvas ref={over} class={moved ? 'free' : undefined} tabIndex={0} role="application" aria-label={`${label} Arrow keys move it, plus and minus zoom.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setTip(null); }} onKeyDown={keys} />
      <div class="tt-zoom group" role="group" aria-label="Tree view">{moved && <button type="button" onClick={reset}>Reset view</button>}<button type="button" aria-label="Zoom out" onClick={() => zoom(1 / 1.4)}>−</button><button type="button" aria-label="Zoom in" onClick={() => zoom(1.4)}>+</button></div>
      {info?.n && <div class="tt-tip"><strong>{info.n}</strong>{info.s.map((s, i) => <div key={i}>{s}</div>)}</div>}
    </div>
    {named.length > 0 && <figcaption class="tt-key">{named.map((l) => <span key={l.name} class={l.hollow ? 'hollow' : undefined} style={{ '--dot': l.color }}>{l.name}</span>)}</figcaption>}
  </figure>;
}

const NOBODY: Build = { cls: -1, asc: null, nodes: new Set(), attrs: new Map() };
/** What a tree page shows before there is a build: what to do, beside the tree it will be drawn on. */
export const NoBuild = ({ tree, children }: { tree: Tree; children: ComponentChildren }) => <div class="tt-start"><NeedCharacter>{children}</NeedCharacter><TreeMap tree={tree} build={NOBODY} layers={[]} label="The whole passive tree." /></div>;

const NUM = /\d+(?:\.\d+)?/g, blank = (l: string) => l.replace(NUM, '#');
const KIND: Record<string, string> = { notable: 'Notables', keystone: 'Keystones', small: 'Small passives', jewel: 'Jewel sockets' };
export default function Passives() {
  const { data, error } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const saved = useSaved<SavedBuild>('build');
  const [q, setQ] = useState(''), [kind, setKind] = useState('notable'), [sort, setSort] = useState('near'), [note, setNote] = useState(''), [all, setAll] = useState(false);
  const [picked, setPicked] = useState<number | null>(null), [over, setOver] = useState<number | null>(null), said = useRef<HTMLParagraphElement>(null);
  const build = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const from = useMemo(() => (tree && build ? tree.reach(build) : new Map<number, number | undefined>()), [tree, build]);
  const stats = useMemo(() => [...new Set(Object.values(data?.nodes ?? {}).flatMap((n) => n.s ?? []).filter((l) => l.match(NUM)?.length === 1).map(blank))].sort((a, b) => a.replace(/^\W+/, '').localeCompare(b.replace(/^\W+/, ''))), [data]);
  /** The stats most of the build's passives give, offered as searches. */
  const common = useMemo(() => {
    const seen = new Map<string, number>(), known = new Set(stats);
    if (tree && build) for (const id of build.nodes) if (tree.node(id).k !== 'attr') for (const l of tree.info(id, build).s) { const s = blank(l); if (known.has(s) && s.length < 40) seen.set(s, (seen.get(s) ?? 0) + 1); }
    return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([s]) => s);
  }, [tree, build, stats]);
  const main = useMemo(() => (tree && build ? [...build.nodes, ...tree.roots(build)].filter((id) => !tree.node(id).a) : []), [tree, build]);
  useEffect(() => { if (note) said.current?.focus({ preventScroll: true }); }, [note]);
  if (error) return <p class="error">{error}</p>;
  if (!tree || saved === undefined) return <p class="muted">Loading the passive tree…</p>;
  if (!build) return <NoBuild tree={tree}>Connect a character, or start a build in the <a href={url('/planner')}>planner</a>, to measure distances from it.</NoBuild>;
  const text = q.trim().toLowerCase(), exact = stats.find((s) => s.toLowerCase() === text), typed = text.length >= 3;
  const hit = (l: string) => (exact ? blank(l) === exact : l.toLowerCase().includes(text));
  const gain = (id: number) => tree.info(id, build).s.filter(hit).reduce((n, l) => n + Number(l.match(NUM)?.[0] ?? 0), 0);
  const route = (id: number) => { const out: number[] = []; for (let at: number | undefined = id; at !== undefined; at = from.get(at)) out.unshift(at); return out; };
  // Every small passive on the tree is no answer, so those wait for a search.
  const rows = !typed && kind === 'small' ? [] : [...from.keys()].flatMap((id) => {
    const node = tree.node(id), info = tree.info(id, build);
    if (node.k !== kind || (typed && !(info.s.some(hit) || (!exact && info.n.toLowerCase().includes(text))))) return [];
    const way = route(id);
    return [{ id, ...info, a: node.a, cost: way.length, total: exact ? way.reduce((n, x) => n + gain(x), 0) : 0 }];
  }).sort((a, b) => (sort === 'value' && exact ? b.total / b.cost - a.total / a.cost : a.cost - b.cost) || a.n.localeCompare(b.n));
  const chosen = rows.find((r) => r.id === picked) ?? rows[0], shown = rows.find((r) => r.id === over) ?? chosen, way = shown ? route(shown.id) : [];
  const round = (n: number) => Math.round(n * 100) / 100, search = (s: string) => { setQ(s); setAll(false); setPicked(null); setOver(null); };
  const take = (id: number, name: string, cost: number) => {
    const next = tree.add(id, build);
    if (next === build || !saved || !save('build', { ...saved, b: encodeBuild(next, tree.data) })) { setNote(`${name} could not be added.`); return; }
    setOver(null); setPicked(null);
    setNote(`Added ${name} to your planner build for ${points(cost)}.`);
  };
  const what = KIND[kind].toLowerCase(), one = what.slice(0, -1);
  return (
    <div class="tt-work">
      <div class="stack">
        <datalist id="stats">{stats.map((s) => <option key={s} value={s} />)}</datalist>
        <label class="field tt-search">Stat or passive name<input type="search" list="stats" placeholder="For example, cold damage" value={q} onInput={(e) => search(e.currentTarget.value)} /></label>
        {common.length > 0 && <div class="stack tt-near"><span class="small muted" id="common">Stats your build already has</span><div class="chips" role="group" aria-labelledby="common">{common.map((s) => <button key={s} aria-pressed={exact === s} onClick={() => search(exact === s ? '' : s)}>{s.replace('#', 'X')}</button>)}</div></div>}
        <div class="stack tt-near"><span class="small muted" id="kinds">Type</span><div class="chips" role="group" aria-labelledby="kinds">{Object.entries(KIND).map(([k, v]) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setPicked(null); setOver(null); setAll(false); }}>{v}</button>)}</div></div>
        {exact && <div class="stack tt-near"><span class="small muted" id="order">Sort by</span><div class="chips" role="group" aria-labelledby="order">{[['near', 'Fewest points'], ['value', 'Most stat per point']].map(([k, v]) => <button key={k} aria-pressed={sort === k} onClick={() => { setSort(k); setPicked(null); }}>{v}</button>)}</div></div>}
      </div>
      <div class="tt-side">
        <TreeMap tree={tree} build={build} fit={main} focus={way} ring={shown ? [shown.id] : []} label="Your build on the passive tree, with the route to the selected passive."
          layers={[{ name: 'Your passives', color: INK.have, ids: build.nodes }, { name: typed && rows.length ? 'Matches' : undefined, color: INK.both, ids: typed ? rows.map((r) => r.id) : [], hollow: true }, { name: shown ? `Route to ${shown.n}` : undefined, color: INK.add, ids: way }]}
          onPick={(id) => { if (!rows.some((r) => r.id === id)) return; setPicked(id); setOver(null); if (rows.findIndex((r) => r.id === id) >= 40) setAll(true); requestAnimationFrame(() => document.getElementById(`passive-${id}`)?.scrollIntoView({ block: 'nearest' })); }} />
      </div>
      <div class="stack tt-out">
        <p class="tt-count" role="status">{rows.length ? <><strong>{rows.length} {rows.length === 1 ? one : what}</strong> within reach of your {tree.points(build).passive} passives, {sort === 'value' && exact ? 'most stat per point' : 'closest'} first.</> : !typed && kind === 'small' ? 'Type at least three letters to find small passives.' : `No ${what} within reach match. Try fewer words or another type.`}</p>
        {typed && !exact && rows.length > 0 && <p class="small muted">Choose a stat from the suggestions to compare how much each route gives per point.</p>}
        {rows.length > 0 && <ul class="bare tt-list" onMouseLeave={() => setOver(null)}>{rows.slice(0, all ? Infinity : 40).map((r) => { const before = route(r.id).slice(0, -1); return <li key={r.id} id={`passive-${r.id}`} onMouseEnter={() => setOver(r.id)}>
          <button class="tt-pick" aria-pressed={chosen.id === r.id} onClick={() => { setPicked(r.id); setOver(null); }}><span class="cost"><span class="sr">Costs </span>{r.cost}<span class="sr"> {r.cost === 1 ? 'point' : 'points'}</span></span>
            <span><strong>{r.n}</strong>{r.a && <span class="small muted tt-tag"> (Ascendancy)</span>}{r.s.map((l, i) => <span key={i} class={typed && !hit(l) ? 'small muted' : 'small'}>{l}</span>)}
              {exact && <span class="small differs">Whole route gives {round(r.total)}, or {round(r.total / r.cost)} per point</span>}
              {chosen.id === r.id && before.length > 0 && <span class="small muted">On the way: {listed(before.map((id) => tree.info(id, build).n))}</span>}</span></button>
          <button class="plain" aria-label={`Add ${r.n} to planner`} onClick={() => take(r.id, r.n, r.cost)}>Add to planner</button></li>; })}</ul>}
        {!all && rows.length > 40 && <button onClick={() => setAll(true)}>Show all {rows.length}</button>}
        {note && <p class="tt-note" role="status" ref={said} tabIndex={-1}><span>{note}</span> <a href={url('/planner')}>Open planner</a><button class="plain" onClick={() => setNote('')}>Close</button></p>}
      </div>
    </div>
  );
}
