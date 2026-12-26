import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { Tree, type Build, type TreeData } from '../lib/tree';
import { decodeBuild, encodeBuild } from '../lib/share';
import { url } from '../lib/url';
import { TreeView } from '../lib/treeView';
import { useJewels } from '../lib/jewels';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { freshResists, type ResistState } from '../lib/resist';
import { ResistBars } from './Shared';
import game from '../data/game.json';

/** Matches no class, so no start on the tree is lit. */
const NO_CLASS = -1;

/** How many points out from a class start the tree lights up. */
const REACH = 10;
export interface Start { x: number; y: number; classes: number[] }

/** Opens on the connected character's own tree. Without one, the class buttons sit on their real starts, around the hollow in the middle of the tree. */
export default function HomeTree({ starts }: { starts: Start[] }) {
  const { data } = useJson<TreeData>('/data/tree.json');
  const tree = useMemo(() => data && new Tree(data), [data]);
  const me = useSaved<SavedCharacter>('character'), build = useSaved<SavedBuild>('build'), resists = useSaved<ResistState>('resistances');
  const canvas = useRef<HTMLCanvasElement>(null), text = useRef<HTMLDivElement>(null), ring = useRef<HTMLDivElement>(null), view = useRef<TreeView | undefined>(undefined);
  const [cls, setCls] = useState<number | null>(null), [fresh, setFresh] = useState(false);
  const jewels = useJewels();
  const loaded = me !== undefined && build !== undefined, mine = !!me && !fresh;
  /** Shows a box of the tree in the part of the canvas the text does not cover. */
  const frame = (xs: number[], ys: number[]) => {
    const c = canvas.current!, t = text.current!, left = matchMedia('(max-width: 56rem)').matches ? 0 : t.offsetLeft + t.offsetWidth;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const scale = Math.min(0.12, (c.clientWidth - left) / (x1 - x0 + 3000), c.clientHeight / (y1 - y0 + 3000));
    view.current!.go((x0 + x1) / 2 - left / 2 / scale, (y0 + y1) / 2, scale, false);
  };
  /** Lines the drawing up with the class buttons. The ring is 2,000 tree units wide. */
  const center = () => {
    const r = ring.current!.getBoundingClientRect(), c = canvas.current!.getBoundingClientRect(), scale = r.width / 2000;
    view.current!.go((c.left + c.width / 2 - r.left - r.width / 2) / scale, (c.top + c.height / 2 - r.top - r.height / 2) / scale, scale, false);
  };
  useEffect(() => {
    if (!tree || !data || !canvas.current || !loaded) return;
    const v = (view.current ??= new TreeView(canvas.current, tree)), own = mine && build?.b ? decodeBuild(build.b, data) : null;
    const shown = mine ? game.classes.find((c) => c.name === me.cls)?.index : cls;
    const b: Build = own ? tree.prune(own) : { cls: shown ?? NO_CLASS, asc: null, nodes: new Set(), attrs: new Map() };
    v.picture = mine; // the words sit in the middle when choosing a class
    v.set(b);
    const at = [...b.nodes].map((id) => tree.node(id)).filter((n) => !n.a);
    const place = () => {
      if (!(mine ? text : ring).current) return; // a resize can arrive just after switching between character and classes
      if (!mine) center();
      else if (at.length) frame([0, ...at.map((n) => n.x)], [0, ...at.map((n) => n.y)]);
      else frame([-13000, 13000], [-13000, 13000]);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(canvas.current);
    let next = 0;
    if (!mine && cls !== null) {
      // Light spreads one point at a time from the class start.
      const lit = new Set<number>(); let edge = tree.roots(b), step = 0;
      const grow = () => {
        edge = edge.flatMap((id) => tree.links.get(id) ?? []).filter((id) => !lit.has(id) && tree.usable(id, b));
        for (const id of edge) lit.add(id);
        v.set(b, { path: lit });
        if (++step < REACH) { if (still) grow(); else next = window.setTimeout(grow, 55); }
      }, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      grow();
    }
    return () => { watch.disconnect(); clearTimeout(next); };
  }, [tree, loaded, mine, me, build, cls]);
  // The character's jewels sit in their sockets on its own tree. This runs after the tree is made, above.
  useEffect(() => { view.current?.setJewels(new Map(mine && build?.b ? [...jewels].flatMap(([id, j]) => (j.art ? [[id, j.art] as [number, string]] : [])) : [])); });
  const picked = game.classes.find((c) => c.index === cls);
  /** Opens the planner on the class. Like the planner itself, takes the first ascendancy when none is named. */
  const link = (asc?: string) => {
    if (!data || !tree || cls === null) return url('/planner');
    const all = tree.cls(cls).ascendancies;
    return `${url('/planner')}#b=${encodeBuild({ cls, asc: (all.find((a) => a.name === asc) ?? all[0]).id, nodes: new Set(), attrs: new Map() }, data)}`;
  };
  const wait = loaded ? '' : ' loading';
  if (mine) return (
    <section class="hero">
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={text} class="hero-text">
        <h1>Level {me.level} {me.asc || me.cls}</h1>
        <p>{[me.life && `${me.life.toLocaleString('en')} life`, `${me.points.passive} passives`, `${me.points.ascendancy} Ascendancy points`].filter(Boolean).join(', ')}.</p>
        {resists && <ResistBars state={{ ...freshResists(), ...resists }} />}
        <div class="row"><a class="button main" href={url('/character')}>Open character</a><a class="button" href={url('/gear')}>Review gear</a><a class="button" href={url('/passives')}>Find passives</a></div>
        <p><button class="plain" style="padding-left:0" onClick={() => setFresh(true)}>Plan a different class</button></p>
      </div>
    </section>
  );
  return (
    <section class={`hero hollow${wait}`}>
      <canvas ref={canvas} aria-hidden="true" />
      <div class={picked ? 'middle chosen' : 'middle'}>
        <h1>Plan your Path of Exile 2 build</h1>
        <p>Pick a class where it starts on the passive tree, or bring in the character you already play.</p>
        {me ? <button onClick={() => { setFresh(false); setCls(null); }}>Back to your character</button> : <a class="button main" href={url('/character')}>Connect character</a>}
      </div>
      <div ref={ring} class="ring" role="group" aria-label="Classes, placed at their starts on the passive tree">{starts.map((s) => (
        <div key={s.x} class={Math.abs(s.x) < 100 ? 'start flat' : 'start'} style={`left:${50 + s.x / 20}%;top:${50 + s.y / 20}%`}>{game.classes.filter((c) => s.classes.includes(c.index)).map((c) => (
          <button key={c.name} aria-pressed={cls === c.index} onClick={() => setCls(cls === c.index ? null : c.index)}>{c.name}</button>))}</div>))}</div>
      <div class="middle choice" aria-live="polite">{picked && <>
        <div class="pick"><p class="class-name">{picked.name}</p><a class="button main" href={link()}>Plan a {picked.name}</a></div>
        <div class="pick more"><p>The lit passives are within {REACH} points of the start. You can also open the planner on an ascendancy:</p>
        <div class="chips">{picked.ascendancies.map((a) => <a key={a} class="button" href={link(a)}>{a}</a>)}</div></div>
      </>}</div>
    </section>
  );
}
