import '../styles/tree-tools.css';
import { Fragment } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { Tree, type Build, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';
import { ascendancies, type Ascendancy, type AscNode } from '../lib/ascendancy';
import type { SavedBuild, SavedCharacter } from '../lib/character';

const R: Record<string, number> = { notable: 82, keystone: 95, ascstart: 60 };
/** One ascendancy's own small tree. The list under it holds the same passives as text. */
function Wheel({ tree, a, match, taken, on, over, pick }: { tree: Tree; a: Ascendancy; match: Set<number> | null; taken: Set<number>; on: number | null; over: (id: number | null) => void; pick: (id: number) => void }) {
  const draw = useMemo(() => {
    const b: Build = { cls: tree.data.classes.find((c) => c.name === a.cls)!.index, asc: a.id, nodes: new Set(), attrs: new Map() }, own = tree.asc(b), listed = new Set(a.nodes.map((n) => n.id));
    const ids = Object.keys(tree.data.nodes).map(Number).filter((id) => tree.node(id).a === own && (listed.has(id) || tree.visible(id, b))), has = new Set(ids);
    const xs = ids.map((id) => tree.node(id).x), ys = ids.map((id) => tree.node(id).y), pad = 170, x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
    const lines = tree.data.edges.filter(([p, q]) => has.has(p) && has.has(q)).map(([p, q, cx, cy]) => {
      const f = tree.node(p), t = tree.node(q), from = `M${f.x} ${f.y}`;
      if (cx === undefined) return { p, q, d: `${from}L${t.x} ${t.y}` };
      const r = Math.hypot(f.x - cx, f.y - cy), turn = ((Math.atan2(t.y - cy, t.x - cx) - Math.atan2(f.y - cy, f.x - cx)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      return { p, q, d: `${from}A${r} ${r} 0 0 ${turn > Math.PI ? 0 : 1} ${t.x} ${t.y}` };
    });
    return { b, ids, listed, lines, box: `${x} ${y} ${Math.max(...xs) + pad - x} ${Math.max(...ys) + pad - y}` };
  }, [tree, a.id]);
  const way = useMemo(() => new Set(on === null || !draw.listed.has(on) ? [] : [on, ...(tree.path(on, draw.b) ?? [])]), [on, draw]);
  const start = (id: number) => tree.node(id).k === 'ascstart', tone = (id: number) => (way.has(id) ? 'way' : taken.has(id) ? 'taken' : match?.has(id) ? 'match' : '');
  return <svg class={match ? 'tt-wheel searched' : 'tt-wheel'} viewBox={draw.box} aria-hidden="true" onMouseLeave={() => over(null)}>
    {draw.lines.map((l) => <path key={`${l.p}-${l.q}`} d={l.d} class={[l.p, l.q].every((id) => way.has(id) || start(id)) && way.size ? 'way' : [l.p, l.q].every((id) => taken.has(id) || start(id)) && taken.size ? 'taken' : undefined} />)}
    {draw.ids.map((id) => { const n = tree.node(id), own = draw.listed.has(id); return <g key={id} class={`${tone(id)} ${own ? 'own' : ''}`} onMouseEnter={() => over(own ? id : null)} onClick={() => own && pick(id)}>
      {id === on && <circle class="ring" cx={n.x} cy={n.y} r={140} />}<circle cx={n.x} cy={n.y} r={R[n.k] ?? 45} /></g>; })}
  </svg>;
}

export default function Ascendancies() {
  const { data, error } = useJson<TreeData>('/data/tree.json'), me = useSaved<SavedCharacter>('character'), saved = useSaved<SavedBuild>('build');
  const tree = useMemo(() => data && new Tree(data), [data]), list = useMemo(() => (tree ? ascendancies(tree) : []), [tree]);
  const build = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const [q, setQ] = useState(''), [picked, setPicked] = useState<string | null>(null), [on, setOn] = useState<[string, number] | null>(null), [over, setOver] = useState<[string, number] | null>(null);
  if (error) return <p class="error">{error}</p>;
  if (!data || !tree || me === undefined) return <p class="muted">Loading ascendancies…</p>;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), cls = picked ?? (words.length ? '' : me?.cls ?? data.classes[0].name);
  const shown = list.filter((a) => !cls || a.cls === cls).map((a) => ({ a, nodes: a.nodes.filter((n) => { const t = `${n.n} ${n.s.join(' ')}`.toLowerCase(); return words.every((w) => t.includes(w)); }) })).filter((x) => x.nodes.length);
  const count = shown.reduce((n, x) => n + x.nodes.length, 0);
  const choose = (id: string, node: number) => { setOver(null); setOn(on?.[0] === id && on[1] === node ? null : [id, node]); };
  const hit = (l: string) => words.length > 0 && words.some((w) => l.toLowerCase().includes(w));
  const none = new Set<number>();
  return (
    <div class="stack" style="gap:1.5rem">
      <label class="field tt-search">Search by name or stat<input type="search" value={q} placeholder="For example, minions" onInput={(e) => { setQ(e.currentTarget.value); setOn(null); }} /></label>
      <div class="chips" role="group" aria-label="Class">{['', ...data.classes.map((c) => c.name)].map((c) => <button key={c} aria-pressed={cls === c} onClick={() => { setPicked(c); setOn(null); }}>{c || 'All classes'}</button>)}</div>
      <p class="tt-count" role="status">{count ? <><strong>{shown.length} {shown.length === 1 ? 'ascendancy' : 'ascendancies'}</strong> with {count} {words.length ? 'matching ' : ''}{count === 1 ? 'passive' : 'passives'}</> : cls ? `Nothing matches for ${cls}. Try fewer words, or all classes.` : 'Nothing matches. Try fewer words.'}</p>
      <div class="tt-ascs">{shown.map(({ a, nodes }) => {
        const mine = !!build && build.asc === a.id, taken = mine ? new Set([...build.nodes].filter((id) => tree.node(id).a)) : none;
        const now = over?.[0] === a.id ? over[1] : on?.[0] === a.id ? on[1] : null, ids = new Set(nodes.map((n) => n.id));
        const parents = new Set(nodes.filter((n) => !n.of).map((n) => n.n));
        const row = (n: AscNode) => <li key={n.id} onMouseEnter={() => setOver([a.id, n.id])}><button class="tt-pick" aria-pressed={now === n.id} onClick={() => choose(a.id, n.id)}>
          <span class="cost">{n.of || n.cost === null ? <span aria-hidden="true">·</span> : <><span class="sr">Costs </span>{n.cost}<span class="sr"> {n.cost === 1 ? 'point' : 'points'}</span></>}</span>
          <span><strong>{n.n}</strong>{taken.has(n.id) && <span class="small tt-you">Taken in your planner build</span>}
            {n.of && !parents.has(n.of) ? <span class="small muted">Choice of {n.of}</span> : !n.of && n.needs ? <span class="small muted">Unlocked by {n.needs.join(', ')}</span> : null}
            {n.s.length ? n.s.map((l, i) => <span key={i} class={words.length && !hit(l) ? 'small muted' : 'small'}>{l}</span>) : <span class="small muted">The game data has no description for this one.</span>}</span></button></li>;
        return <section key={a.id} class={mine ? 'mine' : undefined}>
          <header><h2>{a.name}</h2><p class="small muted">{a.cls}{me?.asc === a.name && ', your ascendancy'}</p></header>
          <Wheel tree={tree} a={a} match={words.length ? ids : null} taken={taken} on={now} over={(id) => setOver(id === null ? null : [a.id, id])} pick={(id) => choose(a.id, id)} />
          <ul class="bare tt-list" onMouseLeave={() => setOver(null)}>{nodes.filter((n) => !n.of || !parents.has(n.of)).map((n) => { const options = nodes.filter((x) => x.of === n.n && !n.of); return <Fragment key={n.id}>{row(n)}{options.length > 0 && <li class="tt-options"><details open={words.length > 0}><summary>{options.length} {options.length === 1 ? 'choice' : 'choices'} for {n.n}</summary><ul class="bare tt-list">{options.map(row)}</ul></details></li>}</Fragment>; })}</ul></section>; })}</div>
      <p class="small muted">The number is what a passive costs from the start of the ascendancy, including the small passives on the way. Choose one to see its route. Routes can share passives, so two together may cost less than their sum.</p>
    </div>
  );
}
