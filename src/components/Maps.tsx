import '../styles/progress.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AreaFile } from '../lib/areas';
import { blank, countDone, mapGroups, shownMaps, toggleMap, type MapLog } from '../lib/maps';
import { useStored } from '../lib/store';
import { useJson } from '../lib/useJson';

const idOf = (n: string) => `map-${n.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

export default function Maps() {
  const { data, error } = useJson<AreaFile>('/data/areas.json');
  const [all, setAll, ready] = useStored<MapLog[]>('maps', [blank('My character')]);
  const [at, setAt] = useState(0), [hide, setHide] = useState(false), [q, setQ] = useState(''), [naming, setNaming] = useState(false), [last, setLast] = useState('');
  const name = useRef<HTMLInputElement>(null), rename = useRef<HTMLButtonElement>(null), focus = useRef('');
  const groups = useMemo(() => (data ? mapGroups(data.maps) : []), [data]);
  useEffect(() => { if (naming) name.current?.select(); }, [naming]);
  // In the shorter list a ticked map disappears, so the keyboard moves on to the one after it.
  useEffect(() => { if (focus.current) document.getElementById(focus.current)?.focus(); focus.current = ''; });
  useEffect(() => { if (!last) return; const t = setTimeout(() => setLast(''), 10_000); return () => clearTimeout(t); }, [last]);
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!ready || !data) return <p class="muted" role="status">Loading maps…</p>;
  const i = Math.min(at, all.length - 1), me = all[i] ?? blank('My character'), total = data.maps.length, done = countDone(data.maps, me.done);
  const edit = (c: Partial<MapLog>) => setAll(all.length ? all.map((x, n) => (n === i ? { ...x, ...c } : x)) : [{ ...me, ...c }]);
  const shown = groups.map((g) => ({ ...g, rows: shownMaps(g.maps, me.done, q, hide) })), open = shown.flatMap((g) => g.rows);
  const tick = (n: string) => {
    if (hide) { const k = open.findIndex((m) => m.n === n), next = open[k + 1] ?? open[k - 1]; focus.current = next ? idOf(next.n) : 'map-search'; setLast(n); }
    edit({ done: toggleMap(me.done, n) });
  };
  const go = (n: number) => { setAt(n); setLast(''); setNaming(false); };
  return (
    <div class="pr-camp">
      <aside class="panel pr-sheet" aria-label="Character and progress">
        <div class="pr-who">
          <label><span class="sr">Character</span><select class="title" value={i} onChange={(e) => go(Number(e.currentTarget.value))}>{all.map((c, n) => <option key={n} value={n}>{c.name || 'Unnamed'}</option>)}</select></label>
          {naming && <form class="row" onSubmit={(e) => { e.preventDefault(); setNaming(false); rename.current?.focus(); }}><label class="field" style="flex:1 1 9rem">Name<input ref={name} value={me.name} maxLength={40} onInput={(e) => edit({ name: e.currentTarget.value })} /></label><button>Done</button></form>}
          <div class="pr-links">
            <button ref={rename} type="button" class="plain" aria-expanded={naming} onClick={() => setNaming(!naming)}>Rename</button>
            <button type="button" class="plain" onClick={() => { setAll([...all, blank(`Character ${all.length + 1}`)]); go(all.length); setNaming(true); }}>Add character</button>
            {all.length > 1 && <button type="button" class="plain" onClick={() => { if (confirm(`Remove ${me.name || 'this character'} and its maps?`)) { setAll(all.filter((_, n) => n !== i)); go(0); } }}>Remove</button>}</div>
        </div>
        <p class="pr-count" role="status"><strong>{done}</strong> of {total} maps done</p>
        <nav aria-label="Groups of maps"><ul class="pr-acts mp-groups">{groups.map((g) => { const n = countDone(g.maps, me.done); return (
          <li key={g.id}><a href={`#${g.id}`}><span>{g.name}</span><span class="muted">{n} of {g.maps.length}</span>
            <span class="bar" aria-hidden="true"><span style={{ width: `${(n / g.maps.length) * 100}%` }} /></span></a></li>); })}</ul></nav>
      </aside>
      <div class="pr-main">
        <div class="row mp-find">
          <label class="field">Search maps<input id="map-search" type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          <div class="group" role="group" aria-label="Maps shown"><button type="button" aria-pressed={!hide} onClick={() => setHide(false)}>All maps</button><button type="button" aria-pressed={hide} onClick={() => setHide(true)}>Still to do ({total - done})</button></div>
        </div>
        {shown.map((g) => g.rows.length > 0 && <section key={g.id} id={g.id} class="stack mp-group" aria-labelledby={`${g.id}-name`}><h2 id={`${g.id}-name`}>{g.name}</h2>
          <ul class="bare mp-list">{g.rows.map((m) => <li key={m.n}><label><input id={idOf(m.n)} type="checkbox" checked={!!me.done[m.n]} onChange={() => tick(m.n)} />
            <span class={me.done[m.n] ? 'done' : undefined}>{m.n}</span>{(g.id === 'pinnacle' || g.id === 'high') && <span class="small muted">Level {m.l}</span>}</label></li>)}</ul></section>)}
        {!open.length && <p class="muted" role="status">{q.trim() ? `No ${hide ? 'unfinished ' : ''}map matches “${q.trim()}”.` : 'Every map is done.'}</p>}
        <p class="small muted">The list comes from the game data, so it may include a map you cannot reach yet. The groups are made from the level and type of each area. Progress is kept in this browser and is separate from the campaign checklist.</p>
        {/* When the map leaves the screen as it is ticked, this says so and offers a way back for ten seconds. */}
        <div class="pr-toast" role="status">{last && me.done[last] && <p><span>Done: {last}</span> <button type="button" class="plain" onClick={() => { focus.current = idOf(last); edit({ done: toggleMap(me.done, last) }); setLast(''); }}>Undo</button></p>}</div>
      </div>
    </div>
  );
}
