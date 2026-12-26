import '../styles/loot.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { copy, useStored } from '../lib/store';
import { buildFilter, changes, decodeFilter, freshFilter, MAPS, PRESETS, rank, steps, STYLE_NAMES, tally, tidyFilter, usePreset, type FilterOptions, type Preset, type Tier } from '../lib/filter';
import { judge, readFilter, type Block, type Facts } from '../lib/filterRead';
import { useJson } from '../lib/useJson';
import { url } from '../lib/url';
import FilterLabel from './FilterLabel';
import { Gear, Items, Keep, Looks, Moves, Rules, safeRules, Steps } from './FilterParts';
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
const kindOf = (f: Facts) => (f.base === 'Gold' || f.cls === 'Waystones' || f.gem ? 'Gems, gold and waystones' : f.rarity === 'currency' ? 'Currency' : 'Gear and flasks');
const KINDS = ['Currency', 'Gems, gold and waystones', 'Gear and flasks'];
const RARES = { all: 'All rares shown', mine: 'Only rares of your types shown', none: 'Rares hidden' };
/** What every sample drop did before the last edit, to say what that edit changed. */
interface Snap { league: string; area: number; hidden: number; tiers: Record<string, Tier>; drops: Record<string, { gone: boolean; look: string }> }
const listed = (names: string[]) => { const q = names.map((n) => `“${n}”`); return q.length > 3 ? `${q.slice(0, 2).join(', ')} and ${q.length - 2} more` : q.length > 1 ? `${q.slice(0, -1).join(', ')} and ${q.at(-1)}` : q.join(''); };
const TABS = [['basics', 'Basics'], ['items', 'Items'], ['gear', 'Gear'], ['look', 'Look'], ['rules', 'Own rules'], ['keep', 'Save and share']] as const;
type Tab = typeof TABS[number][0];
interface Last { when: number; league: string; tiers: Record<string, Tier> }
const SAYS: Record<string, (v: string) => string> = { PlayAlertSound: (v) => `plays sound ${v.split(' ')[0]}`, PlayEffect: (v) => `${v.split(' ')[0].toLowerCase()} light beam`, MinimapIcon: (v) => `${v.split(' ').slice(1).join(' ').toLowerCase()} on the map` };
const why = (b: Block | null) => (b ? `${b.type === 'Hide' ? 'Hidden' : 'Shown'} by the rule “${b.note || `on line ${b.line}`}”` : 'No rule covers it, so the game shows it as usual');

export default function Filter() {
  const p = usePrices(), [saved, setO, ready] = useStored<FilterOptions>('filter', freshFilter()), [last, setLast] = useStored<Last | null>('filter-last', null);
  const [area, setArea] = useState(78), [note, setNote] = useState(''), [tab, setTab] = useState<Tab>('basics'), [picked, setPicked] = useState(''), [offer, setOffer] = useState<FilterOptions | null>(null), [said, setSaid] = useState('');
  const [before, setBefore] = useState<Snap | null>(null), [peek, setPeek] = useState(false), [got, setGot] = useState(false), now = useRef<Snap | null>(null), touched = useRef(0), parts = useRef<HTMLDivElement>(null);
  const o = useMemo(() => tidyFilter(saved), [saved]);
  const { data: nameList, error: namesFailed } = useJson<string[]>(o.custom.trim() || tab === 'rules' ? '/data/names.json' : null), names = useMemo(() => (nameList ? new Set(nameList) : null), [nameList]);
  useEffect(() => { const m = location.hash.match(/^#f=([\w-]+)$/), shared = m && decodeFilter(m[1]); if (shared) setOffer(shared); }, []);
  /** Typing a number or dragging a colour is one edit, so what it changed is measured from where it began. A whole change always counts alone. */
  const mark = (whole = false) => { if (whole || Date.now() - touched.current > 1500) setBefore(now.current); touched.current = Date.now(); };
  const edit = (c: Partial<FilterOptions>) => { mark(); setO({ ...o, ...c }); setNote(''); };
  const replace = (next: FilterOptions, message: string) => { mark(true); setO(next); setSaid(message); setNote(''); };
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
    remember(); setGot(true); setNote('Filter created. Move it to the folder below.');
  };
  const test = () => { try { sessionStorage.setItem('filter-text', text); } catch { /* storage blocked: the page opens empty */ } location.href = url('/filter-check'); };
  const take = () => { if (!offer) return; mark(true); setO(offer); setOffer(null); setSaid('Now using the filter from the link.'); history.replaceState(null, '', location.pathname + location.search); };
  const pile = PILE.map(([name, f]) => ({ name, f, v: judge(blocks, { ...f, area }) })), chosen = pile.find((x) => x.name === picked);
  const extras = chosen ? Object.entries(chosen.v.look).flatMap(([k, v]) => (SAYS[k] ? [SAYS[k](v)] : [])) : [];
  const snap: Snap = { league: p.league, area, hidden: counts.hide, tiers: Object.fromEntries(ranked.map((r) => [r.n, r.tier])), drops: Object.fromEntries(pile.map((x) => [x.name, { gone: x.v.hit?.type === 'Hide', look: JSON.stringify(x.v.look) }])) };
  if (text) now.current = snap;
  const old = before && before.league === p.league && before.area === area ? before : null;
  const moves = old ? Object.entries(snap.drops).filter(([n, d]) => old.drops[n].gone !== d.gone || (!d.gone && old.drops[n].look !== d.look)).map(([n]) => n) : [];
  const nowGone = moves.filter((n) => snap.drops[n].gone), nowBack = moves.filter((n) => !snap.drops[n].gone && old!.drops[n].gone), restyled = moves.length - nowGone.length - nowBack.length;
  const traded = old ? changes(old.tiers, ranked).map((c) => c.n) : [];
  const effect = old && [nowGone.length && `hides ${listed(nowGone)}`, nowBack.length && `shows ${listed(nowBack)}`, restyled && `changes the look or sound of ${restyled === 1 ? 'one example' : `${restyled} examples`}`, !moves.length && traded.length && `moves ${listed(traded)} to another step`].filter(Boolean).join('; ');
  const hiddenNow = old && old.hidden !== counts.hide ? ` Traded items hidden: ${old.hidden} before, ${counts.hide} now.` : '';
  const goTo = (t: Tab) => { setTab(t); setSaid(''); parts.current?.scrollIntoView(); parts.current?.querySelectorAll('button')[TABS.findIndex(([k]) => k === t)]?.focus({ preventScroll: true }); };
  const own = Object.keys(o.tiers).length;
  const rest: [Tab, string][] = [
    ['items', own ? `${own === 1 ? 'One item' : `${own} items`} moved by you` : `${ranked.length ? `All ${ranked.length}` : 'All'} traded items follow their price`],
    ['gear', `${o.rares === 'mine' && !o.classes.length ? 'All rares shown until you choose a type' : RARES[o.rares]}, ${o.classes.length} gear ${o.classes.length === 1 ? 'type' : 'types'} chosen`],
    ['look', `${STYLE_NAMES[o.style]}. Sounds ${o.sound ? 'on' : 'off'}, light beams ${o.beams ? 'on' : 'off'}`],
    ['rules', !o.custom.trim() ? 'None written' : safeRules(o.custom, names) ? 'In use' : 'Left out until a mistake is fixed'],
  ];
  return (
    <div class="lf">
      <div class="lf-main">
        {offer && <div class="notice stack" role="status"><p><strong>This link carries a filter:</strong> {PRESETS[offer.preset].name}{Object.keys(offer.tiers).length > 0 && `, with ${Object.keys(offer.tiers).length === 1 ? 'one item' : `${Object.keys(offer.tiers).length} items`} moved by hand`}{offer.custom.trim() && ', with its own rules'}. Using it replaces the settings on this page. Save a copy of yours first under Save and share if you want to keep them.</p>
          <div class="row"><button class="main" onClick={take}>Use the filter from the link</button><button onClick={() => { setOffer(null); history.replaceState(null, '', location.pathname + location.search); }}>Keep mine</button></div></div>}
        <section class="panel lf-head" aria-labelledby="lf-name">
          <div class="lf-who"><h2 id="lf-name" class="lf-name">{PRESETS[o.preset].name}</h2><p>{PRESETS[o.preset].about}</p></div>
          <div class="stack" style="gap:.4rem"><span class="small muted" id="lf-level">How much to hide</span>
            <div class="lf-seg" role="group" aria-labelledby="lf-level">{(Object.keys(PRESETS) as Preset[]).map((k) => <button key={k} aria-pressed={o.preset === k} onClick={() => { mark(true); setO(usePreset(o, k)); setNote(''); }}>{PRESETS[k].name}</button>)}</div>
            <p class="small muted">Choosing one resets the prices, gold, waystones and the rare, magic and flask rules. Everything else you set stays.</p></div>
          {o.custom.trim() && !safeRules(o.custom, names) && <p class="lf-warn small">Your own rules have a mistake and are left out. <button class="plain" onClick={() => goTo('rules')}>See what to fix</button></p>}
          <div class="row"><button class="main" disabled={!text} onClick={download}>Download filter</button><button disabled={!text} onClick={async () => { const ok = await copy(text); if (ok) remember(); setNote(ok ? 'Filter text copied.' : 'Copying was blocked. Download the filter instead.'); }}>Copy text</button><button disabled={!text} onClick={test}>Test an item</button></div>
          {note && <p class="small" role="status">{note}</p>}
          <div class="lf-more"><details open={got}><summary>How to use it in game</summary><ol class="steps small"><li>Move <strong>{file}</strong> to <code>Documents\My Games\Path of Exile 2</code> on Windows.</li><li>In game, open Options, find the item filter setting and choose the file.</li><li>Come back for a new file as prices change. A downloaded filter does not update itself.</li></ol></details>
            {moved.length > 0 && <Moves list={moved} />}</div>
        </section>
        <div class="lf-seg lf-parts" ref={parts} role="group" aria-label="Parts of the filter">{TABS.map(([k, name]) => <button key={k} aria-pressed={tab === k} onClick={() => { setTab(k); setSaid(''); }}>{name}</button>)}</div>
        {said && <p role="status">{said}</p>}
        {tab === 'basics' && <>
          <section class="stack"><div class="lf-title"><h2>Prices</h2><LeaguePicker p={p} /></div>
            <p>Each traded item gets the label of the highest step its price reaches.</p>
            <Steps o={o} edit={edit} at={at} ranked={ranked} />
            <p class="small muted">Prices are in Exalted Orbs. A cheap item still shows when its stack is worth enough. The <a href={url('/pickup')}>pickup guide</a> works out what to hide from what you earn.</p>
            <label class="lf-tick"><input type="checkbox" checked={o.calm} onChange={() => edit({ calm: !o.calm })} /> <span>Rank by the middle price of the last day, so one odd hour does not move an item</span></label></section>
          <section class="stack"><h2>Gold and waystones</h2>
            <div class="row"><label class="field">Smallest gold pile<NumberInput min={0} style="width:9rem" value={o.gold} set={(gold) => edit({ gold: Math.round(gold) })} /></label>
              <label class="field">Lowest waystone tier<NumberInput min={1} max={16} style="width:9rem" value={o.waystone} set={(n) => edit({ waystone: Math.max(1, Math.round(n)) })} /></label></div></section>
          <section class="stack" style="gap:.5rem"><h2>The rest of this filter</h2><ul class="bare lf-rest">{rest.map(([k, state]) => { const name = TABS.find(([t]) => t === k)![1];
            return <li key={k}><strong>{name}</strong><span class="muted">{state}</span><button aria-label={`Change ${name.toLowerCase()}`} onClick={() => goTo(k)}>Change</button></li>; })}</ul></section>
        </>}
        {tab === 'items' && (ranked.length ? <Items o={o} edit={edit} ranked={ranked} p={p} /> : <p class="muted">{p.error ?? 'Loading prices…'}</p>)}
        {tab === 'gear' && <Gear o={o} edit={edit} />}
        {tab === 'look' && <Looks o={o} edit={edit} />}
        {tab === 'rules' && <Rules o={o} edit={edit} names={names} failed={!!namesFailed} />}
        {tab === 'keep' && <Keep o={o} replace={replace} />}
        <PriceStatus p={p} />
      </div>
      <aside class={peek ? 'panel lf-ground open' : 'panel lf-ground'} aria-labelledby="lf-ground">
        <div class="lf-top"><h2 id="lf-ground">How drops look</h2>
          <label class="field lf-area">Area level<NumberInput min={1} max={100} style="width:5rem" value={area} set={(n) => setArea(Math.max(1, n))} /></label>
          <button class="lf-peek" aria-expanded={peek} aria-controls="lf-drops" onClick={() => setPeek(!peek)}>{peek ? 'Close' : 'Show drops'}</button></div>
        <p class="small lf-say" aria-live="polite">{chosen ? <><strong>{chosen.name}.</strong> {why(chosen.v.hit)}{extras.length > 0 && `: ${extras.join(', ')}`}.</>
          : old ? <><strong>Your last change</strong> {effect || 'does not affect these examples'}.{hiddenNow}</>
          : <span class="muted">Crossed out names are hidden. Choose a name to see the rule behind it.</span>}</p>
        <div id="lf-drops" class="lf-drops">{text ? KINDS.map((kind) => <div key={kind} role="group" aria-label={kind}><span class="small muted">{kind}</span>
          <div class="lf-pile">{pile.filter((x) => kindOf(x.f) === kind).map(({ name, f, v }) => <FilterLabel key={name} name={name} rarity={f.rarity} look={v.look} hidden={v.hit?.type === 'Hide'} changed={moves.includes(name)} picked={picked === name} pick={() => setPicked(picked === name ? '' : name)} />)}</div></div>) : <p class="muted">{p.error ?? 'Loading prices…'}</p>}</div>
        <p class="small muted lf-sum">{moves.length > 0 && 'Dotted lines mark what your last change did. '}{area < MAPS && `Below area level ${MAPS}, nothing is hidden for its price or type. `}{ranked.length > 0 && `Of ${ranked.length} traded items, ${counts.hide} are hidden in maps and ${counts.top + counts.high} stand out as valuable. ${blocks.length} rules.`}</p>
      </aside>
    </div>
  );
}
