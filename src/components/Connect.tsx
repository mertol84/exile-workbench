import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { save, useSaved, useStored } from '../lib/store';
import { url } from '../lib/url';
import { Tree, type TreeData } from '../lib/tree';
import { encodeBuild } from '../lib/share';
import { decodeCode, readCharacter, resistRows, type Character } from '../lib/pob';
import { freshResists, type ResistState } from '../lib/resist';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { Inventory, SkillLinks } from './Inventory';
import { ResistBars } from './Shared';

export default function Connect() {
  const { data, error: loadError } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const [saved, setSaved, ready] = useStored<SavedCharacter | null>('character', null);
  const build = useSaved<SavedBuild>('build'), resists = useSaved<ResistState>('resistances');
  const [code, setCode] = useState(''), [found, setFound] = useState<Character | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const open = async (e: Event) => {
    e.preventDefault();
    if (!tree) return;
    setBusy(true); setError(''); setFound(null); setNote('');
    try { setFound(readCharacter(await decodeCode(code), tree)); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  const use = () => {
    if (!found || !tree || !data) return;
    if (build?.b && !confirm('This replaces the build in your planner and the gear on your resistances page. Continue?')) return;
    const { cls, asc, level, life, skills, gear, jewels } = found, res = { ...freshResists(), ...resists };
    if (!save('build', { b: encodeBuild(found.build, data), skills: skills.slice(0, 12), notes: '' }) || !save('resistances', { ...res, ...(found.totals && { stage: 6, max: found.totals.max }), ...(life && { life }), rows: { ...res.rows, ...resistRows(found) } })) {
      setError('The browser blocked saving, so the character was not connected.'); return;
    }
    setSaved({ cls, asc, level, life, skills, gear, jewels, points: tree.points(found.build), when: Date.now() });
    setFound(null); setCode(''); setNote('Character connected.');
  };
  const c: SavedCharacter | null = found && tree ? { ...found, points: tree.points(found.build), when: 0 } : saved;
  return (
    <div class="split">
      <div class="stack" style="gap:2.75rem">
        {note && <p role="status">{note}</p>}
        {c ? <>
          <section class="stack"><h2 class="big">{found ? 'Preview: ' : ''}Level {c.level} {c.asc || c.cls}</h2>
            <p>{[c.life && `${c.life.toLocaleString('en')} life`, `${c.points.passive} passives`, `${c.points.ascendancy} Ascendancy points`].filter(Boolean).join(', ')}{c.when > 0 && <span class="muted">. Connected {new Date(c.when).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>}</p>
            {found && found.skipped > 0 && <p class="error">{found.skipped} {found.skipped === 1 ? 'passive is' : 'passives are'} left out because this site's tree does not connect them. The build may be from another game version.</p>}
            {found ? <div class="row"><button class="main" onClick={use}>Use this character</button><button onClick={() => setFound(null)}>Cancel</button></div>
              : <div class="row" style="align-items:center"><a class="button main" href={url('/planner')}>Open in planner</a><a class="button" href={url('/gear')}>Review gear</a><a class="button" href={url('/passives')}>Find passives</a><button onClick={() => { if (confirm('Disconnect this character? Your planner and resistances pages keep their contents.')) { setSaved(null); setNote(''); } }}>Disconnect</button></div>}
          </section>
          {!found && resists && <section class="stack"><h2>Resistances</h2><ResistBars state={{ ...freshResists(), ...resists }} /></section>}
          {c.gear.length > 0 && <section class="stack"><h2>Gear</h2><Inventory gear={c.gear} jewels={c.jewels} /></section>}
          {c.skills.length > 0 && <section class="stack"><h2>Skills</h2><SkillLinks skills={c.skills} />{c.skills.length > 12 && <p class="small muted">The planner holds the first 12 skills.</p>}</section>}
        </> : <section class="stack"><h2>{ready ? 'No character connected' : 'Loading…'}</h2><p class="muted">Paste a Path of Building code to fill the build planner and resistances pages with your real passives, skills and gear.</p></section>}
      </div>
      <aside class="panel stack">
        <h2>{saved ? 'Update character' : 'Connect'}</h2>
        <ol class="steps">
          <li>Open <a href="https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases">Path of Building for PoE2</a> and go to Import/Export Build.</li>
          <li>Choose Authorize with Path of Exile and pick your character. Import both “Passive Tree and Jewels” and “Items and Skills”.</li>
          <li>Choose Generate, copy the code, and paste it here.</li>
        </ol>
        <form class="stack" onSubmit={open}>
          <label class="field">Path of Building code<textarea rows={5} spellcheck={false} autocomplete="off" value={code} onInput={(e) => { setCode(e.currentTarget.value); setError(''); }} /></label>
          <button class="main" disabled={!code.trim() || !tree || busy}>{busy ? 'Reading…' : 'Preview character'}</button>
        </form>
        {(error || loadError) && <p class="error" role="alert">{error || loadError}</p>}
        <p class="small muted">You sign in only inside Path of Building. The code is read in this browser and is not sent anywhere.</p>
        <p class="small muted">This is a snapshot, so paste a new code after you change your character. Passives used only by weapon set 2 are left out. On the resistances page, “Other” includes special effects worked out from Path of Building's totals.</p>
        <p class="small muted">Direct sign-in is not available because Grinding Gear Games is not accepting new apps.</p>
      </aside>
    </div>
  );
}
