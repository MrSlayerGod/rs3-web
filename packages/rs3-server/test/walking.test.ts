import { test } from "node:test";
import "./noMistakes.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { WalkRegions } from "../../rs3-collision/src/walkRegions.ts";
import { WalkMap } from "../../rs3-collision/src/walkMap.ts";
import { DIRECTIONS, RUN_BUTTON, WalkTargetKind, type GamePacket, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import type { Ground } from "../src/ground.ts";
import { SPAWN, World, type Session } from "../src/world.ts";
import { press, walk } from "./packets.ts";

/** A world with one player whose steps are followed from the packets, each checked against the map. */
function walker(ground: Ground) {
  const world = new World(ground);
  const at = { x: 0, y: 0 };
  const ticks: number[] = [];
  /** in the order they came: where the flag on the map went (null: away), and "step" */
  const told: ([number, number] | "step" | null)[] = [];
  const session: Session = {
    replaced() {}, refuse() {}, loggedOut() {},
    send(p: ServerPacket) {
      if (p.type === "place") Object.assign(at, { x: p.x, y: p.y });
      if (p.type === "map_flag") told.push(p.to[0] ? [p.to[0].x - SPAWN.x, p.to[0].y - SPAWN.y] : null);
      if (p.type !== "players") return;
      told.push("step");
      ticks.push(p.moved[0].steps.length);
      for (const d of p.moved[0].steps) {
        assert.ok(ground.map.canStep(at.x, at.y, 0, d), `step ${d} from ${at.x},${at.y} is blocked`);
        at.x += DIRECTIONS[d][0]; at.y += DIRECTIONS[d][1];
      }
      assert.deepEqual([world.online[0].x, world.online[0].y], [at.x, at.y]);
    },
  };
  world.enter("Ann", session);
  world.tick();
  return { world, session, at, ticks, told };
}
const open = (): Ground => {
  const map = new WalkMap(), planes = () => [0, 1, 2, 3].map(() => new Uint8Array(4096));
  map.add({ regionX: 50, regionY: 50, blocked: planes(), roofed: planes(), water: new Uint8Array(4096), locs: [], missingLocs: [] });
  return { map, loadAround() {}, ready: () => true, config: () => undefined };
};

test("walking takes one tile per tick, running two, and arriving stops", () => {
  const { world, session, at, ticks } = walker(open());
  world.receive(session, walk(SPAWN.x + 3, SPAWN.y));
  for (let i = 0; i < 6; i++) world.tick();
  assert.deepEqual([at.x - SPAWN.x, ticks], [3, [1, 1, 1]]);
  world.receive(session, press(RUN_BUTTON)); world.receive(session, walk(SPAWN.x, SPAWN.y));
  for (let i = 0; i < 6; i++) world.tick();
  assert.deepEqual([at.x, ticks.slice(3)], [SPAWN.x, [2, 1]]);
});

test("a new click replaces the route from where the player is", () => {
  const { world, session, at } = walker(open());
  world.receive(session, walk(SPAWN.x + 10, SPAWN.y)); world.tick(); world.tick();
  world.receive(session, walk(SPAWN.x + 2, SPAWN.y + 1));
  for (let i = 0; i < 4; i++) world.tick();
  assert.deepEqual([at.x - SPAWN.x, at.y - SPAWN.y], [2, 1]);
});

test("the flag on the map says where the walk really ends, and goes with the last step", () => {
  const ground = open(), { world, session, told } = walker(ground), player = world.online[0];
  const after = (ticks: number, ...packets: GamePacket[]) => { told.length = 0; for (const packet of packets) world.receive(session, packet); for (let i = 0; i < ticks; i++) world.tick(); return [...told]; };
  assert.deepEqual(after(4, walk(SPAWN.x + 3, SPAWN.y)), [[3, 0], "step", "step", null, "step"]);
  assert.deepEqual(after(2, walk(SPAWN.x + 3, SPAWN.y)), [null], "there already");
  assert.deepEqual(after(2, walk(SPAWN.x + 2, SPAWN.y)), [null, "step"], "over within the tick");
  after(1, walk(SPAWN.x + 8, SPAWN.y));
  assert.deepEqual(after(1, walk(SPAWN.x + 3, SPAWN.y + 5)), [[3, 5], "step"], "a second click on the way");
  assert.deepEqual(after(1, { type: "use_npc", index: 99, option: 0 }), [null], "someone who is not there");

  after(1, walk(SPAWN.x + 8, SPAWN.y));
  assert.deepEqual(after(2, { type: "use_player", index: 99, option: 2 }), [null], "the same for a player");

  after(1, walk(SPAWN.x + 8, SPAWN.y));
  player.locked = "world";
  assert.deepEqual(after(1, walk(SPAWN.x, SPAWN.y)), [[8, 0], "step"], "a click that is refused changes nothing");
  player.locked = false;
  player.route = []; world.tick();
  player.route = world.route(player, SPAWN.x, SPAWN.y);
  assert.deepEqual(after(1), ["step"], "a walk of a script has no flag");
  player.route = []; world.tick();
  const act = () => { player.route = world.route(player, SPAWN.x, SPAWN.y); };
  player.using = { target: player, valid: () => true, reached: () => true, act };
  player.flag.answer({ kind: WalkTargetKind.Loc, id: 1, x: player.x, y: player.y });
  assert.deepEqual(after(2), [null, "step"], "also when it begins at once, next to what was clicked on");
});

const root = path.resolve(import.meta.dirname, "../../../.local/cache");
const mirrored = fs.existsSync(path.join(root, String(PINNED_CACHE.id), "255/255.dat"));

test("from Lumbridge castle to Varrock square and back on real collision", { skip: !mirrored && "no local mirror" }, async () => {
  const regions = new WalkRegions(new GroupStore(root));
  await regions.loadAround(SPAWN.x, SPAWN.y);
  const { world, session, at } = walker(regions);
  world.receive(session, press(RUN_BUTTON));
  // clicks a player would make, following the road
  const road = [[3234, 3219], [3235, 3261], [3220, 3297], [3210, 3338], [3211, 3380], [3213, 3424]];
  for (const [x, y] of [...road, ...road.slice(0, -1).reverse(), [SPAWN.x, SPAWN.y]]) {
    await regions.loadAround(at.x, at.y);
    world.receive(session, walk(x, y));
    for (let i = 0; i < 80 && (at.x !== x || at.y !== y); i++) world.tick();
    assert.deepEqual([at.x, at.y], [x, y]);
  }
});
