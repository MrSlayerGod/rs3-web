// The whole quest as a client plays it. Copy this file for another quest: the world and the clicks are in playWorld.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { NO_CHILD, type GamePacket } from "../../rs3-protocol/src/index.ts";
import type { Tile } from "../src/actor.ts";
import { component } from "../src/components.ts";
import { openBigWindow } from "../src/content/bigWindows.ts";
import { of, options } from "./island.ts";
import { CHOICE, CHOICES, NEXT, playWorld, type Me } from "./playWorld.ts";

const COOK = 278, GILLIE = 3807, MILLIE = 3806, EGG = 1944, BUCKET = 1925, MILK = 1927, POT = 1931, FLOUR = 1933, WHEAT = 1947;
const KITCHEN: Tile = { x: 3210, y: 3214, plane: 0 }, FARM: Tile = { x: 3207, y: 3286, plane: 0 }, FIELD: Tile = { x: 3156, y: 3300, plane: 0 }, MILL: Tile = { x: 3166, y: 3308, plane: 0 }, TOP: Tile = { x: 3166, y: 3306, plane: 2 }, COWS: Tile = { x: 3255, y: 3273, plane: 0 };
const lumbridge = async () => { const played = await playWorld({ start: KITCHEN, load: [FARM, FIELD, MILL, COWS] }); return { ...played, quest: played.world.content.quests.get(257)! }; };
const TOPIC = "Talk about 'Cook's Assistant'.", ACCEPT = "1500:410", DECLINE = "1500:407", HELP = "Can I help?", BYE = "I know where to go.";
/** Varbit: the key of the quest that the player is at. */
const ACTIVE = 3260;
const begin = async (me: Me) => { await me.npc(COOK); return me.talk(TOPIC, ACCEPT, HELP, BYE); };

test("Cook's Assistant from the first word to the cake, with everything found where it is", options, async () => {
  const { quest, enter } = await lumbridge(), me = await enter("Ann"), { player } = me;
  await me.npc(COOK);
  await me.talk(TOPIC, DECLINE);
  assert.ok(quest.isNew(player), "declined");
  const said = await begin(me);
  assert.ok(quest.isGoing(player));
  assert.equal(said[0], `${TOPIC}|Talk about something else.`);
  assert.equal(player.vars.bit(ACTIVE), quest.config.key, "it stands out in the lists");

  await me.take(POT, { x: 3209, y: 3214, plane: 0 });
  assert.equal(me.count(POT), 1, "a pot from the kitchen table");
  await me.go(FARM);
  await me.take(EGG, { x: 3209, y: 3286, plane: 0 });
  assert.equal(me.count(EGG), 1);

  await me.go(COWS);
  await me.loc(137442, "Milk", COWS);
  assert.equal(me.count(MILK), 0, "not without a bucket");
  await me.npc(GILLIE); await me.talk("How do I milk a cow?");
  assert.equal(me.count(BUCKET), 1, "Gillie gives one");
  await me.loc(137442, "Milk", COWS, 16);
  assert.deepEqual([me.count(MILK), me.count(BUCKET)], [1, 0]);

  await me.go(FIELD);
  await me.loc(15506, "Pick", FIELD);
  assert.equal(me.count(WHEAT), 1);
  await me.go(TOP);
  await me.loc(2718, "Operate");
  assert.equal(player.vars.get(3193), 0, "nothing to grind");
  await me.onLoc(WHEAT, 70034);
  assert.deepEqual([me.count(WHEAT), player.counters.get("grain in hopper")], [0, 1]);
  await me.loc(2718, "Operate");
  assert.equal(player.vars.get(3193), 1);
  await me.go(MILL);
  await me.loc(36880, "Take-flour");
  assert.deepEqual([me.count(FLOUR), me.count(POT), player.vars.get(3193)], [1, 0, 0]);

  await me.go(KITCHEN);
  await me.npc(COOK); await me.talk(TOPIC);
  assert.ok(quest.isDone(player));
  assert.deepEqual([EGG, MILK, FLOUR].map(me.count), [0, 0, 0]);
  assert.ok(player.screen.isOpen(1244));
  assert.equal(player.vars.bit(ACTIVE), 0);
  assert.equal(player.vars.bit(14883), 1, "the title");
  assert.equal(player.skills.xpIn("cooking"), 301, "300, and 1 for the pot of flour");
  await me.npc(COOK);
  assert.ok(!(await me.talk()).length, "afterwards he only chats");
});

test("the Cook takes an item used on him, tells what is missing, and lets nobody near his range before", options, async () => {
  const { quest, enter } = await lumbridge(), me = await enter("Ann"), { player } = me;
  player.backpack.add(EGG); player.backpack.add(317);
  await me.loc(114, "Cook-at");
  assert.ok(player.screen.isOpen(1184), "the Cook says something");
  await me.talk();
  await me.onLoc(317, 114); await me.talk();
  assert.equal(me.count(317), 1);
  await me.onNpc(EGG, COOK);
  assert.ok(quest.isNew(player) && me.count(EGG) === 1, "nothing before the quest");
  await begin(me);
  await me.onNpc(EGG, COOK);
  assert.deepEqual(await me.talk(BYE), ["Where do I find milk?|Where do I find an egg?|Where do I find flour?|I know where to go."]);
  assert.equal(me.count(EGG), 1, "he takes all or nothing");
  player.backpack.add(MILK); player.backpack.add(FLOUR);
  await me.onNpc(EGG, COOK); await me.talk();
  assert.ok(quest.isDone(player));
  player.closeModals();
  await me.loc(114, "Cook-at", player, 20);
  assert.ok(me.count(317) === 0, "now the range works");
});

test("who has it all already is done at once", options, async () => {
  const { quest, enter } = await lumbridge(), me = await enter("Ann");
  for (const item of [EGG, MILK, FLOUR]) me.player.backpack.add(item);
  await me.npc(COOK); await me.talk(TOPIC, ACCEPT, HELP);
  assert.ok(quest.isDone(me.player));
});

test("a click on the quest list or a tab while the Cook waits for an answer keeps the offer or ends it", options, async () => {
  const { quest, enter, tick } = await lumbridge(), me = await enter("Ann"), { player } = me, LIST = "1783:20", TABS = "1477:760", OTHER = 34;
  const offered = async () => { player.closeModals(); await tick(); await me.npc(COOK); await me.talk(TOPIC); me.news(); };
  const hidden = () => Object.fromEntries(of(me.news(), "if_hide").map((p) => [p.component & 0xffff, p.hidden]));
  await offered();
  await me.click(LIST, quest.config.key);
  assert.deepEqual(hidden(), {}, "the same quest: the offer stays as it is");
  await me.click(TABS, 0);
  assert.equal(hidden()[400], false, "the tab that is open: the offer is drawn again");
  await me.click(LIST, OTHER); await tick();
  assert.ok(hidden()[400] && !player.scripts.running && player.screen.isOpen(1500), "another quest: no offer any more");
  assert.ok(!player.world.npcs.nearest(COOK, player)!.busy);
  await me.click(ACCEPT);
  assert.ok(quest.isNew(player), "Accept is not there");
  await offered();
  openBigWindow(player, 2); await tick();
  assert.ok(!player.scripts.running, "another window in its place");
  await offered();
  await me.talk(ACCEPT, HELP);
  assert.ok(quest.isGoing(player));
});

test("an item used on another does what a quest has for the two, whichever was clicked first", options, async () => {
  const did: number[][] = [], { enter } = await playWorld({ start: KITCHEN, write: (game) => game.onItemOnItem(EGG, MILK, { ask: "Mix them", run: (_, a, b) => { did.push([a.id, b.id]); } }) });
  const me = await enter("Ann");
  me.player.backpack.add(EGG); me.player.backpack.add(MILK);
  for (const [item, on] of [[EGG, MILK], [MILK, EGG]]) await me.send({ type: "use_on_interface", ...me.held(item), on: me.held(on) }, 2);
  assert.deepEqual(did, [[EGG, MILK], [EGG, MILK]]);
});

test("walking off or leaving at any page never loses an item, and never gives a reward twice", options, async () => {
  const { world, quest, enter, leave, tick } = await lumbridge();
  for (let pages = 0; pages < 9; pages++) for (const how of ["walk", "leave"]) {
    const name = `${how} ${pages}`, me = await enter(name), items = [EGG, MILK, FLOUR];
    quest.start(me.player);
    for (const item of items) me.player.backpack.add(item);
    await me.npc(COOK);
    for (let i = 0; i < pages; i++) { // one click of whatever is open
      const { screen } = me.player, box = Object.keys(NEXT).map(Number).find((group) => screen.isOpen(group));
      if (box || screen.isOpen(CHOICE)) await me.send({ type: "resume", component: component(box ? NEXT[box] : CHOICES[0]), child: NO_CHILD });
    }
    if (how === "walk") await me.send({ type: "walk", x: 3211, y: 3214 } as GamePacket, 3); else await leave(me.session);
    const back = how === "walk" ? me : await enter(name), done = quest.isDone(back.player);
    assert.deepEqual(items.map(back.count), done ? [0, 0, 0] : [1, 1, 1], name);
    assert.deepEqual([back.player.vars.get(1297), back.count(995)], done ? [1, 500] : [back.player.vars.get(1297), 0], name);
    back.player.closeModals(); await tick();
    if (!done) { await back.npc(COOK); await back.talk(TOPIC); }
    assert.ok(quest.isDone(back.player), `${name} can still finish`);
    assert.deepEqual([back.count(995), back.player.skills.xpIn("cooking")], [500, 300], name);
    await leave(back.session);
  }
  assert.equal(world.online.length, 0);
});

test("the cow, the mill and their helpers: every bucket, one wheat, thirty flour", options, async () => {
  const { enter } = await lumbridge(), me = await enter("Ann"), { player } = me;
  player.backpack.add(BUCKET, 3);
  await me.go(COWS);
  await me.onLoc(BUCKET, 137442, 34);
  assert.equal(me.count(MILK), 3);
  player.backpack.add(WHEAT, 2); await me.go(TOP);
  await me.loc(70034, "Fill"); await me.loc(70034, "Fill");
  assert.equal(me.count(WHEAT), 1, "it holds one");
  player.vars.set(3193, 30);
  await me.loc(2718, "Operate");
  assert.deepEqual([player.vars.get(3193), player.counters.get("grain in hopper")], [30, 1], "a full bin takes no more");
  await me.go(MILL); await me.npc(MILLIE); await me.talk("How do I make flour?");
  assert.equal(me.count(POT), 1);
});

test("the quest is the active one after the talk that follows Accept, also for who walks off; not when that talk ended it", options, async () => {
  const { quest, enter } = await lumbridge(), walker = await enter("Ann"), ready = await enter("Bob"), active = (me: Me) => me.player.vars.bit(ACTIVE);
  await walker.npc(COOK); await walker.talk(TOPIC);
  await walker.click(ACCEPT);
  assert.deepEqual([quest.isGoing(walker.player), active(walker)], [true, 0], "not while he talks");
  await walker.send({ type: "walk", x: KITCHEN.x, y: KITCHEN.y });
  assert.equal(active(walker), quest.config.key);
  for (const item of [EGG, MILK, FLOUR]) ready.player.backpack.add(item);
  await ready.npc(COOK); await ready.talk(TOPIC, ACCEPT, HELP);
  assert.deepEqual([quest.isDone(ready.player), active(ready)], [true, 0]);
});
