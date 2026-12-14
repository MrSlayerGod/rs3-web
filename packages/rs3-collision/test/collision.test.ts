// RS3 collision regression on the pinned mirror (952.1) (skipped without it).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SyncMirror } from "../src/syncMirror.ts";
import { buildRegionCollision } from "../src/regionCollision.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";

const root = path.resolve(import.meta.dirname, "../../../.local/cache");
const mirrored = fs.existsSync(path.join(root, String(PINNED_CACHE.id), "255/255.dat"));

test("Lumbridge 50,50 collision is stable and matches known RS3 features", { skip: !mirrored && "no local mirror" }, () => {
  const r = buildRegionCollision(new SyncMirror(root), 50, 50)!;
  const count = (a: Uint8Array) => a.reduce((s, v) => s + v, 0);
  const solid = (pred: (l: (typeof r.locs)[number]) => boolean) => r.locs.filter((l) => l.solid && pred(l)).length;
  const stats = {
    blocked: r.blocked.map(count), water: count(r.water), locs: r.locs.length,
    solidWalls: solid((l) => l.type <= 3), solidObjects: solid((l) => l.type >= 9 && l.type <= 11),
    clippedDecor: r.locs.filter((l) => l.type === 22 && l.clippedDecoration).length, missing: r.missingLocs.length,
  };
  assert.deepEqual(stats, { blocked: [689, 1001, 701, 60], water: 340, locs: 4994, solidWalls: 1485, solidObjects: 484, clippedDecor: stats.clippedDecor, missing: 0 });
  // barrel east of the courtyard (solid 1x1 object), castle west wall segment, bridge railing
  const at = (x: number, y: number) => r.locs.filter((l) => l.plane === 0 && l.x === x - 3200 && l.y === y - 3200);
  assert.ok(at(3228, 3216).some((l) => l.type === 10 && l.solid), "barrel at 3228,3216");
  assert.ok(at(3217, 3213).some((l) => l.type === 0 && l.rotation === 0 && l.solid), "castle wall at 3217,3213 (west edge)");
  assert.ok(at(3245, 3217).some((l) => l.type <= 3 && l.solid), "bridge railing at 3245,3217");
});

test("missing mirror groups give undefined, not guessed collision", () => {
  const src = { groupFiles: () => undefined };
  assert.equal(buildRegionCollision(src, 50, 50), undefined);
  assert.equal(buildRegionCollision({ groupFiles: () => null }, 50, 50), null);
});
