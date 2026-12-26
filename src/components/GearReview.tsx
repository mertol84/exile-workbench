import '../styles/items.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { url } from '../lib/url';
import type { ItemClass } from '../lib/mods';
import type { Gear } from '../lib/pob';
import type { SavedCharacter } from '../lib/character';
import type { Known } from '../lib/check';
import { groupFor } from '../lib/item';
import { estimate, places, strength, type Estimate } from '../lib/review';
import { rate, verdict, type Rating } from '../lib/verdict';
import { NeedCharacter } from './Shared';

const res = { fire: 0, cold: 0, lightning: 0, chaos: 0 };
/** Shown to visitors without a character, so the page explains itself. */
const EXAMPLE: Gear[] = [
  { slot: 'Helmet', name: 'Oblivion Crown', base: 'Soldier Greathelm', rarity: 'rare', level: 79, kinds: ['', '', ''], lines: ['+165 to maximum Life', '+42% to Fire Resistance', '+31% to Lightning Resistance'], res },
  { slot: 'Boots', name: 'Doom Trail', base: 'Rough Greaves', rarity: 'rare', level: 81, kinds: ['', '', ''], lines: ['30% increased Movement Speed', '+64 to maximum Life', '+24% to Cold Resistance'], res },
  { slot: 'Ring 1', name: 'Rune Loop', base: 'Ruby Ring', rarity: 'rare', level: 80, kinds: ['', '', ''], lines: ['+14 to maximum Life', '+9% to Cold Resistance', '+33% to Lightning Resistance'], res },
];
const LOCKED = /^(corrupted|mirrored)$/i;
const slotOf = (g: Gear) => g.slot.replace('Weapon 1', 'Main hand').replace('Weapon 2', 'Off hand');
/** The slot as it reads in a sentence: "ring", "main hand item". */
const spoken = (g: Gear) => slotOf(g).toLowerCase().replace(/ \d+$/, '').replace(/hand$/, 'hand item');

export default function GearReview() {
  const me = useSaved<SavedCharacter>('character');
  if (me === undefined) return <p class="muted">Loading your gear…</p>;
  if (me) return <Review gear={me.gear} jewels={me.jewels} />;
  return <div class="stack items-tool" style="gap:2.5rem">
    <NeedCharacter>Connect your character to see which of your equipped pieces to replace first.</NeedCharacter>
    <section class="stack example" aria-label="Example review"><p class="muted">An example with three made-up items:</p><Review gear={EXAMPLE} jewels={[]} example /></section>
  </div>;
}

function Review({ gear, jewels, example = false }: { gear: Gear[]; jewels: Gear[]; example?: boolean }) {
  const bases = useJson<Record<string, string>>('/data/bases.json');
  const [files, setFiles] = useState<Record<string, ItemClass> | null>(null), [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<Gear | null>(null), list = useRef<HTMLOListElement>(null), moved = useRef(false);
  const all = [...gear, ...jewels], items = all.filter((g) => g.rarity === 'rare' || g.rarity === 'magic');
  // Magic items have the base inside their name, so look for the longest base that fits.
  const baseOf = (g: Gear) => { const name = ` ${g.base || g.name} `; return Object.keys(bases.data ?? {}).filter((b) => name.includes(` ${b} `)).sort((a, b) => b.length - a.length)[0]; };
  const fileOf = (g: Gear) => bases.data?.[baseOf(g) ?? ''];
  useEffect(() => {
    if (!bases.data) return;
    let live = true;
    const need = [...new Set(items.map(fileOf).filter((f): f is string => !!f))];
    Promise.all(need.map(async (f) => { const r = await fetch(url(`/data/mods/${f}`)); if (!r.ok) throw new Error(); return [f, await r.json()] as const; }))
      .then((got) => live && setFiles(Object.fromEntries(got)), () => live && setFailed(true));
    return () => { live = false; };
  }, [gear, jewels, bases.data]);
  // On a phone, closing a long piece above can push the one just opened off the screen.
  useEffect(() => {
    const button = moved.current && list.current?.querySelector('[aria-expanded=true]');
    if (button && button.getBoundingClientRect().top < 0) button.scrollIntoView({ block: 'start' });
    moved.current = false;
  }, [picked]);
  if (bases.error || failed) return <p class="error" role="alert">The modifier data did not load. Check your connection and reload the page.</p>;
  if (!files) return <p class="muted">Reviewing the gear…</p>;

  const reviewed = items.map((g) => {
    const file = fileOf(g) ?? '', data = files[file], found = data && groupFor({ base: ` ${g.base || g.name} `.trim() }, data);
    const known: Known | null = found ? { file, data, ...found } : null;
    const lines = g.lines.flatMap((l, i) => {
      if (g.kinds?.[i] || LOCKED.test(l)) return [];
      const e = known && estimate(l, known.group, data, g.level), p = e && places(l, known!.group, data, g.level)[0];
      const tiers = p ? p.family.tiers : [];
      const hit = p && e ? { id: tiers[p.at], tier: e.tier, of: e.of, best: tiers[p.top] ?? tiers[p.at] } : null;
      return [{ l, e, r: rate({ m: { affix: 'other', label: '', name: '', lines: [l], roll: null }, hit, estimated: true }, known) }];
    });
    const rated = lines.filter((x): x is { l: string; e: Estimate; r: Rating | null } => !!x.e);
    return { g, lines, sum: verdict(lines.map((x) => x.r)), score: rated.length ? Math.round(rated.reduce((n, x) => n + strength(x.e), 0) / rated.length) : null };
  }).sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
  const others = all.filter((g) => !items.includes(g)), scored = reviewed.filter((x) => x.score !== null);
  const worst = scored[0], open = reviewed.find((x) => x.g === picked) ?? reviewed[0], level = (g: Gear) => (g.level ? `item level ${g.level} allows` : 'in the game');

  const headline = () => {
    if (!worst) return reviewed.length ? <><h2 class="big">No piece could be scored</h2><p>None of these modifiers match a tier in the data.</p></> : <p>You have no magic or rare gear to review.</p>;
    const at = slotOf(worst.g).toLowerCase(), name = at === spoken(worst.g) ? worst.g.name : `${worst.g.name} (${at})`, shared = scored.filter((x) => x.score === worst.score).length > 1;
    if (scored.length === 1) return <><h2 class="big">Your {spoken(worst.g)} scores {worst.score} of 100</h2><p>It is the only piece with tiers to compare.</p></>;
    return <><h2 class="big">{worst.sum?.level === 'strong' ? `Your weakest piece is your ${spoken(worst.g)}` : `Replace your ${spoken(worst.g)} first`}</h2>
      <p>{name} scores {worst.score} of 100, {shared ? 'the joint lowest' : 'the lowest'} of {scored.length} pieces.</p></>;
  };
  return (
    <div class="stack items-tool" style="gap:1.75rem">
      <div class="stack" style="gap:.4rem" role={example ? undefined : 'status'}>{headline()}</div>
      {gear.some((g) => !g.kinds) && <p class="notice">This character was connected before rune and implicit lines were told apart. <a href={url('/character')}>Update your character</a> for a more accurate review.</p>}
      {open && <ol class="pieces" ref={list} style={{ '--pieces': reviewed.length }} aria-label="Pieces, lowest score first">{reviewed.map((x, i) => {
        const { g, lines, score, sum } = x, on = x === open, id = `${example ? 'example' : 'piece'}-${i}`;
        return <li key={i} class={`rarity-${g.rarity}`}>
          <button class="piece" id={id} aria-expanded={on} aria-disabled={on} aria-controls={on ? `${id}-mods` : undefined} onClick={() => { moved.current = true; setPicked(g); }}>
            <span class="piece-name"><strong>{g.name}</strong><span class="small muted">{slotOf(g)}</span></span>
            {score === null ? <span class="small muted">No score</span> : <span class="piece-score"><span class="sr">, score </span>{score}</span>}
            {score !== null && <span class="bar" aria-hidden="true"><span style={{ width: `${Math.max(3, score)}%` }} /></span>}
          </button>
          {on && <section class="panel stack checked piece-mods" id={`${id}-mods`} aria-labelledby={id}>
            <div class="stack" style="gap:.3rem"><h3 class="name">{g.name}</h3><p class="muted">{[slotOf(g), g.base, g.level && `item level ${g.level}`, g.lines.find((l) => LOCKED.test(l))?.toLowerCase()].filter(Boolean).join(', ')}</p></div>
            <div class="stack" style="gap:.3rem"><p class={`judged ${sum?.level ?? ''}`}>{sum?.title ?? 'No verdict'}</p>
              <p>{sum ? `${sum.counts}, compared with the best tiers ${level(g)}.` : lines.length ? 'None of these modifiers has tiers to compare.' : 'This piece has no modifiers to compare.'}</p></div>
            {lines.length > 0 && <ul class="bare">{lines.map(({ l, e, r }, n) => <li key={n} class="modline">
              <div class="graded"><span>{l}</span>{r?.level && <strong class={`grade ${r.level}`}>{r.level}</strong>}</div>
              {r?.level && <div class={`tiers ${r.level}`} aria-hidden="true">{Array.from({ length: r.of }, (_, t) => <span key={t} class={t < r.at ? 'on' : t < r.reach ? undefined : 'shut'} />)}</div>}
              <div class="small muted">{e ? `About tier ${e.tier} of ${e.of}` : 'Tier unknown'}</div>
              {e?.best && <div class="small">Best{g.level ? ` at item level ${g.level}` : ''}: {e.best}</div>}
              {r?.needs && <div class="small">Already the best tier{g.level ? ` at item level ${g.level}` : ''}. The next needs item level {r.needs}.</div>}</li>)}</ul>}
            {!example && <div class="row"><a class="button" href={url('/upgrade')}>Compare a new item</a></div>}
          </section>}
        </li>; })}</ol>}
      {open && <div class="stack small muted" style="gap:.5rem">
        <p>The score is the average tier of a piece: 100 means every modifier is at its best tier in the game, 0 that all are at the lowest. Strong, middling and weak only count the tiers the item level allows. Dashed blocks need a higher item level.</p>
        <p>Tiers are estimated from the numbers, so modifiers that share a line can be off. Runes and implicits are left out.</p></div>}
      {others.length > 0 && <section class="stack" style="gap:.5rem"><h2 class="unscored">Not scored</h2><ul class="bare unscored-list">{others.map((g, i) => <li key={i} class={`rarity-${g.rarity}`}><strong>{g.name}</strong><span class="small muted">{slotOf(g)}, {g.rarity === 'normal' ? 'a normal item without modifiers' : 'no tiers on unique items'}</span></li>)}</ul></section>}
      {!example && <p>To check open slots and exact tiers, copy an item with Ctrl+Alt+C into <a href={url('/item')}>Item check</a>.</p>}
    </div>
  );
}
