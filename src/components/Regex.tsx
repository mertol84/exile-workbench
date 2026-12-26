import '../styles/modifiers.css';
import { useMemo, useRef, useState } from 'preact/hooks';
import game from '../data/game.json';
import { useJson } from '../lib/useJson';
import { copy } from '../lib/store';
import { buildOptions, buildSearch, type Option } from '../lib/regex';
import type { ItemClass } from '../lib/mods';

type Choice = { mode: 'want' | 'avoid'; min: string };
const MODES = [['want', 'Want'], ['avoid', 'Avoid']] as const;
/** Something to start from, for item types that have these modifiers. */
const EXAMPLES = [
  { label: 'Avoid every curse', mode: 'avoid', text: /^Players are periodically Cursed/ },
  { label: 'Want an elemental resistance', mode: 'want', text: /^#% to (Fire|Cold|Lightning) Resistance$/ },
] as const;
/** The line the search looks for, which is also the one a minimum applies to. */
const lineOf = (o: Option) => o.text.split('\n').find((l) => l.toLowerCase().includes(o.fragment)) ?? o.text;

export default function Regex() {
  const [file, setFile] = useState('waystones.json'), [q, setQ] = useState(''), [match, setMatch] = useState<'any' | 'all'>('any');
  const [picks, setPicks] = useState<Record<string, Choice>>({}), [copied, setCopied] = useState('');
  /** Chosen modifiers and the example leave the page when pressed, so the keyboard stays at their list. */
  const about = useRef<HTMLDivElement>(null), stay = () => about.current?.focus({ preventScroll: true });
  const { data, error } = useJson<ItemClass>(`/data/mods/${file}`);
  const options = useMemo(() => data ? buildOptions(Object.values(data.mods).map((m) => m.t), data.groups.flatMap((g) => g.bases))
    .sort((a, b) => a.text.replace(/^[^a-z]+/i, '').localeCompare(b.text.replace(/^[^a-z]+/i, ''))) : [], [data]);
  const chosen = options.filter((o) => picks[o.text]);
  const side = (mode: Choice['mode']) => chosen.filter((o) => picks[o.text].mode === mode).map((o) => ({ fragment: o.fragment, min: o.numeric ? Number(picks[o.text].min) || undefined : undefined }));
  const search = buildSearch(side('want'), side('avoid'), match), long = search.length > 250;
  const toggle = (o: Option, mode: Choice['mode']) => setPicks(({ [o.text]: old, ...rest }) => (old?.mode === mode ? rest : { ...rest, [o.text]: { mode, min: old?.min ?? '' } }));
  const shown = options.filter((o) => o.text.toLowerCase().includes(q.trim().toLowerCase()));
  const example = EXAMPLES.map((e) => ({ ...e, hits: options.filter((o) => e.text.test(o.text)) })).find((e) => e.hits.length > 1);
  return (
    <div class="mf-search">
      <section class="mf-result" aria-labelledby="mf-string">
        <h2 id="mf-string">Search string</h2>
        <div class="output mf-string" aria-live="polite">{search || <span class="muted">Choose Want or Avoid on a modifier.</span>}</div>
        <button class="main mf-copy" disabled={!search} onClick={async () => setCopied((await copy(search)) ? search : 'failed')}>{copied === search && search ? 'Copied' : 'Copy'}</button>
        <span class="sr" role="status">{copied === search && search ? 'Copied the search string.' : ''}</span>
      </section>
      <div class="mf-about" ref={about} tabIndex={-1} role="group" aria-label="Your choices">
        {copied === 'failed' && <p class="error" role="alert">The browser blocked copying. Select the text and copy it yourself.</p>}
        <div class="mf-rules">
          <div class="mf-must"><span class="muted" id="mf-match">Items must have</span><div class="group" role="group" aria-labelledby="mf-match">
            <button aria-pressed={match === 'any'} onClick={() => setMatch('any')}>Any wanted</button><button aria-pressed={match === 'all'} onClick={() => setMatch('all')}>Every wanted</button></div></div>
          {search ? <p class={long ? 'error' : 'muted'}>{search.length} characters{long && '. This may be too long for the in-game search box, so remove a few modifiers.'}</p>
            : example && <button onClick={() => { setPicks(Object.fromEntries(example.hits.map((o) => [o.text, { mode: example.mode, min: '' }]))); stay(); }}>Try an example: {example.label.toLowerCase()}</button>}
        </div>
        {chosen.length > 0 && <div class="mf-picks">{chosen.map((o) => { const { mode, min } = picks[o.text], line = lineOf(o); return <button key={o.text} class={`mf-pick ${mode}`} aria-label={`Remove ${line}`} onClick={() => { toggle(o, mode); stay(); }}>
          <span><strong>{mode === 'want' ? 'Want' : 'Avoid'}</strong> {line}{o.numeric && Number(min) > 0 && `, at least ${min}`}</span><span aria-hidden="true">×</span></button>; })}
          <button onClick={() => { setPicks({}); stay(); }}>Clear all</button></div>}
      </div>
      <div class="mf-from">
        <div class="mf-name"><label><span class="sr">Item type</span><select class="title" value={file} onChange={(e) => { setFile(e.currentTarget.value); setPicks({}); }}>{game.itemClasses.map((c) => <option key={c.file} value={c.file}>{c.name}</option>)}</select></label></div>
        <label class="field">Find a modifier<input type="search" placeholder="For example, damage" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <p class="muted small" role="status">{!data ? '' : shown.length ? `${shown.length} ${shown.length === 1 ? 'modifier' : 'modifiers'}` : 'No modifiers match. Try fewer words.'}</p>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      {!data && !error && <p class="muted">Loading modifiers…</p>}
      <ul class="bare mf-options">{shown.map((o) => { const pick = picks[o.text], line = lineOf(o), rest = o.text.split('\n').filter((l) => l !== line).join(', '); return <li key={o.text} class={`mf-option ${pick?.mode ?? ''}`}>
        <div class="mf-text"><div>{line}</div>{rest && <div class="small muted">{rest}</div>}
          {pick && o.clashes.length > 0 && <div class="small mf-also">Also matches: {o.clashes.join('; ')}</div>}</div>
        <div class="group" role="group" aria-label={line}>{MODES.map(([mode, name]) => <button key={mode} class={`mf-${mode}`} aria-label={`${name} ${line}`} aria-pressed={pick?.mode === mode} onClick={() => toggle(o, mode)}>{name}</button>)}</div>
        {pick && o.numeric && <label class="mf-min">At least<input type="number" min="0" max="999" aria-label={`Minimum for ${line}`} value={pick.min} onInput={(e) => { const min = e.currentTarget.value; setPicks((p) => ({ ...p, [o.text]: { ...p[o.text], min } })); }} /></label>}</li>; })}</ul>
    </div>
  );
}
