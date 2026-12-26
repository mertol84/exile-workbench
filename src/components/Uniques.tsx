import '../styles/modifiers.css';
import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { copy } from '../lib/store';
import { byClass, className, type Unique } from '../lib/uniques';

const uniques = (n: number) => `${n} ${n === 1 ? 'unique' : 'uniques'}`;

export default function Uniques() {
  const { data, error } = useJson<Unique[]>('/data/uniques.json');
  const [q, setQ] = useState(''), [cls, setCls] = useState(''), [note, setNote] = useState('');
  const classes = useMemo(() => byClass(data ?? []), [data]), groups = useMemo(() => byClass(data ?? [], q, cls), [data, q, cls]);
  const names = groups.flatMap((g) => g.names);
  if (error) return <p class="error" role="alert">{error}</p>;
  return (
    <div class="stack" style="gap:1.5rem">
      <div class="mf-find">
        <label class="field mf-query">Name<input type="search" placeholder="For example, Atziri" value={q} onInput={(e) => { setQ(e.currentTarget.value); setNote(''); }} /></label>
        <label class="field">Item class<select value={cls} onChange={(e) => { setCls(e.currentTarget.value); setNote(''); }}><option value="">All classes</option>{classes.map((g) => <option key={g.c} value={g.c}>{g.name} ({g.names.length})</option>)}</select></label>
      </div>
      <p>This list has names and item classes only. It does not show modifiers or prices.</p>
      <div class="row" style="align-items:center">
        <p class="muted" role="status">{!data ? 'Loading uniques…' : names.length ? `${uniques(names.length)}${cls ? ` in ${className(cls).toLowerCase()}` : ''}` : 'No uniques match. Try part of the name, or another item class.'}</p>
        {names.length > 0 && <button onClick={async () => setNote((await copy(names.join('\n'))) ? `${names.length === 1 ? 'Name' : `${names.length} names`} copied, one on each line.` : 'Copying is blocked in this browser.')}>{names.length === 1 ? 'Copy name' : 'Copy names'}</button>}
        <span role="status">{note}</span>
      </div>
      {data && !names.length && cls && <div><button onClick={() => setCls('')}>Search all classes</button></div>}
      {groups.map((g) => <section key={g.c} class="stack un-group"><h2>{g.name} <span class="small muted">{g.names.length}</span></h2><ul class="bare un-names">{g.names.map((n) => <li key={n}>{n}</li>)}</ul></section>)}
      <p class="small muted">Names come from the game’s files, so some may not drop at the moment. Loot filters go by an item’s base and not its unique name, so these names cannot be pasted into a filter.</p>
    </div>
  );
}
