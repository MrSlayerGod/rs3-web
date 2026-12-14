// Guards on their rounds, the castle gate of Varrock, and who is seen from another plane: as in recordings of the live game.
import test from "node:test";
import "./noMistakes.ts";
import assert from "node:assert/strict";
import { DIRECTIONS } from "../../rs3-protocol/src/index.ts";
import { of, options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const at = (x: number, y: number, plane = 0) => ({ x, y, plane });

test("a guard of Varrock walks the street to the south gate up and down, in the time of the recording", options, async () => {
  const { world, enter, tick } = await playWorld({ start: at(3211, 3424), load: [at(3211, 3390)], random: () => 0.5 }), me = await enter("Ann"), guard = world.npcs.all.find((n) => n.type === 24403)!;
  const ends: [number, number][] = [];
  for (let i = 0, last = guard.y, up: boolean | null = null; i < 400; i++) {
    await tick();
    assert.equal(guard.x, 3211);
    if (guard.y !== last) { const now = guard.y > last; if (up !== null && now !== up) ends.push([last, i]); up = now; }
    last = guard.y;
  }
  assert.deepEqual([...new Set(ends.map(([y]) => y))].sort(), [3386, 3422]);
  const south = ends.filter(([y]) => y === 3386).map(([, i]) => i);
  assert.equal(south[1] - south[0], 73, "36 steps each way, and one tick at the gate");
  assert.ok(me.player.sees(guard) || guard.y < 3400);
});

test("every guard with a round gets along it, and goes on after somebody held them up", options, async () => {
  const { world, enter, tick } = await playWorld({ start: at(3222, 3246), load: [at(3222, 3262), at(3190, 3247), at(3190, 3430), at(3245, 3445)], random: () => 0.5 });
  for (const [id, start, reach] of [[15650, at(3210, 3243), 15], [32428, at(3224, 3246), 30], [25567, at(3192, 3428), 15], [25566, at(3247, 3446), 20]] as const) {
    const me = await enter(`Player ${id}`), guard = world.npcs.all.find((n) => n.type === id)!;
    await me.go(start);
    const tiles = new Set<string>();
    for (let i = 0; i < 160; i++) { await tick(); tiles.add(`${guard.x},${guard.y}`); }
    assert.ok(tiles.size > reach, `${id} came over ${tiles.size} tiles`);
    guard.stayFor(me.player);
    await tick(3); const stood = [guard.x, guard.y]; await tick(5);
    assert.deepEqual([guard.x, guard.y], stood);
    guard.leaveAlone(me.player);
    for (let i = 0; i < 25 && guard.x === stood[0] && guard.y === stood[1]; i++) await tick(); // somebody who walks about may be in the way, and with these chances stays there
    assert.notDeepEqual([guard.x, guard.y], stood, `${id} goes on`);
  }
});

test("one leaf of the castle gate opens both, for six ticks, and one walks through", options, async () => {
  const { world, enter, tick } = await playWorld({ start: at(3271, 3428) }), me = await enter("Ann"), closed = () => [world.locs.find(45853, at(3273, 3429)), world.locs.find(45855, at(3273, 3428))].map(Boolean);
  assert.deepEqual(closed(), [true, true]);
  await me.send({ type: "walk", x: 3276, y: 3428 }, 6);
  assert.ok(me.player.x <= 3273, "a closed gate is a wall");
  await me.go(at(3272, 3428)); me.news();
  const leaf = world.locs.find(45855, at(3273, 3428))!;
  await me.send({ type: "use_loc", id: leaf.id, x: leaf.x, y: leaf.y, level: leaf.level, shape: leaf.type, option: 0 });
  while (closed()[1]) await tick();
  assert.deepEqual([closed(), of(me.news(), "sound").map((s) => s.id)], [[false, false], [3937]]);
  assert.deepEqual([world.locs.find(45854, at(3274, 3429))?.rotation, world.locs.find(45855, at(3274, 3428))?.rotation], [1, 3], "the leaves as recorded");
  await me.send({ type: "walk", x: 3276, y: 3428 }, 5);
  assert.deepEqual([me.player.x, closed()], [3276, [false, false]]);
  await tick();
  assert.deepEqual([closed(), world.locs.find(45854, at(3274, 3429)), world.locs.find(45855, at(3274, 3428))], [[true, true], undefined, undefined]);
  await me.loc(45853, "Open", me.player, 5); await me.send({ type: "walk", x: 3271, y: 3429 }, 5);
  assert.equal(me.player.x, 3271, "and back from the other side");
});

test("a click on an open leaf of the castle gate does nothing, and nothing of it is left behind", options, async () => {
  const { world, enter, tick } = await playWorld({ start: at(3271, 3428) }), me = await enter("Ann"), { map } = world.ground;
  const leaves = () => map.near(3273, 3428, 0, 4).filter((l) => l.id >= 45853 && l.id <= 45855).map((l) => `${l.id} ${l.x},${l.y} ${l.rotation}`).sort(), ways = () => DIRECTIONS.map((_, d) => map.canStep(3274, 3428, 0, d));
  const click = async (id: number, x: number, y: number) => { const l = world.locs.find(id, at(x, y))!; await me.send({ type: "use_loc", id, x, y, level: l.level, shape: l.type, option: 0 }); };
  await me.go(at(3272, 3428));
  const closed = leaves(), before = ways();
  await click(45855, 3273, 3428); await tick();
  const open = leaves();
  assert.deepEqual(open, ["45854 3274,3429 1", "45855 3274,3428 3"]);
  me.news();
  for (const [id, y] of [[45855, 3428], [45854, 3429], [45855, 3428]]) { await click(id, 3274, y); assert.deepEqual(leaves(), open); }
  assert.deepEqual(of(me.news(), "sound"), []);
  await tick(20);
  assert.deepEqual([leaves(), ways()], [closed, before]);
  await me.go(at(3272, 3428)); await click(45855, 3273, 3428); await tick();
  assert.deepEqual(leaves(), open, "and it opens again");
});

test("who is seen from below is not seen from everywhere, and nobody else is", options, async () => {
  const { world, enter } = await playWorld({ start: at(3276, 3180) }), me = await enter("Ann"), above = world.view(me.player).shown.filter((n) => n.plane !== me.player.plane);
  assert.ok(above.length && above.every((n) => [15919, 15921, 24621].includes(n.type)), above.map((n) => n.type).join());
  await me.send({ type: "use_npc", index: above[0].who.index, option: 0 }, 4);
  assert.equal(me.player.using, null);
});
