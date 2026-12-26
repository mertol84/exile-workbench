import '../styles/modifiers.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import game from '../data/game.json';
import { arrival, fit, take, type ToCrafting } from '../lib/handoff';
import { useJson } from '../lib/useJson';
import { limitFor, type Family, type ItemClass } from '../lib/mods';
import { NumberInput } from './Shared';

type Affix = Family['affix'];
const AFFIXES: Affix[] = ['prefix', 'suffix'];
const NAMES = { prefix: 'Prefixes', suffix: 'Suffixes' };
const flat = (t: string) => t.replace(/\n/g, ', ');

/** Every base in a file with the group that says what it can roll, by name. */
export const basesOf = (data?: ItemClass) => (data?.groups.flatMap((g, i) => g.bases.map((n) => ({ n, i }))) ?? []).sort((a, b) => a.n.localeCompare(b.n));
/** The base reads as the subject's name, and is also how it is changed. */
export function BaseName({ file, base, bases, failed, setFile, setBase }: { file: string; base?: string; bases: { n: string; i: number }[]; failed: boolean; setFile: (f: string) => void; setBase: (b: string) => void }) {
  return <div class="mf-name">
    <label><span class="sr">Item type</span><select class="title asc" value={file} onChange={(e) => setFile(e.currentTarget.value)}>{game.itemClasses.map((c) => <option key={c.file} value={c.file}>{c.name}</option>)}</select></label>
    <label><span class="sr">Base</span><select class="title" value={base ?? ''} disabled={!bases.length} onChange={(e) => setBase(e.currentTarget.value)}>
      {bases.length ? bases.map((b) => <option key={b.n + b.i}>{b.n}</option>) : <option value="">{failed ? 'Not loaded' : 'Loading…'}</option>}</select></label>
  </div>;
}
/** One block per tier, lowest first, dashed when the item level is too low. Drawn like the ones in Item check. */
export const TierBar = ({ of, at, open }: { of: number; at: number; open: number }) => <div class="tiers" aria-hidden="true">
  {Array.from({ length: of }, (_, n) => <span key={n} class={n >= open ? 'shut' : n < at ? 'on' : undefined} />)}</div>;

interface Bench { mods: ItemClass['mods']; level: number; item: string[]; full: Record<Affix, boolean>; setItem: (ids: string[]) => void }

function Row({ family, mods, level, item, full, setItem }: Bench & { family: Family }) {
  const { tiers, affix } = family, open = tiers.filter((id) => mods[id].l <= level), mine = item.find((id) => tiers.includes(id));
  const shown = mine ?? open.at(-1) ?? tiers[0], others = item.filter((id) => id !== mine);
  const clash = (id: string) => others.find((o) => mods[o].g.some((g) => mods[id].g.includes(g)));
  const blocked = (id: string) => mods[id].l > level || (!mine && full[affix]) || !!clash(id);
  const put = (id: string) => setItem(mine ? item.map((x) => (x === mine ? id : x)) : [...item, id]);
  const place = (id: string) => tiers.length - tiers.indexOf(id), rival = open.length && !mine ? clash(shown) : undefined;
  const facts = !open.length && !mine ? `Needs item level ${mods[shown].l}` : tiers.length > 1 ? `Tier ${place(shown)} of ${tiers.length}, item level ${mods[shown].l}` : `Item level ${mods[shown].l}`;
  return <li class={mine ? 'modline mf-row in' : 'modline mf-row'}>
    <div class="mf-line"><span class={open.length || mine ? 'mf-text' : 'mf-text muted'}>{mods[shown].t}</span>
      {mine ? <button aria-label={`Remove ${flat(mods[mine].t)}`} onClick={() => setItem(others)}>Remove</button>
        : <button disabled={blocked(shown)} aria-label={`Add ${flat(mods[shown].t)}`} onClick={() => put(shown)}>Add</button>}</div>
    {open.length < tiers.length && tiers.length > 1 && <TierBar of={tiers.length} at={tiers.indexOf(shown) + 1} open={open.length} />}
    {rival && <p class="small muted">Cannot go on the same item as {flat(mods[rival].t)}.</p>}
    {tiers.length > 1 ? <details class="mf-tiers"><summary>{facts}<span class="mf-more">All tiers</span></summary>
      <ul class="bare">{[...tiers].reverse().map((id) => <li key={id} class="mf-line">
        <span class={mods[id].l > level ? 'mf-text small muted' : 'mf-text small'}>{mods[id].t}<span class="muted mf-sub">Tier {place(id)}, {mods[id].n && `${mods[id].n}, `}item level {mods[id].l}</span></span>
        <button class={id === mine ? 'plain mf-here' : 'plain'} disabled={id !== mine && blocked(id)} aria-disabled={id === mine} aria-label={`${id === mine ? 'On the item:' : mine ? 'Use' : 'Add'} tier ${place(id)}, ${flat(mods[id].t)}`} onClick={() => id !== mine && put(id)}>{id === mine ? 'On the item' : mine ? 'Use' : 'Add'}</button></li>)}</ul></details>
      : <p class="small muted">{facts}</p>}
  </li>;
}

export default function Crafting() {
  const [file, setFile] = useState('rings.json'), [base, setBase] = useState(''), [ilvl, setIlvl] = useState(82), [q, setQ] = useState('');
  const [item, setItem] = useState<string[]>([]), [side, setSide] = useState<Affix>('prefix');
  const [sent, setSent] = useState<ToCrafting | null>(null), [note, setNote] = useState('');
  /** Removing a modifier here takes its button away, so the keyboard stays on the item. */
  const sheet = useRef<HTMLElement>(null), stay = () => sheet.current?.focus({ preventScroll: true });
  const { data, error } = useJson<ItemClass>(`/data/mods/${file}`);
  const bases = useMemo(() => basesOf(data), [data]);
  const current = bases.find((b) => b.n === base) ?? bases[0];
  const group = data && current ? data.groups[current.i] : undefined;
  const limit = limitFor(file), mods = data?.mods ?? {};
  const on = (affix: Affix) => item.filter((id) => group?.families.find((f) => f.tiers.includes(id))?.affix === affix);
  const full = { prefix: limit !== null && on('prefix').length >= limit, suffix: limit !== null && on('suffix').length >= limit };
  const reset = (f: () => void) => { f(); setItem([]); setSent(null); setNote(''); };
  useEffect(() => {
    const from = take('crafting');
    if (from) { setFile(from.file); setBase(from.base); if (from.level) setIlvl(from.level); setSent(from); }
  }, []);
  // An item from Item check waits for its data, then goes through the same limits as adding by hand.
  useEffect(() => {
    if (!sent || !group) return;
    const ids = fit(sent.ids, group, mods, ilvl, limit);
    setItem(ids); setNote(arrival(sent, ids.length)); setSent(null);
  }, [sent, group]);
  const query = q.trim().toLowerCase(), needs = Math.max(0, ...item.map((id) => mods[id]?.l ?? 1));
  const found = (affix: Affix) => group?.families.filter((f) => f.affix === affix && f.tiers.some((id) => mods[id].t.toLowerCase().includes(query))) ?? [];
  const lists = { prefix: found('prefix'), suffix: found('suffix') };
  const tally = (affix: Affix) => (limit === null ? `${on(affix).length} added` : `${on(affix).length} of ${limit}`);
  const other = side === 'prefix' ? 'suffix' : 'prefix';
  return (
    <div class="mf-bench">
      <section class="panel stack mf-sheet" ref={sheet} tabIndex={-1} aria-label="Your item">
        {note && <div class="notice sent mf-note" role="status"><p>{note}</p><button onClick={() => reset(() => { setFile('rings.json'); setBase(''); setIlvl(82); stay(); })}>Clear item</button></div>}
        <BaseName file={file} base={current?.n} bases={bases} failed={!!error} setFile={(f) => reset(() => { setFile(f); setBase(''); })} setBase={(b) => reset(() => setBase(b))} />
        <label class="mf-level">Item level<NumberInput min={0} max={100} value={ilvl} set={(n) => setIlvl(Math.round(n))} /></label>
        {AFFIXES.map((affix) => <div key={affix}><h2 class="mf-count">{NAMES[affix]} <span>{tally(affix)}</span></h2>
          {on(affix).length > 0 && <ul class="bare mf-slots">{on(affix).map((id) => <li key={id} class={`mf-line mf-slot ${affix}`}><span class="mf-text">{mods[id].t}</span><button class="plain" aria-label={`Remove ${flat(mods[id].t)}`} onClick={() => { setItem(item.filter((x) => x !== id)); stay(); }}>Remove</button></li>)}</ul>}
          {limit !== null && !full[affix] && <div class="mf-open" aria-hidden="true">{Array.from({ length: limit - on(affix).length }, (_, i) => <span key={i}>Open</span>)}</div>}</div>)}
        <div role="status">{item.length ? <p class={needs > ilvl ? 'mf-warn' : undefined}>This item needs <strong>item level {needs}</strong>{needs > ilvl ? `, above the ${ilvl} you set.` : '.'}</p>
          : group && <p class="small muted">Add modifiers from the list to plan the item you want.</p>}</div>
        {item.length > 0 && !note && <button class="mf-clear" onClick={() => { setItem([]); stay(); }}>Clear modifiers</button>}
      </section>
      <div class="stack">
        <div class="mf-bar">
          <label class="field">Find a modifier<input type="search" placeholder="For example, resistance" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          <div class="group mf-switch" role="group" aria-label="Kind of modifier">{AFFIXES.map((a) => <button key={a} aria-pressed={side === a} onClick={() => setSide(a)}>{NAMES[a]} <span class="small">{tally(a)}</span></button>)}</div>
        </div>
        {error && <p class="error" role="alert">{error}</p>}
        {!data && !error && <p class="muted">Loading modifiers…</p>}
        {group && <div class="mf-pools">{AFFIXES.map((affix) => <section key={affix} class={side === affix ? undefined : 'mf-off'}>
          <h2 class={`mf-pool ${affix}`}>{NAMES[affix]}</h2>
          {full[affix] && <p class="small muted">All {limit} are taken. Remove one to add another.</p>}
          {lists[affix].length ? <ul class="bare">{lists[affix].map((f) => <Row key={file + f.tiers[0]} family={f} mods={mods} level={ilvl} item={item} full={full} setItem={setItem} />)}</ul>
            : <p class="muted">{query ? `No ${affix}es match.` : `This base has no ${affix}es.`}{affix === side && query && lists[other].length > 0 && <span class="mf-phone"> {lists[other].length} {lists[other].length === 1 ? `${other} does` : `${other}es do`}.</span>}</p>}</section>)}</div>}
        <p class="small muted">Chances are not shown because the game does not publish how often each modifier rolls. Essence, desecrated and corrupted modifiers are not listed.</p>
      </div>
    </div>
  );
}
