// Writes a planner build as a Path of Building build file, for characters without a code of their own.
import type { SavedBuild } from './character.ts';
import type { Gear } from './pob.ts';
import { decodeBuild } from './share.ts';
import type { TreeData } from './tree.ts';

const esc = (s: unknown) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** Null when the build cannot be read. Items without a known base are left out, because nothing can be worked out from them. */
export function buildFile(data: TreeData, saved: SavedBuild, me?: { level: number; gear: Gear[]; jewels: Gear[] } | null): string | null {
  const b = decodeBuild(saved.b, data), cls = b && data.classes.find((c) => c.index === b.cls);
  if (!b || !cls) return null;
  const asc = cls.ascendancies.find((a) => a.id === b.asc), sets = [saved.first, saved.second, saved.third].map((ids) => ids ?? []), nodes = [...new Set([...b.nodes, ...sets.flat()])];
  const pick = (name: string) => [...b.attrs].filter(([, v]) => v === name).map(([id]) => id).join(',');
  // Without a character the level is what the passives cost: campaign quests give 24 of them, and each level one.
  const level = me?.level ?? Math.min(100, Math.max(1, b.nodes.size - 23));
  const plain = (g: Gear) => /^(normal|magic)$/i.test(g.rarity);
  const all = [...(me?.gear ?? []), ...(me?.jewels ?? []).filter((j) => j.node !== undefined)].filter((g) => g.base || plain(g));
  const items = all.map((g, i) => {
    const count = g.kinds?.filter(Boolean).length ?? 0, order = g.kinds ? [...g.lines.filter((_, k) => g.kinds![k]), ...g.lines.filter((_, k) => !g.kinds![k])] : g.lines;
    return `<Item id="${i + 1}">\nRarity: ${g.rarity.toUpperCase()}\n${esc(g.name)}${g.base ? `\n${esc(g.base)}` : ''}\n${g.quality ? `Quality: ${g.quality}\n` : ''}Implicits: ${count}\n${order.map(esc).join('\n')}\n</Item>`;
  });
  const gem = (n: string, l?: number) => `<Gem nameSpec="${esc(n)}" level="${l ?? 20}" quality="0" enabled="true" enableGlobal1="true" enableGlobal2="true" count="1"/>`;
  const skills = saved.skills.map((s) => `<Skill enabled="true" mainActiveSkill="1"${s.set ? [1, 2, 3].map((n) => ` set${n}="${n === s.set}"`).join('') : ''}>${gem(s.n, s.l)}${s.s.map((n) => gem(n)).join('')}</Skill>`);
  // The planner does not say which skill is the main one; the one with the most supports usually is.
  const main = Math.max(1, saved.skills.findIndex((s) => s.s.length === Math.max(...saved.skills.map((x) => x.s.length))) + 1);
  return `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2><Build level="${level}" characterLevelAutoMode="false" className="${esc(cls.name)}" ascendClassName="${esc(asc?.name ?? 'None')}" mainSocketGroup="${main}"/>
<Items activeItemSet="1">${items.join('')}<ItemSet id="1">${all.map((g, i) => (g.node === undefined ? `<Slot name="${esc(g.slot)}" itemId="${i + 1}" active="false"/>` : '')).join('')}</ItemSet></Items>
<Tree activeSpec="1"><Spec title="Planner" treeVersion="1_0" nodes="${nodes.join(',')}" classInternalId="${cls.index}" ascendancyInternalId="${asc?.id ?? ''}">${sets.map((ids, i) => (ids.length ? `<WeaponSet${i + 1} nodes="${ids.join(',')}"/>` : '')).join('')}<Sockets>${all.map((g, i) => (g.node === undefined ? '' : `<Socket nodeId="${g.node}" itemId="${i + 1}"/>`)).join('')}</Sockets><Overrides><AttributeOverride strNodes="${pick('Strength')}" dexNodes="${pick('Dexterity')}" intNodes="${pick('Intelligence')}"/></Overrides></Spec></Tree>
<Skills activeSkillSet="1"><SkillSet id="1">${skills.join('')}</SkillSet></Skills></PathOfBuilding2>`;
}
