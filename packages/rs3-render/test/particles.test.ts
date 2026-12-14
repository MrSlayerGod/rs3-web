import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { ShapeKind, valueAt, type Curve, type OldEmitter, type Shape, type SystemEmitter } from "../../rs3-formats/src/particles.ts";
import { decodeLocType } from "../../rs3-formats/src/locType.ts";
import { frameOf, pointOf, startEmitter, type Triangle } from "../src/particles.ts";

const at = (value: number): Curve => { const line = { times: [0], values: [[value]] }; return { smooth: line, straight: line }; };
const shape = (kind: number, sizes: number[] = [], offset: [number, number, number] = [0, 0, 0]): Shape => ({ kind, surfaceOnly: false, offset, rotation: [0, 0, 0], sizes });
/** Lies flat, facing up, with its middle above (x, z). */
const flat = (x: number, z: number): Triangle => [new THREE.Vector3(x - 3, 0, z - 3), new THREE.Vector3(x, 0, z + 6), new THREE.Vector3(x + 3, 0, z - 3)];
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-3, `${a} is not ${b}`);

const emitter = (changes: Partial<SystemEmitter>): SystemEmitter => ({
  name: "", facing: 0, material: 7, additive: false, distorts: false, local: false, diesWithSource: false, restarts: false, most: 100, columns: 2, rows: 2,
  scroll: [0, 0], scrollFrom: [0, 0], fadesFrom: 1, scrolls: false, prewarm: 0, delay: 0, duration: 1, offset: [0, 0, 0], rotation: [0, 0, 0],
  modules: [{
    kind: "spawn", start: shape(ShapeKind.Point), target: shape(ShapeKind.Point, [], [0, 1, 0]), targetFromStart: true, once: true, backwards: false, arrives: false,
    count: 10, period: 0, spacing: 0, longestStep: 0, life: [1, 1], speed: [100, 100], inherits: 0,
  }, { kind: "gravity", min: at(-50), max: at(-50) }],
  ...changes,
});
const system = (plays: number, changes: Partial<SystemEmitter> = {}) => startEmitter({ kind: "system", system: { name: "", plays, emitters: [emitter(changes)] } }, flat(1000, 2000));
const run = (e: ReturnType<typeof system>, seconds: number) => { for (let t = 0; t < seconds - 1e-6; t += 0.02) e.update(0.02); };

test("a line gives the values in between and keeps its ends", () => {
  const line = { times: [0.2, 0.6], values: [[10], [30]] };
  assert.deepEqual([0, 0.2, 0.4, 0.9].map((t) => valueAt(line, t)), [10, 10, 20, 30]);
});

test("the space of a triangle has its normal up and its middle as origin", () => {
  const frame = frameOf(flat(1000, 2000))!, up = new THREE.Vector3().setFromMatrixColumn(frame, 1), origin = new THREE.Vector3().setFromMatrixPosition(frame);
  close(up.y, 1); close(origin.x, 1000); close(origin.z, 2000);
  assert.equal(frameOf([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]), null);
});

test("points stay inside their shapes", () => {
  for (let i = 0; i < 200; i++) {
    const box = pointOf(shape(ShapeKind.Box, [1, 2, 3], [10, 0, 0]));
    assert.ok(Math.abs(box.x - 10) <= 1 && Math.abs(box.y) <= 2 && Math.abs(box.z) <= 3);
    close(pointOf({ ...shape(ShapeKind.Sphere, [5]), surfaceOnly: true }).length(), 5);
    assert.ok(pointOf(shape(ShapeKind.Hemisphere, [5])).y <= 1e-6);
  }
});

test("a burst comes out once, rises from the triangle, slows by gravity and is over", () => {
  const burst = system(1);
  run(burst, 0.5);
  const sprites = burst.sprites();
  assert.equal(sprites.length, 10);
  for (const { place, material, width } of sprites) { close(place.x, 1000); close(place.z, 2000); assert.ok(place.y > 35 && place.y < 50); assert.equal(material, 7); assert.equal(width, 0.5); }
  run(burst, 1);
  assert.ok(burst.over);
  assert.equal(burst.sprites().length, 0);
});

test("an endless system goes on until it is released", () => {
  const endless = system(0);
  run(endless, 3.5);
  assert.ok(!endless.over && endless.sprites().length === 10);
  endless.release();
  run(endless, 1.2);
  assert.ok(endless.over);
});

test("what gives off particles without a break stops with its source, also in a system that plays once", () => {
  const [steady] = emitter({}).modules, ring = system(1, { modules: [{ ...steady, once: false, count: 5, period: 1 } as typeof steady] });
  run(ring, 3.5);
  assert.ok(!ring.over && ring.sprites().length > 0);
  ring.release();
  run(ring, 1.2);
  assert.ok(ring.over);
});

test("local particles go along with their source, others stay", () => {
  for (const local of [true, false]) {
    const e = system(1, { local });
    run(e, 0.1);
    e.move(flat(5000, 2000));
    e.update(0.02);
    close(e.sprites()[0].place.x, local ? 5000 : 1000);
  }
});

test("an older emitter gives a number a second, along the normal, that fade", () => {
  const type: OldEmitter = {
    azimuth: [0, 0], elevation: [0, 0], speed: [100, 100], size: [8, 8], life: [1, 1], perSecond: [50, 50], endSpeed: null, endSize: null, slowing: 0, slowed: 0,
    colour: [[255, 0, 0, 200], [255, 0, 0, 200]], channelsApart: false, endColour: { to: [255, 0, 0, 0], rates: [0, 0, 0, -200], until: 1, alphaUntil: 1 },
    material: 3, spin: [0, 0], angle: [0, 0], angleSteps: 0, pushedBy: [],
  };
  const e = startEmitter({ kind: "old", emitter: type, pushes: [] }, flat(0, 0));
  run(e, 2);
  const sprites = e.sprites();
  assert.ok(sprites.length > 45 && sprites.length <= 51);
  const highest = sprites.reduce((a, b) => (b.place.y > a.place.y ? b : a));
  assert.ok(highest.place.y > 90 && highest.alpha < 0.1);
  e.release();
  run(e, 1.1);
  assert.ok(e.over);
});

test("a loc says which systems it gives off, and where on it", () => {
  const record = new DataView(new ArrayBuffer(27));
  record.setUint16(0, 31); [-50, 46, 0.5].forEach((v, i) => record.setFloat32(3 + i * 4, v));
  assert.deepEqual(decodeLocType(new Uint8Array([204, 1, ...new Uint8Array(record.buffer), 0])).effects, [{ id: 31, at: [-50, 46, 0.5] }]);
});
