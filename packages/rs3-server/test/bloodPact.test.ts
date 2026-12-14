// The Blood Pact, played with nothing but packets. Numbers of NPCs and things are those of content/quests/bloodPact.
import nodeTest, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { Npc } from "../src/npc.ts";
import { options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const test = (name: string, play: (t: TestContext) => Promise<void> | void) => nodeTest(name, options, play);

const GRAVEYARD = { x: 3245, y: 3198, plane: 0 }, ENTRANCE = { x: 3246, y: 3198, plane: 0 }, APART = 8192;
const IN_COPY = [1, 2].flatMap((i) => [{ x: 3877 + i * APART, y: 5530, plane: 1 }]);
const QUEST = 10826, LAMP = 30358, BOW = 15597, STAFF = 15598, SWORD = 15596, SECOND = 30053;
const Xenia = { outside: 9633, well: 9634, hurt: 9636 }, STAIRS = 48797;

async function begin(random?: () => number) {
  const world = await playWorld({ start: GRAVEYARD, load: IN_COPY, random });
  const enter = async (name: string, stage = 0) => {
    const me = await world.enter(name), { player } = me;
    if (stage) player.vars.setBit(QUEST, stage);
    const home = () => ({ x: player.x - (player.instance ? player.instance.copy * APART : 0), y: player.y, plane: player.plane });
    const here = (x: number, y: number, plane = player.plane) => ({ x: x + (player.instance?.copy ?? 0) * APART, y, plane });
    /** The player's own NPC of a type. */
    const own = (type: number): Npc => { const npc = world.world.npcs.all.find((n) => n.owner === player && n.type === type); assert.ok(npc, `NPC ${type} of one's own`); return npc; };
    const until = async (what: string, so: () => unknown, ticks = 80) => { for (let i = 0; i < ticks; i++) { if (so()) return; await world.tick(); } assert.fail(`waited in vain for ${what} at stage ${player.vars.bit(QUEST)}, ${JSON.stringify(home())}`); };
    const speaking = () => [1184, 1191, 1186, 1189, 1188].some((group) => player.screen.isOpen(group));
    const all = {
      ...me, home, here, own, until, speaking, stage: () => player.vars.bit(QUEST),
      walk: async (x: number, y: number) => { const to = here(x, y); await me.send({ type: "walk", x: to.x, y: to.y }); await until(`arriving at ${x},${y}`, () => !player.route.length); },
      /** Goes down the stairs in the graveyard, and waits until it can be walked there. */
      descend: async () => { await me.loc(STAIRS, "Enter", player, 1); await until("the copy", () => player.instance && !player.locked || player.screen.isOpen(1184)); },
      /** Reads on through a scene, page by page, until something is so. */
      read: async (what: string, so: () => unknown) => { for (let i = 0; i < 80 && !so(); i++) { await until(what, () => so() || speaking()); if (!so()) await me.talk(); } assert.ok(so(), what); },
      /** A foe falls: the fight itself is the business of other tests. */
      beat: async (type: number) => { const foe = own(type); foe.lifePoints = 1; world.world.combat["hits"].hurt(player, foe, { style: "melee", damage: 5, critical: false }); },
    };
    return all;
  };
  return { ...world, enter };
}
/** Always the same numbers, for what would otherwise fail by chance once in some hundred runs. */
const dice = (state = 1) => () => (state = (state * 48271) % 0x7fffffff) / 0x7fffffff;
type One = Awaited<ReturnType<Awaited<ReturnType<typeof begin>>["enter"]>>;

/** From the graveyard to where Xenia is hit and the player goes on alone. */
async function upToKayle(me: One) {
  await me.descend();
  await me.read("the first scene", () => me.stage() > 10);
  await me.until("Xenia's warning", me.speaking);
  await me.talk();
  await me.walk(3877, 5532);
  await me.until("the arrow", () => me.stage() === 15 && me.speaking());
  await me.talk();
  assert.equal(me.stage(), 20);
}

test("the whole quest, from Xenia to the lamp", async () => {
  const { enter, world } = await begin(), me = await enter("whole"), { player } = me;
  await me.loc(STAIRS, "Enter"); assert.equal(player.instance, null, "Xenia calls back who has not talked to her"); await me.talk();
  await me.npc(Xenia.outside);
  assert.deepEqual(await me.talk("Who are you?", "What is the matter?", "You can count on me.", "1500:410"), ["What is the matter?|Who are you?|I can't stay.", "What is the matter?|Who are you?|I can't stay.", "You can count on me.|Who are you?|I can't stay."]);
  assert.equal(me.stage(), 10);
  assert.equal(player.vars.bit(3260), world.content.quests.get(335)!.config.key, "it stands out in the lists");
  await upToKayle(me);

  await me.walk(3877, 5538);
  await me.until("Kayle", () => me.own(9628).enemy === player);
  await me.loc(88240, "Open", me.here(3872, 5543)); assert.ok(player.screen.isOpen(1186), "not past Kayle"); await me.talk();
  await me.beat(9628); await me.until("Kayle's fate", () => me.stage() === 25 && me.speaking());
  assert.deepEqual(me.home(), { x: 3877, y: 5542, plane: 1 });
  await me.talk("First I want answers.", "Who are you?", "What were you planning to do down here?", "And you just went along with it?", "Enough questions.", "No. Leave your things here and run.");
  assert.equal(me.stage(), 30);
  await me.until("Xenia", me.speaking); await me.talk();
  await me.take(BOW, me.here(3877, 5543)); await me.take(882, me.here(3877, 5542));
  assert.deepEqual([me.count(BOW), me.count(882)], [1, 100]);

  await me.loc(88240, "Open", me.here(3872, 5543), 16);
  await me.walk(3870, 5541);
  await me.until("Caitlin", () => me.own(9626).enemy === player);
  await me.loc(48791, "Operate", me.here(3871, 5534)); assert.equal(me.stage(), 30); await me.talk();
  await me.beat(9626); await me.until("Xenia's call", () => me.stage() === 35 && me.speaking()); await me.talk();
  await me.loc(48791, "Operate", me.here(3871, 5534), 24); assert.equal(me.stage(), 36);
  await me.send({ type: "use_npc", index: me.own(9627).who.index, option: 0 }); await me.until("Caitlin", me.speaking);
  await me.talk("I won't kill you. Leave your things here and go.");
  assert.equal(me.stage(), 40);
  await me.until("Xenia", me.speaking); await me.talk();
  await me.take(STAFF, me.here(3863, 5539));

  await me.loc(48678, "Climb down", me.here(3858, 5543), 10);
  await me.until("Reese", me.speaking); await me.talk();
  await me.until("his question", me.speaking); await me.talk("I let your friends go. Nobody has to get hurt.");
  assert.equal(me.stage(), 41);
  await me.until("Reese", () => me.own(9624).enemy === player);
  await me.send({ type: "use_npc", index: me.own(9630).who.index, option: 0 }, 8); await me.talk();
  await me.beat(9624); await me.until("Reese's fate", () => me.stage() === 45 && me.speaking());
  await me.talk("I won't kill you. Leave your things here and go.");
  await me.until("his end", () => me.stage() === 48, 30);
  await me.until("Dragith Nurn", () => world.npcs.all.some((n) => n.owner === player && n.type === 33031));
  await me.until("his helper", () => world.npcs.all.some((n) => n.owner === player && n.type === 33032));
  await me.beat(33031); await me.until("Ilona's call", () => me.stage() === 50 && me.speaking()); await me.talk();
  assert.ok(!world.npcs.all.some((n) => n.owner === player && n.type === 33032), "the skeleton goes with him");
  await me.take(SWORD, me.here(3865, 5538));
  await me.loc(48688, "Climb down", me.here(3866, 5524), 30); assert.ok(player.screen.isOpen(1186), "not before Ilona is safe"); await me.talk();
  await me.send({ type: "use_npc", index: me.own(9630).who.index, option: 0 }, 25); await me.talk("Not yet."); assert.equal(me.stage(), 50);
  await me.send({ type: "use_npc", index: me.own(9630).who.index, option: 0 }, 4); await me.talk("Cut her loose.");
  await me.until("the graveyard", () => me.stage() === 55 && me.speaking());
  assert.deepEqual([me.home(), player.instance], [ENTRANCE, null]);
  await me.talk("What will become of the catacombs?", "That wound of yours was for show, wasn't it?", "Did I pass?", "Something else.", "That is all I wanted to know.");
  assert.deepEqual([me.stage(), player.vars.get(1297), me.count(LAMP), ...[BOW, STAFF, SWORD, SECOND].map(me.count)], [60, 1, 1, 1, 1, 1, 1]);

  const before = player.skills.saved;
  await me.send({ type: "close_modal", groups: [1244] });
  await me.send({ type: "if_button", ...me.held(LAMP), option: 1 }); await me.talk("Cancel."); assert.equal(me.count(LAMP), 1);
  await me.send({ type: "if_button", ...me.held(LAMP), option: 1 }); await me.talk("Gain 100 Attack, Defence, Strength, Ranged and Magic XP.");
  assert.notDeepEqual(player.skills.saved, before);
  assert.deepEqual([me.count(LAMP), player.vars.bit(21220)], [0, 1]);
});

test("whoever leaves, dies or logs out at any stage goes on from there", async () => {
  const { enter, leave, world } = await begin();
  /** What is there at each stage: foes and who waits, and whether the door, the gates and the whole tomb are. */
  const stages: [stage: number, people: number[], things: number[]][] = [
    [12, [9634, 9628, 9626], [88240, 48792, 48686]], [15, [9636, 9628, 9626], [88240, 48792, 48686]], [20, [9636, 9628, 9626], [88240, 48792, 48686]],
    [25, [9636, 9629, 9626], [88240, 48792, 48686]], [30, [9636, 9626], [88240, 48792, 48686]], [35, [9636, 9627], [48792, 48686]], [36, [9636, 9627], [48686]],
    [40, [9636], [48686]], [41, [9636, 9624, 9630], [48686]], [45, [9636, 9625, 9630], [48686]], [48, [9636, 9630], [48686]], [50, [9636, 9630], [48688]],
  ];
  for (const [stage, people, things] of stages) {
    const name = `at ${stage}`, me = await enter(name, stage), { player } = me, around = () => world.ground.map.near(player.x, 5534, 1, 20).concat(world.ground.map.near(player.x, 5534, 0, 20));
    const there = () => [world.npcs.all.filter((n) => n.owner === player).map((n) => n.type).sort(), [88240, 48792, 48686, 48688].filter((id) => around().some((l) => l.id === id))];
    const wanted = [[...people].sort(), things.sort((a, b) => b - a)].map((l) => [...l]), same = (how: string) => { const [npcs, locs] = there(); assert.deepEqual([npcs, locs.sort((a, b) => b - a)], wanted, `${how} at ${stage}`); };
    await me.descend(); same("coming");
    if (stage === 15) { await me.until("Xenia", me.speaking); await me.walk(3877, 5528); assert.equal(me.stage(), 15); await me.npc(9636); player.interrupt(); } // she says it all again
    await me.loc(48798, "Exit", me.here(3877, 5525)); await me.until("the graveyard", () => !player.instance && !player.locked);
    assert.deepEqual([me.home(), me.stage()], [ENTRANCE, stage]);
    assert.equal(world.npcs.all.filter((n) => n.owner === player || n.x > APART).length, 0, "nobody is left behind");
    await me.descend(); same("coming back");
    await leave(me.session);
    assert.equal(world.npcs.all.filter((n) => n.x > APART).length, 0);
    const again = await enter(name);
    assert.deepEqual([again.home(), again.stage()], [ENTRANCE, stage], "logged out");
    await again.descend();
    world.combat.harm(again.player, 1e6); await again.until("waking", () => again.player.lifePoints > 0);
    assert.deepEqual([again.player.instance, again.stage()], [null, stage], "dead");
    await leave(again.session);
  }
});

test("a death in the catacombs leaves the gravestone outside", async () => {
  const { enter, world } = await begin(), me = await enter("grave", 20), { player } = me;
  player.backpack.add(379, 8);
  await me.descend();
  world.combat.harm(player, 1e6); await me.until("waking", () => player.lifePoints > 0);
  const packed = player.counters.get("died at")!;
  assert.deepEqual({ x: (packed >> 14) & 0x3fff, y: packed & 0x3fff, plane: packed >>> 28 }, ENTRANCE);
});

test("several players at once, each with their own catacombs; no more than there is room for", async () => {
  const { enter, leave, world } = await begin(), [a, b, c, d] = [await enter("first", 20), await enter("second", 35), await enter("third", 12), await enter("fourth", 20)];
  for (const me of [a, b, c]) await me.descend();
  assert.equal(new Set([a, b, c].map(({ player }) => player.instance!.copy)).size, 3);
  assert.ok(![a, b, c].some((me) => [a, b, c].some((other) => world.view(me.player).sees(other.player))));
  await b.loc(48791, "Operate", b.here(3871, 5534), 60); assert.equal(b.stage(), 36);
  assert.ok(world.locs.find(48792, a.here(3870, 5531, 1)) && !world.locs.find(48792, b.here(3870, 5531, 1)), "only the winch's own gates");
  await d.loc(STAIRS, "Enter", d.player, 10); await d.talk();
  assert.deepEqual([d.player.instance, d.home(), d.player.screen.isOpen(89)], [null, ENTRANCE, false]);
  await leave(b.session);
  await d.descend(); assert.ok(d.player.instance);
  assert.ok(world.locs.find(48792, d.here(3870, 5531, 1)), "a copy is new for who comes next");
});

test("all three can be killed, and nobody is judged twice", async () => {
  const { enter, world } = await begin(), me = await enter("hard", 25), { player } = me;
  await me.descend();
  await me.send({ type: "use_npc", index: me.own(9629).who.index, option: 0 }); await me.until("Kayle", me.speaking);
  await me.walk(3877, 5538); assert.equal(me.stage(), 25, "walked off without a word");
  await me.send({ type: "use_npc", index: me.own(9629).who.index, option: 0 }); await me.until("Kayle", me.speaking);
  await me.talk("I will. Goodbye."); await me.until("Xenia", me.speaking); await me.talk();
  assert.deepEqual([me.stage(), player.vars.bit(10827), player.vars.bit(10841)], [30, 1, 1]);
  player.vars.setBit(QUEST, 36); await me.loc(48798, "Exit", me.here(3877, 5525)); await me.until("the graveyard", () => !player.instance && !player.locked); await me.descend();
  await me.send({ type: "use_npc", index: me.own(9627).who.index, option: 0 }); await me.until("Caitlin", me.speaking);
  await me.talk("First I want answers.", "Who are the others?", "Enough questions.", "As you wish. Die!"); await me.until("Xenia", me.speaking); await me.talk();
  assert.deepEqual([me.stage(), player.vars.bit(10828)], [40, 1]);
  await me.loc(48678, "Climb down", me.here(3858, 5543), 8);
  assert.ok((await me.talk("Stay where you are."))[0].startsWith("Go downstairs anyway."), "no magic with them"); assert.equal(player.plane, 1);
  await me.loc(48678, "Climb down", me.here(3858, 5533), 25); await me.talk("Go downstairs anyway.");
  await me.read("the second scene", () => !player.locked && player.plane === 0);
  await me.until("Reese", me.speaking);
  const [asked] = await me.talk("I killed both of your friends. Are you any better?"); assert.equal(asked.split("|").length, 4);
  assert.equal(me.stage(), 41);
  await me.beat(9624); await me.until("Reese's fate", () => me.stage() === 45 && me.speaking());
  await me.talk("Gladly. Die!"); await me.until("his end", () => me.stage() === 48, 30);
  assert.equal(player.vars.bit(10829), 1);
  await me.until("Dragith Nurn", () => world.npcs.all.some((n) => n.owner === player && n.type === 33031));

  // up the stairs and down again in the middle of it: he is still there, and no second one
  await me.loc(48677, "Climb up", me.here(3858, 5543), 25); assert.equal(player.plane, 1);
  await me.loc(48678, "Climb down", me.here(3858, 5543), 8); assert.equal(player.plane, 0);
  assert.ok(me.own(33031));
});

test("with a full backpack everything comes by way of the bank", async () => {
  const { enter } = await begin(), me = await enter("packed", 55), { player } = me;
  player.backpack.add(1205, 28);
  await me.npc(Xenia.outside); await me.talk("That is all I wanted to know.");
  assert.equal(me.stage(), 60);
  for (const item of [BOW, STAFF, SWORD, SECOND, LAMP]) assert.equal(player.bank.count(item), 1, `item ${item}`);
  await me.send({ type: "close_modal", groups: [1244] });
  player.bank.remove(BOW); player.bank.remove(LAMP);
  await me.npc(Xenia.outside);
  await me.talk("Some of those weapons are gone.", "I keep thinking about the catacombs.", "Tell me about Dragith Nurn.", "I'm off.");
  assert.deepEqual([player.bank.count(BOW), player.bank.count(LAMP)], [1, 1]);
  await me.loc(STAIRS, "Enter", player, 12);
  assert.deepEqual([player.instance, player.y, player.plane], [null, 5526, 1], "the catacombs are everybody's now");
  for (const [id, option, at, to] of [[48680, "Climb down", { x: 3874, y: 5527, plane: 1 }, 5524], [48688, "Climb down", { x: 3866, y: 5524, plane: 0 }, 5565]] as const) { await me.loc(id === 48680 ? 48682 : id, option, at, 12); assert.equal(player.y, to); }
});

test("who says no to Xenia has not begun, and can still", async () => {
  const { enter } = await begin(), me = await enter("shy");
  await me.npc(Xenia.outside); await me.talk("I can't stay."); assert.equal(me.stage(), 0);
  await me.npc(Xenia.outside); await me.talk("What is the matter?", "You can count on me.", "1500:402"); assert.equal(me.stage(), 0);
});

test("what is left lying there waits at the entrance, once", async () => {
  const { enter, world } = await begin(), me = await enter("careless", 25), { player } = me;
  await me.descend();
  await me.send({ type: "use_npc", index: me.own(9629).who.index, option: 0 }); await me.until("Kayle", me.speaking);
  await me.talk("No. Leave your things here and run."); await me.until("Xenia", me.speaking); await me.talk();
  await me.loc(48798, "Exit", me.here(3877, 5525), 30); await me.until("the graveyard", () => !player.instance && !player.locked);
  const lies = () => world.groundItems.all.filter((i) => i.x === ENTRANCE.x && i.y === ENTRANCE.y).map((i) => [i.id, i.amount]);
  assert.deepEqual(lies(), [[BOW, 1], [882, 100]]);
  player.vars.setBit(QUEST, 55);
  await me.npc(Xenia.outside); await me.talk("That is all I wanted to know.");
  assert.deepEqual([me.count(BOW), lies()], [1, [[882, 100]]]);
});

test("their blows: who never moves hits only who comes near, and the strong ones come in turn", async () => {
  const { enter, world } = await begin(), me = await enter("target", 20), { player } = me;
  player.skills.addXp("constitution", 1e6); player.setLifePoints(1e6);
  await me.descend();
  await me.walk(3877, 5535); const kayle = me.own(9628);
  await world.ground.ready(player.x, player.y); for (let i = 0; i < 10; i++) await me.walk(3877, 5535);
  assert.equal(kayle.enemy, null, "eight tiles are too far for him");
  const life = () => player.lifePoints, hits = async (ticks: number) => { const lost: number[] = []; for (let i = 0, last = life(); i < ticks; i++, last = life()) { player.setLifePoints(player.maxLifePoints); last = life(); await me.send({ type: "ready" } as never); if (life() < last) lost.push(last - life()); } return lost; };
  await me.walk(3877, 5537); const shots = await hits(20);
  assert.ok(shots.length >= 3 && shots.every((n) => n <= 30), shots.join()); assert.deepEqual([kayle.x, kayle.y], [me.here(3877, 0).x, 5543]);
  player.vars.setBit(QUEST, 30); await me.loc(48798, "Exit", me.here(3877, 5525), 40); await me.until("the graveyard", () => !player.instance && !player.locked); await me.descend();
  await me.loc(88240, "Open", me.here(3872, 5543), 50); await me.walk(3870, 5541);
  const fire = await hits(8 * 4 + 4);
  assert.ok(fire.some((n) => n >= 90) && fire.some((n) => n >= 50 && n < 70), `two strong ones among ${fire.join()}`);
});

test("logging out in the middle of a scene takes nothing away and leaves nothing behind", async () => {
  const { enter, leave, world } = await begin();
  const scenes: [stage: number, play: (me: One) => Promise<void>][] = [
    [10, (me) => me.loc(STAIRS, "Enter", me.player, 1)],
    [12, async (me) => { await me.descend(); await me.walk(3877, 5532); }],
    [25, async (me) => { await me.descend(); await me.send({ type: "use_npc", index: me.own(9629).who.index, option: 0 }); await me.until("Kayle", me.speaking); await me.talk("I will. Goodbye."); }],
    [36, async (me) => { await me.descend(); await me.loc(48791, "Operate", me.here(3871, 5534), 12); }],
    [40, async (me) => { await me.descend(); me.player.backpack.add(STAFF); world.teleport(me.player, me.here(3857, 5543, 1)); await me.loc(48678, "Climb down", me.here(3858, 5543), 2); }],
    [45, async (me) => { await me.descend(); world.teleport(me.player, me.here(3864, 5538, 0)); await me.send({ type: "ready" } as never); await me.send({ type: "use_npc", index: me.own(9625).who.index, option: 0 }); await me.until("Reese", me.speaking); await me.talk("Gladly. Die!"); }],
    [48, async (me) => { await me.descend(); world.teleport(me.player, me.here(3857, 5543, 1)); await me.loc(48678, "Climb down", me.here(3858, 5543), 2); }],
  ];
  for (const [stage, play] of scenes) for (const ticks of [1, 4, 9, 15, 22]) {
    const name = `${stage} and ${ticks}`, me = await enter(name, stage);
    await play(me);
    for (let i = 0; i < ticks; i++) { if (me.speaking()) await me.talk().catch(() => {}); await me.send({ type: "ready" } as never); }
    const before = me.stage();
    await leave(me.session);
    assert.equal(world.npcs.all.filter((n) => n.x > APART).length, 0, name);
    const again = await enter(name);
    assert.ok(again.stage() >= stage && again.stage() >= before, `${name}: ${again.stage()}`);
    assert.deepEqual(again.home(), ENTRANCE, name);
    await leave(again.session);
  }
});

test("a click as soon as the tomb scene is over does not leave Dragith Nurn harmless", async () => {
  const { enter, leave, world, tick } = await begin();
  for (const wait of [0, 1, 2]) {
    const me = await enter(`hasty ${wait}`, 48), { player } = me;
    await me.descend(); world.teleport(player, me.here(3857, 5543, 1));
    await me.loc(48678, "Climb down", me.here(3858, 5543), 5); me.news();
    await me.until("the tomb to break", () => world.npcs.all.some((n) => n.owner === player && n.type === 33030));
    assert.deepEqual(me.home(), { x: 3868, y: 5536, plane: 0 }, "out of the camera's way");
    const rings = me.news().flatMap((p) => (p.type === "sound" ? [[p.id, p.volume, p.rate, p.delay]] : []));
    assert.deepEqual(rings, [[10021, 200, 256, 0], [9791, 200, 256, 40], [57793, 200, 300, 0], [58866, 240, 280, 80]]);
    await me.until("the end of the scene", () => !player.locked); assert.deepEqual(me.home(), { x: 3866, y: 5534, plane: 0 });
    await tick(wait); await me.walk(3866, 5537); await tick(4);
    const his = [33030, 33031, 33032].map((type) => world.npcs.all.filter((n) => n.owner === player && n.type === type).length);
    assert.deepEqual(his, [0, 1, 1], `after ${wait} ticks`); assert.equal(me.own(33031).enemy, player);
    await leave(me.session);
  }
});

test("who walks off from the wounded Xenia hears it when they talk to her again", async () => {
  const { enter } = await begin(), me = await enter("restless", 12);
  await me.descend(); await me.walk(3877, 5532);
  await me.until("the arrow", () => me.stage() === 15 && me.speaking());
  await me.walk(3877, 5528); assert.deepEqual([me.stage(), me.speaking()], [15, false]);
  await me.npc(Xenia.hurt); await me.talk();
  assert.deepEqual([me.stage(), me.count(1205)], [20, 1], "and lends a dagger");
});

test("the three cry out when they are hurt, and the skeleton is heard as it strikes", async () => {
  const { enter, world, tick } = await begin(dice()), me = await enter("listener", 20), { player } = me;
  const heard = () => me.news().flatMap((p) => (p.type === "sound" && !p.at.length ? [p] : []));
  await me.descend();
  for (const [stage, foe, cry] of [[20, 9628, 2200], [30, 9626, 2366], [41, 9624, 2142]]) {
    if (stage > 20) { player.vars.setBit(QUEST, stage); world.teleport(player, me.here(3877, 5526, 1)); await me.loc(48798, "Exit", me.here(3877, 5525)); await me.until("the graveyard", () => !player.instance && !player.locked); await me.descend(); }
    const { x, y, plane } = me.own(foe); await me.go({ x: x + 1, y, plane });
    for (let i = 0; i < 12; i++) world.combat["hits"].hurt(player, me.own(foe), { style: "melee", damage: 35, critical: false });
    await tick();
    const cries = heard().filter(({ id }) => Math.abs(id - cry) < 60); // and not what the player cries
    assert.ok(cries.length >= 12, `NPC ${foe}`); // the player strikes back
    assert.ok(cries[11].volume > cries[0].volume, "louder with less life left");
  }
  player.vars.setBit(QUEST, 48); world.teleport(player, me.here(3857, 5543, 1)); await me.loc(48678, "Climb down", me.here(3858, 5543), 5);
  await me.until("the skeleton", () => world.npcs.all.some((n) => n.owner === player && n.type === 33032));
  me.news(); const rattles: number[] = [];
  for (let i = 0; i < 60; i++) { player.setLifePoints(player.maxLifePoints); await me.send({ type: "ready" } as never); rattles.push(...heard().map(({ id }) => id).filter((id) => [4373, 4377, 4385, 4388, 2901].includes(id))); }
  assert.ok(rattles.length >= 8 && rattles.some((id) => id !== 2901), rattles.join());
});

test("the catacombs' music ends with them by a lodestone or a death too, and the world map shows where they are", async () => {
  const { enter, tick, world } = await begin(), me = await enter("music", 20), { player } = me;
  player.music(7);
  const of = <T extends string>(type: T) => me.news().filter((p) => p.type === type) as never[];
  me.news(); await me.descend();
  assert.deepEqual(of("music").map(({ id }) => id), [2329]);
  await me.click("1465:11");
  const tile = (of("varcs") as { numbers: { id: number; value: number }[] }[]).flatMap((p) => p.numbers).filter(({ id }) => id === 674 || id === 622).map(({ value }) => [(value >>> 14) & 0x3fff, value & 0x3fff, value >>> 28]), { x, y, plane } = me.home();
  assert.deepEqual(tile, [[x, y, plane], [x, y, plane]]);
  world.teleport(player, GRAVEYARD); await tick(2);
  assert.deepEqual(of("music").map(({ id }) => id), [37355], "the graveyard's, not what was before");
  await me.descend(); me.news();
  player.vars.setBit(1682, 1); world.combat.harm(player, 1e6); await tick(6);
  assert.deepEqual((of("music") as { id: number; jingle: boolean }[]).filter((m) => !m.jingle).map(({ id }) => [37990, 35960, 35099, 36067].includes(id)), [true], "one of Lumbridge's");
});
