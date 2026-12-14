import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { paintBeside } from "../src/hud/models.ts";
import { modelMatrix, pictureArea, projection, type ModelView } from "../src/hud/modelsView.ts";

const VIEW: ModelView = { offset: { x: 0, y: 0 }, angle: { x: 0, y: 0, z: 0 }, zoom: 512, orthographic: false, focal: { x: 512, y: 512 }, centre: { x: 100, y: 60 }, lift: 0 };
const AREA = { x: 0, y: 0, width: 200, height: 120 };
/** Where a point of the model (in tiles) comes to lie in the component, in pixels. */
function pixel(view: ModelView, x: number, y: number, z: number, area = AREA) {
  const p = new THREE.Vector3(x, y, z).applyMatrix4(modelMatrix(view)).applyMatrix4(projection(view, area));
  return [area.x + (p.x + 1) / 2 * area.width, area.y + (1 - p.y) / 2 * area.height].map((v) => Math.round(v * 100) / 100);
}

test("a tile at the zoom's distance is 128 pixels, upwards and to the right", () => {
  assert.deepEqual(pixel(VIEW, 0, 0, 0), [100, 60]);
  assert.deepEqual(pixel(VIEW, 0.5, 0.25, 0), [164, 28]);
  assert.deepEqual(pixel({ ...VIEW, focal: { x: 256, y: 256 } }, 0.5, 0.25, 0), [132, 44]);
});

test("only with perspective is what is nearer larger", () => {
  assert.deepEqual(pixel(VIEW, 0.5, 0, 2), [228, 60]);
  assert.deepEqual(pixel({ ...VIEW, orthographic: true }, 0.5, 0, 2), [164, 60]);
});

test("turning, tilting and moving", () => {
  assert.deepEqual(pixel({ ...VIEW, angle: { x: 0, y: 0, z: 512 } }, 0.5, 0, 0), [100, -4], "a quarter turn");
  assert.deepEqual(pixel({ ...VIEW, angle: { x: 0, y: 1024, z: 0 }, orthographic: true }, 0.5, 0, 0), [36, 60], "half around");
  assert.deepEqual(pixel({ ...VIEW, lift: 64, orthographic: true }, 0, 0.5, 0), [100, 60], "held by its middle");
  assert.deepEqual(pixel({ ...VIEW, offset: { x: 64, y: 0 } }, 0, 0, 0), [164, 60]);
});

test("a part of the picture shows the same at the same place", () => {
  const part = { x: 90, y: 20, width: 50, height: 70 };
  assert.deepEqual(pixel(VIEW, 0.1, 0.2, 0.3, part), pixel(VIEW, 0.1, 0.2, 0.3));
});

test("the area holds the whole model with room to move", () => {
  const group = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  mesh.geometry.computeBoundingBox();
  group.add(mesh);
  const area = pictureArea(group, VIEW)!;
  assert.ok(area.x < 36 && area.x + area.width > 164 && area.y < -4 && area.y + area.height > 124);
});

test("an edge goes around a shape, a shadow to its lower right", () => {
  const picture = () => { const data = new Uint8ClampedArray(3 * 3 * 4); data.set([9, 9, 9, 255], 4 * 4); return { data, width: 3, height: 3 }; };
  const filled = ({ data }: { data: Uint8ClampedArray }) => Array.from({ length: 9 }, (_, i) => Number(data[i * 4 + 3] > 0)).join("");
  const edge = picture(), shadow = picture();
  paintBeside(edge, 0, [[-1, 0], [0, -1], [1, 0], [0, 1]]);
  assert.equal(filled(edge), "010111010");
  paintBeside(shadow, 0x302010, [[-1, -1]]);
  assert.equal(filled(shadow), "000010001");
  assert.deepEqual([...shadow.data.subarray(32)], [0x30, 0x20, 0x10, 255]);
});
