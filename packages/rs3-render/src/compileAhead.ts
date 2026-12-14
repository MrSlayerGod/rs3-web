import * as THREE from "three";
import { worldPicture } from "./fullscreen.ts";

/** What else a program depends on: whether the shape has normals, and of how many numbers its colours are. `world`: it writes what `worldPicture` is for. */
export interface ToCompile { materials: THREE.Material[]; normal?: boolean; color?: 3 | 4; world?: boolean }

/**
 * Has the driver build the programs of these materials while the page goes on loading. Built when something is first
 * drawn with them, all together, they hold it up for seconds. Chrome on Windows only finishes those with several
 * pictures when they are drawn with, so once they are there a triangle without a size is drawn with each.
 */
export async function compileAhead(renderer: THREE.WebGLRenderer, list: ToCompile[]) {
  const scene = new THREE.Scene(), worlds = new THREE.Scene(), camera = new THREE.Camera(), target = worldPicture(1, 1);
  const drawInto = (picture: THREE.WebGLRenderTarget, draw: () => void) => {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(picture);
    draw();
    renderer.setRenderTarget(before);
  };
  const points = (each: number) => new THREE.BufferAttribute(new Uint8Array(3 * each), each, true);
  for (const { materials, normal, color, world } of list) {
    const shape = new THREE.BufferGeometry().setAttribute("position", points(3));
    if (normal) shape.setAttribute("normal", points(3));
    if (color) shape.setAttribute("color", points(color));
    for (const material of materials) {
      const mesh = new THREE.Mesh(shape, material);
      mesh.frustumCulled = false;
      (world ? worlds : scene).add(mesh);
    }
  }
  let built: Promise<unknown>[] = [];
  drawInto(target, () => { built = [scene, worlds].map((s) => renderer.compileAsync(s, camera)); }); // the canvas itself would need others
  await Promise.all(built);
  if (!worlds.children.length) return;
  for (const program of renderer.info.programs ?? []) { program.getUniforms(); program.getAttributes(); } // asked after the drawing they would wait for it
  drawInto(target, () => renderer.render(worlds, camera));
  target.dispose();
}
