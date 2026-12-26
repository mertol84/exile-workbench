import { useMemo, useState } from 'preact/hooks';
import { acts, type AreaFile } from '../lib/areas';
import type { Base, BaseFile } from '../lib/bases';
import { dropsAt, NEAR, type ClassDrops } from '../lib/drops';
import { useJson } from '../lib/useJson';
import { NumberInput } from './Shared';

/** Bases by class, each with its drop level. */
function Table({ rows, pick, label }: { rows: ClassDrops[]; pick: (r: ClassDrops) => Base[]; label: string }) {
  return <table class="dr-table"><caption class="sr">{label}</caption><thead><tr><th scope="col">Item class</th><th scope="col">Bases and their drop level</th></tr></thead>
    <tbody>{rows.filter((r) => pick(r).length).map((r) => <tr key={r.cls}><th scope="row">{r.cls}</th><td><ul class="bare">{pick(r).map((b) => <li key={b.n}>{b.n} <span class="muted">{b.l}</span></li>)}</ul></td></tr>)}</tbody></table>;
}

export default function Drops() {
  const stats = useJson<BaseFile>('/data/base-stats.json'), places = useJson<AreaFile>('/data/areas.json');
  const [level, setLevel] = useState(1), [place, setPlace] = useState(''), [cls, setCls] = useState(''), [forged, setForged] = useState(false);
  const campaign = useMemo(() => (places.data ? acts(places.data.campaign).map((a) => ({ ...a, areas: a.areas.filter((x) => !x.t) })) : []), [places.data]);
  const rows = useMemo(() => (stats.data && level ? dropsAt(stats.data, level, { cls, forged }) : []), [stats.data, level, cls, forged]);
  if (stats.error) return <p class="error" role="alert">{stats.error}</p>;
  if (!stats.data) return <p class="muted" role="status">Loading bases…</p>;
  const count = (pick: (r: ClassDrops) => Base[]) => rows.reduce((n, r) => n + pick(r).length, 0);
  const fresh = count((r) => r.fresh), earlier = count((r) => r.earlier), soon = count((r) => r.soon), low = Math.max(1, level - NEAR + 1), span = low === level ? `at level ${level}` : `from level ${low} to ${level}`, kind = cls ? cls.toLowerCase() : 'bases';
  const choose = (v: string) => {
    setPlace(v);
    const found = v[0] === 'c' ? campaign.flatMap((a) => a.areas).find((x) => x.id === v.slice(1)) : places.data?.maps.find((m) => m.n === v.slice(1));
    if (found) setLevel(found.l);
  };
  return (
    <div class="stack" style="gap:2rem">
      <section class="panel stack" aria-label="Where you are">
        <div class="row">
          <label class="field">Area level<NumberInput min={0} max={100} value={level} set={(n) => { setLevel(Math.round(n)); setPlace(''); }} /></label>
          <label class="field" style="flex:1 1 14rem">Or choose an area<select value={place} disabled={!places.data} onChange={(e) => choose(e.currentTarget.value)}><option value="">{places.data ? 'No area chosen' : places.error ? 'Areas did not load' : 'Loading areas…'}</option>
            {campaign.map((a) => <optgroup key={a.act} label={`Act ${a.act}`}>{a.areas.map((x) => <option key={x.id} value={`c${x.id}`}>{x.n} ({x.l})</option>)}</optgroup>)}
            {places.data && <optgroup label="Endgame maps">{places.data.maps.map((m) => <option key={m.n} value={`m${m.n}`}>{m.n} ({m.l})</option>)}</optgroup>}</select></label>
          <label class="field" style="flex:1 1 10rem">Item class<select value={cls} onChange={(e) => setCls(e.currentTarget.value)}><option value="">All classes</option>{Object.keys(stats.data).map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
        {place[0] === 'm' && <p class="small">Maps are listed at the level in the game data. If yours is higher, type the area level you see in game.</p>}
        <label class="row" style="align-items:center;gap:.6rem;flex-wrap:nowrap"><input type="checkbox" checked={forged} onChange={(e) => setForged(e.currentTarget.checked)} />Include Runeforged and Runemastered bases</label>
        <p role="status">{level ? <><strong>{fresh + earlier}</strong> {kind} can drop at area level {level}. {fresh ? `${fresh} of them first ${fresh === 1 ? 'appears' : 'appear'} ${span}.` : ''}</> : <span class="muted">Enter an area level to see what can drop.</span>}</p>
      </section>
      {level > 0 && <>
        <section class="stack" aria-labelledby="fresh"><h2 id="fresh">New around level {level}</h2>
          {fresh ? <div class="scroll"><Table rows={rows} pick={(r) => r.fresh} label={`Bases that first appear ${span}`} /></div> : <p class="muted">No {kind} first appear {span}.</p>}</section>
        <section class="stack" aria-labelledby="soon"><h2 id="soon">Coming in the next {NEAR} levels</h2>
          {soon ? <div class="scroll"><Table rows={rows} pick={(r) => r.soon} label={`Bases that first appear from level ${level + 1} to ${level + NEAR}`} /></div> : <p class="muted">No {kind} first appear from level {level + 1} to {level + NEAR}.</p>}</section>
        {earlier > 0 && <details key={cls} open={!!cls}><summary>Everything from lower levels ({earlier})</summary><div class="scroll"><Table rows={rows} pick={(r) => r.earlier} label={`Bases with a drop level below ${low}`} /></div></details>}
      </>}
      <p class="small muted">The number after each base is its drop level in the game data. A base can drop when the area level is at least that high. It is not a drop rate and does not say how likely a base is. Some bases may only come from certain content or from crafting, which the data does not show.</p>
    </div>
  );
}
