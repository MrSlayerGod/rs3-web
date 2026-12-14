import { test } from "node:test";
import assert from "node:assert/strict";
import { runecrafting } from "../src/content/skills/runecrafting.ts";
import { island, of, options } from "./island.ts";

const ESSENCE = 1436, PURE = 7936, AIR = 556, NATURE = 561, TALISMAN = 1438, BLANK_TIARA = 5525, AIR_TIARA = 5527;
const RUINS = { id: 2452, x: 3126, y: 3404 }, ALTAR = { id: 2478, x: 2848, y: 4831 }, PORTAL = { id: 2465, x: 2848, y: 4822 }, NATURE_ALTAR = { id: 2486, x: 2399, y: 4840 };
const AT_RUINS = { x: 3127, y: 3402, plane: 0 }, INSIDE = { x: 2848, y: 4823, plane: 0 }, BY_ALTAR = { x: 2849, y: 4830, plane: 0 };

async function crafter(at = BY_ALTAR, random = () => 0.999) {
  const world = await island(runecrafting, { random }), me = await world.join("Ann", at), { player } = me;
  await world.world.ground.loadAround(at.x, at.y);
  const use = async ({ id, x, y }: typeof ALTAR, option: string, ticks = 12) => {
    const loc = world.world.ground.map.near(x, y, 0, 1).find((l) => l.id === id)!;
    world.world.use("loc", player, id, option, loc);
    await world.tick(ticks);
  };
  return { ...world, ...me, use, backpack: player.backpack };
}

test("the whole backpack becomes runes at once, with the experience of the essence and not of the runes", options, async () => {
  const { player, backpack, use } = await crafter();
  backpack.add(ESSENCE, 20); backpack.add(PURE, 8);
  await use(ALTAR, "Craft runes");
  assert.deepEqual([backpack.count(AIR), backpack.count(ESSENCE), backpack.count(PURE)], [28, 0, 0]);
  assert.equal(player.skills.xpIn("runecrafting"), 140);
});

test("a level that is a multiple gives more runes; the extra experience goes by the base level, a boost only makes runes", options, async () => {
  const { player, backpack, use } = await crafter();
  player.skills.load({ xp: { runecrafting: 10_000 * 10 }, shifts: {} });
  assert.equal(player.skills.base("runecrafting"), 27);
  player.skills.boost("runecrafting", 6); // 33 gives four
  backpack.add(ESSENCE, 3);
  await use(ALTAR, "Craft runes");
  assert.equal(backpack.count(AIR), 12);
  assert.equal(player.skills.xpIn("runecrafting"), 10_026.2, "3 x 5 x 1.75 = 26.25, down to a tenth");
});

test("plain essence, no essence and a low level are refused", options, async () => {
  const { player, backpack, use, news } = await crafter({ x: 2400, y: 4836, plane: 0 });
  backpack.add(ESSENCE, 5);
  await use(NATURE_ALTAR, "Craft runes");
  assert.equal(of(news(), "message").at(-1)?.text, "You need a Runecrafting level of 44 to do that.");
  player.skills.load({ xp: { runecrafting: 1_000_000 }, shifts: {} });
  await use(NATURE_ALTAR, "Craft runes");
  assert.equal(of(news(), "message").at(-1)?.text, "You need pure essence to craft these runes.");
  assert.deepEqual([backpack.count(ESSENCE), backpack.count(NATURE)], [5, 0]);
});

test("the ruins let in who has a talisman, worn or carried, and the portal leads back", options, async () => {
  const { player, backpack, use, news } = await crafter(AT_RUINS);
  await use(RUINS, "Enter");
  assert.match(of(news(), "message").at(-1)!.text, /talisman/);
  assert.equal(player.x > 3000, true);
  backpack.add(TALISMAN);
  await use(RUINS, "Enter");
  assert.deepEqual([player.x, player.y], [INSIDE.x, INSIDE.y]);
  await player.world.ground.loadAround(INSIDE.x, INSIDE.y);
  await use(PORTAL, "Enter");
  assert.deepEqual([player.x, player.y], [3127, 3403]);
});

test("a talisman and a blank tiara become one of the altar", options, async () => {
  const { player, backpack, world, tick } = await crafter();
  backpack.add(TALISMAN); backpack.add(BLANK_TIARA, 2);
  const loc = world.ground.map.near(ALTAR.x, ALTAR.y, 0, 1).find((l) => l.id === ALTAR.id)!;
  world.use("itemOnLoc", player, TALISMAN, ALTAR.id, { id: TALISMAN, amount: 1, slot: 0 }, loc);
  await tick(8);
  assert.deepEqual([backpack.count(AIR_TIARA), backpack.count(TALISMAN), backpack.count(BLANK_TIARA)], [1, 0, 1]);
  assert.equal(player.skills.xpIn("runecrafting"), 25);
});
