import '../styles/prices.css';
import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { usePrices } from '../lib/prices';
import { find, guide, type GuideRow, type Socketable, type Use } from '../lib/currencyGuide';
import { LeaguePicker, PriceStatus } from './Shared';

const LIMIT = 60, items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

export default function CurrencyGuide() {
  const p = usePrices(), { data, error } = useJson<Use[]>('/data/uses.json'), runes = useJson<Socketable[]>('/data/runes.json');
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), [all, setAll] = useState(false), [more, setMore] = useState(false);
  const rows = useMemo(() => guide(data ?? [], runes.data), [data, runes.data]), order = useMemo(() => p.data?.items.map((i) => i.n) ?? [], [p.data]);
  const { priced, rest } = useMemo(() => find(rows, q, cat, order), [rows, q, cat, order]);
  if (error) return <p class="error" role="alert">{error}</p>;
  const waiting = !data || (!p.data && !p.error), typed = q.trim() !== '' || cat !== '';
  /** Without prices there is nothing to sort by, so every item is listed. The same goes when only untraded items match. */
  const open = more || !p.data || !priced.length, list = open ? [...priced, ...rest] : priced, shown = list.slice(0, all ? Infinity : LIMIT);
  const change = (go: () => void) => { go(); setAll(false); setMore(false); };
  const price = (r: GuideRow) => (p.prices.has(r.n) ? p.money(p.prices.get(r.n)!) : <span class="small muted">{p.data ? 'No price' : p.error ? '' : '…'}</span>);
  return (
    <div class="stack px-page">
      <div class="px-find">
        <label class="field px-search">Name or effect<input type="search" placeholder="For example, suffix" value={q} onInput={(e) => { const v = e.currentTarget.value; change(() => setQ(v)); }} /></label>
        <label class="field">Type<select value={cat} onChange={(e) => { const v = e.currentTarget.value; change(() => setCat(v)); }}><option value="">All types</option>{[...new Set(rows.map((r) => r.c))].map((c) => <option key={c}>{c}</option>)}</select></label>
        <LeaguePicker p={p} />
      </div>
      <PriceStatus p={p} />
      {waiting ? <p class="muted px-wait" role="status">Loading items…</p> : <>
        <p class="muted" role="status">{!list.length ? 'No items match. Try fewer words or another type.' : !p.data ? items(list.length) : !priced.length ? `${items(rest.length)}, none of them traded in this league in the latest hour.`
          : `${items(priced.length)} with a price${typed ? '' : ', most traded first'}${more && rest.length ? `, then ${rest.length} without one` : ''}.`}</p>
        {!list.length && <div><button onClick={() => change(() => { setQ(''); setCat(''); })}>Show all items</button></div>}
        {shown.length > 0 && <table class="cg-table"><thead><tr><th>Item</th><th>What it does</th><th class="num">Price</th></tr></thead>
          <tbody>{shown.map((r) => <tr key={r.n}><td><strong>{r.n}</strong><span class="small muted cg-more">{r.c}{r.s && r.s > 1 ? `, stacks to ${r.s.toLocaleString('en')}` : ''}</span></td>
            <td>{r.gives.length > 0 && <ul class="bare">{r.gives.map((g) => <li key={g}>{g}</li>)}</ul>}<p class={r.gives.length ? 'small muted' : undefined}>{r.d}</p></td><td class="num">{price(r)}</td></tr>)}</tbody></table>}
        <div class="row">{!all && list.length > LIMIT && <button class="px-more" onClick={() => setAll(true)}>Show all {list.length}</button>}
          {!open && rest.length > 0 && <button class="px-more" onClick={() => setMore(true)}>Include {rest.length} without a price</button>}</div></>}
      <p class="small muted">Items without a price were not traded on the currency exchange in this league in the latest hour. Some of them are left in the game’s files from the first Path of Exile and cannot be found in this game. Descriptions are the game’s own, and essences, alloys and liquid emotions do not say which modifier they add.</p>
    </div>
  );
}
