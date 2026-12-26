import { useState } from 'preact/hooks';
import type { Gear } from '../lib/pob';

const AREA: Record<string, string> = { 'Weapon 1': 'w1', Helmet: 'helm', 'Weapon 2': 'w2', 'Ring 1': 'r1', 'Body Armour': 'body', 'Ring 2': 'r2', Amulet: 'amu', Gloves: 'glov', Belt: 'belt', Boots: 'boot' };
const LABEL: Record<string, string> = { 'Weapon 1': 'Main hand', 'Weapon 2': 'Off hand' };
/** Equipped items in the same places as the in-game inventory. Choosing one shows its modifiers. */
export function Inventory({ gear, jewels }: { gear: Gear[]; jewels: Gear[] }) {
  const rest = [...gear.filter((g) => !AREA[g.slot]), ...jewels];
  const [pick, setPick] = useState<Gear | null>(null), shown = pick && (gear.includes(pick) || jewels.includes(pick)) ? pick : gear[0];
  const cell = (slot: string, g: Gear | undefined, key: string | number, area?: string) => g
    ? <button key={key} class={`slot rarity-${g.rarity}`} style={area ? { gridArea: area } : undefined} aria-pressed={shown === g} onClick={() => setPick(g)}><span class="small muted">{LABEL[slot] ?? slot}</span><strong>{g.name}</strong>{g.base && <span class="small">{g.base}</span>}</button>
    : <div key={key} class="slot none" style={area ? { gridArea: area } : undefined}><span class="small muted">{LABEL[slot] ?? slot}, empty</span></div>;
  return <div class="stack">
    <div class="doll">{Object.entries(AREA).map(([slot, area]) => cell(slot, gear.find((g) => g.slot === slot), slot, area))}</div>
    {rest.length > 0 && <div class="extras">{rest.map((g, i) => cell(g.slot, g, i))}</div>}
    {shown && <div class={`panel item rarity-${shown.rarity}`} aria-live="polite"><h3>{shown.name}</h3>{shown.base && <p class="muted">{shown.base}</p>}<ul class="bare">{shown.lines.map((l, n) => <li key={n} class={shown.kinds?.[n] ? 'muted' : undefined}>{l}</li>)}</ul></div>}
  </div>;
}
export const SkillLinks = ({ skills }: { skills: { n: string; s: string[] }[] }) => <ul class="bare links">{skills.map((s, i) => <li key={i}><strong>{s.n}</strong>{s.s.length ? <ul class="bare">{s.s.map((x) => <li key={x}>{x}</li>)}</ul> : <span class="small muted">No supports</span>}</li>)}</ul>;
