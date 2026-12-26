import '../styles/modifiers.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { linker, readable, search, type Term } from '../lib/glossary';

const EXAMPLES = ['Ailment', 'Stun', 'Exposure', 'Spirit'], LIMIT = 40;
const terms = (n: number) => `${n} ${n === 1 ? 'term' : 'terms'}`;

export default function Glossary() {
  const { data, error } = useJson<Term[]>('/data/glossary.json');
  const [q, setQ] = useState(''), [letter, setLetter] = useState('A'), [all, setAll] = useState(false), [past, setPast] = useState<string[]>([]);
  const box = useRef<HTMLInputElement>(null), said = useRef<HTMLParagraphElement>(null), jump = useRef(false);
  const list = useMemo(() => readable(data ?? []), [data]), pieces = useMemo(() => linker(list), [list]);
  const letters = useMemo(() => [...new Set(list.map((x) => x.t[0].toUpperCase()))].sort(), [list]);
  const typed = q.trim() !== '', found = useMemo(() => search(list, q), [list, q]);
  const rows = typed ? found : list.filter((x) => x.t[0].toUpperCase() === letter).map((term) => ({ term, named: true }));
  const named = rows.filter((r) => r.named).length, shown = rows.slice(0, all ? Infinity : LIMIT);
  // The link that was followed leaves the page, so the keyboard moves to the new results.
  useEffect(() => { if (jump.current) { said.current?.focus({ preventScroll: true }); said.current?.scrollIntoView({ block: 'nearest' }); } jump.current = false; }, [q]);
  const go = (to: string, trail: string[]) => { jump.current = true; setPast(trail); setQ(to); setAll(false); };
  const entries = (part: typeof rows) => <dl class="gl-list">{part.map(({ term }) => <div class="gl-term" key={term.t}><dt class="mf-wording">{term.t}</dt>
    <dd>{pieces(term).map((p, i) => (p.to ? <button key={i} type="button" class="plain" onClick={() => go(p.to!, [...past, q])}>{p.text}</button> : p.text))}</dd></div>)}</dl>;
  const main = shown.filter((r) => r.named), other = shown.filter((r) => !r.named), before = past.at(-1);
  if (error) return <p class="error" role="alert">{error}</p>;
  return (
    <div class="stack" style="gap:1.5rem">
      <div class="mf-find"><label class="field mf-query">Term<input ref={box} type="search" placeholder="For example, exposure" value={q} onInput={(e) => { setQ(e.currentTarget.value); setAll(false); setPast([]); }} /></label></div>
      {!typed && <div class="mf-try chips"><span class="muted">Try</span>{EXAMPLES.map((e) => <button key={e} onClick={() => { setQ(e); setAll(false); box.current?.focus(); }}>{e}</button>)}</div>}
      {!typed && letters.length > 0 && <div class="chips" role="group" aria-label="First letter">{letters.map((l) => <button key={l} aria-pressed={l === letter} onClick={() => { setLetter(l); setAll(false); }}>{l}</button>)}</div>}
      {before !== undefined && <div><button class="plain" onClick={() => go(before, past.slice(0, -1))}>Back to {before.trim() || `the letter ${letter}`}</button></div>}
      <p class="muted gl-status" role="status" ref={said} tabIndex={-1}>{!data ? 'Loading terms…' : !typed ? `${terms(rows.length)} under ${letter}, out of ${list.length}.` : rows.length ? `${terms(rows.length)} found.` : 'No terms match. Try fewer words, or the singular of the word.'}</p>
      {main.length > 0 && entries(main)}
      {other.length > 0 && <section class="stack"><h2>{named ? 'Also mentioned in' : 'Mentioned in'}</h2>{entries(other)}</section>}
      {!all && rows.length > LIMIT && <button class="mf-all" onClick={() => setAll(true)}>Show all {rows.length}</button>}
      <p class="small muted">These are the game’s own texts, in English. Terms the game marks as unused are left out.</p>
    </div>
  );
}
