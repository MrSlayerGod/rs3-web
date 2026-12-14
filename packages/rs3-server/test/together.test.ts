// What two players see of each other and do to each other's things.
import { test } from "node:test";
import assert from "node:assert/strict";
import { emotes } from "../src/content/emotes.ts";
import { walkThrough } from "../src/passage.ts";
import { stepOf } from "../src/content/tutorial/progress.ts";
import { Item, Thing } from "../src/content/tutorial/ids.ts";
import type { Actor } from "../src/actor.ts";
import { HERE, island, MINE, of, options } from "./island.ts";
import { tutorialWorld, playTo } from "./tutorialPlayer.ts";

const GUIDE = 25273, RAT = 25282, NET = 303;
const WEST = 4096, NORTH = 8192;
const DOOR = { closed: 110900, open: 110901, x: 3826, y: 4253 };
const texts = (packets: Parameters<typeof of>[0]) => of(packets, "message").map((p) => p.text);

test("who comes later sees where others look: along their last step, or at who they turned to", options, async () => {
  const { world, join, tick } = await island(() => {}, { npcs: [{ id: GUIDE, x: HERE.x + 1, y: HERE.y + 3, plane: 0 }] }), [npc] = world.npcs.all;
  const ann = await join("Ann"), bob = await join("Bob");
  await ann.send({ type: "walk", x: HERE.x, y: HERE.y + 2 });
  npc.goal = { x: npc.x - 1, y: npc.y, plane: 0 };
  await tick(3);
  bob.player.face(ann.player); bob.player.face(null);
  const got = (await join("Cas")).news();
  const angles = new Map(of(got, "players_near").flatMap((p) => p.added.map((a) => [a.index, a.angle])));
  assert.deepEqual([angles.get(ann.player.index), angles.get(bob.player.index)], [NORTH, NORTH]);
  assert.equal(of(got, "npcs")[0].added[0].angle, WEST);
});

test("who comes later sees the animation, graphics and bars that began a moment ago, not old or ended ones", options, async () => {
  const { world, join, tick } = await island(() => {}, { npcs: [{ id: GUIDE, x: HERE.x + 3, y: HERE.y, plane: 0 }] }), ann = await join("Ann"), [npc] = world.npcs.all;
  const seen = async (who: Actor, name: string) => {
    const { news, session } = await join(name), got = news();
    world.leave(session); await tick();
    return [of(got, "animate"), of(got, "graphic"), of(got, "bar")].map((all) => all.filter((p) => p.who.index === who.who.index && p.who.npc === who.who.npc).length);
  };
  for (const who of [ann.player, npc]) {
    who.animate(5); who.graphic(6); who.graphic(7, { slot: 1 }); who.bar(1, 100);
    assert.deepEqual(await seen(who, "Bob"), [1, 2, 1]);
    who.animate(-1); who.graphic(-1, { slot: 1 }); who.bar(1, null);
    assert.deepEqual(await seen(who, "Cas"), [0, 1, 0]);
    who.animate(5);
    await tick(6);
    assert.deepEqual(await seen(who, "Dan"), [0, 0, 0]);
  }
});

test("who is put somewhere else in sight stays the same one: nothing is taken away or told again", options, async () => {
  const { world, join, tick } = await island(() => {}, { npcs: [{ id: GUIDE, x: HERE.x + 3, y: HERE.y, plane: 0 }] }), ann = await join("Ann"), bob = await join("Bob"), [npc] = world.npcs.all;
  ann.news();
  world.teleport(bob.player, { ...HERE, x: HERE.x + 2 }); npc.moveTo({ ...HERE, y: HERE.y + 2 });
  await tick();
  const got = ann.news();
  assert.deepEqual(of(got, "players_near").map((p) => [p.removed, p.added.map((a) => [a.index, a.x])]), [[[], [[bob.player.index, HERE.x + 2]]]]);
  assert.deepEqual(of(got, "npcs").map((p) => [p.removed, p.added.map((a) => a.y)]), [[[], [HERE.y + 2]]]);
  assert.equal(of(got, "look").length, 0);
});

test("everything said in a tick is heard, signs and all, with whose head it belongs to", options, async () => {
  const { world, join, tick } = await island(), ann = await join("Ann"), bob = await join("Bob");
  bob.player.name = "Ann"; // as a character that is called like another account
  ann.news(); bob.news();
  for (const text of ["1 < 2", "3 > 2"]) world.receive(bob.session, { type: "chat", text });
  await tick();
  for (const { news } of [ann, bob]) assert.deepEqual(of(news(), "chat").map((p) => [p.index, p.name, p.text]), [[bob.player.index, "Ann", "1 < 2"], [bob.player.index, "Ann", "3 > 2"]]);
});

test("who is too late for an item is told so, also when it went before the click came", options, async () => {
  const { world, join, tick } = await island(), ann = await join("Ann", { ...HERE, x: HERE.x - 2 }), bob = await join("Bob", { ...HERE, x: HERE.x + 1 });
  const at = { id: NET, ...HERE }, take = world.data.item(NET)!.groundActions.indexOf("Take"), click = { type: "use_ground_item" as const, ...at, option: take };
  world.groundItems.drop({ id: NET, amount: 1 }, HERE);
  await tick(); ann.news();
  world.receive(ann.session, click); world.receive(bob.session, click);
  await tick(5);
  assert.deepEqual([ann.player.backpack.count(NET), bob.player.backpack.count(NET)], [0, 1]);
  await ann.send(click);
  assert.deepEqual(texts(ann.news()), ["Too late - it's gone!", "Too late - it's gone!"]);
});

test("who follows someone that is gone to another floor is told so; an item used on a player gets an answer", options, async () => {
  const { world, join, tick } = await island(), ann = await join("Ann"), bob = await join("Bob", { ...HERE, x: HERE.x + 1 });
  await tick();
  ann.player.give(NET); ann.news();
  await ann.send({ type: "use_on_player", component: (1473 << 16) | 5, child: 0, item: NET, index: bob.player.index });
  await tick(2);
  assert.match(texts(ann.news()).join(), /To give Bob something/);
  await ann.send({ type: "use_player", index: bob.player.index, option: 2 });
  world.teleport(bob.player, { ...HERE, plane: 1 });
  await tick(2);
  assert.deepEqual([texts(ann.news()), ann.player.following, ann.player.facing], [["You can't see Bob any more."], null, null]);
});

test("two who follow each other go round and round, until one walks off with the other behind", options, async () => {
  const { world, join, tick } = await island(), ann = await join("Ann"), bob = await join("Bob", { ...HERE, x: HERE.x + 1 });
  await tick();
  world.receive(ann.session, { type: "use_player", index: bob.player.index, option: 2 }); world.receive(bob.session, { type: "use_player", index: ann.player.index, option: 2 });
  await tick(2);
  for (const run of [false, true]) {
    ann.player.run = bob.player.run = run;
    for (let i = 0; i < 12; i++) {
      const before = [ann, bob].map(({ player: { x, y } }) => `${x},${y}`);
      await tick();
      [ann, bob].forEach(({ player: { x, y } }, who) => assert.notEqual(`${x},${y}`, before[who], "stands still"));
      assert.ok(ann.player.near(bob.player, 2) && ann.player.near(HERE, 4), "near each other, and where they were");
    }
  }
  await ann.send({ type: "walk", x: HERE.x, y: HERE.y + 5 });
  await tick(8);
  assert.deepEqual([bob.player.x, bob.player.y], [ann.player.behind.x, ann.player.behind.y]);
});

test("a door that is open for one lets the other through too, in step or a tick later, and closes once", options, async () => {
  for (const lag of [0, 1, 2, 3]) {
    const { world, join, tick } = await island((game) => game.onLoc(DOOR.closed, "Open", (player, door) => walkThrough(player, door, { [DOOR.closed]: DOOR.open })));
    const at = { x: DOOR.x, y: DOOR.y, plane: 0 }, ann = await join("Ann", at), bob = await join("Bob", at), door = world.locs.find(DOOR.closed, at)!;
    const click = { type: "use_loc" as const, id: door.id, x: door.x, y: door.y, level: door.level, shape: door.type, option: 0 };
    ann.news();
    world.receive(ann.session, click); await tick(lag);
    world.receive(bob.session, click); await tick(6);
    assert.deepEqual([ann.player.y, bob.player.y], [DOOR.y + 1, DOOR.y + 1], `lag ${lag}`);
    assert.ok(world.locs.has(door) && !world.locs.find(DOOR.open, { ...at, y: at.y + 1 }) && world.doors.ajar.size === 0);
    if (lag < 2) assert.equal(of(ann.news(), "locs").flatMap((p) => p.added).filter((l) => l.id === DOOR.open).length, 1, "it opened once");
  }
});

test("everyone who fought an NPC hears of its death, and who did most that it is theirs", options, async () => {
  const told: [string, boolean][] = [];
  const { world, join, tick } = await island((game) => { game.fighter(RAT, { respawn: 100 }); game.onNpcDeath((player, _, most) => { told.push([player.name, most]); }); }, { npcs: [{ id: RAT, x: MINE.x + 1, y: MINE.y, plane: 0 }], monsters: () => ({ lp: 120 }), random: () => 0.5 });
  const players = [await join("Ann", MINE), await join("Bob", { ...MINE, x: MINE.x + 2 })], [rat] = world.npcs.all, option = rat.config!.options.indexOf("Attack");
  await join("Cas", MINE);
  for (const { player, session } of players) { player.worn.set(3, { id: Item.dagger, amount: 1 }); world.receive(session, { type: "use_npc", index: rat.who.index, option }); }
  for (let i = 0; i < 60 && !told.length; i++) await tick();
  assert.deepEqual(told.map(([name]) => name).sort(), ["Ann", "Bob"]);
  assert.equal(told.filter(([, most]) => most).length, 1);
});

test("two who play the tutorial side by side never have to do anything twice", options, async () => {
  const { world, begin } = await tutorialWorld(), ann = await begin("Ann"), bob = await begin("Bob");
  const both = async (to: number, lag: number) => Promise.all([playTo(ann, to), bob.wait(lag).then(() => playTo(bob, to))]); // either throws when something does not come
  await both(8, 1);
  assert.deepEqual([stepOf(ann.player), stepOf(bob.player)], [8, 8], "through the same door");
  await both(16, 0);
  for (const me of [ann, bob]) await me.until("standing still", () => !me.player.scripts.running);
  const tree = ann.find(Thing.trees.find((id) => ann.sees(id))!), chop = { type: "use_loc" as const, id: tree.id, x: tree.x, y: tree.y, level: tree.level, shape: tree.type, option: 0 };
  world.receive(ann.session, chop); await ann.wait(2); world.receive(bob.session, chop);
  for (const me of [ann, bob]) await me.until("a log each", () => me.player.backpack.has(Item.logs), 30);
  assert.deepEqual([stepOf(ann.player), stepOf(bob.player)], [18, 18]);
});

test("an emote is seen by who is near; women curtsy first; unknown ones and fighters are told no", options, async () => {
  const { join } = await island(emotes), ann = await join("Ann"), bob = await join("Bob"), { player } = ann;
  const doing = async (child: number, option = 1) => { bob.news(); await ann.click("590:8", { child, option }); return of(bob.news(), "animate").map((p) => p.animation); };
  assert.deepEqual([await doing(5), await doing(2), await doing(2, 2)], [[21985], [21981], [21982]]);
  player.look = { ...player.look, female: true };
  assert.deepEqual([await doing(2), await doing(2, 2)], [[21982], [21981]]);
  ann.news();
  assert.deepEqual(await doing(200), []);
  assert.equal(texts(ann.news()).length, 1);
});
