import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { save, useSaved, useStored } from '../lib/store';
import { hourly } from '../lib/market';
import { stackFor, worthStopping } from '../lib/pickup';
import { freshFilter, type FilterOptions } from '../lib/filter';
import { url } from '../lib/url';
import { LABEL } from './Prices';
import { LeaguePicker, NumberInput, PriceStatus, show } from './Shared';

export default function Pickup() {
  const p = usePrices(), past = useSaved<{ ms: number; profit: number; league: string }[]>('farming-past'), filter = useSaved<FilterOptions>('filter');
  const [s, setS, ready] = useStored('pickup', { rate: 0, seconds: 2 }), [cat, setCat] = useState(''), [q, setQ] = useState(''), [all, setAll] = useState(false), [note, setNote] = useState('');
  if (!ready || past === undefined || filter === undefined) return <p class="muted">Loading your farming rate…</p>;
  const tracked = hourly((past ?? []).filter((x) => x.league === p.league)), rate = s.rate || Math.max(0, tracked ?? 0), least = worthStopping(rate, s.seconds), floor = Number(least.toPrecision(2));
  const items = p.data?.items ?? [], cats = [...new Set(items.map((i) => i.c))];
  const rows = items.filter((i) => i.p < least && (!cat || i.c === cat) && i.n.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.p - a.p), below = items.filter((i) => i.p < least).length;
  return (
    <div class="split">
      <div class="stack" style="gap:1.75rem">
        <div class="row"><LeaguePicker p={p} />
          <label class="field">Exalted an hour<NumberInput min={0} step="any" style="width:8.5rem" value={s.rate || Number((tracked && tracked > 0 ? tracked : 0).toPrecision(3))} set={(n) => { if (n !== s.rate) { setS({ ...s, rate: n }); setNote(''); } }} /></label>
          <label class="field">Seconds per pickup<NumberInput min={0} max={60} step="any" style="width:8.5rem" value={s.seconds} set={(seconds) => { setS({ ...s, seconds }); setNote(''); }} /></label></div>
        <p class="small muted">{!s.rate && tracked && tracked > 0 ? 'Your hourly rate comes from your saved farming sessions in this league.' : <>Save sessions in the <a href={url('/farming')}>farming tracker</a> to use your real rate.</>} Count the time to walk over, click and later sort or sell it.</p>
        {least > 0 && p.data && <>
          <div class="row"><label class="field" style="flex:1 1 12rem">Item<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
            <label class="field">Type<select value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All</option>{cats.map((c) => <option key={c} value={c}>{LABEL[c] ?? c}</option>)}</select></label></div>
          {rows.length ? <div class="scroll"><table><thead><tr><th>Leave on the ground</th><th class="num">Price (exalted)</th><th class="num">Unless a stack of</th></tr></thead><tbody>{rows.slice(0, all ? Infinity : 30).map((i) => <tr key={i.n}><td>{i.n}</td><td class="num">{show(i.p)}</td><td class="num">{stackFor(i.p, least).toLocaleString('en')}</td></tr>)}</tbody></table></div> : <p>{below ? 'No items match. Try a shorter name or another type.' : 'Everything on the currency exchange is worth picking up at this rate.'}</p>}
          {!all && rows.length > 30 && <button onClick={() => setAll(true)}>Show all {rows.length}</button>}</>}
        <PriceStatus p={p} />
      </div>
      <aside class="panel stack sticky" aria-live="polite">
        {least > 0 ? <><h2>Skip anything below {show(least)} Exalted</h2><p>{p.data ? `${below} of ${items.length} traded items are not worth the stop on their own.` : 'Loading prices…'}</p>
          <button class="main" onClick={() => { const f = { ...freshFilter(), ...filter }; setNote(save('filter', { ...f, prices: { ...freshFilter().prices, ...f.prices, floor } }) ? 'saved' : 'blocked'); }}>Use this in my loot filter</button>
          {note === 'saved' && <p role="status">Your filter now hides items below {show(floor)} Exalted. <a href={url('/filter')}>Open the loot filter</a></p>}{note === 'blocked' && <p class="error" role="alert">This browser would not save it.</p>}</>
          : <><h2>What to skip</h2><p class="muted">Enter what you earn in an hour to see what is worth stopping for.</p></>}
        <p class="small muted">Things you need yourself are worth more to you than their price. Only items on the currency exchange are listed.</p>
      </aside>
    </div>
  );
}
