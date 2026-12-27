// What Path of Building's own code (version 0.28.1, commit cce19dd) answered to the questions in the tests, written down before the site
// stopped carrying it. The port in src/lib/calc has to give the same answers until it follows a newer Path of Building on purpose.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export const readAnswers = (name: string) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/pob-${name}.json.gz`, import.meta.url))).toString('utf8'));
export type Ask = <T>(question: string, ...args: unknown[]) => T;
/** Gives the written answers one after the other. The questions have to come in the order they were asked in. */
export function answers(name: string): Ask {
  const all: [question: string, answer: unknown][] = readAnswers(name);
  let at = 0;
  return <T>(question: string, ...args: unknown[]): T => {
    const [asked, answer] = all[at++] ?? ['nothing more'];
    assert.equal(JSON.stringify([question, ...args]), asked, `question ${at} of ${name} is not the one that was answered`);
    return answer as T;
  };
}
