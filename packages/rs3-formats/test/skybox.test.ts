// Sky box configs (config 2/29): docs/formats/lighting.md §2.3, §4.8. The cache part uses whichever pinned mirror
// is present under .local/cache/<id> and is skipped when there is none.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { decodeSkyBox, SKYBOX_CONFIG_GROUP } from "../src/skybox.ts";

test("sky box opcodes", () => {
  // skybox 148 in build 950: 04 01, 05 varU32 0x8001db63 (model 121699), end
  assert.deepEqual(decodeSkyBox(Uint8Array.from([0x04, 0x01, 0x05, 0x80, 0x01, 0xdb, 0x63, 0x00])),
    { model: 121699, lowDetailMaterial: -1, boxMaterial: -1, flag4: 1 });
  assert.deepEqual(decodeSkyBox(Uint8Array.from([0x01, 0x12, 0x34, 0x06, 0x00, 0x07, 0x05, 0x00, 0x2a, 0x00])),
    { model: 42, lowDetailMaterial: 0x1234, boxMaterial: 7 });
  assert.throws(() => decodeSkyBox(Uint8Array.from([0x02, 0x00])), /unknown opcode 2/);
  assert.throws(() => decodeSkyBox(Uint8Array.from([0x00, 0x00])), /trailing/);
});

test("all sky boxes in the local mirror decode", async (t) => {
  const root = path.resolve(import.meta.dirname, "../../../.local/cache");
  const { GroupStore } = await import("../../../cache-service/src/store.ts");
  const { decompressContainer } = await import("../../../cache-service/src/container.ts");
  const { splitArchive, Index } = await import("../src/archive.ts");
  // newest mirror that holds the group (a mirror may still be filling)
  let mirror: string | undefined, files: Map<number, Uint8Array> | undefined;
  for (const id of (await fs.readdir(root).catch(() => [] as string[])).filter((d) => /^\d+$/.test(d)).sort((a, b) => +b - +a)) {
    try {
      const s = new GroupStore(root, { cacheId: Number(id), offline: true });
      const ref = (await s.refTable(Index.Configs)).groups.get(SKYBOX_CONFIG_GROUP);
      if (!ref) continue;
      files = splitArchive(decompressContainer(await s.getGroup(Index.Configs, SKYBOX_CONFIG_GROUP)), ref.childIds);
      mirror = id; break;
    } catch { /* not mirrored (yet) */ }
  }
  if (!mirror || !files) { t.skip("no local mirror with config group 29"); return; }
  let withModel = 0;
  for (const [id, d] of files) {
    const sky = decodeSkyBox(d);
    if (sky.model >= 0) withModel++;
    if (id === 148) assert.ok(sky.model > 0, "Lumbridge's sky box has a dome model");
  }
  t.diagnostic(`mirror ${mirror}: ${files.size} sky boxes, ${withModel} with a model`);
  assert.ok(files.size > 100);
});
