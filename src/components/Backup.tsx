import { useEffect, useState } from 'preact/hooks';
import { KEPT, makeBackup, readBackup } from '../lib/backup';
import { save } from '../lib/store';

const read = () => { const out: Record<string, unknown> = {}; for (const k of Object.keys(KEPT)) try { const v = JSON.parse(localStorage.getItem(k) ?? 'null'); if (v !== null) out[k] = v; } catch { /* damaged or blocked: leave it out */ } return out; };
const Names = ({ keys }: { keys: string[] }) => <ul class="kept">{keys.map((k) => <li key={k}>{KEPT[k].name}</li>)}</ul>;
export default function Backup() {
  const [mine, setMine] = useState<Record<string, unknown> | null>(null), [file, setFile] = useState<ReturnType<typeof readBackup> | null>(null), [error, setError] = useState(''), [note, setNote] = useState('');
  useEffect(() => setMine(read()), []);
  if (!mine) return <p class="muted">Looking for saved data…</p>;
  const keys = Object.keys(mine);
  const download = () => {
    const now = new Date(), data = read(), link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([makeBackup(data, now)], { type: 'application/json' }));
    link.download = `exile-workbench-${now.toISOString().slice(0, 10)}.json`;
    link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    setNote('Backup created. Check your downloads.');
  };
  const open = async (f?: File) => { setFile(null); setError(''); setNote(''); if (!f) return; try { setFile(readBackup(await f.text())); } catch (e) { setError((e as Error).message); } };
  const restore = () => {
    const failed = Object.entries(file!.data).filter(([k, v]) => !save(k, v)).map(([k]) => KEPT[k].name);
    setMine(read()); setFile(null);
    if (failed.length) setError(`This browser would not save: ${failed.join(', ')}.`); else setNote('Everything in the backup is restored.');
  };
  return (
    <div class="stack" style="gap:2rem">
      {note && <p class="notice" role="status">{note}</p>}
      <div class="split">
        <section class="stack"><h2 class="sr">Save a backup</h2>
          {keys.length ? <><p><span class="backup-count">{keys.length} {keys.length === 1 ? 'thing' : 'things'} saved</span> in this browser</p><Names keys={keys} />
            <p><button class="main" onClick={download}>Download backup</button></p></> : <><p><span class="backup-count">Nothing saved yet</span></p><p class="muted">Once you use a tool that remembers things, such as the planner or the campaign checklist, you can download a backup here.</p></>}
          <p class="small muted">Your data stays in this browser and is never uploaded, so clearing browser data deletes it. The backup file is plain text and includes your build notes.</p></section>
        <section class="panel stack"><h2>Restore a backup</h2>
          <p class="muted">Choose a backup file from this or another device.</p>
          <label class="field">Backup file<input type="file" accept=".json,application/json" onChange={(e) => { open(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
          {error && <p class="error" role="alert">{error}</p>}
          {file && <><p>{file.when ? `Saved ${file.when.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. It holds:` : 'It holds:'}</p><Names keys={Object.keys(file.data)} />
            <p>Restoring replaces these in this browser. Anything not listed stays as it is.</p>
            <div class="row"><button class="main" onClick={restore}>Replace and restore</button><button onClick={() => setFile(null)}>Cancel</button></div></>}</section>
      </div>
    </div>
  );
}
