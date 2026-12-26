import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { Tree, type Build, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';
import { decodeCode, readCharacter, type Gear } from '../lib/pob';
import { compareBuilds } from '../lib/compare';
import { url } from '../lib/url';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { NeedCharacter } from './Shared';

interface Other { build: Build; name: string; skills: { n: string; s: string[] }[]; gear: Gear[] }
const Passives = ({ title, list }: { title: string; list: { id: number; k: string; n: string; s: string[] }[] }) => <section class="stack"><h2>{title}</h2>
  {list.length ? <ul class="bare">{list.map((n) => <li key={n.id} class="modline"><strong class={n.k === 'keystone' ? 'error' : undefined}>{n.n}</strong>{n.k === 'keystone' && <span class="small muted"> (Keystone)</span>}<div class="small muted">{n.s.join(', ')}</div></li>)}</ul> : <p class="muted">None.</p>}</section>;

export default function Compare() {
  const { data, error: loadError } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const saved = useSaved<SavedBuild>('build'), me = useSaved<SavedCharacter>('character');
  const [code, setCode] = useState(''), [other, setOther] = useState<Other | null>(null), [error, setError] = useState(''), [all, setAll] = useState(false);
  const mine = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const diff = useMemo(() => (tree && mine && other ? compareBuilds(tree, mine, other.build) : null), [tree, mine, other]);
  if (loadError) return <p class="error">{loadError}</p>;
  if (!tree || !data || saved === undefined || me === undefined) return <p class="muted">Loading the passive tree…</p>;
  if (!mine) return <NeedCharacter>Connect a character, or start a build in the <a href={url('/planner')}>planner</a>, to compare it with another build.</NeedCharacter>;
  const read = async (e: Event) => {
    e.preventDefault(); setError(''); setOther(null); setAll(false);
    try {
      const at = code.indexOf('#');
      if (/^https?:/.test(code.trim()) && at > 0 && new URLSearchParams(code.slice(at + 1)).has('b')) {
        const p = new URLSearchParams(code.trim().slice(code.trim().indexOf('#') + 1)), b = decodeBuild(p.get('b')!, data);
        if (!b) throw new Error('This build link is incomplete. Ask for it to be copied again.');
        setOther({ build: tree.prune(b), name: 'Shared build', gear: [], skills: (p.get('s') ?? '').split('~').filter(Boolean).map((g) => { const [n, ...s] = g.split('_'); return { n, s }; }) });
      } else { const c = readCharacter(await decodeCode(code), tree); setOther({ build: c.build, name: `Level ${c.level} ${c.asc || c.cls}`, skills: c.skills, gear: c.gear }); }
    } catch (x) { setError((x as Error).message); }
  };
  const title = (b: Build) => { const c = tree.cls(b.cls); return c.ascendancies.find((a) => a.id === b.asc)?.name ?? c.name; };
  const round = (n: number) => Math.round(n * 100) / 100;
  const names = [...new Set([...(saved?.skills ?? []), ...(other?.skills ?? [])].map((s) => s.n).filter(Boolean))];
  const slots = other?.gear.length && me ? [...new Set([...me.gear, ...other.gear].map((g) => g.slot))] : [];
  const item = (g?: Gear) => g ? <div class={`rarity-${g.rarity}`}><strong>{g.name}</strong><div class="small muted">{g.base}</div>{g.lines.map((l, i) => <div key={i} class="small">{l}</div>)}</div> : <span class="muted">Empty</span>;
  return (
    <div class="stack" style="gap:3rem">
      <form class="panel stack" onSubmit={read}>
        <label class="field">Path of Building code, or a build link from this site<textarea rows={3} spellcheck={false} value={code} onInput={(e) => { setCode(e.currentTarget.value); setError(''); }} /></label>
        <div class="row" style="align-items:center"><button class="main" disabled={!code.trim()}>Compare</button><span class="small muted">Your side is the build in your planner. Nothing you have saved changes.</span></div>
        {error && <p class="error" role="alert">{error}</p>}
      </form>
      {other && diff && <>
        <section class="stack" aria-live="polite"><h2 class="big">You against {other.name}</h2>
          <div class="scroll"><table><thead><tr><th></th><th class="num">You</th><th class="num">Them</th></tr></thead><tbody>
            <tr><td>Ascendancy</td><td class="num">{title(mine)}</td><td class="num">{title(other.build)}</td></tr>
            <tr><td>Passives</td><td class="num">{tree.points(mine).passive}</td><td class="num">{tree.points(other.build).passive}</td></tr>
            <tr><td>Ascendancy points</td><td class="num">{tree.points(mine).ascendancy}</td><td class="num">{tree.points(other.build).ascendancy}</td></tr>
            <tr><td>Passives you share</td><td class="num">{diff.shared}</td><td class="num">{diff.shared}</td></tr></tbody></table></div></section>
        <div class="two"><Passives title="Only they have" list={diff.onlyB} /><Passives title="Only you have" list={diff.onlyA} /></div>
        {names.length > 0 && <section class="stack"><h2>Skills</h2><div class="scroll"><table><thead><tr><th>Skill</th><th>Your supports</th><th>Their supports</th></tr></thead><tbody>{names.map((n) => {
          const a = saved!.skills.find((s) => s.n === n), b = other.skills.find((s) => s.n === n), list = (x?: { s: string[] }, y?: { s: string[] }) => x ? x.s.length ? x.s.map((s, i) => <div key={i} class={y && !y.s.includes(s) ? 'differs' : 'muted'}>{s}</div>) : <span class="muted">No supports</span> : <span class="muted">Not used</span>;
          return <tr key={n} style="vertical-align:top"><td><strong>{n}</strong></td><td>{list(a, b)}</td><td>{list(b, a)}</td></tr>; })}</tbody></table></div><p class="small muted">Supports in gold are only on that side.</p></section>}
        <section class="stack"><h2>Stats from passives</h2>{diff.stats.length ? <div class="scroll"><table><thead><tr><th>Stat</th><th class="num">You</th><th class="num">Them</th></tr></thead><tbody>{diff.stats.slice(0, all ? Infinity : 25).map((s) => <tr key={s.key}><td>{s.key.replace('#', 'X')}</td><td class={s.a > s.b ? 'num differs' : 'num'}>{round(s.a)}</td><td class={s.b > s.a ? 'num differs' : 'num'}>{round(s.b)}</td></tr>)}</tbody></table></div> : <p class="muted">Both trees give the same stats.</p>}
          {!all && diff.stats.length > 25 && <button onClick={() => setAll(true)}>Show all {diff.stats.length} differences</button>}</section>
        {slots.length > 0 && <section class="stack"><h2>Gear</h2><div class="scroll"><table><thead><tr><th>Slot</th><th>Yours</th><th>Theirs</th></tr></thead><tbody>{slots.map((s) => <tr key={s} style="vertical-align:top"><td>{s.replace('Weapon 1', 'Main hand').replace('Weapon 2', 'Off hand')}</td><td>{item(me!.gear.find((g) => g.slot === s))}</td><td>{item(other.gear.find((g) => g.slot === s))}</td></tr>)}</tbody></table></div></section>}
      </>}
    </div>
  );
}
