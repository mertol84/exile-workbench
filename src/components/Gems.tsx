import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';

interface Gem { n: string; t: 'active' | 'support' | 'spirit'; r: string[] }
const TYPE = { active: 'Skill', support: 'Support', spirit: 'Spirit' };
export default function Gems() {
  const { data, error } = useJson<Gem[]>('/data/gems.json');
  const [q, setQ] = useState(''), [type, setType] = useState(''), [pick, setPick] = useState('');
  const usedBy = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const g of data ?? []) for (const s of new Set(g.r)) out.set(s, [...(out.get(s) ?? []), g.n]);
    return out;
  }, [data]);
  const names = useMemo(() => new Set(data?.filter((g) => g.t === 'support').map((g) => g.n)), [data]);
  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="muted">Loading gems…</p>;
  const key = (g: Gem) => `${g.t}:${g.n}`, links = (g: Gem) => (g.t === 'support' ? usedBy.get(g.n) ?? [] : [...new Set(g.r)].filter((n) => names.has(n)));
  const rows = data.filter((g) => (!type || g.t === type) && g.n.toLowerCase().includes(q.trim().toLowerCase()));
  const gem = data.find((g) => key(g) === pick), linked = gem ? links(gem) : [];
  const go = (n: string) => { const next = data.find((g) => g.n === n && (gem?.t === 'support' ? g.t !== 'support' : g.t === 'support')); if (next) setPick(key(next)); };
  return (
    <div class="split flip">
      <div class="stack">
        <div class="row"><label class="field">Gem<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          <label class="field">Type<select value={type} onChange={(e) => setType(e.currentTarget.value)}><option value="">All</option>{Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
        <p class="small muted" role="status">{rows.length} {rows.length === 1 ? 'gem' : 'gems'}</p>
        {rows.length ? <ul class="bare gemlist">{rows.map((g) => <li key={key(g)}><button aria-pressed={pick === key(g)} onClick={() => setPick(key(g))}><span>{g.n}</span><span class="small">{TYPE[g.t]}</span></button></li>)}</ul> : <p>No gems match. Try a shorter name or another type.</p>}
      </div>
      <aside class="panel stack sticky" aria-live="polite">
        {gem ? <><h2>{gem.n}</h2><p class="muted">{TYPE[gem.t]}</p>
          <h3>{gem.t === 'support' ? `Recommended for ${linked.length} ${linked.length === 1 ? 'skill' : 'skills'}` : 'Recommended supports'}</h3>
          {linked.length ? <div class="chips">{linked.map((n) => <button key={n} onClick={() => go(n)}>{n}</button>)}</div> : <p class="muted">The game data lists none for this gem.</p>}</>
          : <p class="muted">Choose a skill to see its recommended supports, or a support to see which skills it is recommended for.</p>}
        <p class="small muted">These are the game's own recommendations. Other supports can work too.</p>
      </aside>
    </div>
  );
}
