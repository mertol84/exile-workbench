import { useSaved } from '../lib/store';
import { url } from '../lib/url';
import type { SavedCharacter } from '../lib/character';
/** The connected character in the header. */
export default function Badge() {
  const c = useSaved<SavedCharacter>('character');
  if (c === undefined) return null;
  return <a class={c ? 'badge on' : 'badge'} href={url('/character')}>{c ? `Level ${c.level} ${c.asc || c.cls}` : <>Connect<span class="more"> character</span></>}</a>;
}
