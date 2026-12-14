import { test } from "node:test";
import assert from "node:assert/strict";
import { passages } from "../src/climbing.ts";
import { COVER_TICKS, openingOf } from "../src/content/covers.ts";
import { options, of } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const VARROCK = { x: 3238, y: 3458, plane: 0 }, SEWER = { x: 3236, y: 9866, plane: 0 }, MANHOLE = { x: 3237, y: 3458, plane: 0 };
const shown = (world: { ground: { map: { near(x: number, y: number, plane: number, reach: number): { id: number }[] } } }, at: { x: number; y: number; plane: number }, ids: number[]) =>
  world.ground.map.near(at.x, at.y, at.plane, 0).map((l) => l.id).filter((id) => ids.includes(id));

test("the cache gives each cover of the table its open form, and it is the one the table has", options, async () => {
  const { world, tick } = await playWorld({ start: VARROCK });
  const rows = passages.filter((row) => row.from.aliases);
  for (let i = 0; i < 400 && rows.some((row) => !openingOf(world.ground, row.from.id)); i++) await tick(); // the configs are loaded at the start
  for (const { place, from } of rows) {
    const opening = openingOf(world.ground, from.id);
    assert.ok(opening, place);
    const id = "loc" in opening ? opening.loc : world.ground.config(from.id)!.morph!.ids[opening.open];
    assert.deepEqual(from.aliases, [id], place);
    assert.ok(passages.some((back) => back.to.id === from.id && back.to.x === from.x && back.to.y === from.y && back.to.aliases?.includes(id)), `${place}: a way back out while it is shut`);
  }
  assert.equal(openingOf(world.ground, 881) && "loc" in openingOf(world.ground, 881)!, true);
});

test("a manhole opens for everyone there, leads down and up, closes by hand and by itself", options, async () => {
  const { world, tick, enter } = await playWorld({ start: VARROCK, load: [SEWER] });
  const me = await enter("One"), other = await enter("Two"), forms = () => shown(world, MANHOLE, [881, 882]);
  other.news();
  await me.loc(881, "Open", MANHOLE, 4);
  assert.deepEqual(forms(), [882]);
  assert.ok(of(other.news(), "locs").some((p) => p.added.some((l) => l.id === 882) && p.removed.some((l) => l.id === 881)), "the other one sees it open");
  await other.loc(882, "Climb down", MANHOLE, 8);
  assert.ok(other.player.y > 9800, "who did not open it goes down too");
  await me.loc(882, "Close", MANHOLE, 4);
  assert.deepEqual(forms(), [881]);
  await other.loc(128335, "Climb-up", SEWER, 8);
  assert.ok(other.player.y < 3500, "out again under a closed cover");
  await me.loc(881, "Open", MANHOLE, 4);
  await tick(COVER_TICKS);
  assert.deepEqual(forms(), [881], "by itself");
  assert.deepEqual(world.locs.packet, { type: "locs", reset: true, removed: [], added: [] }, "nothing is left changed");
});

test("every cover of the table can be opened, gone down and come up again", options, async () => {
  const rows = passages.filter((row) => row.from.aliases), tiles = rows.flatMap((row) => [row.from, row.to]);
  const { world, enter } = await playWorld({ start: VARROCK, load: tiles }), me = await enter("One");
  for (const { place, from, to, option } of rows) {
    const beside = world.ground.map, at = [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) => ({ x: from.x + dx, y: from.y + dy, plane: from.plane })).filter((t) => beside.canStand(t.x, t.y, t.plane));
    let down = false;
    for (const tile of at) {
      await me.go(tile);
      const map = me.player.world.ground.config(from.id)!.morph ? from.id : from.aliases![0];
      if (shown(world, from, [from.id]).length && !down) await me.loc(from.id, "Open", from, 5);
      if (!shown(world, from, [map]).length) continue;
      await me.loc(map, option, from, 8);
      if (Math.abs(me.player.y - to.y) <= 2 && Math.abs(me.player.x - to.x) <= 2 && me.player.plane === to.plane) { down = true; break; }
    }
    assert.ok(down, `${place}: down`);
    const back = passages.find((row) => row.from.id === to.id && row.from.x === to.x && row.from.y === to.y)!;
    await me.loc(to.id, back.option, to, 8);
    assert.ok(Math.abs(me.player.y - from.y) <= 2 && Math.abs(me.player.x - from.x) <= 2, `${place}: up`);
  }
});

test("a trapdoor that each player sees for themselves opens for one only, and shuts again", options, async () => {
  const start = { x: 3014, y: 3257, plane: 0 }, at = { x: 3015, y: 3257, plane: 0 }, { tick, enter, leave } = await playWorld({ start, load: [{ x: 3220, y: 4522, plane: 0 }] });
  const me = await enter("One"), other = await enter("Two"), bit = (who: typeof me) => who.player.vars.bit(9868);
  await me.loc(39442, "Open", at, 4);
  assert.deepEqual([bit(me), bit(other)], [1, 0]);
  await me.loc(39442, "Close", at, 4);
  assert.equal(bit(me), 0);
  await me.loc(39442, "Open", at, 4);
  await tick(COVER_TICKS);
  assert.equal(bit(me), 0, "by itself");
  await me.loc(39442, "Open", at, 4);
  await leave(me.session);
  assert.equal(bit(await enter("One")), 0, "it is not saved open");
});

test("covers of quests stay shut", options, async () => {
  const start = { x: 3091, y: 3276, plane: 0 }, { world, enter } = await playWorld({ start }), me = await enter("One"); // The Skullery: Stolen Hearts
  me.news();
  await me.loc(75852, "Open", { x: 3091, y: 3277, plane: 0 }, 4);
  assert.deepEqual(shown(world, { x: 3091, y: 3277, plane: 0 }, [75852, 75853]), [75852]);
  assert.ok(of(me.news(), "message").length, "and the player is told");
});

test("the pub's trapdoor leads straight into the Rogues' Den, and its passage back", options, async () => {
  const { enter } = await playWorld({ start: { x: 2896, y: 3447, plane: 0 }, load: [{ x: 3047, y: 4971, plane: 0 }] }), me = await enter("One");
  await me.loc(66518, "Open", { x: 2897, y: 3447, plane: 0 }, 6);
  assert.ok(me.player.y > 4900);
  await me.loc(7258, "Enter", { x: 3047, y: 4972, plane: 0 }, 6);
  assert.deepEqual([me.player.x, me.player.y], [2896, 3447]);
});
