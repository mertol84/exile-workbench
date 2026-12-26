import { useMemo, useState } from 'preact/hooks';
import game from '../data/game.json';
import { useJson } from '../lib/useJson';
import type { ItemClass } from '../lib/mods';
import { breakpoints, unlocks } from '../lib/levels';
import { NumberInput } from './Shared';

const flat = (t: string) => t.replace(/\n/g, ', ');
export default function ItemLevels() {
  const [file, setFile] = useState('rings.json'), [base, setBase] = useState(''), [level, setLevel] = useState(75);
  const { data, error } = useJson<ItemClass>(`/data/mods/${file}`);
  const bases = useMemo(() => (data?.groups.flatMap((g, i) => g.bases.map((n) => ({ n, i }))) ?? []).sort((a, b) => a.n.localeCompare(b.n)), [data]);
  const current = bases.find((b) => b.n === base) ?? bases[0], list = data && current ? unlocks(data.groups[current.i], data, level) : [];
  const steps = breakpoints(list), top = steps[0]?.level ?? 0, below = list.filter((u) => u.needs > level).sort((a, b) => b.needs - a.needs), ready = list.length - below.length;
  return (
    <div class="stack" style="gap:2.5rem">
      <div class="row">
        <label class="field">Item type<select value={file} onChange={(e) => { setFile(e.currentTarget.value); setBase(''); }}>{game.itemClasses.map((c) => <option key={c.file} value={c.file}>{c.name}</option>)}</select></label>
        <label class="field">Base<select value={current?.n} onChange={(e) => setBase(e.currentTarget.value)}>{bases.map((b) => <option key={b.n + b.i}>{b.n}</option>)}</select></label>
        <label class="field">Your item level<NumberInput min={0} max={100} style="width:7rem" value={level} set={(n) => setLevel(Math.round(n))} /></label>
      </div>
      {error && <p class="error">{error}</p>}
      {!data && !error && <p class="muted">Loading modifiers…</p>}
      {list.length > 0 && <>
        <section class="stack" aria-live="polite"><h2 class="big">{below.length ? `${ready} of ${list.length} modifiers can reach their best tier` : 'Every modifier can reach its best tier'}</h2>
          <p>{below.length ? `Item level ${top} opens everything on this base.` : `Nothing changes on this base above item level ${top}.`}</p>
          {below.length > 0 && <div class="scroll"><table><thead><tr><th>Held back at item level {level}</th><th>Best you can get</th><th class="num">Needs</th></tr></thead><tbody>{below.map((u, i) => <tr key={i}><td class={u.affix}>{flat(u.top)}</td><td>{u.now ? flat(u.now) : <span class="muted">Cannot roll yet</span>}</td><td class="num">{u.needs}</td></tr>)}</tbody></table></div>}</section>
        <section class="stack"><h2>Item levels that matter</h2>
          <div class="scroll"><table><thead><tr><th class="num">Item level</th><th>Best tiers that open</th><th class="num">Open in total</th></tr></thead><tbody>{steps.map((s) => <tr key={s.level} style="vertical-align:top"><td class="num"><strong class={s.level <= level ? undefined : 'differs'}>{s.level}</strong></td><td>{s.gains.map((u, i) => <div key={i} class={u.affix}>{flat(u.top)}</div>)}</td><td class="num">{s.total} of {list.length}</td></tr>)}</tbody></table></div></section></>}
      <p class="small muted">Prefixes are blue and suffixes are yellow. A higher item level also adds more possible tiers, so it does not make any one modifier more likely. Essence, desecrated and corrupted modifiers are not listed.</p>
    </div>
  );
}
