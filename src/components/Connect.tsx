import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import '../styles/character.css';
import { useJson } from '../lib/useJson';
import { save, useSaved, useStored } from '../lib/store';
import { url } from '../lib/url';
import { Tree, type TreeData } from '../lib/tree';
import { encodeBuild } from '../lib/share';
import { decodeCode, readCharacter, resistRows, type Character } from '../lib/pob';
import { freshResists, type ResistState } from '../lib/resist';
import { MAX_POINTS } from '../lib/order';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import type { SkillRef } from '../lib/skillInfo';
import { Inventory, SkillLinks } from './Inventory';
import { ResistBars } from './Shared';

/** The tools that read what this page saves. */
const FILLS = [
  ['/planner', 'Build planner', 'your passives, skills and supports'],
  ['/resistances', 'Resistances', 'what each piece of gear adds, and your life'],
  ['/gear', 'Gear review', 'the modifiers on your equipped items'],
  ['/supports', 'Support upgrades', 'the skills you use and their supports'],
];

export default function Connect() {
  const { data, error: loadError } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const [saved, setSaved, ready] = useStored<SavedCharacter | null>('character', null);
  const build = useSaved<SavedBuild>('build'), resists = useSaved<ResistState>('resistances');
  const [code, setCode] = useState(''), [found, setFound] = useState<Character | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [note, setNote] = useState(''), [updating, setUpdating] = useState(false);
  // Where the keyboard goes after a step replaces the button that was used.
  const name = useRef<HTMLHeadingElement>(null), box = useRef<HTMLTextAreaElement>(null), next = useRef<'name' | 'box' | null>(null);
  useEffect(() => { const to = next.current; next.current = null; if (to === 'name') name.current?.focus(); if (to === 'box') box.current?.focus(); });
  // Gems that hold other skills, such as Cast on Critical. If the list does not load, skills are read one by one as before.
  const holders = useRef<Promise<string[]>>(Promise.resolve([]));
  useEffect(() => { holders.current = fetch(url('/data/skills.json')).then((r) => r.json()).then((all: SkillRef[]) => all.filter((x) => x.tags.includes('meta')).map((x) => x.n)).catch(() => []); }, []);
  const open = async (e: Event) => {
    e.preventDefault();
    if (!tree) return;
    setBusy(true); setError(''); setFound(null); setNote('');
    try { const read = readCharacter(await decodeCode(code), tree, new Set(await holders.current)); next.current = 'name'; setFound(read); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  /** The resistances page as it will be once this character is connected. */
  const resistsFor = (from: Character): ResistState => {
    const res = { ...freshResists(), ...resists };
    return { ...res, ...(from.totals && { stage: 6, max: from.totals.max }), ...(from.life && { life: from.life }), rows: { ...res.rows, ...resistRows(from) } };
  };
  const use = () => {
    if (!found || !tree || !data) return;
    if (build?.b && !confirm('This replaces the build in your planner and the gear on your resistances page. Continue?')) return;
    const { cls, asc, level, life, skills, gear, jewels } = found;
    if (!save('build', { b: encodeBuild(found.build, data), skills: skills.slice(0, 12), notes: '' }) || !save('resistances', resistsFor(found))) {
      setError('The browser blocked saving, so the character was not connected.'); return;
    }
    setSaved({ cls, asc, level, life, skills, gear, jewels, points: tree.points(found.build), when: Date.now() });
    next.current = 'name'; setFound(null); setCode(''); setUpdating(false); setNote('Character connected.');
  };
  const c: SavedCharacter | null = found && tree ? { ...found, points: tree.points(found.build), when: 0 } : saved;
  const state = found ? resistsFor(found) : resists && { ...freshResists(), ...resists };
  const problem = (error || loadError) && <p class="ch-error" role="alert">{error || loadError}</p>;

  const paste = <section class="ch-paste" aria-labelledby="paste-title">
    <form class="panel stack" onSubmit={open}>
      <h2 id="paste-title">{saved ? 'Update your character' : 'Paste your code'}</h2>
      <label class="field">Path of Building code<textarea ref={box} rows={7} spellcheck={false} autocomplete="off" value={code} onInput={(e) => { setCode(e.currentTarget.value); setError(''); }} /></label>
      {problem}
      <div class="row"><button class="main" disabled={!code.trim() || !tree || busy}>{busy ? 'Reading…' : 'Preview character'}</button>{saved && <button type="button" onClick={() => { setUpdating(false); setError(''); next.current = 'name'; }}>Close</button>}</div>
      <p class="small muted">You see the character before anything is saved. The code is read in this browser and is not sent anywhere.</p>
    </form>
    <div class="stack">
      <h2>How to get the code</h2>
      <ol class="ch-steps">
        <li>Open <a href="https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases">Path of Building for PoE2</a> and go to Import/Export Build.</li>
        <li>Choose Authorize with Path of Exile and pick your character. Import both “Passive Tree and Jewels” and “Items and Skills”.</li>
        <li>Choose Generate and copy the code.</li>
      </ol>
      <p class="small muted">You sign in only inside Path of Building. Direct sign-in is not available here because Grinding Gear Games is not accepting new apps.</p>
    </div>
  </section>;

  if (!ready) return <p class="muted">Loading…</p>;
  if (!c) return <div class="ch-page">
    {paste}
    <section class="stack"><h2>What your character fills in</h2>
      <ul class="bare ch-fills">{FILLS.map(([href, title, what]) => <li key={href}><a href={url(href)}>{title}</a><span class="muted">{what}</span></li>)}</ul></section>
  </div>;
  return <div class="ch-page">
    <section class="ch-sheet" aria-labelledby="ch-name">
      <div class="ch-who">
        {found && <p class="ch-flag">Preview, not saved yet</p>}
        <h2 id="ch-name" ref={name} tabIndex={-1}><span>Level {c.level}</span> {c.asc || c.cls}</h2>
        <p class="muted">{[c.asc && c.cls, c.when > 0 && `connected ${new Date(c.when).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`].filter(Boolean).join(', ')}</p>
        {found ? <>
          <div class="row"><button class="main" onClick={use}>Use this character</button><button onClick={() => { setFound(null); setError(''); setUpdating(true); next.current = 'box'; }}>Cancel</button></div>
          <p class="small muted">This fills your build planner and resistances page{build?.b ? ', and replaces what they hold now' : ''}.</p>
        </> : <div class="row"><a class="button main" href={url('/planner')}>Open in planner</a><button aria-expanded={updating} onClick={() => { setUpdating(!updating); setNote(''); setError(''); if (!updating) next.current = 'box'; }}>Update character</button><button onClick={() => { if (confirm('Disconnect this character? Your planner and resistances pages keep their contents.')) { setSaved(null); setNote(''); setUpdating(false); next.current = 'box'; } }}>Disconnect</button></div>}
        <p role="status" class={note ? 'up' : 'sr'}>{note}</p>
        {found && problem}
      </div>
      <dl class="ch-stats">
        {c.life && <div><dt>Life</dt><dd><strong>{c.life.toLocaleString('en')}</strong></dd></div>}
        {([['Passive points', c.points.passive, MAX_POINTS], ['Ascendancy points', c.points.ascendancy, 8]] as const).map(([title, used, max]) => <div key={title}><dt>{title}</dt><dd><strong>{used}</strong> <span class="muted">of {max}</span><span class="bar"><span style={{ width: `${Math.min(100, (used / max) * 100)}%` }} /></span></dd></div>)}
      </dl>
      {state && <div class="ch-resists"><div class="ch-head"><h3>Resistances</h3>{!found && <a href={url('/resistances')}>See what adds up</a>}</div><ResistBars state={state} /></div>}
    </section>
    {found && found.skipped > 0 && <p class="notice">{found.skipped} {found.skipped === 1 ? 'passive is' : 'passives are'} left out because this site's tree does not connect them. The build may be from another game version.</p>}
    {updating && !found && paste}
    {(c.gear.length > 0 || c.jewels.length > 0) && <section class="stack"><div class="ch-head"><h2>Gear</h2>{!found && <a href={url('/gear')}>Review gear</a>}</div><Inventory gear={c.gear} jewels={c.jewels} /></section>}
    {c.skills.length > 0 && <section class="stack"><div class="ch-head"><h2>Skills</h2>{!found && <a href={url('/supports')}>Find better supports</a>}</div><SkillLinks skills={c.skills} />{c.skills.length > 12 && <p class="small muted">The planner holds the first 12 skills.</p>}</section>}
    <section class="stack ch-notes"><h2>Good to know</h2>
      <p class="muted">This is a snapshot, so paste a new code after you change your character. Passives used only by weapon set 2 are left out. On the resistances page, “Other” includes special effects worked out from Path of Building's totals.</p>
      {!found && <p><a href={url('/passives')}>Find passives</a> <span class="muted">near the ones you have taken.</span></p>}</section>
  </div>;
}
