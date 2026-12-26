import { useEffect, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { url } from '../lib/url';
import type { ItemClass } from '../lib/mods';
import type { Gear } from '../lib/pob';
import type { SavedCharacter } from '../lib/character';
import { groupFor } from '../lib/item';
import { estimate, strength, type Estimate } from '../lib/review';
import { NeedCharacter } from './Shared';

export default function GearReview() {
  const me = useSaved<SavedCharacter>('character'), bases = useJson<Record<string, string>>('/data/bases.json');
  const [files, setFiles] = useState<Record<string, ItemClass>>({}), [failed, setFailed] = useState(false);
  const items = me ? [...me.gear, ...me.jewels].filter((g) => g.rarity === 'rare' || g.rarity === 'magic') : [];
  // Magic items have the base inside their name, so look for the longest base that fits.
  const baseOf = (g: Gear) => { const name = ` ${g.base || g.name} `; return Object.keys(bases.data ?? {}).filter((b) => name.includes(` ${b} `)).sort((a, b) => b.length - a.length)[0]; };
  const fileOf = (g: Gear) => bases.data?.[baseOf(g) ?? ''];
  useEffect(() => {
    if (!me || !bases.data) return;
    let live = true;
    const need = [...new Set(items.map(fileOf).filter((f): f is string => !!f))];
    Promise.all(need.map(async (f) => { const r = await fetch(url(`/data/mods/${f}`)); if (!r.ok) throw new Error(); return [f, await r.json()] as const; }))
      .then((got) => live && setFiles(Object.fromEntries(got)), () => live && setFailed(true));
    return () => { live = false; };
  }, [me, bases.data]);
  if (me === undefined) return <p class="muted">Loading your gear…</p>;
  if (!me) return <NeedCharacter>Connect your character to rank the modifiers on everything you have equipped.</NeedCharacter>;
  if (bases.error || failed) return <p class="error">The modifier data did not load. Check your connection and reload the page.</p>;
  const reviewed = items.map((g) => {
    const data = files[fileOf(g) ?? ''], found = data && groupFor({ base: ` ${g.base || g.name} `.trim() }, data);
    const lines = g.lines.flatMap((l, i) => (g.kinds?.[i] || /^(corrupted|mirrored)$/i.test(l) ? [] : [{ l, e: found ? estimate(l, found.group, data, g.level) : null }]));
    const known = lines.filter((x): x is { l: string; e: Estimate } => !!x.e);
    return { g, lines, score: known.length ? Math.round(known.reduce((n, x) => n + strength(x.e), 0) / known.length) : null };
  }).sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
  const others = [...me.gear, ...me.jewels].filter((g) => !items.includes(g)), waiting = items.length > 0 && !Object.keys(files).length;
  if (waiting) return <p class="muted">Reviewing your gear…</p>;
  return (
    <div class="stack" style="gap:2rem">
      <p class="muted">Weakest pieces come first. Longer bars mean higher tiers. Tiers are estimated from the numbers, so modifiers that share a line can be off.</p>
      {me.gear.some((g) => !g.kinds) && <p class="notice">This character was connected before rune and implicit lines were told apart. <a href={url('/character')}>Update your character</a> for a more accurate review.</p>}
      {reviewed.length === 0 && <p>You have no magic or rare gear to review.</p>}
      <div class="reviews">{reviewed.map(({ g, lines, score }, i) => <section key={i} class={`panel stack rarity-${g.rarity}`}>
        <div class="row" style="justify-content:space-between;align-items:start;flex-wrap:nowrap"><div><h2 class="name">{g.name}</h2><p class="small muted">{[g.slot.replace('Weapon 1', 'Main hand').replace('Weapon 2', 'Off hand'), g.base, g.level && `item level ${g.level}`].filter(Boolean).join(', ')}</p></div>{score !== null && <strong class="score" title="Average tier strength, out of 100">{score}</strong>}</div>
        <ul class="bare stack" style="gap:.7rem">{lines.map(({ l, e }, n) => <li key={n}>{l}{e ? <>
          <span class="bar"><span style={{ width: `${Math.max(3, strength(e))}%` }} /></span>
          <span class="small muted">About tier {e.tier} of {e.of}{e.best ? `. Best${g.level ? ` at item level ${g.level}` : ''}: ${e.best}` : e.tier > 1 ? `, the best at item level ${g.level}` : ''}</span></> : <span class="small muted" style="display:block">Tier unknown</span>}</li>)}</ul></section>)}</div>
      {others.length > 0 && <p class="small muted">Not reviewed because uniques and normal items have no tiers: {others.map((g) => g.name).join(', ')}.</p>}
      <p>To check open slots and exact tiers, copy an item with Ctrl+Alt+C into <a href={url('/item')}>Item check</a>.</p>
    </div>
  );
}
