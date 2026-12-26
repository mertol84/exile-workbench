import '../styles/tree-tools.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { Tree, type Build, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';
import { readOther, type Other } from '../lib/other';
import { holders } from '../lib/holders';
import { respec } from '../lib/respec';
import { url } from '../lib/url';
import type { SavedBuild } from '../lib/character';
import { INK, listed, NoBuild, points, TreeMap } from './Passives';
import { NumberInput } from './Shared';

export default function Respec() {
  const { data, error: loadError } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const saved = useSaved<SavedBuild>('build');
  const [code, setCode] = useState(''), [other, setOther] = useState<Other | null>(null), [error, setError] = useState(''), [spare, setSpare] = useState(0), [done, setDone] = useState<number[]>([]);
  const [over, setOver] = useState<number | null>(null), goal = useRef<HTMLHeadingElement>(null), box = useRef<HTMLTextAreaElement>(null), again = useRef(false);
  const mine = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const same = !!mine && !!other && mine.cls === other.build.cls;
  const plan = useMemo(() => (tree && mine && other && same ? respec(tree, mine, other.build, spare) : null), [tree, mine, other, same, spare]);
  const fit = useMemo(() => (tree && mine ? [mine, ...(other && same ? [other.build] : [])].flatMap((b) => [...b.nodes, ...tree.roots(b)]).filter((id) => !tree.node(id).a) : []), [tree, mine, other, same]);
  // The form and the plan take each other's place, so the keyboard follows.
  useEffect(() => { if (same) goal.current?.focus({ preventScroll: true }); else if (again.current) box.current?.select(); again.current = false; }, [other]);
  if (loadError) return <p class="error">{loadError}</p>;
  if (!tree || saved === undefined) return <p class="muted">Loading the passive tree…</p>;
  if (!mine?.nodes.size) return <NoBuild tree={tree}>Connect a character, or take some passives in the <a href={url('/planner')}>planner</a>, to plan a respec from them.</NoBuild>;
  const read = async (e: Event) => {
    e.preventDefault(); setError(''); setOther(null); setDone([]); setOver(null);
    try { setOther(await readOther(code, tree, await holders())); } catch (x) { setError((x as Error).message); }
  };
  const title = (b: Build) => { const c = tree.cls(b.cls); return c.ascendancies.find((a) => a.id === b.asc)?.name ?? c.name; };
  const list = (ids: number[], from: 'refund' | 'take') => {
    const b = from === 'refund' ? mine : other!.build, big = (id: number) => ['notable', 'keystone', 'jewel'].includes(tree.node(id).k), name = (id: number) => tree.info(id, b).n;
    const large = ids.filter(big), small = ids.filter((id) => !big(id));
    return <>{large.length > 0 && <p><strong>{large.map(name).join(', ')}</strong></p>}{small.length > 0 && <p class="small muted">{listed(small.map(name))}</p>}</>;
  };
  // The tree as it stands after the ticked steps, with the step in question picked out.
  const main = (b: Build) => [...b.nodes].filter((id) => !tree.node(id).a), now = new Set(main(mine)), next = plan ? plan.phases.findIndex((_, i) => !done.includes(i)) : -1;
  for (const i of done) for (const id of plan?.phases[i]?.ids ?? []) if (plan!.phases[i].do === 'refund') now.delete(id); else now.add(id);
  const at = over ?? next, step = new Set(plan?.phases[at]?.ids ?? []), want = new Set(plan ? main(other!.build) : main(mine));
  const drop = [...now].filter((id) => !want.has(id)), add = [...want].filter((id) => !now.has(id)), keep = [...now].filter((id) => want.has(id));
  const map = <div class="tt-side"><TreeMap tree={tree} build={mine} fit={fit} label={plan ? 'What to refund, take and keep on the passive tree.' : 'Your build on the passive tree.'}
    layers={plan ? [{ name: 'Keep', color: INK.have, ids: keep }, { color: INK.drop, ids: drop.filter((id) => !step.has(id)), hollow: true, faint: true }, { color: INK.add, ids: add.filter((id) => !step.has(id)), faint: true },
      { name: drop.length ? 'Refund' : undefined, color: INK.drop, ids: drop.filter((id) => step.has(id)), hollow: true }, { name: add.length ? 'Take' : undefined, color: INK.add, ids: add.filter((id) => step.has(id)) }] : [{ name: 'Your passives', color: INK.have, ids: keep }]} />
    {plan && at >= 0 && <p class="small muted tt-aside">Bright: step {at + 1}. Faint: the other steps.</p>}</div>;
  const unspent = <label class="field">Unspent points you have now<NumberInput min={0} max={123} style="width:7rem" value={spare} set={(n) => { setSpare(Math.round(n)); setDone([]); }} /></label>;
  return (
    <div class="stack" style="gap:2rem">
      <div class="tt-versus">
        <section><h2 class="tt-name"><span class="sr">From: </span>{title(mine)}</h2><p class="muted">Your planner build, with {points(tree.points(mine).passive)} in passives. Nothing you have saved changes.</p>{plan && unspent}</section>
        {plan ? <section><h2 class="tt-name tt-goal" ref={goal} tabIndex={-1}><span class="sr">To: </span>{other!.name}</h2><p class="muted">The build you want{other!.name.endsWith(title(other!.build)) ? '' : `, ${title(other!.build)}`}, with {points(tree.points(other!.build).passive)} in passives.</p>
          <button onClick={() => { again.current = true; setOther(null); setDone([]); setOver(null); }}>Choose another build</button></section>
          : <form onSubmit={read}><label class="field" style="width:100%">Path of Building code of the build you want, or a build link from this site<textarea ref={box} rows={3} spellcheck={false} value={code} onInput={(e) => { setCode(e.currentTarget.value); setError(''); }} /></label>
            <div class="row">{unspent}<button class="main" disabled={!code.trim()}>Plan respec</button></div>
            {error && <p class="error" role="alert">{error}</p>}
            {other && !same && <p class="error" role="alert">That build is a {tree.cls(other.build.cls).name} and yours is a {tree.cls(mine.cls).name}. A character cannot change class, so there is no respec between them.</p>}</form>}
      </div>
      {!plan && map}
      {plan && <>
        {plan.phases.length ? <dl class="tt-figures"><div><dt>To refund</dt><dd class="error">{plan.refunds}</dd></div><div><dt>To take</dt><dd class="up">{plan.takes}</dd></div><div><dt>{plan.short ? 'Points you still need' : 'Points left at the end'}</dt><dd>{plan.short || plan.phases.at(-1)!.points}</dd></div></dl> : <h2 class="big">Your passives already match</h2>}
        {plan.short > 0 && <p>You cannot finish this with the points you have. The steps below say where you run short.</p>}
        {mine.asc !== other!.build.asc && <p class="notice">The two builds have different ascendancies. This plan covers the main tree only.</p>}
        <div class="tt-work">
          {plan.phases.length > 0 && <div class="stack tt-near" role="status"><h2>{done.length === plan.phases.length ? 'Every step is done' : `${done.length} of ${plan.phases.length} ${plan.phases.length === 1 ? 'step' : 'steps'} done`}</h2><span class="bar"><span style={{ width: `${(done.length / plan.phases.length) * 100}%` }} /></span></div>}
          {map}
          <div class="stack tt-out">
            {plan.phases.length > 0 && <ol class="bare tt-steps" onMouseLeave={() => setOver(null)}>{plan.phases.map((p, i) => <li key={i} class={`${done.includes(i) ? 'done' : ''} ${i === at ? 'at' : ''}`} onMouseEnter={() => setOver(i)}><label>
              <input type="checkbox" checked={done.includes(i)} onFocus={() => setOver(i)} onBlur={() => setOver(null)} onChange={() => { setOver(null); setDone((d) => (d.includes(i) ? d.filter((x) => x !== i) : [...d, i])); }} />
              <div><h3 class={p.do === 'refund' ? 'error' : 'up'}>{i + 1}. {p.do === 'refund' ? 'Refund' : 'Take'} {points(p.ids.length)}</h3>{list(p.ids, p.do)}<p class={p.points < 0 ? 'small error' : 'small'}>{p.points < 0 ? `${points(-p.points)} short after this step` : `${points(p.points)} free after this step`}</p></div></label></li>)}</ol>}
            {plan.attributes.length > 0 && <p>{plan.attributes.length === 1 ? 'One attribute passive you keep uses' : `${plan.attributes.length} attribute passives you keep use`} a different attribute in the new build. The plan does not include changing {plan.attributes.length === 1 ? 'it' : 'them'}.</p>}
            <p class="small muted">Within a step, refund from the tips of a branch inwards and take from the tree outwards. Ascendancy passives, passives for a second weapon set and the gold cost of refunds are not included.</p>
          </div>
        </div>
      </>}
    </div>
  );
}
