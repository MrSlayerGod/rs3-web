import * as THREE from "three";
import { letGo } from "../../rs3-formats/src/letGo.ts";
import { AlphaClass, type Batch, type PackedBatch } from "./modelBatch.ts";
import { wholeNumbers } from "./wholeNumbers.ts";

/** three.js geometry for a model that stands alone. */
export function batchGeometry(b: Batch) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(b.positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(b.normals, 3, true));
  g.setAttribute("color", new THREE.BufferAttribute(b.colors, 4, true));
  g.setAttribute("uv", new THREE.BufferAttribute(b.uvs, 2));
  g.setAttribute("aMaterial", wholeNumbers(b.materials, 2));
  g.setIndex(new THREE.BufferAttribute(b.indices, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  releaseAfterUpload(g);
  return g;
}

/** A batch of a map square where it belongs; one to blend keeps on the CPU what blendOrder.ts sorts. */
export function packedMesh({ alpha, middle, half, reach, positions, normals, colors, uvs, materials, indices }: PackedBatch, material: THREE.Material) {
  const g = new THREE.BufferGeometry(), to = new THREE.Vector3(...half).divideScalar(reach);
  g.setAttribute("position", new THREE.BufferAttribute(positions, 4, true));
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 4, true));
  g.setAttribute("color", new THREE.BufferAttribute(colors, 4, true));
  g.setAttribute("uv", new THREE.BufferAttribute(uvs as unknown as THREE.TypedArray, 2));
  g.setAttribute("aMaterial", wholeNumbers(materials, 2));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  g.boundingBox = new THREE.Box3(to.clone().negate(), to);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), to.length());
  releaseAfterUpload(g, alpha === AlphaClass.Blend ? ["index"] : []);
  const mesh = new THREE.Mesh(g, material);
  mesh.position.set(...middle);
  mesh.scale.setScalar(reach);
  mesh.updateMatrix();
  return mesh;
}

/** For `onUpload` of an attribute that is never changed. */
export function release(this: THREE.BufferAttribute) { letGo(this.array); (this as { array: unknown }).array = null; }

/** Drop CPU-side copies once the GPU has them (geometry stays drawable; it cannot be re-uploaded). */
export function releaseAfterUpload(g: THREE.BufferGeometry, keep: string[] = []) {
  for (const [name, a] of Object.entries(g.attributes)) if (!keep.includes(name)) (a as THREE.BufferAttribute).onUpload(release);
  if (!keep.includes("index")) g.index?.onUpload(release);
}
