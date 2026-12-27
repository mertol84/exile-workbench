// Writes src/lib/calc/generated.ts from Path of Building's own source, so skill types and rounding rules are never typed by hand.
// Run with a checkout of PathOfBuilding-PoE2:  POB_SRC=/path/to/PathOfBuilding-PoE2 node scripts/port/enums.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const src = process.env.POB_SRC;
if (!src) throw new Error('Set POB_SRC to a checkout of PathOfBuilding-PoE2.');
const read = (path) => { try { return readFileSync(`${src}/${path}`, 'utf8'); } catch { return execFileSync('git', ['-C', src, 'show', `HEAD:${path}`], { encoding: 'utf8', maxBuffer: 1 << 28 }); } };
const commit = execFileSync('git', ['-C', src, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

const global = read('src/Data/Global.lua'), types = global.slice(global.indexOf('SkillType = {'));
const skillTypes = [...types.slice(0, types.indexOf('\n}')).matchAll(/^\s*(\w+) = (\d+),/gm)].map(([, name, n]) => `  ${name}: ${n},`);
const data = read('src/Modules/Data.lua'), block = data.slice(data.indexOf('data.highPrecisionMods = {'));
const precise = [...block.slice(0, block.indexOf('\n}')).matchAll(/\["(\w+)"\] = \{\s*((?:\["\w+"\] = \d+,?\s*)+)\}/g)]
  .map(([, name, kinds]) => `  ${name}: { ${[...kinds.matchAll(/\["(\w+)"\] = (\d+)/g)].map(([, k, n]) => `${k}: ${n}`).join(', ')} },`);
if (skillTypes.length < 200 || precise.length < 20) throw new Error('Path of Building changed shape: the lists came out too short.');

writeFileSync(new URL('../../src/lib/calc/generated.ts', import.meta.url), `// Written by scripts/port/enums.mjs from Path of Building for PoE2 at ${commit}. Do not edit by hand.
/** Data/Global.lua: what a skill is, by the number the skill data uses. */
export const SkillType = {
${skillTypes.join('\n')}
} as const;
/** Modules/Data.lua: modifiers that keep decimal places when scaled, by modifier type. */
export const highPrecisionMods: Record<string, Record<string, number>> = {
${precise.join('\n')}
};
export const defaultHighPrecision = 1;
`);
console.log(`${skillTypes.length} skill types, ${precise.length} high precision modifiers`);
