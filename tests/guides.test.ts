import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyGuide, guideFile, missing } from '../src/lib/guide.ts';
import { GUIDES_DIR, listGuides, slugOf } from '../src/lib/guides.ts';
import { decodeBuild } from '../src/lib/share.ts';

test('file names become page names', () => {
  assert.deepEqual(['spear-amazon.guide.json', 'a1.json', 'Spear.guide.json', 'two words.json', '-x.json', 'x.txt'].map(slugOf), ['spear-amazon', 'a1', null, null, null, null]);
});
test('a folder of guides is listed, and a bad file is named', () => {
  const dir = mkdtempSync(join(tmpdir(), 'guides-'));
  writeFileSync(join(dir, 'b.guide.json'), guideFile({ ...emptyGuide(), title: 'B' }));
  writeFileSync(join(dir, 'a.json'), guideFile({ ...emptyGuide(), title: 'A' }));
  writeFileSync(join(dir, 'README.md'), 'not a guide');
  assert.deepEqual(listGuides(dir).map((g) => [g.slug, g.guide.title]), [['a', 'A'], ['b', 'B']]);
  writeFileSync(join(dir, 'c.json'), '{}');
  assert.throws(() => listGuides(dir), /c\.json: This is not a guide file/);
});
test('every guide in the repository can be shown', () => {
  const data = JSON.parse(readFileSync(new URL('../public/data/tree.json', import.meta.url), 'utf8'));
  for (const { slug, guide } of listGuides(GUIDES_DIR)) {
    assert.deepEqual(missing(guide).must, [], `${slug} is not ready to share`);
    for (const s of guide.stages) assert.ok(decodeBuild(s.b, data), `${slug}: the passives of ${s.name} cannot be read`);
  }
});
