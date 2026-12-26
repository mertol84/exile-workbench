import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { rungs } from '../lib/market';
import { LeaguePicker, NumberInput, PriceStatus, show } from './Shared';

export default function Ranks() {
  const p = usePrices(), [kind, setKind] = useState('rune'), [need, setNeed] = useState(3), [least, setLeast] = useState(0);
  const all = rungs(p.data?.items ?? []).filter((r) => r.kind === kind), rows = all.filter((r) => Math.min(r.low.v, r.high.v) >= least)
    .map((r) => ({ ...r, gain: r.high.p - r.low.p * need })).sort((a, b) => a.ratio - b.ratio);
  const signed = (n: number) => `${n < 0 ? '−' : '+'}${p.money(Math.abs(n))}`;
  return (
    <div class="stack" style="gap:1.75rem">
      <div class="row"><LeaguePicker p={p} />
        <label class="field">Type<select value={kind} onChange={(e) => setKind(e.currentTarget.value)}><option value="rune">Runes</option><option value="essence">Essences</option><option value="other">Orbs and others</option></select></label>
        <label class="field">Lower rank items used<NumberInput min={1} max={100} style="width:8rem" value={need} set={(n) => setNeed(Math.max(1, Math.round(n)))} /></label>
        <label class="field">Least traded in the hour (Exalted)<NumberInput min={0} step="any" style="width:9rem" value={least} set={setLeast} /></label></div>
      <p class="notice">Check in game that an item can be combined, and how many it takes, before you buy. This page only compares prices, and the recipes for version 1.0 are not confirmed. When the higher rank is worth far more than the lower ones, it most likely cannot be made from them.</p>
      {p.data && (rows.length ? <div class="scroll"><table><thead><tr><th>Lower rank</th><th class="num">{need} cost</th><th>Higher rank</th><th class="num">One sells for</th><th class="num">Difference</th><th class="num">Worth</th><th class="num">Traded in the hour</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.low.n}><td>{r.low.n}</td><td class="num">{p.money(r.low.p * need)}</td><td>{r.high.n}</td><td class="num">{p.money(r.high.p)}</td><td class="num">{signed(r.gain)}</td><td class="num"><strong>{show(r.ratio)}</strong> lower</td><td class="num">{show(Math.min(r.low.v, r.high.v))}</td></tr>)}</tbody></table></div>
        : <p>{all.length ? 'Nothing traded that much. Lower the amount.' : 'No neighbouring ranks of this type both have a price in this league.'}</p>)}
      <PriceStatus p={p} />
      <p class="small muted">“Worth” is how many of the lower rank cost the same as one of the higher. Traded shows the quieter of the two, in Exalted Orbs. With few trades the price is unreliable. Gold fees are not included.</p>
    </div>
  );
}
