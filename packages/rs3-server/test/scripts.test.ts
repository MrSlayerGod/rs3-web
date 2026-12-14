import { test } from "node:test";
import assert from "node:assert/strict";
import { component } from "../src/components.ts";
import { Place } from "../src/screen.ts";
import { HERE, island, of, options } from "./island.ts";

const GUIDE = 25273;
const guideAt = (dx: number, dy: number) => ({ id: GUIDE, x: HERE.x + dx, y: HERE.y + dy, plane: 0 });

test("a dialogue runs page by page, gives the answer, and turns both towards each other", options, async () => {
  const said: (string | number)[] = [];
  const { join, world } = await island((game) => game.onTalk(GUIDE, async (player, guide) => {
    await guide.say("one", "happy");
    const answer = await player.choice(["yes", "no"]);
    await player.say("two");
    said.push(answer);
  }), { npcs: [guideAt(1, 2)] });
  const me = await join("Ann"), [guide] = world.npcs.all;
  me.news();
  await me.send({ type: "use_npc", index: guide.who.index, option: 0 });
  for (let i = 0; i < 4; i++) await me.send({ type: "chat", text: " " });
  const packets = me.news();
  assert.ok(of(packets, "if_open").some((p) => p.parent === component("1477:796") && p.group === 1184 && p.modal));
  assert.ok(of(packets, "if_text").some((p) => p.component === component("1184:10") && p.text === "<p=1>one"));
  assert.equal(guide.facing, me.player);
  assert.deepEqual([me.player.x, me.player.y], [HERE.x + 1, HERE.y + 1]);

  await me.resume("1186:8"); // of another box: ignored
  assert.equal(me.player.screen.isOpen(1184), true);
  await me.resume("1184:15");
  assert.deepEqual(of(me.news(), "script").find((p) => p.id === 5589)?.args.slice(1, 4), [2, "yes", "no"]);
  await me.resume("1188:18"); // the third answer, which is not there
  assert.equal(me.player.screen.isOpen(1188), true);
  await me.resume("1188:13");
  assert.equal(me.player.screen.isOpen(1191), true);
  await me.resume("1191:15");
  assert.deepEqual(said, [1]);
  assert.equal(me.player.screen.hasModal, false);
  assert.equal(guide.facing, null);
});

test("walking off ends a script, cleans up, and nothing of it goes on", options, async () => {
  const log: string[] = [];
  const { join, world, tick } = await island((game) => game.onTalk(GUIDE, async (player, guide) => {
    try { await guide.say("one"); log.push("went on"); } finally { log.push("cleaned up"); }
  }), { npcs: [guideAt(1, 0)] });
  const me = await join("Ann"), [guide] = world.npcs.all;
  await me.send({ type: "use_npc", index: guide.who.index, option: 0 });
  await tick(2);
  assert.equal(me.player.screen.isOpen(1184), true);
  await me.send({ type: "walk", x: HERE.x, y: HERE.y + 2 });
  assert.deepEqual(log, ["cleaned up"]);
  assert.equal(me.player.screen.isOpen(1184), false);
  await me.resume("1184:15");
  assert.deepEqual(log, ["cleaned up"]);
  assert.equal(guide.busy, false);
});

test("a script cancelled in the very tick it would go on does not go on", options, async () => {
  const { join, tick } = await island(), { player } = await join("Ann");
  let went = false;
  player.start(async () => { await player.delay(1); went = true; });
  player.world.after(1, () => {});
  player.scripts.tick = ((run) => function (this: typeof player.scripts) { run.call(this); player.interrupt(); })(player.scripts.tick);
  await tick(3);
  assert.equal(went, false);
});

test("delay, click and typing wait for what they ask", options, async () => {
  const { join, tick } = await island(), me = await join("Ann"), { player } = me, log: unknown[] = [];
  player.start(async () => {
    const from = player.world.now;
    await player.delay(3);
    log.push(player.world.now - from);
    log.push((await player.click("1473:5")).child);
    log.push(await player.askNumber("How many?"), await player.askText("Who?"));
  });
  await tick(3);
  assert.deepEqual(log, [3]);
  await me.click("1473:5", { child: 4 });
  await me.send({ type: "resume_text", text: "no number" });
  await me.send({ type: "resume_number", value: 12 });
  await me.send({ type: "resume_text", text: "Bob" });
  assert.deepEqual(log, [3, 4, 12, "Bob"]);
});

test("what is typed goes in the box over the chat; closing that ends what asked and nothing else", options, async () => {
  const { join, tick } = await island(), me = await join("Ann"), { player } = me, log: unknown[] = [];
  player.screen.openModal(335, "1477:781");
  const ask = () => player.start(async () => { log.push(await player.askNumber("How many?")); });
  ask();
  await tick();
  assert.ok(player.screen.isOpen(1418) && player.screen.isOpen(1469));
  await me.send({ type: "resume_abort" });
  await me.send({ type: "resume_number", value: 5 });
  assert.ok(!player.screen.isOpen(1418) && !player.screen.isOpen(1469) && player.screen.isOpen(335) && !player.scripts.running);
  ask();
  await me.send({ type: "resume_number", value: 6 });
  await tick();
  assert.deepEqual(log, [6]);
  assert.ok(!player.screen.isOpen(1418) && player.screen.isOpen(335));
});

test("an uninterrupted part can't be walked away from", options, async () => {
  const { join, tick } = await island(), me = await join("Ann"), { player } = me;
  player.start(() => player.uninterrupted(() => player.delay(3)));
  await me.send({ type: "walk", x: HERE.x, y: HERE.y + 2 });
  assert.equal(player.y, HERE.y);
  await tick(4);
  await me.send({ type: "walk", x: HERE.x, y: HERE.y + 2 });
  assert.equal(player.y, HERE.y + 1);
});

test("a script that replaces another one begins after that has cleaned up, and the last one asked for wins", options, async () => {
  const { join, tick } = await island(), { player } = await join("Ann"), log: string[] = [];
  const script = (name: string) => async () => {
    log.push(`${name} begins`);
    try { await player.delay(5); log.push(`${name} went on`); } finally { log.push(`${name} cleans up`); }
  };
  player.start(script("one"));
  player.start(script("two"));
  player.start(script("three"));
  assert.equal(player.scripts.running, true);
  await tick();
  assert.deepEqual(log, ["one begins", "one cleans up", "three begins"]);
  player.interrupt();
  await tick(6);
  assert.deepEqual(log.slice(3), ["three cleans up"]);
  assert.equal(player.scripts.running, false);
});

test("an NPC stays with those who still talk to it when one of them goes", options, async () => {
  const { join, world, tick } = await island((game) => game.onTalk(GUIDE, (_, guide) => guide.say("one")), { npcs: [guideAt(1, 1)] });
  const ann = await join("Ann"), bob = await join("Bob"), [guide] = world.npcs.all;
  for (const { send } of [ann, bob]) { await send({ type: "use_npc", index: guide.who.index, option: 0 }); await tick(3); }
  assert.equal(guide.facing, bob.player);
  await bob.send({ type: "close_modal", groups: [1184] });
  assert.deepEqual([guide.busy, guide.facing], [true, ann.player]);
  await ann.send({ type: "close_modal", groups: [1184] });
  assert.deepEqual([guide.busy, guide.facing], [false, null]);
});

test("an item can be used on an NPC and on another player", options, async () => {
  const KNIFE = 946, used: unknown[] = [];
  const { join, world, tick } = await island((game) => {
    game.onItemOnNpc(KNIFE, GUIDE, (_, item, npc) => { used.push([item.id, npc.type]); });
    game.onItemOnPlayer(KNIFE, (_, item, other) => { used.push([item.id, other.name]); });
  }, { npcs: [guideAt(1, 0)] });
  const ann = await join("Ann"), bob = await join("Bob"), held = { component: component("1473:5"), child: 0, item: KNIFE };
  ann.player.give(KNIFE);
  await ann.send({ type: "use_on_npc", index: world.npcs.all[0].who.index, ...held });
  await tick(2);
  bob.player.moveTo({ ...HERE, y: HERE.y + 1 });
  await tick();
  await ann.send({ type: "use_on_player", index: bob.player.index, ...held });
  await tick(2);
  assert.deepEqual(used, [[KNIFE, GUIDE], [KNIFE, "Bob"]]);
});

test("closing a panel does not stop the dialogue that has come after it by then", options, async () => {
  const { join, tick, world } = await island((game) => game.onTalk(GUIDE, async (player, guide) => {
    player.screen.openModal(1244);
    await player.until(() => !player.screen.isOpen(1244));
    await guide.say("one");
  }), { npcs: [guideAt(1, 1)] }), { player, send } = await join("Ann");
  await send({ type: "use_npc", index: world.npcs.all[0].who.index, option: 0 });
  await tick(3);
  assert.ok(player.screen.isOpen(1244));
  player.screen.close(Place.modal);
  await tick();
  await send({ type: "close_modal", groups: [1244] });
  assert.deepEqual([player.screen.isOpen(1184), player.scripts.running], [true, true]);
  await send({ type: "close_modal", groups: [1184] });
  assert.deepEqual([player.screen.isOpen(1184), player.scripts.running], [false, false]);
});

test("a box that Esc takes away in a scene comes back, whole, and can be clicked on", options, async () => {
  const { join, tick } = await island(), me = await join("Ann"), { player, send } = me, log: string[] = [];
  player.start(() => player.uninterrupted(async () => {
    await player.talkTo(GUIDE).held("held", "calm", 4); log.push("held");
    await player.say("mine"); log.push("mine");
    await player.messageBox("told"); log.push("told");
    await player.objectBox(1511, "shown"); log.push("shown");
    log.push(`chose ${await player.choice(["one", "two"])}`);
  }));
  await tick();
  const esc = async (group: number, text: string) => {
    me.news(); await send({ type: "close_modal", groups: [group] });
    const got = me.news();
    assert.deepEqual([of(got, "if_open").map((p) => [p.group, p.modal]), of(got, "if_text").some((p) => p.text.endsWith(text)) || of(got, "script").some((p) => p.args.includes(text))], [[[group, true]], true], text);
    assert.ok(player.locked && player.screen.isOpen(group));
  };
  await esc(1184, "held"); assert.ok(player.vars.get(101) === 1, "it still has no button");
  await tick(4); await me.resume("1184:15"); assert.deepEqual(log, ["held"]);
  await esc(1191, "mine"); await me.resume("1191:15");
  await esc(1186, "told"); await me.resume("1186:8");
  await esc(1189, "shown"); await me.resume("1189:20");
  await esc(1188, "two"); await me.resume("1188:13");
  assert.deepEqual(log, ["held", "mine", "told", "shown", "chose 1"]);
  // what is not open does not come, nor what has gone by itself
  me.news(); player.start(() => player.uninterrupted(async () => { await player.delay(5); })); await tick();
  await send({ type: "close_modal", groups: [1184, 1188] });
  assert.deepEqual(of(me.news(), "if_open"), []);
});
