import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import type { TreeData } from '../src/lib/tree.ts';

// spec.ts imports the modifier parser and the game data, so nothing here can run before both are there.
const ready = ['modParser/index.ts', 'data.ts'].every((f) => existsSync(new URL(`../src/lib/calc/${f}`, import.meta.url)));
const skip = ready ? false : 'the modifier parser or the game data is not there yet';
const { PassiveSpec, PassiveTree } = (ready ? await import('../src/lib/calc/build/spec.ts') : {}) as typeof import('../src/lib/calc/build/spec.ts');
if (ready) { const { loadData } = await import('../src/lib/calc/data.ts'); await loadData(async (file) => JSON.parse(readFileSync(new URL(`../public/data/calc/${file}`, import.meta.url), 'utf8'))); }
const treeData: TreeData = JSON.parse(readFileSync(new URL('../public/data/tree.json', import.meta.url), 'utf8'));
const tree = ready ? new PassiveTree(treeData) : undefined!;
const build = (items: Record<number, any> = {}) => ({ itemsTab: { items, orderedSlots: [], sockets: {} } });
const newSpec = (items?: Record<number, any>) => new PassiveSpec(build(items), tree);
const mods = (node: any) => node.modList.list.map((m: any) => [m.name, m.type, m.value]);
const allocated = (spec: any) => Object.keys(spec.allocNodes).map(Number);

test('classes and ascendancies are found by name and by the game\'s id', { skip }, () => {
  assert.equal(tree.classNameMap.Witch, 1);
  const witch = tree.classes[1];
  assert.deepEqual([witch.base_str, witch.base_dex, witch.base_int], [7, 7, 15]);
  assert.deepEqual(witch.classes.map((a: any) => a.name), ['None', 'Infernalist', 'Blood Mage', 'Lich', 'Abyssal Lich']);
  assert.equal(tree.internalAscendNameMap.Witch3b.ascendClassId, 4);
  assert.equal(tree.ascendNameMap['Abyssal Lich'].ascendClass.startNodeId, tree.ascendNameMap.Lich.ascendClass.startNodeId);
  for (const c of Object.values(tree.classes)) {
    assert.equal(tree.nodes[c.startNodeId].type, 'ClassStart', c.name);
    for (const a of c.classes.slice(1)) assert.equal(tree.nodes[a.startNodeId]?.type, 'AscendClassStart', a.name);
  }
});

test('passives get their types', { skip }, () => {
  assert.equal(tree.nodes[55].type, 'Notable');
  assert.equal(tree.notableMap['fast acting toxins'].id, 55);
  assert.equal(tree.nodes[52].type, 'Keystone');
  assert.equal(tree.keystoneMap["Zealot's Oath"].id, 52);
  assert.equal(tree.nodes[344].type, 'Socket');
  assert.equal(tree.nodes[722].type, 'Normal');
  assert.equal(tree.nodes[240].type, 'OnlyImage');
});

test('sockets know the passives around them', { skip }, () => {
  const socket = tree.sockets[344], [small, large] = [socket.nodesInRadius[1], socket.nodesInRadius[3]].map((r) => Object.values(r) as any[]);
  assert.ok(small.length > 0 && large.length > small.length);
  for (const n of small) assert.ok(Math.hypot(n.x - socket.x, n.y - socket.y) <= 840); // 1000 times the game's 0.84
  for (const n of Object.values(socket.nodesInRadius[8]) as any[]) assert.ok(Math.hypot(n.x - socket.x, n.y - socket.y) >= 1100 * 0.84 - 1e-6);
  assert.equal(tree.sockets[62152].nodesInRadius, undefined); // Sinister sockets have no radius
});

test('allocating walks the shortest way and deallocating takes along what hung on it', { skip }, () => {
  const spec = newSpec();
  spec.SelectClass(1);
  const start = spec.curClass.startNodeId;
  assert.deepEqual(allocated(spec), [start]);
  const target: any = Object.values(spec.nodes).filter((n: any) => n.type === 'Notable' && !n.ascendancyName && n.path).sort((a: any, b: any) => a.pathDist - b.pathDist)[0];
  const path = target.path.map((n: any) => n.id);
  spec.AllocNode(target);
  assert.deepEqual(allocated(spec).sort((a, b) => a - b), [start, ...path].sort((a, b) => a - b));
  assert.equal(spec.CountAllocNodes()[0], path.length);
  assert.equal(spec.allocatedNotableCount, path.filter((id: number) => tree.nodes[id].type === 'Notable').length);
  assert.ok(target.connectedToStart);
  spec.DeallocNode(spec.nodes[path[path.length - 1]]);
  assert.deepEqual(allocated(spec), [start]);
});

test('a Spec element brings class, ascendancy, weapon sets, attributes and jewels', { skip }, () => {
  // An attribute passive beside a start, a passive next to it for the second weapon set, and one with no way back to the start.
  const base = newSpec();
  base.SelectClass(1);
  const attr: any = Object.values(base.nodes).filter((n: any) => n.isAttribute && n.path).sort((a: any, b: any) => a.pathDist - b.pathDist)[0];
  const way: number[] = attr.path.map((n: any) => n.id);
  const next = attr.linked.find((n: any) => n.type === 'Normal' && !way.includes(n.id) && !n.unlockConstraint);
  const xml = {
    attrib: { title: 'Test', classInternalId: '1', ascendancyInternalId: 'Witch2', nodes: [...way, next.id, 60].join(',') },
    children: [
      { elem: 'WeaponSet2', attrib: { nodes: String(next.id) } },
      { elem: 'Sockets', attrib: {}, children: [{ elem: 'Socket', attrib: { nodeId: '344', itemId: '3' } }, { elem: 'Socket', attrib: { nodeId: '2491', itemId: '9' } }] },
      { elem: 'Overrides', attrib: {}, children: [{ elem: 'AttributeOverride', attrib: { strNodes: '', dexNodes: '', intNodes: String(attr.id) } }] },
    ],
  };
  const spec = newSpec({ 3: { jewelData: {} } });
  assert.equal(spec.Load(xml, 'test'), undefined);
  assert.deepEqual([spec.curClassName, spec.curAscendClassName], ['Witch', 'Blood Mage']);
  assert.ok(spec.allocNodes[tree.ascendNameMap['Blood Mage'].ascendClass.startNodeId]);
  assert.equal(spec.nodes[next.id].allocMode, 2);
  assert.equal(spec.nodes[attr.id].dn, 'Intelligence');
  assert.equal(spec.allocNodes[60], undefined);
  assert.deepEqual(spec.jewels, { 344: 3 }); // item 9 is not in the build
  const saved = { attrib: {} as any, children: [] as any[] };
  spec.Save(saved);
  const again = newSpec({ 3: { jewelData: {} } });
  again.Load(saved, 'again');
  assert.deepEqual(allocated(again), allocated(spec));
  assert.equal(again.nodes[attr.id].dn, 'Intelligence');
  assert.equal(again.nodes[next.id].allocMode, 2);
});

test('lines become modifiers with the passive as their source', { skip }, () => {
  const spec = newSpec();
  const id = Number(Object.keys(tree.nodes).find((k) => tree.nodes[Number(k)].isAttribute));
  assert.deepEqual(['Strength', 'Dexterity', 'Intelligence'].map((a) => { spec.SwitchAttributeNode(id, spec.GetAttributeIndexForNodeId(id, a)); return mods(spec.hashOverrides[id])[0]; }), [['Str', 'BASE', 5], ['Dex', 'BASE', 5], ['Int', 'BASE', 5]]);
  assert.equal(spec.hashOverrides[id].modList.list[0].source, `Tree:${id}`);
  assert.deepEqual(mods(tree.nodes[9654]), [['Mana', 'INC', 5]]); // Eye of Hinekora
});

test('a choice changes the passive and opens what depends on it', { skip }, () => {
  const spec = newSpec();
  // Lessons in War (Master at Arms) set to Brinerot, allocated with Lightning Strikes, which needs it, and Avalanche, which needs another choice
  assert.ok(spec.SwitchVariantNode(635, 20051));
  assert.equal(spec.nodes[635].dn, 'Brinerot');
  assert.deepEqual(tree.nodes[5252].variantRequirement, { effectId: 20051, nodeId: 635 });
  spec.allocNodes[635] = spec.nodes[635];
  assert.equal(spec.IsNodeVariantVisible(spec.nodes[5252]), true);
  assert.equal(spec.IsNodeVariantVisible(spec.nodes[26959]), false);
});
