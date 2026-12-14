import { test } from "node:test";
import assert from "node:assert/strict";
import { facilities } from "../src/content/skills/facilities.ts";
import { making } from "../src/content/skills/making.ts";
import { recipeOf } from "../src/recipes.ts";
import { HERE, island, of, options } from "./island.ts";

const FLAX = 1779, WOOL = 1737, BALL = 1759, SOFT_CLAY = 1761, UNFIRED_POT = 1787, POT = 1931, BUCKET = 1925, WATER = 1929, GREEN_HIDE = 1753, GREEN_LEATHER = 1745, COINS = 995, GOLD_BAR = 2357, RING_MOULD = 1592, GOLD_RING = 1635;
const WHEEL = { id: 2644, x: 2981, y: 3314 }, CHEST = { id: 79036, x: 3215, y: 3257 }, POTTERY_WHEEL = { id: 66848, x: 2882, y: 3501 }, OVEN = { id: 66847, x: 2882, y: 3499 }, FURNACE = { id: 67467, x: 2882, y: 3507 }, WELL = { id: 66664, x: 2895, y: 3494 };
const MAKE = "1370:31", PRODUCTS = "1371:22", TANNER = 2320;

/** A crafter of level 99 who stands at something of the workshop in Taverley. */
async function crafter({ id, x, y }: typeof WHEEL) {
  const world = await island((game) => { making(game); facilities(game); }), { ground } = world.world;
  await ground.loadAround(x, y);
  const loc = [0, 1].flatMap((plane) => ground.map.near(x, y, plane, 2)).find((l) => l.id === id)!, at = [];
  for (let tx = loc.x - 1; tx <= loc.x + 3; tx++) for (let ty = loc.y - 1; ty <= loc.y + 3; ty++) if (ground.map.canStand(tx, ty, loc.plane)) at.push({ x: tx, y: ty, plane: loc.plane });
  const me = await world.join("Ann", at[0]), { player } = me, { backpack } = player;
  player.skills.load({ xp: { crafting: 150_000_000, fletching: 150_000_000 }, shifts: {} });
  const child = (category: number, item: number) => ({ child: [...player.world.data.list(category)!.values()].indexOf(item) * 4 + 1 });
  return { ...world, ...me, loc, backpack, child, use: (option: string) => { world.world.use("loc", player, id, option, loc); return world.tick(); }, put: (item: number) => { world.world.use("itemOnLoc", player, item, id, { id: item, amount: 1, slot: backpack.slots.findIndex((s) => s?.id === item) }, loc); return world.tick(); } };
}

test("a wheel spins wool, and a furnace makes jewellery of what is used on it", options, async () => {
  const wheel = await crafter(WHEEL);
  wheel.backpack.add(WOOL, 3);
  await wheel.put(WOOL);
  await wheel.resume(MAKE);
  await wheel.tick(3 * 3 + 1);
  assert.deepEqual([wheel.backpack.count(BALL), wheel.backpack.count(WOOL)], [3, 0]);

  const furnace = await crafter(FURNACE);
  furnace.backpack.add(GOLD_BAR, 2); furnace.backpack.add(RING_MOULD);
  await furnace.put(GOLD_BAR);
  await furnace.click(PRODUCTS, furnace.child(6985, GOLD_RING));
  await furnace.resume(MAKE);
  await furnace.tick(2 * 4 + 2);
  assert.equal(furnace.backpack.count(GOLD_RING), 2);
});

test("clay becomes a pot on the wheel and in the oven", options, async () => {
  const wheel = await crafter(POTTERY_WHEEL);
  wheel.backpack.add(SOFT_CLAY);
  await wheel.use("Form");
  await wheel.click(PRODUCTS, wheel.child([...wheel.world.data.list(7004)!.values()].map(Number).find((c) => [...wheel.world.data.list(c)!.values()].includes(UNFIRED_POT))!, UNFIRED_POT));
  await wheel.resume(MAKE);
  await wheel.tick(4);
  assert.equal(wheel.backpack.count(UNFIRED_POT), 1);
  const oven = await crafter(OVEN);
  oven.backpack.add(UNFIRED_POT);
  await oven.use("Use");
  await oven.resume(MAKE);
  await oven.tick(8);
  assert.equal(oven.backpack.count(POT), 1);
});

test("a well fills buckets; what has nothing to do with it says so", options, async () => {
  const well = await crafter(WELL);
  well.backpack.add(BUCKET, 2);
  await well.put(BUCKET);
  await well.resume(MAKE);
  await well.tick(5);
  assert.equal(well.backpack.count(WATER), 2);
  well.news();
  well.backpack.add(FLAX);
  await well.put(FLAX);
  assert.equal(of(well.news(), "message").at(-1)?.text, "Nothing interesting happens.");
});

test("a tanner takes the cache's price, from the money pouch too", options, async () => {
  const world = await island((game) => { making(game); facilities(game); }), { player, resume } = await world.join("Ann"), { backpack, coinPouch } = player;
  const npc = world.world.npcs.spawn({ id: TANNER, x: HERE.x + 1, y: HERE.y, plane: 0 });
  backpack.add(GREEN_HIDE, 3); backpack.add(COINS, 1); coinPouch.add(COINS, 1000);
  world.world.use("npc", player, TANNER, "Tan hide", npc);
  await world.tick();
  await resume(MAKE);
  await world.tick(5);
  assert.equal(backpack.count(GREEN_LEATHER), 3);
  assert.equal(backpack.count(COINS), 0);
  assert.equal(coinPouch.count(COINS), 1000 - (3 * 20 - 1));
});

test("two at one wheel don't get in each other's way, and who leaves the game halfway keeps what is left", options, async () => {
  const world = await crafter(WHEEL), bob = await world.join("Bob", world.player), { backpack } = bob.player;
  world.backpack.add(WOOL, 4); backpack.add(WOOL, 4);
  await world.put(WOOL);
  await world.resume(MAKE);
  world.world.use("itemOnLoc", bob.player, WOOL, WHEEL.id, { id: WOOL, amount: 1, slot: 0 }, world.loc);
  await world.tick();
  await bob.resume(MAKE);
  await world.tick(5);
  world.world.leave(bob.session);
  await world.tick(20);
  assert.deepEqual([world.backpack.count(WOOL), world.backpack.count(BALL)], [0, 4]);
  assert.ok(backpack.count(BALL) > 0 && backpack.count(WOOL) > 0);
  assert.equal(backpack.count(BALL) + backpack.count(WOOL), 4);
});

const OBELISK = { id: 67036, x: 2932, y: 3447 }, WORKBENCH = { id: 115421, x: 3343, y: 3197 }, SAWMILL = { id: 139148, x: 2942, y: 3219 };

test("an obelisk infuses pouches with everything the cache asks for, one a tick", options, async () => {
  const { player, backpack, use, resume, tick } = await crafter(OBELISK), [SHARDS, CHARM, POUCH, BONES, WOLF_POUCH] = [12183, 12158, 12155, 2859, 12047];
  backpack.add(SHARDS, 20); backpack.add(CHARM, 3); backpack.add(POUCH, 3); backpack.add(BONES, 3);
  await use("Infuse pouch");
  await resume(MAKE);
  await tick(4);
  assert.deepEqual([WOLF_POUCH, SHARDS, CHARM, BONES].map((item) => backpack.count(item)), [2, 6, 1, 1], "7 shards each: the third has too few");
  assert.equal(player.skills.xpIn("summoning"), 9.6);
});

test("a workbench restores the artefact the player has the materials for", options, async () => {
  const { player, backpack, use, resume, tick } = await crafter(WORKBENCH), [DAMAGED] = [...player.world.data.list(9481)!.values()].map(Number).map((item) => recipeOf(player.world.data, item)!);
  for (const [{ item, amount }] of DAMAGED.materials) backpack.add(item, amount);
  await use("Restore");
  await resume(MAKE);
  await tick(12);
  assert.equal(backpack.count(DAMAGED.item), 1);
  assert.equal(player.skills.xpIn("archaeology"), 250);
});

test("a sawmill cuts planks every two ticks", options, async () => {
  const { player, backpack, use, resume, tick } = await crafter(SAWMILL), [LOGS, PLANK] = [1511, 960];
  backpack.add(LOGS, 3);
  await use("Cut plank");
  await resume(MAKE);
  await tick(8);
  assert.deepEqual([backpack.count(PLANK), player.skills.xpIn("construction")], [3, 9]);
});

test("energy is woven into what it is for", options, async () => {
  const world = await island((game) => { making(game); facilities(game); }), { player, resume } = await world.join("Ann"), [ENERGY, LOGS, OAK] = [29314, 1511, 1521];
  player.skills.load({ xp: { divination: 1_000_000 }, shifts: {} });
  player.backpack.add(ENERGY, 4); player.backpack.add(LOGS, 6);
  world.world.use("item", player, ENERGY, "Weave", { id: ENERGY, amount: 4, slot: 0 });
  await world.tick();
  await resume(MAKE);
  await world.tick(10);
  assert.deepEqual([ENERGY, LOGS, OAK].map((item) => player.backpack.count(item)), [0, 0, 2]);
  assert.equal(player.skills.xpIn("divination"), 100_006.6);
});

test("a bank chest opens the bank, though its option is only called Use; other things do nothing", options, async () => {
  const chest = await crafter(CHEST);
  await chest.use("Use");
  assert.ok(chest.player.screen.isOpen(517));
  const well = await crafter(WELL);
  await well.use("Use");
  assert.ok(!well.player.screen.isOpen(517));
});
