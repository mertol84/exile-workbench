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

/** Opens on the connected character's own tree, or on the class starts when there is none. */
export default function HomeTree() {
  const { data } = useJson<TreeData>('/data/tree.json');
  const tree = useMemo(() => data && new Tree(data), [data]);
  const me = useSaved<SavedCharacter>('character'), build = useSaved<SavedBuild>('build'), resists = useSaved<ResistState>('resistances');
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<TreeView | undefined>(undefined);
  const [cls, setCls] = useState<number | null>(null), [fresh, setFresh] = useState(false);
  const loaded = me !== undefined && build !== undefined, mine = !!me && !fresh;
  /** Shows a box of the tree in the part of the canvas the text does not cover. */
  const frame = (xs: number[], ys: number[], glide: boolean) => {
    const c = canvas.current!, wide = c.clientWidth > 900, left = wide ? 600 : 0;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const scale = Math.min(0.12, (c.clientWidth - left) / (x1 - x0 + 3000), (c.clientHeight * (wide ? 1 : 0.45)) / (y1 - y0 + 3000));
    view.current!.go((x0 + x1) / 2 - left / 2 / scale, (y0 + y1) / 2 + (wide ? 0 : (c.clientHeight * 0.27) / scale), scale, glide);
  };
  useEffect(() => {
    if (!tree || !data || !canvas.current || !loaded) return;
    const v = (view.current ??= new TreeView(canvas.current, tree)), own = mine && build?.b ? decodeBuild(build.b, data) : null;
    const b: Build = own ? tree.prune(own) : { cls: cls ?? game.classes[0].index, asc: null, nodes: new Set(), attrs: new Map() };
    v.set(b);
    const at = [...b.nodes].map((id) => tree.node(id)).filter((n) => !n.a);
    if (own && at.length) frame([0, ...at.map((n) => n.x)], [0, ...at.map((n) => n.y)], false);
    else if (cls === null) frame([-13000, 13000], [-13000, 13000], false);
    const watch = new ResizeObserver(() => v.draw());
    watch.observe(canvas.current);
    return () => watch.disconnect();
  }, [tree, loaded, mine, build]);
  const choose = (index: number) => {
    setCls(index);
    if (!tree || !view.current) return;
    const b = { cls: index, asc: null, nodes: new Set<number>(), attrs: new Map() }, start = tree.node(tree.roots(b)[0]);
    view.current.set(b);
    frame([start.x * 1.8 - 3000, start.x * 1.8 + 3000], [start.y * 1.8 - 3000, start.y * 1.8 + 3000], true);
  };
  const picked = game.classes.find((c) => c.index === cls);
  const link = (asc: string) => {
    if (!data || cls === null) return url('/planner');
    return `${url('/planner')}#b=${encodeBuild({ cls, asc: tree!.cls(cls).ascendancies.find((a) => a.name === asc)!.id, nodes: new Set(), attrs: new Map() }, data)}`;
  };
  return (
    <section class="hero">
      <canvas ref={canvas} aria-hidden="true" />
      <div class="hero-text">{!loaded ? null : mine ? <>
        <h1>Level {me.level} {me.asc || me.cls}</h1>
        <p>{[me.life && `${me.life.toLocaleString('en')} life`, `${me.points.passive} passives`, `${me.points.ascendancy} Ascendancy points`].filter(Boolean).join(', ')}.</p>
        {resists && <ResistBars state={{ ...freshResists(), ...resists }} />}
        <div class="row"><a class="button main" href={url('/character')}>Open character</a><a class="button" href={url('/gear')}>Review gear</a><a class="button" href={url('/passives')}>Find passives</a></div>
        <p><button class="plain" style="padding-left:0" onClick={() => setFresh(true)}>Plan a different class</button></p>
      </> : <>
        <h1>Where does your exile begin?</h1>
        <p>Pick a class to find its place on the passive tree, or <a href={url('/character')}>connect your character</a> to use it in every tool.</p>
        <div class="chips">{game.classes.map((c) => <button key={c.name} aria-pressed={cls === c.index} onClick={() => choose(c.index)}>{c.name}</button>)}</div>
        {picked && <p>Plan {picked.ascendancies.map((a, i) => <>{i > 0 && (i === picked.ascendancies.length - 1 ? ' or ' : ', ')}<a href={link(a)}>{a}</a></>)}</p>}
        {me && <p><button class="plain" style="padding-left:0" onClick={() => { setFresh(false); setCls(null); }}>Back to your character</button></p>}
      </>}</div>
    </section>
  );
}
