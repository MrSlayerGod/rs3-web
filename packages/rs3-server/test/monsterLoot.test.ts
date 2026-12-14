import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { island, options } from "./island.ts";
import { loot } from "../src/combat/loot.ts";
const doc = JSON.parse(fs.readFileSync(new URL("../../../data/rs3/wiki/drops.json", import.meta.url), "utf8"));
doc.definitions = Object.fromEntries(doc.records.map((r: any) => [r.page, r]));
test("every identified drop matches its cache item name; every NPC identity matches the cache", options, async () => {
  const { world } = await island(() => {});
  for (const def of Object.values(doc.definitions) as any[]) for (const r of def.rows) if (r.item !== undefined) assert.equal(world.data.item(r.item)?.name.toLowerCase(), r.name.toLowerCase(), `${r.item}: ${r.name}`);
  for (const [id, npc] of Object.entries(doc.npcs) as [string, any][]) assert.equal(world.data.npc(Number(id))?.name, npc.name);
});
test("fallback loot persists beginner history, and fighter/drop overrides suppress fallback", options, async () => {
  for (const mode of ["default", "fighter", "drop"] as const) {
    const { world, join, tick } = await island((game) => {
      if (mode === "fighter") game.fighter(81, { drops: [] });
      if (mode === "drop") game.drop(81, { item: 995, amount: 7 });
    }, { npcs: [{ id: 81, x: 3256, y: 3224, plane: 0 }], random: () => 0.99, monsters: () => ({ lp: 100, xp: 5 }) });
    const { player } = await join("Loot test", { x: 3255, y: 3224, plane: 0 });
    const cow = world.npcs.all.find((n) => n.type === 81)!;
    world.combat["hits"].hurt(player, cow, { style: "melee", damage: 100, critical: false }); await tick(4);
    const ids = world.groundItems.all.map((r) => r.id);
    if (mode === "fighter") assert.deepEqual(ids, []);
    else if (mode === "drop") assert.deepEqual(ids, [995]);
    else {
      for (const id of [526, 1739, 2132, 19830, 1381]) assert.ok(ids.includes(id));
      assert.equal(player.saved.counters?.["beginner-drop:1381"], 1);
      assert.ok(!loot(81, player, () => 0.99).some((r) => r.id === 1381));
    }
  }
});
