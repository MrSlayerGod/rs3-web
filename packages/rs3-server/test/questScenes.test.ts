// What "Necromancy!" needs of the engine, as recorded (R13): the offer, the active quest, achievements one after the other, pages that wait, breaks in black, and shots in a copy.
import test from "node:test";
import assert from "node:assert/strict";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { component } from "../src/components.ts";
import type { Content } from "../src/content.ts";
import { bigWindows } from "../src/content/bigWindows.ts";
import { black, cutscene, fade, look, shotIn, VIEWS } from "../src/content/cutscene.ts";
import { achieve, questBook, setActive } from "../src/content/questBook.ts";
import { SCENES } from "../src/content/quests/necromancy/shots.ts";
import type { Quest } from "../src/quests.ts";
import { HERE, island, of, options } from "./island.ts";

const RESTLESS_GHOST = 27, BONES = 2112, GHOST = 4, STEP_TELEPORT = 5150, SKULL = 553;
const OFFERED = 118, ACTIVE = 1225, RECOLOUR = 4039, POPUP = 14708;
const LISTS = ["1783:20", "190:7"].map((list) => component(list as never));

async function begin(write: (game: Content) => void = () => {}) {
  let quest!: Quest;
  const world = await island((game) => { questBook(game); bigWindows(game); quest = game.quest(RESTLESS_GHOST, { picture: SKULL, jingle: [8695, 21096], journal: () => [], reward(player) { achieve(player, BONES); } }); write(game); });
  const me = await world.join("Ann");
  me.news();
  return { ...world, ...me, me, quest, key: quest.config.key };
}
/** The values that a variable was given, in order. */
const values = (packets: ServerPacket[], varp: number) => of(packets, "varps").flatMap((p) => p.values).filter((v) => v.id === varp).map((v) => v.value);
const scripts = (packets: ServerPacket[], id: number) => of(packets, "script").filter((p) => p.id === id).map((p) => p.args);
const clientValues = (packets: ServerPacket[], varc: number) => of(packets, "varcs").flatMap((p) => p.numbers).filter((v) => v.id === varc).map((v) => v.value);

test("the offer has its two sounds, and its quest counts as the active one while it is open", options, async () => {
  const { player, me, quest, key, tick, click } = await begin(), answers: boolean[] = [], offer = async () => { player.start(async () => { answers.push(await quest.offer(player)); }); await tick(); return me.news(); };
  const open = await offer(), hidden = (on: string) => of(open, "if_hide").filter((p) => p.component === component(on as never)).at(-1)?.hidden;
  assert.deepEqual([of(open, "sound").map((s) => s.id), values(open, OFFERED), values(open, ACTIVE)], [[8099], [key], [key]]);
  assert.deepEqual(["1500:400", "1500:411", "1500:423"].map(hidden), [false, true, true]);
  assert.ok(player.screen.isOpen(1783), "the list is beside it");
  await click("1500:407"); await tick();
  const declined = me.news();
  assert.deepEqual([answers, of(declined, "sound"), values(declined, OFFERED), values(declined, ACTIVE)], [[false], [], [0], [0]]);
  await offer();
  player.interrupt(); await tick();
  assert.deepEqual([player.vars.get(OFFERED), player.vars.get(ACTIVE)], [0, 0], "they walked off");
  await offer(); await click("1500:410"); await tick();
  const accepted = me.news();
  assert.deepEqual([answers, of(accepted, "sound").map((s) => s.id), values(accepted, OFFERED), values(accepted, ACTIVE)], [[false, true], [8102], [0], [0]]);
  assert.ok(quest.isGoing(player));
});

test("the active quest stands out in both lists until it is finished or another one is", options, async () => {
  const { player, me, quest, key, world } = await begin(), other = world.data.quests.find((q) => q.key !== key)!, coloured = () => scripts(me.news(), RECOLOUR);
  quest.start(player); me.news();
  setActive(player, quest.config); setActive(player, quest.config);
  assert.deepEqual([coloured(), player.vars.get(ACTIVE)], [LISTS.map((list) => [list, key, 1]), key]);
  setActive(player, other);
  assert.deepEqual(coloured(), [...LISTS.map((list) => [list, key, 0]), ...LISTS.map((list) => [list, other.key, 1])]);
  quest.finish(player);
  assert.equal(player.vars.get(ACTIVE), other.key, "that of another quest stays");
  setActive(player, quest.config); setActive(player, null);
  assert.equal(player.vars.get(ACTIVE), 0);
});

test("the end of a quest plays all its music and tells of two achievements one after the other, each in its own words", options, async () => {
  const { player, me, quest, tick } = await begin();
  quest.start(player); setActive(player, quest.config); me.news();
  quest.finish(player);
  const told: [number, unknown[]][] = [], sent: ServerPacket[] = me.news();
  assert.deepEqual([of(sent, "music").filter((m) => m.jingle).map((m) => [m.id, m.volume]), player.vars.get(ACTIVE), scripts(sent, RECOLOUR)], [[[8695, 160], [21096, 160]], 0, [[LISTS[0], quest.config.key, 0]]]);
  assert.deepEqual(of(sent, "message").map((m) => m.text).filter((t) => /completed/.test(t)), ["Congratulations! You have completed: 'Aereck's Old Bones' - Claim ancient bones from Father Aereck after 'The Restless Ghost'."], "only what is no step of the adventure guide");
  for (let t = 1; t <= 18; t++) { await tick(); for (const [picture, icon, , title, name] of scripts(me.news(), POPUP)) told.push([t, [picture, icon, title, name]]); }
  assert.deepEqual(told, [[1, [37245, 30108, "Achievement Complete!", "Aereck's Old Bones"]], [9, [37095, 2381, "Step Complete!", "The Restless Ghost"]]]);
  assert.deepEqual([9612, 9613].map((varp) => player.vars.get(varp)), [GHOST, BONES]);
  achieve(player, STEP_TELEPORT); await tick(2);
  assert.deepEqual(scripts(me.news(), POPUP).map((args) => args.slice(0, 5)), [[37095, 36131, -1, "Step Complete!", "Lodestone Teleport"]], "the guide has a picture of its own for it");
});

test("a page that is held has no button, takes no click, and comes again with one; walking off ends it", options, async () => {
  const { player, me, tick, resume, world } = await begin(), npc = world.npcs.spawn({ id: 1, ...HERE, x: HERE.x + 1 }), NEXT = "1184:15", log: string[] = [];
  const hidden = (packets: ServerPacket[]) => of(packets, "if_hide").filter((p) => p.component === component("1184:11")).map((p) => p.hidden), talk = () => player.start(async () => { await player.talkTo(npc).held("First this.", "neutral", 4); log.push("read"); });
  talk(); await tick(0);
  const first = me.news();
  assert.deepEqual([hidden(first), of(first, "if_open").map((p) => p.group), values(first, 101).at(-1)], [[true], [1184], 1]);
  for (let i = 0; i < 3; i++) { await resume(NEXT); assert.deepEqual([hidden(me.news()), log], [[], []]); }
  await resume(NEXT); // in the tick in which the button comes
  const again = me.news();
  assert.deepEqual([hidden(again), of(again, "if_open").map((p) => p.group), of(again, "if_text").some((p) => /First this/.test(p.text)), log], [[false], [1184], true, []]);
  await resume(NEXT);
  assert.deepEqual([log, player.screen.isOpen(1184)], [["read"], false]);

  talk(); await tick(2);
  await me.send({ type: "walk", x: HERE.x, y: HERE.y + 1 });
  assert.deepEqual([player.screen.isOpen(1184), player.scripts.running], [false, false]);
  await tick(6); await resume(NEXT);
  assert.deepEqual([log, player.screen.isOpen(1184)], [["read"], false]);
});

test("a held page that goes on by itself stays while the scene goes on, until the next one or the end", options, async () => {
  const { player, tick, resume, world } = await begin(), npc = world.npcs.spawn({ id: 1, ...HERE, x: HERE.x + 1 }), log: string[] = [];
  player.start(async () => {
    const speaker = player.talkTo(npc);
    await speaker.held("Look there!", "shocked", 4, { goesOn: true });
    log.push("went on");
    await player.delay(5);
    await speaker.say("And now you.");
    await player.delay(2);
    log.push("over");
  });
  await tick(3); assert.deepEqual(log, []);
  await tick(); assert.deepEqual(log, ["went on"]);
  await tick(4); assert.ok(player.screen.isOpen(1184));
  await tick(2); await resume("1184:15");
  assert.ok(!player.screen.isOpen(1184), "an ordinary page goes with its click, as ever");
  await tick(2); assert.deepEqual(log, ["went on", "over"]);
  player.start(() => player.talkTo(npc).held("Look there!", "grieving", 1, { goesOn: true }));
  await tick(2);
  assert.ok(!player.screen.isOpen(1184), "nothing stays once the script is over");
});

test("a break goes black, changes everyone, and comes back with the next shot three ticks later", options, async () => {
  const { player, me, tick, world } = await begin(), log: string[] = [], SPEED = 3694;
  const play = () => player.start(() => cutscene(player, async () => {
    await player.delay(5); me.news();
    log.push(`black ${world.now}`);
    await black(player, () => { log.push(`change ${world.now}`); });
    look(player, SCENES.site);
    log.push(`shot ${world.now}`);
    await player.delay(3);
  }));
  play();
  while (!log.length) await tick();
  const from = Number(log[0].split(" ")[1]);
  assert.deepEqual(clientValues(me.news(), SPEED), [-7]);
  await tick(2); assert.deepEqual(clientValues(me.news(), SPEED), []);
  await tick();
  const back = me.news();
  assert.deepEqual([clientValues(back, SPEED), of(back, "cutscene_camera").map((c) => c.fov)], [[7], [VIEWS.wide]]);
  assert.deepEqual(log, [`black ${from}`, `change ${from + 2}`, `shot ${from + 3}`]);

  player.start(() => black(player, () => { throw new Error("they left before that"); })); await tick();
  player.interrupt(); await tick();
  assert.ok(!player.screen.isOpen(89), "who leaves in the middle sees the world again");
});

test("black at once is asked for before the fade that it is about", options, async () => {
  const { player, me } = await begin();
  fade(player, -3, { force: true });
  const set = of(me.news(), "varcs").flatMap((p) => p.numbers).map((v) => [v.id, v.value]);
  assert.deepEqual(set.slice(-2), [[3696, 1], [3694, -3]]);
  fade(player, -3);
  assert.deepEqual(clientValues(me.news(), 3696), []);
});

test("a shot in a copy of the map differs from the one on the map only by how far east it is", options, async () => {
  const { player, me, world } = await begin(), copy = world.instances.enter(player, HERE, HERE)!, there = shotIn(copy, SCENES.trolls), APART = 8192 * 512;
  assert.equal(copy.copy, 1);
  for (const point of ["place", "target"] as const) assert.deepEqual(there[point], { ...SCENES.trolls[point], x: SCENES.trolls[point].x + APART });
  me.news(); look(player, there);
  assert.deepEqual(of(me.news(), "cutscene_camera").map((c) => [c.fov, c.place.from, c.place.to, c.target.to]), [[VIEWS.mid, there.place, there.place, there.target]]);
});
