import { usePrices } from '../lib/prices';
import { useStored } from '../lib/store';
import { chanceWithin, triesFor, valueOf, type Counts } from '../lib/economy';
import { Basket, ItemNames, LeaguePicker, NumberInput, PriceStatus } from './Shared';

export default function Budget() {
  const p = usePrices();
  const [s, setS] = useStored('budget', { chance: 10, start: 0, sale: 0, tries: 10, per: {} as Counts });
  const edit = (c: Partial<typeof s>) => setS({ ...s, ...c });
  const chance = s.chance / 100, each = valueOf(s.per, p.prices).total, cost = (tries: number) => s.start + each * tries;
  const average = chance > 0 ? cost(1 / chance) : null, profit = average !== null && s.sale ? s.sale - average : null;
  const percent = (n: number) => `${(n * 100).toFixed(n > 0.999 && n < 1 ? 2 : 1)}%`;
  const count = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'try' : 'tries'}`;
  return (
    <div class="split">
      <div class="stack" style="gap:2rem"><ItemNames p={p} />
        <div class="row"><LeaguePicker p={p} />
          <label class="field">Chance per try (%)<NumberInput min={0} max={100} step="any" style="width:8rem" value={s.chance} set={(chance) => edit({ chance })} /></label>
          <label class="field">Starting cost (Exalted)<NumberInput min={0} step="any" style="width:9rem" value={s.start} set={(start) => edit({ start })} /></label>
          <label class="field">Sells for (Exalted)<NumberInput min={0} step="any" style="width:9rem" value={s.sale} set={(sale) => edit({ sale })} /></label></div>
        <section class="stack"><h2>Used up on every try</h2><Basket p={p} counts={s.per} set={(per) => edit({ per })} empty="Add the orbs, omens or essences one try uses." /><PriceStatus p={p} /></section>
      </div>
      <aside class="panel stack sticky">
        <h2>What to expect</h2>
        {average === null ? <p class="muted">Enter a chance above 0% to see costs.</p> : <>
          <p>On average it takes {(1 / chance).toLocaleString('en', { maximumFractionDigits: 1 })} tries and costs <strong>{p.money(average)}</strong>.</p>
          {profit !== null && <p>Average {profit >= 0 ? 'profit' : 'loss'}: <strong class={profit < 0 ? 'error' : undefined}>{p.money(Math.abs(profit))}</strong></p>}
          <table><thead><tr><th>Chance to succeed</th><th class="num">Within</th><th class="num">Cost</th></tr></thead>
            <tbody>{[0.5, 0.75, 0.9, 0.99].map((goal) => { const n = triesFor(chance, goal); return <tr key={goal}><td>{goal * 100}%</td><td class="num">{count(n)}</td><td class="num">{p.money(cost(n))}</td></tr>; })}</tbody></table>
          <label class="field">If you stop after this many tries<NumberInput min={0} max={1000000} style="width:8rem" value={s.tries} set={(tries) => edit({ tries })} /></label>
          <p>{percent(chanceWithin(chance, s.tries))} chance to succeed, spending up to {p.money(cost(s.tries))}.</p></>}
        <p class="small muted">The game does not publish modifier chances, so enter your own estimate. Every try is treated as having the same chance.</p>
      </aside>
    </div>
  );
}
