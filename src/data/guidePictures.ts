// The pictures a guide section can show, by name. Guides come from strangers, so a guide names one of these instead of giving an address.
// The files are public/guides/<name>.webp. Node art and tree data: Grinding Gear Games, through RePoE (Atlas.json) and MrWinRock/exile-atlas.
export interface GuidePicture { w: number; h: number; alt: string }
export const GUIDE_PICTURES: Record<string, GuidePicture> = {
  'atlas-tree': { w: 2207, h: 5298, alt: 'The main Atlas tree with 49 nodes numbered in the order to take them, starting at the bottom. The same order is written below.' },
  'abyss-tree': { w: 2382, h: 2245, alt: 'The Abyss tree with 18 large nodes numbered in the order to take them. The same order is written below.' },
};
