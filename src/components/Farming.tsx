import { useEffect, useState } from 'preact/hooks';
import { usePrices } from '../lib/prices';
import { useStored } from '../lib/store';
import { valueOf, type Counts } from '../lib/economy';
import { Basket, ItemNames, LeaguePicker, NumberInput, PriceStatus } from './Shared';

interface Past { name: string; when: number; ms: number; maps: number; profit: number; league: string }
interface Session { name: string; since: number | null; ms: number; maps: number; spent: Counts; found: Counts; other: number }
const fresh = (): Session => ({ name: '', since: null, ms: 0, maps: 0, spent: {}, found: {}, other: 0 });
const clock = (ms: number) => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':'); };

export default function Farming() {
  const p = usePrices();
  const [s, setS, ready] = useStored<Session>('farming', fresh()), [past, setPast] = useStored<Past[]>('farming-past', []);
  const [now, setNow] = useState(Date.now);
  const edit = (c: Partial<Session>) => setS((old) => ({ ...old, ...c }));
  useEffect(() => { if (s.since === null) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [s.since]);
  if (!ready) return <p class="muted">Loading your session…</p>;
  const ms = s.ms + (s.since === null ? 0 : Math.max(0, now - s.since));
  const profit = valueOf(s.found, p.prices).total + s.other - valueOf(s.spent, p.prices).total;
  const rate = (value: number, time: number) => (time >= 60_000 ? p.money(value / (time / 3_600_000)) : 'n/a');
  const started = ms > 0 || s.maps > 0 || s.other > 0 || Object.keys({ ...s.found, ...s.spent }).length > 0;
  const finish = () => {
    setPast([{ name: s.name.trim() || 'Unnamed session', when: Date.now(), ms, maps: s.maps, profit, league: p.league }, ...past].slice(0, 100));
    setS({ ...fresh(), name: s.name });
  };
  return (
    <div class="stack" style="gap:3rem"><ItemNames p={p} />
      <div class="split">
        <div class="stack" style="gap:2rem">
          <div class="row"><LeaguePicker p={p} /><label class="field" style="flex:1 1 12rem">What you are farming<input maxLength={60} value={s.name} onInput={(e) => edit({ name: e.currentTarget.value })} /></label></div>
          <section class="stack"><h2>Found</h2><Basket p={p} counts={s.found} set={(found) => edit({ found })} empty="Add currency and other loot as it drops." />
            <label class="field">Other loot, such as gear you sold (Exalted)<NumberInput min={0} step="any" style="width:9rem" value={s.other} set={(other) => edit({ other })} /></label></section>
          <section class="stack"><h2>Spent</h2><Basket p={p} counts={s.spent} set={(spent) => edit({ spent })} empty="Add waystones, tablets or orbs you used up." /></section>
          <PriceStatus p={p} />
        </div>
        <aside class="panel stack sticky">
          <h2 class="num" style="text-align:left">{clock(ms)}</h2>
          <div class="row"><button class="main" onClick={() => { const t = Date.now(); if (s.since === null) edit({ since: t }); else edit({ since: null, ms: s.ms + Math.max(0, t - s.since) }); }}>{s.since === null ? (ms ? 'Resume' : 'Start timer') : 'Pause'}</button></div>
          <div class="row"><label class="field">Maps finished<NumberInput min={0} style="width:7rem" value={s.maps} set={(maps) => edit({ maps })} /></label><button onClick={() => edit({ maps: s.maps + 1 })}>Add map</button></div>
          <table><tbody>
            <tr><td>Profit</td><td class="num"><strong class={profit < 0 ? 'error' : undefined}>{p.money(profit)}</strong></td></tr>
            <tr><td>Per hour</td><td class="num">{rate(profit, ms)}</td></tr>
            <tr><td>Per map</td><td class="num">{s.maps ? p.money(profit / s.maps) : 'n/a'}</td></tr></tbody></table>
          <div class="row"><button disabled={!started || !p.data} onClick={finish}>Save session</button><button disabled={!started} onClick={() => { if (confirm('Discard this session?')) setS(fresh()); }}>Discard</button></div>
          <p class="small muted">The timer keeps running if you close the page. Everything is kept in this browser.</p>
        </aside>
      </div>
      {past.length > 0 && <section class="stack"><h2>Past sessions</h2><div class="scroll"><table>
        <thead><tr><th>Session</th><th>Date</th><th class="num">Time</th><th class="num">Maps</th><th class="num">Profit</th><th class="num">Per hour</th><th><span class="sr">Remove</span></th></tr></thead>
        <tbody>{past.map((x) => <tr key={x.when}><td>{x.name}<div class="small muted">{x.league}</div></td><td>{new Date(x.when).toLocaleDateString([], { dateStyle: 'medium' })}</td><td class="num">{clock(x.ms)}</td><td class="num">{x.maps}</td>
          <td class="num">{p.money(x.profit)}</td><td class="num">{rate(x.profit, x.ms)}</td><td class="num"><button class="plain" aria-label={`Remove ${x.name}`} onClick={() => { if (confirm(`Remove ${x.name}?`)) setPast(past.filter((y) => y !== x)); }}>Remove</button></td></tr>)}</tbody></table></div>
        <p class="small muted">Profit is fixed in Exalted Orbs when you save. Large amounts are shown in Divine Orbs at today's price.</p></section>}
    </div>
  );
}
