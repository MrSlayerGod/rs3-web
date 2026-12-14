import * as THREE from "three";

const BYTES_PER_FRAME = 4e6;

/**
 * Puts the geometry of new map squares on the card a few megabytes per frame, so that walking on does not stutter.
 * three.js uploads what it draws for the first time, so each mesh is drawn once into a picture nobody sees. A square
 * shows when all of it is there.
 */
export class Uploads {
  private waiting: { group: THREE.Group; meshes: THREE.Mesh[]; shown: () => void }[] = [];
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  readonly material = new THREE.MeshBasicMaterial();

  add(group: THREE.Group, shown: () => void) {
    group.visible = false;
    this.waiting.push({ group, meshes: [...group.children] as THREE.Mesh[], shown });
  }
  drop(group: THREE.Group) { this.waiting = this.waiting.filter((w) => w.group !== group); }

  run(renderer: THREE.WebGLRenderer) {
    if (!this.waiting.length) return;
    let bytes = BYTES_PER_FRAME;
    while (this.waiting.length) {
      const { group, meshes, shown } = this.waiting[0];
      for (let mesh; bytes > 0 && (mesh = meshes.shift());) {
        if (mesh.parent !== group) continue; // replaced meanwhile
        const { geometry } = mesh, stand = new THREE.Mesh(geometry, this.material);
        for (const a of [geometry.index, ...Object.values(geometry.attributes)] as (THREE.BufferAttribute | null)[]) bytes -= a?.array?.byteLength ?? 0;
        stand.frustumCulled = false;
        this.scene.add(stand);
      }
      if (meshes.length) break;
      this.waiting.shift();
      group.visible = true;
      shown();
    }
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(before);
    this.scene.clear();
  }

  dispose() { this.target.dispose(); this.material.dispose(); }
}
