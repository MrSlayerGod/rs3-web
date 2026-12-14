/** Audit every farming patch placement and compatible crop chain in the pinned cache. */
import assert from 'node:assert/strict';
import { source, store } from './ui/cache.ts';
import { decodeLocations } from '../packages/rs3-formats/src/locations.ts';
import { WalkRegions } from '../packages/rs3-collision/src/walkRegions.ts';
import { gameData } from '../packages/rs3-server/src/gameData.ts';
import { World } from '../packages/rs3-server/src/world.ts';
import { PATCHES, CROPS, loadPatches, cropChain } from '../packages/rs3-server/src/content/skills/patches.ts';
const world = new World(new WalkRegions(store), { data: gameData('.local/cache') });
await loadPatches(world);
const counts = new Map(PATCHES.map(p => [p.loc, 0]));
const places = new Map<number, { x: number; y: number; plane: number }[]>();
for (const [group, entry] of (await store.refTable(5)).groups) {
  if (!entry.childIds.includes(0)) continue;
  for (const loc of decodeLocations((await source.groupFiles(5,group)).get(0)!)) if (counts.has(loc.id)) {
    counts.set(loc.id,counts.get(loc.id)!+1);
    places.set(loc.id,[...places.get(loc.id)??[],{x:(group%128)*64+loc.x,y:Math.floor(group/128)*64+loc.z,plane:loc.plane}]);
  }
}
let pairs=0;
for (const patch of PATCHES) {
  assert.ok(counts.get(patch.loc),`patch ${patch.loc} is placed`);
  if(patch.flower) for(const at of places.get(patch.loc)!) assert.ok(places.get(patch.flower)?.some(f=>f.plane===at.plane&&Math.hypot(f.x-at.x,f.y-at.y)<20),`patch ${patch.loc} has its protection flower beside it`);
  for (const crop of CROPS.filter(c => c.family===patch.family && !c.unresolved && (!patch.only || patch.only.includes(c.seed)) && (c.seed!==37952 || patch.loc===104327))) {
    const chain=cropChain(world,patch,crop); assert.ok(chain.length>1,`${patch.loc}: ${crop.name}`);
    for (const [index,value] of chain.entries()) {
      const loc=world.ground.config(world.ground.config(patch.loc)!.morph!.ids[value])!;
      assert.ok(loc && !loc.options?.includes('Rake'),`${patch.loc}: ${crop.name}, stage ${index} has a crop`);
      if(index===chain.length-1)assert.ok(loc.options?.some(o=>/^(Harvest|Pick|Check-health)/.test(o??'')),`${patch.loc}: ${crop.name} matures`);
    }
    pairs++;
  }
}
console.log(`${PATCHES.length} patch IDs, ${[...counts.values()].reduce((a,b)=>a+b,0)} placements, ${pairs} compatible playable crop/patch chains checked.`);
console.log(`${CROPS.length} crop rows; ${CROPS.filter(c=>c.unresolved).length} explicitly refused special crops.`);
