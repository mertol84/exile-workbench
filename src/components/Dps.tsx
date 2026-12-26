import { useState } from 'preact/hooks';
import { weaponDps, type Dps } from '../lib/dps';

const read = (text: string): { r?: Dps; error?: string } => { if (!text.trim()) return {}; try { return { r: weaponDps(text) }; } catch (e) { return { error: (e as Error).message }; } };
const ROWS: [string, (r: Dps) => string | number][] = [
  ['Physical DPS', (r) => r.physical], ['Elemental DPS', (r) => r.elemental], ['Chaos DPS', (r) => r.chaos], ['Total DPS', (r) => r.total], ['Total at 20% quality', (r) => r.total20],
  ['Attacks per second', (r) => r.aps], ['Critical Hit Chance', (r) => (r.crit === null ? 'n/a' : `${r.crit}%`)], ['Quality', (r) => `${r.quality}%`]];
export default function DpsTool() {
  const [a, setA] = useState(''), [b, setB] = useState('');
  const x = read(a), y = read(b), got = [x.r, y.r].filter((r): r is Dps => !!r);
  const diff = x.r && y.r ? (y.r.total20 / x.r.total20 - 1) * 100 : null;
  return (
    <div class="stack" style="gap:2rem">
      <div style="display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))">
        {([['First weapon', a, setA, x.error], ['Second weapon (optional)', b, setB, y.error]] as const).map(([label, v, set, error]) => (
          <div key={label}><label class="field">{label}<textarea rows={12} value={v} onInput={(e) => set(e.currentTarget.value)} /></label>{error && <p class="error small">{error}</p>}</div>))}
      </div>
      {got.length > 0 && <section class="stack" aria-live="polite">
        {diff !== null && <h2>{Math.abs(diff) < 0.05 ? 'Both weapons deal the same DPS' : `${diff > 0 ? y.r!.name : x.r!.name} deals ${(diff > 0 ? diff : (100 / (1 + diff / 100) - 100)).toFixed(1)}% more DPS`}</h2>}
        <div class="scroll"><table><thead><tr><th></th>{got.map((r, i) => <th key={i} class="num">{r.name}</th>)}</tr></thead>
          <tbody>{ROWS.map(([label, f]) => <tr key={label}><td>{label}</td>{got.map((r, i) => <td key={i} class="num">{f(r)}</td>)}</tr>)}</tbody></table></div>
        <p class="muted small">Weapon damage only, compared at 20% quality. Critical hits, skills and passives are not included.</p>
      </section>}
    </div>
  );
}
