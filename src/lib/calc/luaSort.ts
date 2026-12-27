// Lua's table.sort (ltablib.c of Lua 5.2), step for step. It is not stable, so equal rows come out in an order of their own, and a table
// sorted any other way would list them differently from Path of Building.

/** Lua's `a < b`: two numbers or two strings. Anything else is an error there, and callers rely on that. */
export function lessThan(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return a < b;
  if (typeof a === 'string' && typeof b === 'string') return a < b;
  throw new TypeError(`attempt to compare ${a === undefined || a === null ? 'nil' : typeof a} with ${b === undefined || b === null ? 'nil' : typeof b}`);
}

/** Sorts the list in place. `before(a, b)` says whether a must come before b. */
export function luaSort<T>(list: T[], before: (a: T, b: T) => boolean): T[] {
  // Positions count from 1 as in C, so that the middle of a range falls on the same element.
  const get = (i: number) => list[i - 1];
  const swap = (i: number, j: number) => { const v = list[i - 1]; list[i - 1] = list[j - 1]; list[j - 1] = v; };
  const sort = (l: number, u: number) => {
    while (l < u) {
      if (before(get(u), get(l))) swap(l, u);
      if (u - l === 1) break;
      let i = Math.floor((l + u) / 2), j: number;
      if (before(get(i), get(l))) swap(i, l);
      else if (before(get(u), get(i))) swap(i, u);
      if (u - l === 2) break;
      const pivot = get(i);
      swap(i, u - 1);
      i = l; j = u - 1;
      for (;;) {
        while (before(get(++i), pivot)) if (i >= u) throw new Error('invalid order function for sorting');
        while (before(pivot, get(--j))) if (j <= l) throw new Error('invalid order function for sorting');
        if (j < i) break;
        swap(i, j);
      }
      swap(u - 1, i);
      if (i - l < u - i) { j = l; i = i - 1; l = i + 2; } else { j = i + 1; i = u; u = j - 2; }
      sort(j, i);
    }
  };
  sort(1, list.length);
  return list;
}
