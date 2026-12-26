import '../styles/tree-tools.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { Tree, type Build, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';
import type { Gear } from '../lib/pob';
import { readOther, type Other } from '../lib/other';
import { holders } from '../lib/holders';
import { compareBuilds } from '../lib/compare';
import { url } from '../lib/url';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { INK, NoBuild, points, TreeMap } from './Passives';

type Big = { id: number; k: string; n: string; s: string[] };
const PARTS = { passives: 'Passives', stats: 'Stats', skills: 'Skills', gear: 'Gear' };
const round = (n: number) => Math.round(n * 100) / 100;

export default function Compare() {
  const { data, error: loadError } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const saved = useSaved<SavedBuild>('build'), me = useSaved<SavedCharacter>('character');
  const [code, setCode] = useState(''), [other, setOther] = useState<Other | null>(null), [error, setError] = useState(''), [all, setAll] = useState(false);
  const [part, setPart] = useState<keyof typeof PARTS>('passives'), [picked, setPicked] = useState<number | null>(null), [over, setOver] = useState<number | null>(null);
  const them = useRef<HTMLHeadingElement>(null), box = useRef<HTMLTextAreaElement>(null), again = useRef(false);
  const mine = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const diff = useMemo(() => (tree && mine && other ? compareBuilds(tree, mine, other.build) : null), [tree, mine, other]);
  const sets = useMemo(() => mine && { a: [...mine.nodes].filter((id) => !other?.build.nodes.has(id)), b: [...(other?.build.nodes ?? [])].filter((id) => !mine.nodes.has(id)), both: [...mine.nodes].filter((id) => other?.build.nodes.has(id)) }, [mine, other]);
  const fit = useMemo(() => (tree && mine ? [mine, ...(other ? [other.build] : [])].flatMap((b) => [...b.nodes, ...tree.roots(b)]).filter((id) => !tree.node(id).a) : []), [tree, mine, other]);
  // The form and its result take each other's place, so the keyboard follows.
  useEffect(() => { if (other) them.current?.focus({ preventScroll: true }); else if (again.current) box.current?.select(); again.current = false; }, [other]);
  if (loadError) return <p class="error">{loadError}</p>;
  if (!tree || !data || saved === undefined || me === undefined) return <p class="muted">Loading the passive tree…</p>;
  if (!mine || !sets) return <NoBuild tree={tree}>Connect a character, or start a build in the <a href={url('/planner')}>planner</a>, to compare it with another build.</NoBuild>;
  const read = async (e: Event) => {
    e.preventDefault(); setError(''); setAll(false); setPicked(null); setOver(null); setPart('passives');
    try { setOther(await readOther(code, tree, await holders())); } catch (x) { setError((x as Error).message); }
  };
  const title = (b: Build) => { const c = tree.cls(b.cls); return c.ascendancies.find((a) => a.id === b.asc)?.name ?? c.name; };
  const spent = (b: Build) => { const p = tree.points(b); return `${points(p.passive)} in passives, ${p.ascendancy} in the ascendancy`; };
  const names = [...new Set([...(saved?.skills ?? []), ...(other?.skills ?? [])].map((s) => s.n).filter(Boolean))];
  const slots = other?.gear.length && me ? [...new Set([...me.gear, ...other.gear].map((g) => g.slot))] : [];
  const item = (g?: Gear) => g ? <div class={`rarity-${g.rarity}`}><strong class="item-name">{g.name}</strong><div class="small muted">{g.base}</div>{g.lines.map((l, i) => <div key={i} class="small">{l}</div>)}</div> : <span class="muted">Empty</span>;
  const heads = <li class="top" aria-hidden="true"><span /><span class="tt-you">You</span><span class="tt-them">Them</span></li>;
  const count = { passives: diff ? diff.onlyA.length + diff.onlyB.length : 0, stats: diff?.stats.length ?? 0, skills: names.length, gear: slots.length };
  const ring = over ?? picked;
  const only = (heading: string, list: Big[], tone: string) => <section class="tt-only"><h3 class={tone}>{heading}</h3>
    {list.length ? <ul class="bare" onMouseLeave={() => setOver(null)}>{list.map((n) => <li key={n.id}><button aria-pressed={picked === n.id} onMouseEnter={() => setOver(n.id)} onClick={() => setPicked(picked === n.id ? null : n.id)}>
      <span><strong>{n.n}</strong>{n.k === 'keystone' ? <span class="small muted"> (Keystone)</span> : tree.node(n.id).a && <span class="small muted"> (Ascendancy)</span>}</span>{n.s.map((l, i) => <span key={i} class="small muted">{l}</span>)}</button></li>)}</ul> : <p class="muted">No notables or Keystones.</p>}</section>;
  const map = <div class="tt-side"><TreeMap tree={tree} build={mine} fit={fit} focus={ring === null ? [] : [ring]} ring={ring === null ? [] : [ring]} label={other ? 'Both builds on the passive tree.' : 'Your build on the passive tree.'}
    layers={other ? [{ name: 'Both', color: INK.both, ids: sets.both }, { name: 'Only them', color: INK.them, ids: sets.b, hollow: true }, { name: 'Only you', color: INK.have, ids: sets.a }] : [{ name: 'Your passives', color: INK.have, ids: mine.nodes }]} /></div>;
  const amount = (n: number, max: number, color: string, more: boolean) => <span class="tt-amount" style={{ '--dot': color }}><span>{more ? <strong>{round(n)}</strong> : <span class="muted">{round(n)}</span>}</span><span class="bar"><span style={{ width: `${Math.max(0, Math.min(100, (n / max) * 100)) || 0}%` }} /></span></span>;
  return (
    <div class="stack" style="gap:2rem">
      <div class="tt-versus">
        <section><h2 class="tt-name"><span class="sr">You: </span>{title(mine)}</h2><p class="muted">Your planner build. {spent(mine)}.</p></section>
        {other ? <section><h2 class="tt-name them" ref={them} tabIndex={-1}><span class="sr">Them: </span>{other.name}</h2><p class="muted">{other.name.endsWith(title(other.build)) ? '' : `${title(other.build)}. `}{spent(other.build)}.</p>
          <button onClick={() => { again.current = true; setOther(null); }}>Compare another build</button></section>
          : <form onSubmit={read}><label class="field" style="width:100%">Their Path of Building code, or a build link from this site<textarea ref={box} rows={3} spellcheck={false} value={code} onInput={(e) => { setCode(e.currentTarget.value); setError(''); }} /></label>
            <button class="main" disabled={!code.trim()}>Compare builds</button>{error && <p class="error" role="alert">{error}</p>}<p class="small muted">Nothing you have saved changes.</p></form>}
      </div>
      {!other && map}
      {other && diff && <>
        <section class="tt-share" aria-label="Passives in each build"><div class="parts" aria-hidden="true">{([[sets.a, INK.have], [sets.both, INK.both], [sets.b, INK.them]] as const).map(([ids, color]) => ids.length > 0 && <span key={color} style={{ '--dot': color, flex: ids.length }} />)}</div>
          <ul class="bare"><li><strong class="tt-you">{sets.a.length}</strong> only you</li><li><strong>{diff.shared}</strong> in both</li><li><strong class="tt-them">{sets.b.length}</strong> only them</li></ul>
          <p class="small muted">Counts every passive, including small and Ascendancy ones.</p></section>
        <div class="chips tt-switch" role="group" aria-label="What to compare">{(Object.keys(PARTS) as (keyof typeof PARTS)[]).filter((k) => k === 'passives' || k === 'stats' || count[k]).map((k) => <button key={k} aria-pressed={part === k} onClick={() => setPart(k)}>{PARTS[k]} ({count[k]})</button>)}</div>
        {part === 'passives' && <section class="stack"><h2>Notables and Keystones that differ</h2><div class="tt-three">{only('Only you', diff.onlyA, 'tt-you')}{map}{only('Only them', diff.onlyB, 'tt-them')}</div></section>}
        {part === 'stats' && <section class="stack"><h2>Stats from passives that differ</h2>{diff.stats.length ? <><p class="small muted">Biggest differences first. X stands for the number on each side.</p><ul class="bare tt-pairs">{heads}{diff.stats.slice(0, all ? Infinity : 25).map((s) => { const max = Math.max(s.a, s.b); return <li key={s.key}><h3>{s.key.replace('#', 'X')}</h3><div><span class="sr">You: </span>{amount(s.a, max, INK.have, s.a > s.b)}</div><div><span class="sr">Them: </span>{amount(s.b, max, INK.them, s.b > s.a)}</div></li>; })}</ul></> : <p class="muted">Both trees give the same stats.</p>}
          {!all && diff.stats.length > 25 && <button onClick={() => setAll(true)}>Show all {diff.stats.length} differences</button>}</section>}
        {part === 'skills' && <section class="stack"><h2>Skills and supports</h2><p class="small muted">Supports in colour are only on that side.</p><ul class="bare tt-pairs">{heads}{names.map((n) => {
          const a = saved!.skills.find((s) => s.n === n), b = other.skills.find((s) => s.n === n);
          const list = (tone: string, x?: { s: string[] }, y?: { s: string[] }) => x ? x.s.length ? x.s.map((s, i) => <div key={i} class={y && !y.s.includes(s) ? tone : 'muted'}>{s}</div>) : <span class="muted">No supports</span> : <span class="muted">Not used</span>;
          return <li key={n}><h3>{n}</h3><div><span class="sr">You: </span>{list('tt-you', a, b)}</div><div><span class="sr">Them: </span>{list('tt-them', b, a)}</div></li>; })}</ul></section>}
        {part === 'gear' && <section class="stack"><h2>Gear</h2><ul class="bare tt-pairs">{heads}{slots.map((s) => <li key={s}><h3>{s.replace('Weapon 1', 'Main hand').replace('Weapon 2', 'Off hand')}</h3><div><span class="sr">You: </span>{item(me!.gear.find((g) => g.slot === s))}</div><div><span class="sr">Them: </span>{item(other.gear.find((g) => g.slot === s))}</div></li>)}</ul></section>}
      </>}
    </div>
  );
}
