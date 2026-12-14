import { test } from "node:test";
import assert from "node:assert/strict";
import { farming } from "../src/content/skills/farming.ts";
import { making } from "../src/content/skills/making.ts";
import { island, of, options } from "./island.ts";

const ACORN = 5312, POT = 5354, TROWEL = 5325, SEEDLING = 5358, WATERED = 5364, SAPLING = 5370, CAN_1 = 5333, CAN_0 = 5331;

async function farmer(xp = 100_000) {
  const world = await island((game) => { making(game); farming(game); }), me = await world.join("Ann"), { player } = me;
  player.skills.load({ xp: { farming: xp }, shifts: {} });
  const on = async (a: number, b: number) => { const held = (id: number) => ({ id, amount: 1, slot: player.backpack.slots.findIndex((s) => s?.id === id) }); world.world.use("itemOnItem", player, a, b, held(a), held(b)); await world.tick(); };
  return { ...world, ...me, backpack: player.backpack, on };
}

test("a seed in a pot, watered, is a sapling at the player's next growth tick, in the bank too", options, async () => {
  const { world, player, backpack, on, resume, tick, news } = await farmer();
  backpack.add(POT); backpack.add(ACORN); backpack.add(TROWEL); backpack.add(CAN_1);
  await on(ACORN, POT);
  await resume("1370:31");
  await tick(3);
  assert.equal(backpack.count(SEEDLING), 1);
  await on(CAN_1, SEEDLING);
  assert.deepEqual([backpack.count(WATERED), backpack.count(CAN_0), player.skills.xpIn("farming")], [1, 1, 10_002]);
  backpack.add(SEEDLING);
  news();
  await on(CAN_0, SEEDLING);
  assert.equal(of(news(), "message").length, 1);
  player.bank.add(SAPLING, 2); player.bank.add(WATERED, 3);
  for (let i = world.now; i < 498; i++) world.tick();
  assert.equal(backpack.count(WATERED), 1);
  await tick(6);
  assert.deepEqual([backpack.count(SAPLING), backpack.count(SEEDLING), player.bank.count(SAPLING), player.bank.count(WATERED)], [1, 1, 5, 0]);
});

test("watering takes the level", options, async () => {
  const { backpack, on, news } = await farmer(0);
  backpack.add(SEEDLING); backpack.add(CAN_1);
  await on(CAN_1, SEEDLING);
  assert.equal(of(news(), "message").at(-1)?.text, "You need a Farming level of 15 to do that.");
  assert.equal(backpack.count(CAN_1), 1);
});

test('watered seedlings keep their deadline through a saved overnight absence, in backpack and bank', options, async (t) => {
  let now = Date.UTC(2026, 11, 14); t.mock.method(Date, 'now', () => now);
  const a = await farmer(); a.backpack.add(SEEDLING); a.backpack.add(CAN_1); await a.on(CAN_1, SEEDLING);
  a.player.bank.add(WATERED, 2); const saved = structuredClone(a.player.saved);
  now += 86_400_000;
  const b = await farmer(); b.player.restore(saved); b.content.emit('enter', b.player); await b.tick();
  assert.equal(b.player.backpack.count(SAPLING), 1); assert.equal(b.player.bank.count(SAPLING), 2);
  assert.equal(b.player.bank.count(WATERED), 0);
});
