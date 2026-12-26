export interface Mod { t: string; n: string; l: number; g: string[] }
export interface Family { affix: 'prefix' | 'suffix'; tiers: string[] }
export interface ItemClass { groups: { bases: string[]; families: Family[] }[]; mods: Record<string, Mod> }
