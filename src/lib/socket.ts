// What a skill does with supports in its sockets: which supports fit, what their lines change, and the skill's numbers before and after.
import { amounts, labelOf, levelsOf, mend, nearest, type SkillPart } from './skillInfo.ts';
import { rankOf, type Gem } from './supports.ts';
import type { Card } from './card.ts';

/** Gem pictures are loaded from RePoE when the page is viewed. A gem's `i` is a path under this folder. */
export const GEM_ART = 'https://repoe-fork.github.io/poe2/Art/2DArt/';
export const gemArt = (g: Pick<Gem, 'i'>) => (g.i ? `${GEM_ART}${g.i.split('/').map(encodeURIComponent).join('/')}.webp` : undefined);
export const SOCKETS = 5;

/** The game writes these rules with the operator after its operands: ["Hit", "Spell", "AND"] is Hit and Spell. Anything left over counts as "or". */
export function matches(rule: string[] | undefined, types: Set<string>) {
  const stack: boolean[] = [];
  for (const t of rule ?? []) {
    if (t === 'AND' || t === 'OR') { const b = stack.pop() ?? false, a = stack.pop() ?? false; stack.push(t === 'AND' ? a && b : a || b); }
    else if (t === 'NOT') stack.push(!stack.pop());
    else stack.push(types.has(t));
  }
  return stack.some(Boolean);
}
/** Whether a support works with a skill that has these types. */
export const fits = (s: Gem, types: Iterable<string>) => { const have = new Set(types); return (!s.a?.length || matches(s.a, have)) && !matches(s.x, have); };
/** Why a support cannot go into a skill next to the ones already there, or '' when it can. A skill with several parts takes a support that fits any of them. */
export function refusal(s: Gem, parts: SkillPart[], others: Gem[]) {
  if (others.some((o) => o.n === s.n)) return 'Already in a socket';
  if (others.some((o) => rankOf(o.n).family === rankOf(s.n).family)) return `Another rank of ${rankOf(s.n).family} is in a socket`;
  const added = others.flatMap((o) => o.ad ?? []);
  return parts.some((p) => fits(s, [...p.types, ...added])) ? '' : 'Does not support this skill';
}

export const DMG = ['physical', 'fire', 'cold', 'lightning', 'chaos'] as const;
export type Dmg = (typeof DMG)[number];
const isDmg = (w: string): w is Dmg => (DMG as readonly string[]).includes(w);
type Stat = 'damage' | 'flat' | 'convert' | 'gain' | 'speed' | 'cost' | 'efficiency' | 'area' | 'duration' | 'cooldown' | 'critChance' | 'critBase' | 'critBonus' | 'critBonusBase' | 'noCrit' | 'projectiles' | 'chains' | 'level';
/** One thing a line changes. `needs` are skill types the skill must have, `types` the damage types it is limited to, and `when` a condition the player switches on. */
export interface Effect { stat: Stat; v: number; max?: number; kind: 'more' | 'inc' | 'add'; needs: string[]; types: Dmg[]; from?: Dmg; to?: Dmg; when?: string; line: string }

const NEED: Record<string, string> = { spell: 'Spell', spells: 'Spell', attack: 'Attack', attacks: 'Attack', projectile: 'Projectile', melee: 'Melee', area: 'Area', minion: 'Minion', trap: 'Trap', totem: 'SummonsTotem' };
const WEAPONS = 'Bow|Crossbow|Spear|Sword|Mace|Axe|Dagger|Flail|Claw|Quarterstaff|Quarterstave';
/** "Elemental Attack" limits a line to fire, cold and lightning damage from attacks. Null when a word is not understood. */
function qualify(words: string, asTypes = false): Pick<Effect, 'needs' | 'types'> | null {
  const needs: string[] = [], types: Dmg[] = [];
  for (const raw of words.split(/[\s,]+/).filter(Boolean)) {
    const w = raw.toLowerCase();
    if (['and', 'hit', 'global', 'skill'].includes(w)) continue;
    if (asTypes && isDmg(w)) needs.push(raw[0].toUpperCase() + w.slice(1));
    else if (w === 'elemental') types.push('fire', 'cold', 'lightning');
    else if (isDmg(w)) types.push(w);
    else if (NEED[w]) needs.push(NEED[w]);
    else if (asTypes && /^[A-Z]/.test(raw)) needs.push(raw);
    else return null;
  }
  return { needs, types };
}
/** What follows the part that was understood. Nothing is fine, a plain condition becomes a switch, and amounts that grow "per" something are not worked out. */
function tail(rest: string): { when?: string } | null {
  const t = rest.trim().replace(/^with Hits\b\s*/i, '').replace(/\.$/, '');
  if (!t) return {};
  return /^(against|while|if|when|to|after|on) /i.test(t) && !/\b(per|for each|each|every|up to|scaling|between)\b/i.test(t) ? { when: t } : null;
}
const signed = (n: string, word: string) => Number(n) * (/less|reduced/i.test(word) ? -1 : 1);
const kindOf = (word: string) => (/more|less/i.test(word) ? 'more' : 'inc') as Effect['kind'];
const CHANGE = '(\\d+(?:\\.\\d+)?)% (more|less|increased|reduced)';
const SCALED: [RegExp, Stat, string[]][] = [
  [new RegExp(`^${CHANGE} Skill Speed(.*)$`, 'i'), 'speed', []], [new RegExp(`^${CHANGE} Attack Speed(.*)$`, 'i'), 'speed', ['Attack']], [new RegExp(`^${CHANGE} Cast Speed(.*)$`, 'i'), 'speed', ['Spell']],
  [new RegExp(`^${CHANGE} Area of Effect(.*)$`, 'i'), 'area', []], [new RegExp(`^${CHANGE} Skill Effect Duration(.*)$`, 'i'), 'duration', []],
  [new RegExp(`^${CHANGE} (?:Critical Hit Chance|chance to Critically Hit)(?! (?:each|per|for each))(.*)$`, 'i'), 'critChance', []],
  [new RegExp(`^${CHANGE} Critical Damage Bonus(.*)$`, 'i'), 'critBonus', []], [new RegExp(`^${CHANGE} Critical Spell Damage Bonus(.*)$`, 'i'), 'critBonus', ['Spell']],
  [new RegExp(`^${CHANGE} Cooldown Recovery Rate(.*)$`, 'i'), 'cooldown', []], [new RegExp(`^${CHANGE} Cost(.*)$`, 'i'), 'cost', []], [new RegExp(`^${CHANGE} Mana Cost Efficiency(.*)$`, 'i'), 'efficiency', []],
];

/** Reads one line of a support, a skill or an item. Null when the line is not one this page works out. `worn` reads the wording used on gear and passives. */
export function readLine(line: string, worn = false): Effect | null {
  const make = (stat: Stat, v: number, kind: Effect['kind'], q: Pick<Effect, 'needs' | 'types'> | null, rest = '', more: Partial<Effect> = {}): Effect | null => {
    const t = tail(rest);
    return q && t && (!worn || !t.when) ? { stat, v, kind, needs: q.needs, types: q.types, ...t, ...more, line } : null;
  };
  const none = { needs: [], types: [] };
  let m = line.match(/^(?:Supported Skills )?Converts? (\d+)% of (\w+) Damage to (\w+) Damage$/i);
  if (m) return isDmg(m[2].toLowerCase()) && isDmg(m[3].toLowerCase()) ? make('convert', Number(m[1]), 'add', none, '', { from: m[2].toLowerCase() as Dmg, to: m[3].toLowerCase() as Dmg }) : null;
  m = line.match(/^\+(\d+) to Level of (?:Supported|all) (.*?)Skills?(?: Gems)?$/i);
  if (m) return make('level', Number(m[1]), 'add', qualify(m[2], true));
  m = line.match(/^(?:Supported Skills )?Gain (\d+)% of Damage as Extra (\w+) Damage(.*)$/i);
  if (m) return isDmg(m[2].toLowerCase()) ? make('gain', Number(m[1]), 'add', none, m[3], { to: m[2].toLowerCase() as Dmg }) : null;
  if (worn) {
    m = line.match(new RegExp(`^${CHANGE} (.*?)Damage(?: with (Hits|Attacks|Spells|(?:${WEAPONS})s?(?: Skills)?))?$`, 'i'));
    if (m) { const q = qualify(m[3]), w = m[4] ?? ''; return make('damage', signed(m[1], m[2]), kindOf(m[2]), q && { ...q, needs: [...q.needs, ...(/^Attacks$/i.test(w) ? ['Attack'] : /^Spells$/i.test(w) ? ['Spell'] : /^Hits$|^$/i.test(w) ? [] : ['Attack', `With ${w.replace(/s?( Skills)?$/i, '').replace(/stave$/, 'staff')}`])] }); }
    m = line.match(/^Adds (\d+) to (\d+) (\w+) Damage to Attacks$/i);
    if (m) return isDmg(m[3].toLowerCase()) ? make('flat', Number(m[1]), 'add', { needs: ['Attack'], types: [m[3].toLowerCase() as Dmg] }, '', { max: Number(m[2]) }) : null;
    m = line.match(/^\+(\d+(?:\.\d+)?)% to Critical (Hit Chance|Damage Bonus)$/i);
    if (m) return make(/chance/i.test(m[2]) ? 'critBase' : 'critBonusBase', Number(m[1]), 'add', none);
    m = line.match(new RegExp(`^${CHANGE} Critical (Hit Chance|Damage Bonus)(?: for (Spells|Attacks|Attack Damage))?$`, 'i'));
    if (m) return make(/chance/i.test(m[3]) ? 'critChance' : 'critBonus', signed(m[1], m[2]), kindOf(m[2]), { needs: m[4] ? [/spell/i.test(m[4]) ? 'Spell' : 'Attack'] : [], types: [] });
    for (const [re, stat, needs] of SCALED) { const s = line.match(re); if (s && !s[3]) return make(stat, signed(s[1], s[2]), kindOf(s[2]), { needs, types: [] }); }
    return null;
  }
  // "Supported Spells deal", "Projectiles from Supported Skills deal" and "Hits with Supported Skills deal" all name whose damage changes.
  m = line.match(/^Supported ((?:[A-Z][a-z]+ )*?)(Skills|Spells|Attacks) (.*)$/) ?? line.match(/^(Projectile)s from Supported (Skills) (.*)$/) ?? line.match(/^(?:Hits (?:from|with)|(Attack)s with) Supported (Skills) (.*)$/);
  if (!m) return null;
  const who = qualify(`${m[1] ?? ''} ${m[2] === 'Skills' ? '' : m[2]}`, true), rest = m[3];
  if (!who) return null;
  const withWho = (q: Pick<Effect, 'needs' | 'types'> | null) => q && { needs: [...who.needs, ...q.needs], types: q.types };
  if (/^cannot deal Critical Hits$/i.test(rest)) return make('noCrit', 1, 'add', who);
  let r = rest.match(new RegExp(`^deals? ${CHANGE} (.*?)Damage(.*)$`, 'i'));
  if (r) return make('damage', signed(r[1], r[2]), kindOf(r[2]), withWho(qualify(r[3])), r[4]);
  r = rest.match(/^(Consume .+?) to deal (\d+)% more Damage$/i);
  if (r) return make('damage', Number(r[2]), 'more', who, `when they ${r[1]}`);
  r = rest.match(/^fire (\d+) additional Projectiles?(.*)$/i);
  if (r) return make('projectiles', Number(r[1]), 'add', withWho({ needs: ['Projectile'], types: [] }), r[2]);
  r = rest.match(/^Chain \+?(\d+) (?:additional )?times?(.*)$/i);
  if (r) return make('chains', Number(r[1]), 'add', who, r[2]);
  r = rest.match(/^have (.*)$/i);
  if (r) for (const [re, stat, needs] of SCALED) { const s = r[1].match(re); if (s) return make(stat, signed(s[1], s[2]), kindOf(s[2]), withWho({ needs, types: [] }), s[3]); }
  return null;
}
/** A support's lines, split into what the numbers below use and what they leave out. */
export function effectsOf(lines: string[]) {
  const effects: Effect[] = [], unread: string[] = [];
  for (const l of mend(lines).filter(Boolean)) { const e = readLine(l); if (e) effects.push(e); else unread.push(l); }
  return { effects, unread };
}

export interface Weapon { cls: string; dmg: Partial<Record<Dmg, [number, number]>>; aps: number; crit: number; critBonus: number }
/** The weapon's numbers from its card. Undefined for anything that cannot attack, such as a wand. */
export function weaponOf(card: Card, lines: string[]): Weapon | undefined {
  const prop = (label: string) => card.props.find((p) => p.label === label)?.value, aps = Number(prop('Attacks per Second'));
  if (!aps) return undefined;
  const dmg: Weapon['dmg'] = {};
  for (const t of DMG) { const [a, b] = (prop(`${t[0].toUpperCase()}${t.slice(1)} Damage`) ?? '').split('-').map(Number); if (b) dmg[t] = [a, b]; }
  return { cls: card.cls, dmg, aps, crit: parseFloat(prop('Critical Hit Chance') ?? '0'), critBonus: lines.reduce((n, l) => n + Number(l.match(/^\+(\d+)% to Critical Damage Bonus$/i)?.[1] ?? 0), 0) };
}

export interface Bench { part: SkillPart; set: number; level: number; weapon?: Weapon; effects: Effect[]; /** Cost multipliers of the supports, in percent. */ costs?: number[]; /** Skill types the supports add. */ added?: string[] }
/** One number about the skill. `better` says which direction is an improvement, and rows with the same key are compared. */
export interface Row { key: string; label: string; v: number; text: string; better: 1 | -1 | 0; tint?: Dmg }
const show = (n: number) => (Math.abs(n) >= 100 ? Math.round(n).toLocaleString('en') : String(Math.round(n * 100) / 100));
const title = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The skill's numbers with these effects applied. Damage is one hit; skills that hit several times a use deal more. */
export function sheet(b: Bench): Row[] {
  const { part, weapon } = b, have = new Set([...part.types, ...(b.added ?? []), ...(weapon ? [`With ${weapon.cls.replace(/^(One|Two) Hand /, '')}`] : [])]);
  const live = b.effects.filter((e) => e.needs.every((n) => have.has(n)));
  const of = (stat: Stat, ok: (e: Effect) => boolean = () => true) => live.filter((e) => e.stat === stat && ok(e));
  const add = (stat: Stat) => of(stat).reduce((n, e) => n + e.v, 0);
  const scale = (stat: Stat, ok?: (e: Effect) => boolean) => { let inc = 0, more = 1; for (const e of of(stat, ok)) if (e.kind === 'inc') inc += e.v; else more *= 1 + e.v / 100; return Math.max(0, 1 + inc / 100) * Math.max(0, more); };
  const levels = levelsOf(part), level = nearest(levels, Math.min(levels[levels.length - 1], b.level + add('level'))), at = part.levels[level] ?? {}, set = part.sets[b.set];
  const lines = [...(set?.fixed ?? []), ...(at.sets?.[b.set] ?? [])], rows: Row[] = [];
  const row = (key: string, label: string, v: number, text: string, better: Row['better'], tint?: Dmg) => rows.push({ key, label, v, text, better, ...(tint && { tint }) });
  if (level !== b.level) row('level', 'Gem level', level, String(level), 1);

  // Damage of one hit: the gem's own numbers for spells, a share of the weapon for attacks.
  let hit: Partial<Record<Dmg, [number, number]>> = {};
  for (const l of lines) { const m = l.match(/^Deals ([\d,]+) to ([\d,]+) (\w+) Damage$/i), t = m?.[3].toLowerCase() ?? ''; if (m && isDmg(t)) hit[t] = [Number(m[1].replaceAll(',', '')), Number(m[2].replaceAll(',', ''))]; }
  const share = at.dm?.[b.set] ?? 0, attack = have.has('Attack') && share > 0 && !Object.keys(hit).length, relative = attack && !weapon;
  if (attack) for (const t of DMG) {
    const own = weapon ? weapon.dmg[t] : t === 'physical' ? [100, 100] : undefined, flat = of('flat', (e) => e.types[0] === t).reduce((n, e) => [n[0] + e.v, n[1] + (e.max ?? e.v)], [0, 0]);
    if (own || flat[1]) hit[t] = [((own?.[0] ?? 0) + flat[0]) * share / 100, ((own?.[1] ?? 0) + flat[1]) * share / 100];
  }
  const some = Object.keys(hit).length > 0;
  if (some) {
    const from = { ...hit }, moved = { ...hit }, put = (t: Dmg, a: number, c: number) => { moved[t] = [(moved[t]?.[0] ?? 0) + a, (moved[t]?.[1] ?? 0) + c]; };
    // Conversion comes first and only moves what the skill started with. Damage is then raised only by what names its new type.
    for (const t of DMG) {
      const out = [...of('convert', (e) => e.from === t), ...lines.flatMap((l) => { const e = readLine(l); return e?.stat === 'convert' && e.from === t ? [e] : []; })], total = out.reduce((n, e) => n + e.v, 0);
      if (!from[t] || !total) continue;
      for (const e of out) { const f = e.v / Math.max(100, total); put(e.to!, from[t]![0] * f, from[t]![1] * f); put(t, -from[t]![0] * f, -from[t]![1] * f); }
    }
    const sum = DMG.reduce((n, t) => [n[0] + (moved[t]?.[0] ?? 0), n[1] + (moved[t]?.[1] ?? 0)], [0, 0]), gained = { ...moved };
    for (const e of of('gain')) gained[e.to!] = [(gained[e.to!]?.[0] ?? 0) + sum[0] * e.v / 100, (gained[e.to!]?.[1] ?? 0) + sum[1] * e.v / 100];
    hit = {};
    for (const t of DMG) { const g = gained[t], k = scale('damage', (e) => !e.types.length || e.types.includes(t)); if (g && g[1] > 0.005) hit[t] = [g[0] * k, g[1] * k]; }
  }
  const kinds = DMG.filter((t) => hit[t]), min = kinds.reduce((n, t) => n + hit[t]![0], 0), max = kinds.reduce((n, t) => n + hit[t]![1], 0), mean = (min + max) / 2;
  const whole = (n: number, by: number) => (by >= 10 ? Math.round(n).toLocaleString('en') : show(n));
  const range = (a: number, c: number) => (relative ? `${show((a + c) / 2)}% of weapon damage` : `${whole(a, c)} to ${whole(c, c)}`);
  if (some && !relative) for (const t of kinds) row(`hit-${t}`, `${title(t)} damage per hit`, (hit[t]![0] + hit[t]![1]) / 2, range(...hit[t]!), 1, t);
  if (some && (relative || kinds.length !== 1)) row('hit', relative ? 'Damage per hit' : 'Total damage per hit', mean, range(min, max), 1);

  let average = mean;
  const critFrom = attack ? weapon?.crit : set?.crit;
  if (some && critFrom) {
    const chance = of('noCrit').length ? 0 : Math.min(100, (critFrom + add('critBase')) * scale('critChance')), bonus = (100 + add('critBonusBase') + (attack ? weapon?.critBonus ?? 0 : 0)) * scale('critBonus');
    row('crit', 'Critical hit chance', chance, `${show(chance)}%`, 1);
    if (chance) row('bonus', 'Critical damage bonus', bonus, `+${show(bonus)}%`, 1);
    average = mean * (1 + chance / 100 * bonus / 100);
    row('average', 'Average hit, with critical hits', average, relative ? `${show(average)}% of weapon damage` : show(average), 1);
  }
  // How long one use takes. Attacks take their time from the weapon.
  const speed = scale('speed'), spd = (at.spd ?? part.spd ?? 100) / 100, cd = at.cd ?? part.cd;
  const time = have.has('Attack') ? (weapon && speed && spd ? 1 / (weapon.aps * spd * speed) : 0) : part.cast && speed ? part.cast / speed : 0;
  if (have.has('Attack') && !weapon) row('speed', 'Attack speed', spd * speed * 100, `${show(spd * speed * 100)}% of weapon speed`, 1);
  if (time) {
    row('time', have.has('Attack') ? 'Attack time' : 'Cast time', time, `${show(time)} ${show(time) === '1' ? 'second' : 'seconds'}`, -1);
    if (!cd) row('rate', have.has('Attack') ? 'Attacks per second' : 'Casts per second', 1 / time, show(1 / time), 1);
    if (some && !cd && !relative) row('dps', 'Damage per second', average / time, show(average / time), 1);
  }
  const mult = (b.costs ?? []).reduce((n, c) => n * c / 100, 1), price = mult * scale('cost') / Math.max(0.01, 1 + add('efficiency') / 100);
  const paid = Object.fromEntries(Object.entries(at.cost ?? part.cost ?? {}).map(([k, v]) => [k, Math.round(v * price)])), held = Object.fromEntries(Object.entries(at.res ?? part.res ?? {}).map(([k, v]) => [k, Math.round(v * mult)]));
  const total = (o: Record<string, number>) => Object.values(o).reduce((n, v) => n + v, 0);
  if (amounts(paid)) row('cost', 'Cost', total(paid), amounts(paid), -1);
  if (amounts(paid) && time && !cd && !Object.keys(paid).some((k) => /PerMinute$/.test(k))) row('upkeep', 'Cost per second', total(paid) / time, show(total(paid) / time), -1);
  if (amounts(held)) row('held', 'Reserves', total(held), amounts(held), -1);

  const first = (re: RegExp) => { for (const l of lines) { const m = l.match(re); if (m) return Number(m[1]); } return undefined; };
  const fired = first(/^Fires (\d+) Projectiles?$/i) ?? (have.has('Projectile') ? 1 : 0), more = have.has('ProjectilesNumberModifiersNotApplied') ? 0 : add('projectiles');
  if (fired && (fired > 1 || more)) row('projectiles', 'Projectiles', fired + more, show(fired + more), 1);
  const chains = first(/^Chains (\d+) times?$/i) ?? 0;
  if (chains + add('chains')) row('chains', 'Chains', chains + add('chains'), `${show(chains + add('chains'))} ${chains + add('chains') === 1 ? 'time' : 'times'}`, 1);
  if (have.has('Area') || of('area').length) row('area', 'Area of effect', scale('area') * 100, `${show(scale('area') * 100)}%`, 1);
  for (const l of lines) { const m = l.match(/^(.*\bduration) is ([\d.]+) seconds?$/i); if (m && !rows.some((r) => r.key === `for-${m[1]}`)) { const v = Number(m[2]) * scale('duration'); row(`for-${m[1]}`, title(m[1]), v, `${show(v)} ${show(v) === '1' ? 'second' : 'seconds'}`, 1); } }
  if (cd) { const v = cd / Math.max(0.01, scale('cooldown')); row('cooldown', 'Cooldown', v, `${show(v)} ${show(v) === '1' ? 'second' : 'seconds'}`, -1); }
  return rows;
}

/** Sets of numbers worth choosing between: those with damage of their own first, and the first set otherwise. */
export function choices(parts: SkillPart[]) {
  const all = parts.flatMap((part, p) => part.sets.map((s, set) => {
    const top = levelsOf(part).pop() ?? 1, deals = [...s.fixed, ...(part.levels[top]?.sets?.[set] ?? [])].some((l) => /^Deals [\d,]+ to [\d,]+ \w+ Damage$/i.test(l)) || !!part.levels[top]?.dm?.[set];
    return { p, set, deals, label: [parts.length > 1 || !labelOf(s.label) ? part.n : '', labelOf(s.label)].filter(Boolean).join(': ') };
  }));
  return all.some((c) => c.deals) ? all.filter((c) => c.deals) : all.slice(0, 1);
}
/** How far a number moved, as "+30%". Empty when it did not, or when there was nothing to compare with. */
export function change(before: Row | undefined, after: Row) {
  if (!before || Math.abs(after.v - before.v) < 1e-9) return { text: '', good: 0 };
  const good = Math.sign(after.v - before.v) * after.better;
  if (!before.v) return { text: 'new', good };
  const pct = (after.v / before.v - 1) * 100;
  const size = Math.abs(pct);
  return { text: `${pct > 0 ? '+' : '−'}${size >= 10 ? Math.round(size) : Math.round(size * 10) / 10}%`, good };
}
