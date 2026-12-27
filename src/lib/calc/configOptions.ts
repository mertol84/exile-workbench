// Carries over Modules/ConfigOptions.lua of Path of Building for PoE2 (all of it, lines 1-2313) at commit cce19dded62c:
// the options of the Configuration tab, in order, and the modifiers each one adds.
// - `defaultIndex` keeps Path of Building's number, which counts from 1: the default choice is `list[defaultIndex - 1]`.
//   `varControls[...].selIndex` counts from 1 as well, since ConfigTab sets it from `defaultIndex`.
// - Fields that read `data` are getters, so this file can be imported before the data is loaded.
import { data } from './data.ts';
import { createMod, round } from './modStore.ts';
import type { ModList } from './modStore.ts';
import { SkillType } from './generated.ts';

interface ConfigOption { apply?: (val: any, modList: ModList, enemyModList: ModList, build: any) => void; [key: string]: any }

/** Lua's test for a value that is there: 0 and "" count. */
const isSet = (v: unknown) => v !== undefined && v !== null && v !== false;

function bossSkillsTooltip(tooltip: any, mode: string, index: number, value: any) {
	const applyModes: Record<string, boolean> = { BODY: true, HOVER: true };
	tooltip.Clear();
	if (applyModes[mode]) {
		tooltip.AddLine(14, '^7Used to fill in defaults for specific boss skills if the boss config is not set\n\nBosses\' damage is modified by roll range configuration, defaulted at a 70% roll, at the normal monster level for your character level (capped at 85)\nFill in the exact damage numbers if more precision is needed');
		if (value.val !== 'None') {
			tooltip.AddLine(14, '\n^7' + value.val + ': ' + data.bossSkills[value.val].tooltip);
		}
	}
}

function LowLifeTooltip(modList: ModList, build: any) {
	let out = 'You will automatically be considered to be on Low ^xE05030Life ^7if you have at least ' + (100 - build.calcsTab.mainOutput.LowLifePercentage) + '% ^xE05030Life ^7reserved';
	out = out + '\nbut you can use this option to force it if necessary.';
	return out;
}

function FullLifeTooltip(modList: ModList, build: any) {
	let out = 'You can be considered to be on Full ^xE05030Life ^7if you have at least ' + build.calcsTab.mainOutput.FullLifePercentage + '% ^xE05030Life ^7left.';
	out = out + '\nYou will automatically be considered to be on Full ^xE05030Life ^7if you have Chaos Inoculation,';
	out = out + '\nbut you can use this option to force it if necessary.';
	return out;
}

export const configOptions: any[] = [
	// Section: General options
	{ section: 'General', col: 1 },
	{ var: 'resistancePenalty', type: 'list', label: 'Elemental Resistance penalty:', list: [{val: 0,label: 'Act 1 (0%)'},{val: -10,label: 'Act 2 (-10%)'},{val: -20,label: 'Act 3 (-20%)'},{val: -30,label: 'Act 4 (-30%)'},{val: -40,label: 'Act 5 (-40%)'},{val: -50,label: 'Act 6 (-50%)'},{val: -60,label: 'Endgame (-60%)'}], defaultIndex: 7 },
	{ var: 'detonateDeadCorpseLife', type: 'count', label: 'Enemy Corpse ^xE05030Life:', ifSkillData: 'explodeCorpse', get tooltip() { return 'Sets the maximum ^xE05030life ^7of the target corpse for Detonate Dead and similar skills.\nFor reference, a level 70 monster has ' + data.monsterLifeTable[70] + ' base ^xE05030life^7, and a level 80 monster has ' + data.monsterLifeTable[80] + '.'; }, apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'corpseLife', value: val }, 'Config');
	} },
	{ var: 'multiplierCurrentManaPercentage', type: 'count', label: 'Current ^x7070FFMana^7 %:', ifSkillData: 'currentManaPercentage', defaultState: 100, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:CurrentManaPercentage', 'BASE', Math.max(Math.min(val,100), 0), 'Config');
	} },
	{ var: 'multiplierCurrentLifePercentage', type: 'count', label: 'Current ^xE05030Life^7 %:', ifSkillData: 'currentLifePercentage', defaultState: 100, tooltip: 'Percentage of unreserved ^xE05030Life ^7you have when the skill consumes ^xE05030Life^7.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:CurrentLifePercentage', 'BASE', Math.max(Math.min(val,100), 0), 'Config');
	} },
	{ var: 'conditionStationary', type: 'count', label: 'Time spent stationary', ifCond: 'Stationary',
		tooltip: 'Applies mods that use `while stationary` and `per / every second while stationary`',
		apply: (val, modList, enemyModList) => {
		if (typeof val === 'boolean') {
			// Backwards compatibility with older versions that set this condition as a boolean
			val = val ? 1 : 0;
		}
		let sanitizedValue = Math.max(0, val);
		modList.NewMod('Multiplier:StationarySeconds', 'BASE', sanitizedValue, 'Config');
		if (sanitizedValue > 0) {
			modList.NewMod('Condition:Stationary', 'FLAG', true, 'Config');
		}
	} },
	{ var: 'conditionMoving', type: 'check', label: 'Are you always moving?', ifCond: 'Moving', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Moving', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionFullLife', type: 'check', label: 'Are you always on Full ^xE05030Life?', ifCond: 'FullLife', tooltip: FullLifeTooltip, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:FullLife', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionLowLife', type: 'check', label: 'Are you always on Low ^xE05030Life?', ifCond: 'LowLife', tooltip: LowLifeTooltip, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LowLife', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionFullMana', type: 'check', label: 'Are you always on Full ^x7070FFMana?', ifCond: 'FullMana', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:FullMana', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionHighMana', type: 'check', label: 'Are you always on High ^x7070FFMana?', ifCond: 'HighMana', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HighMana', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionLowMana', type: 'check', label: 'Are you always on Low ^x7070FFMana?', ifCond: 'LowMana', tooltip: 'You will automatically be considered to be on Low ^x7070FFMana ^7if you have at least 50% ^x7070FFmana ^7reserved,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LowMana', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionFullEnergyShield', type: 'check', label: 'Are you always on Full ^x88FFFFEnergy Shield?', ifCond: 'FullEnergyShield', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:FullEnergyShield', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionLowEnergyShield', type: 'check', label: 'Are you always on Low ^x88FFFFEnergy Shield?', ifCond: 'LowEnergyShield', tooltip: 'You will automatically be considered to be on Low ^x88FFFFEnergy Shield ^7if you have at least 50% ^x88FFFFES ^7reserved,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LowEnergyShield', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionHaveEnergyShield', type: 'check', label: 'Do you always have ^x88FFFFEnergy Shield?', ifCond: 'HaveEnergyShield', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HaveEnergyShield', 'FLAG', true, 'Config');
	} },
	{ var: 'multiplierCurrentEnergyShield', type: 'count', label: 'Current ^x88FFFFEnergy Shield^7 percentage:', ifCond: 'UseCurrentEnergyShield', defaultPlaceholderState: 100, tooltip: 'Used in calculations for ^xAF6025Silks of Veneration^7 and ^xAF6025The Mutable Star^7.\nOverflowed ^x88FFFFEnergy Shield^7 is allowed, up to 150%.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UseCurrentEnergyShield', 'FLAG', true, 'Config');
		modList.NewMod('Multiplier:CurrentEnergyShield', 'BASE', val, 'Config');
	} },
	{ var: 'conditionLowRunicWard', type: 'check', label: 'Are you on low ^xFFFF77Runic Ward?', ifCond: 'LowRunicWard', tooltip: 'You are on Low ^xFFFF77Runic Ward^7 if you have 35% of your maximum ^xFFFF77Runic Ward^7 or less.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LowRunicWard', 'FLAG', true, 'Config');
		modList.NewMod('Condition:MissingRunicWard', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionMissingRunicWard', type: 'check', label: 'Are you missing ^xFFFF77Runic Ward?', ifCond: 'MissingRunicWard', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:MissingRunicWard', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionNoRunicWard', type: 'check', label: 'Do you have no ^xFFFF77Runic Ward?', ifCond: 'NoRunicWard', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:NoRunicWard', 'FLAG', true, 'Config');
		modList.NewMod('Condition:LowRunicWard', 'FLAG', true, 'Config');
		modList.NewMod('Condition:MissingRunicWard', 'FLAG', true, 'Config');
	} },
	{ var: 'minionsConditionFullLife', type: 'check', label: 'Are your Minions always on Full ^xE05030Life?', ifMinionCond: 'FullLife', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:FullLife', 'FLAG', true, 'Config') }, 'Config');
	} },
	{ var: 'minionsConditionFullEnergyShield', type: 'check', label: 'Minion is always on Full ^x88FFFFEnergy Shield?', ifMinionCond: 'FullEnergyShield', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:FullEnergyShield', 'FLAG', true, 'Config') }, 'Config');
	} },
	{ var: 'minionsConditionCreatedRecently', type: 'check', label: 'Have your Minions been created Recently?', ifCond: 'MinionsCreatedRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:MinionsCreatedRecently', 'FLAG', true, 'Config');
	} },
	{ var: 'ailmentMode', type: 'list', label: 'Ailment calculation mode:', tooltip: 'Controls how the base damage for applying Ailments is calculated:\n\tAverage: damage is based on the average application, including both crits and non-crits\n\tCrits Only: damage is based solely on Ailments inflicted with crits', list: [{val: 'AVERAGE',label: 'Average'},{val: 'CRIT',label: 'Crits Only'}] },
	{ var: 'cooldownMode', type: 'list', label: 'Cooldown calculation mode:', tooltip: 'Controls how the cooldown for skills is calculated:\n\tBase: The cooldown is calculated with normal behavior.\n\tAverage: The cooldown is adjusted to reflect the average time between uses, factoring in effects such as a chance to not consume a cooldown.', list: [{val: 'BASE',label: 'Base'},{val: 'AVERAGE',label: 'Average'}] },
	{ var: 'physMode', type: 'list', label: 'Random element mode:', ifFlag: 'randomPhys', tooltip: 'Controls how modifiers which choose a random element will function.\n\tAverage: Modifiers will grant one third of their value to ^xB97123Fire^7, ^x3F6DB3Cold^7, and ^xADAA47Lightning ^7simultaneously\n\t^xB97123Fire ^7/ ^x3F6DB3Cold ^7/ ^xADAA47Lightning^7: Modifiers will grant their full value as the specified element\nIf a modifier chooses between just two elements, the full value can only be given as those two elements.', list: [{val: 'AVERAGE',label: 'Average'},{val: 'FIRE',label: '^xB97123Fire'},{val: 'COLD',label: '^x3F6DB3Cold'},{val: 'LIGHTNING',label: '^xADAA47Lightning'}] },
	{ var: 'lifeRegenMode', type: 'list', label: '^xE05030Life ^7regen calculation mode:', ifCond: ['LifeRegenBurstAvg', 'LifeRegenBurstFull'], tooltip: 'Controls how ^xE05030Life ^7regeneration is calculated:\n\tMinimum: does not include burst regen\n\tAverage: includes burst regen, averaged based on uptime\n\tBurst: includes full burst regen', list: [{val: 'MIN',label: 'Minimum'},{val: 'AVERAGE',label: 'Average'},{val: 'FULL',label: 'Burst'}], apply: (val, modList, enemyModList) => {
		if (val === 'AVERAGE') {
			modList.NewMod('Condition:LifeRegenBurstAvg', 'FLAG', true, 'Config');
		} else if (val === 'FULL') {
			modList.NewMod('Condition:LifeRegenBurstFull', 'FLAG', true, 'Config');
		}
	} },
	{ var: 'resourceGainMode', type: 'list', label: 'Resource gain calculation mode:', ifCond: 'AverageResourceGain', defaultIndex: 2, tooltip: 'Controls how resource on hit/kill is calculated:\n\tMinimum: does not include chances\n\tAverage: includes chance gains, averaged based on uptime\n\tMaximum: treats all chances as certain', list: [{val: 'MIN',label: 'Minimum'},{val: 'AVERAGE',label: 'Average'},{val: 'MAX',label: 'Maximum'}], apply: (val, modList, enemyModList) => {
		if (val === 'AVERAGE') {
			modList.NewMod('Condition:AverageResourceGain', 'FLAG', true, 'Config');
		} else if (val === 'MAX') {
			modList.NewMod('Condition:MaxResourceGain', 'FLAG', true, 'Config');
		}
	} },
	{ var: 'EHPUnluckyWorstOf', type: 'list', label: 'EHP calc unlucky:', tooltip: 'Sets the EHP calc to pretend its unlucky and reduce the effects of random events such as\n\tBlock/Spell Block Chance\n\tDodge/Spell Dodge Chance\n\tSpell Suppression Chance\n\tAvoidance Chance', list: [{val: 1,label: 'Average'},{val: 2,label: 'Unlucky'},{val: 4,label: 'Very Unlucky'}] },
	{ var: 'DisableEHPGainOnBlock', type: 'check', label: 'Disable EHP gain on block/suppress:', ifMod: ['LifeOnBlock', 'ManaOnBlock', 'WardOnBlock', 'EnergyShieldOnBlock', 'EnergyShieldOnSpellBlock', 'LifeOnSuppress', 'EnergyShieldOnSuppress'], tooltip: 'Sets the EHP calc to not apply gain on block and suppress effects'},
	{ var: 'armourCalculationMode', type: 'list', label: 'Armour calculation mode:', ifCond: ['ArmourMax', 'ArmourAvg'], tooltip: 'Controls how Defending with Double Armour is calculated:\n\tMinimum: never Defend with Double Armour\n\tAverage: Damage Reduction from Defending with Double Armour is proportional to chance\n\tMaximum: always Defend with Double Armour\nThis setting has no effect if you have 100% chance to Defend with Double Armour.', list: [{val: 'MIN',label: 'Minimum'},{val: 'AVERAGE',label: 'Average'},{val: 'MAX',label: 'Maximum'}], apply: (val, modList, enemyModList) => {
		if (val === 'MAX') {
			modList.NewMod('Condition:ArmourMax', 'FLAG', true, 'Config');
		} else if (val === 'AVERAGE') {
			modList.NewMod('Condition:ArmourAvg', 'FLAG', true, 'Config');
		}
	} },
	{ var: 'warcryMode', type: 'list', label: 'Boosted calc mode:', tooltip: 'Controls how ancestrally boosted attacks are calculated:\nAverage: Averages out Boost usage with cast time, attack speed and cooldown.\nMax Hit: Shows maximum hit for lining up all sources of ancestral boost.', list: [{val: 'AVERAGE',label: 'Average'},{val: 'MAX',label: 'Max Hit'}], apply: (val, modList, enemyModList) => {
		if (val === 'MAX') {
			modList.NewMod('Condition:WarcryMaxHit', 'FLAG', true, 'Config');
		}
	} },
	{ var: 'EVBypass', type: 'check', label: "Disable Emperor's Vigilance Bypass", ifCond: 'EVBypass', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:EVBypass', 'FLAG', true, 'Config');
	} },
	{ var: 'ignoreItemDisablers', type: 'check', label: "Don't disable items", ifTagType: 'DisablesItem', tooltip: 'Ignore the effects of things which disable items, like Bringer of Rain' },
	{ var: 'ignoreJewelLimits', type: 'check', label: 'Ignore Jewel Limits', tooltip: 'Ignore the limits on jewels' },

	// Section: Skill-specific options
	{ section: 'Skill Options', col: 2 },
	{ label: 'Adhesive Grenades:', ifSkill: 'Adhesive Grenades II' },
	{ var: 'adhesiveGrenadesStationary', type: 'count', label: '# of seconds stationary:', ifSkill: 'Adhesive Grenades II', tooltip: 'The number of seconds grenades have been stationary, which is used to determine the damage bonus from Adhesive Grenades.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:GrenadeStationarySeconds', 'BASE', val, 'Config');
	} },
	{ label: 'Arcane Cloak:', ifSkill: 'Arcane Cloak'},
	{ var: 'arcaneCloakUsedRecentlyCheck', type: 'check', label: 'Include in ^x7070FFMana ^7spent Recently?', ifSkill: 'Arcane Cloak', tooltip: 'When enabled, the mana spent by Arcane Cloak used at full mana \nwill be added to the value provided in # of ^x7070FFMana ^7spent Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ArcaneCloakUsedRecently', 'FLAG', true, 'Config');
	} },
	{ label: 'Arc:', ifSkill: 'Arc'},
	{ var: 'arcLightningInfused', type: 'check', label: 'Lightning Infused?', ifSkill: 'Arc', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ArcLightningInfused', 'FLAG', true, 'Config', { type: 'Condition', var: 'CannotConsumeInfusion', neg: true });
	} },
	{ label: 'Eldritch Empowerment:', ifFlag: 'EldritchEmpowerment' },
	{ var: 'eldritchEmpowermentSacrifice', type: 'check', label: 'Are you Sacrificing?', tooltip: 'Sacrifice 5% ^x88FFFFEnergy Shield^7 when you cast a Spell to give that Spell 30% more Damage.', ifFlag: 'EldritchEmpowerment', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:EldritchEmpowermentSacrifice', 'FLAG', true, 'Config');
	} },
	{ label: 'Unwilling Offering:', ifFlag: 'UnwillingOffering' },
	{ var: 'unwillingOfferingPower', type: 'count', label: 'Power of Culled Enemy?', tooltip: 'Offerings created by culling enemies gain 1% increased effect per Power.\nUnique enemies always have 20 Power.', ifFlag: 'UnwillingOffering', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:UnwillingOfferingPower', 'BASE', val, 'Config');
	} },
	{ label: 'Aspect of the Avian:', ifSkill: 'Aspect of the Avian' },
	{ var: 'aspectOfTheAvianAviansMight', type: 'check', label: "Is Avian's Might active?", ifSkill: 'Aspect of the Avian', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AviansMightActive', 'FLAG', true, 'Config');
	} },
	{ var: 'aspectOfTheAvianAviansFlight', type: 'check', label: "Is Avian's Flight active?", ifSkill: 'Aspect of the Avian', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AviansFlightActive', 'FLAG', true, 'Config');
	} },
	{ label: 'Aspect of the Cat:', ifSkill: 'Aspect of the Cat' },
	{ var: 'aspectOfTheCatCatsStealth', type: 'check', label: "Is Cat's Stealth active?", ifSkill: 'Aspect of the Cat', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CatsStealthActive', 'FLAG', true, 'Config');
	} },
	{ var: 'aspectOfTheCatCatsAgility', type: 'check', label: "Is Cat's Agility active?", ifSkill: 'Aspect of the Cat', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CatsAgilityActive', 'FLAG', true, 'Config');
	} },
	{ label: 'Aspect of the Crab:', ifSkill: 'Aspect of the Crab' },
	{ var: 'overrideCrabBarriers', type: 'count', label: '# of Crab Barriers (if not maximum):', ifSkill: 'Aspect of the Crab', apply: (val, modList, enemyModList) => {
		modList.NewMod('CrabBarriers', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ label: 'Aspect of the Spider:', ifSkill: 'Aspect of the Spider' },
	{ var: 'aspectOfTheSpiderWebStacks', type: 'count', label: "# of Spider's Web Stacks:", ifSkill: 'Aspect of the Spider', apply: (val, modList, enemyModList) => {
		modList.NewMod('ExtraSkillMod', 'LIST', { mod: createMod('Multiplier:SpiderWebApplyStack', 'BASE', val) }, 'Config', { type: 'SkillName', skillName: 'Aspect of the Spider' });
	} },
	{ label: 'Banner Skills:', ifSkill: ['Dread Banner', 'War Banner', 'Defiance Banner'] },
	{ var: 'bannerPlanted', type: 'check', label: 'Is Banner Planted?', ifSkill: ['Dread Banner', 'War Banner', 'Defiance Banner'], apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BannerPlanted', 'FLAG', true, 'Config');
		// Placing a Banner uses a Skill that requires Glory, and Banners have a base duration of 10 seconds
		modList.NewMod('Condition:UsedGlorySkillInPast20Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'bannerValour', type: 'count', label: 'Banner Valour:', tooltip: 'The amount of valour consumed for the placed banner', ifSkill: ['Dread Banner', 'War Banner', 'Defiance Banner'], apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ValourStacks', 'BASE', val, 'Config', { type: 'IgnoreCond' }, { type: 'Condition', var: 'Combat' });
	} },
	{ label: 'Unbound Avatar:', ifSkill: 'Unbound Avatar' },
	{ var: 'Unbound', type: 'check', label: 'Are you Unbound?', ifSkill: 'Unbound Avatar', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Unbound', 'FLAG', true, 'Config');
	} },
	{ label: 'Bladestorm:', ifSkill: 'Bladestorm', includeTransfigured: true },
	{ var: 'bladestormInBloodstorm', type: 'check', label: 'Are you in a Bloodstorm?', ifSkill: 'Bladestorm', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BladestormInBloodstorm', 'FLAG', true, 'Config', { type: 'SkillName', skillName: 'Bladestorm', includeTransfigured: true });
	} },
	{ var: 'bladestormInSandstorm', type: 'check', label: 'Are you in a Sandstorm?', ifSkill: 'Bladestorm', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BladestormInSandstorm', 'FLAG', true, 'Config', { type: 'SkillName', skillName: 'Bladestorm', includeTransfigured: true });
	} },
	{ label: 'Blood Sacrament:', ifSkill: 'Blood Sacrament' },
	{ var: 'bloodSacramentReservationEHP', type: 'check', label: 'Count Skill Reservation towards eHP?', ifSkill: 'Blood Sacrament', tooltip: 'Use this option to disable the skill reservation factoring into eHP calculations',apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BloodSacramentReservationEHP', 'FLAG', true, 'Config');
	} },
	{ label: 'Brand Skills:', ifSkill: ['Armageddon Brand', 'Storm Brand', 'Arcanist Brand', 'Penance Brand', 'Wintertide Brand'], includeTransfigured: true }, // I barely resisted the temptation to label this "Generic Brand:"
	{ var: 'ActiveBrands', type: 'count', label: '# of active Brands:', ifSkill: ['Armageddon Brand', 'Storm Brand', 'Arcanist Brand', 'Penance Brand', 'Wintertide Brand'], includeTransfigured: true , apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ConfigActiveBrands', 'BASE', val, 'Config');
	} },
	{ var: 'BrandsAttachedToEnemy', type: 'count', label: '# of Brands attached to the enemy:', ifEnemyMult: 'BrandsAttached', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ConfigBrandsAttachedToEnemy', 'BASE', val, 'Config');
	} },
	{ var: 'targetBrandedEnemy', type: 'check', label: 'Skill is targeting the Branded enemy', ifCond: 'TargetingBrandedEnemy', defaultState: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TargetingBrandedEnemy', 'FLAG', true, 'Config');
	} },
	{ var: 'BrandsInLastQuarter', type: 'check', label: 'Last 25% of attached duration?', ifCond: 'BrandLastQuarter', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BrandLastQuarter', 'FLAG', true, 'Config');
		modList.NewMod('Condition:BrandLastHalf', 'FLAG', true, 'Config');
	} },
	{ var: 'BrandsInLastHalf', type: 'check', label: 'Last 50% of attached duration?', ifCond: 'BrandLastHalf', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BrandLastHalf', 'FLAG', true, 'Config');
	} },
	{ label: 'Carrion Golem:', ifSkill: 'Summon Carrion Golem', includeTransfigured: true },
	{ var: 'carrionGolemNearbyMinion', type: 'count', label: '# of Nearby Non-Golem Minions:', ifSkill: 'Summon Carrion Golem', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:NearbyNonGolemMinion', 'BASE', val, 'Config');
	} },
	{ var: 'carrionGolemEqualsChaosGolem', type: 'check', label: '# Carrion Golem = # Chaos Golem:', ifCond: 'CarrionEqualChaosGolem', ifSkill: 'Summon Chaos Golem', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CarrionEqualChaosGolem', 'FLAG', true, 'Config');
	} },
	{ var: 'chaosGolemEqualsStoneGolem', type: 'check', label: '# Chaos Golem = # Stone Golem:', ifCond: 'ChaosEqualStoneGolem', ifSkill: 'Summon Stone Golem', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ChaosEqualStoneGolem', 'FLAG', true, 'Config');
	} },
	{ var: 'stoneGolemEqualsCarrionGolem', type: 'check', label: '# Stone Golem = # Carrion Golem:', ifCond: 'StoneEqualCarrionGolem', ifSkill: 'Summon Carrion Golem', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:StoneEqualCarrionGolem', 'FLAG', true, 'Config');
	} },
	{ label: 'Clash Support:', ifSkill: 'Clash' },
	{ var: 'clashCondition', type: 'check', label: 'Enemy ^xE05030Life ^7% higher than Player?', ifSkill: 'Clash', tooltip: 'Does the Enemy have a higher percentage of ^xE05030Life ^7remaining than the player', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:EnemyHigherLifePercent', 'FLAG', true, 'Config');
	} },
	{ label: 'Cold Snap:', ifSkill: 'Cold Snap', includeTransfigured: true },
	{ var: 'ColdSnapBypassCD', type: 'check', label: 'Bypass CD?', ifSkill: 'Cold Snap', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('CooldownRecovery', 'OVERRIDE', 0, 'Config', { type: 'SkillName', skillName: 'Cold Snap', includeTransfigured: true });
	} },
	{ label: 'Consecrated Path of Endurance:', ifSkill: 'Consecrated Path of Endurance' },
	{ var: 'ConcPathBypassCD', type: 'check', label: 'Bypass CD?', ifSkill: 'Consecrated Path of Endurance', defaultState: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('CooldownRecovery', 'OVERRIDE', 0, 'Config', { type: 'SkillName', skillName: 'Consecrated Path of Endurance' });
	} },
	{ label: 'Drain Ailments:', ifSkill: 'Drain Ailments' },
	{ var: 'conditionAilmentConsumed', type: 'check', label: 'Consumed an Ailment?', ifSkill: 'Drain Ailments', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AilmentConsumed', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ label: 'Elemental Discharge:', ifSkill: 'Elemental Discharge' },
	{ var: 'conditionIgniteConsumed', type: 'check', label: 'Consumed Ignite', ifSkill: 'Elemental Discharge', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:IgniteConsumed', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionFreezeConsumed', type: 'check', label: 'Consumed Freeze', ifSkill: 'Elemental Discharge', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:FreezeConsumed', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionShockConsumed', type: 'check', label: 'Consumed Shock', ifSkill: 'Elemental Discharge', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ShockConsumed', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ label: 'Cruelty:', ifSkill: 'Cruelty' },
	{ var: 'overrideCruelty', type: 'count', label: 'Damage % (if not maximum):', ifSkill: 'Cruelty', tooltip: 'Cruelty is a buff provided by Cruelty Support which grants\nup to 40% more damage over time to the skills it supports.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Cruelty', 'OVERRIDE', Math.min(val, 40), 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ label: 'Cyclone:', ifSkill: ['Cyclone', 'Arctic Cyclone'] },
	{ var: 'cycloneElement', type: 'list', label: 'Cyclone Elemental Ground:', ifSkill: ['Cyclone', 'Arctic Cyclone'], tooltip: 'Cyclone has overlapped an Elemental Ground Surface and taken on its Element.', list: [{val: 'NONE',label: 'None'},{val: 'Cold',label: '^x3F6DB3Cold'},{val: 'Fire',label: '^xB97123Fire'},{val: 'Lightning',label: '^xADAA47Lightning'}], apply: (val, modList, enemyModList) => {
		if (val !== 'NONE') {
			modList.NewMod('Condition:Cyclone' + val, 'FLAG', true, 'Config');
		}
	} },
	{ label: 'Dark Pact:', ifSkill: 'Dark Pact' },
	{ var: 'darkPactSkeletonLife', type: 'count', label: 'Skeleton ^xE05030Life:', ifSkill: 'Dark Pact', tooltip: 'Sets the maximum ^xE05030Life ^7of the Skeleton that is being targeted.', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'skeletonLife', value: val }, 'Config', { type: 'SkillName', skillName: 'Dark Pact' });
	} },
	{ label: 'Demon Form:', ifSkill: 'Demon Form' },
	{ var: 'inDemonForm', type: 'check', label: 'Are you in Demon Form?', ifSkill: 'Demon Form', defaultState: true, tooltip: 'Players need a minimum of 2 ^xE05030Life ^7to enter Demon Form, so you cannot use it with Chaos Inoculation', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:DemonForm', 'FLAG', true, 'Config', { type: 'StatThreshold', stat: 'Life', threshold: 2 });
	} },
	{ var: 'demonFormStacks', type: 'count', label: 'Demonflame Stacks', ifSkill: 'Demon Form', defaultPlaceholderState: 10, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:DemonFlameStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'DemonForm' } );
	} },
	{ label: 'Imminent Doom:', ifSkillData: 'doomBlastOnCurseRemoved', ifFlag: 'ChoosesDoomBlastSource' },
	{ var: 'doomBlastSource', type: 'list', label: 'Doom Blast Trigger Source:', ifSkillData: 'doomBlastOnCurseRemoved', ifFlag: 'ChoosesDoomBlastSource', list: [{val: 'expiration',label: 'Curse Expiration'},{val: 'replacement',label: 'Curse Replacement'},{val: 'hexblast',label: 'Hexblast Replacement'}] },
	{ var: 'curseOverlaps', type: 'count', label: 'Curse overlaps:', ifSkillData: 'doomBlastOnCurseRemoved', ifFlag: 'UsesCurseOverlaps', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:CurseOverlaps', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ label: 'Embrace Madness:', ifSkill: 'Embrace Madness' },
	{ var: 'embraceMadnessActive', type: 'check', label: 'Is Embrace Madness active?', ifSkill: 'Embrace Madness', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AffectedByGloriousMadness', 'FLAG', true, 'Config');
	} },
	{ label: 'Eye of Winter:', ifSkill: 'Eye of Winter' },
	{ var: 'eyeOfWinterCold', type: 'check', label: 'Eye of Winter gained ^x3F6DB3Cold^7 Damage:', ifSkill: 'Eye of Winter', tooltip: 'Eye of Winter has passed over ^x3F6DB3Cold^7 Ground Effect or Orb.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:EyeOfWinterCold', 'FLAG', true, 'Config');
	} },
	{ var: 'eyeOfWinterFire', type: 'check', label: 'Eye of Winter gained ^xB97123Fire^7 Damage:', ifSkill: 'Eye of Winter', tooltip: 'Eye of Winter has passed over ^xB97123Fire^7 Ground Effect or Orb.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:EyeOfWinterFire', 'FLAG', true, 'Config');
	} },
	{ var: 'eyeOfWinterLightning', type: 'check', label: 'Eye of Winter gained ^xADAA47Lightning^7 Damage:', ifSkill: 'Eye of Winter', tooltip: 'Eye of Winter has passed over ^xADAA47Lightning^7 Ground Effect or Orb.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:EyeOfWinterLightning', 'FLAG', true, 'Config');
	} },
	{ var: 'touchedDebuffsCount', type: 'countAllowZero', label: 'Glorious Madness Stacks', ifOption: 'embraceMadnessActive', defaultState: 10, tooltip: 'Glorious Madness Stacks grants:\n\tEroding Touch: 6% inc Damage Taken per stack\n\tParalysing Touch: 6% reduced Action Speed per stack\n\tDiluting Touch: 9% reduced Flask charges gained and 9% reduced Flask Effect per stack\n\tWasting Touch: 9% reduced ^xE05030Life ^7and ^x88FFFFEnergy Shield ^7recovery rate per stack', apply: (val, modList, enemyModList) => {
		val = Math.min(val, 10);
		modList.NewMod('DamageTaken', 'INC', val * 6, val + ' Eroding Touch Stacks', { type: 'GlobalEffect', effectType: 'Debuff' }, { type: 'Condition', var: 'AffectedByGloriousMadness' });
		modList.NewMod('ActionSpeed', 'INC', -val * 6, val + ' Paralysing Touch Stacks', { type: 'GlobalEffect', effectType: 'Debuff' }, { type: 'Condition', var: 'AffectedByGloriousMadness' });
		modList.NewMod('FlaskChargesGained', 'INC', -val * 9, val + ' Diluting Touch Stacks', { type: 'GlobalEffect', effectType: 'Debuff' }, { type: 'Condition', var: 'AffectedByGloriousMadness' });
		modList.NewMod('FlaskEffect', 'INC', -val * 9, val + ' Diluting Touch Stacks', { type: 'GlobalEffect', effectType: 'Debuff' }, { type: 'Condition', var: 'AffectedByGloriousMadness' });
		modList.NewMod('LifeRecoveryRate', 'INC', -val * 9, val + ' Wasting Touch Stacks', { type: 'GlobalEffect', effectType: 'Debuff' }, { type: 'Condition', var: 'AffectedByGloriousMadness' });
		modList.NewMod('EnergyShieldRecoveryRate', 'INC', -val * 9, val + ' Wasting Touch Stacks', { type: 'GlobalEffect', effectType: 'Debuff' }, { type: 'Condition', var: 'AffectedByGloriousMadness' });
	} },
	{ label: 'Flame Wall:', ifSkill: 'Flame Wall' },
	{ var: 'flameWallAddedDamage', type: 'check', label: 'Projectile Travelled through?', ifSkill: 'Flame Wall', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:FlameWallAddedDamage', 'FLAG', true, 'Config');
	} },
	{ var: 'flameWallInfused', type: 'check', label: 'Lightning Infused?', ifOption: 'flameWallAddedDamage', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:FlameWallInfused', 'FLAG', true, 'Config', { type: 'Condition', var: 'FlameWallAddedDamage' });
	} },
	{ label: 'Flicker Strike:', ifSkill: 'Flicker Strike', includeTransfigured: true },
	{ var: 'FlickerStrikeBypassCD', type: 'check', label: 'Bypass CD?', ifSkill: 'Flicker Strike', includeTransfigured: true, defaultState: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('CooldownRecovery', 'OVERRIDE', 0, 'Config', { type: 'SkillName', skillName: 'Flicker Strike', includeTransfigured: true });
	} },
	{ var: 'elementalConfluxElement', type: 'list', label: 'Elemental Conflux Element:', ifSkill: 'Elemental Conflux', list: [{ val: 1, label: 'Average' }, { val: 2, label: 'Lightning' }, { val: 3, label: 'Cold' }, { val: 4, label: 'Fire' }], defaultIndex: 1, apply: (val, modList, enemyModList) => {
			let coldMultiplier = 0;
			let fireMultiplier = 0;
			let lightningMultiplier = 0;
			if (val === 1) {
				coldMultiplier = 3;
				fireMultiplier = 3;
				lightningMultiplier = 3;
			} else if (val === 2) {
				lightningMultiplier = 1;
			} else if (val === 3) {
				coldMultiplier = 1;
			} else if (val === 4) {
				fireMultiplier = 1;
			}
			modList.NewMod('Multiplier:ElementalConfluxLightningEffect', 'BASE', lightningMultiplier, 'Config',	{ type: 'GlobalEffect' });
			modList.NewMod('Multiplier:ElementalConfluxColdEffect', 'BASE', coldMultiplier, 'Config', { type: 'GlobalEffect' });
			modList.NewMod('Multiplier:ElementalConfluxFireEffect', 'BASE', fireMultiplier, 'Config', { type: 'GlobalEffect' });
		}
	},
	{ label: 'Fresh Meat:', ifSkill: 'Fresh Meat' },
	{ var: 'freshMeatBuffs', type: 'check', label: 'Is Fresh Meat active?', ifSkill: 'Fresh Meat', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:FreshMeatActive', 'FLAG', true, 'Config');
	} },
	{ label: 'Frost Shield:', ifSkill: 'Frost Shield' },
	{ var: 'frostShieldStages', type: 'count', label: 'Stages:', ifSkill: 'Frost Shield', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:FrostShieldStage', 'BASE', val, 'Config');
	} },
	{ label: 'Greater Harbinger of Time:', ifSkill: 'Summon Greater Harbinger of Time' },
	{ var: 'greaterHarbingerOfTimeSlipstream', type: 'check', label: 'Is Slipstream active?:', ifSkill: 'Summon Greater Harbinger of Time', tooltip: 'Greater Harbinger of Time Slipstream buff grants:\n10% increased Action Speed\nBuff affects the player and allies\nBuff has a base duration of 8s with a 10s Cooldown', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:GreaterHarbingerOfTime', 'FLAG', true, 'Config');
	} },
	{ label: 'Harbinger of Time:', ifSkill: 'Summon Harbinger of Time' },
	{ var: 'harbingerOfTimeSlipstream', type: 'check', label: 'Is Slipstream active?:', ifSkill: 'Summon Harbinger of Time', tooltip: 'Harbinger of Time Slipstream buff grants:\n10% increased Action Speed\nBuff affects the player, allies and enemies in a small radius\nBuff has a base duration of 8s with a 20s Cooldown', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HarbingerOfTime', 'FLAG', true, 'Config');
	} },
	{ label: 'Hex:', ifSkillFlag: 'hex', ifMult: 'MaxDoom' },
	{ var: 'multiplierHexDoom', type: 'count', label: 'Doom on Hex:', ifSkillFlag: 'hex', ifMult: 'MaxDoom', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:HexDoomStack', 'BASE', val, 'Config');
	} },
	{ label: 'Herald of Agony:', ifSkill: 'Herald of Agony' },
	{ var: 'heraldOfAgonyVirulenceStack', type: 'count', label: '# of Virulence Stacks:', ifSkill: 'Herald of Agony', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:VirulenceStack', 'BASE', val, 'Config');
	} },
	{ label: 'Herald of Ash:', ifSkill: 'Herald of Ash' },
	{ var: 'hoaOverkill', type: 'count', label: 'Overkill damage:', tooltip: "Herald of Ash's base ^xB97123Burning ^7damage is equal to 25% of Overkill damage.", ifSkill: 'Herald of Ash', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'hoaOverkill', value: val }, 'Config', { type: 'SkillName', skillName: 'Herald of Ash' });
	} },
	{ label: 'Ice Nova:', ifSkill: 'Ice Nova of Frostbolts' },
	{ var: 'iceNovaCastOnFrostbolt', type: 'check', label: 'Cast on Frostbolt?', ifSkill: 'Ice Nova of Frostbolts', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CastOnFrostbolt', 'FLAG', true, 'Config', { type: 'SkillName', skillName: 'Ice Nova of Frostbolts' });
	} },
	{ label: 'Incision Support:', ifSkill: 'Incision' },
	{ var: 'incisionConsumedRecently', type: 'count', label: '# of Incisions consumed recently:', ifSkill: 'Incision', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:IncisionConsumedRecently', 'BASE', val, 'Config');
	} },
	{ label: 'Inexorable Critical Support:', ifSkill: ['Inexorable Critical I', 'Inexorable Critical II'] },
	{ var: 'SecondsSinceInevitableCrit', type: 'count', label: '# of seconds since Inevitable Crit:', ifSkill: ['Inexorable Critical I', 'Inexorable Critical II'], defaultState: 10, tooltip: "Also implies you've crit recently if the value is 3s or below", apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:SecondsSinceInevitableCrit', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		if (val < 4) {
			modList.NewMod('Condition:CritRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
			modList.NewMod('Condition:SkillCritRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		}
	} },
	{ label: 'Infusion:', ifSkill: 'Infused Channelling' },
	{ var: 'infusedChannellingInfusion', type: 'check', label: 'Is Infusion active?', ifSkill: 'Infused Channelling', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:InfusionActive', 'FLAG', true, 'Config');
	} },
	{ label: 'Intensify:', ifSkill: ['Intensify', 'Crackling Lance', 'Pinpoint'] },
	{ var: 'intensifyIntensity', type: 'count', label: '# of Intensity:', ifSkill: ['Intensify', 'Crackling Lance', 'Pinpoint'], apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:Intensity', 'BASE', val, 'Config');
	} },
	{ label: 'Into the Breach:', ifSkill: 'Into the Breach' },
	{ var: 'purpleFlameStacks', type: 'count', label: 'Purple Flames collected:', tooltip: 'Number of Purple Flames of Chayula collected (max 10).', ifSkill: 'Into the Breach', defaultState: 10, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:PurpleFlamesCount', 'BASE', Math.min(val, 10), 'Config');
	} },
	{ label: 'Jagged Edge:', ifSkill: 'Jagged Edge' },
	{ var: 'jaggedEdgeShards', type: 'count', label: '# of Jagged Edge Shards:', ifSkill: 'Jagged Edge', tooltip: "Each Shard grants added Physical Damage with Melee Attacks, up to the skill's maximum number of Shards.", apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:JaggedEdgeShards', 'BASE', val, 'Config');
	} },
	{ label: 'Leylines:', ifSkill: 'Leylines' },
	{ var: 'onLeyline', type: 'check', label: 'Are you on a Leyline?', ifSkill: 'Leylines', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:OnLeyline', 'FLAG', true, 'Config');
	} },
	{ label: 'Link Skills:', ifSkill: ['Destructive Link', 'Flame Link', 'Intuitive Link', 'Protective Link', 'Soul Link', 'Vampiric Link'] },
	{ var: 'multiplierLinkedTargets', type: 'count', label: '# of linked Targets:', ifSkill: ['Destructive Link', 'Flame Link', 'Intuitive Link', 'Protective Link', 'Soul Link', 'Vampiric Link'], apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:LinkedTargets', 'BASE', val, 'Config');
	} },
	{ var: 'linkedToMinion', type: 'check', label: 'Linked To Minion?', ifSkill: ['Destructive Link', 'Flame Link', 'Intuitive Link', 'Protective Link', 'Soul Link', 'Vampiric Link'], ifFlag: 'Condition:CanLinkToMinions', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LinkedToMinion', 'FLAG', true, 'Config');
	} },
	{ var: 'linkedSourceRate', type: 'float', label: 'Source rate for Intuitive Link', ifSkill: 'Intuitive Link', apply: (val, modList, enemyModList) => {
		modList.NewMod('IntuitiveLinkSourceRate', 'BASE', val, 'Config');
	} },
	{ label: 'Manabond:', ifSkill: 'Manabond' },
	{ var: 'manabondMissingUnreservedManaPercentage', type: 'count', label: 'Missing Unreserved ^x7070FFMana^7 %:', tooltip: 'Ignores values outside the 0-100 range, defaults to 100% if not specified. \nA more realistic value would be to match your Arcane Cloak spend %.', ifSkill: 'Manabond', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'ManabondMissingUnreservedManaPercentage', value: Math.max(Math.min(val,100), 0) }, 'Config', { type: 'SkillName', skillName: 'Manabond' });
	} },
	{ label: 'Meat Shield:', ifSkill: 'Meat Shield' },
	{ var: 'meatShieldEnemyNearYou', type: 'check', label: 'Is the enemy near you?', ifSkill: 'Meat Shield', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:MeatShieldEnemyNearYou', 'FLAG', true, 'Config');
	} },
	{ label: 'Momentum:', ifSkill: 'Momentum' },
	{ var: 'momentumDamage', type: 'check', label: 'Moved 2m during Skill use?', ifSkill: 'Momentum', ifFlag: 'CanPerformSkillWhileMoving', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Moved2m', 'FLAG', true, 'Config');
	} },
	{ label: 'Stoicism:', ifSkill: ['Stoicism I', 'Stoicism II'] },
	{ var: 'stoicismSeconds', type: 'count', label: 'Seconds building Stoicism:', ifSkill: ['Stoicism I', 'Stoicism II'], tooltip: 'Seconds since last reset. Stoicism I: 1%/s (full 20s). Stoicism II: 2%/s (full 10s).', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsingStoicism', 'FLAG', true, 'Config');
		modList.NewMod('Multiplier:StoicismSeconds', 'BASE', Math.min(Math.max(val, 0), 20), 'Config');
		modList.NewMod('Multiplier:StoicismCap', 'BASE', 20, 'Config');
	} },
	{ label: 'Parry:', ifFlag: 'CanParry' },
	{ var: 'parryActive', type: 'check', label: 'Enemy has Parry Debuff', ifFlag: 'CanParry', tooltip: 'Parried enemies cannot Evade Attacks and take 50% more Attack Damage.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ParryActive', 'FLAG', true, 'Config', { type: 'Condition', var: 'CannotParry', neg: true });
	} },
	{ label: 'Perforate:', ifSkill: 'Perforate', includeTransfigured: true },
	{ var: 'perforateSpikeOverlap', type: 'count', label: '# of Overlapping Spikes:', tooltip: 'Affects the DPS of Perforate in Blood Stance.\nMaximum is limited by the number of Spikes of Perforate.', ifSkill: 'Perforate', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:PerforateSpikeOverlap', 'BASE', val, 'Config', { type: 'SkillName', skillName: 'Perforate', includeTransfigured: true });
	} },
	{ label: 'Physical Aegis:', ifSkill: 'Physical Aegis' },
	{ var: 'physicalAegisDepleted', type: 'check', label: 'Is Physical Aegis depleted?', ifSkill: 'Physical Aegis', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:PhysicalAegisDepleted', 'FLAG', true, 'Config');
	} },
	{ label: 'Predator:', ifSkill: 'Predator' },
	{ var: 'deathmarkDeathmarkActive', type: 'check', label: 'Is the enemy marked with Signal Prey?', ifSkill: 'Predator', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:EnemyHasDeathmark', 'FLAG', true, 'Config');
	} },
	{ label: 'Pride:', ifSkill: 'Pride' },
	{ var: 'prideEffect', type: 'list', label: 'Pride Aura Effect:', ifSkill: ['Pride', 'AzmeriDemonPhysicalDamageAura'], list: [{val: 'MIN',label: 'Initial effect'},{val: 'MAX',label: 'Maximum effect'}], apply: (val, modList, enemyModList) => {
		if (val === 'MAX') {
			modList.NewMod('Condition:PrideMaxEffect', 'FLAG', true, 'Config');
		}
	} },
	{ label: 'Rage Vortex:', ifSkill: 'Rage Vortex' },
	{ var: 'sacrificedRageCount', type: 'count', label: 'Amount of ^xFF9922Rage ^7Sacrificed (if not maximum):', ifSkill: 'Rage Vortex', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:RageSacrificedStacks', 'BASE', val, 'Config');
	} },
	{ label: 'Raise Spectre:', ifSkillFlag: 'spectre', includeTransfigured: true },
	{ var: 'raiseSpectreEnableBuffs', type: 'check', defaultState: true, label: 'Enable buffs:', ifSkillFlag: 'spectre', includeTransfigured: true, tooltip: 'Enable any buff skills that your spectres have.', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillType', skillType: SkillType.Buff }, { type: 'SkillName', skillName: 'Spectre', partialMatch: true, summonSkill: true });
	} },
	{ var: 'raiseSpectreEnableCurses', type: 'check', defaultState: true, label: 'Enable curses:', ifSkillFlag: 'spectre', includeTransfigured: true, tooltip: 'Enable any curse skills that your spectres have.', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillType', skillType: SkillType.AppliesCurse }, { type: 'SkillName', skillName: 'Spectre', partialMatch: true, summonSkill: true });
	} },
	{ var: 'conditionSummonedSpectreInPast8Sec', type: 'check', label: 'Summoned Spectre in past 8 Seconds?', ifCond: 'SummonedSpectreInPast8Sec', ifSkillFlag: 'spectre', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SummonedSpectreInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'raiseSpectreBladeVortexBladeCount', type: 'count', label: 'Blade Vortex blade count:', ifSkill: ['DemonModularBladeVortexSpectre','GhostPirateBladeVortexSpectre'], tooltip: 'Sets the blade count for Blade Vortex skills used by spectres.\nDefault is 1; maximum is 5.', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'dpsMultiplier', value: val }, 'Config', { type: 'SkillId', skillId: 'DemonModularBladeVortexSpectre' });
		modList.NewMod('SkillData', 'LIST', { key: 'dpsMultiplier', value: val }, 'Config', { type: 'SkillId', skillId: 'GhostPirateBladeVortexSpectre' });
	} },
	{ var: 'raiseSpectreKaomFireBeamTotemStage', type: 'count', label: 'Scorching Ray Totem stage count:', ifSkill: 'KaomFireBeamTotemSpectre', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:KaomFireBeamTotemStage', 'BASE', val, 'Config');
	} },
	{ var: 'raiseSpectreEnableSummonedUrsaRallyingCry', type: 'check', label: "Enable Summoned Ursa's Rallying Cry:", ifSkill: 'DropBearSummonedRallyingCry', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillId', skillId: 'DropBearSummonedRallyingCry' });
	} },
	{ var: 'raiseSpectreEnableSlashingHorrorEnrage', type: 'check', label: "Disable Slashing Horror's Enrage:", ifSkill: 'AzmeriDualStrikeDemonFireEnrage', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: false }, 'Config', { type: 'SkillId', skillId: 'AzmeriDualStrikeDemonFireEnrage' });
	} },
	{ var: 'raiseSpectreEnableSanguimancerDemonLowLife', type: 'check', label: 'Sanguimancer Demon not on Low Life:', ifSkill: 'ABTTAzmeriShepherdSpellDamage', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: false }, 'Config', { type: 'SkillId', skillId: 'ABTTAzmeriShepherdSpellDamage' });
	} },
	{ label: 'Raise Spiders:', ifSkill: 'Raise Spiders' },
	{ var: 'raiseSpidersSpiderCount', type: 'count', label: '# of Spiders:', ifSkill: 'Raise Spiders', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:RaisedSpider', 'BASE', Math.min(val, 20), 'Config');
	} },
	{ label: 'Raise Zombie:', ifSkill: 'Raise Zombie', includeTransfigured: true, ifCond: 'SummonedZombieInPast8Sec' },
	{ var: 'conditionSummonedZombieInPast8Sec', type: 'check', label: 'Summoned Zombie in past 8 Seconds?', ifCond: 'SummonedZombieInPast8Sec', ifSkill: 'Raise Zombie', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SummonedZombieInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'animateWeaponLingeringBlade', type: 'check', label: 'Are you animating Lingering Blades?', ifSkill: 'Animate Weapon', tooltip: 'Enables additional damage given to Lingering Blades\nThe exact weapon is unknown but should be similar to Glass Shank', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AnimatingLingeringBlades', 'FLAG', true, 'Config');
	} },
	{ label: 'Rising Tempest:', ifSkill: 'Rising Tempest' },
	{ var: 'risingTempestLightning', type: 'check', label: 'Lightning Skill used Recently:', ifSkill: 'Rising Tempest', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:DifferentElementalSkillUsedRecently', 'BASE', 1, 'Config');
	} },
	{ var: 'risingTempestCold', type: 'check', label: 'Cold Skill used Recently:', ifSkill: 'Rising Tempest', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:DifferentElementalSkillUsedRecently', 'BASE', 1, 'Config');
	} },
	{ var: 'risingTempestFire', type: 'check', label: 'Fire Skill used Recently:', ifSkill: 'Rising Tempest', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:DifferentElementalSkillUsedRecently', 'BASE', 1, 'Config');
	} },
	{ label: 'Scavenged Plating:', ifSkill: 'Scavenged Plating' },
	{ var: 'scavengedPlatingStacks', type: 'count', label: '# of Scavenged Plating Stacks:', ifSkill: 'Scavenged Plating', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ScavengedPlatingStacks', 'BASE', val, 'Config');
	} },
	{ label: 'Shrapnel Ballista:', ifSkill: 'Shrapnel Ballista', includeTransfigured: true },
	{ var: 'ShrapnelBallistaProjectileOverlap', type: 'count', label: '# of Shotgunning Projectiles:', tooltip: 'Maximum is limited by the number of Projectiles., default of 1, if Arrow nova then default of maximum projectiles', ifSkill: 'Shrapnel Ballista', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'ShrapnelBallistaProjectileOverlap', value: val }, 'Config', { type: 'SkillName', skillName: 'Shrapnel Ballista', includeTransfigured: true });
	} },
	{ label: 'Sigil of Power:', ifSkill: 'Sigil of Power' },
	{ var: 'sigilOfPowerStages', type: 'countAllowZero', label: 'Stages:', ifSkill: 'Sigil of Power', defaultPlaceholderState: 1, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:SigilOfPowerStage', 'BASE', val, 'Config');
	} },
	{ label: 'Siphoning Trap:', ifSkill: 'Siphoning Trap' },
	{ var: 'siphoningTrapAffectedEnemies', type: 'count', label: '# of Enemies affected:', ifSkill: 'Siphoning Trap', tooltip: 'Sets the number of enemies affected by Siphoning Trap.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:EnemyAffectedBySiphoningTrap', 'BASE', val, 'Config');
		modList.NewMod('Condition:SiphoningTrapSiphoning', 'FLAG', true, 'Config');
	} },
	{ label: 'Spearfield:', ifSkill: 'Spearfield' },
	{ var: 'conditionOldSpear', type: 'check', label: 'Spear older than 0.5s?', ifSkill: 'Spearfield', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SpearOlderThanHalfSecond', 'FLAG', true, 'Config');
	} },
	{ label: 'Spectral Wolf:', ifSkill: 'Summon Spectral Wolf' },
	{ var: 'configSpectralWolfCount', type: 'count', label: '# of Active Spectral Wolves:', ifSkill: 'Summon Spectral Wolf', tooltip: 'Sets the number of active Spectral Wolves.\nThe maximum number of Spectral Wolves is 10.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:SpectralWolfCount', 'BASE', Math.min(val, 10), 'Config');
	} },
	{ label: 'Spiraling Conspiracy:', ifSkill: 'Spiraling Conspiracy' },
	{ var: 'configMistRavenCount', type: 'count', label: '# of Active Mist Ravens:', ifSkill: 'Spiraling Conspiracy', tooltip: 'Sets the number of active Spiraling Conspiracy.\nThe maximum number of Spiraling Conspiracy is 30.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:MistRavenCount', 'BASE', Math.min(val, 30), 'Config');
	} },
	{ label: 'Stance Skills:', ifSkill: ['Blood and Sand', 'Flesh and Stone', 'Lacerate', 'Bladestorm', 'Perforate', 'Perforate of Duality'] },
	{ var: 'bloodSandStance', type: 'list', label: 'Stance:', ifSkill: ['Blood and Sand', 'Flesh and Stone', 'Lacerate', 'Bladestorm', 'Perforate', 'Perforate of Duality'], list: [{val: 'BLOOD',label: 'Blood Stance'},{val: 'SAND',label: 'Sand Stance'}], apply: (val, modList, enemyModList) => {
		if (val === 'SAND') {
			modList.NewMod('Condition:SandStance', 'FLAG', true, 'Config');
		}
	} },
	{ var: 'changedStance', type: 'check', label: 'Changed Stance recently?', ifCond: 'ChangedStanceRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ChangedStanceRecently', 'FLAG', true, 'Config');
	} },
	{ label: 'Steel Skills:', ifSkill: ['Splitting Steel of Ammunition', 'Shattering Steel of Ammunition', 'Lancing Steel', 'Shrapnel Ballista of Steel'] },
	{ var: 'shardsConsumed', type: 'count', label: 'Steel Shards consumed:', ifSkill: ['Splitting Steel of Ammunition', 'Shattering Steel of Ammunition', 'Lancing Steel', 'Shrapnel Ballista of Steel'], apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:SteelShardConsumed', 'BASE', Math.min(val, 12), 'Config');
	} },
	{ var: 'steelWards', type: 'count', label: 'Steel Wards:', ifSkill: 'Shattering Steel of Ammunition', tooltip: 'Steel Wards are gained from using Shattering Steel of Ammunition with at least 2 Steel Shards.\nYou can have up to 6 Steel Wards, and each grants +8% chance to Block Projectile Attack Damage.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:SteelWardCount', 'BASE', val, 'Config');
	} },
	{ label: 'Storm Rain:', ifSkill: 'Storm Rain' },
	{ var: 'stormRainBeamOverlap', type: 'count', label: '# of Overlapping Beams:', ifSkill: 'Storm Rain', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'beamOverlapMultiplier', value: val }, 'Config', { type: 'SkillName', skillName: 'Storm Rain' });
	} },
	{ label: 'Storm Rain of the Conduit:', ifSkill: 'Storm Rain of the Conduit' },
	{ var: 'stormRainActiveArrows', type: 'count', label: '# of Active Arrows:', ifSkill: 'Storm Rain of the Conduit', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'activeArrowMultiplier', value: val }, 'Config', { type: 'SkillName', skillName: 'Storm Rain of the Conduit' });
	} },
	{ label: 'Summon Companion:', ifSkillFlag: 'summonBeast', includeTransfigured: true },
	{ var: 'summonCompanionEnableBuffs', type: 'check', defaultState: true, label: 'Enable buffs:', ifSkillFlag: 'summonBeast', includeTransfigured: true, tooltip: 'Enable any buff skills that your Companions have.', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillType', skillType: SkillType.Buff }, { type: 'SkillName', skillName: 'Companion', partialMatch: true, summonSkill: true });
	} },
	{ var: 'summonCompanionEnableCurses', type: 'check', defaultState: true, label: 'Enable curses:', ifSkillFlag: 'summonBeast', includeTransfigured: true, tooltip: 'Enable any curse skills that your Companions have.', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillType', skillType: SkillType.AppliesCurse }, { type: 'SkillName', skillName: 'Companion', partialMatch: true, summonSkill: true });
	} },
	{ label: 'Summon Elemental Relic:', ifSkill: 'Summon Elemental Relic' },
	{ var: 'summonElementalRelicEnableAngerAura', type: 'check', defaultState: true, label: 'Enable Anger Aura:', ifSkill: 'Summon Elemental Relic', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillId', skillId: 'Anger' }, { type: 'SkillName', skillName: 'Summon Elemental Relic', summonSkill: true });
	} },
	{ var: 'summonElementalRelicEnableHatredAura', type: 'check', defaultState: true, label: 'Enable Hatred Aura:', ifSkill: 'Summon Elemental Relic', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillId', skillId: 'Hatred' }, { type: 'SkillName', skillName: 'Summon Elemental Relic', summonSkill: true });
	} },
	{ var: 'summonElementalRelicEnableWrathAura', type: 'check', defaultState: true, label: 'Enable Wrath Aura:', ifSkill: 'Summon Elemental Relic', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillId', skillId: 'Wrath' }, { type: 'SkillName', skillName: 'Summon Elemental Relic', summonSkill: true });
	} },
	{ label: 'Summon Holy Relic:', ifSkill: 'Summon Holy Relic' },
	{ var: 'summonHolyRelicEnableHolyRelicBoon', type: 'check', label: "Enable Holy Relic's Boon Aura:", ifSkill: 'Summon Holy Relic', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HolyRelicBoonActive', 'FLAG', true, 'Config');
	} },
	{ label: 'Summon Lightning Golem:', ifSkill: 'Summon Lightning Golem', includeTransfigured: true },
	{ var: 'summonLightningGolemEnableWrath', type: 'check', label: 'Enable Wrath Aura:', ifSkill: 'Summon Lightning Golem', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillId', skillId: 'LightningGolemWrath' });
	} },
	{ label: 'Summon Reaper:', ifSkill: 'Summon Reaper', includeTransfigured: true },
	{ var: 'summonReaperConsumeRecently', type: 'check', label: 'Reaper Consumed recently?', ifSkill: 'Summon Reaper', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'enable', value: true }, 'Config', { type: 'SkillId', skillId: 'ReaperConsumeMinionForBuff' });
	} },
	{ label: 'Thirst for Blood:', ifSkill: 'Thirst for Blood' },
	{ var: 'nearbyBleedingEnemies', type: 'count', label: '# of Nearby Bleeding Enemies:', ifSkill: 'Thirst for Blood', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:NearbyBleedingEnemies', 'BASE', val, 'Config' );
	} },
	{ label: 'Tornado Shot:', ifSkill: 'Tornado Shot' },
	{ var: 'tornadoShotSecondaryHitChance', type: 'count', label: '% chance for second proj to hit:', tooltip: 'Override to the percent chance for the secondary projectiles to hit, default of 60% or 80% with helm enchant. (20% per secondary projectile)', ifSkill: 'Tornado Shot', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'tornadoShotSecondaryHitChance', value: val }, 'Config', { type: 'SkillName', skillName: 'Tornado Shot' });
	} },
	{ label: 'Pustules:', ifMult: 'PustuleGrowth' },
	{ var: 'pustuleDamageTaken', type: 'count', label: 'Pustule Damage Taken %:', ifMult: 'PustuleGrowth', tooltip: 'Enter the percentage of the Poison damage done to each pustule to scale the explosion bonuses.\nMaximum bonuses at 100%. Leave blank or enter 0 for no bonus.', apply: (val, modList) => {
		modList.NewMod('Multiplier:PustuleGrowth', 'BASE', Math.min(Math.max(val, 0), 100), 'Config');
	} },
	{ label: 'Toxic Rain:', ifSkill: 'Toxic Rain', includeTransfigured: true },
	{ var: 'toxicRainPodOverlap', type: 'count', label: '# of Overlapping Pods:', tooltip: 'Maximum is limited by the number of Projectiles.', ifSkill: 'Toxic Rain', includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'podOverlapMultiplier', value: val }, 'Config', { type: 'SkillName', skillName: 'Toxic Rain', includeTransfigured: true });
	} },
	{ label: 'Trauma:', ifFlag: 'HasTrauma' },
	{ var: 'traumaStacks', type: 'count', label: '# of Trauma Stacks:', ifFlag: 'HasTrauma', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:TraumaStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ label: 'Trinity:', ifSkill: 'Trinity' },
	{ var: 'configResonanceCount', type: 'count', label: 'Total Resonance Count:', ifSkill: 'Trinity', tooltip: 'Sets the total Resonance Count.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ResonanceCount', 'BASE', Math.max(Math.min(val, 300), 0), 'Config');
	} },
	{ label: 'Twister:', ifSkill: 'Twister' },
	{ var: 'twisterCold', type: 'check', label: 'Twister gained ^x3F6DB3Cold^7 Element:', ifSkill: 'Twister', tooltip: 'Twister has passed over ^x3F6DB3Cold^7 Ground or consumed a ^x3F6DB3Cold^7 Whirlwind.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TwisterCold', 'FLAG', true, 'Config');
	} },
	{ var: 'twisterFire', type: 'check', label: 'Twister gained ^xB97123Fire^7 Element:', ifSkill: 'Twister', tooltip: 'Twister has passed over ^xB97123Fire^7 Ground or consumed a ^xB97123Fire^7 Whirlwind.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TwisterFire', 'FLAG', true, 'Config');
	} },
	{ var: 'twisterLightning', type: 'check', label: 'Twister gained ^xADAA47Lightning^7 Element:', ifSkill: 'Twister', tooltip: 'Twister has passed over ^xADAA47Lightning^7 Ground or consumed a ^xADAA47Lightning^7 Whirlwind.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TwisterLightning', 'FLAG', true, 'Config');
	} },
	{ label: 'Unhinge:', ifSkill: 'Unhinge' },
	{ var: 'conditionInsane', type: 'check', label: 'Are you Insane?', ifCond: 'Insane', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Insane', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionUnravelling', type: 'list', label: "Acolyte's Unravelling:", ifFlag: 'Unravelling', tooltip: 'While affected by Unravelling, your ^xD02090Chaos^7 Damage randomly either also contributes to ^x3F6DB3Freeze^7 buildup,\n^xB97123Ignite^7 chance and magnitude, or ^xADAA47Shock^7 chance - changing which it contributes to every two seconds. ',
	list: [
		{val: 'Cold',label: 'Unravelling Frost'},
		{val: 'Fire',label: 'Unravelling Flame'},
		{val: 'Lightning',label: 'Unravelling Bolt'},
	], apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:' + val + 'Unravel', 'FLAG', true, 'Config');
	} },
	{ label: 'Vigilant Strike:', ifSkill: 'Vigilant Strike' },
	{ var: 'VigilantStrikeBypassCD', type: 'check', label: 'Bypass CD?', ifSkill: 'Vigilant Strike', defaultState: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('CooldownRecovery', 'OVERRIDE', 0, 'Config', { type: 'SkillName', skillName: 'Vigilant Strike' });
	} },
	{ label: 'Voltaxic Burst:', ifSkill: 'Voltaxic Burst' },
	{ var: 'voltaxicBurstSpellsQueued', type: 'count', label: '# of Casts currently waiting:', ifSkill: 'Voltaxic Burst', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:WhirlwindStages', 'BASE', val, 'Config');
	} },
	{ label: 'Vortex:', ifSkill: 'Vortex of Projection' },
	{ var: 'vortexCastOnFrostbolt', type: 'check', label: 'Cast on Frostbolt?', ifSkill: 'Vortex of Projection', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CastOnFrostbolt', 'FLAG', true, 'Config', { type: 'SkillName', skillName: 'Vortex of Projection' });
	} },
	{ var: 'monsterPower', type: 'count', label: 'Monster Power:', ifFlag: 'UsesMonsterPower', defaultPlaceholderState: 20, tooltip: "Some Skills scale with the Power of the enemies involved.\nPower is assumed to be 20, the Power of a Unique enemy, but you can override it here.\n\tEach enemy's Power is its base Power multiplied by a rarity coefficient\n\tBase Power is usually between 0.5 and 3, depending on how strong the monster is\n\tThe rarity coefficient is 1, 2 or 5 for Normal, Magic or Rare enemies\n\tUnique enemies always have 20 Power\n\nThe total Power of a full pack is usually also around 15 to 20, but only if you hit every monster in it.", apply: (val, modList, enemyModList) => {
		modList.NewMod('MonsterPower', 'OVERRIDE', val, 'Config');
	} },
	{ var: 'multiplierCharmChargesUsedPerSecond', type: 'float', label: 'Charm Charges used per second:', ifSkill: 'Cast on Charm Use', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:CharmChargesUsedPerSecond', 'BASE', val, 'Config');
	} },
	{ label: 'Warcry Skills:', ifFlag: 'UsesWarcryPower' },
	{ var: 'multiplierWarcryPower', type: 'count', label: 'Warcry Power:', ifFlag: 'UsesWarcryPower', tooltip: 'Power determines how strong your Warcry buffs will be, and is based on the total strength of nearby enemies.\nPower is assumed to be 20 if your target is a Boss, but you can override it here if necessary.\n\tEach Normal enemy grants 1 Power\n\tEach Magic enemy grants 2 Power\n\tEach Rare enemy grants 10 Power\n\tEach Unique enemy grants 20 Power', apply: (val, modList, enemyModList) => {
		modList.NewMod('WarcryPower', 'OVERRIDE', val, 'Config');
	} },
	{ label: 'Whirlwind Stages:', ifSkill: ['Whirlwind Lance', 'Whirling Slash'] },
	{ var: 'whirlwindStages', type: 'count', label: '# of Whirlwind Stages:', ifSkill: ['Whirlwind Lance', 'Whirling Slash'], apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:WhirlwindStageAfterFirst', 'BASE', Math.min(val - 1, 3), 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Multiplier:WhirlwindStages', 'BASE', Math.min(val, 4), 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ label: 'Whirlwind Buffs:', ifSkill: ['Whirlwind Lance', 'Whirling Slash'] },
	{ var: 'whirlwindBuffCold', type: 'check', label: 'Whirlwind gained ^x3F6DB3Cold^7 Element:', ifSkill: ['Whirlwind Lance', 'Whirling Slash'], tooltip: 'Whirlwind has passed over ^x3F6DB3Cold^7 Ground.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:WhirlwindBuffCold', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		enemyModList.NewMod('Condition:Chilled', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'whirlwindBuffFire', type: 'check', label: 'Whirlwind gained ^xB97123Fire^7 Element:', ifSkill: ['Whirlwind Lance', 'Whirling Slash'], tooltip: 'Whirlwind has passed over ^xB97123Fire^7 Ground.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:WhirlwindBuffFire', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		enemyModList.NewMod('Condition:Ignited', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'whirlwindBuffLightning', type: 'check', label: 'Whirlwind gained ^xADAA47Lightning^7 Element:', ifSkill: ['Whirlwind Lance', 'Whirling Slash'], tooltip: 'Whirlwind has passed over ^xADAA47Lightning^7 Ground.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:WhirlwindBuffLightning', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		enemyModList.NewMod('Condition:Shocked', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ label: 'Wind Dancer:', ifSkill: 'Wind Dancer' },
	{ var: 'windDancerStacks', type: 'countAllowZero', label: '# of Wind Dancer Stacks:', ifSkill: 'Wind Dancer', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:WindDancerStacks', 'BASE', val, 'Config');
	} },
	{ var: 'conditionEmpowered', type: 'check', label: 'Is the skill Empowered?', ifCond: 'Empowered', tooltip: 'Skills can be temporarily Empowered by certain buff skills.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Empowered', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierWoCExpiredDuration', type: 'count', label: '% Wave of Conviction duration expired:', ifMod: 'WaveOfConvictionDurationDotMulti', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:WoCDurationExpired', 'BASE', Math.min(val, 100), 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'absolutionSkillDamageCountedOnce', type: 'check', label: 'Absolution: Count skill damage once', ifSkill: 'Absolution', includeTransfigured: true, tooltip: 'Your Absolution Skill Damage will not be scaled with Count setting.\nBy default it multiplies both minion count and skill hit count which leads to incorrect\nTotal DPS calculation since Absolution cannot inherently shotgun.\nDo not enable if you use Spell Totem support, Spell Cascade support or similar supports', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AbsolutionSkillDamageCountedOnce', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ label: 'Molten Shell:', ifSkill: 'Molten Shell' },
	{ var: 'MoltenShellDamageMitigated', type: 'count', label: 'Damage mitigated:', tooltip: 'Molten Shell reflects damage to the enemy,\nbased on the amount of damage it has mitigated.', ifSkill: 'Molten Shell', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'MoltenShellDamageMitigated', value: val }, 'Config', { type: 'SkillName', skillName: 'Molten Shell' });
	} },
	{ label: 'Vaal Molten Shell:', ifSkill: 'Vaal Molten Shell' },
	{ var: 'VaalMoltenShellDamageMitigated', type: 'count', label: 'Damage mitigated:', tooltip: 'Vaal Molten Shell reflects damage to the enemy,\nbased on the amount of damage it has mitigated in the last second.', ifSkill: 'Vaal Molten Shell', apply: (val, modList, enemyModList) => {
		modList.NewMod('SkillData', 'LIST', { key: 'VaalMoltenShellDamageMitigated', value: val }, 'Config', { type: 'SkillName', skillName: 'Molten Shell' });
	} },
	{ label: 'Multi-part area skills:', ifSkill: ['Seismic Trap', 'Lightning Spire Trap', 'Explosive Trap'], includeTransfigured: true },
	{ var: 'enemySizePreset', type: 'list', label: 'Enemy size preset:', ifSkill: ['Seismic Trap', 'Lightning Spire Trap', 'Explosive Trap'], includeTransfigured: true, defaultIndex: 2, tooltip: "Configure the radius of an enemy hitbox which is used in calculating some area multi-hitting (shotgunning) effects.\n\nSmall sets the radius to 2.\n\tMost monsters and the players' character are this size.\nMedium sets the radius to 3.\n\tThis is the size of most humanoid bosses (i.e. The Maven; The Shaper; Izaro)\nLarge sets the radius to 5.\n\tThis is the size of some larger bosses (i.e. King Kaom; Vaal Oversoul)\nHuge sets the radius to 11.\n\tThis is the size of some of the largest bosses (i.e. Nucleus of the Maven; Tsoagoth, The Brine King)", list: [{val: 'Small',label: 'Small'},{val: 'Medium',label: 'Medium'},{val: 'Large',label: 'Large'},{val: 'Huge',label: 'Huge'}], apply: (val, modList, enemyModList, build) => {
		if (val === 'Small') {
			build.configTab.varControls['enemyRadius'].SetPlaceholder(2, false);
			modList.NewMod('EnemyRadius', 'BASE', 2, 'Config');
		} else if (val === 'Medium') {
			build.configTab.varControls['enemyRadius'].SetPlaceholder(3, false);
			modList.NewMod('EnemyRadius', 'BASE', 3, 'Config');
		} else if (val === 'Large') {
			build.configTab.varControls['enemyRadius'].SetPlaceholder(5, false);
			modList.NewMod('EnemyRadius', 'BASE', 5, 'Config');
		} else if (val === 'Huge') {
			build.configTab.varControls['enemyRadius'].SetPlaceholder(11, false);
			modList.NewMod('EnemyRadius', 'BASE', 11, 'Config');
		}
	} },
	{ var: 'enemyRadius', type: 'countAllowZero', label: 'Enemy radius:', ifSkill: ['Seismic Trap', 'Lightning Spire Trap', 'Explosive Trap'], includeTransfigured: true, tooltip: 'Configure the radius of an enemy hitbox to calculate some area overlapping (shotgunning) effects.', apply: (val, modList, enemyModList) => {
		modList.NewMod('EnemyRadius', 'OVERRIDE', Math.max(val, 1), 'Config');
	} },
	{ var: 'TotalSpectreLife', type: 'countAllowZero', label: 'Total Spectre Life override:', ifMod: 'TakenFromSpectresBeforeYou', tooltip: 'Overrides the automatically calculated total Life of your damageable Spectres that can be taken before yours', apply: (val, modList, enemyModList) => {
		modList.NewMod('TotalSpectreLife', 'OVERRIDE', val, 'Config');
	} },
	{ var: 'TotalTotemLife', type: 'countAllowZero', label: 'Total Totem Life:', ifOption: 'conditionHaveTotem', ifMod: 'TakenFromTotemsBeforeYou', tooltip: 'The total life of your Totems (excluding Vaal Rejuvenation Totem) that can be taken before yours (used by totem mastery)', apply: (val, modList, enemyModList) => {
		modList.NewMod('TotalTotemLife', 'BASE', val, 'Config');
	} },
	{ var: 'TotalRadianceSentinelLife', type: 'countAllowZero', label: 'Total life pool of Sentinel of Radiance', ifMod: 'takenFromRadianceSentinelBeforeYou', apply: (val, modList, enemyModList) => {
		modList.NewMod('TotalRadianceSentinelLife', 'BASE', val, 'Config');
	} },
	{ var: 'TotalVaalRejuvenationTotemLife', type: 'countAllowZero', label: 'Total Vaal Rejuvenation Totem Life:', ifSkill: ['Vaal Rejuvenation Totem'], ifMod: 'takenFromVaalRejuvenationTotemsBeforeYou', tooltip: 'The total life of your Vaal Rejuvenation Totems that can be taken before yours', apply: (val, modList, enemyModList) => {
		modList.NewMod('TotalVaalRejuvenationTotemLife', 'BASE', val, 'Config');
	} },
	{ var: 'TotalCompanionLife', type: 'countAllowZero', label: 'Total Companion Life override:', ifMod: ['TakenFromCompanionBeforeYou', 'TakenFromCompanionBeforeYouFromDeflected'], tooltip: "Overrides the automatically calculated total Life of your damageable Companions\nthat can be taken before yours (e.g. Starkonja's Head, Loyalty)", apply: (val, modList, enemyModList) => {
		modList.NewMod('TotalCompanionLife', 'OVERRIDE', val, 'Config');
	} },
	// Section: Combat options
	{ section: 'When In Combat', col: 1 },
	{ var: 'usePowerCharges', type: 'check', label: 'Do you use Power Charges?', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsePowerCharges', 'FLAG', true, 'Config');
	} },
	{ var: 'overridePowerCharges', type: 'count', label: '# of Power Charges (if not maximum):', ifOption: 'usePowerCharges', apply: (val, modList, enemyModList) => {
		modList.NewMod('PowerCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'useFrenzyCharges', type: 'check', label: 'Do you use Frenzy Charges?', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UseFrenzyCharges', 'FLAG', true, 'Config');
	} },
	{ var: 'overrideFrenzyCharges', type: 'count', label: '# of Frenzy Charges (if not maximum):', ifOption: 'useFrenzyCharges', apply: (val, modList, enemyModList) => {
		modList.NewMod('FrenzyCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'useEnduranceCharges', type: 'check', label: 'Do you use Endurance Charges?', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UseEnduranceCharges', 'FLAG', true, 'Config');
	} },
	{ var: 'overrideEnduranceCharges', type: 'count', label: '# of Endurance Charges (if not maximum):', ifOption: 'useEnduranceCharges', apply: (val, modList, enemyModList) => {
		modList.NewMod('EnduranceCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'useSiphoningCharges', type: 'check', label: 'Do you use Siphoning Charges?', ifMult: 'SiphoningCharge', apply: (val, modList, enemyModList) => {
		modList.NewMod('UseSiphoningCharges', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'overrideSiphoningCharges', type: 'count', label: '# of Siphoning Charges (if not maximum):', ifOption: 'useSiphoningCharges', apply: (val, modList, enemyModList) => {
		modList.NewMod('SiphoningCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierSacrificialFlame', type: 'count', label: '# of Sacrificial Flames:', ifMult: 'SacrificialFlame', tooltip: 'Infernal Step grants a Sacrificial Flame each time it is used.', defaultPlaceholderState: 3, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:SacrificialFlame', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierLeviathanScale', type: 'countAllowZero', label: '# of Leviathan Scales:', ifMult: 'LeviathanScale', defaultPlaceholderState: 10, tooltip: 'Each Leviathan Scale grants:\n\t4% more Armour\n\t+25% of Armour also applies to Lightning Damage\nScales never expire, but one is lost each time you are Stunned. Maximum 10.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:LeviathanScale', 'BASE', val, 'Config');
	} },
	{ var: 'multiplierDarkWhisper', type: 'countAllowZero', label: '# of Dark Whispers:', ifFlag: 'Condition:CanGainDarkWhispers', defaultPlaceholderState: 10, tooltip: 'Curses you inflict have 4% increased Magnitudes for each Dark Whisper you have. Maximum 10.\nDark Whispers last for 8 seconds, and are refreshed whenever you gain more.', apply: (val, modList, enemyModList) => {
		modList.NewMod('CurseEffect', 'INC', 4 * Math.min(val, 10), 'Dark Whispers', { type: 'Condition', var: 'CanGainDarkWhispers' });
	} },
	{ var: 'useChallengerCharges', type: 'check', label: 'Do you use Challenger Charges?', ifMult: 'ChallengerCharge', apply: (val, modList, enemyModList) => {
		modList.NewMod('UseChallengerCharges', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'overrideChallengerCharges', type: 'count', label: '# of Challenger Charges (if not maximum):', ifOption: 'useChallengerCharges', apply: (val, modList, enemyModList) => {
		modList.NewMod('ChallengerCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'useBlitzCharges', type: 'check', label: 'Do you use Blitz Charges?', ifMult: 'BlitzCharge', apply: (val, modList, enemyModList) => {
		modList.NewMod('UseBlitzCharges', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'overrideBlitzCharges', type: 'count', label: '# of Blitz Charges (if not maximum):', ifOption: 'useBlitzCharges', apply: (val, modList, enemyModList) => {
		modList.NewMod('BlitzCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'overrideInspirationCharges', type: 'countAllowZero', label: '# of Inspiration Charges (if not maximum):', ifMult: 'InspirationCharge', apply: (val, modList, enemyModList) => {
		modList.NewMod('InspirationCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'useGhostShrouds', legacy: true, type: 'check', label: 'Do you use Ghost Shrouds?', ifMult: 'GhostShroud', apply: (val, modList, enemyModList) => {
		modList.NewMod('UseGhostShrouds', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'overrideGhostShrouds', type: 'count', label: '# of Ghost Shrouds (if not maximum):', ifOption: 'useGhostShrouds', apply: (val, modList, enemyModList) => {
		modList.NewMod('GhostShrouds', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'configBossFaceBroken', type: 'count', label: "# of Boss's Faces Broken:", ifMult: 'BossFaceBroken', tooltip: "Boss's Face Broken refers to unique bosses defeated in the campaign that have a skull marker on the World Screen. Rare monster encounters with the skull marker do not count.", apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:BossFaceBroken', 'BASE', val, 'Config');
	} },
	{ var: 'waitForMaxSeals', type: 'check', label: 'Do you wait for Max Seals?', ifFlag: 'HasSeals', apply: (val, modList, enemyModList) => {
		modList.NewMod('UseMaxUnleash', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'repeatMode', type: 'list', label: 'Repeat Mode:', ifCond: 'alwaysFinalRepeat', list: [
		{val: 'NONE',label: 'None'},
		{val: 'AVERAGE',label: 'Average'},
		{val: 'FINAL',label: 'Final only'},
		{val: 'FINAL_DPS',label: 'Final (all hits use final)'}
	], defaultIndex: 2, apply: (val, modList, enemyModList) => {
		if (val === 'AVERAGE') {
			modList.NewMod('Condition:averageRepeat', 'FLAG', true, 'Config');
			modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:averageRepeat', 'FLAG', true, 'Config') });
		} else if (val === 'FINAL' || val === 'FINAL_DPS') {
			modList.NewMod('Condition:alwaysFinalRepeat', 'FLAG', true, 'Config');
			modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:alwaysFinalRepeat', 'FLAG', true, 'Config') });
		}
	} },
	{ var: 'ruthlessSupportMode', type: 'list', label: 'Ruthless Support Mode:', ifSkill: 'Ruthless', tooltip: 'Controls how the hit/ailment effect of Ruthless Support is calculated:\n\tAverage: damage is based on the average application\n\tMax Effect: damage is based on maximum effect', list: [{val: 'AVERAGE',label: 'Average'},{val: 'MAX',label: 'Max Effect'}] },
	{ var: 'ChanceToIgnoreEnemyPhysicalDamageReductionMode', type: 'list', label: 'Chance To Ignore PDR Mode:', ifMod: 'ChanceToIgnoreEnemyPhysicalDamageReduction', tooltip: 'Controls how the chance on hit to ignore enemy physical damage reduction is calculated:\n\tMinimum: never ignores unless chance is at least 100%\n\tAverage: damage is based on the average application\n\tMax Effect: always ignores if you have any chance', list: [{val: 'MIN',label: 'Minimum'},{val: 'AVERAGE',label: 'Average'},{val: 'MAX',label: 'Max Effect'}], defaultIndex: 2 },
	{ var: 'conditionSprinting', type: 'check', label: 'Are you Sprinting?', ifFlag: 'Condition:CanSprint', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Sprinting', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CanSprint' });
	} },
	{ var: 'overrideBloodCharges', type: 'countAllowZero', label: '# of Blood Charges (if not maximum):', ifMult: 'BloodCharge', apply: (val, modList, enemyModList) => {
		modList.NewMod('BloodCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'overrideSpiritCharges', type: 'countAllowZero', label: '# of Spirit Charges:', ifMult: 'SpiritCharge', apply: (val, modList, enemyModList) => {
		modList.NewMod('SpiritCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'minionsUsePowerCharges', type: 'check', label: 'Do your Minions use Power Charges?', ifFlag: 'haveMinion', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('UsePowerCharges', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }) }, 'Config');
	} },
	{ var: 'minionsUseFrenzyCharges', type: 'check', label: 'Do your Minions use Frenzy Charges?', ifFlag: 'haveMinion', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('UseFrenzyCharges', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }) }, 'Config');
	} },
	{ var: 'minionsUseEnduranceCharges', type: 'check', label: 'Do your Minions use Endur. Charges?', ifFlag: 'haveMinion', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('UseEnduranceCharges', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }) }, 'Config');
	} },
	{ var: 'minionsOverridePowerCharges', type: 'count', label: '# of Power Charges (if not maximum):', ifFlag: 'haveMinion', ifOption: 'minionsUsePowerCharges', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('PowerCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' }) }, 'Config');
	} },
	{ var: 'minionsOverrideFrenzyCharges', type: 'count', label: '# of Frenzy Charges (if not maximum):', ifFlag: 'haveMinion', ifOption: 'minionsUseFrenzyCharges', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('FrenzyCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' }) }, 'Config');
	} },
	{ var: 'minionsOverrideEnduranceCharges', type: 'count', label: '# of Endurance Charges (if not maximum):', ifFlag: 'haveMinion', ifOption: 'minionsUseEnduranceCharges', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('EnduranceCharges', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' }) }, 'Config');
	} },
	{ var: 'multiplierRampage', type: 'count', label: '# of Rampage Kills:', ifFlag: 'Condition:Rampage', tooltip: 'Rampage grants the following, up to 1000 stacks:\n\t1% increased Movement Speed per 20 Rampage\n\t2% increased Damage per 20 Rampage\nYou lose Rampage if you do not get a Kill within 5 seconds.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:Rampage', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierSoulEater', type: 'count', label: '# of Soul Eater Stacks:', ifFlag: 'Condition:CanHaveSoulEater', tooltip: 'Soul Eater grants the following, up to a base of 45 stacks:\n\t5% increased Attack Speed\n\t5% increased Cast Speed\n\t1% increased character size per stack.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:SoulEaterStack', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionFocused', type: 'check', label: 'Are you Focused?', ifCond: 'Focused', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Focused', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'buffLifetap', type: 'check', label: 'Do you have Lifetap?', ifCond: 'Lifetap', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Lifetap', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('FlaskLifeRecovery', 'INC', 20, 'Lifetap');
	} },
	{ var: 'buffOnslaught', type: 'check', label: 'Do you have Onslaught?', tooltip: "In addition to allowing any 'while you have Onslaught' modifiers to apply,\nthis will enable the Onslaught buff itself. (Grants 20% increased Attack, Cast, and Movement Speed)", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Onslaught', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'buffArcaneSurge', type: 'check', label: 'Do you have Arcane Surge?', tooltip: "In addition to allowing any 'while you have Arcane Surge' modifiers to apply,\nthis will enable the Arcane Surge buff itself. (Grants 15% increased Cast Speed and 20% more Mana Regeneration rate)", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ArcaneSurge', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'buffQuicksandHourglass', type: 'check', label: 'Do you have Quicksand Hourglass?', ifFlag: 'Condition:CanGainQuicksandHourglass', tooltip: 'this will enable the Quicksand Hourglass buff itself.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:QuicksandHourglass', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'minionBuffOnslaught', type: 'check', label: 'Do your minions have Onslaught?', ifFlag: 'haveMinion', tooltip: "In addition to allowing any 'while your minions have Onslaught' modifiers to apply,\nthis will enable the Onslaught buff itself. (Grants 20% increased Attack, Cast, and Movement Speed)", apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:Onslaught', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }) });
	} },
	{ var: 'buffUnholyMight', type: 'check', label: 'Do you have Unholy Might?', tooltip: 'This will enable the Unholy Might buff.\n(Grants 30% of All Damage as extra ^xD02090Chaos ^7Damage)', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UnholyMight', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'minionbuffUnholyMight', type: 'check', label: 'Do your minions have Unholy Might?', ifFlag: 'haveMinion', tooltip: 'This will enable the Unholy Might buff on your minions.\n\n(Grants 30% of All Damage as extra ^xD02090Chaos ^7Damage)', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:UnholyMight', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }) });
	} },
	{ var: 'buffChaoticMight', type: 'check', label: 'Do you have Chaotic Might?', tooltip: 'This will enable the Chaotic Might buff.\n(Grants 30% of Physical Damage as Extra ^xD02090Chaos ^7Damage)', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ChaoticMight', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'minionbuffChaoticMight', type: 'check', label: 'Do your minions have Chaotic Might?', ifFlag: 'haveMinion', tooltip: 'This will enable the Chaotic Might buff on your minions.\n(Grants 30% of Physical Damage as Extra ^xD02090Chaos ^7Damage)', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:ChaoticMight', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }) });
	} },
	{ var: 'buffPhasing', type: 'check', label: 'Do you have Phasing?', ifCond: 'Phasing', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Phasing', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'guardAmount', type: 'count', label: 'Guard:', tooltip: 'Guard absorbs damage from Hits before your Energy Shield and Life.\nEnter the amount of your current Guard buff.', apply: (val, modList, enemyModList) => {
		modList.NewMod('GuardAbsorbRate', 'BASE', 100, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('GuardAbsorbLimit', 'MAX', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'overrideFortification', type: 'count', label: '# of Fortification Stacks (if not maximum):', ifFlag: 'Condition:Fortified', tooltip: 'You have 1% less damage taken from hits per stack of fortification:\nHas a default cap of 20 stacks.', apply: (val, modList, enemyModList) => {
		modList.NewMod('FortificationStacks', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierTailwind', type: 'count', label: '# of Tailwind Stacks:', ifFlag: 'Condition:CanHaveTailwind', tooltip: 'Tailwind grants the following, up to a base of 10 stacks:\n\t1% increased movement speed\n\t3% increased Skill Speed\n\t15% increased Evasion Rating', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:Tailwind', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'buffAdrenaline', type: 'check', label: 'Do you have Adrenaline?', tooltip: 'This will enable the Adrenaline buff, which grants:\n\t100% increased Damage\n\t25% increased Attack, Cast and Movement Speed\n\t10% additional Physical Damage Reduction', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Adrenaline', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionChangedStanceLastSecond', type: 'check', label: 'Changed Stance in the last 1s?', ifCond: 'StanceChangeLastSecond', tooltip: "'Changing Stance' occurs by activating a Stance skill while it's toggled on", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:StanceChangeLastSecond', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'buffAlchemistsGenius', type: 'check', label: "Do you have Alchemist's Genius?", ifFlag: 'Condition:CanHaveAlchemistGenius', tooltip: "This will enable the Alchemist's Genius buff:\n20% increased Flask Charges gained\n10% increased effect of Flasks", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AlchemistsGenius', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CanHaveAlchemistGenius' });
	} },
	{ var: 'buffVaalArcLuckyHits', type: 'check', label: "Do you have Vaal Arc's Lucky Buff?", ifFlag: 'Condition:CanBeLucky',  tooltip: 'Causes Damage with Arc Hits to be rolled twice, and the maximum roll used.', apply: (val, modList, enemyModList) => {
		modList.NewMod('LuckyHits', 'FLAG', true, 'Config', { type: 'Condition', varList: ['Combat', 'CanBeLucky'] }, { type: 'SkillName', skillName: 'Arc', includeTransfigured: true });
	} },
	{ var: 'buffElusive', type: 'check', label: 'Are you Elusive?', ifFlag: 'Condition:CanBeElusive', tooltip: "In addition to allowing any 'while Elusive' modifiers to apply,\nthis will enable the Elusive buff itself:\n\t15% Chance to Avoid all Damage from Hits\n\t30% increased Movement Speed\nThe effect of Elusive decays over time.", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Elusive', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CanBeElusive' });
		modList.NewMod('Elusive', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CanBeElusive' });
	} },
	{ var: 'overrideBuffElusive', type: 'count', label: 'Effect of Elusive (if not average):', ifOption: 'buffElusive', tooltip: 'If you have a guaranteed source of Elusive, the strongest one will apply. \nYou can change this to see various buff values', apply: (val, modList, enemyModList) => {
		modList.NewMod('ElusiveEffect', 'OVERRIDE', val, 'Config', {type: 'GlobalEffect', effectType: 'Buff' });
	} },
	{ var: 'buffDivinity', type: 'check', label: 'Do you have Divinity?', ifCond: 'Divinity', tooltip: 'This will enable the Divinity buff, which grants:\n\t50% more Elemental Damage\n\t20% less Elemental Damage taken', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Divinity', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierDefiance', type: 'count', label: 'Defiance:', ifMult: 'Defiance', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:Defiance', 'BASE', Math.min(val, 10), 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierRage', type: 'count', label: '^xFF9922Rage:', ifPlayerFlag: 'Condition:CanGainRage', tooltip: 'Base Maximum ^xFF9922Rage ^7is 30, and inherently grants 1% More Attack Damage per 1 ^xFF9922Rage^7\nYou lose 5 ^xFF9922Rage ^7every second if you have not been Hit or gained ^xFF9922Rage ^7in the last 4 seconds.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:RageStack', 'BASE', val, 'Config', { type: 'IgnoreCond' }, { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CanGainRage' });
	} },
	{ var: 'multiplierMinionRage', type: 'count', label: 'Minion ^xFF9922Rage:', ifMinionFlag: 'Condition:CanGainRage', tooltip: "Sets the Minion's current Rage.\nRage is capped at Minion's Maximum Rage.", apply: (val, modList, enemyModList) => { modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Multiplier:RageStack', 'BASE', val, 'Config', { type: 'IgnoreCond' }, { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CanGainRage' }) }, 'Config');
	} },
	{ var: 'multiplierCombo', type: 'count', label: 'Combo:', ifMult: 'ComboStacks', tooltip: 'Some skills and effects require a certain Combo count to use.\nCombo is built by successfully Striking Enemies.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ComboStacks', 'BASE', val, 'Config', { type: 'IgnoreCond' }, { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionLeeching', type: 'check', label: 'Are you Leeching?', ifCond: 'Leeching', tooltip: "You will automatically be considered to be Leeching if you have '^xE05030Life ^7Leech effects are not removed at Full ^xE05030Life^7',\nbut you can use this option to force it if necessary.", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Leeching', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionLeechingLife', type: 'check', label: 'Are you Leeching ^xE05030Life?', ifCond: 'LeechingLife', implyCond: 'Leeching', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LeechingLife', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:Leeching', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionLeechingEnergyShield', type: 'check', label: 'Are you Leeching ^x88FFFFEnergy Shield?', ifCond: 'LeechingEnergyShield', implyCond: 'Leeching', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LeechingEnergyShield', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:Leeching', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionLeechingMana', type: 'check', label: 'Are you Leeching ^x7070FFMana?', ifCond: 'LeechingMana', implyCond: 'Leeching', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LeechingMana', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:Leeching', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'minionsConditionLeechingEnergyShield', type: 'check', label: 'Minion is Leeching ^x88FFFFEnergy Shield?', ifMinionCond: 'LeechingEnergyShield', apply: (val, modList, enemyModList) => {
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:LeechingEnergyShield', 'FLAG', true, 'Config') }, 'Config');
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:Leeching', 'FLAG', true, 'Config') }, 'Config');
	} },
	{ var: 'conditionUsingFlask', type: 'check', label: 'Do you have a Flask active?', ifCond: 'UsingFlask', tooltip: 'This is automatically enabled if you have a flask active,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsingFlask', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsingLifeFlask', type: 'check', label: 'Do you have a ^xE05030Life ^7Flask active?', ifCond: 'UsingLifeFlask', implyCond: 'UsingFlask', tooltip: 'This is automatically enabled if you have a Life flask active,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsingLifeFlask', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsingFlask', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsingManaFlask', type: 'check', label: 'Do you have a ^x7070FFMana ^7Flask active?', ifCond: 'UsingManaFlask', implyCond: 'UsingFlask', tooltip: 'This is automatically enabled if you have a Mana flask active,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsingManaFlask', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsingFlask', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedLifeFlaskInPast8Sec', type: 'check', label: 'Used a ^xE05030Life ^7Flask in past 8 Seconds?', ifCond: 'UsedLifeFlaskInPast8Sec', tooltip: 'Having a Life flask active also counts as having used one in the past 8 seconds.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedLifeFlaskInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedManaFlaskInPast8Sec', type: 'check', label: 'Used a ^x7070FFMana ^7Flask in past 8 Seconds?', ifCond: 'UsedManaFlaskInPast8Sec', tooltip: 'Having a Mana flask active also counts as having used one in the past 8 seconds.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedManaFlaskInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'bloodwellChargesConsumed', type: 'countAllowZero', label: 'Flask charges consumed for Bloodwell:', ifFlag: 'Bloodwell', tooltip: 'Bloodwell grants 1% of Damage as Extra Physical Damage per 10 Flask charges consumed.\nIf not specified, the Flask is assumed to be used at maximum charges.', apply: (val, modList, enemyModList) => {
		modList.NewMod('BloodwellChargesConsumed', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionNoLifeFlaskUsesLeft', type: 'check', label: 'Are you out of Life Flask uses?', ifCond: 'NoLifeFlaskUsesLeft', tooltip: 'This is automatically enabled if you have a flask active,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:NoLifeFlaskUsesLeft', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsingCharm', type: 'check', label: 'Do you have a Charm active?', ifCond: 'UsingCharm', tooltip: 'This is automatically enabled if you have a charm active,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsingCharm', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHaveTotem', type: 'check', label: 'Do you have a Totem summoned?', ifCond: 'HaveTotem', tooltip: 'You will automatically be considered to have a Totem if your main skill is a Totem,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HaveTotem', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionSummonedTotemRecently', type: 'check', label: 'Have you Summoned a Totem Recently?', ifCond: 'SummonedTotemRecently', tooltip: 'You will automatically be considered to have Summoned a Totem Recently if your main skill is a Totem,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SummonedTotemRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'TotemsSummoned', type: 'count', label: '# of Summoned Totems (if not maximum):', ifStat: 'TotemsSummoned', ifFlag: 'totem', implyCond: 'HaveTotem', tooltip: "This also implies that you have a Totem summoned.\nThis will affect all 'per Summoned Totem' modifiers, even for non-Totem skills.", apply: (val, modList, enemyModList) => {
		modList.NewMod('TotemsSummoned', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:HaveTotem', 'FLAG', val >= 1, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionSummonedGolemInPast8Sec', type: 'check', label: 'Summoned Golem in past 8 Seconds?', ifCond: 'SummonedGolemInPast8Sec', implyCond: 'SummonedGolemInPast10Sec', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SummonedGolemInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionSummonedGolemInPast10Sec', type: 'check', label: 'Summoned Golem in past 10 Seconds?', ifCond: 'SummonedGolemInPast10Sec', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SummonedGolemInPast10Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'companionInPresence', type: 'check', label: 'Is a Companion in your Presence?', ifSkillType: SkillType.CreatesCompanion, defaultState: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CompanionInPresence', 'FLAG', true, 'Config', { type: 'Condition', var: 'HaveCompanion' });
	} },
	{ var: 'multiplierNearbyAlly', type: 'count', label: '# of Nearby Allies:', ifMult: 'NearbyAlly', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:NearbyAlly', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierBuriedBladesInPresence', type: 'count', label: '# of Buried Blades in your Presence:', ifMult: 'BuriedBladesInPresence', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:BuriedBladesInPresence', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierNearbyCorpse', type: 'count', label: '# of Nearby Corpses:', ifMult: 'NearbyCorpse', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:NearbyCorpse', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierSummonedMinion', type: 'count', label: '# of Summoned Minions (if not maximum):', ifMult: 'SummonedMinion', tooltip: 'Use this to override the count if you do not have all your minions summoned', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:SummonedMinion', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierMinionsInPresence', type: 'count', label: '# of Minions in your Presence:', ifMult: 'MinionPresenceCount', tooltip: 'Use this to override the count if you do not have all your minions summoned', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:MinionPresenceCount', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionOnConsecratedGround', type: 'check', label: 'Are you on Consecrated Ground?', tooltip: "In addition to allowing any 'while on Consecrated Ground' modifiers to apply,\nConsecrated Ground grants 5% ^xE05030Life ^7Regeneration to players and allies.", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:OnConsecratedGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('MinionModifier', 'LIST', { mod: createMod('Condition:OnConsecratedGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }) });
	} },
	{ var: 'conditionOnCausticGround', type: 'check', label: 'Are you on Caustic Ground?', ifCond: 'OnCausticGround', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:OnCausticGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionOnFungalGround', type: 'check', label: 'Are you on Fungal Ground?', ifCond: ['OnFungalGround', 'CreateFungalGround'], tooltip: 'Allies on your Fungal Ground gain +25% ^xD02090Chaos ^7Resistance.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:OnFungalGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionOnBurningGround', type: 'check', label: 'Are you on ^xB97123Burning ^7Ground?', ifCond: 'OnBurningGround', implyCond: 'Burning', tooltip: 'This also implies that you are ^xB97123Burning.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:OnBurningGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:Burning', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionOnIgnitedGround', type: 'check', label: 'Are you on ^xB97123Ignited ^7Ground?', ifCond: 'OnIgnitedGround', implyCond: 'Ignited', tooltip: 'This also implies that you are ^xB97123Ignited.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:OnIgnitedGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:Ignited', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionOnChilledGround', type: 'check', label: 'Are you on ^x3F6DB3Chilled ^7Ground?', ifCond: 'OnChilledGround', implyCond: 'Chilled', tooltip: 'This also implies that you are ^x3F6DB3Chilled.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:OnChilledGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:Chilled', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionOnShockedGround', type: 'check', label: 'Are you on ^xADAA47Shocked ^7Ground?', ifCond: 'OnShockedGround', implyCond: 'Shocked', tooltip: 'This also implies that you are ^xADAA47Shocked.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:OnShockedGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:Shocked', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBlinded', type: 'check', label: 'Are you Blinded?', ifCond: 'Blinded', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Blinded', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBurning', type: 'check', label: 'Are you ^xB97123Burning?', ifCond: 'Burning', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Burning', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionIgnited', type: 'check', label: 'Are you ^xB97123Ignited?', ifCond: 'Ignited', implyCond: 'Burning', tooltip: 'This also implies that you are ^xB97123Burning.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Ignited', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionScorched', type: 'check', label: 'Are you ^xB97123Scorched?', ifCond: 'Scorched', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Scorched', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionChilled', type: 'check', label: 'Are you ^x3F6DB3Chilled?', ifCond: 'Chilled', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Chilled', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionChilledEffect', type: 'count', label: 'Effect of ^x3F6DB3Chill:', ifOption: 'conditionChilled', apply: (val, modList, enemyModList) => {
		modList.NewMod('ChillVal', 'OVERRIDE', val, 'Chill', { type: 'Condition', var: 'Chilled' });
	} },
	{ var: 'conditionSelfChill', type: 'check', label: 'Did you ^x3F6DB3Chill ^7yourself?', ifOption: 'conditionChilled', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ChilledSelf', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionFrozen', type: 'check', label: 'Are you ^x3F6DB3Frozen?', ifCond: 'Frozen', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Frozen', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBrittle', type: 'check', label: 'Are you ^x3F6DB3Brittle?', ifCond: 'Brittle', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Brittle', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionShocked', type: 'check', label: 'Are you ^xADAA47Shocked?', ifCond: 'Shocked', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Shocked', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('DamageTaken', 'INC', 15, 'Shock', { type: 'Condition', var: 'Shocked' });
	} },
	{ var: 'conditionSapped', type: 'check', label: 'Are you ^xADAA47Sapped?', ifCond: 'Sapped', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Sapped', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBleeding', type: 'check', label: 'Are you Bleeding?', ifCond: 'Bleeding', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Bleeding', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionPoisoned', type: 'check', label: 'Are you Poisoned?', ifCond: 'Poisoned', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Poisoned', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionCanBeCurseImmune', type: 'check', label: 'Are you Immune to Curses?', ifFlag: 'Condition:CanBeCurseImmune', apply: (val, modList, enemyModList) => {
		modList.NewMod('AvoidCurse', 'BASE', 100, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'GlobalEffect', effectType: 'Global', unscalable: true });
	} },
	{ var: 'multiplierPoisonOnSelf', type: 'count', label: '# of Poison on You:', ifMult: 'PoisonStacks', implyCond: 'Poisoned', tooltip: 'This also implies that you are Poisoned.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:PoisonStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierWitheredStackCountSelf', type: 'countAllowZero', label: '# of Withered Stacks on you:', ifFlag: 'Condition:CanBeWithered', tooltip: 'Withered applies 5% increased Damage over Time taken per stack to you, up to 10 stacks.', defaultPlaceholderState: 10, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:WitheredStack', 'BASE', Math.max(Math.min(val, 10), 0), 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierNearbyEnemies', type: 'count', label: '# of nearby Enemies:', ifMult: 'NearbyEnemies', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:NearbyEnemies', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:OnlyOneNearbyEnemy', 'FLAG', val === 1, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierNearbyRareOrUniqueEnemies', type: 'countAllowZero', label: '# of nearby Rare or Unique Enemies:', ifMult: 'NearbyRareOrUniqueEnemies', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:NearbyRareOrUniqueEnemies', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Multiplier:NearbyEnemies', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:AtMostOneNearbyRareOrUniqueEnemy', 'FLAG', val <= 1, 'Config', { type: 'Condition', var: 'Combat' });
		enemyModList.NewMod('Condition:NearbyRareOrUniqueEnemy', 'FLAG', val >= 1, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionSurrounded', type: 'check', label: 'Are you surrounded?', ifCond: 'Surrounded', tooltip: 'You are surrounded if there are at least 5 Enemies within 3 metres of you', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Surrounded', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionOpeningBlow', type: 'check', label: 'Is the hit an Opening Blow?', ifCond: 'OpeningBlow', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:OpeningBlow', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitRecently', type: 'check', label: 'Have you Hit Recently?', ifCond: 'HitRecently', tooltip: 'You will automatically be considered to have Hit Recently if your main skill Hits and is self-cast,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitSpellRecently', type: 'check', label: 'Have you Hit with a Spell Recently?', ifCond: 'HitSpellRecently', implyCond: 'HitRecently', tooltip: 'This also implies that you have Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HitSpellRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:HitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitMeleeRecently', type: 'check', label: 'Have you Melee Hit Recently?', ifCond: 'HitMeleeRecently', implyCond: 'HitRecently', tooltip: 'This also implies that you have Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HitMeleeRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:HitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitProjectileRecently', type: 'check', label: 'Have you Hit with a Proj. Att. Recently?', ifCond: 'HitProjectileRecently', implyCond: 'HitRecently', tooltip: 'This also implies that you have Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HitProjectileRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:HitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBlazingCritical', type: 'check', label: 'Is Blazing Critical active?', ifCond: 'BlazingCritical', tooltip: 'Only Critical Hits with the supported skill grant this buff.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BlazingCritical', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionCritRecently', type: 'check', label: 'Have you Crit Recently?', ifCond: 'CritRecently', implyCondList: ['SkillCritRecently', 'CritInPast8Sec'], tooltip: 'This also implies that your Skills have Crit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CritRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:SkillCritRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:CritInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionCritInPast8Sec', type: 'check', label: 'Have you Crit in the past 8s?', ifCond: 'CritInPast8Sec', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CritInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionSkillCritRecently', type: 'check', label: 'Have your Skills Crit Recently?', ifCond: 'SkillCritRecently', implyCond: 'CritInPast8Sec', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SkillCritRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:CritInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionCritWithHeraldSkillRecently', type: 'check', label: 'Have your Herald Skills Crit Recently?', ifCond: 'CritWithHeraldSkillRecently', implyCondList: ['SkillCritRecently', 'CritInPast8Sec'], tooltip: 'This also implies that your Skills have Crit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CritWithHeraldSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:SkillCritRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:CritInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionNonCritRecently', type: 'check', label: 'Have you dealt a Non-Crit Recently?', ifCond: 'NonCritRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:NonCritRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'LostNonVaalBuffRecently', type: 'check', label: 'Lost a Non-Vaal Guard Skill buff recently?', ifCond: 'LostNonVaalBuffRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LostNonVaalBuffRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionChannelling', type: 'check', label: 'Are you Channelling?', ifCond: 'Channelling', tooltip: 'You will automatically be considered to be Channeling if your main skill is a channelled skill,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Channelling', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierChannelling', type: 'count', label: 'Channeling for # seconds:', ifMult: 'ChannellingTime', implyCond: 'Channelling', tooltip: 'This also implies that you are channelling', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ChannellingTime', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:Channelling', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitRecentlyWithWeapon', type: 'check', label: 'Have you Hit Recently with Your Weapon?', ifCond: 'HitRecentlyWithWeapon', tooltip: 'This also implies that you have Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HitRecentlyWithWeapon', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionKilledRecently', type: 'check', label: 'Have you Killed Recently?', ifCond: 'KilledRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:KilledRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierKilledRecently', type: 'count', label: '# of Enemies Killed Recently:', ifMult: 'EnemyKilledRecently', implyCond: 'KilledRecently', tooltip: 'This also implies that you have Killed Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:EnemyKilledRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:KilledRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionKilledLast3Seconds', type: 'check', label: 'Have you Killed in the last 3 Seconds?', ifCond: 'KilledLast3Seconds', implyCond: 'KilledRecently', tooltip: 'This also implies that you have Killed Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:KilledLast3Seconds', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionKilledPoisonedLast2Seconds', type: 'check', label: 'Killed a poisoned enemy in the last 2 Seconds?', ifCond: 'KilledPoisonedLast2Seconds', implyCond: 'KilledRecently', tooltip: 'This also implies that you have Killed Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:KilledPoisonedLast2Seconds', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionKilledShockedLast3Seconds', type: 'check', label: 'Killed a ^xADAA47Shocked ^7enemy in the last 3 Seconds?', ifCond: 'KilledShockedLast3Seconds', implyCondList: ['KilledRecently', 'KilledLast3Seconds'], tooltip: 'This also implies that you have Killed Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:KilledShockedLast3Seconds', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionKilledTauntedEnemyRecently', type: 'check', label: 'Killed a taunted enemy recently?', ifCond: 'KilledTauntedEnemyRecently', implyCondList: ['KilledRecently', 'TauntedEnemyRecently'], tooltip: 'This also implies that you have killed and taunted recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:KilledTauntedEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionTotemsNotSummonedInPastTwoSeconds', type: 'check', label: 'No summoned Totems in the past 2 seconds?', ifCond: 'NoSummonedTotemsInPastTwoSeconds', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:NoSummonedTotemsInPastTwoSeconds', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionTotemsKilledRecently', type: 'check', label: 'Have your Totems Killed Recently?', ifCond: 'TotemsKilledRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TotemsKilledRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionTotemsHitRecently', type: 'check', label: 'Have your Totems Hit Recently?', ifCond: 'HitRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TotemsHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionTotemsHitSpellRecently', type: 'check', label: 'Have your Totems Hit with a Spell Recently?', ifCond: 'TotemsHitSpellRecently', implyCond: 'TotemsHitRecently', tooltip: 'This also implies that you Totems have Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TotemsHitSpellRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:TotemsHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedBrandRecently', type: 'check', label: 'Have you used a Brand Skill recently?', ifCond: 'UsedBrandRecently',  apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedBrandRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierTotemsKilledRecently', type: 'count', label: '# of Enemies Killed by Totems Recently:', ifMult: 'EnemyKilledByTotemsRecently', implyCond: 'TotemsKilledRecently', tooltip: 'This also implies that your Totems have Killed Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:EnemyKilledByTotemsRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:TotemsKilledRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionMinionsKilledRecently', type: 'check', label: 'Have your Minions Killed Recently?', ifCond: 'MinionsKilledRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:MinionsKilledRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionMinionsDiedRecently', type: 'check', label: 'Has a Minion Died Recently?', ifCond: 'MinionsDiedRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:MinionsDiedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierMinionsKilledRecently', type: 'count', label: '# of Enemies Killed by Minions Recently:', ifMult: 'EnemyKilledByMinionsRecently', implyCond: 'MinionsKilledRecently', tooltip: 'This also implies that your Minions have Killed Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:EnemyKilledByMinionsRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:MinionsKilledRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionKilledAffectedByDoT', type: 'check', label: 'Killed enemy affected by your DoT Recently?', ifCond: 'KilledAffectedByDotRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:KilledAffectedByDotRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierShockedEnemyKilledRecently', type: 'count', label: '# of ^xADAA47Shocked ^7Enemies Killed Recently:', ifMult: 'ShockedEnemyKilledRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ShockedEnemyKilledRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierShockedNonShockedEnemyRecently', type: 'count', label: '# of Non-^xADAA47Shocked ^7Enemies ^xADAA47Shocked ^7 Recently:', ifMult: 'ShockedNonShockedEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ShockedNonShockedEnemyRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionFrozenEnemyRecently', type: 'check', label: 'Have you ^x3F6DB3Frozen ^7an enemy Recently?', ifCond: 'FrozenEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:FrozenEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionChilledEnemyRecently', type: 'check', label: 'Have you ^x3F6DB3Chilled ^7an enemy Recently?', ifCond: 'ChilledEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ChilledEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionShatteredEnemyRecently', type: 'check', label: 'Have you ^x3F6DB3Shattered ^7an enemy Recently?', ifCond: 'ShatteredEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ShatteredEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionIgnitedEnemyRecently', type: 'check', label: 'Have you ^xB97123Ignited ^7an enemy Recently?', ifCond: 'IgnitedEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:IgnitedEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierIgniteAppliedRecently', type: 'count', label: '# of ^xB97123Ignites ^7applied Recently:', ifMult: 'IgniteAppliedRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:IgniteAppliedRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionShockedEnemyRecently', type: 'check', label: 'Have you ^xADAA47Shocked ^7an enemy Recently?', ifCond: 'ShockedEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ShockedEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionStunnedEnemyRecently', type: 'check', label: 'Have you Stunned an enemy Recently?', ifCond: 'StunnedEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:StunnedEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionPinnedEnemyRecently', type: 'check', label: 'Have you Pinned an enemy Recently?', ifCond: 'PinnedEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:PinnedEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierPoisonAppliedRecently', type: 'count', label: '# of Poisons applied Recently:', ifMult: 'PoisonAppliedRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:PoisonAppliedRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierLifeSpentRecently', type: 'count', label: '# of ^xE05030Life ^7spent Recently:', ifMult: 'LifeSpentRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:LifeSpentRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierLifeSpentPast8s', type: 'count', label: '# of ^xE05030Life ^7spent in past 8s:', ifMult: 'LifeSpentPast8s', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:LifeSpentPast8s', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierManaSpentRecently', type: 'count', label: '# of ^x7070FFMana ^7spent Recently:', ifMult: 'ManaSpentRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:ManaSpentRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionStunnedRecently', type: 'check', label: 'Have you been Stunned Recently?', ifCond: 'StunnedRecently', implyCond: 'BeenHitRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:StunnedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BeenHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierStunnedRecently', type: 'count', label: '# of times Stunned Recently:', ifOption: 'conditionStunnedRecently', defaultPlaceholderState: 1, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:StunnedRecently', 'BASE', Math.min(val, 100), 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'StunnedRecently' } );
	} },
	{ var: 'conditionShapeshifted', type: 'check', label: 'Currently Shapeshifted?', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Shapeshifted', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionShapeshiftToAnimal', type: 'check', label: 'Shapeshifted to animal recently?', ifSkillType: [SkillType.Bear, SkillType.Wolf, SkillType.Wyvern], apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ShapeshiftToAnimal', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionShapeshiftToHuman', type: 'check', label: 'Shapeshifted to human recently?', ifSkillType: SkillType.Shapeshift, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ShapeshiftToHuman', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionInfusionConsumedRecently', type: 'check', label: 'Infusion consumed recently?', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:InfusionConsumedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionInDodgeRoll', type: 'check', label: 'Are you in dodge roll?', ifCond: 'InDodgeRoll', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:InDodgeRoll', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CannotDodgeRoll', neg: true });
	} },
	{ var: 'conditionInStealth', type: 'check', label: 'Are you in Stealth?', ifCond: 'InStealth', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:InStealth', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionStealthBrokenRecently', type: 'check', label: 'Has Stealth broken Recently?', ifCond: 'StealthBrokenRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:StealthBrokenRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionReadied', type: 'check', label: 'Are you Readied?', ifCond: 'Readied', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Readied', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },

	{ var: 'conditionBeenHitRecently', type: 'check', label: 'Have you been Hit Recently?', ifCond: 'BeenHitRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BeenHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierBeenHitRecently', type: 'count', label: '# of times you have been Hit Recently:', ifMult: 'BeenHitRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:BeenHitRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BeenHitRecently', 'FLAG', 1 <= val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBeenHitByAttackRecently', type: 'check', label: 'Have you been Hit by an Attack Recently?', ifCond: 'BeenHitByAttackRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BeenHitByAttackRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBeenCritRecently', type: 'check', label: 'Have you been Crit Recently?', ifCond: 'BeenCritRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BeenCritRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionConsumed12SteelShardsRecently', type: 'check', label: 'Consumed 12 Steel Shards Recently?', ifCond: 'Consumed12SteelShardsRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Consumed12SteelShardsRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionGainedPowerChargeRecently', type: 'check', label: 'Gained a Power Charge Recently?', ifCond: 'GainedPowerChargeRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:GainedPowerChargeRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionGainedFrenzyChargeRecently', type: 'check', label: 'Gained a Frenzy Charge Recently?', ifCond: 'GainedFrenzyChargeRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:GainedFrenzyChargeRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBeenSavageHitRecently', type: 'check', label: 'Have you taken a Savage Hit Recently?', ifCond: 'BeenSavageHitRecently', implyCond: 'BeenHitRecently', tooltip: 'This also implies that you have been Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BeenSavageHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BeenHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitByFireDamageRecently', type: 'check', label: 'Have you been hit by ^xB97123Fire ^7Recently?', ifCond: 'HitByFireDamageRecently', implyCond: 'BeenHitRecently', tooltip: 'This also implies that you have been Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HitByFireDamageRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BeenHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitByColdDamageRecently', type: 'check', label: 'Have you been hit by ^x3F6DB3Cold ^7Recently?', ifCond: 'HitByColdDamageRecently', implyCond: 'BeenHitRecently', tooltip: 'This also implies that you have been Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HitByColdDamageRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BeenHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitByLightningDamageRecently', type: 'check', label: 'Have you been hit by ^xADAA47Light. ^7Recently?', ifCond: 'HitByLightningDamageRecently', implyCond: 'BeenHitRecently', tooltip: 'This also implies that you have been Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HitByLightningDamageRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BeenHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitBySpellDamageRecently', type: 'check', label: 'Have you taken Spell Damage Recently?', ifCond: 'HitBySpellDamageRecently', implyCond: 'BeenHitRecently', tooltip: 'This also implies that you have been Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HitBySpellDamageRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BeenHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionTakenFireDamageFromEnemyHitRecently', type: 'check', label: 'Taken ^xB97123Fire ^7Damage from enemy Hit Recently?', ifCond: 'TakenFireDamageFromEnemyHitRecently', implyCond: 'BeenHitRecently', tooltip: 'This also implies that you have been Hit Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TakenFireDamageFromEnemyHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BeenHitRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBlockedRecently', type: 'check', label: 'Have you Blocked Recently?', ifCond: 'BlockedRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BlockedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionActiveBlockedRecently', type: 'check', label: 'Have you Active Blocked Recently?', ifCond: 'ActiveBlockedRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ActiveBlockedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBlockedAttackRecently', type: 'check', label: 'Have you Blocked an Attack Recently?', ifCond: 'BlockedAttackRecently', implyCond: 'BlockedRecently', tooltip: 'This also implies that you have Blocked Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BlockedAttackRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BlockedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBlockedSpellRecently', type: 'check', label: 'Have you Blocked a Spell Recently?', ifCond: 'BlockedSpellRecently', implyCond: 'BlockedRecently', tooltip: 'This also implies that you have Blocked Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BlockedSpellRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BlockedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionParriedRecently', type: 'check', label: 'Have you Parried Recently?', ifCond: 'ParriedRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ParriedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:BlockedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionDodgeRolledRecently', type: 'check', label: 'Have you Dodge Rolled Recently?', ifCond: 'DodgeRolledRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:DodgeRolledRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionEnergyShieldRechargeRecently', type: 'check', label: '^x88FFFFEnergy Shield ^7Recharge started Recently?', ifCond: 'EnergyShieldRechargeRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:EnergyShieldRechargeRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionEnergyShieldRechargePastTwoSec', type: 'check', label: '^x88FFFFES ^7Recharge started past 2 seconds?', ifCond: 'EnergyShieldRechargePastTwoSec', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:EnergyShieldRechargePastTwoSec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionStoppedTakingDamageOverTimeRecently', type: 'check', label: 'Have you stopped taking DoT recently?', ifCond: 'StoppedTakingDamageOverTimeRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:StoppedTakingDamageOverTimeRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionConvergence', type: 'check', label: 'Do you have Convergence?', ifFlag: 'Condition:CanGainConvergence', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Convergence', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CanGainConvergence' });
	} },
	{ var: 'buffPendulum', type: 'list', label: 'Is Pendulum of Destruction active?', ifCond: 'PendulumOfDestructionAreaOfEffect', list: [{val: 0,label: 'None'},{val: 'AREA',label: 'Area of Effect'},{val: 'DAMAGE',label: 'Elemental Damage'}], apply: (val, modList, enemyModList) => {
		if (val === 'AREA') {
			modList.NewMod('Condition:PendulumOfDestructionAreaOfEffect', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		} else if (val === 'DAMAGE') {
			modList.NewMod('Condition:PendulumOfDestructionElementalDamage', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		}
	} },
	{ var: 'buffConflux', type: 'list', label: 'Conflux Buff:', ifCond: 'ChillingConflux', list: [{val: 0,label: 'None'},{val: 'CHILLING',label: '^x3F6DB3Chilling'},{val: 'SHOCKING',label: '^xADAA47Shocking'},{val: 'IGNITING',label: '^xB97123Igniting'},{val: 'ALL',label: '^x3F6DB3Chill ^7+ ^xADAA47Shock ^7+ ^xB97123Ignite'}], apply: (val, modList, enemyModList) => {
		if (val === 'CHILLING' || val === 'ALL') {
			modList.NewMod('Condition:ChillingConflux', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		}
		if (val === 'SHOCKING' || val === 'ALL') {
			modList.NewMod('Condition:ShockingConflux', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		}
		if (val === 'IGNITING' || val === 'ALL') {
			modList.NewMod('Condition:IgnitingConflux', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		}
	} },
	{ var: 'highestDamageType', type: 'list', ifFlag: 'ChecksHighestDamage', label: 'Highest damage type Override:', tooltip: 'Determines whether modifiers that depend on the highest damage type apply.', list: [{val: 'NONE',label: 'Default'},{val: 'Physical',label: 'Physical'},{val: 'Lightning',label: 'Lightning'},{val: 'Cold',label: 'Cold'},{val: 'Fire',label: 'Fire'},{val: 'Chaos',label: 'Chaos'}], apply: (val, modList, enemyModList) => {
		if (val !== 'NONE') {
			modList.NewMod('Condition:' + val + 'IsHighestDamageType', 'FLAG', true, 'Config');
			modList.NewMod('IsHighestDamageTypeOVERRIDE', 'FLAG', true, 'Config');
		}
	} },
	{ var: 'buffHeartstopper', type: 'list', label: 'Heartstopper Mode:', ifCond: 'HeartstopperHIT', list: [{val: 0,label: 'None'},{val: 'AVERAGE',label: 'Average'},{val: 'HIT',label: 'Hit'},{val: 'DOT',label: 'Damage over Time'}], apply: (val, modList, enemyModList) => {
		if (val === 'HIT') {
			modList.NewMod('Condition:HeartstopperHIT', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		} else if (val === 'DOT') {
			modList.NewMod('Condition:HeartstopperDOT', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		} else if (val === 'AVERAGE') {
			modList.NewMod('Condition:HeartstopperAVERAGE', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		}
	} },
	{ var: 'buffBastionOfHope', type: 'check', label: 'Is Bastion of Hope active?', ifCond: 'BastionOfHopeActive', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BastionOfHopeActive', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'buffNgamahuFlamesAdvance', type: 'check', label: 'Is Magmatic Strikes active?', ifCond: 'NgamahuFlamesAdvance', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:NgamahuFlamesAdvance', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'buffHerEmbrace', type: 'check', label: 'Are you in Her Embrace?', ifCond: 'HerEmbrace', tooltip: 'This option is specific to Oni-Goroshi.', apply: (val, modList, enemyModList) => {
		modList.NewMod('HerEmbrace', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CanGainHerEmbrace' });
	} },
	{ var: 'conditionChampionIntimidate', type: 'check', label: "Is Champion's Intimidate active?", ifEnemyCond: 'ChampionIntimidate', defaultState: true, apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:ChampionIntimidate', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedSkillRecently', type: 'check', label: 'Have you used a Skill Recently?', ifCond: 'UsedSkillRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierSkillUsedRecently', type: 'count', label: '# of Skills Used Recently:', ifMult: 'SkillUsedRecently', implyCond: 'UsedSkillRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:SkillUsedRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionAttackedRecently', type: 'check', label: 'Have you Attacked Recently?', ifCond: 'AttackedRecently', implyCond: 'UsedSkillRecently', tooltip: 'This also implies that you have used a Skill Recently.\nYou will automatically be considered to have Attacked Recently if your main skill is an attack,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AttackedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionCastSpellRecently', type: 'check', label: 'Have you Cast a Spell Recently?', ifCond: 'CastSpellRecently', implyCond: 'UsedSkillRecently', tooltip: 'This also implies that you have used a Skill Recently.\nYou will automatically be considered to have Cast a Spell Recently if your main skill is a spell,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CastSpellRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierNonInstantSpellCastRecently', type: 'count', label: '# of Non-Instant Spells Cast Recently:', ifMult: 'NonInstantSpellCastRecently', implyCond: 'CastSpellRecently', tooltip: 'Only the number of different spells you cast count', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:NonInstantSpellCastRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierAppliedAilmentsRecently', type: 'count', label: '# of Recently Applied Ailments:', ifMult: 'AppliedAilmentsRecently', tooltip: 'Number of recently applied ailments', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:AppliedAilmentsRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionLinkedRecently', type: 'check', label: 'Have you Linked recently?', ifCond: 'LinkedRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LinkedRecently', 'FLAG', true, 'Config');
	} },
	{ var: 'conditionStunnedWhileCastingRecently', type: 'check', label: 'Stunned while Casting Recently?', ifCond: 'StunnedWhileCastingRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:StunnedWhileCastingRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionCastLast1Seconds', type: 'check', label: 'Have you Cast a Spell in the last second?', ifCond: 'CastLast1Seconds', implyCond: 'CastSpellRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CastLast1Seconds', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierCastLast8Seconds', type: 'count', label: 'How many spells cast in the last 8 seconds?', ifMult: 'CastLast8Seconds', tooltip: 'Only non-instant spells you cast count', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:CastLast8Seconds', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionSuppressedRecently', type: 'check', label: 'Have you Suppressed Recently?', ifCond: 'SuppressedRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SuppressedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierHitsSuppressedRecently', type: 'count', label: '# of Hits Suppressed Recently:', ifMult: 'HitsSuppressedRecently', implyCond: 'SuppressedRecently', tooltip: 'This also implies that you have Suppressed Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:HitsSuppressedRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:SuppressedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedFireSkillRecently', type: 'check', label: 'Have you used a ^xB97123Fire ^7Skill Recently?', ifCond: 'UsedFireSkillRecently', implyCond: 'UsedSkillRecently', tooltip: 'This also implies that you have used a Skill Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedFireSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedColdSkillRecently', type: 'check', label: 'Have you used a ^x3F6DB3Cold ^7Skill Recently?', ifCond: 'UsedColdSkillRecently', implyCond: 'UsedSkillRecently', tooltip: 'This also implies that you have used a Skill Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedColdSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedMinionSkillRecently', type: 'check', label: 'Have you used a Minion Skill Recently?', ifCond: 'UsedMinionSkillRecently', implyCond: 'UsedSkillRecently', tooltip: 'This also implies that you have used a Skill Recently.\nYou will automatically be considered to have used a Minion skill Recently if your main skill is a Minion skill,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedMinionSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedTravelSkillRecently', type: 'check', label: 'Have you used a Travel Skill Recently?', ifCond: 'UsedTravelSkillRecently', implyCond: 'UsedSkillRecently', tooltip: 'This also implies that you have used a Skill Recently..', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedTravelSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedMovementSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedDashRecently', type: 'check', label: 'Have you cast Dash Recently?', ifCond: 'CastDashRecently', implyCondList: ['UsedTravelSkillRecently', 'UsedMovementSkillRecently', 'UsedSkillRecently'], tooltip: 'This also implies that you have used a Skill Recently..', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CastDashRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedTravelSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedMovementSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedMovementSkillRecently', type: 'check', label: 'Have you used a Movement Skill Recently?', ifCond: 'UsedMovementSkillRecently', implyCond: 'UsedSkillRecently', tooltip: 'This also implies that you have used a Skill Recently.\nYou will automatically be considered to have used a Movement skill Recently if your main skill is a movement skill,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedMovementSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedVaalSkillRecently', type: 'check', label: 'Have you used a Vaal Skill Recently?', ifCond: 'UsedVaalSkillRecently', implyCond: 'UsedSkillRecently', tooltip: 'This also implies that you have used a Skill Recently.\nYou will automatically be considered to have used a Vaal skill Recently if your main skill is a Vaal skill,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedVaalSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedGlorySkillInPast20Sec', type: 'check', label: 'Used a Glory Skill in the past 20s?', ifCond: 'UsedGlorySkillInPast20Sec', tooltip: 'You will automatically be considered to have used a Skill that Requires Glory in the past 20 seconds\nif your main skill requires Glory or your Banner is planted,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedGlorySkillInPast20Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedSkillFromReadyStanceRecently', type: 'check', label: 'Used a Skill from Ready Stance Recently?', ifCond: 'UsedSkillFromReadyStanceRecently', implyCond: 'UsedSkillRecently', tooltip: 'This also implies that you have used a Skill Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedSkillFromReadyStanceRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionSoulGainPrevention', type: 'check', label: 'Do you have Soul Gain Prevention?', ifCond: 'SoulGainPrevention', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SoulGainPrevention', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionUsedWarcryRecently', type: 'check', label: 'Have you used a Warcry Recently?', ifFlag: 'warcry', implyCondList: ['UsedWarcryInPast8Seconds', 'UsedSkillRecently'], tooltip: 'This also implies that you have used a Skill Recently.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedWarcryRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedWarcryInPast8Seconds', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:UsedSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierWarcryUsedRecently', type: 'count', label: '# of Warcries Used Recently:', defaultPlaceholderState: 1, ifOption: 'conditionUsedWarcryRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:WarcryUsedRecently', 'BASE', Math.min(val, 100), 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'UsedWarcryRecently' } );
	} },
	{ var: 'conditionUsedWarcryInPast8Seconds', type: 'check', label: 'Used a Warcry in the past 8 seconds?', ifCond: 'UsedWarcryInPast8Seconds', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:UsedWarcryInPast8Seconds', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierAffectedByWarcryBuffDuration', type: 'count', label: '# of seconds Affected by a Warcry Buff:', ifMult: 'AffectedByWarcryBuffDuration', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:AffectedByWarcryBuffDuration', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'DetonatedMinesRecently', type: 'check', label: 'Have you Detonated a Mine Recently', ifCond: 'DetonatedMinesRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:DetonatedMinesRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierMineDetonatedRecently', type: 'count', label: '# of Mines Detonated Recently:', ifMult: 'MineDetonatedRecently', implyCond: 'DetonatedMinesRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:MineDetonatedRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'minesPerThrow', type: 'count', label: '# of Mines per throw:', ifFlag: 'mine', tooltip: 'This will override the number of Mines per throw', apply: (val, modList, enemyModList) => {
		modList.NewMod('MineThrowCount', 'OVERRIDE', val, 'Config', {type: 'Condition', var: 'Combat'});
	} },
	{ var: 'TriggeredTrapsRecently', type: 'check', label: 'Have you Triggered a Trap Recently?', ifCond: 'TriggeredTrapsRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TriggeredTrapsRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierTrapTriggeredRecently', type: 'count', label: '# of Traps Triggered Recently:', ifMult: 'TrapTriggeredRecently', implyCond: 'TriggeredTrapRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:TrapTriggeredRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionThrownTrapOrMineRecently', type: 'check', label: 'Have you thrown a Trap or Mine Recently?', ifCond: 'TrapOrMineThrownRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TrapOrMineThrownRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'trapsPerThrow', type: 'count', label: '# of Traps per throw:', ifFlag: 'trap', tooltip: 'This will override the number of Traps per throw', apply: (val, modList, enemyModList) => {
		modList.NewMod('TrapThrowCount', 'OVERRIDE', val, 'Config', {type: 'Condition', var: 'Combat'});
	} },
	{ var: 'conditionTriggeredSkillRecently', type: 'check', label: 'Have you Triggered a skill Recently?', ifSkillType: SkillType.Triggered, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TriggeredSkillRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionCursedEnemyRecently', type: 'check', label: 'Have you Cursed an enemy Recently?',  ifCond: 'CursedEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CursedEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionCastMarkRecently', type: 'check', label: 'Have you used a Mark Recently?', ifCond: 'CastMarkRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:CastMarkRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionSpawnedCorpseRecently', type: 'check', label: 'Spawned a corpse Recently?', ifCond: 'SpawnedCorpseRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SpawnedCorpseRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionConsumedCorpseRecently', type: 'check', label: 'Consumed a corpse Recently?', ifCond: 'ConsumedCorpseRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ConsumedCorpseRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionConsumedCorpseInPast2Sec', type: 'check', label: 'Consumed a corpse in the past 2s?', ifCond: 'ConsumedCorpseInPast2Sec', implyCond: 'ConsumedCorpseRecently',tooltip: "This also implies you have 'Consumed a corpse Recently'", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ConsumedCorpseInPast2Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierCorpseConsumedRecently', type: 'count', label: '# of Corpses Consumed Recently:', ifMult: 'CorpseConsumedRecently', implyCond: 'ConsumedCorpseRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:CorpseConsumedRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:ConsumedCorpseRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionRavenousCorpseConsumed', type: 'check', label: 'Has Ravenous consumed a corpse?', ifSkill: 'Ravenous', implyCond: 'ConsumedCorpseRecently', tooltip: "Corpse must be the same type as the monster you're fighting.\nThis also implies you have 'Consumed a corpse Recently'", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:RavenousCorpseConsumed', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionTauntedEnemyRecently', type: 'check', label: 'Taunted an enemy Recently?', ifCond: 'TauntedEnemyRecently', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:TauntedEnemyRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionReloadedRecently', type: 'check', label: 'Have you Reloaded Recently?', ifSkillType: SkillType.CrossbowAmmoSkill, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:ReloadedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionLostEnduranceChargeInPast8Sec', type: 'check', label: 'Lost an Endurance Charge in the past 8s?', ifCond: 'LostEnduranceChargeInPast8Sec', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:LostEnduranceChargeInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierEnduranceChargesLostRecently', type: 'count', label: '# of Endurance Charges lost Recently:', ifMult: 'EnduranceChargesLostRecently', implyCond: 'LostEnduranceChargeInPast8Sec', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:EnduranceChargesLostRecently', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Condition:LostEnduranceChargeInPast8Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionBlockedHitFromUniqueEnemyInPast10Sec', type: 'check', label: 'Blocked a Hit from a Unique enemy in the past 10s?', ifCond: 'BlockedHitFromUniqueEnemyInPast10Sec', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:BlockedHitFromUniqueEnemyInPast10Sec', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionKilledUniqueEnemy', type: 'check', label: 'Killed a Rare or Unique enemy Recently?', ifCond: 'KilledUniqueEnemy', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:KilledUniqueEnemy', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierBlockedPast10Sec', type: 'count', label: "Number of times you've Blocked in the past 10s", ifMult: 'BlockedPast10Sec', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:BlockedPast10Sec', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionImpaledRecently', type: 'check', ifCond: 'ImpaledRecently', label: 'Impaled an enemy recently?', apply: (val, modList, enemyModLIst) => {
		modList.NewMod('Condition:ImpaledRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierImpalesOnEnemy', type: 'countAllowZero', label: '# of Impales on enemy (if not maximum):', ifFlag: 'impale', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:ImpaleStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierFragileRegrowth', type: 'count', label: '# of Fragile Regrowth Stacks:', ifMult: 'FragileRegrowthCount', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:FragileRegrowthCount', 'BASE', Math.min(val,10), 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHaveArborix', type: 'check', label: 'Do you have Iron Reflexes?', ifFlag: 'Condition:HaveArborix', tooltip: 'This option is specific to Arborix.',apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HaveIronReflexes', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Keystone', 'LIST', 'Iron Reflexes', 'Config');
	} },
	{ var: 'conditionHaveAugyre', type: 'list', label: 'Augyre rotating buff:', ifFlag: 'Condition:HaveAugyre', list: [{val: 'EleOverload',label: 'Elemental Overload'},{val: 'ResTechnique',label: 'Resolute Technique'}], tooltip: 'This option is specific to Augyre.', apply: (val, modList, enemyModList) => {
		if (val === 'EleOverload') {
			modList.NewMod('Condition:HaveElementalOverload', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
			modList.NewMod('Keystone', 'LIST', 'Elemental Overload', 'Config');
		} else if (val === 'ResTechnique') {
			modList.NewMod('Condition:HaveResoluteTechnique', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
			modList.NewMod('Keystone', 'LIST', 'Resolute Technique', 'Config');
		}
	} },
	{ var: 'conditionHaveVulconus', type: 'check', label: 'Do you have Avatar Of Fire?', ifFlag: 'Condition:HaveVulconus', tooltip: 'This option is specific to Vulconus.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:HaveAvatarOfFire', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
		modList.NewMod('Keystone', 'LIST', 'Avatar of Fire', 'Config');
	} },
	{ var: 'conditionHaveManaStorm', type: 'check', label: "Do you have Manastorm's Buff?", ifFlag: 'Condition:HaveManaStorm', tooltip: "This option enables Manastorm's ^xADAA47Lightning ^7Damage Buff.\n(When you cast a Spell, Sacrifice all ^x7070FFMana ^7to gain Added Maximum ^xADAA47Lightning ^7Damage\nequal to 50% of Sacrificed ^x7070FFMana ^7for 4 seconds)", apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:SacrificeManaForLightning', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'GamblesprintMovementSpeed', type: 'list', label: 'Gamblesprint Movement Speed', defaultIndex: 3, list: [{val: 0,label: '0%'},{val: 10,label: '10%'},{val: 20,label: '20%'},{val: 30,label: '30%'},{val: 40,label: '40%'}], ifFlag: 'Condition:HaveGamblesprint', tooltip: 'This option sets the Movement Speed from Gamblesprint boots.', apply: (val, modList, enemyModList) => {
		modList.NewMod('MovementSpeed', 'INC', val, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'HaveGamblesprint' });
	} },
	{ var: 'EverlastingSacrifice', type: 'check', label: 'Do you have Everlasting Sacrifice?', ifFlag: 'Condition:EverlastingSacrifice', tooltip: 'This option enables the Everlasting Sacrifice buff that grants +5% to all maximum resists.', apply: (val, modList , enemyModList) => {
		modList.NewMod('ElementalResistMax', 'BASE', 5, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'EverlastingSacrifice'});
		modList.NewMod('ChaosResistMax', 'BASE', 5, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'EverlastingSacrifice'});
	} },
	{ var: 'buffFanaticism', type: 'check', label: 'Do you have Fanaticism?', ifFlag: 'Condition:CanGainFanaticism', tooltip: 'This will enable the Fanaticism buff itself. (Grants 75% more cast speed, reduced skill cost, and increased area of effect)', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:Fanaticism', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' }, { type: 'Condition', var: 'CanGainFanaticism' });
	} },
	{ var: 'conditionHitsAlwaysStun', type: 'check', label: 'Do your hits always Stun?', ifCond: 'AlwaysStunning', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AlwaysStunning', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionHitsAlwaysHeavyStun', type: 'check', label: 'Do your hits always Heavy Stun?', ifCond: 'AlwaysHeavyStunning', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AlwaysHeavyStunning', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierPvpTvalueOverride', type: 'count', label: 'PvP Tvalue override (ms):', ifFlag: 'isPvP', tooltip: 'Tvalue in milliseconds. This overrides the Tvalue of a given skill, for instance any with fixed Tvalues, or modified Tvalues', apply: (val, modList, enemyModList) => {
		modList.NewMod('MultiplierPvpTvalueOverride', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierPvpDamage', type: 'count', label: 'Custom PvP Damage multiplier percent:', ifFlag: 'isPvP', tooltip: 'This multiplies the damage of a given skill in pvp, for instance any with damage multiplier specific to pvp (from skill or support or item like sire of shards)', apply: (val, modList, enemyModList) => {
		modList.NewMod('PvpDamageMultiplier', 'MORE', val - 100, 'Config');
	} },
	{ var: 'reservedNightguard', type: 'count', label: 'Reserved Nightguard:', ifFlag: 'PlayerHasNightguard', apply: (val, modList, enemyModList) => {
		modList.NewMod('ReservedNightguard', 'BASE', val, 'Config');
	} },
	{ var: 'multiplierHazardsTriggeredRecently', type: 'count', label: '# of Hazards triggered recently:', ifMult: 'HazardsTriggeredRecently', ifFlag: 'CanCreateHazards', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:HazardsTriggeredRecently', 'BASE', Math.max(val,0), 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierHazardsTriggeredPast8s', type: 'count', label: '# of Hazards triggered in past 8s:', ifMult: 'HazardsTriggeredPast8s', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:HazardsTriggeredPast8s', 'BASE', Math.max(val, 0), 'Config', { type: 'Condition', var: 'Combat' });
	} },
	// Section: Effective DPS options
	{ section: 'For Effective DPS', col: 1 },
	{ var: 'enemyDistance', type: 'count', label: 'Distance to enemy:', tooltip: '10 units equals 1 metre\nPlayer and Minion Attacks incur an Accuracy penalty based on distance from the origin of the damage to the target,\nwith no penalty for targets within 2 metres and up to 90% less Accuracy for targets further than 12 metres away-', defaultPlaceholderState: 20, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:enemyDistance', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'skillForkCount', type: 'count', label: '# of times Skill has Forked:', ifFlag: 'forking', apply: (val, modList, enemyModList) => {
		modList.NewMod('ForkedCount', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'skillChainCount', type: 'count', label: '# of times Skill has Chained:', ifStat: ['Chain', 'ChainRemaining'], ifFlag: 'chaining', apply: (val, modList, enemyModList) => {
		modList.NewMod('ChainCount', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'skillPierceCount', type: 'count', label: '# of times Skill has Pierced:', ifStat: 'PiercedCount', ifFlag: 'piercing', apply: (val, modList, enemyModList) => {
		modList.NewMod('PiercedCount', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierBoltsReloadedPer4Seconds', type: 'countAllowZero', label: '# bolts reloaded past 4 seconds', tooltip: 'Override number of bolts reloaded in the past 4 seconds.\nUsed to calculate damage bonus from Rapid Clip support.\nAssumes calculated average if no value is specified.', ifSkill: 'Rapid Clip', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:BoltsReloadedPastFourSeconds', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierBoltsReloadedPer8Seconds', type: 'countAllowZero', label: '# bolts reloaded past 8 seconds', tooltip: 'Override number of bolts reloaded in the past 8 seconds.\nUsed to calculate damage bonus from Fresh Clip support.\nAssumes calculated average if no value is specified.', ifSkill: 'Fresh Clip', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:BoltsReloadedPastEightSeconds', 'OVERRIDE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierDifferentAmmoFired', type: 'count', label: '# different Ammo Types Shot past 10s', tooltip: 'Number of different Ammunition types used in tha past 10s', ifMult: 'DifferentAmmoFired', defaultPlaceholderState: 1, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:DifferentAmmoFired', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierDifferentGrenadeFired', type: 'count', label: '# different Grenade Types Shot past 10s', tooltip: 'Number of different Grenade types used in tha past 10s', ifMult: 'DifferentGrenadeFired', defaultPlaceholderState: 1, apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:DifferentGrenadeFired', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionAtCloseRange', type: 'check', label: 'Is the enemy at Close Range?', ifCond: 'AtCloseRange', apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:AtCloseRange', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'enemyMultiplierEnemyPresenceSeconds', type: 'count', label: 'Enemy in Your Presence Duration', tooltip: 'Number of seconds the enemy has been in your presence.', ifEnemyMult: 'EnemyPresenceSeconds', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:EnemyPresenceSeconds', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyExitedPresenceRecently', type: 'check', label: 'Enemy exited Presence Recently?', ifEnemyCond: 'ExitedPresenceRecently', tooltip: 'Enemy has exited your Presence recently', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:ExitedPresenceRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	// Path of Building gives this one the same var as the option above; kept as it is.
	{ var: 'conditionEnemyExitedPresenceRecently', type: 'check', label: 'Enemy entered Presence Recently?', ifEnemyCond: 'EnteredPresenceRecently', tooltip: 'Enemy has entered your Presence recently', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:EnteredPresenceRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyMoving', type: 'check', label: 'Is the enemy Moving?', ifMod: 'BleedChance', tooltip: 'Bleeding deals an extra 100% damage while the target is moving, or if the Bleeding is Aggravated', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Moving', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionBleedAggravated', type: 'check', label: 'Is the Bleed Aggravated?', ifMod: 'BleedChance', tooltip: 'Bleeding deals an extra 100% damage while the target is moving, or if the Bleeding is Aggravated', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:BleedAggravated', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyFullLife', type: 'check', label: 'Is the enemy on Full ^xE05030Life?', ifEnemyCond: 'FullLife', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:FullLife', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyLowLife', type: 'check', label: 'Is the enemy on Low ^xE05030Life?', ifEnemyCond: 'LowLife', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:LowLife', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyArmourBroken', type: 'check', label: 'Is enemy Armour Broken?', ifFlag: 'Condition:CanArmourBreak', tooltip: "Some Skills, Items, Support Gems and other effects can Break Armour, which lowers a target's Armour by a specified amount.\nIf this brings the target's Armour value to 0, their Armour is Fully Broken for 12 seconds.", apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:ArmourFullyBroken', 'FLAG', true, 'ArmourBreak', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:ArmourBrokenBelowZeroMax', 'FLAG', true, 'ArmourBreak', { type: 'Condition', var: 'Effective' }, { type: 'ActorCondition', actor: 'enemy', var: 'CanArmourBreakBelowZero' });
		enemyModList.NewMod('Armour', 'OVERRIDE', 0, 'ArmourBreak', { type: 'Condition', var: 'ArmourFullyBroken' }, { type: 'GlobalEffect', effectType: 'Debuff', effectName: 'ArmourBreak' }, { type: 'ActorCondition', actor: 'enemy', var: 'CanArmourBreakBelowZero', neg: true });
	} },
	{ var: 'multiplierArmourBreak', type: 'count', label: '# of Broken Armour (if not maximum):', ifOption: 'conditionEnemyArmourBroken', tooltip: 'Use this field to set a custom Armour Break value.\nIf left empty or set to 0, Fully Broken Armour will be assumed.\nArmour cannot be broken below 0 unless stated otherwise.\nIf so, Armour can be broken up to the inverse of its original value.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:ArmourBroken', 'FLAG', val > 0, 'ArmourBreak', { type: 'Condition', var: 'Effective' }); // only activate if value > 0 is entered
		enemyModList.ReplaceMod('Condition:ArmourFullyBroken', 'FLAG', val < 1, 'ArmourBreak', { type: 'Condition', var: 'Effective' }, { type: 'ActorCondition', actor: 'enemy', var: 'CanArmourBreakBelowZero', neg: true }); // disable FullyBrokenArmour if value >= 1 is entered
		enemyModList.ReplaceMod('Condition:ArmourBrokenBelowZeroMax', 'FLAG', val < 1, 'ArmourBreak', { type: 'Condition', var: 'Effective' }, { type: 'ActorCondition', actor: 'enemy', var: 'CanArmourBreakBelowZero' });
		enemyModList.NewMod('Multiplier:ArmourBreakStack', 'BASE', val, 'ArmourBreak', { type: 'Condition', var: 'ArmourBroken' });
		enemyModList.NewMod('Armour', 'BASE', -1, 'ArmourBreak', { type: 'Multiplier', var: 'ArmourBreakStack' }, { type: 'GlobalEffect', effectType: 'Debuff', effectName: 'ArmourBreak' });
	} },
	{ var: 'conditionEnemyCursed', type: 'check', label: 'Is the enemy Cursed?', ifEnemyCond: 'Cursed', tooltip: 'The enemy will automatically be considered to be Cursed if you have at least one curse enabled,\nbut you can use this option to force it if necessary.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Cursed', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyDazed', type: 'check', label: 'Is the enemy Dazed?', tooltip: 'Dazed enemies take 50% more stun buildup for 8 seconds.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Dazed', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyStunned', type: 'check', label: 'Is the enemy Stunned?', ifEnemyCond: 'Stunned', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Stunned', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyHeavyStunned', type: 'check', label: 'Is the enemy Heavy Stunned?', ifEnemyCond: 'HeavyStunned', tooltip: 'This also implies that the enemy is stunned.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:HeavyStunned', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:Stunned', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:Immobilised', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyBleeding', type: 'check', label: 'Is the enemy Bleeding?', ifEnemyCond: 'Bleeding', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Bleeding', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierBleedsOnEnemy', type: 'count', label: '# of Bleeds on enemy (if not average):', ifFlag: 'BleedCanStack', implyCond: 'Bleeding', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:BleedStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'multiplierRuptureStacks', type: 'count', label: '# of Rupture stacks?', ifFlag: 'Condition:CanInflictRupture', tooltip: 'Rupture applies more bleed damage and faster bleeds for 3 seconds, up to 3 stacks', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:RuptureStack', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierIncisionStackCount', type: 'count', label: '# of Incision Stacks:', ifFlag: 'Condition:CanInflictIncision', tooltip: 'Incision applies 10% chance to Bleed the enemy, up to 10 stacks.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:IncisionStack', 'BASE', Math.min(val, 10), 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierFaerieFireStackCount', type: 'count', label: '# of Faerie Fire Stacks:', ifFlag: 'Condition:CanInflictFaerieFire', tooltip: 'Each Faerie Fire Debuff causes Hits against the affected target to Gain 2% of damage as Extra Damage of a random Element.\nThe Debuff lasts 8 seconds, and up to 10 can be applied to each target.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:FaerieFireStack', 'BASE', Math.min(val, 10), 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyPoisoned', type: 'check', label: 'Is the enemy Poisoned?', ifEnemyCond: 'Poisoned', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Poisoned', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierPoisonOnEnemy', type: 'count', label: '# of Poisons on enemy (if not average):', ifFlag: 'PoisonCanStack', implyCond: 'Poisoned', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:PoisonStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierPoisonsConverted', type: 'count', label: '# of Poisons converted:', ifSkill: 'Acidic Concoction',
		tooltip: "Number of regular Poisons converted to Necrotic Poison by Acidic Concoction.\nIf you hit multiple enemies, use the highest number converted on a single enemy.\nThis increases the Gas Cloud's damage and area of effect.",
		apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:PoisonsConverted', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'decayInflictedPerSecond', type: 'count', label: 'Additional Decay inflicted per second:', ifFlag: 'DecayInteraction', tooltip: 'Decay inflicted on the enemy per second by sources Path of Building does not calculate,\nsuch as Herald of Chayula or allies.\nThis is added to the Decay inflicted by your skills when working out how long the enemy has Decay.', apply: (val, modList, enemyModList) => {
		modList.NewMod('DecayInflictedPerSecond', 'BASE', val, 'Config');
	} },
	{ var: 'conditionEnemyAlwaysDecayed', type: 'check', label: 'Does the enemy always have Decay?', ifFlag: 'DecayInteraction', tooltip: 'Skills that remove Decay deal their extra damage all of the time, instead of only as long as\nthe Decay you inflict lasts.\nUse this for burst damage against an enemy that is already fully Decayed.', apply: (val, modList, enemyModList) => {
		modList.NewMod('EnemyAlwaysDecayed', 'FLAG', true, 'Config');
	} },
	{ var: 'multiplierCurseExpiredOnEnemy', type: 'count', label: '#% of Curse Expired on enemy:', ifEnemyMult: 'CurseExpired', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:CurseExpired', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierCurseDurationExpiredOnEnemy', type: 'count', label: 'Curse Duration Expired on enemy:', ifEnemyMult: 'CurseDurationExpired', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:CurseDurationExpired', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierWitheredStackCount', type: 'count', label: '# of Withered Stacks:', ifFlag: 'Condition:CanWither', tooltip: 'Withered applies 5% increased Damage over Time taken per stack to the enemy, up to 10 stacks.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:WitheredStack', 'BASE', Math.max(Math.min(val, 10), 0), 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierCorrosionStackCount', type: 'count', label: '# of Corrosion Stacks:', ifFlag: 'Condition:CanCorrode', tooltip: 'Each stack of Corrosion applies -5000 to total Armour and -1000 to total ^x33FF77Evasion Rating ^7to the enemy.\nCorrosion lasts 4 seconds and refreshes the duration of existing Corrosion stacks\nCorrosion has no stack limit', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:CorrosionStack', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Armour', 'BASE', -5000, 'Corrosion', { type: 'Multiplier', var: 'CorrosionStack' }, { type: 'ActorCondition', actor: 'enemy', var: 'CanCorrode' });
		enemyModList.NewMod('Evasion', 'BASE', -1000, 'Corrosion', { type: 'Multiplier', var: 'CorrosionStack' }, { type: 'ActorCondition', actor: 'enemy', var: 'CanCorrode' });
	} },
	{ var: 'multiplierEnsnaredStackCount', type: 'count', label: '# of Ensnare Stacks:', ifSkill: 'Ensnaring Arrow', tooltip: 'While ensnared, enemies take increased Projectile Damage from Attack Hits\nEnsnared enemies always count as moving, and have less movement speed while trying to break the snare.', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:EnsnareStackCount', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:Moving', 'FLAG', true, 'Config', { type: 'MultiplierThreshold', actor: 'enemy', var: 'EnsnareStackCount', threshold: 1 });
	} },
	{ var: 'conditionEnemyMaimed', type: 'check', label: 'Is the enemy Maimed?', tooltip: "In addition to allowing 'against Maimed Enemies' modifiers to apply,\n Maim applies the following effects.\n -30% Reduced Movement Speed \n -15% Reduced ^x33FF77Evasion", apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Maimed', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyHindered', type: 'check', label: 'Is the enemy Hindered?', ifEnemyCond: 'Hindered', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Hindered', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyBlinded', type: 'check', label: 'Is the enemy Blinded?', tooltip: "In addition to allowing 'against Blinded Enemies' modifiers to apply,\n Blind applies the following effects.\n -20% Less Accuracy \n -20% Less ^x33FF77Evasion", apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Blinded', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'overrideBuffBlinded', type: 'count', label: 'Effect of Blind (if not maximum):', ifOption: 'conditionEnemyBlinded', tooltip: 'If you have a guaranteed source of Blind, the strongest one will apply.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('BlindEffect', 'OVERRIDE', val, 'Config', {type: 'GlobalEffect', effectType: 'Buff' });
	} },
	{ var: 'conditionEnemyPinned', type: 'check', label: 'Is the enemy Pinned?', get tooltip() { return `Pinned enemies cannot move, be moved or Evade. They are Light Stunned when they become Pinned.\nPin lasts ${data.gameConstants.PinDuration} seconds on enemies by default.`; }, apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Pinned', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:Immobilised', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('CannotEvade', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:StunnedRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyTaunted', type: 'check', label: 'Is the enemy Taunted?', ifEnemyCond: 'Taunted', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Taunted', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyDebilitated', type: 'check', label: 'Is the enemy Debilitated?', ifMod: 'DebilitateChance', tooltip: 'Debilitated enemies deal 10% less damage.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Debilitated', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyImmobilised', type: 'check', label: 'Is the enemy Immobilised?', ifEnemyCond: 'Immobilised', tooltip: 'A target is immobilised if it cannot move, for example due to being Frozen, Pinned, Heavy Stunned, or Electrocuted.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Immobilised', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyPacified', type: 'check', label: 'Is the enemy Pacified?', ifSkill: 'Pacify', tooltip: "Enemies are Pacified after 60% of Pacify's duration has expired", apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Pacified', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyAffectedByHazardRecently', type: 'check', label: 'Enemy affected by Hazard recently?', ifEnemyCond: 'AffectedByHazardRecently', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:AffectedByHazardRecently', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyBurning', type: 'check', label: 'Is the enemy ^xB97123Burning?', ifEnemyCond: 'Burning', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Burning', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyIgnited', type: 'check', label: 'Is the enemy ^xB97123Ignited?', ifEnemyCond: 'Ignited', implyCond: 'Burning', tooltip: 'This also implies that the enemy is ^xB97123Burning.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Ignited', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierIgniteOnEnemy', type: 'count', label: '# of ^xB97123Ignites^7 on enemy (if not average):', ifFlag: 'IgniteCanStack', implyCond: 'Ignited', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:IgniteStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyScorched', type: 'check', ifFlag: 'inflictScorch', label: 'Is the enemy ^xB97123Scorched?', tooltip: '^xB97123Scorched ^7enemies have lowered elemental resistances, up to -30%.\nThis option will also allow you to input the effect of ^xB97123Scorched.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Scorched', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:ScorchedConfig', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionScorchedEffect', type: 'count', label: 'Effect of ^xB97123Scorched:', ifOption: 'conditionEnemyScorched', tooltip: 'This effect will only be applied while you can inflict ^xB97123Scorched.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('ScorchVal', 'BASE', val, 'Config', { type: 'Condition', var: 'ScorchedConfig' });
	} },
	{ var: 'ScorchStacks', type: 'countAllowZero', label: '^xB97123Scorch ^7Stacks', ifFlag: 'ScorchCanStack', ifOption: 'conditionEnemyScorched', defaultPlaceholderState: 1, tooltip: 'Amount of stacks of ^xB97123Scorch ^7applied to the enemy.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:ScorchStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyOnScorchedGround', type: 'check', label: 'Is the enemy on ^xB97123Scorched ^7Ground?', tooltip: 'This also implies that the enemy is ^xB97123Scorched.', ifEnemyCond: 'OnScorchedGround', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Scorched', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:OnScorchedGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyChilled', type: 'check', label: 'Is the enemy ^x3F6DB3Chilled?', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Chilled', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:ChilledConfig', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierChilledByYouSeconds', type: 'count', label: 'Seconds of chill on enemy?', ifEnemyCond: 'ChilledByYou', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:ChilledByYouSeconds', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		enemyModList.NewMod('Condition:ChilledByYou', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyChilledEffect', type: 'count', label: 'Effect of ^x3F6DB3Chill:', ifOption: 'conditionEnemyChilled', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('ChillVal', 'BASE', val, 'Chill', { type: 'Condition', var: 'ChilledConfig' });
	} },
	{ var: 'ChillStacks', type: 'count', label: '^xADAA47Chill ^7Stacks', ifFlag: 'ChillCanStack', ifOption: 'conditionEnemyChilled', defaultPlaceholderState: 1, tooltip: 'Amount of stacks of ^xADAA47Chill ^7applied to the enemy.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:ChillStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyChilledByYourHits', type: 'check', ifEnemyCond: 'ChilledByYourHits', label: 'Is the enemy ^x3F6DB3Chilled ^7by your Hits?', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Chilled', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:ChilledByYourHits', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'HoarfrostStacks', type: 'count', label: '^x3F6DB3Hoarfrost ^7Stacks', ifFlag: 'HitsCanInflictHoarfrost', tooltip: 'Amount of stacks of ^x3F6DB3Hoarfrost ^7applied to the enemy.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('HoarfrostFreezeDuration', 'INC', val * 20, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyFrozen', type: 'check', label: 'Is the enemy ^x3F6DB3Frozen?', ifEnemyCond: 'Frozen', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Frozen', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:Immobilised', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierFrozenByYouSeconds', type: 'count', label: 'Seconds of freeze on enemy?', ifEnemyCond: 'FrozenByYou', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:FrozenByYouSeconds', 'BASE', val, 'Config', { type: 'Condition', var: 'Combat' });
		enemyModList.NewMod('Condition:FrozenByYou', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyOnChilledGround', type: 'check', label: 'Is the enemy on ^x3F6DB3Chilled ^7Ground?', ifEnemyCond: 'OnChilledGround', implyCond: 'Chilled', tooltip: 'This also implies that the enemy is ^x3F6DB3Chilled.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:OnChilledGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:Chilled', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyBrittle', type: 'check', ifFlag: 'inflictBrittle', label: 'Is the enemy ^x3F6DB3Brittle?', tooltip: 'Hits against ^x3F6DB3Brittle ^7enemies have up to +6% Critical Strike Chance.\nThis option will also allow you to input the effect of ^x3F6DB3Brittle.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Brittle', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:BrittleConfig', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionBrittleEffect', type: 'count', label: 'Effect of ^x3F6DB3Brittle:', ifOption: 'conditionEnemyBrittle', tooltip: 'This effect will only be applied while you can inflict ^x3F6DB3Brittle.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('BrittleVal', 'BASE', val, 'Config', { type: 'Condition', var: 'BrittleConfig' });
	} },
	{ var: 'conditionEnemyOnBrittleGround', type: 'check', label: 'Is the enemy on ^xADAA47Brittle ^7Ground?', tooltip: 'This also implies that the enemy is ^xADAA47Brittle.', ifEnemyCond: 'OnBrittleGround', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Brittle', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:OnBrittleGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyShocked', type: 'check', label: 'Is the enemy ^xADAA47Shocked?', tooltip: "In addition to allowing any 'against ^xADAA47Shocked ^7Enemies' modifiers to apply,\nthis will allow you to input the effect of the ^xADAA47Shock ^7applied to the enemy.", apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Shocked', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:ShockedConfig', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionShockEffect', type: 'count', label: 'Effect of ^xADAA47Shock^7 (if not maximum):', ifOption: 'conditionEnemyShocked', tooltip: 'If you have a guaranteed source of ^xADAA47Shock^7,\nthe strongest one will apply instead unless this option would apply a stronger ^xADAA47Shock.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('ShockVal', 'BASE', val, 'Shock', { type: 'Condition', var: 'ShockedConfig' });
	} },
	{ var: 'ShockStacks', type: 'count', label: '^xADAA47Shock ^7Stacks', ifFlag: 'ShockCanStack', ifOption: 'conditionEnemyShocked', defaultPlaceholderState: 1, tooltip: 'Amount of stacks of ^xADAA47Shock ^7applied to the enemy.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Multiplier:ShockStacks', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyElectrocuted', type: 'check', label: 'Is the enemy ^xADAA47Electrocuted?', ifEnemyCond: 'Electrocuted', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Electrocuted', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:Immobilised', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyOnShockedGround', type: 'check', label: 'Is the enemy on ^xADAA47Shocked ^7Ground?', tooltip: 'This also implies that the enemy is ^xADAA47Shocked.', ifEnemyCond: 'OnShockedGround', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Shocked', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:OnShockedGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemySapped', type: 'check', ifFlag: 'inflictSap', label: 'Is the enemy ^xADAA47Sapped?', tooltip: '^xADAA47Sapped ^7enemies deal less damage, up to 20%.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Sapped', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:SappedConfig', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionSapEffect', type: 'count', label: 'Effect of ^xADAA47Sap:', ifOption: 'conditionEnemySapped', tooltip: 'If you have a guaranteed source of ^xADAA47Sap^7,\nthe strongest one will apply instead unless this option would apply a stronger ^xADAA47Sap.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('SapVal', 'BASE', val, 'Sap', { type: 'Condition', var: 'SappedConfig' });
	} },
	{ var: 'conditionEnemyOnSappedGround', type: 'check', label: 'Is the enemy on ^xADAA47Sapped ^7Ground?', tooltip: 'This also implies that the enemy is ^xADAA47Sapped.', ifEnemyCond: 'OnSappedGround', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Sapped', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('Condition:OnSappedGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'multiplierFreezeShockIgniteOnEnemy', type: 'count', label: '# of ^x3F6DB3Freeze ^7/ ^xADAA47Shock ^7/ ^xB97123Ignite ^7on enemy:', ifMult: 'FreezeShockIgniteOnEnemy', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:FreezeShockIgniteOnEnemy', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyFireExposure', type: 'check', label: 'Is the enemy Exposed to ^xB97123Fire?', ifFlag: 'Condition:CanApplyFireExposure', tooltip: 'This applies -30% ^xB97123Fire Resistance ^7to the enemy.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('FireExposure', 'BASE', 30, 'Config', { type: 'Condition', var: 'Effective' }, { type: 'ActorCondition', actor: 'enemy', var: 'CanApplyFireExposure' });
	} },
	{ var: 'conditionEnemyColdExposure', type: 'check', label: 'Is the enemy Exposed to ^x3F6DB3Cold?', ifFlag: 'Condition:CanApplyColdExposure', tooltip: 'This applies -30% ^x3F6DB3Cold Resistance ^7to the enemy.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('ColdExposure', 'BASE', 30, 'Config', { type: 'Condition', var: 'Effective' }, { type: 'ActorCondition', actor: 'enemy', var: 'CanApplyColdExposure' });
	} },
	{ var: 'conditionEnemyLightningExposure', type: 'check', label: 'Is the enemy Exposed to ^xADAA47Lightning?', ifFlag: 'Condition:CanApplyLightningExposure', tooltip: 'This applies -30% ^xADAA47Lightning Resistance ^7to the enemy.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('LightningExposure', 'BASE', 30, 'Config', { type: 'Condition', var: 'Effective' }, { type: 'ActorCondition', actor: 'enemy', var: 'CanApplyLightningExposure' });
	} },
	{ var: 'conditionEnemyIsolated', type: 'check', label: 'Is the enemy Isolated?', ifEnemyCond: 'Isolated', tooltip: 'A target is Isolated if none of its allies are within 6m of it.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Isolated', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyIntimidated', type: 'check', label: 'Is the enemy Intimidated?', tooltip: 'Intimidate is a Debuff that inflicts 10% increased damage taken and 10% reduced damage dealt.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Intimidated', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyCrushed', type: 'check', label: 'Is the enemy Crushed?', tooltip: 'Crushed enemies have 15% reduced Physical Damage Reduction.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Crushed', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionNearLinkedTarget', type: 'check', label: 'Is the enemy near you Linked target?', ifEnemyCond: 'NearLinkedTarget', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:NearLinkedTarget', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyUnnerved', type: 'check', label: 'Is the enemy Unnerved?', tooltip: 'Unnerved enemies take 10% increased Spell Damage.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:Unnerved', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyCriticalWeakness', type: 'check', label: 'Is the enemy Critically Weak', ifFlag: 'ApplyCriticalWeakness', tooltip: 'Hits against Critically Weak enemies gain up to +10% to Total Critical Hit Chance. Critical Weakness lasts 8 seconds by default.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:ApplyCriticalWeakness', 'FLAG', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'enemyCriticalWeaknessStacks', type: 'countAllowZero', label: 'Critical Weakness stacks:', ifOption: 'conditionEnemyCriticalWeakness', tooltip: 'Each stack adds +1% to Total Critical Hit Chance against the enemy, up to 10 stacks.', defaultPlaceholderState: 10, apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('SelfCritChance', 'BASE', Math.max(Math.min(val, 10), 0), 'Critical Weakness', { type: 'Condition', var: 'ApplyCriticalWeakness' });
	} },
	{ var: 'conditionEnemyCoveredInAsh', type: 'check', label: 'Is the enemy covered in Ash?', tooltip: 'Covered in Ash applies the following to the enemy:\n\t20% increased ^xB97123Fire ^7Damage taken\n\t20% less Movement Speed', apply: (val, modList, enemyModList) => {
		modList.NewMod('CoveredInAshEffect', 'BASE', 20, 'Covered in Ash');
	} },
	{ var: 'conditionEnemyCoveredInFrost', type: 'check', label: 'Is the enemy covered in Frost?', tooltip: 'Covered in Frost applies the following to the enemy:\n\t20% increased ^x3F6DB3Cold ^7Damage taken\n\t50% less Critical Strike Chance', apply: (val, modList, enemyModList) => {
		modList.NewMod('CoveredInFrostEffect', 'BASE', 20, 'Covered in Frost');
	} },
	{ var: 'conditionEnemyHasOpenWeakness', type: 'check', label: 'Does enemy have Open Weakness?', ifCond: 'EnemyHasOpenWeakness', apply: (val, modList, enemyModList) => {
		// This one means the enemy you're targeting has open weakness
		modList.NewMod('Condition:EnemyHasOpenWeakness', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionOpenWeaknessEnemyPresence', type: 'check', label: 'Enemy Open Weakness Presence?', ifCond: 'OpenWeaknessEnemyPresence', apply: (val, modList, enemyModList) => {
		// This one means there's an enemy that has open weakness "nearby"
		modList.NewMod('Condition:OpenWeaknessEnemyPresence', 'FLAG', true, 'Config', { type: 'Condition', var: 'Combat' });
	} },
	{ var: 'conditionEnemyOnConsecratedGround', type: 'check', label: 'Is the enemy on Consecrated Ground?', ifEnemyCond: 'OnConsecratedGround', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:OnConsecratedGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyHaveEnergyShield', type: 'check', label: 'Does the enemy have ^x88FFFFEnergy Shield^7?', ifEnemyCond: 'HaveEnergyShield', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:HaveEnergyShield', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyOnProfaneGround', type: 'check', label: 'Is the enemy on Profane Ground?', ifFlag: 'Condition:CreateProfaneGround', tooltip: 'Enemies on Profane Ground receive the following modifiers:\n\t10% increased Effect of Curses\n\t100% increased chance to be Critically Hit', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:OnProfaneGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
		enemyModList.NewMod('CurseEffectOnSelf', 'INC', 10, 'Config', { type: 'Condition', var: 'OnProfaneGround' });
		enemyModList.NewMod('SelfCritChance', 'INC', 100, 'Config', { type: 'Condition', var: 'OnProfaneGround' });
	} },
	{ var: 'multiplierEnemyAffectedByGraspingVines', type: 'count', label: '# of Grasping Vines affecting enemy:', ifMult: 'GraspingVinesAffectingEnemy', apply: (val, modList, enemyModList) => {
		modList.NewMod('Multiplier:GraspingVinesAffectingEnemy', 'BASE', val, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyOnFungalGround', type: 'check', label: 'Is the enemy on Fungal Ground?', ifCond: ['OnFungalGround', 'CreateFungalGround'], tooltip: 'Enemies on your Fungal Ground have -10% to all Resistances.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:OnFungalGround', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyInChillingArea', type: 'check', label: 'Is the enemy in a ^x3F6DB3Chilling ^7area?', ifEnemyCond: 'InChillingArea', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:InChillingArea', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyInFrostGlobe', type: 'check', label: 'Is the enemy in the Frost Shield area?', ifEnemyCond: 'EnemyInFrostGlobe', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:EnemyInFrostGlobe', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'enemyConditionHitByFireDamage', type: 'check', label: 'Enemy was Hit by ^xB97123Fire ^7Damage?', ifFlag: 'ElementalEquilibrium', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:HitByFireDamage', 'FLAG', true, 'Config');
	} },
	{ var: 'enemyConditionHitByColdDamage', type: 'check', label: 'Enemy was Hit by ^x3F6DB3Cold ^7Damage?', ifFlag: 'ElementalEquilibrium', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:HitByColdDamage', 'FLAG', true, 'Config');
	} },
	{ var: 'enemyConditionHitByLightningDamage', type: 'check', label: 'Enemy was Hit by ^xADAA47Light. ^7Damage?', ifFlag: 'ElementalEquilibrium', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:HitByLightningDamage', 'FLAG', true, 'Config');
	} },
	{ var: 'enemyInRFOrScorchingRay', type: 'check', label: 'Is the enemy in RF or Scorching Ray:', ifCond: 'InRFOrScorchingRay', ifSkill: ['Righteous Fire', 'Scorching Ray'], includeTransfigured: true, apply: (val, modList, enemyModList) => {
		modList.NewMod('Condition:InRFOrScorchingRay', 'FLAG', true, 'Config');
	} },
	{ var: 'EEIgnoreHitDamage', type: 'check', label: 'Ignore Skill Hit Damage?', ifFlag: 'ElementalEquilibrium', tooltip: 'This option prevents EE from being reset by the hit damage of your main skill.' },
	{ var: 'conditionBetweenYouAndLinkedTarget', type: 'check', label: 'Is the enemy in your Link beams?', ifEnemyCond: 'BetweenYouAndLinkedTarget', tooltip: 'This option sets whether an enemy is between you and your linked target.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:BetweenYouAndLinkedTarget', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'conditionEnemyFireResZero', type: 'check', label: 'Enemy hit you with ^xB97123Fire Damage^7?', ifFlag: 'Condition:HaveTrickstersSmile', tooltip: 'This option sets whether or not the enemy has hit you with ^xB97123Fire Damage^7 in the last 4 seconds.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('FireResist', 'OVERRIDE', 0, 'Config', { type: 'Condition', var: 'Effective'}, { type: 'ActorCondition', actor: 'enemy', var: 'HaveTrickstersSmile' });
	} },
	{ var: 'conditionEnemyColdResZero', type: 'check', label: 'Enemy hit you with ^x3F6DB3Cold Damage^7?', ifFlag: 'Condition:HaveTrickstersSmile', tooltip: 'This option sets whether or not the enemy has hit you with ^x3F6DB3Cold Damage^7 in the last 4 seconds.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('ColdResist', 'OVERRIDE', 0, 'Config', { type: 'Condition', var: 'Effective'}, { type: 'ActorCondition', actor: 'enemy', var: 'HaveTrickstersSmile' });
	} },
	{ var: 'conditionEnemyLightningResZero', type: 'check', label: 'Enemy hit you with ^xADAA47Light. Damage^7?', ifFlag: 'Condition:HaveTrickstersSmile', tooltip: 'This option sets whether or not the enemy has hit you with ^xADAA47Lightning Damage^7 in the last 4 seconds.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('LightningResist', 'OVERRIDE', 0, 'Config', { type: 'Condition', var: 'Effective'}, { type: 'ActorCondition', actor: 'enemy', var: 'HaveTrickstersSmile' });
	} },
	// Section: Enemy Stats
	{ section: 'Enemy Stats', col: 2 },
	{ var: 'enemyLevel', type: 'count', label: 'Enemy Level:', tooltip: 'This overrides the default enemy level used to estimate your hit, ^x33FF77evade ^7chance, and damage reduction.\n\nThe maximum level for normal enemies and all bosses is 85.\n\nThe default level of normal enemies and bosses scales with player level unless manually set.\n\nThe default and minimum level for pinnacle bosses and uber pinnacle bosses is 82.' },
	{ var: 'conditionEnemyRareOrUnique', type: 'check', label: 'Is the enemy Rare?', ifFlag: ['CanCull','CritCanCull'], tooltip: 'The enemy will automatically be considered to be Unique if they are a Boss.\nUsed to set base Culling Strike Threshold.', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Condition:RareOrUnique', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
	} },
	{ var: 'enemyIsBoss', type: 'list', label: 'Is the enemy a Boss?', defaultIndex: 3, get tooltip() { return data.enemyIsBossTooltip; }, list: [{val: 'None',label: 'No'},{val: 'Boss',label: 'Standard Boss'},{val: 'Pinnacle',label: 'Guardian/Pinnacle Boss'},{val: 'Uber',label: 'Uber Pinnacle Boss'}], apply: (val, modList, enemyModList, build) => {
		// These defaults are here so that the placeholders get reset correctly
		build.configTab.varControls['enemySpeed'].SetPlaceholder(700, true);
		build.configTab.varControls['enemyCritChance'].SetPlaceholder(5, true);
		build.configTab.varControls['enemyCritDamage'].SetPlaceholder(data.monsterConstants['base_critical_hit_damage_bonus'], true);
		if (val === 'None') {
			let defaultResist = '';
			build.configTab.varControls['enemyLightningResist'].SetPlaceholder(defaultResist, true);
			build.configTab.varControls['enemyColdResist'].SetPlaceholder(defaultResist, true);
			build.configTab.varControls['enemyFireResist'].SetPlaceholder(defaultResist, true);
			build.configTab.varControls['enemyChaosResist'].SetPlaceholder(defaultResist, true);

			let defaultLevel = 82;
			build.configTab.varControls['enemyLevel'].SetPlaceholder(build.characterLevel, true);
			build.configTab.UpdateLevel();
			if (isSet(build.configTab.enemyLevel)) {
				defaultLevel = build.configTab.enemyLevel;
			}

			let defaultDamage = round(data.monsterDamageTable[defaultLevel] * 1.5 * data.misc.normalEnemyDPSMult);
			build.configTab.varControls['enemyPhysicalDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyLightningDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyColdDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyFireDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyChaosDamage'].SetPlaceholder(round(defaultDamage / 2.5), true);

			let defaultPen = '';
			build.configTab.varControls['enemyPhysicalOverwhelm'].SetPlaceholder(defaultPen, true);
			build.configTab.varControls['enemyLightningPen'].SetPlaceholder(defaultPen, true);
			build.configTab.varControls['enemyColdPen'].SetPlaceholder(defaultPen, true);
			build.configTab.varControls['enemyFirePen'].SetPlaceholder(defaultPen, true);

			build.configTab.varControls['enemyArmour'].SetPlaceholder(data.monsterArmourTable[defaultLevel], true);
			build.configTab.varControls['enemyEvasion'].SetPlaceholder(data.monsterEvasionTable[defaultLevel], true);
		} else if (val === 'Boss') {
			enemyModList.NewMod('Condition:Unique', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
			enemyModList.NewMod('Condition:RareOrUnique', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
			enemyModList.NewMod('CurseEffectOnSelf', 'MORE', -50, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique13
			enemyModList.NewMod('ExposureEffectOnSelf', 'MORE', -50, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique14
			enemyModList.NewMod('KnockbackDistanceOnSelf', 'MORE', -75, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique12
			enemyModList.NewMod('SlowEffectOnSelf', 'MORE', -50, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique11
			enemyModList.NewMod('MinimumMovementSpeed', 'BASE', 20, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique9
			enemyModList.NewMod('PoiseThreshold', 'MORE', 500, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique2
			enemyModList.NewMod('PoiseThreshold', 'MORE', 213, 'Map Boss', { type: 'Condition', var: 'Effective' });
			modList.NewMod('WarcryPower', 'BASE', 20, 'Boss');
			modList.NewMod('Multiplier:EnemyPower', 'BASE', 20, 'Boss');

			let defaultEleResist = 30;
			build.configTab.varControls['enemyLightningResist'].SetPlaceholder(defaultEleResist, true);
			build.configTab.varControls['enemyColdResist'].SetPlaceholder(defaultEleResist, true);
			build.configTab.varControls['enemyFireResist'].SetPlaceholder(defaultEleResist, true);
			build.configTab.varControls['enemyChaosResist'].SetPlaceholder(0, true);

			let defaultLevel = 82;
			build.configTab.varControls['enemyLevel'].SetPlaceholder(build.characterLevel, true);
			build.configTab.UpdateLevel();
			if (isSet(build.configTab.enemyLevel)) {
				defaultLevel = build.configTab.enemyLevel;
			}

			let defaultDamage = round(data.monsterDamageTable[defaultLevel] * 1.5  * data.misc.stdBossDPSMult);
			build.configTab.varControls['enemyPhysicalDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyLightningDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyColdDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyFireDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyChaosDamage'].SetPlaceholder(round(defaultDamage / 2.5), true);

			let defaultPen = '';
			build.configTab.varControls['enemyPhysicalOverwhelm'].SetPlaceholder(defaultPen, true);
			build.configTab.varControls['enemyLightningPen'].SetPlaceholder(defaultPen, true);
			build.configTab.varControls['enemyColdPen'].SetPlaceholder(defaultPen, true);
			build.configTab.varControls['enemyFirePen'].SetPlaceholder(defaultPen, true);

			build.configTab.varControls['enemyArmour'].SetPlaceholder(data.monsterArmourTable[defaultLevel], true);
			build.configTab.varControls['enemyEvasion'].SetPlaceholder(data.monsterEvasionTable[defaultLevel], true);
		} else if (val === 'Pinnacle') {
			enemyModList.NewMod('Condition:Unique', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
			enemyModList.NewMod('Condition:RareOrUnique', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
			enemyModList.NewMod('Condition:PinnacleBoss', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
			enemyModList.NewMod('CurseEffectOnSelf', 'MORE', -50, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique13
			enemyModList.NewMod('ExposureEffectOnSelf', 'MORE', -50, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique14
			enemyModList.NewMod('KnockbackDistanceOnSelf', 'MORE', -75, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique12
			enemyModList.NewMod('SlowEffectOnSelf', 'MORE', -50, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique11
			enemyModList.NewMod('MinimumMovementSpeed', 'BASE', 20, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique9
			enemyModList.NewMod('PoiseThreshold', 'MORE', 500, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique2
			enemyModList.NewMod('PoiseThreshold', 'MORE', 838, 'Xesht', { type: 'Condition', var: 'Effective' });
			modList.NewMod('WarcryPower', 'BASE', 20, 'Boss');
			modList.NewMod('Multiplier:EnemyPower', 'BASE', 20, 'Boss');

			let defaultEleResist = 50;
			build.configTab.varControls['enemyLightningResist'].SetPlaceholder(defaultEleResist, true);
			build.configTab.varControls['enemyColdResist'].SetPlaceholder(defaultEleResist, true);
			build.configTab.varControls['enemyFireResist'].SetPlaceholder(defaultEleResist, true);
			build.configTab.varControls['enemyChaosResist'].SetPlaceholder(0, true);

			let defaultLevel = 82;
			build.configTab.varControls['enemyLevel'].SetPlaceholder(defaultLevel, true);
			build.configTab.UpdateLevel();
			if (isSet(build.configTab.enemyLevel)) {
				defaultLevel = Math.max(build.configTab.enemyLevel, defaultLevel);
			}

			let defaultDamage = round(data.monsterDamageTable[defaultLevel] * 1.5  * data.misc.pinnacleBossDPSMult);
			build.configTab.varControls['enemyPhysicalDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyLightningDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyColdDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyFireDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyChaosDamage'].SetPlaceholder(round(defaultDamage / 2.5), true);

			build.configTab.varControls['enemyLightningPen'].SetPlaceholder(data.misc.pinnacleBossPen, true);
			build.configTab.varControls['enemyColdPen'].SetPlaceholder(data.misc.pinnacleBossPen, true);
			build.configTab.varControls['enemyFirePen'].SetPlaceholder(data.misc.pinnacleBossPen, true);

			build.configTab.varControls['enemyArmour'].SetPlaceholder(round(data.monsterArmourTable[defaultLevel] * (data.bossStats.PinnacleArmourMean/100)), true);
			build.configTab.varControls['enemyEvasion'].SetPlaceholder(round(data.monsterEvasionTable[defaultLevel] * (data.bossStats.PinnacleEvasionMean/100)), true);
		} else if (val === 'Uber') {
			enemyModList.NewMod('Condition:Unique', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
			enemyModList.NewMod('Condition:RareOrUnique', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
			enemyModList.NewMod('Condition:PinnacleBoss', 'FLAG', true, 'Config', { type: 'Condition', var: 'Effective' });
			enemyModList.NewMod('CurseEffectOnSelf', 'MORE', -50, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique13
			enemyModList.NewMod('ExposureEffectOnSelf', 'MORE', -50, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique14
			enemyModList.NewMod('KnockbackDistanceOnSelf', 'MORE', -75, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique12
			enemyModList.NewMod('SlowEffectOnSelf', 'MORE', -50, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique11
			enemyModList.NewMod('MinimumMovementSpeed', 'BASE', 20, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique9
			enemyModList.NewMod('DamageTaken', 'MORE', -70, 'Boss');
			enemyModList.NewMod('PoiseThreshold', 'MORE', 500, 'Unique', { type: 'Condition', var: 'Effective' }); // MonsterUnique2
			enemyModList.NewMod('PoiseThreshold', 'MORE', 838, 'Xesht', { type: 'Condition', var: 'Effective' });
			modList.NewMod('WarcryPower', 'BASE', 20, 'Boss');
			modList.NewMod('Multiplier:EnemyPower', 'BASE', 20, 'Boss');

			let defaultEleResist = 50;
			build.configTab.varControls['enemyLightningResist'].SetPlaceholder(defaultEleResist, true);
			build.configTab.varControls['enemyColdResist'].SetPlaceholder(defaultEleResist, true);
			build.configTab.varControls['enemyFireResist'].SetPlaceholder(defaultEleResist, true);
			build.configTab.varControls['enemyChaosResist'].SetPlaceholder(0, true);

			let defaultLevel = 82;
			build.configTab.varControls['enemyLevel'].SetPlaceholder(defaultLevel, true);
			build.configTab.UpdateLevel();
			if (isSet(build.configTab.enemyLevel)) {
				defaultLevel = Math.max(build.configTab.enemyLevel, defaultLevel);
			}

			let defaultDamage = round(data.monsterDamageTable[defaultLevel] * 1.5  * data.misc.uberBossDPSMult);
			build.configTab.varControls['enemyPhysicalDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyLightningDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyColdDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyFireDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyChaosDamage'].SetPlaceholder(round(defaultDamage / 4), true);

			build.configTab.varControls['enemyLightningPen'].SetPlaceholder(data.misc.uberBossPen, true);
			build.configTab.varControls['enemyColdPen'].SetPlaceholder(data.misc.uberBossPen, true);
			build.configTab.varControls['enemyFirePen'].SetPlaceholder(data.misc.uberBossPen, true);

			build.configTab.varControls['enemyArmour'].SetPlaceholder(round(data.monsterArmourTable[defaultLevel] * (data.bossStats.UberArmourMean/100)), true);
			build.configTab.varControls['enemyEvasion'].SetPlaceholder(round(data.monsterEvasionTable[defaultLevel] * (data.bossStats.UberEvasionMean/100)), true);
		}
	} },
	{ var: 'deliriousPercentage', type: 'list', label: 'Delirious Effect:', list: [{val: 0,label: 'None'},{val: '20Percent',label: '20% Delirious'},{val: '40Percent',label: '40% Delirious'},{val: '60Percent',label: '60% Delirious'},{val: '80Percent',label: '80% Delirious'},{val: '100Percent',label: '100% Delirious'}], tooltip: "Delirium scales enemy 'less Damage Taken' as well as enemy 'increased Damage dealt'\nAt 100% effect:\nEnemies Deal 30% Increased Damage\nEnemies take 80% Less Damage", apply: (val, modList, enemyModList) => {
		if (val === '20Percent') {
			enemyModList.NewMod('DamageTaken', 'MORE', -16, '20% Delirious');
			enemyModList.NewMod('Damage', 'INC', 6, '20% Delirious');
		}
		if (val === '40Percent') {
			enemyModList.NewMod('DamageTaken', 'MORE', -32, '40% Delirious');
			enemyModList.NewMod('Damage', 'INC', 12, '40% Delirious');
		}
		if (val === '60Percent') {
			enemyModList.NewMod('DamageTaken', 'MORE', -48, '60% Delirious');
			enemyModList.NewMod('Damage', 'INC', 18, '60% Delirious');
		}
		if (val === '80Percent') {
			enemyModList.NewMod('DamageTaken', 'MORE', -64, '80% Delirious');
			enemyModList.NewMod('Damage', 'INC', 24, '80% Delirious');
		}
		if (val === '100Percent') {
			enemyModList.NewMod('DamageTaken', 'MORE', -80, '100% Delirious');
			enemyModList.NewMod('Damage', 'INC', 30, '100% Delirious');
		}
	} },
	{ var: 'enemyPhysicalReduction', type: 'integer', label: 'Enemy Phys. Damage Reduction:', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('PhysicalDamageReduction', 'BASE', val, 'EnemyConfig');
	} },
	{ var: 'enemyLightningResist', type: 'countAllowZero', label: 'Enemy ^xADAA47Lightning Resistance:', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('LightningResist', 'BASE', val, 'EnemyConfig');
	} },
	{ var: 'enemyColdResist', type: 'countAllowZero', label: 'Enemy ^x3F6DB3Cold Resistance:', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('ColdResist', 'BASE', val, 'EnemyConfig');
	} },
	{ var: 'enemyFireResist', type: 'countAllowZero', label: 'Enemy ^xB97123Fire Resistance:', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('FireResist', 'BASE', val, 'EnemyConfig');
	} },
	{ var: 'enemyChaosResist', type: 'countAllowZero', label: 'Enemy ^xD02090Chaos Resistance:', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('ChaosResist', 'BASE', val, 'EnemyConfig');
	} },
	{ var: 'enemyMaxResist', type: 'check', label: 'Enemy Max Resistance is always 75%', tooltip: 'Enemy Maximum resistance is increased by the resistance configurations \nThis locks it at the default value', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('DoNotChangeMaxResFromConfig', 'FLAG', true, 'EnemyConfig');
	} },
	{ var: 'enemyBlockChance', type: 'countAllowZero', label: 'Enemy Block Chance:', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('BlockChance', 'BASE', val, 'Config');
	} },
	{ var: 'enemyEvasion', type: 'countAllowZero', label: 'Enemy Base ^x33FF77Evasion:', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Evasion', 'BASE', val, 'Config');
	} },
	{ var: 'enemyArmour', type: 'countAllowZero', label: 'Enemy Base Armour:', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('Armour', 'BASE', val, 'Config');
	} },
	{ var: 'presetBossSkills', type: 'list', defaultIndex: 1, label: 'Boss Skill Preset', tooltipFunc: bossSkillsTooltip, get list() { return data.bossSkillsList; }, apply: (val, modList, enemyModList, build) => {
		if (!(val === 'None')) {
			let bossData = data.bossSkills[val];
			let isUber = build.configTab.varControls['enemyIsBoss'].list[build.configTab.varControls['enemyIsBoss'].selIndex - 1].val === 'Uber';
			if (bossData.earlierUber && build.configTab.varControls['enemyIsBoss'].list[build.configTab.varControls['enemyIsBoss'].selIndex - 1].val === 'Pinnacle') {
				isUber = true;
			}
			let defaultDamage = '';
			build.configTab.varControls['enemyPhysicalDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyLightningDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyColdDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyFireDamage'].SetPlaceholder(defaultDamage, true);
			build.configTab.varControls['enemyChaosDamage'].SetPlaceholder(defaultDamage, true);

			let rollRangeMult = Math.min(Math.max(build.configTab.input['enemyDamageRollRange'] ?? build.configTab.varControls['enemyDamageRollRange'].placeholder, 0), 100);
			for (const [damageType, damageMult] of Object.entries<any>(bossData.DamageMultipliers)) {
				if (isUber && isSet(bossData.UberDamageMultiplier)) {
					build.configTab.varControls['enemy' + damageType + 'Damage'].SetPlaceholder(round(data.monsterDamageTable[build.configTab.enemyLevel] * (damageMult[0] + rollRangeMult * damageMult[1]) * bossData.UberDamageMultiplier), true);
				} else {
					build.configTab.varControls['enemy' + damageType + 'Damage'].SetPlaceholder(round(data.monsterDamageTable[build.configTab.enemyLevel] * (damageMult[0] + rollRangeMult * damageMult[1])), true);
				}
			}

			let defaultPen = '';
			build.configTab.varControls['enemyPhysicalOverwhelm'].SetPlaceholder(defaultPen, true);
			build.configTab.varControls['enemyLightningPen'].SetPlaceholder(defaultPen, true);
			build.configTab.varControls['enemyColdPen'].SetPlaceholder(defaultPen, true);
			build.configTab.varControls['enemyFirePen'].SetPlaceholder(defaultPen, true);

			if (bossData.DamagePenetrations) {
				for (const [penType, pen] of Object.entries<any>(bossData.DamagePenetrations)) {
					if (isUber && isSet(bossData.UberDamagePenetrations) && isSet(bossData.UberDamagePenetrations[penType])) {
						build.configTab.varControls['enemy' + penType].SetPlaceholder(bossData.UberDamagePenetrations[penType], true);
					} else {
						build.configTab.varControls['enemy' + penType].SetPlaceholder(pen, true);
					}
				}
			}

			if (bossData.DamageType) {
				build.configTab.varControls['enemyDamageType'].SelByValue(bossData.DamageType, 'val');
				build.configTab.input['enemyDamageType'] = bossData.DamageType;
			}
			build.configTab.varControls['enemyDamageType'].enabled = false;

			if (isUber && isSet(bossData.UberSpeed)) {
				build.configTab.varControls['enemySpeed'].SetPlaceholder(bossData.UberSpeed, true);
			} else if (isSet(bossData.speed)) {
				build.configTab.varControls['enemySpeed'].SetPlaceholder(bossData.speed, true);
			}
			if (isSet(bossData.critChance)) {
				build.configTab.varControls['enemyCritChance'].SetPlaceholder(bossData.critChance, true);
			}

			modList.NewMod('BossSkillActive', 'FLAG', true, 'Config');

			// boss specific mods
			if (val === 'Atziri Flameblast' && isUber) {
				enemyModList.NewMod('Damage', 'INC', 60, 'Alluring Abyss Map Mod');
			}
			if (bossData.additionalStats) {
				let additionalStats = (isUber && bossData.additionalStats.uber) || bossData.additionalStats.base;
				if (additionalStats) {
					for (const [k, v] of Object.entries<any>(additionalStats)) {
						if (String(v) === 'flag') {
							enemyModList.NewMod(k, 'FLAG', true, 'BossSkillAdditionalData');
						} else {
							enemyModList.NewMod(k, 'BASE', v, 'BossSkillAdditionalData');
						}
					}
				}
			}
		} else {
			if (build.configTab.varControls['enemyDamageType'].enabled === false) {
				build.configTab.input['enemyDamageType'] = 'Average';
				build.configTab.varControls['enemyDamageType'].SelByValue('Average', 'val');
			}
			build.configTab.varControls['enemyDamageType'].enabled = true;
		}
	} },
	{ var: 'enemyDamageRollRange', type: 'countAllowZero', label: 'Enemy Skill Roll Range %:', ifFlag: 'BossSkillActive', tooltip: 'The percentage of the roll range the enemy hits for \n eg at 100% the enemy deals its maximum damage', defaultPlaceholderState: 70, hideIfInvalid: true },
	{ var: 'enemyDamageType', type: 'list', label: 'Enemy Damage Type:', tooltip: 'Controls which types of damage the EHP calculation uses:\n\tAverage: uses the Average of all typed damage types (except Damage Over Time and Untyped)\n\nIf a specific damage type is selected, that will be the only type used.', list: [
		{val: 'Average',label: 'Average'},
		{val: 'Untyped',label: 'Untyped'},
		{val: 'DamageOverTime',label: 'Damage Over Time'},
		{val: 'Melee',label: 'Melee'},
		{val: 'Projectile',label: 'Projectile'},
		{val: 'Spell',label: 'Spell'},
		{val: 'SpellProjectile',label: 'Projectile Spell'}
	] },
	{ var: 'enemySpeed', type: 'countAllowZero', label: 'Enemy attack / cast time in ms:', defaultPlaceholderState: 700 },
	{ var: 'enemyMultiplierPvpDamage', type: 'count', label: 'Custom PvP Damage multiplier percent:', ifFlag: 'isPvP', tooltip: 'This multiplies the damage of a given skill in pvp, for instance any with damage multiplier specific to pvp (from skill or support or item like sire of shards)', apply: (val, modList, enemyModList) => {
		enemyModList.NewMod('MultiplierPvpDamage', 'BASE', val, 'Config');
	} },
	{ var: 'enemyCritChance', type: 'countAllowZero', label: 'Enemy critical strike chance:', defaultPlaceholderState: 5 },
	{ var: 'enemyCritDamage', type: 'countAllowZero', label: 'Enemy critical strike multiplier:', get defaultPlaceholderState() { return data.monsterConstants['base_critical_hit_damage_bonus']; } },
	{ var: 'enemyPhysicalDamage', type: 'countAllowZero', label: 'Enemy Skill Physical Damage:', tooltip: "This overrides the default damage amount used to estimate your damage reduction from armour.\nThe default is 1.5 times the enemy's base damage, which is the same value\nused in-game to calculate the estimate shown on the character sheet.", defaultPlaceholderState: 7 },
	{ var: 'enemyPhysicalOverwhelm', type: 'countAllowZero', label: 'Enemy Skill Physical Overwhelm:'},
	{ var: 'enemyLightningDamage', type: 'countAllowZero', label: 'Enemy Skill ^xADAA47Lightning Damage:'},
	{ var: 'enemyLightningPen', type: 'countAllowZero', label: 'Enemy Skill ^xADAA47Lightning Pen:'},
	{ var: 'enemyColdDamage', type: 'countAllowZero', label: 'Enemy Skill ^x3F6DB3Cold Damage:'},
	{ var: 'enemyColdPen', type: 'countAllowZero', label: 'Enemy Skill ^x3F6DB3Cold Pen:'},
	{ var: 'enemyFireDamage', type: 'countAllowZero', label: 'Enemy Skill ^xB97123Fire Damage:'},
	{ var: 'enemyFirePen', type: 'countAllowZero', label: 'Enemy Skill ^xB97123Fire Pen:'},
	{ var: 'enemyChaosDamage', type: 'countAllowZero', label: 'Enemy Skill ^xD02090Chaos Damage:'},

	// Section: Custom mods
	{ section: 'Custom Modifiers', col: 1 },
] satisfies ConfigOption[];
