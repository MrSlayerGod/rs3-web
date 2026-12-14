import { ByteReader, UnknownFormatError } from "./bytes.ts";
import { clientHslToRgb } from "./clientColour.ts";

/**
 * RS3 NXT model (index 47, group = model id, file 0). Spec: docs/formats/models.md.
 * Layout A (version <= 3): independent meshes. Layout B (version > 3): one vertex pool + render groups.
 * Output is per draw mesh, with attributes already expanded for that mesh's material.
 */
export const ModelFlag = { Vertices: 0x01, Alpha: 0x02, FaceBones: 0x04, BoneIds: 0x08, Hidden: 0x10, Skin: 0x20 } as const;

export interface ModelDrawMesh {
  material: number;            // -1 = none
  positions: Float32Array;     // xyz, model units (512 per tile), y up
  normals: Float32Array;       // xyz, unit length (0,0,0 where the file has zero normals)
  uvs: Float32Array;           // uv
  colors: Uint8Array | null;   // rgba (packed HSL decoded), null when the file has none
  indices: Uint32Array;        // triangle list into this mesh's vertices
  vertexAlpha: boolean;        // layout A: face alpha present; layout B: render-group flag 0x02
  hsl: Uint16Array | null;     // packed HSL per vertex (source of `colors`, for recolouring)
  boneIds: Uint16Array | null; // per vertex, flag 0x08 (classic frame label groups)
  faceBones: Uint16Array | null; // per vertex (layout B) / per face expanded (layout A), flag 0x04
  skinIds: Uint16Array | null; // per vertex, 4 slots, flag 0x20 (unused slots 0 with weight 0)
  skinWeights: Uint8Array | null; // per vertex, 4 slots, together 255
  skinOverflow: number;        // vertices that had more than 4 skin weights (extra ones dropped)
}
/** A triangle of the model that gives off particles: three points with the label (or the bone) that moves each, -1 for none. */
export interface ParticleSource { /** one of index 61, not of the older kind in index 27 */ system: boolean; id: number; points: Float32Array; labels: number[]; bones: number[] }
/** A flat picture at a point of the model that always faces the camera. `group` is what turn and stretch steps of animations name. */
export interface Billboard { material: number; point: Float32Array; width: number; height: number; hsl: number; opacity: number; label: number; faceLabel: number; bone: number; group: number; /** how much nearer to the camera it is drawn */ nearer: number }
export interface Model { version: number; meshes: ModelDrawMesh[]; billboards: Billboard[]; particles: ParticleSource[]; trailer: { records39: number; records50: number; records18: number } }

/** IEEE half float, big-endian bytes. */
function half(b0: number, b1: number) {
  const h = (b0 << 8) | b1;
  const e = (h >> 10) & 0x1f, m = h & 0x3ff;
  const v = e === 0 ? (m / 1024) * 2 ** -14 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15);
  return h & 0x8000 ? -v : v;
}

/** Packed HSL to RGB bytes through the client's table (clientColour.ts, lighting.md §4.4). */
export function packedHslToRgb(c: number): [number, number, number] {
  return clientHslToRgb(c);
}

function readBillboard(r: ByteReader): Billboard {
  r.u8(); // flags of which nothing is known
  const material = Le.u16(r) - 1;
  r.u16(); // not known
  if (Le.u16(r) !== 1) throw new UnknownFormatError("model", "more billboards in one record");
  const [x, y, z, width, height] = Array.from({ length: 5 }, () => { r.pos += 4; return r.dv.getFloat32(r.pos - 4, true); });
  return { material, point: new Float32Array([x, y, z]), width, height, hsl: Le.u16(r), opacity: r.u8(), label: Le.u16(r), faceLabel: Le.u16(r), bone: Le.i16(r), group: Le.u16(r), nearer: r.u8() };
}

function readParticleSource(r: ByteReader): ParticleSource {
  const type = Le.u16(r), points = new Float32Array(9), labels: number[] = [], bones: number[] = [];
  for (let i = 0; i < 3; i++) {
    for (let axis = 0; axis < 3; axis++) { points[i * 3 + axis] = r.dv.getFloat32(r.pos, true); r.pos += 4; }
    labels.push(Le.i16(r)); bones.push(Le.i16(r));
  }
  return { system: (type & 0x8000) !== 0, id: type & 0x7fff, points, labels, bones };
}

class Le {
  static i16(r: ByteReader) { const v = r.dv.getInt16(r.pos, true); r.pos += 2; return v; }
  static u16(r: ByteReader) { const v = r.dv.getUint16(r.pos, true); r.pos += 2; return v; }
  static u32(r: ByteReader) { const v = r.dv.getUint32(r.pos, true); r.pos += 4; return v; }
}

function readVertexPool(r: ByteReader, count: number, posFormat: number, build: number) {
  const positions = new Float32Array(count * 3);
  if (r.remaining < count * 6) throw new UnknownFormatError("model", "truncated positions");
  if (posFormat === 0) for (let i = 0; i < count * 3; i++) positions[i] = Le.i16(r);
  else if (posFormat === 1) for (let i = 0; i < count * 3; i++) positions[i] = r.f32();
  else throw new UnknownFormatError("model", `unknown position format ${posFormat}`);
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = build >= 887 ? r.i8() : Le.i16(r), y = build >= 887 ? r.i8() : Le.i16(r), z = build >= 887 ? r.i8() : Le.i16(r);
    const len = Math.hypot(x, y, z);
    if (len > 0) { normals[i * 3] = x / len; normals[i * 3 + 1] = y / len; normals[i * 3 + 2] = z / len; }
  }
  if (build >= 906) r.skip(count * 4); // tangents (2 x i16, encoding unknown)
  const uvs = new Float32Array(count * 2);
  if (build >= 887) for (let i = 0; i < count * 2; i++) { uvs[i] = half(r.buf[r.pos], r.buf[r.pos + 1]); r.pos += 2; }
  else for (let i = 0; i < count * 2; i++) { uvs[i] = r.dv.getFloat32(r.pos, true); r.pos += 4; }
  return { positions, normals, uvs };
}

function colorsFromHsl(hsl: Uint16Array, alpha: Uint8Array | null) {
  const out = new Uint8Array(hsl.length * 4);
  for (let i = 0; i < hsl.length; i++) {
    out.set(packedHslToRgb(hsl[i]), i * 4);
    out[i * 4 + 3] = alpha ? alpha[i] : 255;
  }
  return out;
}

interface Pool {
  positions: Float32Array; normals: Float32Array; uvs: Float32Array; colors: Uint8Array | null; hsl: Uint16Array | null;
  boneIds: Uint16Array | null; faceBones: Uint16Array | null; skinIds: Uint16Array | null; skinWeights: Uint8Array | null;
}

/** Copy `width` values per vertex for the vertices in `order`. */
function pick<T extends Uint8Array | Uint16Array | Float32Array>(src: T | null, order: number[], width: number): T | null {
  if (!src) return null;
  const out = new (src.constructor as { new (n: number): T })(order.length * width);
  order.forEach((v, i) => out.set(src.subarray(v * width, v * width + width), i * width));
  return out;
}

/** Compact a shared pool to the vertices one render group uses. */
function extract(pool: Pool, idx: Uint32Array) {
  const remap = new Map<number, number>();
  const order: number[] = [];
  const indices = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    let v = remap.get(idx[i]);
    if (v === undefined) { v = order.length; remap.set(idx[i], v); order.push(idx[i]); }
    indices[i] = v;
  }
  return {
    positions: pick(pool.positions, order, 3)!, normals: pick(pool.normals, order, 3)!, uvs: pick(pool.uvs, order, 2)!,
    colors: pick(pool.colors, order, 4), hsl: pick(pool.hsl, order, 1), boneIds: pick(pool.boneIds, order, 1),
    faceBones: pick(pool.faceBones, order, 1), skinIds: pick(pool.skinIds, order, 4), skinWeights: pick(pool.skinWeights, order, 4), indices,
  };
}

/**
 * How many indices each render group has. The file has 16 bits for it, which five models of 952 overflow. What fits the file to its last byte is
 * the number: one more 65,536 where the next group, or what comes after the last one, is not where it should be. [I]: the client's own way is unknown.
 */
function groupSizes(r: ByteReader, groups: number, width: number, after: number): number[] {
  const end = r.pos + r.remaining - after, HEADER = 10;
  const from = (pos: number, left: number): number[] | null => {
    if (!left) return pos === end ? [] : null;
    if (pos + HEADER > end) return null;
    for (let n = r.dv.getUint16(pos + 8, true); pos + HEADER + n * width <= end; n += 0x10000) { const rest = from(pos + HEADER + n * width, left - 1); if (rest) return [n, ...rest]; }
    return null;
  };
  const sizes = from(r.pos, groups);
  if (!sizes) throw new UnknownFormatError("model", "render groups that do not fit the file");
  return sizes;
}

export function decodeModel(data: Uint8Array, build: number): Model {
  const r = new ByteReader(data);
  r.u8(); // format
  const version = r.u8();
  r.u8(); // always 0x0f
  const meshCount = r.u8();
  r.u8(); // unkCount0
  const c1 = r.u8(), c2 = r.u8(), c3 = r.u8();
  const c4 = version >= 5 ? r.u8() : 0;
  void c4;
  const sizes = build >= 923 ? [39, 50, 18] : [37, 44, 16], trailerSize = c1 * sizes[0] + c2 * sizes[1] + c3 * sizes[2];
  const meshes: ModelDrawMesh[] = [];

  if (version <= 3) {
    for (let m = 0; m < meshCount; m++) {
      const flags = r.u8();
      r.u32();
      const material = Le.u16(r) - 1;
      const faceCount = Le.u16(r);
      const faceHsl = flags & ModelFlag.Vertices ? new Uint16Array(faceCount) : null;
      if (faceHsl) for (let i = 0; i < faceCount; i++) faceHsl[i] = Le.u16(r);
      const faceAlpha = flags & ModelFlag.Alpha ? r.bytes(faceCount).slice() : null;
      let faceBoneArr: Uint16Array | null = null;
      if (flags & ModelFlag.FaceBones) { faceBoneArr = new Uint16Array(faceCount); for (let i = 0; i < faceCount; i++) faceBoneArr[i] = Le.u16(r); }
      const lods = r.u8();
      let lod0: Uint32Array | null = null;
      for (let l = 0; l < lods; l++) {
        const n = Le.u16(r);
        const idx = new Uint32Array(n);
        for (let i = 0; i < n; i++) idx[i] = Le.u16(r);
        if (l === 0) lod0 = idx;
      }
      if (!(flags & ModelFlag.Vertices)) continue;
      const vcount = Le.u16(r);
      const pool = readVertexPool(r, vcount, 0, build);
      let poolBones: Uint16Array | null = null;
      if (flags & ModelFlag.BoneIds) { poolBones = new Uint16Array(vcount); for (let i = 0; i < vcount; i++) poolBones[i] = Le.u16(r); }
      if (flags & ModelFlag.Skin) { const k = Le.u32(r); r.skip(k * 3); } // layout A skin: not exercised (every mirrored model is version 5)
      if (flags & ModelFlag.Hidden || !lod0 || lod0.length === 0) continue;
      // per-face colour: un-index so each face keeps its own colour (spec §7.8)
      const nTri = Math.floor(lod0.length / 3);
      const positions = new Float32Array(nTri * 9), normals = new Float32Array(nTri * 9), uvs = new Float32Array(nTri * 6);
      const colors = faceHsl ? new Uint8Array(nTri * 12) : null;
      const hsl = faceHsl ? new Uint16Array(nTri * 3) : null;
      const boneIds = poolBones ? new Uint16Array(nTri * 3) : null;
      const faceBones = faceBoneArr ? new Uint16Array(nTri * 3) : null;
      for (let f = 0; f < nTri; f++) {
        const rgb = faceHsl ? packedHslToRgb(faceHsl[f]) : null;
        for (let k = 0; k < 3; k++) {
          const v = lod0[f * 3 + k], o = f * 3 + k;
          positions.set(pool.positions.subarray(v * 3, v * 3 + 3), o * 3);
          normals.set(pool.normals.subarray(v * 3, v * 3 + 3), o * 3);
          uvs.set(pool.uvs.subarray(v * 2, v * 2 + 2), o * 2);
          if (colors && rgb) { colors.set(rgb, o * 4); colors[o * 4 + 3] = faceAlpha ? faceAlpha[f] : 255; hsl![o] = faceHsl![f]; }
          if (boneIds) boneIds[o] = poolBones![v];
          if (faceBones) faceBones[o] = faceBoneArr![f];
        }
      }
      const indices = new Uint32Array(nTri * 3).map((_, i) => i);
      meshes.push({ material, positions, normals, uvs, colors, indices, vertexAlpha: !!faceAlpha, hsl, boneIds, faceBones, skinIds: null, skinWeights: null, skinOverflow: 0 });
    }
  } else {
    const flags = r.u8();
    const posFormat = r.u8();
    Le.u16(r); // face count
    const vcount = Le.u32(r);
    let pool: Pool = { positions: new Float32Array(0), normals: new Float32Array(0), uvs: new Float32Array(0), colors: null, hsl: null, boneIds: null, faceBones: null, skinIds: null, skinWeights: null };
    if (flags & ModelFlag.Vertices) pool = { ...pool, ...readVertexPool(r, vcount, posFormat, build) };
    const u16s = () => { const a = new Uint16Array(vcount); for (let i = 0; i < vcount; i++) a[i] = Le.u16(r); return a; };
    if (flags & ModelFlag.BoneIds) pool.boneIds = u16s();
    let skinOverflow = 0;
    if (flags & ModelFlag.Skin) {
      const ids = new Uint16Array(vcount * 4), weights = new Uint8Array(vcount * 4);
      for (let v = 0; v < vcount; v++) {
        const k = Le.u16(r);
        for (let j = 0; j < k; j++) { const id = Le.u16(r); if (j < 4) ids[v * 4 + j] = id; }
        const k2 = Le.u16(r);
        // a weight of 0 stands for what the others leave of 255 (docs/formats/models.md §6.1)
        for (let j = 0, left = 255; j < k2; j++) { const w = r.u8() || left; left = Math.max(0, left - w); if (j < 4) weights[v * 4 + j] = w; }
        if (k > 4 || k2 > 4) skinOverflow++;
      }
      pool.skinIds = ids; pool.skinWeights = weights;
    }
    if (flags & ModelFlag.Vertices) {
      pool.hsl = u16s();
      const alpha = r.bytes(vcount).slice();
      pool.colors = colorsFromHsl(pool.hsl, alpha);
    }
    if (flags & ModelFlag.FaceBones) pool.faceBones = u16s();
    const counts = groupSizes(r, meshCount, vcount <= 0xffff ? 2 : 4, trailerSize);
    for (let g = 0; g < meshCount; g++) {
      const gflags = r.u8();
      r.u32();
      const material = Le.u16(r) - 1;
      r.u8(); // unkbyte2
      r.skip(2);
      const n = counts[g];
      const idx = new Uint32Array(n);
      if (vcount <= 0xffff) for (let i = 0; i < n; i++) idx[i] = Le.u16(r);
      else for (let i = 0; i < n; i++) idx[i] = r.u32();
      if (gflags & ModelFlag.Hidden || n === 0 || !(flags & ModelFlag.Vertices)) continue;
      const e = extract(pool, idx);
      meshes.push({ material, ...e, vertexAlpha: !!(gflags & ModelFlag.Alpha), skinOverflow });
    }
  }
  const billboards = build >= 923 ? Array.from({ length: c1 }, () => readBillboard(r)) : (r.skip(c1 * sizes[0]), []);
  const particles = build >= 923 ? Array.from({ length: c2 }, () => readParticleSource(r)) : (r.skip(c2 * sizes[1]), []);
  r.skip(c3 * sizes[2]);
  if (r.remaining) throw new UnknownFormatError("model", `${r.remaining} trailing bytes (version ${version})`);
  return { version, meshes, billboards, particles, trailer: { records39: c1, records50: c2, records18: c3 } };
}
