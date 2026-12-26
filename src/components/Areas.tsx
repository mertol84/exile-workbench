import '../styles/progress.css';
import { useMemo, useState } from 'preact/hooks';
import { acts, FAR, nearest, standing, type Area, type AreaFile } from '../lib/areas';
import type { SavedCharacter } from '../lib/character';
import { useSaved } from '../lib/store';
import { useJson } from '../lib/useJson';
import { NumberInput } from './Shared';

const names = (list: Area[]) => new Intl.ListFormat('en').format(list.map((x) => x.n));

export default function Areas() {
  const { data, error } = useJson<AreaFile>('/data/areas.json'), character = useSaved<SavedCharacter>('character');
  const [typed, setTyped] = useState<number | null>(null);
  const mine = typed ?? character?.level ?? 0, list = useMemo(() => (data ? acts(data.campaign) : []), [data]);
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data) return <p class="muted" role="status">Loading areas…</p>;
  const close = mine ? nearest(list.flatMap((a) => a.areas), mine) : [];
  const far = (x: Area) => { const where = standing(x, mine), n = Math.abs(x.l - mine);
    return where && <span class={where === 'above' ? 'down' : 'muted'}>{n} levels {where} you</span>; };
  return (
    <div class="stack" style="gap:2rem">
      <section class="panel stack" aria-label="Your level">
        <label class="field" style="justify-self:start">Your level<NumberInput min={0} max={100} value={mine} set={(n) => setTyped(Math.round(n))} /></label>
        <p role="status">{close.length ? <>Closest to level {mine}: <strong>{names(close)}</strong>, level {close[0].l}.</> : <span class="muted">Enter your level to find the areas closest to it.</span>}</p>
        {typed === null && !!character?.level && <p class="small muted">This is the level of your connected character. Change it if you have levelled up.</p>}
      </section>
      {list.map(({ act, areas }) => <section key={act} class="pr-act" aria-labelledby={`act-${act}`}><h2 id={`act-${act}`}>Act {act}</h2>
        <div class="scroll ar-table" tabIndex={0} role="group" aria-labelledby={`act-${act}`}><table><thead><tr><th scope="col">Area</th><th scope="col" class="num">Level</th><th scope="col">Waypoint</th><th scope="col">Boss</th><th scope="col">Compared with you</th></tr></thead>
          <tbody>{areas.map((x) => <tr key={x.id}><td><strong>{x.n}</strong>{x.t && <span class="muted"> Town</span>}</td><td class="num">{x.l}</td>
            <td>{x.w ? 'Yes' : <span class="muted">No</span>}</td><td>{x.b ? 'Yes' : <span class="muted">No</span>}</td><td>{far(x)}</td></tr>)}</tbody></table></div></section>)}
      <p class="small muted">Areas are listed by level, which is close to the order you reach them. Some can be done in any order. Areas {FAR} or more levels from yours are marked. That is only a guide, not a rule from the game. The game data does not name the bosses.</p>
    </div>
  );
}
