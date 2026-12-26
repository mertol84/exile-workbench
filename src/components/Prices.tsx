import { useState } from 'preact/hooks';
import { Fragment, type ComponentChildren } from 'preact';
import { show, usePrices, type League, type PriceIndex } from '../lib/prices';
import { LeaguePicker } from './Shared';
import '../styles/prices.css';

export const LABEL: Record<string, string> = {
  StackableCurrency: 'Currency', SoulCore: 'Runes and soul cores', 'Support Skill Gem': 'Support gems', Omen: 'Omens', UncutSkillGemStackable: 'Uncut skill gems',
  UncutReservationGemStackable: 'Uncut spirit gems', UncutSupportGemStackable: 'Uncut support gems', VaultKey: 'Vault keys', PinnacleKeyStackable: 'Pinnacle keys', MapFragment: 'Fragments',
  AtlasCurrency: 'Simulacrum', Breachstone: 'Breachstones', Expedition2Logbooks: 'Expedition logbooks', IncubatorStackable: 'Incubators',
};

type Hours = (number | null)[];
/** Change with its sign, so it reads without colour. */
export const percent = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${show(Math.abs(n))}%`;
export const day = (t: number) => new Date(t * 1000).toLocaleDateString([], { day: 'numeric', month: 'short' });
const traded = (h: Hours) => h.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);

export function Spark({ h }: { h: Hours }) {
  const pts = traded(h);
  if (pts.length < 2) return <span class="muted small">Too few trades</span>;
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const at = pts.map(([i, v]) => [(i / (h.length - 1)) * 114 + 3, hi === lo ? 14 : 25 - ((v - lo) / (hi - lo)) * 22] as const), end = at[at.length - 1];
  return <svg width="120" height="28" role="img" aria-label={`Between ${show(lo)} and ${show(hi)} Exalted Orbs this week`}>
    <path d={at.map(([x, y], n) => `${n ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')} fill="none" stroke="var(--lichen)" stroke-width="1.5" /><circle cx={end[0]} cy={end[1]} r="2.5" fill="var(--bone)" /></svg>;
}

/** The week as a line that fills its box, with the highest and lowest price written at their heights. `mark` is a saved hour to circle, and `was` names it. */
export function WeekLine({ h, hours, text, mark, was }: { h: Hours; hours: number[]; text: (v: number) => string; mark?: number; was?: string }) {
  const pts = traded(h);
  if (pts.length < 2) return <p class="muted small">Too few trades this week to draw a line.</p>;
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1])), from = hours[0], to = hours[hours.length - 1];
  const x = (i: number) => ((hours[i] - from) / (to - from || 1)) * 100, y = (v: number) => (hi === lo ? 50 : (1 - (v - lo) / (hi - lo)) * 100);
  const dot = (i: number, v: number, name: string) => <span class={name} style={{ left: `${x(i)}%`, top: `${y(v)}%` }} />;
  const [i, v] = pts[pts.length - 1], then = mark === undefined ? null : h[mark];
  return <div class="px-week">
    <div class="px-plot" role="img" aria-label={`Between ${text(lo)} and ${text(hi)} from ${day(from)} to ${day(to)}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={pts.map(([n, q], k) => `${k ? 'L' : 'M'}${x(n).toFixed(2)} ${y(q).toFixed(2)}`).join('')} /></svg>
      {then != null && dot(mark!, then, 'px-then')}{dot(i, v, 'px-dot')}</div>
    <div class="px-ends num" aria-hidden="true"><span>{text(hi)}</span>{hi !== lo && <span>{text(lo)}</span>}</div>
    <div class="px-days"><span>{day(from)}</span>{was && <span class="px-key"><i class="px-then" />{was}<i class="px-dot" />now</span>}<span>{day(to)}</span></div>
  </div>;
}

/** A few options as joined buttons, under one label. */
export function Choice<T extends string | number>({ label, value, set, options, class: extra }: { label: string; value: T; set: (v: T) => void; options: readonly (readonly [T, string])[]; class?: string }) {
  return <div class={`px-choice ${extra ?? ''}`} role="group" aria-label={label}><span aria-hidden="true">{label}</span>
    <div class="group">{options.map(([v, name]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => set(v)}>{name}</button>)}</div></div>;
}

/** How far a price is from the one it is compared with. A full side is `full` times the price, or that fraction of it. */
export const Lean = ({ ratio, full = 4 }: { ratio: number; full?: number }) => { const n = Math.max(-1, Math.min(1, Math.log(ratio) / Math.log(full))) * 50;
  return <span class="px-lean" aria-hidden="true"><span class={n > 0 ? 'more' : 'less'} style={{ left: `${Math.min(50, 50 + n)}%`, width: `${Math.abs(n)}%` }} /></span>; };

const UNITS = { exalted: 'Exalted', divine: 'Divine', chaos: 'Chaos' };
type Unit = keyof typeof UNITS;
type Item = League['items'][number];
const change = (h: Hours) => { const f = h.find((v) => v !== null), l = h.at(-1); return f && l ? Math.round((l / f - 1) * 100) || 0 : null; };
const tone = (c: number | null) => (!c ? 'num' : c > 0 ? 'num up' : 'num down');

/** Everything known about one item: its price in each orb, its week and how much of it trades. */
function Quote({ item, d, index, unit, children }: { item: Item; d: League; index: PriceIndex; unit: Unit; children?: ComponentChildren }) {
  const rates: Record<Unit, number | null> = { exalted: 1, divine: d.divine, chaos: d.chaos }, rate = rates[unit] || 1, c = change(item.h), first = index.hours[item.h.findIndex((v) => v !== null)];
  const others = (Object.keys(UNITS) as Unit[]).filter((u) => u !== unit && rates[u]);
  return <div class="px-quote">{children}
    <p class="px-price"><strong class="num">{show(item.p / rate)}</strong> {UNITS[unit]} Orbs</p>
    {others.length > 0 && <p class="muted">Or {others.map((u) => `${show(item.p / rates[u]!)} ${UNITS[u]}`).join(', or ')}</p>}
    <p class="px-since">{c === null ? 'No price change to show for this week' : <>Since {day(first)}: {c === 0 ? 'about the same price' : <><strong class={tone(c)}>{percent(c)}</strong> in Exalted Orbs</>}</>}</p>
    <WeekLine h={item.h} hours={index.hours} text={show} />
    <p class="small muted">Trades worth {show(item.v)} Exalted in the latest hour.</p></div>;
}

/** Traded amounts on the home page, where 2.4M is easier to compare than every digit. */
const short = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });

export default function Prices({ brief = false }: { brief?: boolean }) {
  const p = usePrices(), d = p.data, index = p.index;
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), [wanted, setUnit] = useState<Unit>('exalted'), [all, setAll] = useState(false), [picked, setPicked] = useState('');
  if (p.error) return <p class="error" role="alert">{p.error}</p>;
  if (!index) return <p class="muted" role="status">Loading prices…</p>;
  const units = (['exalted', 'divine', 'chaos'] as const).filter((u) => u === 'exalted' || d?.[u]), unit = units.includes(wanted) ? wanted : 'exalted';
  const rate = (unit === 'exalted' ? 1 : d?.[unit]) || 1, text = q.trim().toLowerCase(), key = (i: Item) => i.n + i.c;
  const cats = [...new Set(d?.items.map((i) => i.c) ?? [])];
  const priced = (d?.items ?? []).filter((i) => i.n !== 'Exalted Orb'), rows = priced.filter((i) => (!cat || i.c === cat) && i.n.toLowerCase().includes(text));
  const taken = new Date(index.updated * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  if (brief) return (
    <div class="stack">
      <p class="muted small">{p.league} league, average trades in the hour ending {taken}.</p>
      {!d ? <p class="muted">Loading prices…</p> : <div class="scroll"><table class="brief">
        <thead><tr><th>Item</th><th class="num">Traded (exalted)</th><th class="num">Price (exalted)</th><th class="num">7 days</th><th class="trend">Trend</th></tr></thead>
        <tbody>{rows.slice(0, 6).map((i) => { const c = change(i.h); return (
          <tr key={key(i)}><td>{i.n}</td><td class="num">{short.format(i.v)}</td><td class="num">{show(i.p)}</td><td class={tone(c)}>{c === null ? 'n/a' : percent(c)}</td><td class="trend"><Spark h={i.h} /></td></tr>); })}</tbody>
      </table></div>}
    </div>
  );
  const limit = all ? Infinity : 100, listed = rows.slice(0, limit);
  /** The item asked for by its full name, or chosen in the list, or the most traded one listed. */
  const open = listed.find((i) => key(i) === picked) ?? listed.find((i) => i.n.toLowerCase() === text) ?? listed[0];
  const filter = (go: () => void) => { go(); setPicked(''); };
  return (
    <div class="stack px-page">
      <div class="px-find">
        <label class="field px-search">Find an item<input type="search" value={q} onInput={(e) => { const v = e.currentTarget.value; filter(() => setQ(v)); }} /></label>
        <LeaguePicker p={p} />
        <label class="field">Type<select value={cat} onChange={(e) => { const v = e.currentTarget.value; filter(() => setCat(v)); }}><option value="">All types</option>{cats.map((c) => <option key={c} value={c}>{LABEL[c] ?? c}</option>)}</select></label>
        <Choice label="Price in" value={unit} set={setUnit} options={units.map((u) => [u, UNITS[u]] as const)} />
      </div>
      {!d ? <p class="muted px-wait" role="status">Loading prices…</p> : <>
        <p class="small muted" role="status">{rows.length === priced.length ? `${show(priced.length)} items` : `${show(rows.length)} of ${show(priced.length)} items`}, most traded first. Average prices for the hour ending {taken}.</p>
        {!open ? <div class="panel stack empty"><p>No items match. Try a shorter name or another type.</p><button onClick={() => filter(() => { setQ(''); setCat(''); })}>Show all items</button></div>
          : <div class="px-lookup">
            <aside class="panel sticky" aria-label="Chosen item"><Quote item={open} d={d} index={index} unit={unit}><h2 class="px-title">{open.n}</h2><p class="muted">{LABEL[open.c] ?? open.c}</p></Quote></aside>
            <div class="stack"><div class="scroll"><table class="px-list">
              <thead><tr><th>Item</th><th class="num">Price ({UNITS[unit]})</th><th class="num">7 days</th><th class="px-wide">Trend</th><th class="num px-wide">Traded in the hour (Exalted)</th></tr></thead>
              <tbody>{listed.map((i) => { const c = change(i.h), on = i === open; return <Fragment key={key(i)}>
                <tr class={on ? 'on' : undefined} onClick={() => setPicked(key(i))}><td><button type="button" class="px-name" aria-current={on ? 'true' : undefined}>{i.n}</button></td><td class="num">{show(i.p / rate)}</td><td class={tone(c)}>{c === null ? 'n/a' : percent(c)}</td><td class="px-wide"><Spark h={i.h} /></td><td class="num px-wide">{show(i.v)}</td></tr>
                {on && <tr class="px-inline"><td colSpan={5}><Quote item={i} d={d} index={index} unit={unit} /></td></tr>}</Fragment>; })}</tbody>
            </table></div>
            {rows.length > limit && <button class="px-more" onClick={() => setAll(true)}>Show all {show(rows.length)} items</button>}</div>
          </div>}
        <p class="sr" role="status">{picked && open ? `${open.n}: ${show(open.p / rate)} ${UNITS[unit]} Orbs` : ''}</p></>}
    </div>
  );
}
