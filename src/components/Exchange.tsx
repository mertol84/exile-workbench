import '../styles/trade.css';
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
  const off = rate && give && get ? (get / give / rate - 1) * 100 : null, fair = rate ? give * rate : 0, even = off !== null && Math.abs(off) < 0.5;
  const drift = rate && ratio ? (ratio[1] / ratio[0] / rate - 1) * 100 : 0;
  const box = (id: string, label: string, v: string, set: (s: string) => void, ok: boolean) => { const bad = !!p.data && !ok; return <div class="stack" style="gap:.25rem"><label class="field">{label}<input list="traded" value={v} aria-invalid={bad} aria-describedby={bad ? id : undefined} onInput={(e) => set(e.currentTarget.value)} /></label>{bad && <p id={id} class="error small">{v.trim() ? 'No price for this name. Choose one from the suggestions.' : 'Choose an item.'}</p>}</div>; };
  return (
    <div class="trade stack"><ItemNames p={p} />
      <div class="t-bar"><LeaguePicker p={p} /><PriceStatus p={p} /></div>
      <section class="t-swap" aria-label="Convert">
        <div class="t-side"><label class="t-label">You give<NumberInput min={0} step="any" value={amount} set={setAmount} /></label>{box('no-give', 'Item you give', have, setHave, !!a)}</div>
        <button type="button" onClick={() => { setHave(want); setWant(have); setGive(get); setGet(give); }}>Swap</button>
        <div class="t-side t-get"><div><span class="t-label">You get about</span>
          <div role="status">{rate ? <strong class="t-figure">{show(amount * rate)}<span class="sr"> {b} for {show(amount)} {a}</span></strong> : <strong class="t-figure t-none">{p.data || p.error ? 'No price' : 'Loading…'}</strong>}</div></div>
          {box('no-get', 'Item you get', want, setWant, !!b)}</div>
        <p class="t-rates">{rate ? <><span>1 {a} = <strong>{show(rate)}</strong> {b}</span><span>1 {b} = <strong>{show(1 / rate)}</strong> {a}</span></> : <span class="muted">Choose two traded items to see the rate both ways.</span>}</p>
      </section>
      <div class="two t-next">
        <section class="stack" aria-labelledby="offer"><h2 id="offer">Check an offer</h2>
          <div class="t-pair"><label class="field">You give{a ? ` (${a})` : ''}<NumberInput min={0} step="any" value={give} set={setGive} /></label><label class="field">You get{b ? ` (${b})` : ''}<NumberInput min={0} step="any" value={get} set={setGet} /></label></div>
          <div role="status" class="stack">{off !== null && rate ? <>
            <p class={`t-verdict ${even ? '' : off > 0 ? 'up' : 'down'}`}>{even ? 'Matches the average price' : `${show(Math.abs(off))}% ${off > 0 ? 'more' : 'less'} than average`}</p>
            <dl class="t-bars">{([['This offer', get, even ? '' : off > 0 ? 'good' : 'bad'], ['Average price', fair, 'plain']] as const).map(([name, n, tone]) => <div key={name}><dt>{name}</dt><dd>{show(n)} {b}</dd><dd class={`bar ${tone}`} aria-hidden="true"><span style={{ width: `${(n / Math.max(get, fair)) * 100}%` }} /></dd></div>)}</dl></>
            : <p class="muted">Enter both sides of an offer to see how it compares with the average price.</p>}</div>
        </section>
        <section class="stack" aria-labelledby="ratio"><h2 id="ratio">Whole-number ratio</h2>
          <label class="field t-short">Largest amount on either side<NumberInput min={1} max={5000} value={max} set={setMax} /></label>
          <div role="status" class="stack">{rate && (ratio ? <><p class="t-verdict">{ratio[0]} : {ratio[1]}</p>
            <p>Give {ratio[0]} {a} for {ratio[1]} {b}. {Math.abs(drift) < 0.05 ? 'This matches the average price.' : `You get ${Math.abs(drift).toFixed(1)}% ${drift > 0 ? 'more' : 'less'} than the average price.`}</p></> : <p>No ratio fits. Allow a larger amount.</p>)}</div>
          {ratio && <div><button type="button" onClick={() => { setGive(ratio[0]); setGet(ratio[1]); }}>Use as the offer</button></div>}
        </section>
      </div>
      <p class="small muted">Prices are hourly averages, so live offers will differ. Gold fees are not included.</p>
    </div>
  );
}
