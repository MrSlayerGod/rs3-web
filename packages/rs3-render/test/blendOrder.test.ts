import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { BlendOrder } from "../src/blendOrder.ts";

test("see-through triangles are drawn from far to near, again when the camera goes to the other side", () => {
  const geometry = new THREE.BufferGeometry(), place = [0, 10, 5];
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(place.flatMap((x) => [x, 0, 0, x, 1, 0, x, 0, 1])), 3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array([0, 1, 2, 3, 4, 5, 6, 7, 8]), 1));
  geometry.computeBoundingSphere();
  const order = new BlendOrder(new THREE.Mesh(geometry)), drawn = () => [0, 3, 6].map((i) => place[geometry.index!.array[i] / 3]);
  order.update(new THREE.Vector3(-5, 0, 0));
  assert.deepEqual(drawn(), [10, 5, 0]);
  order.update(new THREE.Vector3(20, 0, 0));
  assert.deepEqual(drawn(), [0, 5, 10]);
});
