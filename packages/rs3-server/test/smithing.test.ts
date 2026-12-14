// Furnaces, anvils and forges by the ordinary rules, away from the tutorial: stations of the game put down beside the player.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { xpForLevel } from "../../rs3-mechanics/src/xp.ts";
import type { ComponentName } from "../src/components.ts";
import { metal } from "../src/content/skills/metal.ts";
import { heatOf, metalOf, smeltingTicks } from "../src/content/skills/smithingMetals.ts";
import { projectsOf, UNFINISHED } from "../src/content/skills/unfinished.ts";
import type { Player } from "../src/player.ts";
import { recipeOf } from "../src/recipes.ts";
import { savesIn } from "../src/saves.ts";
import type { Skill } from "../src/skills.ts";
import { island, MINE, of, options } from "./island.ts";

const HAMMER = 2347, BRONZE_BAR = 2349, IRON_BAR = 2351, ADAMANT_BAR = 2361, RUNE_BAR = 2363, COPPER = 436, TIN = 438, IRON_ORE = 440, RUNE_ORE = 451, LUMINITE = 44820, DAGGER = 1205, IRON_DAGGER = 1203, ADAMANT_DAGGER = 45495, RUNE_BODY = 45543;
const FURNACE = 113261, ANVIL = 113258, FORGE = 113259, BURIAL_ANVIL = 113268, NEVER = 0.999;
const MAKE: ComponentName = "37:137", PUT_IN: ComponentName = "37:69", TAKE_OUT: ComponentName = "37:73", METALS: ComponentName = "37:15";
const PRODUCTS = ["37:87", "37:98", "37:109", "37:120", "37:131"] as const;
const reach = (player: Player, skill: Skill, level: number) => player.skills.addXp(skill, xpForLevel(level) - player.skills.xpIn(skill));

async function smithy(more: Parameters<typeof island>[1] = {}) {
  const dice = { roll: NEVER }, w = await island(metal, { random: () => dice.roll, ...more });
  const place = (id: number, dx: number, dy: number) => w.world.locs.add({ id, x: MINE.x + dx, y: MINE.y + dy, plane: MINE.plane });
  const furnace = place(FURNACE, 1, 0), anvil = place(ANVIL, 0, 1), forge = place(FORGE, -1, 0), burial = place(BURIAL_ANVIL, 0, -1);
  const enter = async (name: string) => {
    const me = await w.join(name, MINE), { player } = me;
    const use = (loc: typeof anvil, option: string) => w.world.use("loc", player, loc.id, option, loc);
    return {
      ...me, use, smelt: () => use(furnace, "Smelt"), smith: () => use(anvil, "Smith"), heat: () => use(forge, "Heat"),
      said: () => of(me.news(), "message").map((m) => m.text).join("|"),
      /** Clicks a product wherever it is in the window. */
      product: async (item: number) => { for (const grid of PRODUCTS) await me.click(grid, { child: 1, item }); },
      xp: () => Math.round(player.skills.xpIn("smithing") * 10) / 10,
    };
  };
  return { ...w, dice, furnace, anvil, forge, burial, enter };
}

test("T575 to T586: two bronze bars, four ticks each, from what is in the backpack", options, async () => {
  const { tick, enter } = await smithy(), { player, smelt, click, news, xp } = await enter("Ann"), { backpack, vars } = player;
  for (const ore of [COPPER, TIN]) backpack.add(ore, 2);
  smelt();
  await tick();
  assert.deepEqual([8331, 8332, 8333, 8334, 8336].map((v) => vars.get(v)), [1482, 1483, BRONZE_BAR, FURNACE, 2]);
  news();
  await click(MAKE);
  assert.deepEqual([backpack.count(BRONZE_BAR), xp()], [0, 0]);
  await tick(3);
  assert.deepEqual([backpack.count(BRONZE_BAR), backpack.slots[0]?.id], [0, COPPER]);
  await tick(1);
  assert.deepEqual([backpack.count(BRONZE_BAR), backpack.count(TIN), xp()], [1, 1, 1]);
  await tick(4);
  assert.deepEqual([backpack.count(BRONZE_BAR), backpack.count(TIN), xp()], [2, 0, 2]);
  assert.deepEqual(of(news(), "sound").map((s) => s.id).filter((id) => id === 37140 || id === 37145 || id === 37148).length, 2);
});

test("a bar takes less time from the levels of its metal, and later may come twice", options, async () => {
  const { dice, tick, enter } = await smithy(), { player, smelt, click, said } = await enter("Ann"), { backpack, metalBank } = player, { data } = player.world;
  const ticks = (level: number, bar: number) => { reach(player, "smithing", level); return smeltingTicks(player, metalOf(data, recipeOf(data, bar)!) ?? undefined); };
  assert.deepEqual([ticks(1, IRON_DAGGER), ticks(14, IRON_DAGGER), ticks(17, IRON_DAGGER)], [4, 3, 2]);
  reach(player, "smithing", 19);
  backpack.add(IRON_ORE, 2);
  smelt();
  await tick();
  await click(METALS, { child: 1, item: IRON_ORE });
  await click(PRODUCTS[0], { child: 3, item: IRON_BAR });
  dice.roll = 0;
  await click(MAKE);
  await tick(2);
  assert.deepEqual([backpack.count(IRON_BAR), metalBank.count(IRON_BAR)], [1, 1]);
  assert.match(said(), /1 extra bar/);
});

test("the metal bank takes ores and bars, also notes, gives them back as notes, and is used before the backpack", options, async () => {
  const { tick, enter, furnace, anvil } = await smithy(), { player, use, smelt, click } = await enter("Ann"), { backpack, metalBank, world: { data } } = player;
  const noted = data.item(COPPER)!.note;
  backpack.add(noted, 10); backpack.add(TIN, 3); backpack.add(HAMMER); metalBank.add(BRONZE_BAR, 4);
  use(anvil, "Deposit-all (into metal bank)");
  assert.deepEqual([metalBank.count(COPPER), metalBank.count(TIN), backpack.items.map((i) => i.id)], [10, 3, [HAMMER]]);
  backpack.add(TIN, 1); backpack.add(COPPER, 1);
  smelt();
  await tick();
  assert.equal(player.vars.get(8336), 4);
  await click("37:172", { child: 1 });
  await click(MAKE);
  await tick(4);
  assert.deepEqual([backpack.count(BRONZE_BAR), backpack.count(TIN), metalBank.count(TIN), metalBank.count(COPPER)], [1, 1, 2, 9]);
  use(furnace, "Withdraw-all (from metal bank)");
  assert.deepEqual([backpack.count(noted), metalBank.count(COPPER), metalBank.count(BRONZE_BAR)], [9, 0, 4], "bars come out at an anvil");
  smelt();
  await tick();
  await click(TAKE_OUT);
  await click(PUT_IN);
  assert.deepEqual([metalBank.count(COPPER), metalBank.count(TIN)], [10, 3]);
});

test("any metal: a rune item is begun cold or hot, worked in its bands, and improved", options, async () => {
  const { tick, enter } = await smithy(), { player, smith, click, product, xp, said } = await enter("Ann"), { backpack, metalBank, world: { data } } = player;
  const body = RUNE_BODY, recipe = recipeOf(data, body)!;
  assert.ok(recipe.work > 0 && recipe.needs[0].level === 50, "a rune item");
  backpack.add(HAMMER); metalBank.add(RUNE_BAR, 20);
  smith();
  await tick();
  await click(METALS, { child: 11, item: RUNE_BAR });
  await product(body);
  await click(MAKE);
  assert.match(said(), /Smithing level of 50/);
  reach(player, "smithing", 50);
  smith();
  await tick();
  await click(METALS, { child: 11, item: RUNE_BAR });
  await product(body);
  await click(MAKE);
  const bars = recipe.materials[0][0].amount, before = xp();
  assert.deepEqual(projectsOf(player), [{ slot: 1, product: body, work: 0, heat: 10, xpLeft: recipe.xp[0].points * 10 }]);
  assert.equal(metalBank.count(RUNE_BAR), 20 - bars);
  await tick(2);
  assert.deepEqual(projectsOf(player).map((p) => [p.work, p.heat]), [[13, 0]]);
  for (let i = 0; i < 400 && projectsOf(player).length; i++) await tick(2);
  assert.equal(backpack.count(body), 1);
  assert.equal(Math.round((xp() - before) * 10) / 10, recipe.xp[0].points, "all of its experience, to the tenth");
  reach(player, "smithing", 59);
  smith();
  await tick();
  await click(METALS, { child: 11, item: RUNE_BAR });
  await product(body);
  await click("37:144");
  const better = player.vars.get(8333);
  assert.equal(data.item(better)?.name, `${data.item(body)?.name} + 1`);
  await click(MAKE);
  assert.deepEqual(projectsOf(player).map((p) => [p.product, p.heat]), [[better, heatOf(player, metalOf(data, recipe)).most]], "hot at once from level 59");
  assert.equal(backpack.count(body), 0, "made of the one before");
});

test("a burial item needs a burial anvil", options, async () => {
  const { tick, enter, burial } = await smithy(), { player, use, smith, click, said } = await enter("Ann"), { backpack, metalBank, world: { data } } = player;
  reach(player, "smithing", 99);
  backpack.add(HAMMER); metalBank.add(ADAMANT_BAR, 60);
  const make = async (open: () => void) => { open(); await tick(); await click(METALS, { child: 9, item: ADAMANT_BAR }); await click(PRODUCTS[1], { child: 1, item: ADAMANT_DAGGER }); await click("37:159"); await click(MAKE); };
  await make(smith);
  const item = player.vars.get(8333), recipe = recipeOf(data, item)!;
  assert.match(data.item(item)!.name, /burial/i);
  assert.match(said(), /can't make that here/);
  const [[best]] = recipe.materials;
  assert.match(data.item(best.item)!.name, /\+ 2$/, "made of the best one there is");
  backpack.add(best.item);
  await make(() => use(burial, "Smith"));
  assert.deepEqual(projectsOf(player).map((p) => p.product), [item]);
  smith();
  await tick(0); // what went on before ends first
  assert.match(said(), /can't work on that here/);
});

test("several items at once, one after the other; stopping, leaving and coming back lose nothing", options, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-players-"));
  try {
    const { world, tick, enter } = await smithy({ saves: savesIn(dir) }), { player, session, smith, heat, click, said, xp } = await enter("Ann"), bob = await enter("Bob"), { backpack } = player;
    backpack.add(HAMMER); backpack.add(BRONZE_BAR, 8);
    smith();
    await tick();
    const [needed] = recipeOf(world.data, DAGGER)!.materials[0].map((c) => c.amount), most = Math.floor(8 / needed);
    await click("37:172", { child: 28 });
    assert.equal(player.vars.get(8336), most, "no more than there are bars for");
    await click("37:172", { child: 2 });
    await click(MAKE);
    assert.equal(projectsOf(player).length, 2);
    await tick(4);
    const [first, second] = projectsOf(player);
    assert.deepEqual([first.work, first.heat, second.work, second.heat], [23, 0, 0, 10]);
    assert.match(said(), /run out of heat/);
    player.moveTo({ ...MINE, x: MINE.x + 6 });
    await tick(6);
    assert.deepEqual(projectsOf(player), [first, second]);
    player.moveTo(MINE);
    heat();
    await tick(3);
    assert.equal(projectsOf(player)[0].heat, 153);
    world.leave(session);
    await tick(2);
    const back = await enter("Ann");
    assert.deepEqual(projectsOf(back.player).map((p) => [p.work, p.heat, p.xpLeft]), [[23, 153, 266], [0, 10, 300]]);
    back.heat();
    await tick(4);
    assert.match(back.said(), /full heat: Bronze dagger\. Use the anvil/);
    back.smith();
    assert.equal(projectsOf(bob.player).length, 0);
    for (let i = 0; i < 100 && back.player.backpack.has(UNFINISHED); i++) await tick();
    assert.equal(back.player.backpack.count(DAGGER), 2);
    assert.equal(back.xp(), 60);
    assert.ok(xp() < 60);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

test("a forge starts an item at full heat; a boost that wears off leaves half the speed and no experience", options, async () => {
  const { tick, enter } = await smithy(), { player, smith, heat, click, product, xp, said } = await enter("Ann"), { backpack, metalBank } = player;
  reach(player, "smithing", 8);
  player.skills.boost("smithing", 2);
  backpack.add(HAMMER); metalBank.add(IRON_BAR, 2);
  heat();
  await tick();
  await click(METALS, { child: 3, item: IRON_BAR });
  await product(IRON_DAGGER);
  await click(MAKE);
  await tick();
  const most = 300 + 3 * 10 + 3 * 1;
  assert.deepEqual(projectsOf(player).map((p) => [p.product, p.heat]), [[IRON_DAGGER, most]]);
  assert.match(said(), /at full heat: Iron dagger/);
  smith();
  await tick(2);
  assert.equal(projectsOf(player)[0].work, 20);
  const before = xp();
  assert.ok(before > xpForLevel(8));
  player.skills.drain("smithing", 2);
  await tick(2);
  assert.deepEqual([projectsOf(player)[0].work, xp()], [30, before]);
});

test("without a hammer, bars, room or a level nothing is begun or used up", options, async () => {
  const { tick, enter } = await smithy(), { player, smith, smelt, click, said } = await enter("Ann"), { backpack } = player;
  const make = async () => { smith(); await tick(); await click(MAKE); };
  await make();
  assert.match(said(), /You need a Hammer|You need a hammer/i);
  backpack.add(HAMMER);
  await make();
  assert.match(said(), /don't have the materials/);
  backpack.add(RUNE_ORE); backpack.add(LUMINITE);
  smelt();
  await tick();
  await click(PRODUCTS[0], { child: 1, item: RUNE_BAR });
  await click(MAKE);
  assert.match(said(), /level of 50/);
  assert.equal(backpack.items.length, 3);
});

test("what can become an unfinished item has a recipe in the cache; what has no known work or place is refused, not guessed", options, async () => {
  const { world: { data } } = await smithy(), known = [...data.list(15095) ?? []].map(([, item]) => recipeOf(data, Number(item))!);
  assert.ok(known.every(Boolean));
  const ready = known.filter((r) => r.work && r.xp.length && metalOf(data, r));
  assert.deepEqual([known.length, ready.length, known.filter((r) => !r.work).map((r) => data.item(r.entry)!.name)], [1009, 918, ["Masterwork melee boots", "Masterwork melee gloves", "Masterwork melee platebody", "Masterwork melee platelegs"]]);
  assert.ok(["Bronze dagger", "Iron full helm", "Elder rune platebody + 5", "Primal full helm"].every((name) => ready.some((r) => data.item(r.entry)!.name.toLowerCase() === name.toLowerCase())));
});
