// The planner's character panel: the numbers of the build, one column for each weapon set.
import { useMemo } from 'preact/hooks';
import { DPS, groupsFor, POOLS, valueOf, type DamageMode, type PlanResult, type PlanSkill, type Row } from '../lib/planStats';
import { ROMAN, type WeaponSet } from '../lib/weaponSets';

/** What the campaign takes off elemental resistances, act by act. */
const PENALTIES = [0, -10, -20, -30, -40, -50, -60];

interface Props {
  result: PlanResult | null; /** The numbers before the last change, to mark what it did. */ before: PlanResult | null; busy: boolean; error: string;
  sets: WeaponSet[]; active: WeaponSet; choose(set: WeaponSet): void;
  skills: PlanSkill[]; main: number; setMain(i: number): void; mode: DamageMode; setMode(m: DamageMode): void;
  penalty: number | undefined; setPenalty(p: number | undefined): void; connected: boolean;
}
export function PlanStats({ result, before, busy, error, sets, active, choose, skills, main, setMain, mode, setMode, penalty, setPenalty, connected }: Props) {
  const now = result?.sets[active], old = before?.sets[active], shown = sets.filter((s) => result?.sets[s]);
  const groups = useMemo(() => groupsFor(now?.kind ?? 'other', now?.hands).map((g) => ({ ...g, rows: g.rows.filter((r) => shown.some((s) => valueOf(r, result!.sets[s]) !== undefined)) })).filter((g) => g.rows.length), [result, active]);
  /** What the last change did to a number, as "+85". */
  const change = (r: Row) => {
    const a = valueOf(r, old) ?? 0, b = valueOf(r, now) ?? 0, by = b - a;
    // Numbers of two different skills say nothing about a change.
    if (!old || !now || (r.skill && old.skill !== now.skill) || Math.abs(by) < Math.max(0.005, Math.abs(a) * 1e-6)) return null;
    const text = Math.abs(by).toLocaleString('en', { maximumFractionDigits: Math.abs(by) < 10 ? 2 : 0 });
    return <span class={by > 0 === !r.lower ? 'pl-by up' : 'pl-by down'}>{by > 0 ? '+' : '−'}{text}</span>;
  };
  const say = (r: Row, s: WeaponSet) => { const v = valueOf(r, result?.sets[s]); return v === undefined ? <span class="muted" aria-label="None">–</span> : r.show(v, result!.sets[s]!.n); };
  const pool = (key: string) => ({ key, label: key, show: (v: number) => Math.round(v).toLocaleString('en'), always: true as const });
  if (error) return <p class="ch-error" role="alert">{error}</p>;
  return <div class={busy ? 'pl-stats busy' : 'pl-stats'} aria-busy={busy}>
    <section class="pl-damage" aria-labelledby="pl-dps">
      <div class="row pl-pick">
        <label class="field">Damage of<select value={main} disabled={!skills.some((s) => s.n)} onChange={(e) => setMain(Number(e.currentTarget.value))}>
          {skills.some((s) => s.n) ? skills.map((s, i) => s.n && <option key={i} value={i}>{s.n}</option>) : <option value={main}>{now?.skill || 'Weapon attack'}</option>}</select></label>
        <label class="field">Counted<select value={mode} onChange={(e) => setMode(e.currentTarget.value as DamageMode)}><option value="game">As the game shows it</option><option value="fight">In a fight, against a boss</option></select></label>
      </div>
      <p class="pl-dps"><strong>{now ? say(DPS, active) : '…'}</strong>{now && change(DPS)}</p>
      <h2 id="pl-dps">{now?.minion ? 'Minion damage per second' : DPS.label}</h2>
      {now?.off && <p class="small">{skills[main]?.n} cannot be used with weapon set {ROMAN[active]}. Check its weapon, or which sets the skill is used with.</p>}
    </section>
    <dl class="pl-pools">{POOLS.map((p) => { const total = now?.n[p.key] ?? 0, free = 'free' in p ? now?.n[p.free] : undefined;
      return <div key={p.key} class={`pl-${p.tint}`}><dt>{p.label}</dt><dd><strong>{now ? Math.round(total).toLocaleString('en') : '…'}</strong>{change(pool(p.key))}
        {free !== undefined && Math.round(free) !== Math.round(total) && <span class={free < 0 ? 'error small' : 'muted small'}>{Math.round(free).toLocaleString('en').replace('-', '−')} free</span>}</dd></div>; })}</dl>
    {!result ? <p class="muted" role="status">Working out your character. The first time takes a few seconds.</p> : <table class="pl-table">
      <thead><tr><th><span class="sr">Stat</span></th>{shown.map((s) => <th key={s} class={`num set-${s}`} aria-label={`Weapon set ${ROMAN[s]}`}><button type="button" aria-pressed={s === active} onClick={() => choose(s)} title={`Show weapon set ${ROMAN[s]}`}><span class="rn">{ROMAN[s]}</span></button></th>)}</tr></thead>
      {groups.map((g, i) => <tbody key={g.name}><tr class="pl-group"><th colSpan={shown.length + 1} scope="rowgroup" class={i ? undefined : 'sr'}>{g.name}</th></tr>
        {g.rows.map((r) => <tr key={r.key}><th scope="row" class={r.tint && `tint-${r.tint}`}>{r.label}{change(r)}</th>{shown.map((s) => <td key={s} class={s === active ? 'num on' : 'num'}>{say(r, s)}</td>)}</tr>)}</tbody>)}
    </table>}
    {!!result?.notes.length && <section class="stack pl-notes"><h2>Check these</h2><ul class="bare">{result.notes.map((n) => <li key={n}>{n}</li>)}</ul></section>}
    <label class="field">Campaign penalty to elemental resistances<select value={penalty ?? ''} onChange={(e) => setPenalty(e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))}>
      <option value="">{connected ? 'As in your Path of Building code' : 'Campaign finished, −60%'}</option>{PENALTIES.map((p) => <option key={p} value={p}>{p ? `−${Math.abs(p)}%` : 'None yet'}</option>)}</select></label>
    <p class="small muted">Worked out with Path of Building's formulas. Flasks and charms count only when your code has them switched on.</p>
  </div>;
}
