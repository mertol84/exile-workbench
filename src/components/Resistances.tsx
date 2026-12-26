import { useState } from 'preact/hooks';
import '../styles/character.css';
import { useStored } from '../lib/store';
import { url } from '../lib/url';
import { parseItem, RESISTS, resistsOf, type Resist } from '../lib/item';
import { allResists, freshResists as fresh, HARD_CAP, SLOTS, STAGES, type Row } from '../lib/resist';
import { NumberInput, show } from './Shared';

const PASTE = 10; // the first slots hold one item each
const NAME: Record<Resist, string> = { fire: 'Fire', cold: 'Cold', lightning: 'Lightning', chaos: 'Chaos' };
const none = (): Row => ({ fire: 0, cold: 0, lightning: 0, chaos: 0 });
const and = (list: string[], word = 'and') => (list.length < 2 ? list.join() : `${list.slice(0, -1).join(', ')} ${word} ${list[list.length - 1]}`);
const sentence = (s: string) => s[0].toUpperCase() + s.slice(1).toLowerCase();

export default function Resistances() {
  const [s, setS] = useStored('resistances', fresh()), [slot, setSlot] = useState(SLOTS[0]), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const edit = (c: Partial<typeof s>) => setS((old) => ({ ...old, ...c }));
  const put = (name: string, row: Row) => setS((old) => ({ ...old, rows: { ...old.rows, [name]: row } }));
  const paste = (text: string) => { try { const item = parseItem(text); put(slot, resistsOf(item)); setNote({ text: `${slot} set from ${item.name}.` }); } catch (e) { setNote({ text: (e as Error).message, bad: true }); } };
  const out = allResists(s), short = out.filter((o) => o.missing > 0), penalty = STAGES[s.stage][1];
  const empty = !SLOTS.some((x) => RESISTS.some((r) => s.rows[x]?.[r]));
  const deadly = out.filter((o) => s.life && s.hit * o.taken >= s.life).map((o) => NAME[o.r]);
  return (
    <div class="rs-page">
      <section class="rs-now" aria-labelledby="rs-answer">
        <h2 id="rs-answer"><span role="status">{!short.length ? 'Every resistance is at its cap' : short.length === 1 ? `${NAME[short[0].r]} is ${short[0].missing}% short of its cap` : short.length === RESISTS.length ? 'All four resistances are below their caps' : `${sentence(and(short.map((o) => NAME[o.r])))} are below their caps`}</span></h2>
        {empty && <p>No gear is counted yet. Type what each slot gives below, paste an item, or <a href={url('/character')}>connect your character</a> to fill every slot.</p>}
        <dl class="rs-totals">{out.map((o) => <div key={o.r} class={`res-${o.r}`}><dt>{NAME[o.r]}</dt>
          <dd><strong class={o.actual < 0 ? 'error' : undefined}>{o.actual}%</strong><span class="bar"><span style={{ width: `${Math.max(0, Math.min(100, (o.actual / o.cap) * 100 || 0))}%` }} /></span>
            <span>{o.missing ? `${o.missing}% short` : o.spare ? `${o.spare}% over` : 'Capped'}</span> <span class="small muted">cap {o.cap}%</span></dd></div>)}</dl>
      </section>
      <section class="panel stack rs-hit">
        <h2>Test a hit</h2>
        <div class="row"><label class="field">Enemy hit<NumberInput min={0} value={s.hit} set={(hit) => edit({ hit })} /></label><label class="field">Your life<NumberInput min={0} value={s.life} set={(life) => edit({ life })} /></label></div>
        <dl>{out.map((o) => { const dmg = s.hit * o.taken; return <div key={o.r}><dt>As {NAME[o.r]}</dt><dd><strong>{show(dmg)}</strong> damage{s.life && dmg >= s.life ? ', deadly' : ''}</dd></div>; })}</dl>
        <p class={`rs-verdict${deadly.length ? ' bad' : ''}`} role="status">{deadly.length ? `This hit kills you as ${and(deadly, 'or')} damage.` : 'You survive this hit as any of these damage types.'}</p>
        <p class="small muted">Counts life and resistances only, not Energy Shield, Armour or enemy penetration.</p>
      </section>
      <section class="rs-sources" aria-labelledby="rs-adds">
        <div class="ch-head"><h2 id="rs-adds">What adds up</h2><button onClick={() => { if (confirm('Clear every slot?')) { setS(fresh()); setNote(null); } }}>Clear all</button></div>
        <div>
          <div class="rs-line rs-top" aria-hidden="true"><span>All values in %</span>{out.map((o) => <span key={o.r} class={`res-${o.r}`}>{NAME[o.r]} <strong>{o.actual}%</strong></span>)}</div>
          {SLOTS.map((x) => <div key={x} class="rs-line rs-gives" role="group" aria-label={x}><span>{x}</span>{RESISTS.map((r) => <NumberInput key={r} label={`${x}, ${NAME[r]} Resistance`} min={-200} max={300} value={s.rows[x]?.[r] ?? 0} set={(n) => put(x, { ...none(), ...s.rows[x], [r]: n })} />)}</div>)}
          <div class="rs-line" role="group" aria-label="Campaign progress"><label class="field">Campaign progress<select style="width:100%" value={s.stage} onChange={(e) => edit({ stage: Number(e.currentTarget.value) })}>{STAGES.map(([name, n], i) => <option key={name} value={i}>{name} ({n ? `−${-n}%` : 'no penalty'})</option>)}</select></label>
            {RESISTS.map((r) => { const n = r === 'chaos' ? 0 : penalty; return <span key={r} class={n ? 'rs-fixed' : 'rs-fixed muted'}><span class="sr">{NAME[r]} </span>{n ? `−${-n}` : 0}</span>; })}</div>
          <div class="rs-line" role="group" aria-label="Maximum resistances"><span>Maximum (the cap)</span>{RESISTS.map((r) => <NumberInput key={r} label={`Maximum ${NAME[r]} Resistance`} min={0} max={HARD_CAP} value={s.max[r]} set={(n) => edit({ max: { ...s.max, [r]: n } })} />)}</div>
        </div>
        <p class="small muted">Your numbers are kept in this browser.</p>
      </section>
      <section class="panel stack rs-paste">
        <h2>Fill a slot from an item</h2>
        <label class="field">Slot<select value={slot} onChange={(e) => setSlot(e.currentTarget.value)}>{SLOTS.slice(0, PASTE).map((x) => <option key={x}>{x}</option>)}</select></label>
        <label class="field">Hover the item in game, press Ctrl+C, and paste here<textarea rows={3} value="" onPaste={(e) => { e.preventDefault(); paste(e.clipboardData?.getData('text') ?? ''); }} /></label>
        <div role="status">{note && <p class={note.bad ? 'ch-error' : 'up'}>{note.text}</p>}</div>
      </section>
    </div>
  );
}
