import * as THREE from "three";
import { worldPicture } from "../fullscreen.ts";

/** Looks straight down on one map square, north at the top. */
export function cameraOver(sx: number, sy: number) {
  const camera = new THREE.OrthographicCamera(-32, 32, 32, -32, 1, 400), x = sx * 64 + 32, z = -(sy * 64 + 32);
  camera.position.set(x, 200, z);
  camera.up.set(0, 0, -1);
  camera.lookAt(x, 0, z);
  camera.updateMatrixWorld();
  return camera;
}

/** Draws a scene into a canvas of `size` pixels square. All drawing is done when this returns, only the pixels come later. */
export async function pictureOfScene(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, size: number): Promise<HTMLCanvasElement> {
  const target = worldPicture(size, size), rows = new Uint8Array(size * size * 4);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size, rows).finally(() => target.dispose());
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!, image = g.createImageData(size, size);
  for (let y = 0; y < size; y++) image.data.set(rows.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4); // the card counts rows upwards
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
  g.putImageData(image, 0, 0);
  return canvas;
}
