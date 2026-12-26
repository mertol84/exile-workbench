import type { Checked, Found } from '../lib/check';
import type { Item } from '../lib/item';
import { limitFor } from '../lib/mods';

/** What the check found. `brief` is the home page version. */
export default function ItemResult({ item, checked, found, brief }: { item?: Item; checked: Checked[]; found: Found; brief: boolean }) {
  const known = found && typeof found === 'object' ? found : null;
  const cap = !item || !known ? null : item.rarity === 'rare' ? limitFor(known.file) : item.rarity === 'magic' ? 1 : null;
  const free = (affix: 'prefix' | 'suffix') => (cap === null ? 0 : Math.max(0, cap - checked.filter((c) => c.m.affix === affix).length));
  const taken = new Set(checked.flatMap((c) => (c.hit ? known!.data.mods[c.hit.id].g : [])));
  const options = (affix: 'prefix' | 'suffix') => known!.group.families.filter((f) => f.affix === affix).flatMap((f) => {
    const id = f.tiers.filter((t) => known!.data.mods[t].l <= (item!.level ?? 100)).at(-1);
    return id && !known!.data.mods[id].g.some((g) => taken.has(g)) ? [id] : [];
  });
  return (
    <>
      {!item ? <p class="muted">Your item's modifiers, tiers and open slots appear here.</p> : <>
        <div class="stack" style="gap:.3rem">{brief ? <h3>{item.name}</h3> : <h2>{item.name}</h2>}<p class="muted">{[item.base !== item.name && item.base, item.level && `item level ${item.level}`, item.locked && 'cannot be crafted further'].filter(Boolean).join(', ')}</p></div>
        {!item.advanced && item.rarity !== 'normal' && <p class="error">This text has no modifier details. Copy the item again with Ctrl+Alt+C instead of Ctrl+C.</p>}
        {found === 'failed' && <p class="error">The modifier data did not load. Check your connection and paste the item again.</p>}
        {found === 'none' && <p class="error">This base is not in the modifier data, so open slots and best tiers cannot be shown.</p>}
        {checked.length > 0 && <ul class="bare">{checked.map(({ m, hit }, i) => {
          const tier = m.tier ?? hit?.tier, better = hit && hit.best !== hit.id ? known!.data.mods[hit.best].t : null;
          return <li key={i} class="modline"><div class={m.affix === 'other' ? undefined : m.affix} style="white-space:pre-line">{m.lines.map((l) => l.replace(/\([^)]*\d[^)]*\)/g, '')).join('\n')}</div>
            <div class="small muted">{[m.label || (m.affix === 'other' ? 'Modifier' : m.affix), tier && `tier ${tier}${hit && hit.tier === tier ? ` of ${hit.of}` : ''}`, m.roll !== null && `rolled ${m.roll}% of its range`].filter(Boolean).join(', ')}</div>
            {better && <div class="small">Best at this item level: {better.replace(/\n/g, ', ')}</div>}</li>; })}</ul>}
        {cap !== null && item.advanced && <section class="stack">{brief ? <h4>Open slots</h4> : <h3>Open slots</h3>}
          {item.locked ? <p>This item is corrupted or mirrored, so open slots cannot be filled.</p> : (['prefix', 'suffix'] as const).map((affix) => { const n = free(affix), list = n ? options(affix) : [];
            return <div key={affix}>{n ? <details><summary class={affix} style="font:inherit">{n} open {affix}{n > 1 ? 'es' : ''}, {list.length} possible modifiers</summary>
              <ul class="bare small">{list.map((id) => <li key={id} style="padding:.25rem 0">{known!.data.mods[id].t.replace(/\n/g, ', ')}</li>)}</ul></details> : <p>No open {affix}es.</p>}</div>; })}</section>}
      </>}
      <p class="small muted">Tier 1 is the best tier. Lists show the highest tier the item level allows. Essence, desecrated and corrupted modifiers are not in the lists.</p>
    </>
  );
}
