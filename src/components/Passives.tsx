import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { save, useSaved } from '../lib/store';
import { Tree, type TreeData } from '../lib/tree';
import { decodeBuild, encodeBuild } from '../lib/share';
import { url } from '../lib/url';
import type { SavedBuild } from '../lib/character';
import { NeedCharacter } from './Shared';

const NUM = /\d+(?:\.\d+)?/g, blank = (l: string) => l.replace(NUM, '#');
const KIND: Record<string, string> = { notable: 'Notable', keystone: 'Keystone', small: 'Small passive', jewel: 'Jewel socket' };
export default function Passives() {
  const { data, error } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const saved = useSaved<SavedBuild>('build');
  const [q, setQ] = useState(''), [kind, setKind] = useState('notable'), [sort, setSort] = useState('near'), [note, setNote] = useState(''), [all, setAll] = useState(false);
  const build = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const from = useMemo(() => (tree && build ? tree.reach(build) : new Map<number, number | undefined>()), [tree, build]);
  const stats = useMemo(() => [...new Set(Object.values(data?.nodes ?? {}).flatMap((n) => n.s ?? []).filter((l) => l.match(NUM)?.length === 1).map(blank))].sort((a, b) => a.replace(/^\W+/, '').localeCompare(b.replace(/^\W+/, ''))), [data]);
  if (error) return <p class="error">{error}</p>;
  if (!tree || saved === undefined) return <p class="muted">Loading the passive tree…</p>;
  if (!build) return <NeedCharacter>Connect a character, or start a build in the <a href={url('/planner')}>planner</a>, to measure distances from it.</NeedCharacter>;
  const text = q.trim().toLowerCase(), exact = stats.find((s) => s.toLowerCase() === text);
  const hit = (l: string) => (exact ? blank(l) === exact : l.toLowerCase().includes(text));
  const gain = (id: number) => tree.info(id, build).s.filter(hit).reduce((n, l) => n + Number(l.match(NUM)?.[0] ?? 0), 0);
  const rows = text.length < 3 && kind !== 'keystone' && kind !== 'jewel' ? [] : [...from.keys()].flatMap((id) => {
    const node = tree.node(id), info = tree.info(id, build);
    if (node.k !== kind || (text.length >= 3 && !(info.s.some(hit) || (!exact && info.n.toLowerCase().includes(text))))) return [];
    const route: number[] = [];
    for (let at: number | undefined = id; at !== undefined; at = from.get(at)) route.push(at);
    return [{ id, ...info, a: node.a, cost: route.length, total: exact ? route.reduce((n, x) => n + gain(x), 0) : 0 }];
  }).sort((a, b) => (sort === 'value' && exact ? b.total / b.cost - a.total / a.cost : a.cost - b.cost) || a.n.localeCompare(b.n));
  const take = (id: number, name: string, cost: number) => {
    const next = tree.add(id, build);
    if (next === build || !saved || !save('build', { ...saved, b: encodeBuild(next, tree.data) })) { setNote(`${name} could not be added.`); return; }
    setNote(`Added ${name} to your planner build for ${cost} ${cost === 1 ? 'point' : 'points'}.`);
  };
  return (
    <div class="stack">
      <datalist id="stats">{stats.map((s) => <option key={s} value={s} />)}</datalist>
      <div class="row">
        <label class="field" style="flex:1 1 20rem">Stat or name<input type="search" list="stats" placeholder="For example, cold damage" value={q} onInput={(e) => { setQ(e.currentTarget.value); setAll(false); }} /></label>
        <label class="field">Show<select value={kind} onChange={(e) => setKind(e.currentTarget.value)}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}s</option>)}</select></label>
        <label class="field">Sort by<select value={exact ? sort : 'near'} disabled={!exact} onChange={(e) => setSort(e.currentTarget.value)}><option value="near">Fewest points</option><option value="value">Most stat per point</option></select></label>
      </div>
      <p class="small muted" role="status">{rows.length ? `${rows.length} found, measured from the ${tree.points(build).passive} passives in your planner build.` : text.length < 3 && (kind === 'notable' || kind === 'small') ? 'Type at least three letters. Choose a suggestion to compare stat per point.' : 'No reachable passives match. Try fewer words or another type.'}</p>
      {note && <p role="status">{note} <a href={url('/planner')}>Open planner</a></p>}
      {rows.length > 0 && <div class="scroll"><table>
        <thead><tr><th class="num">Points</th><th>Passive</th>{exact && <th class="num">Total on the way</th>}<th><span class="sr">Add</span></th></tr></thead>
        <tbody>{rows.slice(0, all ? Infinity : 40).map((r) => <tr key={r.id}><td class="num"><strong class="cost">{r.cost}</strong></td>
          <td><strong>{r.n}</strong>{r.a && <span class="small muted"> (Ascendancy)</span>}{r.s.map((l, i) => <div key={i} class={text.length >= 3 && hit(l) ? 'small' : 'small muted'}>{l}</div>)}</td>
          {exact && <td class="num">{Math.round(r.total * 100) / 100}</td>}
          <td class="num"><button class="plain" aria-label={`Add ${r.n} to planner`} onClick={() => take(r.id, r.n, r.cost)}>Add to planner</button></td></tr>)}</tbody></table></div>}
      {!all && rows.length > 40 && <button onClick={() => setAll(true)}>Show all {rows.length}</button>}
    </div>
  );
}
