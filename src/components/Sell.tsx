import '../styles/items.css';
import { useEffect, useMemo, useState } from 'preact/hooks';
import game from '../data/game.json';
import { checkItem, type Found } from '../lib/check';
import { filesFor, groupFor, parseItem, type Item } from '../lib/item';
import type { ItemClass } from '../lib/mods';
import { usePrices } from '../lib/prices';
import { canJudge, judge, splitItems, tradeLink, type Best, type Call, type Filter, type Part, type TradeStats } from '../lib/sell';
import { useStored } from '../lib/store';
import { url } from '../lib/url';
import { useJson } from '../lib/useJson';
import { PasteBox } from './Dps';
import { LeaguePicker } from './Shared';

const SAMPLE = `Item Class: Gloves
Rarity: Rare
Blood Mitts
Sirenscale Gloves
--------
Energy Shield: 187 (augmented)
--------
Item Level: 82
--------
{ Prefix Modifier "Incandescent" (Tier: 1) — Energy Shield }
+48(44-49) to maximum Energy Shield
{ Prefix Modifier "Virile" (Tier: 2) — Life }
+112(100-119) to maximum Life
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+33(31-35)% to Fire Resistance
{ Suffix Modifier "of Destruction" (Tier: 1) — Damage, Critical }
25(25-26)% increased Critical Damage Bonus`;
const CALLS: Record<Call, { title: string; tone: string; next: string }> = {
  sell: { title: 'Sell it', tone: 'strong', next: 'It has what buyers pay for. Look at similar listings to choose your price.' },
  check: { title: 'Check the price', tone: '', next: 'It has something buyers want, but not clearly enough to be sure. Similar listings settle it.' },
  skip: { title: 'Not worth listing', tone: '', next: 'It has too little of what buyers pay for.' },
};
const tidy = (t: string) => t.replace(/\n/g, ', ');
/** The tier, Item check's grade, and how common the modifier is in build guides. */
const facts = (g: Part) => [g.tier && `tier ${g.tier}`, g.level, g.share && `on this slot in ${g.share}% of build guides`].filter(Boolean).join(', ');

interface Shown { raw: string; item?: Item; error?: string }
function readAll(text: string): Shown[] {
  if (!text.trim()) return [];
  const parts = splitItems(text);
  return (parts.length ? parts : [text]).map((raw) => { try { return { raw, item: parseItem(raw) }; } catch (e) { return { raw, error: (e as Error).message }; } });
}

function Search({ league, item, file, filters }: { league: string; item: Item; file: string | null; filters: Filter[] }) {
  // Only what was changed by hand is kept, so the search starts from the suggested lines.
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const now = filters.map((f) => ({ ...f, on: changed[f.key] ?? f.on })), none = item.rarity !== 'unique' && !now.some((f) => f.on);
  return <section class="stack sell-search">
    <h3>Similar items on trade</h3>
    {filters.length > 0 && <fieldset><legend class="small muted">Search for items with</legend>{now.map((f) => <label key={f.key}>
      <input type="checkbox" checked={f.on} onChange={(e) => { const on = e.currentTarget.checked; setChanged((c) => ({ ...c, [f.key]: on })); }} /><span>{tidy(f.label)}</span></label>)}</fieldset>}
    {none ? <p class="muted small">{filters.length ? 'Tick at least one line to search for.' : 'Nothing on this item can be searched for on the trade site.'}</p>
      : !league ? <p class="muted small">Choose a league to search in.</p>
      : <><p><a class="button main" href={tradeLink(league, item, file, now)} target="_blank" rel="noopener">Open trade search</a></p>
        <p class="small muted">{filters.length ? 'Too few results? Untick a line here. ' : ''}Opens the official trade site in a new tab, cheapest first. You may need to sign in there. Your own listings can show up too, and prices are what sellers ask, not what buyers paid.</p></>}
  </section>;
}

function Result({ raw, item, league, best, stats, failed }: { raw: string; item: Item; league: string; best?: Record<string, Best>; stats?: TradeStats; failed: boolean }) {
  const [found, setFound] = useState<Found>(null), judged = item.rarity === 'rare' || item.rarity === 'magic';
  useEffect(() => {
    let live = true;
    if (judged) (async () => {
      for (const file of filesFor(item, game.itemClasses)) {
        if (!canJudge(file)) continue;
        const r = await fetch(url(`/data/mods/${file}`));
        if (!r.ok) throw new Error();
        const data: ItemClass = await r.json(), hit = groupFor(item, data);
        if (hit) return { file, data, ...hit };
      }
      return 'none' as const;
    })().then((f) => live && setFound(f), () => live && setFound('failed'));
    return () => { live = false; };
  }, [item]);
  const known = found && typeof found === 'object' ? found : null;
  const { result, checked } = useMemo(() => {
    const checked = known ? checkItem(item, known) : [];
    return { checked, result: known && best && stats && checked.length ? judge(raw, item, checked, known, best[known.file], stats) : null };
  }, [known, best, stats]);
  const body = () => {
    if (item.rarity === 'unique') return <><p>Every copy of a unique has the same modifiers, so its price depends on the unique itself and on how high it rolled. Compare it with other copies.</p><Search league={league} item={item} file={null} filters={[]} /></>;
    if (!judged) return <p>This item has no modifiers to judge. An unidentified item has to be identified first.</p>;
    if (found === 'failed' || failed) return <p class="error">The data did not load. Check your connection and reload the page.</p>;
    if (found === 'none') return <p>Sell check cannot judge this kind of item. It covers weapons, armour, jewellery, quivers and ordinary jewels.</p>;
    if (known && !checked.length) return <p>No modifiers were found in this text. An unidentified item has to be identified first.</p>;
    if (!result) return <p class="muted">Judging the item…</p>;
    const call = CALLS[result.call];
    return <>
      <div class="stack" style="gap:.3rem"><p class={`judged ${call.tone}`}>{call.title}</p><p>{call.next}{item.rarity === 'magic' && result.call !== 'skip' ? ' Magic items like this are bought to craft on.' : ''}</p></div>
      {!item.advanced && <p class="notice small">Tiers are estimated from the numbers. Copy the item with Ctrl+Alt+C for a surer answer.</p>}
      <div class="sell-why">
        {result.good.length > 0 && <section><h3>What buyers want</h3><ul>{result.good.map((g) => <li key={g.text}>{tidy(g.text)}{facts(g) && <span class="muted"> ({facts(g)})</span>}</li>)}</ul></section>}
        {result.bad.length > 0 && <section class="bad"><h3>What holds it back</h3><ul>{result.bad.map((b) => <li key={b}>{b}</li>)}</ul></section>}
      </div>
      <Search league={league} item={item} file={known!.file} filters={result.filters} /></>;
  };
  return <article class={`panel stack checked rarity-${item.rarity}`}>
    <div class="stack" style="gap:.3rem"><h2 class="name">{item.name}</h2><p class="muted">{[item.base !== item.name && item.base, item.level && `item level ${item.level}`, item.locked && 'corrupted or mirrored'].filter(Boolean).join(', ')}</p></div>
    {body()}
  </article>;
}

export default function Sell() {
  const [text, setText] = useStored('sell-check', ''), p = usePrices(), [typed, setTyped] = useState('');
  const items = useMemo(() => readAll(text), [text]), read = items.some((x) => x.item), wrong = items.filter((x) => x.error);
  const best = useJson<Record<string, Best>>('/data/best-rolls.json'), stats = useJson<TradeStats>('/data/trade-stats.json');
  return <div class={`split flip items-tool${read ? ' item-read' : ''}`}>
    <div class="stack">
      <PasteBox label="Item text" text={text} set={setText} read={read} error={read ? undefined : wrong[0]?.error} sample={SAMPLE} rows={16} hint="Hover an item in game, press Ctrl+Alt+C, and paste it here. You can paste several, one after the other." />
      {p.index ? <LeaguePicker p={p} /> : p.error && <label class="field">League<input value={typed} placeholder="League name, as on the trade site" onInput={(e) => setTyped(e.currentTarget.value)} /></label>}
    </div>
    <div class="stack" style="gap:1.75rem">
      {!items.length && <p class="muted">The verdict, the reasons and a trade search appear here.</p>}
      {read && wrong.length > 0 && <p class="notice">{wrong.length === 1 ? 'One of the items' : `${wrong.length} of the items`} could not be read.</p>}
      {items.map((x, i) => x.item && <Result key={`${i} ${x.raw}`} raw={x.raw} item={x.item} league={p.league || typed.trim()} best={best.data} stats={stats.data} failed={!!(best.error || stats.error)} />)}
      {read && <p class="small muted">This is an estimate and gives no price. It weighs the modifiers buyers usually search for, how many build guides wear them, their tiers, and the item’s defences or damage. Its limits were set on about twenty items whose asking prices were looked up in January 2027, so an unusual item can be worth more than it says.</p>}
    </div>
  </div>;
}
