import game from '../data/game.json';
import type { Checked, Known } from '../lib/check';
import { handoffs, send } from '../lib/handoff';
import type { Item } from '../lib/item';
import { canJudge } from '../lib/sell';
import { save } from '../lib/store';
import { url } from '../lib/url';

/** Where to take the item after the check. */
export default function ItemNext({ text, item, known, checked }: { text: string; item: Item; known: Known | null; checked: Checked[] }) {
  const { upgrade, crafting } = handoffs(text, item, known, checked, game.itemClasses);
  // A click that opens another tab leaves this one here, so it must not keep an item for a later visit.
  const here = (e: MouseEvent) => !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey);
  const sell = item.rarity === 'unique' || (!!known && canJudge(known.file) && checked.length > 0);
  if (!upgrade && !crafting && !sell) return null;
  return (
    <section class="stack item-next">
      <h3>Use this item</h3>
      <div class="row">
        {upgrade && <a class="button main" href={url('/upgrade')} onClick={(e) => here(e) && send('upgrade', upgrade)}>Compare with equipped</a>}
        {sell && <a class="button" href={url('/sell')} onClick={() => save('sell-check', text)}>Is it worth selling?</a>}
        {crafting && <a class="button" href={url('/crafting')} onClick={(e) => here(e) && send('crafting', crafting)}>Open in Crafting</a>}
      </div>
      {crafting?.guessed && <p class="small muted">{crafting.ids.length ? 'Modifiers with estimated tiers are not carried into Crafting.' : 'Only the type, base and item level are carried into Crafting, because this text does not give exact tiers.'}</p>}
    </section>
  );
}
