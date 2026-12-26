import '../styles/items.css';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useSaved } from '../lib/store';
import { url } from '../lib/url';
import type { SavedCharacter } from '../lib/character';
import type { Gear } from '../lib/pob';
import { peek, take } from '../lib/handoff';
import { parseItem, resistsOf, type Item } from '../lib/item';
import { allResists, freshResists, type ResistState } from '../lib/resist';
import { baseKind, diffLines, modLines, pickSlot, showDiff, type StatDiff } from '../lib/swap';
import { listed } from '../lib/verdict';
import { PasteBox } from './Dps';
import { NeedCharacter } from './Shared';

const SLOTS = ['Main hand', 'Off hand', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2'];
const GEAR: Record<string, string> = { 'Main hand': 'Weapon 1', 'Off hand': 'Weapon 2' };
const SAMPLE = `Item Class: Rings
Rarity: Rare
Storm Band
Sapphire Ring
--------
Requires: Level 60
--------
Item Level: 82
--------
+28% to Cold Resistance (implicit)
--------
+92 to maximum Life
+36% to Lightning Resistance
+12 to Strength`;
/** Shown to visitors without a character, so the page explains itself. */
const EXAMPLE = {
  worn: { slot: 'Ring 1', name: 'Doom Loop', base: 'Ruby Ring', rarity: 'rare', lines: ['+25% to Fire Resistance', '+41 to maximum Life', '+14 to Strength'], res: { fire: 25, cold: 0, lightning: 0, chaos: 0 } } as Gear,
  state: { ...freshResists(), rows: { Helmet: { fire: 40, cold: 35, lightning: 30, chaos: 0 }, Boots: { fire: 38, cold: 41, lightning: 33, chaos: 12 }, 'Body Armour': { fire: 32, cold: 27, lightning: 30, chaos: 0 }, 'Ring 1': { fire: 25, cold: 0, lightning: 0, chaos: 0 } } } as ResistState,
};
const round = (n: number) => Math.round(n * 100) / 100;
const show = (n: number[]) => n.map(round).join(' to ');
/** Puts the numbers back into a line whose numbers were blanked, with the plus sign the game writes. */
const fill = (text: string, n: number[]) => { let i = 0; const signed = /^X%? to /.test(text); return text.replace(/(?<![A-Za-z])X(?![A-Za-z])/g, (x) => { const v = n[i++]; return v === undefined ? x : `${signed && i === 1 && v > 0 ? '+' : ''}${round(v)}`; }); };
/** Above 0 when the new item has the modifier or more of it, below 0 when it has less or none. */
const side = (d: StatDiff) => (!d.a ? 1 : !d.b ? -1 : d.a.length === d.b.length ? d.b.reduce((n, x) => n + x, 0) - d.a.reduce((n, x) => n + x, 0) : 0);
const BASES = { weapon: 'Base weapon damage, attack speed and critical hit chance are', shield: 'Base Block chance, Armour, Evasion and Energy Shield are', armour: 'Base Armour, Evasion and Energy Shield are' };
const count = (n: number) => `${n} modifier${n === 1 ? '' : 's'}`, is = (n: number) => (n === 1 ? 'is' : 'are');

function Compare({ item, worn, slot, state, picker, example = false }: { item: Item; worn?: Gear; slot: string; state: ResistState; picker?: ComponentChildren; example?: boolean }) {
  const rows = diffLines(worn?.lines.filter((l) => /\d/.test(l)) ?? [], modLines(item));
  const now = allResists(state), next = allResists({ ...state, rows: { ...state.rows, [slot]: resistsOf({ lines: modLines(item) }) } });
  const moved = next.map((r, i) => ({ r: r.r, by: r.actual - now[i].actual })), drops = moved.filter((m) => m.by < 0), rises = moved.filter((m) => m.by > 0);
  const list = (m: typeof moved) => `${listed(m.map((x) => `${Math.abs(x.by)}% ${x.r}`))} resistance`;
  const up = rows.filter((d) => side(d) > 0), down = rows.filter((d) => side(d) < 0), other = rows.filter((d) => side(d) === 0);
  const groups: [string, StatDiff[]][] = [['New or higher', up], ['Gone or lower', down], ...(other.length ? [['Changed', other] as [string, StatDiff[]]] : [])];
  const parts = [up.length && `${count(up.length)} ${is(up.length)} new or higher`, down.length && `${up.length ? down.length : `${count(down.length)} ${is(down.length)}`} gone or lower`, other.length && `${up.length || down.length ? other.length : `${count(other.length)} ${is(other.length)}`} changed`].filter((x): x is string => !!x);
  const Part = example ? 'h4' : 'h3', Name = example ? 'h3' : 'h2', kind = baseKind(slot, item.cls);
  // How far a modifier on both items moved, with its sign, so colour is not the only clue.
  const was = (d: StatDiff) => { const s = showDiff(d); return <><strong class={s.sum > 0 ? 'up' : s.sum < 0 ? 'loses' : undefined}>{s.change}</strong>, was {show(d.a!)}</>; };
  return (
    <div class={`panel stack checked rarity-${item.rarity}`}>
      <div class="stack" style="gap:.3rem" role={example ? undefined : 'status'}>
        <p class={`judged lead ${drops.length ? 'loses' : rises.length ? 'strong' : ''}`}>{drops.length ? `You would lose ${list(drops)}` : rises.length ? `You would gain ${list(rises)}` : 'Your resistances stay the same'}</p>
        <p>{[drops.length > 0 && rises.length > 0 && `You would gain ${list(rises)}.`, drops.length === 0 && rises.length > 0 && 'No resistance drops.', parts.length ? `${listed(parts)}.` : 'Both items have the same modifiers.'].filter(Boolean).join(' ')}</p></div>
      <div class="swap">
        <div class="stack" style="gap:.3rem"><p class="small muted">New item</p><Name class="name">{item.name}</Name><p class="muted">{[item.base !== item.name && item.base, item.level && `item level ${item.level}`].filter(Boolean).join(', ')}</p></div>
        <div class={`stack rarity-${worn?.rarity ?? 'normal'}`} style="gap:.3rem">{picker ?? <p class="small muted">In place of {slot}</p>}<p class="worn-name">{worn?.name ?? 'Nothing equipped'}</p>{worn?.base && <p class="muted">{worn.base}</p>}</div>
      </div>
      <section class="stack" style="gap:.5rem"><Part>Resistances after the swap</Part>
        <table class="tight resist-swap"><thead><tr><th scope="col">Resistance</th><th scope="col" class="num">Now</th><th scope="col" class="num">After</th><th scope="col" class="num">Over cap</th></tr></thead>
          <tbody>{next.map((r, i) => { const at = (n: number) => `${Math.max(0, Math.min(100, (n / r.cap) * 100 || 0))}%`, by = moved[i].by; return <tr key={r.r} class={`res-${r.r}`}>
            <th scope="row"><div class="resist-at"><span>{r.r[0].toUpperCase() + r.r.slice(1)}</span><span class="bar" aria-hidden="true"><span style={{ width: at(r.actual) }} />{by !== 0 && <i style={{ left: at(now[i].actual) }} />}</span></div></th>
            <td class="num">{now[i].actual}%</td><td class={`num${by > 0 ? ' up' : by < 0 ? ' loses' : ''}`}><strong>{r.actual}%</strong></td><td class="num">{r.spare ? `${r.spare}%` : ''}</td></tr>; })}</tbody></table>
        <p class="small muted">A full bar is your cap. {drops.length + rises.length > 0 && 'The light mark is where you are now. '}{!example && <>Based on your <a href={url('/resistances')}>Resistances</a> page.</>}</p></section>
      {kind && <p class="notice">{BASES[kind]} not compared here. {kind === 'weapon' ? <>Paste both weapons into <a href={url('/dps')}>Weapon DPS</a> to compare them.</> : 'Check them on both items in game before you swap.'}</p>}
      {rows.length > 0 && <section class="stack" style="gap:.75rem"><Part>What changes</Part>
        <div class="changes">{groups.map(([title, list]) => <div key={title}><p class="change-title">{title}<span class="count">{list.length}</span></p>
          {list.length ? <ul class="bare">{list.map((d) => <li key={d.text}><span>{fill(d.text, (d.b ?? d.a)!)}</span><span class="small muted">{!d.a ? 'New' : !d.b ? 'Gone' : was(d)}</span></li>)}</ul> : <p class="muted">Nothing.</p>}</div>)}</div>
        <p class="small muted">Higher is not always better. Runes count on both sides, so an empty socket on the new item makes it look weaker. Effects that boost other items, and base Armour, Evasion, Energy Shield and weapon damage, are not compared.</p></section>}
    </div>
  );
}

export default function Upgrade() {
  const me = useSaved<SavedCharacter>('character'), resists = useSaved<ResistState>('resistances');
  const [text, setText] = useState(''), [chosen, setChosen] = useState('');
  const [picked, setPicked] = useState(''); // last slot picked by hand, kept when the next item can go there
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
  if (!me) return <div class="stack items-tool" style="gap:2.5rem">
    <div class="stack">
      {sent && <div class="notice sent" role="status"><p>{sent} is kept in this tab. Connect your character, then come back to Upgrade check to compare it.</p><button onClick={() => { take('upgrade'); setSent(''); }}>Forget item</button></div>}
      <NeedCharacter>Connect your character to compare new items with what you have equipped.</NeedCharacter></div>
    <section class="stack example" aria-label="Example comparison"><p class="muted">An example with two made-up rings:</p><Compare item={parseItem(SAMPLE)} worn={EXAMPLE.worn} slot="Ring 1" state={EXAMPLE.state} example /></section></div>;
  const wornIn = (s: string) => me.gear.find((g) => g.slot === (GEAR[s] ?? s));
  const slot = chosen || (item ? pickSlot(item.cls, picked) : 'Main hand'), worn = wornIn(slot);
  // The chosen slot's item is named right under the list, so only the other slots carry a name.
  const picker = <label class="field slot-pick">{item ? 'In place of' : 'Slot'}<select value={slot} onChange={(e) => { setChosen(e.currentTarget.value); setPicked(e.currentTarget.value); }}>{SLOTS.map((s) => <option key={s} value={s}>{s === slot ? s : `${s}: ${wornIn(s)?.name ?? 'empty'}`}</option>)}</select></label>;
  return (
    <div class={`split flip items-tool compare${item ? ' read' : ''}`}>
      <div class="stack">
        {sent && <div class="notice sent" role="status"><p>{sent} was filled in from Item check.</p></div>}
        <PasteBox label="New item" text={text} set={(t) => { setText(t); setChosen(''); setSent(''); }} read={!!item} error={error} sample={SAMPLE} rows={14} hint="Hover the item in game, press Ctrl+C, and paste it here" />
        {/* The new item's own lines, to read against the equipped ones below. */}
        {item && <section class={`panel item incoming rarity-${item.rarity}`} aria-label="New item"><p class="small muted">New item</p><h3>{item.name}</h3>{item.base !== item.name && <p class="muted">{item.base}</p>}<ul class="bare small">{modLines(item).map((l, i) => <li key={i}>{l}</li>)}</ul></section>}
      </div>
      {item && <Compare item={item} worn={worn} slot={slot} state={{ ...freshResists(), ...resists }} picker={picker} />}
      <section class={`panel item equipped rarity-${worn?.rarity ?? 'normal'}`} aria-label="Equipped now">
        {item ? <p class="small muted">Equipped now, {slot.toLowerCase()}</p> : <><h2>Equipped now</h2>{picker}</>}
        {worn ? <><h3>{worn.name}</h3>{worn.base && <p class="muted">{worn.base}</p>}<ul class="bare small">{worn.lines.map((l, i) => <li key={i}>{l}</li>)}</ul></> : <p>Nothing in this slot.</p>}
        {!item && <p class="small muted">Paste a new item to see what you would gain and lose against this one.</p>}</section>
    </div>
  );
}
