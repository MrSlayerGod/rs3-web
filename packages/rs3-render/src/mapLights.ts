import { TILE_UNITS } from "../../rs3-formats/src/units.ts";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";
import { ByteReader } from "../../rs3-formats/src/bytes.ts";
import { packedHslToRgb } from "../../rs3-formats/src/model.ts";

/** Lamps, torches and fires of a map square: map square file 7 and config group 31. Spec: docs/formats/lighting.md §2.4. */
export interface MapLight {
  x: number; z: number;        // tiles, square-local
  height: number;              // above the ground of `plane`, tiles
  plane: number;
  /** whether it also shines on the levels above and below its own */
  above: boolean; below: boolean;
  radius: number;              // tiles
  /** the tiles it reaches, by row from south to north: the first one in its square of 2 x radius each way, and how many */
  rows: [first: number, count: number][];
  colour: [number, number, number]; // 0..1, taken as linear
  intensity: number;
  falloff: number;             // how fast it gets weaker towards the radius
  wrap: number;                // 0..1: how far it reaches around things
  wave: LightWave;
  phase: number;               // 0..2047
  /** the others are off until the server turns them on */
  enabled: boolean;
}

/** How the strength changes: value = (offset + amplitude x shape) / 2048, the shape runs at `speed` / 50 steps of 2048 per ms. */
export interface LightWave { shape: number; speed: number; offset: number; amplitude: number }
const STEADY: LightWave = { shape: 0, speed: 2048, offset: 0, amplitude: 2048 };
const wave = (shape: number, offset: number, amplitude: number, speed: number): LightWave => ({ shape, speed, offset, amplitude });
/** The client's own kinds 2..16; kind 31 names a config instead. */
const WAVES: Record<number, LightWave> = {
  2: wave(1, 0, 2048, 2048), 3: wave(1, 0, 2048, 4096), 4: wave(4, 0, 2048, 2048), 5: wave(4, 0, 2048, 8192),
  6: wave(3, 1280, 768, 2048), 7: wave(3, 1280, 768, 4096), 8: wave(3, 1024, 1024, 2048), 9: wave(3, 1024, 1024, 4096),
  10: wave(3, 1536, 512, 2048), 11: wave(3, 1536, 512, 4096), 12: wave(2, 0, 2048, 2048), 13: wave(2, 0, 2048, 8192),
  14: wave(1, 1280, 768, 2048), 15: wave(1, 1536, 512, 4096), 16: wave(1, 1792, 256, 8192),
};
const CONFIG_KIND = 31;

/** A light config; what the newer opcodes do is unknown, so a light with one of those burns as the rest says. */
export function decodeLightWave(data: Uint8Array): LightWave {
  const r = new ByteReader(data), w = { ...STEADY };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    if (op === 1) w.shape = r.u8();
    else if (op === 2) w.speed = r.u16();
    else if (op === 3) w.offset = r.u16();
    else if (op === 4) w.amplitude = r.u16();
    else if (op === 9) continue;
    else if (op <= 13) r.skip(4);
    else break;
  }
  return w;
}

export function decodeMapLights(data: Uint8Array, configs: ReadonlyMap<number, LightWave> = new Map()): MapLight[] {
  const r = new ByteReader(data);
  return Array.from({ length: r.u8() }, () => {
    const flags = r.u8(), x = r.u16() / TILE_UNITS, z = r.u16() / TILE_UNITS, height = r.u16() / TILE_UNITS, tiles = r.u8();
    const rows = Array.from({ length: 2 * tiles + 1 }, (): [number, number] => { const first = Math.min(r.u8(), 2 * tiles); return [first, Math.min(r.u8(), 2 * tiles + 1 - first)]; });
    const [red, green, blue] = packedHslToRgb(r.u16()), kindAndPhase = r.u8(), kind = kindAndPhase & 31;
    r.skip(2);
    const config = kind === CONFIG_KIND ? configs.get(r.u16()) : undefined;
    const intensity = r.f32(), falloff = Math.min(10, Math.max(0.1, r.f32())), wrap = Math.min(1, Math.max(0, r.f32()));
    r.skip(1 + 4); // shadows: whether and how strong
    const enabled = r.u8() === 1;
    r.skip(4 * 4 + 3 * 2 + 1);
    return { x, z, height, plane: flags & 7, above: !!(flags & 8), below: !!(flags & 16), radius: tiles + 0.5, rows, colour: [red / 255, green / 255, blue / 255], intensity, falloff, wrap, wave: config ?? WAVES[kind] ?? STEADY, phase: 8 * (kindAndPhase & 0xe0), enabled };
  });
}

const perlin = new ImprovedNoise();
/** 0..1 by the client's wave shapes: 1 sine, 2 sawtooth, 3 flicker, 4 on and off, 5 triangle. */
function shapeAt(shape: number, t: number) {
  switch (shape) {
    case 1: return (Math.sin((t / 2048) * 2 * Math.PI) + 1) / 2;
    case 2: return t / 2048;
    case 3: return (perlin.noise(t / 256, 0.6, 0.8) + 1) / 2;
    case 4: return t & 1024 ? 1 : 0;
    case 5: return 1 - Math.abs(t - 1024) / 1024;
    default: return 1;
  }
}
/** The strength of a light at a time in ms, relative to its intensity. */
export const waveAt = ({ shape, speed, offset, amplitude }: LightWave, phase: number, ms: number) =>
  (offset + amplitude * shapeAt(shape, (phase + (speed * ms) / 50) % 2048)) / 2048;
