import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { Tree, type TreeData } from '../lib/tree';
import { encodeBuild } from '../lib/share';
import { url } from '../lib/url';
import { TreeView } from '../lib/treeView';
import game from '../data/game.json';

export default function HomeTree() {
  const { data } = useJson<TreeData>('/data/tree.json');
  const tree = useMemo(() => data && new Tree(data), [data]);
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<TreeView | undefined>(undefined);
  const [cls, setCls] = useState<number | null>(null);
  useEffect(() => {
    if (!tree || !canvas.current) return;
    const v = (view.current = new TreeView(canvas.current, tree));
    v.set({ cls: game.classes[0].index, asc: null, nodes: new Set(), attrs: new Map() });
    v.go(0, 0, Math.max(0.03, canvas.current.clientWidth / 34000), false);
    const watch = new ResizeObserver(() => v.draw());
    watch.observe(canvas.current);
    return () => watch.disconnect();
  }, [tree]);
  const choose = (index: number) => {
    setCls(index);
    if (!tree || !view.current) return;
    const build = { cls: index, asc: null, nodes: new Set<number>(), attrs: new Map() };
    view.current.set(build);
    const start = tree.node(tree.roots(build)[0]);
    view.current.go(start.x * 1.8, start.y * 1.8, 0.11);
  };
  const picked = game.classes.find((c) => c.index === cls);
  const link = (asc: string) => {
    if (!data || cls === null) return url('/planner');
    const id = tree!.cls(cls).ascendancies.find((a) => a.name === asc)!.id;
    return `${url('/planner')}#b=${encodeBuild({ cls, asc: id, nodes: new Set(), attrs: new Map() }, data)}`;
  };
  return (
    <section class="hero">
      <canvas ref={canvas} aria-hidden="true" />
      <div class="hero-text">
        <h1>Where does your exile begin?</h1>
        <p>Pick a class to find its place on the passive tree, then plan the rest of the character from there.</p>
        <div class="chips">
          {game.classes.map((c) => <button key={c.name} aria-pressed={cls === c.index} onClick={() => choose(c.index)}>{c.name}</button>)}
        </div>
        {picked && <p>Plan {picked.ascendancies.map((a, i) => <>{i > 0 && (i === picked.ascendancies.length - 1 ? ' or ' : ', ')}<a href={link(a)}>{a}</a></>)}</p>}
      </div>
    </section>
  );
}
