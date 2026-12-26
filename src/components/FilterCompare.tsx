import '../styles/loot.css';
import { useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { buildFilter, PRESETS, tidyFilter } from '../lib/filter';
import { compareDrops, compareFilters, type Change, type DropChange, type Fate } from '../lib/filterCompare';
import { readFilter, type Block } from '../lib/filterRead';
import { usePrices } from '../lib/prices';
import { useSaved } from '../lib/store';
import { url } from '../lib/url';
import { useJson } from '../lib/useJson';
import FilterLabel from './FilterLabel';
import { safeRules } from './FilterParts';
import { LeaguePicker, NumberInput, PriceStatus } from './Shared';

interface Source { text: string; name: string }
const NONE: Source = { text: '', name: '' };
const EXAMPLE: [string, string] = [`Show # Valuable currency
    BaseType == "Divine Orb" "Chaos Orb"
    SetFontSize 40

Show # Rare jewellery
    Class == "Rings" "Amulets"
    Rarity Rare
    SetTextColor 255 255 119

Show # Flasks
    Class == "Life Flasks" "Mana Flasks"
`, `Show # Valuable currency
    BaseType == "Divine Orb" "Mirror of Kalandra"
    SetFontSize 45

Show # Rare jewellery
    Class == "Rings" "Amulets"
    Rarity Rare
    SetTextColor 255 160 60

Hide # Normal and magic gear
    Class == "Rings" "Amulets" "Bows" "Life Flasks"
    Rarity Normal Magic
`];
const NAMES: Record<string, string> = { Rule: 'Show or hide', SetFontSize: 'Text size', SetTextColor: 'Text colour', SetBorderColor: 'Border colour', SetBackgroundColor: 'Background colour', PlayAlertSound: 'Sound', PlayAlertSoundPositional: 'Sound', CustomAlertSound: 'Own sound', CustomAlertSoundOptional: 'Own sound', PlayEffect: 'Light beam', MinimapIcon: 'Map icon', Continue: 'Goes on to later rules' };
const called = (key: string) => NAMES[key] ?? key;
const some = (list: string[]) => (list.length > 12 ? `${list.slice(0, 12).join(', ')} and ${list.length - 12} more` : list.join(', '));
const short = (t: string, n = 160) => (t.length > n ? `${t.slice(0, n)}…` : t);
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const titleOf = (b: Block) => `${b.type}: ${short(b.note || b.conditions.map((c) => `${c.key} ${c.value}`).join(', ') || 'everything', 100)}`;
const Code = ({ b }: { b: Block }) => <pre class="output lf-code fc-rule">{[`${b.type}${b.note ? ` # ${b.note}` : ''}`, ...[...b.conditions, ...b.actions].map((l) => `    ${l.key} ${short(l.value)}`), ...(b.goOn ? ['    Continue'] : [])].join('\n')}</pre>;
const Said = ({ c }: { c: Change }) => <li><strong>{called(c.key)}:</strong> {c.gone && c.added ? [c.added.length && `added ${some(c.added)}`, c.gone.length && `removed ${some(c.gone)}`].filter(Boolean).join('; ') : `${short(c.from ?? 'none')} → ${short(c.to ?? 'none')}`}</li>;

/** A list that starts short, as two large filters can differ in hundreds of rules. */
function Listed<T>({ title, list, children }: { title: string; list: T[]; children: (x: T) => ComponentChildren }) {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  return <section class="stack" style="gap:.5rem"><h3>{title} ({list.length.toLocaleString('en')})</h3><ul class="bare">{list.slice(0, all ? Infinity : 15).map((x, i) => <li key={i} class="modline">{children(x)}</li>)}</ul>
    {list.length > 15 && <div><button aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length.toLocaleString('en')}`}</button></div>}</section>;
}

/** Filters made on the Loot filter page. Only their settings are kept, so they are written again from current prices. */
function Made({ list, use }: { list: { name: string; o: unknown }[]; use: (side: 0 | 1, s: Source) => void }) {
  const p = usePrices(), own = useMemo(() => list.map((k) => ({ name: k.name, o: tidyFilter(k.o) })), [list]), wants = own.some((k) => k.o.custom.trim());
  const { data: nameList, error } = useJson<string[]>(wants ? '/data/names.json' : null), names = useMemo(() => (nameList ? new Set(nameList) : null), [nameList]);
  const put = (side: 0 | 1, k: typeof own[number]) => {
    if (!p.data || !p.index) return;
    use(side, { name: k.name, text: buildFilter(p.data.items, { ...k.o, custom: safeRules(k.o.custom, names) }, p.data.divine, { league: p.league, when: new Date(p.index.updated * 1000).toISOString() }) });
  };
  const wait = !p.data || (wants && !nameList && !error);
  return <details class="fcmp-wide"><summary>Use a filter you made here</summary><div class="stack" style="margin-top:.75rem">
    <p class="small muted">These are written from your saved settings and current prices, so they can differ from a file you downloaded earlier.</p>
    <div class="row"><LeaguePicker p={p} /></div>
    <ul class="bare">{own.map((k, i) => <li key={i} class="modline row" style="align-items:center;justify-content:space-between"><span>{k.name}<span class="small muted"> · {PRESETS[k.o.preset].name}{names && k.o.custom.trim() && !safeRules(k.o.custom, names) ? '. Its own rules have a mistake and are left out' : ''}</span></span>
      <span class="row"><button disabled={wait} aria-label={`Use ${k.name} as the first filter`} onClick={() => put(0, k)}>Use as first</button><button disabled={wait} aria-label={`Use ${k.name} as the second filter`} onClick={() => put(1, k)}>Use as second</button></span></li>)}</ul>
    <PriceStatus p={p} /></div></details>;
}

function Side({ title, s, set, read }: { title: string; s: Source; set: (s: Source) => void; read: ReturnType<typeof readFilter> | null }) {
  const [failed, setFailed] = useState(false);
  const open = async (box: HTMLInputElement) => { const f = box.files?.[0]; if (!f) return; try { set({ text: await f.text(), name: f.name }); setFailed(false); } catch { setFailed(true); } box.value = ''; };
  return <section class="stack"><h2>{title}</h2>
    <label class="field">Choose a .filter file<input type="file" accept=".filter,.txt,text/plain" onChange={(e) => open(e.currentTarget)} /></label>
    <label class="field">Or paste its text<textarea class="lf-code" wrap="off" rows={6} spellcheck={false} value={s.text} onInput={(e) => set({ text: e.currentTarget.value, name: '' })} /></label>
    {failed && <p class="error" role="alert">This file could not be read.</p>}
    {read && (read.blocks.length ? <div class="row" style="align-items:center"><span class="small" role="status">{s.name && <><strong>{s.name}</strong>: </>}{count(read.blocks.length, 'rule')} read.</span><button aria-label={`Clear the ${title.toLowerCase()}`} onClick={() => set(NONE)}>Clear</button></div>
      : <p class="error" role="alert">There are no Show or Hide rules in this text.</p>)}
    {read && read.blocks.length > 0 && read.problems.length > 0 && <p class="small muted">{count(read.problems.length, 'line')} may be rejected by the game or not be understood here. <a href={url('/filter-check')}>Filter check</a> explains each one.</p>}
  </section>;
}

const differs = (d: DropChange) => [...new Set([...Object.keys(d.a.look), ...Object.keys(d.b.look)].filter((k) => d.a.look[k] !== d.b.look[k]).map((k) => called(k).toLowerCase()))].join(', ');
const Label = ({ d, f }: { d: DropChange; f: Fate }) => <><FilterLabel name={d.name} rarity={d.facts.rarity} look={f.look} hidden={f.hidden} />{f.hidden && <span class="sr"> hidden</span>}</>;

export default function FilterCompare() {
  const [a, setA] = useState(NONE), [b, setB] = useState(NONE), [area, setArea] = useState(78);
  const now = useSaved<unknown>('filter'), kept = useSaved<{ name: string; o: unknown }[]>('filter-saved');
  const made = useMemo(() => [...(now && typeof now === 'object' ? [{ name: 'Your current loot filter', o: now as unknown }] : []), ...(Array.isArray(kept) ? kept.filter((k) => k && typeof k.name === 'string') : [])], [now, kept]);
  const x = useMemo(() => (a.text.trim() ? readFilter(a.text) : null), [a.text]), y = useMemo(() => (b.text.trim() ? readFilter(b.text) : null), [b.text]);
  const both = !!x?.blocks.length && !!y?.blocks.length;
  const c = useMemo(() => (both ? compareFilters(x!.blocks, y!.blocks) : null), [x, y]), drops = useMemo(() => (both ? compareDrops(x!.blocks, y!.blocks, area) : null), [x, y, area]);
  const total = c ? c.changed.length + c.onlyA.length + c.onlyB.length : 0;
  return <div class="fc">
    <Side title="First filter" s={a} set={setA} read={x} />
    <Side title="Second filter" s={b} set={setB} read={y} />
    {made.length > 0 && <Made list={made} use={(side, s) => (side ? setB : setA)(s)} />}
    <section class="panel fc-out fcmp-wide" aria-label="What differs">
      <div role="status">{!c ? <><h2>What differs?</h2><p>{x || y ? 'Add the other filter to compare them.' : 'Add two filters to see which rules were added, removed or changed. Nothing is uploaded.'}</p></>
        : <><h2 class="fc-answer">{total ? `${count(total, 'rule')} ${total === 1 ? 'differs' : 'differ'}` : c.moved ? 'Same rules, different order' : 'The rules are the same'}</h2>
          <p>{total > 0 && `${c.changed.length.toLocaleString('en')} changed, ${c.onlyA.length.toLocaleString('en')} only in the first, ${c.onlyB.length.toLocaleString('en')} only in the second. `}{count(c.same, 'rule')} {c.same === 1 ? 'is' : 'are'} the same in both.</p></>}</div>
      {!a.text && !b.text && <button onClick={() => { setA({ text: EXAMPLE[0], name: 'Example' }); setB({ text: EXAMPLE[1], name: 'Example' }); }}>Try an example</button>}
      {c && c.moved > 0 && <p class="notice">{count(c.moved, 'rule')} {c.moved === 1 ? 'sits' : 'sit'} in a different place in the order. The first rule an item meets decides, so this can change what you see.</p>}
      <p class="small muted">Rules with the same conditions count as the same rule. If those differ, rules are matched by the comment beside Show or Hide, when only one rule in each filter has it. The rest count as added or removed.</p>
    </section>
    {c && drops && <section class="stack fcmp-wide"><div class="row" style="justify-content:space-between;align-items:end"><h2>Example drops</h2>
        <label class="field">Area level<NumberInput min={1} max={100} style="width:6rem" value={area} set={(n) => setArea(Math.max(1, n))} /></label></div>
      <p role="status">{drops.list.length ? `${drops.list.length} of ${drops.of} common drops come out different.` : `No difference was found for ${drops.of} common drops.`}{drops.unsure > 0 && ` For ${drops.unsure} of the ${drops.of} the answer is not certain, because a rule asks for something these examples do not say, such as an exact modifier.`}</p>
      {drops.list.length > 0 && <div class="scroll"><table><thead><tr><th>First filter</th><th>Second filter</th><th>Change</th></tr></thead>
        <tbody>{drops.list.map((d) => <tr key={d.name}><td><Label d={d} f={d.a} /></td><td><Label d={d} f={d.b} /></td>
          <td>{d.kind === 'hidden' ? 'Hidden by the second' : d.kind === 'shown' ? 'Hidden by the first' : `Different ${differs(d) || 'label'}`}{(d.a.unsure || d.b.unsure) && <span class="muted"> (not certain)</span>}</td></tr>)}</tbody></table></div>}
    </section>}
    {c && total > 0 && <div class="stack fcmp-wide" style="gap:2rem"><h2>Rules</h2>
      <Listed title="Changed" list={c.changed}>{(p) => <><strong>{titleOf(p.b)}</strong> <span class="small muted">line {p.a.line} in the first, line {p.b.line} in the second</span><ul class="small">{p.changes.map((ch) => <Said key={ch.key} c={ch} />)}</ul></>}</Listed>
      <Listed title="Only in the first filter" list={c.onlyA}>{(r) => <details><summary>{titleOf(r)} <span class="small muted">line {r.line}</span></summary><Code b={r} /></details>}</Listed>
      <Listed title="Only in the second filter" list={c.onlyB}>{(r) => <details><summary>{titleOf(r)} <span class="small muted">line {r.line}</span></summary><Code b={r} /></details>}</Listed></div>}
  </div>;
}
