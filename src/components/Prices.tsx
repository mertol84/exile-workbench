import { useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';

interface Index { updated: number; hours: number[]; leagues: { name: string; file: string }[] }
interface League { divine: number | null; chaos: number | null; items: { n: string; c: string; p: number; v: number; h: (number | null)[] }[] }
const LABEL: Record<string, string> = {
  StackableCurrency: 'Currency', SoulCore: 'Runes and soul cores', 'Support Skill Gem': 'Support gems', Omen: 'Omens', UncutSkillGemStackable: 'Uncut skill gems',
  UncutReservationGemStackable: 'Uncut spirit gems', UncutSupportGemStackable: 'Uncut support gems', VaultKey: 'Vault keys', PinnacleKeyStackable: 'Pinnacle keys', MapFragment: 'Fragments',
};
export const show = (n: number) => n.toLocaleString('en', n >= 100 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 });

function Spark({ h }: { h: (number | null)[] }) {
  const pts = h.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 2) return <span class="muted small">Too few trades</span>;
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const d = pts.map(([i, v], n) => `${n ? 'L' : 'M'}${((i / (h.length - 1)) * 118 + 1).toFixed(1)} ${(hi === lo ? 14 : 26 - ((v - lo) / (hi - lo)) * 24).toFixed(1)}`).join('');
  return <svg width="120" height="28" role="img" aria-label={`Between ${show(lo)} and ${show(hi)} Exalted Orbs this week`}><path d={d} fill="none" stroke="var(--verdigris)" stroke-width="1.5" /></svg>;
}

export default function Prices({ brief = false }: { brief?: boolean }) {
  const index = useJson<Index>('/data/prices/index.json');
  const [file, setFile] = useState(''), [q, setQ] = useState(''), [cat, setCat] = useState(''), [unit, setUnit] = useState('exalted'), [all, setAll] = useState(false);
  const chosen = file || index.data?.leagues[0].file;
  const league = useJson<League>(chosen ? `/data/prices/${chosen}` : null);
  if (index.error || league.error) return <p class="error">{index.error ?? league.error}</p>;
  if (!index.data) return <p class="muted">Loading prices…</p>;
  const d = league.data;
  const rate = (unit === 'divine' ? d?.divine : unit === 'chaos' ? d?.chaos : 1) || 1;
  const cats = [...new Set(d?.items.map((i) => i.c) ?? [])];
  const rows = (d?.items ?? []).filter((i) => i.n !== 'Exalted Orb' && (!cat || i.c === cat) && i.n.toLowerCase().includes(q.trim().toLowerCase()));
  const limit = brief ? 6 : all ? Infinity : 100;
  const change = (h: (number | null)[]) => { const f = h.find((v) => v !== null), l = h.at(-1); return f && l ? (l / f - 1) * 100 : null; };
  return (
    <div class="stack">
      {!brief && <div class="row">
        <label class="field">League<select value={chosen} onChange={(e) => setFile(e.currentTarget.value)}>{index.data.leagues.map((l) => <option key={l.file} value={l.file}>{l.name}</option>)}</select></label>
        <label class="field">Item<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <label class="field">Type<select value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All</option>{cats.map((c) => <option key={c} value={c}>{LABEL[c] ?? c}</option>)}</select></label>
        <label class="field">Price in<select value={unit} onChange={(e) => setUnit(e.currentTarget.value)}><option value="exalted">Exalted Orbs</option>{d?.divine && <option value="divine">Divine Orbs</option>}{d?.chaos && <option value="chaos">Chaos Orbs</option>}</select></label>
      </div>}
      <p class="muted small">{index.data.leagues.find((l) => l.file === chosen)?.name} league, average trades in the hour ending {new Date(index.data.updated * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.</p>
      {!d ? <p class="muted">Loading prices…</p> : <div class="scroll"><table>
        <thead><tr><th>Item</th><th class="num">Price ({unit})</th><th class="num">7 days</th><th>Trend</th>{!brief && <th class="num">Traded in the hour (exalted)</th>}</tr></thead>
        <tbody>{rows.slice(0, limit).map((i) => { const c = change(i.h); return (
          <tr key={i.n + i.c}><td>{i.n}</td><td class="num">{show(i.p / rate)}</td><td class="num">{c === null ? 'n/a' : `${c > 0 ? '+' : ''}${c.toFixed(0)}%`}</td><td><Spark h={i.h} /></td>{!brief && <td class="num">{show(i.v)}</td>}</tr>); })}</tbody>
      </table></div>}
      {d && !rows.length && <p>No items match. Try a shorter name or another type.</p>}
      {!brief && rows.length > limit && <button onClick={() => setAll(true)}>Show all {rows.length} items</button>}
    </div>
  );
}
