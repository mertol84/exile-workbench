import type { Box, Build, Tree, TreeNode } from './tree.ts';
import { url } from './url.ts';

/** How far from its middle a passive can be pointed at, and its size as a plain dot. */
const SIZE: Record<TreeNode['k'], number> = { start: 150, ascstart: 60, mastery: 0, keystone: 105, notable: 72, jewel: 66, attr: 40, small: 40 };
const COLOR = { shadow: '#0b0a08', line: '#574b36', node: '#6f654f', notable: '#9c9076', keystone: '#c4b48c', jewel: '#7f8fb8', on: '#f2d58a', glow: 'rgba(240, 186, 96, .3)', core: '#fff4d2', path: '#7cc4ae', find: '#ffffff' };
/** One colour for each weapon set, for the passives that count for it alone. The planner's styles use the same ones. */
const SETS = { 1: '#f0875f', 2: '#7fb8e6', 3: '#c79be0' } as const;
/** Frames come in three states: not taken, next to a taken passive, and taken. */
const STATES = ['Unallocated', 'CanAllocate', 'Allocated'], SMALL = ['PSSkillFrame', 'PSSkillFrameHighlighted', 'PSSkillFrameActive'];
/** A small passive is 102 tree units wide. Narrower than this many screen dots, pictures turn to mush, so plain dots are drawn. */
const SHARP = 7;
/** Half the width of a jewel's picture in its socket, in tree units. */
const JEWEL = 50;
export interface Marks { path?: Set<number>; found?: Set<number>; hover?: number | null; /** Passives of the second weapon set, drawn beside the build in their own colour. */ second?: Set<number>; /** Passives that count for one weapon set only. Those that are part of the build are lit, and the others are drawn beside it. */ only?: Map<number, 1 | 2 | 3> }
interface Sprite { id: number; n: TreeNode; icon?: Box; grow: number; frames?: (Box | undefined)[] }

type Picture = HTMLImageElement | HTMLCanvasElement;
const sheets = new Map<string, { picture?: Picture; waiting: Set<() => void> }>();
/** A sheet of the game's pictures, or nothing until it has loaded. Each is fetched once for the page; `ready` runs when it arrives. */
function sheet(name: string, ready: () => void, round?: Box[]): Picture | undefined {
  let s = sheets.get(name);
  if (!s) {
    const made = (s = { waiting: new Set<() => void>() } as { picture?: Picture; waiting: Set<() => void> }), img = new Image();
    sheets.set(name, made);
    img.onload = () => { made.picture = round ? rounded(img, round) : img; for (const f of made.waiting) f(); made.waiting.clear(); };
    img.src = url(`/data/tree/${name}.webp`);
  }
  if (!s.picture) s.waiting.add(ready);
  return s.picture;
}
/** Icons are square on the sheet and round in their frames, so their corners are cut off once here. */
function rounded(img: HTMLImageElement, boxes: Box[]) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'destination-in';
  g.beginPath();
  for (const [x, y, w, h] of boxes) { g.moveTo(x + w, y + h / 2); g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); }
  g.fill();
  return c;
}

/** Draws the passive tree on a canvas with the game's own icons, frames and class pictures, with panning and zooming. */
export class TreeView {
  x = 0; y = 0; scale = 0.04;
  /** Whether the picture of the class fills the circle in the middle. Off where words sit there instead. */
  picture = true;
  private queued = 0;
  private lines = new Path2D(); private groups = new Map<string, Path2D>(); private shown: number[] = [];
  private sprites: Sprite[] = []; private patterns: { n: TreeNode; links: number[] }[] = [];
  /** Passives one step from the build, which the game marks as ready to take. */
  private open = new Set<number>();
  private key = '';
  private redraw = () => this.draw();
  build!: Build; marks: Marks = {};
  /** Pictures of the jewels in the build's sockets, by passive. Drawn inside the socket's frame once the socket is taken. */
  private jewels = new Map<number, string>(); private gems = new Map<string, HTMLImageElement>();
  constructor(private canvas: HTMLCanvasElement, private tree: Tree) {}

  set(build: Build, marks: Marks = {}) {
    this.build = build; this.marks = marks;
    if (this.key !== `${build.cls}/${build.asc}`) { this.key = `${build.cls}/${build.asc}`; this.rebuild(); }
    this.open = new Set();
    for (const id of [...build.nodes, ...this.tree.roots(build)]) for (const to of this.tree.links.get(id) ?? [])
      if (!build.nodes.has(to) && this.tree.usable(to, build)) this.open.add(to);
    this.draw();
  }
  setJewels(art: Map<number, string>) { this.jewels = art; this.draw(); }
  /** A jewel's picture, or nothing until it has loaded. One that fails to load is never drawn. */
  private gem(src: string) {
    let img = this.gems.get(src);
    if (!img) { img = new Image(); img.onload = this.redraw; img.src = src; this.gems.set(src, img); }
    return img.complete && img.naturalWidth ? img : undefined;
  }
  private rebuild() {
    const { nodes, edges, art, overrides, classes } = this.tree.data, b = this.build;
    const all = Object.keys(nodes).map(Number).filter((id) => this.tree.visible(id, b));
    this.shown = all.filter((id) => nodes[id].k !== 'mastery');
    this.patterns = all.filter((id) => nodes[id].k === 'mastery' && nodes[id].i !== undefined).map((id) => ({ n: nodes[id], links: this.tree.links.get(id) ?? [] }));
    const ok = new Set(this.shown);
    this.lines = new Path2D(); this.groups = new Map();
    for (const e of edges) if (ok.has(e[0]) && ok.has(e[1])) this.edge(this.lines, e);
    for (const id of this.shown) {
      const n = nodes[id], key = n.k in COLOR ? n.k : 'node';
      if (n.k === 'start' && art) continue; // the circle in the middle marks the starts
      const p = this.groups.get(key) ?? new Path2D();
      this.shape(p, n); this.groups.set(key, p);
    }
    this.sprites = [];
    if (!art) return;
    // Some classes show a different passive in the same place.
    const cls = classes.find((c) => c.index === b.cls), swaps: Record<string, number> = { ...cls?.overrides, ...cls?.ascendancies.find((a) => a.id === b.asc)?.overrides };
    const choices = new Set(this.shown.map((id) => nodes[id].o));
    const three = (name: string) => STATES.map((s) => art.frames[name + s]);
    for (const id of this.shown) {
      const n = nodes[id], swap = swaps[id], i = swap === undefined ? n.i : overrides[swap]?.i ?? nodes[swap]?.i ?? n.i;
      const icon = i === undefined ? undefined : art.icons[i], oracle = !n.a && !!n.u?.a, small = n.k === 'small' || n.k === 'attr';
      if (n.k === 'start') continue;
      if (n.k === 'ascstart') this.sprites.push({ id, n, grow: 1, frames: Array(3).fill(art.frames.AscendancyStartNode) });
      else if (n.k === 'jewel') this.sprites.push({ id, n, grow: 1, frames: three('JewelFrame') });
      else if (n.a) this.sprites.push({ id, n, icon, grow: small ? 1 : 1.1, frames: three(small ? 'AscendancyFrameNormal' : choices.has(id) ? 'AscendancyFrameMultichoice' : 'AscendancyFrameNotable') });
      else if (small) this.sprites.push({ id, n, icon, grow: 1, frames: oracle ? three('OracleFrame') : SMALL.map((name) => art.frames[name]) });
      else this.sprites.push({ id, n, icon, grow: 1, frames: three(n.k === 'keystone' ? 'KeystoneFrame' : oracle ? 'OracleFrameNotable' : n.b ? 'BlightedNotableFrame' : 'NotableFrame') });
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
    const g = c.getContext('2d')!, k = this.scale * dpr, px = 1 / this.scale, art = this.tree.data.art;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.setTransform(k, 0, 0, k, c.width / 2 - this.x * k, c.height / 2 - this.y * k);
    g.imageSmoothingQuality = 'high';
    const roots = new Set(this.tree.roots(this.build)), taken = new Set([...this.build.nodes, ...roots]), path = this.marks.path ?? new Set<number>(), only = this.marks.only ?? new Map([...(this.marks.second ?? [])].map((id) => [id, 2 as const]));
    const bySet = ([1, 2, 3] as const).map((set) => ({ color: SETS[set], ids: new Set([...only].filter(([, s]) => s === set).map(([id]) => id)) })).filter((s) => s.ids.size);
    const beside = new Set([...only.keys()].filter((id) => !taken.has(id)));
    /** Draws one picture from a sheet with its middle on a point, at twice its size on the sheet. */
    const put = (from: Picture, [sx, sy, sw, sh]: Box, x: number, y: number, grow = 1) => g.drawImage(from, sx, sy, sw, sh, x - sw * grow, y - sh * grow, sw * grow * 2, sh * grow * 2);
    // Only what is in view is drawn one by one.
    const halfW = c.width / 2 / k + 300, halfH = c.height / 2 / k + 300, seen = (n: TreeNode) => Math.abs(n.x - this.x) < halfW && Math.abs(n.y - this.y) < halfH;
    const close = !!art && k * 102 >= SHARP, frames = close ? sheet('frame', this.redraw) : undefined;
    const lit = close ? sheet('skills', this.redraw, art.icons) : undefined, dim = close ? sheet('skills-disabled', this.redraw, art.icons) : undefined;

    if (art) {
      const cls = art.classes[this.build.cls], ring = sheet('group-background', this.redraw), start = this.tree.data.nodes[[...roots].find((id) => this.tree.node(id).k === 'start')!];
      const scene = this.picture && cls ? sheet(cls.sheet, this.redraw) : undefined;
      if (scene) put(scene, (this.build.asc && cls.ascendancies[this.build.asc]) || cls.base, 0, 0);
      if (ring) {
        put(ring, art.centre.MainCircle, 0, 0);
        // The lit marker is drawn at the top of its picture, and turns to the class that is starting.
        if (start) { g.save(); g.rotate(Math.atan2(start.y, start.x) + Math.PI / 2); put(ring, art.centre.MainCircleActive, 0, 0); g.restore(); }
      }
    }
    if (close) {
      const off = sheet('mastery-effect-disabled', this.redraw), on = sheet('mastery-effect-active', this.redraw);
      for (const { n, links } of this.patterns) {
        const from = links.some((id) => taken.has(id)) ? on : off;
        if (from && seen(n)) put(from, art.patterns[n.i!], n.x, n.y);
      }
    }

    const stroke = (p: Path2D, color: string, width: number, least = 0) => { g.strokeStyle = color; g.lineWidth = Math.max(width, least * px); g.stroke(p); };
    const between = (ids: Set<number>) => {
      const p = new Path2D(), on = (id: number) => ids.has(id) || taken.has(id);
      for (const e of this.tree.data.edges) if ((ids.has(e[0]) || ids.has(e[1])) && on(e[0]) && on(e[1])) this.edge(p, e);
      return p;
    };
    if (close) stroke(this.lines, COLOR.shadow, 24);
    stroke(this.lines, COLOR.line, 10, 1);
    for (const s of bySet) if (![...s.ids].some((id) => taken.has(id))) stroke(between(s.ids), s.color, 14, 1.5);
    if (path.size) stroke(between(path), COLOR.path, 22, 2);
    const route = between(taken);
    if (close) stroke(route, COLOR.glow, 54);
    stroke(route, COLOR.on, 20, 2);
    for (const s of bySet) if ([...s.ids].some((id) => taken.has(id))) stroke(between(s.ids), s.color, 20, 2);
    if (close) stroke(route, COLOR.core, 7);

    if (frames && lit && dim) {
      for (const s of this.sprites) {
        if (!seen(s.n)) continue;
        const on = taken.has(s.id), ahead = path.has(s.id) || beside.has(s.id), frame = s.frames?.[on ? 2 : ahead || this.open.has(s.id) ? 1 : 0];
        const attr = s.n.k === 'attr' ? this.build.attrs.get(s.id) : undefined, icon = attr ? art!.icons[art!.attributes[attr]] : s.icon;
        if (icon) put(on || ahead ? lit : dim, icon, s.n.x, s.n.y, s.grow);
        if (frame) put(frames, frame, s.n.x, s.n.y);
        // The socket's frame is filled in the middle, so the jewel goes on top of it.
        const jewel = on && s.n.k === 'jewel' && this.jewels.has(s.id) ? this.gem(this.jewels.get(s.id)!) : undefined;
        if (jewel) g.drawImage(jewel, s.n.x - JEWEL, s.n.y - JEWEL, JEWEL * 2, JEWEL * 2);
      }
    } else {
      for (const [key, p] of this.groups) { g.fillStyle = COLOR[key as keyof typeof COLOR] ?? COLOR.node; g.fill(p); }
      const dots = (ids: Set<number>, color: string) => {
        const p = new Path2D();
        for (const id of ids) if (!art || this.tree.node(id).k !== 'start') this.shape(p, this.tree.node(id), 10);
        g.fillStyle = color; g.fill(p);
      };
      if (path.size) dots(path, COLOR.path);
      dots(taken, COLOR.on);
      for (const s of bySet) dots(s.ids, s.color);
    }
    if (frames && lit && dim) for (const s of bySet) {
      const p = new Path2D();
      for (const id of s.ids) if (seen(this.tree.node(id))) this.shape(p, this.tree.node(id), 34 + 2 * px);
      g.strokeStyle = s.color; g.lineWidth = Math.max(12, 2 * px); g.stroke(p);
    }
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
