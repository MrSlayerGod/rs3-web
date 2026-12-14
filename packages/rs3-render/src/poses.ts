import * as THREE from "three";
import { MATRIX, type BakedAnim, type Bindings } from "./animBake.ts";
import type { Variant } from "./modelMaterial.ts";

/** A moment of an animation: the keyframe it has, the one after it, and how far it is between them. */
export interface Pose { anim: BakedAnim; key: number; next: number; part: number }

/** The pose an animation has `ms` after its start. */
export function poseAt(anim: BakedAnim, ms: number): Pose {
  const { times, loopKey } = anim, count = times.length - 1;
  let key = 0;
  while (key + 1 < count && times[key + 1] <= ms) key++;
  return { anim, key, next: key + 1 < count ? key + 1 : loopKey, part: Math.min(1, Math.max(0, (ms - times[key]) / Math.max(1, times[key + 1] - times[key]))) };
}

/** Where points (a model's, or of one part of it) are in a pose; the shader below does the same. */
export function posePoints(rest: Float32Array, { labels, bones, weights }: Bindings, { anim: { poses, stride, skeletal }, key, next, part }: Pose) {
  const out = new Float32Array(rest.length);
  const move = (v: number, slot: number, share: number) => {
    const a = key * stride + slot * MATRIX, b = next * stride + slot * MATRIX, number = (i: number) => poses[a + i] + (poses[b + i] - poses[a + i]) * part;
    for (let row = 0; row < 3; row++) out[v * 3 + row] += (number(row * 4) * rest[v * 3] + number(row * 4 + 1) * rest[v * 3 + 1] + number(row * 4 + 2) * rest[v * 3 + 2] + number(row * 4 + 3)) * share;
  };
  for (let v = 0; v < rest.length / 3; v++) {
    if (!skeletal) { move(v, labels[v * 2], 1); continue; }
    const all = weights[v * 4] + weights[v * 4 + 1] + weights[v * 4 + 2] + weights[v * 4 + 3];
    for (let i = v * 4; i < v * 4 + 4; i++) if (weights[i]) move(v, bones[i], weights[i] / all);
  }
  return out;
}

/** The opacity (0 to 1) each point of the model loses then, and its width, height and turn as a billboard; null when the animation changes none. */
export function posedLooks({ labels }: Bindings, { anim: { poses, stride, fadesAt, stretch }, key, next, part }: Pose) {
  const count = labels.length / 2, between = (from: Float32Array, a: number, b: number) => from[a] + (from[b] - from[a]) * part;
  return {
    lost: fadesAt ? Float32Array.from({ length: count }, (_, i) => between(poses, key * stride + fadesAt + labels[i * 2 + 1], next * stride + fadesAt + labels[i * 2 + 1])) : null,
    stretch: stretch && Float32Array.from({ length: count * 3 }, (_, i) => between(stretch, key * count * 3 + i, next * count * 3 + i)),
  };
}

const WIDTH = 1024, ROW = WIDTH * 4;

/** The matrices of all animations in use, in one picture for the shaders. */
export class PoseTexture {
  private data: Float32Array<ArrayBuffer>;
  private places = new Map<BakedAnim, { row: number; rows: number }>();
  private readonly uniforms: { uPoses: { value: THREE.DataTexture } };
  /** what makes a material one for actors */
  readonly variant: Variant;

  /** `rows`: how many rows of the picture (16 kB each) there are at first; growing means sending all of it again. */
  constructor(rows: number) {
    this.data = new Float32Array(ROW * rows);
    this.uniforms = { uPoses: { value: pictureOf(this.data) } };
    this.variant = { defines: { ACTOR: 1 }, uniforms: this.uniforms };
  }

  add(anim: BakedAnim) {
    const { row, rows } = this.freeFor(anim);
    if ((row + rows) * ROW > this.data.length) this.grow((row + rows) * ROW);
    this.places.set(anim, { row, rows });
    this.data.set(anim.poses, row * ROW);
    this.keepHere(anim, row);
    const { value } = this.uniforms.uPoses;
    if (value.userData.there) for (let i = row; i < row + rows; i++) value.addUpdateRange(i * ROW, ROW); // else it takes all of it
    value.needsUpdate = true;
  }
  private freeFor(anim: BakedAnim) {
    const rows = Math.ceil(anim.poses.length / ROW);
    let row = 0;
    for (const taken of [...this.places.values()].sort((a, b) => a.row - b.row)) { if (taken.row - row >= rows) break; row = taken.row + taken.rows; }
    return { row, rows };
  }
  /** Whether it can be added without growing. */
  fits(anim: BakedAnim) { const { row, rows } = this.freeFor(anim); return (row + rows) * ROW <= this.data.length; }
  has(anim: BakedAnim) { return this.places.has(anim); }
  forget(anim: BakedAnim) { this.places.delete(anim); }
  /** The pixel a keyframe of an animation starts at. */
  pixelOf(anim: BakedAnim, key: number) { return this.places.get(anim)!.row * WIDTH + (key * anim.stride) / 4; }

  private grow(least: number) {
    const before = this.data;
    let size = before.length;
    while (size < least) size *= 2;
    this.data = new Float32Array(size);
    this.data.set(before);
    for (const [anim, { row }] of this.places) this.keepHere(anim, row);
    this.uniforms.uPoses.value.dispose();
    this.uniforms.uPoses.value = pictureOf(this.data);
  }
  /** An animation needs no copy of its own. */
  private keepHere(anim: BakedAnim, row: number) { anim.poses = this.data.subarray(row * ROW, row * ROW + anim.poses.length); }

  dispose() { this.uniforms.uPoses.value.dispose(); }
}
function pictureOf(data: Float32Array<ArrayBuffer>) {
  const picture = new THREE.DataTexture(data, WIDTH, data.length / ROW, THREE.RGBAFormat, THREE.FloatType);
  picture.needsUpdate = true;
  picture.onUpdate = () => { picture.userData.there = true; };
  return picture;
}

/**
 * `poseActor` moves a point of an actor, its normal and its opacity into the pose of the instance and to where that stands.
 * iPose: the pixels its two keyframes start at (-1: as the model was made), how far it is between them, and how many
 * pixels on the fading starts (0: none; -1: it is skeletal, which never fades). iFloor: the floor whose lamps shine on it. Needs `wholeGlsl`.
 */
export const actorGlsl = /* glsl */ `
  #ifdef ACTOR
  uniform highp sampler2D uPoses;
  in vec2 aLabels;
  in vec4 aBones, aWeights, iRow0, iRow1, iRow2, iPose;
  in float iFloor;
  vec4 poseNumbers(int i) { return texelFetch(uPoses, ivec2(i % ${WIDTH}, i / ${WIDTH}), 0); }
  mat3x4 slotMatrix(float slot) {
    ivec2 at = ivec2(iPose.xy) + int(slot) * 3;
    return mat3x4(mix(poseNumbers(at.x), poseNumbers(at.y), iPose.z), mix(poseNumbers(at.x + 1), poseNumbers(at.y + 1), iPose.z), mix(poseNumbers(at.x + 2), poseNumbers(at.y + 2), iPose.z));
  }
  void poseActor(inout vec3 place, inout vec3 facing, inout float opacity) {
    if (iPose.x >= 0.0) {
      mat3x4 m;
      if (iPose.w < 0.0) {
        m = slotMatrix(whole(aBones.x)) * aWeights.x;
        for (int i = 1; i < 4; i++) if (aWeights[i] > 0.0) m += slotMatrix(whole(aBones[i])) * aWeights[i];
        m /= dot(aWeights, vec4(1.0));
      } else m = slotMatrix(whole(aLabels.x));
      place = vec4(place, 1.0) * m;
      facing = vec4(facing, 0.0) * m;
      facing /= max(length(facing), 1e-6);
      if (iPose.w > 0.0) { int fade = int(whole(aLabels.y)); opacity = clamp(opacity - poseNumbers(int(iPose.x + iPose.w) + fade / 4)[fade % 4], 0.0, 1.0); }
    }
    mat3x4 stand = mat3x4(iRow0, iRow1, iRow2);
    place = vec4(place, 1.0) * stand;
    facing = vec4(facing, 0.0) * stand;
  }
  #else
  void poseActor(inout vec3 place, inout vec3 facing, inout float opacity) {}
  #endif`;
