// The sections of the Loot filter page. Each one edits part of the same settings.
import '../styles/loot.css';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Prices } from '../lib/prices';
import { copy, useSaved, useStored } from '../lib/store';
import { BEAMS, DEFENCES, encodeFilter, fit, GEAR, LOOK_NAMES, lookLines, lookOf, PRESETS, SHAPES, STYLE_NAMES, tally, TIER_NAMES, TIERS, tidyFilter, WORN,
  type FilterOptions, type GearData, type Look, type LookKey, type PriceStep, type Ranked, type Style, type Tier } from '../lib/filter';
import { readFilter } from '../lib/filterRead';
import type { SavedCharacter } from '../lib/character';
import { useJson } from '../lib/useJson';
import { url } from '../lib/url';
import FilterLabel from './FilterLabel';
import { LABEL } from './Prices';
import { NumberInput } from './Shared';

export interface Part { o: FilterOptions; edit: (c: Partial<FilterOptions>) => void }
const Tick = ({ o, edit, k, children }: Part & { k: 'magic' | 'flasks' | 'crafted' | 'sound' | 'beams' | 'calm' | 'outgrown'; children: string }) => <label class="lf-tick"><input type="checkbox" checked={o[k]} onChange={() => edit({ [k]: !o[k] })} /> <span>{children}</span></label>;

/** The price steps as a ladder: each step in its own label, the price it starts at and what lands on it. */
export function Steps({ o, edit, at, ranked }: Part & { at: Record<PriceStep, number>; ranked: Ranked[] }) {
  const counts = tally(ranked), most = Math.max(1, ...Object.values(counts));
  return <ul class="bare lf-steps">{TIERS.map((t) => { const k = t === 'hide' ? 'floor' : t === 'low' ? null : t, names = ranked.filter((r) => r.tier === t).sort((a, b) => b.p - a.p).slice(0, 3).map((r) => r.n);
    return <li key={t}><span><FilterLabel name={TIER_NAMES[t]} rarity="currency" look={t === 'hide' ? {} : asLook(lookLines(o, t))} hidden={t === 'hide'} /></span>
      {k ? <label class="lf-from"><span class="muted small">{t === 'hide' ? 'Below' : 'From'}</span><NumberInput label={t === 'hide' ? 'Hide below, in Exalted Orbs' : `${TIER_NAMES[t]}, from this price in Exalted Orbs`} min={0} step="any" value={at[k]} set={(n) => { if (n !== at[k]) edit({ prices: { ...o.prices, [k]: n } }); }} /></label> : <span class="lf-from muted small">Everything in between</span>}
      <div class="lf-lands"><span>{ranked.length ? <><strong>{counts[t]}</strong> {counts[t] === 1 ? 'item' : 'items'}</> : <span class="muted">Loading prices…</span>}</span><span class="bar"><span style={{ width: `${(counts[t] / most) * 100}%` }} /></span>{names.length > 0 && <span class="small muted">{counts[t] > 3 ? `Such as ${names.join(', ')}` : names.join(', ')}</span>}</div></li>; })}</ul>;
}

/** Every traded item, with the step it lands on and a way to move it. */
export function Items({ o, edit, ranked, p }: Part & { ranked: Ranked[]; p: Prices }) {
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), [tier, setTier] = useState<Tier | 'own' | ''>(''), [all, setAll] = useState(false);
  const cats = useMemo(() => [...new Set(ranked.map((r) => r.c))].sort((a, b) => (LABEL[a] ?? a).localeCompare(LABEL[b] ?? b)), [ranked]), counts = tally(ranked), mine = ranked.filter((r) => r.own).length;
  const rows = ranked.filter((r) => (!cat || r.c === cat) && (!tier || (tier === 'own' ? r.own : r.tier === tier)) && r.n.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.p - a.p);
  const looks = useMemo(() => Object.fromEntries(TIERS.filter((t) => t !== 'hide').map((t) => [t, asLook(lookLines(o, t as LookKey))])) as Record<Exclude<Tier, 'hide'>, Record<string, string>>, [o]);
  const move = (n: string, t: string) => { const tiers = { ...o.tiers }; if (t) tiers[n] = t as Tier; else delete tiers[n]; edit({ tiers }); };
  return <section class="stack"><h2>Every traded item</h2>
    <p>Each item lands on a step by its price. Move any of them yourself and it stays there, whatever its price does.</p>
    <div class="chips" role="group" aria-label="Show one step"><button aria-pressed={tier === ''} onClick={() => setTier('')}>All {ranked.length}</button>{TIERS.map((t) => <button key={t} aria-pressed={tier === t} onClick={() => setTier(t)}>{TIER_NAMES[t]} {counts[t]}</button>)}<button aria-pressed={tier === 'own'} onClick={() => setTier('own')}>Moved by you {mine}</button></div>
    <div class="row"><label class="field" style="flex:1 1 12rem">Find an item<input type="search" value={q} onInput={(e) => { setQ(e.currentTarget.value); setAll(false); }} /></label>
      <label class="field">Type<select value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All</option>{cats.map((c) => <option key={c} value={c}>{LABEL[c] ?? c}</option>)}</select></label>
      {mine > 0 && <button onClick={() => edit({ tiers: {} })}>Undo all {mine} of my moves</button>}</div>
    {rows.length ? <div class="scroll"><table class="steps-table lf-table"><thead><tr><th>Item</th><th class="num">Price</th><th>Step</th></tr></thead>
      <tbody>{rows.slice(0, all ? Infinity : 40).map((r) => <tr key={r.n + r.c}><td><FilterLabel name={r.n} rarity="currency" look={r.tier === 'hide' ? {} : looks[r.tier]} hidden={r.tier === 'hide'} /><div class="small muted">{LABEL[r.c] ?? r.c}</div></td><td class="num">{p.money(r.p)}</td>
        <td><select aria-label={`Step for ${r.n}`} value={r.own ? r.tier : ''} onChange={(e) => move(r.n, e.currentTarget.value)}><option value="">By price: {TIER_NAMES[r.auto]}</option>{TIERS.map((t) => <option key={t} value={t}>{t === 'hide' ? 'Always hide' : `Always ${TIER_NAMES[t].toLowerCase()}`}</option>)}</select></td></tr>)}</tbody></table></div>
      : <p class="muted">No item matches.</p>}
    {!all && rows.length > 40 && <button onClick={() => setAll(true)}>Show all {rows.length}</button>}
    <p class="small muted">Items hidden by price stay visible below area level 65 and when they have traded too little for the price to be trusted. Items you hide yourself are hidden everywhere. Uncut support gems are always shown.</p></section>;
}

const OFFHAND = ['Bucklers', 'Crest Shields', 'Foci', 'Quivers', 'Targes', 'Tower Shields'], BODY = [...WORN, 'Amulets', 'Belts', 'Rings'];
const KINDS: [string, string[]][] = [['Armour and jewellery', GEAR.filter((c) => BODY.includes(c))], ['Off hand', GEAR.filter((c) => OFFHAND.includes(c))], ['Weapons', GEAR.filter((c) => !BODY.includes(c) && !OFFHAND.includes(c))]];

export function Gear({ o, edit }: Part) {
  const character = useSaved<SavedCharacter>('character'), [want, setWant] = useState(false), [note, setNote] = useState('');
  const [asked, setAsked] = useState(0);
  const { data, error } = useJson<GearData>(want ? '/data/gear.json' : null);
  const fitted = useMemo(() => (data && character ? fit(character.gear.map((g) => g.base || g.name), data) : null), [data, character]);
  const toggle = <T extends string>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  // The gear names load on the first press, so the job is finished when they arrive.
  useEffect(() => {
    if (!asked || !fitted) return;
    if (fitted.classes.length) edit({ classes: fitted.classes, defences: fitted.defences.length === 3 ? [] : fitted.defences });
    setNote(fitted.classes.length ? `Set to the ${fitted.classes.length} gear types your ${character!.cls} wears.` : 'None of the gear on your character was recognised, so nothing changed.');
  }, [asked, fitted]);
  const armour = o.classes.some((c) => WORN.includes(c));
  return <section class="stack"><h2>Gear</h2>
    <div class="stack" style="gap:.4rem"><span class="small muted" id="gear-rares">Rare gear in maps</span><div class="lf-seg" role="group" aria-labelledby="gear-rares">{([['all', 'Show all, highlight my types'], ['mine', 'Show my types only'], ['none', 'Hide all']] as const).map(([k, name]) => <button key={k} aria-pressed={o.rares === k} onClick={() => edit({ rares: k })}>{name}</button>)}</div></div>
    <h3>My gear types</h3>
    <div class="lf-types">{KINDS.map(([kind, list]) => <div key={kind} role="group" aria-label={kind}><span class="small muted">{kind}</span><div class="chips">{list.map((c) => <button key={c} aria-pressed={o.classes.includes(c)} onClick={() => { edit({ classes: toggle(o.classes, c) }); setNote(''); }}>{c}</button>)}</div></div>)}</div>
    {character ? <div class="row"><button onClick={() => { setNote(''); setWant(true); setAsked(asked + 1); }}>Match my {character.cls}</button>{want && !data && !error && <span class="small muted">Loading gear names…</span>}</div> : character === null && <p class="small muted"><a href={url('/character')}>Connect a character</a> to pick these from what it wears.</p>}
    {error && <p class="error small" role="alert">{error}</p>}{note && <p class="small" role="status">{note}</p>}
    {o.rares === 'mine' && !o.classes.length && <p class="notice">Choose at least one type. Until then every rare is shown.</p>}
    <div class="stack" style="gap:.5rem"><p class="small muted" id="gear-defences">Defences I wear, for helmets, body armour, gloves and boots</p><div class="chips" role="group" aria-labelledby="gear-defences">{DEFENCES.map(([d, name]) => <button key={d} aria-pressed={o.defences.includes(d)} onClick={() => edit({ defences: toggle(o.defences, d) })}>{name}</button>)}</div>
      <p class="small muted">{!o.defences.length ? 'None chosen, so every defence counts as yours.' : !armour ? 'Choose one of those four gear types above for this to matter.' : `Pieces with ${DEFENCES.filter(([d]) => !o.defences.includes(d)).map(([, n]) => n.toLowerCase()).join(' or ') || 'any defence'} ${o.defences.length === 3 ? 'count' : 'do not count'} as yours.`}</p></div>
    <h3>What else to keep</h3>
    <div class="row"><label class="field">Keep bases from item level<NumberInput min={0} max={100} style="width:8.5rem" value={o.craft} set={(n) => edit({ craft: Math.round(n) })} /></label>
      <label class="field">Keep any unidentified rare from<select value={o.rareTier} onChange={(e) => edit({ rareTier: Number(e.currentTarget.value) })}><option value="0">Off</option>{[2, 3, 4, 5].map((n) => <option key={n} value={n}>Tier {n}</option>)}</select></label></div>
    <p class="small muted">Bases are normal and magic items of your types, kept to craft on. 0 turns that off. The tier is the number the game shows on an unidentified item.</p>
    <Tick o={o} edit={edit} k="magic">Show normal and magic gear</Tick><Tick o={o} edit={edit} k="crafted">Show gear with 10% quality or two sockets, to salvage</Tick>
    <Tick o={o} edit={edit} k="flasks">Show flasks and charms</Tick><Tick o={o} edit={edit} k="outgrown">Hide flasks too small for the area, also while levelling</Tick></section>;
}

const hex = (c: string) => '#' + c.split(' ').map((n) => Number(n).toString(16).padStart(2, '0')).join('');
const unhex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
const asLook = (lines: string[]) => Object.fromEntries(lines.map((l) => { const at = l.indexOf(' '); return [l.slice(0, at), l.slice(at + 1)]; }));
const SAMPLES: Record<LookKey, [string, string]> = { top: ['Divine Orb', 'currency'], high: ['Perfect Jeweller\u2019s Orb', 'currency'], mid: ['Chaos Orb', 'currency'], low: ['Regal Orb', 'currency'], gear: ['Rare Ring', 'rare'], unique: ['Unique Belt', 'unique'], craft: ['Magic Boots, item level 82', 'magic'] };

export function Looks({ o, edit }: Part) {
  const [open, setOpen] = useState<LookKey | null>(null);
  const change = (k: LookKey, c: Partial<Look>) => edit({ looks: { ...o.looks, [k]: { ...o.looks[k], ...c } } });
  const reset = (k: LookKey) => { const looks = { ...o.looks }; delete looks[k]; edit({ looks }); };
  return <section class="stack"><h2>Look and sound</h2>
    <div class="lf-styles" role="group" aria-label="Colours">{(Object.keys(STYLE_NAMES) as Style[]).map((s) => <button key={s} aria-pressed={o.style === s} onClick={() => edit({ style: s })}><span>{STYLE_NAMES[s]}</span>
      <span class="lf-pile" aria-hidden="true">{(['top', 'high', 'mid', 'low'] as const).map((k) => <FilterLabel key={k} name={SAMPLES[k][0]} rarity="currency" look={asLook(lookLines({ ...o, style: s }, k))} hidden={false} />)}</span></button>)}</div>
    <div class="stack" style="gap:.4rem"><span class="small muted" id="look-size">Label size</span><div class="lf-seg" role="group" aria-labelledby="look-size">{([[70, 'Smallest'], [85, 'Small'], [100, 'Normal'], [115, 'Large']] as const).map(([n, name]) => <button key={n} aria-pressed={o.scale === n} onClick={() => edit({ scale: n })}>{name}</button>)}</div></div>
    <Tick o={o} edit={edit} k="sound">Play sounds</Tick>
    {o.sound && <label class="field" style="justify-items:start">Volume, {o.volume} of 300<input type="range" min="0" max="300" step="10" value={o.volume} onInput={(e) => edit({ volume: Number(e.currentTarget.value) })} /></label>}
    <Tick o={o} edit={edit} k="beams">Show light beams and map icons</Tick>
    <h3>Each kind of drop</h3>
    <ul class="bare">{(Object.keys(LOOK_NAMES) as LookKey[]).map((k) => { const l = lookOf(o, k), own = !!o.looks[k];
      return <li key={k} class="modline stack" style="gap:.75rem"><div class="lf-look"><div class="lf-kind"><span><FilterLabel name={SAMPLES[k][0]} rarity={SAMPLES[k][1]} look={asLook(lookLines(o, k))} hidden={false} /></span><span>{LOOK_NAMES[k]}{own && <span class="small muted"> · changed</span>}</span></div>
        <button aria-expanded={open === k} aria-label={`${open === k ? 'Done with' : 'Change'} ${LOOK_NAMES[k].toLowerCase()}`} onClick={() => setOpen(open === k ? null : k)}>{open === k ? 'Done' : 'Change'}</button></div>
        {open === k && <div class="row lf-edit">
          {([['text', 'Text'], ['border', 'Border'], ['back', 'Background']] as const).map(([c, name]) => <label key={c} class="field">{name}<input type="color" value={hex(l[c])} onInput={(e) => change(k, { [c]: unhex(e.currentTarget.value) })} /></label>)}
          <label class="field">Size<NumberInput min={12} max={45} style="width:5rem" value={l.size} set={(n) => change(k, { size: Math.round(n) || 12 })} /></label>
          <label class="field">Sound<select value={l.sound} onChange={(e) => change(k, { sound: Number(e.currentTarget.value) })}><option value="0">None</option>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>Sound {i + 1}</option>)}</select></label>
          <label class="field">Beam and icon colour<select value={l.beam} onChange={(e) => change(k, { beam: e.currentTarget.value })}><option value="">No beam</option>{BEAMS.map((b) => <option key={b}>{b}</option>)}</select></label>
          <label class="field">Map icon<select value={l.shape} onChange={(e) => change(k, { shape: e.currentTarget.value })}><option value="">None</option>{SHAPES.map((s) => <option key={s} value={s}>{s === 'UpsideDownHouse' ? 'Upside-down house' : s}</option>)}</select></label>
          {own && <button onClick={() => reset(k)}>Back to the {STYLE_NAMES[o.style].split(',')[0].toLowerCase()} look</button>}</div>}</li>; })}</ul>
    <p class="small muted">The game has 16 alert sounds. This page cannot play them, so try a filter in game to hear your choice.</p></section>;
}

const EXAMPLES: [string, string][] = [
  ['Highlight a base', 'Show # Sapphire rings of any rarity\n\tClass == "Rings"\n\tBaseType == "Sapphire Ring"\n\tSetBorderColor 80 160 255\n\tSetFontSize 40'],
  ['Hide an item', 'Hide # Scrolls of Wisdom in maps\n\tAreaLevel >= 65\n\tBaseType == "Scroll of Wisdom"'],
  ['Corrupted rares', 'Show # Corrupted rare gear\n\tRarity Rare\n\tCorrupted True\n\tSetBorderColor 210 0 0\n\tPlayEffect Red Temp'],
];
/** Rules typed by hand. Problems are found as you type, and the rules are left out until they are fixed. */
export function Rules({ o, edit, names, failed }: Part & { names: Set<string> | null; failed: boolean }) {
  const read = useMemo(() => (o.custom.trim() ? readFilter(o.custom, names) : null), [o.custom, names]);
  return <section class="stack"><h2>Your own rules</h2>
    <p>Write rules in the game's own filter language. They go first in the file, so they win over everything else on this page.</p>
    <label class="field">Rules<textarea rows={12} spellcheck={false} class="lf-code" value={o.custom} onInput={(e) => edit({ custom: e.currentTarget.value })} placeholder={EXAMPLES[0][1]} /></label>
    <div class="row" style="align-items:center"><span class="small muted">Add an example:</span><div class="chips">{EXAMPLES.map(([name, text]) => <button key={name} onClick={() => edit({ custom: (o.custom.trim() ? o.custom.trimEnd() + '\n\n' : '') + text + '\n' })}>{name}</button>)}</div></div>
    <div aria-live="polite" class="stack">{read && (read.problems.length ? <><p class="notice">{read.problems.length === 1 ? 'One line needs' : `${read.problems.length} lines need`} fixing. Your rules are left out of the filter until then, so it still loads in game.</p>
      <ul class="bare">{read.problems.slice(0, 12).map((x, i) => <li key={i} class="modline"><strong>Line {x.line}</strong> <code class="lf-line">{o.custom.split('\n')[x.line - 1]?.trim()}</code><div>{x.text}</div></li>)}</ul></>
      : <p class="small">{read.blocks.length} {read.blocks.length === 1 ? 'rule' : 'rules'} added. No mistakes found.{!names && (failed ? ' Item names could not be checked because the list did not load.' : ' Checking item names…')}</p>)}</div>
    <p class="small muted">The <a href={url('/filter-check')}>filter check</a> lists the same mistakes for any filter file. The game's rules are described on its <a href="https://www.pathofexile.com/item-filter/about" rel="noopener">item filter page</a>.</p></section>;
}
/** Own rules that are safe to put in a filter: empty when a line would stop it loading. */
export const safeRules = (custom: string, names: Set<string> | null) => (custom.trim() && !readFilter(custom, names).problems.length ? custom : '');

interface Kept { name: string; o: FilterOptions }
export function Keep({ o, replace }: { o: FilterOptions; replace: (o: FilterOptions, note: string) => void }) {
  const [list, setList] = useStored<Kept[]>('filter-saved', []), [name, setName] = useState(''), [note, setNote] = useState('');
  const kept = Array.isArray(list) ? list.filter((k) => k && typeof k.name === 'string') : [];
  const add = (e: Event) => { e.preventDefault(); const n = name.trim(); if (!n) return; setList([...kept.filter((k) => k.name !== n), { name: n, o }]); setName(''); setNote(`Saved as ${n}.`); };
  const link = async () => setNote((await copy(`${location.origin}${url('/filter')}#f=${encodeFilter(o)}`)) ? 'Link copied. It carries these settings, not a price list: whoever opens it gets a filter from the prices of the day.' : 'Copying was blocked by the browser.');
  return <section class="stack"><h2>Save and share</h2>
    <p>This page remembers your settings in this browser. Save extra copies under a name, for another character or a stricter filter for later.</p>
    <form class="row" onSubmit={add}><label class="field" style="flex:1 1 12rem">Name for these settings<input value={name} maxLength={40} onInput={(e) => setName(e.currentTarget.value)} /></label><button disabled={!name.trim()}>Save a copy</button></form>
    {kept.length > 0 && <ul class="bare">{kept.map((k) => <li key={k.name} class="modline row" style="align-items:center;justify-content:space-between"><span>{k.name}<span class="small muted"> · {PRESETS[tidyFilter(k.o).preset].name}</span></span>
      <span class="row"><button onClick={() => { replace(tidyFilter(k.o), `Now using ${k.name}.`); setNote(''); }}>Use</button><button aria-label={`Delete ${k.name}`} onClick={() => { setList(kept.filter((x) => x !== k)); setNote(`${k.name} deleted.`); }}>Delete</button></span></li>)}</ul>}
    <h3>Share</h3>
    <div class="row"><button onClick={link}>Copy a link to these settings</button><button onClick={() => { if (confirm('Start again with a new filter? Saved copies stay.')) replace(tidyFilter({}), 'Started again.'); }}>Start again</button></div>
    {note && <p class="small" role="status">{note}</p>}
    <p class="small muted">Saved copies are part of your <a href={url('/backup')}>backup</a>. A link needs no account.</p></section>;
}
/** How many of the traded items changed step, for the note about a filter in use. */
export const Moves = ({ list }: { list: { n: string; from: Tier; to: Tier; up: boolean }[] }) => <details><summary>{list.length} {list.length === 1 ? 'item has' : 'items have'} moved since your last download</summary>
  <ul class="bare small">{list.slice(0, 30).map((c) => <li key={c.n} class="modline">{c.n}: {TIER_NAMES[c.from].toLowerCase()} to <strong>{TIER_NAMES[c.to].toLowerCase()}</strong></li>)}{list.length > 30 && <li class="modline muted">And {list.length - 30} more.</li>}</ul></details>;
