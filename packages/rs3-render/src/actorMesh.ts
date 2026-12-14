import * as THREE from "three";
import type { ActorPart } from "./actorModel.ts";
import type { GpuMaterials } from "./gpuMaterials.ts";
import type { EnvUniforms } from "./lighting.ts";
import { createModelMaterial } from "./modelMaterial.ts";
import { ALPHA_CLASSES, AlphaClass } from "./modelBatch.ts";
import { actorGlsl, type Pose, type PoseTexture } from "./poses.ts";
import type { WaterScene } from "./waterMaterial.ts";
import { wholeGlsl, wholeNumbers } from "./wholeNumbers.ts";

/** The shape of a part of a model as it was made, which everyone who wears it shares. */
export function partShape(b: ActorPart) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(b.positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(b.normals, 3, true));
  g.setAttribute("color", new THREE.BufferAttribute(b.colors, 4, true));
  g.setAttribute("uv", new THREE.BufferAttribute(b.uvs, 2));
  g.setAttribute("aMaterial", wholeNumbers(b.materials, 2));
  g.setAttribute("aLabels", wholeNumbers(b.labels, 2));
  g.setAttribute("aBones", wholeNumbers(b.bones, 4));
  g.setAttribute("aWeights", new THREE.BufferAttribute(b.weights, 4, true));
  g.setIndex(new THREE.BufferAttribute(b.indices, 1));
  g.computeBoundingBox();
  return g;
}

const INSTANCE = 17, HERE = new THREE.Matrix4();

/** A part of a model, drawn for any number of actors at once. */
export class PartMesh extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.Material> {
  private readonly shape: THREE.BufferGeometry;
  private readonly poses: PoseTexture;
  private numbers!: THREE.InstancedInterleavedBuffer;

  constructor(shape: THREE.BufferGeometry, material: THREE.Material, poses: PoseTexture) {
    super(undefined, material);
    this.shape = shape; this.poses = poses;
    this.frustumCulled = false; // whoever adds the actors knows whether they are in view
    this.makeRoom(1);
  }

  /** Nobody has it, until `put`. */
  empty() { this.geometry.instanceCount = 0; this.visible = false; }

  /** `floor`: whose lamps shine on it */
  put(pose: Pose | null, floor = 0, { elements: m } = HERE) {
    const at = this.geometry.instanceCount++;
    if (at >= this.numbers.count) this.makeRoom(this.numbers.count * 2);
    const anim = pose?.anim, array = this.numbers.array as Float32Array;
    for (let row = 0; row < 3; row++) for (let column = 0; column < 4; column++) array[at * INSTANCE + row * 4 + column] = m[column * 4 + row];
    array[at * INSTANCE + 12] = anim ? this.poses.pixelOf(anim, pose!.key) : -1;
    array[at * INSTANCE + 13] = anim ? this.poses.pixelOf(anim, pose!.next) : -1;
    array[at * INSTANCE + 14] = pose?.part ?? 0;
    array[at * INSTANCE + 15] = anim?.skeletal ? -1 : (anim?.fadesAt ?? 0) / 4;
    array[at * INSTANCE + 16] = floor;
    this.numbers.clearUpdateRanges();
    this.numbers.addUpdateRange(0, (at + 1) * INSTANCE);
    this.numbers.needsUpdate = true;
    this.visible = true;
  }

  private makeRoom(count: number) {
    const before = this.geometry, had = this.numbers?.array, geometry = new THREE.InstancedBufferGeometry();
    this.numbers = new THREE.InstancedInterleavedBuffer(new Float32Array(count * INSTANCE), INSTANCE).setUsage(THREE.DynamicDrawUsage);
    if (had) this.numbers.array.set(had);
    geometry.setIndex(this.shape.index);
    for (const [name, attribute] of Object.entries(this.shape.attributes)) geometry.setAttribute(name, attribute);
    ["iRow0", "iRow1", "iRow2", "iPose"].forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.numbers, 4, i * 4)));
    geometry.setAttribute("iFloor", new THREE.InterleavedBufferAttribute(this.numbers, 1, 16));
    geometry.boundingBox = this.shape.boundingBox;
    geometry.instanceCount = had ? before.instanceCount : 0;
    this.geometry = geometry;
    this.release(before);
  }
  /** Disposing of a geometry takes its buffers off the card; the ones of the shape stay for the others. */
  private release(geometry: THREE.BufferGeometry) {
    geometry.setIndex(null);
    for (const name of Object.keys(this.shape.attributes)) geometry.deleteAttribute(name);
    geometry.dispose();
  }
  dispose() { this.release(this.geometry); }
}

/** What actors are drawn with: by alpha class, and what only fills the depth buffer. */
export interface ActorMaterials { models: THREE.ShaderMaterial[]; depth: THREE.ShaderMaterial }

export function createActorMaterials(shared: GpuMaterials, env: EnvUniforms, { variant }: PoseTexture, behind?: WaterScene): ActorMaterials {
  return {
    models: ALPHA_CLASSES.map((alpha) => createModelMaterial(shared, alpha, env, variant, behind)),
    // a hair behind the surface itself. What is more than half gone is left out, or it would hide the smoke behind it
    depth: new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexColors: true, side: THREE.DoubleSide, transparent: true, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      defines: variant.defines, uniforms: variant.uniforms,
      vertexShader: /* glsl */ `
        ${wholeGlsl}
        ${actorGlsl}
        out float vOpacity;
        void main() {
          vec3 place = position, facing = normal;
          vOpacity = color.a;
          poseActor(place, facing, vOpacity);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(place, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        in float vOpacity;
        layout(location = 0) out vec4 pixel;
        void main() { if (vOpacity < 0.5) discard; pixel = vec4(1.0); }`,
    }),
  };
}

/** The labels that can make something of a part see-through: those of points that are not so already. */
export function fadingLabels({ labels, colors }: ActorPart) {
  const found = new Set<number>();
  for (let v = 0; v < colors.length / 4; v++) if (colors[v * 4 + 3]) found.add(labels[v * 2 + 1]);
  found.delete(0);
  return [...found];
}
/** Whether a pose makes any of a part see-through. */
export function isFaded(fading: number[], pose: Pose | null) {
  if (!pose?.anim.fadesAt) return false;
  const { anim: { poses, stride, fadesAt }, key } = pose;
  return fading.some((slot) => poses[key * stride + fadesAt + slot] > 0);
}

/**
 * Draws a part with the material it needs: its own, or the blended one while it fades. A solid part that fades gets
 * its depth first, or its far side would show through its near side.
 */
export function dressPart(mesh: THREE.Mesh, alpha: AlphaClass, faded: boolean, { models, depth: filler }: { models: readonly THREE.Material[]; depth: THREE.Material }) {
  const drawn = faded ? AlphaClass.Blend : alpha, solid = faded && alpha === AlphaClass.Opaque;
  mesh.material = models[drawn];
  mesh.renderOrder = drawn === AlphaClass.Blend ? 2 : 0;
  let depth = mesh.children[0] as THREE.Mesh | undefined;
  if (solid && !depth) {
    depth = new THREE.Mesh(mesh.geometry, filler);
    depth.renderOrder = 1.9; depth.frustumCulled = false;
    mesh.add(depth);
  }
  if (depth) depth.visible = solid;
}
