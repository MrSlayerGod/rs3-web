// Doors, ladders and stairs on the pinned map (skipped without the local mirror).
import { test } from "node:test";
import "./noMistakes.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { WalkRegions } from "../../rs3-collision/src/walkRegions.ts";
import type { PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { optionsOf } from "../src/ground.ts";
import { World, type Session } from "../src/world.ts";
import { walk } from "./packets.ts";

const root = path.resolve(import.meta.dirname, "../../../.local/cache");
const mirrored = fs.existsSync(path.join(root, String(PINNED_CACHE.id), "255/255.dat"));
const options = { skip: !mirrored && "no local mirror" };
const store = new GroupStore(root);

/** A fresh world with someone in it, standing wherever the test puts them. */
async function game(x: number, y: number, plane = 0) {
  const ground = new WalkRegions(store);
  await ground.loadAround(x, y);
  const world = new World(ground);
  const join = () => {
    const got: ServerPacket[] = [];
    const session: Session = { send: (p) => got.push(p), replaced() {}, refuse() {}, loggedOut() {} };
    world.enter(`P${world.online.length}`, session);
    world.tick();
    return { got, session, player: world.online.at(-1)! };
  };
  const me = join();
  Object.assign(me.player, { x, y, plane });
  const use = (loc: { id: number; x: number; y: number; level?: number; type: number }, option: string, ticks = 20) => {
    me.got.length = 0;
    world.receive(me.session, { type: "use_loc", id: loc.id, x: loc.x, y: loc.y, level: loc.level ?? 0, shape: loc.type, option: optionsOf(ground.config(loc.id)).indexOf(option) });
    for (let i = 0; i < ticks; i++) world.tick();
    return me.got.filter((p) => p.type !== "players" && p.type !== "map_flag");
  };
  const at = () => [me.player.x, me.player.y, me.player.plane];
  return { ground, world, join, me, use, at };
}
const short = (l: Pick<PlacedLoc, "id" | "x" | "y" | "rotation">) => [l.id, l.x, l.y, l.rotation];
const placed = (packets: ServerPacket[]) => packets.flatMap((p) => (p.type === "locs" ? p.added.map(short) : []));

// closed door -> what live captures show after it was opened
const CAPTURED: [string, [number, number, number], [number, number, number, number][], [number, number, number, number][]][] = [
  ["single, wall north", [45476, 3230, 3235], [[45476, 3230, 3235, 1]], [[45477, 3230, 3236, 2]]],
  ["single, wall south", [45539, 3207, 3152], [[45539, 3207, 3152, 3]], [[45540, 3207, 3151, 0]]],
  ["church, left leaf", [36999, 3239, 3210], [[36999, 3239, 3210, 2], [37002, 3239, 3209, 2]], [[37000, 3240, 3210, 1], [37003, 3240, 3209, 3]]],
  ["church, right leaf", [37002, 3239, 3209], [[36999, 3239, 3210, 2], [37002, 3239, 3209, 2]], [[37000, 3240, 3210, 1], [37003, 3240, 3209, 3]]],
];
const sorted = (l: number[][]) => [...l].sort((a, b) => a[0] - b[0]);

for (const [name, [id, x, y], closed, opened] of CAPTURED) test(`door opens as in the captures and closes again: ${name}`, options, async () => {
  const { use, join } = await game(x, y);
  assert.deepEqual(sorted(placed(use({ id, x, y, type: 0 }, "Open"))), sorted(opened));
  const late = join().got.find((p) => p.type === "locs")!;
  assert.deepEqual(sorted(placed([late])), sorted(opened), "someone who comes in later sees it open");
  const [oid, ox, oy] = opened[0];
  assert.deepEqual(sorted(placed(use({ id: oid, x: ox, y: oy, type: 0 }, "Close"))), sorted(closed));
  assert.deepEqual(placed([join().got.find((p) => p.type === "locs")!]), [], "back to how the map has it");
});

test("an opened door lets you through, a closed one does not", options, async () => {
  const { world, me, use, at } = await game(3230, 3235);
  const inside = [3230, 3236, 0];
  const goInside = () => { world.receive(me.session, walk(3230, 3236)); for (let i = 0; i < 2; i++) world.tick(); };
  goInside();
  assert.notDeepEqual(at(), inside);
  Object.assign(me.player, { x: 3230, y: 3235, route: [] });
  use({ id: 45476, x: 3230, y: 3235, type: 0 }, "Open");
  goInside();
  assert.deepEqual(at(), inside);
});

test("doors the map has standing open close and open again", options, async () => {
  const { use } = await game(3233, 3203);
  const shut = placed(use({ id: 45477, x: 3233, y: 3203, type: 0 }, "Close"));
  assert.equal(shut.length, 1);
  assert.equal(shut[0][0], 45476);
  assert.deepEqual(placed(use({ id: 45476, x: shut[0][1], y: shut[0][2], type: 0 }, "Open")), [[45477, 3233, 3203, 1]]);
});

test("the castle stairs go up, down, and straight to the top and bottom", options, async () => {
  const { use, at } = await game(3206, 3208);
  const stairs = (id: number, level: number) => ({ id, x: 3204, y: 3207, level, type: 10 });
  use(stairs(36773, 0), "Climb-up"); assert.equal(at()[2], 1);
  use(stairs(36774, 1), "Climb-up"); assert.equal(at()[2], 2);
  use(stairs(36775, 2), "Climb bottom floor"); assert.equal(at()[2], 0);
  use(stairs(36773, 0), "Climb top floor"); assert.equal(at()[2], 2);
  use(stairs(36775, 2), "Climb-down"); assert.equal(at()[2], 1);
});

test("the kitchen trapdoor leads to the cellar and its ladder back", options, async () => {
  const { ground, world, me, use, at } = await game(3209, 3217);
  use({ id: 36687, x: 3209, y: 3216, type: 22 }, "Climb-down", 5);
  for (let i = 0; i < 400 && at()[1] < 6400; i++) { await new Promise((r) => setTimeout(r, 10)); world.tick(); } // the cellar loads first
  assert.ok(at()[1] > 9600 && at()[1] < 9630, String(at()));
  const ladder = ground.map.near(at()[0], at()[1], 0, 5).find((l) => optionsOf(ground.config(l.id)).some((o) => /climb[- ]up/i.test(o)))!;
  use(ladder, optionsOf(ground.config(ladder.id)).find((o) => /climb[- ]up/i.test(o))!);
  assert.ok(me.player.y < 3230, String(at()));
});

test("every ladder and staircase around Lumbridge and Varrock that goes somewhere lets you come back", options, async () => {
  const { ground, me, use, at } = await game(3222, 3218);
  await ground.loadAround(3222, 3424);
  let climbed = 0;
  for (let rx = 49; rx <= 51; rx++) for (const ry of [49, 50, 51, 52, 53, 54]) for (const plane of [0, 1, 2]) {
    for (const loc of ground.map.near(rx * 64 + 32, ry * 64 + 32, plane, 31)) {
      const option = optionsOf(ground.config(loc.id)).find((o) => /^climb[- ]up$/i.test(o));
      if (!option) continue;
      // start from the spot coming down leads to, as a player would
      Object.assign(me.player, { x: loc.x, y: loc.y, plane, route: [], using: null });
      const result = use(loc, option, 3);
      if (at()[2] !== plane + 1) { assert.ok(result.some((p) => p.type === "message"), `${loc.id} at ${loc.x},${loc.y},${plane}`); continue; }
      const down = ground.map.near(at()[0], at()[1], plane + 1, 5).filter((l) => optionsOf(ground.config(l.id)).some((o) => /^climb[- ]down$/i.test(o)));
      const back = down.sort((a, b) => Math.abs(a.x - loc.x) + Math.abs(a.y - loc.y) - Math.abs(b.x - loc.x) - Math.abs(b.y - loc.y))[0];
      use(back, optionsOf(ground.config(back.id)).find((o) => /^climb[- ]down$/i.test(o))!);
      assert.equal(at()[2], plane, `back down ${back.id} at ${back.x},${back.y}`);
      climbed++;
    }
  }
  assert.ok(climbed >= 40, `${climbed}`);
});

test("locs that are not there, have no such option or are out of reach are refused", options, async () => {
  const { use, at } = await game(3222, 3218);
  const start = at();
  assert.deepEqual(use({ id: 45476, x: 3222, y: 3218, type: 0 }, "Open"), []);
  assert.deepEqual(use({ id: 45476, x: 3230, y: 3235, type: 0 }, "Close", 2), []);
  assert.deepEqual(at(), start);
  const far = use({ id: 45476, x: 3228, y: 3240, level: 1, type: 0 }, "Open", 60);
  assert.deepEqual(far, [{ type: "message", kind: 0, name: "", text: "I can't reach that!" }]);
});

test("a door that someone closes on the way stops who was going through", options, async () => {
  const { world, me, use, at } = await game(3230, 3235);
  use({ id: 45476, x: 3230, y: 3235, type: 0 }, "Open");
  Object.assign(me.player, { x: 3230, y: 3232, route: [] });
  world.receive(me.session, walk(3230, 3238));
  world.tick();
  const door = world.locs.find(45477, { x: 3230, y: 3236, plane: 0 })!;
  world.locs.change(world.doors.use(door)!);
  for (let i = 0; i < 8; i++) world.tick();
  assert.deepEqual(at(), [3230, 3235, 0]);
});
