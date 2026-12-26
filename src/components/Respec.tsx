import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { Tree, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';
import { readOther, type Other } from '../lib/other';
import { respec } from '../lib/respec';
import { url } from '../lib/url';
import type { SavedBuild } from '../lib/character';
import { NeedCharacter, NumberInput } from './Shared';

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
export default function Respec() {
  const { data, error: loadError } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const saved = useSaved<SavedBuild>('build');
  const [code, setCode] = useState(''), [other, setOther] = useState<Other | null>(null), [error, setError] = useState(''), [spare, setSpare] = useState(0), [done, setDone] = useState<number[]>([]);
  const mine = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const same = !!mine && !!other && mine.cls === other.build.cls;
  const plan = useMemo(() => (tree && mine && other && same ? respec(tree, mine, other.build, spare) : null), [tree, mine, other, same, spare]);
  if (loadError) return <p class="error">{loadError}</p>;
  if (!tree || saved === undefined) return <p class="muted">Loading the passive tree…</p>;
  if (!mine?.nodes.size) return <NeedCharacter>Connect a character, or take some passives in the <a href={url('/planner')}>planner</a>, to plan a respec from them.</NeedCharacter>;
  const read = async (e: Event) => {
    e.preventDefault(); setError(''); setOther(null); setDone([]);
    try { setOther(await readOther(code, tree)); } catch (x) { setError((x as Error).message); }
  };
  const list = (ids: number[], from: 'refund' | 'take') => {
    const b = from === 'refund' ? mine : other!.build, named = ids.map((id) => ({ big: ['notable', 'keystone', 'jewel'].includes(tree.node(id).k), n: tree.info(id, b).n }));
    const big = named.filter((x) => x.big).map((x) => x.n), small = new Map<string, number>();
    for (const x of named) if (!x.big) small.set(x.n, (small.get(x.n) ?? 0) + 1);
    return <>{big.length > 0 && <div><strong>{big.join(', ')}</strong></div>}{small.size > 0 && <div class="small muted">{[...small].map(([n, c]) => (c > 1 ? `${n} (${c} times)` : n)).join(', ')}</div>}</>;
  };
  return (
    <div class="stack" style="gap:2.5rem">
      <form class="panel stack" onSubmit={read}>
        <label class="field">The build you want: a Path of Building code, or a build link from this site<textarea rows={3} spellcheck={false} value={code} onInput={(e) => { setCode(e.currentTarget.value); setError(''); }} /></label>
        <div class="row"><label class="field">Unspent points you have now<NumberInput min={0} max={123} style="width:7rem" value={spare} set={(n) => { setSpare(Math.round(n)); setDone([]); }} /></label><button class="main" disabled={!code.trim()}>Plan respec</button></div>
        <p class="small muted">Starts from the build in your planner. Nothing you have saved changes.</p>
        {error && <p class="error" role="alert">{error}</p>}
      </form>
      {other && !same && <p class="error" role="alert">That build is a {tree.cls(other.build.cls).name} and yours is a {tree.cls(mine.cls).name}. A character cannot change class, so there is no respec between them.</p>}
      {plan && <section class="stack" aria-live="polite">
        <h2 class="big">{plan.phases.length ? `Refund ${plan.refunds}, take ${plan.takes}` : 'Your passives already match'}</h2>
        {plan.short > 0 && <p class="notice">You need {points(plan.short)} more than you have to finish this. Steps in red are where you run short.</p>}
        {mine.asc !== other!.build.asc && <p class="notice">The two builds have different ascendancies. This plan covers the main tree only.</p>}
        {plan.phases.length > 0 && <ul class="bare">{plan.phases.map((p, i) => <li key={i}><label class={done.includes(i) ? 'check done' : 'check'}>
          <input type="checkbox" checked={done.includes(i)} onChange={() => setDone(done.includes(i) ? done.filter((x) => x !== i) : [...done, i])} />
          <div><h3>{i + 1}. {p.do === 'refund' ? 'Refund' : 'Take'} {points(p.ids.length)}</h3>{list(p.ids, p.do)}<div class={p.points < 0 ? 'small error' : 'small muted'}>{p.points < 0 ? `${points(-p.points)} short after this step` : `${points(p.points)} free after this step`}</div></div></label></li>)}</ul>}
        {plan.attributes.length > 0 && <p>{plan.attributes.length === 1 ? 'One attribute passive you keep uses' : `${plan.attributes.length} attribute passives you keep use`} a different attribute in the new build. The plan does not include changing {plan.attributes.length === 1 ? 'it' : 'them'}.</p>}
        <p class="small muted">Within a step, refund from the tips of a branch inwards and take from the tree outwards. Ascendancy passives, passives for a second weapon set and the gold cost of refunds are not included.</p>
      </section>}
    </div>
  );
}
