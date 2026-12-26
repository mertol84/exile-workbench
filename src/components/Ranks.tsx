import { useState } from 'preact/hooks';
import { usePrices, type Prices } from '../lib/prices';
import { rungs, type Rung } from '../lib/market';
import { Choice, Lean } from './Prices';
import { LeaguePicker, NumberInput, PriceStatus, show } from './Shared';
import '../styles/prices.css';

const KINDS = [['rune', 'Runes'], ['essence', 'Essences'], ['other', 'Orbs and others']] as const;
type Row = Rung & { gain: number };

function Pairs({ id, title, note, rows, need, p }: { id: string; title: string; note: string; rows: Row[]; need: number; p: Prices }) {
  if (!rows.length) return null;
  return <section class="stack" aria-labelledby={id}><div class="px-head"><h2 id={id}>{title} <span class="muted">({rows.length})</span></h2><p class="muted">{note}</p></div>
    <div class="scroll"><table class="px-cards px-ranks" role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader">What you would buy</th><th role="columnheader">The higher rank costs</th><th role="columnheader" class="num">One higher is worth</th><th role="columnheader" class="num">Traded (Exalted)</th></tr></thead>
      <tbody role="rowgroup">{rows.map((r) => <tr key={r.low.n} role="row">
        <td role="cell"><span class={r.gain < 0 ? 'px-buy best' : 'px-buy'}><span>1 {r.high.n}</span><span class="num">{p.money(r.high.p)}</span></span><span class={r.gain > 0 ? 'px-buy best' : 'px-buy'}><span>{need} {r.low.n}</span><span class="num">{p.money(r.low.p * need)}</span></span></td>
        <td role="cell"><span class="px-gap"><Lean ratio={r.ratio / need} full={10} /><span>{r.gain === 0 ? 'The same' : `${p.money(Math.abs(r.gain))} ${r.gain < 0 ? 'less' : 'more'}`}</span></span></td>
        <td role="cell" class="num" data-label="One higher is worth"><span><strong>{show(r.ratio)}</strong> lower</span></td><td role="cell" class="num" data-label="Traded (Exalted)">{show(Math.min(r.low.v, r.high.v))}</td></tr>)}</tbody></table></div></section>;
}

export default function Ranks() {
  const p = usePrices(), [kind, setKind] = useState<Rung['kind']>('rune'), [need, setNeed] = useState(3), [least, setLeast] = useState(0);
  const all = rungs(p.data?.items ?? []).filter((r) => r.kind === kind), rows: Row[] = all.filter((r) => Math.min(r.low.v, r.high.v) >= least)
    .map((r) => ({ ...r, gain: r.high.p - r.low.p * need })).sort((a, b) => a.ratio - b.ratio);
  const cheap = rows.filter((r) => r.gain < 0), dear = rows.filter((r) => r.gain >= 0);
  return (
    <div class="stack px-page">
      <div class="px-find px-three">
        <Choice label="Type" value={kind} set={setKind} options={KINDS} />
        <LeaguePicker p={p} />
        <label class="field">Lower rank items for one higher<NumberInput min={1} max={100} value={need} set={(n) => setNeed(Math.max(1, Math.round(n)))} /></label>
        <label class="field">Least traded in the hour (Exalted)<NumberInput min={0} step="any" value={least} set={setLeast} /></label></div>
      {!p.data ? <div class="px-wait"><PriceStatus p={p} /></div> : rows.length ? <>
        <div class="px-finding"><p class="px-lead" role="status"><strong>{cheap.length}</strong> of {rows.length} higher ranks {cheap.length === 1 ? 'costs' : 'cost'} less than {need} of the rank below</p>
          <p class="notice">Check in game that an item can be combined, and how many it takes, before you buy. This page only compares prices, and the recipes for version 1.0 are not confirmed.</p></div>
        <Pairs id="higher" title="Buy the higher rank" note={`One costs less than ${need} of the rank below.`} rows={cheap} need={need} p={p} />
        <Pairs id="lower" title={`${need} of the lower rank ${need === 1 ? 'costs' : 'cost'} no more`} note="When the higher rank costs far more, it most likely cannot be made from the lower one." rows={dear} need={need} p={p} />
        <PriceStatus p={p} /></>
        : <div class="panel stack empty"><p>{all.length ? 'Nothing traded that much. Lower the amount.' : 'No neighbouring ranks of this type both have a price in this league.'}</p>{all.length > 0 && <button onClick={() => setLeast(0)}>Show any amount</button>}</div>}
      <p class="small muted">A bar to the left means the higher rank is cheaper, a bar to the right means it is dearer, and a full bar means a tenth of the price or ten times the price, or beyond. “Worth” is how many of the lower rank cost the same as one of the higher. Traded shows the quieter of the two. With few trades the price is unreliable. Gold fees are not included.</p>
    </div>
  );
}
