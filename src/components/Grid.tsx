import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { useStored } from '../lib/store';
import { findName, ItemNames, LeaguePicker, PriceStatus, show } from './Shared';

const START = ['Divine Orb', 'Exalted Orb', 'Chaos Orb', 'Orb of Annulment', 'Regal Orb'], MOST = 10;
export default function Grid() {
  const p = usePrices(), [list, setList, ready] = useStored<string[]>('currency-grid', START), [text, setText] = useState(''), [error, setError] = useState('');
  if (!ready) return <p class="muted">Loading your table…</p>;
  const add = (e: Event) => {
    e.preventDefault();
    const n = findName(p, text);
    if (!n) return setError('Choose an item from the suggestions. Only items on the currency exchange have prices.');
    if (list.includes(n)) return setError(`${n} is already in the table.`);
    setList([...list, n]); setText(''); setError('');
  };
  return (
    <div class="stack" style="gap:1.75rem"><ItemNames p={p} />
      <form class="row" onSubmit={add}><LeaguePicker p={p} /><label class="field" style="flex:1 1 14rem">Item<input list="traded" value={text} onInput={(e) => { setText(e.currentTarget.value); setError(''); }} /></label><button class="main" disabled={!p.data || !text.trim() || list.length >= MOST}>Add to table</button><button type="button" onClick={() => { setList(START); setError(''); }}>Reset</button></form>
      {error && <p class="error" role="alert">{error}</p>}
      {list.length >= MOST && <p class="small muted">The table holds {MOST} items. Remove one to add another.</p>}
      {list.length ? <div class="scroll"><table class="grid"><thead><tr><th>One of these buys</th>{list.map((n) => <th key={n} class="num">{n}</th>)}<th><span class="sr">Remove</span></th></tr></thead>
        <tbody>{list.map((a) => <tr key={a}><th scope="row">{a}</th>{list.map((b) => { const x = p.prices.get(a), y = p.prices.get(b); return <td key={b} class={a === b ? 'num muted' : 'num'}>{a === b ? '1' : x && y ? show(x / y) : <span class="muted">{p.data ? 'No price' : '…'}</span>}</td>; })}
          <td class="num"><button class="plain" aria-label={`Remove ${a}`} onClick={() => setList(list.filter((n) => n !== a))}>Remove</button></td></tr>)}</tbody></table></div> : <p class="muted">Add at least two items to compare them.</p>}
      <PriceStatus p={p} />
      <p class="small muted">Read across: one of the item on the left buys this many of the item at the top. These are average prices, so real offers and gold fees will differ. The table is kept in this browser.</p>
    </div>
  );
}
