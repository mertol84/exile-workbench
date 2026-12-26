import type { Glyph } from '../lib/card';

/** Line drawings that stand in for item art, on a 24 by 24 grid. Each entry is one or more paths, with circles as [cx, cy, r]. */
const ART: Record<Glyph, { d: string; o?: [number, number, number][] }> = {
  sword: { d: 'M12 2l2 3v10h-4V5zM7 15h10M12 15v5', o: [[12, 21, 1]] },
  axe: { d: 'M11 2v20M11 5c4-2 8 0 9 3-1 3-5 5-9 3' },
  mace: { d: 'M12 11v11M12 1v2M6 7H4M20 7h-2', o: [[12, 7, 4]] },
  spear: { d: 'M12 10v12M12 2l2.5 5-2.5 3-2.5-3z' },
  staff: { d: 'M12 8v14M9 11h6', o: [[12, 5, 3]] },
  wand: { d: 'M12 9v12M12 2l1.6 3.5L12 9l-1.6-3.5zM17.5 3.5v3M16 5h3' },
  bow: { d: 'M8 3c8 3 8 15 0 18M8 3v18M4 12h12M14 10l2 2-2 2' },
  crossbow: { d: 'M12 2v20M3 11c3-6 15-6 18 0M3 11h18M9.5 22h5M10.5 4L12 2l1.5 2' },
  shield: { d: 'M12 3l7 2v6c0 5-3 8-7 10-4-2-7-5-7-10V5zM12 8v8M9 12h6' },
  focus: { d: 'M12 15v5M8 20h8M12 8v4M10 10h4', o: [[12, 10, 5]] },
  quiver: { d: 'M8 9h8l-1 12H9zM10 9V4M12 9V3M14 9V4' },
  helmet: { d: 'M5 12a7 7 0 0 1 14 0v7h-5v-5h-4v5H5zM12 5V3' },
  body: { d: 'M8 4l4 2 4-2 4 3-2 4v9H6v-9L4 7zM6 16h12M12 6v10' },
  gloves: { d: 'M8 21v-5l-3-3v-3a1.5 1.5 0 0 1 3 0V6a2 2 0 0 1 4 0 2 2 0 0 1 4 0v9l-1 6zM8 17.5h7.6' },
  boots: { d: 'M7 3h6v9c3 0 6 2 6 5v3H7zM7 17h12' },
  belt: { d: 'M2 9h7M15 9h7v6h-7M9 15H2V9M9 7.5h6v9H9zM12 10.5v3' },
  ring: { d: 'M12 3l3 2.5-3 2.5-3-2.5z', o: [[12, 14.5, 6.5]] },
  amulet: { d: 'M5 3c0 6 3 9 7 10 4-1 7-4 7-10M12 13l3 4-3 4-3-4z' },
  flask: { d: 'M10 3h4v4l3 5v6a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3v-6l3-5zM7 14h10' },
  charm: { d: 'M12 2v4M12 6l5 3v6l-5 3-5-3V9z', o: [[12, 12, 1.6]] },
  jewel: { d: 'M7 4h10l4 5-9 11L3 9zM3 9h18M9.5 9L12 20l2.5-11M7 4l2.5 5M17 4l-2.5 5' },
  item: { d: 'M12 3l8 9-8 9-8-9z' },
};
export function ItemGlyph({ kind }: { kind: Glyph }) {
  const { d, o = [] } = ART[kind];
  return <svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} />{o.map(([cx, cy, r]) => <circle key={cx + cy} cx={cx} cy={cy} r={r} />)}</svg>;
}
