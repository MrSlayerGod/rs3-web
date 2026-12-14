import { test } from '../../../cache-service/test/whole.ts';
import assert from 'node:assert/strict';
import type { PackedBatch } from '../src/modelBatch.ts';
import type { PlacedLocs } from '../src/world/protocol.ts';
import { LocDefs, collectSquareLocs, locPickMaterials } from '../src/locScene.ts';
import { loadSquareTiles } from '../src/squareData.ts';
import { computeVisualLevels } from '../src/visualLevels.ts';
import { mirror } from './mirror.ts';

class WorkerStub { postMessage() {} terminate() {} }
(globalThis as { Worker?: unknown }).Worker = WorkerStub;
const { Rs3ThreeWorldRenderer } = await import('../src/world/Rs3ThreeWorldRenderer.ts');

test('nameless ground decoration does not intercept loc picks; homes, walls and usable decoration remain', () => {
  const world = new Rs3ThreeWorldRenderer({ cacheBase: '', workerUrl: '' });
  const materials = Uint16Array.of(9,1, 9,2, 9,3, 9,4, 9,5);
  const batch: PackedBatch = { alpha: 0, level: 0, middle: [0,0,0], half: [1,1,1], reach: 1,
    positions: new Int16Array(20), normals: new Int8Array(20), colors: new Uint8Array(20),
    uvs: new Float16Array(10), materials, indices: Uint16Array.of(0,1,2) };
  const table = Int32Array.of(11,5,6,0,22,0, 12,6,6,0,22,0, 13,7,6,0,22,0, 14,8,6,0,0,0, 15,9,6,0,10,0);
  const info: PlacedLocs['info'] = {};
  for (const id of [11,12,13,14,15]) info[id] = { name: null, options: [], size: [1,1], spread: [1,1] };
  info[12].name = 'Named decoration'; info[13].options = ['Use']; info[15].name = 'Flat usable object';
  const layer = world['layLocs']({ batches: [batch], moving: [], table, info, levels: new Uint8Array(5) },50,50);
  const geometry = layer.meshes[0].geometry;
  assert.deepEqual(Array.from(geometry.getAttribute('aMaterial').array), [9,0,9,2,9,3,9,4,9,5]);
  assert.deepEqual(Array.from(geometry.getAttribute('aHome').array).slice(0,2), [3205,3206], 'lighting and roof homes are not erased');
  assert.deepEqual(Array.from(materials), [9,1,9,2,9,3,9,4,9,5], 'source placement identities stay intact');
  assert.equal(geometry.getAttribute('position').count,5,'no geometry is invented or removed');
  world['dropLocs'](layer);
});

test('a hidden morph supplies no pick geometry, while weed and empty forms retain their cache actions', async t => {
  const client = mirror(t); if (!client) return;
  const locs = new LocDefs(client), visual = computeVisualLevels((await loadSquareTiles(client,47,51))!);
  const collect = (shown: number) => collectSquareLocs(client,locs,47,51,visual,3,'usable',[],0,{8550:shown});
  const weeds = await collect(8576), empty = await collect(8573), hidden = await collect(-1);
  assert.ok(weeds.info[8550].options.includes('Rake'));
  assert.ok(empty.info[8550].options.includes('Plant'));
  assert.equal(empty.placements.filter(p=>p.id===8550).length,20);
  assert.ok(empty.cfgs.get(8550)?.models?.length,'empty patch has real drawn geometry');
  assert.equal(hidden.placements.some(p=>p.id===8550),false);
  assert.equal(hidden.cfgs.has(8550),false);
});

test('on an upper floor without ground to draw, nameless decoration is the floor and keeps its pick', () => {
  const info: PlacedLocs['info'] = { 21: { name: null, options: [], size: [1,2], spread: [1,1] } };
  const table = Int32Array.of(21,5,6,1,22,0, 21,8,6,1,22,0, 21,8,6,1,22,1, 21,5,6,0,22,0), materials = Uint16Array.of(9,1, 9,2, 9,3, 9,4);
  const bare = new Set(['5,7,1','9,6,1']);
  const picked = locPickMaterials(materials, table, info, (x, y, plane) => !plane || !bare.has(`${x},${y},${plane}`));
  assert.deepEqual(Array.from(picked), [9,1, 9,0, 9,3, 9,0], 'a bare tile anywhere under it, also when it is turned; the lowest floor is always seen through');
});

test('the renderer knows the ground of each floor: a bare platform of plane 1 is picked, the same over ground is not', () => {
  const world = new Rs3ThreeWorldRenderer({ cacheBase: '', workerUrl: '' });
  const batch = { alpha: 0, level: 1, middle: [0,0,0], half: [1,1,1], reach: 1, positions: new Int16Array(8), normals: new Int8Array(8), colors: new Uint8Array(8), uvs: new Float16Array(4), materials: Uint16Array.of(9,1, 9,2), indices: Uint16Array.of(0,1,0) } as unknown as PackedBatch;
  const info: PlacedLocs['info'] = { 45706: { name: null, options: [], size: [1,1], spread: [1,1] } };
  const layer = world['layLocs']({ batches: [batch], moving: [], table: Int32Array.of(45706,9,55,1,22,0, 45706,10,55,1,22,0), info, levels: Uint8Array.of(1,1) }, 39, 50, (x: number) => x === 10);
  assert.deepEqual(Array.from(layer.meshes[0].geometry.getAttribute('aMaterial').array), [9,1, 9,0]);
  world['dropLocs'](layer);
});
