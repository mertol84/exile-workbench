import { useEffect, useMemo, useState } from 'preact/hooks';
import { useSaved } from '../lib/store';
import type { SavedCharacter } from '../lib/character';
import { peek, take } from '../lib/handoff';
import { parseItem, resistsOf, type Item } from '../lib/item';
import { allResists, freshResists, type ResistState } from '../lib/resist';
import { diffLines, modLines, slotFor } from '../lib/swap';
import { NeedCharacter } from './Shared';

const SLOTS = ['Main hand', 'Off hand', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2'];
const GEAR: Record<string, string> = { 'Main hand': 'Weapon 1', 'Off hand': 'Weapon 2' };
export default function Upgrade() {
  const me = useSaved<SavedCharacter>('character'), resists = useSaved<ResistState>('resistances');
  const [text, setText] = useState(''), [chosen, setChosen] = useState('');
  const [sent, setSent] = useState(''); // name of an item brought from Item check
  const { item, error } = useMemo((): { item?: Item; error?: string } => { if (!text.trim()) return {}; try { return { item: parseItem(text) }; } catch (e) { return { error: (e as Error).message }; } }, [text]);
  // Without a character the item stays kept, so it is still there after connecting one.
  useEffect(() => {
    if (me === undefined) return;
    const from = me ? take('upgrade') : peek('upgrade');
    if (from) { setSent(from.name); if (me) { setText(from.text); setChosen(''); } }
  }, [me]);
  // Going back from Connect character can show this page as it was left, so read what was saved since.
  useEffect(() => {
    const shown = (e: PageTransitionEvent) => { if (e.persisted) for (const detail of ['character', 'resistances']) dispatchEvent(new CustomEvent('saved', { detail })); };
    addEventListener('pageshow', shown);
    return () => removeEventListener('pageshow', shown);
  }, []);
  if (me === undefined || resists === undefined) return <p class="muted">Loading your gear…</p>;
  if (!me) return <div class="stack">
    {sent && <div class="notice sent" role="status"><p>{sent} is kept in this tab. Connect your character, then come back to Upgrade check to compare it.</p><button onClick={() => { take('upgrade'); setSent(''); }}>Forget item</button></div>}
    <NeedCharacter>Connect your character to compare new items with what you have equipped.</NeedCharacter></div>;
  const slot = chosen || (item ? slotFor(item.cls) : 'Main hand'), worn = me.gear.find((g) => g.slot === (GEAR[slot] ?? slot));
  const rows = item ? diffLines(worn?.lines.filter((l) => /\d/.test(l)) ?? [], modLines(item)) : [];
  const state = { ...freshResists(), ...resists }, now = allResists(state), next = item ? allResists({ ...state, rows: { ...state.rows, [slot]: resistsOf({ lines: modLines(item) }) } }) : now;
  const show = (n: number[] | null) => (n ? n.map((x) => Math.round(x * 100) / 100).join(' to ') : 'None');
  const drops = next.filter((r, i) => r.actual < now[i].actual);
  return (
    <div class="split flip">
      <div class="stack">
        {sent && <div class="notice sent" role="status"><p>{sent} was filled in from Item check.</p><button onClick={() => { setText(''); setSent(''); }}>Clear item</button></div>}
        <label class="field">New item<textarea rows={14} value={text} onInput={(e) => { setText(e.currentTarget.value); setChosen(''); setSent(''); }} placeholder="Hover the item in game, press Ctrl+C, and paste it here" /></label>
        <div class="row"><label class="field">Compare with<select value={slot} onChange={(e) => setChosen(e.currentTarget.value)}>{SLOTS.map((s) => <option key={s}>{s}</option>)}</select></label><button disabled={!text} onClick={() => { setText(''); setSent(''); }}>Clear</button></div>
        {error && <p class="error" role="alert">{error}</p>}
        <div class={`panel item rarity-${worn?.rarity ?? 'normal'}`}><p class="small muted">Equipped now</p>{worn ? <><h3>{worn.name}</h3><p class="muted">{worn.base}</p><ul class="bare small">{worn.lines.map((l, i) => <li key={i}>{l}</li>)}</ul></> : <p>Nothing in this slot.</p>}</div>
      </div>
      <div class="stack" style="gap:2rem" aria-live="polite">
        {!item ? <p class="muted">Paste an item to see what you would gain and lose.</p> : <>
          <section class="stack"><h2>Resistances after the swap</h2>
            <table class="tight"><thead><tr><th></th><th class="num">Now</th><th class="num">After</th><th class="num">Over cap</th></tr></thead><tbody>{next.map((r, i) => <tr key={r.r} class={`res-${r.r}`}><td>{r.r[0].toUpperCase() + r.r.slice(1)}</td><td class="num">{now[i].actual}%</td><td class={r.actual > now[i].actual ? 'num up' : r.actual < now[i].actual ? 'num down' : 'num'}><strong>{r.actual}%</strong></td><td class="num">{r.spare ? `${r.spare}%` : ''}</td></tr>)}</tbody></table>
            <p class={drops.length ? 'error' : 'muted'}>{drops.length ? `You would lose ${drops.map((r) => `${now.find((n) => n.r === r.r)!.actual - r.actual}% ${r.r}`).join(' and ')} resistance.` : 'No resistance drops.'}</p></section>
          <section class="stack"><h2>What changes</h2>{rows.length ? <div class="scroll"><table><thead><tr><th>Modifier</th><th class="num">Equipped</th><th class="num">New</th></tr></thead><tbody>{rows.map((d) => {
            const more = d.a && d.b && d.a.length === d.b.length ? d.b.reduce((n, x) => n + x, 0) - d.a.reduce((n, x) => n + x, 0) : 0;
            return <tr key={d.text}><td>{d.text}</td><td class={d.a ? 'num' : 'num muted'}>{show(d.a)}</td><td class={!d.b ? 'num muted' : !d.a || more > 0 ? 'num differs' : 'num'}>{show(d.b)}</td></tr>; })}</tbody></table></div> : <p>Both items have the same modifiers.</p>}
            <p class="small muted">Gold marks a new or higher number, which is not always better. Runes count on both sides, so an empty socket on the new item makes it look weaker. Effects that boost other items, and base Armour, Evasion, Energy Shield and weapon damage, are not compared.</p></section></>}
      </div>
    </div>
  );
}
