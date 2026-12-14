import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { component } from "../src/components.ts";
import { savesIn } from "../src/saves.ts";
import { HERE, island, of, options } from "./island.ts";

const BACKPACK = component("1473:5"), RABBIT = 32952, GUIDE = 25273;
const SWORD = 1277, SHIELD = 1171, LOGS = 42297, ARROWS = 882, SHORTBOW = 841;

test("NPCs are shown within view, wander inside their range and can belong to one player", options, async () => {
  const { world, join, tick } = await island(() => {}, { npcs: [{ id: RABBIT, ...HERE, y: HERE.y + 4, wander: 3 }, { id: GUIDE, ...HERE, y: HERE.y + 100 }] });
  const ann = await join("Ann"), bob = await join("Bob"), [rabbit] = world.npcs.all;
  const shown = (packets: ReturnType<typeof ann.news>) => of(packets, "npcs").flatMap((p) => p.added.map((n) => n.id));
  assert.deepEqual(shown(ann.news()), [RABBIT]);
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) { await tick(); seen.add(`${rabbit.x},${rabbit.y}`); assert.ok(Math.abs(rabbit.x - rabbit.spawn.x) <= 3 && Math.abs(rabbit.y - rabbit.spawn.y) <= 3); }
  assert.ok(seen.size > 1, "it walked");

  bob.news();
  const own = world.npcs.spawn({ id: GUIDE, ...HERE, x: HERE.x + 1 }, ann.player);
  ann.player.hideNpcs(RABBIT);
  ann.news();
  await tick();
  assert.deepEqual(of(ann.news(), "npcs").map((p) => p.removed), [[rabbit.who.index]]);
  assert.deepEqual(shown(bob.news()), []);
  bob.player.send = () => {};
  await bob.send({ type: "use_npc", index: own.who.index, option: 0 });
  assert.equal(bob.player.using, null, "nobody else can use it");
  world.leave(ann.session); await tick();
  assert.equal(world.npcs.get(own.who.index), undefined);
});

test("players see each other come, look, act and go", options, async () => {
  const { world, join, tick } = await island(), ann = await join("Ann");
  ann.news();
  const bob = await join("Bob"), met = ann.news();
  assert.deepEqual(of(met, "players_near").map((p) => p.added.map((a) => [a.index, a.x, a.y])), [[[bob.player.index, HERE.x, HERE.y]]]);
  assert.deepEqual(of(met, "look").map((p) => p.name), ["Bob"]);
  bob.player.animate(5);
  assert.deepEqual(of(ann.news(), "animate").map((p) => p.who), [{ npc: false, index: bob.player.index }]);
  world.teleport(bob.player, { x: HERE.x, y: HERE.y + 60, plane: 0 });
  await tick();
  assert.deepEqual(of(ann.news(), "players_near").map((p) => p.removed), [[bob.player.index]]);
});

test("items stack by their config, move when dragged, and only changed slots are sent", options, async () => {
  const { join, tick } = await island(), me = await join("Ann"), { backpack } = me.player;
  me.news();
  backpack.add(ARROWS, 10); backpack.add(ARROWS, 5); backpack.add(LOGS, 2);
  assert.deepEqual(backpack.slots.slice(0, 4), [{ id: ARROWS, amount: 15 }, { id: LOGS, amount: 1 }, { id: LOGS, amount: 1 }, null]);
  await tick();
  assert.deepEqual(of(me.news(), "items").map((p) => [p.reset, p.slots.map((s) => s.slot)]), [[false, [0, 1, 2]]]);
  const drag = (item: number) => me.send({ type: "drag", component: BACKPACK, child: 0, item, on: { component: BACKPACK, child: 5, item: -1 } });
  await drag(LOGS); // not what is there
  assert.equal(backpack.slots[0]?.id, ARROWS);
  await drag(ARROWS);
  assert.deepEqual([backpack.slots[0], backpack.slots[5]], [null, { id: ARROWS, amount: 15 }]);
  assert.equal(backpack.add(LOGS, 100), 25);
  assert.equal(backpack.remove(LOGS, 28), false);
});

test("wearing something changes the look and puts back what was there", options, async () => {
  const { join } = await island(), me = await join("Ann"), { backpack, worn } = me.player;
  backpack.add(SWORD); backpack.add(SHIELD); backpack.add(SHORTBOW);
  me.news();
  await me.click("1473:5", { child: 0, item: SWORD, option: 2 });
  await me.click("1473:5", { child: 1, item: SHIELD, option: 2 });
  assert.deepEqual([worn.slots[3]?.id, worn.slots[5]?.id], [SWORD, SHIELD]);
  assert.equal(of(me.news(), "look").at(-1)?.worn[3], SWORD);
  await me.click("1473:5", { child: 2, item: SHORTBOW, option: 2 }); // two-handed: the shield goes too
  assert.deepEqual([worn.slots[3]?.id, worn.slots[5]], [SHORTBOW, null]);
  assert.deepEqual(backpack.items.map((i) => i.id).sort(), [SHIELD, SWORD]);
  await me.click("1464:15", { child: 3, option: 1 });
  assert.equal(worn.slots[3], null);
  assert.equal(backpack.has(SHORTBOW), true);
});

test("a dropped item is the owner's first, then everyone's, then gone; one can take it", options, async () => {
  const { world, join, tick } = await island(), bob = await join("Bob");
  let ann = await join("Ann");
  ann.player.give(LOGS, 2);
  ann.news(); bob.news();
  const logs = ann.player.world.data.item(LOGS)!, drop = [1, 2, 3, 7, 8][logs.inventoryActions.indexOf("Drop")], take = logs.groundActions.indexOf("Take");
  await ann.click("1473:5", { child: 0, item: LOGS, option: drop });
  await ann.click("1473:5", { child: 1, item: LOGS, option: drop });
  const lying = { ...HERE, id: LOGS };
  assert.equal(of(ann.news(), "ground_items").flatMap((p) => p.added).length, 2);
  assert.equal(of(bob.news(), "ground_items").length, 0);
  await bob.send({ type: "use_ground_item", ...lying, option: take });
  await tick(2);
  assert.equal(bob.player.backpack.has(LOGS), false);
  ann = await join("Ann"); // it stays hers when she enters again
  assert.equal(of(ann.news(), "ground_items").flatMap((p) => p.added).length, 2);
  await ann.send({ type: "use_ground_item", ...lying, option: take });
  await tick();
  assert.equal(ann.player.backpack.count(LOGS), 1);
  await tick(100);
  assert.equal(of(bob.news(), "ground_items").flatMap((p) => p.added).length, 1);
  await tick(200);
  assert.equal(world.groundItems.all.length, 0);
});

test("using one item on another finds its content whichever comes first, and only with items one has", options, async () => {
  const used: number[][] = [];
  const { join } = await island((game) => game.onItemOnItem(590, LOGS, (_, a, b) => { used.push([a.id, b.id]); })), me = await join("Ann");
  me.player.give(590); me.player.give(LOGS);
  const use = (a: number, idA: number, b: number, idB: number) => me.send({ type: "use_on_interface", component: BACKPACK, child: a, item: idA, on: { component: BACKPACK, child: b, item: idB } });
  await use(0, 590, 1, LOGS); await use(1, LOGS, 0, 590);
  assert.deepEqual(used, [[590, LOGS], [590, LOGS]]);
  await use(0, 590, 2, LOGS); await use(3, 590, 1, LOGS);
  assert.equal(used.length, 2);
});

test("clicks on interfaces that are not open are ignored", options, async () => {
  const { join } = await island(), me = await join("Ann");
  me.player.bank.add(LOGS, 3);
  await me.click("517:201", { child: 0, item: LOGS });
  assert.equal(me.player.backpack.has(LOGS), false);
  const { openBank } = await import("../src/bank.ts");
  openBank(me.player);
  await me.click("517:201", { child: 0, item: LOGS, option: 7 });
  assert.equal(me.player.backpack.count(LOGS), 3);
  await me.click("517:15", { child: 1, item: LOGS, option: 2 });
  assert.equal(me.player.bank.count(LOGS), 1);
  // the bank has no gaps: its scripts show only as many slots as there are items
  me.player.bank.add(SWORD);
  await me.click("517:201", { child: 0, item: LOGS, option: 7 });
  assert.equal(me.player.bank.slots[0]?.id, SWORD);
  assert.equal(me.player.vars.get(8971), 1);
  me.news();
  await me.send({ type: "close_modal", groups: [517] });
  assert.equal(me.player.screen.isOpen(517), false);
  assert.deepEqual(of(me.news(), "script").filter((s) => s.id === 8862).map((s) => s.args), [[2, 1], [3, 1], [12, 1]], "the windows beside the bank are back");
});

test("the bank gives notes, takes them back as what they stand for, and empties pockets", options, async () => {
  const WOOD = 1511, NOTE = 1512, { join } = await island(), me = await join("Ann"), { backpack, bank, worn } = me.player;
  const { openBank } = await import("../src/bank.ts");
  bank.add(WOOD, 100);
  openBank(me.player);
  await me.click("517:127");
  await me.click("517:201", { child: 0, item: WOOD, option: 7 });
  assert.deepEqual([backpack.count(NOTE), bank.count(WOOD)], [100, 0]);
  await me.click("517:99"); // ten at a time
  await me.click("517:15", { child: 0, item: NOTE, option: 1 });
  assert.deepEqual([backpack.count(NOTE), bank.count(WOOD), me.player.vars.get(8971)], [90, 10, 1], "the last is the number of slots in use");
  worn.set(3, { id: SWORD, amount: 1 });
  await me.click("517:39"); await me.click("517:42");
  assert.deepEqual([backpack.items, worn.items, bank.slots.slice(0, 2)], [[], [], [{ id: WOOD, amount: 100 }, { id: SWORD, amount: 1 }]]);
  await me.send({ type: "drag", component: component("517:201"), child: 0, item: WOOD, on: { component: component("517:201"), child: 1, item: SWORD } });
  assert.deepEqual(bank.slots.slice(0, 2).map((s) => s?.id), [SWORD, WOOD]);
});

test("who leaves and comes back goes on where they were", options, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-players-"));
  try {
    const first = await island(() => {}, { saves: savesIn(dir) }), me = await first.join("Ann"), { player } = me;
    player.give(LOGS); player.skills.addXp("cooking", 50); player.vars.setBit(39917, 23); player.run = true;
    await me.send({ type: "walk", x: HERE.x, y: HERE.y + 2 }); await first.tick();
    first.world.leave(me.session); await first.tick();

    const { player: back } = await (await island(() => {}, { saves: savesIn(dir) })).join("Ann");
    assert.deepEqual([back.x, back.y], [HERE.x, HERE.y + 2]);
    assert.deepEqual([back.backpack.count(LOGS), back.skills.xpIn("cooking"), back.vars.bit(39917), back.run], [1, 50, 23, true]);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

test("ducks keep to the water; fireflies fly over it, and others walk around it", options, async () => {
  const at = { x: 3237, y: 3250, plane: 0 }, DUCK = 2693, FIREFLY = 24842, RAT = 47;
  const { world, join, tick } = await island(() => {}, { npcs: [DUCK, FIREFLY, RAT].map((id) => ({ id, ...at, wander: 6 })) });
  const { map, loadAround } = world.ground;
  await loadAround.call(world.ground, at.x, at.y);
  const { player } = await join("Ann"), [duck, firefly, rat] = world.npcs.all, been = new Map(world.npcs.all.map((npc) => [npc, new Set<string>()]));
  player.moveTo({ ...at, x: at.x + 8 });
  rat.moveTo({ ...at, x: at.x + 6 });
  for (let i = 0; i < 600; i++) {
    await tick();
    for (const npc of [duck, firefly, rat]) been.get(npc)!.add(map.isWater(npc.x, npc.y) ? "water" : map.canStand(npc.x, npc.y, 0) ? "land" : "blocked");
  }
  assert.deepEqual([...been.get(duck)!], ["water"]);
  assert.ok(been.get(firefly)!.has("water") && been.get(firefly)!.has("land"));
  assert.deepEqual([...been.get(rat)!], ["land"]);
});
