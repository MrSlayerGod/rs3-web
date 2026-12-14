import * as THREE from "three";
import { pixelPickProjection, PickKind } from "../pickMaterial.ts";

/** Finds what is drawn at one pixel, by drawing only that pixel with materials that tell what they belong to. */
export class Picker {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  private readonly pixel = new Uint8Array(4);

  /** `slot` and `id` are what the loc materials were made with (createLocPickMaterial). To be called in between other drawing (`aside`). */
  pick(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, x: number, y: number, width: number, height: number): { kind: "loc"; slot: number; id: number } | { kind: "terrain" } | null {
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [], hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh, material = mesh.userData.pickMaterial as THREE.Material | undefined;
      if (!mesh.isMesh || !mesh.visible) return;
      if (material) { swapped.push([mesh, mesh.material]); mesh.material = material; } else { hidden.push(mesh); mesh.visible = false; }
    });
    const projection = camera.projectionMatrix.clone(), inverse = camera.projectionMatrixInverse.clone();
    camera.projectionMatrix.copy(pixelPickProjection(projection, x, y, width, height));
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(this.target, 0, 0, 1, 1, this.pixel);
    camera.projectionMatrix.copy(projection); camera.projectionMatrixInverse.copy(inverse);
    for (const [mesh, material] of swapped) mesh.material = material;
    for (const o of hidden) o.visible = true;
    const [kind, slot, low, high] = this.pixel, id = low | (high << 8);
    return kind === PickKind.Loc && id > 0 ? { kind: "loc", slot, id } : kind === PickKind.Terrain ? { kind: "terrain" } : null;
  }

  dispose() { this.target.dispose(); }
}
