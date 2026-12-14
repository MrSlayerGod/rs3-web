/**
 * A piece of the map as the server sees it: where one can stand, what can be clicked, who is there (docs/NPC-GUIDE.md, part 2).
 *   node tools/tile.ts <x> <y> [plane] [tiles around]
 */
import { WalkRegions } from "../packages/rs3-collision/src/walkRegions.ts";
import { store } from "./ui/cache.ts";
import { at, data, examines, print, section, spawnsNear } from "./ui/things.ts";

const [x, y, plane = 0, around = 8] = process.argv.slice(2).join(" ").split(/[ ,]+/).filter(Boolean).map(Number), reach = Math.min(around, 31); // `near` looks no further than the next region
if (!(x > 0 && y > 0)) { console.error("usage: node tools/tile.ts <x> <y> [plane] [tiles around]"); process.exit(1); }
const ground = new WalkRegions(store);
for (const dx of [-reach, reach]) for (const dy of [-reach, reach]) await ground.loadAround(x + dx, y + dy);

const free = (tx: number, ty: number) => ground.map.canStand(tx, ty, plane), people = spawnsNear({ x, y, plane }, reach);
print(`${x},${y},${plane}`, free(x, y) ? "free: one can stand here" : "BLOCKED: nobody can stand here");
print("  . free   # blocked   N an NPC begins there   X the tile itself, o if it is blocked; north is up\n");
for (let ty = y + reach; ty >= y - reach; ty--) print(`${ty}`.padStart(6), Array.from({ length: 2 * reach + 1 }, (_, i) => x - reach + i).map((tx) => (tx === x && ty === y ? (free(x, y) ? "X" : "o") : people.some((n) => n.x === tx && n.y === ty) ? "N" : free(tx, ty) ? "." : "#")).join(""));
print(`        ${x - reach} to ${x + reach}`);
section("What can be clicked (more about one: node tools/loc.ts <number>):", ground.map.near(x, y, plane, reach).flatMap((loc) => {
  const { morph } = ground.config(loc.id) ?? {}, seen = ground.config(morph ? morph.ids[0] : loc.id), options = seen?.options?.filter(Boolean) ?? []; // as a new player sees it
  return options.length || morph ? [`${at(loc)}  ${loc.id} ${seen?.name ?? "(nothing)"} [${options.join(", ")}]${morph ? " to begin with: it changes with a variable" : ""}`] : [];
}));
section("Who begins there (more about one: node tools/npc.ts <number>):", people.map((n) => `${at(n)}  ${n.id} ${data.npc(n.id)?.name ?? ""}${examines.npcs[n.id] ? `: ${examines.npcs[n.id]}` : ""}`));
