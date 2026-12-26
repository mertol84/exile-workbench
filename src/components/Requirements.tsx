import '../styles/character.css';
import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved, useStored } from '../lib/store';
import { url } from '../lib/url';
import { Tree, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { attributesFrom, checkNeeds, NEEDS, type BaseStats, type ClassStat, type Four } from '../lib/requirements';
import { NeedCharacter, NumberInput } from './Shared';

const SLOT: Record<string, string> = { 'Weapon 1': 'Main hand', 'Weapon 2': 'Off hand' }, ADDED = 'Added by you';
/** What was typed counts only for the character it was typed for, told apart by when it was connected. */
const EMPTY = { when: 0, typed: {} as Record<string, number>, bases: [] as string[] };

export default function Requirements() {
  const stats = useJson<BaseStats>('/data/base-stats.json'), me = useSaved<SavedCharacter>('character'), saved = useSaved<SavedBuild>('build');
  const tree = useJson<TreeData>(me ? '/data/tree.json' : null), classes = useJson<ClassStat[]>(me ? '/data/classes.json' : null);
  const [s, setS, ready] = useStored('requirements', EMPTY), [name, setName] = useState(''), [note, setNote] = useState('');
  const bases = useMemo(() => new Map(Object.values(stats.data ?? {}).flat().map((b) => [b.n, b])), [stats.data]);
  const guess = useMemo(() => {
    const cls = classes.data?.find((c) => c.n === me?.cls);
    if (!me || !tree.data || !cls) return null;
    const t = new Tree(tree.data), raw = saved?.b ? decodeBuild(saved.b, tree.data) : null, build = raw && t.prune(raw);
    const gear = me.gear.filter((g) => !/flask|charm/i.test(g.slot));
    return attributesFrom(cls, [...gear, ...me.jewels].flatMap((g) => g.lines).concat(build ? [...build.nodes].flatMap((id) => t.info(id, build).s) : []));
  }, [me, saved, tree.data, classes.data]);
  const error = stats.error ?? tree.error ?? classes.error;
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!stats.data || !ready || me === undefined || saved === undefined || (me && (!tree.data || !classes.data))) return <p class="muted">Loading your gear…</p>;

  const when = me?.when ?? 0, typed = s.when === when ? s.typed : {}, start: Four = [me?.level ?? 1, ...(guess ?? [0, 0, 0])] as Four;
  const have = NEEDS.map((x, i) => typed[x] ?? start[i]) as Four, changed = NEEDS.some((x) => typed[x] !== undefined);
  const worn = (me?.gear ?? []).filter((g) => !/flask|charm/i.test(g.slot)).map((g) => ({ ...g, slot: SLOT[g.slot] ?? g.slot }));
  const { pieces, unknown, most } = checkNeeds([...worn, ...s.bases.map((n) => ({ slot: ADDED, name: n, base: n, lines: [] }))], bases, have);
  const failing = pieces.filter((x) => x.short.length), rated = pieces.filter((x) => x.tightest !== null), tight = rated[0], odd = pieces.some((x) => x.changed.length);
  const add = (e: Event) => {
    e.preventDefault();
    const text = name.trim().toLowerCase(), hit = [...bases.keys()].find((n) => n.toLowerCase() === text);
    if (!hit) { setNote('Choose a base from the suggestions.'); return; }
    if (s.bases.includes(hit)) { setNote('That base is already in the list.'); return; }
    setS({ ...s, bases: [...s.bases, hit] }); setName(''); setNote('');
  };
  return (
    <div class="stack" style="gap:2rem">
      {!me && <NeedCharacter>Connect your character to check everything you wear, or type your attributes and add bases below.</NeedCharacter>}
      <section class="stack" aria-labelledby="rq-have"><h2 id="rq-have">What you have</h2>
        <div class="row">{NEEDS.map((x, i) => <label key={x} class="field">{x}<NumberInput min={0} style="width:7rem" value={have[i]} set={(n) => setS({ ...s, when, typed: { ...typed, [x]: Math.max(0, Math.round(n)) } })} /></label>)}
          {me && changed && <button onClick={() => setS({ ...s, typed: {} })}>Undo my changes</button>}</div>
        {me && <p class="small muted">{guess ? 'Your attributes are an estimate from your class, gear, jewels and the passives in your planner. Check them against your character sheet in game and correct them here.' : 'Type your attributes from your character sheet in game.'}</p>}</section>
      <section class="stack" aria-labelledby="rq-gear"><h2 id="rq-gear"><span role="status">{!pieces.length ? 'Nothing to check yet' : failing.length ? `${failing.length} ${failing.length === 1 ? 'piece needs' : 'pieces need'} more than you have` : tight ? 'You meet every requirement' : 'None of these pieces has a requirement'}</span></h2>
        {!failing.length && tight && <p>The tightest is {NEEDS[tight.tightest!]} for {tight.name}, with {tight.spare[tight.tightest!]} to spare.</p>}
        {odd && <p class="notice">Pieces marked “changed” have a modifier that changes their requirements. It is not worked out here, so the real numbers differ from the ones shown.</p>}
        {rated.length > 0 && <dl class="ch-stats" style="grid-area:auto;grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr))">{NEEDS.map((x, i) => <div key={x}><dt>{x}</dt>
          <dd><strong class={have[i] < most[i].need ? 'error' : undefined}>{have[i]}</strong><div class="small">{most[i].from ? `${most[i].need} needed for ${most[i].from!.name}` : 'Nothing needs it'}</div></dd></div>)}</dl>}
        {pieces.length > 0 && <div class="scroll"><table><thead><tr><th>Piece</th>{NEEDS.map((x) => <th key={x} class="num">{x}</th>)}<th>Result</th></tr></thead>
          <tbody>{pieces.map((x, k) => <tr key={x.slot + x.name + k}><td><strong>{x.name}</strong><span class="small muted" style="display:block">{x.slot}{x.base !== x.name && `, ${x.base}`}{x.changed.length > 0 && <span class="differs">, changed: {x.changed.join(', ')}</span>}</span>
            {x.slot === ADDED && <button class="plain" aria-label={`Remove ${x.name}`} onClick={() => setS({ ...s, bases: s.bases.filter((n) => n !== x.name) })}>Remove</button>}</td>
            {x.needs.map((n, i) => <td key={i} class={`num${x.short.includes(i) ? ' error' : ''}`}>{n || <span class="muted">–</span>}</td>)}
            <td>{x.short.length ? <span class="error">{x.short.map((i) => `${-x.spare[i]} more ${NEEDS[i]}`).join(', ')}</span> : x.tightest === null ? <span class="muted">Needs nothing</span> : <span>Met, tightest on {NEEDS[x.tightest]} ({x.spare[x.tightest]} to spare)</span>}</td></tr>)}</tbody></table></div>}
        {unknown.length > 0 && <p class="small muted">Not checked, because the base is not in the game data: {unknown.map((g) => g.name).join(', ')}.</p>}</section>
      <section class="stack" aria-labelledby="rq-add"><h2 id="rq-add">Check another base</h2>
        <form class="row" onSubmit={add}><label class="field" style="flex:0 1 20rem">Base name<input list="rq-bases" value={name} onInput={(e) => { setName(e.currentTarget.value); setNote(''); }} /></label><button disabled={!name.trim()}>Add base</button></form>
        <datalist id="rq-bases">{[...bases.keys()].map((n) => <option key={n} value={n} />)}</datalist>
        {note && <p class="error small" role="alert">{note}</p>}</section>
      <p class="small muted">These are the requirements of the base. Modifiers can raise the level an item needs, which is only counted when your character’s code gives it. Items, runes and passives that change attribute requirements are not worked out. Skill gems have requirements too, which are not checked here: see <a href={url('/skills')}>Skill details</a> for what a skill does at each level.</p>
    </div>
  );
}
