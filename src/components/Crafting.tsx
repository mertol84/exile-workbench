import { useEffect, useMemo, useState } from 'preact/hooks';
import game from '../data/game.json';
import { arrival, fit, take, type ToCrafting } from '../lib/handoff';
import { useJson } from '../lib/useJson';
import { limitFor, type ItemClass } from '../lib/mods';

export default function Crafting() {
  const [file, setFile] = useState('rings.json'), [base, setBase] = useState(''), [ilvl, setIlvl] = useState(82), [q, setQ] = useState('');
  const [item, setItem] = useState<string[]>([]);
  const [sent, setSent] = useState<ToCrafting | null>(null), [note, setNote] = useState('');
  const { data, error } = useJson<ItemClass>(`/data/mods/${file}`);
  const bases = useMemo(() => (data?.groups.flatMap((g, i) => g.bases.map((n) => ({ n, i }))) ?? []).sort((a, b) => a.n.localeCompare(b.n)), [data]);
  const current = bases.find((b) => b.n === base) ?? bases[0];
  const group = data && current ? data.groups[current.i] : undefined;
  const affixOf = (id: string) => group?.families.find((f) => f.tiers.includes(id))?.affix;
  const limit = limitFor(file), mods = data?.mods ?? {};
  const taken = new Set(item.flatMap((id) => mods[id]?.g ?? []));
  const count = (affix: string) => item.filter((id) => affixOf(id) === affix).length;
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
  const Side = ({ affix }: { affix: 'prefix' | 'suffix' }) => {
    const full = limit !== null && count(affix) >= limit;
    const families = group!.families.filter((f) => f.affix === affix && f.tiers.some((id) => mods[id].t.toLowerCase().includes(q.trim().toLowerCase())));
    return <section class="stack"><h2 class={affix}>{affix === 'prefix' ? 'Prefixes' : 'Suffixes'}</h2>
      <ul class="bare">{families.map((f) => {
        const open = f.tiers.filter((id) => mods[id].l <= ilvl), top = open.at(-1);
        return <li key={f.tiers[0]} style="border-bottom:1px solid var(--ledge);padding:.4rem 0"><details><summary style="font:inherit;white-space:pre-line">{mods[top ?? f.tiers[0]].t} <span class="muted small">{top ? `${open.length} of ${f.tiers.length} tiers` : `needs item level ${mods[f.tiers[0]].l}`}</span></summary>
          <ul class="bare">{[...f.tiers].reverse().map((id, i) => <li key={id} class="row" style="align-items:center;justify-content:space-between;flex-wrap:nowrap">
            <span class={mods[id].l > ilvl ? 'muted small' : 'small'} style="white-space:pre-line">Tier {i + 1}: {mods[id].t}<br /><span class="muted">{mods[id].n && `${mods[id].n}, `}item level {mods[id].l}</span></span>
            <button class="plain" disabled={mods[id].l > ilvl || full || mods[id].g.some((g) => taken.has(g))} onClick={() => setItem([...item, id])} aria-label={`Add ${mods[id].t}`}>Add</button></li>)}</ul></details></li>; })}</ul></section>;
  };
  return (
    <div class="split">
      <div class="stack">
        {note && <div class="notice sent" role="status"><p>{note}</p><button onClick={() => reset(() => { setFile('rings.json'); setBase(''); setIlvl(82); })}>Clear item</button></div>}
        <div class="row">
          <label class="field">Item type<select value={file} onChange={(e) => reset(() => { setFile(e.currentTarget.value); setBase(''); })}>{game.itemClasses.map((c) => <option key={c.file} value={c.file}>{c.name}</option>)}</select></label>
          <label class="field">Base<select value={current?.n} onChange={(e) => reset(() => setBase(e.currentTarget.value))}>{bases.map((b) => <option key={b.n + b.i}>{b.n}</option>)}</select></label>
          <label class="field">Item level<input type="number" min="1" max="100" style="width:6rem" value={ilvl} onInput={(e) => setIlvl(Number(e.currentTarget.value) || 1)} /></label>
          <label class="field">Find a modifier<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        </div>
        {error && <p class="error">{error}</p>}
        {group && <div style="display:grid;gap:2rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))"><Side affix="prefix" /><Side affix="suffix" /></div>}
      </div>
      <aside class="panel stack sticky">
        <h2>{current?.n ?? 'Your item'}</h2>
        {item.length ? <ul class="bare stack">{item.map((id) => <li key={id} class="row" style="justify-content:space-between;flex-wrap:nowrap"><span class={affixOf(id)} style="white-space:pre-line">{mods[id]?.t}</span><button class="plain" onClick={() => setItem(item.filter((x) => x !== id))}>Remove</button></li>)}</ul>
          : <p class="muted">Open a modifier and add a tier to start laying out the item.</p>}
        <p class="small muted">{limit === null ? `${count('prefix')} prefixes and ${count('suffix')} suffixes.` : `${count('prefix')} of ${limit} prefixes, ${count('suffix')} of ${limit} suffixes.`} {item.length > 0 && `Needs item level ${Math.max(...item.map((id) => mods[id]?.l ?? 1))}.`}</p>
        <p class="small muted">Chances are not shown because the game does not publish how often each modifier rolls. Essence, desecrated and corrupted modifiers are not listed.</p>
      </aside>
    </div>
  );
}
