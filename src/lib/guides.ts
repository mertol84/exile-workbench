// Guides kept in the repository, read while the site is built. Each becomes a page of its own.
import { readdirSync, readFileSync } from 'node:fs';
import { readGuideFile, type Guide } from './guide.ts';

export const GUIDES_DIR = 'src/data/guides';
export interface Listed { slug: string; guide: Guide }
/** The page name a file gets, or null when its name would not make a clean web address. */
export const slugOf = (file: string) => file.match(/^([a-z0-9]+(?:-[a-z0-9]+)*)(?:\.guide)?\.json$/)?.[1] ?? null;

/** Every guide in the folder, newest file names last. A file that cannot be read stops the build and says which one. */
export function listGuides(dir = GUIDES_DIR): Listed[] {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((file) => {
    const slug = slugOf(file);
    if (!slug) throw new Error(`${dir}/${file}: name the file with lower-case letters, numbers and dashes, such as lightning-spear-amazon.guide.json.`);
    try { return { slug, guide: readGuideFile(readFileSync(`${dir}/${file}`, 'utf8')) }; }
    catch (x) { throw new Error(`${dir}/${file}: ${(x as Error).message}`); }
  });
}
