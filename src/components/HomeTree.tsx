import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { Tree, type Build, type TreeData } from '../lib/tree';
import { decodeBuild, encodeBuild } from '../lib/share';
import { url } from '../lib/url';
import { TreeView } from '../lib/treeView';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { freshResists, type ResistState } from '../lib/resist';
import { ResistBars } from './Shared';
import game from '../data/game.json';

/** Matches no class, so no start on the tree is lit. */
const NO_CLASS = -1;

/** Opens on the connected character's own tree, or on the class starts when there is none. */
export default function HomeTree() {
  const { data } = useJson<TreeData>('/data/tree.json');
  const tree = useMemo(() => data && new Tree(data), [data]);
  const me = useSaved<SavedCharacter>('character'), build = useSaved<SavedBuild>('build'), resists = useSaved<ResistState>('resistances');
  const canvas = useRef<HTMLCanvasElement>(null), text = useRef<HTMLDivElement>(null), view = useRef<TreeView | undefined>(undefined);
  const [cls, setCls] = useState<number | null>(null), [fresh, setFresh] = useState(false);
  const loaded = me !== undefined && build !== undefined, mine = !!me && !fresh;
  /** Shows a box of the tree in the part of the canvas the text does not cover. */
  const frame = (xs: number[], ys: number[], glide: boolean) => {
    const c = canvas.current!, t = text.current!, left = matchMedia('(max-width: 56rem)').matches ? 0 : t.offsetLeft + t.offsetWidth;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const scale = Math.min(0.12, (c.clientWidth - left) / (x1 - x0 + 3000), c.clientHeight / (y1 - y0 + 3000));
    view.current!.go((x0 + x1) / 2 - left / 2 / scale, (y0 + y1) / 2, scale, glide);
  };
  useEffect(() => {
    if (!tree || !data || !canvas.current || !loaded) return;
    const first = !view.current, v = (view.current ??= new TreeView(canvas.current, tree)), own = mine && build?.b ? decodeBuild(build.b, data) : null;
    const shown = mine ? game.classes.find((c) => c.name === me.cls)?.index : cls;
    const b: Build = own ? tree.prune(own) : { cls: shown ?? NO_CLASS, asc: null, nodes: new Set(), attrs: new Map() };
    v.set(b);
    const at = [...b.nodes].map((id) => tree.node(id)).filter((n) => !n.a), start = !mine && cls !== null ? tree.node(tree.roots(b)[0]) : null;
    if (own && at.length) frame([0, ...at.map((n) => n.x)], [0, ...at.map((n) => n.y)], false);
    else if (start) frame([start.x * 1.8 - 3000, start.x * 1.8 + 3000], [start.y * 1.8 - 3000, start.y * 1.8 + 3000], !first);
    else frame([-13000, 13000], [-13000, 13000], false);
    const watch = new ResizeObserver(() => v.draw());
    watch.observe(canvas.current);
    return () => watch.disconnect();
  }, [tree, loaded, mine, me, build, cls]);
  const picked = game.classes.find((c) => c.index === cls);
  /** Opens the planner on the class. Like the planner itself, takes the first ascendancy when none is named. */
  const link = (asc?: string) => {
    if (!data || !tree || cls === null) return url('/planner');
    const all = tree.cls(cls).ascendancies;
    return `${url('/planner')}#b=${encodeBuild({ cls, asc: (all.find((a) => a.name === asc) ?? all[0]).id, nodes: new Set(), attrs: new Map() }, data)}`;
  };
  return (
    <section class="hero">
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={text} class={loaded ? 'hero-text' : 'hero-text loading'}>{mine ? <>
        <h1>Level {me.level} {me.asc || me.cls}</h1>
        <p>{[me.life && `${me.life.toLocaleString('en')} life`, `${me.points.passive} passives`, `${me.points.ascendancy} Ascendancy points`].filter(Boolean).join(', ')}.</p>
        {resists && <ResistBars state={{ ...freshResists(), ...resists }} />}
        <div class="row"><a class="button main" href={url('/character')}>Open character</a><a class="button" href={url('/gear')}>Review gear</a><a class="button" href={url('/passives')}>Find passives</a></div>
        <p><button class="plain" style="padding-left:0" onClick={() => setFresh(true)}>Plan a different class</button></p>
      </> : <>
        <h1>Where does your exile begin?</h1>
        <p>Plan builds, check items and track prices for Path of Exile 2. Go straight to the <a href={url('/planner')}>build planner</a>, <a href={url('/item')}>item check</a> or <a href={url('/prices')}>currency prices</a>.</p>
        {me ? <p><button class="plain" style="padding-left:0" onClick={() => { setFresh(false); setCls(null); }}>Back to your character</button></p>
          : <div class="connect"><a class={picked ? 'button' : 'button main'} href={url('/character')}>Connect character</a><span class="muted">to use your build and gear in every tool</span></div>}
        <p id="pick-class">{me ? 'Pick a class to start a new build:' : 'Or pick a class to start a new build:'}</p>
        <div class="chips" role="group" aria-labelledby="pick-class">{game.classes.map((c) => <button key={c.name} aria-pressed={cls === c.index} onClick={() => setCls(c.index)}>{c.name}</button>)}</div>
        <div class="chips next">{picked && <><a class="button main" href={link()}>Plan a {picked.name}</a>{picked.ascendancies.map((a) => <a key={a} class="button" href={link(a)}>{a}</a>)}</>}</div>
      </>}</div>
    </section>
  );
}
