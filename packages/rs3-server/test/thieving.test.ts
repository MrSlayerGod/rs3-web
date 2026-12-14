import { test } from "node:test";
import assert from "node:assert/strict";
import { definitions } from "../src/definitions.ts";
import { rollLoot } from "../src/content/skills/loot.ts";
import { thieving } from "../src/content/skills/thieving.ts";
import { HERE, island, of, options } from "./island.ts";

const MAN = 1, FARMER = 7, MARKETEER = 24476, COINS = 995, STALL_FULL = 66692, STALL_EMPTY = 66693, BREAD = 2309, LOGS = 1511;

async function thief(type: number, rolls: number[] = []) {
  const world = await island(thieving, { random: () => rolls.shift() ?? 0 }), me = await world.join("Ann");
  const npc = world.world.npcs.spawn({ id: type, x: HERE.x + 1, y: HERE.y, plane: 0 });
  return { ...world, ...me, npc, backpack: me.player.backpack, pick: () => { world.world.use("npc", me.player, type, "Pickpocket", npc); return world.tick(0); } };
}

test("a pocket is picked every three ticks until the thief is caught, hurt and stunned", options, async () => {
  // a try rolls for itself, for the table and for the number of coins
  const { player, backpack, pick, tick, news } = await thief(MAN, [0.5, 0, 0, 0.95]);
  await pick();
  await tick(4);
  assert.deepEqual([backpack.count(COINS), player.skills.xpIn("thieving")], [3, 5.5]);
  const before = player.lifePoints;
  await tick(3);
  assert.equal(before - player.lifePoints, 10 + 30);
  assert.equal(player.locked, "everything");
  assert.equal(player.skills.xpIn("thieving"), 5.5);
  await tick(6);
  assert.equal(player.locked, false);
  assert.equal(of(news(), "message")[0].text, "Your pickpocket target becomes aware of your presence.");
});

test("a low level is told so; a full backpack ends it without experience", options, async () => {
  const { player, backpack, pick, tick, news } = await thief(FARMER, [0.5, 0.6, 0]);
  await pick();
  await tick(5);
  assert.equal(of(news(), "message").at(-1)?.text, "You need a Thieving level of 10 to do that.");
  player.skills.load({ xp: { thieving: 100_000 }, shifts: {} });
  backpack.add(LOGS, 28);
  await pick();
  await tick(4);
  assert.equal(player.skills.xpIn("thieving"), 10_000);
});

test("walking off ends it", options, async () => {
  const { player, pick, tick, send } = await thief(MAN);
  await pick();
  await tick(1);
  await send({ type: "walk", x: HERE.x - 1, y: HERE.y });
  await tick(8);
  assert.equal(player.skills.xpIn("thieving"), 0);
});

test("who is robbed gives what the wiki's table says, in those shares", () => {
  const farmer = definitions<any>("wiki/pickpocketing").find((t) => t.page === "Farmer")!;
  assert.deepEqual(rollLoot(farmer, () => 0), [{ item: COINS, amount: 20 }]);
  const counts = new Map<number, number>();
  for (let i = 0; i < 418; i++) { let first = true; for (const { item } of rollLoot(farmer, () => (first ? (first = false, (i + 0.5) / 418) : 0))) counts.set(item, (counts.get(item) ?? 0) + 1); }
  for (const { item, weight } of farmer.table) assert.equal(counts.get(item), weight);
});

test("a stall is empty for its time after a theft", options, async () => {
  const { player, world, backpack, tick } = await thief(MAN);
  await world.ground.loadConfigs?.([STALL_FULL, STALL_EMPTY]);
  const stall = world.locs.add({ id: STALL_FULL, x: HERE.x, y: HERE.y + 1, plane: 0 });
  player.skills.load({ xp: { thieving: 100_000 }, shifts: {} });
  world.use("loc", player, STALL_FULL, "Steal from", stall);
  assert.equal(backpack.count(BREAD), 1);
  assert.equal(player.skills.xpIn("thieving"), 10_016);
  assert.ok(world.locs.find(STALL_EMPTY, stall));
  await tick(3);
  assert.ok(world.locs.find(STALL_FULL, stall));
});

test("coins and a find that both need the one free slot are left where they are", options, async () => {
  const { player, backpack, pick, tick } = await thief(MARKETEER);
  player.skills.load({ xp: { thieving: 1_000_000 }, shifts: {} });
  backpack.add(LOGS, 27);
  await pick();
  await tick(4);
  assert.deepEqual([backpack.free, backpack.has(COINS), player.skills.xpIn("thieving")], [1, false, 100_000]);
  backpack.remove(LOGS, 1);
  await pick();
  await tick(3);
  assert.deepEqual([backpack.free, backpack.count(COINS)], [0, 30]);
});
