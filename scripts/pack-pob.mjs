// Packs Path of Building for PoE2 into public/pob so the gem finder can run its calculations in the browser.
// Run after a Path of Building release: npm run data:pob
// POB_SRC=/path/to/PathOfBuilding-PoE2 uses a checkout that is already on disk instead of downloading one.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { fix } from './pob/dialect.mjs';
import { boot, quote, unpack } from '../src/lib/pobBoot.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), OUT = ROOT + 'public/pob/', HERE = ROOT + 'scripts/pob/';
const REPO = 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git';
let src = process.env.POB_SRC;
if (!src) {
  // Only the Lua sources are fetched: the repository also holds a gigabyte of passive tree pictures.
  src = ROOT + '.cache/pob';
  rmSync(src, { recursive: true, force: true }); mkdirSync(ROOT + '.cache', { recursive: true });
  const git = (...args) => execFileSync('git', args, { stdio: 'inherit' });
  git('clone', '--depth', '1', '--filter=blob:none', '--no-checkout', REPO, src);
  git('-C', src, 'sparse-checkout', 'set', '--no-cone', '/src/*.lua', '/src/Classes/', '/src/Modules/', '/src/Data/', '/src/TreeData/*/tree.lua', '/runtime/lua/', '/LICENSE.md', '/manifest.xml');
  git('-C', src, 'checkout');
}
src = src.replace(/\/?$/, '/');
const files = [];
function add(dir, to, keep = () => true) {
  for (const f of readdirSync(src + dir).sort()) {
    const p = `${dir}/${f}`;
    if (statSync(src + p).isDirectory()) add(p, `${to}/${f}`, keep);
    else if (/\.(lua|txt|json)$/.test(f) && keep(p)) files.push({ path: `${to}/${f}`, data: /\.lua$/.test(f) && /^src\/(Classes|Modules|[^/]+\.lua$)/.test(p) ? Buffer.from(fix(readFileSync(src + p, 'utf8'))) : readFileSync(src + p) });
  }
}
// Left out: the data exporter, and tree pictures. HeadlessWrapper is replaced by boot.lua.
add('src', '', (p) => !/^src\/(Export\/|HeadlessWrapper|UpdateCheck|UpdateApply)/.test(p) && (!/^src\/TreeData\//.test(p) || /\/tree\.lua$/.test(p)));
add('runtime/lua', '/lua');
for (const f of ['boot.lua', 'site.lua']) files.push({ path: `/${f}`, data: readFileSync(HERE + f) });

const index = {}; let at = 0;
for (const f of files) { index[f.path] = [at, f.data.length]; at += f.data.length; }
const head = Buffer.from(JSON.stringify(index)), size = Buffer.alloc(4); size.writeUInt32LE(head.length);
const pack = gzipSync(Buffer.concat([size, head, ...files.map((f) => f.data)]), { level: 9 });

// The pack is only written once it has booted and worked out a skill, so a PoB change this script cannot handle stops here.
const { default: createLua } = await import(OUT + 'lua.mjs');
const run = boot(await createLua({ print: () => {}, printErr: () => {} }), unpack(gunzipSync(pack)));
JSON.parse(run('return siteLoad("")'));
const check = JSON.parse(run(`return siteCalc(${quote('Arc')}, 20, { ${quote('Controlled Destruction')} })`));
if (check.skill !== 'Arc' || !check.used.includes('Controlled Destruction') || !check.rows.some((r) => r.v > 0)) throw new Error('Path of Building booted but did not work out Arc: ' + JSON.stringify(check).slice(0, 400));
const version = readFileSync(src + 'manifest.xml', 'utf8').match(/Version number="([^"]+)"/)?.[1] ?? 'unknown';
let commit = ''; try { commit = execFileSync('git', ['-C', src, 'rev-parse', '--short', 'HEAD']).toString().trim(); } catch { /* not a checkout */ }
writeFileSync(OUT + 'pob.pack.gz', pack);
writeFileSync(OUT + 'version.json', JSON.stringify({ version, commit, files: files.length, bytes: at }) + '\n');
if (existsSync(src + 'LICENSE.md')) writeFileSync(OUT + 'LICENSE-PathOfBuilding.md', readFileSync(src + 'LICENSE.md'));
console.log(`Path of Building ${version} (${commit}): ${files.length} files, ${(at / 1e6).toFixed(1)} MB, packed to ${(pack.length / 1e6).toFixed(1)} MB`);
