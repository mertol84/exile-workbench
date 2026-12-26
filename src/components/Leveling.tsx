import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved, useStored } from '../lib/store';
import { Tree, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';
import { CAMPAIGN_POINTS, earnedPoints, extend, MAX_POINTS, nextPassives, takeOrder, type Step } from '../lib/order';
import { url } from '../lib/url';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { NeedCharacter, NumberInput } from './Shared';

interface Plan { level: number; campaign: number; extra: number[]; when: number }
const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
export default function Leveling() {
  const { data, error } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const saved = useSaved<SavedBuild>('build'), me = useSaved<SavedCharacter>('character');
  const [plan, setPlan, ready] = useStored<Plan>('levelling-plan', { level: 0, campaign: 0, extra: [], when: 0 });
  const [hide, setHide] = useState(false), [q, setQ] = useState('');
  const build = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const order = useMemo(() => (tree && build ? takeOrder(tree, build) : null), [tree, build]);
  const more = useMemo(() => (tree && build ? extend(tree, build, plan.extra) : null), [tree, build, plan.extra]);
  const used = tree && more ? tree.points(more.build).passive : 0, left = MAX_POINTS - used;
  const options = useMemo(() => (tree && more ? nextPassives(tree, more.build, left) : []), [tree, more, left]);
  if (error) return <p class="error">{error}</p>;
  if (!tree || saved === undefined || me === undefined || !ready) return <p class="muted">Loading the passive tree…</p>;
  if (!build || !order || !more || !build.nodes.size) return <NeedCharacter>Connect a character, or take some passives in the <a href={url('/planner')}>planner</a>, to get an order for them.</NeedCharacter>;

  // A character connected after the last edit here brings its own level.
  const own = plan.when > 0 && plan.when >= (me?.when ?? 0), level = own ? plan.level : me?.level ?? 1;
  const campaign = own ? plan.campaign : level >= 65 ? CAMPAIGN_POINTS : Math.min(CAMPAIGN_POINTS, Math.max(0, (me?.points.passive ?? 0) - level + 1));
  const edit = (c: Partial<Plan>) => setPlan({ level, campaign, extra: plan.extra, ...c, when: Date.now() });
  const inTree = tree.points(build).passive, earned = earnedPoints(level, campaign), free = earned - used;
  const names = (ids: number[]) => [...ids.reduce((m, id) => { const n = tree.info(id, more.build).n; return m.set(n, (m.get(n) ?? 0) + 1); }, new Map<string, number>())].map(([n, c]) => (c > 1 ? `${n} (${c} times)` : n)).join(', ');
  const next = [...order.steps, ...(order.rest.length ? [{ target: -1, path: order.rest, total: inTree }] : []), ...more.steps].find((s) => s.total > earned);
  const row = (s: Step, added = false) => { const i = tree.info(s.target, more.build), before = names(s.path.slice(0, -1));
    return <li key={s.target} class={s.total <= earned ? 'done' : s.target === next?.target ? 'next' : undefined}><span class="cost" title="Points used after this step">{s.total}</span>
      <div><strong>{i.n}</strong> <span class="small muted">{points(s.path.length)}</span>{added && <> <button class="plain small" aria-label={`Remove ${i.n}`} onClick={() => edit({ extra: plan.extra.filter((x) => x !== s.target) })}>Remove</button></>}{i.s.map((l, n) => <div key={n} class="small">{l}</div>)}{before && <div class="small muted">On the way: {before}</div>}</div></li>; };
  const shown = (s: Step) => !hide || s.total > earned;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = options.filter((o) => { const i = tree.info(o.id, more.build), t = `${i.n} ${i.s.join(' ')}`.toLowerCase(); return words.every((w) => t.includes(w)); });
  return (
    <div class="split levelling">
      <div class="stack" style="gap:2rem">
        <section class="stack"><h2>Plan your remaining points</h2>
          {left > 0 ? <>
            <p>{points(left)} left to place before level 100. Choose where they go and they join the end of your order.</p>
            <label class="field">Search by name or stat<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder="For example, energy shield" /></label>
            {found.length ? <ul class="bare">{found.slice(0, 6).map((o) => { const i = tree.info(o.id, more.build); return <li key={o.id} class="modline row" style="justify-content:space-between;align-items:start;flex-wrap:nowrap"><div><strong>{i.n}</strong> <span class="small muted">{points(o.cost)}</span>{i.s.map((l, n) => <div key={n} class="small">{l}</div>)}</div><button aria-label={`Add ${i.n}`} onClick={() => edit({ extra: [...plan.extra, o.id] })}>Add</button></li>; })}</ul> : <p class="muted">Nothing within {points(left)} matches.</p>}
            {found.length > 6 && <p class="small muted">Showing 6 of {found.length}. Search to narrow them down.</p>}
            <p class="small muted">Passives that add to a stat you already have come first, then the closest. This does not measure damage or survival.</p>
          </> : <p>{left < 0 ? `This plan uses ${points(-left)} more than a character can have.` : `All ${MAX_POINTS} points are planned.`}</p>}
        </section>
        <section class="stack"><h2>Your order</h2>
          <ol class="bare route">{order.steps.filter(shown).map((s) => row(s))}
            {order.rest.length > 0 && (!hide || inTree > earned) && <li class={inTree <= earned ? 'done' : next?.target === -1 ? 'next' : undefined}><span class="cost">{inTree}</span><div><strong>Remaining small passives</strong> <span class="small muted">{points(order.rest.length)}</span><div class="small muted">{names(order.rest)}</div></div></li>}
            {more.steps.filter(shown).map((s) => row(s, true))}</ol>
          {hide && !next && <p class="muted">You have enough points for every step. Add more above.</p>}</section>
      </div>
      <aside class="panel stack sticky">
        <h2>Your points</h2>
        <div class="row"><label class="field">Level<NumberInput max={100} style="width:6rem" value={level} set={(v) => edit({ level: Math.min(100, Math.max(0, Math.round(v))) })} /></label>
          <label class="field">From campaign<NumberInput min={0} max={CAMPAIGN_POINTS} style="width:6rem" value={campaign} set={(v) => edit({ campaign: Math.min(CAMPAIGN_POINTS, Math.max(0, Math.round(v))) })} /></label></div>
        <table class="tight"><tbody>
          <tr><td>Earned at level {Math.max(1, level)}</td><td class="num"><strong>{earned}</strong></td></tr>
          <tr><td>Still to earn by level 100</td><td class="num">{MAX_POINTS - earned}</td></tr>
          <tr><td>In your planner build</td><td class="num">{inTree}</td></tr>
          {used > inTree && <tr><td>Added on this page</td><td class="num">{used - inTree}</td></tr>}
          <tr><td>Left to place, of {MAX_POINTS}</td><td class="num"><strong>{left}</strong></td></tr></tbody></table>
        {free > 0 && <p class="notice">You have earned {points(free)} more than this plan uses.{me && level > me.level ? ` Your connected character is from level ${me.level}, so ` : ' If you have already spent them, '}<a href={url('/character')}>paste a new code</a> to bring in your current tree.</p>}
        {next && <p>Next: <strong>{next.target < 0 ? 'Remaining small passives' : tree.info(next.target, more.build).n}</strong>, {points(next.total - earned)} away.</p>}
        <label><input type="checkbox" checked={hide} onChange={() => setHide(!hide)} /> Hide steps you have points for</label>
        {order.ascendancy.length > 0 && <p class="small">Ascendancy passives are separate: {names(order.ascendancy.filter((id) => tree.node(id).k === 'notable'))}</p>}
        <p class="small muted">The order for your <a href={url('/planner')}>planner</a> build takes the closest notable, Keystone or jewel socket next. It does not know the order you really used, or which ones matter most early.</p>
      </aside>
    </div>
  );
}
