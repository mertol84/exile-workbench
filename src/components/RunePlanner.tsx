import { useMemo } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { usePrices } from '../lib/prices';
import { useSaved, useStored } from '../lib/store';
import { url } from '../lib/url';
import { RESISTS, type Resist } from '../lib/item';
import { allResists, freshResists, type ResistState } from '../lib/resist';
import type { SavedCharacter } from '../lib/character';
import type { Rune } from '../lib/runes';
import { baseOf, type BaseStats } from '../lib/requirements';
import { openSockets, PLAN_SLOTS, planRunes, resistRunes, type Needs } from '../lib/runePlan';
import { LeaguePicker, NumberInput, PriceStatus } from './Shared';

const NAME: Record<Resist, string> = { fire: 'Fire', cold: 'Cold', lightning: 'Lightning', chaos: 'Chaos' };
/** `sockets`, `need` and `level` are null while they follow the resistances page and the connected character. */
const EMPTY = { sockets: null as Record<string, number> | null, need: null as Needs | null, level: null as number | null, bonded: false };
const whole = (max: number) => (n: number) => Math.max(0, Math.min(max, Math.round(n)));
const written = (n: Needs, unit = '%') => RESISTS.filter((r) => n[r] > 0).map((r) => `${n[r]}${unit} ${NAME[r]}`).join(', ');

/** Sockets and worn runes are missing on characters connected before they were kept. */
type Me = Omit<SavedCharacter, 'gear'> & { gear: (SavedCharacter['gear'][number] & { sockets?: number; runes?: string[] })[] };
export default function RunePlanner() {
  const { data, error } = useJson<Rune[]>('/data/runes.json'), p = usePrices();
  const saved = useSaved<ResistState>('resistances'), me = useSaved<Me>('character'), [s, setS, ready] = useStored('rune-planner', EMPTY);
  const edit = (c: Partial<typeof s>) => setS((old) => ({ ...old, ...c }));
  const stats = useJson<BaseStats>(me?.gear.some((g) => g.sockets) ? '/data/base-stats.json' : null);
  // The sockets that are empty on the connected character. Undefined while the bases load.
  const worn = useMemo(() => {
    if (!me?.gear.some((g) => g.sockets)) return null;
    if (!stats.data) return stats.error ? null : undefined;
    const cls = new Map(Object.entries(stats.data).flatMap(([c, list]) => list.map((b) => [b.n, c]))), bases = new Map(Object.values(stats.data).flat().map((b) => [b.n, b]));
    return openSockets(me.gear, (g) => cls.get(baseOf(g, bases)?.n ?? ''));
  }, [me, stats.data, stats.error]);
  const sockets = s.sockets ?? worn ?? {}, runes = useMemo(() => me?.gear.flatMap((g) => g.runes ?? []) ?? [], [me]);
  const mine = useMemo(() => (saved ? (Object.fromEntries(allResists({ ...freshResists(), ...saved }).map((o) => [o.r, o.missing])) as Needs) : null), [saved]);
  const need = s.need ?? mine ?? { fire: 0, cold: 0, lightning: 0, chaos: 0 }, level = s.level ?? me?.level ?? 100;
  const found = useMemo(() => (data && p.data ? resistRunes(data, p.prices, { level, bonded: s.bonded, worn: runes }) : null), [data, p.data, p.prices, level, s.bonded, runes]);
  const plan = useMemo(() => found && planRunes(sockets, need, found.options), [found, s.sockets, worn, need.fire, need.cold, need.lightning, need.chaos]);
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data || !ready || saved === undefined || me === undefined || worn === undefined) return <p class="muted">Loading runes…</p>;
  const open = PLAN_SLOTS.reduce((n, [x]) => n + (sockets[x] ?? 0), 0), wanted = RESISTS.some((r) => need[r] > 0), short = plan ? written(plan.missing) : '', over = plan ? written(plan.over) : '';
  return (
    <div class="stack" style="gap:2rem">
      <div class="two">
        <section class="stack" aria-labelledby="rp-sockets"><h2 id="rp-sockets">Your open sockets</h2>
          <div class="row">{PLAN_SLOTS.map(([x]) => <label key={x} class="field">{x === 'Body Armour' ? 'Body armour' : x}<NumberInput min={0} max={6} style="width:6.5rem" value={sockets[x] ?? 0} set={(n) => edit({ sockets: { ...sockets, [x]: whole(6)(n) } })} /></label>)}</div>
          {s.sockets ? worn && <div><button onClick={() => edit({ sockets: null })}>Use my character’s empty sockets</button></div> : worn && <p class="small muted">Taken from your <a href={url('/character')}>connected character</a>.</p>}
          <p class="small muted">Count the empty sockets, and any whose rune you are ready to replace. Then add what that rune gives to what you still need.</p></section>
        <section class="stack" aria-labelledby="rp-need"><h2 id="rp-need">Resistance you still need</h2>
          <div class="row">{RESISTS.map((r) => <label key={r} class="field">{NAME[r]} %<NumberInput min={0} max={250} style="width:6.5rem" value={need[r]} set={(n) => edit({ need: { ...need, [r]: whole(250)(n) } })} /></label>)}</div>
          {s.need ? mine && <div><button onClick={() => edit({ need: null })}>Use my resistances page</button></div>
            : mine ? <p class="small muted">Taken from your <a href={url('/resistances')}>resistances page</a>.</p> : <p class="small muted">Type what you need, or fill in the <a href={url('/resistances')}>resistances page</a> to have it worked out.</p>}</section>
      </div>
      <div class="row">
        <label class="field">Your level<NumberInput min={0} max={100} style="width:6.5rem" value={level} set={(n) => edit({ level: whole(100)(n) })} /></label>
        <LeaguePicker p={p} />
        <label class="row" style="gap:.5rem;align-items:center;padding-bottom:.5rem;flex-wrap:nowrap"><input type="checkbox" checked={s.bonded} onChange={(e) => edit({ bonded: e.currentTarget.checked })} />I have Wisdom of the Maji, so bonded bonuses count</label>
      </div>
      <PriceStatus p={p} />
      <section class="panel stack" aria-labelledby="rp-plan"><h2 id="rp-plan">Cheapest runes</h2>
        <div class="stack" aria-live="polite">
          {!wanted ? <p>{mine && !s.need ? 'Every resistance on your resistances page is at its cap, so you need no runes for them.' : 'Enter how much resistance you need.'}</p> : !open ? <p>Enter how many open sockets you have.</p>
            : !plan ? <p class="muted">{p.error ? 'The plan needs prices, and they did not load.' : 'Loading prices…'}</p>
            : !plan.picks.length ? <p>No rune with a price gives the resistance you need in these sockets.</p> : <>
              <p><strong class="judged">{p.money(plan.cost)}</strong> for {plan.used} {plan.used === 1 ? 'rune' : 'runes'}</p>
              <p class={short ? 'differs' : 'up'}>{short ? `These sockets cannot cover everything. Still missing: ${short}.` : 'This covers everything you need.'}</p>
              <div class="scroll"><table><thead><tr><th>Rune</th><th>Put it in</th><th>Each gives</th><th class="num">Price</th></tr></thead>
                <tbody>{plan.picks.map((x) => <tr key={x.slot + x.n}><td>{x.count} × <strong>{x.n}</strong></td><td>{x.slot || 'Any of these sockets'}</td><td>{written(x.res)}</td><td class="num">{p.money(x.price * x.count)}</td></tr>)}</tbody></table></div>
              <p class="small muted">{plan.spare ? `${plan.spare} ${plan.spare === 1 ? 'socket stays' : 'sockets stay'} free` : 'Every socket is used'}{over ? `, and you end up with ${over} more than needed` : ''}.</p></>}
        </div>
      </section>
      {found && found.unpriced.length > 0 && <p>No price is known for {found.unpriced.join(', ')}, so {found.unpriced.length === 1 ? 'it is' : 'they are'} not in the plan.</p>}
      {found && found.skipped.length > 0 && <details><summary>Not counted ({found.skipped.length})</summary>
        <div class="scroll"><table class="tight"><thead><tr><th>Rune</th><th>Goes in</th><th>Line</th><th>Why</th></tr></thead>
          <tbody>{found.skipped.map((x) => <tr key={x.n + x.where + x.line}><td>{x.n}</td><td>{x.where}</td><td>{x.line}</td><td class="muted">{x.why}</td></tr>)}</tbody></table></div></details>}
      <p class="small muted">Only armour, shields and foci are planned. Some runes are limited to one, or one of their type, and the plan keeps to that and leaves out limits already used by the runes on your connected character. When not everything can be covered, the plan leaves the least missing whatever it costs, and 1% of any resistance counts the same. Buying a lot at once can cost more than the current price.</p>
    </div>
  );
}
