import * as THREE from "three";

/** The camera has to move this far (in tiles), or this part of its distance to the batch, before it is sorted again. */
const LEAST_MOVE = 0.5, PART_OF_DISTANCE = 0.05;
const MOST_TRIANGLES = 2 ** 24;

/** Keeps the triangles of a see-through batch ordered from far to near, so that each covers what is behind it. */
export class BlendOrder {
  private readonly index: THREE.BufferAttribute;
  private readonly sphere: THREE.Sphere;
  private readonly corners: Uint16Array | Uint32Array;
  private readonly middles: Float32Array;
  private readonly sortedFrom = new THREE.Vector3(Infinity);

  /** Takes the geometry over before it is uploaded: its index must be kept. */
  constructor({ geometry, matrix }: THREE.Mesh) {
    this.index = geometry.index!.setUsage(THREE.DynamicDrawUsage);
    this.sphere = geometry.boundingSphere!.clone().applyMatrix4(matrix);
    this.corners = (this.index.array as Uint16Array | Uint32Array).slice();
    const places = geometry.getAttribute("position"), middle = new THREE.Vector3(), corner = new THREE.Vector3();
    this.middles = new Float32Array(this.corners.length);
    for (let i = 0; i < this.corners.length; i += 3) {
      middle.set(0, 0, 0);
      for (let k = 0; k < 3; k++) middle.add(corner.fromBufferAttribute(places, this.corners[i + k]));
      middle.divideScalar(3).applyMatrix4(matrix).toArray(this.middles, i);
    }
  }

  update(eye: THREE.Vector3) {
    if (eye.distanceTo(this.sortedFrom) < Math.max(LEAST_MOVE, this.sphere.distanceToPoint(eye) * PART_OF_DISTANCE)) return;
    this.sortedFrom.copy(eye);
    // numbers that hold how near (in 1/64 of a square tile) and which triangle: sorting those takes a fraction of sorting by a function
    const { middles, corners } = this, { array } = this.index, keys = new Float64Array(corners.length / 3);
    for (let i = 0; i < keys.length; i++) keys[i] = i - MOST_TRIANGLES * Math.floor(64 * ((middles[i * 3] - eye.x) ** 2 + (middles[i * 3 + 1] - eye.y) ** 2 + (middles[i * 3 + 2] - eye.z) ** 2));
    keys.sort();
    for (let i = 0; i < keys.length; i++) {
      const triangle = keys[i] - MOST_TRIANGLES * Math.floor(keys[i] / MOST_TRIANGLES);
      for (let k = 0; k < 3; k++) array[i * 3 + k] = corners[triangle * 3 + k];
    }
    this.index.needsUpdate = true;
  }
}
