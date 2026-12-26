export const SIZE = 9;
export const ROOMS = [
  ['Entrance', 'EN', '#e9e4d4'], ['Path', '', '#6d8a85'], ['Architect', 'AR', '#ecd976'], ['Atziri', 'AZ', '#e0705c'], ['Royal Access Chamber', 'RA', '#f0a58f'],
  ['Garrison', 'GA', '#d49a6a'], ['Commander', 'CO', '#dcb384'], ['Armoury', 'AM', '#b8c2c9'], ['Smithy', 'SM', '#d98d73'], ['Generator', 'GE', '#8fd0e8'], ['Spymaster', 'SP', '#b7a0dd'],
  ['Synthflesh Lab', 'SL', '#dba0b4'], ['Flesh Surgeon', 'FS', '#cf8296'], ['Golem Works', 'GW', '#a9b9ae'], ['Alchemy Lab', 'AL', '#a8d982'], ['Thaumaturge', 'TH', '#a3adff'],
  ['Corruption Chamber', 'CC', '#d87a9a'], ['Sacrificial Chamber', 'SC', '#e58b7a'], ['Vault', 'VA', '#e2cf6e'], ['Other room', '?', '#9aa8a8'],
] as const;
export type Cell = [room: number, tier: number] | null;
/** Pairs that both 0.5 guides we compared describe as working together. */
const LINKS: [string, string][] = [['Garrison', 'Commander'], ['Garrison', 'Armoury'], ['Armoury', 'Smithy'], ['Armoury', 'Alchemy Lab'], ['Smithy', 'Golem Works'],
  ['Alchemy Lab', 'Thaumaturge'], ['Thaumaturge', 'Sacrificial Chamber'], ['Thaumaturge', 'Corruption Chamber']];
export const empty = (): Cell[] => { const c: Cell[] = Array(SIZE * SIZE).fill(null); c[SIZE * SIZE - 1] = [0, 1]; return c; };
export const neighbours = (i: number) => [i % SIZE ? i - 1 : -1, i % SIZE < SIZE - 1 ? i + 1 : -1, i - SIZE, i + SIZE].filter((n) => n >= 0 && n < SIZE * SIZE);

export function check(cells: Cell[]) {
  const reached = new Set(cells.flatMap((c, i) => (c?.[0] === 0 ? [i] : []))), stack = [...reached];
  while (stack.length) for (const n of neighbours(stack.pop()!)) if (cells[n] && !reached.has(n)) { reached.add(n); stack.push(n); }
  const pairs = new Map<string, number>();
  cells.forEach((c, i) => { if (c) for (const n of neighbours(i)) if (n > i && cells[n]) {
    const names = [ROOMS[c[0]][0], ROOMS[cells[n]![0]][0]] as string[];
    const link = LINKS.find((l) => l.includes(names[0]) && l.includes(names[1]) && names[0] !== names[1]);
    if (link) pairs.set(link.join(' and '), (pairs.get(link.join(' and ')) ?? 0) + 1);
  } });
  return { cut: cells.flatMap((c, i) => (c && !reached.has(i) ? [i] : [])), pairs };
}
/** One character per cell: "." for empty, otherwise room and tier. */
const CODE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const encodeTemple = (cells: Cell[]) => cells.map((c) => (c ? CODE[c[0] * 3 + c[1] - 1] : '.')).join('');
export function decodeTemple(text: string): Cell[] | null {
  if (text.length !== SIZE * SIZE) return null;
  const cells = [...text].map((ch): Cell | undefined => { if (ch === '.') return null; const n = CODE.indexOf(ch); return n >= 0 && n < ROOMS.length * 3 ? [Math.floor(n / 3), (n % 3) + 1] : undefined; });
  return cells.includes(undefined) ? null : (cells as Cell[]);
}
