import { usePrices } from '../lib/prices';
import { useSaved, useStored } from '../lib/store';
import { valueOf, type Counts } from '../lib/economy';
import { hourly, toGoal } from '../lib/market';
import { url } from '../lib/url';
import { Ledger } from './Farming';
import { ItemNames, LeaguePicker, NumberInput, PriceStatus } from './Shared';
import '../styles/progress.css';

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
  const show = (n: number) => (p.data ? `${n < 0 ? '−' : ''}${p.money(Math.abs(n))}` : p.error ? 'No prices' : '…'), percent = Math.floor(plan.done * 100);
  return (
    <div class="pr-goal"><ItemNames p={p} />
      <section class="pr-board pr-plan" aria-label="Your goal">
        <div role="status">{!p.data ? <p class={p.error ? 'error' : 'muted'}>{p.error ?? 'Loading prices…'}</p>
          : !target ? <><h2 class="pr-reward">What are you saving for?</h2><p class="muted">Add an item or a price below. You will see what is left to earn and how long that takes.</p></>
          : !plan.left ? <><h2 class="pr-label">Nothing left to earn</h2><p class="pr-figure">You can afford it</p></>
          : plan.hours !== null ? <><h2 class="pr-label">Farming time left, about</h2><p class="pr-figure">{time(plan.hours)}</p><p>{show(plan.left)} to go at {show(rate)} an hour.</p></>
          : <><h2 class="pr-label">Left to earn</h2><p class="pr-figure">{show(plan.left)}</p><p class="muted">Add an hourly rate above zero to see how long it takes.</p></>}</div>
        {p.data && target > 0 && <div class="pr-saved"><p><strong>{percent}%</strong> saved</p><span class="bar"><span style={{ width: `${plan.done * 100}%` }} /></span><div class="pr-between"><p>You have {show(have)}</p><p>Goal {show(target)}</p></div></div>}
      </section>
      <div class="pr-parts">
        <Ledger p={p} title="What you want" total={show(target)} counts={s.items} set={(items) => edit({ items })} empty="Add currency you need, or enter the price of an item below.">
          <div class="pr-pair"><label class="field">Other costs, such as gear<NumberInput min={0} step="any" value={s.other} set={(other) => edit({ other })} /></label>
            <label class="field">Paid in<select value={s.unit} onChange={(e) => edit({ unit: e.currentTarget.value as Saved['unit'] })}><option value="divine">Divine Orbs</option><option value="exalted">Exalted Orbs</option></select></label></div>
          {p.data && !divine && s.unit === 'divine' && s.other > 0 && <p class="error">Divine Orbs have no price in this league right now, so other costs are not counted. Enter them in Exalted Orbs.</p>}</Ledger>
        <div class="pr-side">
          <section class="pr-ledger"><div class="pr-between"><h2>What you have</h2><p class="pr-sum">{show(have)}</p></div>
            <div class="pr-tick"><input id="count-stash" type="checkbox" checked={s.stash} onChange={() => edit({ stash: !s.stash })} /><label for="count-stash">Count my stash list, worth {show(inStash)}</label></div>
            <p class="small"><a href={url('/stash')}>Update the stash list</a></p>
            <label class="field pr-other">Anything else (Exalted)<NumberInput min={0} step="any" value={s.have} set={(n) => edit({ have: n })} /></label></section>
          <section class="pr-ledger"><div class="pr-between"><h2>What you earn</h2><p class="pr-sum">{rate ? `${show(rate)} an hour` : 'No rate yet'}</p></div>
            <p>{tracked !== null ? `Your ${sessions.length} saved ${sessions.length === 1 ? 'session' : 'sessions'} in this league ${sessions.length === 1 ? 'averages' : 'average'} ${show(tracked)} an hour.${s.rate ? ' You are using your own rate instead.' : ''}` : <>Save a session in the <a href={url('/farming')}>farming tracker</a> to use your own rate, or enter one here.</>}</p>
            <label class="field pr-other">{tracked !== null ? 'Use a different rate (Exalted an hour)' : 'Exalted an hour'}<NumberInput min={0} step="any" value={s.rate} set={(n) => edit({ rate: n })} /></label>
            {tracked !== null && s.rate > 0 && <button class="plain" onClick={() => edit({ rate: 0 })}>Use my sessions again</button>}</section>
        </div>
      </div>
      <div class="row pr-prices"><LeaguePicker p={p} /><div><PriceStatus p={p} /><p class="small muted">The goal follows today's prices, so it moves with the market. It is kept in this browser.</p></div></div>
    </div>
  );
}
