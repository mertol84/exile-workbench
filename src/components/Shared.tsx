import { useEffect, useState } from 'preact/hooks';
import type { Prices } from '../lib/prices';
import { show } from '../lib/prices';
import type { ComponentChildren } from 'preact';
import { url } from '../lib/url';
import { allResists, type ResistState } from '../lib/resist';
import { valueOf, type Counts } from '../lib/economy';

/** Number box that keeps what is typed, such as "0." or "-", until it is a number. Empty counts as 0. */
export function NumberInput({ value, set, label, ...rest }: { value: number; set: (n: number) => void; label?: string; min?: number; max?: number; step?: string; style?: string; id?: string }) {
  const [text, setText] = useState(value ? String(value) : '');
  useEffect(() => { if ((Number(text) || 0) !== value) setText(value ? String(value) : ''); }, [value]);
  const limit = (n: number) => Math.min(rest.max ?? Infinity, Math.max(rest.min ?? -Infinity, n));
  return <input type="number" placeholder="0" aria-label={label} value={text} {...rest}
    onInput={(e) => { setText(e.currentTarget.value); set(limit(Number(e.currentTarget.value) || 0)); }}
    onBlur={() => setText(value ? String(value) : '')} />;
}

export function LeaguePicker({ p }: { p: Prices }) {
  return <label class="field">League<select value={p.league} onChange={(e) => p.setLeague(e.currentTarget.value)}>{p.index?.leagues.map((l) => <option key={l.name}>{l.name}</option>)}</select></label>;
}
export function PriceStatus({ p }: { p: Prices }) {
  if (p.error) return <p class="error" role="alert">{p.error}</p>;
  if (!p.index || !p.data) return <p class="muted small" role="status">Loading prices…</p>;
  return <p class="muted small">{p.league} league prices from {new Date(p.index.updated * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.</p>;
}
/** Suggestions for every ItemInput on the page. Render once. */
export const ItemNames = ({ p }: { p: Prices }) => <datalist id="traded">{p.data?.items.map((i) => <option key={i.n} value={i.n} />)}</datalist>;
export const findName = (p: Prices, text: string) => { const t = text.trim().toLowerCase(); return p.data?.items.find((i) => i.n.toLowerCase() === t)?.n; };

/** A list of traded items with amounts and their value. */
export function Basket({ p, counts, set, empty }: { p: Prices; counts: Counts; set: (c: Counts) => void; empty: string }) {
  const [name, setName] = useState(''), [error, setError] = useState('');
  const { total, missing } = valueOf(counts, p.prices);
  const add = (e: Event) => {
    e.preventDefault();
    const n = findName(p, name);
    if (!n) { setError('Choose an item from the suggestions. Only items on the currency exchange have prices.'); return; }
    set({ ...counts, [n]: (counts[n] ?? 0) + 1 }); setName(''); setError('');
  };
  const rows = Object.entries(counts);
  return <div class="stack">
    <form class="row" onSubmit={add}><label class="field" style="flex:1 1 12rem">Item<input list="traded" value={name} onInput={(e) => { setName(e.currentTarget.value); setError(''); }} /></label><button disabled={!p.data || !name.trim()}>Add item</button></form>
    {error && <p class="error small" role="alert">{error}</p>}
    {rows.length ? <div class="scroll"><table><thead><tr><th>Item</th><th>Amount</th><th class="num">Value</th><th><span class="sr">Remove</span></th></tr></thead>
      <tbody>{rows.map(([n, q]) => <tr key={n}><td>{n}</td><td><NumberInput label={`Amount of ${n}`} min={0} step="any" style="width:6.5rem" value={q} set={(v) => set({ ...counts, [n]: v })} /></td>
        <td class="num">{p.prices.has(n) ? p.money(p.prices.get(n)! * q) : <span class="muted">{p.data ? 'No price' : '…'}</span>}</td>
        <td class="num"><button type="button" class="plain" aria-label={`Remove ${n}`} onClick={() => { const { [n]: _, ...rest } = counts; set(rest); }}>Remove</button></td></tr>)}</tbody>
      <tfoot><tr><th>Total</th><td /><td class="num"><strong>{p.money(total)}</strong></td><td /></tr></tfoot></table></div> : <p class="muted">{empty}</p>}
    {p.data && missing.length > 0 && <p class="small error">Not in the total because nobody traded {missing.length === 1 ? 'it' : 'them'} in this league in the latest hour: {missing.join(', ')}.</p>}
  </div>;
}
/** Four bars filled towards each cap, which is written beside the value so a part-filled bar makes sense. */
export function ResistBars({ state }: { state: ResistState }) {
  return <dl class="resists">{allResists(state).map((o) => <div key={o.r} class={`res-${o.r}`}>
    <dt>{o.r[0].toUpperCase() + o.r.slice(1)}</dt>
    <dd><span class="bar"><span style={{ width: `${Math.max(0, Math.min(100, (o.actual / o.cap) * 100 || 0))}%` }} /></span><span class="num"><strong class={o.actual < 0 ? 'error' : undefined}>{o.actual}</strong><span class="muted"> / {o.cap}%</span></span></dd></div>)}</dl>;
}
/** Shown by tools that need a character when there is none. */
export const NeedCharacter = ({ children }: { children: ComponentChildren }) => <div class="panel stack empty"><p>{children}</p><p><a class="button main" href={url('/character')}>Connect character</a></p></div>;
export { show };
