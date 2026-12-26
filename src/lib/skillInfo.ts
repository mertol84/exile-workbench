export interface SkillRef { n: string; f: string; t: 'active' | 'spirit'; tags: string[]; w: number[] }
type Amounts = Record<string, number>;
export interface SkillLevel { cost?: Amounts; res?: Amounts; cd?: number; spd?: number; sets?: string[][]; /** Share of weapon damage an attack deals, in percent, one per set. */ dm?: number[] }
export interface SkillSet { label: string; crit?: number; fixed: string[]; quality: string[] }
export interface SkillPart extends Omit<SkillLevel, 'sets'> { n: string; text?: string; types: string[]; cast?: number; sets: SkillSet[]; levels: Record<string, SkillLevel> }
export interface SkillFile { n: string; t: string; parts: SkillPart[] }

const JOINS = new Set('with of the a an to and or per for by on your when while if than their also each'.split(' '));
/** The game data breaks long lines where the game wraps them. A piece that starts in lower case, or follows a line ending on a joining word, belongs to the line before. */
export function mend(lines: string[]) {
  const out: string[] = [];
  for (const raw of lines) {
    const l = raw.trim(), last = out[out.length - 1], word = last?.split(' ').pop()!.toLowerCase();
    if (last !== undefined && (/^[a-z]/.test(l) || JOINS.has(word))) out[out.length - 1] = `${last} ${l}`; else out.push(l);
  }
  return out;
}
/** A skill file with every broken line put back together. */
export const tidy = (f: SkillFile): SkillFile => ({ ...f, parts: f.parts.map((p) => ({ ...p, sets: p.sets.map((s) => ({ ...s, fixed: mend(s.fixed), quality: mend(s.quality) })),
  levels: Object.fromEntries(Object.entries(p.levels).map(([lv, l]) => [lv, { ...l, ...(l.sets && { sets: l.sets.map(mend) }) }])) })) });

/** Skills in the order they are listed. Two versions of one name are told apart, and unfinished ones are left out. */
export function listSkills(all: SkillRef[]) {
  const seen = new Set<string>();
  return all.filter((s) => s.n !== 'Coming Soon').map((s) => { const again = seen.has(s.n); seen.add(s.n); return { ...s, n: partName(s.n), again }; });
}
export const levelsOf = (p: SkillPart) => Object.keys(p.levels).map(Number).sort((a, b) => a - b);
/** The level closest to the one asked for, because a few skills only have some levels. */
export const nearest = (levels: number[], want: number) => levels.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), levels[0]);

const round = (n: number) => String(Math.round(n * 100) / 100);
const seconds = (n: number) => `${round(n)} ${n === 1 ? 'second' : 'seconds'}`;
const UNIT: Record<string, string> = { ES: 'Energy Shield', spirit: 'Spirit', ManaPerMinute: 'Mana', WardPerMinute: 'Runic Ward', Ward: 'Runic Ward' };
/** "10 Mana", or "3 Mana per second" for skills that cost over time. */
export const amounts = (a?: Amounts) => Object.entries(a ?? {}).filter(([, v]) => v).map(([k, v]) => (/PerMinute$/.test(k) ? `${round(v / 60)} ${UNIT[k] ?? k} per second` : `${round(v)} ${UNIT[k] ?? k}`)).join(', ');
/** What a part costs and how fast it is at one level. A level's own number goes before the one for the whole skill. */
export function facts(p: SkillPart, level: number): [string, string][] {
  const l = p.levels[level] ?? {}, cost = amounts(l.cost ?? p.cost), held = amounts(l.res ?? p.res), cd = l.cd ?? p.cd, spd = l.spd ?? p.spd, attack = p.types.includes('Attack');
  // Attacks take as long as the weapon makes them, so their cast time in the data says nothing.
  return ([['Cost', cost], ['Reserves', held], ['Cast time', !attack && p.cast ? seconds(p.cast) : ''], ['Attack speed', spd !== undefined ? `${round(spd)}% of base` : attack ? 'From your weapon' : ''],
    ['Cooldown', cd ? seconds(cd) : '']] as [string, string][]).filter(([, v]) => v);
}

/** "SecondaryExplosion" reads as "Secondary explosion". Labels that only name the game's own bookkeeping are dropped. */
export function labelOf(label: string) {
  const words = label.replace(/^AoE$/, 'Area').replace(/(Hide|No)Description|Stat ?Suppress|SpecialBehaviourDisplay|^MinionInfo$|^Base$/g, '').replace(/([a-z])([A-Z\d])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').trim();
  return words && words[0].toUpperCase() + words.slice(1).replace(/\b[A-Z](?=[a-z])/g, (c) => c.toLowerCase());
}
/** "Command: {0}" has a gap for a name the data does not have. */
export const partName = (n: string) => n.replace(/:?\s*\{\d+\}\s*$/, '').trim();

export interface Column { set: number; head: string; cells: Map<number, string> }
const NUM = /\d+(?:,\d{3})*(?:\.\d+)?/g;
/** The lines of a part that change between levels, one column per line, with only their numbers in the cells. */
export function changing(p: SkillPart): Column[] {
  const levels = levelsOf(p);
  const columns = p.sets.flatMap((_, set) => {
    const found = new Map<string, Column>();
    for (const lv of levels) {
      const times = new Map<string, number>();
      for (const line of p.levels[lv].sets?.[set] ?? []) {
        // "1 Projectile" and "2 Projectiles" are the same line.
        const head = line.replace(NUM, 'X'), kind = head.toLowerCase().replace(/s\b/g, ''), n = times.get(kind) ?? 0, key = `${kind}|${n}`;
        times.set(kind, n + 1);
        const col = found.get(key) ?? { set, head, cells: new Map() };
        col.head = head; // the highest level has the plural
        col.cells.set(lv, (line.match(NUM) ?? ['Yes']).join(/X% to X%|X to X/.test(head) ? ' to ' : ', ')); found.set(key, col);
      }
    }
    return [...found.values()];
  }).filter((c) => new Set(levels.map((lv) => c.cells.get(lv))).size > 1);
  // Parts such as a projectile and its explosion often share a line, which needs one column only.
  return columns.filter((c, i) => !columns.slice(0, i).some((d) => d.head === c.head && levels.every((lv) => d.cells.get(lv) === c.cells.get(lv))));
}
/** Cost, reservation, cooldown and speed, for those that change between levels. */
export function changingFacts(p: SkillPart): { head: string; cells: Map<number, string> }[] {
  const levels = levelsOf(p), all = new Map(levels.map((lv) => [lv, new Map(facts(p, lv))]));
  return ['Cost', 'Reserves', 'Attack speed', 'Cooldown'].map((head) => ({ head, cells: new Map(levels.flatMap((lv) => { const v = all.get(lv)!.get(head); return v ? [[lv, v] as const] : []; })) }))
    .filter((c) => new Set(levels.map((lv) => c.cells.get(lv))).size > 1);
}
/** Quality lines whose number comes straight from the game data but looks wrong there, with what to tell the player. */
const DOUBTED: [RegExp, string][] = [[/^Gains 0\.05 Energy when you Block$/, 'This is the number in the game data. It looks too small next to the 25 Energy a block gives, so check the gem in game.']];
export const qualityNote = (line: string) => DOUBTED.find(([test]) => test.test(line))?.[1];
