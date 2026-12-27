export interface TreeNode {
  x: number; y: number; n: string; s?: string[]; a?: string; c?: number[]; o?: number; f?: 1;
  k: 'start' | 'ascstart' | 'mastery' | 'keystone' | 'notable' | 'jewel' | 'attr' | 'small';
  u?: { a?: string; n: number[] };
  /** Which icon it shows, or for a mastery which pattern, as a place in the lists in TreeArt. */
  i?: number;
  /** A notable with the gilded frame the game gives a few of them. */
  b?: 1;
}
/** Left, top, width and height of one picture on a sheet of them. */
export type Box = [number, number, number, number];
/** Where the game's own pictures sit on the sheets in /data/tree. They are drawn at half size, so each covers twice its width in tree units. */
export interface TreeArt {
  icons: Box[]; patterns: Box[]; frames: Record<string, Box>; centre: Record<string, Box>;
  classes: Record<string, { sheet: string; base: Box; ascendancies: Record<string, Box> }>;
  attributes: Record<Attribute, number>;
}
export interface TreeClass { index: number; name: string; overrides: Record<string, number>; ascendancies: { id: string; name: string; overrides: Record<string, number> }[] }
export interface TreeData { classes: TreeClass[]; nodes: Record<string, TreeNode>; edges: number[][]; overrides: Record<string, { n: string; s: string[]; i?: number }>; art?: TreeArt }
export type Attribute = 'Strength' | 'Dexterity' | 'Intelligence';
export const ATTRIBUTES: Attribute[] = ['Strength', 'Dexterity', 'Intelligence'];
/** What a class mostly uses, by class name. Classes between two attributes get one of the pair. */
const MAIN: Record<string, Attribute> = { Witch: 'Intelligence', Sorceress: 'Intelligence', Ranger: 'Dexterity', Huntress: 'Dexterity', Shadow: 'Dexterity', Monk: 'Dexterity', Mercenary: 'Dexterity', Warrior: 'Strength', Duelist: 'Strength', Druid: 'Strength' };
export interface Build { cls: number; asc: string | null; nodes: Set<number>; attrs: Map<number, Attribute> }

export class Tree {
  links = new Map<number, number[]>();
  data: TreeData;
  /** Variants such as Abyssal Lich have no nodes of their own: they reuse the tree of the ascendancy they are based on. */
  private ascTree = new Map<string, string>();
  constructor(data: TreeData) {
    this.data = data;
    const withNodes = new Set(Object.values(data.nodes).map((n) => n.a));
    for (const c of data.classes) for (const a of c.ascendancies) this.ascTree.set(a.id, withNodes.has(a.id) ? a.id : a.id.replace(/\D+$/, ''));
    for (const [a, b] of data.edges) {
      this.links.set(a, [...(this.links.get(a) ?? []), b]);
      this.links.set(b, [...(this.links.get(b) ?? []), a]);
    }
  }
  node(id: number) { return this.data.nodes[id]; }
  cls(index: number) { return this.data.classes.find((c) => c.index === index)!; }
  mainAttribute(index: number): Attribute { return MAIN[this.cls(index).name] ?? 'Strength'; }
  /** Ascendancy id used on the nodes for the selected ascendancy. */
  asc(b: Build) { return b.asc ? this.ascTree.get(b.asc) : undefined; }
  /** The class start and ascendancy start, which cost nothing. */
  roots(b: Build) {
    return Object.entries(this.data.nodes)
      .filter(([, n]) => n.c?.includes(b.cls) || (n.k === 'ascstart' && n.a === this.asc(b))).map(([id]) => Number(id));
  }
  visible(id: number, b: Build) {
    const n = this.node(id);
    if (!this.links.has(id) && n.k !== 'start') return false; // not reachable by spending points
    return (!n.a || n.a === this.asc(b)) && (!n.u?.a || n.u.a === this.asc(b));
  }
  usable(id: number, b: Build) {
    const n = this.node(id);
    if (!this.visible(id, b) || n.k === 'mastery' || n.k === 'start' || n.k === 'ascstart') return false;
    return !n.u || n.u.n.every((x) => b.nodes.has(x));
  }
  /** Name and stats, including class replacements and chosen attributes. */
  info(id: number, b: Build): { n: string; s: string[] } {
    const n = this.node(id), cls = this.cls(b.cls);
    const swap = cls.ascendancies.find((a) => a.id === b.asc)?.overrides[id] ?? cls.overrides[id];
    const attr = b.attrs.get(id);
    if (n.k === 'attr' && attr) return { n: attr, s: [`+5 to ${attr}`] };
    const o = swap === undefined ? undefined : this.data.overrides[swap] ?? this.data.nodes[swap];
    return { n: o?.n ?? n.n, s: o?.s ?? n.s ?? [] };
  }
  /** Shortest set of new nodes that reaches the target, or null. The route keeps clear of nodes that `shut` names. */
  path(target: number, b: Build, shut?: (id: number) => boolean): number[] | null {
    if (!this.usable(target, b) || shut?.(target)) return null;
    const from = new Map<number, number>();
    let edge = [...b.nodes, ...this.roots(b)];
    const seen = new Set(edge);
    if (seen.has(target)) return [];
    while (edge.length) {
      const next: number[] = [];
      for (const id of edge) for (const to of this.links.get(id) ?? []) {
        if (seen.has(to) || !this.usable(to, b) || shut?.(to)) continue;
        seen.add(to); from.set(to, id);
        if (to === target) {
          const out: number[] = [];
          for (let at: number | undefined = to; at !== undefined && from.has(at); at = from.get(at)) out.unshift(at);
          return out;
        }
        next.push(to);
      }
      edge = next;
    }
    return null;
  }
  add(target: number, b: Build): Build {
    const path = this.path(target, b);
    if (!path) return b;
    const nodes = new Set(b.nodes);
    for (const id of path) {
      const parent = this.node(id).o;
      if (parent !== undefined) for (const other of nodes) if (this.node(other).o === parent) nodes.delete(other); // one choice per group
      nodes.add(id);
    }
    return this.prune({ ...b, nodes });
  }
  remove(id: number, b: Build): Build {
    const nodes = new Set(b.nodes);
    nodes.delete(id);
    return this.prune({ ...b, nodes });
  }
  /** Drops anything no longer connected or unlocked. */
  prune(b: Build): Build {
    let nodes = new Set([...b.nodes].filter((id) => this.node(id)));
    for (;;) {
      const cur = { ...b, nodes };
      const reached = new Set<number>(), stack = this.roots(cur), seen = new Set(stack);
      while (stack.length) for (const to of this.links.get(stack.pop()!) ?? [])
        if (nodes.has(to) && !seen.has(to) && this.usable(to, cur)) { seen.add(to); reached.add(to); stack.push(to); }
      if (reached.size === nodes.size) {
        return { ...b, nodes, attrs: new Map([...b.attrs].filter(([id]) => nodes.has(id))) };
      }
      nodes = reached;
    }
  }
  points(b: Build) {
    let passive = 0, ascendancy = 0;
    for (const id of b.nodes) {
      const n = this.node(id);
      if (n.f) continue;
      if (n.a) { if (n.o === undefined) ascendancy++; } else passive++;
    }
    return { passive, ascendancy };
  }
  /** The step before each passive on its shortest route from the build, or undefined for the first step. One search covers the whole tree. */
  reach(b: Build, shut?: (id: number) => boolean): Map<number, number | undefined> {
    const from = new Map<number, number | undefined>(), taken = new Set([...b.nodes, ...this.roots(b)]);
    let edge = [...taken];
    while (edge.length) {
      const next: number[] = [];
      for (const id of edge) for (const to of this.links.get(id) ?? []) {
        if (taken.has(to) || from.has(to) || !this.usable(to, b) || shut?.(to)) continue;
        from.set(to, taken.has(id) ? undefined : id); next.push(to);
      }
      edge = next;
    }
    return from;
  }
  /** Points needed to reach each passive from the build, counted the way points() counts them. */
  costs(b: Build, shut?: (id: number) => boolean): Map<number, number> {
    const from = this.reach(b, shut), out = new Map<number, number>();
    // reach() lists passives nearest first, so the step before is always priced already.
    for (const [id, before] of from) { const n = this.node(id); out.set(id, (before === undefined ? 0 : out.get(before)!) + (n.f || (n.a && n.o !== undefined) ? 0 : 1)); }
    return out;
  }
  /** Adds up matching stats. "More" and "less" multiply, so those stay as separate lines. */
  tally(b: Build) {
    const sums = new Map<string, number>(), counts = new Map<string, number>();
    for (const id of b.nodes) for (const line of this.info(id, b).s) {
      const nums = line.match(/\d+(?:\.\d+)?/g);
      if (nums?.length === 1 && !/\b(more|less)\b/i.test(line)) {
        const key = line.replace(/\d+(?:\.\d+)?/, '#');
        sums.set(key, (sums.get(key) ?? 0) + Number(nums[0]));
      } else counts.set(line, (counts.get(line) ?? 0) + 1);
    }
    return { sums, counts };
  }
  totals(b: Build): string[] {
    const { sums, counts } = this.tally(b);
    return [...[...sums].map(([k, v]) => k.replace('#', String(Math.round(v * 100) / 100))), ...[...counts].map(([k, n]) => (n > 1 ? `${k} (${n} times)` : k))]
      .sort((a, b) => a.replace(/^[+\-\d.%\s]+/, '').localeCompare(b.replace(/^[+\-\d.%\s]+/, '')));
  }
}
