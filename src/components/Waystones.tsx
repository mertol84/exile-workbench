import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useStored } from '../lib/store';
import type { ItemClass } from '../lib/mods';
import { parseItem, wordingOf } from '../lib/item';

interface Result { id: number; name: string; bad: string[]; good: number; note?: string }
export default function Waystones() {
  const { data, error } = useJson<ItemClass>('/data/mods/waystones.json');
  const [avoid, setAvoid] = useStored<string[]>('waystone-avoid', []), [q, setQ] = useState(''), [results, setResults] = useState<Result[]>([]);
  // The first line of each modifier is the danger. The rest are rewards.
  const mods = useMemo(() => [...new Map(Object.values(data?.mods ?? {}).map((m) => { const l = m.t.split('\n')[0]; return [wordingOf(l), l] as const; }))]
    .map(([key, text]) => ({ key, text: text.replace(/\([^)]*\)/g, 'X') })).sort((a, b) => a.text.replace(/^\W*X?\W*/, '').localeCompare(b.text.replace(/^\W*X?\W*/, ''))), [data]);
  if (error) return <p class="error">{error}</p>;
  const known = new Set(mods.map((m) => m.key));
  const check = (text: string) => {
    let r: Omit<Result, 'id'>;
    try {
      const item = parseItem(text), lines = item.lines.filter((l) => known.has(wordingOf(l)));
      r = { name: item.name, bad: lines.filter((l) => avoid.includes(wordingOf(l))).map((l) => l.replace(/\([^)]*\)/g, '')), good: lines.length, ...(!/waystone/i.test(item.cls + item.base + item.name) ? { note: 'This is not a waystone.' } : /^unidentified$/im.test(text) ? { note: 'This waystone is not identified yet.' } : !lines.length && item.rarity !== 'normal' ? { note: 'No known modifiers were found, so check this one yourself.' } : {}) };
    } catch (e) { r = { name: 'Not an item', bad: [], good: 0, note: (e as Error).message }; }
    setResults((old) => [{ ...r, id: Date.now() + Math.random() }, ...old].slice(0, 30));
  };
  return (
    <div class="split flip">
      <section class="stack"><h2>Modifiers to avoid</h2>
        <label class="field">Find a modifier<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <p class="small muted">{avoid.length} marked. Kept in this browser. {avoid.length > 0 && <button class="plain small" onClick={() => { if (confirm('Unmark every modifier?')) setAvoid([]); }}>Unmark all</button>}</p>
        {!data ? <p class="muted">Loading modifiers…</p> : <div class="marks">{mods.filter((m) => m.text.toLowerCase().includes(q.trim().toLowerCase())).map((m) => <label key={m.key}><input type="checkbox" checked={avoid.includes(m.key)} onChange={() => setAvoid(avoid.includes(m.key) ? avoid.filter((x) => x !== m.key) : [...avoid, m.key])} /><span>{m.text}</span></label>)}</div>}
      </section>
      <section class="stack"><h2>Check waystones</h2>
        <label class="field">Hover a waystone, press Ctrl+C, and paste here. Repeat for each one.<textarea rows={3} value="" disabled={!data || !avoid.length} onPaste={(e) => { e.preventDefault(); check(e.clipboardData?.getData('text') ?? ''); }} /></label>
        {!avoid.length && <p class="muted">Mark at least one modifier first.</p>}
        <ul class="bare stack" aria-live="polite">{results.map((r) => <li key={r.id} class={`panel verdict ${r.note ? '' : r.bad.length ? 'bad' : 'ok'}`}><strong>{r.name}</strong><p>{r.note ?? (r.bad.length ? 'Avoid this one:' : 'Nothing you marked is on it.')}</p>{r.bad.map((l) => <p key={l} class="error">{l}</p>)}</li>)}</ul>
        {results.length > 0 && <button onClick={() => setResults([])}>Clear results</button>}
      </section>
    </div>
  );
}
