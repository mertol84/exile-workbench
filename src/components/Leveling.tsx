import '../styles/tree-tools.css';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved, useStored } from '../lib/store';
import { Tree, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';
import { CAMPAIGN_POINTS, earnedPoints, extend, MAX_POINTS, nextPassives, takeOrder, type Step } from '../lib/order';
import { url } from '../lib/url';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { INK, listed, NoBuild, points, TreeMap } from './Passives';
import { NumberInput } from './Shared';

interface Plan { level: number; campaign: number; extra: number[]; when: number }
/** Stands for the small passives left over once every notable, Keystone and jewel socket is taken. */
const REST = -1;
export default function Leveling() {
  const { data, error } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const saved = useSaved<SavedBuild>('build'), me = useSaved<SavedCharacter>('character');
  const [plan, setPlan, ready] = useStored<Plan>('levelling-plan', { level: 0, campaign: 0, extra: [], when: 0 });
  const [hide, setHide] = useState(false), [q, setQ] = useState(''), [tab, setTab] = useState<'order' | 'add' | null>(null), [note, setNote] = useState('');
  const [picked, setPicked] = useState<number | null>(null), [over, setOver] = useState<number | null>(null);
  const build = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const order = useMemo(() => (tree && build ? takeOrder(tree, build) : null), [tree, build]);
  const more = useMemo(() => (tree && build ? extend(tree, build, plan.extra) : null), [tree, build, plan.extra]);
  const used = tree && more ? tree.points(more.build).passive : 0, left = MAX_POINTS - used;
  const options = useMemo(() => (tree && more ? nextPassives(tree, more.build, left) : []), [tree, more, left]);
  const fit = useMemo(() => (tree && more ? [...more.build.nodes, ...tree.roots(more.build)].filter((id) => !tree.node(id).a) : []), [tree, more]);
  // The button that was pressed is gone afterwards, so the keyboard moves to the message.
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (note) said.current?.focus({ preventScroll: true }); }, [note, plan.extra]);
  if (error) return <p class="error">{error}</p>;
  if (!tree || saved === undefined || me === undefined || !ready) return <p class="muted">Loading the passive tree…</p>;
  if (!build || !order || !more || !build.nodes.size) return <NoBuild tree={tree}>Connect a character, or take some passives in the <a href={url('/planner')}>planner</a>, to get an order for them.</NoBuild>;

  // A character connected after the last edit here brings its own level.
  const own = plan.when > 0 && plan.when >= (me?.when ?? 0), level = own ? plan.level : me?.level ?? 1;
  const campaign = own ? plan.campaign : level >= 65 ? CAMPAIGN_POINTS : Math.min(CAMPAIGN_POINTS, Math.max(0, (me?.points.passive ?? 0) - level + 1));
  const edit = (c: Partial<Plan>) => setPlan({ level, campaign, extra: plan.extra, ...c, when: Date.now() });
  const inTree = tree.points(build).passive, earned = earnedPoints(level, campaign), free = earned - used;
  const names = (ids: number[]) => listed(ids.map((id) => tree.info(id, more.build).n));
  const steps: Step[] = [...order.steps, ...(order.rest.length ? [{ target: REST, path: order.rest, total: inTree }] : []), ...more.steps];
  const next = steps.find((s) => s.total > earned), label = (s: Step) => (s.target === REST ? 'Remaining small passives' : tree.info(s.target, more.build).n);
  const part = tab ?? (next || left <= 0 ? 'order' : 'add');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = options.filter((o) => { const i = tree.info(o.id, more.build), t = `${i.n} ${i.s.join(' ')}`.toLowerCase(); return words.every((w) => t.includes(w)); }), offered = found.slice(0, 6);
  // What is picked out on the tree: a step of the order, or a passive that could be added.
  const valid = (id: number | null) => (id === null ? undefined : part === 'add' ? offered.find((o) => o.id === id)?.id : steps.find((s) => s.target === id)?.target);
  const on = valid(over) ?? valid(picked) ?? (part === 'add' ? offered[0]?.id : next?.target);
  const way = on === undefined ? [] : part === 'add' ? tree.path(on, more.build) ?? [] : steps.find((s) => s.target === on)!.path, lit = new Set(way);
  const had = steps.filter((s) => s.total <= earned).flatMap((s) => s.path), later = steps.filter((s) => s.total > earned).flatMap((s) => s.path);
  const choose = (id: number) => { setPicked(id); setOver(null); };
  const stats = (id: number) => tree.info(id, more.build).s.map((l, n) => <span key={n} class="small">{l}</span>);
  const row = (s: Step) => { const before = s.target === REST ? s.path : s.path.slice(0, -1), added = more.steps.includes(s);
    return <li key={s.target} class={s.total <= earned ? 'had' : s === next ? 'soon' : undefined} onMouseEnter={() => setOver(s.target)}>
      <button class="tt-pick" aria-pressed={on === s.target} onClick={() => choose(s.target)}><span class="cost"><span class="sr">After this step, points used: </span>{s.total}</span>
        <span><strong>{label(s)}</strong><span class="small muted tt-tag"> {points(s.path.length)}{s.total <= earned ? ', earned' : s === next ? ', next' : ''}</span>{s.target !== REST && stats(s.target)}{before.length > 0 && <span class="small muted">{s.target === REST ? '' : 'On the way: '}{names(before)}</span>}</span></button>
      {added && <button class="plain" aria-label={`Remove ${label(s)}`} onClick={() => { edit({ extra: plan.extra.filter((x) => x !== s.target) }); setNote(`Removed ${label(s)}.`); }}>Remove</button>}</li>; };
  const visible = steps.filter((s) => !hide || s.total > earned);
  const headline: ComponentChildren = next ? <><p class="muted">Take next</p><h2 class="tt-name">{label(next)}</h2><p><strong>{points(next.total - earned)}</strong> away.{next.target !== REST && next.path.length > 1 && <span class="muted"> The route goes through {names(next.path.slice(0, -1))}.</span>}</p>{next.target !== REST && <div>{tree.info(next.target, more.build).s.map((l, i) => <div key={i} class="small">{l}</div>)}</div>}</>
    : left > 0 ? <><h2 class="tt-name">{points(left)} left to place</h2><p>You have enough points for every step in your order. Choose where the rest go before level 100.</p></>
      : <h2 class="tt-name">{left < 0 ? 'Too many passives' : 'Every point is planned'}</h2>;
  const width = (n: number) => `${Math.max(0, Math.min(100, (n / MAX_POINTS) * 100))}%`;
  return (
    <div class="stack" style="gap:2rem">
      <div class="tt-next">
        <section class="stack" style="gap:.5rem">{headline}
          {left < 0 && <p>This plan uses {points(-left)} more than a character can have.</p>}
          {free > 0 && <p class="notice">You have earned {points(free)} more than this plan uses.{me && level > me.level ? ` Your connected character is from level ${me.level}, so ` : ' If you have already spent them, '}<a href={url('/character')}>paste a new code</a> to bring in your current tree.</p>}</section>
        <section class="stack" aria-label="Your points">
          <div class="row"><label class="field">Level<NumberInput max={100} style="width:6rem" value={level} set={(v) => edit({ level: Math.min(100, Math.max(0, Math.round(v))) })} /></label>
            <label class="field">Points from the campaign, up to {CAMPAIGN_POINTS}<NumberInput min={0} max={CAMPAIGN_POINTS} style="width:6rem" value={campaign} set={(v) => edit({ campaign: Math.min(CAMPAIGN_POINTS, Math.max(0, Math.round(v))) })} /></label></div>
          <span class="bar" aria-hidden="true"><span style={{ width: width(Math.min(earned, used)), '--dot': INK.have }} />{used > earned && <span style={{ width: width(used - earned), '--dot': INK.later }} />}{free > 0 && <span style={{ width: width(free), '--dot': INK.add }} />}</span>
          <dl class="tt-legend"><div><dt style={{ '--dot': INK.have }}>Earned at level {Math.max(1, level)}</dt><dd>{earned}</dd></div>{used > earned && <div><dt style={{ '--dot': INK.later }}>Later in this plan</dt><dd>{used - earned}</dd></div>}{free > 0 && <div><dt style={{ '--dot': INK.add }}>Earned but not planned</dt><dd>{free}</dd></div>}<div><dt class="plain">Left to place, of {MAX_POINTS}</dt><dd>{left}</dd></div></dl>
          <p class="small muted">{points(MAX_POINTS - earned)} still to earn by level 100. {points(inTree)} in your planner build{used > inTree && `, and ${points(used - inTree)} added on this page`}.</p>
        </section>
      </div>
      <div class="tt-work">
        <div class="chips tt-switch" role="group" aria-label="What to show"><button aria-pressed={part === 'order'} onClick={() => { setTab('order'); setPicked(null); setOver(null); setNote(''); }}>Your order</button><button aria-pressed={part === 'add'} onClick={() => { setTab('add'); setPicked(null); setOver(null); setNote(''); }}>Add passives</button></div>
        <div class="tt-side"><TreeMap tree={tree} build={more.build} fit={fit} focus={way} ring={on === undefined || on === REST ? [] : [on]} label="Your order on the passive tree."
          layers={[{ name: later.length ? 'Later' : undefined, color: INK.later, ids: later.filter((id) => !lit.has(id)), hollow: true }, { name: 'Points earned', color: INK.have, ids: had }, { name: on === undefined ? undefined : on === REST ? 'Remaining small passives' : `Route to ${tree.info(on, more.build).n}`, color: INK.add, ids: way }]}
          onPick={(id) => { if (part === 'add' ? offered.some((o) => o.id === id) : steps.some((s) => s.target === id)) choose(id); }} /></div>
        <div class="stack tt-out">
          {part === 'order' ? <section class="stack"><h2>Your order</h2>
            <label class="tt-tick"><input type="checkbox" checked={hide} onChange={() => setHide(!hide)} /> Hide steps you have points for</label>
            {visible.length ? <ol class="tt-route" onMouseLeave={() => setOver(null)}>{visible.map(row)}</ol> : <p class="muted">You have enough points for every step.{left > 0 && ' Choose “Add passives” to plan more.'}</p>}
            {order.ascendancy.length > 0 && <p class="small">Ascendancy passives are separate: {names(order.ascendancy.filter((id) => tree.node(id).k === 'notable'))}</p>}
            <p class="small muted">The number is how many points you have used after each step. The order for your <a href={url('/planner')}>planner</a> build takes the closest notable, Keystone or jewel socket next. It does not know the order you really used, or which ones matter most early.</p></section>
          : <section class="stack"><h2>Add passives</h2>
            {left > 0 ? <>
              <p>{points(left)} left to place before level 100. What you add joins the end of your order.</p>
              <label class="field tt-search">Search by name or stat<input type="search" value={q} onInput={(e) => { setQ(e.currentTarget.value); setPicked(null); setOver(null); }} placeholder="For example, energy shield" /></label>
              {offered.length ? <ul class="bare tt-list" onMouseLeave={() => setOver(null)}>{offered.map((o) => { const i = tree.info(o.id, more.build); return <li key={o.id} onMouseEnter={() => setOver(o.id)}><button class="tt-pick" aria-pressed={on === o.id} onClick={() => choose(o.id)}><span class="cost"><span class="sr">Costs </span>{o.cost}<span class="sr"> {o.cost === 1 ? 'point' : 'points'}</span></span><span><strong>{i.n}</strong>{stats(o.id)}</span></button>
                <button class="plain" aria-label={`Add ${i.n}`} onClick={() => { edit({ extra: [...plan.extra, o.id] }); setTab('add'); setPicked(null); setOver(null); setNote(`Added ${i.n} to the end of your order for ${points(o.cost)}.`); }}>Add to order</button></li>; })}</ul> : <p class="muted">Nothing within {points(left)} matches.</p>}
              {found.length > 6 && <p class="small muted">Showing 6 of {found.length}. Search to narrow them down.</p>}
              <p class="small muted">Passives that add to a stat you already have come first, then the closest. This does not measure damage or survival.</p>
            </> : <p>{left < 0 ? `This plan uses ${points(-left)} more than a character can have.` : `All ${MAX_POINTS} points are planned.`}</p>}</section>}
          <div role="status" class="tt-notes">{note && <p class="tt-note" ref={said} tabIndex={-1}><span>{note}</span><button class="plain" onClick={() => setNote('')}>Close</button></p>}</div>
        </div>
      </div>
    </div>
  );
}
