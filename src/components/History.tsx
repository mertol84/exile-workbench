import { useEffect, useRef, useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { rateHistory, summary } from '../lib/market';
import { findName, ItemNames, LeaguePicker, PriceStatus, show } from './Shared';
import '../styles/prices.css';

type Point = { t: number; v: number };
const H = 280, L = 64, R = 14, T = 14, B = 28;
const day = (t: number) => new Date(t * 1000).toLocaleDateString([], { day: 'numeric', month: 'short' });
const hour = (t: number) => new Date(t * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
export function Chart({ points, from, to, label, unit }: { points: Point[]; from: number; to: number; label: string; unit: string }) {
  const [at, setAt] = useState<number | null>(null), [W, setW] = useState(720), box = useRef<HTMLElement>(null);
  // Drawn at its real width, so the text keeps its size on every screen.
  useEffect(() => { const watch = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width)))); watch.observe(box.current!); return () => watch.disconnect(); }, []);
  const lo = Math.min(...points.map((p) => p.v)), hi = Math.max(...points.map((p) => p.v)), pad = (hi - lo || hi) * 0.08, min = lo - pad, max = hi + pad;
  const x = (t: number) => L + ((t - from) / (to - from || 1)) * (W - L - R), y = (v: number) => H - B - ((v - min) / (max - min)) * (H - T - B);
  const move = (e: PointerEvent) => { const edge = (e.currentTarget as SVGElement).getBoundingClientRect(), px = ((e.clientX - edge.left) / edge.width) * W; setAt(points.reduce((b, p, i) => (Math.abs(x(p.t) - px) < Math.abs(x(points[b].t) - px) ? i : b), 0)); };
  const key = (e: KeyboardEvent) => { const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (!step) return; e.preventDefault(); setAt(Math.min(points.length - 1, Math.max(0, (at ?? points.length - 1) + step))); };
  const p = at === null ? null : points[at], ticks = [0, 1, 2, 3].map((i) => min + pad + ((max - min - 2 * pad) * i) / 3), days = [0, 1, 2, 3].map((i) => from + ((to - from) * i) / 3);
  return <figure ref={box} class="chart">
    <svg viewBox={`0 0 ${W} ${H}`} tabIndex={0} role="img" aria-label={label} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={key}>
      {ticks.map((v, i) => <g key={i}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--ledge)" /><text x={L - 8} y={y(v) + 4} text-anchor="end">{show(v)}</text></g>)}
      {days.map((t, i) => <text key={i} x={x(t)} y={H - 6} text-anchor={i === 0 ? 'start' : i === 3 ? 'end' : 'middle'}>{day(t)}</text>)}
      <path d={points.map((q, i) => `${i ? 'L' : 'M'}${x(q.t).toFixed(1)} ${y(q.v).toFixed(1)}`).join('')} fill="none" stroke="var(--verdigris)" stroke-width="2" stroke-linejoin="round" />
      {p && <line x1={x(p.t)} x2={x(p.t)} y1={T} y2={H - B} stroke="var(--lichen)" />}
      {[p ?? points[points.length - 1]].map((q) => <circle key="dot" cx={x(q.t)} cy={y(q.v)} r="5" fill="var(--verdigris)" stroke="var(--basalt)" stroke-width="2" />)}
    </svg>
    {p && <div class="tip" role="status" style={{ top: 0, ...(x(p.t) > W / 2 ? { right: `${100 - (x(p.t) / W) * 100 + 2}%` } : { left: `${(x(p.t) / W) * 100 + 2}%` }) }}><strong>{show(p.v)} {unit}</strong>{hour(p.t)}</div>}
  </figure>;
}

export default function History() {
  const p = usePrices(), [a, setA] = useState('Divine Orb'), [b, setB] = useState('Exalted Orb');
  const na = findName(p, a), nb = findName(p, b), find = (n?: string) => p.data?.items.find((i) => i.n === n), x = find(na), y = find(nb), hours = p.index?.hours ?? [];
  const points = x && y ? rateHistory(x.h, y.h, hours) : [], s = summary(points);
  const box = (label: string, v: string, set: (s: string) => void, ok: boolean) => <label class="field" style="flex:1 1 12rem">{label}<input list="traded" value={v} onInput={(e) => set(e.currentTarget.value)} />{p.data && v && !ok && <span class="error">No price for this name.</span>}</label>;
  return (
    <div class="stack" style="gap:1.75rem"><ItemNames p={p} />
      <div class="px-find px-pair"><LeaguePicker p={p} />{box('Item', a, setA, !!na)}{box('Priced in', b, setB, !!nb)}<button class="px-swap" onClick={() => { setA(b); setB(a); }}>Swap</button></div>
      {x && y && (na === nb ? <p>Choose two different items.</p> : points.length < 2 || !s ? <p>These two did not trade in enough of the same hours this week to draw a history.</p> : <>
        <section class="stack px-history"><div class="px-quote"><h2 class="px-title">One {na}</h2><p class="px-price"><strong class="num">{show(s.now)}</strong> counted in {nb}</p>
          <p>{Math.abs(s.against) < 1 ? 'The latest price is close to the average for the week.' : `The latest price is ${Math.abs(s.against).toFixed(0)}% ${s.against > 0 ? 'above' : 'below'} the average for the week.`}</p></div>
          <Chart points={points} from={hours[0]} to={hours[hours.length - 1]} unit={nb!} label={`Price of one ${na} in ${nb} over the past week, between ${show(s.low)} and ${show(s.high)}. Use the left and right arrow keys to read each point.`} /></section>
        <section class="stack"><dl class="px-facts">{([['Lowest', s.low], ['Average', s.average], ['Highest', s.high]] as const).map(([name, v]) => <div key={name}><dt>{name}</dt><dd class="num">{show(v)}</dd></div>)}</dl>
          <div class="stack">
            <details><summary class="px-open">Show every price</summary><div class="scroll"><table class="tight"><thead><tr><th>Hour</th><th class="num">Price</th></tr></thead><tbody>{[...points].reverse().map((q) => <tr key={q.t}><td>{hour(q.t)}</td><td class="num">{show(q.v)}</td></tr>)}</tbody></table></div></details></div></section></>)}
      <PriceStatus p={p} />
      <p class="small muted">The history has one price every six hours, plus the latest hour. The price scale does not start at zero, so small moves can look large. Past prices do not tell you where it goes next.</p>
    </div>
  );
}
