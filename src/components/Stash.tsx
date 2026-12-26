import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { useStored } from '../lib/store';
import { parseStack, type Counts } from '../lib/economy';
import { Basket, findName, ItemNames, LeaguePicker, PriceStatus } from './Shared';

export default function Stash() {
  const p = usePrices(), [counts, setCounts] = useStored<Counts>('stash', {}), [note, setNote] = useState('');
  const paste = (text: string) => {
    const got = parseStack(text), n = got && findName(p, got.n);
    if (!got) return setNote('That is not a copied item. Hover a stack in game and press Ctrl+C.');
    if (!n) return setNote(`${got.n} has no price on the currency exchange right now.`);
    setCounts((c) => ({ ...c, [n]: (c[n] ?? 0) + got.q })); setNote(`Added ${got.q} × ${n}.`);
  };
  return (
    <div class="split">
      <div class="stack"><ItemNames p={p} />
        <div class="row"><LeaguePicker p={p} /></div>
        <Basket p={p} counts={counts} set={setCounts} empty="Add an item by name, or paste a stack copied in game." /><PriceStatus p={p} /></div>
      <aside class="panel stack sticky">
        <h2>Paste a stack</h2>
        <label class="field">Hover a stack in game, press Ctrl+C, and paste here. Repeat for each stack.
          <textarea rows={3} value="" disabled={!p.data} onPaste={(e) => { e.preventDefault(); paste(e.clipboardData?.getData('text') ?? ''); }} /></label>
        {note && <p class="small" role="status">{note}</p>}
        <button disabled={!Object.keys(counts).length} onClick={() => { if (confirm('Remove every item from the list?')) { setCounts({}); setNote(''); } }}>Clear list</button>
        <p class="small muted">Values use average exchange prices. Selling a large amount at once can bring in less. The list is kept in this browser.</p>
      </aside>
    </div>
  );
}
