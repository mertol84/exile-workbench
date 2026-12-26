import { useState } from 'preact/hooks';
import { show, usePrices } from '../lib/prices';
import { LeaguePicker } from './Shared';

export const LABEL: Record<string, string> = {
  StackableCurrency: 'Currency', SoulCore: 'Runes and soul cores', 'Support Skill Gem': 'Support gems', Omen: 'Omens', UncutSkillGemStackable: 'Uncut skill gems',
  UncutReservationGemStackable: 'Uncut spirit gems', UncutSupportGemStackable: 'Uncut support gems', VaultKey: 'Vault keys', PinnacleKeyStackable: 'Pinnacle keys', MapFragment: 'Fragments',
};

export function Spark({ h }: { h: (number | null)[] }) {
  const pts = h.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 2) return <span class="muted small">Too few trades</span>;
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const d = pts.map(([i, v], n) => `${n ? 'L' : 'M'}${((i / (h.length - 1)) * 118 + 1).toFixed(1)} ${(hi === lo ? 14 : 26 - ((v - lo) / (hi - lo)) * 24).toFixed(1)}`).join('');
  return <svg width="120" height="28" role="img" aria-label={`Between ${show(lo)} and ${show(hi)} Exalted Orbs this week`}><path d={d} fill="none" stroke="var(--verdigris)" stroke-width="1.5" /></svg>;
}

/** Traded amounts on the home page, where 2.4M is easier to compare than every digit. */
const short = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });

export default function Prices({ brief = false }: { brief?: boolean }) {
  const p = usePrices(), d = p.data;
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), [unit, setUnit] = useState('exalted'), [all, setAll] = useState(false);
  if (p.error) return <p class="error">{p.error}</p>;
  if (!p.index) return <p class="muted">Loading prices…</p>;
  const rate = (unit === 'divine' ? d?.divine : unit === 'chaos' ? d?.chaos : 1) || 1;
  const cats = [...new Set(d?.items.map((i) => i.c) ?? [])];
  const rows = (d?.items ?? []).filter((i) => i.n !== 'Exalted Orb' && (!cat || i.c === cat) && i.n.toLowerCase().includes(q.trim().toLowerCase()));
  const limit = brief ? 6 : all ? Infinity : 100;
  const change = (h: (number | null)[]) => { const f = h.find((v) => v !== null), l = h.at(-1); return f && l ? Math.round((l / f - 1) * 100) || 0 : null; };
  return (
    <div class="stack">
      {!brief && <div class="row">
        <LeaguePicker p={p} />
        <label class="field">Item<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <label class="field">Type<select value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All</option>{cats.map((c) => <option key={c} value={c}>{LABEL[c] ?? c}</option>)}</select></label>
        <label class="field">Price in<select value={unit} onChange={(e) => setUnit(e.currentTarget.value)}><option value="exalted">Exalted Orbs</option>{d?.divine && <option value="divine">Divine Orbs</option>}{d?.chaos && <option value="chaos">Chaos Orbs</option>}</select></label>
      </div>}
      <p class="muted small">{p.league} league, average trades in the hour ending {new Date(p.index.updated * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.</p>
      {!d ? <p class="muted">Loading prices…</p> : <div class="scroll"><table class={brief ? 'brief' : undefined}>
        <thead><tr><th>Item</th>{brief && <th class="num">Traded (exalted)</th>}<th class="num">Price ({unit})</th><th class="num">7 days</th><th class="trend">Trend</th>{!brief && <th class="num">Traded in the hour (exalted)</th>}</tr></thead>
        <tbody>{rows.slice(0, limit).map((i) => { const c = change(i.h); return (
          <tr key={i.n + i.c}><td>{i.n}</td>{brief && <td class="num">{short.format(i.v)}</td>}<td class="num">{show(i.p / rate)}</td><td class={!c ? 'num' : c > 0 ? 'num up' : 'num down'}>{c === null ? 'n/a' : `${c > 0 ? '+' : ''}${c}%`}</td><td class="trend"><Spark h={i.h} /></td>{!brief && <td class="num">{show(i.v)}</td>}</tr>); })}</tbody>
      </table></div>}
      {d && !rows.length && <p>No items match. Try a shorter name or another type.</p>}
      {!brief && rows.length > limit && <button onClick={() => setAll(true)}>Show all {rows.length} items</button>}
    </div>
  );
}
