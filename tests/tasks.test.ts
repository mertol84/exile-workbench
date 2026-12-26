import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTask, moveTask, removeTasks, restoreTasks, tickTask } from '../src/lib/tasks.ts';
const list = ['a', 'b', 'c'].reduce((l, t) => addTask(l, t, 100), [] as ReturnType<typeof addTask>), text = (l: typeof list) => l.map((t) => t.text).join('');
test('tasks are added with their own id, and empty ones are not', () => {
  assert.deepEqual(list.map((t) => t.id), [100, 101, 102]);
  assert.equal(addTask(list, '  ', 200), list);
  assert.equal(addTask([], '  kill   a boss ', 1)[0].text, 'kill a boss');
});
test('tasks move one place and stop at the ends', () => {
  assert.deepEqual([text(moveTask(list, 101, -1)), text(moveTask(list, 101, 1)), text(moveTask(list, 100, -1)), text(moveTask(list, 102, 1))], ['bac', 'acb', 'abc', 'abc']);
});
test('finished tasks clear and come back in place', () => {
  const ticked = tickTask(tickTask(list, 100), 102), out = removeTasks(ticked, (t) => t.done);
  assert.equal(text(out.list), 'b');
  assert.deepEqual(restoreTasks(out.list, out.removed), ticked);
  assert.deepEqual(restoreTasks(ticked, out.removed), ticked);
});
