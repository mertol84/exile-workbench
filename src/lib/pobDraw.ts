// How Path of Building draws: its camera, and the colour codes in its texts.
import type { PobTip } from './pobTypes.ts';

const COS45 = Math.SQRT1_2, COS35 = Math.cos((35 * Math.PI) / 180), SIN35 = Math.sin((35 * Math.PI) / 180);
/** Where a spot on the ground is on the game's screen, for a character standing at 0, 0. The numbers are Path of Building's (main:WorldToScreen). */
export function onScreen(x: number, y: number, width: number, height: number): [number, number] {
  const cx = (x - y) * COS45, cy = -5.33 - (y + x) * COS45 * COS35, cz = 122 + (y + x) * COS45 * SIN35;
  return [width / 2 + (cx / cz) * 1.27 * height, height / 2 + (cy / cz) * 1.27 * height];
}
/** A circle on the ground as an SVG path. A wide one passes behind the camera, so the part that cannot be seen is held at the camera. */
export function ringPath(radius: number, width: number, height: number) {
  const points = Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * 2 * Math.PI; let x = Math.sin(a) * radius, y = Math.cos(a) * radius;
    const depth = (x + y) * COS45, least = -100 / SIN35; if (depth < least) { const by = ((least - depth) / 2) / COS45; x += by; y += by; }
    return onScreen(x, y, width, height).map((n) => n.toFixed(1)).join(' '); });
  return `M${points.join('L')}Z`;
}

/** ^0 to ^9. White and light grey are the normal text colour here. */
const DIGITS: Record<string, string | undefined> = { 1: '#ff5a4a', 2: '#4fdc6a', 3: '#6f8cff', 4: '#e8e04a', 5: '#c77dff', 6: '#4fd6d6', 8: '#a3a3a3', 9: '#808080' };
/** Splits a Path of Building text into runs of one colour. */
export function colourRuns(text: string) {
  const out: { text: string; colour?: string }[] = []; let colour: string | undefined;
  for (const part of text.split(/(\^x[0-9a-fA-F]{6}|\^[0-9])/)) {
    if (/^\^x/.test(part)) colour = `#${part.slice(2)}`;
    else if (/^\^[0-9]$/.test(part)) colour = DIGITS[part[1]];
    else if (part) out.push({ text: part, ...(colour && { colour }) });
  }
  return out;
}
/** Puts what a change gives before the description of the option, which can be longer than a small screen. */
export function gainFirst(tip: PobTip): PobTip {
  const at = tip.lines.findIndex((l) => l.text?.includes('this option will give you'));
  if (at < 1) return tip;
  const about = tip.lines.slice(0, at);
  if (about[about.length - 1].gap) about.pop();
  return { ...tip, lines: [...tip.lines.slice(at), { gap: true }, ...about] };
}
