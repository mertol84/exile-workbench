import { useState } from 'preact/hooks';
import { usePrices, type League } from '../lib/prices';
import { movers } from '../lib/economy';
import { Choice, LABEL, percent, Spark, WeekLine } from './Prices';
import { LeaguePicker, PriceStatus, show } from './Shared';
import '../styles/prices.css';

const SPANS = [[24, '1 day'], [72, '3 days'], [168, '7 days']] as const;
type Move = { item: League['items'][number]; was: number; change: number };
type Money = (exalted: number) => string;
const size = (m: Move) => Math.abs(Math.log(m.item.p / m.was));

/** The biggest move with its week, then the next ones as a list. */
function Side({ name, rows, money, hours, at, span, most, shown }: { name: string; rows: Move[]; money: Money; hours: number[]; at: number; span: string; most: number; shown: boolean }) {
  const [first, ...rest] = rows, next = rest.slice(0, 14), id = name.toLowerCase();
  return <section class={shown ? 'px-side stack' : 'px-side stack px-off'} aria-labelledby={id}>
    <h2 id={id}>{name}</h2>
    {!first ? <p class="muted">Nothing here. Try a lower trade minimum.</p> : <>
      <div class="panel px-quote"><h3 class="px-title">{first.item.n}</h3><p class="muted">{LABEL[first.item.c] ?? first.item.c}</p>
        <p class="px-price"><strong class={first.change > 0 ? 'num up' : 'num down'}>{percent(first.change)}</strong> in {span}</p>
        <p>{money(first.item.p)} now, was {money(first.was)}</p>
        <WeekLine h={first.item.h} hours={hours} text={money} mark={at} was={`${span} ago`} /></div>
      {next.length > 0 && <div class="scroll"><table class="px-moves"><thead><tr><th>Item</th><th>Change</th><th class="num">Price now</th><th class="px-wide">7 days</th></tr></thead>
        <tbody>{next.map((m) => <tr key={m.item.n + m.item.c}><td>{m.item.n}<div class="small muted">{LABEL[m.item.c] ?? m.item.c}</div></td>
          <td class={m.change > 0 ? 'up' : 'down'}><strong class="num">{percent(m.change)}</strong><span class="px-size" aria-hidden="true"><span style={{ width: `${(size(m) / most) * 100}%` }} /></span></td>
          <td class="num">{money(m.item.p)}<div class="small muted">was {money(m.was)}</div></td><td class="px-wide"><Spark h={m.item.h} /></td></tr>)}</tbody></table></div>}
      {rows.length > 15 && <p class="small muted">The 15 biggest of {rows.length}.</p>}</>}
  </section>;
}

export default function Movers() {
  const p = usePrices(), [back, setBack] = useState<number>(24), [min, setMin] = useState(10000), [side, setSide] = useState<'up' | 'down'>('up');
  const hours = p.index?.hours ?? [], items = p.data?.items ?? [], span = SPANS.find(([h]) => h === back)![1];
  const list = p.data && p.index ? movers(items.filter((i) => i.n !== 'Exalted Orb'), hours, back, min) : [];
  const up = list.filter((m) => m.change > 0), down = list.filter((m) => m.change < 0), same = list.length - up.length - down.length;
  /** The saved hour that movers() compares with. */
  const goal = hours[hours.length - 1] - back * 3600, at = hours.reduce((best, h, i) => (Math.abs(h - goal) < Math.abs(hours[best] - goal) ? i : best), 0);
  const divine = p.data && p.index ? movers(items.filter((i) => i.n === 'Divine Orb'), hours, back, 0)[0] : undefined;
  const most = Math.max(...[...up.slice(0, 15), ...down.slice(0, 15)].map(size), 0) || 1, shared = { money: p.money, hours, at, span, most };
  return (
    <div class="stack px-page">
      <div class="px-find"><LeaguePicker p={p} />
        <label class="field">Traded in the last hour<select value={min} onChange={(e) => setMin(Number(e.currentTarget.value))}><option value={0}>Any amount</option><option value={1000}>1,000+ Exalted</option><option value={10000}>10,000+ Exalted</option><option value={100000}>100,000+ Exalted</option></select></label>
        <Choice label="Change over" value={back} set={setBack} options={SPANS} /></div>
      {!p.data || !p.index ? <div class="px-wait"><PriceStatus p={p} /></div> : <>
        <div class="px-finding"><p class="px-lead" role="status">In {span}, <strong>{up.length}</strong> rose{same > 0 ? ',' : ' and'} <strong>{down.length}</strong> fell{same > 0 && ` and ${same} stayed the same`}</p>
          {divine && <p>One Divine Orb went from {show(divine.was)} to {show(divine.item.p)} Exalted Orbs in that time ({percent(divine.change)}). Prices here are measured in Exalted Orbs, so when those lose value, everything else seems to rise.</p>}</div>
        <Choice class="px-sides" label="Show" value={side} set={setSide} options={[['up', `Rising (${up.length})`], ['down', `Falling (${down.length})`]]} />
        <div class="px-both"><Side name="Rising" rows={up} shown={side === 'up'} {...shared} /><Side name="Falling" rows={down} shown={side === 'down'} {...shared} /></div>
        <PriceStatus p={p} /></>}
      <p class="small muted">Items are ranked by how many times the price multiplied, so a price that doubles and one that halves count the same and get bars of the same length. Each price is an average over one hour, so a few odd trades can cause a spike. Past movement does not predict what comes next.</p>
    </div>
  );
}
