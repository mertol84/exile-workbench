import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { useSaved } from '../lib/store';
import type { Counts } from '../lib/economy';
import { stashWeek } from '../lib/stashHistory';
import { url } from '../lib/url';
import { Chart } from './History';
import { Choice, day, percent } from './Prices';
import { Missing } from './Stash';
import { LeaguePicker, PriceStatus, show } from './Shared';
import '../styles/prices.css';
import '../styles/trade.css';

const UNITS = [['Exalted Orb', 'Exalted'], ['Divine Orb', 'Divine']] as const;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${show(Math.abs(n))}`;
const tone = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : undefined);

export default function StashHistory() {
  const p = usePrices(), stash = useSaved<Counts>('stash'), [wanted, setUnit] = useState<string>('Exalted Orb'), [all, setAll] = useState(false);
  const counts = stash ?? {}, names = Object.keys(counts), some = names.some((n) => counts[n] > 0), hours = p.index?.hours ?? [];
  const unit = p.data?.divine ? wanted : 'Exalted Orb', orb = UNITS.find(([n]) => n === unit)![1], other = UNITS.find(([n]) => n !== unit)!;
  const week = p.data && some ? stashWeek(counts, p.data, hours, unit) : null, second = p.data?.divine && some ? stashWeek(counts, p.data, hours, other[0]) : null;
  if (stash === undefined) return <p class="muted" role="status">Loading your stash list…</p>;
  if (!some) return <div class="panel stack empty"><p>{names.length ? 'Every item on your stash list has an amount of 0. Set the amounts in Stash value and come back to see its past week.' : 'Your stash list is empty. Add your currency in Stash value and come back to see what it was worth over the past week.'}</p><p><a class="button main" href={url('/stash')}>Open Stash value</a></p></div>;
  const first = week?.rows[0], most = Math.abs(first?.change ?? 0) || 1, limit = all ? Infinity : 20, filled = week?.rows.filter((r) => r.gaps > 0) ?? [];
  const values = week?.points.map((q) => q.v) ?? [];
  return (
    <div class="trade stack">
      <div class="px-find"><LeaguePicker p={p} />{!!p.data?.divine && <Choice label="Measured in" value={unit} set={setUnit} options={UNITS} />}</div>
      {!p.data || !week ? <PriceStatus p={p} /> : !week.rows.length ? <><p role="status">None of the items on your list have a price in this league right now. Try another league.</p><Missing p={p} names={week.missing} /></> : <>
        <section class="t-answer" aria-labelledby="change"><h2 id="change" class="t-label">Since {day(hours[0])}, the items on your list changed by</h2>
          <div role="status"><strong class={`t-figure ${tone(week.change) ?? ''}`}>{signed(week.change)} <small>{orb}</small></strong>
            <p>{week.percent !== null && `That is ${percent(week.percent)}. `}They were worth {show(week.was)} {orb} and are worth {show(week.now)} now.{second?.percent != null && ` Measured in ${other[1]} Orbs, the change is ${percent(second.percent)}.`}</p>
            {first && week.rows.length > 1 && first.change !== 0 && <p>{first.n} made the biggest difference: {signed(first.change)} {orb}.</p>}</div>
          <Missing p={p} names={week.missing} /></section>
        <Chart points={week.points} from={hours[0]} to={hours[hours.length - 1]} unit={orb} label={`Worth of your stash list in ${orb} Orbs over the past week, between ${show(Math.min(...values))} and ${show(Math.max(...values))}. Use the left and right arrow keys to read each point.`} />
        <section class="stack" aria-labelledby="parts"><h2 id="parts">What made the difference</h2>
          <div class="scroll"><table class="px-moves"><thead><tr><th>Item</th><th>Change ({orb})</th><th class="num">Worth now ({orb})</th></tr></thead>
            <tbody>{week.rows.slice(0, limit).map((r) => <tr key={r.n}><td>{r.n}<div class="small muted">{show(r.q)} on your list</div></td>
              <td class={tone(r.change)}><strong class="num">{signed(r.change)}</strong><span class="px-size" aria-hidden="true"><span style={{ width: `${(Math.abs(r.change) / most) * 100}%` }} /></span></td>
              <td class="num">{show(r.now)}<div class="small muted">was {show(r.was)}</div></td></tr>)}</tbody></table></div>
          {week.rows.length > limit && <button style="justify-self:start" onClick={() => setAll(true)}>Show all {week.rows.length}</button>}
          {week.unitGaps > 0 && <p class="small">{orb} Orbs had no price of their own at {week.unitGaps} of {hours.length} points, so the nearest earlier one is used there. Changes measured in {orb} Orbs are less certain.</p>}
          {filled.length > 0 && <p class="small">Some hours had no trades, so the nearest earlier price is used there, or the first known price at the start of the week: {filled.map((r) => `${r.n} (${r.gaps} of ${hours.length} prices)`).join(', ')}.</p>}</section>
        <PriceStatus p={p} /></>}
      <p class="small"><a href={url('/stash')}>Change the list in Stash value</a></p>
      <p class="small muted">This takes the list you have now and prices it at each point of the week, as if you had held the same items all along. It does not know what you gained or spent. The history has one price every six hours, plus the latest hour, and the chart does not start at zero. When Exalted Orbs lose value, a total measured in them rises even if nothing else changed.</p>
    </div>
  );
}
