import { useState } from 'preact/hooks';
import { useStored } from '../lib/store';
import { parseItem, RESISTS, resistsOf, type Resist } from '../lib/item';
import { HARD_CAP, resistance, STAGES } from '../lib/resist';
import { NumberInput, show } from './Shared';

const SLOTS = ['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2', 'Main hand', 'Off hand', 'Jewels', 'Passives', 'Campaign bonuses', 'Other'];
const PASTE = 10; // the first slots hold one item each
const NAME: Record<Resist, string> = { fire: 'Fire', cold: 'Cold', lightning: 'Lightning', chaos: 'Chaos' };
type Row = Record<Resist, number>;
const none = (): Row => ({ fire: 0, cold: 0, lightning: 0, chaos: 0 });
const fresh = () => ({ stage: 6, life: 2000, hit: 1000, max: { fire: 75, cold: 75, lightning: 75, chaos: 75 } as Row, rows: {} as Record<string, Row> });

export default function Resistances() {
  const [s, setS] = useStored('resistances', fresh()), [slot, setSlot] = useState(SLOTS[0]), [note, setNote] = useState('');
  const edit = (c: Partial<typeof s>) => setS((old) => ({ ...old, ...c }));
  const put = (name: string, row: Row) => setS((old) => ({ ...old, rows: { ...old.rows, [name]: row } }));
  const paste = (text: string) => { try { const item = parseItem(text); put(slot, resistsOf(item)); setNote(`${slot} set from ${item.name}.`); } catch (e) { setNote((e as Error).message); } };
  const out = RESISTS.map((r) => ({ r, ...resistance(SLOTS.reduce((n, x) => n + (s.rows[x]?.[r] ?? 0), 0), r === 'chaos' ? 0 : STAGES[s.stage][1], s.max[r]) }));
  return (
    <div class="split">
      <div class="stack">
        <div class="row"><label class="field">Campaign progress<select value={s.stage} onChange={(e) => edit({ stage: Number(e.currentTarget.value) })}>{STAGES.map(([name, n], i) => <option key={name} value={i}>{name} ({n ? `−${-n}%` : 'no penalty'})</option>)}</select></label></div>
        <div class="scroll"><table class="tight">
          <thead><tr><th>Source (%)</th>{RESISTS.map((r) => <th key={r}>{NAME[r]}</th>)}</tr></thead>
          <tbody>{SLOTS.map((x) => <tr key={x}><td>{x}</td>{RESISTS.map((r) => <td key={r}><NumberInput label={`${x}, ${NAME[r]} Resistance`} min={-200} max={300} style="width:5rem" value={s.rows[x]?.[r] ?? 0} set={(n) => put(x, { ...none(), ...s.rows[x], [r]: n })} /></td>)}</tr>)}
            <tr><td>Maximum</td>{RESISTS.map((r) => <td key={r}><NumberInput label={`Maximum ${NAME[r]} Resistance`} min={0} max={HARD_CAP} style="width:5rem" value={s.max[r]} set={(n) => edit({ max: { ...s.max, [r]: n } })} /></td>)}</tr></tbody>
        </table></div>
      </div>
      <aside class="panel stack sticky">
        <h2>Your resistances</h2>
        <table class="tight"><thead><tr><th></th><th class="num">Now</th><th class="num">To cap</th><th class="num">Hit deals</th></tr></thead>
          <tbody aria-live="polite">{out.map((o) => { const dmg = s.hit * o.taken; return <tr key={o.r}><td>{NAME[o.r]}</td><td class="num"><strong class={o.actual < 0 ? 'error' : undefined}>{o.actual}%</strong></td><td class="num">{o.missing ? `${o.missing}% short` : o.spare ? `${o.spare}% over` : 'Capped'}</td><td class="num"><span class={s.life && dmg >= s.life ? 'error' : undefined}>{show(dmg)}</span></td></tr>; })}</tbody></table>
        <div class="row"><label class="field">Enemy hit<NumberInput min={0} style="width:7rem" value={s.hit} set={(hit) => edit({ hit })} /></label><label class="field">Your life<NumberInput min={0} style="width:7rem" value={s.life} set={(life) => edit({ life })} /></label></div>
        <p class="small">{(() => { const deadly = out.filter((o) => s.life && s.hit * o.taken >= s.life).map((o) => NAME[o.r]); return deadly.length ? <span class="error">This hit kills you as {deadly.join(' or ')} damage.</span> : 'You survive this hit as any of these damage types.'; })()}</p>
        <h3>Fill a slot from an item</h3>
        <label class="field">Slot<select value={slot} onChange={(e) => setSlot(e.currentTarget.value)}>{SLOTS.slice(0, PASTE).map((x) => <option key={x}>{x}</option>)}</select></label>
        <label class="field">Hover the item in game, press Ctrl+C, and paste here<textarea rows={3} value="" onPaste={(e) => { e.preventDefault(); paste(e.clipboardData?.getData('text') ?? ''); }} /></label>
        {note && <p class="small" role="status">{note}</p>}
        <button onClick={() => { if (confirm('Clear every slot?')) { setS(fresh()); setNote(''); } }}>Clear all</button>
        <p class="small muted">Counts life and resistances only, not Energy Shield, Armour or enemy penetration. Kept in this browser.</p>
      </aside>
    </div>
  );
}
