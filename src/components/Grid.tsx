import '../styles/trade.css';
import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { useStored } from '../lib/store';
import { ItemNames, LeaguePicker, PriceStatus, show } from './Shared';
import { ItemAdd } from './Stash';

const START = ['Divine Orb', 'Exalted Orb', 'Chaos Orb', 'Orb of Annulment', 'Regal Orb'], MOST = 10;
export default function Grid() {
  const p = usePrices(), [list, setList, ready] = useStored<string[]>('currency-grid', START), [pair, setPair] = useState(['', '']);
  if (!ready) return <p class="muted">Loading your table…</p>;
  const a = list.includes(pair[0]) ? pair[0] : list.find((n) => n !== pair[1]) ?? '', b = list.includes(pair[1]) && pair[1] !== a ? pair[1] : list.find((n) => n !== a) ?? '';
  const rate = (x: string, y: string) => { const px = p.prices.get(x), py = p.prices.get(y); return px && py ? px / py : null; };
  const there = rate(a, b), back = rate(b, a), full = list.length >= MOST;
  /** Choosing the item already on the other side turns the pair around. */
  const pick = (side: 0 | 1, n: string) => setPair(side ? [n === a ? b : a, n] : [n, n === b ? a : b]);
  const choose = (side: 0 | 1, label: string) => <label><span class="sr">{label}</span><select class="t-pick" value={side ? b : a} onChange={(e) => pick(side, e.currentTarget.value)}>{list.map((n) => <option key={n}>{n}</option>)}</select></label>;
  return (
    <div class="trade stack"><ItemNames p={p} />
      <div class="t-bar"><LeaguePicker p={p} /><PriceStatus p={p} /></div>
      {list.length > 1 ? <>
        <section class="t-answer" aria-label="Rate between two items">
          <div class="t-says"><span>One</span>{choose(0, 'Item you give')}<span>buys</span>
            <strong class={there ? 't-figure' : 't-figure t-none'} role="status">{there ? show(there) : p.data || p.error ? 'No price' : '…'}{there && <span class="sr"> {b} for one {a}</span>}</strong>{choose(1, 'Item you get')}</div>
          {back && <p>The other way, one {b} buys {show(back)} {a}.</p>}
        </section>
        <section class="stack" aria-labelledby="rates"><h2 id="rates">Every rate</h2>
          <p class="muted">Read across: one of the item on the left buys this many of the item at the top. Choose a rate to see it above.</p>
          <div class="scroll" tabIndex={0} role="group" aria-label="Table of every rate"><table class="t-grid"><thead><tr><th scope="col">One of these buys</th>{list.map((n) => <th key={n} scope="col" class={n === b ? 'num t-on' : 'num'}>{n}</th>)}</tr></thead>
            {/* The two lists above do the same with the keyboard, so up to 90 rates are not tab stops. */}
            <tbody>{list.map((x) => <tr key={x}><th scope="row" class={x === a ? 't-on' : undefined}>{x}</th>{list.map((y) => { const r = rate(x, y); return <td key={y} class="num">{x === y ? <span class="muted">1</span>
              : r ? <button type="button" tabIndex={-1} aria-pressed={x === a && y === b} onClick={() => setPair([x, y])}>{show(r)}</button> : <span class="muted">{p.data ? 'No price' : '…'}</span>}</td>; })}</tr>)}</tbody></table></div>
        </section></> : <div class="t-answer"><h2>{list.length ? `${list[0]} needs something to compare with` : 'The table is empty'}</h2><p>Add {list.length ? 'one more item' : 'at least two items'}, or go back to the usual five currencies.</p><button type="button" class="main" onClick={() => setList(START)}>Show the usual currencies</button></div>}
      <section class="stack t-edit" aria-labelledby="which"><h2 id="which">Items in the table</h2>
        {list.length > 0 && <ul class="bare chips">{list.map((n) => <li key={n}><button type="button" aria-label={`Remove ${n}`} onClick={() => setList(list.filter((x) => x !== n))}>{n} <span class="t-x" aria-hidden="true">×</span></button></li>)}</ul>}
        <ItemAdd p={p} label="Add an item" button="Add to table" main full={full} add={(n) => { if (list.includes(n)) return `${n} is already in the table.`; setList([...list, n]); }} />
        {full && <p class="small" role="status">The table holds {MOST} items. Remove one to add another.</p>}
        {list.length > 1 && <div><button type="button" onClick={() => setList(START)}>Reset to the usual currencies</button></div>}
        <p class="small muted">These are average prices, so real offers will differ. Gold fees are not included. The table is kept in this browser.</p>
      </section>
    </div>
  );
}
