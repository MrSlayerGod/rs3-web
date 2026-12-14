/**
 * Bakes an RS3 sequence into the matrices that move the parts of one actor model, per keyframe
 * (docs/formats/animation.md §4.3 classic, §5 skeletal). They work in three.js actor-local space (tiles, z = -north);
 * the graphics card applies them and goes from one keyframe to the next (actorMesh.ts).
 */
import { CYCLE_MS, TILE_UNITS } from "../../rs3-formats/src/units.ts";
import type { CacheClient } from "../../rs3-formats/src/client.ts";
import { decodeSeqType, decodeFramemap, decodeFrame, decodeSkeletalAnim, frameHeader, StepType,
  type Framemap, type SkeletalAnim, type SkeletalTrack } from "../../rs3-formats/src/animation.ts";
import { Index } from "../../rs3-formats/src/archive.ts";

/** Numbers of a matrix: three rows of four. */
export const MATRIX = 12;
/** Of points that no animation moves or fades. */
export const NO_LABEL = 0xffff;

/** How the points of a model's part hang on labels and bones, as the model says it (RS model space, unscaled). */
export interface RigPart { rest: Float32Array; boneIds: Uint16Array; /** labels that alpha steps work on */ faceIds: Uint16Array; skinIds: Uint16Array; skinWeights: Uint8Array; /** for billboards: what turn and stretch steps name */ groups?: Uint16Array }

/** The same by slots, the places in a keyframe of what moves them; slot 0 is for what stays. */
export interface Bindings {
  /** two per point: the label that moves it in classic animations, and the one that fades it */
  labels: Uint16Array;
  /** four per point: the bones that move it in skeletal animations, and how much each does */
  bones: Uint16Array; weights: Uint8Array;
}
/** What the worker keeps of a model to bake its animations. The lists are by slot. */
export interface ActorRig {
  /** with the middle of the points that have it, and their number */
  labels: { id: number; x: number; y: number; z: number; count: number }[];
  fading: number[]; bones: number[];
  groups?: Uint16Array;
  scaleXZ: number; scaleY: number;
}

export interface BakedAnim {
  seq: number;
  /** keyframe start times in ms; the last entry is the end */
  times: Float32Array;
  /** the keyframe that follows the last one when it goes on */
  loopKey: number;
  skeletal: boolean;
  /** per keyframe: a matrix per slot (of labels, or bones when skeletal); then, when it fades anything, how much opacity each label loses (0 to 1) */
  poses: Float32Array;
  /** numbers per keyframe, and where in it the fading ones start (0: there are none) */
  stride: number; fadesAt: number;
  /** for the points of the model, when the animation turns or stretches billboards: keyframes x points x (width, height, turn in radians) */
  stretch: Float32Array | null;
}

/** Gives everything that can move a slot. */
export function bindRig(parts: RigPart[], scaleXZ: number, scaleY: number): { rig: ActorRig; bindings: Bindings[] } {
  const slots = (ids: Set<number>) => { const list = [NO_LABEL, ...ids]; return { list, of: new Map(list.map((id, slot) => [id, slot])) }; };
  const used = (key: "boneIds" | "faceIds") => new Set(parts.flatMap((part) => [...new Set(part[key])]).filter((id) => id !== NO_LABEL));
  const labels = slots(used("boneIds")), fading = slots(used("faceIds"));
  const boneOf = (part: RigPart, i: number) => (part.skinIds[i] === NO_LABEL ? 0 : part.skinIds[i]);
  const bones = slots(new Set(parts.flatMap((part) => [...new Set(part.skinIds.filter((_, i) => part.skinWeights[i]))].map((id) => (id === NO_LABEL ? 0 : id)))));
  const middles = labels.list.map((id) => ({ id, x: 0, y: 0, z: 0, count: 0 }));
  const bindings = parts.map((part): Bindings => {
    const count = part.boneIds.length, out = { labels: new Uint16Array(count * 2), bones: new Uint16Array(count * 4), weights: new Uint8Array(count * 4) };
    for (let v = 0; v < count; v++) {
      const label = labels.of.get(part.boneIds[v])!, middle = middles[label];
      middle.x += part.rest[v * 3]; middle.y += part.rest[v * 3 + 1]; middle.z += part.rest[v * 3 + 2]; middle.count++;
      out.labels[v * 2] = label; out.labels[v * 2 + 1] = fading.of.get(part.faceIds[v])!;
      for (let i = v * 4; i < v * 4 + 4; i++) if (part.skinWeights[i]) { out.bones[i] = bones.of.get(boneOf(part, i))!; out.weights[i] = part.skinWeights[i]; }
      if (!out.weights.subarray(v * 4, v * 4 + 4).some(Boolean)) out.weights[v * 4] = 255; // slot 0
    }
    return out;
  });
  for (const m of middles) { m.x /= m.count || 1; m.y /= m.count || 1; m.z /= m.count || 1; }
  return { rig: { labels: middles, fading: fading.list, bones: bones.list, groups: parts.at(-1)?.groups, scaleXZ, scaleY }, bindings };
}

// ------------------------------------------------------------ 4x4 column-major helpers
type M4 = Float64Array;
const ident = (): M4 => { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
function mul(a: M4, b: M4, out: M4 = new Float64Array(16)): M4 {
  const r = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) {
    r[c * 4 + row] = a[row] * b[c * 4] + a[4 + row] * b[c * 4 + 1] + a[8 + row] * b[c * 4 + 2] + a[12 + row] * b[c * 4 + 3];
  }
  out.set(r); return out;
}
const trans = (x: number, y: number, z: number): M4 => { const m = ident(); m[12] = x; m[13] = y; m[14] = z; return m; };
const scale = (x: number, y: number, z: number): M4 => { const m = ident(); m[0] = x; m[5] = y; m[10] = z; return m; };
function rotX(a: number): M4 { const m = ident(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; }
function rotY(a: number): M4 { const m = ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; }
function rotZ(a: number): M4 { const m = ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; }
/** Euler order "YXZ": R = Ry · Rx · Rz (animation.md §4.2). */
const eulerYXZ = (x: number, y: number, z: number) => mul(mul(rotY(y), rotX(x)), rotZ(z));
function invert(m: M4): M4 {
  // general 4x4 inverse (cofactors)
  const a = m, o = new Float64Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4];
  const b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12];
  const b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return ident();
  det = 1 / det;
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * det; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * det;
  o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * det; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * det;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * det; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * det;
  o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * det; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * det;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * det; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * det;
  o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * det; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * det;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * det; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * det;
  o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * det; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * det;
  return o;
}
/** Split an affine matrix into translation, rotation (pure, as a matrix) and per-axis scale. */
function decompose(m: M4) {
  let sx = Math.hypot(m[0], m[1], m[2]); const sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
  const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
  if (det < 0) sx = -sx;
  const r = ident();
  for (let i = 0; i < 3; i++) { r[i] = m[i] / (sx || 1); r[4 + i] = m[4 + i] / (sy || 1); r[8 + i] = m[8 + i] / (sz || 1); }
  return { t: [m[12], m[13], m[14]], r, s: [sx, sy, sz] };
}

// ------------------------------------------------------------ keyframes
/** Room for the matrices of `slots` slots in every keyframe, the first of which moves nothing. */
function keyframes(count: number, slots: number, fading: number) {
  const fadesAt = fading ? slots * MATRIX : 0, stride = slots * MATRIX + Math.ceil(fading / 4) * 4, poses = new Float32Array(count * stride);
  for (let k = 0; k < count; k++) poses[k * stride] = poses[k * stride + 5] = poses[k * stride + 10] = 1;
  return { poses, stride, fadesAt };
}
/** Puts a matrix in a keyframe: from RS model space to ours, where the scale of the actor is in the points already. */
function writeMatrix(poses: Float32Array, at: number, { scaleXZ, scaleY }: ActorRig, valueAt: (row: number, column: number) => number) {
  const units = [scaleXZ / TILE_UNITS, scaleY / TILE_UNITS, -scaleXZ / TILE_UNITS, 1];
  for (let row = 0; row < 3; row++) for (let column = 0; column < 4; column++) poses[at + row * 4 + column] = (valueAt(row, column) * units[row]) / units[column];
}

// ------------------------------------------------------------ classic (§4.3)
type Frame = { framemap: Framemap; values: Float64Array };
/** Puts a matrix (three rows) in front of the one at `at`. */
function premultiply(a: Float64Array, m: Float64Array, at: number) {
  for (let c = at; c < at + 4; c++) {
    const x = m[c], y = m[c + 4], z = m[c + 8], w = c === at + 3 ? 1 : 0;
    m[c] = a[0] * x + a[1] * y + a[2] * z + a[3] * w;
    m[c + 4] = a[4] * x + a[5] * y + a[6] * z + a[7] * w;
    m[c + 8] = a[8] * x + a[9] * y + a[10] * z + a[11] * w;
  }
}
/** What a step does around a point: `rows` is its 3x3 part. */
function around(out: Float64Array, rows: number[], [x, y, z]: number[]) {
  for (let r = 0; r < 3; r++) {
    const a = rows[r * 3], b = rows[r * 3 + 1], c = rows[r * 3 + 2];
    out[r * 4] = a; out[r * 4 + 1] = b; out[r * 4 + 2] = c;
    out[r * 4 + 3] = [x, y, z][r] - (a * x + b * y + c * z);
  }
  return out;
}
/** The same order as `eulerYXZ`. */
function turnRows(x: number, y: number, z: number) {
  const sx = Math.sin(x), cx = Math.cos(x), sy = Math.sin(y), cy = Math.cos(y), sz = Math.sin(z), cz = Math.cos(z);
  return [cy * cz + sy * sx * sz, sy * sx * cz - cy * sz, sy * cx, cx * sz, cx * cz, -sx, cy * sx * sz - sy * cz, sy * sz + cy * sx * cz, cy * cx];
}

function bakeClassic(rig: ActorRig, frames: Frame[], ticks: number[], totalTicks: number, loopTick: number, seqId: number): BakedAnim {
  const { labels } = rig, slotsOf = slotFinder(labels.map(({ id }) => id)), fades = bakeFades(rig, frames);
  const { poses, stride, fadesAt } = keyframes(frames.length, labels.length, fades ? rig.fading.length : 0);
  const M = new Float64Array(labels.length * MATRIX), A = new Float64Array(MATRIX);
  frames.forEach(({ framemap, values }, k) => {
    M.fill(0);
    for (let at = 0; at < M.length; at += MATRIX) M[at] = M[at + 5] = M[at + 10] = 1;
    const slots = slotsOf(framemap);
    let pivot = [0, 0, 0];
    framemap.steps.forEach((step, s) => {
      const x = values[s * 3], y = values[s * 3 + 1], z = values[s * 3 + 2], mine = slots[s];
      if (step.type === StepType.Origin) {
        // the middle of all points with these labels, as they stand now. RSMV reads the offset without the y flip; animation.md §10 item 3 keeps this open
        let mx = 0, my = 0, mz = 0, count = 0;
        for (const slot of mine) {
          const c = labels[slot], at = slot * MATRIX;
          mx += (M[at] * c.x + M[at + 1] * c.y + M[at + 2] * c.z + M[at + 3]) * c.count;
          my += (M[at + 4] * c.x + M[at + 5] * c.y + M[at + 6] * c.z + M[at + 7]) * c.count;
          mz += (M[at + 8] * c.x + M[at + 9] * c.y + M[at + 10] * c.z + M[at + 11]) * c.count;
          count += c.count;
        }
        pivot = count ? [x + mx / count, y + my / count, z + mz / count] : [x, y, z];
      } else if (!mine.length) return;
      else if (step.type === StepType.Translate) for (const slot of mine) { const at = slot * MATRIX; M[at + 3] += x; M[at + 7] -= y; M[at + 11] += z; }
      else if (step.type === StepType.Rotate && (x || y || z)) { around(A, turnRows(x, y, z), pivot); for (const slot of mine) premultiply(A, M, slot * MATRIX); }
      else if (step.type === StepType.Scale && (x !== 128 || y !== 128 || z !== 128)) { around(A, [x / 128, 0, 0, 0, y / 128, 0, 0, 0, z / 128], pivot); for (const slot of mine) premultiply(A, M, slot * MATRIX); }
    });
    for (let slot = 1; slot < labels.length; slot++) writeMatrix(poses, k * stride + slot * MATRIX, rig, (row, column) => M[slot * MATRIX + row * 4 + column]);
    if (fades) poses.set(fades[k], k * stride + fadesAt);
  });
  const times = new Float32Array(frames.length + 1);
  ticks.forEach((t, i) => (times[i] = t * CYCLE_MS));
  times[frames.length] = totalTicks * CYCLE_MS;
  return { seq: seqId, times, loopKey: Math.max(0, ticks.indexOf(loopTick)), skeletal: false, poses, stride, fadesAt, stretch: bakeStretch(rig, frames) };
}

/** Per step of a framemap, the slots of the labels it works on; `ids` are the labels by slot. */
function slotFinder(ids: number[]) {
  const known = new Map<Framemap, number[][]>(), slots = new Map(ids.map((id, slot) => [id, slot]));
  return (framemap: Framemap) => {
    let found = known.get(framemap);
    if (!found) known.set(framemap, (found = framemap.steps.map((step) => step.labels.flatMap((label) => (label === NO_LABEL ? [] : slots.get(label) ?? [])))));
    return found;
  };
}

/** The alpha steps of classic frames: the opacity each fading label loses, or null when nothing fades. */
function bakeFades(rig: ActorRig, frames: Frame[]): Float32Array[] | null {
  const slotsOf = slotFinder(rig.fading);
  const fades = frames.map(({ framemap, values }) => {
    const lost = new Float32Array(rig.fading.length), slots = slotsOf(framemap);
    framemap.steps.forEach((step, s) => { if (step.type === StepType.Alpha && values[s * 3]) for (const slot of slots[s]) lost[slot] += (values[s * 3] * 8) / 255; });
    return lost;
  });
  return fades.some((lost) => lost.some(Boolean)) ? fades : null;
}

/** The turn and stretch steps of classic frames, or null when there are none for this model. */
function bakeStretch({ groups }: ActorRig, frames: Frame[]): Float32Array | null {
  if (!groups || !frames.some(({ framemap }) => framemap.steps.some((step) => step.type === StepType.Turn || step.type === StepType.Stretch))) return null;
  const out = new Float32Array(frames.length * groups.length * 3);
  frames.forEach(({ framemap, values }, k) => groups.forEach((group, i) => {
    let width = 1, height = 1, turn = 0;
    framemap.steps.forEach((step, s) => {
      if (!step.labels.includes(group)) return;
      if (step.type === StepType.Stretch) { width *= values[s * 3] / 128; height *= values[s * 3 + 1] / 128; }
      if (step.type === StepType.Turn) turn += (values[s * 3] / 16384) * 2 * Math.PI;
    });
    out.set([width, height, turn], (k * groups.length + i) * 3);
  }));
  return out;
}

// ------------------------------------------------------------ skeletal (§5)
function sampleTrack(track: SkeletalTrack, t: number): number {
  const { keys } = track;
  if (!keys.length) return 0;
  if (t <= keys[0].time) return keys[0].v[0];
  for (let k = 0; k + 1 < keys.length; k++) {
    const a = keys[k], b = keys[k + 1];
    if (t > b.time) continue;
    const t0 = a.time, t3 = b.time;
    if (t3 <= t0) return b.v[0];
    // cubic Bézier in (time, value); incoming handle from the right key ([I], animation.md §5.1)
    const t1 = Math.min(t3, Math.max(t0, t0 + a.v[1])), t2 = Math.min(t3, Math.max(t0, t3 - b.v[3]));
    const x0 = a.v[0], x1 = a.v[0] + a.v[2], x2 = b.v[0] - b.v[4], x3 = b.v[0];
    const bez = (p0: number, p1: number, p2: number, p3: number, s: number) => { const u = 1 - s; return u * u * u * p0 + 3 * u * u * s * p1 + 3 * u * s * s * p2 + s * s * s * p3; };
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (bez(t0, t1, t2, t3, mid) < t) lo = mid; else hi = mid; }
    return bez(x0, x1, x2, x3, (lo + hi) / 2);
  }
  return keys[keys.length - 1].v[0];
}

/** Poses per sequence at most; in between, points move in straight lines. */
const MAX_SKELETAL_FRAMES = 96;
function bakeSkeletal(rig: ActorRig, anim: SkeletalAnim, fm: Framemap, range: [number, number] | undefined, loopOffset: number | undefined, seqId: number): BakedAnim {
  const nb = fm.bones.length;
  const mirror = scale(1, 1, -1);
  const isRoot = fm.bones.map((b) => b.parent === 0xffff || b.parent >= nb);
  const bindLocal = fm.bones.map((b) => Float64Array.from(b.bindLocal) as M4);
  const parts = bindLocal.map(decompose);
  const worldOf = (locals: M4[]) => {
    const W: (M4 | null)[] = new Array(nb).fill(null);
    const get = (b: number, depth = 0): M4 => {
      if (W[b]) return W[b]!;
      const p = fm.bones[b].parent;
      W[b] = isRoot[b] || depth > nb ? locals[b] : mul(get(p, depth + 1), locals[b]);
      return W[b]!;
    };
    for (let b = 0; b < nb; b++) get(b);
    return W as M4[];
  };
  const bindWorld = worldOf(bindLocal.map((m, b) => (isRoot[b] ? mul(m, mirror) : m)));
  const invBind = bindWorld.map(invert);
  const byBone = new Map<number, (SkeletalTrack | undefined)[]>();
  for (const tr of anim.tracks) {
    if (tr.type < 1 || tr.type > 9 || tr.bone < 0 || tr.bone >= nb) continue;
    let a = byBone.get(tr.bone);
    if (!a) { a = new Array(9); byBone.set(tr.bone, a); }
    a[tr.type - 1] = { ...tr, keys: tr.keys.filter((k) => k.time !== 0xffff) };
  }
  const [start, end] = range ?? [0, anim.endTime];
  const length = Math.max(1, end - start);
  const step = Math.max(5, Math.ceil(length / MAX_SKELETAL_FRAMES));
  const samples: number[] = [];
  for (let t = 0; t < length; t += step) samples.push(t);
  const { poses, stride, fadesAt } = keyframes(samples.length, rig.bones.length, 0);
  samples.forEach((t0, k) => {
    const t = start + t0;
    const locals = bindLocal.map((m, b) => {
      const tr = byBone.get(b);
      let L = m;
      if (tr) {
        const d = parts[b];
        const has = (i: number) => tr[i] !== undefined;
        const v = (i: number, dflt: number) => (tr[i] ? sampleTrack(tr[i]!, t) : dflt);
        const R = has(0) || has(1) || has(2) ? eulerYXZ(v(0, 0), v(1, 0), v(2, 0)) : d.r;
        const T = has(3) || has(4) || has(5) ? [v(3, 0), v(4, 0), v(5, 0)] : d.t;
        const S = has(6) || has(7) || has(8) ? [v(6, 1), v(7, 1), v(8, 1)] : d.s;
        L = mul(mul(trans(T[0], T[1], T[2]), R), scale(S[0], S[1], S[2]));
      }
      return isRoot[b] ? mul(L, mirror) : L;
    });
    const W = worldOf(locals);
    rig.bones.forEach((bone, slot) => {
      if (!slot) return;
      const K = bone < nb ? mul(W[bone], invBind[bone]) : ident();
      writeMatrix(poses, k * stride + slot * MATRIX, rig, (row, column) => K[column * 4 + row]);
    });
  });
  const times = new Float32Array(samples.length + 1);
  samples.forEach((s, i) => (times[i] = s * CYCLE_MS));
  times[samples.length] = length * CYCLE_MS;
  const loopKey = loopOffset === undefined || loopOffset > length ? 0 : Math.max(0, samples.findIndex((t) => t >= length - loopOffset));
  return { seq: seqId, times, loopKey, skeletal: true, poses, stride, fadesAt, stretch: null };
}

// ------------------------------------------------------------ entry
const framemaps = new Map<number, Promise<Framemap>>();
function framemap(client: CacheClient, id: number) {
  let p = framemaps.get(id);
  if (!p) { p = client.file(Index.AnimBases, id, 0).then((d) => { if (!d) throw new Error(`framemap ${id} missing`); return decodeFramemap(d); }); framemaps.set(id, p); }
  return p;
}

export async function bakeSequence(client: CacheClient, rig: ActorRig, seqId: number): Promise<BakedAnim> {
  const data = await client.fileById(Index.Sequences, seqId);
  if (!data) throw new Error(`sequence ${seqId} missing`);
  const seq = decodeSeqType(data);
  if (seq.skeletal !== undefined) {
    const a = await client.file(Index.SkeletalAnims, seq.skeletal, 0);
    if (!a) throw new Error(`skeletal anim ${seq.skeletal} missing`);
    const anim = decodeSkeletalAnim(a);
    return bakeSkeletal(rig, anim, await framemap(client, anim.framemap), seq.skeletalRange, seq.loopOffset, seqId);
  }
  if (!seq.frames?.length) throw new Error(`sequence ${seqId} has no frames`);
  const frames = await Promise.all(seq.frames.map(async (f) => {
    const d = await client.file(Index.Frames, f.frameGroup, f.frameId);
    if (!d) throw new Error(`frame ${f.frameGroup}.${f.frameId} missing`);
    const fm = await framemap(client, frameHeader(d).framemap);
    return { framemap: fm, values: decodeFrame(d, fm).values };
  }));
  const loopFrame = seq.loopOffset === undefined || seq.loopOffset > frames.length ? 0 : Math.min(frames.length - 1, frames.length - seq.loopOffset);
  return bakeClassic(rig, ...tweenFrames(frames, seq.frames.map((f) => Math.max(1, f.duration)), loopFrame), seqId);
}

/** In-between frames per this many client ticks at most, and at most this many frames per sequence. */
const MAX_TWEEN_FRAMES = 96;
/**
 * Tweening (animation.md §4.4): between two keyframes the transforms are interpolated, not the posed vertices.
 * Lerping vertices shrinks rotating limbs halfway between keys; lerping each step's translate/scale values and the
 * rotation angles (shortest arc, radians) keeps them rigid [I: the NXT client plays classic frames smoothly; RSMV
 * interpolates per label matrix]. Frames are emitted on a 20 ms client-tick grid (coarser for very long sequences);
 * keyframes with different framemaps are not blended.
 */
function tweenFrames(frames: Frame[], durations: number[], loopFrame: number): [Frame[], number[], number, number] {
  const total = durations.reduce((a, b) => a + b, 0);
  const step = Math.max(1, Math.ceil(total / MAX_TWEEN_FRAMES));
  const out: Frame[] = [], ticks: number[] = [];
  let t0 = 0;
  frames.forEach((a, i) => {
    const b = frames[i + 1] ?? frames[loopFrame], d = durations[i];
    for (let k = 0; k < d; k += step) {
      const f = k / d;
      if (k === 0 || b.framemap !== a.framemap) { if (k === 0) { out.push(a); ticks.push(t0); } continue; }
      const v = new Float64Array(a.values.length);
      a.framemap.steps.forEach((st, s) => {
        for (let c = 0; c < 3; c++) {
          const x = a.values[s * 3 + c], y = b.values[s * 3 + c];
          if (st.type === StepType.Rotate) { let dlt = y - x; dlt -= Math.round(dlt / (2 * Math.PI)) * 2 * Math.PI; v[s * 3 + c] = x + dlt * f; }
          else v[s * 3 + c] = x + (y - x) * f;
        }
      });
      out.push({ framemap: a.framemap, values: v }); ticks.push(t0 + k);
    }
    t0 += d;
  });
  return [out, ticks, total, durations.slice(0, loopFrame).reduce((a, b) => a + b, 0)];
}
