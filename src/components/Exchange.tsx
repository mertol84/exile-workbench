import { useState } from 'preact/hooks';
import { show, usePrices } from '../lib/prices';
import { wholeRatio } from '../lib/economy';
import { findName, ItemNames, LeaguePicker, NumberInput, PriceStatus } from './Shared';

export default function Exchange() {
  const p = usePrices();
  const [have, setHave] = useState('Divine Orb'), [want, setWant] = useState('Chaos Orb'), [amount, setAmount] = useState(1);
  const [give, setGive] = useState(0), [get, setGet] = useState(0), [max, setMax] = useState(50);
  const a = findName(p, have), b = findName(p, want), pa = a && p.prices.get(a), pb = b && p.prices.get(b);
  const rate = pa && pb ? pa / pb : null, ratio = rate && wholeRatio(rate, max);
  const off = rate && give && get ? (get / give / rate - 1) * 100 : null;
  const box = (label: string, v: string, set: (s: string) => void, ok: boolean) => <label class="field" style="flex:1 1 12rem">{label}<input list="traded" value={v} onInput={(e) => set(e.currentTarget.value)} />{p.data && v && !ok && <span class="error">No price for this name.</span>}</label>;
  return (
    <div class="split">
      <div class="stack" style="gap:1.5rem"><ItemNames p={p} />
        <div class="row" style="align-items:start"><LeaguePicker p={p} />{box('You give', have, setHave, !!a)}{box('You get', want, setWant, !!b)}
          <button style="margin-top:1.55rem" onClick={() => { setHave(want); setWant(have); setGive(get); setGet(give); }}>Swap</button></div>
        <label class="field">Amount you give<NumberInput min={0} step="any" style="width:9rem" value={amount} set={setAmount} /></label>
        {rate && <section class="stack" aria-live="polite">
          <h2>{show(amount)} {a} ≈ {show(amount * rate)} {b}</h2>
          <p>1 {a} is worth {show(rate)} {b}. 1 {b} is worth {show(1 / rate)} {a}.</p></section>}
        <PriceStatus p={p} />
      </div>
      <aside class="panel stack">
        <h2>Whole number ratio</h2>
        <label class="field">Most of either item<NumberInput min={1} max={5000} style="width:9rem" value={max} set={setMax} /></label>
        {rate && <p>{ratio ? <><strong>{ratio[0]} : {ratio[1]}</strong> <span class="muted">({(Math.abs(ratio[1] / ratio[0] / rate - 1) * 100).toFixed(1)}% from the average price)</span></> : 'No ratio fits. Allow a larger amount.'}</p>}
        <h2>Check an offer</h2>
        <div class="row"><label class="field">You give<NumberInput min={0} step="any" style="width:7rem" value={give} set={setGive} /></label><label class="field">You get<NumberInput min={0} step="any" style="width:7rem" value={get} set={setGet} /></label></div>
        {off !== null ? <p role="status">{Math.abs(off) < 0.5 ? 'This matches the average price.' : <span class={off < 0 ? 'error' : undefined}>You get {show(Math.abs(off))}% {off > 0 ? 'more' : 'less'} than the average price.</span>}</p> : <p class="small muted">Enter both sides of an offer to compare it.</p>}
        <p class="small muted">Prices are hourly averages, so live offers will differ. Gold fees are not included.</p>
      </aside>
    </div>
  );
}
