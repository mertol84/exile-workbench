// Path of Building's Data/Global.lua: the flags a modifier can be limited to. They pass 32 bits, so they are BigInts.
export const ModFlag = {
  Attack: 0x1n, Spell: 0x2n, Hit: 0x4n, Dot: 0x8n, Cast: 0x10n, Thorns: 0x20n,
  Melee: 0x100n, Area: 0x200n, Projectile: 0x400n, SourceMask: 0x600n, Ailment: 0x800n, MeleeHit: 0x1000n, Weapon: 0x2000n,
  Axe: 0x10000n, Bow: 0x20000n, Claw: 0x40000n, Dagger: 0x80000n, Mace: 0x100000n, Staff: 0x200000n, Sword: 0x400000n, Wand: 0x800000n,
  Unarmed: 0x1000000n, Fishing: 0x2000000n, Crossbow: 0x4000000n, Flail: 0x8000000n, Spear: 0x10000000n, Quarterstaff: 0x20000000n, Talisman: 0x40000000n, Trap: 0x80000000n,
  WeaponMelee: 0x100000000n, WeaponRanged: 0x200000000n, Weapon1H: 0x400000000n, Weapon2H: 0x800000000n, WeaponMask: 0xF5FFF0000n,
} as const;
export const KeywordFlag = {
  Aura: 0x1n, Curse: 0x2n, Warcry: 0x4n, Movement: 0x8n, Physical: 0x10n, Fire: 0x20n, Cold: 0x40n, Lightning: 0x80n, Chaos: 0x100n, Vaal: 0x200n,
  Bow: 0x400n, Arrow: 0x800n, Trap: 0x1000n, Mine: 0x2000n, Totem: 0x4000n, Minion: 0x8000n, Attack: 0x10000n, Spell: 0x20000n, Hit: 0x40000n, Ailment: 0x80000n,
  Brand: 0x100000n, Poison: 0x200000n, Bleed: 0x400000n, Ignite: 0x800000n, PhysicalDot: 0x1000000n, LightningDot: 0x2000000n, ColdDot: 0x4000000n, FireDot: 0x8000000n, ChaosDot: 0x10000000n,
  MatchAll: 0x40000000n,
} as const;
/** A modifier's keywords match when any is asked for, or when all are if it carries MatchAll. */
export function matchKeywordFlags(keywordFlags: bigint, modKeywordFlags: bigint) {
  const mod = modKeywordFlags & ~KeywordFlag.MatchAll, asked = keywordFlags & ~KeywordFlag.MatchAll;
  return modKeywordFlags & KeywordFlag.MatchAll ? (asked & mod) === mod : mod === 0n || (asked & mod) !== 0n;
}
