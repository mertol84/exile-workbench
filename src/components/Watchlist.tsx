import '../styles/trade.css';
import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { useStored } from '../lib/store';
import { ItemNames, LeaguePicker, NumberInput, PriceStatus, show } from './Shared';
import { ItemAdd } from './Stash';

interface Watch { n: string; when: 'below' | 'above'; at: number }

/** The week's prices with the target across them. The target is left out when it is too far away to draw to scale. */
function Week({ h, at }: { h: (number | null)[]; at: number }) {
  const pts = h.flatMap((v, i) => (v === null ? [] : [[i, v] as const]));
  if (pts.length < 2) return <span class="muted small">Too few trades this week for a chart</span>;
  const lo = Math.min(...pts.map((x) => x[1])), hi = Math.max(...pts.map((x) => x[1])), span = hi - lo || hi * 0.1;
  const near = at > 0 && at > lo - span * 2 && at < hi + span * 2, from = near ? Math.min(lo, at) : lo, to = near ? Math.max(hi, at) : hi;
  const y = (v: number) => (to === from ? 28 : 52 - ((v - from) / (to - from)) * 48).toFixed(1);
  return <><span class="small muted">Past 7 days{near && ', target dashed'}</span><svg class="t-week" viewBox="0 0 220 56" preserveAspectRatio="none" role="img" aria-label={`Between ${show(lo)} and ${show(hi)} Exalted this week${near ? `. The dashed line is your target, ${show(at)}` : ''}`}>
    {near && <path d={`M0 ${y(at)}H220`} stroke="var(--rare)" stroke-dasharray="5 4" />}
    <path d={pts.map(([i, v], n) => `${n ? 'L' : 'M'}${((i / (h.length - 1)) * 220).toFixed(1)} ${y(v)}`).join('')} stroke="var(--verdigris)" /></svg></>;
}

export default function Watchlist() {
  const p = usePrices(), [list, setList, ready] = useStored<Watch[]>('watchlist', []), [gone, setGone] = useState<[Watch, number] | null>(null);
  const add = (n: string) => {
    if (list.some((w) => w.n === n)) return `${n} is already on your list.`;
    setList([...list, { n, when: 'below', at: Number((p.prices.get(n)! * 0.9).toPrecision(3)) }]);
  };
  const edit = (n: string, c: Partial<Watch>) => setList(list.map((w) => (w.n === n ? { ...w, ...c } : w)));
  const rows = list.map((w) => { const item = p.data?.items.find((i) => i.n === w.n); return { w, item, away: item && w.at > 0 ? Math.abs((w.at / item.p - 1) * 100) : null, hit: !!item && w.at > 0 && (w.when === 'below' ? item.p <= w.at : item.p >= w.at) }; });
  const hits = rows.filter((r) => r.hit), next = rows.filter((r) => !r.hit && r.away !== null).sort((x, y) => x.away! - y.away!)[0];
  const pct = (n: number) => (n < 1 ? 'less than 1%' : `${n.toFixed(0)}%`);
  if (!ready) return <p class="muted">Loading your list…</p>;
  const form = <ItemAdd p={p} label="Item to follow" button="Watch item" main add={add} />;
  return (
    <div class="trade stack"><ItemNames p={p} />
      <div class="t-bar"><LeaguePicker p={p} /><PriceStatus p={p} /></div>
      <div class="t-top">
        <section class="t-answer" aria-label="Your targets">
          {list.length ? <div role="status">{!p.data ? <p class="muted">{p.error ? 'Your targets cannot be checked without prices.' : 'Checking your targets…'}</p> : <>
            <strong class={hits.length ? 't-figure' : 't-figure t-none'}>{hits.length} of {list.length} <small>{list.length === 1 ? 'target' : 'targets'} reached</small></strong>
            {hits.length > 0 ? <p>{new Intl.ListFormat('en').format(hits.map((r) => r.w.n))} {hits.length === 1 ? 'has' : 'have'} reached your target.</p> : next && <p>{list.length > 1 ? 'The closest is ' : ''}{next.w.n}{list.length > 1 ? ',' : ' is'} {pct(next.away!)} away.</p>}</>}</div>
            : <><h2>What are you waiting for?</h2><p>Watch an item and set the price you want. The first target is set 10% below the current price.</p>
              {p.data && <div class="stack" style="gap:.5rem"><span class="small muted" id="most">Most traded right now</span><div class="chips" role="group" aria-labelledby="most">{[...p.data.items].filter((i) => i.n !== 'Exalted Orb').sort((x, y) => y.v - x.v).slice(0, 5).map((i) => <button key={i.n} type="button" aria-label={`Watch ${i.n}`} onClick={() => add(i.n)}>{i.n}</button>)}</div></div>}</>}
        </section>
        <section class="panel stack" aria-label="Watch another item">{form}<p class="small muted">Targets are checked when you open this page. It does not send alerts. The list is kept in this browser.</p></section>
      </div>
      <div><div role="status">{gone && !list.some((w) => w.n === gone[0].n) && <p>Removed {gone[0].n}. <button type="button" class="plain" onClick={() => { setList([...list.slice(0, gone[1]), gone[0], ...list.slice(gone[1])]); setGone(null); }}>Undo</button></p>}</div>
      {list.length > 0 && <ul class="bare t-watch">{rows.map(({ w, item, away, hit }, i) => <li key={w.n} class={hit ? 't-hit' : undefined}>
        <div class="t-name"><h2>{w.n}</h2><p class={hit ? 'differs' : 'muted'}>{hit ? <><strong>Reached.</strong> {Math.abs(item!.p / w.at - 1) < 0.005 ? 'The price is at your target.' : `The price is ${pct(Math.abs(item!.p / w.at - 1) * 100)} ${item!.p < w.at ? 'below' : 'above'} your target.`}</>
          : away !== null ? `Has to ${w.when === 'below' ? 'fall' : 'rise'} ${pct(away)} to reach your target.` : item ? 'Set a target above 0.' : p.data ? 'Nobody traded it in this league in the latest hour.' : 'Loading price…'}</p></div>
        <div class="t-now"><span class="small muted">Price now</span><span><strong>{item ? show(item.p) : p.data ? 'No price' : '…'}</strong>{item && ' Exalted'}</span></div>
        <div class="t-chart">{item && <Week h={item.h} at={w.at} />}</div>
        <div class="t-target"><div class="group" role="group" aria-label={`Direction for ${w.n}`}>{(['below', 'above'] as const).map((d) => <button key={d} type="button" aria-pressed={w.when === d} onClick={() => edit(w.n, { when: d })}>{d === 'below' ? 'Falls to' : 'Rises to'}</button>)}</div>
          <span class="t-unit"><NumberInput label={`Target for ${w.n}, in Exalted Orbs`} min={0} step="any" value={w.at} set={(at) => edit(w.n, { at })} /> Exalted</span></div>
        <button type="button" class="plain t-remove" aria-label={`Stop watching ${w.n}`} onClick={() => { setGone([w, i]); setList(list.filter((x) => x.n !== w.n)); }}>Remove</button></li>)}</ul>}</div>
    </div>
  );
}
