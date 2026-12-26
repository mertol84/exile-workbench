import { useState } from 'preact/hooks';
import { show, usePrices } from '../lib/prices';
import { movers } from '../lib/economy';
import { LABEL, Spark } from './Prices';
import { LeaguePicker, PriceStatus } from './Shared';

export default function Movers() {
  const p = usePrices(), [back, setBack] = useState(24), [min, setMin] = useState(10000);
  const list = p.data && p.index ? movers(p.data.items.filter((i) => i.n !== 'Exalted Orb'), p.index.hours, back, min) : [];
  const Table = ({ title, rows }: { title: string; rows: typeof list }) => <section class="stack"><h2>{title}</h2>{rows.length ? <div class="scroll"><table>
    <thead><tr><th>Item</th><th class="num">Change</th><th class="num">Price now</th><th>7 days</th></tr></thead>
    <tbody>{rows.slice(0, 15).map(({ item, was, change }) => <tr key={item.n + item.c}><td>{item.n}<div class="small muted">{LABEL[item.c] ?? item.c}</div></td><td class={change > 0 ? 'num up' : 'num down'}><strong>{change > 0 ? '+' : ''}{show(change)}%</strong></td><td class="num">{p.money(item.p)}<div class="small muted">was {p.money(was)}</div></td><td><Spark h={item.h} /></td></tr>)}</tbody></table></div> : <p class="muted">Nothing here. Try a lower trade minimum.</p>}</section>;
  return (
    <div class="stack" style="gap:2rem">
      <div class="row"><LeaguePicker p={p} />
        <label class="field">Compared with<select value={back} onChange={(e) => setBack(Number(e.currentTarget.value))}><option value={24}>1 day ago</option><option value={72}>3 days ago</option><option value={168}>7 days ago</option></select></label>
        <label class="field">Traded in the last hour<select value={min} onChange={(e) => setMin(Number(e.currentTarget.value))}><option value={0}>Any amount</option><option value={1000}>1,000+ Exalted</option><option value={10000}>10,000+ Exalted</option><option value={100000}>100,000+ Exalted</option></select></label></div>
      <PriceStatus p={p} />
      {p.data && <div class="two"><Table title="Rising" rows={list.filter((m) => m.change > 0)} /><Table title="Falling" rows={list.filter((m) => m.change < 0)} /></div>}
      <p class="small muted">Prices are measured in Exalted Orbs, so everything seems to rise when Exalted Orbs lose value. Each price is an average over one hour, so a few odd trades can cause a spike. Past movement does not predict what comes next.</p>
    </div>
  );
}
