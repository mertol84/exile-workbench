import '../styles/items.css';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { weaponDps, type Dps } from '../lib/dps';

/**
 * A box for item text that shrinks once the item is read, as on Item check.
 * Typing never resizes a box that still holds an item. Pasting does, as the text has then done its job.
 */
export function PasteBox({ label, text, set, read, error, sample, rows, hint }: { label: string; text: string; set: (t: string) => void; read: boolean; error?: string; sample: string; rows: number; hint: string }) {
  const [open, setOpen] = useState(false), [puts, setPuts] = useState(0), box = useRef<HTMLTextAreaElement>(null), entering = useRef(false);
  const small = read && !open;
  // Forget a height dragged by hand, and show the item's name rather than its last lines.
  useLayoutEffect(() => { box.current!.style.height = ''; if (small) box.current!.scrollTop = 0; }, [small, puts]);
  const put = (t: string) => { set(t); setOpen(false); setPuts((n) => n + 1); };
  return <div class={small ? 'item-read' : undefined}><div class="stack item-in">
    <label class="field">{label}<textarea ref={box} rows={small ? 3 : rows} value={text} spellcheck={false} placeholder={hint} aria-invalid={!!error}
      onInput={(e) => { const t = e.currentTarget.value, how = e as InputEvent; if (/paste|drop/i.test(how.inputType) || (how.data?.length ?? 0) > 20) put(t); else { set(t); if (!small) setOpen(true); } }}
      onPaste={(e) => { if (/^\s*rarity:/im.test(e.clipboardData?.getData('text') ?? '')) e.currentTarget.select(); /* a whole item replaces the old one */ }}
      onFocus={(e) => small && e.currentTarget.select()} onMouseDown={(e) => { entering.current = document.activeElement !== e.currentTarget; }}
      onClick={(e) => { const t = e.currentTarget; if (small && entering.current && t.selectionStart === t.selectionEnd) t.select(); /* the click undid the selection */ }} /></label>
    <div class="row">{read ? <button key="edit" aria-expanded={open} aria-label={`${open ? 'Done editing' : 'Edit text of'} ${label.toLowerCase()}`} onClick={() => setOpen(!open)}>{open ? 'Done' : 'Edit text'}</button>
      : <button key="example" aria-label={`Try an example, ${label.toLowerCase()}`} onClick={() => put(sample)}>Try an example</button>}
      <button disabled={!text} aria-label={`Clear ${label.toLowerCase()}`} onClick={() => put('')}>Clear</button></div>
    {error && <p class="error" role="alert">{error}</p>}
  </div></div>;
}

const bow = (name: string, stats: string) => `Item Class: Bows\nRarity: Rare\n${name}\nWarden Bow\n--------\n${stats}\n--------\nItem Level: 80`;
const SAMPLES = [
  bow('Doom Thirst', 'Quality: +10% (augmented)\nPhysical Damage: 62-114 (augmented)\nCritical Hit Chance: 5.00%\nAttacks per Second: 1.20'),
  bow('Gale Song', 'Physical Damage: 40-71 (augmented)\nElemental Damage: 22-41 (augmented)\nCritical Hit Chance: 6.50% (augmented)\nAttacks per Second: 1.45 (augmented)')];
const read = (text: string): { r?: Dps; error?: string } => { if (!text.trim()) return {}; try { return { r: weaponDps(text) }; } catch (e) { return { error: (e as Error).message }; } };
const one = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** What quality still adds, up to 20%. */
const spare = (r: Dps) => Math.max(0, r.total20 - r.total);
const PARTS: [string, string, (r: Dps) => number][] = [
  ['Physical DPS', 'phys', (r) => r.physical], ['Elemental DPS', 'ele', (r) => r.elemental], ['Chaos DPS', 'cha', (r) => r.chaos], ['Added at 20% quality', 'qual', spare]];

export default function DpsTool() {
  const [a, setA] = useState(''), [b, setB] = useState('');
  const x = read(a), y = read(b), got = [x.r && { r: x.r, which: 'First' }, y.r && { r: y.r, which: 'Second' }].filter((w) => !!w);
  const diff = x.r && y.r ? (y.r.total20 / x.r.total20 - 1) * 100 : null, same = diff !== null && Math.abs(diff) < 0.05;
  const best = got.length ? got.reduce((p, w) => (w.r.total20 > p.r.total20 ? w : p)) : null, top = best?.r.total20 ?? 1;
  const names = got.length < 2 || got[0].r.name !== got[1].r.name;
  const verdict = () => {
    if (!best) return <><p class="judged lead">Which weapon hits harder?</p><p>Paste one weapon to see its DPS, or two to compare them.</p></>;
    if (diff === null) return <><h2 class="judged lead">{best.r.name} deals {one(best.r.total20)} DPS at 20% quality</h2><p>{best.r.quality >= 20 ? 'It already has at least 20% quality.' : `As it is now, with ${best.r.quality}% quality, it deals ${one(best.r.total)}.`} Paste another weapon to compare.</p></>;
    const other = got.find((w) => w !== best)!;
    return <><h2 class="judged lead">{same ? 'Both weapons deal the same DPS' : `${names ? best.r.name : `The ${best.which.toLowerCase()} weapon`} deals ${(diff > 0 ? diff : 100 / (1 + diff / 100) - 100).toFixed(1)}% more DPS`}</h2>
      <p>{same ? `${one(best.r.total20)} each` : `${one(best.r.total20)} against ${one(other.r.total20)}`}, both counted at 20% quality.</p></>;
  };
  const used = PARTS.filter(([, , f]) => got.some((w) => f(w.r) > 0));
  const row = (label: string, f: (r: Dps) => string | number, key?: string) => <tr key={label} class={/^Total/.test(label) ? 'sum' : undefined}>
    <th scope="row">{key && <span class={`swatch dps-${key}`} aria-hidden="true" />}{label}</th>{got.map((w) => <td key={w.which} class="num">{f(w.r)}</td>)}</tr>;
  return (
    <div class={`weapons items-tool${got.length ? ' read' : ''}`}>
      <section class="panel stack weapon-verdict" aria-label="Verdict">
        <div class="stack" style="gap:.4rem" role="status">{verdict()}</div>
        {got.length > 0 && <div class="stack" aria-hidden="true">{got.map((w) => <div key={w.which} class="weapon-bar">
          <span>{w.r.name}{!names && ` (${w.which.toLowerCase()})`}</span><strong>{one(w.r.total20)}</strong>
          <span class="dps-bar">{used.map(([label, key, f]) => <span key={label} class={`dps-${key}`} style={{ width: `${(f(w.r) / top) * 100}%` }} />)}</span></div>)}</div>}
      </section>
      <div class="stack weapon-in" style="gap:1.5rem">
        <PasteBox label="First weapon" text={a} set={setA} read={!!x.r} error={x.error} sample={SAMPLES[0]} rows={7} hint="Hover a weapon in game, press Ctrl+C, and paste it here" />
        <PasteBox label={y.r ? 'Second weapon' : 'Second weapon (optional)'} text={b} set={setB} read={!!y.r} error={y.error} sample={SAMPLES[1]} rows={got.length ? 5 : 7} hint="Paste another weapon to compare" />
      </div>
      {got.length > 0 && <section class="stack weapon-rows" aria-label="Damage in detail">
        <div class="scroll"><table class="dps-table"><thead><tr><td><span class="sr">Value</span></td>{got.map((w) => <th key={w.which} scope="col" class="num">{w.r.name}{!names && <span class="small muted"> ({w.which.toLowerCase()})</span>}</th>)}</tr></thead>
          <tbody>
            {row('Physical DPS', (r) => one(r.physical), 'phys')}{row('Elemental DPS', (r) => one(r.elemental), 'ele')}{row('Chaos DPS', (r) => one(r.chaos), 'cha')}
            {row('Total DPS', (r) => one(r.total))}{row('Added at 20% quality', (r) => one(spare(r)), 'qual')}{row('Total at 20% quality', (r) => one(r.total20))}</tbody>
          <tbody>{row('Attacks per second', (r) => r.aps)}{row('Critical Hit Chance', (r) => (r.crit === null ? 'n/a' : `${r.crit}%`))}{row('Quality', (r) => `${r.quality}%`)}</tbody></table></div>
        <p class="muted small">Weapon damage only. Critical hits, skills and passives are not included.</p>
      </section>}
    </div>
  );
}
