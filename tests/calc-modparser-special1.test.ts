import test from 'node:test';
import assert from 'node:assert/strict';
import { specialModList1 } from '../src/lib/calc/modParser/special1.ts';

test('the first part of the special modifiers is complete', () => {
  // The top-level entries in ModParser.lua from line 2393 up to the one that starts at 3799.
  assert.equal(specialModList1.length, 656);
  for (const [pattern] of specialModList1) assert.doesNotThrow(() => new RegExp(pattern), pattern);
  assert.equal(new Set(specialModList1.map(([pattern]) => pattern)).size, specialModList1.length);
});
