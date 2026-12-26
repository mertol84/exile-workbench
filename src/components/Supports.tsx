import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { url } from '../lib/url';
import { usePrices } from '../lib/prices';
import type { SavedBuild } from '../lib/character';
import { suggest, type Gem } from '../lib/supports';
import { NeedCharacter } from './Shared';

export default function Supports() {
  const { data, error } = useJson<Gem[]>('/data/gems.json'), build = useSaved<SavedBuild>('build'), p = usePrices();
  if (error) return <p class="error">{error}</p>;
  if (!data || build === undefined) return <p class="muted">Loading gems…</p>;
  const skills = build?.skills.filter((s) => s.n) ?? [];
  if (!skills.length) return <NeedCharacter>Connect your character, or add skills in the <a href={url('/planner')}>planner</a>, to get suggestions for them.</NeedCharacter>;
  const list = skills.map((s) => ({ s, ...suggest(s, data) })), better = list.reduce((n, x) => n + x.upgrades.length, 0);
  const price = (n: string) => p.prices.has(n) && <span class="small muted"> {p.money(p.prices.get(n)!)}</span>;
  return (
    <div class="stack" style="gap:2rem">
      <p>{better ? `${better} ${better === 1 ? 'support has' : 'supports have'} a higher rank available.` : 'Every support you use is already at its highest rank.'} <span class="muted">Skills come from the build in your planner.</span></p>
      <div class="reviews">{list.map(({ s, known, upgrades, others }, i) => <section key={i} class="panel stack">
        <div><h2 class="name">{s.n}</h2><p class="small muted">{s.s.length} of 5 supports used</p></div>
        {s.s.length > 0 && <div><h3>In use</h3><ul class="bare">{s.s.map((x) => { const up = upgrades.find((u) => u.from === x); return <li key={x} style="padding:.2rem 0">{x}{up && <span class="differs">, upgrade to {up.to}{price(up.to)}</span>}</li>; })}</ul></div>}
        <div><h3>Also recommended</h3>{others.length ? <ul class="bare">{others.map((x) => <li key={x} style="padding:.2rem 0">{x}{price(x)}</li>)}</ul> : <p class="muted">{known ? 'The game lists no others for this skill.' : 'This name is not in the gem data.'}</p>}</div></section>)}</div>
      <p class="small muted">Suggestions are the game's own recommendations, not a damage calculation. Higher ranks can cost more mana or need a higher level and attributes. Prices appear for supports sold on the currency exchange.</p>
    </div>
  );
}
