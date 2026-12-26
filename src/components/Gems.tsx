import type { Ref } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import '../styles/character.css';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { url } from '../lib/url';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { rankOf, type Gem } from '../lib/supports';
import { levelsOf, mend, nearest, tidy, type SkillFile } from '../lib/skillInfo';
import { change, choices, effectsOf, gemArt, readLine, refusal, sheet, SOCKETS, weaponOf, type Row } from '../lib/socket';
import { baseFinder, cardOf, type BaseStats } from '../lib/card';
import { ownLine, wornAs } from '../lib/totals';
import { Tree, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';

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

/** What the connected character brings: the main hand weapon, and every line on gear, jewels and passives that the numbers can use. */
function useMine() {
  const me = useSaved<SavedCharacter>('character'), saved = useSaved<SavedBuild>('build');
  const { data: treeData } = useJson<TreeData>(saved?.b ? '/data/tree.json' : null), { data: bases } = useJson<BaseStats>(me?.gear.length ? '/data/base-stats.json' : null);
  return useMemo(() => {
    const hand = me?.gear.find((g) => g.slot === 'Weapon 1'), weapon = hand && bases ? weaponOf(cardOf(hand, baseFinder(bases)), hand.lines) : undefined;
    const sources: { from: string; lines: string[] }[] = (me?.gear ?? []).filter((g) => !/flask|charm/i.test(g.slot)).map((g) => { const worn = wornAs(g.slot, `${g.name} ${g.base}`); return { from: g.name, lines: g.lines.filter((l) => !ownLine(worn, l)) }; });
    if (me?.jewels.length) sources.push({ from: 'Jewels', lines: me.jewels.flatMap((j) => j.lines) });
    const tree = treeData && new Tree(treeData), b = tree && saved?.b ? decodeBuild(saved.b, treeData!) : null, build = b && tree!.prune(b);
    if (build?.nodes.size) sources.push({ from: 'Passives', lines: [...build.nodes].flatMap((id) => tree!.info(id, build).s) });
    const counted = sources.flatMap((s) => s.lines.flatMap((l) => { const e = readLine(l, true); return e ? [{ ...e, where: s.from }] : []; }));
    return { weapon, hand, counted, skills: saved?.skills ?? [], connected: sources.length > 0, loading: me === undefined || saved === undefined || (!!saved?.b && !treeData) || (!!me?.gear.length && !bases) };
  }, [me, saved, treeData, bases]);
}
type Mine = ReturnType<typeof useMine>;
const HEADLINE = ['dps', 'average', 'hit'];
const headline = (rows: Row[]) => HEADLINE.map((k) => rows.find((r) => r.key === k)).find(Boolean) ?? rows.find((r) => r.key.startsWith('hit-'));
const parsed = new Map<string, ReturnType<typeof effectsOf>>();
const read = (g: Gem) => parsed.get(g.n) ?? parsed.set(g.n, effectsOf(g.s ?? [])).get(g.n)!;

/** One skill with its five support sockets, the supports that fit, and its numbers before and after. */
function Bench({ gem, file, byKey, supports, sockets, setSockets, mine, open, title }: { gem: Gem; file: SkillFile; byKey: Map<string, Gem>; supports: Gem[]; sockets: string[]; setSockets: (s: string[]) => void; mine: Mine;
  open: (k: string) => void; title: Ref<HTMLHeadingElement> }) {
  const opts = useMemo(() => choices(file.parts), [file]), own = mine.skills.find((s) => s.n === gem.n);
  const [which, setWhich] = useState(0), [want, setWant] = useState<number | null>(null), [on, setOn] = useState<string[]>([]), [q, setQ] = useState(''), [said, setSaid] = useState('');
  const { p, set } = opts[which] ?? opts[0], part = file.parts[p], levels = levelsOf(part), level = nearest(levels, want ?? own?.l ?? 20);
  const inside = sockets.flatMap((n) => byKey.get(`support:${n}`) ?? []);
  const numbers = (list: Gem[]) => sheet({ part, set, level, weapon: mine.weapon, costs: list.map((g) => g.cm ?? 100), added: list.flatMap((g) => g.ad ?? []),
    effects: [...mine.counted, ...list.flatMap((g) => read(g).effects.filter((e) => !e.when || on.includes(`${g.n}|${e.line}`)))] });
  const before = numbers([]), after = numbers(inside), rows = [...after, ...before.filter((b) => !after.some((a) => a.key === b.key)).map((b) => ({ ...b, gone: true }))];
  const switches = inside.flatMap((g) => read(g).effects.filter((e) => e.when).map((e) => ({ id: `${g.n}|${e.line}`, g, e })));
  // Every support that can still go in, with what it would do to the main number and to the cost.
  const fitting = useMemo(() => supports.filter((g) => !refusal(g, file.parts, inside)).map((g) => {
    const next = numbers([...inside, g]), main = headline(next), cost = next.find((r) => r.key === 'cost');
    return { g, main: main ? change(after.find((r) => r.key === main.key), main) : { text: '', good: 0 }, pct: main && headline(after)?.v ? main.v / headline(after)!.v : 1, cost: cost ? change(after.find((r) => r.key === 'cost'), cost) : { text: '', good: 0 } };
  }), [file, supports, sockets.join('|'), level, which, on.join('|'), mine]);
  const words = q.trim().toLowerCase(), shown = fitting.filter((f) => f.g.n.toLowerCase().includes(words)).sort((a, b) => b.pct - a.pct || a.g.n.localeCompare(b.g.n));
  const groups = [['Recommended by the game', shown.filter((f) => gem.r.includes(f.g.n))], ['Other supports that fit', shown.filter((f) => !gem.r.includes(f.g.n))]] as const;
  const full = inside.length >= SOCKETS, mineHere = (own?.s ?? []).filter((n) => byKey.has(`support:${n}`));
  const put = (g: Gem) => { setSockets([...sockets, g.n]); setSaid(`${g.n} put in socket ${sockets.length + 1}`); }, take = (n: string) => { setSockets(sockets.filter((x) => x !== n)); setSaid(`${n} taken out`); };
  const main = headline(after), gain = inside.length && main ? change(before.find((r) => r.key === main.key), main) : null;
  const usable = part.types.filter((t) => ['Attack', 'Spell', 'Projectile', 'Melee', 'Area', 'Minion', 'Fire', 'Cold', 'Lightning', 'Physical', 'Chaos', 'Channel', 'Duration', 'Warcry', 'Totem', 'Persistent'].includes(t));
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
        <div class="row">{mineHere.length > 0 && sockets.join() !== mineHere.join() && <button type="button" onClick={() => setSockets(mineHere)}>Use my build's supports</button>}{inside.length > 0 && <button type="button" onClick={() => { setSockets([]); setSaid('All sockets emptied'); }}>Empty all</button>}</div>
      </div>
    </div>

    <section class="stack" aria-labelledby="gm-numbers">
      <div class="gm-bar">
        <h3 id="gm-numbers">{gain?.text ? <>{main!.label}: <span class={gain.good > 0 ? 'gm-up' : 'gm-down'}>{gain.text}</span></> : 'Numbers'}</h3>
        <div class="row">
          <label class="field">Gem level<select value={level} onChange={(e) => setWant(Number(e.currentTarget.value))}>{levels.map((l) => <option key={l} value={l}>{l}</option>)}</select></label>
          {opts.length > 1 && <label class="field">Numbers for<select value={which} onChange={(e) => setWhich(Number(e.currentTarget.value))}>{opts.map((o, i) => <option key={i} value={i}>{o.label || `Part ${i + 1}`}</option>)}</select></label>}
        </div>
      </div>
      {rows.length ? <div class="scroll"><table class={`gm-stats${inside.length ? ' pair' : ''}`}><thead><tr><th scope="col">Stat</th>{inside.length > 0 && <th scope="col" class="num">No supports</th>}<th scope="col" class="num">{inside.length ? 'With supports' : 'Now'}</th>{inside.length > 0 && <th scope="col" class="num">Change</th>}</tr></thead>
        <tbody>{rows.map((r) => { const was = before.find((b) => b.key === r.key), gone = 'gone' in r, c = gone ? { text: 'gone', good: -r.better } : change(was, r); return <tr key={r.key}>
          <th scope="row" class={r.tint ? `tint-${r.tint}` : undefined}>{r.label}</th>{inside.length > 0 && <td class="num muted">{was?.text ?? 'None'}</td>}<td class="num">{gone ? 'None' : r.text}</td>
          {inside.length > 0 && <td class={`num ${c.good > 0 ? 'gm-up' : c.good < 0 ? 'gm-down' : 'muted'}`}>{c.text || 'Same'}</td>}</tr>; })}</tbody></table></div>
        : <p class="muted">This skill has no damage, speed or cost numbers in the game data to work out.</p>}
      {switches.length > 0 && <fieldset class="gm-when"><legend class="small muted">Count these only when they apply</legend>{switches.map(({ id, g, e }) => <label key={id}><input type="checkbox" checked={on.includes(id)} onChange={() => setOn(on.includes(id) ? on.filter((x) => x !== id) : [...on, id])} /><span>{e.line} <span class="small muted">({g.n})</span></span></label>)}</fieldset>}
      <p class="small muted">Damage is one hit, before enemy resistances and armour. {mine.loading ? 'Loading your character…' : mine.connected ? <>Your character adds {mine.counted.length} {mine.counted.length === 1 ? 'line' : 'lines'} from gear, jewels and passives{part.types.includes('Attack') && (mine.weapon ? `, and attacks use ${mine.hand!.name}` : ', but has no main hand weapon to attack with')}.</>
        : <><a href={url('/character')}>Connect your character</a> to count your weapon, gear and passives. Until then these are the gem's own numbers.</>}</p>
      {mine.counted.length > 0 && <details><summary class="small" style="font-family:inherit">Lines counted from your character</summary><ul class="bare gm-counted small">{mine.counted.map((e, i) => <li key={i}><span>{e.line}</span><span class="muted">{e.where}</span></li>)}</ul>
        <p class="small muted">Only plain lines are counted. Lines with a condition, and anything about ailments, minions or enemies, are left out.</p></details>}
    </section>

    {inside.length > 0 && <section class="stack" aria-labelledby="gm-inside"><h3 id="gm-inside">What the socketed supports do</h3>
      <ul class="bare gm-inside">{inside.map((g) => { const { effects, unread } = read(g); return <li key={g.n}><GemIcon g={g} /><div><strong>{g.n}</strong>{(g.cm ?? 100) !== 100 && <span class="small muted"> Cost ×{g.cm}%</span>}
        <ul class="bare small">{effects.map((e) => <li key={e.line}>{e.line}</li>)}{unread.map((l) => <li key={l} class="muted">{l} <span class="gm-out">not in the numbers</span></li>)}</ul></div></li>; })}</ul></section>}

    <section class="stack" aria-labelledby="gm-pick">
      <div class="gm-bar"><h3 id="gm-pick">{full ? 'All five sockets are full' : 'Put a support in a socket'}</h3>
        {!full && <label class="field">Support name<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>}</div>
      {full ? <p class="muted">Take a support out to try another.</p> : shown.length === 0 ? <p class="muted">{fitting.length ? 'No supports match. Try a shorter name.' : 'No more supports fit this skill.'}</p>
        : groups.map(([head, list]) => list.length > 0 && <div key={head} class="stack" style="gap:.4rem"><h4 class="small muted">{head} ({list.length})</h4>
          <ul class="bare gm-picks">{list.map(({ g, main, cost }) => <li key={g.n}><button type="button" onClick={() => put(g)} title={g.d}><GemIcon g={g} /><span>{g.n}</span>
            <span class="gm-deltas small">{main.text && <span class={main.good > 0 ? 'gm-up' : 'gm-down'}>{main.text} damage</span>}{cost.text && <span class={cost.good > 0 ? 'gm-up' : 'gm-down'}>{cost.text} cost</span>}</span></button></li>)}</ul></div>)}
      {!full && <p class="small muted">The change shown is for {(headline(after)?.label ?? 'damage').toLowerCase()} on top of what is socketed now. Supports without a number change something else, such as ailments or how the skill behaves.</p>}
    </section>
    <p class="sr" role="status">{said}</p>
  </>;
}

export default function Gems() {
  const { data, error } = useJson<Gem[]>('/data/gems.json'), mine = useMine();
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
  const sockets = skill ? socketed[benchKey] ?? (mine.skills.find((s) => s.n === skill.n)?.s ?? []).filter((n) => byKey.has(`support:${n}`)).slice(0, SOCKETS) : [];
  const setSockets = (s: string[]) => setSocketed({ ...socketed, [benchKey]: s.slice(0, SOCKETS) });
  const inside = sockets.flatMap((n) => byKey.get(`support:${n}`) ?? []);
  const blocked = gem && support && skill && file ? (sockets.includes(gem.n) ? '' : inside.length >= SOCKETS ? 'All five sockets are full' : refusal(gem, file.parts, inside)) : '';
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
          </> : file && skill && skill === gem ? <Bench key={benchKey} gem={gem} file={file} byKey={byKey} supports={supportList} sockets={sockets} setSockets={setSockets} mine={mine} open={go} title={title} />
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
