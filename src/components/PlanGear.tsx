// The planner's equipment: the slots of the game's inventory, with the weapons of the chosen set.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import '../styles/character.css';
import { baseFinder, cardOf, glyphOf, iconFinder, type BaseStats, type Icons } from '../lib/card';
import { readPlanItem } from '../lib/planEngine';
import { handsOf } from '../lib/planStats';
import { ROMAN, type WeaponSet } from '../lib/weaponSets';
import type { Gear } from '../lib/pob';
import { useJson } from '../lib/useJson';
import { ItemCard } from './Inventory';
import { ItemGlyph } from './ItemGlyph';

const AREA = { Helmet: 'helm', Amulet: 'amu', 'Ring 1': 'r1', 'Body Armour': 'body', 'Ring 2': 'r2', Gloves: 'glov', Belt: 'belt', Boots: 'boot' };
/** Item kinds as Path of Building names them that go in the off hand. */
const OFF = /^(Quiver|Focus|Targe|Buckler|Crest Shield|Tower Shield|Shield)$/;
const fits = (slot: string, type: string) => {
  if (slot.startsWith('Weapon 2')) return OFF.test(type) || !/^(Helmet|Body Armour|Gloves|Boots|Belt|Amulet|Ring|Jewel|Flask|Charm|Bow|Staff|Crossbow|Talisman)$/.test(type);
  if (slot.startsWith('Weapon 1')) return !OFF.test(type) && !/^(Helmet|Body Armour|Gloves|Boots|Belt|Amulet|Ring|Jewel|Flask|Charm)$/.test(type);
  return slot.replace(/ \d$/, '') === type;
};

export function PlanGear({ gear, active, changed, put }: { gear: Map<string, Gear>; active: WeaponSet; /** Slots set by hand. */ changed: Record<string, string | null>; put(slot: string, item: string | null | undefined): void }) {
  const { data: stats } = useJson<BaseStats>('/data/base-stats.json'), find = useMemo(() => stats && baseFinder(stats), [stats]);
  const { data: icons } = useJson<Icons>('/data/icons.json'), iconOf = useMemo(() => icons && iconFinder(icons), [icons]);
  const [broken, setBroken] = useState<string[]>([]), [picked, setPicked] = useState('Weapon 1'), [text, setText] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [main, off] = handsOf(active), slots: [string, string][] = [[main, 'w1'], [off, 'w2'], ...Object.entries(AREA)];
  // Changing weapon set keeps the same hand open.
  const slot = picked.startsWith('Weapon 1') ? main : picked.startsWith('Weapon 2') ? off : picked, g = gear.get(slot);
  const nameOf = (s: string) => (s.startsWith('Weapon 1') ? `Main hand, set ${ROMAN[active]}` : s.startsWith('Weapon 2') ? `Off hand, set ${ROMAN[active]}` : s);
  const artOf = (x: Gear) => { const src = iconOf?.(x); return src && !broken.includes(src) ? src : undefined; }, spoil = (src?: string) => { if (src) setBroken((b) => [...b, src]); };
  const now = useRef(slot); now.current = slot;
  useEffect(() => { setText(''); setError(''); }, [slot]);
  const equip = async (e: Event) => {
    e.preventDefault(); setBusy(true); setError('');
    const to = slot;
    try {
      const item = await readPlanItem(text);
      if (!fits(to, item.type)) throw new Error(`${item.name} is a ${item.type.toLowerCase()}, which does not go in this slot.`);
      put(to, item.raw); if (now.current === to) setText('');
    } catch (x) { if (now.current === to) setError((x as Error).message); }
    setBusy(false);
  };
  return <div class="stack pl-gear">
    <div class="doll"><div class="doll-grid">{slots.map(([name, area]) => { const x = gear.get(name), art = x && artOf(x);
      return <button key={area} type="button" class={`doll-slot ${x ? `rarity-${x.rarity}` : 'none'}${area[0] === 'w' ? ` set-${active}` : ''}`} style={{ gridArea: area }} aria-pressed={name === slot} aria-label={`${nameOf(name)}: ${x ? x.name : 'empty'}`} onClick={() => setPicked(name)}>
        {art ? <img src={art} alt="" loading="lazy" draggable={false} onError={() => spoil(art)} /> : <ItemGlyph kind={x ? cardOf(x, find).glyph : glyphOf(area === 'w1' ? 'Weapon 1' : area === 'w2' ? 'Weapon 2' : name)} />}</button>; })}</div></div>
    <section class="stack" aria-label={nameOf(slot)} style="gap:.75rem">
      {g ? <div class={`card rarity-${g.rarity}`}><ItemCard g={g} card={cardOf(g, find)} icons={icons} art={artOf(g)} onBroken={() => spoil(artOf(g))}><p class="card-slot">{nameOf(slot)}</p></ItemCard></div>
        : <><h2>{nameOf(slot).split(',')[0]}{slot.startsWith('Weapon') && <span class="pl-of">weapon set {ROMAN[active]}</span>}</h2><p class="muted">Nothing here. Paste an item to put one in.</p></>}
      <div class="row">{g && <button type="button" onClick={() => put(slot, null)}>Take off</button>}{slot in changed && <button type="button" onClick={() => put(slot, undefined)}>Undo changes to this slot</button>}</div>
      <form class="stack" style="gap:.6rem" onSubmit={equip}>
        <label class="field">{g ? 'Swap for an item copied from the game' : 'Item copied from the game'}<textarea rows={4} spellcheck={false} autocomplete="off" value={text} placeholder={`Item Class: ${g ? cardOf(g, find).cls ?? 'Rings' : 'Rings'}\nRarity: Rare`} onInput={(e) => { setText(e.currentTarget.value); setError(''); }} /></label>
        {error && <p class="ch-error" role="alert">{error}</p>}
        <button class="main" disabled={!text.trim() || busy}>{busy ? 'Reading…' : 'Put on item'}</button>
        <p class="small muted">Point at an item in the game and press Ctrl+C. Items are not part of the build's link.</p>
      </form>
    </section>
  </div>;
}
