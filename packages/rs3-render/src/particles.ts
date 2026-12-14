import * as THREE from "three";
import { Facing, ShapeKind, valueAt, type Curve, type Effector, type Module, type OldEmitter, type ParticleSystem, type Shape, type SystemEmitter } from "../../rs3-formats/src/particles.ts";

/**
 * Particle effects as they run (docs/formats/particles.md). Everything is in model units in the game's own axes: 512 to
 * a tile, x east, y up, z north. Times are in seconds.
 */

/** What a triangle of a model gives off. Materials are slots of the renderer's table. */
export type EmitterType = { kind: "system"; system: ParticleSystem } | { kind: "old"; emitter: OldEmitter; pushes: Effector[] };
export type Triangle = [THREE.Vector3, THREE.Vector3, THREE.Vector3];

/** One particle to draw: a square (or a rectangle) with a part of a texture on it. */
export interface Sprite {
  place: THREE.Vector3;
  halfWidth: number; halfHeight: number;
  /** radians */
  turn: number;
  /** 0 to 1 */
  red: number; green: number; blue: number; alpha: number;
  material: number; additive: boolean;
  /** a billboard of a model: how much nearer to the camera it is drawn */
  nearer?: number;
  /** lies along this, turned to the camera or to `normal`; without it, it faces the camera */
  along?: THREE.Vector3; normal?: THREE.Vector3;
  /** the part of the texture */
  u: number; v: number; width: number; height: number;
  /** for a texture that moves: how far from the middle of its part it starts to fade, and over what distance */
  fade?: { from: number; over: number };
}
/** Something that gives off particles until it is released, and is over when the last of them is gone. */
export interface Emitter {
  move(triangle: Triangle): void;
  release(): void;
  update(seconds: number): void;
  readonly place: THREE.Vector3;
  readonly released: boolean;
  readonly over: boolean;
  sprites(): Sprite[];
}

export const startEmitter = (type: EmitterType, triangle: Triangle): Emitter => (type.kind === "system" ? new RunningSystem(type.system, triangle) : new RunningOldEmitter(type.emitter, type.pushes, triangle));

const mix = (a: number, b: number, part: number) => a + (b - a) * part;
const between = ([min, max]: [number, number]) => mix(min, max, Math.random());
const limited = (v: number, most: number) => Math.max(0, Math.min(most, v));
/** Rotations are told about y, then x, then z. */
const turned = ([x, y, z]: [number, number, number]) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, "YXZ"));
const placed = (offset: [number, number, number], rotation: [number, number, number]) => turned(rotation).setPosition(...offset);

/** The space of a system on a triangle: y along its normal. Null when the triangle has no size. */
export function frameOf([a, b, c]: Triangle): THREE.Matrix4 | null {
  const normal = b.clone().sub(a).cross(c.clone().sub(a));
  if (normal.lengthSq() < 1e-12) return null;
  normal.normalize();
  const z = new THREE.Vector3(1, 0, 0).cross(normal);
  if (z.lengthSq() < 1e-8) z.set(0, 1, 0).cross(normal);
  z.normalize();
  return new THREE.Matrix4().makeBasis(normal.clone().cross(z).normalize(), normal, z).setPosition(middleOf([a, b, c]));
}
const middleOf = ([a, b, c]: Triangle) => a.clone().add(b).add(c).divideScalar(3);

/** A random point of a shape. */
export function pointOf({ kind, surfaceOnly, offset, rotation, sizes }: Shape, random = Math.random): THREE.Vector3 {
  const point = new THREE.Vector3(), side = () => random() * 2 - 1, radius = (r: number) => (surfaceOnly ? r : r * Math.sqrt(random()));
  switch (kind) {
    case ShapeKind.Segment: point.set(side() * sizes[0], 0, 0); break;
    case ShapeKind.Rectangle: case ShapeKind.Box: {
      const half = kind === ShapeKind.Box ? sizes : [sizes[0], 0, sizes[1]], at = half.map((v) => side() * v);
      if (surfaceOnly) { const axes = half.flatMap((v, i) => (v ? [i] : [])), axis = axes[Math.floor(random() * axes.length)]; if (axis !== undefined) at[axis] = half[axis] * (random() < 0.5 ? -1 : 1); }
      point.fromArray(at);
      break;
    }
    case ShapeKind.Disc: case ShapeKind.Arc: {
      const r = radius(sizes[0]), angle = kind === ShapeKind.Disc ? random() * Math.PI * 2 : mix(sizes[1], sizes[2], random());
      point.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
      break;
    }
    case ShapeKind.Cylinder: {
      const r = mix(sizes[0], sizes[1], surfaceOnly ? 1 : Math.sqrt(random())), angle = random() * Math.PI * 2;
      point.set(Math.cos(angle) * r, (random() - 0.5) * sizes[2], Math.sin(angle) * r);
      break;
    }
    case ShapeKind.Sphere: case ShapeKind.Hemisphere: {
      const down = kind === ShapeKind.Sphere ? Math.PI * random() : (Math.PI / 2) * (1 + random()), around = Math.PI * 2 * random();
      point.set(Math.cos(around) * Math.sin(down), Math.cos(down), Math.sin(around) * Math.sin(down)).multiplyScalar(radius(sizes[0]));
      break;
    }
  }
  if (kind !== ShapeKind.Sphere && rotation.some(Boolean)) point.applyMatrix4(turned(rotation));
  return point.add(new THREE.Vector3(...offset));
}

interface Particle {
  place: THREE.Vector3; velocity: THREE.Vector3;
  /** 0 to 1 */
  age: number; life: number;
  /** 0 to 1: where between two extremes this one is */
  seed: number;
  turn: number; halfWidth: number; halfHeight: number;
  red: number; green: number; blue: number; alpha: number;
  /** its picture in a sheet of them */
  frame: number;
}
const HALF_SIZE = 25;
type Spawn = Extract<Module, { kind: "spawn" }>;

class RunningEmitter {
  readonly type: SystemEmitter;
  active = true;
  private particles: Particle[] = [];
  private space = new THREE.Matrix4();
  private before: THREE.Vector3 | null = null;
  private readonly own: THREE.Matrix4;
  private readonly framesPerSecond: number;
  private clock: number;
  /** particles that are due, by time and by distance */
  private dueInTime = 0;
  private dueOnWay = 0;
  private made = 0;

  constructor(type: SystemEmitter) {
    this.type = type;
    this.clock = -type.delay;
    this.own = placed(type.offset, type.rotation);
    this.framesPerSecond = type.modules.find((m) => m.kind === "frames")?.perSecond ?? 0;
  }

  get empty() { return !this.particles.length; }
  /** It gives off particles until its source is gone, also in a system that plays a number of times. */
  get endless() { return this.type.duration <= 0 || this.type.restarts || !this.type.modules.some((m) => m.kind === "spawn" && m.once); }
  restart() { this.clock = -this.type.delay; this.dueInTime = this.dueOnWay = this.made = 0; this.active = true; }
  release() { this.active = false; if (this.type.diesWithSource) this.particles = []; }

  /** `frame` is null while its source has no size; nothing new comes out then. */
  update(seconds: number, frame: THREE.Matrix4 | null) {
    const { type } = this;
    if (frame) this.space.multiplyMatrices(frame, this.own);
    for (const p of this.particles) { p.age += seconds / p.life; p.place.addScaledVector(p.velocity, seconds); }
    this.particles = this.particles.filter((p) => p.age < 1);
    const spawn = type.modules.find((m) => m.kind === "spawn");
    if (this.active) {
      this.clock += seconds;
      if (this.clock >= type.duration && type.duration > 0) {
        if (type.restarts) this.restart(); else if (spawn?.once) this.active = false; else this.clock %= type.duration;
      }
    }
    const place = new THREE.Vector3().setFromMatrixPosition(this.space), part = type.duration > 0 ? limited(this.clock / type.duration, 1) : 0;
    for (const module of type.modules) {
      if (module.kind === "spawn") { if (this.active && frame && this.clock >= 0) this.spawn(module, seconds, place); } else this.shape(module, seconds, part);
    }
    this.before = place;
  }

  private spawn(m: Spawn, seconds: number, place: THREE.Vector3) {
    const moved = this.before ? place.clone().sub(this.before) : new THREE.Vector3(), distance = moved.length(), jumped = m.longestStep > 0 && distance > m.longestStep;
    if (m.once) this.dueInTime = (m.period > 0 && this.clock < m.period ? Math.floor((m.count * this.clock) / m.period) : Math.ceil(m.count)) - this.made;
    else if (m.period > 0) this.dueInTime += (m.count / m.period) * seconds;
    if (m.spacing > 0 && !jumped) this.dueOnWay += distance / m.spacing;
    const inTime = Math.floor(this.dueInTime), onWay = Math.floor(this.dueOnWay), count = Math.max(0, Math.min(inTime + onWay, this.type.most - this.particles.length));
    this.dueInTime -= inTime; this.dueOnWay -= onWay; this.made += count;
    const { columns, rows, local } = this.type;
    for (let i = 0; i < count; i++) {
      const seed = Math.random(), life = Math.max(0.001, mix(...m.life, seed)), from = pointOf(m.start), to = pointOf(m.target);
      if (m.targetFromStart) to.add(from);
      const velocity = to.sub(from).multiplyScalar((mix(...m.speed, seed) * (m.backwards ? -1 : 1)) / (m.arrives ? life : 1));
      const back = i / count; // they are spread over the way since the last time
      if (!local) {
        from.applyMatrix4(this.space).addScaledVector(moved, -back);
        velocity.applyMatrix3(new THREE.Matrix3().setFromMatrix4(this.space));
        if (seconds > 0 && !jumped) velocity.addScaledVector(moved, m.inherits / seconds);
      }
      this.particles.push({ place: from, velocity, age: (back * seconds) / life, life, seed, turn: 0, halfWidth: HALF_SIZE, halfHeight: HALF_SIZE, red: 1, green: 1, blue: 1, alpha: 1, frame: Math.floor(seed * 65535) % (columns * rows) });
    }
  }

  private shape(m: Exclude<Module, Spawn>, seconds: number, part: number) {
    const range = (min: Curve, max: Curve, p: Particle) => mix(valueAt(min.smooth, p.age), valueAt(max.smooth, p.age), p.seed);
    switch (m.kind) {
      case "colour": for (const p of this.particles) {
        const channel = (c: number) => limited(valueAt(m.colour.straight, p.age, c) * valueAt(m.colourBySeed.straight, p.seed, c), 1);
        p.red = channel(0); p.green = channel(1); p.blue = channel(2);
        p.alpha = limited(valueAt(m.alpha.straight, p.age) * valueAt(m.alphaBySeed.straight, p.seed), 1);
      } break;
      case "gravity": for (const p of this.particles) p.velocity.y += range(m.min, m.max, p) * seconds; break;
      case "attract": {
        const to = new THREE.Vector3(...[0, 1, 2].map((c) => valueAt(m.to.smooth, part, c)) as [number, number, number]), strength = valueAt(m.strength.smooth, part);
        if (!this.type.local) to.applyMatrix4(this.space);
        for (const p of this.particles) p.velocity.addScaledVector(to.clone().sub(p.place).normalize(), strength * seconds);
        break;
      }
      case "rotate": for (const p of this.particles) p.turn = (mix(m.min - valueAt(m.byAgeMin.smooth, p.age), m.max - valueAt(m.byAgeMax.smooth, p.age), p.seed) * Math.PI) / 180; break;
      case "size": for (const p of this.particles) {
        p.halfWidth = (range(m.byAge[0], m.byAge[1], p) * mix(...m.width, p.seed)) / 2;
        p.halfHeight = m.square ? p.halfWidth : (range(m.byAge[2], m.byAge[3], p) * mix(...m.height, p.seed)) / 2;
      } break;
      case "turbulence": for (const p of this.particles) {
        const axis = p.velocity.clone().cross(new THREE.Vector3().randomDirection());
        if (axis.lengthSq() > 1e-8) p.velocity.applyAxisAngle(axis.normalize(), range(m.min, m.max, p) * Math.random() * seconds * 5 * Math.PI * 2);
      } break;
      case "accelerate": for (const p of this.particles) {
        const by = mix(m.min + valueAt(m.byAgeMin.smooth, p.age), m.max + valueAt(m.byAgeMax.smooth, p.age), p.seed);
        p.velocity.addScaledVector(p.velocity.clone().normalize(), by * seconds);
      } break;
    }
  }

  sprites(): Sprite[] {
    const { material, additive, columns, rows, local, facing, scrolls, scroll, scrollFrom, fadesFrom, distorts } = this.type, width = 1 / columns, height = 1 / rows, reach = Math.min(width, height) / 2;
    if (distorts) return [];
    return this.particles.map((p) => {
      const age = p.age * p.life, frame = this.framesPerSecond ? Math.floor(age * this.framesPerSecond) % (columns * rows) : p.frame;
      const part = scrolls ? { u: scrollFrom[0] + scroll[0] * (age + p.seed), v: scrollFrom[1] + scroll[1] * (age + p.seed), fade: { from: fadesFrom * reach, over: (1 - fadesFrom) * reach } }
        : { u: 1 - width * (1 + (frame % columns)), v: height * Math.floor(frame / columns) }; // the sheet goes from right to left
      return {
        place: local ? p.place.clone().applyMatrix4(this.space) : p.place, halfWidth: p.halfWidth, halfHeight: p.halfHeight, turn: p.turn,
        red: p.red, green: p.green, blue: p.blue, alpha: p.alpha, material, additive, width, height, ...part,
        along: facing === Facing.Camera ? undefined : local ? p.velocity.clone().transformDirection(this.space) : p.velocity,
        normal: facing === Facing.Plane ? new THREE.Vector3().setFromMatrixColumn(this.space, 1) : undefined,
      };
    });
  }
}

class RunningSystem implements Emitter {
  private readonly type: ParticleSystem;
  private readonly emitters: RunningEmitter[];
  private frame: THREE.Matrix4 | null = null;
  place = new THREE.Vector3();
  released = false;
  private plays = 1;

  constructor(type: ParticleSystem, triangle: Triangle) {
    this.type = type;
    this.emitters = type.emitters.map((e) => new RunningEmitter(e));
    this.move(triangle);
    const STEP = 1 / 30;
    for (const e of this.emitters) for (let done = 0; done < e.type.prewarm; done += STEP) e.update(STEP, this.frame);
  }
  move(triangle: Triangle) { this.frame = frameOf(triangle); this.place = middleOf(triangle); }
  /** In one that plays a number of times, the bursts finish by themselves. */
  release() { this.released = true; for (const e of this.emitters) if (!this.type.plays || e.endless) e.release(); }
  get over() { return this.emitters.every((e) => !e.active && e.empty); }
  update(seconds: number) {
    for (const e of this.emitters) e.update(seconds, this.frame);
    if (this.emitters.some((e) => e.active) || (this.type.plays ? this.plays >= this.type.plays || (this.released && this.emitters.some((e) => e.endless)) : this.released)) return;
    this.plays++;
    for (const e of this.emitters) e.restart();
  }
  sprites() { return this.emitters.flatMap((e) => e.sprites()); }
}

interface OldParticle { place: THREE.Vector3; direction: THREE.Vector3; speed: number; size: number; age: number; life: number; colour: number[]; turn: number; spin: number }
/** The client never has more of one emitter. */
const MOST = 2048, OLD_STEP = 0.02;

/** An emitter of the older kind: particles come out of the triangle itself, along its normal or around it. */
export class RunningOldEmitter implements Emitter {
  private readonly type: OldEmitter;
  private readonly pushes: Effector[];
  private triangle: Triangle;
  private particles: OldParticle[] = [];
  private due = 0;
  released = false;
  place = new THREE.Vector3();

  constructor(type: OldEmitter, pushes: Effector[], triangle: Triangle) { this.type = type; this.pushes = pushes; this.triangle = triangle; this.move(triangle); }
  move(triangle: Triangle) { this.triangle = triangle; this.place = middleOf(triangle); }
  release() { this.released = true; }
  get over() { return this.released && !this.particles.length; }

  update(seconds: number) {
    for (let left = seconds; left > 1e-6; left -= OLD_STEP) this.step(Math.min(left, OLD_STEP));
  }
  private step(seconds: number) {
    if (!this.released) for (this.due += between(this.type.perSecond) * seconds; this.due >= 1; this.due--) if (this.particles.length < MOST) this.particles.push(this.spawn());
    for (const p of this.particles) this.advance(p, seconds);
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  private spawn(): OldParticle {
    const { azimuth, elevation, life, speed, size, spin, angle, angleSteps, colour: [from, to], channelsApart } = this.type, [a, b, c] = this.triangle;
    const normal = b.clone().sub(a).cross(c.clone().sub(a));
    if (normal.lengthSq() < 1e-12) normal.set(0, 1, 0); else normal.normalize();
    let direction = normal;
    if (azimuth[1] || elevation[1]) {
      const around = Math.atan2(normal.z, normal.x) + azimuth[0] + (Math.random() - 0.5) * (azimuth[1] - azimuth[0]);
      const down = elevation[0] - Math.atan2(normal.y, Math.hypot(normal.x, normal.z)) + (Math.random() - 0.5) * (elevation[1] - elevation[0]), angleDown = ((down % Math.PI) + Math.PI) % Math.PI;
      direction = new THREE.Vector3(Math.cos(around) * Math.sin(angleDown), Math.cos(angleDown), Math.sin(around) * Math.sin(angleDown));
    }
    let [s, t] = [Math.random(), Math.random()];
    if (s + t > 1) [s, t] = [1 - s, 1 - t];
    const shared = Math.random(), steps = angleSteps ? Math.floor(Math.random() * angleSteps) / angleSteps : Math.random();
    return {
      place: a.clone().multiplyScalar(s).addScaledVector(b, t).addScaledVector(c, 1 - s - t), direction, speed: between(speed), size: between(size), age: 0, life: between(life),
      colour: from.map((v, i) => mix(v, to[i], channelsApart ? Math.random() : shared)), turn: mix(...angle, steps), spin: between(spin),
    };
  }

  private advance(p: OldParticle, seconds: number) {
    const { endSpeed, endSize, endColour, slowing, slowed } = this.type;
    p.age += seconds;
    if (endSpeed && p.age < endSpeed.until) p.speed += endSpeed.rate * seconds;
    if (slowing) p.speed *= 1 - limited(p.place.distanceTo(this.place) ** slowing * slowed * seconds, 1);
    for (const { push, movesPlace } of this.pushes) (movesPlace ? p.place : p.direction).addScaledVector(new THREE.Vector3(...push), seconds);
    p.place.addScaledVector(p.direction, p.speed * seconds);
    if (endSize) p.size = p.age < endSize.until ? p.size + endSize.rate * seconds : endSize.to;
    if (endColour) p.colour = p.colour.map((v, i) => (p.age < (i === 3 ? endColour.alphaUntil : endColour.until) ? limited(v + endColour.rates[i] * seconds, 255) : endColour.to[i]));
    p.turn -= p.spin * seconds;
  }

  sprites(): Sprite[] {
    return this.particles.map(({ place, size, turn, colour: [red, green, blue, alpha] }) => ({
      place, halfWidth: size, halfHeight: size, turn, red: red / 255, green: green / 255, blue: blue / 255, alpha: alpha / 255, material: this.type.material, additive: false, u: 0, v: 0, width: 1, height: 1,
    }));
  }
}
