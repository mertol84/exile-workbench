// The pictures and hover cards of Path of Building's breakdowns: skill radius, defence curves, and the notes behind a value.
import { useEffect, useState } from 'preact/hooks';
import type { PobGraph, PobTip } from '../lib/pobTypes';
import { colourRuns, onScreen, ringPath } from '../lib/pobDraw';

const W = 480, H = 270;
/** The radius around a character in the middle of the game's screen, seen from the game's camera. */
export function Radius({ radius }: { radius: number }) {
  const metres = Math.round(radius) / 10;
  // Rings every metre up to what fits on the screen; every second one has its distance.
  return <figure class="gm-figure"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`A radius of ${metres} metres on a widescreen game window`}>
    {Array.from({ length: 12 }, (_, i) => (i + 1) * 10).map((r) => <path key={r} class="ring" d={ringPath(r, W, H)} />)}
    <path class="reach" d={ringPath(radius, W, H)} />
    <circle class="you" cx={onScreen(0, 0, W, H)[0]} cy={onScreen(0, 0, W, H)[1]} r="3" />
    {[20, 40, 60, 80].map((r) => { const [x, y] = onScreen(r * Math.SQRT1_2, -r * Math.SQRT1_2, W, H); return <text key={r} x={x} y={y + 4} text-anchor="middle">{r / 10} m</text>; })}
  </svg><figcaption class="small muted">{metres} m around you, on a 16:9 game window. Each ring is one metre.</figcaption></figure>;
}

const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));
/** A defence curve. Pointing at it, or moving over it with the arrow keys, reads the value there. */
export function Graph({ g }: { g: PobGraph }) {
  const [at, setAt] = useState<number | null>(null);
  const L = 50, R = 12, T = 12, B = 46, w = W - L - R, h = 220 - T - B, first = g.points[0].x, last = g.points[g.points.length - 1].x;
  const fx = (x: number) => L + w * (g.log ? Math.log(x / first) / Math.log(last / first) : (x - first) / (last - first)), fy = (y: number) => T + h * (1 - y);
  const curve = g.points.map((p, i) => `${i ? 'L' : 'M'}${fx(p.x).toFixed(1)} ${fy(p.y).toFixed(1)}`).join(''), here = at === null ? null : g.points[at];
  const marks = g.marks.flatMap((m) => (m.x !== undefined && m.x >= first && m.x <= last ? [{ ...m, x: m.x, px: fx(m.x) }] : [])).sort((a, b) => a.px - b.px);
  const step = (d: number) => setAt((n) => Math.max(0, Math.min(g.points.length - 1, (n ?? Math.floor(g.points.length / 2)) + d)));
  return <figure class="gm-figure"><figcaption class="small muted">{g.label}</figcaption>
    <svg viewBox={`0 0 ${W} 220`} tabIndex={0} role="slider" aria-label={g.label} aria-valuemin={0} aria-valuemax={g.points.length - 1} aria-valuenow={at ?? 0} aria-valuetext={here?.text ?? 'Use the arrow keys to read the curve'}
      onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); step(e.shiftKey ? d * 10 : d); } }} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}
      onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * W; setAt(Math.max(0, Math.min(g.points.length - 1, Math.round(((x - L) / w) * (g.points.length - 1))))); }}>
      <path class="area" d={`${curve}L${L + w} ${T + h}L${L} ${T + h}Z`} /><path class="curve" d={curve} />
      <path class="axis" d={`M${L} ${T}V${T + h}H${L + w}`} /><path class="cap" d={`M${L} ${fy(g.cap)}H${L + w}`} />
      <text x={L - 6} y={fy(g.cap) + 4} text-anchor="end">{Math.round(g.cap * 100)}%</text><text x={L - 6} y={T + h + 4} text-anchor="end">0%</text>
      {marks.map((m, i) => { const crowded = i > 0 && m.px - marks[i - 1].px < 150, side = m.px < L + 50 ? 'start' : m.px > L + w - 50 ? 'end' : 'middle';
        return <g key={m.label}><path class="mark" d={`M${m.px} ${T}V${T + h}`} /><text x={m.px} y={T + h + (crowded ? 34 : 17)} text-anchor={side}>{m.label} {short(m.x)}</text></g>; })}
      {here && <><circle class="you" cx={fx(here.x)} cy={fy(here.y)} r="3.5" /><text class="read" x={fx(here.x) + (fx(here.x) > W / 2 ? -8 : 8)} y={Math.max(T + 12, fy(here.y) - 8)} text-anchor={fx(here.x) > W / 2 ? 'end' : 'start'}>{here.text}</text></>}
    </svg></figure>;
}

/** What a hover card shows once Path of Building has answered. `first` is shown until then. */
export function TipText({ load, first }: { load: () => Promise<PobTip>; first?: string }) {
  const [tip, setTip] = useState<PobTip | null>(null);
  useEffect(() => {
    let live = true;
    setTip(null);
    // Moving the pointer across a list should not ask about everything on the way.
    const wait = setTimeout(() => load().then((t) => live && setTip(t), () => live && setTip({ lines: [] })), 120);
    return () => { live = false; clearTimeout(wait); };
  }, [load]);
  if (!tip) return <p class="gm-tip-line">{first || 'Reading…'}</p>;
  if (!tip.lines.length) return <p class="gm-tip-line muted">{first || 'Path of Building has no note on this.'}</p>;
  return <>{tip.lines.map((l, i) => (l.gap ? <hr key={i} /> : <p key={i} class={`gm-tip-line${l.big ? ' big' : ''}`}>{colourRuns(l.text ?? '').map((r, j) => <span key={j} style={r.colour ? `color:${r.colour}` : undefined}>{r.text}</span>)}</p>))}
    {tip.map && <svg class="gm-tip-map" viewBox="-1.05 -1.05 2.1 2.1" aria-hidden="true">{tip.map.links.map(([a, b, c, d, on], i) => <path key={i} class={on ? 'on' : undefined} d={`M${a} ${b}L${c} ${d}`} />)}
      {tip.map.nodes.map((n, i) => <circle key={i} class={`${n.on ? 'on' : ''}${n.here ? ' here' : ''}`} cx={n.x} cy={n.y} r={n.big ? .055 : .032} />)}</svg>}</>;
}
