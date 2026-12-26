import { useEffect, useRef, useState } from 'preact/hooks';
import { check, decodeTemple, empty, encodeTemple, ROOMS, SIZE, type Cell } from '../lib/temple';
import { copy, useStored } from '../lib/store';
import '../styles/progress.css';

const PLAIN = 4; // the first rooms in the list have no tiers
const MOVES: Record<string, [row: number, col: number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
export default function Temple() {
  const [code, setCode, ready] = useStored('temple', encodeTemple(empty()));
  const [tool, setTool] = useState(1), [tier, setTier] = useState(1), [note, setNote] = useState(''), [close, setClose] = useState(false);
  /** The one space Tab stops at. Arrow keys move it. */
  const [at, setAt] = useState(SIZE * SIZE - 1), grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ready || !location.hash.startsWith('#t=')) return;
    const text = location.hash.slice(3);
    if (decodeTemple(text)) setCode(text); else setNote('This layout link is incomplete. Ask for it to be copied again.');
    history.replaceState(null, '', location.pathname);
  }, [ready]);
  // On a phone the whole grid is too small to tap safely, so it opens up close.
  useEffect(() => setClose(matchMedia('(max-width: 40rem)').matches), []);
  // Up close, start at the space used last, which is the entrance at first.
  useEffect(() => {
    const box = grid.current?.parentElement, cell = grid.current?.children[at] as HTMLElement | undefined;
    if (close && box && cell) box.scrollTo(cell.offsetLeft - box.clientWidth / 2, cell.offsetTop - box.clientHeight / 2);
  }, [close]);
  const cells = decodeTemple(code) ?? empty(), { cut, pairs } = check(cells), cutSet = new Set(cut);
  const put = (i: number) => {
    const next: Cell[] = [...cells], same = cells[i]?.[0] === tool && cells[i]?.[1] === (tool <= PLAIN ? 1 : tier);
    if (tool === 0) next.forEach((c, n) => { if (c?.[0] === 0) next[n] = null; }); // only one entrance
    next[i] = tool < 0 || (same && tool !== 0) ? null : [tool, tool <= PLAIN ? 1 : tier];
    setCode(encodeTemple(next)); setNote(''); setAt(i);
  };
  const keys = (e: KeyboardEvent) => {
    const move = MOVES[e.key];
    if (!move || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const r = Math.floor(at / SIZE) + move[0], c = (at % SIZE) + move[1];
    if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) return;
    setAt(r * SIZE + c); (grid.current!.children[r * SIZE + c] as HTMLElement).focus();
  };
  const placed = cells.filter((c) => c && c[0] !== 0).length, entrance = cells.some((c) => c?.[0] === 0);
  const [state, says, more] = !entrance ? ['', 'No entrance', 'Place an entrance to check connections.']
    : cut.length ? ['cut', `${cut.length} cut off`, `${cut.length} of ${placed} rooms and paths ${cut.length === 1 ? 'does' : 'do'} not connect to the entrance. Look for the exclamation marks.`]
    : placed ? ['ok', 'All connected', placed === 1 ? 'Your one room or path reaches the entrance.' : `All ${placed} rooms and paths reach the entrance.`]
    : ['', 'Only an entrance', 'Pick a room or path, then place it beside the entrance.'];
  return (
    <div class="pr-temple">
      <div class="pr-tools">
        <h2>Place a room</h2>
        <div class="pr-palette" role="group" aria-label="Room to place">{ROOMS.map((r, i) => <button key={r[0]} aria-pressed={tool === i} onClick={() => setTool(i)}><span class="pr-code" style={{ background: r[2] }} aria-hidden="true">{r[1]}</span>{r[0]}</button>)}</div>
        <div class="pr-toolrow"><div class="group" role="group" aria-label="Tier">{[1, 2, 3].map((t) => <button key={t} disabled={tool <= PLAIN} aria-pressed={tool > PLAIN && tier === t} onClick={() => setTier(t)}>Tier {t}</button>)}</div>
          <button aria-pressed={tool === -1} onClick={() => setTool(-1)}>Eraser</button></div>
      </div>
      <div class="pr-stage">
        <div class={`pr-link ${state}`} role="status"><h2 class="pr-figure">{says}</h2><p>{more}</p></div>
        <div class={close ? 'pr-window close' : 'pr-window'}>
          <div ref={grid} class="temple" role="group" aria-label="Temple grid. Arrow keys move between spaces." onKeyDown={keys}>{cells.map((c, i) => {
            const r = Math.floor(i / SIZE), col = i % SIZE, room = c && ROOMS[c[0]];
            return <button key={i} class={cutSet.has(i) ? 'cell cut' : 'cell'} onClick={() => put(i)} onFocus={() => setAt(i)} tabIndex={i === at ? 0 : -1}
              style={{ left: `${50 + (col - r) * 5.6}%`, top: `${5.2 + (col + r) * 5.6}%`, ...(room && { background: room[2] }) }}
              title={room ? room[0] : undefined} aria-label={`Row ${r + 1}, column ${col + 1}: ${room ? `${room[0]}${c![0] > PLAIN ? ` tier ${c![1]}` : ''}` : 'empty'}${cutSet.has(i) ? ', not connected' : ''}`}>
              {room && <span>{room[1]}{c![0] > PLAIN && c![1]}</span>}</button>; })}</div></div>
        <div class="group pr-zoom" role="group" aria-label="Grid size"><button aria-pressed={close} onClick={() => setClose(true)}>Close up</button><button aria-pressed={!close} onClick={() => setClose(false)}>Whole grid</button></div>
        <div class="pr-share"><button class="main" onClick={async () => { const url = `${location.origin}${location.pathname}#t=${code}`; setNote((await copy(url)) ? 'Link copied.' : url); }}>Copy link</button>
          <button onClick={() => { if (confirm('Clear the whole layout?')) { setCode(encodeTemple(empty())); setAt(SIZE * SIZE - 1); } }}>Clear layout</button>
          <p class="small" role="status">{note}</p></div>
      </div>
      <div class="pr-pairs">
        <h2>Useful partners</h2>
        {pairs.size > 0 ? <ul class="bare">{[...pairs].map(([p, n]) => <li key={p}>{p}{n > 1 && ` (${n} times)`}</li>)}</ul> : <p class="muted">None side by side yet.</p>}
        <p class="small muted">Set tiers yourself. Useful partners come from player guides for 0.5 and may have changed in 1.0. Touching rooms count as connected.</p>
      </div>
    </div>
  );
}
