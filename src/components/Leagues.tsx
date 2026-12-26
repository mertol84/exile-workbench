import { useState } from 'preact/hooks';
import { usePrices, type League } from '../lib/prices';
import { useJson } from '../lib/useJson';
import { sideBySide } from '../lib/pickup';
import { Choice, LABEL, Lean } from './Prices';
import { show } from './Shared';
import '../styles/prices.css';

const near = (ratio: number) => Math.abs(ratio - 1) < 0.05;
/** The first league's price next to the second's, in words. */
const gap = (ratio: number) => { if (near(ratio)) return 'About the same'; if (ratio >= 2) return `${show(ratio)} times as much`;
  const off = Math.round(Math.abs(ratio - 1) * 100); return ratio > 1 ? `${off}% more` : off >= 100 ? 'Over 99% less' : `${off}% less`; };

export default function Leagues() {
  const p = usePrices(), [second, setSecond] = useState(''), [unit, setUnit] = useState<'divine' | 'exalted'>('divine'), [q, setQ] = useState(''), [cat, setCat] = useState(''), [sort, setSort] = useState<'trade' | 'gap'>('trade'), [all, setAll] = useState(false);
  const others = p.index?.leagues.filter((l) => l.name !== p.league) ?? [], other = others.find((l) => l.name === second) ?? others[0];
  const { data: b, error } = useJson<League>(other ? `/data/prices/${other.file}` : null);
  if (p.error || error) return <p class="error" role="alert">{p.error ?? error}</p>;
  if (!p.index) return <p class="muted" role="status">Loading prices…</p>;
  if (!other) return <p>Only one league has enough trades to list right now.</p>;
  const kinds = new Map(p.data?.items.map((i) => [i.n, i.c])), busy = new Map(p.data?.items.map((i) => [i.n, i.v])), base = unit === 'divine' ? 'Divine Orb' : 'Exalted Orb';
  const list = p.data && b ? sideBySide(p.data, b, unit).filter((r) => r.n !== base) : [];
  const rows = list.filter((r) => (!cat || kinds.get(r.n) === cat) && r.n.toLowerCase().includes(q.trim().toLowerCase())).sort((x, y) => (sort === 'gap' ? Math.abs(Math.log(y.ratio)) - Math.abs(Math.log(x.ratio)) : (busy.get(y.n) ?? 0) - (busy.get(x.n) ?? 0)));
  const same = rows.filter((r) => near(r.ratio)).length, more = rows.filter((r) => !near(r.ratio) && r.ratio > 1).length, less = rows.length - same - more;
  const parts = [['less', less, less === 1 ? 'costs less' : 'cost less'], ['same', same, 'about the same'], ['more', more, more === 1 ? 'costs more' : 'cost more']] as const;
  return (
    <div class="stack px-page">
      <div class="px-versus">
        <label><span>League</span><select class="title" value={p.league} onChange={(e) => p.setLeague(e.currentTarget.value)}>{p.index.leagues.map((l) => <option key={l.name}>{l.name}</option>)}</select></label>
        <label><span>Compared with</span><select class="title asc" value={other.name} onChange={(e) => setSecond(e.currentTarget.value)}>{others.map((l) => <option key={l.name}>{l.name}</option>)}</select></label>
      </div>
      <div class="px-find">
        <label class="field px-search">Find an item<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <label class="field">Type<select value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All types</option>{[...new Set(list.map((r) => kinds.get(r.n)!))].map((c) => <option key={c} value={c}>{LABEL[c] ?? c}</option>)}</select></label>
        <label class="field">Sort by<select value={sort} onChange={(e) => setSort(e.currentTarget.value as typeof sort)}><option value="trade">Most traded</option><option value="gap">Biggest difference</option></select></label>
        <Choice label="Priced in" value={unit} set={setUnit} options={[['divine', 'Divine Orbs'], ['exalted', 'Exalted Orbs']]} />
      </div>
      {!p.data || !b ? <p class="muted px-wait" role="status">Loading prices…</p> : rows.length ? <>
        <section class="px-shares"><h2>In {p.league}</h2>
          <div role="status"><dl>{parts.map(([k, n, words]) => <div key={k} class={k}><dt>{words}</dt><dd class="num">{n}</dd></div>)}</dl></div>
          <span class="px-share" aria-hidden="true">{parts.map(([k, n]) => n > 0 && <span key={k} class={k} style={{ flexGrow: n }} />)}</span>
          <p class="small muted">{rows.length === list.length ? `${list.length} items trade in both leagues.` : `${rows.length} of the ${list.length} items that trade in both leagues.`}{p.data.divine && b.divine ? ` One Divine Orb costs ${show(p.data.divine)} Exalted Orbs in ${p.league} and ${show(b.divine)} in ${other.name}.` : ''}</p></section>
        <div class="scroll"><table class="px-cards px-leagues" role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader">Item</th><th role="columnheader">Cost in {p.league}</th><th role="columnheader" class="num">{p.league}</th><th role="columnheader" class="num">{other.name}</th></tr></thead>
          <tbody role="rowgroup">{rows.slice(0, all ? Infinity : 50).map((r) => <tr key={r.n} role="row"><td role="cell">{r.n}</td><td role="cell"><span class="px-gap"><Lean ratio={near(r.ratio) ? 1 : r.ratio} /><span class={near(r.ratio) ? 'muted' : undefined}>{gap(r.ratio)}</span></span></td><td role="cell" class="num" data-label={p.league}>{show(r.a)}</td><td role="cell" class="num" data-label={other.name}>{show(r.b)}</td></tr>)}</tbody></table></div>
        {!all && rows.length > 50 && <button class="px-more" onClick={() => setAll(true)}>Show all {rows.length} items</button>}</>
        : <div class="panel stack empty"><p>{list.length ? 'No items match. Try a shorter name or another type.' : unit === 'divine' && (!p.data.divine || !b.divine) ? 'Divine Orbs have no price in one of these leagues right now. Compare in Exalted Orbs instead.' : 'No item traded in both leagues in the latest hour.'}</p>
          {list.length ? <button onClick={() => { setQ(''); setCat(''); }}>Show all items</button> : unit === 'divine' && <button onClick={() => setUnit('exalted')}>Compare in Exalted Orbs</button>}</div>}
      <p class="small muted">A bar to the left means cheaper, a bar to the right means dearer, and a full bar means a quarter of the price or four times the price, or beyond. An Exalted Orb is not worth the same in every league, so Divine Orbs are the fairer comparison. Items cannot be moved between most leagues, and quiet leagues have rough prices.</p>
    </div>
  );
}
