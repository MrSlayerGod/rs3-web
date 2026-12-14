import fs from "node:fs";
import path from "node:path";
import type { Spawn } from "./npc.ts";

/** The directions the game names, as it numbers angles: from south, clockwise, 16384 to the circle. */
export const COMPASS = ["south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"];
export const EIGHTH_TURN = 16384 / 8;

/** Where all NPCs stand, one file for each source (tools/build-spawns.ts): none of them has somebody whom another has. */
export const SPAWN_FILES = ["spawns/captures.json", "spawns/cache.json", "spawns/list.json", "spawns/virtue.json", "wiki/spawns-modern-areas.json", "wiki/spawns-pins.json"];
export type SpawnRow = [id: number, x: number, y: number, plane: number, walk: number, face: string, name: string, note?: string];

/** The NPCs of the world and those of the tutorial island (tools/build-tutorial-spawns.ts). A source that was taken out is no error. */
export function readSpawns(dir: string): Spawn[] {
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  const rows = SPAWN_FILES.filter((file) => fs.existsSync(path.join(dir, file))).flatMap((file) => (read(file) as { spawns: SpawnRow[] }).spawns);
  return [
    ...rows.map(([id, x, y, plane, wander, face]) => ({ id, x, y, plane, angle: COMPASS.indexOf(face) * EIGHTH_TURN, wander })),
    ...read("tutorial-spawns.json") as Spawn[],
  ];
}
