import '../styles/trade.css';
import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { useStored } from '../lib/store';
import { chanceWithin, triesFor, valueOf, type Counts } from '../lib/economy';
import { ItemNames, LeaguePicker, NumberInput, PriceStatus } from './Shared';
import { ItemAdd, ItemList, Missing, Money } from './Stash';

const EMPTY = { chance: 10, start: 0, sale: 0, tries: 10, per: {} as Counts };
/** Whittling with a Chaos Orb. The chance is only there to show how the page works. */
const EXAMPLE: Counts = { 'Chaos Orb': 1, 'Omen of Whittling': 1 };
export default function Budget() {
  const p = usePrices();
  const [s, setS, ready] = useStored('budget', EMPTY), [example, setExample] = useState(false);
  const edit = (c: Partial<typeof s>) => { setS({ ...s, ...c }); setExample(false); };
  const chance = s.chance / 100, { total: each, missing } = valueOf(s.per, p.prices), cost = (tries: number) => s.start + each * tries;
  const average = chance > 0 ? cost(1 / chance) : null, profit = average !== null && s.sale ? s.sale - average : null;
  const percent = (n: number) => `${(n * 100).toFixed(n > 0.999 && n < 1 ? 2 : 1)}%`;
  const count = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'try' : 'tries'}`;
  const usual = (1 / chance).toLocaleString('en', { maximumFractionDigits: 1 }), items = Object.keys(s.per).length, priced = items > 0 || s.start > 0;
  const fresh = !priced && !s.sale;
  const show = () => {
    const per = Object.fromEntries(Object.entries(EXAMPLE).filter(([n]) => p.prices.has(n))), spend = valueOf(per, p.prices).total * 10;
    setS({ chance: 10, start: Number((spend * 0.1).toPrecision(1)), sale: Number((spend * 1.5).toPrecision(2)), tries: 10, per }); setExample(true);
  };
  // The curve runs to the number of tries that gives a 99% chance.
  const end = Math.max(1, triesFor(chance, 0.99)), within = chanceWithin(chance, s.tries), x = Math.min(1, s.tries / end) * 100;
  const curve = Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${i * 2.5} ${(100 - chanceWithin(chance, (i / 40) * end) * 100).toFixed(2)}`).join('');
  return (
    <div class="trade stack"><ItemNames p={p} />
      <div class="t-bar"><LeaguePicker p={p} /><PriceStatus p={p} /></div>
      <div class="t-budget">
        <section class="t-answer" aria-labelledby="average">
          <h2 id="average" class="t-label">{priced && average !== null ? `Average cost to succeed${p.data && missing.length ? ', not counting every item' : ''}` : 'Average tries to succeed'}</h2>
          <div role="status">{average === null ? <><strong class="t-figure t-none">No chance set</strong><p>Enter a chance above 0% to see costs.</p></>
            : priced && !p.data ? <p class="muted">{p.error ? 'The cost cannot be worked out without prices.' : 'Loading prices…'}</p>
            : priced ? <><Money p={p} ex={average} /><p>{usual} {usual === '1' ? 'try' : 'tries'} on average{items > 0 && `, at ${p.money(each)} each`}{s.start > 0 && `${items > 0 ? ', plus' : ', and only the'} ${p.money(s.start)} ${items > 0 ? 'to start' : 'starting cost so far'}`}.</p></>
            : <><strong class="t-figure">{usual} <small>{usual === '1' ? 'try' : 'tries'}</small></strong><p>Add what one try uses to see what that costs.</p></>}
            {profit !== null && priced && p.data && <p class="t-profit"><span class={`t-verdict ${profit >= 0 ? 'up' : 'down'}`}>{p.money(Math.abs(profit))} {profit >= 0 ? 'profit' : 'loss'}</span> on average, if it sells for {p.money(s.sale)}.</p>}</div>
          <Missing p={p} names={missing} />
          {ready && fresh && p.data && <button type="button" onClick={show}>Try an example</button>}
          {example && !fresh && <p class="small muted">This is an example. The chance, starting cost and sale price are made up.</p>}
        </section>
        <section class="t-recipe stack" aria-labelledby="craft">
          <div class="t-head"><h2 id="craft">Your craft</h2>{ready && !fresh && <button type="button" onClick={() => { if (example || confirm('Clear this craft and start again?')) { setS(EMPTY); setExample(false); } }}>Clear craft</button>}</div>
          <div class="t-fields"><label class="field">Chance per try (%)<NumberInput min={0} max={100} step="any" value={s.chance} set={(chance) => edit({ chance })} /></label>
            <label class="field">Starting cost (Exalted)<NumberInput min={0} step="any" value={s.start} set={(start) => edit({ start })} /></label>
            <label class="field">Sells for (Exalted)<NumberInput min={0} step="any" value={s.sale} set={(sale) => edit({ sale })} /></label></div>
          <p class="small muted">The game does not publish modifier chances, so enter your own estimate.</p>
          <h3>One try uses</h3>
          <ItemAdd p={p} label="Orb, omen or essence" button="Add item" add={(n) => edit({ per: { ...s.per, [n]: (s.per[n] ?? 0) + 1 } })} />
          <ItemList p={p} counts={s.per} set={(per) => edit({ per })} value="Cost" />
          {items > 0 && p.data && <p class="t-sum"><span>One try costs</span><strong>{p.money(each)}</strong></p>}
        </section>
        {average !== null && <section class="panel stack t-odds" aria-labelledby="stop"><h2 id="stop">If you stop early</h2>
          <label class="field t-short">Most tries you will make<NumberInput min={0} max={1000000} value={s.tries} set={(tries) => edit({ tries })} /></label>
          <p role="status"><strong class="t-verdict">{percent(within)}</strong> chance to succeed{priced && p.data && <>, spending up to {p.money(cost(s.tries))}</>}.</p>
          <div class="t-curve" aria-hidden="true"><div><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="t-under" d={`${curve}L100 100L0 100Z`} /><path class="t-line" d={curve} /></svg><i style={{ left: `${x}%`, top: `${100 - within * 100}%` }} /></div><p class="small muted"><span>0 tries</span><span>{count(end)}</span></p></div>
          <table class="tight"><thead><tr><th>Chance to succeed</th><th class="num">Within</th>{priced && <th class="num">Cost</th>}</tr></thead>
            <tbody>{[0.5, 0.75, 0.9, 0.99].map((goal) => { const n = triesFor(chance, goal); return <tr key={goal}><td>{goal * 100}%</td><td class="num">{count(n)}</td>{priced && <td class="num">{p.data ? p.money(cost(n)) : '…'}</td>}</tr>; })}</tbody></table>
          <p class="small muted">Every try is treated as having the same chance.</p>
        </section>}
      </div>
    </div>
  );
}
