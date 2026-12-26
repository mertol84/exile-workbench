import '../styles/character.css';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { url } from '../lib/url';
import { usePrices } from '../lib/prices';
import type { SavedBuild } from '../lib/character';
import { suggest, type Gem } from '../lib/supports';
import { NeedCharacter } from './Shared';

const SOCKETS = 5;

export default function Supports() {
  const { data, error } = useJson<Gem[]>('/data/gems.json'), build = useSaved<SavedBuild>('build'), p = usePrices();
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data || build === undefined) return <p class="muted">Loading gems…</p>;
  const skills = build?.skills.filter((s) => s.n) ?? [];
  if (!skills.length) return <div class="sp-page"><NeedCharacter>Connect your character, or add skills in the <a href={url('/planner')}>planner</a>, to see which of your supports have a higher rank and which others the game recommends.</NeedCharacter></div>;
  const list = skills.map((s) => ({ s, ...suggest(s, data) })), swaps = list.flatMap(({ s, upgrades }) => upgrades.map((u) => ({ ...u, skill: s.n })));
  const price = (n: string) => p.prices.has(n) && <span class="small muted"> {p.money(p.prices.get(n)!)}</span>;
  return (
    <div class="sp-page">
      <section class="panel sp-first" aria-labelledby="sp-answer">
        <div class="stack" style="gap:.6rem">
          <h2 id="sp-answer">{!skills.some((s) => s.s.length) ? 'No supports to upgrade yet' : swaps.length ? `${swaps.length} ${swaps.length === 1 ? 'support has' : 'supports have'} a higher rank` : 'Every support is at its highest rank'}</h2>
          <p class="muted">Skills come from the build in your <a href={url('/planner')}>planner</a>.</p>
          {swaps.length > 0 && <p class="small muted">Higher ranks can cost more mana or need a higher level and attributes.</p>}
        </div>
        {swaps.length > 0 && <ul class="sp-swaps">{swaps.map((u, i) => <li key={i}><span>{u.from} to <strong>{u.to}</strong>{price(u.to)}</span><span class="muted">{u.skill}</span></li>)}</ul>}
      </section>
      <section aria-labelledby="sp-skills">
        <h2 id="sp-skills" style="margin-bottom:1.25rem">Your skills</h2>
        {list.map(({ s, known, upgrades, others }, i) => { const open = Math.max(0, SOCKETS - s.s.length); return <article key={i} class="sp-skill">
          <div><h3>{s.n}</h3><div class="sp-sockets" aria-hidden="true">{Array.from({ length: SOCKETS }, (_, n) => <span key={n} class={n < s.s.length ? 'on' : undefined} />)}</div>
            <p class="small muted">{s.s.length} of {SOCKETS} supports used</p></div>
          <div><h4>In use</h4>{s.s.length ? <ul class="bare">{s.s.map((x) => { const up = upgrades.find((u) => u.from === x); return <li key={x}>{x}{up && <span class="differs">, upgrade to {up.to}</span>}</li>; })}</ul> : <p class="muted">No supports yet</p>}</div>
          <div><h4>{open ? `Recommended, with room for ${open} more` : 'Recommended, if you replace one'}</h4>{others.length ? <ul class="bare sp-more">{others.map((x) => <li key={x}>{x}{price(x)}</li>)}</ul> : <p class="muted">{known ? 'The game lists no others for this skill.' : 'This name is not in the gem data.'}</p>}</div>
        </article>; })}
        <p class="small muted">Suggestions are the game's own recommendations, not a damage calculation. Prices appear for supports sold on the currency exchange.</p>
      </section>
    </div>
  );
}
