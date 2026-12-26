import { useEffect, useMemo, useState } from 'preact/hooks';
import game from '../data/game.json';
import { url } from '../lib/url';
import { filesFor, findMod, groupFor, parseItem, type Item } from '../lib/item';
import { limitFor, type ItemClass } from '../lib/mods';

const SAMPLE = `Item Class: Rings
Rarity: Rare
Rune Loop
Prismatic Ring
--------
Item Level: 79
--------
{ Implicit Modifier — Elemental, Resistance }
+8(7-10)% to all Elemental Resistances
--------
{ Prefix Modifier "Hale" (Tier: 8) — Life }
+17(10-19) to maximum Life
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+33(31-35)% to Fire Resistance
{ Suffix Modifier "of Warmth" — Mana }
9(8-12)% increased Mana Regeneration Rate
5% increased Light Radius`;
type Found = { file: string; data: ItemClass; base: string; group: ItemClass['groups'][number] };

/** `brief` is the home page version, which opens on the example. */
export default function ItemCheck({ brief = false }: { brief?: boolean }) {
  const [text, setText] = useState(brief ? SAMPLE : ''), [found, setFound] = useState<Found | 'none' | 'failed' | null>(null);
  const { item, error } = useMemo((): { item?: Item; error?: string } => { if (!text.trim()) return {}; try { return { item: parseItem(text) }; } catch (e) { return { error: (e as Error).message }; } }, [text]);
  useEffect(() => {
    let live = true;
    setFound(null);
    if (item) (async () => {
      for (const file of filesFor(item, game.itemClasses)) {
        const r = await fetch(url(`/data/mods/${file}`));
        if (!r.ok) throw new Error();
        const data: ItemClass = await r.json(), hit = groupFor(item, data);
        if (hit) return { file, data, ...hit };
      }
      return 'none' as const;
    })().then((f) => live && setFound(f), () => live && setFound('failed'));
    return () => { live = false; };
  }, [item]);
  const known = found && typeof found === 'object' ? found : null, unique = item?.rarity === 'unique';
  const checked = item?.mods.map((m) => ({ m, hit: known && !unique ? findMod(m, known.group, known.data, item.level) : null })) ?? [];
  const cap = !item || !known ? null : item.rarity === 'rare' ? limitFor(known.file) : item.rarity === 'magic' ? 1 : null;
  const free = (affix: 'prefix' | 'suffix') => (cap === null ? 0 : Math.max(0, cap - checked.filter((c) => c.m.affix === affix).length));
  const taken = new Set(checked.flatMap((c) => (c.hit ? known!.data.mods[c.hit.id].g : [])));
  const options = (affix: 'prefix' | 'suffix') => known!.group.families.filter((f) => f.affix === affix).flatMap((f) => {
    const id = f.tiers.filter((t) => known!.data.mods[t].l <= (item!.level ?? 100)).at(-1);
    return id && !known!.data.mods[id].g.some((g) => taken.has(g)) ? [id] : [];
  });
  return (
    <div class={brief ? 'split flip brief-item' : 'split flip'}>
      <div class="stack">
        <label class="field">Item text<textarea rows={16} value={text} onInput={(e) => setText(e.currentTarget.value)} /></label>
        <div class="row"><button onClick={() => setText(SAMPLE)}>Try an example</button><button disabled={!text} onClick={() => setText('')}>Clear</button></div>
        {error && <p class="error" role="alert">{error}</p>}
      </div>
      <div class="stack" style="gap:1.75rem" aria-live="polite">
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
      </div>
    </div>
  );
}
