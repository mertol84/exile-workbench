import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import '../styles/character.css';
import type { Gear } from '../lib/pob';
import type { ComponentChildren } from 'preact';
import { baseFinder, cardOf, gemIcon, glyphOf, iconFinder, runeIcon, type BaseStats, type Card, type Glyph, type Icons } from '../lib/card';
import { useJson } from '../lib/useJson';
import { useTip } from '../lib/useTip';
import { rankOf, type Gem as GemInfo } from '../lib/supports';
import type { SkillFile } from '../lib/skillInfo';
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
  // "Grants Skill: Level 11 Spark" gets the skill's gem in front of it.
  const line = (l: string) => { const skill = l.match(/^Grants Skill: (?:Level \d+ )?(.+)$/)?.[1]; return skill ? <Gem name={skill} icons={icons}>{l}</Gem> : l; };
  const parts = [
    ((card.cls && card.cls !== labelOf(g.slot)) || card.props.length > 0) && <>{card.cls && card.cls !== labelOf(g.slot) && <p class="card-class">{card.cls}</p>}{card.props.map((p) => <p key={p.label}><span class="muted">{p.label}: </span><span class={p.tint ? `tint-${p.tint}` : p.changed ? 'changed' : undefined}>{p.value}</span></p>)}</>,
    (card.requires || g.level) && <>{card.requires && <p><span class="muted">Requires </span>{card.requires}</p>}{g.level && <p><span class="muted">Item Level: </span>{g.level}</p>}</>,
    (card.runes.length > 0 || !!g.sockets || !!g.runes?.length) && <>
      {(!!g.sockets || !!g.runes?.length) && <div class="card-sockets" role="img" aria-label={[g.runes?.length ? `Socketed: ${g.runes.join(', ')}` : '', open > 0 ? `${open} empty ${open === 1 ? 'socket' : 'sockets'}` : ''].filter(Boolean).join('. ')}>
        {g.runes?.map((n, i) => <Socket key={i} src={icons && runeIcon(icons, n)} />)}{Array.from({ length: open }, (_, i) => <Socket key={`open ${i}`} />)}</div>}
      {card.runes.map((l, i) => <p key={i} class="card-rune">{l}</p>)}{!!g.runes?.length && <p class="small muted">{g.runes.join(', ')}</p>}</>,
    card.implicits.length > 0 && card.implicits.map((l, i) => <p key={i} class="card-implicit">{line(l)}</p>),
    card.mods.length > 0 ? card.mods.map((l, i) => <p key={i} class="card-mod">{line(l)}</p>) : !card.implicits.length && !card.runes.length && <p class="muted">No modifiers.</p>,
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
  const { over, root, tip, on: opens } = useTip<Gear>(), [lit, setLit] = useState<Gear | null>(null);
  const tipId = useId(), fresh = useRef<Gear | null>(null);
  const hover = over && all.includes(over.it) && !pins.includes(over.it) ? over.it : null;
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
      aria-label={`${labelOf(name)}: ${g.name}${g.base ? `, ${g.base}` : ''}`} aria-describedby={hover === g ? tipId : undefined} {...opens(g)}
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
      {pins.length ? <ul class="bare pinned-list">{pins.map((g) => <li key={all.indexOf(g)} data-card={all.indexOf(g)} class={`card rarity-${g.rarity}${over?.it === g ? ' lit' : ''}`} onMouseEnter={() => setLit(g)} onMouseLeave={() => setLit(null)}>
        <ItemCard g={g} card={cards.get(g)!} icons={icons} art={artOf(g)} onBroken={() => spoil(artOf(g))}><p class="card-slot">{labelOf(g.slot)}</p><button type="button" class="unpin" aria-label={`Unpin ${g.name}`} onClick={() => { setLit(null); toggle(g); }}>Unpin</button></ItemCard></li>)}</ul>
        : <p class="muted pinned-none"><span class="can-hover">Point at an item to read it, and click it to pin it here. </span><span class="no-hover">Tap an item to pin it here. </span>Pin two or more to compare them.</p>}
    </div>
    {hover && <div key={all.indexOf(hover)} class={`card tip-card rarity-${hover.rarity}`} id={tipId} role="tooltip" ref={tip}><ItemCard g={hover} card={cards.get(hover)!} icons={icons} art={artOf(hover)} onBroken={() => spoil(artOf(hover))}><p class="card-slot">{labelOf(hover.slot)}</p></ItemCard><p class="card-foot">Click to pin</p></div>}
  </div>;
}
/** A gem's picture with its name, or other words, after it. The picture is left out when the data has none or it does not load. */
function Gem({ name, icons, children }: { name: string; icons?: Icons; children?: ComponentChildren }) {
  const src = icons && gemIcon(icons, name), [broken, setBroken] = useState(false);
  return <span class="gem">{src && !broken && <img src={src} alt="" loading="lazy" draggable={false} onError={() => setBroken(true)} />}{children ?? name}</span>;
}
/** in: the gem this skill is socketed in, such as Cast on Critical. */
type Skill = { n: string; s: string[]; in?: string };
/** A support as the gem data knows it. Codes may leave the rank out, so "Pierce" finds "Pierce I". */
const supportOf = (gems: GemInfo[] | undefined, name: string) => gems?.find((g) => g.t === 'support' && g.n === name) ?? gems?.find((g) => g.t === 'support' && rankOf(g.n).family === name);
/** One skill as a card: its gem, what it does, and each support with what that adds. */
function SkillCard({ skill, held = [], holder, gems, icons, children }: { skill: Skill; held?: Skill[]; holder?: Skill; gems?: GemInfo[]; icons?: Icons; children?: ComponentChildren }) {
  const gem = gems?.find((g) => g.t !== 'support' && g.n === skill.n), { data: file } = useJson<SkillFile>(gem?.f ? `/data/skills/${gem.f}.json` : null);
  const src = icons && gemIcon(icons, skill.n), [broken, setBroken] = useState(false), text = file?.parts[0]?.text, sups = holder ? holder.s : skill.s;
  return <>
    <div class="card-head"><h3>{skill.n}</h3>{children}</div>
    {src && !broken && <div class="card-art"><img src={src} alt="" draggable={false} onError={() => setBroken(true)} /></div>}
    <div class="card-body">
      {text && <div class="card-part"><p>{text}</p></div>}
      {held.length > 0 && <div class="card-part"><p class="muted">Socketed skills</p><ul class="bare card-held">{held.map((x, i) => <li key={i}><Gem name={x.n} icons={icons} /></li>)}</ul></div>}
      {holder && <div class="card-part"><p class="muted">Socketed in <Gem name={holder.n} icons={icons} />.{holder.s.length > 0 && ' Its supports work on this skill where they fit.'}</p></div>}
      <div class="card-part">{sups.length ? <ul class="bare card-supports">{sups.map((x) => { const sup = supportOf(gems, x); return <li key={x}><strong><Gem name={x} icons={icons} /></strong>
        {sup?.s?.length ? sup.s.map((l, i) => <p key={i} class="card-mod">{l}</p>) : sup?.d && <p class="muted">{sup.d}</p>}</li>; })}</ul> : <p class="muted">No supports.</p>}</div>
    </div>
  </>;
}
/**
 * Each skill with its supports beside it, and the skills socketed in it under its name. Skills without either share one line. Pointing at a skill, or moving to it
 * with the keyboard, shows its card. Choosing it pins the card under the list.
 */
export function SkillLinks({ skills }: { skills: Skill[] }) {
  const { data: icons } = useJson<Icons>('/data/icons.json'), { data: gems } = useJson<GemInfo[]>('/data/gems.json');
  const { over, root, tip, on } = useTip<Skill>(), tipId = useId(), fresh = useRef<Skill | null>(null);
  const [kept, setKept] = useState<Skill[]>([]), pins = kept.filter((s) => skills.includes(s)), hover = over && skills.includes(over.it) && !pins.includes(over.it) ? over.it : null;
  const toggle = (s: Skill) => { if (!pins.includes(s)) fresh.current = s; setKept(pins.includes(s) ? pins.filter((x) => x !== s) : [s, ...pins]); };
  useEffect(() => {
    const s = fresh.current; fresh.current = null;
    if (s && matchMedia('(hover: none)').matches) root.current?.querySelector(`[data-card="${skills.indexOf(s)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  const tone = (s: Skill) => { const c = gems?.find((g) => g.t !== 'support' && g.n === s.n)?.c; return c ? ` gem-${c}` : ''; };
  const name = (s: Skill) => <button type="button" class="skill-name" aria-pressed={pins.includes(s)} aria-describedby={hover === s ? tipId : undefined} {...on(s)} onClick={() => toggle(s)}><Gem name={s.n} icons={icons} /></button>;
  // A skill socketed in another is listed under it, unless the one that holds it is missing from the list.
  const holderOf = (s: Skill) => (s.in ? skills.find((x) => x !== s && !x.in && x.n === s.in) : undefined), heldBy = (s: Skill) => skills.filter((x) => holderOf(x) === s);
  const tops = skills.filter((s) => !holderOf(s)), full = (s: Skill) => s.s.length > 0 || heldBy(s).length > 0, alone = tops.filter((s) => !full(s));
  const card = (s: Skill, more?: ComponentChildren) => <SkillCard skill={s} held={heldBy(s)} holder={holderOf(s)} gems={gems} icons={icons}>{more}</SkillCard>;
  return <div class="stack skill-view" ref={root}>
    <ul class="bare skill-rows">{tops.filter(full).map((s, i) => { const held = heldBy(s); return <li key={i}>
      <div class="skill-main"><strong>{name(s)}</strong>{held.length > 0 && <ul class="bare skill-held" aria-label={`Skills socketed in ${s.n}`}>{held.map((x, n) => <li key={n}>{name(x)}</li>)}</ul>}</div>
      {s.s.length > 0 && <ul class="bare" aria-label={`Supports for ${s.n}`}>{s.s.map((x) => <li key={x}><Gem name={x} icons={icons} /></li>)}</ul>}</li>; })}</ul>
    {alone.length > 0 && <div class="skill-alone"><span class="muted">Without supports:</span><ul class="bare">{alone.map((s, i) => <li key={i}>{name(s)}</li>)}</ul></div>}
    {pins.length > 0 && <ul class="bare pinned-list">{pins.map((s) => <li key={skills.indexOf(s)} data-card={skills.indexOf(s)} class={`card skill-card${tone(s)}`}>
      {card(s, <button type="button" class="unpin" aria-label={`Unpin ${s.n}`} onClick={() => toggle(s)}>Unpin</button>)}</li>)}</ul>}
    {hover && <div key={skills.indexOf(hover)} class={`card tip-card skill-card${tone(hover)}`} id={tipId} role="tooltip" ref={tip}>{card(hover)}<p class="card-foot">Click to pin</p></div>}
  </div>;
}
