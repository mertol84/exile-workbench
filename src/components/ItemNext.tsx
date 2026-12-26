import type { Checked, Known } from '../lib/check';
import type { Item } from '../lib/item';

/** Where to take the item after the check. */
export default function ItemNext(_: { text: string; item: Item; known: Known | null; checked: Checked[] }) {
  return null;
}
