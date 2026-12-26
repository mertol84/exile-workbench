import { useMemo } from 'preact/hooks';
import { iconFinder, type Icons } from './card';
import type { SavedCharacter } from './character';
import type { Gear } from './pob';
import { useSaved } from './store';
import { useJson } from './useJson';

/** The connected character's jewels by the passive tree socket each one sits in, with the address of its picture. */
export function useJewels() {
  const me = useSaved<SavedCharacter>('character'), { data: icons } = useJson<Icons>('/data/icons.json');
  return useMemo(() => {
    const find = icons && iconFinder(icons), out = new Map<number, { jewel: Gear; art?: string }>();
    for (const jewel of me?.jewels ?? []) if (jewel.node) out.set(jewel.node, { jewel, art: find?.(jewel) });
    return out;
  }, [me, icons]);
}
