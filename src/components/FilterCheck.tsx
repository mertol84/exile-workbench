import { useEffect, useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { factsOf, judge, readFilter, type Block, type Facts } from '../lib/filterRead';
import { url } from '../lib/url';
import FilterLabel from './FilterLabel';
import { NumberInput } from './Shared';

const Rule = ({ b }: { b: Block }) => <pre class="output" style="margin:0;white-space:pre-wrap">{[`${b.type}${b.note ? ` # ${b.note}` : ''}`, ...[...b.conditions, ...b.actions].map((l) => `    ${l.key} ${l.value.length > 160 ? `${l.value.slice(0, 160)}…` : l.value}`), ...(b.goOn ? ['    Continue'] : [])].join('\n')}</pre>;
export default function FilterCheck() {
  const { data: names, error: failed } = useJson<string[]>('/data/names.json');
  const [text, setText] = useState(''), [item, setItem] = useState(''), [area, setArea] = useState(78), [all, setAll] = useState(false);
  useEffect(() => { try { setText(sessionStorage.getItem('filter-text') ?? ''); sessionStorage.removeItem('filter-text'); } catch { /* storage blocked */ } }, []);
  const known = useMemo(() => (names ? new Set(names) : null), [names]);
  const read = useMemo(() => (text.trim() ? readFilter(text, known) : null), [text, known]);
  const { facts, error } = useMemo((): { facts?: Facts; error?: string } => { if (!item.trim()) return {}; try { return { facts: factsOf(item, area, names ?? []) }; } catch (e) { return { error: (e as Error).message }; } }, [item, area, names]);
  const v = read?.blocks.length && facts ? judge(read.blocks, facts) : null;
  return (
    <div class="split flip">
      <div class="stack" style="gap:1.5rem">
        <section class="stack"><h2>Your filter</h2>
          <label class="field">Choose a .filter file<input type="file" accept=".filter,.txt,text/plain" onChange={async (e) => { const f = e.currentTarget.files?.[0]; if (f) { setText(await f.text()); setAll(false); } }} /></label>
          <label class="field">Or paste its text<textarea rows={8} spellcheck={false} value={text} onInput={(e) => { setText(e.currentTarget.value); setAll(false); }} /></label>
          <p class="small muted">Nothing is uploaded. No filter yet? <a href={url('/filter')}>Make one</a>.</p></section>
        <section class="stack"><h2>An item to test</h2>
          <label class="field">Item text<textarea rows={8} value={item} onInput={(e) => setItem(e.currentTarget.value)} placeholder="Hover the item in game, press Ctrl+C, and paste it here" /></label>
          <label class="field" style="justify-items:start">Dropped in an area of level<NumberInput min={1} max={100} style="width:6rem" value={area} set={(n) => setArea(Math.max(1, n))} /></label>
          {error && <p class="error" role="alert">{error}</p>}</section>
      </div>
      <div class="stack" style="gap:2rem" aria-live="polite">
        {!read ? <p class="muted">Add a filter to check it for mistakes, then paste an item to see which rule it meets.</p> : <>
          <section class="stack"><h2>{read.problems.length ? `${read.problems.length} ${read.problems.length === 1 ? 'line' : 'lines'} to look at` : 'No mistakes found'}</h2>
            <p>{read.blocks.length.toLocaleString('en')} {read.blocks.length === 1 ? 'rule' : 'rules'} read.{!known && (failed ? ' Item names could not be checked because the list did not load.' : ' Loading item names…')}</p>
            {read.problems.length > 0 && <ul class="bare">{read.problems.slice(0, all ? Infinity : 8).map((x, i) => <li key={i} class="modline"><strong>Line {x.line}</strong><div>{x.text}</div></li>)}</ul>}
            {!all && read.problems.length > 8 && <button onClick={() => setAll(true)}>Show all {read.problems.length}</button>}</section>
          {v && facts && <section class="stack"><h2>{v.hit ? (v.hit.type === 'Hide' ? 'This item is hidden' : 'This item is shown') : 'No rule covers this item'}</h2>
            <div class="pile"><FilterLabel name={facts.base} rarity={facts.rarity} look={v.look} hidden={v.hit?.type === 'Hide'} /></div>
            {v.hit ? <><p>It meets the rule on line {v.hit.line}:</p><Rule b={v.hit} /></> : <p>The game shows it with its normal label.</p>}
            {v.styles.length > 0 && <details><summary style="font:inherit">{v.styles.length} earlier {v.styles.length === 1 ? 'rule adds' : 'rules add'} to its look</summary><div class="stack">{v.styles.map((b) => <Rule key={b.line} b={b} />)}</div></details>}
            {v.unsure.length > 0 && <details><summary style="font:inherit">{v.unsure.length} earlier {v.unsure.length === 1 ? 'rule' : 'rules'} might apply first</summary><div class="stack"><p class="small muted">These ask for something the item text does not say, such as its size or an exact modifier name.</p>{v.unsure.slice(0, 10).map((b) => <Rule key={b.line} b={b} />)}{v.unsure.length > 10 && <p class="small muted">And {v.unsure.length - 10} more.</p>}</div></details>}</section>}
        </>}
        <p class="small muted">Checks keywords, numbers, item classes and item names against game data from the latest patch this site has. The game itself has the last word.</p>
      </div>
    </div>
  );
}
