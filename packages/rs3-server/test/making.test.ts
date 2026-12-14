import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { component } from "../src/components.ts";
import { facilities } from "../src/content/skills/facilities.ts";
import { making } from "../src/content/skills/making.ts";
import { recipeOf } from "../src/recipes.ts";
import { savesIn } from "../src/saves.ts";
import { withExperience, workOf } from "../src/workplace.ts";
import { HERE, island, of, options } from "./island.ts";

const LOGS = 1511, OAK = 1521, SHAFT = 52, KNIFE = 946, NEEDLE = 1733, THREAD = 1734, HARD_LEATHER = 1743, HARD_GLOVES = 25875, LEATHER = 1741;
const CLAY = 434, SOFT_CLAY = 1761, WATER = 1929, BUCKET = 1925, GRIMY_GUAM = 199, CLEAN_GUAM = 249, VIAL_OF_WATER = 227, GUAM_POTION = 91, HEADLESS = 53, FEATHER = 314, COWHIDE = 1739;
const WINDOW = 1370, MAKE = "1370:31", CLOSE = "1370:33", PRODUCTS = "1371:22", AMOUNT = "1371:20";
const CATEGORY = 1169, PRODUCT = 1170, MOST = 8846, TIMES = 8847;

async function maker(o: Parameters<typeof island>[1] = {}) {
  const world = await island((game) => { making(game); facilities(game); }, o), me = await world.join("Ann"), { player } = me, { backpack, vars } = player;
  const slotOf = (item: number) => backpack.slots.findIndex((s) => s?.id === item);
  return {
    ...world, ...me, backpack, vars,
    option: (item: number, name: string) => { world.world.use("item", player, item, name, { id: item, amount: 1, slot: slotOf(item) }); return world.tick(); },
    use: (item: number, on: number) => me.send({ type: "use_on_interface", component: component("1473:5"), child: slotOf(item), item, on: { component: component("1473:5"), child: slotOf(on), item: on } }),
    shown: () => [CATEGORY, PRODUCT, MOST, TIMES].map((v) => vars.get(v)),
  };
}

test("the window opens at the best product of the item, follows the clicks, and makes the number that was set", options, async () => {
  const { backpack, player, option, shown, click, resume, tick, news } = await maker();
  player.skills.load({ xp: { fletching: 10_000_000 }, shifts: {} });
  backpack.add(LOGS, 10);
  await option(LOGS, "Craft");
  assert.equal(player.screen.isOpen(WINDOW), true);
  assert.deepEqual([shown()[0], shown()[2]], [6947, 0], "no knife, so nothing can be made, and incense sticks are not offered");
  await resume(MAKE);
  assert.equal(player.screen.isOpen(WINDOW), true, "Make does nothing then");
  await click(CLOSE);
  assert.equal(player.screen.isOpen(WINDOW), false);

  backpack.add(KNIFE);
  await option(LOGS, "Craft");
  const list = player.world.data.list(6947)!, at = (item: number) => [...list.values()].indexOf(item) * 4 + 1;
  await click(PRODUCTS, { child: at(SHAFT) });
  assert.deepEqual(shown(), [6947, SHAFT, 10, 10]);
  await click(AMOUNT, { child: 2 });
  assert.deepEqual(shown(), [6947, SHAFT, 10, 3]);
  news(); await resume(MAKE);
  assert.equal(of(news(), "sound").filter((s) => [21236, 21233].includes(s.id) && s.volume === 100).length, 1, "the work begins");
  assert.equal(player.screen.isOpen(WINDOW), false);
  assert.equal(player.screen.isOpen(1251), true);
  await tick(2);
  assert.equal(backpack.count(SHAFT), 0);
  await tick(8);
  assert.deepEqual([backpack.count(SHAFT), backpack.count(LOGS), player.screen.isOpen(1251)], [45, 7, false]);
  assert.equal(player.skills.xpIn("fletching"), 1_000_000 + 15);
  await option(LOGS, "Craft");
  assert.equal(shown()[1], SHAFT, "it comes back to what was made last");
});

test("a knife on logs opens the family of the logs; a product that stands for another gives that one", options, async () => {
  const { backpack, player, use, shown, click, resume, tick } = await maker();
  player.skills.load({ xp: { fletching: 10_000_000 }, shifts: {} });
  backpack.add(KNIFE); backpack.add(OAK);
  await use(KNIFE, OAK);
  assert.equal(shown()[0], 6949);
  await click(PRODUCTS, { child: [...player.world.data.list(6949)!.values()].indexOf(34672) * 4 + 1 });
  await resume(MAKE);
  await tick(4);
  assert.deepEqual([backpack.count(SHAFT), backpack.count(34672)], [20, 0]);
});

test("a spool of thread does five pieces, or four of hard leather, and how far it is used up is kept", options, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-making-")), saves = savesIn(dir);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { backpack, player, use, resume, tick, world, session, join, click } = await maker({ saves });
  player.skills.load({ xp: { crafting: 10_000_000 }, shifts: {} });
  backpack.add(NEEDLE); backpack.add(THREAD, 3); backpack.add(HARD_LEATHER, 5);
  const list = [...player.world.data.list(8407)!.values()];
  await use(NEEDLE, HARD_LEATHER);
  await click(PRODUCTS, { child: list.indexOf(HARD_GLOVES) * 4 + 1 });
  await resume(MAKE);
  await tick(5 * 3 + 1);
  assert.deepEqual([backpack.count(HARD_GLOVES), backpack.count(THREAD)], [5, 2]);
  world.leave(session);
  await tick(2);
  const again = await join("Ann");
  assert.equal(again.player.counters.get("thread"), 5, "one of four");
  assert.equal(again.player.backpack.count(THREAD), 2);
});

test("leather needs no thread, as the cache has it; without a needle it can't be made", options, async () => {
  const { backpack, option, shown, click } = await maker();
  backpack.add(LEATHER, 3);
  await option(LEATHER, "Craft");
  assert.equal(shown()[2], 0);
  await click(CLOSE);
  backpack.add(NEEDLE);
  await option(LEATHER, "Craft");
  assert.equal(shown()[0], 6991);
  assert.equal(shown()[2], 3, "gloves of one leather each, at level 1");
});

test("water on clay leaves the bucket, which takes no room that is not there", options, async () => {
  const { backpack, use, resume, tick } = await maker();
  backpack.add(CLAY, 14); backpack.add(WATER, 14);
  await use(WATER, CLAY);
  await resume(MAKE);
  await tick(14 * 2 + 1);
  assert.deepEqual([backpack.count(SOFT_CLAY), backpack.count(BUCKET), backpack.count(WATER), backpack.free], [14, 14, 0, 0]);
});

test("herbs are cleaned, go into water, and become potions", options, async () => {
  const { backpack, player, option, use, resume, tick } = await maker();
  backpack.add(GRIMY_GUAM, 2); backpack.add(VIAL_OF_WATER, 2); backpack.add(221, 2);
  await option(GRIMY_GUAM, "Clean");
  await resume(MAKE);
  await tick(3);
  assert.equal(backpack.count(CLEAN_GUAM), 2);
  assert.equal(player.skills.xpIn("herblore"), 5);
  await use(CLEAN_GUAM, VIAL_OF_WATER);
  await resume(MAKE);
  await tick(5);
  assert.equal(backpack.count(GUAM_POTION), 2);
  await use(221, GUAM_POTION);
  await resume(MAKE);
  await tick(5);
  assert.equal(backpack.count(121), 2);
  assert.equal(player.skills.xpIn("herblore"), 5 + 2 + 50);
});

test("walking off or the window's button ends the work and keeps the rest", options, async () => {
  const { backpack, player, option, click, resume, tick, send } = await maker();
  backpack.add(SHAFT, 60); backpack.add(FEATHER, 60);
  await option(SHAFT, "Feather");
  await resume(MAKE);
  await tick(3);
  assert.deepEqual([backpack.count(HEADLESS), backpack.count(SHAFT), backpack.count(FEATHER)], [15, 45, 45]);
  await send({ type: "walk", x: HERE.x + 1, y: HERE.y });
  await tick(5);
  assert.equal(backpack.count(HEADLESS), 15);
  assert.equal(player.screen.isOpen(1251), false);
  await option(SHAFT, "Feather");
  await resume(MAKE);
  await tick(1);
  await click("1251:32");
  await tick(5);
  assert.equal(backpack.count(HEADLESS), 15);
});

test("two things that go with nothing say so", options, async () => {
  const { backpack, use, news } = await maker();
  backpack.add(COWHIDE); backpack.add(LOGS);
  news();
  await use(COWHIDE, LOGS);
  assert.equal(of(news(), "message").at(-1)?.text, "Nothing interesting happens.");
});

test("where the cache's experience can't be read as usual, the wiki's is given, or nothing can be made", options, async () => {
  const CHISEL = 1755, HYDRIX = 50457, HYDRIX_DUST = 50459, MASTERWORK_BLADE = 57457;
  const { player, backpack, world } = await maker(), recipe = (id: number) => recipeOf(world.data, id)!;
  player.skills.load({ xp: { crafting: 100_000_000 }, shifts: {} });
  backpack.add(CHISEL); backpack.add(HYDRIX);
  assert.deepEqual([withExperience(recipe(HYDRIX_DUST)).xp, recipe(HYDRIX_DUST).amount], [[{ skill: "crafting", points: 1000 }], 10]);
  assert.equal(withExperience(recipe(SHAFT)).xp[0].points, 5, "the cache's own");
  assert.equal(workOf(recipe(MASTERWORK_BLADE)), undefined);
});
