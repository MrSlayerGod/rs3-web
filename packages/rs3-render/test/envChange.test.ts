import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { EnvChange, type EnvState } from "../src/lighting.ts";

const env = (fog: number): EnvState => ({
  sunDir: new THREE.Vector3(0, 1, 0), sun: new THREE.Vector3(), ambient: new THREE.Vector3(), fog: new THREE.Vector3(fog, fog, fog), fogStart: 0, fogEnd: 64, fogAmount: 1,
  scatterDensity: 0, scatterStart: 0, tint: new THREE.Vector3(), outScatter: new THREE.Vector3(), inScatter: new THREE.Vector3(), scatterAmount: 0, toneMap: {} as EnvState["toneMap"],
  shadowStrength: 1, fogAngleExp: 0, fogAngleOffset: 0, bloom: { scale: 0, threshold: 1 }, grades: [], skybox: -1, reflection: -1, reflectionStrength: 0, probeSkyGain: 1,
});
const fogOf = ({ now }: EnvChange) => Math.round(now!.fog.x * 100) / 100;

test("the light changes evenly as one walks on, and at once where one is brought", () => {
  const bright = env(1), dark = env(0), seen = new EnvChange();
  seen.look(63, 10, bright, 0); assert.equal(fogOf(seen), 1);
  seen.look(64, 10, dark, 1000); assert.equal(fogOf(seen), 1);
  seen.look(65, 10, dark, 3500); assert.equal(fogOf(seen), 0.5);
  seen.look(66, 10, dark, 6000); assert.equal(fogOf(seen), 0);
  seen.look(900, 10, undefined, 6100); assert.equal(fogOf(seen), 0, "the new square is still to come");
  seen.look(900, 11, bright, 7000); assert.equal(fogOf(seen), 1);
});
