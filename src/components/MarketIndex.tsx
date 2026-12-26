import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { movers } from '../lib/economy';
import { changeSince, countedIn, groupLines, hourBack, indexLine, type Group } from '../lib/marketIndex';
import type { League } from '../lib/prices';
import { Choice, LABEL, percent, Spark, WeekLine } from './Prices';
import { LeaguePicker, PriceStatus } from './Shared';
import '../styles/prices.css';

const SPANS = [[24, '1 day'], [72, '3 days'], [168, '7 days']] as const;
const UNITS = [['Exalted Orb', 'Exalted'], ['Divine Orb', 'Divine']] as const;
const NAMES: Record<string, string> = { all: 'All items', Essence: 'Essences', AtlasCurrency: 'Simulacrum', Breachstone: 'Breachstones', Expedition2Logbooks: 'Expedition logbooks', IncubatorStackable: 'Incubators' };
/** Plain name of a category from kindOf(). */
export const kindName = (k: string) => LABEL[k] ?? NAMES[k] ?? k;

type Line = Group<League['items'][number]>;
const tone = (c: number | null) => (c === null || Math.abs(c) < 0.05 ? 'num' : c > 0 ? 'num up' : 'num down');
const said = (c: number | null) => (c === null ? 'n/a' : Math.abs(c) < 0.05 ? '0%' : percent(c));
const against = (v: number) => said(v - 100);

/** One category: its week as a line and the items that moved the most. */
function Detail({ g, hours, back, span }: { g: Line; hours: number[]; back: number; span: string }) {
  const at = hourBack(hours, back), c = changeSince(g.line, at), moved = movers(g.items, hours, back, 0), up = moved.filter((m) => m.change > 0).length, down = moved.filter((m) => m.change < 0).length;
  return <div class="px-quote">
    <p class="px-price">{c === null ? 'Too few prices to compare' : <><strong class={tone(c)}>{said(c)}</strong> in {span}</>}</p>
    <p>{g.items.length === 1 ? `Only ${g.items[0].n} is counted, so this is its own price.` : `${g.items.length} items counted: ${up} rose and ${down} fell.`}</p>
    <WeekLine h={g.line} hours={hours} text={against} mark={at} was={`${span} ago`} />
    <p class="small muted">The line shows the change since the first price of the week.</p>
    {g.items.length > 1 && moved.length > 0 && <table class="tight"><thead><tr><th>Moved the most</th><th class="num">{span}</th></tr></thead>
      <tbody>{moved.slice(0, 5).map((m) => <tr key={m.item.n}><td>{m.item.n}</td><td class={tone(m.change)}>{said(m.change)}</td></tr>)}</tbody></table>}
  </div>;
}

export default function MarketIndex() {
  const p = usePrices(), [back, setBack] = useState<number>(24), [min, setMin] = useState(1000), [wanted, setUnit] = useState<string>('Exalted Orb'), [picked, setPicked] = useState('all');
  const hours = p.index?.hours ?? [], span = SPANS.find(([h]) => h === back)![1], unit = p.data?.divine ? wanted : 'Exalted Orb';
  const items = (p.data ? (unit === 'Exalted Orb' ? p.data.items : countedIn(p.data.items, unit)) ?? [] : []).filter((i) => i.n !== 'Exalted Orb' && i.n !== unit);
  const at = hourBack(hours, back), counted = items.filter((i) => i.v >= min), order = (g: Line) => changeSince(g.line, at) ?? -Infinity;
  const all: Line = { kind: 'all', items: counted, line: indexLine(counted, hours.length) };
  const lines = [all, ...groupLines(items, hours.length, min).sort((a, b) => (order(b) === order(a) ? 0 : order(b) - order(a)))];
  const open = lines.find((g) => g.kind === picked) ?? all, typical = changeSince(all.line, at), up = lines.slice(1).filter((g) => order(g) >= 0.05).length;
  const orb = UNITS.find(([n]) => n === unit)![1];
  return (
    <div class="stack px-page">
      <div class="px-find"><LeaguePicker p={p} />
        <label class="field">Traded in the last hour<select value={min} onChange={(e) => setMin(Number(e.currentTarget.value))}><option value={0}>Any amount</option><option value={1000}>1,000+ Exalted</option><option value={10000}>10,000+ Exalted</option><option value={100000}>100,000+ Exalted</option></select></label>
        <Choice label="Change over" value={back} set={setBack} options={SPANS} />
        {!!p.data?.divine && <Choice label="Measured in" value={unit} set={setUnit} options={UNITS} />}</div>
      {!p.data || !p.index ? <div class="px-wait"><PriceStatus p={p} /></div> : <>
        <div class="px-finding"><p class="px-lead" role="status">{!counted.length ? 'No items traded that much in the last hour' : typical === null ? `Too few prices to compare over ${span}`
          : <>In {span}, the typical item {Math.abs(typical) < 0.05 ? 'did not move' : <>{typical > 0 ? 'rose' : 'fell'} <strong>{said(Math.abs(typical)).replace('+', '')}</strong></>}</>}</p>
          {counted.length ? <p>Each figure is the middle price change of its category: half of the items did better and half did worse. {up} of {lines.length - 1} categories rose, measured in {orb} Orbs.{unit === 'Exalted Orb' && !!p.data.divine && ' When Exalted Orbs lose value, everything else seems to rise, so check Divine too.'}</p>
            : <p>Try a lower trade minimum.</p>}</div>
        {counted.length > 0 && <div class="px-lookup">
          <aside class="panel sticky" aria-label="Chosen category"><h2 class="px-title">{kindName(open.kind)}</h2><Detail g={open} hours={hours} back={back} span={span} /></aside>
          <div class="scroll"><table class="px-list">
            <thead><tr><th>Category</th>{SPANS.map(([h, name]) => <th key={h} class="num" aria-sort={h === back ? 'descending' : undefined}>{name}</th>)}<th class="px-wide">Trend</th><th class="num px-wide">Items</th></tr></thead>
            <tbody>{lines.map((g) => { const on = g === open; return <Fragment key={g.kind}>
              <tr class={on ? 'on' : undefined} onClick={() => setPicked(g.kind)}><td><button type="button" class="px-name" aria-current={on ? 'true' : undefined}>{kindName(g.kind)}</button></td>
                {SPANS.map(([h]) => { const c = changeSince(g.line, hourBack(hours, h)); return <td key={h} class={tone(c)}>{h === back ? <strong>{said(c)}</strong> : said(c)}</td>; })}
                <td class="px-wide"><span aria-hidden="true"><Spark h={g.line} /></span></td><td class="num px-wide">{g.items.length}</td></tr>
              {on && <tr class="px-inline"><td colSpan={6}><Detail g={g} hours={hours} back={back} span={span} /></td></tr>}</Fragment>; })}</tbody>
          </table></div></div>}
        <PriceStatus p={p} /></>}
      <p class="small muted">Every item counts the same, however much of it trades. A change is left out when fewer than half of the items in a category had a price at that time. Items nobody traded in the latest hour are not counted, and a category with only a few items can jump because of one of them. Essences are listed apart from other currency.</p>
    </div>
  );
}
