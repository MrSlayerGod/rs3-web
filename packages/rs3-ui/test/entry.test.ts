import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { splitArchive } from "../../rs3-formats/src/archive.ts";
import { bindEntryComponents, decodeComponents } from "../src/entry.ts";

test("binds the login, lobby and world-select controls from the pinned cache", async t => {
  const override = process.env.RS3_UI_SWEEP_MIRROR;
  const root = override ?? path.resolve(import.meta.dirname, "../../../.local/cache");
  try {
    await fs.access(path.join(root, String(PINNED_CACHE.id), "255/3.dat"));
  } catch (error) {
    if (override || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    t.skip("interface index is absent from the local mirror");
    return;
  }
  const store = new GroupStore(root, { offline: true });
  const table = await store.refTable(3);
  const [login, lobby, worldSelect] = await Promise.all([744, 906, 910].map(async id => {
    const group = table.groups.get(id)!;
    return decodeComponents(splitArchive(decompressContainer(await store.getGroup(3, id)), group.childIds));
  }));
  const entry = bindEntryComponents(login, lobby, worldSelect);
  assert.deepEqual([entry.username.label.id, entry.password.label.id, entry.signIn.label.fontId], [96, 119, 60]);
  assert.deepEqual([entry.play.action.id, entry.play.label.fontId, entry.worldSelect.icon.spriteId], [82, 60, 23835]);

  const brokenLobby = new Map(lobby);
  brokenLobby.set(82, { ...lobby.get(82)!, parent: 63 });
  assert.throws(() => bindEntryComponents(login, brokenLobby, worldSelect), /82 under 66/);
});
