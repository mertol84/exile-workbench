import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { Tree, type TreeData } from '../lib/tree';
import { TreeView } from '../lib/treeView';
import { url } from '../lib/url';

const TRY = ['Cold Damage', 'Evasion', 'Minions', 'Spirit'], EDGE = 13800;

/** Lights every passive that matches a search, on a view of the whole tree. */
export default function TreeSearch() {
  const { data, error } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<TreeView | undefined>(undefined);
  const [q, setQ] = useState(TRY[0]), [on, setOn] = useState<number | null>(null);
  const text = q.trim().toLowerCase();
  const build = useMemo(() => ({ cls: -1, asc: null, nodes: new Set<number>(), attrs: new Map() }), []);
  const found = useMemo(() => !tree || text.length < 3 ? [] : Object.keys(tree.data.nodes).map(Number).filter((id) => {
    const n = tree.node(id);
    return tree.usable(id, build) && (n.n.toLowerCase().includes(text) || n.s?.some((l) => l.toLowerCase().includes(text)));
  }), [tree, text]);
  const notables = useMemo(() => found.filter((id) => tree!.node(id).k === 'notable').sort((a, b) => tree!.node(a).n.localeCompare(tree!.node(b).n)), [found]);
  useEffect(() => {
    const c = canvas.current;
    if (!tree || !c) return;
    const v = (view.current = new TreeView(c, tree)), fit = () => v.go(0, 0, Math.min(c.clientWidth, c.clientHeight) / 2 / EDGE, false);
    v.set(build); fit();
    const watch = new ResizeObserver(fit);
    watch.observe(c);
    return () => watch.disconnect();
  }, [tree]);
  useEffect(() => { view.current?.set({ ...build, nodes: new Set(found) }, on === null ? {} : { found: new Set([on]) }); }, [tree, found, on]);
  const search = (s: string) => { setQ(s); setOn(null); };
  return (
    <div class="tree-search">
      <div class="stack">
        <h2 class="big">Find a stat anywhere on the tree</h2>
        <label class="field">Stat or passive name<input type="search" value={q} onInput={(e) => search(e.currentTarget.value)} /></label>
        <div class="chips" role="group" aria-label="Example searches">{TRY.map((t) => <button key={t} aria-pressed={q === t} onClick={() => search(t)}>{t}</button>)}</div>
        {error ? <p class="error">{error}</p> : <p role="status">{!tree ? 'Loading the passive tree…' : text.length < 3 ? 'Type at least three letters.' : !found.length ? 'No passives match. Try fewer words.' : <><strong>{found.length} {found.length === 1 ? 'passive' : 'passives'}</strong> lit, {notables.length} of them {notables.length === 1 ? 'a notable' : 'notables'}.</>}</p>}
        {notables.length > 0 && <ul class="bare hits" aria-label="Matching notables" onMouseLeave={() => setOn(null)}>{notables.map((id) => { const n = tree!.node(id); return (
          <li key={id}><button aria-pressed={on === id} onMouseEnter={() => setOn(id)} onFocus={() => setOn(id)} onClick={() => setOn(id)}><strong>{n.n}</strong>{n.s?.map((l) => <span key={l} class="small muted">{l}</span>)}</button></li>); })}</ul>}
        <p><a href={url('/passives')}>Measure these from your own build</a></p>
      </div>
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
}
