export interface Mod { t: string; n: string; l: number; g: string[] }
export interface Family { affix: 'prefix' | 'suffix'; tiers: string[] }
export interface ItemClass { groups: { bases: string[]; families: Family[] }[]; mods: Record<string, Mod> }
/** Most prefixes, and most suffixes, a rare item (magic for flasks and charms) can have. Null when unknown. */
export const limitFor = (file: string) => (/flask|charm/.test(file) ? 1 : file === 'jewels.json' ? 2 : /tablet|relic/.test(file) ? null : 3);
