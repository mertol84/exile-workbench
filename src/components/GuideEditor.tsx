import '../styles/character.css';
import '../styles/guide.css';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { copy, useSaved, useStored } from '../lib/store';
import { url } from '../lib/url';
import { REPO } from '../data/site';
import { Tree, type TreeData } from '../lib/tree';
import { decodeBuild, encodeBuild } from '../lib/share';
import { decodeCode, readCharacter } from '../lib/pob';
import { holders } from '../lib/holders';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { NumberInput } from './Shared';
import { cleanGuide, describe, emptyGuide, fileName, guideFile, MAX, missing, packGuide, parseLines, parseSkills, RATINGS, readGuideFile, safeLink, SECTION_IDEAS, skillsText, STAGE_IDEAS, TAGS, weaponSets, type Guide, type Section, type Stage } from '../lib/guide';

const FORMAT = 'Leave an empty line between paragraphs. Start a line with - for a list, with 1. for a numbered step, or with # for a small heading. To link to the official site, write [text](https://www.pathofexile.com/...).';
/** Longer than this and a link no longer fits a video description or some chat apps. */
const LONG = 2000;
type Built = Pick<Stage, 'level' | 'b' | 'skills' | 'gear' | 'jewels' | 'first' | 'second' | 'third'>;

/** A box whose text is kept as typed, while the guide gets what it means. */
function Typed<T>({ value, set, parse, show, label, hint, rows, link, placeholder }: { value: T; set: (v: T) => void; parse: (text: string) => T; show: (v: T) => string; label: string; hint?: string; rows?: number; placeholder?: string; /** A web address: anything else is refused, and the box says so. */ link?: boolean }) {
  const [text, setText] = useState(show(value));
  useEffect(() => { if (show(parse(text)) !== show(value)) setText(show(value)); }, [value]);
  const input = (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => { setText(e.currentTarget.value); set(parse(e.currentTarget.value)); };
  const wrong = link && text.trim() && !show(parse(text));
  return <label class="field">{label}{rows ? <textarea rows={rows} placeholder={placeholder} value={text} onInput={input} /> : <input inputMode={link ? 'url' : undefined} spellcheck={!link} placeholder={placeholder} value={text} onInput={input} />}
    {wrong ? <span class="error" role="alert">Write the whole address, starting with https://</span> : hint && <span>{hint}</span>}</label>;
}
const same = (text: string) => text;
const move = <T,>(list: T[], i: number, by: number) => { const next = [...list], [x] = next.splice(i, 1); next.splice(i + by, 0, x); return next; };

export default function GuideEditor({ patch }: { patch: string }) {
  const { data, error: loadError } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const [raw, setRaw, ready] = useStored<Guide>('guide-draft', emptyGuide(patch));
  const g = useMemo(() => cleanGuide(raw) ?? emptyGuide(patch), [raw]);
  /** The listed guide being updated, by its file name without the ending. Empty for a new guide. */
  const [listed, setListed] = useStored<string>('guide-listed', ''), [typed, setTyped] = useState<string | null>(null);
  const planner = useSaved<SavedBuild>('build'), me = useSaved<SavedCharacter>('character');
  const [code, setCode] = useState(''), [name, setName] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  /** The stage being brought up to date from a new code. */
  const [fresh, setFresh] = useState<{ i: number; code: string; error: string } | null>(null);
  const [shared, setShared] = useState<{ said: string; text?: string } | null>(null), [hosted, setHosted] = useState(''), [fileError, setFileError] = useState('');

  const set = (c: Partial<Guide>) => { setRaw({ ...g, ...c }); setShared(null); };
  const setStages = (stages: Stage[]) => set({ stages }), editStage = (i: number, c: Partial<Stage>) => setStages(g.stages.map((s, n) => (n === i ? { ...s, ...c } : s)));
  const setSections = (sections: Section[]) => set({ sections }), editSection = (i: number, c: Partial<Section>) => setSections(g.sections.map((s, n) => (n === i ? { ...s, ...c } : s)));
  const build = (s: Pick<Stage, 'b'>) => { const b = data && tree && s.b ? decodeBuild(s.b, data) : null; return b && tree!.prune(b); };
  const title = (s: Pick<Stage, 'b'>) => { const b = build(s), c = b && tree!.cls(b.cls); return c ? c.ascendancies.find((a) => a.id === b!.asc)?.name ?? c.name : ''; };
  const read = async (text: string): Promise<Built> => {
    const c = readCharacter(await decodeCode(text), tree!, await holders());
    return { level: c.level, b: encodeBuild(c.build, data!), skills: c.skills.slice(0, MAX.skills), gear: c.gear.slice(0, MAX.items), jewels: c.jewels.slice(0, MAX.items), ...weaponSets(c) };
  };
  /** New stages go in by level, so the guide reads from the first hours to the finished build. */
  const addStage = (built: Built) => {
    const stage: Stage = { ...built, name: name.trim() || `Level ${built.level}`, notes: '' }, at = g.stages.findIndex((s) => s.level > stage.level);
    setStages(at < 0 ? [...g.stages, stage] : [...g.stages.slice(0, at), stage, ...g.stages.slice(at)]);
    setCode(''); setName(''); setError('');
  };
  const fromCode = async (e: Event) => {
    e.preventDefault();
    if (!tree) return;
    setBusy(true); setError('');
    try { addStage(await read(code)); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  const update = async (e: Event) => {
    e.preventDefault();
    if (!fresh || !tree) return;
    try { editStage(fresh.i, await read(fresh.code)); setFresh(null); } catch (x) { setFresh({ ...fresh, error: (x as Error).message }); }
  };
  const used = g.title || g.summary || g.stages.length || g.sections.length;
  const openFile = async (e: { currentTarget: HTMLInputElement }) => {
    const file = e.currentTarget.files?.[0]; e.currentTarget.value = '';
    if (!file) return;
    try {
      const next = readGuideFile(await file.text());
      if (used && !confirm('Opening this file replaces the guide you are writing. Download yours first if you want to keep it. Open the file?')) return;
      setRaw(next); setListed(''); setTyped(null); setFileError(''); setShared(null);
    } catch (x) { setFileError((x as Error).message); }
  };
  const address = async () => `${location.origin}${url('/guide')}#g=${await packGuide(g)}`;
  const copyLink = async () => {
    const link = await address(), ok = await copy(link), long = link.length > LONG;
    setShared({ said: `${ok ? 'Link copied.' : 'Copy this link:'} It holds the whole guide, so it is ${link.length.toLocaleString('en')} characters long${long ? ', which is too long for a video description and some chat apps. Use the guide file for those, as described below.' : '.'}`, text: ok ? undefined : link });
  };
  const download = (name = fileName(g), said = 'Keep it: it is also your backup of the guide.') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([guideFile(g)], { type: 'application/json' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setShared({ said: `Saved as ${name}. ${said}` });
  };
  /** The file name is the guide's address on the site, so it is chosen once and kept. */
  const page = listed || (typed ?? fileName(g).replace(/\.guide\.json$/, '')), pageOk = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page);
  const hostedLink = safeLink(hosted) && `${typeof location === 'undefined' ? '' : location.origin}${url('/guide')}?src=${encodeURIComponent(safeLink(hosted))}`;
  const copyText = async () => {
    const link = hostedLink || (await address()), words = describe(g, g.stages.length ? title(g.stages.at(-1)!) : '', link.length > LONG ? '' : link);
    setShared((await copy(words)) ? { said: `Description copied${link.length > LONG ? ', without a link because the link is too long. Add the address of your hosted guide file below to include one' : ''}.` } : { said: 'Copy this description:', text: words });
  };

  if (loadError) return <p class="error" role="alert">{loadError}</p>;
  if (!ready || !tree || !data) return <p class="muted">Loading…</p>;
  const { must, nice } = missing(g), classes = new Set(g.stages.map((s) => build(s)?.cls).filter((c) => c !== undefined));
  const ideas = SECTION_IDEAS.filter((t) => !g.sections.some((s) => s.title === t));
  const mover = (i: number, count: number, what: string, go: (by: number) => void) => <>
    <button type="button" disabled={i === 0} aria-label={`Move ${what} up`} onClick={() => go(-1)}>Up</button>
    <button type="button" disabled={i === count - 1} aria-label={`Move ${what} down`} onClick={() => go(1)}>Down</button></>;

  return <div class="split gd-edit">
    <div class="gd-steps">
      <section class="gd-step" aria-labelledby="gd-basics"><h2 id="gd-basics"><span class="gd-n">1</span>The basics</h2>
        <div class="gd-fields">
          <label class="field gd-all">Title<input maxLength={MAX.title} placeholder="Lightning Spear Amazon, from the campaign to endgame" value={g.title} onInput={(e) => set({ title: e.currentTarget.value })} /></label>
          <label class="field">Your name<input maxLength={MAX.author} value={g.author} onInput={(e) => set({ author: e.currentTarget.value })} /></label>
          <Typed link label="Your channel or profile" placeholder="https://" value={g.link} set={(link) => set({ link })} parse={safeLink} show={same} />
          <Typed link label="Video of the build" placeholder="https://" hint="A YouTube video plays on the guide. Any other address becomes a link." value={g.video} set={(video) => set({ video })} parse={safeLink} show={same} />
          <label class="field">Game version<input maxLength={MAX.patch} value={g.patch} onInput={(e) => set({ patch: e.currentTarget.value })} /></label>
          <label class="field gd-all">Summary, up to {MAX.summary} characters<textarea rows={4} maxLength={MAX.summary} placeholder="What the build does, how it feels to play and who it is for." value={g.summary} onInput={(e) => set({ summary: e.currentTarget.value })} /></label>
          <label class="field gd-all">What it costs to get going<input maxLength={MAX.budget} placeholder="Works with gear found while levelling" value={g.budget} onInput={(e) => set({ budget: e.currentTarget.value })} /></label>
        </div>
        <div class="stack" style="gap:.4rem"><span class="small muted" id="gd-tags">What the build is for, up to {MAX.tags}</span>
          <div class="chips" role="group" aria-labelledby="gd-tags">{TAGS.map((t) => { const on = g.tags.includes(t); return <button key={t} type="button" aria-pressed={on} disabled={!on && g.tags.length >= MAX.tags} onClick={() => set({ tags: on ? g.tags.filter((x) => x !== t) : [...g.tags, t] })}>{t}</button>; })}</div></div>
        <div class="gd-rate">{RATINGS.map(([key, label]) => <label key={key} class="field">{label}
          <select value={g.ratings[key] ?? 0} onChange={(e) => { const { [key]: _, ...rest } = g.ratings, n = Number(e.currentTarget.value); set({ ratings: n ? { ...rest, [key]: n } : rest }); }}>
            <option value={0}>Not rated</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} of 5</option>)}</select></label>)}</div>
      </section>

      <section class="gd-step" aria-labelledby="gd-stages"><h2 id="gd-stages"><span class="gd-n">2</span>The build, stage by stage</h2>
        <p class="muted">A stage is the build at one point in the game: its passives, skills and gear. Add one for the finished build, and earlier ones so readers can follow along while levelling. Each comes from a Path of Building code.</p>
        {classes.size > 1 && <p class="notice">The stages are not all the same class. Check that each code came from the right build.</p>}
        {g.stages.map((s, i) => { const b = build(s), pts = b && tree.points(b), what = s.name || `stage ${i + 1}`;
          return <div key={i} class="gd-card">
            <div class="gd-card-head">
              <label class="field">Stage name<input list="gd-stage-names" maxLength={MAX.stage} value={s.name} onInput={(e) => editStage(i, { name: e.currentTarget.value })} /></label>
              <label class="field">Level<NumberInput min={1} max={100} style="width:5.5rem" value={s.level} set={(level) => editStage(i, { level })} /></label>
              <div class="group" role="group" aria-label={`Order of ${what}`}>{mover(i, g.stages.length, what, (by) => { setFresh(null); setStages(move(g.stages, i, by)); })}</div>
            </div>
            <p class="small muted">{[title(s), pts && `${pts.passive} passive points`, pts && pts.ascendancy > 0 && `${pts.ascendancy} ascendancy points`, `${s.gear.length} ${s.gear.length === 1 ? 'item' : 'items'}`, s.jewels.length > 0 && `${s.jewels.length} ${s.jewels.length === 1 ? 'jewel' : 'jewels'}`, !!s.second?.length && `${s.second.length} more ${s.second.length === 1 ? 'passive' : 'passives'} in the second weapon set`].filter(Boolean).join(', ')}.</p>
            <Typed rows={Math.max(3, s.skills.length + 1)} label="Skills, one per line, with supports after a colon. Start a line with > for a skill socketed in the one above, such as a spell in Cast on Critical" placeholder="Lightning Spear: Volt, Primal Armament" value={s.skills} set={(skills) => editStage(i, { skills })} parse={parseSkills} show={skillsText} />
            <label class="field">What changes at this stage, and why<textarea rows={4} maxLength={MAX.notes} value={s.notes} onInput={(e) => editStage(i, { notes: e.currentTarget.value })} /><span>{FORMAT}</span></label>
            {fresh?.i === i ? <form class="stack" style="gap:.6rem" onSubmit={update}>
              <label class="field">New Path of Building code for {what}<textarea rows={3} spellcheck={false} autocomplete="off" value={fresh.code} onInput={(e) => setFresh({ i, code: e.currentTarget.value, error: '' })} /></label>
              {fresh.error && <p class="ch-error" role="alert">{fresh.error}</p>}
              <div class="row"><button class="main" disabled={!fresh.code.trim()}>Replace passives, skills and gear</button><button type="button" onClick={() => setFresh(null)}>Cancel</button></div>
              <p class="small muted">The name and what you wrote stay. Skills you edited by hand are replaced.</p></form>
              : <div class="row"><button type="button" onClick={() => setFresh({ i, code: '', error: '' })}>Update from a new code</button>
                <button type="button" onClick={() => { if (confirm(`Remove ${what} from the guide?`)) { setFresh(null); setStages(g.stages.filter((_, n) => n !== i)); } }}>Remove stage</button></div>}
          </div>; })}
        {g.stages.length < MAX.stages ? <form class="panel stack" onSubmit={fromCode}>
          <h3>{g.stages.length ? 'Add another stage' : 'Add the first stage'}</h3>
          <datalist id="gd-stage-names">{STAGE_IDEAS.map((n) => <option key={n} value={n} />)}</datalist>
          <label class="field">Stage name<input list="gd-stage-names" maxLength={MAX.stage} placeholder="Endgame" value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
          <label class="field">Path of Building code<textarea rows={4} spellcheck={false} autocomplete="off" value={code} onInput={(e) => { setCode(e.currentTarget.value); setError(''); }} /></label>
          {error && <p class="ch-error" role="alert">{error}</p>}
          <div class="row"><button class="main" disabled={!code.trim() || busy}>{busy ? 'Reading…' : 'Add stage from code'}</button>
            {planner?.b && <button type="button" onClick={() => addStage({ level: me?.level ?? 1, b: planner.b, skills: cleanGuide({ stages: [{ skills: planner.skills }] })!.stages[0].skills, gear: me?.gear ?? [], jewels: me?.jewels ?? [], ...weaponSets(planner) })}>Add stage from my planner build</button>}</div>
          <p class="small muted">In Path of Building, open Import/Export Build, choose Generate, then Copy. The code is read in this browser and is not sent anywhere.{planner?.b ? ' Your planner build brings its passives and skills, with the gear of your connected character.' : ''}</p>
        </form> : <p class="muted">A guide holds up to {MAX.stages} stages.</p>}
      </section>

      <section class="gd-step" aria-labelledby="gd-points"><h2 id="gd-points"><span class="gd-n">3</span>Strengths and weaknesses</h2>
        <div class="gd-fields">
          <Typed rows={5} label={`Good at, one per line, up to ${MAX.points}`} placeholder="Clears whole screens at once" value={g.pros} set={(pros) => set({ pros })} parse={parseLines} show={(l) => l.join('\n')} />
          <Typed rows={5} label={`Watch out for, one per line, up to ${MAX.points}`} placeholder="Needs capped resistances before maps" value={g.cons} set={(cons) => set({ cons })} parse={parseLines} show={(l) => l.join('\n')} />
        </div>
      </section>

      <section class="gd-step" aria-labelledby="gd-sections"><h2 id="gd-sections"><span class="gd-n">4</span>The guide itself</h2>
        <p class="muted">Write as many sections as the build needs. Each gets its own heading and a place in the guide's contents. Sections that follow each other and start the same way, such as Crafting: Helmet and Crafting: Ring, are shown as one section with buttons.</p>
        <datalist id="gd-section-names">{SECTION_IDEAS.map((n) => <option key={n} value={n} />)}</datalist>
        {g.sections.map((s, i) => { const what = s.title || `section ${i + 1}`; return <div key={i} class="gd-card">
          <div class="gd-card-head">
            <label class="field">Heading<input list="gd-section-names" maxLength={MAX.heading} value={s.title} onInput={(e) => editSection(i, { title: e.currentTarget.value })} /></label>
            <div class="group" role="group" aria-label={`Order of ${what}`}>{mover(i, g.sections.length, what, (by) => setSections(move(g.sections, i, by)))}</div>
          </div>
          <label class="field">Text<textarea rows={9} maxLength={MAX.body} value={s.body} onInput={(e) => editSection(i, { body: e.currentTarget.value })} /><span>{FORMAT}</span></label>
          <div class="row"><button type="button" onClick={() => { if (!s.body.trim() || confirm(`Remove ${what} and its text?`)) setSections(g.sections.filter((_, n) => n !== i)); }}>Remove section</button></div>
        </div>; })}
        {g.sections.length < MAX.sections && <div class="stack" style="gap:.4rem"><span class="small muted" id="gd-add">Add a section</span>
          <div class="chips" role="group" aria-labelledby="gd-add">{ideas.map((t) => <button key={t} type="button" onClick={() => setSections([...g.sections, { title: t, body: '' }])}>{t}</button>)}
            <button type="button" onClick={() => setSections([...g.sections, { title: '', body: '' }])}>Your own heading</button></div></div>}
      </section>
    </div>

    <aside class="panel stack sticky gd-ready" aria-labelledby="gd-share">
      <h2 id="gd-share"><span class="gd-n">5</span>Share it</h2>
      {must.length > 0 ? <ul class="gd-todo">{must.map((m) => <li key={m} class="must">{m}</li>)}</ul>
        : <p>{nice.length ? 'The guide can be shared now. Readers will also look for:' : 'Everything a reader looks for is here.'}</p>}
      {nice.length > 0 && <ul class="gd-todo">{nice.slice(0, must.length ? 3 : 6).map((m) => <li key={m}>{m}</li>)}</ul>}
      <section class="stack gd-publish" aria-labelledby="gd-publish">
        <h3 id="gd-publish">{listed ? 'Update your guide on this site' : 'Publish on this site'}</h3>
        {listed ? <p class="small">You are changing <strong>/guides/{listed}</strong>. Only the GitHub account that first published it can update it. <button type="button" class="plain" onClick={() => { setListed(''); setTyped(null); }}>Publish as a new guide instead</button></p>
          : <label class="field">Address of the guide<span class="gd-address"><span>/guides/</span><input spellcheck={false} maxLength={60} value={page} onInput={(e) => setTyped(e.currentTarget.value)} /></span>
            {!pageOk && <span class="error" role="alert">Use lower-case letters, numbers and dashes.</span>}</label>}
        <ol class="gd-how small">
          <li>Download the file below.</li>
          <li>Open GitHub, sign in, and drop the file on the page.</li>
          <li>Choose <strong>Propose changes</strong>, then <strong>Create pull request</strong>.</li>
        </ol>
        <div class="gd-actions">
          <button type="button" class="main" disabled={must.length > 0 || !pageOk} onClick={() => download(`${page}.guide.json`, 'Now drop it on the GitHub page.')}>Download {pageOk ? `${page}.guide.json` : 'the file'}</button>
          <a class="button" href={`${REPO}/upload/main/src/data/guides`} target="_blank" rel="noopener">Open GitHub to publish</a>
        </div>
        <p class="small muted">The GitHub account that first publishes a guide is its creator, and only that account can change it or take it down. To save it on GitHub without publishing yet, choose <strong>Create draft pull request</strong>. <a href={`${REPO}/tree/main/src/data/guides#readme`} target="_blank" rel="noopener">How this works</a></p>
      </section>
      <div class="gd-actions">
        <a class="button" href={`${url('/guide')}#draft`}>Preview the guide</a>
        <button type="button" disabled={must.length > 0} onClick={copyLink}>Copy link to the guide</button>
        <button type="button" disabled={must.length > 0} onClick={() => download()}>Download guide file</button>
        <button type="button" disabled={must.length > 0} onClick={copyText}>Copy a description for your video</button>
      </div>
      <div role="status" class="stack" style="gap:.5rem">{shared && <><p class="small">{shared.said}</p>{shared.text && <p class="output small" style="white-space:pre-wrap">{shared.text}</p>}</>}</div>
      <details><summary class="gd-more">Get a short link</summary><div class="stack" style="gap:.6rem">
        <p class="small muted">Put the guide file somewhere public that lets other sites read it, such as a GitHub gist opened with its Raw button, and paste the file's address here. Update the file there and the same link shows the new guide.</p>
        <label class="field">Address of your guide file<input type="url" placeholder="https://" value={hosted} onInput={(e) => setHosted(e.currentTarget.value)} /></label>
        {hostedLink && <><p class="output small">{hostedLink}</p><div class="row"><button type="button" onClick={async () => setShared({ said: (await copy(hostedLink)) ? 'Short link copied. Open it once to check that the guide loads.' : 'Select the link above and copy it.' })}>Copy short link</button></div></>}
      </div></details>
      <details><summary class="gd-more">Open or start over</summary><div class="stack" style="gap:.6rem">
        <label class="field">Open a guide file to keep working on it<input type="file" accept=".json,application/json" onChange={openFile} /></label>
        {fileError && <p class="ch-error" role="alert">{fileError}</p>}
        <div class="row"><button type="button" disabled={!used} onClick={() => { if (confirm('Clear the whole guide and start again? This cannot be undone.')) { setRaw(emptyGuide(patch)); setListed(''); setTyped(null); setShared(null); setFresh(null); } }}>Start a new guide</button></div>
      </div></details>
      <p class="small muted">Saved in this browser as you write. Nothing is uploaded: the link and the file carry the guide.</p>
    </aside>
  </div>;
}
