import { letGo } from "../../rs3-formats/src/letGo.ts";

/**
 * Renderer-neutral model geometry and per-square batching. Placed (and possibly terrain-contoured)
 * model meshes are transformed in the worker and merged into batches of things that stand together, each small
 * enough for 16-bit indices: few to draw, and what is out of view is left out.
 */
export const AlphaClass = { Opaque: 0, Cutout: 1, Blend: 2, Refract: 3 } as const;
export type AlphaClass = (typeof AlphaClass)[keyof typeof AlphaClass];
export const ALPHA_CLASSES = Object.values(AlphaClass);

/** One model mesh in model space (RS fine units, y up, as produced by the model decoder after its axis fix). */
export interface ModelMesh {
  positions: Float32Array;   // xyz
  normals: Float32Array | null;
  colors: Uint8Array;        // rgba per vertex
  uvs: Float32Array | null;  // uv per vertex, in texture repeats
  indices: Uint32Array;
  material: number;          // material slot (materialRegistry.ts), NO_MATERIAL = plain colour
  alpha: AlphaClass;
}

export interface Batch {
  alpha: AlphaClass;
  positions: Float32Array;   // world, tiles (x east, y up, z = -north)
  normals: Int8Array;
  colors: Uint8Array;        // rgba
  uvs: Float32Array;
  materials: Uint16Array;    // per vertex: material slot of its mesh, then placement index + 1 within the square (0 = not pickable)
  indices: Uint32Array;
}

/** A batch as the card gets it, 24 bytes a point: places as shares of `reach` to both sides of `middle`. */
export interface PackedBatch {
  alpha: AlphaClass;
  /** visual level (terrain.md §2.5) of its locs; the renderer hides levels above the player under a roof */
  level: number;
  /** the minimap does not show it */
  offMap?: boolean;
  middle: [number, number, number];
  reach: number;
  /** half its size along x, y and z */
  half: [number, number, number];
  positions: Int16Array;     // xyz and nothing
  normals: Int8Array;        // xyz and nothing: three numbers would be turned into four by the driver, which keeps both
  colors: Uint8Array;
  uvs: Float16Array;         // as exact as in the cache
  materials: Uint16Array;
  indices: Uint16Array | Uint32Array;
}

/** Transform: model fine-unit vertex -> world tile position. */
export type VertexTransform = (x: number, y: number, z: number, out: Float64Array) => void;
export type NormalTransform = (x: number, y: number, z: number, out: Float64Array) => void;

/** A mesh in its place; `x`, `z`: about where. */
interface Part { mesh: ModelMesh; vt: VertexTransform; nt: NormalTransform; pick: number; x: number; z: number }
const MOST_POINTS = 0xffff;
const pointsOf = (parts: Part[]) => parts.reduce((n, { mesh }) => n + mesh.positions.length / 3, 0);

/** Halves them where they reach farthest until each group is small enough for one batch. */
function together(parts: Part[]): Part[][] {
  if (parts.length < 2 || pointsOf(parts) <= MOST_POINTS) return [parts];
  const size = (axis: "x" | "z") => parts.reduce((most, p) => Math.max(most, p[axis]), -Infinity) - parts.reduce((least, p) => Math.min(least, p[axis]), Infinity);
  const axis = size("x") > size("z") ? "x" : "z", sorted = [...parts].sort((a, b) => a[axis] - b[axis]), half = pointsOf(parts) / 2;
  let cut = 1;
  for (let n = pointsOf(sorted.slice(0, 1)); cut < parts.length - 1 && n < half; cut++) n += sorted[cut].mesh.positions.length / 3;
  return [...together(sorted.slice(0, cut)), ...together(sorted.slice(cut))];
}

function pack(parts: Part[], alpha: AlphaClass, level: number): PackedBatch {
  const points = pointsOf(parts), places = new Float32Array(points * 3), v = new Float64Array(3);
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  const b = {
    normals: new Int8Array(points * 4), colors: new Uint8Array(points * 4), uvs: new Float16Array(points * 2), materials: new Uint16Array(points * 2),
    indices: new (points <= MOST_POINTS ? Uint16Array : Uint32Array)(parts.reduce((n, { mesh }) => n + mesh.indices.length, 0)),
  };
  let first = 0, corner = 0;
  for (const { mesh, vt, nt, pick } of parts) {
    const n = mesh.positions.length / 3;
    for (let i = 0; i < n; i++) {
      const at = first + i;
      vt(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2], v);
      for (let axis = 0; axis < 3; axis++) { places[at * 3 + axis] = v[axis]; low[axis] = Math.min(low[axis], v[axis]); high[axis] = Math.max(high[axis], v[axis]); }
      if (mesh.normals) {
        nt(mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2], v);
        const length = Math.hypot(v[0], v[1], v[2]) || 1;
        for (let axis = 0; axis < 3; axis++) b.normals[at * 4 + axis] = Math.round((v[axis] / length) * 127);
      } else b.normals[at * 4 + 1] = 127;
      b.materials[at * 2] = mesh.material; b.materials[at * 2 + 1] = pick;
    }
    b.colors.set(mesh.colors.subarray(0, n * 4), first * 4);
    if (mesh.uvs) b.uvs.set(mesh.uvs.subarray(0, n * 2), first * 2);
    for (const i of mesh.indices) b.indices[corner++] = i + first;
    first += n;
  }
  const [middle, half] = [0.5, -0.5].map((sign) => high.map((v, axis) => v / 2 + low[axis] * sign)) as [number, number, number][];
  const reach = Math.max(...half) || 1, positions = new Int16Array(points * 4);
  for (let i = 0; i < places.length; i++) positions[Math.floor(i / 3) * 4 + (i % 3)] = Math.round(((places[i] - middle[i % 3]) / reach) * 0x7fff);
  letGo(places);
  return { alpha, level, middle, half, reach, positions, ...b };
}

/** Collects the meshes of one level and merges them. */
export class BatchBuilder {
  private parts: Part[][] = ALPHA_CLASSES.map(() => []);
  add(mesh: ModelMesh, vt: VertexTransform, nt: NormalTransform, x = 0, z = 0, pick = 0) { this.parts[mesh.alpha].push({ mesh, vt, nt, pick, x, z }); }
  build(level = 0): PackedBatch[] { return this.parts.flatMap((parts, alpha) => (parts.length ? together(parts).map((group) => pack(group, alpha as AlphaClass, level)) : [])); }
}

export const batchTransferables = (b: PackedBatch) =>
  [b.positions, b.normals, b.colors, b.uvs, b.materials, b.indices].map((a) => a.buffer as ArrayBuffer);
