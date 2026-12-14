import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { SyncMirror } from "../../rs3-collision/src/syncMirror.ts";
import { decodeAchievementType } from "../../rs3-formats/src/achievementType.ts";
import { lodestones } from "../src/content/lodestones.ts";
import { clash } from "../src/combat/clock.ts";
import { AFTER_TUTORIAL, LEFT } from "../src/content/tutorial/progress.ts";
import { worldMap } from "../src/content/worldMap.ts";
import { HERE, island, of, options } from "./island.ts";

const VARROCK = 39, DRAYNOR = 32, LAST = 41, NETWORK = 1092, CONFIRM = 1612, YES = "1612:11";
const MAP = "1465:11", HOME = "1465:34", NOT_ACTIVE = "This lodestone is not yet active.";
/** Ticks that a teleport takes: until the player is gone, and all of it where the client has the place at once. */
const GONE = 17, ALL = 23;

async function begin() {
  const game = await island((content) => { lodestones(content); worldMap(content); }), me = await game.join("Ann"), { player } = me;
  player.vars.setBit(AFTER_TUTORIAL, LEFT);
  me.news();
  const at = () => [player.x, player.y, player.plane], said = () => of(me.news(), "message").map(({ text }) => text);
  return { ...game, me, player, at, said };
}

test("a lodestone that works takes the player from the map, which closes, to the tile south of its middle", options, async () => {
  const { tick, me, player, at } = await begin();
  player.vars.setBit(VARROCK, 1);
  await me.click(MAP);
  assert.equal(player.screen.isOpen(CONFIRM), true);
  await me.click(YES, { child: 14 });
  assert.deepEqual([1422, CONFIRM].map((group) => player.screen.isOpen(group)), [false, false]);
  assert.deepEqual(at(), [HERE.x, HERE.y, 0]);
  await tick(GONE);
  assert.deepEqual(at(), [3214, 3377, 0]);
  assert.equal(player.locked, "everything");
  await tick(ALL - GONE - 1);
  assert.deepEqual([at(), player.locked], [[3214, 3377, 0], "everything"]);
  await tick();
  assert.deepEqual(at(), [3214, 3376, 0]);
  assert.equal(player.locked, false);
  assert.equal(player.vars.bit(LAST), 14);
});

test("nobody sees who arrives before their client has loaded the place, and the server does not wait for that without end", options, async () => {
  const { tick, me, player, at } = await begin(), seen = () => of(me.news(), "look").map(({ kits, worn }) => [...kits, ...worn].some((id) => id >= 0));
  player.vars.setBit(VARROCK, 1);
  for (const answers of [true, false]) {
    player.moveTo(HERE); me.client.loads = false; me.news();
    await me.click(HOME); await me.click("1092:21"); await tick(GONE);
    assert.deepEqual([at(), seen()], [[3214, 3377, 0], [false]]);
    await me.send({ type: "arrived", ...HERE }); await tick(6); // a place from before
    assert.deepEqual([seen(), player.vars.bit(LAST)], [[], answers ? 0 : 14]);
    if (answers) await me.send({ type: "arrived", x: 3214, y: 3377, plane: 0 }); else await tick(18);
    const news = me.news(), look = news.findIndex((p) => p.type === "look"), graphic = news.findIndex((p) => p.type === "graphic" && p.id === 3018);
    assert.ok(look >= 0 && look < graphic, "they are there again, and then it shows them getting up");
    assert.equal(player.angle, 0, "facing south");
    await tick(5);
    assert.deepEqual([at(), player.locked, of(me.news(), "graphic").at(-1)?.id], [[3214, 3376, 0], false, -1]);
  }
});

test("no monster goes for who waits at the stone for their client", options, async () => {
  const RAT = 20500, { world, join, tick } = await island((content) => { lodestones(content); }, { monsters: () => ({ lp: 1000, aggressive: true }) }), me = await join("Ann"), { player } = me;
  player.vars.setBit(AFTER_TUTORIAL, LEFT); player.vars.setBit(VARROCK, 1);
  me.client.loads = false;
  await me.click(HOME); await me.click("1092:21"); await tick(GONE);
  const rat = world.npcs.spawn({ id: RAT, x: 3215, y: 3377, plane: 0 });
  for (let i = 0; i < 20; i++) { await tick(); assert.deepEqual([rat.enemy, player.locked], [null, "everything"]); }
  await tick(20);
  assert.deepEqual([rat.enemy, player.locked], [player, false], "afterwards it does");
});

test("a stone is made to work tick by tick as recorded at Varrock, with its film and the achievement", options, async () => {
  const { tick, me, player, content } = await begin(), stone = { id: 69840, x: 3213, y: 3376, plane: 0, type: 10, rotation: 0 };
  player.moveTo({ x: 3213, y: 3375, plane: 0 }); player.vars.set(9612, 175); me.news();
  const log: [number, string, unknown?][] = [], from = player.world.now;
  player.start(() => content.find("loc", 69840, "Activate", player)!(player, stone as never));
  for (let i = 0; i < 12; i++) {
    for (const p of me.news()) {
      const t = player.world.now - from;
      if (p.type === "map_graphic") log.push([t, p.type, [p.id, p.x, p.y]]); else if (p.type === "sound") log.push([t, p.type, [p.id, p.volume]]);
      else if (p.type === "script") log.push([t, p.type, p.args.slice(0, 4)]); else if (["cutscene_camera", "camera_return", "if_open", "if_close", "face_angle", "animate"].includes(p.type)) log.push([t, p.type]);
    }
    await tick();
  }
  assert.deepEqual(log, [
    [0, "face_angle"], [1, "map_graphic", [3019, 3214, 3377]], [1, "sound", [14278, 127]], [1, "cutscene_camera"], [2, "sound", [48145, 200]], [2, "if_open"], [2, "script", [37095, 22234, -1, "Step Complete!"]],
    [9, "if_close"], [10, "camera_return"],
  ]);
  assert.deepEqual([player.vars.bit(VARROCK), [9612, 9613, 9614].map((id) => player.vars.get(id))], [1, [1960, 175, -1]]);
});

test("Draynor's stone has the film that was recorded there, once, and the words of the adventure guide", options, async () => {
  const { tick, me, player, content } = await begin(), stone = { id: 69833, x: 3104, y: 3298, plane: 0, type: 10, rotation: 0 }, news: [number, ReturnType<typeof me.news>][] = [];
  player.moveTo({ x: 3107, y: 3298, plane: 0 }); me.news();
  const from = player.world.now, activate = () => player.start(() => content.find("loc", 69833, "Activate", player)!(player, stone as never));
  activate();
  for (let i = 0; i < 12; i++) { news.push([player.world.now - from, me.news()]); await tick(); }
  const films = news.flatMap(([t, packets]) => of(packets, "cutscene_camera").map((p) => ({ t, p })));
  assert.equal(films.length, 1);
  const [{ t, p }] = films, middle = (tile: number) => (tile + 0.5) * 512;
  assert.deepEqual([t, p.fov, p.place.from, p.target.from], [1, 2048, { x: middle(3100), y: middle(3318), height: 1080 + 700 * 4 }, { x: middle(3108), y: middle(3289), height: -2500 }], "it looks down 22.5 degrees, though 1472 + 700 * 4 was sent");
  assert.deepEqual([p.place.to, p.target.to], [p.place.from, p.target.from], "nothing moves");
  assert.deepEqual(news.flatMap(([t, packets]) => of(packets, "camera_return").map(() => t)), [10]);
  assert.deepEqual(news.flatMap(([, packets]) => of(packets, "script")).map(({ id, args }) => [id, ...args]),
    [[14708, 37095, 22242, -1, "Step Complete!", "Activate Draynor Village Lodestone", "Travel to Draynor Village and activate the lodestone to add Draynor to your lodestone network."]]);
  assert.equal(player.vars.bit(DRAYNOR), 1);
  activate(); await tick(12);
  assert.deepEqual(me.news().filter((p) => ["cutscene_camera", "camera_return", "sound", "map_graphic", "script"].includes(p.type)), [], "a second click on it does nothing");
});

test("the server looks for itself whether a lodestone works, from the map as from its window, and says so when it does not", options, async () => {
  const { tick, me, player, at, said } = await begin();
  await me.click(MAP); me.news();
  await me.click(YES, { child: 14 });
  assert.deepEqual(said(), [NOT_ACTIVE]);
  for (const child of [0, 25, 31, 99]) await me.click(YES, { child });
  await me.click(HOME); me.news();
  assert.equal(player.screen.isOpen(NETWORK), true);
  await me.click("1092:21");
  assert.deepEqual(said(), [NOT_ACTIVE]);
  await me.click("1092:8");
  assert.deepEqual(said(), ["Requires completing Desert Treasure."]);
  player.closeModals();
  player.vars.setBit(VARROCK, 1);
  await me.click(YES, { child: 14 }); // no such window is open
  await tick(ALL);
  assert.deepEqual(at(), [HERE.x, HERE.y, 0]);
});

test("both options of the window teleport, and the second one of the home button goes there again", options, async () => {
  const { tick, me, player, at } = await begin();
  player.vars.setBit(VARROCK, 1);
  await me.click(HOME, { option: 2 });
  assert.equal(player.screen.isOpen(NETWORK), true, "there is no last one yet");
  for (const again of [() => me.click("1092:21", { option: 2 }), () => me.click(HOME, { option: 2 })]) {
    player.moveTo(HERE);
    await again();
    assert.equal(player.screen.isOpen(NETWORK), false);
    await tick(ALL);
    assert.deepEqual(at(), [3214, 3376, 0]);
  }
});

test("walking off or being attacked ends a teleport, and nobody starts one in a fight or on the tutorial island", options, async () => {
  const { tick, me, player, at, world, said } = await begin(), start = async () => { player.moveTo(HERE); await me.click(HOME); await me.click("1092:21"); };
  player.vars.setBit(VARROCK, 1);
  await start(); await tick(5);
  me.news();
  await me.send({ type: "walk", x: HERE.x + 1, y: HERE.y });
  assert.ok(of(me.news(), "animate").some(({ animation }) => animation === -1));
  await tick(ALL);
  assert.deepEqual(at(), [HERE.x + 1, HERE.y, 0]);

  await start(); await tick(5);
  const npc = world.npcs.spawn({ id: 25277, ...HERE } as never);
  clash(npc, player, world.now);
  await tick(ALL);
  assert.deepEqual(at(), [HERE.x, HERE.y, 0]);
  clash(npc, player, world.now);
  me.news(); await start();
  assert.equal(said().length, 1);
  player.fought = -Infinity;

  player.vars.setBit(AFTER_TUTORIAL, 0);
  await me.click("1092:37");
  await tick(ALL);
  assert.deepEqual(at(), [HERE.x, HERE.y, 0]);
});

test("every lodestone has a tile in the cache and works where there is no content; using one in the world makes it work, but for those of a quest", options, async () => {
  const { tick, me, player, world, content, said } = await begin(), { data } = world, cache = new SyncMirror(path.resolve(import.meta.dirname, "../../../.local/cache"));
  const places = [...data.list(9962)!].map(([number, tile]) => [number, Number(tile)]).filter(([number]) => ![31, 32, 34].includes(number));
  assert.equal(places.length, 30);
  const stones = new Map<number, number>(), BUTTONS = [...data.list(13483)!.values()].map(Number), NAMES = [...data.list(14305)!.values()];
  for (const [number, tile] of places) {
    const name = data.list(5726)!.get(tile), button = BUTTONS[NAMES.indexOf(name!)] & 0xffff;
    if (number <= 24 && number > 2 || number === 29) {
      const varbit = [28 + number - 3, 18523 + number - 16, 22430, 24967, 53270][number <= 15 ? 0 : number <= 22 ? 1 : number === 23 ? 2 : number === 24 ? 3 : 4];
      const base = number <= 15 ? 69827 + number - 1 : number <= 22 ? 84748 + number - 16 : number === 23 ? 66532 : number === 24 ? 93370 : 127266;
      const use = content.find("loc", base, "Activate", player)!;
      player.start(() => use(player, { id: base, x: player.x, y: player.y, plane: 0, type: 10, rotation: 0 } as never));
      await tick(5);
      assert.equal(player.vars.bit(varbit), 1, name as string);
      const asks = decodeAchievementType(cache.groupFiles(57, player.vars.get(9612) >> 7)!.get(player.vars.get(9612) & 127)!).requires;
      assert.deepEqual([...asks.varbits, ...asks.varbitBits].map(({ ids, value }) => [ids, value]), [[[varbit], 1]], `the achievement of ${name}`);
      stones.set(number, base);
    } else if (number !== 30) player.vars.setBit(({ 1: 9482, 2: 10236, 26: 36173, 27: 44270, 28: 52518, 33: 60739 } as Record<number, number>)[number], ({ 1: 15, 2: 190 } as Record<number, number>)[number] ?? 1);
    await me.click(HOME); await me.click(`1092:${button}`);
    await tick(ALL);
    assert.deepEqual([player.x, player.y, player.plane], [(tile >>> 14) & 0x3fff, (tile & 0x3fff) - 1, tile >>> 28], name as string);
    const { varbit, ids } = world.ground.config(stones.get(number) ?? -1)?.morph ?? { ids: [] };
    if (varbit) assert.deepEqual([player.vars.bit(varbit), ...ids.map((id) => world.ground.config(id)!.options?.[0] ?? null)], [1, "Activate", null], name as string);
  }
  assert.equal(stones.size, 23);
  me.news();
  player.start(() => (content.find("loc", 69827, "Activate", player)!)(player, { id: 69827, x: 0, y: 0 } as never));
  await tick();
  assert.deepEqual(said(), ["Requires completing Desert Treasure."]);
});
