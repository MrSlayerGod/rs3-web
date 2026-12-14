import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * Particle effects (docs/formats/particles.md): systems of emitters (index 61, one file per group) and the older
 * single emitters and effectors (index 27, groups 0 and 1). Lengths are in model units, 512 to a tile, y up.
 */
export type Vec3 = [x: number, y: number, z: number];

/** Values at growing times, straight in between. */
export interface Line { times: number[]; values: number[][] }
/** A curve through keys. Only colours take the straight way from key to key. */
export interface Curve { smooth: Line; straight: Line }

export function valueAt({ times, values }: Line, time: number, component = 0): number {
  if (!times.length) return 0;
  if (time <= times[0]) return values[0][component];
  for (let i = 1; i < times.length; i++) if (time < times[i]) {
    const part = (time - times[i - 1]) / (times[i] - times[i - 1]), from = values[i - 1][component];
    return from + (values[i][component] - from) * part;
  }
  return values[values.length - 1][component];
}

export const ShapeKind = { Point: 0, Segment: 1, Rectangle: 2, Box: 3, Disc: 4, Cylinder: 5, Sphere: 6, Hemisphere: 7, Arc: 8 } as const;
/** Where particles start or head for. `sizes`: half sizes; a radius; inner and outer radius and height; or a radius and two angles. */
export interface Shape { kind: number; surfaceOnly: boolean; offset: Vec3; /** radians, about y, then x, then z */ rotation: Vec3; sizes: number[] }

export type Module =
  | { kind: "spawn"; start: Shape; target: Shape; targetFromStart: boolean; once: boolean; backwards: boolean; arrives: boolean;
      /** this many every `period` seconds, and one for every `spacing` the emitter moves */ count: number; period: number; spacing: number;
      /** a longer step of the emitter is not a movement */ longestStep: number; life: [number, number]; speed: [number, number]; inherits: number }
  | { kind: "colour"; colour: Curve; alpha: Curve; colourBySeed: Curve; alphaBySeed: Curve }
  | { kind: "gravity"; min: Curve; max: Curve }
  | { kind: "attract"; to: Curve; strength: Curve }
  | { kind: "rotate"; min: number; max: number; byAgeMin: Curve; byAgeMax: Curve }
  | { kind: "size"; square: boolean; width: [number, number]; height: [number, number]; byAge: [Curve, Curve, Curve, Curve] }
  | { kind: "turbulence"; min: Curve; max: Curve }
  | { kind: "frames"; perSecond: number }
  | { kind: "accelerate"; min: number; max: number; byAgeMin: Curve; byAgeMax: Curve };

export const Facing = { Camera: 0, Velocity: 1, Plane: 2, Path: 3 } as const;
export interface SystemEmitter {
  name: string; facing: number; material: number;
  additive: boolean;
  /** bends what is behind it instead of being drawn */
  distorts: boolean;
  /** particles move along with the emitter */
  local: boolean; diesWithSource: boolean; restarts: boolean;
  most: number; columns: number; rows: number;
  /** the texture moves over each particle: how fast, from where, and how far from the middle it starts to fade (1: not) */
  scroll: [number, number]; scrollFrom: [number, number]; fadesFrom: number; scrolls: boolean;
  /** seconds */
  prewarm: number; delay: number; duration: number;
  offset: Vec3; rotation: Vec3;
  modules: Module[];
}
/** `plays`: how many times, 0 for as long as it is there. */
export interface ParticleSystem { name: string; plays: number; emitters: SystemEmitter[] }

export function decodeParticleSystem(data: Uint8Array): ParticleSystem {
  const r = new ByteReader(data), version = r.u8();
  if (version !== 8) throw new UnknownFormatError("particle system", `version ${version}`);
  const name = text(r), plays = r.u8(), emitters = list(r.u8(), () => readEmitter(r));
  if (r.bytes(r.remaining).some((b) => b !== 0)) throw new UnknownFormatError("particle system", "trailing bytes"); // files are padded to 50000 bytes
  return { name, plays, emitters };
}

const list = <T>(count: number, read: () => T): T[] => Array.from({ length: count }, read);
const text = (r: ByteReader) => (r.u8() !== 0 ? "" : r.cstring());
const vec3 = (r: ByteReader): Vec3 => [r.f32(), r.f32(), r.f32()];
const pair = (r: ByteReader): [number, number] => [r.f32(), r.f32()];

function readEmitter(r: ByteReader): SystemEmitter {
  const name = text(r);
  if (r.u8() === 1) throw new UnknownFormatError("particle system", "ribbon emitter");
  const facing = r.u8(), mode = r.u8(), flags = r.u8(), material = r.u16(), most = r.u16(), columns = Math.max(1, r.u8()), rows = Math.max(1, r.u8());
  const scroll = pair(r), scrollFrom = pair(r), fadesFrom = r.f32();
  r.u8(); // how it follows its source: not known
  const prewarm = r.f32(), delay = r.f32(), duration = r.f32(), offset = vec3(r), rotation = vec3(r);
  const read = list(r.u8(), () => readModule(r));
  return {
    name, facing, material, additive: mode === 1, distorts: mode === 2, local: (flags & 4) !== 0, diesWithSource: (flags & 8) !== 0, restarts: (flags & 16) !== 0,
    most, columns, rows, scroll, scrollFrom, fadesFrom, scrolls: read.includes("scrolls"), prewarm, delay, duration, offset, rotation,
    modules: read.filter((m): m is Module => typeof m === "object"),
  };
}

const SMOOTH_POINTS = 10;
function readCurve(r: ByteReader, size: number): Curve {
  const count = r.u8(), value = () => list(size, () => r.f32());
  const keys = list(count, () => {
    const time = r.f32(), at = value();
    return count === 1 ? { time, at, handleTime: time, handle: at } : { time, at, handleTime: r.f32(), handle: value() };
  });
  const straight = { times: keys.map((k) => k.time), values: keys.map((k) => k.at) };
  if (count < 2) return { smooth: straight, straight };
  // the keys come in pairs, each a cubic curve in time and value; the client keeps ten points of it
  const smooth: Line = { times: [], values: [] };
  for (let i = 0; i + 1 < count; i += 2) {
    const a = keys[i], b = keys[i + 1];
    for (let point = 0; point < SMOOTH_POINTS; point++) {
      const time = a.time + ((b.time - a.time) * point) / (SMOOTH_POINTS - 1);
      let low = 0, high = 1;
      for (let step = 0; step < 24; step++) { const u = (low + high) / 2; if (cubic(a.time, a.handleTime, b.handleTime, b.time, u) < time) low = u; else high = u; }
      smooth.times.push(time);
      smooth.values.push(a.at.map((_, c) => cubic(a.at[c], a.handle[c], b.handle[c], b.at[c], low)));
    }
  }
  return { smooth, straight };
}
const cubic = (p0: number, p1: number, p2: number, p3: number, u: number) => { const v = 1 - u; return v * v * v * p0 + 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u * p3; };

const SIZES: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 1, 5: 3, 6: 1, 7: 1, 8: 3 };
function readShape(r: ByteReader): Shape {
  const kind = r.u8(), surfaceOnly = r.u8() === 1, offset = vec3(r), rotation = vec3(r), sizes = list(SIZES[kind] ?? 0, () => r.f32());
  const whole = kind >= ShapeKind.Segment && kind <= ShapeKind.Box;
  return { kind, surfaceOnly, offset, rotation, sizes: whole ? sizes.map((v) => v / 2) : sizes };
}

/** "scrolls" and "light" are modules without values of use to us. */
function readModule(r: ByteReader): Module | "scrolls" | "light" {
  const type = r.u8(), curve = (size = 1) => readCurve(r, size);
  switch (type) {
    case 0: {
      const flags = r.u8(), start = readShape(r), target = readShape(r);
      return {
        kind: "spawn", start, target, targetFromStart: (flags & 1) !== 0, once: (flags & 2) !== 0, backwards: (flags & 4) !== 0, arrives: (flags & 8) !== 0,
        count: r.f32(), period: r.f32(), spacing: r.f32(), longestStep: r.f32(), life: pair(r), speed: pair(r), inherits: r.f32(),
      };
    }
    case 1: return { kind: "colour", colour: curve(3), alpha: curve(), colourBySeed: curve(3), alphaBySeed: curve() };
    case 2: return { kind: "gravity", min: curve(), max: curve() };
    case 4: return { kind: "attract", to: curve(3), strength: curve() };
    case 5: return { kind: "rotate", min: r.f32(), max: r.f32(), byAgeMin: curve(), byAgeMax: curve() };
    case 6: return { kind: "size", square: r.u8() === 1, width: pair(r), height: pair(r), byAge: [curve(), curve(), curve(), curve()] };
    case 7: return { kind: "turbulence", min: curve(), max: curve() };
    case 8: return { kind: "frames", perSecond: r.u8() };
    case 9: return { kind: "accelerate", min: r.f32(), max: r.f32(), byAgeMin: curve(), byAgeMax: curve() };
    case 10: r.skip(3); return "light";
    case 14: r.skip(9); return "scrolls";
    default: throw new UnknownFormatError("particle system", `module ${type}`);
  }
}

/** An emitter of the older kind. Speeds in units a second, times in seconds, angles in radians, colours 0 to 255. */
export interface OldEmitter {
  /** from x towards z, and from straight up */
  azimuth: [number, number]; elevation: [number, number];
  speed: [number, number]; size: [number, number]; life: [number, number]; perSecond: [number, number];
  /** what a value changes to, how fast, and until when */
  endSpeed: Change | null; endSize: Change | null;
  /** slows down with the distance (1) or its square (2) */
  slowing: 0 | 1 | 2; slowed: number;
  colour: [from: number[], to: number[]]; channelsApart: boolean;
  endColour: { to: number[]; rates: number[]; until: number; alphaUntil: number } | null;
  material: number;
  spin: [number, number]; angle: [number, number]; angleSteps: number;
  /** effectors (group 1) that push all its particles */
  pushedBy: number[];
}
export interface Change { to: number; rate: number; until: number }

const TICKS = 50;
/** 2048ths of a turn, as -half to half a turn */
const turn = (v: number) => { const a = ((v % 2048) + 2048) % 2048; return ((a > 1024 ? a - 2048 : a) / 1024) * Math.PI; };

export function decodeOldEmitter(data: Uint8Array): OldEmitter {
  const r = new ByteReader(data), u16s = (): [number, number] => [r.u16(), r.u16()], ids = () => list(r.u8(), () => r.u16());
  const SPEED = (4 * TICKS) / (1 << 20), SIZE = 4;
  let azimuth: [number, number] = [0, 0], elevation: [number, number] = [0, 0], speed: [number, number] = [0, 0], size: [number, number] = [0, 0], life: [number, number] = [0, 0], perSecond: [number, number] = [0, 0];
  let endSpeed = -1, speedPercent = 100, endSize = -1, sizePercent = 100, colours = [[0, 0, 0, 0], [0, 0, 0, 0]], endColour: number[] | null = null, colourPercent = 100, alphaPercent = 100;
  let slowing: 0 | 1 | 2 = 0, slowed = 0, channelsApart = false, material = -1, spin: [number, number] = [0, 0], angle: [number, number] = [0, 0], angleSteps = 0, pushedBy: number[] = [];
  const argb = () => { const a = r.u8(); return [r.u8(), r.u8(), r.u8(), a]; };
  const RADIANS = 1 / 325.94931;
  for (let op = r.u8(); op !== 0; op = r.u8()) switch (op) {
    case 1: azimuth = ordered(u16s()).map((v) => v * RADIANS) as [number, number]; elevation = ordered(u16s()).map((v) => v * RADIANS) as [number, number]; break;
    case 2: case 19: r.u8(); break;
    case 3: speed = [r.i32() * SPEED, r.i32() * SPEED]; break;
    case 4: slowing = r.u8() as 0 | 1 | 2; slowed = r.i8(); break;
    case 5: { const v = r.u16() * SIZE; size = [v, v]; break; }
    case 6: colours = [argb(), argb()]; break;
    case 7: life = u16s().map((v) => v / TICKS) as [number, number]; break;
    case 8: perSecond = u16s().map((v) => (v * TICKS) / 64) as [number, number]; break;
    case 9: case 25: ids(); break; // effectors of other models nearby: not done
    case 10: pushedBy = ids(); break;
    case 12: case 13: r.u8(); break; // lowest and highest floor it may reach: not done
    case 14: case 17: r.u16(); break;
    case 15: material = r.u16(); break;
    case 16: r.skip(6); break;
    case 18: endColour = argb(); break;
    case 20: colourPercent = r.u8(); break;
    case 21: alphaPercent = r.u8(); break;
    case 22: endSpeed = r.i32(); break;
    case 23: speedPercent = r.u8(); break;
    case 24: channelsApart = true; break;
    case 27: endSize = r.u16(); break;
    case 28: sizePercent = r.u8(); break;
    case 29: { const two = r.bool(), a = turn(r.i16()) * TICKS; spin = [a, two ? turn(r.i16()) * TICKS : a]; break; }
    case 31: size = u16s().map((v) => v * SIZE) as [number, number]; break;
    case 35: { const two = r.bool(), a = turn(r.i16()); angle = [a, two ? turn(r.i16()) : a]; if (two) angleSteps = r.u8(); break; }
    case 11: case 26: case 30: case 32: case 33: case 34: case 36: case 37: break;
    default: throw new UnknownFormatError("particle emitter", `unknown opcode ${op} at ${r.pos - 1}`);
  }
  const change = ([min, max]: [number, number], to: number, percent: number): Change | null => {
    if (min === max && min === to) return null;
    const until = (percent * life[1]) / 100;
    return { to, until, rate: until > 0 ? (to - (min + max) / 2) / until : 0 };
  };
  const [from, to] = colours, unchanged = endColour && endColour.every((v, i) => v === from[i] && v === to[i]);
  if (!(from[3] || to[3]) || (!to[3] && !alphaPercent)) from[3] = to[3] = 255; // no opacity given at all
  if (unchanged) endColour = [0, 0, 0, 0];
  const until = (colourPercent * life[1]) / 100, alphaUntil = (alphaPercent * life[1]) / 100;
  return {
    azimuth, elevation, speed, size, life, perSecond, channelsApart, material, spin, angle, angleSteps, pushedBy,
    endSpeed: endSpeed === -1 ? null : change(speed, endSpeed * SPEED, speedPercent), endSize: endSize === -1 ? null : change(size, endSize * SIZE, sizePercent),
    slowing, slowed: Math.max(0, ((slowed * 8) / 204800) * (slowing === 1 ? 1 : 4 / 1024)),
    colour: [from, to],
    endColour: endColour && { to: endColour, until, alphaUntil, rates: endColour.map((v, i) => { const time = i === 3 ? alphaUntil : until; return time > 0 ? (v - (from[i] + to[i]) / 2) / time : 0; }) },
  };
}
const ordered = ([a, b]: [number, number]): [number, number] => (a <= b ? [a, b] : [b, a]);

/** What pushes particles of the older kind: their place or their direction changes by `push` every second. */
export interface Effector { push: Vec3; movesPlace: boolean }
export function decodeEffector(data: Uint8Array): Effector {
  const r = new ByteReader(data), effector: Effector = { push: [0, 0, 0], movesPlace: false }, SCALE = 1666.6666 / (1 << 20);
  for (let op = r.u8(); op !== 0; op = r.u8()) switch (op) {
    case 1: r.u16(); break;
    case 2: case 6: r.u8(); break;
    case 3: effector.push = [r.i32() * SCALE, -r.i32() * SCALE, r.i32() * SCALE]; break;
    case 4: r.skip(5); break;
    case 8: effector.movesPlace = true; break;
    case 9: case 10: break; // away from a point, only for those that models place
    default: throw new UnknownFormatError("particle effector", `unknown opcode ${op} at ${r.pos - 1}`);
  }
  return effector;
}
