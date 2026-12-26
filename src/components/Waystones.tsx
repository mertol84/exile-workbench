import { useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useStored } from '../lib/store';
import type { ItemClass } from '../lib/mods';
import { parseItem, wordingOf } from '../lib/item';
import '../styles/progress.css';

interface Result { id: number; name: string; lines: { key: string; text: string }[]; note?: string }
const MARKS = { ok: 'M5 12.5l4.5 4.5L19 7.5', bad: 'M6 6l12 12M18 6L6 18', unclear: 'M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1-1.5 2.3M12 18v.6' };
const Mark = ({ kind }: { kind: keyof typeof MARKS }) => <svg class="pr-mark" viewBox="0 0 24 24" aria-hidden="true"><path d={MARKS[kind]} /></svg>;
const SAYS = { ok: 'Nothing to avoid', bad: 'Avoid this one', unclear: 'Check it yourself' };

export default function Waystones() {
  const { data, error } = useJson<ItemClass>('/data/mods/waystones.json');
  const [avoid, setAvoid, ready] = useStored<string[]>('waystone-avoid', []), [q, setQ] = useState(''), [results, setResults] = useState<Result[]>([]);
  /** The marked modifiers at the moment that list was opened, so unmarking one leaves it in place. */
  const [only, setOnly] = useState<string[] | null>(null);
  // A first visit starts with the list, later ones with the paste box. Fixed on arrival, so marking a modifier never moves the page.
  const first = useRef<boolean | null>(null);
  // The first line of each modifier is the danger. The rest are rewards.
  const mods = useMemo(() => [...new Map(Object.values(data?.mods ?? {}).map((m) => { const l = m.t.split('\n')[0]; return [wordingOf(l), l] as const; }))]
    .map(([key, text]) => ({ key, text: text.replace(/\([^)]*\)/g, 'X') })).sort((a, b) => a.text.replace(/^\W*X?\W*/, '').localeCompare(b.text.replace(/^\W*X?\W*/, ''))), [data]);
  if (error) return <p class="error">{error}</p>;
  if (!ready) return <p class="muted">Loading your list…</p>;
  first.current ??= !avoid.length;
  const known = new Set(mods.map((m) => m.key));
  const check = (text: string) => {
    let r: Omit<Result, 'id'>;
    try {
      const item = parseItem(text), lines = item.lines.map((l) => ({ key: wordingOf(l), text: l.replace(/\([^)]*\)/g, '') })).filter((l) => known.has(l.key));
      r = { name: item.name, lines, ...(!/waystone/i.test(item.cls + item.base + item.name) ? { note: 'This is not a waystone.' } : /^unidentified$/im.test(text) ? { note: 'This waystone is not identified yet.' } : !lines.length && item.rarity !== 'normal' ? { note: 'No known modifiers were found on it.' } : {}) };
    } catch (e) { r = { name: 'Not an item', lines: [], note: (e as Error).message }; }
    setResults((old) => [{ ...r, id: Date.now() + Math.random() }, ...old].slice(0, 30));
  };
  /** Worked out from the list as it is now, so marking a modifier also updates waystones already pasted. */
  const judge = (r: Result) => {
    const bad = r.lines.filter((l) => avoid.includes(l.key)), note = r.note ?? (avoid.length ? undefined : 'Mark at least one modifier to judge it.');
    return { bad, note, kind: note ? 'unclear' as const : bad.length ? 'bad' as const : 'ok' as const };
  };
  const latest = results[0], now = latest && judge(latest), rest = results.slice(1), toAvoid = results.filter((r) => judge(r).kind === 'bad').length;
  const shown = mods.filter((m) => (!only || only.includes(m.key)) && m.text.toLowerCase().includes(q.trim().toLowerCase()));

  const paste = <section key="paste" class="stack pr-paste"><h2>Check a waystone</h2>
    <label class="field">Hover a waystone in game, press Ctrl+C, then paste it here<textarea rows={2} value="" placeholder={avoid.length ? 'Paste a waystone' : undefined} disabled={!data || !avoid.length} onPaste={(e) => { e.preventDefault(); check(e.clipboardData?.getData('text') ?? ''); }} /></label>
    <div role="status">{latest && now ? <article key={latest.id} class={`pr-board pr-verdict-card ${now.kind}`}>
      <div class="pr-says"><Mark kind={now.kind} /><div><p class="pr-figure">{SAYS[now.kind]}</p><p>{latest.name}</p></div></div>
      <p>{now.note ?? (now.bad.length ? `${now.bad.length} of its ${latest.lines.length} ${latest.lines.length === 1 ? 'modifier is' : 'modifiers are'} on your list.` : latest.lines.length ? `None of its ${latest.lines.length === 1 ? 'modifiers is' : `${latest.lines.length} modifiers are`} on your list.` : 'It has no modifiers.')}</p>
      {latest.lines.length > 0 && <ul class="bare pr-lines">{[...latest.lines].sort((a, b) => Number(avoid.includes(b.key)) - Number(avoid.includes(a.key))).map((l) => { const hit = avoid.includes(l.key); return <li key={l.text} class={hit ? 'hit' : undefined}>{l.text}{hit && <span>On your list</span>}</li>; })}</ul>}
    </article>
      : <div class="pr-board pr-blank"><p class="pr-reward">{avoid.length ? 'Ready to check' : 'Start with your list'}</p><p class="muted">{avoid.length ? `Paste a waystone to see if it has ${avoid.length === 1 ? 'the modifier' : `any of the ${avoid.length} modifiers`} you marked.` : 'Mark at least one modifier your build cannot handle. Then you can paste waystones here.'}</p></div>}</div>
    {results.length > 0 && <div class="pr-between"><p>{results.length} checked, {toAvoid} to avoid</p><button onClick={() => setResults([])}>Clear results</button></div>}
    {rest.length > 0 && <ul class="bare pr-earlier" aria-label="Waystones checked earlier">{rest.map((r) => { const j = judge(r); return <li key={r.id} class={j.kind}><Mark kind={j.kind} /><div><strong>{r.name}</strong><span>{SAYS[j.kind]}</span>{j.note && <p class="small muted">{j.note}</p>}{!j.note && j.bad.map((l) => <p key={l.text} class="small">{l.text}</p>)}</div></li>; })}</ul>}
  </section>;

  const list = <section key="list" class="panel stack pr-avoid"><div><h2>Modifiers to avoid</h2><p class="small muted">Tick what your build cannot handle. Kept in this browser.</p></div>
    <div class="group switch" role="group" aria-label="Modifiers shown"><button aria-pressed={!only} onClick={() => setOnly(null)}>All</button><button aria-pressed={!!only} disabled={!avoid.length && !only} onClick={() => setOnly(avoid)}>Marked ({avoid.length})</button></div>
    <label class="field">Find a modifier<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
    {!data ? <p class="muted">Loading modifiers…</p> : <div class="pr-marks" role="group" aria-label="Modifiers">{shown.map((m) => <label key={m.key}><input type="checkbox" checked={avoid.includes(m.key)} onChange={() => setAvoid(avoid.includes(m.key) ? avoid.filter((x) => x !== m.key) : [...avoid, m.key])} /><span>{m.text}</span></label>)}{!shown.length && <p class="muted">No modifiers match. Try a shorter word.</p>}</div>}
    {avoid.length > 0 && <button class="plain" onClick={() => { if (confirm('Unmark every modifier?')) { setAvoid([]); setOnly(null); } }}>Unmark all</button>}
  </section>;
  return <div class={first.current ? 'pr-way first' : 'pr-way'}>{first.current ? [list, paste] : [paste, list]}</div>;
}
