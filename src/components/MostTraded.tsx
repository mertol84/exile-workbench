import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { mostTraded } from '../lib/mostTraded';
import { kindName } from './MarketIndex';
import { LeaguePicker, PriceStatus, show } from './Shared';
import '../styles/prices.css';

/** Traded amounts, where 2.4M is easier to compare than every digit. */
const short = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });
const part = (n: number) => (n > 0 && n < 0.001 ? 'under 0.1%' : `${(n * 100).toFixed(n < 0.1 ? 1 : 0)}%`);
const Share = ({ of, most }: { of: number; most: number }) => <>{part(of)}<span class="bar" aria-hidden="true"><span style={{ width: `${(of / most) * 100}%` }} /></span></>;
const count = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

export default function MostTraded() {
  const p = usePrices(), [wanted, setCat] = useState(''), [all, setAll] = useState(false);
  const { total, rows, kinds, half } = mostTraded(p.data?.items ?? []), chosen = kinds.find((k) => k.kind === wanted), cat = chosen?.kind ?? '';
  const listed = cat ? rows.filter((r) => r.kind === cat) : rows, limit = all ? Infinity : 50, most = listed[0] ? (cat ? listed[0].kindShare : listed[0].share) : 1;
  const pick = (k: string) => { setCat(k); setAll(false); };
  return (
    <div class="stack px-page">
      <div class="px-find"><LeaguePicker p={p} />
        <label class="field">Category<select value={cat} onChange={(e) => pick(e.currentTarget.value)}><option value="">All categories</option>{kinds.map((k) => <option key={k.kind} value={k.kind}>{kindName(k.kind)}</option>)}</select></label></div>
      {!p.data ? <div class="px-wait"><PriceStatus p={p} /></div> : !rows.length ? <p role="status">Nothing was traded in this league in the latest hour.</p> : <>
        <div class="px-finding"><p class="px-lead" role="status">{chosen ? <><strong>{chosen.half}</strong> of {count(chosen.count)} {chosen.half === 1 ? 'makes' : 'make'} up half of the trade in {kindName(cat).toLowerCase()}</> : <><strong>{half}</strong> of {count(rows.length)} {half === 1 ? 'makes' : 'make'} up half of all trade</>}</p>
          <p>{chosen ? `Trades worth ${short.format(chosen.v)} Exalted Orbs in the latest hour, ${part(chosen.share)} of everything traded.` : `Trades worth ${short.format(total)} Exalted Orbs in the latest hour.`}</p></div>
        {!cat && <section class="stack" aria-labelledby="kinds"><h2 id="kinds">Categories</h2><div class="scroll"><table>
          <thead><tr><th>Category</th><th class="num">Share of all trade</th><th class="num">Traded (Exalted)</th><th>Busiest item</th><th class="num">Its share of the category</th></tr></thead>
          <tbody>{kinds.map((k) => <tr key={k.kind}><td><button type="button" class="plain" onClick={() => pick(k.kind)}>{kindName(k.kind)}</button><div class="small muted">{count(k.count)}</div></td>
            <td class="num"><Share of={k.share} most={kinds[0].share} /></td><td class="num">{short.format(k.v)}</td><td>{k.top.n}</td><td class="num">{part(k.topShare)}</td></tr>)}</tbody></table></div></section>}
        <section class="stack" aria-labelledby="items"><div class="row" style="align-items:center"><h2 id="items">{cat ? kindName(cat) : 'Items'}</h2>{cat && <button type="button" onClick={() => pick('')}>Show all categories</button>}</div>
          <div class="scroll"><table>
            <thead><tr><th class="num">Place</th><th>Item</th><th class="num">{cat ? 'Share of the category' : 'Share of all trade'}</th><th class="num">Traded (Exalted)</th><th class="num">Price</th></tr></thead>
            <tbody>{listed.slice(0, limit).map((r) => <tr key={r.item.n + r.item.c}><td class="num">{cat ? r.kindRank : r.rank}</td>
              <td>{r.item.n}<div class="small muted">{cat ? `Number ${r.rank} overall` : `Number ${r.kindRank} in ${kindName(r.kind).toLowerCase()}`}</div></td>
              <td class="num"><Share of={cat ? r.kindShare : r.share} most={most} /></td>
              <td class="num">{short.format(r.item.v)}<div class="small muted">about {r.units < 1 ? 'one item' : count(Math.round(r.units)).replace(/^\d+/, (n) => show(Number(n)))}</div></td>
              <td class="num">{p.money(r.item.p)}</td></tr>)}</tbody></table></div>
          {listed.length > limit && <button style="justify-self:start" onClick={() => setAll(true)}>Show all {listed.length}</button>}</section>
        <PriceStatus p={p} /></>}
      <p class="small muted">Traded is the value, in Exalted Orbs, of what changed hands on the currency exchange in the latest full hour. It is one hour, not a day, so the order can change with the time of day. An item is counted when it trades against Exalted, Divine or Chaos Orbs. Divine and Chaos Orbs themselves are only counted when they trade against Exalted Orbs, and Exalted Orbs are not ranked because the other prices are measured in them. The number of items is worked out from the average price.</p>
    </div>
  );
}
