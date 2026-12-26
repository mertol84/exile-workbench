import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { copy, useStored } from '../lib/store';
import { valueOf, type Counts } from '../lib/economy';
import { shareOut } from '../lib/split';
import { Basket, ItemNames, LeaguePicker, PriceStatus } from './Shared';

interface Saved { items: Counts; names: string[] }
export default function Split() {
  const p = usePrices(), [s, setS, ready] = useStored<Saved>('split', { items: {}, names: ['', ''] }), [note, setNote] = useState('');
  if (!ready) return <p class="muted">Loading your split…</p>;
  const names = s.names.map((n, i) => n.trim() || `Player ${i + 1}`), shares = shareOut(s.items, p.prices, names.length);
  const total = valueOf(s.items, p.prices).total, fair = total / names.length, parts = Object.values(s.items).some((q) => q % 1 !== 0);
  const gap = Math.max(...shares.map((x) => x.value)) - Math.min(...shares.map((x) => x.value));
  const list = (items: Counts) => Object.entries(items).map(([n, q]) => `${q.toLocaleString('en')} ${n}`).join(', ');
  const text = shares.map((x, i) => `${names[i]}: ${list(x.items) || 'nothing'}`).join('\n');
  const players = (n: number) => setS({ ...s, names: Array.from({ length: n }, (_, i) => s.names[i] ?? '') });
  return (
    <div class="split"><ItemNames p={p} />
      <div class="stack" style="gap:2rem">
        <div class="row"><LeaguePicker p={p} />
          <label class="field">Players<select value={names.length} onChange={(e) => players(Number(e.currentTarget.value))}>{[2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select></label></div>
        <section class="stack"><h2>What the party found</h2>
          <Basket p={p} counts={s.items} set={(items) => { setS({ ...s, items }); setNote(''); }} empty="Add everything the party is sharing out." />
          {parts && <p class="small error">Only whole items can be handed out, so amounts are rounded down.</p>}</section>
        <PriceStatus p={p} />
      </div>
      <aside class="panel stack sticky" aria-live="polite">
        <h2>{total > 0 ? `${p.money(fair)} each` : 'Each share'}</h2>
        {shares.map((x, i) => <div key={i} class="stack" style="gap:.3rem">
          <div class="row" style="align-items:center;flex-wrap:nowrap"><input aria-label={`Name of player ${i + 1}`} placeholder={`Player ${i + 1}`} maxLength={30} style="flex:1 1 0;min-width:0" value={s.names[i]} onInput={(e) => setS({ ...s, names: s.names.map((n, j) => (j === i ? e.currentTarget.value : n)) })} />
            <strong class="num">{p.data ? p.money(x.value) : '…'}</strong></div>
          <p class="small muted">{list(x.items) || 'Nothing yet'}</p></div>)}
        {total > 0 && <p class="small">{gap < 0.005 * fair ? 'The shares are worth the same.' : `The largest share is worth ${p.money(gap)} more than the smallest. Whole items cannot be shared more evenly than this, so the difference has to be paid back another way.`}</p>}
        <div class="row"><button class="main" disabled={!total} onClick={async () => setNote((await copy(text)) ? 'Copied.' : 'Copying is blocked in this browser. Select the names and items above instead.')}>Copy the split</button>
          <button disabled={!Object.keys(s.items).length} onClick={() => { if (confirm('Remove every item from the list?')) { setS({ ...s, items: {} }); setNote(''); } }}>Clear list</button></div>
        {note && <p class="small" role="status">{note}</p>}
        <p class="small muted">The most valuable items are handed out first, each to whoever has the least so far. Values use average exchange prices from the latest hour, so hand the items over before prices move. The list is kept in this browser.</p>
      </aside>
    </div>
  );
}
