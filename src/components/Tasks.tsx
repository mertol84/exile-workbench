import { useEffect, useRef, useState } from 'preact/hooks';
import { useStored } from '../lib/store';
import { addTask, moveTask, removeTasks, restoreTasks, tickTask, type Removed, type Task } from '../lib/tasks';

export default function Tasks() {
  const [list, setList, ready] = useStored<Task[]>('tasks', []), [text, setText] = useState(''), [gone, setGone] = useState<Removed>([]);
  const focus = useRef('');
  // Moving or deleting a task can take the focused button away, so the keyboard goes to the nearest one left.
  useEffect(() => { if (focus.current) document.getElementById(focus.current)?.focus(); focus.current = ''; });
  if (!ready) return <p class="muted">Loading your tasks…</p>;
  const done = list.filter((t) => t.done).length;
  const add = (e: Event) => { e.preventDefault(); setList(addTask(list, text, Date.now())); setText(''); focus.current = 'task-new'; };
  const move = (t: Task, by: -1 | 1) => {
    const next = moveTask(list, t.id, by), at = next.indexOf(t);
    focus.current = `task-${at === 0 ? 'down' : at === next.length - 1 ? 'up' : by < 0 ? 'up' : 'down'}-${t.id}`;
    setList(next);
  };
  const remove = (which: (t: Task) => boolean) => {
    const out = removeTasks(list, which), next = out.list[Math.min(out.removed[0].at, out.list.length - 1)];
    focus.current = out.removed.length === 1 && next ? `task-delete-${next.id}` : 'task-new';
    setGone(out.removed); setList(out.list);
  };
  return (
    <div class="stack tk">
      <form class="row panel" onSubmit={add}><label class="field">New task<input id="task-new" value={text} maxLength={200} onInput={(e) => setText(e.currentTarget.value)} /></label><button class="main" disabled={!text.trim()}>Add task</button></form>
      <div class="row" style="justify-content:space-between;align-items:center">
        <p role="status">{list.length ? <><strong>{done}</strong> of {list.length} done</> : <span class="muted">Nothing on your list yet. Add your first goal, such as a boss to beat or an item to buy.</span>}</p>
        {done > 0 && <button type="button" onClick={() => remove((t) => t.done)}>Clear finished ({done})</button>}</div>
      <div role="status">{gone.length > 0 && <p>Removed {gone.length === 1 ? `“${gone[0].task.text}”` : `${gone.length} tasks`}. <button type="button" class="plain" onClick={() => { setList(restoreTasks(list, gone)); setGone([]); focus.current = `task-delete-${gone[0].task.id}`; }}>Undo</button></p>}</div>
      {list.length > 0 && <ol class="bare tk-list">{list.map((t, i) => <li key={t.id}>
        <label><input type="checkbox" checked={t.done} onChange={() => setList(tickTask(list, t.id))} /><span class={t.done ? 'done' : undefined}>{t.text}</span></label>
        <div><button id={`task-up-${t.id}`} type="button" class="plain" disabled={!i} aria-label={`Move ${t.text} up`} onClick={() => move(t, -1)}>Up</button>
          <button id={`task-down-${t.id}`} type="button" class="plain" disabled={i === list.length - 1} aria-label={`Move ${t.text} down`} onClick={() => move(t, 1)}>Down</button>
          <button id={`task-delete-${t.id}`} type="button" class="plain" aria-label={`Delete ${t.text}`} onClick={() => remove((x) => x.id === t.id)}>Delete</button></div></li>)}</ol>}
      <p class="small muted">Your list is kept in this browser.</p>
    </div>
  );
}
