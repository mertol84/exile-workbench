import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { useStored } from '../lib/store';
import { Spark } from './Prices';
import { findName, ItemNames, LeaguePicker, NumberInput, PriceStatus, show } from './Shared';

interface Watch { n: string; when: 'below' | 'above'; at: number }
export default function Watchlist() {
  const p = usePrices(), [list, setList, ready] = useStored<Watch[]>('watchlist', []), [name, setName] = useState(''), [error, setError] = useState('');
  const add = (e: Event) => {
    e.preventDefault();
    const n = findName(p, name);
    if (!n) return setError('Choose an item from the suggestions. Only items on the currency exchange have prices.');
    if (list.some((w) => w.n === n)) return setError(`${n} is already on your list.`);
    setList([...list, { n, when: 'below', at: Number((p.prices.get(n)! * 0.9).toPrecision(3)) }]); setName(''); setError('');
  };
  const edit = (n: string, c: Partial<Watch>) => setList(list.map((w) => (w.n === n ? { ...w, ...c } : w)));
  const rows = list.map((w) => { const item = p.data?.items.find((i) => i.n === w.n); return { w, item, hit: !!item && w.at > 0 && (w.when === 'below' ? item.p <= w.at : item.p >= w.at) }; });
  const hits = rows.filter((r) => r.hit);
  if (!ready) return <p class="muted">Loading your list…</p>;
  return (
    <div class="stack" style="gap:1.75rem"><ItemNames p={p} />
      <form class="row" onSubmit={add}><LeaguePicker p={p} /><label class="field" style="flex:1 1 14rem">Item<input list="traded" value={name} onInput={(e) => { setName(e.currentTarget.value); setError(''); }} /></label><button class="main" disabled={!p.data || !name.trim()}>Watch item</button></form>
      {error && <p class="error" role="alert">{error}</p>}
      {hits.length > 0 && <p class="notice" role="status">{hits.length === 1 ? `${hits[0].w.n} has` : `${hits.length} items have`} reached your target.</p>}
      {list.length ? <div class="scroll"><table><thead><tr><th>Item</th><th class="num">Price now</th><th>7 days</th><th>Tell me when it is</th><th>Target (Exalted)</th><th>Status</th><th><span class="sr">Remove</span></th></tr></thead>
        <tbody>{rows.map(({ w, item, hit }) => <tr key={w.n}><td>{w.n}</td><td class="num">{item ? `${show(item.p)} Exalted` : <span class="muted">{p.data ? 'No price' : '…'}</span>}</td><td>{item && <Spark h={item.h} />}</td>
          <td><select aria-label={`Direction for ${w.n}`} value={w.when} onChange={(e) => edit(w.n, { when: e.currentTarget.value as Watch['when'] })}><option value="below">At or below</option><option value="above">At or above</option></select></td>
          <td><NumberInput label={`Target for ${w.n}`} min={0} step="any" style="width:8rem" value={w.at} set={(at) => edit(w.n, { at })} /></td>
          <td>{hit ? <strong class="differs">Reached</strong> : <span class="muted">{item && w.at > 0 ? `${Math.abs((w.at / item.p - 1) * 100).toFixed(0)}% away` : 'Waiting'}</span>}</td>
          <td><button class="plain" aria-label={`Stop watching ${w.n}`} onClick={() => setList(list.filter((x) => x.n !== w.n))}>Remove</button></td></tr>)}</tbody></table></div> : <p class="muted">Add an item to follow its price. The first target is set 10% below the current price.</p>}
      <PriceStatus p={p} />
      <p class="small muted">Targets are checked when you open this page, so it does not send alerts. The list is kept in this browser.</p>
    </div>
  );
}
