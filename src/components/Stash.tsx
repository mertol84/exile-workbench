import '../styles/trade.css';
import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { usePrices, type Prices } from '../lib/prices';
import { useStored } from '../lib/store';
import { parseStack, valueOf, type Counts } from '../lib/economy';
import { findName, ItemNames, LeaguePicker, NumberInput, PriceStatus, show } from './Shared';

/** Box for one more item. `add` returns the reason when it cannot take the item. Also used by the other trade tools. */
export function ItemAdd({ p, label = 'Item', button, main, full, add }: { p: Prices; label?: string; button: string; main?: boolean; full?: boolean; add: (n: string) => string | void }) {
  const [name, setName] = useState(''), [error, setError] = useState('');
  const submit = (e: Event) => {
    e.preventDefault();
    const n = findName(p, name), wrong = n ? add(n) : 'Choose an item from the suggestions. Only items on the currency exchange have prices.';
    setError(wrong || ''); if (!wrong) setName('');
  };
  return <form class="stack" style="gap:.5rem" onSubmit={submit}>
    <div class="t-add"><label class="field">{label}<input list="traded" placeholder="Type a name" value={name} aria-invalid={!!error} onInput={(e) => { setName(e.currentTarget.value); setError(''); }} /></label>
      <button class={main ? 'main' : undefined} disabled={!p.data || !name.trim() || full}>{button}</button></div>
    {error && <p class="error small" role="alert">{error}</p>}
  </form>;
}

/** An amount of Exalted Orbs as the page's main figure, in Divine Orbs when it is large. */
export function Money({ p, ex, tone }: { p: Prices; ex: number; tone?: 'up' | 'down' }) {
  const [n, unit] = p.money(ex).split(' ');
  return <strong class={`t-figure ${tone ?? ''}`}>{n} <small>{unit}</small></strong>;
}

/** Items with amounts, what each is worth, and its share of the total. */
export function ItemList({ p, counts, set, value = 'Value' }: { p: Prices; counts: Counts; set: (c: Counts) => void; value?: string }) {
  const [gone, setGone] = useState<[string, number, number] | null>(null);
  const { total } = valueOf(counts, p.prices), rows = Object.entries(counts);
  const undo = () => { if (!gone) return; const [n, q, at] = gone, rest = rows.filter(([x]) => x !== n); set(Object.fromEntries([...rest.slice(0, at), [n, (counts[n] ?? 0) + q], ...rest.slice(at)])); setGone(null); };
  return <div>
    {rows.length > 0 && <table class="t-list"><thead><tr><th>Item</th><th>Amount</th><th class="num">{value}</th><th><span class="sr">Remove</span></th></tr></thead>
      <tbody>{rows.map(([n, q], at) => { const each = p.prices.get(n), worth = each === undefined ? null : each * q, share = worth && total ? worth / total : 0;
        return <tr key={n}>
          <td class="t-item"><span>{n}</span><span class="small muted">{each !== undefined ? `${p.money(each)} each` : p.data ? 'No trades in the latest hour' : 'Loading price…'}</span></td>
          <td class="t-amount"><NumberInput label={`Amount of ${n}`} min={0} step="any" value={q} set={(v) => set({ ...counts, [n]: v })} /></td>
          <td class="num t-worth">{worth === null ? <span class="muted">{p.data ? 'No price' : '…'}</span> : <>{p.money(worth)}{rows.length > 1 && <span class="t-share small muted"><span class="bar" aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></span>{share > 0 && share < 0.01 ? 'under 1' : Math.round(share * 100)}%</span>}</>}</td>
          <td class="num t-remove"><button type="button" class="plain" aria-label={`Remove ${n}`} onClick={() => { const { [n]: _, ...rest } = counts; set(rest); setGone([n, q, at]); }}>Remove</button></td></tr>; })}</tbody></table>}
    <div role="status">{gone && !(gone[0] in counts) && <p class="small">Removed {gone[0]}. <button type="button" class="plain" onClick={undo}>Undo</button></p>}</div>
  </div>;
}

/** Says which items the figure leaves out. */
export function Missing({ p, names }: { p: Prices; names: string[] }): ComponentChildren {
  return p.data && names.length ? <p class="small error">Not counted, because nobody traded {names.length === 1 ? 'it' : 'them'} in this league in the latest hour: {names.join(', ')}.</p> : null;
}

const EXAMPLE: Counts = { 'Divine Orb': 3, 'Chaos Orb': 40, 'Orb of Annulment': 5, 'Regal Orb': 120, 'Exalted Orb': 85 };
export default function Stash() {
  const p = usePrices(), [mine, setMine, ready] = useStored<Counts>('stash', {}), [note, setNote] = useState('');
  // The example stays out of storage, because the savings goal reads the saved list.
  const [example, setExample] = useState<Counts | null>(null);
  const counts = example ?? mine, names = Object.keys(counts), { total, missing } = valueOf(counts, p.prices), d = p.data;
  const put = (n: string, q: number) => { setExample(null); setMine((c) => ({ ...c, [n]: (c[n] ?? 0) + q })); };
  const paste = (text: string) => {
    const got = parseStack(text), n = got && findName(p, got.n);
    if (!got) return setNote('That is not a copied item. Hover a stack in game and press Ctrl+C.');
    if (!n) return setNote(`${got.n} has no price on the currency exchange right now.`);
    put(n, got.q); setNote(`Added ${got.q} × ${n}.`);
  };
  const top = names.filter((n) => p.prices.has(n)).sort((a, b) => p.prices.get(b)! * counts[b] - p.prices.get(a)! * counts[a])[0];
  const topShare = top && total ? Math.round(((p.prices.get(top)! * counts[top]) / total) * 100) : 0;
  const inDivine = !!d?.divine && total >= d.divine;
  const also = [inDivine ? `${show(total)} Exalted` : d?.divine && `${show(total / d.divine)} Divine`, d?.chaos && `${show(total / d.chaos)} Chaos`].filter(Boolean).join(' or ');
  return (
    <div class="trade stack"><ItemNames p={p} />
      <div class="t-bar"><LeaguePicker p={p} /><PriceStatus p={p} /></div>
      <div class="t-stash">
        <section class="t-answer" aria-labelledby="worth">
          <h2 id="worth" class="t-label">{example ? 'This example stash is worth' : 'Your stash is worth'}</h2>
          <div role="status">{!ready || !d ? <p class="muted">{p.error ? 'The total cannot be worked out without prices.' : 'Loading prices…'}</p> : names.length ? <><Money p={p} ex={total} />
            {total > 0 && <p>{also && `That is ${also}.`}{names.length - missing.length > 1 && topShare > 0 && ` ${top} makes up ${topShare}% of it.`}</p>}</>
            : <><strong class="t-figure t-none">Nothing listed</strong><p>Add an item by name, or paste a stack you copied in game.</p></>}</div>
          <Missing p={p} names={missing} />
          {ready && d && !names.length && <button type="button" onClick={() => { setExample(EXAMPLE); setNote(''); }}>Show an example</button>}
          {example && <div class="row" style="align-items:center"><p class="small muted">These amounts are made up and are not saved.</p><button type="button" onClick={() => setExample(null)}>Close example</button></div>}
        </section>
        <section class="panel stack" aria-labelledby="fill"><h2 id="fill">Add currency</h2>
          <ItemAdd p={p} label="By name" button="Add item" main add={(n) => { put(n, 1); setNote(`Added 1 × ${n}. Set the amount in the list.`); }} />
          <label class="field">From the game: hover a stack, press Ctrl+C and paste it here
            <textarea rows={2} value="" disabled={!d} placeholder="Paste one stack at a time" onPaste={(e) => { e.preventDefault(); paste(e.clipboardData?.getData('text') ?? ''); }} /></label>
          <p class="small" role="status">{note}</p>
        </section>
        {ready && <section class="t-items stack" aria-label="Items in the list">
          {names.length > 0 && <div class="t-head"><h2>{names.length} {names.length === 1 ? 'item' : 'items'}</h2>
            {!example && <button type="button" onClick={() => { if (confirm('Remove every item from the list?')) { setMine({}); setNote(''); } }}>Clear list</button>}</div>}
          <ItemList key={example ? 'example' : 'mine'} p={p} counts={counts} set={example ? setExample : setMine} />
          <p class="small muted">Values use average exchange prices. Selling a large amount at once can bring in less. Your list is kept in this browser.</p>
        </section>}
      </div>
    </div>
  );
}
