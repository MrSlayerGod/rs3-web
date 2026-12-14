import test from "node:test";
import assert from "node:assert/strict";
import type { ComponentName } from "../src/components.ts";
import { Content } from "../src/content.ts";
import { bigWindows } from "../src/content/bigWindows.ts";
import { moduleOf } from "../src/content/index.ts";
import { questBook } from "../src/content/questBook.ts";
import { poolOf, slayer } from "../src/content/skills/slayer.ts";
import { equip } from "../src/equipment.ts";
import type { Player } from "../src/player.ts";
import { refusal } from "../src/production.ts";
import { award, questMissing, questState, requirementsOf, type Quest, type QuestPlan } from "../src/quests.ts";
import { recipeOf } from "../src/recipes.ts";
import { HERE, island, of, options } from "./island.ts";

const COOKS_ASSISTANT = 257, LEARNING_THE_ROPES = 373, MAN = 1, BONES = 526, POT = 1931, DRAGON_SCIMITAR = 4587;
const PLAN: QuestPlan = { picture: POT, journal: (player) => [{ text: "I have *begun*.", done: true }, { text: "I must go on.", done: player.counters.has("went on") }] };
const texts = (packets: Parameters<typeof of>[0]) => of(packets, "if_text").map((p) => p.text);
const says = (packets: Parameters<typeof of>[0]) => of(packets, "message").map((p) => p.text);
/** Which of the pictures of the Fifth and the Sixth Age the last window shows. */
const agesOf = (packets: Parameters<typeof of>[0]) => [21, 22].map((child) => of(packets, "if_hide").filter((p) => p.component === ((1244 << 16) | child)).at(-1)?.hidden);
const CHOICES: ComponentName[] = ["1188:8", "1188:13", "1188:18", "1188:23", "1188:28"];
/** What the dialogue lets the player pick from. */
const answers = (packets: Parameters<typeof of>[0]) => of(packets, "script").filter((p) => p.id === 5589).map((p) => p.args.slice(2, 2 + Number(p.args[1])));

/** A world with the quest engine and one quest with stages; `id` another one than Cook's Assistant, whose stages are 1 and 2. */
async function quested(id = COOKS_ASSISTANT, plan = PLAN, write: (game: Content, quest: Quest) => void = () => {}) {
  let quest!: Quest;
  const world = await island((game) => { questBook(game); bigWindows(game); quest = game.quest(id, plan); write(game, quest); });
  const me = await world.join("Ann");
  return { ...world, ...me, quest };
}
/** The lines of a journal as one text, without colours: they break anywhere. */
const page = (packets: Parameters<typeof of>[0]) => texts(packets).join(" ").replace(/<[^>]*>/g, "");
/** The first quest with room between its first and last stage, and nothing asked for. */
async function staged() {
  const { world } = await island(), q = world.data.quests.find((q) => q.key !== LEARNING_THE_ROPES && q.progress[0].done - q.progress[0].started > 5 && !q.questsNeeded.length && !q.statsNeeded.length && !q.pointsNeeded && !q.params[7859] && !q.params[7862] && !q.params[7861])!;
  return { made: await quested(q.id, { ...PLAN, reward() {} }), started: q.progress[0].started, done: q.progress[0].done };
}

test("a quest goes from stage to stage in the game's own variable, never back, and ends once", options, async () => {
  const { made: { quest, player }, started, done } = await staged();
  assert.ok(quest.isNew(player) && !quest.isGoing(player) && !quest.advance(player, started + 1) && !quest.finish(player));
  assert.ok(quest.start(player) && !quest.start(player));
  assert.equal(quest.stage(player), started);
  assert.ok(quest.advance(player, started + 3) && quest.at(player, started + 3));
  assert.ok(!quest.advance(player, started + 3) && !quest.advance(player, started + 1), "there already, and further back");
  assert.throws(() => quest.advance(player, done), /no stage/);
  assert.equal(quest.stage(player), started + 3);
  const points = player.vars.get(1297);
  assert.ok(quest.finish(player) && quest.isDone(player));
  assert.ok(!quest.finish(player) && !quest.start(player) && !quest.advance(player, started + 4));
  assert.equal(player.vars.get(1297) - points, quest.config.points);
});

test("Cook's Assistant gives what the cache says, with the game's window, music and messages", options, async () => {
  const { quest, player, news, tick, click } = await quested();
  quest.start(player); news();
  quest.finish(player);
  assert.deepEqual([player.vars.get(1297), player.skills.xpIn("cooking"), player.backpack.count(995), player.backpack.count(326), player.vars.get(9612)], [1, 300, 500, 3, 2]);
  await tick(3);
  const got = news();
  assert.deepEqual(texts(got).filter((t) => /completed|Points/.test(t)), ["You have completed Cook's Assistant!", "Quest Points: <col=BF0000>1</col>"]);
  assert.ok(texts(got).includes("2/339"), "the account summary: the island is the other one");
  assert.ok(!says(got).some((t) => /Cook's Assistant/.test(t)), "a step of the adventure guide is not told of in the chat");
  assert.ok(of(got, "music").some((m) => m.jingle));
  assert.ok(of(got, "if_item").some((p) => p.item === POT));
  assert.ok(of(got, "script").some((p) => p.id === 14708 && p.args.includes("Cook's Assistant")), "the achievement");
  assert.ok(player.screen.isOpen(1244));
  assert.deepEqual(agesOf(got), [false, true], "the Fifth Age");
  await click("1244:23");
  assert.ok(!player.screen.isOpen(1244));
});

test("rewards that have no room go to the bank, and never get lost", options, async () => {
  const { quest, player, news } = await quested();
  player.backpack.add(POT, 28);
  quest.start(player); news();
  quest.finish(player);
  assert.equal(player.bank.count(995) + player.coinPouch.count(995) + player.backpack.count(995), 500);
  assert.equal(player.bank.count(325), 3, "the notes are the item itself there");
  assert.ok(says(news()).some((t) => /sent to your bank/.test(t)));
  player.bank.slots.forEach((_, i) => player.bank.set(i, { id: 10_000 + i, amount: 1 }));
  award(player, BONES);
  assert.ok(player.world.groundItems.find(BONES, player, player), "with a full bank at their feet");
});

test("what a quest asks for is told, met or not, and keeps it from starting", options, async () => {
  const { world } = await island(), asking = world.data.quests.find((q) => q.statsNeeded.length > 1 && q.questsNeeded.length && !q.params[7862])!;
  const { player, quest } = await quested(asking.id, { ...PLAN, reward() {} }), needs = () => requirementsOf(player, quest.config);
  assert.ok(needs().length >= 3 && needs().every((n) => !n.met || n.text));
  assert.ok(!quest.canStart(player) && !quest.start(player) && quest.isNew(player));
  const [{ skill, level }] = asking.statsNeeded, text = needs().find((n) => n.text.startsWith(`Level ${level} `))!;
  assert.equal(text.met, false, `${skill}`);
});

test("any file can ask how far a player is with a quest, by a name that exists", options, async () => {
  const { player, quest } = await quested(), state = () => questState(player, "Cook's Assistant"), states = [state()];
  quest.start(player); states.push(state());
  assert.match(questMissing(player, "Cook's Assistant")!, /Cook's Assistant/);
  quest.finish(player); states.push(state());
  assert.deepEqual(states, ["new", "going", "done"]);
  for (const ask of [questState, questMissing]) assert.throws(() => ask(player, "Cooks Assistant"), /no "Cooks Assistant"/);
});

test("a save keeps the stage, and who leaves in the middle goes on from it", options, async () => {
  const { made: { world, quest, player, session, tick }, started } = await staged(), kept = new Map<string, string>();
  quest.start(player); quest.advance(player, started + 2);
  kept.set("ann", JSON.stringify(player.saved));
  world.leave(session); await tick();
  const other = await staged(), again = other.made.player;
  again.restore(JSON.parse(kept.get("ann")!));
  assert.ok(other.made.quest.at(again, started + 2));
});

test("a quest that can't work keeps the world from starting, and says why", options, async () => {
  const start = (write: (game: Content) => void) => island((game) => { questBook(game); write(game); });
  await assert.rejects(start((game) => { game.quest(99999, PLAN); }), /quest 99999: not in the game's quest list/);
  const { world } = await start(() => {}), odd = world.data.quests.find((q) => /lamp/i.test(String(q.params[7818])))!;
  await assert.rejects(start((game) => { game.quest(odd.id, PLAN); }), /its `reward` has to give/);
  const named = (name: string) => world.data.quests.find((q) => q.name === name)!.id;
  await assert.rejects(start((game) => { for (const name of ["Recipe for Disaster", "Recipe for Disaster: Another Cook's Quest"]) game.quest(named(name), { ...PLAN, reward() {} }); }), /same variable as/);
  for (const q of world.data.quests) if (q.progress.length !== 1) await assert.rejects(start((game) => { game.quest(q.id, PLAN); }), /no one variable/);
  const game = new Content();
  game.from("quests/a.ts", () => game.quest(COOKS_ASSISTANT, PLAN));
  assert.throws(() => game.from("quests/b.ts", () => game.quest(COOKS_ASSISTANT, PLAN)), /quest 257: in quests\/a\.ts, and now in quests\/b\.ts/);
});

test("several files can talk through one NPC: by condition, in a fixed order, with a way to the ordinary talk", options, async () => {
  const did: string[] = [], on = (name: string) => async () => { did.push(name); }, flags = new Set<string>(), world = await island((game) => {
    game.from("npcs/man.ts", () => { game.onGreet(MAN, on("greeting")); game.onTalk(MAN, on("ordinary")); });
    game.from("quests/a.ts", () => game.onTalk(MAN, { ask: "About a", when: () => flags.has("a"), run: on("a") }));
    game.from("quests/b.ts", () => game.onTalk(MAN, { ask: "About b", when: () => flags.has("b"), run: on("b") }));
    game.from("quests/c.ts", () => game.onTalk(MAN, { ask: "About c", first: true, when: () => flags.has("c"), run: on("c") }));
  }), me = await world.join("Ann"), npc = world.world.npcs.spawn({ id: MAN, ...HERE, x: HERE.x + 1 });
  await world.tick();
  const talk = async (...picked: number[]) => {
    did.length = 0; me.news();
    await me.send({ type: "use_npc", index: npc.who.index, option: 0 });
    await world.tick(2);
    for (const p of picked) { await me.resume(CHOICES[p]); await world.tick(); }
    const asked = answers(me.news());
    me.player.interrupt(); await world.tick();
    return asked;
  };
  assert.deepEqual([await talk(), did.join()], [[], "ordinary"]);
  flags.add("b");
  assert.deepEqual([await talk(0), did.join()], [[["About b", "Talk about something else."]], "greeting,b"]);
  flags.add("a");
  assert.deepEqual([await talk(2), did.join()], [[["About a", "About b", "Talk about something else."]], "greeting,ordinary"]);
  flags.add("c");
  assert.deepEqual([await talk(), did.join()], [[], "c"], "what comes first needs no choice");
});

test("more than fits in the dialogue goes on another page", options, async () => {
  const did: number[] = [], world = await island((game) => { for (let i = 0; i < 7; i++) game.from(`quests/${i}.ts`, () => game.onNpc(MAN, "Talk to", { ask: `About ${i}`, run: () => { did.push(i); } })); });
  const me = await world.join("Ann"), npc = world.world.npcs.spawn({ id: MAN, ...HERE, x: HERE.x + 1 });
  await world.tick(); me.news();
  await me.send({ type: "use_npc", index: npc.who.index, option: 0 }); await world.tick(2);
  await me.resume(CHOICES[4]); await world.tick();
  assert.deepEqual(answers(me.news()), [["About 0", "About 1", "About 2", "About 3", "Something else..."], ["About 4", "About 5", "About 6", "Goodbye."]]);
  await me.resume(CHOICES[2]); await world.tick();
  assert.deepEqual(did, [6]);
});

test("files that would hide each other are refused at the start, by name", () => {
  const part = (ask: string) => ({ ask, run: () => {} });
  const both = (a: string, b: string) => () => { const game = new Content(); game.from("quests/a.ts", () => game.onLoc(5, "Open", part(a))); game.from("quests/b.ts", () => game.onLoc(5, "open", part(b))); };
  assert.throws(both("x", "x"), /loc:5:open: quests\/a\.ts and quests\/b\.ts/);
  both("x", "y")();
  const game = new Content();
  game.from("a", () => { game.onLoc(5, "Open", part("x")); game.onLoc(5, "Open", part("x")); game.onLoc(5, "Open", () => {}); game.fighter(1, {}); });
  assert.throws(() => game.from("b", () => game.onLoc(5, "Open", () => {})), /already content for loc:5:open: in a, and now in b/);
  assert.throws(() => game.from("b", () => game.fighter(1, {})), /fighter 1/);
  const at = { x: 10, y: 10, plane: 0 }, when = () => true, put = (o: object, p: object) => () => { const game = new Content(); for (const [file, more] of [["a", o], ["b", p]] as const) game.from(file, () => { game.npcSpawn({ id: 1, ...at, ...more }); game.itemSpawn({ item: 1, every: 1, ...at, x: at.x + (file === "a" ? 0 : 1) }); }); };
  assert.throws(put({}, { x: 12 }), /NPC 1 at 12,10: a and b both put it there/);
  assert.throws(put({}, { when }), /both put it there/);
  put({ when }, { when })(); put({}, { x: 40 })();
});

test("a button that two files want at once does neither's, and says so", () => {
  const did: string[] = [], on = new Set<string>(), player = {} as Player, click = { component: "1500:404", child: null, item: null, option: 1 } as const, game = new Content();
  game.onButton("1500:404", () => { did.push("ordinary"); });
  for (const file of ["a", "b"]) game.from(file, () => game.onButton("1500:404", { when: () => on.has(file), run: () => { did.push(file); } }));
  game.click(player, click); on.add("b"); game.click(player, click); on.add("a");
  assert.throws(() => game.click(player, click), /button 1500:404: a and b/);
  assert.deepEqual(did, ["ordinary", "b"]);
});

test("a file that does not export what it should, or fails, is named", () => {
  assert.throws(() => moduleOf("quests/a.ts", {}), /content\/quests\/a\.ts has no default export/);
  assert.throws(() => moduleOf("quests/a.ts", { default() { throw new TypeError("oops"); } })(new Content()), /content\/quests\/a\.ts: oops/);
});

test("items, NPCs, drops and what one sees of things can be there only during a quest", options, async () => {
  const at = { x: HERE.x + 1, y: HERE.y, plane: 0 }, { world, tick, quest, player, news, send, join } = await quested(COOKS_ASSISTANT, PLAN, (game, quest) => {
    const during = (p: Player) => quest.isGoing(p);
    game.itemSpawn({ item: BONES, ...at, every: 10, when: during });
    game.examine("item", BONES, (p) => (during(p) ? "The Duke's bones!" : undefined));
    game.drop(MAN, { item: POT, when: during });
    game.npcSpawn({ id: MAN, ...at, when: during });
  }), bob = await join("Bob");
  const seen = (packets: Parameters<typeof of>[0]) => [of(packets, "ground_items").flatMap((p) => p.added).length, of(packets, "npcs").flatMap((p) => p.added).length];
  await tick();
  assert.deepEqual(seen(news()), [0, 0]);
  assert.equal(world.npcs.nearest(MAN, player), undefined, "nobody is sent to who is not there for them");
  const before = world.examineOf(BONES, player);
  quest.start(player); await tick(2);
  assert.deepEqual([seen(news()), seen(bob.news()), world.examineOf(BONES, player)], [[1, 1], [0, 0], "The Duke's bones!"]);
  assert.equal(world.examineOf(BONES, bob.player), before);
  await send({ type: "use_ground_item", id: BONES, ...at, option: world.data.item(BONES)!.groundActions.findIndex((o) => o === "Take") }); await tick(3);
  assert.equal(player.backpack.count(BONES), 1);
  assert.ok(!world.groundItems.all.length);
  await tick(10);
  assert.equal(world.groundItems.all.length, 1, "it is back");
});

test("recipes, tasks and equipment ask the same question of a quest", options, async () => {
  const { player, world, news } = await quested(undefined, PLAN, (game) => { slayer(game); }), done = (key: number) => { const { progress: [{ kind, id, done }] } = world.data.quests.find((q) => q.key === key)!; if (kind === "varp") player.vars.set(id, done); else player.vars.setBit(id, done); };
  assert.match(questMissing(player, "Dwarf Cannon")!, /Dwarf Cannon/);
  const cannonball = recipeOf(world.data, 2)!;
  player.skills.addXp("smithing", 1e6);
  assert.match(refusal(player, cannonball)!, /Dwarf Cannon/);
  done(34);
  assert.equal(questMissing(player, "Dwarf Cannon"), undefined);
  assert.doesNotMatch(refusal(player, cannonball) ?? "", /Dwarf Cannon/);
  const pact = world.data.quests.find((q) => q.name === "The Blood Pact")!, tasks = poolOf(player, 27734).length;
  done(pact.key);
  assert.ok(poolOf(player, 27734).length >= tasks, "a task may still need a combat level");
  // equipment asks only for a quest that can be played: one that nobody wrote would keep everyone from it for good
  const wield = (item: number) => { player.backpack.clear(); player.backpack.add(item); news(); return equip(player, { id: item, amount: 1, slot: 0 }) || says(news()).join(); };
  player.skills.addXp("attack", 1e7);
  assert.equal(wield(DRAGON_SCIMITAR), true);
  const other = await quested(world.data.quests.find((q) => q.key === 73)!.id, { ...PLAN, reward() {} });
  other.player.skills.addXp("attack", 1e7); other.player.backpack.add(DRAGON_SCIMITAR); other.news();
  assert.ok(!equip(other.player, { id: DRAGON_SCIMITAR, amount: 1, slot: 0 }));
  assert.match(says(other.news()).join(), /Monkey Madness/);
});

test("the list opens the journal or the overview of every quest, also of those nobody wrote", options, async () => {
  const { player, quest, world, click, news, tick } = await quested();
  const open = async (child: number, option = 1) => { news(); await click("190:7", { child, option }); await tick(); return news(); };
  const overview = await open(1);
  assert.ok(of(overview, "if_hide").some((p) => p.hidden === false) && player.screen.isOpen(1500));
  const fresh = page(await open(1, 2)), unwritten = page(await open(34, 2));
  assert.match(fresh, /To begin:.*You need nothing in particular/);
  assert.doesNotMatch(fresh, /can't be played/);
  assert.match(unwritten, /To begin:.*can't be played here/);
  quest.start(player);
  const going = texts(await open(1)).filter((t) => t.trim());
  assert.deepEqual(going, ["<col=999999>I have begun.", "<col=EB981F>I must go on."]);
  player.counters.set("went on", 1);
  assert.ok(texts(await open(1)).includes("<col=999999>I must go on."));
  for (const q of world.data.quests) for (const option of [1, 2]) { await open(q.key, option); assert.ok(player.screen.isOpen(1500), q.name); }
});
