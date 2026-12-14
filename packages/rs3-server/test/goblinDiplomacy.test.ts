// Goblin Diplomacy from the first word to the reward, and the dyes of Aggie and Wyson that it needs, played by packets.
import test from "node:test";
import assert from "node:assert/strict";
import { DIRECTIONS, NO_CHILD } from "../../rs3-protocol/src/index.ts";
import { component } from "../src/components.ts";
import { options } from "./island.ts";
import { NEXT, playWorld, type Me } from "./playWorld.ts";

const VILLAGE = { x: 2957, y: 3513, plane: 0 }, GATE = { x: 2955, y: 3496, plane: 0 }, PARK = { x: 2998, y: 3376, plane: 0 }, DRAYNOR = { x: 3085, y: 3260, plane: 0 }, ONIONS = { x: 3097, y: 3234, plane: 0 }, BUSHES = { x: 3273, y: 3371, plane: 0 };
const BENTNOZE = 4493, WARTFACE = 4494, GRUBFOOT = 4495, AGGIE = 922, WYSON = 36, STAND_INS = [3723, 3724, 4496, 4497, 4498];
const ORANGE = 286, BLUE = 287, MAIL = 288, RED_MAIL = 9054, LAMP = 41353, GOLD = 2357, COINS = 995, WOAD = 1793, BERRIES = 1951, ONION = 1957;
const Dye = { red: 1763, yellow: 1765, blue: 1767, orange: 1769, green: 1771 }, COLOUR = 9367, POINTS = 1297, THE_END = 1244, SEARCHED = [9364, 9365, 9366];
const LIFE = "What is new in the village?", PICK = "Shall I choose a colour for you?", OTHER = "Have you thought of another colour?", ACCEPT = "1500:410", DECLINE = "1500:407", ENOUGH = "I'm on my way.";
const HAVE: Record<number, string> = { [ORANGE]: "Look, orange armour!", [BLUE]: "This armour is blue.", [MAIL]: "Here it is, plain brown." }, TRIALS = [[ORANGE, 1, 2], [BLUE, 2, 3], [MAIL, 3, 6]] as const;

type Tick = (ticks?: number) => Promise<void>;
/** Reads every page of a film and waits out the rest, until the player can do something again. */
async function film(me: Me, tick: Tick, pages = Infinity) {
  let read = 0;
  for (let i = 0; i < 200 && me.player.scripts.running; i++) {
    const box = Object.keys(NEXT).map(Number).find((group) => me.player.screen.isOpen(group));
    if (box === undefined) { await tick(); continue; }
    if (read++ >= pages) return read;
    await me.send({ type: "resume", component: component(NEXT[box]), child: NO_CHILD });
  }
  await tick();
  return read;
}
const begin = async (me: Me) => { await me.npc(BENTNOZE); await me.talk(LIFE, PICK, OTHER, ACCEPT, ENOUGH); };
const journalOf = (quest: { plan: { journal(p: Me["player"]): readonly (string | { text: string })[] } }, me: Me) => quest.plan.journal(me.player).map((line) => (typeof line === "string" ? line : line.text)).join(" ");

test("Goblin Diplomacy from the first word to the reward", options, async () => {
  const { world, enter, tick } = await playWorld({ start: VILLAGE }), me = await enter("Ann"), { player } = me, quest = world.content.quests.get(137)!;
  await me.npc(WARTFACE); await me.talk(LIFE, PICK, "Red suits goblins.");
  assert.match(me.heard(), /Human has nothing in head/);
  await me.npc(BENTNOZE); await me.talk(LIFE, "Can't you two make peace?", PICK, OTHER, DECLINE);
  assert.ok(quest.isNew(player));
  await begin(me);
  assert.deepEqual([quest.stage(player), player.vars.bit(3260)], [1, quest.config.key], "it stands out in the lists from here on");
  assert.match(journalOf(quest, me), /orange goblin mail/);
  for (const [item, at, next] of TRIALS) {
    assert.deepEqual([quest.stage(player), player.vars.bit(COLOUR)], [at, at - 1]);
    player.backpack.add(item);
    await me.npc(at % 2 ? WARTFACE : BENTNOZE); await me.talk(HAVE[item]);
    await film(me, tick);
    assert.deepEqual([quest.stage(player), me.count(item)], [next, 0]);
    if (next === 2) assert.match(journalOf(quest, me), /too bright.*blue goblin mail/s);
    if (next === 3) assert.match(journalOf(quest, me), /Blue was wrong.*plain \*goblin mail\*/s);
  }
  me.heard(); // also that every page fits
  assert.deepEqual([me.count(LAMP), me.count(GOLD), player.vars.get(POINTS), player.vars.bit(COLOUR)], [1, 1, 5, 0]);
  assert.ok(player.screen.isOpen(THE_END));
  assert.match(journalOf(quest, me), /agreed on brown/);
  player.closeModals();
  await me.item(LAMP, "Rub");
  await me.send({ type: "resume", component: component("847:22"), child: NO_CHILD }); await me.talk(); // the window that asks before a lamp is used up
  assert.deepEqual([player.skills.xpIn("crafting"), me.count(LAMP)], [200, 0]);
  player.backpack.add(MAIL);
  await me.onNpc(MAIL, BENTNOZE); await me.talk();
  await me.npc(BENTNOZE); await me.talk();
  assert.match(me.heard(), /settled on brown/);
  assert.deepEqual([me.count(LAMP), me.count(GOLD), me.count(MAIL), player.vars.get(POINTS)], [0, 1, 1, 5]);
});

test("in the film Grubfoot goes behind the curtain and comes out in the new suit, and only this player sees it", options, async () => {
  for (const [item, at, before, after] of [[ORANGE, 1, 4496, 4497], [BLUE, 2, 4497, 4498], [MAIL, 3, 4498, 4496]] as const) {
    const { world, enter, tick } = await playWorld({ start: VILLAGE }), me = await enter("Ann"), bob = await enter("Bob"), { player } = me, quest = world.content.quests.get(137)!;
    quest.start(player); if (at > 1) quest.advance(player, at);
    player.backpack.add(item);
    await me.onNpc(item, WARTFACE); await me.talk();
    const was = new Map<number, Set<string>>(), behind = new Set<number>();
    const look = () => {
      for (const npc of world.npcs.all) if (npc.owner === player) { was.set(npc.type, (was.get(npc.type) ?? new Set()).add(`${npc.x},${npc.y}`)); if (npc.x === 2953) behind.add(npc.type); }
      for (const id of STAND_INS) assert.equal(world.npcs.nearest(id, bob.player), undefined);
      assert.ok(world.npcs.nearest(WARTFACE, bob.player));
      if (was.size) { if (world.npcs.all.some((n) => n.owner === player)) for (const id of [WARTFACE, BENTNOZE, GRUBFOOT]) assert.equal(world.npcs.nearest(id, player), undefined); }
    };
    for (let i = 0; i < 200 && player.scripts.running; i++) {
      look();
      const box = Object.keys(NEXT).map(Number).find((group) => player.screen.isOpen(group));
      if (box === undefined) await tick(); else await me.send({ type: "resume", component: component(NEXT[box]), child: NO_CHILD });
    }
    assert.deepEqual([...behind], [before, after]);
    assert.ok(was.get(after)!.has("2955,3513"));
    assert.ok(!world.npcs.all.some((n) => n.owner === player));
    for (const id of [WARTFACE, BENTNOZE, GRUBFOOT]) assert.ok(world.npcs.nearest(id, player), `${id} is back`);
    assert.ok(!player.locked);
  }
});

test("who leaves at any page of a film still has the suit, and can show it again", options, async () => {
  for (const [item, at, next] of TRIALS) for (let pages = 0; pages < 9; pages++) {
    const { world, enter, leave, tick } = await playWorld({ start: VILLAGE }), name = `Ann ${at} ${pages}`, me = await enter(name), quest = world.content.quests.get(137)!;
    quest.start(me.player); if (at > 1) quest.advance(me.player, at);
    me.player.backpack.add(item);
    await me.onNpc(item, BENTNOZE);
    if (await film(me, tick, pages) < pages + 1) break; // it was over before
    await leave(me.session);
    assert.ok(!world.npcs.all.some((n) => STAND_INS.includes(n.type)));
    const again = await enter(name);
    assert.deepEqual([quest.stage(again.player), again.count(item)], [at, 1], `page ${pages}`);
    await again.onNpc(item, BENTNOZE); await film(again, tick);
    assert.deepEqual([quest.stage(again.player), again.count(item)], [next, 0]);
  }
});

test("a suit out of turn is not taken, and the first steps after a film end nothing", options, async () => {
  const { world, enter, tick } = await playWorld({ start: VILLAGE }), me = await enter("Ann"), { player } = me, quest = world.content.quests.get(137)!;
  for (const item of [ORANGE, BLUE, MAIL]) player.backpack.add(item);
  await me.onNpc(ORANGE, BENTNOZE); await me.talk();
  assert.ok(quest.isNew(player));
  quest.start(player);
  for (const item of [BLUE, MAIL]) { await me.onNpc(item, BENTNOZE); await me.talk(); assert.deepEqual([quest.stage(player), me.count(item)], [1, 1]); }
  for (const [late, [item, , next]] of TRIALS.entries()) {
    await me.onNpc(item, BENTNOZE); await film(me, tick); await tick(late);
    await me.send({ type: "walk", x: player.x - 1, y: player.y, run: false } as never);
    assert.deepEqual([quest.stage(player), me.count(item)], [next, 0]);
  }
});

test("a full backpack sends a reward to the bank", options, async () => {
  const { world, enter, tick } = await playWorld({ start: VILLAGE }), me = await enter("Ann"), { player } = me, quest = world.content.quests.get(137)!;
  quest.start(player); quest.advance(player, 3);
  player.backpack.add(MAIL); player.backpack.add(1944, 27);
  await me.onNpc(MAIL, BENTNOZE); await film(me, tick);
  assert.ok(quest.isDone(player));
  assert.deepEqual([LAMP, GOLD].map((id) => me.count(id) + Number(player.bank.has(id))), [1, 1]);
});

test("each of the three crates gives one suit, and only once", options, async () => {
  const { world, enter } = await playWorld({ start: VILLAGE, load: [GATE] }), me = await enter("Ann"), { player } = me, quest = world.content.quests.get(137)!;
  await begin(me);
  for (const [i, [crate, at]] of ([[16559, { x: 2960, y: 3517, plane: 0 }], [16560, { x: 2950, y: 3508, plane: 0 }], [16561, GATE]] as const).entries()) {
    await me.go(at);
    if (at === GATE) { await me.loc(77963, "Climb-up"); assert.equal(player.plane, 2); }
    if (!i) { player.backpack.add(1944, 28); await me.loc(crate, "Search"); assert.deepEqual([me.count(MAIL), player.vars.bit(SEARCHED[0])], [0, 0]); player.backpack.remove(1944, 28); }
    for (let twice = 0; twice < 2; twice++) { await me.loc(crate, "Search"); await me.talk(); assert.deepEqual([me.count(MAIL), player.vars.bit(SEARCHED[i])], [i + 1, 1]); }
  }
  await me.loc(77966, "Climb-down");
  assert.deepEqual({ x: player.x, y: player.y, plane: player.plane }, GATE);
  // the same ladder stands once more, a floor higher in the other tower, and leads one floor down there
  world.teleport(player, { x: 2962, y: 3495, plane: 3 }); await me.loc(77966, "Climb-down");
  assert.deepEqual({ x: player.x, y: player.y, plane: player.plane }, { x: 2962, y: 3495, plane: 2 });
  assert.equal(quest.stage(player), 1);
  assert.doesNotMatch(journalOf(quest, me), /crates/);
  player.backpack.remove(MAIL, 3);
  assert.match(journalOf(quest, me), /crates.*Goblins carry some/);
  for (const line of quest.plan.journal(player)) assert.ok(typeof line !== "string" || line.length < 80, "a longer one is cut off in the window");
});

test("two dyes give a third, and mail of any colour can be dyed", options, async () => {
  const { enter } = await playWorld({ start: VILLAGE }), me = await enter("Ann"), { backpack } = me.player;
  for (const id of [Dye.red, Dye.yellow, Dye.blue, MAIL, RED_MAIL]) backpack.add(id);
  const use = (a: number, b: number) => me.send({ type: "use_on_interface", ...me.held(a), on: me.held(b) }, 2), counts = (...ids: number[]) => ids.map(me.count);
  await use(Dye.yellow, Dye.red);
  assert.deepEqual(counts(Dye.red, Dye.yellow, Dye.orange), [0, 0, 1]);
  await use(Dye.orange, MAIL);
  assert.deepEqual(counts(Dye.orange, ORANGE, MAIL), [0, 1, 0]);
  await use(RED_MAIL, Dye.blue);
  assert.deepEqual(counts(Dye.blue, BLUE, RED_MAIL), [0, 1, 0]);
  backpack.add(Dye.blue);
  await use(Dye.blue, BLUE);
  assert.deepEqual(counts(Dye.blue, BLUE), [1, 1]);
  backpack.add(Dye.yellow);
  await use(Dye.yellow, Dye.blue);
  assert.deepEqual(counts(Dye.blue, Dye.yellow, Dye.green), [0, 0, 1]);
});

test("Wyson haggles, and sells any number for his own price", options, async () => {
  const { enter } = await playWorld({ start: PARK }), me = await enter("Ann"), { player } = me, has = () => [me.count(WOAD), me.count(COINS) + player.coinPouch.count(COINS)];
  player.backpack.add(COINS, 60); player.coinPouch.add(COINS, 25);
  await me.npc(WYSON); await me.talk("The leaves.", "Will you take 5 coins?", "Will you take 10 coins?", "Will you take 15 coins?");
  assert.deepEqual(has(), [1, 70]);
  await me.npc(WYSON); await me.talk("The leaves.", "Will you take 20 coins?");
  assert.deepEqual(has(), [3, 50]);
  const many = async (value: number) => { await me.npc(WYSON, "Buy woad leaves"); await me.send({ type: "resume_number", value } as never, 2); };
  await many(3); assert.deepEqual(has(), [3, 50]);
  await many(2); assert.deepEqual(has(), [5, 0]);
  await me.npc(WYSON); await me.talk("The leaves.", "Will you take 20 coins?");
  assert.deepEqual(has(), [5, 0]);
});

test("Aggie makes each dye in the game's window, for five coins", options, async () => {
  const { enter } = await playWorld({ start: DRAYNOR }), me = await enter("Ann"), { player } = me;
  player.backpack.add(COINS, 9); player.coinPouch.add(COINS, 6);
  for (const [item, amount] of [[BERRIES, 3], [ONION, 2], [WOAD, 2]] as const) player.backpack.add(item, amount);
  const make = async () => { assert.ok(player.screen.isOpen(1370)); await me.send({ type: "resume", component: component("1370:31"), child: NO_CHILD }, 4); };
  await me.onNpc(ONION, AGGIE); await make();
  assert.deepEqual([me.count(Dye.yellow), me.count(ONION)], [1, 0]);
  await me.npc(AGGIE, "Make dyes"); await make();
  await me.npc(AGGIE); await me.talk("What do you make it from, and where is that?", "I would like some dye."); await make();
  assert.deepEqual([me.count(Dye.red), me.count(Dye.blue), me.count(BERRIES), me.count(WOAD)], [1, 1, 0, 0]);
  assert.equal(me.count(COINS) + player.coinPouch.count(COINS), 0);
});

test("wild onions and redberries are there for everyone, run out and grow again", options, async () => {
  const { world, enter, tick } = await playWorld({ start: ONIONS, load: [BUSHES] }), me = await enter("Ann"), { player } = me, plants = () => world.ground.map.near(ONIONS.x, ONIONS.y, 0, 12).filter((l) => l.id === 3366).length, before = plants();
  for (let i = 0; i < 2; i++) await me.loc(3366, "Pick", player, 20);
  assert.deepEqual([me.count(ONION), plants()], [2, before - 2]);
  await tick(60); assert.equal(plants(), before);
  await me.go(BUSHES);
  const bush = { x: 3272, y: 3372, plane: 0 }, stands = () => [23628, 23629, 23630].find((id) => world.locs.find(id, bush));
  const pick = async () => { const id = stands()!, l = world.locs.find(id, bush)!; await me.send({ type: "use_loc", id, x: l.x, y: l.y, level: l.level, shape: l.type, option: 0 }, 8); };
  await pick(); assert.deepEqual([me.count(BERRIES), stands()], [1, 23629]);
  await tick(150); await pick(); assert.deepEqual([me.count(BERRIES), stands()], [2, 23630]);
  await pick(); assert.equal(me.count(BERRIES), 2);
  await tick(120); assert.equal(stands(), 23630, "two minutes count from the last picking");
  await tick(80); assert.equal(stands(), 23628);
  await pick(); await tick(205); assert.equal(stands(), 23628);
});

test("everyone in the village has something to say at every stage", options, async () => {
  const { world, enter, tick } = await playWorld({ start: VILLAGE }), me = await enter("Ann"), { player } = me, quest = world.content.quests.get(137)!;
  const hears = async (id: number, what: RegExp, ...picked: string[]) => { me.heard(); const { x, y, plane } = world.npcs.nearest(id, player)!; await me.go({ x, y, plane }); // some are out of doors
    await me.npc(id); await me.talk(...picked); assert.match(me.heard(), what); };
  await hears(GRUBFOOT, /one day Grubfoot wear red/);
  await hears(BENTNOZE, /wrong about it/, "Talk about something else.");
  for (const id of [4479, 4487]) await hears(id, /Red|Green/);
  quest.start(player); await hears(WARTFACE, /crates.*witch in Draynor/s, "How do I come by orange armour?", "Where is goblin mail to be had?", "Where does dye come from?", ENOUGH);
  quest.advance(player, 2); await tick(); await hears(GRUBFOOT, /not like orange/); await hears(WARTFACE, /human can do that/, "And where is blue armour to be found?", ENOUGH);
  quest.advance(player, 3); await tick(); await hears(GRUBFOOT, /not like blue/); await hears(WARTFACE, /nobody dyed/, "Who has any brown armour?", ENOUGH);
  quest.finish(player); await tick(); player.closeModals(); await hears(GRUBFOOT, /old armour back/); await hears(WARTFACE, /light brown/);
});

test("the generals' door opens, closes by itself, and shuts nobody up in the corner for good", options, async () => {
  const { world, enter, tick } = await playWorld({ start: { x: 2957, y: 3510, plane: 0 } }), me = await enter("Ann"), at = (id: number) => world.ground.map.near(2957, 3511, 0, 2).some((l) => l.id === id);
  const eastward = () => world.ground.map.canStep(2958, 3512, 0, DIRECTIONS.findIndex(([x, y]) => x === 1 && y === 0));
  await me.loc(77972, "Open");
  assert.deepEqual([at(77971), at(77972), eastward()], [true, false, false]);
  await me.loc(77971, "Close");
  assert.deepEqual([at(77971), at(77972), eastward()], [false, true, true]);
  await me.loc(77972, "Open");
  assert.deepEqual([at(77968), at(77972)], [true, false]);
  await tick(22);
  assert.deepEqual([at(77969), at(77972), at(77971), eastward()], [true, true, false, true]);
});
