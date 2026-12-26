import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { usePrices } from '../lib/prices';
import { findRunes, joined, KINDS, limitText, SLOT_GROUPS, slotName, type Rune } from '../lib/runes';
import { LeaguePicker, PriceStatus } from './Shared';

const FIRST = 60, KIND = Object.fromEntries(KINDS);
export default function Runes() {
  const { data, error } = useJson<Rune[]>('/data/runes.json'), p = usePrices();
  const [q, setQ] = useState(''), [slot, setSlot] = useState(''), [kind, setKind] = useState(''), [sort, setSort] = useState('name'), [all, setAll] = useState(false);
  const found = useMemo(() => {
    const list = findRunes(data ?? [], { q, slot, kind }), price = (r: Rune) => p.prices.get(r.n);
    // Runes without a price go last either way.
    return sort === 'name' ? list : list.sort((a, b) => { const x = price(a), y = price(b); return x === undefined || y === undefined ? Number(x === undefined) - Number(y === undefined) : sort === 'low' ? x - y : y - x; });
  }, [data, q, slot, kind, sort, p.prices]);
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data) return <p class="muted">Loading runes…</p>;
  const rows = all ? found : found.slice(0, FIRST), change = (set: (v: string) => void) => (e: { currentTarget: { value: string } }) => { set(e.currentTarget.value); setAll(false); };
  return (
    <div class="stack" style="gap:1.5rem">
      <div class="row">
        <label class="field" style="flex:1 1 16rem">Stat or name<input type="search" placeholder="For example, cold resistance" value={q} onInput={change(setQ)} /></label>
        <label class="field">Goes in<select value={slot} onChange={change(setSlot)}><option value="">Any item</option>{SLOT_GROUPS.map(([name, list]) => <optgroup key={name} label={name}>{list.map((s) => <option key={s} value={s}>{slotName(s)}</option>)}</optgroup>)}</select></label>
        <label class="field">Kind<select value={kind} onChange={change(setKind)}><option value="">All kinds</option>{KINDS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
        <label class="field">Order<select value={sort} onChange={change(setSort)}><option value="name">Name</option><option value="low">Cheapest first</option><option value="high">Most expensive first</option></select></label>
        <LeaguePicker p={p} />
      </div>
      <div class="row" style="justify-content:space-between"><p class="small muted" role="status">{found.length ? `${found.length} of ${data.length} socketables${slot ? ` fit a ${slotName(slot).toLowerCase()}`.replace(/a (gloves|boots)$/, '$1') : ' match'}` : 'Nothing matches. Try fewer words, or another item or kind.'}</p><PriceStatus p={p} /></div>
      {rows.length > 0 && <div class="scroll"><table>
        <thead><tr><th>Name</th><th>What it does</th><th class="num">Price</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.n} style="vertical-align:top">
          <td style="min-width:min(10rem,22vw);overflow-wrap:anywhere"><strong>{r.n}</strong><span class="small muted" style="display:block">{[KIND[r.k], r.l && `level ${r.l}`].filter(Boolean).join(', ')}</span>{r.m && <span class="small differs" style="display:block">{limitText(r.m)}</span>}</td>
          <td style="min-width:min(16rem,30vw)"><ul class="bare stack" style="gap:.6rem">{r.o.map((o) => <li key={o.slot}><span class="small muted">{slotName(o.slot)}</span>
            {joined(o.s).map((l, i) => <div key={i}>{l}</div>)}
            {o.b && joined(o.b).map((l, i) => <div key={i} class="suffix"><span class="small">Bonded: </span>{l}</div>)}</li>)}</ul></td>
          <td class="num">{p.prices.has(r.n) ? p.money(p.prices.get(r.n)!) : <span class="muted">{p.data ? 'No price' : p.error ? 'Unknown' : '…'}</span>}</td></tr>)}</tbody></table></div>}
      {rows.length < found.length && <div><button onClick={() => setAll(true)}>Show all {found.length}</button></div>}
      <p class="small muted">Bonded bonuses only work for characters with the Shaman passive Wisdom of the Maji. The item filter also finds runes for wider groups: “Armour” is taken to mean helmets, body armour, gloves, boots, shields and foci. “No price” means nobody traded it on the currency exchange in this league in the latest hour.</p>
    </div>
  );
}
