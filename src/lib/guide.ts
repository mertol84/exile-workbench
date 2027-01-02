// A build guide: who wrote it, the build at each stage of the game, and the written sections.
// Guides arrive from links and files written by strangers, so everything read here is checked and cut to size.
import { GUIDE_PICTURES } from '../data/guidePictures.ts';
import { resistsOf } from './item.ts';
import type { Gear } from './pob.ts';
import { nested } from './share.ts';

/** in: the gem this skill is socketed in, such as Cast on Critical. */
export interface Skill { n: string; s: string[]; in?: string }
/**
 * The build at one point in the game. `b` is the passives, written the way the planner's links write them.
 * `second` and `third` are the passives of those weapon sets, which the character has only while that set is in hand.
 * Those of the first set are part of `b`, and `first` names them.
 */
export interface Stage { name: string; level: number; b: string; skills: Skill[]; gear: Gear[]; jewels: Gear[]; notes: string; first?: number[]; second?: number[]; third?: number[] }
/** picture: the name of one of the site's own pictures, shown above the text. */
export interface Section { title: string; body: string; picture?: string }
export const RATINGS = [['clear', 'Clearing maps'], ['boss', 'Bosses'], ['tough', 'Staying alive'], ['ease', 'Ease of play']] as const;
export type Rating = (typeof RATINGS)[number][0];
export interface Guide {
  title: string; author: string; /** The author's channel or profile. */ link: string; video: string; patch: string; summary: string; budget: string;
  tags: string[]; ratings: Partial<Record<Rating, number>>; pros: string[]; cons: string[]; stages: Stage[]; sections: Section[];
}
export const TAGS = ['League starter', 'Beginner friendly', 'Budget', 'Endgame', 'Bossing', 'Mapping', 'Hardcore', 'Solo self-found'];
export const SECTION_IDEAS = ['How it plays', 'Levelling', 'Gear priorities', 'Skill rotation', 'Defences', 'Bossing', 'Mapping', 'Common mistakes', 'Questions and answers'];
export const STAGE_IDEAS = ['Campaign', 'Early maps', 'Endgame'];
export const MAX = { title: 90, author: 40, link: 300, patch: 20, summary: 600, budget: 80, tags: 6, tag: 24, points: 8, point: 160, stages: 8, stage: 40, notes: 3000, skills: 12, supports: 5, name: 80, items: 24, lines: 24, line: 300, /** Passives of one weapon set. */ set: 60, sections: 30, heading: 60, body: 8000 };

export const emptyGuide = (patch = ''): Guide => ({ title: '', author: '', link: '', video: '', patch, summary: '', budget: '', tags: [], ratings: {}, pros: [], cons: [], stages: [], sections: [] });

/** A web address that is safe to put in a link, or nothing. */
export function safeLink(link: unknown): string {
  if (typeof link !== 'string' || !link.trim()) return '';
  try { const u = new URL(link.trim()); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href.slice(0, MAX.link) : ''; } catch { return ''; }
}
/** The id of a YouTube video, from any of the addresses YouTube hands out. */
export function videoId(link: string): string | null {
  try {
    const u = new URL(link), host = u.hostname.replace(/^(www|m|music)\./, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' || host === 'youtube-nocookie.com'
      ? (u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]) : null;
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch { return null; }
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const whole = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined);
const list = <T>(v: unknown, max: number, each: (x: unknown) => T | null) => (Array.isArray(v) ? v : []).map(each).filter((x): x is T => x !== null && x !== '').slice(0, max);
const words = (v: unknown, max: number, each: number) => list(v, max, (x) => text(x, each).trim() || null);
const KINDS = ['', 'implicit', 'rune'] as const;

function cleanGear(raw: any): Gear | null {
  if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string') return null;
  const lines = list(raw.lines, MAX.lines, (l) => (typeof l === 'string' ? l.slice(0, MAX.line) : null)), rarity = text(raw.rarity, 12);
  const runes = words(raw.runes, 6, MAX.name), st = raw.stated && typeof raw.stated === 'object' ? raw.stated : {};
  const stated = { ar: whole(st.ar, 0, 1e6), ev: whole(st.ev, 0, 1e6), es: whole(st.es, 0, 1e6) };
  const numbers = { level: whole(raw.level, 1, 100), quality: whole(raw.quality, 0, 100), sockets: whole(raw.sockets, 0, 6), req: whole(raw.req, 0, 100) };
  return {
    slot: text(raw.slot, 30), name: text(raw.name, MAX.name) || 'Item', base: text(raw.base, MAX.name), rarity: /^[a-z]+$/.test(rarity) ? rarity : '', lines, res: resistsOf({ lines }),
    kinds: lines.map((_, i) => (KINDS.includes(raw.kinds?.[i]) ? raw.kinds[i] : '')),
    ...Object.fromEntries(Object.entries(numbers).filter(([, v]) => v !== undefined)),
    ...(runes.length && { runes }), ...((stated.ar || stated.ev || stated.es) && { stated: JSON.parse(JSON.stringify(stated)) }),
  };
}
/** The weapon set passives a stage keeps, cut to size. Empty sets are left out. */
export const weaponSets = (from: Pick<Stage, 'first' | 'second' | 'third'>): Pick<Stage, 'first' | 'second' | 'third'> =>
  Object.fromEntries((['first', 'second', 'third'] as const).filter((k) => from[k]?.length).map((k) => [k, from[k]!.slice(0, MAX.set)]));
const cleanSkill = (raw: any): Skill | null => (raw && typeof raw === 'object' && text(raw.n, MAX.name).trim() ? { n: text(raw.n, MAX.name).trim(), s: words(raw.s, MAX.supports, MAX.name), ...(text(raw.in, MAX.name).trim() && { in: text(raw.in, MAX.name).trim() }) } : null);
function cleanStage(raw: any): Stage | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = text(raw.b, 6000);
  const ids = (v: unknown) => [...new Set(list(v, 1000, (x) => (Number.isInteger(x) && (x as number) >= 0 && (x as number) < 65536 ? (x as number) : null)))];
  return { name: text(raw.name, MAX.stage), level: whole(raw.level, 1, 100) ?? 1, b: /^[\w-]*$/.test(b) ? b : '', skills: list(raw.skills, MAX.skills, cleanSkill),
    gear: list(raw.gear, MAX.items, cleanGear), jewels: list(raw.jewels, MAX.items, cleanGear), notes: text(raw.notes, MAX.notes), ...weaponSets({ first: ids(raw.first), second: ids(raw.second), third: ids(raw.third) }) };
}
/** Makes a guide out of anything, keeping only what a guide holds. Null when it is not an object at all. */
export function cleanGuide(raw: any): Guide | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const ratings: Guide['ratings'] = {};
  for (const [key] of RATINGS) { const n = whole(raw.ratings?.[key], 1, 5); if (n) ratings[key] = n; }
  return {
    title: text(raw.title, MAX.title), author: text(raw.author, MAX.author), link: safeLink(raw.link), video: safeLink(raw.video), patch: text(raw.patch, MAX.patch),
    summary: text(raw.summary, MAX.summary), budget: text(raw.budget, MAX.budget), tags: words(raw.tags, MAX.tags, MAX.tag), ratings,
    pros: words(raw.pros, MAX.points, MAX.point), cons: words(raw.cons, MAX.points, MAX.point), stages: list(raw.stages, MAX.stages, cleanStage),
    sections: list(raw.sections, MAX.sections, (s: any) => (s && typeof s === 'object' ? { title: text(s.title, MAX.heading), body: text(s.body, MAX.body), ...(typeof s.picture === 'string' && Object.hasOwn(GUIDE_PICTURES, s.picture) && { picture: s.picture }) } : null)),
  };
}
/** Resistances are worked out again from the lines when a guide is read, so they need not travel. */
const light = (g: Guide) => { const bare = ({ res: _, ...item }: Gear) => item; return { ...g, stages: g.stages.map((s) => ({ ...s, gear: s.gear.map(bare), jewels: s.jewels.map(bare) })) }; };

const LIMIT = 4_000_000; // characters of text; a full guide is well under a tenth of this
const BROKEN = 'This guide link is incomplete. Ask for it to be copied again, or ask for the guide file instead.';
/** The whole guide as text for a link: compressed, then written in letters that are safe in a web address. */
export async function packGuide(g: Guide): Promise<string> {
  const bytes = new Uint8Array(await new Response(new Blob([JSON.stringify(light(g))]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(out).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export async function unpackGuide(packed: string): Promise<Guide> {
  try {
    const bytes = Uint8Array.from(atob(packed.trim().replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(new TextDecoderStream()).getReader();
    let out = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      out += value;
      if (out.length > LIMIT) { await reader.cancel(); throw new Error(); }
    }
    const g = cleanGuide(JSON.parse(out));
    if (!g) throw new Error();
    return g;
  } catch { throw new Error(BROKEN); }
}
export const guideFile = (g: Guide) => JSON.stringify({ app: 'exile-workbench', kind: 'guide', version: 1, guide: light(g) });
/** Reads a guide file. Throws a readable message. */
export function readGuideFile(file: string): Guide {
  let raw: any;
  try { if (file.length <= LIMIT) raw = JSON.parse(file); } catch { /* handled below */ }
  if (raw?.app !== 'exile-workbench' || raw.kind !== 'guide') throw new Error('This is not a guide file from this site.');
  if (raw.version !== 1) throw new Error('This guide was made by a newer version of this site.');
  const g = cleanGuide(raw.guide);
  if (!g) throw new Error('This guide file is empty.');
  return g;
}
/** A name for the downloaded file. */
export const fileName = (g: Guide) => `${g.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'build'}.guide.json`;

/** Skills as text an author can edit: one skill per line, with its supports after a colon. A line that starts with ">" is a skill socketed in the one above. */
export const skillsText = (skills: Skill[]) => nested(skills).map((s) => (s.in ? '> ' : '') + (s.s.length ? `${s.n}: ${s.s.join(', ')}` : s.n)).join('\n');
export function parseSkills(typed: string): Skill[] {
  let top = '';
  return typed.split('\n').flatMap((raw): Skill[] => {
    const held = /^\s*>/.test(raw), l = raw.replace(/^\s*>/, ''), at = l.indexOf(':'), n = (at < 0 ? l : l.slice(0, at)).trim().slice(0, MAX.name);
    if (!n) return [];
    if (!held) top = n;
    return [{ n, s: at < 0 ? [] : l.slice(at + 1).split(',').map((x) => x.trim().slice(0, MAX.name)).filter(Boolean).slice(0, MAX.supports), ...(held && top && { in: top }) }];
  }).slice(0, MAX.skills);
}
/** One entry per line. */
export const parseLines = (typed: string, max = MAX.points) => typed.split('\n').map((l) => l.replace(/^[-*•]\s*/, '').trim().slice(0, MAX.point)).filter(Boolean).slice(0, max);

/** Sections that follow each other and whose headings start the same way, such as "Crafting: Helmet" and "Crafting: Ring", belong to one part. */
export interface Part<S> { title: string; of: { tab: string; section: S }[] }
export function partsOf<S extends Section>(sections: S[]): Part<S>[] {
  const split = (title: string) => title.match(/^\s*([^:]*[^:\s])\s*:\s+(\S.*?)\s*$/), out: (Part<S> & { name?: string })[] = [];
  for (const section of sections) {
    const [, name, tab] = split(section.title) ?? [], last = out.at(-1);
    if (name && last?.name === name) last.of.push({ tab, section });
    else out.push({ title: section.title, name, of: [{ tab: tab ?? section.title, section }] });
  }
  return out.map(({ title, name, of }) => ({ title: of.length > 1 ? name! : title, of }));
}

export type Block = { k: 'h' | 'p'; t: string } | { k: 'list'; items: string[] } | { k: 'steps'; items: string[] };
/** Written text as paragraphs, lists (lines that start with "-"), steps (lines that start with "1.") and small headings (lines that start with "#"). */
export function blocks(body: string): Block[] {
  const out: Block[] = [];
  let open = false; // whether the last block still takes lines
  for (const raw of body.split('\n')) {
    const l = raw.trim(), last = out.at(-1), step = l.match(/^\d{1,2}\.\s+(.*)/), item = step ?? l.match(/^[-*•]\s+(.*)/), k = step ? 'steps' : 'list', head = l.match(/^#+\s+(.*)/);
    if (!l) open = false;
    else if (head) { out.push({ k: 'h', t: head[1] }); open = false; }
    else if (item) { if (open && last?.k === k) last.items.push(item[1]); else out.push({ k, items: [item[1]] }); open = true; }
    else { if (open && last?.k === 'p') last.t += `\n${l}`; else out.push({ k: 'p', t: l }); open = true; }
  }
  return out;
}

/** A line of written text, cut at its links: [text](address). Guides come from strangers, so only addresses on the official Path of Exile site become links; the rest stays as it was typed. */
export function links(line: string): (string | { t: string; u: string })[] {
  const out: (string | { t: string; u: string })[] = [];
  let from = 0;
  for (const m of line.matchAll(/\[([^\[\]\n]+)\]\((https:\/\/www\.pathofexile\.com\/[^\s()]*)\)/g)) {
    if (m.index > from) out.push(line.slice(from, m.index));
    out.push({ t: m[1], u: m[2] });
    from = m.index + m[0].length;
  }
  if (from < line.length) out.push(line.slice(from));
  return out;
}

/** What a guide still lacks. `must` stops it being shared; `nice` is what readers will look for. */
export function missing(g: Guide): { must: string[]; nice: string[] } {
  const must: string[] = [], nice: string[] = [];
  if (!g.title.trim()) must.push('Give the guide a title.');
  if (!g.stages.length) must.push('Add at least one stage, so readers see the passives, skills and gear.');
  if (!g.summary.trim()) nice.push('Write a summary: what the build does and who it is for.');
  if (!g.author.trim()) nice.push('Add your name, so readers know who wrote it.');
  for (const s of g.stages) {
    if (!s.skills.length) nice.push(`List the skills for ${s.name || 'each stage'}.`);
    if (!s.notes.trim()) nice.push(`Say what changes at ${s.name || 'each stage'}.`);
  }
  if (g.stages.length === 1) nice.push('Add an earlier stage, so readers can follow the build while levelling.');
  if (!g.pros.length || !g.cons.length) nice.push('List what the build is good at and what to watch out for.');
  if (!g.sections.some((s) => s.body.trim())) nice.push('Write at least one section, such as how the build plays.');
  if (!Object.keys(g.ratings).length) nice.push('Rate the build, so readers can judge it at a glance.');
  return { must, nice };
}

/** The guide in a few plain lines, for a video description or a forum post. */
export function describe(g: Guide, cls: string, link: string): string {
  const stage = g.stages.at(-1), out = [`${g.title}${cls ? ` (${cls})` : ''}${g.author ? `, by ${g.author}` : ''}`];
  if (g.summary.trim()) out.push(g.summary.trim());
  if (link) out.push(`Full guide with passive tree, skills and gear: ${link}`);
  if (stage?.skills.length) out.push(`Skills${g.stages.length > 1 ? ` at ${stage.name}` : ''}:\n${stage.skills.map((s) => `- ${skillsText([s])}`).join('\n')}`);
  if (g.pros.length) out.push(`Good at:\n${g.pros.map((p) => `- ${p}`).join('\n')}`);
  if (g.cons.length) out.push(`Watch out for:\n${g.cons.map((p) => `- ${p}`).join('\n')}`);
  if (g.patch) out.push(`Written for patch ${g.patch}.`);
  return out.join('\n\n');
}
