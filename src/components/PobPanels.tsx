// Two parts of Path of Building shown under a skill's numbers: the Configuration tab and the Calcs tab with its breakdowns.
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { PobBreakdown, PobCalcs, PobConfig, PobMode, PobOption, PobPlan, PobValue } from '../lib/pobBoot';
import * as plans from '../lib/configPlan';
import { readBreakdown, readCalcs, readConfig, readOptionTip, readTip } from '../lib/pobEngine';
import { useTip } from '../lib/useTip';
import { Graph, Radius, TipText } from './PobPictures';

const MODES: [PobMode, string, string][] = [['UNBUFFED', 'Unbuffed', 'No auras, buffs or other support effects, as when standing in town.'], ['BUFFED', 'Buffed', 'Aura and buff skills apply, as in your hideout with them turned on.'],
  ['COMBAT', 'In Combat', 'Charges and combat buffs such as Onslaught apply too.'], ['EFFECTIVE', 'Effective DPS', 'Curses and the enemy\'s properties, such as resistances, apply too.']];

type Opens = ReturnType<typeof useTip<PobOption>>;
/** One option, with its hover card. A touch screen cannot hover, so it gets a button for the card. */
function Option({ o, set, tip }: { o: PobOption; set: (v: PobValue | null) => void; tip: Opens }) {
  return <div class="gm-option" {...tip.on(o)}><OptionField o={o} set={set} /><button type="button" class="gm-info" aria-label={`About ${o.label}`} onClick={(e) => tip.toggle(o, e.currentTarget)} onBlur={() => tip.over?.it === o && tip.toggle(o, tip.over.el)}>?</button></div>;
}
function OptionField({ o, set }: { o: PobOption; set: (v: PobValue | null) => void }) {
  if (o.type === 'check') return <label class="check"><input type="checkbox" checked={o.value === true} onChange={(e) => set(e.currentTarget.checked)} />{o.label}</label>;
  if (o.type === 'list') { const at = (o.options ?? []).findIndex((x) => x.val === o.value);
    return <label class="field">{o.label}<select value={Math.max(at, 0)} onChange={(e) => set(o.options![Number(e.currentTarget.value)].val)}>{(o.options ?? []).map((x, i) => <option key={i} value={i}>{x.label}</option>)}</select></label>; }
  // Numbers are sent when the field is left, so half-typed values are not worked out.
  return <label class="field">{o.label}<input type="number" inputMode={o.type === 'float' ? 'decimal' : 'numeric'} step={o.type === 'float' ? 'any' : 1} value={typeof o.value === 'number' ? o.value : ''} placeholder={o.placeholder === undefined ? '' : String(o.placeholder)}
    onChange={(e) => { const text = e.currentTarget.value.trim(), n = Number(text); set(text === '' || !Number.isFinite(n) ? null : n); }} /></label>;
}

/** Path of Building's Configuration tab for the skill on the bench. `stamp` changes whenever the numbers were worked out again. */
export function Config({ stamp, plan, set }: { stamp: number; /** What differs from the code's config sets. */ plan: PobPlan; set: (plan: PobPlan) => void }) {
  const [open, setOpen] = useState(false), [config, setConfig] = useState<PobConfig | null>(null), [custom, setCustom] = useState<string | null>(null), [error, setError] = useState('');
  useEffect(() => {
    if (!open || !stamp) return;
    let live = true;
    readConfig().then((c) => { if (live) { setConfig(c); setError(''); } }, (e) => live && setError(e.message));
    return () => { live = false; };
  }, [open, stamp]);
  const tip = useTip<PobOption>(), about = tip.over?.it, loadTip = useCallback(() => readOptionTip(about?.var ?? ''), [about?.var, stamp]);
  const text = custom ?? config?.custom ?? '', active = config?.set ?? 0, sets = config?.sets ?? [], name = sets.find((s) => s.id === active)?.title ?? '', changed = plans.changedIn(plan, active);
  // Half-written modifiers belong to the set they were written for.
  useEffect(() => setCustom(null), [active]);
  const freeName = (want: string) => { let n = want, i = 2; while (sets.some((s) => s.title === n)) n = `${want} ${i++}`; return n; };
  return <details class="gm-fold" onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary>Configuration{config && (sets.length > 1 || changed > 0) && <span class="small muted">{sets.length > 1 && ` · ${name}`}{changed > 0 && ` · ${changed} changed`}</span>}</summary>
    <div class="stack gm-tips" ref={tip.root}>
      {about && <div class="tip gm-tip" role="tooltip" ref={tip.tip}><TipText load={loadTip} first={about.tip} /></div>}
      <p class="small muted">Path of Building's Configuration tab. It lists the options that matter for this build and skill, so the list changes with the skill. Changes are kept in this browser and apply to every skill. A config set is one full group of these settings, for example one for maps and one for bosses.</p>
      {error ? <p class="error" role="alert">{error}</p> : !config ? <p class="muted" role="status">Reading the options…</p> : <>
        <div class="row gm-sets">
          <label class="field">Config set<select value={active} onChange={(e) => set(plans.pick(plan, Number(e.currentTarget.value)))}>{sets.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
          <label class="field">Name of this set<input key={`${active}:${name}`} defaultValue={name} maxLength={60} onChange={(e) => { const to = e.currentTarget.value.trim(); if (to && to !== name) set(plans.rename(plan, active, to)); else e.currentTarget.value = name; }} /></label>
          <button type="button" onClick={() => set(plans.add(plan, sets, active, freeName(`${name} (Copy)`)))}>Copy this set</button>
          <button type="button" onClick={() => set(plans.add(plan, sets, null, freeName('New set')))}>New set</button>
          {sets.length > 1 && <button type="button" onClick={() => { if (confirm(`Delete the config set "${name}"?`)) set(plans.remove(plan, sets, active, active)); }}>Delete this set</button>}
          {!!plan.gone?.length && <button type="button" onClick={() => set({ ...plan, gone: undefined })}>Bring back deleted sets from my build</button>}
        </div>
        {config.sections.map((s) => <fieldset key={s.label} class="gm-config"><legend>{s.label}</legend>{s.options.map((o) => <Option key={o.var} o={o} tip={tip} set={(v) => set(plans.change(plan, active, { [o.var]: v }))} />)}</fieldset>)}
        <div class="stack" style="gap:.4rem"><label class="field">Custom modifiers, one per line, written as on an item<textarea rows={3} value={text} onInput={(e) => setCustom(e.currentTarget.value)} placeholder="20% more Damage" /></label>
          <div class="row"><button type="button" disabled={text === config.custom} onClick={() => set(plans.change(plan, active, {}, text))}>Apply custom modifiers</button>{changed > 0 && <button type="button" onClick={() => { setCustom(null); set(plans.undo(plan, active)); }}>Undo the changes to this set</button>}</div></div>
      </>}
    </div>
  </details>;
}

function Breakdown({ label, data, close }: { label: string; data: PobBreakdown | null; close: () => void }) {
  const tip = useTip<number>(), about = tip.over?.it, loadTip = useCallback(() => readTip(about ?? 0), [about]);
  return <div class="gm-break gm-tips stack" ref={tip.root} role="region" aria-label={`How ${label} is worked out`}>
    {about !== undefined && <div class="tip gm-tip" role="tooltip" ref={tip.tip}><TipText load={loadTip} /></div>}
    <div class="row" style="justify-content:space-between;align-items:center"><strong>{label}</strong><button type="button" class="plain small" onClick={close}>Close</button></div>
    {!data ? <p class="muted" role="status">Reading…</p> : data.parts.length === 0 ? <p class="muted">Path of Building has nothing more behind this value.</p> : data.parts.map((p, i) => 'lines' in p
      ? <ul key={i} class="bare gm-steps">{p.lines.map((l, j) => <li key={j} class={/^\s*[=x+/-] /.test(l) ? 'step' : undefined}>{l}</li>)}</ul>
      : 'radius' in p ? <Radius key={i} radius={p.radius} /> : 'graph' in p ? <Graph key={i} g={p.graph} />
      : <div key={i} class="stack" style="gap:.3rem">{p.label && <span class="small muted">{p.label}</span>}
        <div class="scroll"><table class="gm-mods"><thead><tr>{p.cols.map((c, j) => <th key={j} scope="col" class={c.right ? 'num' : undefined}>{c.label}</th>)}</tr></thead>
          <tbody>{p.rows.map((r, j) => <tr key={j}>{r.map((x, k) => { const id = p.tips?.[j]?.[k]; return <td key={k} class={p.cols[k]?.right ? 'num' : undefined}>{id ? <button type="button" class="plain gm-more" {...tip.on(id)} onClick={(e) => { if (tip.over?.it !== id) tip.toggle(id, e.currentTarget); }}>{x}</button> : x}</td>; })}</tr>)}</tbody></table></div>
        {p.footer && <p class="small muted" style="white-space:pre-line">{p.footer}</p>}</div>)}
  </div>;
}

/** Path of Building's Calcs tab for the skill on the bench. A value that can be opened shows how it came about. */
export function Calcs({ stamp }: { stamp: number }) {
  const [open, setOpen] = useState(false), [minion, setMinion] = useState(false), [mode, setMode] = useState<PobMode | null>(null), [calcs, setCalcs] = useState<PobCalcs | null>(null), [error, setError] = useState('');
  const [shown, setShown] = useState<{ at: string; cell: number; label: string; data: PobBreakdown | null } | null>(null);
  useEffect(() => {
    if (!open || !stamp) return;
    let live = true;
    // Cell numbers belong to one reading of the tab, so an open breakdown closes with it.
    setShown(null);
    readCalcs(minion, mode).then((c) => { if (live) { setCalcs(c); setError(''); } }, (e) => live && setError(e.message));
    return () => { live = false; };
  }, [open, stamp, minion, mode]);
  const look = (at: string, cell: number, label: string) => {
    if (shown?.cell === cell) return setShown(null);
    setShown({ at, cell, label, data: null });
    readBreakdown(cell).then((data) => setShown((s) => (s?.cell === cell ? { ...s, data } : s)), () => setShown((s) => (s?.cell === cell ? { ...s, data: { parts: [] } } : s)));
  };
  return <details class="gm-fold" onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary>All calculations and breakdowns</summary>
    <div class="stack">
      <p class="small muted">Path of Building's Calcs tab for this skill with the supports socketed above. Choose an underlined value to see how it is worked out and where each modifier comes from.</p>
      {calcs && <div class="stack" style="gap:.3rem"><label class="field" style="justify-self:start">Calculation mode<select value={calcs.mode} onChange={(e) => setMode(e.currentTarget.value as PobMode)}>{MODES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <p class="small muted">{MODES.find(([k]) => k === calcs.mode)?.[2]} The mode only changes the numbers in this section; the table above is always Effective DPS.</p></div>}
      {calcs?.minion && <label class="check"><input type="checkbox" checked={minion} onChange={(e) => setMinion(e.currentTarget.checked)} />Show the minion's numbers</label>}
      {error ? <p class="error" role="alert">{error}</p> : !calcs ? <p class="muted" role="status">Reading the calculations…</p>
        : calcs.sections.map((s, i) => <div key={i} class="gm-calc">{s.subs.map((u, j) => { const at = `${i}.${j}`; return <section key={j} class="stack" style="gap:.4rem">
          <h4>{u.label}{u.extra && <span class="small muted"> {u.extra}</span>}</h4>
          <div class="scroll"><table class="gm-cells"><tbody>{u.rows.map((r, k) => <tr key={k}><th scope="row" style={r.color ? `color:#${r.color}` : undefined}>{r.label ?? ''}</th>
            {r.cells.map((c, n) => <td key={n}>{c.id ? <button type="button" class="plain" aria-expanded={shown?.cell === c.id} onClick={() => look(at, c.id!, r.label ? (r.cells.length > 1 && u.rows[0] !== r && !u.rows[0].label ? `${r.label}, ${(u.rows[0].cells[n]?.text ?? '').replace(/:$/, '')}` : r.label) : u.label)}>{c.text || 'Show'}</button> : c.text}</td>)}</tr>)}</tbody></table></div>
          {shown?.at === at && <Breakdown label={shown.label} data={shown.data} close={() => setShown(null)} />}
        </section>; })}</div>)}
    </div>
  </details>;
}
