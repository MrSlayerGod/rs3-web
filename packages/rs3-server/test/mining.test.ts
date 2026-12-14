// Mining by the ordinary rules, away from the tutorial: rocks of the game put down beside the player, with chosen rolls.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { xpForLevel } from "../../rs3-mechanics/src/xp.ts";
import { metal } from "../src/content/skills/metal.ts";
import { progressOf } from "../src/content/skills/mining.ts";
import { oresOf, pickaxeOf, ROCKS, rockNamed } from "../src/content/skills/miningRocks.ts";
import { glowsFor } from "../src/content/skills/rockertunities.ts";
import type { Player } from "../src/player.ts";
import { savesIn } from "../src/saves.ts";
import type { Skill } from "../src/skills.ts";
import { island, MINE, of, options } from "./island.ts";

const BRONZE = 1265, RUNE = 45548, ELDER = 45642, PRIMAL = 57391, TIN = 438, COAL = 453, SPIRIT = 44804, BOX = 44779, STEEL_BOX = 44783, KNIFE = 946;
const NEVER = 0.999;
const reach = (player: Player, skill: Skill, level: number) => player.skills.addXp(skill, xpForLevel(level) - player.skills.xpIn(skill));

/** A world in which every roll is the next of a list, and then `usual`. */
async function quarry(usual = NEVER, more: Parameters<typeof island>[1] = {}) {
  const rolls: number[] = [], dice = { usual, rolls }, w = await island(metal, { random: () => rolls.shift() ?? dice.usual, ...more });
  const enter = async (name: string, pickaxe: number | null = BRONZE) => {
    const me = await w.join(name, MINE);
    if (pickaxe && !me.player.backpack.has(pickaxe)) me.player.backpack.add(pickaxe);
    return { ...me, mine: (loc: ReturnType<typeof w.world.locs.add>) => w.world.use("loc", me.player, loc.id, "Mine", loc) };
  };
  return { ...w, dice, enter, rock: (id: number, dx = 1, dy = 0) => w.world.locs.add({ id, x: MINE.x + dx, y: MINE.y + dy, plane: MINE.plane }) };
}
/** The roll that makes a bronze pickaxe do 3 to 7. */
const pick = (damage: number) => (damage - 3) / 5 + 0.01;
const CRITICAL = 0, ANY = 0;

test("T478 to T504: the recorded swings on tin give the recorded progress, experience, marks and ores", options, async () => {
  const { dice, tick, enter, rock } = await quarry(), { player, mine, news } = await enter("Ann"), near = rock(113029), other = rock(113030, 0, 1), tin = rockNamed("tin");
  const seen = () => { const packets = news(); return { won: progressOf(player, tin), xp: Math.floor(player.skills.xpIn("mining")), marks: of(packets, "hit").map((h) => h.mark), bar: of(packets, "bar").filter((b) => b.bar === 13).at(-1)?.to }; };
  news();
  mine(near);
  assert.equal(of(news(), "animate").at(-1)?.animation, 32540, "at once");
  dice.rolls.push(pick(7), CRITICAL, ANY, ANY);
  await tick(1);
  assert.deepEqual(of(news(), "animate").map((a) => a.animation), [32540], "a tick before the swing");
  await tick(1);
  assert.deepEqual(seen(), { won: 13, xp: 3, marks: [243], bar: 82 });
  assert.ok(glowsFor(player, other));
  dice.rolls.push(pick(7), NEVER);
  await tick(4);
  assert.deepEqual(seen(), { won: 21, xp: 5, marks: [], bar: 133 });
  await tick(2);
  mine(other); // T486: the recorded player went there in time for the next swing
  dice.rolls.push(pick(3), CRITICAL, ANY, ANY);
  await tick(2);
  assert.deepEqual(seen(), { won: 21, xp: 17, marks: [239, 243], bar: 255 }, "44 damage, of which 40 count; experience for all of it");
  assert.equal(player.backpack.count(TIN), 1);
  for (const [roll, won, xp] of [[3, 25, 18], [6, 32, 19], [6, 39, 21]]) {
    dice.rolls.push(pick(roll), NEVER);
    await tick(4);
    assert.deepEqual([progressOf(player, tin), Math.floor(player.skills.xpIn("mining"))], [won, xp]);
  }
  dice.rolls.push(pick(6), NEVER);
  await tick(4);
  assert.deepEqual([progressOf(player, tin), player.backpack.count(TIN), player.vars.bit(43191)], [6, 2, 2], "what is over stays, and both count as mined");
});

test("progress belongs to the player and the kind of rock, and is there again after a visit", options, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-players-"));
  try {
    const { world, tick, enter, rock } = await quarry(NEVER, { saves: savesIn(dir) }), ann = await enter("Ann"), bob = await enter("Bob"), tin = rock(113029), copper = rock(113026, 0, 1), blurite = rockNamed("blurite");
    ann.mine(tin);
    await tick(4);
    ann.mine(copper); bob.mine(copper);
    await tick(6);
    const won = (p: Player) => ["tin", "copper"].map((name) => progressOf(p, rockNamed(name)));
    assert.deepEqual([won(ann.player), won(bob.player)], [[8, 16], [0, 16]]);
    ann.player.counters.set("mining blurite", 12); // a rock the game has no variable for
    world.leave(ann.session);
    await tick(2);
    const back = await enter("Ann");
    assert.deepEqual([won(back.player), progressOf(back.player, blurite)], [[8, 16], 12]);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

test("who may mine what: level, pickaxe, room, and staying there", options, async () => {
  const { tick, enter, rock } = await quarry(), { player, mine, news } = await enter("Ann"), iron = rock(113038), tin = rock(113029, 0, 1);
  const said = () => of(news(), "message").map((m) => m.text).join("|");
  mine(iron);
  assert.match(said(), /Mining level of 10/);
  reach(player, "mining", 10);
  mine(iron);
  await tick(2);
  assert.match(said(), /reduced rates/);
  assert.equal(progressOf(player, rockNamed("iron")), 10 + 7 - 5, "level and pickaxe, less what the rock is harder than the pickaxe");
  player.moveTo({ ...MINE, x: MINE.x - 5 });
  await tick(8);
  assert.equal(progressOf(player, rockNamed("iron")), 12, "gone from the rock");
  player.moveTo(MINE);
  player.backpack.add(COAL, 27);
  mine(tin);
  await tick(0); // what went on before ends first
  assert.match(said(), /too full/);
  player.backpack.clear();
  mine(tin);
  await tick(0);
  assert.match(said(), /need a pickaxe/);
});

test("a glowing rock goes out when the player walks away or mines something else, and comes back only after a rest", options, async () => {
  const { dice, tick, enter, rock } = await quarry(0.5), { player, mine } = await enter("Ann"), a = rock(113029), b = rock(113030, 0, 1), copper = rock(113026, -1, 0);
  mine(a);
  await tick(2);
  assert.ok(glowsFor(player, b) && !glowsFor(player, a));
  await tick(2);
  mine(copper);
  await tick(0); // what went on before ends first
  assert.ok(!glowsFor(player, b));
  mine(a);
  await tick(2);
  assert.ok(glowsFor(player, b));
  await tick(2);
  mine(b);
  await tick(2); // used; 50 ticks of rest
  await tick(48);
  assert.ok(!glowsFor(player, a));
  await tick(4);
  assert.ok(glowsFor(player, a));
  dice.usual = NEVER;
  player.moveTo({ ...MINE, x: MINE.x - 20 });
  player.world.content.emit("walk", player);
  assert.ok(!glowsFor(player, a));
});

test("stamina from level 15: full when a rock is clicked, ten less each swing, and then slow", options, async () => {
  const { tick, enter, rock } = await quarry(), { player, mine, news } = await enter("Ann", RUNE), coal = rock(113041), kind = rockNamed("coal");
  reach(player, "mining", 50);
  mine(coal);
  await tick(0); // what went on before ends first
  const most = player.vars.bit(43187), wins: number[] = [];
  assert.equal(most, 71, "70 from level 46, and the Agility level");
  news();
  let before = 0, xp = player.skills.xpIn("mining");
  await tick(2);
  for (let i = 0; i < 9; i++) { const now = progressOf(player, kind); wins.push((now - before + kind.durability) % kind.durability); before = now; await tick(4); }
  // 50 + 75; tenths are kept for experience only
  assert.deepEqual(wins.slice(0, 2), [125, 112]);
  assert.equal(wins[8], 25, "a fifth, once there is none left");
  assert.ok(of(news(), "animate").some((a) => a.animation === 32567), "and the player looks tired");
  assert.ok(player.skills.xpIn("mining") > xp);
  mine(coal);
  await tick(0);
  assert.equal(player.vars.bit(43187), most);
});

test("double ores, geodes and stone spirits; only ore boxes that are filled by hand take ores", options, async () => {
  const { dice, tick, enter, rock } = await quarry(), { player, mine } = await enter("Ann", ELDER), { backpack } = player, coal = rock(113041);
  reach(player, "mining", 99);
  backpack.add(SPIRIT, 5);
  mine(coal);
  // pickaxe, critical, no rock nearby, which coal, twice, sound, geode
  dice.rolls.push(0.5, NEVER, 0, 0, 0, 0, 0);
  await tick(2);
  assert.deepEqual([backpack.count(COAL), backpack.count(SPIRIT), backpack.count(44816)], [3, 4, 1]);
  backpack.add(KNIFE, backpack.free - 2);
  dice.rolls.push(0.5, NEVER, 0, 0, 0, 0, NEVER);
  await tick(4);
  assert.deepEqual([backpack.count(COAL), backpack.count(SPIRIT)], [5, 4], "a spirit stays when there is no room for its ore");
  backpack.remove(KNIFE, 28); backpack.remove(COAL, 2);
  player.interrupt();
  backpack.add(STEEL_BOX);
  const fill = () => player.world.use("item", player, STEEL_BOX, "Fill", { id: STEEL_BOX, amount: 1, slot: backpack.slots.findIndex((s) => s?.id === STEEL_BOX) });
  fill();
  await tick();
  assert.deepEqual([backpack.count(COAL), player.vars.bit(43194), player.vars.bit(43195)], [0, 3, 2]);
  player.vars.setBit(43194, 119);
  backpack.add(COAL, 4); fill();
  await tick();
  assert.deepEqual([backpack.count(COAL), player.vars.bit(43194)], [3, 120], "100, and 20 more from level 29");
  backpack.add(447, 1); fill();
  await tick();
  assert.equal(backpack.count(447), 1, "mithril takes a better box");
  backpack.add(BOX); fill();
  await tick();
  assert.equal(player.vars.bit(43194), 120, "nobody can hold two");
});

test("essence, gems and concentrated rocks give what their rows in the cache say", options, async () => {
  const { dice, tick, enter, rock } = await quarry(), { player, mine } = await enter("Ann", ELDER), { backpack } = player;
  const one = async (id: number, rolls: number[]) => { const loc = rock(id); dice.rolls.splice(0, Infinity, ...rolls); backpack.clear(); backpack.add(ELDER); mine(loc); await tick(2); player.interrupt(); await tick(2); player.world.locs.replace(loc, null); return backpack.items.filter((i) => i.id !== ELDER).map((i) => i.id); };
  assert.deepEqual(await one(2491, []), [], "a beginner can't swing an elder rune pickaxe");
  reach(player, "mining", 99);
  player.vars.setBit(43173, 1299);
  assert.deepEqual(await one(2491, []), [7936, 7936, 7936, 7936], "pure essence from level 30");
  assert.deepEqual([await one(113074, [0.5, NEVER, 0.05]), (player.vars.setBit(43173, 1299), await one(113074, [0.5, NEVER, 0.95]))], [[1621], [1631]], "an emerald for the first tenth, a dragonstone for the last");
  player.vars.setBit(43178, 499);
  assert.deepEqual(await one(113009, []), [COAL, COAL, COAL, COAL, COAL]);
  player.vars.setBit(43178, 499);
  assert.deepEqual(await one(113009, [0.5, NEVER, ANY, ANY, ANY, 0.09, NEVER]), [COAL, COAL, COAL, COAL, COAL, 44817], "and an igneous geode in a tenth of cases, as coal");
});

test("every rock has a row with ores in the cache, and every pickaxe its numbers", options, async () => {
  const { data } = (await island()).world;
  for (const rock of ROCKS) {
    const ores = oresOf(data, rock);
    assert.ok(ores.length && ores.every((o) => data.item(o.item)?.name && o.level >= 1 && o.weight > 0), rock.rock);
    if (rock.progress) { const { from, to } = data.varbit(rock.progress)!; assert.ok(2 ** (to - from + 1) >= rock.durability, `${rock.rock} fits its variable`); }
  }
  assert.deepEqual([BRONZE, 1267, RUNE, 15259, PRIMAL, 57195].map((id) => pickaxeOf(data, data.item(id)!)), [
    { least: 3, most: 7, penetration: 0 }, { least: 5, most: 15, penetration: 5 }, { least: 25, most: 75, penetration: 75 }, { least: 33, most: 93, penetration: 105 }, { least: 50, most: 150, penetration: 275 }, { least: 55, most: 160, penetration: 275 },
  ]);
});

test("geodes are opened one a click or all in turn, and an ore box is emptied at the bank", options, async () => {
  const SEDIMENTARY = 44816, IGNEOUS = 44817, SHARDS = 12183, DRAGONSTONE = 1631, { dice, tick, enter, world } = await quarry(), { player } = await enter("Ann"), { backpack, bank, vars } = player;
  const use = (id: number, name: string) => world.use("item", player, id, name, { id, amount: 1, slot: backpack.slots.findIndex((s) => s?.id === id) });
  backpack.add(SEDIMENTARY, 3); backpack.add(IGNEOUS, 1);
  dice.rolls.push(0, 0, 0.99, 0);
  use(SEDIMENTARY, "Open");
  assert.deepEqual([backpack.count(SHARDS), backpack.count(SEDIMENTARY)], [1, 2]);
  await tick(0); // what went on before ends first
  use(IGNEOUS, "Open");
  assert.deepEqual([backpack.count(DRAGONSTONE), backpack.count(IGNEOUS)], [1, 0]);
  await tick(0);
  use(SEDIMENTARY, "Open-all");
  await tick(3);
  assert.equal(backpack.count(SEDIMENTARY), 0);

  backpack.add(BOX); backpack.add(TIN, 5);
  use(BOX, "Fill");
  await tick(0);
  use(BOX, "Empty - ore");
  await tick(0);
  assert.deepEqual([backpack.count(TIN), bank.count(TIN), vars.bit(43190)], [0, 5, 0]);
});
