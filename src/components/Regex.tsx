import { useMemo, useState } from 'preact/hooks';
import game from '../data/game.json';
import { useJson } from '../lib/useJson';
import { copy } from '../lib/store';
import { buildOptions, buildSearch, type Option } from '../lib/regex';
import type { ItemClass } from '../lib/mods';

type Choice = { mode: 'want' | 'avoid'; min: string };
export default function Regex() {
  const [file, setFile] = useState('waystones.json'), [q, setQ] = useState(''), [match, setMatch] = useState<'any' | 'all'>('any');
  const [picks, setPicks] = useState<Record<string, Choice>>({}), [copied, setCopied] = useState('');
  const { data, error } = useJson<ItemClass>(`/data/mods/${file}`);
  const options = useMemo(() => data ? buildOptions(Object.values(data.mods).map((m) => m.t), data.groups.flatMap((g) => g.bases))
    .sort((a, b) => a.text.replace(/^[^a-z]+/i, '').localeCompare(b.text.replace(/^[^a-z]+/i, ''))) : [], [data]);
  const chosen = options.filter((o) => picks[o.text]);
  const side = (mode: Choice['mode']) => chosen.filter((o) => picks[o.text].mode === mode).map((o) => ({ fragment: o.fragment, min: o.numeric ? Number(picks[o.text].min) || undefined : undefined }));
  const search = buildSearch(side('want'), side('avoid'), match);
  const toggle = (o: Option, mode: Choice['mode']) => setPicks(({ [o.text]: old, ...rest }) => (old?.mode === mode ? rest : { ...rest, [o.text]: { mode, min: old?.min ?? '' } }));
  return (
    <div class="split">
      <div class="stack">
        <div class="row">
          <label class="field">Item type<select value={file} onChange={(e) => { setFile(e.currentTarget.value); setPicks({}); }}>{game.itemClasses.map((c) => <option key={c.file} value={c.file}>{c.name}</option>)}</select></label>
          <label class="field">Find a modifier<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        </div>
        {error && <p class="error">{error}</p>}
        <div class="scroll"><table>
          <thead><tr><th>Modifier</th><th>Want</th><th>Avoid</th><th>At least</th></tr></thead>
          <tbody>{options.filter((o) => o.text.toLowerCase().includes(q.trim().toLowerCase())).map((o) => (
            <tr key={o.text}><td style="white-space:pre-line">{o.text}{o.clashes.length > 0 && picks[o.text] && <div class="small muted">Also matches: {o.clashes.join('; ')}</div>}</td>
              <td><input type="checkbox" aria-label={`Want ${o.text}`} checked={picks[o.text]?.mode === 'want'} onChange={() => toggle(o, 'want')} /></td>
              <td><input type="checkbox" aria-label={`Avoid ${o.text}`} checked={picks[o.text]?.mode === 'avoid'} onChange={() => toggle(o, 'avoid')} /></td>
              <td>{o.numeric && picks[o.text] && <input type="number" min="0" max="999" style="width:5.5rem" aria-label={`Minimum for ${o.text}`} value={picks[o.text].min} onInput={(e) => { const min = e.currentTarget.value; setPicks((p) => ({ ...p, [o.text]: { ...p[o.text], min } })); }} />}</td></tr>))}</tbody>
        </table></div>
      </div>
      <aside class="panel stack sticky">
        <h2>Search string</h2>
        <div class="output" aria-live="polite">{search || <span class="muted">Tick a modifier to start.</span>}</div>
        <div class="row">
          <button class="main" disabled={!search} onClick={async () => setCopied((await copy(search)) ? search : 'failed')}>{copied === search && search ? 'Copied' : 'Copy'}</button>
          <button disabled={!chosen.length} onClick={() => setPicks({})}>Clear</button>
        </div>
        {copied === 'failed' && <p class="error small">The browser blocked copying. Select the text and copy it yourself.</p>}
        <p class={search.length > 250 ? 'error small' : 'muted small'}>{search.length} characters{search.length > 250 && '. This may be too long for the in-game search box, so remove a few modifiers.'}</p>
        <fieldset style="border:0;padding:0;margin:0" class="stack"><legend class="muted small">Items must have</legend>
          <label><input type="radio" name="match" checked={match === 'any'} onChange={() => setMatch('any')} /> Any wanted modifier</label>
          <label><input type="radio" name="match" checked={match === 'all'} onChange={() => setMatch('all')} /> Every wanted modifier</label></fieldset>
      </aside>
    </div>
  );
}
