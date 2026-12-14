// Actor models and baked animations on the pinned mirror (skipped without it).
import { test } from "../../../cache-service/test/whole.ts";
import assert from "node:assert/strict";
import * as THREE from "three";
import { dressPart, fadingLabels, isFaded } from "../src/actorMesh.ts";
import { AlphaClass } from "../src/modelBatch.ts";
import { FloorDefs } from "../src/squareData.ts";
import { npcSource, playerSource, buildActorModel, type ActorModelData, type ActorPart } from "../src/actorModel.ts";
import { defaultLook } from "../../rs3-formats/src/playerDesign.ts";
import { bakeSequence, type BakedAnim } from "../src/animBake.ts";
import { poseAt, posePoints, PoseTexture } from "../src/poses.ts";
import { mirror } from "./mirror.ts";

/** Where a part's points are in each keyframe. */
const keyframes = (part: ActorPart, a: BakedAnim) => Array.from(a.times.subarray(0, -1), (ms) => posePoints(part.positions, part, poseAt(a, ms)));

/** Largest vertex displacement (tiles) between any keyframe and keyframe 0, and the bounding height. */
function motion({ parts }: ActorModelData, a: BakedAnim) {
  let max = 0, top = 0;
  for (const part of parts) {
    const [first, ...rest] = keyframes(part, a);
    for (const P of rest) P.forEach((v, i) => { max = Math.max(max, Math.abs(v - first[i])); if (i % 3 === 1) top = Math.max(top, v); });
  }
  return { max: +max.toFixed(3), top: +top.toFixed(2) };
}

test("NPC and default player models build and their stand/walk animations bake", async (t) => {
  const c = mirror(t); if (!c) return;
  const defs = await FloorDefs.load(c);
  const cases: [string, () => Promise<any>, number[]][] = [
    ["Hans (classic)", () => npcSource(c, 0), [808, 819]],
    ["player (classic)", () => playerSource(c, defaultLook()), [18019, 18020, 18021]],
    ["female player (classic)", () => playerSource(c, defaultLook(true)), [18041, 18043, 18042]],
    ["player with bronze helm, chainbody, sword", () => playerSource(c, (() => { const l = defaultLook(); l.slots[0] = { item: 1155 }; l.slots[4] = { item: 1103 }; l.slots[3] = { item: 1277 }; l.slots[8] = null; l.slots[6] = null; return l; })()), [18016]],
    ["cow (skeletal)", () => npcSource(c, 81), [32197, 32204]],
  ];
  for (const [name, read, seqs] of cases) {
    const src = await read(); // one after the other: a group that is not here is then told by the one that is awaited
    const { model, rig } = buildActorModel(src, defs, () => 0);
    if (name.includes("sword")) assert.equal(src.bas, 2698, "bronze sword bas via param 686 -> struct 14922 -> 2954");
    for (const seq of seqs) {
      const a = await bakeSequence(c, rig, seq);
      const m = motion(model, a);
      t.diagnostic(`${name} seq ${seq}: ${a.skeletal ? "skeletal" : "classic"}, ${a.times.length - 1} keys, ${a.times[a.times.length - 1]} ms, model height ${model.height.toFixed(2)} tiles, motion ${JSON.stringify(m)}`);
      assert.ok(m.max > 0.01, `${name} ${seq} moves`);
      assert.ok(m.max < 2.5 && m.top < model.height * 1.6 + 0.5, `${name} ${seq} stays near the body`);
    }
  }
});

test("classic animations tween transforms: limbs keep their length between keyframes", async (t) => {
  const c = mirror(t); if (!c) return;
  const defs = await FloorDefs.load(c);
  const { model, rig } = buildActorModel(await playerSource(c, defaultLook()), defs, () => 0), part = model.parts[0];
  const a = await bakeSequence(c, rig, 18021); // default player run
  const all = keyframes(part, a), P = all[0], count = P.length / 3;
  // the rest-pose pair of vertices with the same label that lies farthest apart: a limb or the torso
  let best = { i: -1, j: -1, d: 0 };
  for (let i = 0; i < count; i += 7) for (let j = i + 1; j < count; j += 7) {
    if (part.labels[i * 2] !== part.labels[j * 2] || !part.labels[i * 2]) continue;
    const d = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]);
    if (d > best.d) best = { i, j, d };
  }
  const lens = all.map((at) => Math.hypot(at[best.i * 3] - at[best.j * 3], at[best.i * 3 + 1] - at[best.j * 3 + 1], at[best.i * 3 + 2] - at[best.j * 3 + 2]));
  const spread = (Math.max(...lens) - Math.min(...lens)) / best.d;
  t.diagnostic(`run 18021: ${a.times.length - 1} frames over ${a.times[a.times.length - 1]} ms; label pair length ${best.d.toFixed(3)} tiles, spread ${(spread * 100).toFixed(2)}%`);
  assert.ok(a.times.length - 1 > 16, "in-between frames are baked");
  assert.ok(spread < 0.01, "rigid parts keep their length in every baked frame");
});

test("an actor only counts as see-through while some of it really is", () => {
  const part = { colors: Uint8Array.from([9, 9, 9, 255, 9, 9, 9, 255, 9, 9, 9, 0]), labels: Uint16Array.of(0, 0, 0, 1, 0, 2) } as ActorPart, fading = fadingLabels(part);
  assert.deepEqual(fading, [1]);
  const fade = { times: Float32Array.of(0, 100, 200), loopKey: 0, poses: Float32Array.of(0, 0, 0, 0, 0, 0.7, 0, 0), stride: 4, fadesAt: 0 } as BakedAnim, at = (ms: number) => isFaded(fading, poseAt({ ...fade, poses: Float32Array.of(0, 0, 0, 0, ...fade.poses.subarray(0, 4), 0, 0, 0, 0, ...fade.poses.subarray(4)), stride: 8, fadesAt: 4 }, ms));
  assert.deepEqual([0, 150].map(at), [false, true]);
  const materials = ["opaque", "cutout", "blend"].map((name) => Object.assign(new THREE.Material(), { name })), all = { models: materials, depth: new THREE.Material() }, mesh = new THREE.Mesh();
  const look = () => [(mesh.material as THREE.Material).name, mesh.children.filter((c) => c.visible).length];
  dressPart(mesh, AlphaClass.Opaque, false, all); assert.deepEqual(look(), ["opaque", 0]);
  dressPart(mesh, AlphaClass.Opaque, true, all); assert.deepEqual(look(), ["blend", 1]); // its depth first
  dressPart(mesh, AlphaClass.Opaque, false, all); assert.deepEqual(look(), ["opaque", 0]);
});

test("animations share one picture: each keeps its numbers when it grows, and what is forgotten makes room", () => {
  const anim = (value: number, rows: number) => ({ poses: new Float32Array(rows * 4096).fill(value), stride: 12 }) as BakedAnim, poses = new PoseTexture(64);
  const [a, b, c, d] = [anim(1, 40), anim(2, 10), anim(3, 100), anim(4, 30)];
  for (const each of [a, b, c]) poses.add(each);
  assert.deepEqual([a, b, c].map((each) => [each.poses.length / 4096, each.poses[0], each.poses.at(-1), poses.pixelOf(each, 1) / 1024]), [[40, 1, 1, 3 / 1024], [10, 2, 2, 40 + 3 / 1024], [100, 3, 3, 50 + 3 / 1024]]);
  poses.forget(a); poses.add(d);
  assert.equal(poses.pixelOf(d, 0), 0);
  assert.equal(poses.has(a), false);
});
