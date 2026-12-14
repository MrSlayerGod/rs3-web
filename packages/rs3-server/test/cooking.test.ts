import assert from "node:assert/strict";
import test from "node:test";
import { HIGH_RESOLUTION, interpolate, probability, winning } from "../../rs3-mechanics/src/chance.ts";
import { component } from "../src/components.ts";
import type { Tile } from "../src/actor.ts";
import { cooking, FIRE, FOOD, kindOf, RANGE } from "../src/content/skills/cooking.ts";
import { facilities } from "../src/content/skills/facilities.ts";
import { firemaking } from "../src/content/skills/firemaking.ts";
import { making } from "../src/content/skills/making.ts";
import { recipeOf } from "../src/recipes.ts";
import { WearSlot } from "../../rs3-formats/src/playerLook.ts";
import { island, of, options } from "./island.ts";

const SHRIMP = 317, SHRIMPS = 315, BURNT = 7954, RAW_CHICKEN = 2138, DOUGH = 2307, BREAD = 2309, BURNT_BREAD = 2311, FLOUR = 1933, WATER = 1929, POT = 1931, BUCKET = 1925, LOBSTER = 377, GAUNTLETS = 775, CAPE = 9801, LOGS = 1511;
const RANGE_AT = { id: 45319, x: 3230, y: 3196 }, FIELD: Tile = { x: 3222, y: 3222, plane: 0 }, OWN = 70755, EVERLASTING = 2732;
const WINDOW = 1370, MAKE = "1370:31", PROGRESS = 1251, WIN = 0, LOSE = 0.999999;

async function kitchen(at: Tile = FIELD) {
  const rolls: number[] = [], game = await island((content) => { making(content); facilities(content); firemaking(content); cooking(content); }, { random: () => rolls.shift() ?? LOSE });
  await game.world.ground.loadAround(at.x, at.y);
  await game.world.ground.loadConfigs!([OWN, EVERLASTING]);
  const me = await game.join("Ann", at), { player } = me, { backpack } = player, slotOf = (item: number) => backpack.slots.findIndex((s) => s?.id === item);
  const fire = (id: number, ticks?: number) => game.world.locs.add({ ...FIELD, x: FIELD.x + 1, id }, ticks);
  return {
    ...game, ...me, rolls, backpack, has: (item: number) => backpack.count(item), xp: () => player.skills.xpIn("cooking"), fire,
    on: (item: number, loc: { id: number }) => player.world.use("itemOnLoc", player, item, loc.id, { id: item, amount: 1, slot: slotOf(item) }, loc as never),
    use: (item: number, with_: number) => me.send({ type: "use_on_interface", component: component("1473:5"), child: slotOf(item), item, on: { component: component("1473:5"), child: slotOf(with_), item: with_ } }),
    texts: () => of(me.news(), "message").map((m) => m.text),
  };
}

test("nothing burns from the level on that the game's skill guide gives, and something does one level before", options, async () => {
  const { world } = await kitchen();
  for (const { item, name, low, high, stops, raw, burnt } of FOOD.values()) {
    assert.ok(interpolate(stops, { low, high }) >= 255, `${name} at ${stops}`);
    assert.ok(interpolate(stops - 1, { low, high }) < 255, `${name} at ${stops - 1}`);
    assert.deepEqual(recipeOf(world.data, item)!.materials.flat().map((m) => m.item), raw, name);
    assert.match(world.data.item(burnt)!.name, /burnt/i);
  }
  const at = (item: number, of: "fire" | "gauntlets", level: number) => interpolate(level, FOOD.get(item)![of]!) >= 255;
  // cod on a fire, lobster, swordfish, monkfish and shark with gauntlets, monkfish on a fire (cache structs 33717 to 33741)
  for (const [item, of, level] of [[339, "fire", 51], [379, "gauntlets", 64], [373, "gauntlets", 80], [7946, "gauntlets", 87], [7946, "fire", 92], [385, "gauntlets", 94]] as const) assert.deepEqual([at(item, of, level - 1), at(item, of, level)], [false, true], `${item} ${of}`);
  assert.equal(winning(HIGH_RESOLUTION, 1, FOOD.get(SHRIMPS)!), 1_920_000);
  assert.equal(probability(HIGH_RESOLUTION, 99, FOOD.get(SHRIMPS)!), 1);
});

test("one thing is cooked at once, 3 ticks after the click; a burnt one gives nothing", options, async () => {
  const { on, fire, rolls, backpack, has, xp, tick, player, news, texts } = await kitchen(), place = fire(EVERLASTING);
  backpack.add(BUCKET, 3); backpack.add(SHRIMP); news();
  rolls.push((1_920_000 - 1) / 2_550_001); // the last roll that wins
  on(SHRIMP, place);
  assert.equal(player.screen.isOpen(WINDOW), false);
  await tick(2); assert.equal(has(SHRIMPS), 0);
  const began = news();
  assert.ok(of(began, "animate").some((a) => a.animation === 35803) && of(began, "sound").some((s) => s.id === 10070));
  await tick(1); assert.deepEqual([backpack.slots[3]?.id, xp()], [SHRIMPS, 30]);
  await tick(1);
  backpack.add(SHRIMP); news();
  rolls.push(1_920_000 / 2_550_001);
  on(SHRIMP, place); await tick(3);
  assert.deepEqual([has(BURNT), has(SHRIMP), xp()], [1, 0, 30]);
  assert.deepEqual(texts(), ["You accidentally burn the shrimps."]);
});

test("more than one opens the window; then one every 4 ticks, until the player walks off", options, async () => {
  const { on, fire, rolls, backpack, has, tick, player, resume, send } = await kitchen(), place = fire(EVERLASTING);
  backpack.add(SHRIMP, 5);
  rolls.push(WIN, LOSE, WIN, WIN, WIN);
  on(SHRIMP, place); await tick();
  assert.equal(player.screen.isOpen(WINDOW), true);
  assert.equal(player.vars.get(1170), SHRIMPS);
  await resume(MAKE);
  assert.deepEqual([player.screen.isOpen(WINDOW), player.screen.isOpen(PROGRESS)], [false, true]);
  await tick(2); assert.equal(has(SHRIMPS) + has(SHRIMP), 5);
  await tick(1); assert.equal(has(SHRIMPS), 1);
  await tick(4); assert.deepEqual([has(SHRIMPS), has(BURNT)], [1, 1]);
  await tick(4); assert.equal(has(SHRIMPS), 2);
  await send({ type: "walk", x: FIELD.x - 3, y: FIELD.y });
  await tick(8);
  assert.deepEqual([has(SHRIMPS), has(SHRIMP), player.screen.isOpen(PROGRESS)], [2, 2, false]);
});

test("a player's fire gives a tenth more and ends the cooking when it goes out", options, async () => {
  const { on, fire, rolls, backpack, has, xp, tick, resume } = await kitchen(), place = fire(OWN, 12);
  backpack.add(SHRIMP, 5);
  rolls.push(WIN, WIN, WIN, WIN, WIN);
  on(SHRIMP, place); await tick();
  await resume(MAKE); await tick(20);
  assert.deepEqual([has(SHRIMPS), xp()], [2, 66]);
});

test("gauntlets and a cooking cape work where the game says; dough is not for a fire", options, async () => {
  const { on, fire, rolls, backpack, has, tick, player, texts, news } = await kitchen(), place = fire(EVERLASTING);
  player.skills.load({ xp: { cooking: 2_736_140 }, shifts: {} }); // level 60
  const roll = interpolate(60, FOOD.get(379)!) * 10_000 / 2_550_001; // too high without, low enough with
  for (const [glove, cooked] of [[undefined, 0], [GAUNTLETS, 1]] as const) {
    if (glove) player.worn.set(WearSlot.Hands, { id: glove, amount: 1 });
    backpack.clear(); backpack.add(LOBSTER); rolls.push(roll);
    on(LOBSTER, place); await tick(3);
    assert.equal(has(379), cooked);
    await tick(1);
  }
  player.worn.set(WearSlot.Cape, { id: CAPE, amount: 1 });
  backpack.clear(); backpack.add(LOBSTER); rolls.length = 0;
  on(LOBSTER, place); await tick(3); assert.equal(has(379), 1);
  backpack.add(DOUGH); news(); on(DOUGH, place); await tick(3);
  assert.deepEqual([texts(), has(DOUGH)], [["You can't cook that on a fire."], 1]);
});

test("bread: water and flour make dough and leave their vessels where they were; a range bakes it, by its option too", options, async () => {
  const at = { x: RANGE_AT.x - 1, y: RANGE_AT.y, plane: 0 }, { use, rolls, backpack, has, xp, tick, resume, player, world, texts, news, on } = await kitchen(at);
  backpack.add(FLOUR); backpack.add(BUCKET); backpack.add(WATER); backpack.add(SHRIMP);
  await use(FLOUR, WATER);
  assert.equal(player.screen.isOpen(WINDOW), true);
  assert.equal(player.vars.get(1170), DOUGH);
  await resume(MAKE); await tick(3);
  // as T336 of the recording: pot, bucket and dough
  assert.deepEqual(backpack.slots.slice(0, 5).map((s) => s?.id), [POT, BUCKET, BUCKET, SHRIMP, DOUGH]);
  assert.equal(xp(), 1);
  backpack.remove(SHRIMP);
  const range = world.ground.map.near(RANGE_AT.x, RANGE_AT.y, 0, 0).find((l) => l.id === RANGE_AT.id)!, cookAt = () => world.use("loc", player, range.id, "Cook at", range);
  rolls.push(WIN); cookAt(); await tick(3);
  assert.deepEqual([has(BREAD), xp()], [1, 41]);
  await tick(1);
  backpack.add(DOUGH); on(DOUGH, range); await tick(3); assert.equal(has(BURNT_BREAD), 1);
  news(); cookAt(); await tick();
  assert.deepEqual(texts(), ["Nothing interesting happens."]);
  backpack.add(RAW_CHICKEN, 3); cookAt(); await tick();
  assert.equal(player.screen.isOpen(WINDOW), true);
});

test("a player's fire is asked what to do when there are logs and food", options, async () => {
  const { fire, backpack, has, tick, player, world } = await kitchen(), place = fire(OWN);
  backpack.add(LOGS, 2);
  world.use("loc", player, place.id, "Use", place); await tick(10);
  assert.equal(has(LOGS), 1);
});

test("ranges and fires are told by their names", () => {
  assert.deepEqual(["Range", "Cooking range (lit)", "Fire", "Campfire", "Firepit with pot", "Cooking pot", "Portable range"].map(kindOf), [RANGE, RANGE, FIRE, FIRE, FIRE, undefined, undefined]);
});
