import test from 'node:test';
import assert from 'node:assert/strict';
import { KeywordFlag, ModFlag } from '../src/lib/calc/flags.ts';
import { SkillType } from '../src/lib/calc/generated.ts';
import { ModList, createMod } from '../src/lib/calc/modStore.ts';
import { combineToUpper, explodeFunc, extraSupport, firstToUpper, formList, getConditionVar, getSimpleConv, luaPatternLength, modFlagList, modNameList, modTagList, parseLeechRateMod, preFlagList, tonumber, triggeredSkillVariant } from '../src/lib/calc/modParser/lists.ts';

// Entries in ModParser.lua at cce19dded62c, counted with grep -cE '^\s*\["' over each table's lines. Lua writes no key twice.
const lists: [string, [string, any][], number, 'pattern' | 'plain'][] = [
  ['formList', formList, 96, 'pattern'], // 98-195
  ['modNameList', modNameList, 792, 'plain'], // 198-1018
  ['modFlagList', modFlagList, 213, 'plain'], // 1021-1239
  ['preFlagList', preFlagList, 219, 'pattern'], // 1242-1488
  ['modTagList', modTagList, 725, 'pattern'], // 1491-2244
];
const at = (list: [string, any][], key: string) => { const e = list.find(([k]) => k === key); assert.ok(e, `no entry ${key}`); return e[1]; };
/** The entry a line meets, called the way parseMod calls it. */
function read(list: [string, any][], key: string, line: string) {
  const caps = line.match(new RegExp(key))?.slice(1);
  assert.ok(caps, `${key} does not match ${line}`);
  const value = at(list, key);
  if (typeof value !== 'function') return value;
  return list === preFlagList ? value(...caps) : value(/\d+/.test(caps[0]) ? tonumber(caps[0]) : caps[0], ...caps);
}

for (const [name, list, count, kind] of lists) test(`${name} holds every Lua entry once`, () => {
  assert.equal(list.length, count);
  assert.equal(new Set(list.map(([k]) => k)).size, count);
  for (const [k, v] of list) {
    if (kind === 'pattern') assert.doesNotThrow(() => new RegExp(k), k);
    assert.ok(v !== undefined && v !== null, k);
    // parseMod reads the first capture before it calls a tag function
    if (list === modTagList && typeof v === 'function') assert.ok(new RegExp(`${k}|`).exec('')!.length > 1, k);
  }
});

test('modifier forms', () => {
  assert.equal(read(formList, '^(\\d+)% increased', '12% increased'), 'INC');
  assert.deepEqual('regenerate 1.5% of life per second'.match(new RegExp('^regenerate ([\\d\\.]+)% of (.*?) per second'))?.slice(1), ['1.5', 'life']);
  assert.equal(at(formList, '^regenerate ([\\d\\.]+)% of (.*?) per second'), 'REGENPERCENT');
  assert.deepEqual('adds 3-7 fire damage'.match(new RegExp('adds (\\d+)-(\\d+) ([a-zA-Z]+) damage'))?.slice(1), ['3', '7', 'fire']);
});

test('names and flags', () => {
  assert.equal(at(modNameList, 'maximum life'), 'Life');
  assert.deepEqual(at(modNameList, 'strength and dexterity'), ['Str', 'Dex', 'StrDex']);
  const cost = at(modNameList, 'mana cost of attacks');
  assert.deepEqual([...cost], ['ManaCost']);
  assert.deepEqual(cost.tag, { type: 'SkillType', skillType: SkillType.Attack });
  assert.equal(at(modNameList, 'projectile attack damage').flags, ModFlag.Projectile | ModFlag.Attack);
  assert.deepEqual(at(modFlagList, 'with axes or swords'), { flags: ModFlag.Hit, tag: { type: 'ModFlagOr', modFlags: ModFlag.Axe | ModFlag.Sword } });
  assert.deepEqual(at(modFlagList, 'for poison'), { keywordFlags: KeywordFlag.Poison | KeywordFlag.MatchAll });
});

test('starts of lines and tags', () => {
  assert.deepEqual(read(preFlagList, '^enemies you ([a-zA-Z]+) have ', 'enemies you curse have '), { tag: { type: 'Condition', var: 'Cursed' }, applyToEnemy: true });
  assert.deepEqual(read(preFlagList, '^every (\\d+) rage also grants ', 'every 5 rage also grants '), { tag: { type: 'Multiplier', var: 'RageEffect', div: 5 } });
  assert.deepEqual(read(modTagList, 'per (\\d+) dexterity, up to a maximum of (\\d+)%', 'per 10 dexterity, up to a maximum of 40%'), { tag: { type: 'PerStat', stat: 'Dex', div: 10, limit: 40, limitTotal: true } });
  assert.deepEqual(read(modTagList, 'per (\\d+)% ([a-zA-Z]+) resistance', 'per 2% fire resistance'), { tag: { type: 'PerStat', stat: 'FireResist', div: 2 } });
  assert.deepEqual(read(modTagList, 'if you have a ([a-zA-Z]+) ([a-zA-Z]+) in ([a-zA-Z]+) slot', 'if you have a rare ring in left slot'), { tag: { type: 'Condition', var: 'RareItemInRing 1' } });
  assert.deepEqual(read(modTagList, 'if both equipped ([a-zA-Z\\s]+) have a?n? ?([a-zA-Z\\s]+) modifiers?', 'if both equipped rings have an evasion modifier').tag.itemSlot, 'ring');
});

test('helpers', () => {
  assert.equal(firstToUpper('cold damage'), 'Cold damage');
  assert.equal(combineToUpper('energy shield'), 'EnergyShield');
  assert.equal(getConditionVar('blinded'), 'Blinded');
  assert.equal(tonumber('x'), undefined);
  assert.equal(tonumber(''), undefined);
  assert.equal(luaPatternLength('^([\\+\\-][\\d\\.]+)%? to'), '^([%+%-][%d%.]+)%%? to'.length);
  assert.equal(luaPatternLength('^lose ([\\d\\.]+)% (.*?) per second'), '^lose ([%d%.]+)%% (.-) per second'.length);
  assert.equal(luaPatternLength('(\\d+)-(\\d+) added ([a-zA-Z]+) damage'), '(%d+)%-(%d+) added (%a+) damage'.length);
  assert.deepEqual(explodeFunc(20, 'tenth', 'fire')?.map((m) => [m.name, m.value]), [['ExplodeMod', { type: 'Fire', value: 20, amount: 10, keyOfScaledMod: 'value' }], ['CanExplode', true]]);
  assert.equal(explodeFunc(20, 'half', 'fire'), undefined);
  assert.deepEqual(parseLeechRateMod('energy shield', '15', 'INC', true)?.map((m) => [m.name, m.type, m.value]), [['EnergyShieldLeechRate', 'INC', -15]]);
  assert.equal(parseLeechRateMod('rage', '15', 'INC'), undefined);
  assert.equal(extraSupport('no such support'), undefined);
  assert.deepEqual(triggeredSkillVariant('no such skill'), [undefined, 'no such skill']);
});

test('a radius jewel moves one stat to another', () => {
  const out = new ModList();
  getSimpleConv(['Life'], 'Mana', 'INC', true, 0.5)({ modList: [createMod('Life', 'INC', 5, 'Tree')] }, out);
  assert.deepEqual([out.Sum('INC', undefined, 'Life'), out.Sum('INC', undefined, 'Mana')], [-5, 2]);
});
