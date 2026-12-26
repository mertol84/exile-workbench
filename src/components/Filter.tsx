import { useMemo, useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { copy, useStored } from '../lib/store';
import { buildFilter, freshFilter, GEAR, PRESETS, SHARED, steps, usePreset, type FilterOptions, type Preset, type PriceStep } from '../lib/filter';
import { judge, readFilter, type Facts } from '../lib/filterRead';
import { url } from '../lib/url';
import FilterLabel from './FilterLabel';
import { findName, ItemNames, LeaguePicker, NumberInput, PriceStatus } from './Shared';

const loot = (name: string, cls: string, more: Partial<Facts> = {}): [string, Facts] => [name, { cls, base: name.replace(/^\d+ × /, ''), rarity: 'currency', area: 78, level: 78, quality: 0, sockets: 0, stack: 1, waystone: 0, gem: 0, corrupted: false, twice: false, mirrored: false, identified: true, ...more }];
const gear = (name: string, cls: string, rarity: string, more: Partial<Facts> = {}) => loot(name, cls, { rarity, ...more });
const PILE = [
  loot('Divine Orb', 'Stackable Currency'), loot('Exalted Orb', 'Stackable Currency'), loot('Chaos Orb', 'Stackable Currency'), loot('Orb of Augmentation', 'Stackable Currency'), loot('10 × Orb of Augmentation', 'Stackable Currency', { stack: 10 }), loot('Iron Rune', 'Augment'),
  loot('Omen of Whittling', 'Omen'), loot('Uncut Skill Gem (Level 19)', 'Uncut Skill Gems', { gem: 19 }), loot('Uncut Skill Gem (Level 7)', 'Uncut Skill Gems', { gem: 7 }), loot('1,250 × Gold', 'Stackable Currency', { base: 'Gold', stack: 1250 }), loot('60 × Gold', 'Stackable Currency', { base: 'Gold', stack: 60 }),
  gear('Waystone (Tier 15)', 'Waystones', 'magic', { waystone: 15 }), gear('Waystone (Tier 5)', 'Waystones', 'normal', { waystone: 5 }), gear('Unique Belt', 'Belts', 'unique'), gear('Rare Ring', 'Rings', 'rare'), gear('Rare Helmet', 'Helmets', 'rare'), gear('Rare Bow', 'Bows', 'rare'),
  gear('Magic Boots', 'Boots', 'magic'), gear('Normal Gloves, 2 sockets', 'Gloves', 'normal', { sockets: 2 }), gear('Normal Spear', 'Spears', 'normal'), gear('Magic Life Flask', 'Life Flasks', 'magic'),
];
const STEPS: [PriceStep, string][] = [['top', 'Worth the most, from'], ['high', 'High value, from'], ['mid', 'Medium value, from'], ['floor', 'Hide below']];

function Names({ title, names, set, p }: { title: string; names: string[]; set: (n: string[]) => void; p: ReturnType<typeof usePrices> }) {
  const [text, setText] = useState(''), [error, setError] = useState('');
  const add = (e: Event) => {
    e.preventDefault();
    const n = findName(p, text);
    if (!n) return setError('Choose an item from the suggestions.');
    if (SHARED.test(n)) return setError('Uncut support gems are always shown.');
    set(names.includes(n) ? names : [...names, n]); setText(''); setError('');
  };
  return <form class="stack" style="gap:.5rem" onSubmit={add}><div class="row"><label class="field" style="flex:1 1 10rem">{title}<input list="traded" value={text} onInput={(e) => { setText(e.currentTarget.value); setError(''); }} /></label><button disabled={!text.trim()}>Add</button></div>
    {error && <p class="error small" role="alert">{error}</p>}
    {names.length > 0 && <div class="chips">{names.map((n) => <button type="button" key={n} aria-label={`Remove ${n}`} onClick={() => set(names.filter((x) => x !== n))}>{n} ×</button>)}</div>}</form>;
}

export default function Filter() {
  const p = usePrices(), [saved, setO, ready] = useStored<FilterOptions>('filter', freshFilter()), [area, setArea] = useState(78), [note, setNote] = useState('');
  const o = useMemo(() => ({ ...freshFilter(), ...saved, prices: { ...freshFilter().prices, ...saved.prices } }), [saved]);
  const edit = (c: Partial<FilterOptions>) => { setO({ ...o, ...c }); setNote(''); };
  const text = useMemo(() => (p.data && p.index ? buildFilter(p.data.items, o, p.data.divine, { league: p.league, when: new Date(p.index.updated * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' }) : ''), [p.data, p.index, p.league, o]);
  const blocks = useMemo(() => readFilter(text).blocks, [text]);
  if (!ready) return <p class="muted">Loading your filter…</p>;
  const at = steps(o, p.data?.divine ?? null), file = `Exile Workbench ${PRESETS[o.preset].name}.filter`;
  const download = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); link.download = file; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    setNote('Filter created. Move it to the folder below.');
  };
  const test = () => { try { sessionStorage.setItem('filter-text', text); } catch { /* storage blocked: the page opens empty */ } location.href = url('/filter-check'); };
  const tick = (label: string, key: 'magic' | 'flasks' | 'crafted' | 'sound' | 'beams') => <label><input type="checkbox" checked={o[key]} onChange={() => edit({ [key]: !o[key] })} /> {label}</label>;
  return (
    <div class="split"><ItemNames p={p} />
      <div class="stack" style="gap:2.25rem">
        <section class="stack"><h2>How much to hide</h2>
          <div class="chips">{(Object.keys(PRESETS) as Preset[]).map((k) => <button key={k} aria-pressed={o.preset === k} onClick={() => { setO(usePreset(o, k)); setNote(''); }}>{PRESETS[k].name}</button>)}</div>
          <p>{PRESETS[o.preset].about}</p><p class="small muted">Choosing one resets the prices, gold, waystones and gear rules below. Your own lists stay.</p></section>
        <section class="stack"><h2>Prices</h2>
          <div class="row"><LeaguePicker p={p} />{STEPS.map(([k, label]) => <label key={k} class="field">{label}<NumberInput min={0} step="any" style="width:8.5rem" value={at[k]} set={(n) => { if (n !== at[k]) edit({ prices: { ...o.prices, [k]: n } }); }} /></label>)}</div>
          <p class="small muted">In Exalted Orbs. A cheap item still shows when its stack is worth enough. The <a href={url('/pickup')}>pickup guide</a> works out what to hide from what you earn.</p></section>
        <section class="stack"><h2>Gold and waystones</h2>
          <div class="row"><label class="field">Smallest gold pile<NumberInput min={0} style="width:8.5rem" value={o.gold} set={(gold) => edit({ gold: Math.round(gold) })} /></label>
            <label class="field">Lowest waystone tier<NumberInput min={1} max={16} style="width:8.5rem" value={o.waystone} set={(n) => edit({ waystone: Math.max(1, Math.round(n)) })} /></label></div></section>
        <section class="stack"><h2>Gear</h2>
          <label class="field" style="justify-items:start">Rare gear<select value={o.rares} onChange={(e) => edit({ rares: e.currentTarget.value as FilterOptions['rares'] })}><option value="all">Show all, highlight my types</option><option value="mine">Show my types only</option><option value="none">Hide all</option></select></label>
          <div class="stack" style="gap:.5rem"><p class="small muted" id="gear-types">My gear types</p><div class="chips" role="group" aria-labelledby="gear-types">{GEAR.map((c) => <button key={c} aria-pressed={o.classes.includes(c)} onClick={() => edit({ classes: o.classes.includes(c) ? o.classes.filter((x) => x !== c) : [...o.classes, c] })}>{c}</button>)}</div></div>
          {o.rares === 'mine' && !o.classes.length && <p class="notice">Choose at least one type. Until then every rare is shown.</p>}
          {tick('Show normal and magic gear', 'magic')}{tick('Show flasks and charms', 'flasks')}{tick('Show gear with 10% quality or two sockets, to salvage', 'crafted')}</section>
        <section class="stack"><h2>Your own lists</h2><div class="two" style="gap:1.25rem"><Names title="Always show" names={o.show} set={(show) => edit({ show })} p={p} /><Names title="Always hide" names={o.hide} set={(hide) => edit({ hide })} p={p} /></div><p class="small muted">Items you always hide are hidden everywhere, including the campaign.</p></section>
        <section class="stack"><h2>Look and sound</h2>
          <label class="field" style="justify-items:start">Colours<select value={o.style} onChange={(e) => edit({ style: e.currentTarget.value as FilterOptions['style'] })}><option value="classic">Classic</option><option value="clear">Easier to tell apart if you are colour-blind</option></select></label>
          {tick('Play sounds', 'sound')}{tick('Show light beams and map icons', 'beams')}</section>
        <PriceStatus p={p} />
      </div>
      <aside class="panel stack sticky">
        <h2>Preview</h2>
        <label class="field" style="justify-items:start">In an area of level<NumberInput min={1} max={100} style="width:6rem" value={area} set={(n) => setArea(Math.max(1, n))} /></label>
        {text ? <div class="pile">{PILE.map(([name, f]) => { const v = judge(blocks, { ...f, area }); return <FilterLabel key={name} name={name} rarity={f.rarity} look={v.look} hidden={v.hit?.type === 'Hide'} />; })}</div> : <p class="muted">{p.error ?? 'Loading prices…'}</p>}
        <p class="small muted">Crossed out items are hidden. Below area level 65 only your own hide list is.</p>
        <div class="row"><button class="main" disabled={!text} onClick={download}>Download filter</button><button disabled={!text} onClick={async () => setNote((await copy(text)) ? 'Filter text copied.' : 'Copying was blocked. Download the filter instead.')}>Copy text</button><button disabled={!text} onClick={test}>Test an item</button></div>
        {note && <p class="small" role="status">{note}</p>}
        <details><summary style="font:inherit">How to use it in game</summary><ol class="steps small"><li>Move the file to <code>Documents\My Games\Path of Exile 2</code> on Windows.</li><li>In game, open Options, find the item filter setting and choose the file.</li><li>Come back for a new file as prices change. A downloaded filter does not update itself.</li></ol></details>
      </aside>
    </div>
  );
}
