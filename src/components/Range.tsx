import { useState } from 'preact/hooks';
import { show, usePrices } from '../lib/prices';
import { ranges } from '../lib/economy';
import { LABEL } from './Prices';
import { LeaguePicker, PriceStatus } from './Shared';

const SORTS = { low: 'Closest to the week’s low', high: 'Closest to the week’s high', steady: 'Steadiest price', swing: 'Biggest swing' };
export default function Range() {
  const p = usePrices(), [sort, setSort] = useState<keyof typeof SORTS>('low'), [min, setMin] = useState(10000), [cat, setCat] = useState(''), [all, setAll] = useState(false);
  const cats = [...new Set(p.data?.items.map((i) => i.c) ?? [])];
  const rows = ranges((p.data?.items ?? []).filter((i) => i.n !== 'Exalted Orb' && (!cat || i.c === cat)), min)
    .sort((a, b) => (sort === 'low' ? a.at - b.at || b.swing - a.swing : sort === 'high' ? b.at - a.at || b.swing - a.swing : sort === 'steady' ? a.swing - b.swing : b.swing - a.swing) || a.item.n.localeCompare(b.item.n));
  return (
    <div class="stack" style="gap:1.75rem">
      <div class="row"><LeaguePicker p={p} />
        <label class="field">Sort by<select value={sort} onChange={(e) => setSort(e.currentTarget.value as keyof typeof SORTS)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label class="field">Category<select value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All</option>{cats.map((c) => <option key={c} value={c}>{LABEL[c] ?? c}</option>)}</select></label>
        <label class="field">Traded in the last hour<select value={min} onChange={(e) => setMin(Number(e.currentTarget.value))}><option value={0}>Any amount</option><option value={1000}>1,000+ Exalted</option><option value={10000}>10,000+ Exalted</option><option value={100000}>100,000+ Exalted</option></select></label></div>
      <PriceStatus p={p} />
      {p.data && (rows.length ? <div class="scroll"><table>
        <thead><tr><th>Item</th><th class="num">Week’s low</th><th>Where the price is now</th><th class="num">Week’s high</th><th class="num">Price now</th><th class="num">Swing</th></tr></thead>
        <tbody>{rows.slice(0, all ? Infinity : 50).map(({ item, low, high, at, swing }) => <tr key={item.n + item.c}><td>{item.n}<div class="small muted">{LABEL[item.c] ?? item.c}</div></td>
          <td class="num">{show(low)}</td>
          <td><span class="where" role="img" aria-label={high > low ? `${Math.round(at * 100)}% of the way from the low to the high` : 'The price did not move'}><span style={{ left: `${at * 100}%` }} /></span></td>
          <td class="num">{show(high)}</td><td class="num"><strong>{p.money(item.p)}</strong></td><td class="num">{swing >= 0.5 ? `${show(swing)}%` : 'None'}</td></tr>)}</tbody></table></div>
        : <p class="muted">Nothing here. Try a lower trade minimum or another category.</p>)}
      {!all && rows.length > 50 && <button onClick={() => setAll(true)}>Show all {rows.length}</button>}
      <p class="small muted">The low and high are the lowest and highest hourly averages of the past week, in Exalted Orbs. Swing is how far the high is above the low. Items that traded in fewer than half of the saved hours are left out. A price near its low can keep falling: past prices do not tell you where it goes next.</p>
    </div>
  );
}
