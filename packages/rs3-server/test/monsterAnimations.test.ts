import { test } from "node:test";
import assert from "node:assert/strict";
import { monsterAnimation, attack } from "../src/combat/monsters.ts";
import { island, options, of } from "./island.ts";
test("derived families reproduce both recorded families, and explicit animations always win", () => {
  assert.deepEqual(["attack", "flinch", "death"].map((r) => monsterAnimation(11240, r as "attack")), [6184, 6183, 6182]);
  assert.deepEqual(["attack", "flinch", "death"].map((r) => monsterAnimation(20500, r as "attack")), [33928, 33923, 33929]);
  assert.equal(monsterAnimation(81, "attack", 123), 123);
  assert.equal(monsterAnimation(81, "death", -1), -1);
  assert.equal(monsterAnimation(6113, "attack"), 36765, "cache has bird_duck_attack; critic output showed only the first two special candidates");
  assert.deepEqual(["attack", "flinch", "death"].map((r) => monsterAnimation(41, r as "attack")), [3701, 3816, 3806], "bas 3206 standVariants ties chicken_update_ready_variation to this family");
});
test("a cow with no fighter definition sends its attack, flinch and death animations", options, async () => {
  const { world, join, tick } = await island(() => {}, { npcs: [{ id: 81, x: 3256, y: 3224, plane: 0 }], monsters: () => ({ lp: 100, xp: 5 }) });
  await world.ground.loadAround(3256, 3224);
  const { player, news } = await join("Animation test", { x: 3255, y: 3224, plane: 0 });
  await tick(); news(); const npc = world.npcs.all.find((n) => n.type === 81)!;
  npc.moveTo({ x: 3256, y: 3224, plane: 0 });
  assert.ok(attack(npc, player, world, world.combat["hits"])); await tick();
  assert.ok(of(news(), "animate").some((p) => p.who.npc && p.animation === 32198));
  world.combat["hits"].hurt(player, npc, { style: "melee", damage: 1, critical: false }); await tick();
  assert.ok(of(news(), "animate").some((p) => p.who.npc && p.animation === 32201));
  world.combat["hits"].hurt(player, npc, { style: "melee", damage: 100, critical: false }); await tick();
  assert.ok(of(news(), "animate").some((p) => p.who.npc && p.animation === 32199));
});
