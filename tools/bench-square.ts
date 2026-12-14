// Times the world worker's square pipeline in Node against the local cache service (npm run cache:serve):
// fetch (tiles, env, locs incl. models), terrain mesh, textures, loc batches; groups and MB per cache index.
// Usage: node tools/bench-square.ts [sx sy] [base]     e.g. node tools/bench-square.ts 50 50
import { CacheClient } from "../packages/rs3-formats/src/client.ts";
import { FloorDefs, loadSquareTiles } from "../packages/rs3-render/src/squareData.ts";
import { buildTerrain } from "../packages/rs3-render/src/terrainMesh.ts";
import { LocDefs, collectSquareLocs, locMaterials, buildSquareLocs } from "../packages/rs3-render/src/locScene.ts";
import { computeHeights } from "../packages/rs3-render/src/heights.ts";
import { computeVisualLevels } from "../packages/rs3-render/src/visualLevels.ts";
import { MaterialRegistry } from "../packages/rs3-render/src/materialRegistry.ts";

const [sx, sy] = [Number(process.argv[2] ?? 50), Number(process.argv[3] ?? 50)];
const base = process.argv[4] ?? "http://127.0.0.1:8190";
const t = () => performance.now();
const t0 = t();
const client = await CacheClient.connect(base);
const defs = await FloorDefs.load(client);
const locDefs = new LocDefs(client);
const registry = new MaterialRegistry(defs);
const tSetup = t();
const g0 = client.stats.groups;
const tiles = (await loadSquareTiles(client, sx, sy))!;
const tFetch = t();
const visual = computeVisualLevels(tiles);
const H = computeHeights(tiles);
const raw = buildTerrain(tiles, defs, 0, sx, sy, visual);
const tMesh = t();
const collected = await Promise.all((["fixed", "usable"] as const).map((kind) => collectSquareLocs(client, locDefs, sx, sy, visual, 3, kind)));
const tLocs = t();
const { textures } = await registry.ensure("square", [...raw.materials, ...collected.flatMap((some) => [...locMaterials(some)])]);
const tTex = t();
const locs = collected.map((some) => buildSquareLocs(some, defs, H, sx, sy, (id) => registry.slotOf(id)));
const tDone = t();
const ms = (a: number, b: number) => Math.round(b - a);
console.log(JSON.stringify({ square: [sx, sy], setupMs: ms(t0, tSetup), tilesMs: ms(tSetup, tFetch), terrainMs: ms(tFetch, tMesh), locsFetchDecodeMs: ms(tMesh, tLocs),
  texturesMs: ms(tLocs, tTex), batchMs: ms(tTex, tDone), totalMs: ms(t0, tDone), groups: client.stats.groups - g0, materials: registry.count, textures: textures.length, placements: locs.reduce((sum, { placements }) => sum + placements, 0) }));
console.log(Object.entries(client.stats.byIndex).map(([k, v]) => `${k}: ${v.groups} groups ${(v.bytes / 1e6).toFixed(1)} MB`).join("; "));
