import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { beginnerChance, rollDrops, type DropContext, type DropRow } from "../src/drops.ts";
const doc = JSON.parse(fs.readFileSync(new URL("../../../data/rs3/wiki/drops.json", import.meta.url), "utf8"));
doc.definitions = Object.fromEntries(doc.records.map((r: any) => [r.page, r]));
const context = (): DropContext => ({ totalLevel: 40, owns: () => false, received: () => false, receivedNow: () => {} });
const rows = (id: number): DropRow[] => doc.npcs[id].rows.map((i: number) => doc.definitions[doc.npcs[id].page].rows[i]);
test("each active drop table fits in one roll, all mappings resolve, unsupported rows are explicit", () => {
  for (const npc of Object.values(doc.npcs) as any[]) {
    const groups = new Map<string, number>();
    for (const i of npc.rows) {
      const r: DropRow = doc.definitions[npc.page].rows[i]; assert.ok(r);
      if (r.condition || r.unresolved) continue;
      assert.ok(r.item !== undefined || r.name === "Nothing", r.name);
      assert.ok(r.chance! >= 0 && r.chance! <= 1, r.name);
      assert.ok(Number.isInteger(r.least) && r.least > 0 && r.most >= r.least);
      if (r.table !== "always" && !r.beginner) groups.set(r.table, (groups.get(r.table) ?? 0) + r.chance!);
    }
    for (const [table, mass] of groups) assert.ok(mass <= 1 + 1e-10, `${npc.page} ${table}: ${mass}`);
  }
});
test("cows always supply bones, hides and beef; chicken has one feather roll and a separate cornucopia roll", () => {
  const cow = rollDrops(rows(81), context(), () => 0.99);
  for (const id of [526, 1739, 2132]) assert.ok(cow.some((r) => r.id === id));
  for (const [roll, amount] of [[0, 5], [0.5, 15], [0.75, 0]]) {
    const chicken = rollDrops(rows(41), context(), () => roll);
    assert.equal(chicken.filter((r) => r.id === 314).length, amount ? 1 : 0);
    assert.equal(chicken.find((r) => r.id === 314)?.amount ?? 0, amount);
    assert.ok(chicken.some((r) => r.id === 526) && chicken.some((r) => r.id === 2138));
  }
});
test("beginner weapons use total level, prior drops, and ownership of the other weapon", () => {
  for (const [level, chance] of [[75, 1], [76, 1 / 2], [100, 1 / 2], [101, 1 / 3], [2576, 1 / 101], [2600, 1 / 101], [2601, 0]]) assert.equal(beginnerChance(level, false, false), chance);
  assert.equal(beginnerChance(126, false, true), 1 / 2);
  assert.equal(beginnerChance(40, true, false), 1 / 200);
  assert.equal(beginnerChance(40, true, true), 1 / 100);
  const received = new Set<number>(), c = context(); c.received = (id) => received.has(id); c.receivedNow = (id) => { received.add(id); };
  rollDrops(rows(81), c, () => 0.9); assert.deepEqual([...received].sort(), [1381, 19830]);
  assert.ok(!rollDrops(rows(81), c, () => 0.9).some((r) => r.id === 1381 || r.id === 19830));
});
test("the recorded goblin's bones, staff of air and fifteen mind runes are possible together", () => {
  const r = rows(11240), main = r.filter((r) => r.table === "main" && !r.condition && !r.unresolved);
  const mind = main.findIndex((r) => r.item === 558), target = main.slice(0, mind).reduce((sum, r) => sum + r.chance!, 0) + main[mind].chance! / 2;
  const draws = [0, 0, 0, target, (15 - main[mind].least + 0.5) / (main[mind].most - main[mind].least + 1)];
  // Isolate main + always + beginner: other independently rolled tables cannot prevent this result.
  const picked = rollDrops(r.filter((r) => ["main", "always", "beginner:Staff of air"].includes(r.table)), context(), () => draws.shift()!);
  assert.ok(picked.some((r) => r.id === 526) && picked.some((r) => r.id === 1381));
  assert.deepEqual(picked.find((r) => r.id === 558), { id: 558, amount: 15 });
});
