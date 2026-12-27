// Writes public/data/calc/*.json and scripts/port/functions.txt from Path of Building's data files (src/Data), for src/lib/calc/data.ts to load.
// Run with a checkout of PathOfBuilding-PoE2:  POB_SRC=/path/to/PathOfBuilding-PoE2 node scripts/port/data.mjs
//
// How Lua tables come out:
//   lists           arrays, counted from 0
//   maps            objects with the same keys. Tables Lua looks up by level or id (KEYED below, and sets such as skillTypes) keep their numbers.
//   both at once    { "$list": [...], ...named fields }, which data.ts turns into an array that carries the named fields
//   modifiers       { "$mod": name, type, value, flags, keywordFlags, tags }: flags are decimal strings that become BigInt; flags of 0 and
//                   empty tags are left out
//   functions       { "$fn": "<entry id>/<path inside the entry>" }, listed in functions.txt with their Lua source
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { openPob } from './luaData.mjs';

const src = process.env.POB_SRC;
if (!src) throw new Error('Set POB_SRC to a checkout of PathOfBuilding-PoE2.');
const { lua, read, commit } = await openPob(src);
const out = new URL('../../public/data/calc/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const file of readdirSync(out)) if (file.endsWith('.json')) rmSync(new URL(file, out));

const source = read('Modules/Data.lua');
const listIn = (name) => [...source.slice(source.indexOf(`local ${name} = {`)).split('}')[0].matchAll(/"(\w+)"/g)].map((m) => m[1]);
const itemTypes = listIn('itemTypes'), skillFiles = listIn('skillTypes');

// Every table in Data/Misc.lua that starts with a number is looked up by level, monster level or id.
const KEYED = ['levels', 'totemLifeMult', 'hollowPalmAddedPhys', 'goldRespecPrices', 'minionLevelTable', ...[...read('Data/Misc.lua').matchAll(/^data\.((?:monster|mapLevel)\w*(?:Table|Mult))\b/gm)].map((m) => m[1]).filter((n) => n !== 'monsterVarietyLifeMult')];
const functions = [];
const sizes = [];
async function emit(file, build, { skip = [], field } = {}) {
  const set = (names) => `{ ${names.map((n) => `[${JSON.stringify(n)}] = true`).join(', ')} }`;
  await lua.doString(`local value = (function() ${build} end)()
    jsonText, jsonFunctions = toJson(value, { keyed = ${set(KEYED)}, skip = ${set(skip)}${field ? `, field = "${field}"` : ''} })`);
  const text = JSON.stringify(JSON.parse(lua.global.get('jsonText')));
  functions.push(...lua.global.get('jsonFunctions').split('\n').filter(Boolean));
  writeFileSync(new URL(`${file}.json`, out), text);
  sizes.push([`${file}.json`, Buffer.byteLength(text)]);
}
const table = (name) => `return LoadModule("Data/${name}")`;
const tables = (names) => `return { ${Object.entries(names).map(([key, file]) => `[${JSON.stringify(key)}] = LoadModule("Data/${file}")`).join(', ')} }`;
// Only the trade site search reads these.
const TRADE = ['tradeHashes'];

await emit('misc', table('Misc'));
for (const type of skillFiles) await emit(`skills-${type}`, `local skills = { } LoadModule("Data/Skills/${type}")(skills, makeSkillMod, makeFlagMod, makeSkillDataMod) return skills`, { skip: ['icon', 'description', 'statDescriptionScope'] });
await emit('skillStatMap', 'return LoadModule("Data/SkillStatMap")(makeSkillMod, makeFlagMod, makeSkillDataMod)', { field: 'statMap' });
await emit('gems', table('Gems'));
await emit('minions', 'return LoadModule("Data/Minions")(makeSkillMod, makeFlagMod)');
await emit('spectres', 'return LoadModule("Data/Spectres")(makeSkillMod, makeFlagMod)');
await emit('itemBases', `local itemBases = { } for _, type in ipairs({ ${itemTypes.map((t) => `"${t}"`).join(', ')} }) do LoadModule("Data/Bases/" .. type)(itemBases) end return itemBases`);
await emit('itemMods-Item', table('ModItem'), { skip: TRADE });
await emit('itemMods-Exclusive', table('ModItemExclusive'), { skip: TRADE });
await emit('itemMods', tables({ Flask: 'ModFlask', Charm: 'ModCharm', "Prospero's Coin": 'ModAssassinCoin', IncursionLimb: 'ModIncursionLimb', Jewel: 'ModJewel', Corruption: 'ModCorrupted', Runes: 'ModRunes', Desecrated: 'ModVeiled', Bloodmarked: 'ModBloodmarked' }), { skip: TRADE });
await emit('modScalability', table('ModScalability'));
await emit('tables', tables({ statLookups: 'StatLookups', charmEmpowerments: 'CharmEmpowerments', essences: 'Essence', affinities: 'Affinities', emotions: 'LiquidEmotions', costs: 'Costs', buildFileInventorySlotMap: 'InventorySlots', bosses: 'Bosses', bossSkillData: 'BossSkills', characterMeleeSkills: 'CharacterMeleeSkills', characterSkillDisplayMods: 'CharacterSkillDisplayMods', runeforgingCrafts: 'VerisiumCrafts', renamedBases: 'RenamedBases_1_0', rares: 'Rares' }));

// Some uniques are put together by code (Data/Uniques/Special/Generated.lua) from finished data, so the real Data.lua is run for them.
await lua.doString('runFile("Modules/Data.lua")');
await emit('uniques', 'return data.uniques');

if (sizes.length < 20) throw new Error('Path of Building changed shape: too few files came out.');
writeFileSync(new URL('./functions.txt', import.meta.url), `# Functions inside Path of Building's data at ${commit}: key in src/lib/calc/skillFuncs.ts, then Lua source file and lines (under src/).\n${functions.join('\n')}\n`);
for (const [file, size] of sizes) console.log(`${file}\t${(size / 1024).toFixed(0)} KB`);
console.log(`total\t${(sizes.reduce((n, [, s]) => n + s, 0) / 1048576).toFixed(1)} MB, ${functions.length} functions`);
lua.global.close();
