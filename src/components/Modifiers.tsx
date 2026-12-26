import { useState } from 'preact/hooks';
import game from '../data/game.json';
import { useJson } from '../lib/useJson';
import type { ModEntry } from '../lib/modIndex';

export default function Modifiers() {
  const { data, error } = useJson<ModEntry[]>('/data/modifiers.json');
  const [q, setQ] = useState(''), [cls, setCls] = useState(''), [affix, setAffix] = useState(''), [all, setAll] = useState(false);
  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="muted">Loading modifiers…</p>;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = data.filter((m) => (!affix || m.a === affix) && (!cls || m.c.some((c) => c[0] === cls)) && words.every((w) => m.t.toLowerCase().includes(w)));
  const ready = words.length > 0 || cls;
  return (
    <div class="stack">
      <div class="row">
        <label class="field" style="flex:1 1 18rem">Modifier<input type="search" placeholder="For example, movement speed" value={q} onInput={(e) => { setQ(e.currentTarget.value); setAll(false); }} /></label>
        <label class="field">Item type<select value={cls} onChange={(e) => setCls(e.currentTarget.value)}><option value="">Any</option>{game.itemClasses.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
        <label class="field">Kind<select value={affix} onChange={(e) => setAffix(e.currentTarget.value)}><option value="">Prefix or suffix</option><option value="prefix">Prefix</option><option value="suffix">Suffix</option></select></label>
      </div>
      <p class="small muted" role="status">{!ready ? `Search ${data.length.toLocaleString('en')} modifiers across every item type.` : rows.length ? `${rows.length} ${rows.length === 1 ? 'modifier' : 'modifiers'}` : 'No modifiers match. Try fewer words.'}</p>
      {ready && <ul class="bare">{rows.slice(0, all ? Infinity : 40).map((m) => <li key={m.a + m.t + m.c[0][0]} class="modline"><details open={rows.length <= 3}><summary style="font:inherit"><span class={m.a}>{m.t.replace(/\n/g, ', ')}</span> <span class="small muted">{m.a}, {m.c.length === 1 ? m.c[0][0] : `${m.c.length} item types`}</span></summary>
        <div class="scroll"><table class="tight"><thead><tr><th>Item type</th><th>Best tier</th><th class="num">Item level</th><th class="num">Tiers</th></tr></thead><tbody>{m.c.map(([n, t, l, tiers]) => <tr key={n}><td>{n}</td><td>{t.replace(/\n/g, ', ')}</td><td class="num">{l}</td><td class="num">{tiers}</td></tr>)}</tbody></table></div></details></li>)}</ul>}
      {ready && !all && rows.length > 40 && <button onClick={() => setAll(true)}>Show all {rows.length}</button>}
      <p class="small muted">Some armour modifiers only roll on bases with matching defences, which Crafting shows. Essence, desecrated and corrupted modifiers are not listed.</p>
    </div>
  );
}
