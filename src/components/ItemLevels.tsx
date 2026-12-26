import '../styles/modifiers.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import type { ItemClass } from '../lib/mods';
import { breakpoints, unlocks, type Unlock } from '../lib/levels';
import { BaseName, basesOf } from './Crafting';
import { NumberInput } from './Shared';

const flat = (t: string) => t.replace(/\n/g, ', ');
const count = (n: number) => `${n} ${n === 1 ? 'modifier' : 'modifiers'}`;
type Step = ReturnType<typeof breakpoints>[number];

/** One item level, what reaches its best tier there and, when that is out of reach, what the item can roll instead. */
function Steps({ steps, of, setLevel, held }: { steps: Step[]; of: number; setLevel?: (n: number) => void; held?: boolean }) {
  const gain = (u: Unlock, i: number) => <li key={i}><span class={u.affix}>{flat(u.top)}</span>{held && <span class="small muted">{u.now ? `Now ${flat(u.now)}` : 'Cannot roll yet'}</span>}</li>;
  return <ol class="bare mf-steps">{steps.map((s) => <li key={s.level} class="mf-step">
    <strong class="mf-big"><span class="sr">Item level </span>{s.level}</strong>
    <ul class={held ? 'bare mf-gains held' : 'bare mf-gains'}>{s.gains.map(gain)}</ul>
    <div class="mf-total"><span class="small muted">{s.total} of {of} open</span>
      {setLevel && <button class="plain" aria-label={`Set your item level to ${s.level}`} onClick={() => setLevel(s.level)}>Set to {s.level}</button>}</div></li>)}</ol>;
}

export default function ItemLevels() {
  const [file, setFile] = useState('rings.json'), [base, setBase] = useState(''), [level, setLevel] = useState(75);
  const heading = useRef<HTMLDivElement>(null), jump = useRef(false);
  const { data, error } = useJson<ItemClass>(`/data/mods/${file}`);
  const bases = useMemo(() => basesOf(data), [data]);
  const current = bases.find((b) => b.n === base) ?? bases[0], list = data && current ? unlocks(data.groups[current.i], data, level) : [];
  const steps = breakpoints(list), top = steps[0]?.level ?? 0, above = steps.filter((s) => s.level > level), reached = steps.filter((s) => s.level <= level);
  const ready = list.filter((u) => u.needs <= level).length, next = above.at(-1);
  // The step that was chosen leaves the list, so the keyboard moves to what is left of it.
  const choose = (n: number) => { jump.current = true; setLevel(n); };
  useEffect(() => { if (jump.current) heading.current?.querySelector('h2')?.focus(); jump.current = false; }, [level]);
  return (
    <div class="mf-bench">
      <section class="panel stack mf-sheet" aria-label="Your base">
        <BaseName file={file} base={current?.n} bases={bases} failed={!!error} setFile={(f) => { setFile(f); setBase(''); }} setBase={setBase} />
        <div><label class="mf-level">Your item level<NumberInput min={0} max={100} value={level} set={(n) => setLevel(Math.round(n))} /></label>
          <div class="mf-range"><input type="range" min="0" max="100" aria-label="Your item level" value={level} onInput={(e) => setLevel(Number(e.currentTarget.value))} />
            <div class="mf-ticks" aria-hidden="true">{steps.map((s) => <i key={s.level} class={s.level <= level ? 'on' : undefined} style={{ '--at': s.level / 100 }} />)}</div></div></div>
        {list.length > 0 && <div class="stack mf-answer" role="status">
          <div><p><strong class="mf-big">{ready}</strong> of {list.length} modifiers can reach their best tier</p>
            <span class="bar"><span style={{ width: `${(ready / list.length) * 100}%` }} /></span></div>
          {next ? <><p>{next.level === top ? <>Item level <strong>{top}</strong> opens the {next.gains.length === 1 ? 'last one' : `other ${next.gains.length}`}.</>
            : <>Item level <strong>{next.level}</strong> opens {next.gains.length} more, and <strong>{top}</strong> opens everything.</>}</p></>
            : <p>Nothing changes on this base above item level <strong>{top}</strong>.</p>}</div>}
      </section>
      <div class="stack mf-ladder" ref={heading}>
        {error && <p class="error" role="alert">{error}</p>}
        {!data && !error && <p class="muted">Loading modifiers…</p>}
        {data && above.length > 0 && <section class="stack"><h2 tabIndex={-1}>Held back at item level {level}</h2>
          <p class="muted">A higher item level opens a better tier of {count(list.length - ready)}.</p><Steps steps={above} of={list.length} setLevel={choose} held /></section>}
        {data && reached.length > 0 && <section class="stack"><h2 tabIndex={-1}>{above.length ? 'Already at their best' : 'Every modifier can reach its best tier'}</h2>
          <p class="muted">The item level where each best tier opens.</p><Steps steps={reached} of={list.length} /></section>}
        <p class="small muted">Prefixes are blue and suffixes are yellow. A higher item level also adds more possible tiers, so it does not make any one modifier more likely. Essence, desecrated and corrupted modifiers are not listed.</p>
      </div>
    </div>
  );
}
