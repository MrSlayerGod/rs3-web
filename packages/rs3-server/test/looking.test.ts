// Examining things and the options of other players.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXAMINE } from "../../rs3-protocol/src/index.ts";
import { HERE, island, of, options } from "./island.ts";

const GUIDE = 25273, TREE = 110929, NET = 303;
const texts = (packets: Parameters<typeof of>[0]) => of(packets, "message").map((p) => p.text);

test("Examine answers at once, without walking there or stopping the player", options, async () => {
  const { world, join } = await island(() => {}, { npcs: [{ id: GUIDE, x: HERE.x + 3, y: HERE.y, plane: 0 }], examines: { npcs: { [GUIDE]: "A guide." }, items: { [NET]: "A net." }, locs: {} } });
  const me = await join("Ann"), { player } = me, [npc] = world.npcs.all;
  player.route = [0, 0, 0, 0];
  me.news();
  await me.send({ type: "use_npc", index: npc.who.index, option: EXAMINE });
  assert.deepEqual(texts(me.news()), ["A guide."]);
  assert.equal(player.route.length, 3, "still walking");
  const tree = world.ground.map.near(HERE.x, HERE.y, 0, 20).find((l) => l.id === TREE)!;
  await me.send({ type: "use_loc", id: tree.id, x: tree.x, y: tree.y, level: tree.level, shape: tree.type, option: EXAMINE });
  assert.deepEqual(texts(me.news()), [world.ground.config(TREE)!.name], "its name when there is no text");
  world.groundItems.drop({ id: NET, amount: 1 }, player, player);
  await me.send({ type: "use_ground_item", id: NET, x: player.x, y: player.y, plane: 0, option: EXAMINE });
  player.give(NET);
  await me.click("1473:5", { child: 0, item: NET, option: 10 });
  assert.deepEqual(texts(me.news()), ["A net.", "A net."]);
});

test("other players can be followed, and say what can't be done", options, async () => {
  const { tick, join } = await island(), ann = await join("Ann"), bob = await join("Bob", { ...HERE, x: HERE.x + 1 });
  await tick();
  assert.deepEqual(of(ann.news(), "player_ops")[0].options.map((o) => o.text), ["Follow", "Trade with", "Req Assist", "Examine"]);
  const use = (option: number) => ann.send({ type: "use_player", index: bob.player.index, option });
  await use(7);
  assert.deepEqual(texts(ann.news()), ["Bob (level: 3)"]);
  await use(2);
  await tick(6);
  assert.ok(ann.player.near(bob.player, 1) && !(ann.player.x === bob.player.x && ann.player.y === bob.player.y), "beside who stands still");
  bob.player.route = [...ann.player.world.route(bob.player, HERE.x - 3, HERE.y - 1)];
  await tick(6);
  assert.deepEqual([ann.player.x, ann.player.y], [bob.player.behind.x, bob.player.behind.y], "right behind");
  await ann.send({ type: "walk", x: HERE.x, y: HERE.y });
  assert.equal(ann.player.following, null);
  await use(3); // Trade with
  await tick(8);
  assert.equal(texts(ann.news()).length, 1);
  await use(4); await use(200);
  assert.deepEqual(texts(ann.news()), []);
});

test("options can be taken from an NPC and its name changed, also for who comes later", options, async () => {
  const { world, join } = await island(() => {}, { npcs: [{ id: GUIDE, x: HERE.x + 2, y: HERE.y, plane: 0 }] }), [npc] = world.npcs.all, ann = await join("Ann");
  npc.disable(1); npc.rename("Somebody");
  ann.news();
  await ann.send({ type: "use_npc", index: npc.who.index, option: 0 });
  assert.equal(ann.player.using, null);
  const bob = await join("Bob"), news = bob.news();
  assert.deepEqual([of(news, "npc_ops")[0].disabled, of(news, "npc_name")[0].name], [1, "Somebody"]);
});
