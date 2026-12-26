export interface Task { id: number; text: string; done: boolean }
/** Tasks taken off the list with the place each one had, so they can go back. */
export type Removed = { task: Task; at: number }[];

/** Adds a task at the end. An empty one changes nothing. */
export function addTask(list: Task[], text: string, now: number): Task[] {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean ? [...list, { id: Math.max(now, ...list.map((t) => t.id + 1)), text: clean, done: false }] : list;
}
export const tickTask = (list: Task[], id: number) => list.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
/** Moves a task one place up (-1) or down (1). At the end of the list it stays where it is. */
export function moveTask(list: Task[], id: number, by: -1 | 1): Task[] {
  const i = list.findIndex((t) => t.id === id), to = i + by;
  if (i < 0 || to < 0 || to >= list.length) return list;
  const out = [...list];
  [out[i], out[to]] = [out[to], out[i]];
  return out;
}
export function removeTasks(list: Task[], which: (t: Task) => boolean): { list: Task[]; removed: Removed } {
  return { list: list.filter((t) => !which(t)), removed: list.flatMap((task, at) => (which(task) ? [{ task, at }] : [])) };
}
/** Puts removed tasks back where they were, or as close as the list now allows. */
export function restoreTasks(list: Task[], removed: Removed): Task[] {
  const out = [...list];
  for (const { task, at } of removed) if (!out.some((t) => t.id === task.id)) out.splice(at, 0, task);
  return out;
}
