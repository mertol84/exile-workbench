import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The build needs most of the other calculation files. The tests are skipped only while one of those is not there or not finished
// (missing, no such export, or not parseable); every other error fails.
const unfinished = (error: any) => error.code === 'ERR_MODULE_NOT_FOUND' || error.code === 'ERR_INVALID_TYPESCRIPT_SYNTAX' || (error instanceof SyntaxError && /does not provide an export named/.test(error.message));
let tabs: any, missing: string | undefined;
try {
  tabs = await import('../src/lib/calc/build/tabs.ts');
} catch (error: any) {
  if (!unfinished(error)) throw error;
  missing = `another calculation file is not finished: ${error.message.split('\n')[0]}`;
}
const skip = missing ?? false;

const json = async (file: string) => JSON.parse(await readFile(new URL(`../public/data/${file}`, import.meta.url), 'utf8'));
let tree: any, data: any, socket = 0, attribute = 0;
if (!missing) {
  ({ data } = await import('../src/lib/calc/data.ts'));
  await (await import('../src/lib/calc/data.ts')).loadData((file) => json('calc/' + file));
  tree = new (await import('../src/lib/calc/build/spec.ts')).PassiveTree(await json('tree.json'));
  socket = Object.values<any>(tree.nodes).find((node) => node.type === 'Socket' && !node.ascendancyName).id;
  attribute = Object.values<any>(tree.nodes).find((node) => node.isAttribute).id;
}

const xml = () => `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
<Build level="92" characterLevelAutoMode="false" className="Monk" ascendClassName="None" mainSocketGroup="2" viewMode="CALCS"/>
<Tree activeSpec="2">
<Spec title="Early" nodes="" classInternalId="10" ascendancyInternalId=""/>
<Spec title="Late" nodes="${attribute},${socket}" classInternalId="10" ascendancyInternalId=""><Sockets><Socket nodeId="${socket}" itemId="3"/></Sockets></Spec>
</Tree>
<Skills activeSkillSet="2" defaultGemLevel="normalMaximum" defaultGemQuality="0">
<SkillSet id="1"/>
<SkillSet id="2" title="Maps">
<Skill enabled="true" slot="Weapon 1" mainActiveSkill="1"><Gem nameSpec="Fireball" gemId="${data.gemForSkill.get(data.skills.FireballPlayer)}" skillId="FireballPlayer" level="12" quality="10" enabled="true" enableGlobal1="true" enableGlobal2="true" count="1"/></Skill>
<Skill enabled="false" label="Spare" mainActiveSkill="1"><Gem nameSpec="Not A Real Gem" level="3" quality="0" enabled="true"/></Skill>
</SkillSet>
</Skills>
<Items activeItemSet="1">
<Item id="1">
Rarity: RARE
Doom &amp; Loop
Ruby Ring
Item Level: 80
Implicits: 1
{range:0.5}+(20-30)% to Fire Resistance
+50 to maximum Life
</Item>
<Item id="3">
Rarity: RARE
Doom Eye
Ruby
Implicits: 0
+5% to Chaos Resistance
</Item>
<ItemSet id="1" title="Gear" useSecondWeaponSet="true"><Slot name="Ring 1" itemId="1"/><Slot name="Flask 1" itemId="0" active="true"/><Slot name="Ring 2" itemId="77"/></ItemSet>
</Items>
<Config activeConfigSet="1"><ConfigSet id="1" title="Default"><Input name="conditionStationary" number="3"/><Input name="enemyIsBoss" string="Boss"/><Input name="customMods" string="+10 to Strength"/></ConfigSet></Config>
<Calcs><Input name="skill_number" number="2"/><Input name="misc_buffMode" string="BUFFED"/></Calcs>
</PathOfBuilding2>`;

test('the Build section', { skip }, () => {
  const build = tabs.loadBuildFromXml(xml(), tree);
  assert.deepEqual([build.characterLevel, build.characterLevelAutoMode, build.mainSocketGroup, build.viewMode, build.targetVersion], [92, false, 2, 'CALCS', '0_1']);
  assert.equal(build.data, data);
  assert.deepEqual([build.calcsTab.input.skill_number, build.calcsTab.input.misc_buffMode], [2, 'BUFFED']);
  assert.ok(build.buildFlag, 'loading leaves the calculation to OnFrame');
  assert.throws(() => tabs.loadBuildFromXml('<PathOfBuilding></PathOfBuilding>', tree), /PathOfBuilding2/);
});

test('socket groups and gems', { skip }, () => {
  const { skillsTab } = tabs.loadBuildFromXml(xml(), tree);
  assert.equal(skillsTab.activeSkillSetId, 2);
  const [group, spare] = skillsTab.socketGroupList;
  assert.equal(skillsTab.socketGroupList.length, 2);
  assert.deepEqual([group.enabled, group.slot, group.mainActiveSkill], [true, 'Weapon 1', 1]);
  const [gem] = group.gemList;
  assert.deepEqual([gem.nameSpec, gem.level, gem.quality, gem.enabled, gem.enableGlobal1], ['Fireball', 12, 10, true, true]);
  assert.equal(gem.gemData.grantedEffect, data.skills.FireballPlayer);
  assert.deepEqual([spare.enabled, spare.label, spare.gemList[0].gemData], [false, 'Spare', undefined]);
  assert.ok(spare.gemList[0].errMsg, 'an unknown gem says so');
});

test('items, slots and the jewel in the tree', { skip }, () => {
  const { itemsTab, spec, treeTab } = tabs.loadBuildFromXml(xml(), tree);
  assert.deepEqual(itemsTab.itemOrderList, [1, 3]);
  assert.equal(itemsTab.slots['Ring 1'].selItemId, 1);
  assert.equal(itemsTab.items[1].baseName, 'Ruby Ring');
  assert.ok(itemsTab.items[1].slotModList[0].some((mod: any) => mod.name === 'Life' && mod.value === 50));
  assert.equal(itemsTab.slots['Ring 2'].selItemId, 0, 'an item that is not in the build leaves the slot empty');
  assert.equal(itemsTab.activeItemSet.weaponSet, 2);
  assert.equal(itemsTab.slots['Flask 1'].active, true);
  assert.deepEqual([itemsTab.slots['Weapon 1'].weaponSet, itemsTab.slots['Weapon 1 Swap'].weaponSet, itemsTab.slots['Weapon 2 Swap'].slotNum], [1, 2, 2]);
  assert.deepEqual([treeTab.activeSpec, spec.title, spec.jewels[socket]], [2, 'Late', 3]);
  assert.equal(itemsTab.sockets[socket].selItemId, 3);
  assert.equal(itemsTab.GetSocketAndJewelForNodeID(socket)[1], itemsTab.items[3]);
});

test('config inputs and their modifiers', { skip }, () => {
  const { configTab } = tabs.loadBuildFromXml(xml(), tree);
  assert.deepEqual([configTab.input.enemyIsBoss, configTab.input.conditionStationary], ['Boss', 3]);
  assert.ok(configTab.modList.list.some((mod: any) => mod.name === 'Str' && mod.value === 10), 'custom modifiers are parsed');
  assert.ok(configTab.enemyModList.list.length > 0);
  assert.ok(configTab.enemyLevel > 0);
});

test('an empty build', { skip }, () => {
  const build = new tabs.Build(tree);
  assert.deepEqual([build.characterLevel, build.mainSocketGroup, build.skillsTab.socketGroupList.length, build.itemsTab.itemOrderList.length], [1, 1, 0, 0]);
});

test('a build can be worked out', { skip }, () => {
  const build = tabs.loadBuildFromXml(xml().replace('mainSocketGroup="2"', 'mainSocketGroup="1"'), tree);
  for (let i = 0; build.buildFlag && i < 5; i++) build.OnFrame();
  assert.equal(build.buildFlag, false);
  assert.ok(build.calcsTab.mainOutput.Life > 50);
});
