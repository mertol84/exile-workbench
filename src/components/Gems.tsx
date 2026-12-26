import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import '../styles/character.css';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import type { SavedBuild } from '../lib/character';
import { rankOf, type Gem } from '../lib/supports';

const TYPE = { active: 'Skill', support: 'Support', spirit: 'Spirit' }, FILTER = [['', 'All'], ['active', 'Skills'], ['support', 'Supports'], ['spirit', 'Spirit']];
const EXAMPLE = 'active:Spark'; // shown until a gem is chosen
const key = (g: Gem) => `${g.t}:${g.n}`;
/** "Pierce II" and "Pierce III" become one line with two ranks. */
const families = (names: string[]) => {
  const out = new Map<string, string[]>();
  for (const n of names) { const { family } = rankOf(n); out.set(family, [...(out.get(family) ?? []), n]); }
  return [...out].map(([family, list]) => ({ family, list: list.sort((a, b) => rankOf(a).rank - rankOf(b).rank) }));
};

export default function Gems() {
  const { data, error } = useJson<Gem[]>('/data/gems.json'), build = useSaved<SavedBuild>('build');
  const [q, setQ] = useState(''), [type, setType] = useState(''), [pick, setPick] = useState(''), [trail, setTrail] = useState<string[]>([]);
  const card = useRef<HTMLElement>(null), title = useRef<HTMLHeadingElement>(null), focus = useRef(false);
  const usedBy = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const g of data ?? []) for (const s of new Set(g.r)) out.set(s, [...(out.get(s) ?? []), key(g)]);
    return out;
  }, [data]);
  const byKey = useMemo(() => new Map(data?.map((g) => [key(g), g])), [data]);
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
  }, [pick]);
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data) return <p class="muted">Loading gems…</p>;
  const rows = data.filter((g) => (!type || g.t === type) && g.n.toLowerCase().includes(q.trim().toLowerCase()));
  const mine = [...new Set(build?.skills.map((s) => s.n) ?? [])].flatMap((n) => data.find((g) => g.t !== 'support' && g.n === n) ?? []);
  const shown = pick || (mine[0] ? key(mine[0]) : EXAMPLE), gem = byKey.get(shown), support = gem?.t === 'support';
  const choose = (k: string) => { if (k === pick) reveal(); setPick(k); setTrail([]); };
  const go = (k: string) => { focus.current = true; setTrail([...trail, shown]); setPick(k); };
  const back = () => { focus.current = true; setPick(trail[trail.length - 1]); setTrail(trail.slice(0, -1)); };
  const skills = gem && support ? usedBy.get(gem.n) ?? [] : [], supports = gem && !support ? [...new Set(gem.r)].filter((n) => byKey.has(`support:${n}`)) : [];
  const ranks = gem && support && rankOf(gem.n).rank ? data.filter((g) => g.t === 'support' && rankOf(g.n).rank && rankOf(g.n).family === rankOf(gem.n).family).sort((a, b) => rankOf(a.n).rank - rankOf(b.n).rank) : [];
  return (
    <div class="gm-page">
      <section class="gm-find" aria-label="Find a gem">
        <label class="field">Gem name<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <div class="group gm-types" role="group" aria-label="Type of gem">{FILTER.map(([k, v]) => <button key={k} aria-pressed={type === k} onClick={() => setType(k)}>{v}</button>)}</div>
        <p class="small muted" role="status">{rows.length.toLocaleString('en')} {rows.length === 1 ? 'gem' : 'gems'}</p>
        {rows.length ? <ul class="bare gm-list">{rows.map((g) => <li key={key(g)}><button aria-pressed={shown === key(g)} onClick={() => choose(key(g))}><span>{g.n}</span><span class="small muted">{TYPE[g.t]}</span></button></li>)}</ul> : <p>No gems match. Try a shorter name or another type.</p>}
      </section>
      <div class="stack" style="gap:1.5rem">
        {mine.length > 0 && <div class="stack" style="gap:.4rem"><span class="small muted" id="gm-mine">Skills in your build</span><div class="chips" role="group" aria-labelledby="gm-mine">{mine.map((g) => <button key={key(g)} aria-pressed={shown === key(g)} onClick={() => choose(key(g))}>{g.n}</button>)}</div></div>}
        {gem && <section class="panel gm-gem" ref={card} aria-labelledby="gm-name">
          <div class="stack" style="gap:.5rem;justify-items:start">
            {trail.length > 0 && <button onClick={back}>Back to {byKey.get(trail[trail.length - 1])?.n}</button>}
            <h2 id="gm-name" ref={title} tabIndex={-1}>{gem.n}</h2>
            <p class="muted">{TYPE[gem.t]} gem{!pick && !mine.length && ', shown as an example'}</p>
            {ranks.length > 1 && <div class="group" role="group" aria-label="Rank">{ranks.map((g) => <button key={g.n} aria-pressed={g.n === gem.n} aria-label={g.n} onClick={() => setPick(key(g))}>{g.n.slice(rankOf(g.n).family.length + 1)}</button>)}</div>}
          </div>
          {support ? <div class="stack"><h3>{skills.length ? `Recommended for ${skills.length} ${skills.length === 1 ? 'skill' : 'skills'}` : 'Recommended for no skills'}</h3>
            {skills.length ? <ul class="bare gm-links">{skills.map((k) => <li key={k}><button onClick={() => go(k)}>{byKey.get(k)!.n}</button>{byKey.get(k)!.t === 'spirit' && <span class="small muted">Spirit</span>}</li>)}</ul> : <p class="muted">The game data lists no skills for this support{ranks.length > 1 && '. Try another rank'}.</p>}</div>
            : <div class="stack"><h3>Recommended supports</h3>
              {supports.length ? <ul class="bare gm-links">{families(supports).map(({ family, list }) => <li key={family}>{list.length === 1 ? <button onClick={() => go(`support:${list[0]}`)}>{list[0]}</button>
                : <><span class="gm-family">{family}</span>{list.map((n) => <button key={n} class="gm-rank" aria-label={n} onClick={() => go(`support:${n}`)}>{n.slice(family.length + 1) || 'Base'}</button>)}</>}</li>)}</ul> : <p class="muted">The game data lists none for this gem.</p>}</div>}
          <p class="small muted">These are the game's own recommendations. Other supports can work too.</p>
        </section>}
      </div>
      <p class="sr" role="status">{pick && gem ? `Showing ${gem.n}` : ''}</p>
    </div>
  );
}
