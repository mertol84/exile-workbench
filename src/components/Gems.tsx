import type { Ref } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import '../styles/character.css';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { url } from '../lib/url';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { rankOf, type Gem } from '../lib/supports';
import { levelsOf, mend, nearest, tidy, type SkillFile } from '../lib/skillInfo';
import { gemArt, refusal, SOCKETS } from '../lib/socket';
import type { PobResult, PobRow, PobState } from '../lib/pobBoot';
import { calcSkill, fitSupports, loadBuild, rankSupports, setConfig, usePobStatus } from '../lib/pobEngine';
import { save } from '../lib/store';
import { Calcs, Config, type Changes } from './PobPanels';

const TYPE = { active: 'Skill', support: 'Support', spirit: 'Spirit' }, FILTER = [['', 'All'], ['active', 'Skills'], ['support', 'Supports'], ['spirit', 'Spirit']];
const EXAMPLE = 'active:Spark'; // shown until a gem is chosen
const key = (g: Gem) => `${g.t}:${g.n}`;
/** "Pierce II" and "Pierce III" become one line with two ranks. */
const families = (names: string[]) => {
  const out = new Map<string, string[]>();
  for (const n of names) { const { family } = rankOf(n); out.set(family, [...(out.get(family) ?? []), n]); }
  return [...out].map(([family, list]) => ({ family, list: list.sort((a, b) => rankOf(a).rank - rankOf(b).rank) }));
};

/** The gem's picture from the game, in a ring of its colour. A gem without one, or one that fails to load, shows a cut stone. */
export function GemIcon({ g }: { g?: Gem }) {
  const src = g && gemArt(g), [bad, setBad] = useState('');
  return <span class={`gem-icon gem-${g?.c ?? 'w'}`} aria-hidden="true">{src && bad !== src ? <img src={src} alt="" loading="lazy" draggable={false} onError={() => setBad(src)} />
    : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><path d="M12 3l7 6-7 12L5 9zM5 9h14M9.5 9L12 21l2.5-12M12 3L9.5 9M12 3l2.5 6" /></svg>}</span>;
}

const pct = (before: number, after: number) => (before ? (after / before - 1) * 100 : 0);
const signed = (n: number) => { const size = Math.abs(n); return `${n > 0 ? '+' : '−'}${size >= 10 ? Math.round(size) : Math.round(size * 10) / 10}%`; };
/** How far a row moved, and whether that is an improvement. */
function moved(before: PobRow | undefined, after: PobRow | undefined) {
  if (before?.v === undefined || after?.v === undefined || Math.abs(after.v - before.v) < 1e-9) return { text: '', good: 0 };
  return { text: before.v ? signed(pct(before.v, after.v)) : 'new', good: Math.sign(after.v - before.v) * (after.lower ? -1 : 1) };
}
const MAIN = ['CombinedDPS', 'TotalDPS', 'AverageDamage', 'AverageHit'];
const headline = (rows: PobRow[]) => MAIN.map((k) => rows.find((r) => r.key?.startsWith(`${k}|`))).find(Boolean);
type Rank = Record<string, { dps: number; cost: number; missing?: boolean }>;

/** One skill with its five support sockets, the supports that fit, and Path of Building's numbers for it before and after. */
function Bench({ gem, file, byKey, supports, sockets, setSockets, inBuild, ready, connected, changed, configure, resetConfig, open, title }: { gem: Gem; file: SkillFile; byKey: Map<string, Gem>; supports: Gem[]; sockets: string[]; setSockets: (s: string[]) => void;
  /** The skill's supports and level in the connected build. */ inBuild?: { s: string[]; l?: number }; /** Path of Building has the build loaded. A new number means a new build. */ ready: number; connected: boolean; /** Configuration: how many options differ from the code's, and how to change or reset them. */ changed: number; configure: (changes: Changes, custom?: string) => void; resetConfig: () => void;
  open: (k: string) => void; title: Ref<HTMLHeadingElement> }) {
  const [want, setWant] = useState<number | null>(null), [q, setQ] = useState(''), [said, setSaid] = useState('');
  const [before, setBefore] = useState<PobResult | null>(null), [after, setAfter] = useState<PobResult | null>(null), [rank, setRank] = useState<{ base: Rank[string]; got: Rank; of: number } | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  // The choices under the skill in Path of Building's sidebar (skill part, stages, minion skill), and a count of finished calculations for the panels below.
  const [choices, setChoices] = useState<Record<string, number>>({}), [stamp, setStamp] = useState(0);
  // A trigger gem such as Cast on Critical holds skills. `held` is null while they are the build's, and `show` names the one whose numbers are wanted.
  const [held, setHeld] = useState<string[] | null>(null), [show, setShow] = useState<string | null>(null), [findSkill, setFindSkill] = useState(''), [pobFits, setPobFits] = useState<Set<string> | null>(null);
  const part = file.parts[0], levels = levelsOf(part), level = want ?? (inBuild?.l ? nearest(levels, inBuild.l) : null);
  const inside = sockets.flatMap((n) => byKey.get(`support:${n}`) ?? []), mineHere = (inBuild?.s ?? []).filter((n) => byKey.has(`support:${n}`)), same = sockets.join('|') === mineHere.join('|');
  const meta = part.types.includes('Meta');
  // For a trigger gem a support may be meant for a skill inside it, which only Path of Building knows.
  const fitting = useMemo(() => supports.filter((g) => { const no = refusal(g, file.parts, inside); return !no || (meta && no === 'Does not support this skill' && !!pobFits?.has(g.n)); }), [file, supports, sockets.join('|'), pobFits]);
  const fittingNow = useRef(fitting);
  fittingNow.current = fitting;
  // Path of Building works out the build as it is, then with these sockets, then what each further support would add.
  useEffect(() => {
    if (!ready) return;
    let live = true;
    setBusy(true); setError(''); setRank(null);
    (async () => {
      // Both sides hold the same skills, so the comparison shows what the supports do.
      const was = await calcSkill(gem.n, level, null, choices, held, show), now = same ? was : await calcSkill(gem.n, level, sockets, choices, held, show);
      if (!live) return;
      setBefore(was); setAfter(now); setBusy(false); setStamp((n) => n + 1);
      if (sockets.length >= SOCKETS) return;
      let fitting = fittingNow.current;
      if (meta) { const ok = new Set(await fitSupports(supports.map((g) => g.n))); if (!live) return; setPobFits(ok); fitting = supports.filter((g) => { const no = refusal(g, file.parts, inside); return !no || (no === 'Does not support this skill' && ok.has(g.n)); }); }
      const order = [...fitting.filter((g) => gem.r.includes(g.n)), ...fitting.filter((g) => !gem.r.includes(g.n))].map((g) => g.n), got: Rank = {};
      await rankSupports(order, (r) => { if (!live) return; for (const x of r.list) got[x.n] = x; setRank({ base: r.base, got: { ...got }, of: order.length }); });
    })().catch((e) => { if (live) { setError(e.message); setBusy(false); } });
    return () => { live = false; };
  }, [ready, gem.n, level, sockets.join('|'), JSON.stringify(choices), held?.join('|') ?? null, show]);
  const words = q.trim().toLowerCase(), score = (g: Gem) => rank?.got[g.n]?.dps ?? -1;
  const shown = fitting.filter((g) => g.n.toLowerCase().includes(words)).sort((a, b) => score(b) - score(a) || a.n.localeCompare(b.n));
  const groups = [['Recommended by the game', shown.filter((g) => gem.r.includes(g.n))], ['Other supports that fit', shown.filter((g) => !gem.r.includes(g.n))]] as const;
  const full = inside.length >= SOCKETS, done = rank ? Object.keys(rank.got).length : 0;
  const put = (g: Gem) => { setSockets([...sockets, g.n]); setSaid(`${g.n} put in socket ${sockets.length + 1}`); }, take = (n: string) => { setSockets(sockets.filter((x) => x !== n)); setSaid(`${n} taken out`); };
  const holds = after?.holds ?? [], skillWords = findSkill.trim().toLowerCase();
  const skillChoices = meta && skillWords ? [...byKey.values()].filter((g) => g.t === 'active' && !holds.includes(g.n) && g.n.toLowerCase().includes(skillWords)).slice(0, 8) : [];
  const pair = !!before && !!after && !same, rows = after?.rows ?? [], old = new Map((before?.rows ?? []).flatMap((r) => (r.key ? [[r.key, r] as const] : [])));
  const lost = pair ? (before?.rows ?? []).filter((r) => r.key && !rows.some((x) => x.key === r.key)) : [];
  const main = headline(rows), gain = pair && main ? moved(old.get(main.key!), main) : null;
  const usable = part.types.filter((t) => ['Attack', 'Spell', 'Projectile', 'Melee', 'Area', 'Minion', 'Fire', 'Cold', 'Lightning', 'Physical', 'Chaos', 'Channel', 'Duration', 'Warcry', 'Totem', 'Persistent'].includes(t));
  const idle = after && !busy ? inside.filter((g) => !after.used.includes(g.n)) : [];
  const delta = (g: Gem) => { const r = rank?.got[g.n]; return r && rank && !r.missing ? { dps: pct(rank.base.dps, r.dps), cost: pct(rank.base.cost, r.cost) } : null; };
  return <>
    <div class="gm-head">
      <span class="gm-art"><GemIcon g={gem} /></span>
      <div class="stack" style="gap:.35rem">
        <h2 id="gm-name" ref={title} tabIndex={-1}>{gem.n}</h2>
        <p class="muted">{TYPE[gem.t]} gem{usable.length > 0 && `: ${usable.join(', ')}`}</p>
      </div>
    </div>
    <div class="stack" style="gap:.6rem">
      <ol class="gm-sockets" aria-label={`Support sockets of ${gem.n}`}>{Array.from({ length: SOCKETS }, (_, i) => { const g = inside[i]; return <li key={i}>
        {g ? <button type="button" class={`gm-socket gem-${g.c ?? 'w'}`} aria-label={`Take ${g.n} out of socket ${i + 1}`} onClick={() => take(g.n)}><GemIcon g={g} /></button> : <span class="gm-socket none" role="img" aria-label={`Socket ${i + 1}, empty`} />}
        {g ? <button type="button" class="plain small" onClick={() => open(key(g))}>{g.n}</button> : <span class="small muted" aria-hidden="true">Empty</span>}</li>; })}</ol>
      <div class="row" style="align-items:center;justify-content:space-between">
        <p class="small muted">{inside.length ? 'Click a socketed support to take it out, or its name to read what it does.' : 'Choose supports below to fill the sockets.'}</p>
        <div class="row">{mineHere.length > 0 && !same && <button type="button" onClick={() => setSockets(mineHere)}>Use my build's supports</button>}{inside.length > 0 && <button type="button" onClick={() => { setSockets([]); setSaid('All sockets emptied'); }}>Empty all</button>}</div>
      </div>
      {idle.length > 0 && <p class="small gm-down">Path of Building does not apply {idle.map((g) => g.n).join(', ')} to {after?.shown ?? 'this skill'}.</p>}
    </div>

    {meta && <section class="stack" style="gap:.6rem" aria-labelledby="gm-held">
      <h3 id="gm-held">Skills socketed in {gem.n}</h3>
      {holds.length > 0 ? <ul class="bare gm-held">{holds.map((n) => { const g = byKey.get(`active:${n}`) ?? byKey.get(`spirit:${n}`); return <li key={n}>
        <button type="button" aria-pressed={after?.shown === n} onClick={() => setShow(n)}><GemIcon g={g} />{n}</button>
        <button type="button" class="plain small" aria-label={`Take ${n} out of ${gem.n}`} onClick={() => { setHeld(holds.filter((x) => x !== n)); if (show === n) setShow(null); setSaid(`${n} taken out`); }}>Take out</button></li>; })}</ul>
        : <p class="muted">{after ? `Nothing is socketed in it${connected ? ' in your build' : ''}. ${gem.n} has no damage of its own, so add the skill it should trigger.` : 'Path of Building is reading the gem…'}</p>}
      {holds.length > 1 && <p class="small muted">The numbers below are for {after?.shown}. Choose another skill to see its numbers.</p>}
      <label class="field">Add a skill by name<input type="search" value={findSkill} onInput={(e) => setFindSkill(e.currentTarget.value)} /></label>
      {skillChoices.length > 0 ? <ul class="bare gm-picks">{skillChoices.map((g) => <li key={g.n}><button type="button" onClick={() => { setHeld([...holds, g.n]); setShow(g.n); setFindSkill(''); setSaid(`${g.n} socketed in ${gem.n}`); }}><GemIcon g={g} /><span>{g.n}</span></button></li>)}</ul>
        : skillWords && <p class="small muted">No skill matches. Try a shorter name.</p>}
    </section>}

    <section class="stack" aria-labelledby="gm-numbers" aria-busy={busy}>
      <div class="gm-bar">
        <h3 id="gm-numbers">{after?.shown ? `${after.shown}, triggered by ${gem.n}` : gain?.text ? <>{main!.label}: <span class={gain.good > 0 ? 'gm-up' : 'gm-down'}>{gain.text}</span></> : 'Path of Building numbers'}</h3>
        <div class="row gm-choices">
          {(after?.picks ?? []).map((p) => <label key={p.id} class="field">{p.label}{p.options
            ? <select value={p.value ?? 1} onChange={(e) => setChoices({ ...choices, [p.id]: Number(e.currentTarget.value) })}>{p.options.map((o, i) => <option key={i} value={i + 1}>{o}</option>)}</select>
            : <input type="number" inputMode="numeric" min={0} step={1} style="width:6rem" value={p.value ?? ''} onChange={(e) => { const n = Number(e.currentTarget.value); if (e.currentTarget.value !== '' && Number.isFinite(n)) setChoices({ ...choices, [p.id]: n }); }} />}</label>)}
          <label class="field">Gem level<select value={level ?? after?.level ?? 20} onChange={(e) => setWant(Number(e.currentTarget.value))}>{levels.map((l) => <option key={l} value={l}>{l}</option>)}</select></label>
        </div>
      </div>
      {error ? <p class="error" role="alert">Path of Building could not work this out: {error}</p>
        : !after ? <p class="muted" role="status">{ready ? 'Working out…' : 'Path of Building is starting. The first start takes a few seconds.'}</p>
        : rows.some((r) => r.key) ? <div class="scroll"><table class={`gm-stats${pair ? ' pair' : ''}${busy ? ' stale' : ''}`}><thead><tr><th scope="col">Stat</th>{pair && <th scope="col" class="num">{connected && inBuild ? 'In your build' : 'No supports'}</th>}<th scope="col" class="num">{pair ? 'With these supports' : 'Now'}</th>{pair && <th scope="col" class="num">Change</th>}</tr></thead>
          <tbody>{[...rows, ...lost.map((r) => ({ ...r, gone: true }))].map((r, i) => { if (r.gap) return <tr key={i} class="gm-gap" aria-hidden="true"><td colSpan={pair ? 4 : 2} /></tr>;
            if (r.head) return <tr key={`head-${r.head}`} class="gm-part"><th scope="colgroup" colSpan={pair ? 4 : 2}>{r.head}</th></tr>;
            const gone = 'gone' in r, was = old.get(r.key!), c = gone ? { text: 'gone', good: 0 } : moved(was, r); return <tr key={r.key}>
            <th scope="row" style={r.color ? `color:#${r.color}` : undefined}>{r.label}</th>{pair && <td class="num muted">{was?.text ?? 'None'}</td>}<td class={`num${r.warn ? ' gm-down' : ''}`}>{gone ? 'None' : r.text}</td>
            {pair && <td class={`num ${c.good > 0 ? 'gm-up' : c.good < 0 ? 'gm-down' : 'muted'}`}>{c.text || (was ? 'Same' : 'new')}</td>}</tr>; })}</tbody></table></div>
        : <p class="muted">Path of Building shows no numbers for this skill.</p>}
      {after?.trigger && <p class="small muted">In your build {gem.n} is socketed in {after.trigger}, so Path of Building works it out as triggered by it.</p>}
      {after && after.warnings.length > 0 && <ul class="gm-warn small">{after.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <p class="small muted">These are Path of Building's own calculations, with this skill as the main skill. {connected ? 'Enemy, charges and other conditions start as saved in your code\'s Configuration tab, and can be changed below.'
        : <><a href={url('/character')}>Connect your character</a> to use your passives, gear and settings. Until then this is a level 1 character with nothing equipped.</>}</p>
      <Config stamp={stamp} changed={changed} change={configure} reset={resetConfig} />
      <Calcs stamp={stamp} />
    </section>

    {inside.length > 0 && <section class="stack" aria-labelledby="gm-inside"><h3 id="gm-inside">What the socketed supports do</h3>
      <ul class="bare gm-inside">{inside.map((g) => <li key={g.n}><GemIcon g={g} /><div><strong>{g.n}</strong>{(g.cm ?? 100) !== 100 && <span class="small muted"> Cost ×{g.cm}%</span>}
        <ul class="bare small">{mend(g.s ?? []).filter(Boolean).map((l) => <li key={l}>{l}</li>)}</ul></div></li>)}</ul></section>}

    <section class="stack" aria-labelledby="gm-pick">
      <div class="gm-bar"><h3 id="gm-pick">{full ? 'All five sockets are full' : 'Put a support in a socket'}</h3>
        {!full && <label class="field">Support name<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>}</div>
      {!full && <p class="small muted" role="status">{rank && done < rank.of ? `Trying each support in Path of Building: ${done} of ${rank.of}…` : rank ? 'Sorted by what each support adds to damage per second, on top of what is socketed now.' : ready ? 'Working out what each support adds…' : ''}</p>}
      {full ? <p class="muted">Take a support out to try another.</p> : shown.length === 0 ? <p class="muted">{fitting.length ? 'No supports match. Try a shorter name.' : 'No more supports fit this skill.'}</p>
        : groups.map(([head, list]) => list.length > 0 && <div key={head} class="stack" style="gap:.4rem"><h4 class="small muted">{head} ({list.length})</h4>
          <ul class="bare gm-picks">{list.map((g) => { const d = delta(g); return <li key={g.n}><button type="button" onClick={() => put(g)} title={g.d}><GemIcon g={g} /><span>{g.n}</span>
            <span class="gm-deltas small">{rank?.got[g.n]?.missing && <span class="muted">Not in Path of Building yet</span>}{d && Math.abs(d.dps) >= 0.05 && <span class={d.dps > 0 ? 'gm-up' : 'gm-down'}>{signed(d.dps)} DPS</span>}{d && Math.abs(d.cost) >= 0.05 && <span class={d.cost < 0 ? 'gm-up' : 'gm-down'}>{signed(d.cost)} cost</span>}</span></button></li>; })}</ul></div>)}
    </section>
    <p class="sr" role="status">{said}</p>
  </>;
}

export default function Gems() {
  const { data, error } = useJson<Gem[]>('/data/gems.json'), saved = useSaved<SavedBuild>('build'), me = useSaved<SavedCharacter>('character'), code = useSaved<string>('pob'), pob = usePobStatus();
  const [engine, setEngine] = useState<{ n: number; state: PobState | null; error?: string }>({ n: 0, state: null }), [reload, setReload] = useState(0);
  // Configuration changes belong to one Path of Building code, so they are dropped when another character is connected.
  const kept = useSaved<{ of: string; set: Changes; custom?: string }>('pobConfig'), keptNow = useRef(kept);
  keptNow.current = kept;
  const mark = (text: string) => `${text.length}:${text.slice(0, 24)}`;
  const mine = { skills: saved?.skills ?? [] };
  // The build goes into Path of Building once it has started, and again when another character is connected.
  useEffect(() => {
    if (pob.state !== 'ready' || code === undefined) return;
    let live = true;
    const text = typeof code === 'string' ? code : '';
    loadBuild(text).then(async (state) => {
      const k = keptNow.current;
      if (k && k.of === mark(text) && (Object.keys(k.set).length || k.custom !== undefined)) await setConfig(k.set, k.custom ?? null).catch(() => {});
      if (live) setEngine((l) => ({ n: l.n + 1, state }));
    }, (e) => live && loadBuild('').then((state) => live && setEngine((l) => ({ n: l.n + 1, state, error: e.message }))));
    return () => { live = false; };
  }, [pob.state, code, reload]);
  const codeText = typeof code === 'string' ? code : '', mineKept = kept && kept.of === mark(codeText) ? kept : null;
  const configure = (changes: Changes, custom?: string) => {
    save('pobConfig', { of: mark(codeText), set: { ...mineKept?.set, ...changes }, custom: custom ?? mineKept?.custom });
    setConfig(changes, custom ?? null).then(() => setEngine((l) => ({ ...l, n: l.n + 1 })), () => {});
  };
  const resetConfig = () => { save('pobConfig', null); setReload((n) => n + 1); };
  const changed = mineKept ? Object.keys(mineKept.set).length + (mineKept.custom !== undefined ? 1 : 0) : 0;
  const [q, setQ] = useState(''), [type, setType] = useState(''), [pick, setPick] = useState(''), [trail, setTrail] = useState<string[]>([]), [bench, setBench] = useState(''), [socketed, setSocketed] = useState<Record<string, string[]>>({});
  const card = useRef<HTMLElement>(null), title = useRef<HTMLHeadingElement>(null), focus = useRef(false);
  const usedBy = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const g of data ?? []) for (const s of new Set(g.r)) out.set(s, [...(out.get(s) ?? []), key(g)]);
    return out;
  }, [data]);
  const byKey = useMemo(() => new Map(data?.map((g) => [key(g), g])), [data]), supportList = useMemo(() => data?.filter((g) => g.t === 'support') ?? [], [data]);
  const own = useMemo(() => [...new Set(mine.skills.map((s) => s.n))].flatMap((n) => data?.find((g) => g.t !== 'support' && g.n === n) ?? []), [mine.skills, data]);
  const shown = pick || (own[0] ? key(own[0]) : EXAMPLE), gem = byKey.get(shown), support = gem?.t === 'support';
  // The skill on the bench stays there while a support is read, so the support can be put into it.
  const benchKey = support ? bench || (own[0] ? key(own[0]) : EXAMPLE) : shown, skill = byKey.get(benchKey);
  const loaded = useJson<SkillFile>(skill?.f ? `/data/skills/${skill.f}.json` : null), file = useMemo(() => loaded.data && tidy(loaded.data), [loaded.data]);
  // On a phone the card is below the list, so choosing a gem brings it into view.
  const reveal = () => {
    const top = card.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > innerHeight * .6) card.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  // The button used inside the card is gone once the card changes, so the keyboard moves to the new name.
  useEffect(() => {
    if (!pick) return;
    if (focus.current) title.current?.focus({ preventScroll: true });
    focus.current = false;
    reveal();
  }, [pick, !!file]);
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data) return <p class="muted">Loading gems…</p>;
  const rows = data.filter((g) => (!type || g.t === type) && g.n.toLowerCase().includes(q.trim().toLowerCase()));
  const show = (k: string) => { if (!k.startsWith('support:')) setBench(k); setPick(k); };
  const choose = (k: string) => { if (k === pick) reveal(); show(k); setTrail([]); };
  const go = (k: string) => { focus.current = true; setTrail([...trail, shown]); show(k); };
  const back = () => { focus.current = true; show(trail[trail.length - 1]); setTrail(trail.slice(0, -1)); };
  const skills = gem && support ? usedBy.get(gem.n) ?? [] : [];
  const ranks = gem && support && rankOf(gem.n).rank ? data.filter((g) => g.t === 'support' && rankOf(g.n).rank && rankOf(g.n).family === rankOf(gem.n).family).sort((a, b) => rankOf(a.n).rank - rankOf(b.n).rank) : [];
  // The skill as Path of Building reads it from the code, which also knows the gem's level; otherwise as the planner has it.
  const group = skill && engine.state?.groups.find((g) => g.gems.some((x) => !x.s && x.n === skill.n)), planned = skill && mine.skills.find((s) => s.n === skill.n);
  const inBuild = group ? { s: group.gems.filter((x) => x.s).map((x) => x.n), l: group.gems.find((x) => x.n === skill!.n)?.l } : planned ? { s: planned.s, l: planned.l } : undefined;
  const sockets = skill ? socketed[benchKey] ?? (inBuild?.s ?? []).filter((n) => byKey.has(`support:${n}`)).slice(0, SOCKETS) : [];
  const setSockets = (s: string[]) => setSocketed({ ...socketed, [benchKey]: s.slice(0, SOCKETS) });
  const inside = sockets.flatMap((n) => byKey.get(`support:${n}`) ?? []);
  const blocked = gem && support && skill && file ? (sockets.includes(gem.n) ? '' : inside.length >= SOCKETS ? 'All five sockets are full' : (() => { const no = refusal(gem, file.parts, inside); return file.parts[0].types.includes('Meta') && no === 'Does not support this skill' ? '' : no; })()) : '';
  const lines = gem && support ? mend(gem.s ?? []).filter(Boolean) : [];
  return (
    <div class="gm-page">
      <section class="gm-find" aria-label="Find a gem">
        <label class="field">Gem name<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <div class="group gm-types" role="group" aria-label="Type of gem">{FILTER.map(([k, v]) => <button key={k} aria-pressed={type === k} onClick={() => setType(k)}>{v}</button>)}</div>
        <p class="small muted" role="status">{rows.length.toLocaleString('en')} {rows.length === 1 ? 'gem' : 'gems'}</p>
        {rows.length ? <ul class="bare gm-list">{rows.map((g) => <li key={key(g)}><button aria-pressed={shown === key(g)} onClick={() => choose(key(g))}><GemIcon g={g} /><span>{g.n}</span><span class="small muted">{TYPE[g.t]}</span></button></li>)}</ul> : <p>No gems match. Try a shorter name or another type.</p>}
      </section>
      <div class="stack" style="gap:1.5rem">
        {own.length > 0 && <div class="stack" style="gap:.4rem"><span class="small muted" id="gm-mine">Skills in your build</span><div class="chips gm-own" role="group" aria-labelledby="gm-mine">{own.map((g) => <button key={key(g)} aria-pressed={shown === key(g)} onClick={() => choose(key(g))}><GemIcon g={g} />{g.n}</button>)}</div></div>}
        {pob.state === 'failed' ? <p class="error" role="alert">{pob.text}</p> : pob.state === 'starting' ? <p class="small muted gm-engine" role="status">{pob.text} The numbers appear when it is ready.</p>
          : engine.error ? <p class="error" role="alert">Path of Building could not read your character's code ({engine.error.split('\n')[0]}), so numbers are for an empty character. Connect your character again.</p>
          : me && code === null && <p class="small muted">Your character was connected before this page kept its Path of Building code. <a href={url('/character')}>Connect it again</a> to see your own numbers.</p>}
        {gem && <section class="panel gm-gem" ref={card} aria-labelledby="gm-name">
          {trail.length > 0 && <div><button onClick={back}>Back to {byKey.get(trail[trail.length - 1])?.n}</button></div>}
          {support ? <>
            <div class="gm-head">
              <span class="gm-art"><GemIcon g={gem} /></span>
              <div class="stack" style="gap:.35rem;justify-items:start">
                <h2 id="gm-name" ref={title} tabIndex={-1}>{gem.n}</h2>
                <p class="muted">Support gem{(gem.cm ?? 100) !== 100 && `, cost ×${gem.cm}%`}</p>
                {ranks.length > 1 && <div class="group" role="group" aria-label="Rank">{ranks.map((g) => <button key={g.n} aria-pressed={g.n === gem.n} aria-label={g.n} onClick={() => setPick(key(g))}>{g.n.slice(rankOf(g.n).family.length + 1)}</button>)}</div>}
              </div>
            </div>
            {gem.d && <p>{gem.d}</p>}
            {lines.length > 0 && <ul class="gm-lines">{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
            {skill && <div class="row" style="align-items:center">
              {sockets.includes(gem.n) ? <button type="button" onClick={() => setSockets(sockets.filter((n) => n !== gem.n))}>Take out of {skill.n}</button> : <button type="button" class="main" disabled={!!blocked || !file} onClick={() => { setSockets([...sockets, gem.n]); go(benchKey); }}>Put in {skill.n}</button>}
              <button type="button" onClick={() => go(benchKey)}>See {skill.n}</button>
              {blocked && <span class="small muted">{blocked === 'Does not support this skill' ? `Does not support ${skill.n}` : blocked}.</span>}</div>}
            <div class="stack"><h3>{skills.length ? `Recommended for ${skills.length} ${skills.length === 1 ? 'skill' : 'skills'}` : 'Recommended for no skills'}</h3>
              {skills.length ? <ul class="bare gm-links">{skills.map((k) => <li key={k}><button onClick={() => go(k)}><GemIcon g={byKey.get(k)} />{byKey.get(k)!.n}</button>{byKey.get(k)!.t === 'spirit' && <span class="small muted">Spirit</span>}</li>)}</ul> : <p class="muted">The game data lists no skills for this support{ranks.length > 1 && '. Try another rank'}.</p>}
              <p class="small muted">These are the game's own recommendations. Other skills can use it too.</p></div>
          </> : file && skill && skill === gem ? <Bench key={benchKey} gem={gem} file={file} byKey={byKey} supports={supportList} sockets={sockets} setSockets={setSockets} inBuild={inBuild} ready={engine.n} connected={!!code && !engine.error} changed={changed} configure={configure} resetConfig={resetConfig} open={go} title={title} />
            : <><div class="gm-head"><span class="gm-art"><GemIcon g={gem} /></span><div class="stack" style="gap:.35rem"><h2 id="gm-name" ref={title} tabIndex={-1}>{gem.n}</h2><p class="muted">{TYPE[gem.t]} gem{!pick && !own.length && ', shown as an example'}</p></div></div>
              {loaded.error ? <p class="error" role="alert">{loaded.error}</p> : gem.f ? <p class="muted">Loading {gem.n}…</p> : <RecommendedOnly gem={gem} byKey={byKey} go={go} />}</>}
        </section>}
      </div>
      <p class="sr" role="status">{pick && gem ? `Showing ${gem.n}` : ''}</p>
    </div>
  );
}

/** For the few skills without numbers in the data: the game's recommended supports, as before. */
function RecommendedOnly({ gem, byKey, go }: { gem: Gem; byKey: Map<string, Gem>; go: (k: string) => void }) {
  const supports = [...new Set(gem.r)].filter((n) => byKey.has(`support:${n}`));
  return <div class="stack"><h3>Recommended supports</h3>
    {supports.length ? <ul class="bare gm-links">{families(supports).map(({ family, list }) => <li key={family}>{list.length === 1 ? <button onClick={() => go(`support:${list[0]}`)}>{list[0]}</button>
      : <><span class="gm-family">{family}</span>{list.map((n) => <button key={n} class="gm-rank" aria-label={n} onClick={() => go(`support:${n}`)}>{n.slice(family.length + 1) || 'Base'}</button>)}</>}</li>)}</ul> : <p class="muted">The game data lists none for this gem.</p>}
    <p class="small muted">This skill has no numbers in the game data, so its sockets cannot be worked out here.</p></div>;
}
