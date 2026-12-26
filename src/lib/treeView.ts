import type { Build, Tree, TreeNode } from './tree.ts';

const SIZE: Record<TreeNode['k'], number> = { start: 150, ascstart: 60, mastery: 0, keystone: 105, notable: 72, jewel: 66, attr: 40, small: 40 };
const COLOR = { line: '#3f5857', node: '#6d8a85', notable: '#a9b9ae', keystone: '#e0705c', jewel: '#a3adff', on: '#ecd976', path: '#7cc4ae', find: '#ffffff' };
export interface Marks { path?: Set<number>; found?: Set<number>; hover?: number | null }

/** Draws the passive tree on a canvas, with panning and zooming. */
export class TreeView {
  x = 0; y = 0; scale = 0.04;
  private queued = 0;
  private lines = new Path2D(); private groups = new Map<string, Path2D>(); private shown: number[] = [];
  private key = '';
  build!: Build; marks: Marks = {};
  constructor(private canvas: HTMLCanvasElement, private tree: Tree) {}

  set(build: Build, marks: Marks = {}) {
    this.build = build; this.marks = marks;
    if (this.key !== `${build.cls}/${build.asc}`) { this.key = `${build.cls}/${build.asc}`; this.rebuild(); }
    this.draw();
  }
  private rebuild() {
    const { nodes, edges } = this.tree.data;
    this.shown = Object.keys(nodes).map(Number).filter((id) => this.tree.visible(id, this.build) && nodes[id].k !== 'mastery');
    const ok = new Set(this.shown);
    this.lines = new Path2D(); this.groups = new Map();
    for (const e of edges) if (ok.has(e[0]) && ok.has(e[1])) this.edge(this.lines, e);
    for (const id of this.shown) {
      const n = nodes[id], key = n.k in COLOR ? n.k : 'node';
      const p = this.groups.get(key) ?? new Path2D();
      this.shape(p, n); this.groups.set(key, p);
    }
  }
  private shape(p: Path2D, n: TreeNode, grow = 0) {
    const r = SIZE[n.k] + grow;
    if (n.k === 'keystone') { p.moveTo(n.x, n.y - r); p.lineTo(n.x + r, n.y); p.lineTo(n.x, n.y + r); p.lineTo(n.x - r, n.y); p.closePath(); }
    else { p.moveTo(n.x + r, n.y); p.arc(n.x, n.y, r, 0, Math.PI * 2); }
  }
  private edge(p: Path2D, [from, to, cx, cy]: number[]) {
    const a = this.tree.node(from), b = this.tree.node(to);
    p.moveTo(a.x, a.y);
    if (cx === undefined) { p.lineTo(b.x, b.y); return; }
    const s = Math.atan2(a.y - cy, a.x - cx), t = Math.atan2(b.y - cy, b.x - cx);
    const turn = ((t - s) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    p.arc(cx, cy, Math.hypot(a.x - cx, a.y - cy), s, t, turn > Math.PI);
  }
  draw() { this.queued ||= requestAnimationFrame(() => { this.queued = 0; this.paint(); }); }
  private paint() {
    const c = this.canvas, dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (!this.build || !w) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!, k = this.scale * dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.setTransform(k, 0, 0, k, c.width / 2 - this.x * k, c.height / 2 - this.y * k);
    const px = 1 / this.scale;
    g.lineWidth = Math.max(14, px); g.strokeStyle = COLOR.line; g.stroke(this.lines);
    for (const [key, p] of this.groups) { g.fillStyle = COLOR[key as keyof typeof COLOR] ?? COLOR.node; g.fill(p); }
    const roots = new Set(this.tree.roots(this.build));
    const paint = (ids: Set<number>, color: string, grow: number) => {
      const lines = new Path2D(), dots = new Path2D(), on = (id: number) => ids.has(id) || this.build.nodes.has(id) || roots.has(id);
      for (const e of this.tree.data.edges) if ((ids.has(e[0]) || ids.has(e[1])) && on(e[0]) && on(e[1])) this.edge(lines, e);
      for (const id of ids) this.shape(dots, this.tree.node(id), grow);
      g.strokeStyle = g.fillStyle = color; g.lineWidth = Math.max(30, 2 * px); g.stroke(lines); g.fill(dots);
    };
    if (this.marks.path?.size) paint(this.marks.path, COLOR.path, 10);
    paint(new Set([...this.build.nodes, ...roots]), COLOR.on, 10);
    if (this.marks.found?.size) {
      const p = new Path2D();
      for (const id of this.marks.found) this.shape(p, this.tree.node(id), 45 + 3 * px);
      g.strokeStyle = COLOR.find; g.lineWidth = Math.max(16, 2 * px); g.stroke(p);
    }
  }
  /** The passive under a point. `reach` is how many pixels off it may be, which should be larger for fingers. */
  at(clientX: number, clientY: number, reach = 9): number | null {
    const r = this.canvas.getBoundingClientRect();
    const x = this.x + (clientX - r.left - r.width / 2) / this.scale, y = this.y + (clientY - r.top - r.height / 2) / this.scale;
    let best: number | null = null, dist = Infinity;
    for (const id of this.shown) {
      const n = this.tree.node(id), d = Math.hypot(n.x - x, n.y - y);
      if (d < Math.max(SIZE[n.k] + 15, reach / this.scale) && d < dist) { best = id; dist = d; }
    }
    return best;
  }
  zoom(factor: number, clientX?: number, clientY?: number) {
    const r = this.canvas.getBoundingClientRect(), dx = clientX === undefined ? 0 : clientX - r.left - r.width / 2, dy = clientY === undefined ? 0 : clientY - r.top - r.height / 2;
    const next = Math.min(0.6, Math.max(0.012, this.scale * factor));
    this.x += dx / this.scale - dx / next; this.y += dy / this.scale - dy / next; this.scale = next;
    this.draw();
  }
  pan(dx: number, dy: number) { this.x -= dx / this.scale; this.y -= dy / this.scale; this.draw(); }
  /** Moves to a point; glides unless the visitor prefers reduced motion. */
  go(x: number, y: number, scale: number, glide = true) {
    if (!glide || matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(this, { x, y, scale }); this.draw(); return; }
    const from = { x: this.x, y: this.y, s: this.scale }, start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 600), e = 1 - (1 - t) ** 3;
      this.x = from.x + (x - from.x) * e; this.y = from.y + (y - from.y) * e; this.scale = from.s * (scale / from.s) ** e;
      this.draw(); if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
