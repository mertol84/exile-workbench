import { useEffect, useMemo, useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { copy, useStored } from '../lib/store';
import { buildFilter, changes, decodeFilter, freshFilter, PRESETS, rank, steps, tally, tidyFilter, usePreset, type FilterOptions, type Preset, type PriceStep, type Tier } from '../lib/filter';
import { judge, readFilter, type Block, type Facts } from '../lib/filterRead';
import { useJson } from '../lib/useJson';
import { url } from '../lib/url';
import FilterLabel from './FilterLabel';
import { Gear, Items, Keep, Looks, Moves, Rules, safeRules } from './FilterParts';
import { LeaguePicker, NumberInput, PriceStatus } from './Shared';

const loot = (name: string, cls: string, more: Partial<Facts> = {}): [string, Facts] => [name, { cls, base: name.replace(/^[\d,]+ × /, ''), rarity: 'currency', area: 78, level: 78, quality: 0, sockets: 0, stack: 1, waystone: 0, gem: 0, corrupted: false, twice: false, mirrored: false, identified: true, armour: 0, evasion: 0, shield: 0, tier: 0, ...more }];
const gear = (name: string, cls: string, rarity: string, more: Partial<Facts> = {}) => loot(name, cls, { rarity, ...more });
const PILE = [
  loot('Divine Orb', 'Stackable Currency'), loot('Exalted Orb', 'Stackable Currency'), loot('Chaos Orb', 'Stackable Currency'), loot('Orb of Augmentation', 'Stackable Currency'), loot('10 × Orb of Augmentation', 'Stackable Currency', { stack: 10 }), loot('Iron Rune', 'Augment'),
  loot('Omen of Whittling', 'Omen'), loot('Uncut Skill Gem (Level 19)', 'Uncut Skill Gems', { gem: 19 }), loot('Uncut Skill Gem (Level 7)', 'Uncut Skill Gems', { gem: 7 }), loot('1,250 × Gold', 'Stackable Currency', { base: 'Gold', stack: 1250 }), loot('60 × Gold', 'Stackable Currency', { base: 'Gold', stack: 60 }),
  gear('Waystone (Tier 15)', 'Waystones', 'magic', { waystone: 15 }), gear('Waystone (Tier 5)', 'Waystones', 'normal', { waystone: 5 }), gear('Unique Belt', 'Belts', 'unique'), gear('Rare Ring', 'Rings', 'rare'),
  gear('Rare Helmet, armour', 'Helmets', 'rare', { armour: 200 }), gear('Rare Helmet, energy shield', 'Helmets', 'rare', { shield: 80 }), gear('Rare Bow', 'Bows', 'rare'), gear('Unidentified Rare Bow, tier 4', 'Bows', 'rare', { identified: false, tier: 4 }),
  gear('Magic Boots, evasion', 'Boots', 'magic', { evasion: 150 }), gear('Magic Ring, item level 82', 'Rings', 'magic', { level: 82 }), gear('Normal Gloves, 2 sockets', 'Gloves', 'normal', { sockets: 2, armour: 90 }), gear('Normal Spear, 3 sockets', 'Spears', 'normal', { sockets: 3 }), gear('Normal Spear', 'Spears', 'normal'),
  gear('Magic Life Flask', 'Life Flasks', 'magic', { base: 'Ultimate Life Flask' }), gear('Lesser Life Flask', 'Life Flasks', 'normal'),
];
const STEPS: [PriceStep, string][] = [['top', 'Worth the most, from'], ['high', 'High value, from'], ['mid', 'Medium value, from'], ['floor', 'Hide below']];
const TABS = [['basics', 'Basics'], ['items', 'Items'], ['gear', 'Gear'], ['look', 'Look'], ['rules', 'Own rules'], ['keep', 'Save and share']] as const;
type Tab = typeof TABS[number][0];
interface Last { when: number; league: string; tiers: Record<string, Tier> }
const SAYS: Record<string, (v: string) => string> = { PlayAlertSound: (v) => `plays sound ${v.split(' ')[0]}`, PlayEffect: (v) => `${v.split(' ')[0].toLowerCase()} light beam`, MinimapIcon: (v) => `${v.split(' ').slice(1).join(' ').toLowerCase()} on the map` };
const why = (b: Block | null) => (b ? `${b.type === 'Hide' ? 'Hidden' : 'Shown'} by the rule “${b.note || `on line ${b.line}`}”` : 'No rule covers it, so the game shows it as usual');

export default function Filter() {
  const p = usePrices(), [saved, setO, ready] = useStored<FilterOptions>('filter', freshFilter()), [last, setLast] = useStored<Last | null>('filter-last', null);
  const [area, setArea] = useState(78), [note, setNote] = useState(''), [tab, setTab] = useState<Tab>('basics'), [picked, setPicked] = useState(''), [offer, setOffer] = useState<FilterOptions | null>(null), [said, setSaid] = useState('');
  const o = useMemo(() => tidyFilter(saved), [saved]);
  const { data: nameList, error: namesFailed } = useJson<string[]>(o.custom.trim() || tab === 'rules' ? '/data/names.json' : null), names = useMemo(() => (nameList ? new Set(nameList) : null), [nameList]);
  useEffect(() => { const m = location.hash.match(/^#f=([\w-]+)$/), shared = m && decodeFilter(m[1]); if (shared) setOffer(shared); }, []);
  const edit = (c: Partial<FilterOptions>) => { setO({ ...o, ...c }); setNote(''); };
  const replace = (next: FilterOptions, message: string) => { setO(next); setSaid(message); setNote(''); };
  const ranked = useMemo(() => (p.data ? rank(p.data.items, o, p.data.divine) : []), [p.data, o]);
  const when = p.index ? new Date(p.index.updated * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
  // Own rules with a mistake are left out, so the file always loads in game.
  const text = useMemo(() => (p.data && p.index ? buildFilter(p.data.items, { ...o, custom: safeRules(o.custom, names) }, p.data.divine, { league: p.league, when }) : ''), [p.data, p.index, p.league, o, names]);
  const blocks = useMemo(() => readFilter(text).blocks, [text]);
  if (!ready) return <p class="muted">Loading your filter…</p>;
  const at = steps(o, p.data?.divine ?? null), file = `Exile Workbench ${PRESETS[o.preset].name}.filter`, counts = tally(ranked);
  const moved = last && last.league === p.league && ranked.length ? changes(last.tiers, ranked) : [];
  const remember = () => setLast({ when: Date.now(), league: p.league, tiers: Object.fromEntries(ranked.map((r) => [r.n, r.tier])) });
  const download = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); link.download = file; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    remember(); setNote('Filter created. Move it to the folder below.');
  };
  const test = () => { try { sessionStorage.setItem('filter-text', text); } catch { /* storage blocked: the page opens empty */ } location.href = url('/filter-check'); };
  const take = () => { if (!offer) return; setO(offer); setOffer(null); setSaid('Now using the filter from the link.'); history.replaceState(null, '', location.pathname + location.search); };
  const pile = PILE.map(([name, f]) => ({ name, f, v: judge(blocks, { ...f, area }) })), chosen = pile.find((x) => x.name === picked);
  const extras = chosen ? Object.entries(chosen.v.look).flatMap(([k, v]) => (SAYS[k] ? [SAYS[k](v)] : [])) : [];
  return (
    <div class="split">
      <div class="stack" style="gap:2rem">
        {offer && <div class="notice stack" role="status"><p><strong>This link carries a filter:</strong> {PRESETS[offer.preset].name}{Object.keys(offer.tiers).length > 0 && `, with ${Object.keys(offer.tiers).length === 1 ? 'one item' : `${Object.keys(offer.tiers).length} items`} moved by hand`}{offer.custom.trim() && ', with its own rules'}. Using it replaces the settings on this page. Save a copy of yours first under Save and share if you want to keep them.</p>
          <div class="row"><button class="main" onClick={take}>Use the filter from the link</button><button onClick={() => { setOffer(null); history.replaceState(null, '', location.pathname + location.search); }}>Keep mine</button></div></div>}
        <div class="chips" role="group" aria-label="Parts of the filter">{TABS.map(([k, name]) => <button key={k} aria-pressed={tab === k} onClick={() => { setTab(k); setSaid(''); }}>{name}</button>)}</div>
        {said && <p role="status">{said}</p>}
        {tab === 'basics' && <>
          <section class="stack"><h2>How much to hide</h2>
            <div class="chips">{(Object.keys(PRESETS) as Preset[]).map((k) => <button key={k} aria-pressed={o.preset === k} onClick={() => { setO(usePreset(o, k)); setNote(''); }}>{PRESETS[k].name}</button>)}</div>
            <p>{PRESETS[o.preset].about}</p><p class="small muted">Choosing one resets the prices, gold, waystones and the rare, magic and flask rules. Everything else you set stays.</p></section>
          <section class="stack"><h2>Prices</h2>
            <div class="row"><LeaguePicker p={p} />{STEPS.map(([k, label]) => <label key={k} class="field">{label}<NumberInput min={0} step="any" style="width:8.5rem" value={at[k]} set={(n) => { if (n !== at[k]) edit({ prices: { ...o.prices, [k]: n } }); }} /></label>)}</div>
            <p class="small muted">In Exalted Orbs. A cheap item still shows when its stack is worth enough. The <a href={url('/pickup')}>pickup guide</a> works out what to hide from what you earn.</p>
            <label><input type="checkbox" checked={o.calm} onChange={() => edit({ calm: !o.calm })} /> Rank by the middle price of the last day, so one odd hour does not move an item</label></section>
          <section class="stack"><h2>Gold and waystones</h2>
            <div class="row"><label class="field">Smallest gold pile<NumberInput min={0} style="width:8.5rem" value={o.gold} set={(gold) => edit({ gold: Math.round(gold) })} /></label>
              <label class="field">Lowest waystone tier<NumberInput min={1} max={16} style="width:8.5rem" value={o.waystone} set={(n) => edit({ waystone: Math.max(1, Math.round(n)) })} /></label></div></section>
          <section class="stack"><h2>What else you can set</h2><ul class="bare">{([['items', 'Items', `Move any of the ${ranked.length || ''} traded items to another step, or hide it.`], ['gear', 'Gear', 'Your weapon and armour types, your defences, bases to craft on and flasks.'], ['look', 'Look', 'Colours, label size, sounds, light beams and map icons for each kind of drop.'], ['rules', 'Own rules', 'Rules you write yourself, checked for mistakes as you type.'], ['keep', 'Save and share', 'Named copies for other characters, and a link to send to a friend.']] as const)
            .map(([k, name, about]) => <li key={k} class="modline"><button class="plain" onClick={() => { setTab(k); scrollTo({ top: 0 }); }}><strong>{name}</strong></button><div class="small muted">{about}</div></li>)}</ul></section>
        </>}
        {tab === 'items' && (ranked.length ? <Items o={o} edit={edit} ranked={ranked} p={p} /> : <p class="muted">{p.error ?? 'Loading prices…'}</p>)}
        {tab === 'gear' && <Gear o={o} edit={edit} />}
        {tab === 'look' && <Looks o={o} edit={edit} />}
        {tab === 'rules' && <Rules o={o} edit={edit} names={names} failed={!!namesFailed} />}
        {tab === 'keep' && <Keep o={o} replace={replace} />}
        <PriceStatus p={p} />
      </div>
      <aside class="panel stack sticky">
        <h2>Preview</h2>
        <label class="field" style="justify-items:start">In an area of level<NumberInput min={1} max={100} style="width:6rem" value={area} set={(n) => setArea(Math.max(1, n))} /></label>
        {text ? <div class="pile">{pile.map(({ name, f, v }) => <FilterLabel key={name} name={name} rarity={f.rarity} look={v.look} hidden={v.hit?.type === 'Hide'} picked={picked === name} pick={() => setPicked(picked === name ? '' : name)} />)}</div> : <p class="muted">{p.error ?? 'Loading prices…'}</p>}
        <p class="small" aria-live="polite">{chosen ? <><strong>{chosen.name}.</strong> {why(chosen.v.hit)}{extras.length > 0 && `: ${extras.join(', ')}`}.</> : <span class="muted">Crossed out items are hidden. Choose an item to see the rule behind it.</span>}</p>
        {ranked.length > 0 && <p class="small muted">Of {ranked.length} traded items, {counts.hide} are hidden in maps and {counts.top + counts.high} stand out as valuable. {blocks.length} rules.</p>}
        {moved.length > 0 && <Moves list={moved} />}
        {o.custom.trim() && !safeRules(o.custom, names) && <p class="notice small">Your own rules have a mistake and are left out. <button class="plain" onClick={() => setTab('rules')}>See what to fix</button></p>}
        <div class="row"><button class="main" disabled={!text} onClick={download}>Download filter</button><button disabled={!text} onClick={async () => { const ok = await copy(text); if (ok) remember(); setNote(ok ? 'Filter text copied.' : 'Copying was blocked. Download the filter instead.'); }}>Copy text</button><button disabled={!text} onClick={test}>Test an item</button></div>
        {note && <p class="small" role="status">{note}</p>}
        <details><summary style="font:inherit">How to use it in game</summary><ol class="steps small"><li>Move the file to <code>Documents\My Games\Path of Exile 2</code> on Windows.</li><li>In game, open Options, find the item filter setting and choose the file.</li><li>Come back for a new file as prices change. A downloaded filter does not update itself.</li></ol></details>
      </aside>
    </div>
  );
}
