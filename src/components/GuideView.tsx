import '../styles/guide.css';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { copy, save, useSaved } from '../lib/store';
import { url } from '../lib/url';
import { Tree, type Build, type TreeData } from '../lib/tree';
import { decodeBuild, idsParam, skillsParam } from '../lib/share';
import { blocks, cleanGuide, links, partsOf, RATINGS, readGuideFile, safeLink, unpackGuide, videoId, type Guide, type Part, type Section, type Stage } from '../lib/guide';
import { SITE } from '../data/site';
import { GUIDE_PICTURES } from '../data/guidePictures';
import { INK, TreeMap, type Layer } from './Passives';
import { Inventory, SkillLinks } from './Inventory';

type From = { kind: 'none' | 'draft' | 'loading' } | { kind: 'guide'; guide: Guide } | { kind: 'error'; message: string };
const OUT = { target: '_blank', rel: 'noopener noreferrer nofollow ugc' };
const NONE: number[] = [];
const NOT_LOADED = 'The guide file did not load from its address. It may have moved, or the place that keeps it may not let other sites read it.';

async function fetchGuide(src: string): Promise<Guide> {
  const at = safeLink(src);
  if (!at) throw new Error('This guide link does not point to a guide file.');
  let body: string;
  try {
    const r = await fetch(at, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error();
    body = await r.text();
  } catch { throw new Error(NOT_LOADED); }
  return readGuideFile(body);
}
/** Moves to a part of the page without touching the web address, which may be holding the guide. */
const jump = (id: string) => { const el = document.getElementById(id); el?.scrollIntoView({ block: 'start' }); el?.focus({ preventScroll: true }); };

const linked = (t: string) => links(t).map((x, i) => (typeof x === 'string' ? x : <a key={i} href={x.u} {...OUT}>{x.t}</a>));
function Written({ body }: { body: string }) {
  return <div class="gd-text">{blocks(body).map((b, i) => (b.k === 'list' ? <ul key={i}>{b.items.map((t, n) => <li key={n}>{linked(t)}</li>)}</ul> : b.k === 'steps' ? <ol key={i}>{b.items.map((t, n) => <li key={n}>{linked(t)}</li>)}</ol> : b.k === 'h' ? <h4 key={i}>{b.t}</h4> : <p key={i}>{linked(b.t)}</p>))}</div>;
}
/** One written part of the guide. Several sections that belong together share it, one shown at a time. */
function PartView({ id, part }: { id: string; part: Part<Section> }) {
  const [at, setAt] = useState(0), shown = part.of[Math.min(at, part.of.length - 1)], { section } = shown;
  return <section id={id} tabIndex={-1} class="gd-block gd-part">
    {part.title.trim() && <h2 class="big">{part.title}</h2>}
    {part.of.length > 1 && <div class="chips gd-tabs" role="group" aria-label={`Parts of ${part.title}`}>{part.of.map(({ tab }, i) => <button key={i} type="button" aria-pressed={part.of[i] === shown} onClick={() => setAt(i)}>{tab}</button>)}</div>}
    {part.of.length > 1 && <h3 class="gd-tab-name">{shown.tab}</h3>}
    {section.picture && <Picture name={section.picture} />}<Written key={at} body={section.body} />
  </section>;
}
function Video({ link }: { link: string }) {
  const id = videoId(link), [on, setOn] = useState(false);
  if (!id) return <p><a class="button" href={link} {...OUT}>Watch the video</a></p>;
  return <div class="gd-video">{on
    ? <iframe src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`} title="Video of the build" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerpolicy="strict-origin-when-cross-origin" />
    : <button type="button" onClick={() => setOn(true)}><span class="gd-play" aria-hidden="true" /><strong>Play the video</strong><span class="small muted">The player loads from YouTube</span></button>}</div>;
}
const plannerLink = (s: Stage) => {
  const p = new URLSearchParams({ b: s.b }), skills = skillsParam(s.skills);
  if (skills) p.set('s', skills);
  for (const [key, ids] of [['v', s.first], ['w', s.second], ['y', s.third]] as const) if (ids?.length) p.set(key, idsParam(ids));
  return `${url('/planner')}#${p}`;
};

/** One stage: what is new on the tree, the passives that matter, then skills and gear. */
function StageView({ tree, stage, build, second, before, beforeSecond, beforeName }: { tree: Tree; stage: Stage; build: Build | null; /** The second weapon set's passives that join onto the build. */ second: number[]; before: Build | null; beforeSecond: number[]; beforeName: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [stage]);
  const shown = useMemo(() => {
    if (!build) return null;
    const swap = new Set(second), had = new Set([...(before?.nodes ?? []), ...beforeSecond]);
    const added = before ? [...build.nodes].filter((id) => !before.nodes.has(id)) : [], dropped = before ? [...before.nodes].filter((id) => !build.nodes.has(id) && !swap.has(id) && tree.visible(id, build)) : [];
    const fresh = new Set(added), rank = (id: number) => (swap.has(id) ? 3 : tree.node(id).a ? 0 : tree.node(id).k === 'keystone' ? 1 : 2);
    const big = [...build.nodes, ...second].filter((id) => ['notable', 'keystone'].includes(tree.node(id).k)).map((id) => ({ id, ...tree.info(id, build), rank: rank(id), fresh: swap.has(id) ? !!before && !had.has(id) : fresh.has(id) }))
      .sort((a, b) => a.rank - b.rank || Number(b.fresh) - Number(a.fresh) || a.n.localeCompare(b.n));
    const layers: Layer[] = before ? [{ name: `Taken by ${beforeName}`, color: INK.have, ids: [...build.nodes].filter((id) => !fresh.has(id)) }, { name: 'New at this stage', color: INK.add, ids: added },
      ...(dropped.length ? [{ name: 'Given up', color: INK.drop, ids: dropped, hollow: true }] : [])] : [{ name: 'Passives taken', color: INK.have, ids: build.nodes }];
    if (second.length) layers.push({ name: 'Second weapon set', color: INK.them, ids: second });
    return { added, dropped, big, layers, fit: [...build.nodes, ...second, ...tree.roots(build)].filter((id) => !tree.node(id).a), pts: tree.points(build), totals: tree.totals(build) };
  }, [tree, build, second, before, beforeSecond, beforeName]);
  const facts = [`Level ${stage.level}`, shown && `${shown.pts.passive} passive points${stage.first?.length ? ` (${stage.first.length} for the first weapon set only)` : ''}`, shown && shown.pts.ascendancy > 0 && `${shown.pts.ascendancy} ascendancy points`,
    shown && before && `${shown.added.length} new since ${beforeName}`, shown && shown.dropped.length > 0 && `${shown.dropped.length} given up`, shown && second.length > 0 && `${second.length} more in the second weapon set`].filter(Boolean).join(', ');
  const GROUPS = ['Ascendancy', 'Keystones', 'Notables', 'Second weapon set'];
  return <div class="gd-stage">
    <div class="gd-stage-head"><div><h3>{stage.name || `Level ${stage.level}`}</h3><p class="muted">{facts}.</p></div>
      {stage.b && <a class="button" href={plannerLink(stage)}>Open this stage in the planner</a>}</div>
    {stage.notes.trim() && <Written body={stage.notes} />}
    {build && shown ? <div class="gd-tree">
      <TreeMap tree={tree} build={build} layers={shown.layers} fit={shown.fit} focus={picked === null ? [] : [picked]} ring={picked === null ? [] : [picked]} label={`The passive tree at ${stage.name || 'this stage'}.`} onPick={(id) => setPicked(build.nodes.has(id) || second.includes(id) ? id : null)} />
      <div class="gd-passives"><h4>Passives that make the build</h4>
        {shown.big.length ? GROUPS.map((name, rank) => { const rows = shown.big.filter((p) => p.rank === rank); return rows.length > 0 && <div key={name}><h5>{name}</h5><ul class="bare">{rows.map((p) =>
          <li key={p.id}><button type="button" aria-pressed={picked === p.id} onClick={() => setPicked(picked === p.id ? null : p.id)}><span><strong>{p.n}</strong>{p.fresh && <span class="gd-new">New</span>}</span>{p.s.map((l, i) => <span key={i} class="small muted">{l}</span>)}</button></li>)}</ul></div>; })
          : <p class="muted">No notables or keystones yet.</p>}
        {shown.totals.length > 0 && <details class="gd-totals"><summary>Every stat from these passives</summary><ul class="bare small">{shown.totals.map((t) => <li key={t}>{t}</li>)}</ul></details>}
      </div>
    </div> : <p class="notice">This stage's passives could not be read. The guide may be from another game version.</p>}
    {stage.skills.length > 0 && <section class="stack"><h4 class="gd-sub">Skills</h4><SkillLinks skills={stage.skills} /></section>}
    {(stage.gear.length > 0 || stage.jewels.length > 0) && <section class="stack"><h4 class="gd-sub">Gear</h4><Inventory gear={stage.gear} jewels={stage.jewels} /></section>}
  </div>;
}

function Shown({ g, tree, data, draft, slug }: { g: Guide; tree: Tree; data: TreeData; draft: boolean; /** The guide's file name when it is listed on the site. */ slug?: string }) {
  const builds = useMemo(() => g.stages.map((s) => { const b = s.b ? decodeBuild(s.b, data) : null; return b && tree.prune(b); }), [g, tree]);
  // Second weapon set passives count only where they join onto the stage's own passives.
  const seconds = useMemo(() => g.stages.map((s, i) => { const b = builds[i]; if (!b || !s.second?.length) return []; const all = tree.prune({ ...b, nodes: new Set([...b.nodes, ...s.second]) }).nodes; return [...new Set(s.second)].filter((id) => all.has(id) && !b.nodes.has(id)); }), [g, tree, builds]);
  // Readers land on the finished build; the earlier stages are one click away.
  const [chosen, setChosen] = useState(Infinity), at = Math.min(chosen, g.stages.length - 1), stage = g.stages[at];
  const [said, setSaid] = useState('');
  /** Puts this guide in the editor. Anyone may look, but only its creator's changes are accepted. */
  const edit = () => {
    let mine: Guide | null = null;
    try { mine = cleanGuide(JSON.parse(localStorage.getItem('guide-draft') ?? 'null')); } catch { /* nothing kept */ }
    if (mine && (mine.title || mine.stages.length || mine.sections.length) && !confirm('Opening this guide in the editor replaces the guide you are writing there. Download yours first if you want to keep it. Open it?')) return;
    if (save('guide-draft', g) && save('guide-listed', slug)) location.href = url('/guide-editor');
  };
  const last = builds.findLast((b) => b) ?? null, cls = last && tree.cls(last.cls), asc = cls?.ascendancies.find((a) => a.id === last!.asc)?.name;
  useEffect(() => { if (g.title) document.title = `${g.title} | ${SITE}`; }, [g.title]);
  const rated = RATINGS.filter(([key]) => g.ratings[key]), sections = partsOf(g.sections.filter((s) => s.title.trim() || s.body.trim() || s.picture)).map((part, i) => ({ id: `gd-part-${i}`, part }));
  const parts = [g.video && ['gd-video', 'Video'], (g.pros.length > 0 || g.cons.length > 0) && ['gd-verdict', 'Strengths'], stage && ['gd-build', 'The build'], ...sections.map((s) => [s.id, s.part.title || 'More'])].filter(Boolean) as string[][];
  return <article class="gd-page">
    {draft && <p class="notice gd-draft">This is a preview of the guide you are writing. <a href={url('/guide-editor')}>Back to the editor</a></p>}
    <header class="gd-hero">
      <div class="gd-lead">
        <p class="gd-kicker">Build guide{g.patch && `, game version ${g.patch}`}</p>
        <h1>{g.title || 'Untitled guide'}</h1>
        {cls && <p class="gd-class">{asc ?? cls.name}{asc && <span> {cls.name}</span>}</p>}
        {g.author && <p class="gd-by">By {g.link ? <a href={g.link} {...OUT}>{g.author}</a> : g.author}</p>}
        {g.summary.trim() && <p class="gd-summary">{g.summary}</p>}
        {g.tags.length > 0 && <ul class="bare gd-tags" aria-label="What the build is for">{g.tags.map((t) => <li key={t}>{t}</li>)}</ul>}
        <div class="row">
          {stage?.b && <a class="button main" href={plannerLink(g.stages.at(-1)!)}>Open the build in the planner</a>}
          {!draft && <button type="button" onClick={async () => setSaid((await copy(location.href)) ? 'Link copied.' : 'Copy the address from your browser.')}>Copy link to this guide</button>}
        </div>
        <p role="status" class={said ? 'small' : 'sr'}>{said}</p>
      </div>
      {(rated.length > 0 || g.budget || stage) && <dl class="gd-facts">
        {rated.map(([key, label]) => <div key={key}><dt>{label}</dt><dd><span class="gd-pips" aria-hidden="true">{[1, 2, 3, 4, 5].map((n) => <span key={n} class={n <= g.ratings[key]! ? 'on' : undefined} />)}</span><span class="sr">{g.ratings[key]} of 5</span></dd></div>)}
        {g.budget && <div class="gd-fact"><dt>Cost to get going</dt><dd>{g.budget}</dd></div>}
        {g.stages.length > 0 && <div class="gd-fact"><dt>Covers</dt><dd>{g.stages.length === 1 ? `Level ${g.stages[0].level}` : `Level ${g.stages[0].level} to ${g.stages.at(-1)!.level}, in ${g.stages.length} stages`}</dd></div>}
      </dl>}
    </header>
    {parts.length > 1 && <nav class="gd-toc" aria-label="In this guide"><div>{parts.map(([id, name]) => <button key={id} type="button" class="plain" onClick={() => jump(id)}>{name}</button>)}</div></nav>}
    {g.video && <section id="gd-video" tabIndex={-1} class="gd-block" aria-label="Video"><Video link={g.video} /></section>}
    {(g.pros.length > 0 || g.cons.length > 0) && <section id="gd-verdict" tabIndex={-1} class="gd-block gd-verdict" aria-label="Strengths and weaknesses">
      {g.pros.length > 0 && <div class="good"><h2>Good at</h2><ul>{g.pros.map((p, i) => <li key={i}>{p}</li>)}</ul></div>}
      {g.cons.length > 0 && <div class="bad"><h2>Watch out for</h2><ul>{g.cons.map((p, i) => <li key={i}>{p}</li>)}</ul></div>}
    </section>}
    {stage && <section id="gd-build" tabIndex={-1} class="gd-block stack" aria-labelledby="gd-build-title">
      <h2 id="gd-build-title" class="big">{g.stages.length > 1 ? 'The build, stage by stage' : 'The build'}</h2>
      {g.stages.length > 1 && <div class="chips gd-stages" role="group" aria-label="Stage">{g.stages.map((s, i) => <button key={i} type="button" aria-pressed={i === at} onClick={() => setChosen(i)}><strong>{s.name || `Stage ${i + 1}`}</strong><span class="small">Level {s.level}</span></button>)}</div>}
      <StageView key={at} tree={tree} stage={stage} build={builds[at]} second={seconds[at]} before={at > 0 ? builds[at - 1] : null} beforeSecond={at > 0 ? seconds[at - 1] : NONE} beforeName={at > 0 ? g.stages[at - 1].name || `stage ${at}` : ''} />
    </section>}
    {sections.map((s) => <PartView key={s.id} {...s} />)}
    <div class="gd-end">
      <div><h2>Play this build</h2><p class="muted">Open it in the planner to follow the passives on your own character, or compare it with the build you already have.</p>
        <div class="row">{stage?.b && <a class="button main" href={plannerLink(g.stages.at(-1)!)}>Open in the planner</a>}<a class="button" href={url('/compare')}>Compare builds</a></div></div>
      {slug && <div><h2>Is this your guide?</h2><p class="muted">Open it in the editor to change it, then publish it again under the same name. Only the GitHub account that first published it can update it.</p>
        <div class="row"><button type="button" onClick={edit}>Edit this guide</button></div></div>}
      {!draft && !slug && <div><h2>Made a build of your own?</h2><p class="muted">Turn it into a guide like this one, with your passives, skills and gear brought in from Path of Building.</p>
        <div class="row"><a class="button" href={url('/guide-editor')}>Write a guide</a></div></div>}
    </div>
  </article>;
}

/** One of the site's own pictures, which opens at full size. */
function Picture({ name }: { name: string }) {
  const p = GUIDE_PICTURES[name], src = url(`/guides/${name}.webp`);
  return <figure class="gd-picture"><a href={src} {...OUT}><img src={src} width={p.w} height={p.h} alt={p.alt} loading="lazy" /></a><figcaption class="small muted">Select the picture to open it at full size.</figcaption></figure>;
}

/** `guide` is given on the pages of guides kept in the repository. Without it the guide comes from the link, a file or the draft. */
export default function GuideView({ guide: listed, slug }: { guide?: Guide; slug?: string }) {
  const { data, error: loadError } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const saved = useSaved<Guide>('guide-draft');
  const [from, setFrom] = useState<From>(() => { const guide = listed && cleanGuide(listed); return guide ? { kind: 'guide', guide } : { kind: 'loading' }; }), [fileError, setFileError] = useState('');
  useEffect(() => {
    if (listed) return;
    let turn = 0;
    const open = async () => {
      const mine = ++turn, hash = location.hash.slice(1), packed = new URLSearchParams(hash).get('g'), src = new URLSearchParams(location.search).get('src');
      if (hash === 'draft') return setFrom({ kind: 'draft' });
      if (!packed && !src) return setFrom((old) => (old.kind === 'guide' ? old : { kind: 'none' }));
      try { const guide = packed ? await unpackGuide(packed) : await fetchGuide(src!); if (mine === turn) setFrom({ kind: 'guide', guide }); }
      catch (x) { if (mine === turn) setFrom({ kind: 'error', message: (x as Error).message }); }
    };
    open();
    addEventListener('hashchange', open);
    return () => { turn = -1; removeEventListener('hashchange', open); };
  }, []);
  const openFile = async (e: { currentTarget: HTMLInputElement }) => {
    const file = e.currentTarget.files?.[0]; e.currentTarget.value = '';
    if (!file) return;
    try { setFrom({ kind: 'guide', guide: readGuideFile(await file.text()) }); setFileError(''); } catch (x) { setFileError((x as Error).message); }
  };
  const draft = from.kind === 'draft' ? cleanGuide(saved) : null;
  const guide = from.kind === 'guide' ? from.guide : draft && (draft.title || draft.stages.length || draft.sections.length) ? draft : null;

  if (loadError) return <p class="error" role="alert">{loadError}</p>;
  if (from.kind === 'loading' || (from.kind === 'draft' && saved === undefined) || (guide && (!tree || !data))) return <p class="muted" role="status">Loading the guide…</p>;
  if (guide) return <Shown g={guide} tree={tree!} data={data!} draft={from.kind === 'draft'} slug={listed ? slug : undefined} />;
  return <div class="gd-open">
    <div class="intro"><h1>Open a guide</h1><p class="muted">A guide shows a build from its first levels to the finished character: passives, skills, gear and the reasons behind them.</p></div>
    {from.kind === 'error' && <p class="ch-error" role="alert">{from.message}</p>}
    {from.kind === 'draft' && <p class="notice">You have not started a guide yet, so there is nothing to preview.</p>}
    <div class="two">
      <section class="panel stack"><h2>Read a guide</h2>
        <p>Guides open from a link their author shares. If you were sent a guide file instead, open it here.</p>
        <label class="field">Guide file<input type="file" accept=".json,application/json" onChange={openFile} /></label>
        {fileError && <p class="ch-error" role="alert">{fileError}</p>}
        <p class="small muted">The file is read in this browser and is not sent anywhere.</p></section>
      <section class="stack"><h2>Write a guide</h2>
        <p>Bring your build in from Path of Building, explain it stage by stage, and share it as one link.</p>
        <p><a class="button main" href={url('/guide-editor')}>Open the guide editor</a></p></section>
    </div>
  </div>;
}
