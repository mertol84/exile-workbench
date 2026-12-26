import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useStored } from '../lib/store';
import { url } from '../lib/url';
import { Tree, type TreeData } from '../lib/tree';
import { encodeBuild } from '../lib/share';
import { decodeCode, readCharacter, resistRows, type Character, type Gear } from '../lib/pob';
import { RESISTS } from '../lib/item';

type Shown = Pick<Character, 'cls' | 'asc' | 'level' | 'life' | 'skills' | 'gear' | 'jewels'> & { points: { passive: number; ascendancy: number }; when: number };
const read = <T,>(key: string): Partial<T> => { try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { return {}; } };
const SHORT = { fire: 'Fire', cold: 'Cold', lightning: 'Lightning', chaos: 'Chaos' };

function GearList({ items }: { items: Gear[] }) {
  return <ul class="bare">{items.map((g, i) => <li key={i} class="modline"><details><summary style="font:inherit"><strong>{g.name}</strong> <span class="muted small">{[g.slot, g.base].filter(Boolean).join(', ')}</span>
    <span class="small muted" style="display:block">{RESISTS.filter((r) => g.res[r]).map((r) => `${SHORT[r]} ${g.res[r]}%`).join(', ')}</span></summary>
    <ul class="bare small">{g.lines.map((l, n) => <li key={n}>{l}</li>)}</ul></details></li>)}</ul>;
}

export default function Connect() {
  const { data, error: loadError } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const [saved, setSaved, ready] = useStored<Shown | null>('character', null);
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
    const old = read<{ b: string; skills: unknown[]; notes: string }>('build');
    if (old.b && !confirm('This replaces the build in your planner and the gear on your resistances page. Continue?')) return;
    const { cls, asc, level, life, skills, gear, jewels } = found, res = read<{ rows: object }>('resistances');
    try {
      localStorage.setItem('build', JSON.stringify({ b: encodeBuild(found.build, data), skills: skills.slice(0, 12), notes: '' }));
      localStorage.setItem('resistances', JSON.stringify({ stage: 6, hit: 1000, max: { fire: 75, cold: 75, lightning: 75, chaos: 75 }, life: life ?? 2000, ...res, ...(life && { life }), rows: { ...res.rows, ...resistRows(found) } }));
    } catch { setError('The browser blocked saving, so the character was not connected.'); return; }
    setSaved({ cls, asc, level, life, skills, gear, jewels, points: tree.points(found.build), when: Date.now() });
    setFound(null); setCode(''); setNote('Character connected.');
  };
  const c: Shown | null = found && tree ? { ...found, points: tree.points(found.build), when: 0 } : saved;
  return (
    <div class="split">
      <div class="stack" style="gap:2rem">
        {note && <p role="status">{note}</p>}
        {c ? <>
          <section class="stack"><h2>{found ? 'Preview: ' : ''}Level {c.level} {c.asc || c.cls}</h2>
            <p>{[c.life && `${c.life.toLocaleString('en')} life`, `${c.points.passive} passives`, `${c.points.ascendancy} Ascendancy points`].filter(Boolean).join(', ')}{c.when > 0 && <span class="muted">. Connected {new Date(c.when).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>}</p>
            {found && found.skipped > 0 && <p class="error">{found.skipped} {found.skipped === 1 ? 'passive is' : 'passives are'} left out because this site's tree does not connect them. The build may be from another game version.</p>}
            {found ? <div class="row"><button class="main" onClick={use}>Use this character</button><button onClick={() => setFound(null)}>Cancel</button></div>
              : <div class="row" style="align-items:center"><a href={url('/planner')}>Open in build planner</a><a href={url('/resistances')}>See resistances</a><button onClick={() => { if (confirm('Disconnect this character? Your planner and resistances pages keep their contents.')) { setSaved(null); setNote(''); } }}>Disconnect</button></div>}
          </section>
          {c.skills.length > 0 && <section class="stack"><h2>Skills</h2><ul class="bare">{c.skills.map((s, i) => <li key={i} class="modline"><strong>{s.n}</strong><div class="small muted">{s.s.join(', ') || 'No supports'}</div></li>)}</ul>{c.skills.length > 12 && <p class="small muted">The planner holds the first 12 skills.</p>}</section>}
          {c.gear.length > 0 && <section class="stack"><h2>Gear</h2><GearList items={c.gear} /></section>}
          {c.jewels.length > 0 && <section class="stack"><h2>Jewels</h2><GearList items={c.jewels} /></section>}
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
        <p class="small muted">This is a snapshot, so paste a new code after you change your character. Passives used only by weapon set 2 are left out.</p>
        <p class="small muted">Direct sign-in is not available because Grinding Gear Games is not accepting new apps.</p>
      </aside>
    </div>
  );
}
