// Modules/Data.lua (the whole file, lines 1-1358) from Path of Building for PoE2, at commit cce19dded62c.
// Static data used by the calculation modules. Path of Building is MIT licensed, Copyright (c) 2016 David Gowor; this translation keeps that notice.
//
// The tables under src/Data come from public/data/calc/*.json, which scripts/port/data.mjs writes. loadData fetches them and fills `data`;
// until it has finished, only what Data.lua writes out itself (and needs no constant from the game) is there.
//
// Reading the JSON:
//   { "$list": [...], ...fields }  becomes an array that also carries the named fields, as a Lua table with both parts does
//   { "$mod": name, type, ... }    becomes a Mod; flags and keywordFlags are decimal strings, left out when 0, and turn into BigInt
//   { "$fn": key }                 becomes skillFuncs[key]; keys without a function end up in missingSkillFuncs and the field stays undefined
// Numbers that count from 1 in Lua and are looked up by level or id keep their number: grantedEffect.levels[20], data.monsterLifeTable[82].
// True lists count from 0: data.jewelRadius[0] is what Lua calls radius index 1. The numbers in nonUniqueTimeLostJewelRadiusUpgrades and
// resolveTimeLostRadiusIndex stay Lua's (from 1).
import { colorCodes, copyTable, sanitiseText, tableConcat, triangular } from './common.ts';
import { defaultHighPrecision, highPrecisionMods, SkillType } from './generated.ts';
import { skillFuncs } from './skillFuncs.ts';

/** Reads one file of public/data/calc by its name, such as "gems.json". */
export type FetchJson = (file: string) => Promise<any>;

// GameVersions.lua
export const treeVersionList = ['0_1', '0_2', '0_3', '0_4', '0_5', '1_0'];
export const latestTreeVersion = treeVersionList[treeVersionList.length - 1];

const skillTypes = ['act_str', 'act_dex', 'act_int', 'other', 'minion', 'spectre', 'sup_str', 'sup_dex', 'sup_int'];

export const data: Record<string, any> = {};
/** Keys of functions in the data that skillFuncs.ts does not have. */
export const missingSkillFuncs: string[] = [];

const isObject = (v: any): v is Record<string, any> => v !== null && typeof v === 'object';
/** Turns the JSON's markers back into what the calculation modules expect. Works in place. */
function revive(v: any): any {
  if (!isObject(v)) return v;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) if (isObject(v[i])) v[i] = revive(v[i]);
    return v;
  }
  if (v.$fn !== undefined) {
    const func = skillFuncs[v.$fn];
    if (!func && !missingSkillFuncs.includes(v.$fn)) missingSkillFuncs.push(v.$fn);
    return func;
  }
  if (v.$mod !== undefined) {
    return { name: v.$mod, type: v.type, value: revive(v.value), flags: BigInt(v.flags ?? 0), keywordFlags: BigInt(v.keywordFlags ?? 0), source: undefined, tags: revive(v.tags ?? []) };
  }
  if (v.$list !== undefined) {
    const { $list, ...named } = v;
    return Object.assign(revive($list), revive(named));
  }
  for (const key of Object.keys(v)) if (isObject(v[key])) v[key] = revive(v[key]);
  return v;
}

function processMod(grantedEffect: any, mod: any, statName?: string) {
  mod.source = grantedEffect.modSource;
  if (isObject(mod.value) && mod.value.mod) {
    mod.value.mod.source = 'Skill:' + grantedEffect.id;
  }

  for (const tag of mod.tags) {
    if (tag.type === 'GlobalEffect') {
      grantedEffect.hasGlobalEffect = true;
      break;
    }
  }

  let notMinionStat = false;
  for (const statSet of grantedEffect.statSets) {
    if (statSet.notMinionStat && statName !== undefined && (grantedEffect.support || (grantedEffect.skillTypes && grantedEffect.skillTypes[SkillType.Buff]))) {
      for (const notMinionStatName of statSet.notMinionStat) {
        if (notMinionStatName === statName) {
          notMinionStat = true;
        }
      }
    }
  }
  if (notMinionStat) {
    mod.tags.push({ type: 'ActorCondition', actor: 'parent', neg: true });
  }
}
/** The keys of a table by number, as in Lua's # operator. */
function levelCount(levels: Record<number, any>): number {
  let n = 0;
  while (levels[n + 1] !== undefined) n++;
  return n;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// What Data.lua writes out itself
// ---------------------------------------------------------------------------------------------------------------------------------

data.powerStatList = [
	{ stat: undefined, label: 'Offence/Defence', combinedOffDef: true, ignoreForItems: true },
	{ stat: undefined, label: 'Name', itemField: 'Name', ignoreForNodes: true, reverseSort: true, transform: (value: any) => value.replace(/^The /, '')},
	{ stat: 'FullDPS', label: 'Full DPS' },
	{ stat: 'CombinedDPS', label: 'Combined DPS' },
	{ stat: 'TotalDPS', label: 'Hit DPS' },
	{ stat: 'WithImpaleDPS', label: 'Impale + Hit DPS' },
	{ stat: 'AverageDamage', label: 'Average Hit' },
	{ stat: 'Speed', label: 'Attack/Cast Speed' },
	{ stat: 'TotalDot', label: 'DoT DPS' },
	{ stat: 'BleedDPS', label: 'Bleed DPS' },
	{ stat: 'IgniteDPS', label: 'Ignite DPS' },
	{ stat: 'PoisonDPS', label: 'Poison DPS' },
	{ stat: 'Life', label: 'Life' },
	{ stat: 'LifeRegen', label: 'Life regen' },
	{ stat: 'LifeLeechRateTotal', label: 'Life leech' },
	{ stat: 'Armour', label: 'Armour' },
	{ stat: 'Evasion', label: 'Evasion' },
	{ stat: 'EnergyShield', label: 'Energy Shield' },
	{ stat: 'EnergyShieldRecoveryCap', label: 'Recoverable ES' },
	{ stat: 'EnergyShieldRegen', label: 'Energy Shield regen' },
	{ stat: 'EnergyShieldLeechRateTotal', label: 'Energy Shield leech' },
	{ stat: 'Mana', label: 'Mana' },
	{ stat: 'ManaRegen', label: 'Mana regen' },
	{ stat: 'ManaLeechRateTotal', label: 'Mana leech' },
	{ stat: 'Ward', label: 'Runic Ward' },
	{ stat: 'Spirit', label: 'Spirit' },
	{ stat: 'Str', label: 'Strength' },
	{ stat: 'Dex', label: 'Dexterity' },
	{ stat: 'Int', label: 'Intelligence' },
	{ stat: 'TotalAttr', label: 'Total Attributes' },
	{ stat: 'MeleeAvoidChance', label: 'Melee avoid chance' },
	{ stat: 'SpellAvoidChance', label: 'Spell avoid chance' },
	{ stat: 'ProjectileAvoidChance', label: 'Projectile avoid chance' },
	{ stat: 'TotalEHP', label: 'Effective Hit Pool', requiresEHP: true },
	{ stat: 'SecondMinimalMaximumHitTaken', label: 'Eff. Maximum Hit Taken', requiresEHP: true },
	{ stat: 'PhysicalMaximumHitTaken', label: 'Physical Max Hit', requiresEHP: true },
	{ stat: 'LightningMaximumHitTaken', label: 'Lightning Max Hit', requiresEHP: true },
	{ stat: 'ColdMaximumHitTaken', label: 'Cold Max Hit', requiresEHP: true },
	{ stat: 'FireMaximumHitTaken', label: 'Fire Max Hit', requiresEHP: true },
	{ stat: 'ChaosMaximumHitTaken', label: 'Chaos Max Hit', requiresEHP: true },
	{ stat: 'PhysicalTakenHit', label: 'Taken Phys dmg', transform: (value: any) => -value, requiresEHP: true },
	{ stat: 'LightningTakenHit', label: 'Taken Lightning dmg', transform: (value: any) => -value, requiresEHP: true },
	{ stat: 'ColdTakenHit', label: 'Taken Cold dmg', transform: (value: any) => -value, requiresEHP: true },
	{ stat: 'FireTakenHit', label: 'Taken Fire dmg', transform: (value: any) => -value, requiresEHP: true },
	{ stat: 'ChaosTakenHit', label: 'Taken Chaos dmg', transform: (value: any) => -value, requiresEHP: true },
	{ stat: 'CritChance', label: 'Crit Chance' },
	{ stat: 'CritMultiplier', label: 'Crit Multiplier' },
	{ stat: 'BleedChance', label: 'Bleed Chance' },
	{ stat: 'FreezeChance', label: 'Freeze Chance' },
	{ stat: 'IgniteChance', label: 'Ignite Chance' },
	{ stat: 'ShockChance', label: 'Shock Chance' },
	{ stat: 'EffectiveMovementSpeedMod', label: 'Move speed' },
	{ stat: 'LightRadiusMod', label: 'Light Radius' },
	{ stat: 'BlockChance', label: 'Block Chance' },
	{ stat: 'SpellBlockChance', label: 'Spell Block Chance' },
	{ stat: 'SpellSuppressionChance', label: 'Spell Suppression Chance' },
	{ stat: 'EffectiveLootRarityMod', label: 'Rarity of Items found' },
];

/**
 * output: any calculation output. statTable: an entry of data.powerStatList.
 * skipTransform: leave the stat's transform out, for example to divide two stats where less is better.
 */
data.powerStatList.GetFromOutput = (output: any, statTable: any, skipTransform?: boolean): any => {
  const getEntry = () => {
    if (statTable.stat === 'FullDPS') {
      if (output[statTable.stat] !== undefined && output[statTable.stat] !== null) {
        return output[statTable.stat] || 0;
      }
      // if the user doesn't have full dps, we default to adding the player and minion dps together
      return (output.CombinedDPS ?? 0) + (output.Minion?.CombinedDPS ?? 0);
    }
    // minion-only stats
    const minionStat = statTable.stat.match(/^Minion(.+)/)?.[1];
    if (minionStat) {
      return output.Minion?.[minionStat] ?? 0;
    }
    // damage stats use a combination of player and minion dps
    const isDamageStat = statTable.stat === 'AverageDamage' || statTable.stat === 'TotalDot' || statTable.stat.includes('DPS');
    if (isDamageStat) {
      return (output[statTable.stat] ?? 0) + (output.Minion?.[statTable.stat] ?? 0);
    }
    return output[statTable.stat] ?? 0;
  };
  if (statTable.transform && !skipTransform) {
    return statTable.transform(getEntry());
  }
  return getEntry();
};
// these stats don't exist on minions or generally don't exist on both player and minion
const minionNonApplicableStats: Record<string, boolean> = {
  AverageDamage: true,
  TotalDot: true,
  Str: true,
  Dex: true,
  Int: true,
  Spirit: true,
  EffectiveLootRarityMod: true,
  LightRadiusMod: true,
};
for (const statEntry of [...data.powerStatList]) {
  if (statEntry.stat === undefined || statEntry.stat.includes('DPS') || minionNonApplicableStats[statEntry.stat]) {
    continue;
  }
  const minionStat = copyTable(statEntry);
  minionStat.stat = 'Minion' + minionStat.stat;
  minionStat.label = 'Minion ' + minionStat.label;
  data.powerStatList.push(minionStat);
}

data.cursePriority = {
	'Temporal Chains': 1, // Despair and Elemental Weakness override Temporal Chains.
	Enfeeble: 2, // Elemental Weakness and Vulnerability override Enfeeble.
	Vulnerability: 3, // Despair and Elemental Weakness override Vulnerability. Vulnerability was reworked in 3.1.0.
	'Elemental Weakness': 4, // Despair and Flammability override Elemental Weakness.
	Flammability: 5, // Frostbite overrides Flammability.
	Frostbite: 6, // Conductivity overrides Frostbite.
	Conductivity: 7,
	Despair: 8, // Despair was created in 3.1.0.
	Punishment: 9, // Punishment was reworked in 3.12.0.
	"Warlord's Mark": 10,
	"Assassin's Mark": 11,
	"Sniper's Mark": 12,
	"Poacher's Mark": 13,
	SocketPriorityBase: 100,
	'Weapon 1': 1000,
	Amulet: 2000,
	Helmet: 3000,
	'Weapon 2': 4000,
	'Body Armour': 5000,
	Gloves: 6000,
	Boots: 7000,
	'Ring 1': 8000,
	'Ring 2': 9000,
	'Ring 3': 10000,
	CurseFromEquipment: 11000,
	CurseFromAura: 20000,
};

/** List of all keystones not exclusive to timeless jewels. */
data.keystones = [
	'Acrobatics',
	'Ancestral Bond',
	'Arcane Archery',
	'Avatar of Fire',
	'Blackflame Covenant',
	'Blood Magic',
	'Bulwark',
	'Chaos Inoculation',
	'Conduit',
	'Crimson Assault',
	'Dance with Death',
	'Eldritch Battery',
	'Elemental Equilibrium',
	'Embrace the Night',
	'Emergency Aid',
	'Eternal Youth',
	"Giant's Blood",
	'Glancing Blows',
	'Heartstopper',
	'Hollow Palm Technique',
	'Indomitable Will',
	'Iron Reflexes',
	'Lord of the Wilds',
	'Mind Over Matter',
	'Necromantic Talisman',
	'Oasis',
	'Pain Attunement',
	'Primal Hunger',
	'Resolute Technique',
	'Resonance',
	'Ritual Cadence',
	'Scarred Faith',
	'Trarthan Ingenuity',
	'Trusted Kinship',
	'Unwavering Stance',
	'Vaal Pact',
	'Walker of the Wilds',
	'Whispers of Doom',
	'Wildsurge Incantation',
	'Withering Disintegration',
	"Zealot's Oath",
];
data.ailmentTypeList = [ 'Bleed', 'Poison', 'Ignite', 'Chill', 'Freeze', 'Shock' ];
data.elementalAilmentTypeList = [ 'Ignite', 'Chill', 'Freeze', 'Shock' ];
data.nonDamagingAilmentTypeList = [ 'Chill', 'Freeze', 'Shock' ];
data.nonElementalAilmentTypeList = [ 'Bleed', 'Poison' ];
data.buildupTypes = {
		Electrocute: {
			ScalesFrom: [
			]
		},
		Freeze: {
			ScalesFrom: {
				Cold: true,
			}
		},
		HeavyStun: {
			ScalesFrom: {
				Physical: true,
				Fire: true,
				Cold: true,
				Lightning: true,
				Chaos: true,
			}
		},
		Pin: {
			ScalesFrom: [
			]
		},
};
data.defaultAilmentDamageTypes = {
		// damaging
		Bleed: {
			ScalesFrom: {
				Physical: true,
			},
			DamageType: 'Physical',
		},
		Poison: {
			ScalesFrom: {
				Physical: true,
				Chaos: true,
			},
			DamageType: 'Chaos',
		},
		Ignite: {
			ScalesFrom: {
				Fire: true,
			},
			DamageType: 'Fire',
		},
		// non-damaging
		Shock: {
			ScalesFrom: {
				Lightning: true,
			}
		},
		Chill: {
			ScalesFrom: {
				Cold: true,
			}
		},
	};

// Used in ModStore's ScaleAddMod(...) to identify high precision modifiers
data.defaultHighPrecision = defaultHighPrecision;
data.highPrecisionMods = highPrecisionMods;

data.weaponTypeInfo = {
	None: { oneHand: true, melee: true, flag: 'Unarmed' },
	Bow: { oneHand: false, melee: false, flag: 'Bow' },
	Crossbow: { oneHand: false, melee: false, flag: 'Crossbow' },
	Claw: { oneHand: true, melee: true, flag: 'Claw' },
	Dagger: { oneHand: true, melee: true, flag: 'Dagger' },
	Spear: { oneHand: true, melee: true, flag: 'Spear' },
	Flail: { oneHand: true, melee: true, flag: 'Flail' },
	Trap: { oneHand: false, melee: false, flag: 'Trap' },
	Staff: { oneHand: false, melee: false, flag: 'Staff' },
	Quarterstaff: { oneHand: false, melee: true, flag: 'Quarterstaff' },
	Wand: { oneHand: true, melee: false, flag: 'Wand' },
	'One Hand Axe': { oneHand: true, melee: true, flag: 'Axe' },
	'One Hand Mace': { oneHand: true, melee: true, flag: 'Mace' },
	'One Hand Sword': { oneHand: true, melee: true, flag: 'Sword' },
	'Thrusting One Hand Sword': { oneHand: true, melee: true, flag: 'Sword', label: 'One Hand Sword' },
	'Fishing Rod': { oneHand: false, melee: true, flag: 'Fishing' },
	'Two Hand Axe': { oneHand: false, melee: true, flag: 'Axe' },
	'Two Hand Mace': { oneHand: false, melee: true, flag: 'Mace' },
	'Two Hand Sword': { oneHand: false, melee: true, flag: 'Sword' },
	Talisman: { oneHand: false, melee: true, flag: 'Talisman' },
};

data.setJewelRadiiGlobally = (treeVersion: string) => {
  const parts = (version: string) => version.match(/(\d+)_(\d+)/)!.slice(1).map(Number);
  const [tMajor, tMinor] = parts(treeVersion);

  let sMajor: number | undefined, sMinor: number | undefined;

  for (const version of Object.keys(data.jewelRadii)) {
    const [jMajor, jMinor] = parts(version);

    if (jMajor < tMajor || (jMajor === tMajor && jMinor <= tMinor)) {
      if (sMajor === undefined || sMinor === undefined || jMajor > sMajor || (jMajor === sMajor && jMinor > sMinor)) {
        sMajor = jMajor;
        sMinor = jMinor;
      }
    }
  }
  data.jewelRadius = data.jewelRadii[sMajor + '_' + sMinor];

  let maxJewelRadius = 0;
  const multiplier = data.gameConstants['PassiveTreeJewelDistanceMultiplier'];
  for (const radiusInfo of data.jewelRadius) {
    radiusInfo.outerSquared = radiusInfo.outer * radiusInfo.outer * multiplier * multiplier;
    radiusInfo.innerSquared = radiusInfo.inner * radiusInfo.inner * multiplier * multiplier;

    if (radiusInfo.outer > maxJewelRadius) {
      maxJewelRadius = radiusInfo.outer * multiplier;
    }
  }
  data.maxJewelRadius = maxJewelRadius;
};

data.jewelRadii = {
	'0_1': [
		{ inner: 0, outer: 1000, col: '^xBB6600', label: 'Small' },
		{ inner: 0, outer: 1150, col: '^x66FFCC', label: 'Medium' },
		{ inner: 0, outer: 1300, col: '^x2222CC', label: 'Large' },
		{ inner: 0, outer: 1500, col: '^xC100FF', label: 'Very Large' },

		{ inner: 650, outer: 950, col: '^xD35400', label: 'Variable' },
		{ inner: 800, outer: 1100, col: '^x66FFCC', label: 'Variable' },
		{ inner: 950, outer: 1250, col: '^x2222CC', label: 'Variable' },
		{ inner: 1100, outer: 1400, col: '^xC100FF', label: 'Variable' },
		{ inner: 1250, outer: 1550, col: '^x0B9300', label: 'Variable' },
		{ inner: 1400, outer: 1700, col: '^xFFCC00', label: 'Variable' },
		{ inner: 1650, outer: 1950, col: '^xFF6600', label: 'Variable' },
		{ inner: 1800, outer: 2100, col: '^x0099FF', label: 'Variable' },

		// Baryanic Leylines (Disciple of Varashta): non-unique Time-Lost radius +40%
		// `increased` keeps these out of the radius previews unless the jewel is upgraded
		{ inner: 0, outer: 1400, col: '^xBB6600', label: 'Increased Small', increased: true },
		{ inner: 0, outer: 1610, col: '^x66FFCC', label: 'Increased Medium', increased: true },
		{ inner: 0, outer: 1820, col: '^x2222CC', label: 'Increased Large', increased: true },
		{ inner: 0, outer: 2100, col: '^xC100FF', label: 'Increased Very Large', increased: true },
	]
};

// Maps a base Time-Lost Jewel radius index to the upgraded index granted by
// "Non-Unique Time-Lost Jewels have X% increased radius" effects. Keyed by
// percentage so additional tiers can be added later.
data.nonUniqueTimeLostJewelRadiusUpgrades = {
	40: { 1: 13, 2: 14, 3: 15, 4: 16 },
};

// Returns the radius index (from 1, as in Lua) that should be used for a non-unique Time-Lost Jewel
// given the base index and the total "% increased radius" value in effect.
// Picks the largest supported tier at or below upgradePct; returns baseIndex
// unchanged when no tier applies.
data.resolveTimeLostRadiusIndex = (baseIndex?: number, upgradePct?: number): number | undefined => {
  if (baseIndex === undefined || upgradePct === undefined || upgradePct <= 0) {
    return baseIndex;
  }
  let bestPct: number | undefined;
  for (const [key, map] of Object.entries<any>(data.nonUniqueTimeLostJewelRadiusUpgrades)) {
    const pct = Number(key);
    if (pct <= upgradePct && map[baseIndex] !== undefined && (bestPct === undefined || pct > bestPct)) {
      bestPct = pct;
    }
  }
  if (bestPct !== undefined) {
    return data.nonUniqueTimeLostJewelRadiusUpgrades[bestPct][baseIndex];
  }
  return baseIndex;
};

// Time-lost jewel mod prefixes keyed by node type. These are not a part of the stat descriptor and
// need to be added manually
data.jewelRadiusNodeTypePrefixes = {
	1: 'Small Passive Skills in Radius also grant ',
	2: 'Notable Passive Skills in Radius also grant ',
};

// Manually seeded modifier tag against item slot table for Mastery Item Condition based modifiers
// Data is informed by getTagBasedModifiers() located in Item.lua
data.itemTagSpecial = {
	life: {
		'body armour': [
			// Keystone
			'Blood Magic',
			'Eternal Youth',
			'Ghost Reaver',
			'Mind Over Matter',
			'The Agnostic',
			'Vaal Pact',
			"Zealot's Oath",
			// Special Cases
			'^Cannot Leech$',
		],
	},
	evasion: {
		ring: [
			// Delve
			'chance to Evade',
			// Unique
			'Cannot Evade',
		],
	},
};
data.itemTagSpecialExclusionPattern = {
	life: {
		amulet: [
			'lower Life on Hit', // The Eternal Struggle
			"your Spectres' Life", // The Jinxed Juju
			'when on Full Life',
			'when on Low Life',
			'^Allocates',
		],
		'body armour': [
			'Life as Physical Damage',
			'Life as Extra Maximum Energy Shield',
			'maximum Life as Fire Damage',
			'when on Full Life',
			'when on Low Life',
			'Gain Maximum Life instead of Maximum Energy Shield',
			'^Socketed Gems are Supported by Level',
			'^Allocates',
		],
		boots: [
			"Enemy's Life", // Legacy of Fury
			'^Enemies Cannot Leech Life', // Sin Trek
			'when on Full Life',
			'when on Low Life',
			'^Allocates',
		],
		belt: [
			'Life as Extra Maximum Energy Shield', // Soul Tether
			'Life Recovery from Flasks', // The Druggery
			'Life Flasks gain', // The Druggery
			'when on Full Life',
			'when on Low Life',
			'^Allocates',
		],
		gloves: [
			'maximum Life as Physical Damage', // Haemophilia
			'Traps Cost Life', // Slavedriver's Hand
			'when on Full Life',
			'when on Low Life',
			'^Allocates',
		],
		helmet: [
			'Recouped as Life', // Flame Exarch
			'Life when you Suppress', // Elevore
			'Leech when on Low Life', // Deidbell
			'while no Life is Reserved', // Malachai's Awakening
			'^Socketed Gems are Supported by Level', // Shako
			'when on Full Life',
			'when on Low Life',
			'^Allocates',
		],
		'ring 1': [
			'Energy Shield instead of Life', // Valyrium
			'increased Damage while Leeching Life', // Synthesis Implicit
			'when on Full Life',
			'when on Low Life',
			'^Allocates',
		],
		'ring 2': [
			'Energy Shield instead of Life', // Valyrium
			'increased Damage while Leeching Life', // Synthesis Implicit
			'when on Full Life',
			'when on Low Life',
			'^Allocates',
		],
		'weapon 1': [
			'^Socketed Gems are Supported by Level', // Hiltless, etc
			'maximum Life as Chaos Damage', // Obliteration
			'total Maximum Life and Energy Shield as Fire Damage', // Oni-Goroshi
			'Life as Physical Damage', // Crucible/Synthesis
			'maximum Life as Fire Damage', // Crucible
			'when on Full Life',
			'when on Low Life',
			'^Allocates',

		],
		'weapon 2': [
			'maximum Life as Chaos Damage', // Obliteration
			'^Socketed Gems Cost and Reserve Life', // Prism Guardian
			'increased Damage while Leeching Life', // Synthesis Implicit ~ Quivers
			'Life as Physical Damage', // Crucible/Synthesis
			'maximum Life as Fire Damage', // Crucible
			'when on Full Life',
			'when on Low Life',
			'^Allocates',
		]
	},
	evasion: {
		ring: [
		],
	},
};

// Uniques (loaded after version-specific data because reasons)
data.renamedUniques = {
	"Aerisvane's Wings": 'Pledge of Absolution',
	'Horns of Bynden': 'Horns of Brynden',
	Infernoclasp: 'Molten Tenet',
	Kingsguard: 'The Biting Gale',
	'The Dancing Mirage': 'Vow of Naoma',
};

// Maps socketed augment types to the spawn tags granted by their influence runes.
data.runeInfluences = {
	boots: [ 'chronomancy' ],
	gloves: [ 'marksman', 'decay' ],
	helmet: [ 'berserking' ],
	weapon: [ 'destruction' ],
	caster: [ 'destruction' ],
	'body armour': [ 'soul' ],
};

// Returns the default (first) base for a display name
data.getItemBase = (name?: string): any => {
  const list = name ? data.itemBasesByName[name] ?? data.itemBasesByName[name.replace(/ \(.+\)$/, '')] : undefined;
  return list && list[0];
};

// Returns a suffix that tells apart bases sharing a name: an implicit or level no other base has, or the base index
data.getItemBaseDistinction = (base: any, others: any[]): string | undefined => {
  for (const [index, line] of base.implicitLines.entries()) {
    let unique = true;
    for (const other of others) {
      if (other !== base && other.implicitLines[index] === line) {
        unique = false;
        break;
      }
    }
    if (unique) {
      return line.replace(/^Grants Skill: Level \(\d+-\d+\) /, '');
    }
  }
  let uniqueLevel = true;
  for (const other of others) {
    if (other !== base && other.req.level === base.req.level) {
      uniqueLevel = false;
      break;
    }
  }
  if (uniqueLevel) {
    return 'Level ' + (base.req.level ?? 1);
  }
  for (const [index, other] of data.itemBasesByName[base.name].entries()) {
    if (other === base) {
      return '#' + (index + 1);
    }
  }
  return undefined;
};

data.printMissingMinionSkills = () => {
  const missing: Record<string, boolean> = {};
  for (const minion of Object.values<any>(data.minions)) {
    for (const skillId of minion.skillList) {
      if (!data.skills[skillId] && !missing[skillId]) {
        missing[skillId] = true;
      }
    }
  }
};

// ---------------------------------------------------------------------------------------------------------------------------------
// What needs the game's tables
// ---------------------------------------------------------------------------------------------------------------------------------

function fillMisc(miscData: Record<string, any>) {
  // Misc data tables
  Object.assign(data, miscData);

  data.misc = { // magic numbers
  	ServerTickTime: 0.033,
  	ServerTickRate: 1 / 0.033,
  	AccuracyPerDexBase: 6,
  	LowPoolThreshold: 0.35,
  	TemporalChainsEffectCap: 75,
  	BuffExpirationSlowCap: 0.25,
  	DamageReductionCap: data.characterConstants['maximum_physical_damage_reduction_%'],
  	EnemyPhysicalDamageReductionCap: data.monsterConstants['maximum_physical_damage_reduction_%'],
  	ResistFloor: -200,
  	MaxResistCap: 90,
  	EvadeChanceCap: data.gameConstants['DefaultMaxEvadeChancePercent'],
  	DeflectionChanceCap: 95, // maybe a gameConstant?
  	DodgeChanceCap: 75,
  	BlockChanceCap: 90,
  	SuppressionChanceCap: 100,
  	SuppressionEffect: 50,
  	DeflectEffect: data.gameConstants['BasePercentDamageDeflected'],
  	AvoidChanceCap: 75,
  	AccuracyFalloffStart: 20,
  	AccuracyFalloffEnd: 90,
  	MaxAccuracyRangePenalty: -data.characterConstants['accuracy_rating_+%_final_at_max_distance_scaled'],
  	ArmourRatio: 10,
  	NegArmourDmgBonusCap: 100,
  	ManaRegenBase: data.characterConstants['character_inherent_mana_regeneration_rate_per_minute_%'] / 60 / 100,
  	EnergyShieldRechargeBase: data.characterConstants['energy_shield_recharge_rate_per_minute_%'] / 60 / 100,
  	EnergyShieldRechargeDelay: 4,
  	Transfiguration: 0.3,
  	EnemyMaxResist: data.monsterConstants['base_maximum_all_resistances_%'],
  	LeechBaseDuration: 1, // in seconds
  	LeechDmgCap: data.gameConstants['EffectiveMaxDamageForLeech'],
  	DotDpsCap: 35791394, // (2 ^ 31 - 1) / 60 (int max / 60 seconds)
  	BleedPercentBase: data.gameConstants['BleedingHitDamagePercentPerMinute'] / 60 / 100,
  	BleedDurationBase: data.gameConstants['BaseBleedingDuration'],
  	PoisonPercentBase: data.gameConstants['PoisonHitDamagePercentPerMinute'] / 60 / 100,
  	PoisonDurationBase: data.gameConstants['BasePoisonDuration'],
  	IgnitePercentBase: data.gameConstants['IgniteHitDamagePercentPerMinute'] / 60 / 100,
  	IgniteDurationBase: data.gameConstants['BaseIgniteDuration'],
  	ImpaleStoredDamageBase: 0.1,
  	TrapTriggerRadiusBase: 10,
  	MineDetonationRadiusBase: 60,
  	MineAuraRadiusBase: 35,
  	SurroundedRadiusBase: 30,
  	MinionRevivalTimeBase: data.characterConstants['global_resummon_time_ms'] / 1000,
  	CompanionRevivalTimeBase: data.characterConstants['global_companion_resummon_time_ms'] / 1000,
  	BrandAttachmentRangeBase: 30,
  	ProjectileDistanceCap: 150,
  	MinStunChanceNeeded: data.gameConstants['LightStunMinimumChancePlayer'],
  	StunBaseMult: 200,
  	StunBaseDuration: data.characterConstants['stun_base_duration_override_ms'] / 1000,
  	MinionBaseStunDuration: (data.monsterConstants['stun_base_duration_override_ms'] + data.playerMinionIntrinsicStats['stun_base_duration_override_ms']) / 1000,
  	MeleeStunMult: data.monsterConstants['melee_hit_damage_stun_multiplier_+%_final_from_ot'] / 100,
  	PhysicalStunMult: data.monsterConstants['physical_hit_damage_stun_multiplier_+%_final_from_ot'] / 100,
  	PlayerMovementSpeed: data.characterConstants['base_speed'],
  	MaxEnemyLevel: 85,
  	maxExperiencePenaltyFreeAreaLevel: 70,
  	experiencePenaltyMultiplier: 0.06,
  	// Expected values to calculate EHP
  	normalEnemyDPSMult: 1 / 4.40,
  	stdBossDPSMult: 4 / 4.40,
  	pinnacleBossDPSMult: 8 / 4.40,
  	pinnacleBossPen: 15 / 5,
  	uberBossDPSMult: 10 / 4.25,
  	uberBossPen: 40 / 5,
  	// ehp helper function magic numbers
  	ehpCalcSpeedUp: 8,
  	// max damage can be increased for more accuracy
  	ehpCalcMaxDamage: 100000000,
  	// max iterations can be increased for more accuracy this should be perfectly accurate unless it runs out of iterations and so high eHP values will be underestimated.
  	ehpCalcMaxIterationsToCalc: 50,
  	// more iterations would reduce the cases where max hit would result in overkill damage or leave some life.
  	maxHitSmoothingPasses: 8,
  	// maximum increase for stat weights, only used in trader for now.
  	maxStatIncrease: 2, // 100% increased
  	// PvP scaling used for hogm
  	PvpElemental1: 0.55,
  	PvpElemental2: 150,
  	PvpNonElemental1: 0.57,
  	PvpNonElemental2: 90,
  	SpectreBeastDamageFixup: 1.25 // 25% more damage server side mod added in 0.3
  };

  data.skillColorMap = [colorCodes.STRENGTH, colorCodes.DEXTERITY, colorCodes.INTELLIGENCE, colorCodes.NORMAL];

  // Areas with area level above a certain penalty-free level are considered to have
  // a scaling lower effective monster level for experience penalty calculations.
  const effectiveMonsterLevel = (areaLevel: number) => {
    if (areaLevel <= data.misc.maxExperiencePenaltyFreeAreaLevel) {
      return areaLevel;
    }
    return areaLevel - triangular(areaLevel - data.misc.maxExperiencePenaltyFreeAreaLevel) * data.misc.experiencePenaltyMultiplier;
  };
  data.monsterExperienceLevelMap = {};
  // to max enemy level + 2 to keep functionality the same
  for (let i = 1; i <= data.misc.MaxEnemyLevel + 2; i++) {
    data.monsterExperienceLevelMap[i] = effectiveMonsterLevel(i);
  }

  data.nonDamagingAilment = {
  	Chill: { associatedType: 'Cold', alt: false, default: 30, min: 30, max: data.gameConstants['ChillMaxEffect'], precision: 0, duration: data.gameConstants['BaseChillDuration'] },
  	Freeze: { associatedType: 'Cold', alt: false, default: undefined, min: 0.3, max: 3, precision: 2, duration: data.gameConstants['FreezeDuration'] },
  	Shock: { associatedType: 'Lightning', alt: false, default: data.gameConstants['BaseShockMagnitude'], min: data.gameConstants['BaseShockMagnitude'], max: 100, precision: 0, duration: data.gameConstants['BaseShockDuration'] },
  };
  data.unarmedWeaponData = {
  	0: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 6 }, // Scion
  	1: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 5 }, // Witch
  	2: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 5 }, // Ranger
  	3: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 6 }, // Duelist
  	4: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 5 }, // Shadow
  	6: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 8 }, // Warrior
  	7: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 5 }, // Sorceress
  	8: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 5 }, // Huntress
  	9: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 6 }, // Mercenary
  	10: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 5 }, // Monk
  	11: { type: 'None', AttackRate: 1.65, CritChance: data.characterConstants['unarmed_base_critical_strike_chance'] / 100, PhysicalMin: 2, PhysicalMax: 6 }, // Druid
  };

  // Lua assigns the function's empty result to data.jewelRadius, which clears it until the passive tree is loaded; here it stays set.
  data.setJewelRadiiGlobally(latestTreeVersion);
}

function fillItemMods(itemMods: Record<string, any>) {
  data.itemMods = itemMods;
  // update JewelRadius affixes for Time-Lost jewels
  for (const key of ['Jewel', 'Desecrated']) {
    for (const [index, value] of Object.entries<any>(data.itemMods[key])) {
      if ((index.includes('JewelRadius') || index.includes('AbyssModRadiusJewel')) && value.nodeType !== undefined && value[0] !== undefined) {
        value[0] = (data.jewelRadiusNodeTypePrefixes[value.nodeType] ?? '') + value[0];
      }
    }
  }
}

function fillTables(tables: Record<string, any>) {
  data.statLookups = tables.statLookups;
  // not ported: data.describeStats (Modules/StatDescriber) and data.keywordPopups, only tooltips and the item import read them
  data.charmEmpowerments = tables.charmEmpowerments;
  data.essences = tables.essences;
  data.affinities = tables.affinities;
  data.emotions = tables.emotions;
  // data.costs is a list whose entries can also be looked up by resource, such as data.costs.Mana
  data.costs = tables.costs;
  data.buildFileInventorySlotMap = tables.buildFileInventorySlotMap;
  for (const value of tables.costs) {
    Object.defineProperty(data.costs, value.Resource, { value, configurable: true });
  }
  // not ported: data.mapMods, nothing in Path of Building for PoE2 reads it
}

// Load bosses
function fillBosses(bosses: Record<string, any>, bossSkillData: any) {
  data.bosses = bosses;

  let count = 0, uberCount = 0;
  let armourTotal = 0, evasionTotal = 0;
  let uberArmourTotal = 0, uberEvasionTotal = 0;

  for (const boss of Object.values<any>(data.bosses)) {
    if (boss.isUber) {
      uberCount = uberCount + 1;
      uberArmourTotal = uberArmourTotal + boss.armourMult;
      uberEvasionTotal = uberEvasionTotal + boss.evasionMult;
    }
    count = count + 1;
    armourTotal = armourTotal + boss.armourMult;
    evasionTotal = evasionTotal + boss.evasionMult;
  }

  data.bossStats = {
    PinnacleArmourMean: 100 + armourTotal / count,
    PinnacleEvasionMean: 100 + evasionTotal / count,
    UberArmourMean: 100 + uberArmourTotal / uberCount,
    UberEvasionMean: 100 + uberEvasionTotal / uberCount,
  };

  data.bossSkills = bossSkillData.bossSkills;
  data.bossSkillsList = bossSkillData.bossSkillsList;
  data.enemyIsBossTooltip = `Bosses' damage is monster damage scaled to an average damage of their attacks
This is divided by 4.40 to represent 4 damage types + some (40% as much) ^xD02090chaos
^7Fill in the exact damage numbers if more precision is needed

Bosses' armour and evasion multiplier are calculated using the average of the boss type

Standard Boss adds the following modifiers:
	+30% to enemy Elemental Resistances
	^7${(Math.floor(data.misc.stdBossDPSMult * 100))}% of monster Damage of each type
	${(Math.floor(data.misc.stdBossDPSMult * 4.4 * 100))}% of monster Damage total

Guardian / Pinnacle Boss adds the following modifiers:
	+50% to enemy Elemental Resistances
	^7${(Math.floor(data.bossStats.PinnacleArmourMean))}% of monster Armour
	${(Math.floor(data.bossStats.PinnacleEvasionMean))}% of monster ^x33FF77Evasion
	^7${(Math.floor(data.misc.pinnacleBossDPSMult * 100))}% of monster Damage of each type
	${(Math.floor(data.misc.pinnacleBossDPSMult * 4.4 * 100))}% of monster Damage total
	${(data.misc.pinnacleBossPen)}% penetration

Uber Pinnacle Boss adds the following modifiers:
	+50% to enemy Elemental Resistances
	^7${(Math.floor(data.bossStats.UberArmourMean))}% of monster Armour
	${(Math.floor(data.bossStats.UberEvasionMean))}% of monster ^x33FF77Evasion
	^770% less to enemy Damage taken
	${(Math.floor(data.misc.uberBossDPSMult * 100))}% of monster Damage of each type
	${(Math.floor(data.misc.uberBossDPSMult * 4.25 * 100))}% of monster Damage total
	${(data.misc.uberBossPen)}% penetration`;
}

// Load skills
function fillSkills(skills: Record<string, any>, skillStatMap: Record<string, any>) {
  data.skills = skills;
  data.skillStatMap = skillStatMap;
  // A skill's own stat map falls back to data.skillStatMap: the entry is copied on first use, so its mods can carry the skill as source
  const withFallback = (statMap: Record<string, any>, grantedEffect: any) => new Proxy(statMap, {
    get(target, key) {
      if (typeof key !== 'string' || Object.hasOwn(target, key)) return Reflect.get(target, key);
      if (key === '_grantedEffect') return grantedEffect;
      if (!Object.hasOwn(data.skillStatMap, key)) return undefined;
      const map = copyTable(data.skillStatMap[key]);
      target[key] = map;
      for (const mod of map) {
        // Data.lua passes a group of mods to processMod as if it were one mod. That only sets a source on the group, which stays harmless here
        if (mod.tags) processMod(grantedEffect, mod, key);
        else mod.source = grantedEffect.modSource;
      }
      return map;
    },
  });
  for (const [skillId, grantedEffect] of Object.entries<any>(data.skills)) {
    // Supports granting both an Attack and a Spell version of a skill, e.g. "Mana Flare (<<support_context_spell>>)"
    const found = grantedEffect.name.match(/^(.*?)\s*\(<<support_context_([a-zA-Z]+)>>\)$/);
    if (found) {
      grantedEffect.name = found[1];
      grantedEffect.supportContext = found[2];
    }
    grantedEffect.name = sanitiseText(grantedEffect.name);
    grantedEffect.id = skillId;
    grantedEffect.modSource = 'Skill:' + skillId;
    grantedEffect.statSets = grantedEffect.statSets ?? [];
    // Add sources for skill mods, and check for global effects
    for (const skillPart of tableConcat<any, any>([grantedEffect], grantedEffect.statSets)) {
      for (const list of [skillPart.baseMods, skillPart.qualityMods, skillPart.levelMods]) {
        for (const mod of Object.values<any>(list ?? {})) {
          if (mod.name) {
            processMod(grantedEffect, mod);
          } else {
            for (const inner of mod) {
              processMod(grantedEffect, inner);
            }
          }
        }
      }
    }
    // Install the stat map fallback
    for (const statSet of tableConcat<any, any>([grantedEffect], grantedEffect.statSets)) {
      const statMap: Record<string, any> = statSet.statMap ?? {};
      for (const [name, map] of Object.entries<any>(statMap)) {
        // Some mods need different scalars for different stats, but the same value.  Putting them in a group allows this
        for (const modOrGroup of map) {
          if (modOrGroup.name) {
            processMod(grantedEffect, modOrGroup, name);
          } else {
            for (const mod of modOrGroup) {
              processMod(grantedEffect, mod, name);
            }
          }
        }
      }
      statSet.statMap = withFallback(statMap, grantedEffect);
    }
  }
}
function setupGem(gem: any, gemId: string) {
  gem.id = gemId;
  gem.grantedEffect = data.skills[gem.grantedEffectId];
  data.gemForSkill.set(gem.grantedEffect, gemId);
  data.gemsByGameId[gem.gameId] = data.gemsByGameId[gem.gameId] ?? {};
  data.gemsByGameId[gem.gameId][gem.variantId] = gem;
  data.gemNameForModSource[gem.grantedEffect.modSource] = gem.name;
  // Unique items' own triggered versions of skill gems share the gem's name
  gem.uniqueTriggered = (gem.grantedEffect.fromItem && gem.grantedEffect.skillTypes[SkillType.InbuiltTrigger]) || undefined;
  let baseName = gem.name;
  if (gem.grantedEffect.support && gem.grantedEffectId !== 'SupportBarrage') {
    baseName = baseName + ' Support';
  }
  if (!gem.uniqueTriggered) {
    data.gemForBaseName[baseName.toLowerCase()] = gemId;
    // Hybrid gems (e.g. Vaal gems) use the display name of the active skill e.g. Vaal Summon Skeletons of Sorcery
    if (gem.baseTypeName && gem.baseTypeName !== baseName) {
      data.gemForBaseName[gem.baseTypeName.toLowerCase()] = gemId;
    }
  }
  gem.additionalGrantedEffects = [];
  gem.grantedEffectList = [gem.grantedEffect];
  // Lua's table.insert(list, nil) adds nothing, so a skill that is missing from the data leaves no gap
  const add = (skill: any) => {
    if (skill) {
      gem.grantedEffectList.push(skill);
      gem.additionalGrantedEffects.push(skill);
    }
  };
  let i = 1;
  while (gem['additionalGrantedEffectId' + i]) {
    const abilityId = gem['additionalGrantedEffectId' + i];
    const skill = data.skills[abilityId];

    // temporary fix. should actually have the command ability name, but it
    // is difficult to match currently
    if (skill && skill.name === 'Command: {0} ') {
      skill.name = 'Command';
    }

    add(skill);
    i = i + 1;
  }
  // handle Barbs
  if (gem.name.slice(0, 7) === 'Barbs I') { // also covers Barbs II and Barbs III
    let additionalGrantedEffectId = 'TriggeredBarbsPlayer';
    if (gem.name === 'Barbs II') {
      additionalGrantedEffectId = additionalGrantedEffectId + 'Two';
    } else if (gem.name === 'Barbs III') {
      additionalGrantedEffectId = additionalGrantedEffectId + 'Three';
    }
    gem['additionalGrantedEffectId' + i] = additionalGrantedEffectId;
    add(data.skills[gem['additionalGrantedEffectId' + i]]);
    i = i + 1;
  }
  if (gem.grantedEffectDisplayOrder) {
    const tempTable: any[] = [];
    const used: Record<number, boolean> = {};
    // The order values in the data already count from 0
    for (const [i, index] of gem.grantedEffectDisplayOrder.entries()) {
      if (gem.grantedEffectList[index] && !used[index]) {
        tempTable[i] = gem.grantedEffectList[index];
        used[index] = true;
      } else {
        tempTable[i] = gem.grantedEffectList[i];
        used[i] = true;
      }
    }
    for (const [i, effect] of gem.grantedEffectList.entries()) {
      if (!used[i]) {
        tempTable.push(effect);
      }
    }
    gem.grantedEffectList = tempTable;
  }
  const count = levelCount(gem.grantedEffect.levels);
  gem.naturalMaxLevel = gem.naturalMaxLevel ?? ((count > 20 && count - 20) || (gem.grantedEffect.levels[3]?.[0] && 3) || 1);
}

// Load gems
function fillGems(gems: Record<string, any>, tables: Record<string, any>) {
  data.gems = gems;
  data.characterMeleeSkills = tables.characterMeleeSkills;
  // not ported: data.assets and data.skillAssets, they only say where icons are
  /** Keyed by the granted effect itself, as in Lua. */
  data.gemForSkill = new Map<any, string>();
  data.gemForBaseName = {};
  data.gemsByGameId = {};
  data.gemNameForModSource = {};
  // Lookup table - [Gem.grantedEffectId] = VaalGemId
  data.gemGrantedEffectIdForVaalGemId = {};
  data.gemVaalGemIdForBaseGemId = {};

  for (const [gemId, gem] of Object.entries<any>(data.gems)) {
    gem.name = sanitiseText(gem.name);
    setupGem(gem, gemId);
    if (gem.vaalGem) {
      data.gemGrantedEffectIdForVaalGemId[gem.secondaryGrantedEffectId] = gemId;
      for (const [otherGemId, otherGem] of Object.entries<any>(data.gems)) {
        if (otherGem.grantedEffectId === gem.secondaryGrantedEffectId) {
          data.gemVaalGemIdForBaseGemId[gemId] = otherGemId;
          break;
        }
      }
    }
  }

  // Resolve exported default-attack gem IDs once. Keep missing entries as false so
  // later entries are still processed when a skill is not implemented yet.
  const gemByGameId = (gameId: string): any => {
    const variants = data.gemsByGameId[gameId];
    return (variants && Object.values(variants)[0]) || false;
  };
  const weaponPairSkills: Record<string, boolean> = {};
  for (const offHandSkills of Object.values<any>(data.characterMeleeSkills)) {
    for (const gems of Object.values<any>(offHandSkills)) {
      for (const [index, gameId] of [...gems.entries()]) {
        weaponPairSkills[gameId] = true;
        gems[index] = gemByGameId(gameId);
      }
    }
  }

  data.characterSkillDisplayMods = {};
  for (const [itemType, skills] of Object.entries<any>(tables.characterSkillDisplayMods)) {
    data.characterSkillDisplayMods[itemType] = {};
    for (const [line, display] of Object.entries<any>(skills)) {
      data.characterSkillDisplayMods[itemType][line.toLowerCase()] = display;
      display.gem = gemByGameId(display.gameId);
      display.fromWeaponPair = weaponPairSkills[display.gameId];
    }
  }
}

// Load minions
function fillMinions(minions: Record<string, any>, spectres: Record<string, any>) {
  data.minions = minions;
  data.spectres = spectres;
  for (const [name, spectre] of Object.entries<any>(data.spectres)) {
    spectre.limit = 'ActiveSpectreLimit';
    data.minions[name] = spectre;
  }
  for (const minion of Object.values<any>(data.minions)) {
    for (const mod of minion.modList) {
      mod.source = 'Minion:' + minion.name;
    }
  }
}

function fillItemBases(itemBases: Record<string, any>, tables: Record<string, any>) {
  const less = (a: any, b: any) => (a < b ? -1 : a > b ? 1 : 0);
  data.runeforgingCrafts = tables.runeforgingCrafts;
  // Item bases, keyed by GGG base type Id
  data.itemBases = itemBases;
  // Bases sharing a display name, best default first
  data.itemBasesByName = {};
  for (const [id, base] of Object.entries<any>(data.itemBases)) {
    base.id = id;
    base.implicitLines = [];
    for (const line of (base.implicit ?? '').match(/[^\n]+/g) ?? []) {
      base.implicitLines.push(line);
    }
    data.itemBasesByName[base.name] = data.itemBasesByName[base.name] ?? [];
    data.itemBasesByName[base.name].push(base);
  }
  for (const list of Object.values<any>(data.itemBasesByName)) {
    list.sort((a: any, b: any) => {
      if (!a.hidden !== !b.hidden) {
        return !a.hidden ? -1 : 1;
      }
      if ((a.req.level ?? 1) !== (b.req.level ?? 1)) {
        return (a.req.level ?? 1) - (b.req.level ?? 1);
      }
      return less(a.id, b.id);
    });
  }

  // Map from old base names from before 1.0 to new base names
  data.renamedBases = tables.renamedBases;

  // Build lists of item bases, separated by type
  data.itemBaseLists = {};
  for (const [name, list] of Object.entries<any>(data.itemBasesByName)) {
    const visible = list.filter((base: any) => !base.hidden);
    for (const base of visible) {
      let type = base.type;
      if (base.subType) {
        type = type + ': ' + base.subType;
      }
      const label = visible.length > 1 ? name + ' (' + data.getItemBaseDistinction(base, visible) + ')' : name;
      let searchFilter = label;
      if (base.implicit) {
        searchFilter = searchFilter + ' ' + base.implicit;
      }
      const flaskOrCharm = base.flask ?? base.charm;
      if (flaskOrCharm && flaskOrCharm.buff) {
        searchFilter = searchFilter + ' ' + flaskOrCharm.buff.join(' ');
      }
      data.itemBaseLists[type] = data.itemBaseLists[type] ?? [];
      data.itemBaseLists[type].push({ label, name, id: base.id, base, searchFilter });
    }
  }
  data.itemBaseTypeList = [];
  for (const [type, list] of Object.entries<any>(data.itemBaseLists)) {
    data.itemBaseTypeList.push(type);
    list.sort((a: any, b: any) => {
      if (a.name !== b.name) {
        return less(a.name, b.name);
      }
      if (a.base.req && b.base.req) {
        if (a.base.req.level === b.base.req.level) {
          return less(a.label, b.label);
        }
        return (b.base.req.level ?? 1) - (a.base.req.level ?? 1);
      } else if (a.base.req && !b.base.req) {
        return -1;
      } else if (b.base.req && !a.base.req) {
        return 1;
      }
      return less(a.label, b.label);
    });
  }
  data.itemBaseTypeList.sort(less);
  // Old names resolve to the renamed base, but stay out of the base lists
  for (const [oldName, newName] of Object.entries<any>(data.renamedBases)) {
    data.itemBasesByName[oldName] = data.itemBasesByName[newName];
  }

  // Accept the previous base name in saved builds and pasted items.
  data.itemBasesByName['Blessed Claymore'] = data.itemBasesByName['Vampiric Longsword'];

  // Rare templates
  data.rares = tables.rares;
}

function fillUniques(uniques: Record<string, any>) {
  // Uniques/Special/Generated.lua ran when the JSON was written; data.uniques.generated holds its result.
  data.uniques = uniques;
  // While it builds Prism of Belief, that file also renames the gems it lists. Everything after Data.lua sees the new names.
  for (const gemData of Object.values<any>(data.gems)) {
    if (!gemData.tags.support && gemData.name !== 'Detonate Minion' && !gemData.grantedEffect.hidden && !gemData.grantedEffect.fromItem && !gemData.grantedEffect.fromTree) {
      gemData.name = gemData.name.replaceAll('Spectre: {0}', 'Summon Spectre').replaceAll('Companion: {0}', 'Tamed Companion');
    }
  }
  // not ported: data.flavourText and data.worldAreas, only tooltips and lists on screen read them
}

let loading: Promise<Record<string, any>> | undefined;
/** Fetches the game's tables and fills `data`. Calls after the first give the same promise; after a failure the next call tries again. */
export function loadData(fetchJson: FetchJson): Promise<Record<string, any>> {
  loading ??= load(fetchJson).catch((error) => { loading = undefined; throw error; });
  return loading;
}
async function load(fetchJson: FetchJson) {
  const get = async (name: string) => revive(await fetchJson(name + '.json'));
  const [misc, skillStatMap, gems, minions, spectres, itemBases, itemMods, Item, Exclusive, modScalability, tables, uniques, ...skillFiles] = await Promise.all(
    ['misc', 'skillStatMap', 'gems', 'minions', 'spectres', 'itemBases', 'itemMods', 'itemMods-Item', 'itemMods-Exclusive', 'modScalability', 'tables', 'uniques', ...skillTypes.map((type) => 'skills-' + type)].map(get),
  );
  if (missingSkillFuncs.length) console.warn('Skill functions not carried over: ' + missingSkillFuncs.join(', '));
  // In the order of Data.lua
  fillMisc(misc);
  data.modScalability = modScalability;
  fillTables(tables);
  fillItemMods({ Item, Exclusive, ...itemMods });
  fillBosses(tables.bosses, tables.bossSkillData);
  fillSkills(Object.assign({}, ...skillFiles), skillStatMap);
  fillGems(gems, tables);
  fillMinions(minions, spectres);
  fillItemBases(itemBases, tables);
  fillUniques(uniques);
  return data;
}
