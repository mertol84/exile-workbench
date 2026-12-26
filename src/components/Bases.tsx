import { useMemo, useState } from 'preact/hooks';
import { baseDps, COLUMNS, columnsOf, defences, findBases, isForged, sortBases, type Base, type BaseFile, type Column } from '../lib/bases';
import { useJson } from '../lib/useJson';
import { NumberInput } from './Shared';

const CELL: Partial<Record<Column, (b: Base) => string | undefined>> = {
  dps: (b) => baseDps(b)?.toFixed(1), d: (b) => b.d && `${b.d[0]} to ${b.d[1]}`, aps: (b) => b.aps?.toFixed(2), cr: (b) => b.cr && `${b.cr}%` || undefined, bl: (b) => (b.bl ? `${b.bl}%` : undefined),
};
const attributes = (b: Base) => ['Str', 'Dex', 'Int'].flatMap((n, i) => (b.r[i + 1] ? [`${b.r[i + 1]} ${n}`] : [])).join(', ');

export default function Bases() {
  const { data, error } = useJson<BaseFile>('/data/base-stats.json');
  const [chosen, setCls] = useState('Body Armours'), [kind, setKind] = useState(''), [level, setLevel] = useState(0), [forged, setForged] = useState(false), [search, setSearch] = useState('');
  const [by, setBy] = useState<Column | 'n'>('lv'), [down, setDown] = useState(true);
  const cls = data && !data[chosen] ? Object.keys(data)[0] : chosen, pool = useMemo(() => (data?.[cls] ?? []).filter((b) => forged || !isForged(b)), [data, cls, forged]);
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data) return <p class="muted" role="status">Loading bases…</p>;
  const kinds = defences(pool), type = kinds.includes(kind) ? kind : '', columns = columnsOf(pool), order = by === 'n' || columns.includes(by) ? by : 'l';
  const rows = sortBases(findBases(pool, { level, kind: type, forged, search }), order, down), needs = pool.some((b) => attributes(b)), open = pool.some((b) => !b.r[0]);
  // Numbers start with the highest, names with A.
  const sort = (c: Column | 'n') => { setDown(c === order ? !down : c !== 'n'); setBy(c); };
  const head = (c: Column | 'n', name: string) => <th key={c} scope="col" class={c === 'n' ? undefined : 'num'} aria-sort={c === order ? (down ? 'descending' : 'ascending') : undefined}>
    <button type="button" class="plain" onClick={() => sort(c)}>{name}{c === order && <span aria-hidden="true"> {down ? '↓' : '↑'}</span>}</button></th>;
  return (
    <div class="stack" style="gap:1.5rem">
      <section class="panel stack" aria-label="Bases to compare">
        <div class="row">
          <label class="field" style="flex:1 1 12rem">Item class<select value={cls} onChange={(e) => { setCls(e.currentTarget.value); setKind(''); }}>{Object.keys(data).map((c) => <option key={c}>{c}</option>)}</select></label>
          {kinds.length > 0 && <label class="field" style="flex:1 1 12rem">Defence type<select value={type} onChange={(e) => setKind(e.currentTarget.value)}><option value="">Any</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select></label>}
          <label class="field">Highest level required<NumberInput min={0} max={100} value={level} set={(n) => setLevel(Math.round(n))} /></label>
          <label class="field" style="flex:1 1 12rem">Name or implicit<input type="search" value={search} onInput={(e) => setSearch(e.currentTarget.value)} /></label>
        </div>
        <label class="row" style="align-items:center;gap:.6rem;flex-wrap:nowrap"><input type="checkbox" checked={forged} onChange={(e) => setForged(e.currentTarget.checked)} />Include Runeforged and Runemastered bases</label>
        <p role="status"><strong>{rows.length}</strong> of {pool.length} bases{level ? ` you can wear by level ${level}` : ''}</p>
      </section>
      {rows.length ? <div class="scroll" tabIndex={0} role="group" aria-label={`Table of ${cls.toLowerCase()}`}><table class="bf-table">
        <thead><tr>{head('n', 'Base')}{columns.map((c) => head(c, COLUMNS[c].name))}{needs && <th scope="col">Attributes required</th>}</tr></thead>
        <tbody>{rows.map((b) => <tr key={b.n}><th scope="row">{b.n}{b.i?.map((line) => <span key={line} class="small prefix">{line}</span>)}</th>
          {columns.map((c) => <td key={c} class="num">{(CELL[c] ?? COLUMNS[c].of)(b) ?? <span class="muted">–<span class="sr">None</span></span>}</td>)}{needs && <td>{attributes(b) || <span class="muted">None</span>}</td>}</tr>)}</tbody></table></div>
        : <p class="muted">No base matches. Raise the level or clear the search.</p>}
      <p class="small muted">Choose a column name to sort by it. These are the numbers of a base before quality, modifiers and runes. Physical DPS is the average physical damage times attacks per second, so it leaves out critical hits and any other damage.
        {open && ' A base without a required level has none in the game data, so the level limit does not hide it.'} Some bases may only come from certain content, which the data does not show.</p>
    </div>
  );
}
