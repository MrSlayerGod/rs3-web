import * as THREE from "three";
import { dressPart, fadingLabels, isFaded, partShape, PartMesh, type ActorMaterials } from "../actorMesh.ts";
import type { ActorModelData } from "../actorModel.ts";
import type { BakedAnim } from "../animBake.ts";
import { AlphaClass } from "../modelBatch.ts";
import type { Emitter } from "../particles.ts";
import { poseAt, posedLooks, posePoints, type Pose, type PoseTexture } from "../poses.ts";
import type { ParticleLayer } from "./particleLayer.ts";
import type { FromWorker, ToWorker } from "./protocol.ts";

/** Something that stands, moves or flies in the world: a player, an NPC, an item on the ground, a spell. */
export interface ActorState {
  key: string;
  /** what it looks like, see actorSource in actorModel.ts; undefined while that is not known yet */
  model?: string;
  /** where its middle is, in world tiles */
  x: number; y: number; plane: number;
  /** the floor in the map files whose lamps shine on it; else the one it stands on */
  lampFloor?: number;
  /** tiles above the ground there */
  height?: number;
  /** 0..2047: 0 faces south, 512 west (clockwise seen from above) */
  orientation?: number;
  /** nose up, in radians */
  pitch?: number;
  /** instead of all that, the whole way from the model to the world, as THREE.Matrix4 holds it; x and y still say where it is */
  matrix?: number[];
  /** the animation and how far it is, in ms; without one it stands as the model was made */
  pose?: { seq: number; ms: number };
}

/** A part of a model, with what draws all who have it at once; null for see-through ones, which have to be drawn in order. */
interface LoadedPart { shape: THREE.BufferGeometry; fading: number[]; crowd: PartMesh | null }
interface LoadedModel {
  key: string; data: ActorModelData; parts: LoadedPart[];
  /** around its resting shape */
  box: THREE.Box3; sphere: THREE.Sphere;
  anims: Map<number, { baked: BakedAnim | null | undefined; usedAt: number }>; usedAt: number;
}
interface Actor {
  model: LoadedModel | null;
  /** its own meshes, for parts that are see-through or fade */
  own: (PartMesh | undefined)[];
  emitters: Emitter[];
  place: THREE.Matrix4;
  /** in view; once its first animation is there */
  shown: boolean; began: boolean;
  pose: Pose | null;
}
interface Host {
  root: THREE.Group;
  camera: THREE.Camera;
  materials: ActorMaterials;
  poses: PoseTexture;
  particles: ParticleLayer;
  groundHeight(x: number, y: number, plane: number): number;
  /** 1 where the ground is a bridge, which the map files have on floor 1 */
  bridgeAt(x: number, y: number): number;
  ask(message: ToWorker): void;
  onError(message: string): void;
}

/** What has not been seen for a while is forgotten; sooner when there is no room for another animation (NOT_NOW). */
const NOT_NOW_MS = 1_000, FORGET_ANIM_MS = 20_000, FORGET_MODEL_MS = 60_000, TIDY_EVERY_MS = 5_000;
/** Things smaller than this (in tiles), such as a few arrows on the ground, are pointed at by the box around them, with a margin. */
const SMALL = 0.95, MARGIN = 0.1;
/** Around an actor: a margin for what reaches out of its resting shape, to see whether it is in view. */
const REACH = 1.5;
/** For sums in passing. */
const TURN = new THREE.Euler(), BALL = new THREE.Sphere(), CORNERS = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

/** Draws the actors. Models and animations come from the worker the first time something needs them. */
export class ActorLayer {
  private readonly host: Host;
  private readonly actors = new Map<string, Actor>();
  private readonly models = new Map<string, LoadedModel | null | "loading">();
  private tidiedAt = 0;
  private readonly view = new THREE.Frustum();
  private readonly group = new THREE.Group();

  constructor(host: Host) { this.host = host; host.root.add(this.group); }

  /** Everything there is this frame; what is not in the list any more goes. */
  set(list: ActorState[]) {
    const now = performance.now(), seen = new Set<string>(), { camera } = this.host;
    this.view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const mesh of this.group.children) (mesh as PartMesh).empty();
    for (const state of list) {
      seen.add(state.key);
      const actor = this.actors.get(state.key) ?? this.add(state.key);
      const model = state.model === undefined ? null : this.model(state.model, now);
      if (model !== actor.model && (!actor.model || this.ready(state, model, now))) this.dress(actor, model);
      if (!actor.model) continue;
      if (state.matrix) actor.place.fromArray(state.matrix);
      else actor.place.makeRotationFromEuler(TURN.set(-(state.pitch ?? 0), -((state.orientation ?? 0) / 2048) * Math.PI * 2, 0, "YXZ"))
        .setPosition(state.x, this.host.groundHeight(state.x, state.y, state.plane) + (state.height ?? 0), -state.y);
      this.draw(actor, actor.model, state, now);
    }
    for (const [key, actor] of this.actors) if (!seen.has(key)) { this.dress(actor, null); this.actors.delete(key); }
    if (now - this.tidiedAt > TIDY_EVERY_MS) this.tidy(now);
  }

  /** Size (in tiles, as it rests) and animation set of a model: undefined while it loads, null when there is none. */
  info(key: string): { height: number; width: number; depth: number; bas: number } | null | undefined {
    const model = this.model(key, performance.now());
    return model ? { height: model.data.height, width: model.box.max.x - model.box.min.x, depth: model.box.max.z - model.box.min.z, bas: model.data.bas } : this.models.get(key) === null ? null : undefined;
  }

  /** Whether a model can be drawn in an animation, or never will be; asks for what is missing. */
  isLoaded(key: string, seq: number) {
    const now = performance.now(), model = this.model(key, now);
    return model ? this.anim(model, seq, now) !== undefined : this.models.get(key) === null;
  }
  /** The model an actor is drawn with, which stays the former one while another loads. */
  modelOf(key: string) { return this.actors.get(key)?.model?.key; }

  /** Hides all of them, for pictures of only the map; returns how to undo that. */
  hide() {
    const { visible } = this.group;
    this.group.visible = false;
    return () => { this.group.visible = visible; };
  }

  /** Who is under the ray, nearest first. */
  under(ray: THREE.Raycaster): { key: string; distance: number }[] {
    const point = new THREE.Vector3(), { origin } = ray.ray;
    return [...this.actors].flatMap(([key, { model, shown, pose, place }]) => {
      if (!model?.parts.length || !shown || !ray.ray.intersectsSphere(BALL.copy(model.sphere).applyMatrix4(place))) return [];
      const box = model.box.clone().applyMatrix4(place);
      if (Math.max(...box.getSize(point).toArray()) < SMALL) return ray.ray.intersectBox(box.expandByScalar(MARGIN), point) ? [{ key, distance: point.distanceTo(origin) }] : [];
      const own = ray.ray.clone().applyMatrix4(place.clone().invert()); // the ray as the model sees it
      let distance = Infinity;
      for (const part of model.data.parts) {
        const places = pose ? posePoints(part.positions, part, pose) : part.positions;
        for (let i = 0; i < part.indices.length; i += 3) {
          const [a, b, c] = CORNERS.map((corner, k) => corner.fromArray(places, part.indices[i + k] * 3));
          if (own.intersectTriangle(a, b, c, false, point)) distance = Math.min(distance, point.applyMatrix4(place).distanceTo(origin));
        }
      }
      return distance < Infinity ? [{ key, distance }] : [];
    }).sort((a, b) => a.distance - b.distance);
  }

  onModel(m: Extract<FromWorker, { type: "actorModel" }>) {
    if (m.error) this.host.onError(`${m.key}: ${m.error}`);
    for (const note of m.model?.notes ?? []) this.host.onError(`${m.key}: ${note}`);
    this.models.set(m.key, m.model && (m.model.parts.length || m.model.points.length) ? this.load(m.key, m.model) : null);
  }

  private load(key: string, data: ActorModelData): LoadedModel {
    const { materials: { models }, poses } = this.host, box = new THREE.Box3();
    const parts = data.parts.map((part): LoadedPart => {
      const shape = partShape(part), crowd = part.alpha === AlphaClass.Opaque || part.alpha === AlphaClass.Cutout ? new PartMesh(shape, models[part.alpha], poses) : null;
      box.union(shape.boundingBox!);
      if (crowd) { crowd.empty(); this.group.add(crowd); }
      return { shape, fading: fadingLabels(part), crowd };
    });
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    sphere.radius *= REACH;
    return { key, data, parts, box, sphere, anims: new Map(), usedAt: performance.now() };
  }

  onAnim(m: Extract<FromWorker, { type: "actorAnim" }>) {
    const model = this.models.get(m.key);
    if (!model || model === "loading") return;
    if (!m.anim) this.host.onError(`${m.key} sequence ${m.seq}: ${m.error}`);
    if (m.anim && !this.host.poses.fits(m.anim)) this.tidy(performance.now(), NOT_NOW_MS);
    if (m.anim) this.host.poses.add(m.anim);
    model.anims.set(m.seq, { baked: m.anim, usedAt: performance.now() });
  }

  dispose() {
    for (const actor of this.actors.values()) this.dress(actor, null);
    this.actors.clear();
    for (const model of this.models.values()) if (model && model !== "loading") this.unload(model);
  }
  private unload({ parts, anims }: LoadedModel) {
    for (const { shape, crowd } of parts) { if (crowd) { this.group.remove(crowd); crowd.dispose(); } shape.dispose(); }
    for (const { baked } of anims.values()) if (baked) this.host.poses.forget(baked);
  }

  /** Whether a new look can be drawn in the pose it is wanted in; the old one stays until then. */
  private ready({ model: key, pose }: ActorState, model: LoadedModel | null, now: number) {
    if (!model) return key === undefined || this.models.get(key) === null;
    return !pose || this.anim(model, pose.seq, now) !== undefined;
  }

  private model(key: string, now: number): LoadedModel | null {
    const known = this.models.get(key);
    if (known === undefined) { this.models.set(key, "loading"); this.host.ask({ type: "actorModel", key }); }
    if (!known || known === "loading") return null;
    known.usedAt = now;
    return known;
  }

  private add(key: string): Actor {
    const actor: Actor = { model: null, own: [], emitters: [], place: new THREE.Matrix4(), shown: false, began: false, pose: null };
    this.actors.set(key, actor);
    return actor;
  }

  private dress(actor: Actor, model: LoadedModel | null) {
    for (const mesh of actor.own) if (mesh) { this.group.remove(mesh); mesh.dispose(); }
    for (const emitter of actor.emitters) emitter.release();
    actor.emitters = []; actor.own = [];
    actor.model = model; actor.began = actor.shown = false;
  }

  /** Adds the actor to this frame in its pose. It stays out of sight until the first one is there. */
  private draw(actor: Actor, model: LoadedModel, { pose, x, y, plane, lampFloor = Math.min(3, plane + this.host.bridgeAt(x, y)) }: ActorState, now: number) {
    const inView = !model.parts.length || this.view.intersectsSphere(BALL.copy(model.sphere).applyMatrix4(actor.place));
    const anim = pose && this.anim(model, pose.seq, now);
    if (anim) actor.pose = poseAt(anim, pose!.ms); else if (!pose || anim === null) actor.pose = null;
    actor.began = !pose || anim !== undefined || (actor.began && (!actor.pose || this.host.poses.has(actor.pose.anim))); // the one before stays until the next is there
    actor.shown = inView && actor.began;
    if (!inView) return;
    if (model.data.points.length && !(pose && anim === undefined)) this.drawPoints(actor, model); // else they would be in the wrong place
    if (!actor.shown) return;
    model.parts.forEach(({ shape, fading, crowd }, i) => {
      const faded = isFaded(fading, actor.pose);
      if (crowd && !faded) { crowd.put(actor.pose, lampFloor, actor.place); return; }
      let own = actor.own[i];
      if (!own) {
        actor.own[i] = own = new PartMesh(shape, this.host.materials.models[AlphaClass.Blend], this.host.poses);
        own.matrixAutoUpdate = false;
        this.group.add(own);
      }
      own.empty();
      own.matrix.copy(actor.place); // not in the instance: see-through things are drawn by where they are
      own.matrixWorldNeedsUpdate = true;
      own.put(actor.pose, lampFloor);
      dressPart(own, model.data.parts[i].alpha, faded, this.host.materials);
    });
  }

  /** Its billboards, and what gives off its particles. */
  private drawPoints(actor: Actor, { data }: LoadedModel) {
    const { pose } = actor, points = pose ? posePoints(data.points, data.pointBindings, pose) : data.points.slice(), { lost, stretch } = pose ? posedLooks(data.pointBindings, pose) : { lost: null, stretch: null }, point = new THREE.Vector3();
    for (let i = 0; i < points.length; i += 3) point.fromArray(points, i).applyMatrix4(actor.place).toArray(points, i);
    const { particles } = this.host, { emitters, billboards } = data;
    if (actor.emitters.length) particles.move(actor.emitters, points); else actor.emitters = particles.start(emitters, points);
    billboards.forEach(({ material, colour: [red, green, blue, alpha], halfWidth, halfHeight, nearer }, i) => {
      const at = emitters.length * 3 + i, [width, height, turn] = stretch ? stretch.subarray(at * 3) : [1, 1, 0];
      particles.show({ red, green, blue, alpha: Math.max(0, alpha - (lost?.[at] ?? 0)), material, halfWidth: halfWidth * width, halfHeight: halfHeight * height, turn, nearer }, points.subarray(at * 3));
    });
  }

  /** Null when the animation can't be had, undefined while it loads. */
  private anim(model: LoadedModel, seq: number, now: number): BakedAnim | null | undefined {
    let known = model.anims.get(seq);
    if (!known) {
      model.anims.set(seq, (known = { baked: undefined, usedAt: now }));
      this.host.ask({ type: "actorAnim", key: model.key, seq });
    }
    known.usedAt = now;
    return known.baked;
  }

  private tidy(now: number, unused = FORGET_ANIM_MS) {
    this.tidiedAt = now;
    const worn = new Set([...this.actors.values()].map((a) => a.model));
    for (const [key, model] of this.models) {
      if (!model || model === "loading") continue;
      for (const [seq, { baked, usedAt }] of model.anims) if (now - usedAt > unused) { model.anims.delete(seq); if (baked) this.host.poses.forget(baked); }
      if (now - model.usedAt <= FORGET_MODEL_MS || worn.has(model)) continue;
      this.unload(model);
      this.models.delete(key);
      this.host.ask({ type: "forgetActor", key });
    }
  }
}
