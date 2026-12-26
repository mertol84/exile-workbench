import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { usePrices, type Prices } from '../lib/prices';
import { useStored } from '../lib/store';
import { valueOf, type Counts } from '../lib/economy';
import { hourly } from '../lib/market';
import { findName, ItemNames, LeaguePicker, NumberInput, PriceStatus } from './Shared';
import '../styles/progress.css';

interface Past { name: string; when: number; ms: number; maps: number; profit: number; league: string }
interface Session { name: string; since: number | null; ms: number; maps: number; spent: Counts; found: Counts; other: number }
const fresh = (): Session => ({ name: '', since: null, ms: 0, maps: 0, spent: {}, found: {}, other: 0 });
const clock = (ms: number) => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
const maps = (n: number) => `${n} ${n === 1 ? 'map' : 'maps'}`;

/** Traded items with an amount to step up or down and their value. The savings goal uses it too. */
export function Ledger({ p, title, total, counts, set, empty, children }: { p: Prices; title: string; /** Already worded, with anything the children add. */ total: string; counts: Counts; set: (c: Counts) => void; empty: string; children?: ComponentChildren }) {
  const [name, setName] = useState(''), [error, setError] = useState(''), [said, setSaid] = useState('');
  const input = useRef<HTMLInputElement>(null), rows = Object.entries(counts), { missing } = valueOf(counts, p.prices);
  const add = (e: Event) => {
    e.preventDefault(); input.current?.focus();
    const n = findName(p, name);
    if (!n) { setError('Choose an item from the suggestions. Only items on the currency exchange have prices.'); return; }
    set({ ...counts, [n]: (counts[n] ?? 0) + 1 }); setName(''); setError(''); setSaid(`${n} added.`);
  };
  return <section class="pr-ledger">
    <div class="pr-between"><h2>{title}</h2><p class="pr-sum">{total}</p></div>
    <form onSubmit={add}><label class="field">Item<input ref={input} list="traded" value={name} onInput={(e) => { setName(e.currentTarget.value); setError(''); }} /></label><button disabled={!p.data || !name.trim()}>Add item</button></form>
    <p class="sr" role="status">{said}</p>
    {error && <p class="error small" role="alert">{error}</p>}
    {rows.length ? <ul class="bare">{rows.map(([n, q]) => <li key={n}>
      <span class="pr-item">{n}</span><span class="num">{p.prices.has(n) ? p.money(p.prices.get(n)! * q) : <span class="muted">{p.data ? 'No price' : '…'}</span>}</span>
      <span class="pr-stepper" role="group" aria-label={`Amount of ${n}`}><button type="button" aria-label={`One ${n} less`} disabled={q <= 0} onClick={() => set({ ...counts, [n]: Math.max(0, q - 1) })}>−</button><NumberInput label={`Amount of ${n}`} min={0} step="any" value={q} set={(v) => set({ ...counts, [n]: v })} /><button type="button" aria-label={`One ${n} more`} onClick={() => set({ ...counts, [n]: q + 1 })}>+</button></span>
      <button type="button" class="plain" aria-label={`Remove ${n}`} onClick={() => { const { [n]: _, ...rest } = counts; set(rest); setSaid(`${n} removed.`); input.current?.focus(); }}>Remove</button></li>)}</ul> : <p class="muted">{empty}</p>}
    {p.data && missing.length > 0 && <p class="small error">Not in the total because nobody traded {missing.length === 1 ? 'it' : 'them'} in this league in the latest hour: {missing.join(', ')}.</p>}
    {children}
  </section>;
}

export default function Farming() {
  const p = usePrices();
  const [s, setS, ready] = useStored<Session>('farming', fresh()), [past, setPast] = useStored<Past[]>('farming-past', []);
  const [now, setNow] = useState(Date.now), [best, setBest] = useState(true), [said, setSaid] = useState('');
  const edit = (c: Partial<Session>) => setS((old) => ({ ...old, ...c }));
  useEffect(() => { if (s.since === null) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [s.since]);
  if (!ready) return <p class="muted">Loading your session…</p>;
  const running = s.since !== null, ms = s.ms + (s.since === null ? 0 : Math.max(0, now - s.since));
  const found = valueOf(s.found, p.prices).total + s.other, spent = valueOf(s.spent, p.prices).total, profit = found - spent;
  const perHour = (x: { profit: number; ms: number }) => (x.ms >= 60_000 ? x.profit / (x.ms / 3_600_000) : null);
  const rate = perHour({ profit, ms }), show = (n: number) => (p.data ? p.money(n) : p.error ? 'No prices' : '…');
  const started = ms > 0 || s.maps > 0 || s.other > 0 || Object.keys({ ...s.found, ...s.spent }).length > 0;
  const toggle = () => { const t = Date.now(); if (s.since === null) edit({ since: t }); else edit({ since: null, ms: s.ms + Math.max(0, t - s.since) }); setSaid(running ? 'Timer paused.' : 'Timer running.'); };
  const finish = () => {
    const name = s.name.trim() || 'Unnamed session';
    setPast([{ name, when: Date.now(), ms, maps: s.maps, profit, league: p.league }, ...past].slice(0, 100));
    setS({ ...fresh(), name: s.name }); setSaid(`Saved ${name}, ${rate === null ? `${p.money(profit)} profit` : `${p.money(rate)} an hour`}.`);
  };
  // An Exalted Orb is not worth the same in every league, so only sessions from this one are compared.
  const here = past.filter((x) => x.league === p.league), away = past.filter((x) => x.league !== p.league), usual = hourly(here);
  const ranked = [...here].sort((a, b) => (perHour(b) ?? -Infinity) - (perHour(a) ?? -Infinity)), top = ranked[0] && perHour(ranked[0]);
  const row = (x: Past) => { const r = perHour(x); return <li key={x.when}>
    <div><strong>{x.name}</strong><span class="small muted">{new Date(x.when).toLocaleDateString([], { dateStyle: 'medium' })}{x.league !== p.league && `, ${x.league}`}</span></div>
    <div class="pr-earned"><span class="num">{r === null ? <span class="muted">Under a minute</span> : <><strong class={r < 0 ? 'error' : undefined}>{show(r)}</strong> an hour</>}</span>{x.league === p.league && <span class="bar"><span style={{ width: `${top && top > 0 && r !== null ? Math.max(0, (r / top) * 100) : 0}%` }} /></span>}</div>
    <p class="small muted">{clock(x.ms)}, {maps(x.maps)}, {show(x.profit)} profit</p>
    <button class="plain" aria-label={`Remove ${x.name}`} onClick={() => { if (confirm(`Remove ${x.name}?`)) setPast(past.filter((y) => y !== x)); }}>Remove</button></li>; };
  return (
    <div class="pr-farm"><ItemNames p={p} />
      <section class="pr-board pr-run" aria-label="This session">
        <div class="pr-answer"><h2 class="pr-label">Profit per hour</h2>
          <p class={rate !== null && rate < 0 ? 'pr-figure loss' : 'pr-figure'}>{rate === null ? '–' : show(rate)}</p>
          <p class="muted">{p.error ?? (rate === null ? 'Shown after the first minute on the timer.' : usual !== null ? `Your saved sessions in this league average ${show(usual)}.` : 'Save this session to compare it with later ones.')}</p>
          <dl class="pr-facts"><div><dt>Profit so far</dt><dd class={profit < 0 ? 'error' : undefined}>{show(profit)}</dd></div><div><dt>Per map</dt><dd class={s.maps && profit < 0 ? 'error' : undefined}>{s.maps ? show(profit / s.maps) : 'No maps yet'}</dd></div></dl></div>
        <div class="pr-controls">
          <div><p class="pr-label">{running ? 'Timer running' : ms ? 'Timer paused' : 'Timer'}</p><p class="pr-clock">{clock(ms)}</p><button class={running ? undefined : 'main'} onClick={toggle}>{s.since === null ? (ms ? 'Resume timer' : 'Start timer') : 'Pause timer'}</button></div>
          <div><label class="pr-label" for="maps">Maps finished</label><NumberInput id="maps" min={0} value={s.maps} set={(maps) => edit({ maps })} /><button onClick={() => { edit({ maps: s.maps + 1 }); setSaid(`${maps(s.maps + 1)} finished.`); }}>Add map</button></div></div>
        <div class="pr-end"><label class="field">What you are farming<input maxLength={60} value={s.name} onInput={(e) => edit({ name: e.currentTarget.value })} /></label>
          <button disabled={!started || !p.data} onClick={finish}>Save session</button><button class="plain" disabled={!started} onClick={() => { if (confirm('Discard this session?')) { setS(fresh()); setSaid('Session discarded.'); } }}>Discard</button></div>
        <p class="small muted" role="status">{said || 'The timer keeps running if you close the page. Everything is kept in this browser.'}</p>
      </section>
      <div class="pr-books">
        <Ledger p={p} title="Found" total={show(found)} counts={s.found} set={(found) => edit({ found })} empty="Add currency and other loot as it drops.">
          <label class="field pr-other">Other loot, such as gear you sold (Exalted)<NumberInput min={0} step="any" value={s.other} set={(other) => edit({ other })} /></label></Ledger>
        <Ledger p={p} title="Spent" total={show(spent)} counts={s.spent} set={(spent) => edit({ spent })} empty="Add waystones, tablets or orbs you used up." />
      </div>
      <div class="row pr-prices"><LeaguePicker p={p} /><PriceStatus p={p} /></div>
      {past.length > 0 && <section class="stack pr-past">
        <div class="pr-between"><h2>{here.length > 1 && top && top > 0 ? `${ranked[0].name} earned the most per hour` : 'Saved sessions'}</h2>
          {here.length > 1 && <div class="group" role="group" aria-label="Order"><button aria-pressed={best} onClick={() => setBest(true)}>Best first</button><button aria-pressed={!best} onClick={() => setBest(false)}>Newest first</button></div>}</div>
        {here.length ? <ul class="bare">{(best ? ranked : here).map(row)}</ul> : <p class="muted">None in this league yet.</p>}
        {away.length > 0 && <details><summary>Sessions in other leagues ({away.length})</summary><ul class="bare">{away.map(row)}</ul></details>}
        <p class="small muted">Profit is fixed in Exalted Orbs when you save. Large amounts are shown in Divine Orbs at today's price.</p></section>}
    </div>
  );
}
