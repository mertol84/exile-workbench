import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import '../styles/character.css';
import type { Gear } from '../lib/pob';
import type { ComponentChildren } from 'preact';
import { baseFinder, cardOf, gemIcon, glyphOf, iconFinder, runeIcon, type BaseStats, type Card, type Glyph, type Icons } from '../lib/card';
import { useJson } from '../lib/useJson';
import { ItemGlyph } from './ItemGlyph';

/** Where each slot sits on the doll, as in the in-game inventory. */
const AREA: Record<string, string> = { 'Weapon 1': 'w1', Helmet: 'helm', Amulet: 'amu', 'Weapon 2': 'w2', 'Ring 1': 'r1', 'Body Armour': 'body', 'Ring 2': 'r2', Gloves: 'glov', Belt: 'belt', Boots: 'boot' };
const LABEL: Record<string, string> = { 'Weapon 1': 'Main hand', 'Weapon 2': 'Off hand' };
/** Items several cells tall in the game's inventory, which get a taller picture on their card. */
const TALL: Glyph[] = ['sword', 'axe', 'mace', 'spear', 'staff', 'wand', 'bow', 'crossbow', 'shield', 'quiver', 'body'];
const labelOf = (slot: string) => LABEL[slot] ?? slot;

/** One socket on a card: the rune's picture in a ring, or an empty ring when nothing is socketed or the picture did not load. */
function Socket({ src }: { src?: string }) {
  const [broken, setBroken] = useState(false);
  return <span class={src && !broken ? 'socket' : 'socket none'}>{src && !broken && <img src={src} alt="" draggable={false} onError={() => setBroken(true)} />}</span>;
}
/** One item as the game shows it: name, numbers, then runes, implicits and modifiers. */
export function ItemCard({ g, card, art, icons, onBroken, children }: { g: Gear; card: Card; /** Where rune pictures are found. */ icons?: Icons; /** Address of the item's picture, when it has one. */ art?: string; onBroken?: () => void; children?: ComponentChildren }) {
  const open = Math.max(0, (g.sockets ?? 0) - (g.runes?.length ?? 0));
  const parts = [
    ((card.cls && card.cls !== labelOf(g.slot)) || card.props.length > 0) && <>{card.cls && card.cls !== labelOf(g.slot) && <p class="card-class">{card.cls}</p>}{card.props.map((p) => <p key={p.label}><span class="muted">{p.label}: </span><span class={p.tint ? `tint-${p.tint}` : p.changed ? 'changed' : undefined}>{p.value}</span></p>)}</>,
    (card.requires || g.level) && <>{card.requires && <p><span class="muted">Requires </span>{card.requires}</p>}{g.level && <p><span class="muted">Item Level: </span>{g.level}</p>}</>,
    (card.runes.length > 0 || !!g.sockets || !!g.runes?.length) && <>
      {(!!g.sockets || !!g.runes?.length) && <div class="card-sockets" role="img" aria-label={[g.runes?.length ? `Socketed: ${g.runes.join(', ')}` : '', open > 0 ? `${open} empty ${open === 1 ? 'socket' : 'sockets'}` : ''].filter(Boolean).join('. ')}>
        {g.runes?.map((n, i) => <Socket key={i} src={icons && runeIcon(icons, n)} />)}{Array.from({ length: open }, (_, i) => <Socket key={`open ${i}`} />)}</div>}
      {card.runes.map((l, i) => <p key={i} class="card-rune">{l}</p>)}{!!g.runes?.length && <p class="small muted">{g.runes.join(', ')}</p>}</>,
    card.implicits.length > 0 && card.implicits.map((l, i) => <p key={i} class="card-implicit">{l}</p>),
    card.mods.length > 0 ? card.mods.map((l, i) => <p key={i} class="card-mod">{l}</p>) : !card.implicits.length && !card.runes.length && <p class="muted">No modifiers.</p>,
    card.marks.length > 0 && card.marks.map((l) => <p key={l} class="card-mark">{l}</p>),
  ].filter(Boolean);
  return <>
    <div class="card-head"><h3>{g.name}</h3>{g.base && <p>{g.base}</p>}{children}</div>
    {art && <div class={TALL.includes(card.glyph) ? 'card-art tall' : 'card-art'}><img src={art} alt="" draggable={false} onError={onBroken} /></div>}
    <div class="card-body">{parts.map((part, i) => <div key={i} class="card-part">{part}</div>)}</div>
  </>;
}

/**
 * Equipped items laid out as in the in-game inventory. Pointing at one, or moving to it with the keyboard, shows its
 * card beside it. Choosing it pins the card, so several can be read side by side.
 */
export function Inventory({ gear, jewels }: { gear: Gear[]; jewels: Gear[] }) {
  const { data: stats } = useJson<BaseStats>('/data/base-stats.json'), find = useMemo(() => stats && baseFinder(stats), [stats]);
  const { data: icons } = useJson<Icons>('/data/icons.json'), iconOf = useMemo(() => icons && iconFinder(icons), [icons]);
  // Pictures that did not load fall back to the line drawing.
  const [broken, setBroken] = useState<string[]>([]);
  const all = useMemo(() => [...gear, ...jewels], [gear, jewels]), cards = useMemo(() => new Map(all.map((g) => [g, cardOf(g, find)])), [all, find]);
  const [kept, setKept] = useState<Gear[]>([]), pins = kept.filter((g) => all.includes(g));
  const [over, setOver] = useState<{ g: Gear; el: HTMLElement } | null>(null), [lit, setLit] = useState<Gear | null>(null);
  const tipId = useId(), root = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), fresh = useRef<Gear | null>(null);
  const hover = over && all.includes(over.g) && !pins.includes(over.g) ? over : null;

  // The card goes to the right of its slot, or to the left when there is no room, and stays inside the window.
  useLayoutEffect(() => {
    const el = tip.current, box = root.current;
    if (!hover || !el || !box) return;
    const slot = hover.el.getBoundingClientRect(), home = box.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, gap = 12, edge = 8;
    const wide = document.documentElement.clientWidth;
    const left = slot.right + gap + w <= wide - edge ? slot.right + gap : slot.left - gap - w >= edge ? slot.left - gap - w : Math.max(edge, Math.min(wide - edge - w, slot.left));
    const beside = left >= slot.right || left + w <= slot.left;
    const top = beside ? Math.max(edge, Math.min(innerHeight - edge - h, slot.top)) : slot.bottom + gap;
    el.style.left = `${left - home.left}px`; el.style.top = `${top - home.top}px`; el.style.visibility = 'visible';
  }, [hover?.g, hover?.el, find, iconOf, broken]);
  useEffect(() => {
    if (!over) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOver(null); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [over]);
  // Without a pointer to hover with, the pinned card may open below the screen, so bring it into view.
  useEffect(() => {
    const g = fresh.current; fresh.current = null;
    if (g && matchMedia('(hover: none)').matches) root.current?.querySelector(`[data-card="${all.indexOf(g)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  const toggle = (g: Gear) => { if (!pins.includes(g)) fresh.current = g; setKept(pins.includes(g) ? pins.filter((x) => x !== g) : [g, ...pins]); };

  const artOf = (g: Gear) => { const src = iconOf?.(g); return src && !broken.includes(src) ? src : undefined; }, spoil = (src?: string) => { if (src) setBroken((b) => [...b, src]); };
  const slot = (name: string, g: Gear | undefined, key: string, area?: string) => {
    const style = area ? { gridArea: area } : undefined;
    if (!g) return <div key={key} class="doll-slot none" style={style} role="img" aria-label={`${labelOf(name)}, empty`}><ItemGlyph kind={glyphOf(name)} /></div>;
    const on = pins.includes(g), art = artOf(g);
    return <button key={key} type="button" class={`doll-slot rarity-${g.rarity}${lit === g ? ' lit' : ''}`} style={style} aria-pressed={on}
      aria-label={`${labelOf(name)}: ${g.name}${g.base ? `, ${g.base}` : ''}`} aria-describedby={hover?.g === g ? tipId : undefined}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOver({ g, el: e.currentTarget }); }} onPointerLeave={() => setOver(null)}
      onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setOver({ g, el: e.currentTarget }); }} onBlur={() => setOver(null)}
      onClick={() => toggle(g)}>{art ? <img src={art} alt="" loading="lazy" draggable={false} onError={() => spoil(art)} /> : <ItemGlyph kind={cards.get(g)!.glyph} />}</button>;
  };
  const worn = gear.filter((g) => !AREA[g.slot]), order = (g: Gear) => (/^Flask 1/.test(g.slot) ? 0 : /^Charm/.test(g.slot) ? 1 : /^Flask/.test(g.slot) ? 2 : 3);
  const extras = [...worn].sort((a, b) => order(a) - order(b));
  return <div class="doll-view" ref={root}>
    <div class="doll">
      <div class="doll-grid">{Object.entries(AREA).map(([name, area]) => slot(name, gear.find((g) => g.slot === name), name, area))}</div>
      {extras.length > 0 && <div class="doll-row">{extras.map((g, i) => slot(g.slot, g, `extra ${i}`))}</div>}
      {jewels.length > 0 && <div class="doll-jewels"><span class="small muted">Jewels</span><div class="doll-row">{jewels.map((g, i) => slot(`Jewel ${i + 1}`, g, `jewel ${i}`))}</div></div>}
    </div>
    <div class="pinned">
      <div class="ch-head"><h3>Pinned items</h3>
        <div class="row">{pins.length < all.length && <button type="button" onClick={() => setKept(all)}>Pin all</button>}{pins.length > 0 && <button type="button" onClick={() => setKept([])}>Unpin all</button>}</div></div>
      {pins.length ? <ul class="bare pinned-list">{pins.map((g) => <li key={all.indexOf(g)} data-card={all.indexOf(g)} class={`card rarity-${g.rarity}${over?.g === g ? ' lit' : ''}`} onMouseEnter={() => setLit(g)} onMouseLeave={() => setLit(null)}>
        <ItemCard g={g} card={cards.get(g)!} icons={icons} art={artOf(g)} onBroken={() => spoil(artOf(g))}><p class="card-slot">{labelOf(g.slot)}</p><button type="button" class="unpin" aria-label={`Unpin ${g.name}`} onClick={() => { setLit(null); toggle(g); }}>Unpin</button></ItemCard></li>)}</ul>
        : <p class="muted pinned-none"><span class="can-hover">Point at an item to read it, and click it to pin it here. </span><span class="no-hover">Tap an item to pin it here. </span>Pin two or more to compare them.</p>}
    </div>
    {hover && <div key={all.indexOf(hover.g)} class={`card tip-card rarity-${hover.g.rarity}`} id={tipId} role="tooltip" ref={tip}><ItemCard g={hover.g} card={cards.get(hover.g)!} icons={icons} art={artOf(hover.g)} onBroken={() => spoil(artOf(hover.g))}><p class="card-slot">{labelOf(hover.g.slot)}</p></ItemCard><p class="card-foot">Click to pin</p></div>}
  </div>;
}
/** A gem's name with its picture in front. The picture is left out when the data has none or it does not load. */
function Gem({ name, icons }: { name: string; icons?: Icons }) {
  const src = icons && gemIcon(icons, name), [broken, setBroken] = useState(false);
  return <span class="gem">{src && !broken && <img src={src} alt="" loading="lazy" draggable={false} onError={() => setBroken(true)} />}{name}</span>;
}
/** Each skill with its supports beside it. Skills without supports share one line. */
export function SkillLinks({ skills }: { skills: { n: string; s: string[] }[] }) {
  const { data: icons } = useJson<Icons>('/data/icons.json'), alone = skills.filter((s) => !s.s.length);
  return <div class="stack">
    <ul class="bare skill-rows">{skills.filter((s) => s.s.length).map((s, i) => <li key={i}><strong><Gem name={s.n} icons={icons} /></strong><ul class="bare" aria-label={`Supports for ${s.n}`}>{s.s.map((x) => <li key={x}><Gem name={x} icons={icons} /></li>)}</ul></li>)}</ul>
    {alone.length > 0 && <div class="skill-alone"><span class="muted">Without supports:</span><ul class="bare">{alone.map((s, i) => <li key={i}><Gem name={s.n} icons={icons} /></li>)}</ul></div>}
  </div>;
}
