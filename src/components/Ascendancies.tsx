import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { Tree, type TreeData } from '../lib/tree';
import { ascendancies } from '../lib/ascendancy';
import type { SavedCharacter } from '../lib/character';

export default function Ascendancies() {
  const { data, error } = useJson<TreeData>('/data/tree.json'), me = useSaved<SavedCharacter>('character');
  const list = useMemo(() => (data ? ascendancies(new Tree(data)) : []), [data]);
  const [q, setQ] = useState(''), [picked, setPicked] = useState<string | null>(null);
  if (error) return <p class="error">{error}</p>;
  if (!data || me === undefined) return <p class="muted">Loading ascendancies…</p>;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), cls = picked ?? (words.length ? '' : me?.cls ?? data.classes[0].name);
  const shown = list.filter((a) => !cls || a.cls === cls).map((a) => ({ ...a, nodes: a.nodes.filter((n) => { const t = `${n.n} ${n.s.join(' ')}`.toLowerCase(); return words.every((w) => t.includes(w)); }) })).filter((a) => a.nodes.length);
  const count = shown.reduce((n, a) => n + a.nodes.length, 0);
  return (
    <div class="stack" style="gap:1.5rem">
      <div class="row">
        <label class="field" style="flex:1 1 18rem">Search by name or stat<input type="search" value={q} placeholder="For example, minions" onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <label class="field">Class<select value={cls} onChange={(e) => setPicked(e.currentTarget.value)}><option value="">All classes</option>{data.classes.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
      </div>
      <p class="small muted" role="status">{count ? `${count} ${count === 1 ? 'passive' : 'passives'} in ${shown.length} ${shown.length === 1 ? 'ascendancy' : 'ascendancies'}` : 'Nothing matches. Try fewer words, or all classes.'}</p>
      <div class="reviews">{shown.map((a) => <section key={a.id} class="panel stack">
        <div><h2>{a.name}</h2><p class="small muted">{a.cls}{me?.asc === a.name && ', your ascendancy'}</p></div>
        <ul class="bare">{a.nodes.map((n) => <li key={n.id} class="modline"><strong>{n.n}</strong> <span class="small muted">{n.of ? `choice of ${n.of}` : n.needs ? `unlocked by ${n.needs.join(', ')}` : n.cost === 0 ? 'free' : n.cost !== null && `${n.cost} ${n.cost === 1 ? 'point' : 'points'}`}</span>
          {n.s.length ? n.s.map((l, i) => <div key={i} class="small">{l}</div>) : <div class="small muted">The game data has no description for this one.</div>}</li>)}</ul></section>)}</div>
      <p class="small muted">Points are counted from the start of the ascendancy, including the small passives on the way. Routes can share passives, so two together may cost less than their sum.</p>
    </div>
  );
}
