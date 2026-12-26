import '../styles/modifiers.css';
import { useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { ATTRIBUTES, ordered, shared, twins, type Attribute, type ClassStart } from '../lib/classes';

const KEYS = Object.keys(ATTRIBUTES) as Attribute[];
const SORTS = [['n', 'Name'], ...KEYS.map((k) => [k, ATTRIBUTES[k]] as const)] as const;

export default function Classes() {
  const { data, error } = useJson<ClassStart[]>('/data/classes.json');
  const [by, setBy] = useState<Attribute | 'n'>('n'), [picked, setPicked] = useState('');
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data) return <p class="muted" role="status">Loading classes…</p>;
  const most = Math.max(...data.flatMap((c) => KEYS.map((k) => c[k]))), life = shared(data, (c) => c.life), mana = shared(data, (c) => c.mana), total = shared(data, (c) => c.str + c.dex + c.int);
  const mine = data.find((c) => c.n === picked), same = mine ? twins(data, mine) : [], gap = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : 'Same');
  return (
    <div class="stack" style="gap:1.5rem">
      {(life !== null || mana !== null || total !== null) && <p>Every class starts with {[life !== null && `${life} Life`, mana !== null && `${mana} Mana`, total !== null && `${total} attribute points in total`].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1')}.{life !== null && mana !== null && total !== null && ' Only the split between attributes differs.'}</p>}
      <div class="row" style="gap:1rem 1.5rem">
        <div class="mf-kind"><span id="cl-sort">Sort by</span><div class="chips" role="group" aria-labelledby="cl-sort">{SORTS.map(([k, name]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{name}</button>)}</div></div>
        <label class="field">Compare with<select value={picked} onChange={(e) => setPicked(e.currentTarget.value)}><option value="">No class</option>{ordered(data, 'n').map((c) => <option key={c.n}>{c.n}</option>)}</select></label>
      </div>
      <p class={mine ? undefined : 'sr'} role="status">{mine && (same.length ? `${mine.n} starts with exactly the same numbers as ${same.join(' and ')}.` : `No other class starts with the same numbers as ${mine.n}.`)}</p>
      <div class="scroll"><table class="cl-table">
        <thead><tr><th>Class</th>{KEYS.map((k) => <th key={k} class="num" aria-sort={by === k ? 'descending' : undefined}>{ATTRIBUTES[k]}</th>)}{life === null && <th class="num">Life</th>}{mana === null && <th class="num">Mana</th>}</tr></thead>
        <tbody>{ordered(data, by).map((c) => <tr key={c.n} class={c === mine ? 'on' : undefined}>
          <td><strong>{c.n}</strong><p class="small muted cl-text">{c.text.trim()}</p></td>
          {KEYS.map((k) => <td key={k} class="num"><strong>{c[k]}</strong><span class="bar" aria-hidden="true"><span style={{ width: `${(c[k] / most) * 100}%` }} /></span>{mine && c !== mine && <span class="small muted">{gap(c[k] - mine[k])}</span>}</td>)}
          {life === null && <td class="num">{c.life}</td>}{mana === null && <td class="num">{c.mana}</td>}</tr>)}</tbody>
      </table></div>
      <p class="small muted">These are the values the game gives each class before levels, passives, gear and quests.{mine ? ` Small numbers show the difference from ${mine.n}.` : ''}</p>
    </div>
  );
}
