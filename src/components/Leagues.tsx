import { useState } from 'preact/hooks';
import { usePrices, type League } from '../lib/prices';
import { useJson } from '../lib/useJson';
import { sideBySide } from '../lib/pickup';
import { LABEL } from './Prices';
import { LeaguePicker, show } from './Shared';

export default function Leagues() {
  const p = usePrices(), [second, setSecond] = useState(''), [unit, setUnit] = useState<'divine' | 'exalted'>('divine'), [q, setQ] = useState(''), [cat, setCat] = useState(''), [sort, setSort] = useState('trade'), [all, setAll] = useState(false);
  const others = p.index?.leagues.filter((l) => l.name !== p.league) ?? [], other = others.find((l) => l.name === second) ?? others[0];
  const { data: b, error } = useJson<League>(other ? `/data/prices/${other.file}` : null);
  if (p.error || error) return <p class="error">{p.error ?? error}</p>;
  if (!p.index) return <p class="muted">Loading prices…</p>;
  if (!other) return <p>Only one league has enough trades to list right now.</p>;
  const kinds = new Map(p.data?.items.map((i) => [i.n, i.c])), busy = new Map(p.data?.items.map((i) => [i.n, i.v])), base = unit === 'divine' ? 'Divine Orb' : 'Exalted Orb';
  const list = p.data && b ? sideBySide(p.data, b, unit).filter((r) => r.n !== base) : [];
  const rows = list.filter((r) => (!cat || kinds.get(r.n) === cat) && r.n.toLowerCase().includes(q.trim().toLowerCase())).sort((x, y) => (sort === 'gap' ? Math.abs(Math.log(y.ratio)) - Math.abs(Math.log(x.ratio)) : (busy.get(y.n) ?? 0) - (busy.get(x.n) ?? 0)));
  const times = (r: number) => (Math.abs(r - 1) < 0.05 ? 'About the same' : `${show(r > 1 ? r : 1 / r)} times ${r > 1 ? 'more' : 'less'}`);
  return (
    <div class="stack" style="gap:1.75rem">
      <div class="row"><LeaguePicker p={p} />
        <label class="field">Compare with<select value={other.name} onChange={(e) => setSecond(e.currentTarget.value)}>{others.map((l) => <option key={l.name}>{l.name}</option>)}</select></label>
        <label class="field">Priced in<select value={unit} onChange={(e) => setUnit(e.currentTarget.value as typeof unit)}><option value="divine">Divine Orbs</option><option value="exalted">Exalted Orbs</option></select></label>
        <label class="field">Type<select value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All</option>{[...new Set(list.map((r) => kinds.get(r.n)!))].map((c) => <option key={c} value={c}>{LABEL[c] ?? c}</option>)}</select></label>
        <label class="field">Sort by<select value={sort} onChange={(e) => setSort(e.currentTarget.value)}><option value="gap">Biggest difference</option><option value="trade">Most traded</option></select></label>
        <label class="field" style="flex:1 1 10rem">Item<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label></div>
      {!p.data || !b ? <p class="muted">Loading prices…</p> : rows.length ? <><p class="small muted" role="status">{rows.length} items trade in both leagues.</p>
        <div class="scroll"><table><thead><tr><th>Item</th><th class="num">{p.league}</th><th class="num">{other.name}</th><th class="num">In {p.league} it costs</th></tr></thead><tbody>{rows.slice(0, all ? Infinity : 50).map((r) => <tr key={r.n}><td>{r.n}</td><td class="num">{show(r.a)}</td><td class="num">{show(r.b)}</td><td class="num">{times(r.ratio)}</td></tr>)}</tbody></table></div>
        {!all && rows.length > 50 && <button onClick={() => setAll(true)}>Show all {rows.length}</button>}</>
        : <p>{list.length ? 'No items match. Try a shorter name or another type.' : unit === 'divine' && (!p.data.divine || !b.divine) ? 'Divine Orbs have no price in one of these leagues right now. Compare in Exalted Orbs instead.' : 'No item traded in both leagues in the latest hour.'}</p>}
      <p class="small muted">An Exalted Orb is not worth the same in every league, so Divine Orbs are the fairer comparison. Items cannot be moved between most leagues, and quiet leagues have rough prices.</p>
    </div>
  );
}
