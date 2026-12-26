import { useEffect, useMemo, useState } from 'preact/hooks';
import game from '../data/game.json';
import { url } from '../lib/url';
import { filesFor, groupFor, parseItem, type Item } from '../lib/item';
import { checkItem, type Found } from '../lib/check';
import type { ItemClass } from '../lib/mods';
import ItemNext from './ItemNext';
import ItemResult from './ItemResult';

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

/** `brief` is the home page version, which opens on the example. */
export default function ItemCheck({ brief = false }: { brief?: boolean }) {
  const [text, setText] = useState(brief ? SAMPLE : ''), [found, setFound] = useState<Found>(null);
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
  const known = found && typeof found === 'object' ? found : null, checked = item ? checkItem(item, known) : [];
  return (
    <div class={brief ? 'split flip brief-item' : 'split flip'}>
      <div class="stack">
        <label class="field">Item text<textarea rows={16} value={text} onInput={(e) => setText(e.currentTarget.value)} /></label>
        <div class="row"><button onClick={() => setText(SAMPLE)}>Try an example</button><button disabled={!text} onClick={() => setText('')}>Clear</button></div>
        {error && <p class="error" role="alert">{error}</p>}
      </div>
      <div class="stack" style="gap:1.75rem">
        <ItemResult item={item} checked={checked} found={found} brief={brief} />
        {item && !brief && <ItemNext text={text} item={item} known={known} checked={checked} />}
      </div>
    </div>
  );
}
