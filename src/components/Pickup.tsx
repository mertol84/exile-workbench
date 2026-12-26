import '../styles/loot.css';
import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { save, useSaved, useStored } from '../lib/store';
import { hourly } from '../lib/market';
import { stackFor, worthStopping } from '../lib/pickup';
import { tidyFilter, type FilterOptions } from '../lib/filter';
import { url } from '../lib/url';
import { LABEL } from './Prices';
import { LeaguePicker, NumberInput, PriceStatus, show } from './Shared';

export default function Pickup() {
  const p = usePrices(), past = useSaved<{ ms: number; profit: number; league: string }[]>('farming-past'), filter = useSaved<FilterOptions>('filter');
  const [s, setS, ready] = useStored('pickup', { rate: 0, seconds: 2 }), [cat, setCat] = useState(''), [q, setQ] = useState(''), [all, setAll] = useState(false), [note, setNote] = useState('');
  if (!ready || past === undefined || filter === undefined) return <p class="muted">Loading your farming rate…</p>;
  const tracked = hourly((past ?? []).filter((x) => x.league === p.league)), mine = s.rate || Math.max(0, tracked ?? 0),
    /** Without a rate of your own the page works through an example: one Divine Orb an hour. */ example = !mine && !!p.data?.divine, rate = mine || (p.data?.divine ?? 0), least = worthStopping(rate, s.seconds), floor = Number(least.toPrecision(2));
  const items = p.data?.items ?? [], cats = [...new Set(items.map((i) => i.c))];
  const found = items.filter((i) => (!cat || i.c === cat) && i.n.toLowerCase().includes(q.trim().toLowerCase())), rows = found.filter((i) => i.p < least).sort((a, b) => b.p - a.p), worth = found.filter((i) => i.p >= least).sort((a, b) => a.p - b.p), below = items.filter((i) => i.p < least).length;
  return (
    <div class="pu">
      <section class="panel pu-head">
        <div class="pu-set">
          <label class="field">Exalted Orbs you earn an hour<NumberInput min={0} step="any" value={s.rate || Number((tracked && tracked > 0 ? tracked : 0).toPrecision(3))} set={(n) => { if (n !== s.rate) { setS({ ...s, rate: n }); setNote(''); } }} /></label>
          <label class="field">Seconds one pickup takes<NumberInput min={0} max={60} step="any" value={s.seconds} set={(seconds) => { setS({ ...s, seconds }); setNote(''); }} /></label>
        </div>
        <div class="pu-answer" aria-live="polite">
          {least > 0 ? <>
            {example && <p class="lf-warn small"><strong>Example:</strong> one Divine Orb an hour. Enter what you earn to see your own answer.</p>}
            <h2><span>Skip anything below</span> <strong>{show(least)} Exalted</strong></h2>
            <p>At {show(rate)} Exalted an hour, {s.seconds === 1 ? 'one second is' : `${s.seconds} seconds are`} worth that much.</p>
            {p.data ? <div><span class="bar"><span style={{ width: `${(below / Math.max(1, items.length)) * 100}%` }} /></span><p><strong>{below}</strong> of {items.length} traded items are not worth the stop on their own.</p></div> : <p>Loading prices…</p>}
            {!example && <div class="row"><button class="main" onClick={() => { const f = tidyFilter(filter); setNote(save('filter', { ...f, prices: { ...f.prices, floor } }) ? 'saved' : 'blocked'); }}>Use this in my loot filter</button></div>}
            {note === 'saved' && <p role="status">Your filter now hides items below {show(floor)} Exalted. <a href={url('/filter')}>Open the loot filter</a></p>}{note === 'blocked' && <p class="error" role="alert">This browser would not save it.</p>}</>
            : <><h2><strong>What to skip</strong></h2><p>{!rate ? p.error ? 'Enter what you earn in an hour to see what is worth stopping for.' : 'Loading prices…' : 'Enter how many seconds one pickup takes you.'}</p></>}
        </div>
        <div class="pu-set pu-more">
          <LeaguePicker p={p} />
          <p class="small muted">{!s.rate && tracked && tracked > 0 ? 'Your hourly rate comes from your saved farming sessions in this league.' : <>Save sessions in the <a href={url('/farming')}>farming tracker</a> to use your real rate.</>} Count the time to walk over, click and later sort or sell it.</p>
        </div>
      </section>
      {least > 0 && p.data && <>
        <div class="row pu-find"><label class="field">Look up an item<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          <label class="field">Type<select value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All</option>{cats.map((c) => <option key={c} value={c}>{LABEL[c] ?? c}</option>)}</select></label></div>
        <div class="pu-lists">
          <section class="stack"><h2>Leave on the ground</h2>
            {rows.length ? <div class="scroll"><table class="tight"><thead><tr><th>Item</th><th class="num">Price in Exalted</th><th class="num">Unless a stack of</th></tr></thead><tbody>{rows.slice(0, all ? Infinity : 15).map((i) => <tr key={i.n}><td>{i.n}</td><td class="num">{show(i.p)}</td><td class="num">{stackFor(i.p, least).toLocaleString('en')}</td></tr>)}</tbody></table></div> : <p>{below ? worth.length ? 'None of the items you looked up.' : 'No items match. Try a shorter name or another type.' : 'Everything on the currency exchange is worth picking up at this rate.'}</p>}
            {!all && rows.length > 15 && <button onClick={() => setAll(true)}>Show all {rows.length}</button>}</section>
          <section class="stack"><h2>Pick up, cheapest first</h2>
            {worth.length ? <><table class="tight"><thead><tr><th>Item</th><th class="num">Price in Exalted</th></tr></thead><tbody>{worth.slice(0, 15).map((i) => <tr key={i.n}><td>{i.n}</td><td class="num">{show(i.p)}</td></tr>)}</tbody></table>{worth.length > 15 && <p class="small muted">And {worth.length - 15} that cost more.</p>}</> : <p>{found.length ? 'None of the items you looked up.' : 'No items match.'}</p>}</section>
        </div></>}
      <div class="stack" style="gap:.3rem"><p class="small muted">Things you need yourself are worth more to you than their price. Only items on the currency exchange are listed.</p><PriceStatus p={p} /></div>
    </div>
  );
}
