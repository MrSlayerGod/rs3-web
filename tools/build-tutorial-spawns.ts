// Builds data/rs3/tutorial-spawns.json, the NPCs of the tutorial island, from a recording of the live game
// (docs/formats/captures.md). Only derived facts are written: id, tile, facing and how far each one walks.
//
// Usage: node tools/build-tutorial-spawns.ts [.local/tutorial/full.txt]
import fs from "node:fs";
import path from "node:path";
import { GroupStore } from "../cache-service/src/store.ts";
import { WalkRegions } from "../packages/rs3-collision/src/walkRegions.ts";
import { COMPASS, EIGHTH_TURN } from "../packages/rs3-server/src/spawns.ts";
import { parseTranscript, spawnOf, type Tile } from "../packages/rs3-captures/src/transcript.ts";

/** Map squares of the island and its mine. */
const ISLAND = { x: [3648, 3904], y: [4160, 4352] };
/** Ticks at which the player came to a new place. NPCs that appear later came back from death, or belong to a scene. */
const ARRIVALS = [0, 1, 438, 439];

/** The tile someone can stand on nearest to the middle of where an NPC was seen. */
const map = new WalkRegions(new GroupStore(path.resolve(import.meta.dirname, "../.local/cache")));
async function nearestFree({ x, y, plane }: Tile) {
  await map.loadAround(x, y);
  const around = Array.from({ length: 81 }, (_, i) => ({ x: x - 4 + (i % 9), y: y - 4 + Math.floor(i / 9), plane }));
  const away = (t: Tile) => Math.hypot(t.x - x, t.y - y);
  return around.filter((t) => map.map.canStand(t.x, t.y, plane)).sort((a, b) => away(a) - away(b))[0];
}

const { npcs } = parseTranscript(fs.readFileSync(process.argv[2] ?? ".local/tutorial/full.txt", "utf8"));
const spawns = await Promise.all(npcs
  .filter(({ first: { x, y, tick } }) => ARRIVALS.includes(tick) && x >= ISLAND.x[0] && x < ISLAND.x[1] && y >= ISLAND.y[0] && y < ISLAND.y[1])
  .map(async (n) => {
    const { walk, ...middle } = spawnOf(n);
    return { id: n.id, ...(walk ? await nearestFree(middle) : middle), angle: Math.max(0, COMPASS.indexOf(n.spawnAngle ?? "")) * EIGHTH_TURN, wander: walk };
  }));
fs.writeFileSync("data/rs3/tutorial-spawns.json", `[\n${spawns.map((s) => `  ${JSON.stringify(s)}`).join(",\n")}\n]\n`);
console.log(`${spawns.length} spawns`);
