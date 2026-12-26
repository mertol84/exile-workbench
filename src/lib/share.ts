import { ATTRIBUTES, type Attribute, type Build, type TreeData } from './tree.ts';

const toText = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const toBytes = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** Layout: version, class, ascendancy position + 1, attribute count (2 bytes), attributes (3 bytes each), other nodes (2 bytes each). */
export function encodeBuild(b: Build, data: TreeData) {
  const cls = data.classes.find((c) => c.index === b.cls)!;
  const attrs = [...b.attrs].filter(([id]) => b.nodes.has(id));
  const out = [1, b.cls, cls.ascendancies.findIndex((a) => a.id === b.asc) + 1, attrs.length >> 8, attrs.length & 255];
  for (const [id, a] of attrs) out.push(id >> 8, id & 255, ATTRIBUTES.indexOf(a));
  for (const id of b.nodes) if (!b.attrs.has(id)) out.push(id >> 8, id & 255);
  return toText(Uint8Array.from(out));
}
export function decodeBuild(text: string, data: TreeData): Build | null {
  try {
    const d = toBytes(text);
    const cls = data.classes.find((c) => c.index === d[1]);
    if (d[0] !== 1 || !cls) return null;
    const nodes = new Set<number>(), attrs = new Map<number, Attribute>();
    let at = 5;
    for (let i = (d[3] << 8) | d[4]; i > 0 && at + 2 < d.length; i--, at += 3) {
      const id = (d[at] << 8) | d[at + 1];
      nodes.add(id);
      if (ATTRIBUTES[d[at + 2]]) attrs.set(id, ATTRIBUTES[d[at + 2]]);
    }
    for (; at + 1 < d.length; at += 2) nodes.add((d[at] << 8) | d[at + 1]);
    return { cls: cls.index, asc: cls.ascendancies[d[2] - 1]?.id ?? null, nodes, attrs };
  } catch { return null; }
}
