import { ByteReader, UnknownFormatError } from "./bytes.ts";
import { readParams } from "./configParts.ts";

/**
 * RS3 animation data, build 950. Spec: docs/formats/animation.md.
 * - sequences: index 20 (group id >> 7, file id & 127)
 * - framemaps: index 1 (group = id, file 0)
 * - classic frames: index 48 (group = frame group, file = frame id)
 * - skeletal animations: index 56 (group = id, file 0)
 */

/** biassmart: 1 byte (b - 0x40) if < 0x80, else 15 bits - 0x4000 (animation.md, primitive types). */
function biasSmart(r: ByteReader) {
  const b0 = r.u8();
  if (b0 < 0x80) return b0 - 0x40;
  return (((b0 & 0x7f) << 8) | r.u8()) - 0x4000;
}

// ---------------------------------------------------------------- sequences (§2)

export interface SeqType {
  /** classic frames in play order: duration in 20 ms units, frame group (index 48) and file id */
  frames?: { duration: number; frameId: number; frameGroup: number }[];
  skeletal?: number;                 // index-56 id
  skeletalRange?: [number, number];  // in 20 ms units
  loopOffset?: number;               // op 2 [I]
  maxLoops?: number;                 // op 8 [I]
  other: Record<number, unknown>;
}

export function decodeSeqType(data: Uint8Array): SeqType {
  const r = new ByteReader(data);
  const t: SeqType = { other: {} };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: {
        const n = r.u16();
        const d = Array.from({ length: n }, () => r.u16()), id = Array.from({ length: n }, () => r.u16()), g = Array.from({ length: n }, () => r.u16());
        t.frames = d.map((duration, i) => ({ duration, frameId: id[i], frameGroup: g[i] }));
        break;
      }
      case 2: t.loopOffset = r.u16(); break;
      case 3: { const n = r.u8(); t.other[op] = Array.from(r.bytes(n)); break; }
      case 4: case 14: case 15: case 16: case 18: t.other[op] = true; break;
      case 5: case 9: case 10: case 11: case 17: case 22: case 27: t.other[op] = r.u8(); break;
      case 6: case 7: case 19: case 24: t.other[op] = r.u16(); break;
      case 8: t.maxLoops = r.u8(); break;
      case 12: { const n = r.u8(); const a = Array.from({ length: n }, () => r.u16()), b = Array.from({ length: n }, () => r.u16()); t.other[op] = [a, b]; break; }
      case 13: {
        const n = r.u16(), list: number[][] = [];
        for (let i = 0; i < n; i++) {
          const k = r.u8();
          if (k === 0) { list.push([]); continue; }
          const e = [r.u16(), r.u8()];
          for (let j = 1; j < k; j++) e.push(r.u16());
          list.push(e);
        }
        t.other[op] = list; break;
      }
      case 20: t.other[op] = Array.from(r.bytes(5)); break;
      case 25: t.skeletal = r.u16(); break;
      case 26: t.skeletalRange = [r.u16(), r.u16()]; break;
      case 112: { const n = r.u16(); const a = Array.from({ length: n }, () => r.u16()), b = Array.from({ length: n }, () => r.u16()); t.other[op] = [a, b]; break; }
      case 119: ((t.other[op] ??= []) as number[][]).push([r.u16(), r.u8()]); break; // once per sound
      case 120: ((t.other[op] ??= []) as number[][]).push([r.u16(), r.u16(), r.u16()]); break;
      case 249: t.other[op] = readParams(r); break;
      default: throw new UnknownFormatError("seq", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("seq", `${r.remaining} trailing bytes`);
  return t;
}

/** Total length in 20 ms units. */
export function seqLength(t: SeqType) {
  if (t.frames) return t.frames.reduce((a, f) => a + f.duration, 0);
  return t.skeletalRange ? t.skeletalRange[1] - t.skeletalRange[0] : 0;
}

// ---------------------------------------------------------------- framemaps (§3)

export const StepType = { Origin: 0, Translate: 1, Rotate: 2, Scale: 3, Alpha: 5, /** these two are for billboards (model.ts) */ Turn: 9, Stretch: 10 } as const;
export interface FramemapBone { parent: number; bindLocal: Float32Array /* 16, column-major */ }
export interface Framemap { steps: { type: number; labels: number[] }[]; bones: FramemapBone[]; skelVersion: number }

export function decodeFramemap(data: Uint8Array): Framemap {
  const r = new ByteReader(data);
  let n = r.u16();
  if (n === 0xffff) { r.u8(); n = r.u16(); }
  const types = Array.from(r.bytes(n));
  r.skip(n);       // unk bool
  r.skip(n * 2);   // unkFFFF
  const counts = Array.from({ length: n }, () => r.varU16());
  const steps = types.map((type, i) => ({ type, labels: Array.from({ length: counts[i] }, () => r.varU16()) }));
  const boneCount = r.u16(), skelVersion = r.u8();
  if (skelVersion > 2) throw new UnknownFormatError("framemap", `skeleton version ${skelVersion}`);
  const bones: FramemapBone[] = [];
  for (let b = 0; b < boneCount; b++) {
    const parent = r.u16();
    const bindLocal = new Float32Array(16);
    for (let i = 0; i < 16; i++) bindLocal[i] = r.f32();
    r.skip(12);
    if (skelVersion === 2) { r.skip(16 * 4); r.u8(); r.f32(); r.u8(); r.u16(); r.u16(); r.u16(); }
    bones.push({ parent, bindLocal });
  }
  const listN = r.u16(); r.skip(listN * 2);
  r.u8(); // foot, always 0
  if (r.remaining) throw new UnknownFormatError("framemap", `${r.remaining} trailing bytes`);
  return { steps, bones, skelVersion };
}

// ---------------------------------------------------------------- classic frames (§4)

export interface ClassicFrame {
  framemap: number;
  /**
   * Per framemap step, x/y/z as read (§4.2): origin/translate/scale raw biassmart (absent: 0, 0, 128 for
   * scale), rotate = atan2(p, q) radians (absent 0), alpha how much more transparent in 1/32 (absent 0),
   * turn in 1/16384 of a turn (absent 0), stretch like scale,
   * other types raw (absent 0). No axis flips applied.
   */
  values: Float64Array;
  present: Uint8Array; // flag & 7 per step
}

/** Decode a frame; the framemap must be the one named in the frame header (`frameHeader`). */
export function frameHeader(data: Uint8Array) { return { framemap: (data[1] << 8) | data[2] }; }

export function decodeFrame(data: Uint8Array, fm: Framemap): ClassicFrame {
  const r = new ByteReader(data);
  const header = r.u8();
  if (header !== 2) throw new UnknownFormatError("frame", `header ${header}`);
  const framemap = r.u16(), flagCount = r.u16();
  const flags = r.bytes(flagCount);
  const steps = fm.steps.length;
  const values = new Float64Array(steps * 3), present = new Uint8Array(steps);
  for (let s = 0; s < Math.max(steps, flagCount); s++) {
    const f = s < flagCount ? flags[s] : 0;
    if (s >= steps) { if (f & 7) throw new UnknownFormatError("frame", `flag for step ${s} beyond framemap ${framemap} (${steps} steps)`); continue; }
    const type = fm.steps[s].type;
    present[s] = f & 7;
    for (let a = 0; a < 3; a++) {
      const has = f & (1 << a);
      let v: number;
      if (type === StepType.Origin || type === StepType.Translate || type === StepType.Alpha || type === StepType.Turn) v = has ? biasSmart(r) : 0;
      else if (type === StepType.Scale || type === StepType.Stretch) v = has ? biasSmart(r) : 128;
      else if (type === 2) { if (has) { const p = biasSmart(r), q = biasSmart(r); v = Math.atan2(p, q); } else v = 0; }
      else if (type === 7) { v = has ? r.varU16() : 0; if (has) biasSmart(r); }
      else v = has ? r.varU16() : 0;
      values[s * 3 + a] = v;
    }
  }
  if (r.remaining) throw new UnknownFormatError("frame", `${r.remaining} trailing bytes (framemap ${framemap})`);
  return { framemap, values, present };
}

// ---------------------------------------------------------------- skeletal animations (§5)

export interface SkeletalKey { time: number; v: Float32Array /* value, out dt, out dv, in dt, in dv */ }
export interface SkeletalTrack { bone: number; type: number; keys: SkeletalKey[] }
export interface SkeletalAnim { framemap: number; endTime: number; tracks: SkeletalTrack[] }

export function decodeSkeletalAnim(data: Uint8Array): SkeletalAnim {
  const r = new ByteReader(data);
  const header = r.u8();
  if (header !== 1) throw new UnknownFormatError("skeletal", `header ${header}`);
  const framemap = r.u16(), endTime = r.u32();
  r.u8();
  const n = r.u16();
  const tracks: SkeletalTrack[] = [];
  for (let i = 0; i < n; i++) {
    r.u8();
    const bone = biasSmart(r), type = r.u8(), keyCount = r.u16();
    r.u8(); r.u16(); r.u8();
    const keys: SkeletalKey[] = [];
    for (let k = 0; k < keyCount; k++) {
      const time = r.u16(), v = new Float32Array(5);
      for (let j = 0; j < 5; j++) v[j] = r.f32();
      keys.push({ time, v });
    }
    tracks.push({ bone, type, keys });
  }
  if (r.remaining) throw new UnknownFormatError("skeletal", `${r.remaining} trailing bytes`);
  return { framemap, endTime, tracks };
}
