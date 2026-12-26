import { useEffect, useState } from 'preact/hooks';
import { check, decodeTemple, empty, encodeTemple, ROOMS, SIZE, type Cell } from '../lib/temple';
import { copy, useStored } from '../lib/store';

const PLAIN = 4; // the first rooms in the list have no tiers
export default function Temple() {
  const [code, setCode, ready] = useStored('temple', encodeTemple(empty()));
  const [tool, setTool] = useState(1), [tier, setTier] = useState(1), [note, setNote] = useState('');
  useEffect(() => {
    if (!ready || !location.hash.startsWith('#t=')) return;
    const text = location.hash.slice(3);
    if (decodeTemple(text)) setCode(text); else setNote('This layout link is incomplete. Ask for it to be copied again.');
    history.replaceState(null, '', location.pathname);
  }, [ready]);
  const cells = decodeTemple(code) ?? empty(), { cut, pairs } = check(cells), cutSet = new Set(cut);
  const put = (i: number) => {
    const next: Cell[] = [...cells], same = cells[i]?.[0] === tool && cells[i]?.[1] === (tool <= PLAIN ? 1 : tier);
    if (tool === 0) next.forEach((c, n) => { if (c?.[0] === 0) next[n] = null; }); // only one entrance
    next[i] = tool < 0 || (same && tool !== 0) ? null : [tool, tool <= PLAIN ? 1 : tier];
    setCode(encodeTemple(next)); setNote('');
  };
  return (
    <div class="split">
      <div class="temple" role="group" aria-label="Temple grid">{cells.map((c, i) => {
        const r = Math.floor(i / SIZE), col = i % SIZE, room = c && ROOMS[c[0]];
        return <button key={i} class={cutSet.has(i) ? 'cell cut' : 'cell'} onClick={() => put(i)}
          style={{ left: `${50 + (col - r) * 5.6}%`, top: `${5.2 + (col + r) * 5.6}%`, ...(room && { background: room[2] }) }}
          title={room ? room[0] : undefined} aria-label={`Row ${r + 1}, column ${col + 1}: ${room ? `${room[0]}${c![0] > PLAIN ? ` tier ${c![1]}` : ''}` : 'empty'}${cutSet.has(i) ? ', not connected' : ''}`}>
          {room && <span>{room[1]}{c![0] > PLAIN && c![1]}</span>}</button>; })}</div>
      <aside class="panel stack">
        <h2>Place a room</h2>
        <div class="palette">{ROOMS.map((r, i) => <button key={r[0]} aria-pressed={tool === i} onClick={() => setTool(i)}><span class="swatch" style={{ background: r[2] }} />{r[0]}</button>)}
          <button aria-pressed={tool === -1} onClick={() => setTool(-1)}>Eraser</button></div>
        {tool > PLAIN && <div class="palette" role="group" aria-label="Tier">{[1, 2, 3].map((t) => <button key={t} aria-pressed={tier === t} onClick={() => setTier(t)}>Tier {t}</button>)}</div>}
        <h3>Layout check</h3>
        <p>{!cells.some((c) => c?.[0] === 0) ? 'Place an entrance to check connections.' : cut.length ? <span class="error">{cut.length} {cut.length === 1 ? 'room is' : 'rooms are'} not connected to the entrance.</span> : 'Everything connects to the entrance.'}</p>
        {pairs.size > 0 && <div><p class="small muted">Rooms next to a useful partner</p><ul class="bare">{[...pairs].map(([p, n]) => <li key={p}>{p}{n > 1 && ` (${n} times)`}</li>)}</ul></div>}
        <div class="row"><button class="main" onClick={async () => { const url = `${location.origin}${location.pathname}#t=${code}`; setNote((await copy(url)) ? 'Link copied.' : url); }}>Copy link</button>
          <button onClick={() => { if (confirm('Clear the whole layout?')) setCode(encodeTemple(empty())); }}>Clear</button></div>
        {note && <p class="small" role="status" style="overflow-wrap:anywhere">{note}</p>}
        <p class="small muted">Set tiers yourself. Useful partners come from player guides for 0.5 and may have changed in 1.0. Touching rooms count as connected.</p>
      </aside>
    </div>
  );
}
