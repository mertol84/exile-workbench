import { useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { against, around, flatXp, STATS, type MonsterLevel, type MonsterStat } from '../lib/monsters';
import { NumberInput } from './Shared';

const KEYS = Object.keys(STATS) as MonsterStat[];
const signed = (n: number) => (n === 0 ? 'Same' : `${n > 0 ? '+' : '−'}${Math.abs(n)}%`);
const value = (m: MonsterLevel, k: MonsterStat) => (k === 'xp' && !m.xp ? 'None' : m[k].toLocaleString('en'));

/** Levels as rows. With `base`, each number also shows how far it is from that level. */
function Levels({ rows, level, base }: { rows: MonsterLevel[]; level: number; base?: MonsterLevel }) {
  return <div class="scroll"><table class="mo-table"><thead><tr><th>Level</th>{KEYS.map((k) => <th key={k} class="num">{STATS[k]}</th>)}</tr></thead>
    <tbody>{rows.map((m) => <tr key={m.l} class={m.l === level ? 'on' : undefined}><th scope="row"><strong>{m.l}</strong>{m.l === level && <span class="sr"> (your level)</span>}</th>
      {KEYS.map((k) => { const d = base && base !== m ? against(m[k], base[k]) : null; return <td key={k} class="num">{value(m, k)}{d !== null && <span class="small muted">{signed(d)}</span>}</td>; })}</tr>)}</tbody></table></div>;
}

export default function Monsters() {
  const { data, error } = useJson<MonsterLevel[]>('/data/monsters.json');
  const [level, setLevel] = useState(65), [open, setOpen] = useState(false);
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data) return <p class="muted" role="status">Loading monsters…</p>;
  const top = data.at(-1)!.l, now = data.find((m) => m.l === level) ?? data[0], flat = flatXp(data), set = (n: number) => setLevel(Math.min(top, Math.max(1, Math.round(n))));
  return (
    <div class="stack" style="gap:2rem">
      <section class="panel stack" aria-label="Monster level">
        <div class="mo-level"><label class="field">Monster level<NumberInput min={1} max={top} value={level} set={set} /></label>
          <input type="range" min="1" max={top} aria-label="Monster level" value={level} onInput={(e) => set(Number(e.currentTarget.value))} /></div>
        <p class="muted">Base values of a normal monster at level {now.l}</p>
        <dl class="mo-facts" aria-live="polite">{KEYS.map((k) => <div key={k}><dt>{STATS[k]}</dt><dd>{value(now, k)}</dd></div>)}</dl>
      </section>
      <section class="stack"><h2>Levels around {now.l}</h2><p class="muted">The small numbers show the difference from level {now.l}.</p><Levels rows={around(data, now.l)} level={now.l} base={now} /></section>
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}><summary>Every level</summary>{open && <Levels rows={data} level={now.l} />}</details>
      <div class="stack small muted" style="gap:.4rem">
        <p>These are starting values for a normal monster. Each monster type changes them, and magic, rare and unique monsters, area modifiers and bosses add more on top.</p>
        <p>This page does not work out hit chance, evade chance or damage reduction, because the formulas for 1.0 are not confirmed.</p>
        {flat && <p>The game files list the same experience, {flat.xp.toLocaleString('en')}, for every level from {flat.from} to {flat.to}{data.at(-1)!.xp ? '' : `, and none at level ${top}`}. We cannot confirm that this is what you gain in game.</p>}
      </div>
    </div>
  );
}
