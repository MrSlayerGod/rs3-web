import { ByteReader, UnknownFormatError } from "../../rs3-formats/src/bytes.ts";

/**
 * Where water flows and what its waves look like: map square file 8 (water patches) and config group 76 (water types).
 * Spec: docs/formats/terrain.md §5.
 */
export interface WaterPatch {
  x: number; z: number; sizeX: number; sizeZ: number;   // centre and size in tiles, square-local
  angle: number;                                        // about the vertical axis, radians
  flow: [number, number];                               // east, north
  type: number;
}

export function decodeWaterPatches(data: Uint8Array): WaterPatch[] {
  const r = new ByteReader(data);
  return Array.from({ length: r.u8() }, () => {
    const x = r.i8() + 0.5, z = r.u8() + 0.5, sizeX = Math.abs(r.i8()), sizeZ = Math.abs(r.i8());
    r.skip(2 + 4); // height, axis x
    const up = Math.sign(r.f32());
    r.skip(4);
    const angle = r.f32() * 2 * Math.PI * up;
    r.skip(2);
    return { x, z, sizeX, sizeZ, angle, flow: [r.i8() / 50, r.i8() / 50], type: r.u16() };
  });
}

/** The patches over a point, in tiles. */
export function patchesAt(patches: WaterPatch[], x: number, z: number) {
  return patches.filter((p) => {
    const c = Math.cos(p.angle), s = Math.sin(p.angle), dx = x - p.x, dz = z - p.z;
    return Math.abs(dx * c + dz * s) <= p.sizeX / 2 && Math.abs(dz * c - dx * s) <= p.sizeZ / 2;
  });
}

type Pair = [number, number];
export type Triple = [number, number, number];
/** How one wave texture lies and moves. Rotations in degrees. */
export interface WaveLayer { on: boolean; weight: number; speed: number; distortion: number; scale: Pair; offset: Pair; rotation: number; flowRotation: number }

/** Colours 0..1, linear. The defaults are the client's (terrain.md §5.1). */
export interface WaterType {
  /** materials whose picture is a normal map, -1 = none, and the tiles one repeat of each covers */
  waves: Pair; scales: Pair;
  /** the waves as they follow the flow, and the same pictures ten times as large */
  detail: WaveLayer[]; broad: WaveLayer[];
  /** how strong the waves are where nothing flows; how far corners stray from the flow */
  still: number; flowNoise: number;
  /** material of the foam, how bright, and down to which depth (fine units) */
  foam: number; foamScale: number; foamDepth: number;
  reflection: number; glint: number; glintPower: number; glintExtra: number;
  /** metres at which each colour is swallowed, what is seen instead, and from how far */
  extinction: Triple; opaque: Triple; visibility: number;
  /** what it throws of the sun on its bed and on what hangs over it (waterLight.ts) */
  light: ThrownLight;
}
/** Depths and heights in fine units. */
export interface ThrownLight {
  /** thousandths of the sun in each bit of light; how far the waves bend it */
  strength: number; bend: number;
  /** strongest at depth a, b-fold there; none above depth c, all of it from d on; c is also where the bed begins */
  fade: [a: number, b: number, c: number, d: number];
  /** so high over the water it gets less, so high there is none */
  above: Pair;
}

const layer = (l: Partial<WaveLayer>): WaveLayer => ({ on: true, weight: 1, speed: 0.8, distortion: 0.25, scale: [1, 1], offset: [0, 0], rotation: 0, flowRotation: 0, ...l });
const defaults = (): WaterType => ({
  waves: [-1, -1], scales: [1, 1],
  detail: [layer({ speed: 1.1, scale: [-0.87, -1.2] }), layer({ flowRotation: -25 })],
  broad: [layer({ distortion: 0.5, weight: 0.5, scale: [1, 2], rotation: -45 }), layer({ distortion: 0.5, weight: 0.8, speed: 1, scale: [1, 2], flowRotation: 180 })],
  still: 0.5, flowNoise: 0.25, foam: -1, foamScale: 1, foamDepth: 32, reflection: 1, glint: 0.5, glintPower: 800, glintExtra: 0,
  extinction: [7, 75, 300], opaque: [0.616, 0.616, 0.616], visibility: 50,
  light: { strength: 5, bend: 0.18, fade: [2400, 3, 100, 200], above: [700, 2300] },
});

/**
 * Bytes of the opcodes nothing here uses. 12: an older colour; 31, 32: a third wave texture, which no type has; 86-96
 * and 108: light of its own, whose share (108) is 0 in every type; others unknown.
 */
const SKIPPED: Record<number, number> = {
  1: 2, 3: 2, 6: 3, 7: 4, 8: 2, 11: 2, 12: 4, 13: 2, 15: 4, 16: 2, 17: 2, 18: 1, 19: 1, 20: 2, 21: 2, 22: 2, 23: 2, 24: 1, 26: 6, 28: 2, 31: 2, 32: 2,
  84: 4, 85: 1, 86: 2, 87: 2, 88: 8, 89: 4, 90: 4, 91: 4, 92: 1, 93: 4, 94: 4, 95: 4, 96: 1,
  108: 4,
};

export function decodeWaterType(data: Uint8Array): WaterType {
  const r = new ByteReader(data), t = defaults();
  const pair = (): Pair => [r.f32(), r.f32()], triple = (): Triple => [r.f32(), r.f32(), r.f32()];
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    if (op >= 33 && op <= 80) {
      const l = (op < 57 ? t.detail : t.broad)[((op - 33) >> 3) % 3] ?? layer({}); // the third is of the third texture
      switch ((op - 33) & 7) {
        case 0: l.on = r.bool(); break;
        case 1: l.weight = r.f32(); break;
        case 2: l.speed = r.f32(); break;
        case 3: l.distortion = r.f32(); break;
        case 4: l.scale = pair(); break;
        case 5: l.offset = pair(); break;
        case 6: l.rotation = r.f32(); break;
        case 7: l.flowRotation = r.f32(); break;
      }
    } else switch (op) {
      case 2: t.scales[0] = r.u16() / 256; break;
      case 4: t.scales[1] = r.u16() / 256; break;
      case 5: t.reflection = r.u16() / 256; break;
      case 9: t.foam = r.u16(); break;
      case 10: t.foamScale = 256 / r.u16(); break;
      case 14: t.foamDepth = r.u16(); break;
      case 25: t.glint = r.u16() / 256; break;
      case 27: t.glintPower = r.u16(); break;
      case 29: case 30: t.waves[op - 29] = r.u16(); break;
      case 81: t.still = r.f32(); break;
      case 82: t.flowNoise = r.f32(); break;
      case 83: t.glintExtra = r.f32(); break;
      case 97: t.extinction = triple(); break;
      case 98: t.opaque = [r.u8() / 255, r.u8() / 255, r.u8() / 255]; r.skip(1); break;
      case 99: t.visibility = r.f32(); break;
      case 100: t.light.strength = r.f32(); break;
      case 101: t.light.bend = r.f32(); break;
      case 102: case 103: case 104: case 105: t.light.fade[op - 102] = r.f32(); break;
      case 106: case 107: t.light.above[op - 106] = r.f32(); break;
      default:
        if (!(op in SKIPPED)) throw new UnknownFormatError("water type", `opcode ${op}`);
        r.skip(SKIPPED[op]);
    }
  }
  if (r.remaining) throw new UnknownFormatError("water type", `${r.remaining} trailing bytes`);
  return t;
}
