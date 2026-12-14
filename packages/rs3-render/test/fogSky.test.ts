// What the numbers of a place's environment make of its sky (docs/formats/lighting.md §4.8); skipped without the local mirror.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { splitArchive } from "../../rs3-formats/src/archive.ts";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { decodeMapEnvironment } from "../../rs3-formats/src/environment.ts";
import { envState } from "../src/lighting.ts";

const ROOT = path.resolve(import.meta.dirname, "../../../.local/cache");
/** The least share of the fog's colour in the sky, which is straight up: the sky shader's own sum. */
const leastFog = ({ fogAngleExp, fogAngleOffset, fogAmount }: ReturnType<typeof envState>) => Math.max(1 - Math.min(1, 1 + fogAngleOffset), 1e-6) ** fogAngleExp * fogAmount;

test("the sky over the City of Um is its fog's colour, and the one over Lumbridge is not", { skip: !fs.existsSync(ROOT) }, async () => {
  const store = new GroupStore(ROOT, { offline: true }), { groups } = await store.refTable(5);
  const at = async (x: number, y: number) => { const id = x >> 6 | y >> 6 << 7; return envState(decodeMapEnvironment(splitArchive(decompressContainer(await store.getGroup(5, id)), groups.get(id)!.childIds).get(6)!), 64); };
  const um = await at(1038, 1770), lumbridge = await at(3222, 3222);
  assert.equal(um.skybox, 172);
  assert.ok(leastFog(um) > 0.85, `${leastFog(um)}`);
  assert.ok(um.fog.x === 0 && um.fog.z > um.fog.y, "which is a strong blue");
  assert.ok(leastFog(lumbridge) < 0.01, `${leastFog(lumbridge)}`);
});
