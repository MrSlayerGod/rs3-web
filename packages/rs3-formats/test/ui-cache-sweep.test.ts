import type { TestContext } from "node:test";
import { test } from "../../../cache-service/test/whole.ts";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { splitArchive } from "../src/archive.ts";
import { decodeAchievementType } from "../src/achievementType.ts";
import { decodeFontMetrics, FONT_METRICS_INDEX, LEGACY_FONT_METRICS_INDEX } from "../src/fontMetrics.ts";
import { decodeInterfaceComponent, INTERFACE_INDEX } from "../src/interfaceComponent.ts";
import { decodeQuestType, QUEST_CONFIG_GROUP } from "../src/questType.ts";

const override = process.env.RS3_UI_SWEEP_MIRROR;
const root = override ?? path.resolve(import.meta.dirname, "../../../.local/cache");

async function sweep(t: TestContext, index: number, decode: (data: Uint8Array) => unknown) {
  try {
    await fs.access(path.join(root, String(PINNED_CACHE.id), "255", `${index}.dat`));
  } catch (error) {
    if (override || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    t.skip(`index ${index} is absent from the local mirror`);
    return null;
  }

  const store = new GroupStore(root, { offline: true });
  const table = await store.refTable(index);
  let files = 0;
  for (const [group, entry] of table.groups) {
    const payload = decompressContainer(await store.getGroup(index, group));
    const children = splitArchive(payload, entry.childIds);
    assert.equal(children.size, entry.childIds.length, `index ${index}, group ${group} file count`);
    for (const [child, bytes] of children) {
      assert.doesNotThrow(() => decode(bytes), `index ${index}, group ${group}, child ${child}`);
      files++;
    }
  }
  t.diagnostic(`index ${index}: ${table.groups.size} groups, ${files} records`);
  return [table.groups.size, files];
}

test("all pinned interface components decode with exact length", async (t) => {
  const counts = await sweep(t, INTERFACE_INDEX, decodeInterfaceComponent);
  if (counts) assert.deepEqual(counts, [1901, 104800]);
});

test("all pinned modern font metrics decode with exact length", async (t) => {
  const counts = await sweep(t, FONT_METRICS_INDEX, decodeFontMetrics);
  if (counts) assert.deepEqual(counts, [225, 225]);
});

test("all pinned legacy font metrics decode with exact length", async (t) => {
  const counts = await sweep(t, LEGACY_FONT_METRICS_INDEX, decodeFontMetrics);
  if (counts) assert.deepEqual(counts, [60, 60]);
});

test("all pinned achievements and quests decode with exact length", async (t) => {
  const found = await sweep(t, 57, decodeAchievementType);
  if (!found) return;
  const store = new GroupStore(root, { offline: true }), { childIds } = (await store.refTable(2)).groups.get(QUEST_CONFIG_GROUP)!;
  const quests = [...splitArchive(decompressContainer(await store.getGroup(2, QUEST_CONFIG_GROUP)), childIds).values()].map(decodeQuestType);
  assert.ok(quests.some((quest) => quest.name === "Cook's Assistant" && quest.progress.length > 0));
});
