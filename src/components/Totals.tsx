import { useMemo, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import { Tree, type TreeData } from '../lib/tree';
import { decodeBuild } from '../lib/share';
import { addUp, wornAs, type Source } from '../lib/totals';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import { NeedCharacter } from './Shared';

const SLOT: Record<string, string> = { 'Weapon 1': 'Main hand', 'Weapon 2': 'Off hand' };
const PLACES = ['Gear', 'Jewels', 'Passives'] as const;
export default function Totals() {
  const { data, error } = useJson<TreeData>('/data/tree.json'), tree = useMemo(() => data && new Tree(data), [data]);
  const me = useSaved<SavedCharacter>('character'), saved = useSaved<SavedBuild>('build');
  const [q, setQ] = useState(''), [off, setOff] = useState<string[]>([]);
  const build = useMemo(() => { const b = data && tree && saved?.b ? decodeBuild(saved.b, data) : null; return b && tree!.prune(b); }, [data, tree, saved]);
  const worn = (me?.gear ?? []).filter((g) => !/flask|charm/i.test(g.slot));
  const sources = useMemo(() => {
    const out: (Source & { place: string })[] = worn.map((g) => ({ place: 'Gear', from: SLOT[g.slot] ?? g.slot, lines: g.lines, worn: wornAs(g.slot, `${g.name} ${g.base}`) }));
    if (me?.jewels.length) out.push({ place: 'Jewels', from: 'Jewels', lines: me.jewels.flatMap((j) => j.lines) });
    if (tree && build?.nodes.size) out.push({ place: 'Passives', from: 'Passives', lines: [...build.nodes].flatMap((id) => tree.info(id, build).s) });
    return out;
  }, [me, tree, build]);
  if (error) return <p class="error">{error}</p>;
  if (!tree || me === undefined || saved === undefined) return <p class="muted">Loading your character…</p>;
  if (!sources.length) return <NeedCharacter>Connect your character to add up every stat on your gear, jewels and passives.</NeedCharacter>;
  const have = PLACES.filter((x) => sources.some((s) => s.place === x)), words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const all = addUp(sources.filter((s) => !off.includes(s.place))), rows = all.filter((r) => words.every((w) => r.text.toLowerCase().includes(w)));
  const mine = rows.filter((r) => !r.own), own = rows.filter((r) => r.own);
  const where = (r: (typeof rows)[number]) => r.parts.map((x) => (x.text && r.parts.length > 1 ? `${x.from} ${x.text}` : x.from)).join(', ');
  return (
    <div class="stack" style="gap:1.75rem">
      <div class="row">
        <label class="field" style="flex:1 1 18rem">Stat<input type="search" placeholder="For example, maximum life" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <div class="chips" role="group" aria-label="Count stats from">{have.map((x) => <button key={x} aria-pressed={!off.includes(x)} onClick={() => setOff(off.includes(x) ? off.filter((o) => o !== x) : [...off, x])}>{x}</button>)}</div>
      </div>
      <p class="small muted" role="status">{mine.length ? `${mine.length} ${mine.length === 1 ? 'stat' : 'stats'}${words.length ? ' match' : ''}, from ${worn.length} equipped ${worn.length === 1 ? 'item' : 'items'}, ${me?.jewels.length ?? 0} ${me?.jewels.length === 1 ? 'jewel' : 'jewels'} and ${build ? tree.points(build).passive + tree.points(build).ascendancy : 0} passives.` : all.length ? 'No stats match. Try fewer words.' : 'Choose at least one place to count stats from.'}</p>
      {mine.length > 0 && <div class="scroll"><table><thead><tr><th>Total</th><th>Where it comes from</th></tr></thead>
        <tbody>{mine.map((r) => <tr key={r.text}><td>{r.text}</td><td class="small muted">{where(r)}</td></tr>)}</tbody></table></div>}
      {own.length > 0 && <details><summary style="font:inherit">{own.length} {own.length === 1 ? 'modifier that only changes' : 'modifiers that only change'} the item {own.length === 1 ? 'it is' : 'they are'} on</summary>
        <div class="scroll"><table class="tight"><tbody>{own.map((r) => <tr key={r.parts[0].from + r.text}><td>{r.text}</td><td class="small muted">{r.parts[0].from}</td></tr>)}</tbody></table></div></details>}
      <p class="small muted">Lines with the same wording are added together. Lines that multiply, such as “more” and “less”, and lines with several numbers are listed as they are. Increased Armour on a helmet or added damage on a weapon only changes that item, so those are kept apart. Flasks and charms are left out. These are the numbers written on your items and passives, not final values: the game applies increases, skills and conditions on top.</p>
    </div>
  );
}
