import { usePrices } from '../lib/prices';
import { useSaved, useStored } from '../lib/store';
import { valueOf, type Counts } from '../lib/economy';
import { growth } from '../lib/market';
import { url } from '../lib/url';
import { Chart } from './History';
import { LeaguePicker, NumberInput, PriceStatus, show } from './Shared';

/** t: when, in milliseconds. v: worth in Exalted Orbs. d: what a Divine Orb cost then, or null. */
interface Entry { t: number; v: number; d: number | null; league: string }
interface Saved { other: number; unit: 'exalted' | 'divine'; log: Entry[] }
const when = (t: number) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
export default function Wealth() {
  const p = usePrices(), stash = useSaved<Counts>('stash');
  const [s, setS, ready] = useStored<Saved>('wealth', { other: 0, unit: 'exalted', log: [] });
  if (!ready || stash === undefined) return <p class="muted">Loading your log…</p>;
  const inStash = valueOf(stash ?? {}, p.prices).total, now = inStash + s.other;
  const mine = s.log.filter((e) => e.league === p.league).sort((a, b) => a.t - b.t);
  const divine = s.unit === 'divine' && mine.every((e) => e.d), unit = divine ? 'Divine' : 'Exalted';
  const points = mine.map((e) => ({ t: e.t, v: divine ? e.v / e.d! : e.v })), g = growth(points), last = mine[mine.length - 1];
  // A second record within a minute replaces the first, so a double press does not add two.
  const record = () => setS({ ...s, log: [...s.log.filter((e) => !(e.league === p.league && Date.now() - e.t < 60_000)), { t: Date.now(), v: now, d: p.data?.divine ?? null, league: p.league }].slice(-500) });
  const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${show(Math.abs(v))}`;
  return (
    <div class="split">
      <div class="stack" style="gap:2rem">
        <div class="row"><LeaguePicker p={p} />
          <label class="field">Show in<select value={s.unit} onChange={(e) => setS({ ...s, unit: e.currentTarget.value as Saved['unit'] })}><option value="exalted">Exalted Orbs</option><option value="divine">Divine Orbs</option></select></label></div>
        {s.unit === 'divine' && !divine && mine.length > 0 && <p class="error">Divine Orbs had no price when some of these were recorded, so they are shown in Exalted Orbs.</p>}
        {!mine.length ? <p class="muted">Nothing recorded in this league yet. Record what you have now, then come back after you play.</p> : <>
          {points.length > 1 && g && <section class="stack"><h2>{g.change === 0 ? 'No change' : `${signed(g.change)} ${unit}`} since {new Date(mine[0].t).toLocaleDateString([], { day: 'numeric', month: 'short' })}</h2>
            <Chart points={points.map((q) => ({ t: q.t / 1000, v: q.v }))} from={mine[0].t / 1000} to={last.t / 1000} unit={unit} label={`What you had at each record, in ${unit} Orbs, from ${show(points[0].v)} to ${show(points[points.length - 1].v)}. Use the left and right arrow keys to read each point.`} />
            <p>{g.percent !== null && g.change !== 0 && `That is ${Math.abs(g.percent) >= 1000 ? 'more than 1,000' : show(Math.abs(g.percent))}% ${g.change > 0 ? 'more' : 'less'} than you started with. `}{g.perDay !== null && `It comes to ${signed(g.perDay)} ${unit} a day.`}</p></section>}
          <section class="stack"><h2>Records</h2><div class="scroll"><table>
            <thead><tr><th>When</th><th class="num">Worth</th><th class="num">Change</th><th><span class="sr">Remove</span></th></tr></thead>
            <tbody>{[...mine].reverse().map((e, i, list) => { const at = points[mine.length - 1 - i].v, before = list[i + 1] && points[mine.length - 2 - i].v; return (
              <tr key={e.t}><td>{when(e.t)}</td><td class="num">{show(at)} {unit}</td>
                <td class={before === undefined || at === before ? 'num muted' : at > before ? 'num up' : 'num down'}>{before === undefined ? 'First record' : signed(at - before)}</td>
                <td class="num"><button class="plain" aria-label={`Remove the record from ${when(e.t)}`} onClick={() => setS({ ...s, log: s.log.filter((x) => x !== e) })}>Remove</button></td></tr>); })}</tbody></table></div></section></>}
        <PriceStatus p={p} />
      </div>
      <aside class="panel stack sticky">
        <h2>{p.data ? p.money(now) : 'What you have'}</h2>
        <table class="tight"><tbody><tr><td><a href={url('/stash')}>Stash list</a></td><td class="num">{p.data ? p.money(inStash) : '…'}</td></tr></tbody></table>
        <label class="field">Everything else, such as gear you could sell (Exalted)<NumberInput min={0} step="any" value={s.other} set={(other) => setS({ ...s, other })} /></label>
        <button class="main" disabled={!p.data} onClick={record}>Record this</button>
        {last && <p class="small muted" role="status">Last recorded {when(last.t)}.</p>}
        <p class="small muted">Each record keeps the value at that day’s prices, so the log shows what you had then. A rise can come from prices as well as from loot. The log is kept in this browser.</p>
      </aside>
    </div>
  );
}
