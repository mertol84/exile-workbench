import '../styles/items.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import game from '../data/game.json';
import { url } from '../lib/url';
import { filesFor, groupFor, parseItem, type Item } from '../lib/item';
import { checkItem, type Found } from '../lib/check';
import type { ItemClass } from '../lib/mods';
import { useStored } from '../lib/store';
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
  // Which of the two never changes for a component on the page, so the order of hooks is safe.
  const [text, setText] = brief ? useState(SAMPLE) : useStored('item-check', ''), [found, setFound] = useState<Found>(null);
  const [open, setOpen] = useState(false), [puts, setPuts] = useState(0), box = useRef<HTMLTextAreaElement>(null), entering = useRef(false);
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
  // Typing never resizes a box that still holds an item. Pasting does, as the text has then done its job.
  const settled = !!item && !open, small = settled && !brief;
  // Forget a height dragged by hand, and show the item's name rather than its last lines.
  useLayoutEffect(() => { box.current!.style.height = ''; if (small) box.current!.scrollTop = 0; }, [small, puts]);
  const put = (t: string) => { setText(t); setOpen(false); setPuts((n) => n + 1); };
  const input = (e: InputEvent & { currentTarget: HTMLTextAreaElement }) => {
    const t = e.currentTarget.value;
    if (/paste|drop/i.test(e.inputType) || (e.data?.length ?? 0) > 20) put(t); else { setText(t); if (!settled) setOpen(true); }
  };
  return (
    <div class={`split flip items-tool${brief ? ' brief-item' : ''}${small ? ' item-read' : ''}`}>
      <div class="stack item-in">
        <label class="field">Item text<textarea ref={box} rows={small ? 3 : 16} value={text} onInput={input}
          onPaste={(e) => { if (/^\s*rarity:/im.test(e.clipboardData?.getData('text') ?? '')) e.currentTarget.select(); /* a whole item replaces the old one */ }}
          onFocus={(e) => settled && e.currentTarget.select()} onMouseDown={(e) => { entering.current = document.activeElement !== e.currentTarget; }}
          onClick={(e) => { const t = e.currentTarget; if (settled && entering.current && t.selectionStart === t.selectionEnd) t.select(); /* the click undid the selection */ }} /></label>
        <div class="row">{item && !brief ? <button key="edit" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Done' : 'Edit text'}</button> : <button key="example" onClick={() => put(SAMPLE)}>Try an example</button>}<button disabled={!text} onClick={() => put('')}>Clear</button></div>
        {error && <p class="error" role="alert">{error}</p>}
      </div>
      <div class="stack" style="gap:1.75rem">
        <ItemResult item={item} checked={checked} found={found} brief={brief} />
        {item && !brief && <ItemNext text={text} item={item} known={known} checked={checked} />}
      </div>
    </div>
  );
}
