/** One place stats come from, such as a gear slot, the jewels or the passives. `worn` says what kind of item it is. */
export interface Source { from: string; lines: string[]; worn?: Worn }
export type Worn = '' | 'hand' | 'armour';
/** own: the stat only changes the item it is on, so it is not a total for the character. */
export interface Total { text: string; own: boolean; parts: { from: string; text: string }[] }

const NUM = /(?<![\w)])[+-]?\d+(?:\.\d+)?/g;
const ON_WEAPON = /^(Adds # to # (Physical|Fire|Cold|Lightning|Chaos) Damage|#% increased (Physical Damage|Attack Speed)|\+# to Accuracy Rating|\+#% to Critical (Hit Chance|Damage Bonus))$/;
const ON_ARMOUR = /^(\+# to (Armour|Evasion Rating|maximum Energy Shield)|#% increased (Armour|Evasion|Energy Shield)( Rating)?((,| and) (Armour|Evasion|Energy Shield)( Rating)?)*|#% increased Block chance)$/;
/** Weapons, shields and armour pieces carry modifiers that only change the item itself. Quivers do not. */
export const wornAs = (slot: string, name: string): Worn => (/quiver/i.test(name) ? '' : /^Weapon/.test(slot) ? 'hand' : /^(Helmet|Body Armour|Gloves|Boots)$/.test(slot) ? 'armour' : '');

/** Whether a line only changes the item it is written on. */
export const ownLine = (worn: Worn | undefined, line: string) => (worn === 'hand' && ON_WEAPON.test(keyOf(line))) || (!!worn && ON_ARMOUR.test(keyOf(line)));
const keyOf = (line: string) => line.replace(NUM, (m) => (/^[+-]/.test(m) ? '+#' : '#'));
const write = (v: number, signed: boolean) => { const n = String(Math.round(Math.abs(v) * 100) / 100); return signed ? (v < 0 ? '-' : '+') + n : n; };
const fill = (key: string, v: number[]) => { let i = 0; return key.replace(/\+?#/g, (m) => write(v[i++], m.length > 1)); };
/** Adds up lines that say the same thing. "More" and "less" multiply, and lines with several numbers mean different things, so those are counted instead. */
export function addUp(sources: Source[]): Total[] {
  const out = new Map<string, { own: boolean; sum: number[] | null; n: number; parts: Map<string, { v: number[]; n: number }> }>();
  for (const s of sources) for (const line of s.lines) {
    const key = keyOf(line), nums = (line.match(NUM) ?? []).map(Number);
    const adds = (nums.length === 1 && !/\b(more|less)\b/i.test(line)) || /^Adds # to # /.test(key);
    const own = ownLine(s.worn, line);
    const id = `${own ? s.from : ''}|${adds ? key : line}`;
    const row = out.get(id) ?? { own, sum: adds ? nums.map(() => 0) : null, n: 0, parts: new Map() };
    const part = row.parts.get(s.from) ?? { v: nums.map(() => 0), n: 0 };
    if (row.sum) nums.forEach((v, i) => { row.sum![i] += v; part.v[i] += v; });
    row.n++; part.n++;
    row.parts.set(s.from, part); out.set(id, row);
  }
  const plain = (t: string) => t.replace(/^[+\-\d.%\s]+/, '');
  return [...out].map(([id, r]) => {
    const key = id.slice(id.indexOf('|') + 1);
    return { own: r.own, text: r.sum ? fill(key, r.sum) : r.n > 1 ? `${key} (${r.n} times)` : key,
      parts: [...r.parts].map(([from, p]) => ({ from, text: r.sum ? p.v.map((v) => (v < 0 ? '-' : '') + write(v, false)).join(' to ') : p.n > 1 ? `${p.n} times` : '' })) };
  }).sort((a, b) => plain(a.text).localeCompare(plain(b.text)) || a.text.localeCompare(b.text));
}
