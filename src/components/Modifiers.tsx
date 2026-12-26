import '../styles/modifiers.css';
import { useRef, useState } from 'preact/hooks';
import game from '../data/game.json';
import { useJson } from '../lib/useJson';
import { url } from '../lib/url';
import type { ModEntry } from '../lib/modIndex';

const flat = (t: string) => t.replace(/\n/g, ', ');
const EXAMPLES = ['movement speed', 'spirit', 'fire resistance', 'critical hit chance'];
const SHOWN = 'X to maximum Life';
const KINDS = [['', 'Both'], ['prefix', 'Prefixes'], ['suffix', 'Suffixes']] as const;
const some = (names: string[]) => (names.length > 5 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', '));

/** A modifier with the item types that roll it. Types with the same best tier share a line. */
function Hit({ m, cls, open }: { m: ModEntry; cls: string; open: boolean }) {
  const same = new Map<string, { names: string[]; best: string; level: number; tiers: number }>();
  for (const [name, best, level, tiers] of m.c) {
    const key = `${best}|${level}|${tiers}`, old = same.get(key);
    if (old) old.names.push(name); else same.set(key, { names: [name], best, level, tiers });
  }
  const here = m.c.find((c) => c[0] === cls), kind = m.a === 'prefix' ? 'Prefix' : 'Suffix';
  return <li class="mf-hit"><details open={open}><summary><span class={`mf-wording ${m.a}`}>{flat(m.t)}</span>
    <span>{here ? <>{flat(here[1])}<span class="small muted mf-sub">{kind}, best tier on {cls}, item level {here[2]}</span></>
      : <>{some(m.c.map((c) => c[0]))}<span class="small muted mf-sub">{kind}, {m.c.length} {m.c.length === 1 ? 'item type' : 'item types'}</span></>}</span></summary>
    <ul class="bare mf-best"><li class="mf-head" aria-hidden="true"><span>Best tier</span><span>Item types</span></li>
      {[...same.values()].sort((a, b) => b.level - a.level).map((s) => <li key={s.names[0]}><strong>{flat(s.best)}</strong><span>{s.names.map((n, i) => <>{i > 0 && ', '}{n === cls ? <mark>{n}</mark> : n}</>)}</span>
        <span class="small muted">Item level {s.level}</span><span class="small muted">{s.tiers} {s.tiers === 1 ? 'tier' : 'tiers'}</span></li>)}</ul></details></li>;
}

export default function Modifiers() {
  const { data, error } = useJson<ModEntry[]>('/data/modifiers.json');
  const [q, setQ] = useState(''), [cls, setCls] = useState(''), [affix, setAffix] = useState(''), [all, setAll] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = data?.filter((m) => (!affix || m.a === affix) && (!cls || m.c.some((c) => c[0] === cls)) && words.every((w) => m.t.toLowerCase().includes(w))) ?? [];
  const ready = words.length > 0 || cls, example = data?.find((m) => m.t === SHOWN);
  const hit = (m: ModEntry, open: boolean) => <Hit key={m.a + m.t + m.c[0][0]} m={m} cls={cls} open={open} />;
  return (
    <div class="stack" style="gap:1.5rem">
      <div class="mf-find">
        <label class="field mf-query">Modifier<input ref={box} type="search" placeholder="For example, movement speed" value={q} onInput={(e) => { setQ(e.currentTarget.value); setAll(false); }} /></label>
        <label class="field">Item type<select value={cls} onChange={(e) => { setCls(e.currentTarget.value); setAll(false); }}><option value="">Any</option>{game.itemClasses.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
        <div class="mf-kind"><span id="mf-kind">Kind</span><div class="group" role="group" aria-labelledby="mf-kind">{KINDS.map(([k, name]) => <button key={k} aria-pressed={affix === k} onClick={() => setAffix(k)}>{name}</button>)}</div></div>
      </div>
      {!ready && <div class="mf-try chips"><span class="muted">Try</span>{EXAMPLES.map((e) => <button key={e} onClick={() => { setQ(e); setAll(false); box.current?.focus(); }}>{e}</button>)}</div>}
      {error ? <p class="error" role="alert">{error}</p>
        : <p class="muted" role="status">{!data ? 'Loading modifiers…' : !ready ? `Search ${data.length.toLocaleString('en')} modifiers across every item type.` : rows.length ? `${rows.length} ${rows.length === 1 ? 'modifier' : 'modifiers'}${cls ? ` on ${cls}` : ''}` : 'No modifiers match. Try fewer words.'}</p>}
      {data && !ready && example && <section class="stack"><h2>Example: maximum Life</h2><ul class="bare mf-hits">{hit(example, true)}</ul></section>}
      {ready && rows.length > 0 && <ul class="bare mf-hits">{rows.slice(0, all ? Infinity : 40).map((m) => hit(m, rows.length <= 3))}</ul>}
      {ready && !all && rows.length > 40 && <button class="mf-all" onClick={() => setAll(true)}>Show all {rows.length}</button>}
      <p class="small muted">Some armour modifiers only roll on bases with matching defences, which <a href={url('/crafting')}>Crafting</a> shows. Essence, desecrated and corrupted modifiers are not listed.</p>
    </div>
  );
}
