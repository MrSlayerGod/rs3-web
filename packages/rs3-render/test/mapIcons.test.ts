import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { splitArchive } from "../../rs3-formats/src/archive.ts";
import type { CacheClient } from "../../rs3-formats/src/client.ts";
import { LocDefs } from "../src/locScene.ts";
import { MapIcons } from "../src/world/mapIcons.ts";
import type { Source } from "../src/world/source.ts";

const cacheDir = path.resolve(import.meta.dirname, "../../../.local/cache");
const skip = !fs.existsSync(path.join(cacheDir, String(PINNED_CACHE.id), "255/255.dat")) && "no local mirror";

test("the minimap has the elements of a square's locs and then those the world map puts there, such as both icons of a quest", { skip }, async () => {
  const store = new GroupStore(cacheDir), hasGroup = async (major: number, group: number) => (await store.refTable(major)).groups.has(group);
  const groupFiles = async (major: number, group: number) => splitArchive(decompressContainer((await store.getGroup(major, group))!), (await store.refTable(major)).groups.get(group)!.childIds);
  const client = { build: PINNED_CACHE.build.major, hasGroup, groupFiles, file: async (major: number, group: number, file: number) => (await groupFiles(major, group)).get(file) } as unknown as CacheClient;
  const placements = await new MapIcons({ client, locs: new LocDefs(client) } as Source).of(50, 50);
  const ghost = placements.filter(({ element }) => element === 2098 || element === 2101);
  assert.deepEqual(ghost, [2098, 2101].map((element) => ({ x: 3247 - 3200, y: 3209 - 3200, plane: 0, element })));
  assert.ok(placements.findIndex((p) => p === ghost[0]) > 0, "locs come first");
  assert.ok(placements.every(({ x, y }) => x >= 0 && x < 64 && y >= 0 && y < 64));
});
