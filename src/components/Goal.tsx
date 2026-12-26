import { usePrices } from '../lib/prices';
import { useSaved, useStored } from '../lib/store';
import { valueOf, type Counts } from '../lib/economy';
import { hourly, toGoal } from '../lib/market';
import { url } from '../lib/url';
import { Basket, ItemNames, LeaguePicker, NumberInput, PriceStatus } from './Shared';

interface Saved { items: Counts; other: number; unit: 'exalted' | 'divine'; stash: boolean; have: number; rate: number }
interface Past { ms: number; profit: number; league: string }
const time = (h: number) => { const m = Math.ceil(h * 60 - 1e-6); return m < 60 ? `${m} min` : `${Math.floor(m / 60).toLocaleString('en')} h${m % 60 ? ` ${m % 60} min` : ''}`; };
export default function Goal() {
  const p = usePrices(), stash = useSaved<Counts>('stash'), past = useSaved<Past[]>('farming-past');
  const [s, setS, ready] = useStored<Saved>('goal', { items: {}, other: 0, unit: 'divine', stash: true, have: 0, rate: 0 });
  if (!ready || stash === undefined || past === undefined) return <p class="muted">Loading your goal…</p>;
  const edit = (c: Partial<Saved>) => setS({ ...s, ...c });
  const divine = p.data?.divine, unit = s.unit === 'divine' ? divine ?? 0 : 1;
  const target = valueOf(s.items, p.prices).total + s.other * unit, inStash = valueOf(stash ?? {}, p.prices).total, have = (s.stash ? inStash : 0) + s.have;
  const sessions = (past ?? []).filter((x) => x.league === p.league), tracked = hourly(sessions), rate = s.rate || tracked || 0, plan = toGoal(target, have, rate);
  return (
    <div class="split"><ItemNames p={p} />
      <div class="stack" style="gap:2rem">
        <div class="row"><LeaguePicker p={p} /></div>
        <section class="stack"><h2>What you want</h2>
          <Basket p={p} counts={s.items} set={(items) => edit({ items })} empty="Add currency you need, or enter the price of an item below." />
          <div class="row"><label class="field">Other costs, such as gear<NumberInput min={0} step="any" style="width:9rem" value={s.other} set={(other) => edit({ other })} /></label>
            <label class="field">In<select value={s.unit} onChange={(e) => edit({ unit: e.currentTarget.value as Saved['unit'] })}><option value="divine">Divine Orbs</option><option value="exalted">Exalted Orbs</option></select></label></div>
          {p.data && !divine && s.unit === 'divine' && s.other > 0 && <p class="error">Divine Orbs have no price in this league right now, so other costs are not counted. Enter them in Exalted Orbs.</p>}</section>
        <section class="stack"><h2>What you have</h2>
          <label><input type="checkbox" checked={s.stash} onChange={() => edit({ stash: !s.stash })} /> Count my <a href={url('/stash')}>stash list</a>, worth {p.data ? p.money(inStash) : '…'}</label>
          <label class="field">Anything else (Exalted)<NumberInput min={0} step="any" style="width:9rem" value={s.have} set={(n) => edit({ have: n })} /></label></section>
        <section class="stack"><h2>What you earn</h2>
          <p>{tracked !== null ? `Your ${sessions.length} saved ${sessions.length === 1 ? 'session' : 'sessions'} in this league ${sessions.length === 1 ? 'averages' : 'average'} ${tracked < 0 ? '−' : ''}${p.money(Math.abs(tracked))} an hour.` : <>Save a session in the <a href={url('/farming')}>farming tracker</a> to use your own rate, or enter one here.</>}</p>
          <label class="field">{tracked !== null ? 'Use a different rate (Exalted an hour)' : 'Exalted an hour'}<NumberInput min={0} step="any" style="width:9rem" value={s.rate} set={(n) => edit({ rate: n })} /></label></section>
        <PriceStatus p={p} />
      </div>
      <aside class="panel stack sticky" aria-live="polite">
        <h2>{!target ? 'Your goal' : plan.left ? `${p.money(plan.left)} to go` : 'You can afford it'}</h2>
        {!p.data ? null : !target ? <p class="muted">Add what you want to buy to see how far away it is.</p> : <>
          <div><span class="bar"><span style={{ width: `${plan.done * 100}%` }} /></span><p class="small muted">{Math.floor(plan.done * 100)}% saved</p></div>
          <table class="tight"><tbody><tr><td>Goal</td><td class="num">{p.money(target)}</td></tr><tr><td>You have</td><td class="num">{p.money(have)}</td></tr>{plan.left > 0 && rate > 0 && <tr><td>Per hour</td><td class="num">{p.money(rate)}</td></tr>}</tbody></table>
          {plan.left > 0 && (plan.hours !== null ? <p>About <strong>{time(plan.hours)}</strong> of farming at this rate.</p> : <p class="muted">Add an hourly rate above zero to see how long it takes.</p>)}</>}
        <p class="small muted">The goal follows today's prices, so it moves with the market. It is kept in this browser.</p>
      </aside>
    </div>
  );
}
