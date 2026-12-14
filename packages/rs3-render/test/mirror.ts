// The browser's cache client over the local mirror, for tests.
import fs from "node:fs";
import path from "node:path";
import type { TestContext } from "node:test";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { locateFile, splitArchive } from "../../rs3-formats/src/archive.ts";
import type { CacheClient } from "../../rs3-formats/src/client.ts";

const root = path.resolve(import.meta.dirname, "../../../.local/cache");

/** Null without a mirror; the test is then skipped. */
export function mirror(t: TestContext): CacheClient | null {
  if (!fs.existsSync(path.join(root, String(PINNED_CACHE.id), "255/255.dat"))) { t.skip("no local mirror"); return null; }
  const store = new GroupStore(root, { offline: process.env.RS3_SWEEP_ONLINE !== "1" });
  const client = {
    build: PINNED_CACHE.build.major,
    async groupFiles(major: number, group: number) {
      const ref = (await store.refTable(major)).groups.get(group)!;
      return splitArchive(decompressContainer(await store.getGroup(major, group)), ref.childIds);
    },
    async file(major: number, group: number, file: number) { return (await client.groupFiles(major, group)).get(file); },
    async hasGroup(major: number, group: number) { return (await store.refTable(major)).groups.has(group); },
    async fileById(major: number, id: number) { const at = locateFile(major, id); return client.file(at.major, at.group, at.file); },
    forget() {},
  };
  return client as unknown as CacheClient;
}
