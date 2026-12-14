import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createEnvUniforms } from "../src/lighting.ts";
import { decodeWaterPatches, decodeWaterType, patchesAt } from "../src/mapWater.ts";
import { WaterLight } from "../src/waterLight.ts";
import { flowAt } from "../src/waterMesh.ts";

const near = (a: number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} is not ${b}`));

test("water patches give a place its types and flow", () => {
  const b = Buffer.alloc(29);
  b[0] = 1; b.writeInt8(10, 1); b[2] = 20; b.writeInt8(4, 3); b.writeInt8(2, 4);
  b.writeFloatBE(-1, 11); // axis down, a quarter turn
  b.writeFloatBE(0.25, 19);
  b.writeInt8(-20, 24 + 2); b.writeUInt16BE(19, 27);
  const patches = decodeWaterPatches(b), [hit, ...others] = patchesAt(patches, 10.5, 22.5);
  assert.equal(others.length, 0);
  assert.equal(hit.type, 19);
  near(hit.flow, [0, -0.4]);
  assert.deepEqual(patchesAt(patches, 12.5, 20.5), [], "turned: longer to the north now");
  near(flowAt([hit, { ...hit, flow: [0.4, 0] }, { ...hit, flow: [0, 0] }], 10, 20).flow, [0.2, -0.2]);
});

test("fast water keeps to its flow, still water strays, and none does on the edge of a square", () => {
  const patch = { x: 0, z: 0, sizeX: 1, sizeZ: 1, angle: 0, type: 0 };
  near(flowAt([{ ...patch, flow: [2, 0] }], 5, 6).stray, [0, 0]);
  const still = flowAt([], 5, 6), size = Math.hypot(still.stray[0], still.stray[1]);
  assert.ok(size >= 0.25 && size <= 1);
  assert.deepEqual(still, flowAt([], 5, 6));
  near(flowAt([{ ...patch, flow: [2, 0] }], 64, 6).flow, [0, 0]);
});

test("a water type of the older kind names its waves, the rest stays as it is", () => {
  const type = decodeWaterType(Uint8Array.of(2, 6, 0, 4, 3, 0, 5, 0, 128, 23, 0, 140, 29, 0x15, 0xa0, 30, 0x15, 0xa1, 0));
  assert.deepEqual([type.waves, type.scales, type.reflection, type.extinction], [[5536, 5537], [6, 3], 0.5, [7, 75, 300]]);
});

test("a newer water type tells how each layer of waves moves and what the depth swallows", () => {
  const b = Buffer.alloc(40);
  let at = 0;
  const op = (id: number, ...values: number[]) => { b[at++] = id; for (const v of values) at = b.writeFloatBE(v, at); };
  b.set([85, 1], 0); at = 2;
  op(43, 2.5); // second layer, speed
  op(64, 46); // broad waves, first layer, turn of the flow
  op(97, 45, 75, 300);
  op(99, 7.5);
  b.set([98, 255, 0, 51, 255, 0], at); at += 6;
  const type = decodeWaterType(b.subarray(0, at));
  assert.deepEqual([type.detail[1].speed, type.broad[0].flowRotation, type.extinction, type.visibility, type.opaque], [2.5, 46, [45, 75, 300], 7.5, [1, 0, 0.2]]);
  assert.throws(() => decodeWaterType(Uint8Array.of(200, 0)), /opcode 200/);
});

test("a water type tells what light it throws, one without has the client's own", () => {
  const b = Buffer.alloc(21);
  let at = 0;
  for (const [op, value] of [[100, 4.5], [101, 0.5], [104, 40], [107, 1500]]) { b[at++] = op; at = b.writeFloatBE(value, at); }
  assert.deepEqual(decodeWaterType(b).light, { strength: 4.5, bend: 0.5, fade: [2400, 3, 40, 200], above: [700, 1500] });
  assert.deepEqual(decodeWaterType(Uint8Array.of(0)).light, { strength: 5, bend: 0.18, fade: [2400, 3, 100, 200], above: [700, 2300] });
});

/** 4 x 4 tiles of water at each [x, height], and what is done to the light in a number of frames: [where the bed begins, how much light] */
function lightOver(...waters: [x: number, height: number][]) {
  const env = createEnvUniforms(), water = new WaterLight(env), { light } = decodeWaterType(Uint8Array.of(0)), squares = new THREE.Group(), place = env.uWaterLightPlace.value;
  for (const [x, height] of waters) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(Float32Array.of(x, height, 0, x + 4, height, 0, x + 4, height, 4), 3)));
    squares.add(mesh);
    water.add(mesh, light, new THREE.Material());
  }
  const drawn = { pictures: 0 }, camera = new THREE.PerspectiveCamera(45, 1.6);
  const renderer = { setClearColor() {}, setRenderTarget() {}, clear() {}, render() { drawn.pictures++; } } as unknown as THREE.WebGLRenderer;
  const run = (x: number, height: number | undefined, frames: number) => {
    camera.position.set(x, 5, 2); camera.lookAt(x, 0, 2.01); camera.updateMatrixWorld();
    return Array.from({ length: frames }, () => { water.render(renderer, camera, height, 100); return [place.x, place.w]; });
  };
  return { run, drawn };
}
const bed = (height: number) => height - 100 / 512;

test("the light of water goes out before that of water too much higher comes", () => {
  const { run, drawn } = lightOver([0, 0], [6, 3]);
  assert.deepEqual(run(2, 0, 4).at(-1), [bed(0), 1]);
  const seen = run(6, 3, 10), dark = seen.findIndex(([, strength]) => !strength);
  assert.ok(dark > 0 && seen.slice(0, dark).every(([x]) => x === bed(0)) && seen.slice(dark + 1).every(([x]) => x === bed(3)));
  assert.equal(seen.at(-1)![1], 1);
  assert.deepEqual(run(6, undefined, 1), [[bed(3), 1]], "none in view: as it was");
  const { pictures } = drawn;
  assert.deepEqual([run(200, undefined, 1)[0][1], drawn.pictures], [0, pictures], "no water, no work");
});

test("the light glides between waters that are on one map", () => {
  for (const height of [64, 256]) {
    const { run } = lightOver([0, 0], [6, height / 512]);
    run(2, 0, 4);
    for (const [from, to] of [[0, height / 512], [height / 512, 0]]) {
      const seen = run(4, to, 30), steps = seen.map(([x], i) => Math.abs(x - (seen[i - 1]?.[0] ?? bed(from))));
      assert.ok(seen.every(([, strength]) => strength === 1));
      assert.ok(Math.max(...steps) < 0.26 * Math.abs(to - from) && Math.abs(seen.at(-1)![0] - bed(to)) < 1e-3);
    }
  }
});
