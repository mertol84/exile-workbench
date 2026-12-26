import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import '../styles/character.css';
import type { Gear } from '../lib/pob';

const AREA: Record<string, string> = { 'Weapon 1': 'w1', Helmet: 'helm', 'Weapon 2': 'w2', 'Ring 1': 'r1', 'Body Armour': 'body', 'Ring 2': 'r2', Amulet: 'amu', Gloves: 'glov', Belt: 'belt', Boots: 'boot' };
const LABEL: Record<string, string> = { 'Weapon 1': 'Main hand', 'Weapon 2': 'Off hand' };
/** Equipped items in the same places as the in-game inventory. Choosing one shows its modifiers beside them, or right under the item on a phone. */
export function Inventory({ gear, jewels }: { gear: Gear[]; jewels: Gear[] }) {
  const rest = [...gear.filter((g) => !AREA[g.slot]), ...jewels];
  const [pick, setPick] = useState<Gear | null>(null), shown = pick && (gear.includes(pick) || jewels.includes(pick)) ? pick : gear[0] ?? jewels[0];
  // On a phone the text of the last item closes above the one just tapped. This keeps the tapped item still.
  const tapped = useRef<{ el: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => { const t = tapped.current; tapped.current = null; if (t) scrollBy({ top: t.el.getBoundingClientRect().top - t.top, behavior: 'instant' }); }, [pick]);
  const cell = (slot: string, g: Gear | undefined, key: string, place: Record<string, string>) => [
    g ? <button key={key} type="button" class={`slot rarity-${g.rarity}`} style={place} aria-pressed={shown === g} onClick={(e) => { tapped.current = { el: e.currentTarget, top: e.currentTarget.getBoundingClientRect().top }; setPick(g); }}><span class="small muted">{LABEL[slot] ?? slot}</span><strong>{g.name}</strong>{g.base && <span class="small">{g.base}</span>}</button>
      : <div key={key} class="slot none" style={place}><span class="small muted">{LABEL[slot] ?? slot}, empty</span></div>,
    g && shown === g && <div key="detail" class={`panel item gear-detail rarity-${g.rarity}`} role="group" aria-label={`${g.name}, modifiers`}><h3>{g.name}</h3><p class="muted">{[g.base, LABEL[slot] ?? slot].filter(Boolean).join(', ')}</p>
      {g.lines.length ? <ul class="bare">{g.lines.map((l, n) => <li key={n} class={g.kinds?.[n] ? 'muted' : undefined}>{l}</li>)}</ul> : <p>No modifiers.</p>}
      {g.kinds?.some(Boolean) && <p class="small muted">Grey lines are implicits, runes or enchantments.</p>}</div>,
  ];
  return <div class="gear-board" style={{ '--rows': String(4 + Math.ceil(rest.length / 3)) }}>
    {Object.entries(AREA).map(([slot, area]) => cell(slot, gear.find((g) => g.slot === slot), slot, { '--at': area }))}
    {rest.map((g, i) => cell(g.slot, g, `extra ${i}`, { '--at': `${5 + Math.floor(i / 3)} / ${1 + (i % 3)}` }))}
  </div>;
}
/** Each skill with its supports beside it. Skills without supports share one line. */
export function SkillLinks({ skills }: { skills: { n: string; s: string[] }[] }) {
  const alone = skills.filter((s) => !s.s.length);
  return <div class="stack">
    <ul class="bare skill-rows">{skills.filter((s) => s.s.length).map((s, i) => <li key={i}><strong>{s.n}</strong><ul class="bare" aria-label={`Supports for ${s.n}`}>{s.s.map((x) => <li key={x}>{x}</li>)}</ul></li>)}</ul>
    {alone.length > 0 && <p><span class="muted">Without supports:</span> {alone.map((s) => s.n).join(', ')}</p>}
  </div>;
}
