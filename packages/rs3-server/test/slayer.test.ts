import { test } from "node:test";
import assert from "node:assert/strict";
import { poolOf, slayer } from "../src/content/skills/slayer.ts";
import { HERE, island, options } from "./island.ts";

const JACQUELYN = 27734, COW = 81, CHICKEN = 41, GOBLINS = 50436, COWS = 50445;

async function hunter(roll = 0) {
  const world = await island(slayer, { random: () => roll }), me = await world.join("Ann"), master = world.world.npcs.spawn({ id: JACQUELYN, ...HERE });
  return { ...world, ...me, ask: () => world.world.use("npc", me.player, JACQUELYN, "Get task", master), kill: (id: number) => world.content.emit("npcDeath", me.player, world.world.npcs.spawn({ id, ...HERE }), true) };
}

test("a master gives what a player's levels and quests allow", options, async () => {
  const { player } = await hunter(), names = () => poolOf(player, JACQUELYN).map((t) => t.name);
  assert.deepEqual(names(), ["Goblins", "Spiders", "Birds", "Frogs", "Cows", "Rats"]);
  assert.equal(poolOf(player, JACQUELYN).reduce((sum, t) => sum + t.weight, 0), 70);
  const best = 10_000_000;
  player.skills.load({ xp: { attack: best, strength: best, defence: best, constitution: best, slayer: 50_000 }, shifts: {} });
  assert.deepEqual(names(), ["Goblins", "Spiders", "Birds", "Frogs", "Cave slimes", "Cave bugs", "Cows", "Rats"]);
});

test("only kills of the task's kind count; a finished one makes way for the next, and it is all saved", options, async () => {
  const { player, ask, kill } = await hunter(0), { counters } = player;
  ask();
  assert.deepEqual([counters.get("slayer task"), counters.get("slayer left")], [GOBLINS, 15]);
  ask();
  kill(COW);
  assert.equal(counters.get("slayer left"), 15, "asking again keeps the task");
  counters.set("slayer task", COWS); counters.set("slayer left", 2); counters.set("slayer streak", 9);
  kill(CHICKEN); kill(COW);
  assert.deepEqual([counters.get("slayer left"), player.skills.xpIn("slayer"), player.saved.counters?.["slayer left"]], [1, 19.4, 1]);
  kill(COW); kill(COW);
  assert.deepEqual([counters.get("slayer left"), counters.get("slayer streak"), counters.get("slayer points"), player.skills.xpIn("slayer")], [0, 10, 2, 38.8]);
});
