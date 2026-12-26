import '../styles/loot.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { factsOf, judge, readFilter, type Block, type Facts } from '../lib/filterRead';
import { url } from '../lib/url';
import FilterLabel from './FilterLabel';
import { NumberInput } from './Shared';

const Rule = ({ b }: { b: Block }) => <pre class="output lf-code fc-rule">{[`${b.type}${b.note ? ` # ${b.note}` : ''}`, ...[...b.conditions, ...b.actions].map((l) => `    ${l.key} ${l.value.length > 160 ? `${l.value.slice(0, 160)}…` : l.value}`), ...(b.goOn ? ['    Continue'] : [])].join('\n')}</pre>;
/** A short filter with two mistakes and an item it hides, to show what the page answers. */
const EXAMPLE = `Show # Valuable currency
    BaseType == "Divine Orb" "Mirror of Kalandra"
    SetFontSize 60

Show # Rare rings
    Class == "Rings"
    Rarity Rare
    SetTextColour 255 255 119

Hide # Normal and magic jewellery
    Class == "Rings" "Amulets"
    Rarity Normal Magic
`;
const EXAMPLE_ITEM = 'Item Class: Rings\nRarity: Magic\nHale Ruby Ring of Warmth\n--------\nItem Level: 79';
export default function FilterCheck() {
  const { data: names, error: failed } = useJson<string[]>('/data/names.json');
  const [text, setText] = useState(''), [item, setItem] = useState(''), [area, setArea] = useState(78), [all, setAll] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null), lines = useMemo(() => text.split(/\r?\n/), [text]);
  /** Selects a line in the filter text, so it can be fixed there. */
  const goTo = (line: number) => {
    const t = box.current; if (!t) return;
    const all = t.value.split('\n'), start = all.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
    t.focus(); t.setSelectionRange(start, start + (all[line - 1]?.length ?? 0)); t.scrollTop = Math.max(0, line - 4) * parseFloat(getComputedStyle(t).lineHeight);
  };
  const LineLink = ({ line }: { line: number }) => <button type="button" class="plain fc-line" onClick={() => goTo(line)} aria-label={`Go to line ${line} in your filter`}>Line {line}</button>;
  useEffect(() => { try { setText(sessionStorage.getItem('filter-text') ?? ''); sessionStorage.removeItem('filter-text'); } catch { /* storage blocked */ } }, []);
  const known = useMemo(() => (names ? new Set(names) : null), [names]);
  const read = useMemo(() => (text.trim() ? readFilter(text, known) : null), [text, known]);
  const { facts, error } = useMemo((): { facts?: Facts; error?: string } => { if (!item.trim()) return {}; try { return { facts: factsOf(item, area, names ?? []) }; } catch (e) { return { error: (e as Error).message }; } }, [item, area, names]);
  const v = read?.blocks.length && facts ? judge(read.blocks, facts) : null;
  const example = text === EXAMPLE;
  return (
    <div class="fc">
      <section class="stack"><h2>Your filter</h2>
        <label class="field">Choose a .filter file<input type="file" accept=".filter,.txt,text/plain" onChange={async (e) => { const f = e.currentTarget.files?.[0]; if (f) { setText(await f.text()); setAll(false); } }} /></label>
        <label class="field">Or paste its text<textarea ref={box} class="lf-code" wrap="off" rows={text ? 12 : 6} spellcheck={false} value={text} onInput={(e) => { setText(e.currentTarget.value); setAll(false); }} /></label>
        <p class="small muted">Nothing is uploaded. No filter yet? <a href={url('/filter')}>Make one</a>.</p></section>
      <section class="panel fc-out" aria-live="polite" aria-label="Mistakes in the filter">
        {!read ? <><h2>Will it load in the game?</h2><p>Add a filter and each line the game may reject is listed here, with the reason.</p>
          <button onClick={() => { setText(EXAMPLE); setItem(EXAMPLE_ITEM); setAll(false); }}>Try an example</button></> : <>
          {example && <div class="fc-example small"><span>This is an example with two mistakes in it.</span><button onClick={() => { setText(''); setItem(''); }}>Clear the example</button></div>}
          <div><h2 class={read.problems.length ? 'fc-answer bad' : 'fc-answer good'}>{read.problems.length ? `${read.problems.length} ${read.problems.length === 1 ? 'line' : 'lines'} to look at` : 'No mistakes found'}</h2>
            <p>{read.blocks.length.toLocaleString('en')} {read.blocks.length === 1 ? 'rule' : 'rules'} read.{!known && (failed ? ' Item names could not be checked because the list did not load.' : ' Loading item names…')}</p></div>
          {read.problems.length > 0 && <ul class="bare fc-problems">{read.problems.slice(0, all ? Infinity : 8).map((x, i) => <li key={i}><LineLink line={x.line} /><div><code class="lf-line">{lines[x.line - 1]?.trim().slice(0, 160)}</code><p>{x.text}</p></div></li>)}</ul>}
          {!all && read.problems.length > 8 && <button onClick={() => setAll(true)}>Show all {read.problems.length}</button>}</>}
        <p class="small muted">Checks keywords, numbers, item classes and item names against game data from the latest patch this site has. The game itself has the last word.</p>
      </section>
      <section class="stack"><h2>An item to test</h2>
        <label class="field">Item text<textarea rows={6} value={item} onInput={(e) => setItem(e.currentTarget.value)} placeholder="Hover the item in game, press Ctrl+C, and paste it here" /></label>
        <label class="field" style="justify-items:start">Dropped in an area of level<NumberInput min={1} max={100} style="width:6rem" value={area} set={(n) => setArea(Math.max(1, n))} /></label></section>
      <section class="panel fc-out" aria-live="polite" aria-label="What the filter does with the item">
        {error ? <p class="error" role="alert">{error}</p> : v && facts ? <>
          <div><h2 class={`fc-answer${v.hit?.type === 'Hide' ? ' bad' : v.hit ? ' good' : ''}`}>{v.hit ? (v.hit.type === 'Hide' ? 'This item is hidden' : 'This item is shown') : 'No rule covers this item'}</h2>
            <p>{v.hit ? <>It meets the rule on <LineLink line={v.hit.line} /></> : 'The game shows it with its normal label.'}</p></div>
          <div class="lf-pile"><FilterLabel name={facts.base} rarity={facts.rarity} look={v.look} hidden={v.hit?.type === 'Hide'} /></div>
          {v.hit && <Rule b={v.hit} />}
          {v.styles.length > 0 && <details><summary>{v.styles.length} earlier {v.styles.length === 1 ? 'rule adds' : 'rules add'} to its look</summary><div class="stack">{v.styles.map((b) => <Rule key={b.line} b={b} />)}</div></details>}
          {v.unsure.length > 0 && <details><summary>{v.unsure.length} earlier {v.unsure.length === 1 ? 'rule' : 'rules'} might apply first</summary><div class="stack"><p class="small muted">These ask for something the item text does not say, such as its size or an exact modifier name.</p>{v.unsure.slice(0, 10).map((b) => <Rule key={b.line} b={b} />)}{v.unsure.length > 10 && <p class="small muted">And {v.unsure.length - 10} more.</p>}</div></details>}</>
          : <><h2>Shown or hidden?</h2><p>{facts ? 'Add a filter with at least one rule to see what it does with this item.' : 'Paste an item to see whether your filter shows it, and the rule that decides.'}</p></>}
      </section>
    </div>
  );
}
