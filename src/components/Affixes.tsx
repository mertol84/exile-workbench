import { useState } from 'preact/hooks';
import game from '../data/game.json';
import { useJson } from '../lib/useJson';
import { readName, type AffixName } from '../lib/affix';

const TRY = ['Virile Ruby Ring of the Lynx', 'of the Whale', 'Flaring'];
export default function Affixes() {
  const { data, error } = useJson<AffixName[]>('/data/affixes.json'), bases = useJson<Record<string, string>>('/data/bases.json');
  const [q, setQ] = useState(''), [pick, setPick] = useState(''), [all, setAll] = useState(false);
  if (error || bases.error) return <p class="error">{error ?? bases.error}</p>;
  if (!data || !bases.data) return <p class="muted">Loading modifier names…</p>;
  const read = readName(q, data, bases.data, game.itemClasses), cls = read.cls ?? pick;
  const hits = read.hits.filter((e) => !cls || e.c.some((c) => c[0] === cls)).sort((a, b) => (a.a === b.a ? 0 : a.a === 'prefix' ? -1 : 1));
  const typed = q.trim().length >= 3;
  return (
    <div class="stack">
      <div class="row">
        <label class="field" style="flex:1 1 20rem">Item name, or one of its words<input type="search" placeholder="For example, Virile Ruby Ring of the Lynx" value={q} onInput={(e) => { setQ(e.currentTarget.value); setAll(false); }} /></label>
        <label class="field">Item type<select value={cls} disabled={!!read.cls} onChange={(e) => setPick(e.currentTarget.value)}><option value="">Any</option>{game.itemClasses.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
      </div>
      {!q && <div class="chips" role="group" aria-label="Examples">{TRY.map((t) => <button key={t} onClick={() => setQ(t)}>{t}</button>)}</div>}
      <p class="small muted" role="status">{!typed ? `Search ${new Set(data.map((e) => e.n)).size.toLocaleString('en')} names that modifiers give to magic items.` : read.base ? `${read.base} is in ${read.cls}.` : hits.length ? `${hits.length} ${hits.length === 1 ? 'modifier' : 'modifiers'}` : 'No modifier has this name. Check the spelling, or type one word of it.'}</p>
      {read.unknown.map((w) => <p key={w} class="error">No modifier named “{w}” can roll on {read.cls}.</p>)}
      {typed && read.base && !hits.length && !read.unknown.length && <p>Type the whole name of a magic item, with the words before and after {read.base}.</p>}
      {typed && <ul class="bare">{hits.slice(0, all ? Infinity : 40).map((e) => { const here = cls ? e.c.filter((c) => c[0] === cls) : e.c; return (
        <li key={e.a + e.n + e.t + e.l} class="modline stack" style="gap:.3rem">
          <div><strong class={e.a}>{e.n}</strong> <span class="small muted">{e.a}, needs item level {e.l}</span></div>
          <div>{e.t.replace(/\n/g, ', ')}</div>
          {here.length === 1 ? <div class="small muted">Tier {here[0][1]} of {here[0][2]} on {here[0][0]}{here[0][1] === 1 ? ', the best' : ''}</div>
            : <details><summary class="small muted" style="font-size:.875rem">Rolls on {here.length} item types</summary><div class="scroll"><table class="tight"><thead><tr><th>Item type</th><th class="num">Tier</th></tr></thead><tbody>{here.map(([n, tier, of]) => <tr key={n}><td>{n}</td><td class="num">{tier} of {of}</td></tr>)}</tbody></table></div></details>}
        </li>); })}</ul>}
      {typed && !all && hits.length > 40 && <button onClick={() => setAll(true)}>Show all {hits.length}</button>}
      <p class="small muted">A magic item is named after its modifiers: the word before the base is its prefix and the words after it are its suffix. Tier 1 is the best. Rare items have made-up names, so hold Alt over one in game to see the names of its modifiers. Essence, desecrated and corrupted modifiers are not listed.</p>
    </div>
  );
}
