// The talents of Necromancy and the window of the Well of Souls (skipped without the local mirror).
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidePanels } from "../src/content/guidePanel.ts";
import { addTalentXp, openWell, wellOfSouls } from "../src/content/skills/wellOfSouls.ts";
import { hasTalent, pointsOf, talentTree, unlockTalent } from "../src/talents.ts";
import { seeded } from "./hostile.ts";
import { island, of, options } from "./island.ts";

const NODES = "1222:27", UNLOCK = "1222:54", CONFIRM = "1222:74", WINDOW = 1222, BOX = 955;
const POINTS = 11089, PROGRESS = 11090, SOULS = 53627, RUNE_MYTHOS = 53546, WARLOCK = 53555, SENNTISTEN = 11105, QUEST = 53549;
const SKELETON = 7607, COMMAND_SKELETON = 7608, GHOST = 7611, THREADS = 7620, PACTS = [7624, 7625, 7626];

async function begin() {
  const game = await island((content) => { guidePanels(content); wellOfSouls(content); }), me = await game.join("Ann"), { player } = me;
  const level = (to: number) => { player.skills.addXp("necromancy", [0, 0, 83, 174][to] ?? 200_000_000); };
  me.news();
  return { ...game, me, player, level, all: talentTree(game.world.data).tiers.flatMap((t) => t.talents) };
}
/** Everything that any talent asks for, but the points. */
function worthy({ player, level }: Awaited<ReturnType<typeof begin>>) {
  level(99);
  for (const [varbit, value] of [[SOULS, 35000], [RUNE_MYTHOS, 30], [WARLOCK, 31], [SENNTISTEN, 90]]) player.vars.setBit(varbit, value);
}

test("the tree is the cache's, with what each tier and talent asks for out of the game's scripts", options, async () => {
  const { world } = await begin(), { tiers, most, name } = talentTree(world.data), talents = tiers.flatMap((t) => t.talents);
  assert.deepEqual([name, tiers.length, talents.length, most], ["Well of Souls", 7, 21, 21]);
  // as the wiki's "Talents" has them
  const of = (asks: readonly object[], key: string) => asks.flatMap((ask) => (key in ask ? [(ask as Record<string, number>)[key]] : []));
  assert.deepEqual(tiers.map((t) => of(t.asks, "level")[0]), [1, 20, 40, 60, 70, 80, 90]);
  assert.deepEqual(tiers.map((t) => t.asks.flatMap((ask) => ("varbit" in ask && ask.varbit === SOULS ? [ask.least] : []))[0]), [undefined, 50, 400, 2000, 4500, 8500, 35000]);
  assert.deepEqual(tiers.slice(1).map((t) => of(t.asks, "tier")), tiers.slice(0, -1).map((t) => [t.row]), "one of the tier before");
  assert.equal(talents.filter((t) => of(t.asks, "talent").length).length, 8, "those that better an earlier one");
  assert.ok(talents.every((t) => t.unlocks && t.cost === 1), "each has a variable to be remembered by");
  assert.equal(new Set(talents.map((t) => `${t.unlocks!.varbit} ${t.unlocks!.least}`)).size, talents.length);
});

test("the first point comes at 80 XP and the next at 2,000, each from 0, and is told of", options, async () => {
  const { me, player, tick } = await begin();
  assert.equal(addTalentXp(player, 400), false);
  assert.deepEqual([player.vars.get(PROGRESS), player.vars.get(POINTS)], [400, 0]);
  assert.deepEqual(of(me.news(), "message"), []);
  assert.equal(addTalentXp(player, 400), true);
  assert.deepEqual([player.vars.get(PROGRESS), player.vars.get(POINTS), pointsOf(player).needed], [0, 1, 20000]);
  await tick();
  const news = me.news();
  assert.deepEqual(of(news, "message").map((m) => m.text), ["<col=00FF00>Talent Tree (Well of Souls) - You have gained 1 talent point!</col>"]);
  assert.deepEqual(of(news, "script").find((s) => s.id === 14708)?.args.slice(0, 5), [-1, 31309, -1, "Talent Tree", "Well of Souls"]);
  for (const xp of [-5, 0, 0.9]) assert.equal(addTalentXp(player, xp), false);
  assert.equal(player.vars.get(PROGRESS), 0);
  player.vars.set(POINTS, 21); me.news();
  assert.ok(addTalentXp(player, 8_820_000));
  assert.deepEqual([of(me.news(), "message"), pointsOf(player).available], [[], 21], "one beyond the last is counted but not told of, and can't be spent");
});

test("the window opens with the numbers, and the first talent is unlocked by choosing and confirming it", options, async () => {
  const { me, player, level } = await begin();
  addTalentXp(player, 800); level(2); me.news();
  openWell(player);
  const opened = me.news();
  assert.deepEqual(of(opened, "if_open").map((p) => [p.parent, p.group, p.modal]), [[(1477 << 16) | 772, WINDOW, true]]);
  assert.deepEqual(of(opened, "script").find((s) => s.id === 17733)?.args, [7599, -1, -1, 0, 20000, 1, 1, 21]);
  assert.deepEqual(of(opened, "if_events").map((e) => [e.from, e.to]), [[0, 6], [4096, 4102], [4352, 4358], [4608, 4614], [4864, 4870], [5120, 5126], [5376, 5382]]);
  await me.click(CONFIRM); // nothing is chosen
  assert.equal(player.vars.get(POINTS), 1);
  await me.click(NODES, { child: 1 });
  assert.deepEqual([player.vars.get(11092), player.vars.get(11093)], [0, 0]);
  await me.click(UNLOCK);
  assert.equal(hasTalent(player, SKELETON), false, "it asks first");
  me.news();
  await me.click(CONFIRM);
  assert.deepEqual([player.vars.get(POINTS), hasTalent(player, SKELETON), player.vars.bit(53571)], [65537, true, 1]);
  const news = me.news();
  assert.ok(of(news, "script").some((s) => s.id === 7774 && s.args[0] === "You unlock the talent: Conjure Skeleton Warrior"));
  assert.deepEqual([player.screen.isOpen(BOX), player.vars.get(8745), player.vars.get(8746)], [true, 7732, 7733], "the box about the ability");
  player.vars.set(POINTS, 65538); // another point
  await me.click(CONFIRM);
  assert.equal(player.vars.get(POINTS), 65538, "not twice");
  await me.click("1222:29");
  assert.equal(player.screen.isOpen(WINDOW), false);
});

test("a node of a later tier is chosen by its number, and a wrong one not at all", options, async () => {
  const { me, player } = await begin(), chosen = () => [player.vars.get(11092), player.vars.get(11093)];
  openWell(player);
  for (const [child, tier, node] of [[4097, 1, 0], [5121, 5, 0], [5125, 5, 4], [5378, 6, 1]]) { await me.click(NODES, { child }); assert.deepEqual(chosen(), [tier, node]); }
  for (const child of [undefined, 0, 2, 4096, 4098, 5126, 5379, 5633, 60000]) { await me.click(NODES, { child }); assert.deepEqual(chosen(), [6, 1], `${child}`); }
});

test("a talent needs the level, the souls, the quest, one of the tier before and the one that it betters", options, async () => {
  const game = await begin(), { player } = game, { vars } = player, refused = (row: number, why: string) => { const before = JSON.stringify(vars.saved); assert.equal(unlockTalent(player, row), false, why); assert.equal(JSON.stringify(vars.saved), before); };
  vars.set(POINTS, 21);
  refused(SKELETON, "level 2");
  worthy(game);
  for (const row of [COMMAND_SKELETON, GHOST]) refused(row, "nothing of the tier before");
  refused(7616, "in no tier"); refused(1, "no talent");
  assert.ok(unlockTalent(player, SKELETON));
  vars.setBit(SOULS, 49); refused(COMMAND_SKELETON, "50 souls");
  vars.setBit(SOULS, 35000); assert.ok(unlockTalent(player, COMMAND_SKELETON));
  vars.setBit(RUNE_MYTHOS, 29); refused(THREADS, "Rune Mythos");
  vars.setBit(RUNE_MYTHOS, 30); assert.ok(unlockTalent(player, THREADS));
  refused(PACTS[1], "the first pact"); refused(7612, "the ghost itself");
  for (const [i, row] of PACTS.entries()) { assert.ok(unlockTalent(player, row)); assert.equal(vars.bit(53587), i + 1); }
  assert.deepEqual(PACTS.map((row) => hasTalent(player, row)), [true, true, true]);
  vars.set(POINTS, (6 << 16) | 6); refused(GHOST, "no points");
});

test("21 points are enough for all, and random clicks take no more than there are", options, async (t) => {
  const errors: unknown[] = []; t.mock.method(console, "error", (e: unknown) => { errors.push(e); });
  const game = await begin(), { player, me, all } = game, random = seeded(4), pick = (n: number) => Math.floor(random() * n);
  worthy(game); player.vars.set(POINTS, 25); // more than one can spend
  for (let i = 0; i < 600; i++) {
    const buttons = [NODES, NODES, NODES, UNLOCK, CONFIRM, CONFIRM] as const;
    if (!player.screen.isOpen(WINDOW)) openWell(player);
    await me.click(i % 97 ? buttons[pick(buttons.length)] : "1222:29", { child: random() < 0.9 ? (pick(7) ? 4096 + pick(6) * 256 : 0) + pick(7) : pick(65536), option: 1 });
    const spent = player.vars.bit(53598);
    assert.equal(spent, all.filter(({ row }) => hasTalent(player, row)).length);
    assert.ok(spent <= 21 && pointsOf(player).available === 21 - spent);
  }
  for (let round = 0; round < 7; round++) for (const { row } of all) unlockTalent(player, row);
  assert.deepEqual([player.vars.bit(53598), all.every(({ row }) => hasTalent(player, row)), pointsOf(player).available, errors], [21, true, 0, []]);
});

test("nothing is unlocked while the well is only to be looked at, or is closed", options, async () => {
  const { me, player, level } = await begin();
  addTalentXp(player, 800); level(2);
  openWell(player, { locked: true });
  await me.click(NODES, { child: 1 }); await me.click(CONFIRM);
  assert.equal(hasTalent(player, SKELETON), false);
  player.closeModals();
  await me.click(CONFIRM);
  assert.equal(hasTalent(player, SKELETON), false);
  openWell(player); openWell(player, { locked: true }); openWell(player);
  await me.click(NODES, { child: 1 }); await me.click(CONFIRM);
  assert.equal(hasTalent(player, SKELETON), true);
});

test("fights with Necromancy count once the quest is done, other styles never", options, async () => {
  const { player, content, world } = await begin(), quest = world.data.quests.find((q) => q.name === "Necromancy!")!;
  content.emit("fightXp", player, "necromancy", 40);
  assert.equal(player.vars.get(PROGRESS), 0);
  player.vars.setBit(QUEST, quest.progress[0].done);
  content.emit("fightXp", player, "melee", 40);
  assert.equal(player.vars.get(PROGRESS), 0);
  content.emit("fightXp", player, "necromancy", 40);
  assert.equal(player.vars.get(PROGRESS), 400);
});

test("the well is used from four tiles away, as in the recording", options, async () => {
  const { world, me, player, tick } = await begin();
  await world.ground.loadAround(1038, 1780);
  player.moveTo({ x: 1038, y: 1778, plane: 1 }); await tick();
  const well = world.ground.map.near(1038, 1787, 1, 2).find((l) => l.id === 127273)!;
  await me.send({ type: "use_loc", id: well.id, x: well.x, y: well.y, level: well.level, shape: well.type, option: 0 });
  await tick(5);
  assert.deepEqual([player.y, player.screen.isOpen(WINDOW)], [1782, true]);
});

test("points and talents are kept", options, async () => {
  const { player, level } = await begin(), other = (await begin()).player;
  addTalentXp(player, 800); level(2); unlockTalent(player, SKELETON); addTalentXp(player, 123);
  other.restore(JSON.parse(JSON.stringify(player.saved)));
  assert.deepEqual([other.vars.get(POINTS), other.vars.get(PROGRESS), hasTalent(other, SKELETON)], [65537, 123, true]);
});
