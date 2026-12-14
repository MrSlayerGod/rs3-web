import * as THREE from "three";
import { worldPicture } from "./fullscreen.ts";

const SIZE = 32, NEAR = 1, FAR = 128, CHANGE_MS = 750;
/** The six ways a probe looks: ahead and up. */
const FACES = [[[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, 1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]]]
  .map(([ahead, up]) => ({ ahead: new THREE.Vector3(...ahead), up: new THREE.Vector3(...up) }));

/** A probe looking around, one way after the other. `draw` draws what the camera sees into the current target. */
export interface ProbeLook { readonly done: boolean; next(renderer: THREE.WebGLRenderer, draw: (camera: THREE.PerspectiveCamera) => void): void }

/**
 * Sky light of a map square, as the client finds it (docs/formats/lighting.md §4.5): what is seen from a point high above the square,
 * all around, as nine numbers per colour (spherical harmonics) that tell how much light arrives at a surface from its side of the world.
 */
export class LightProbe {
  private readonly target = worldPicture(SIZE, SIZE);
  private readonly camera = new THREE.PerspectiveCamera(90, 1, NEAR, FAR);

  /** Starts to look around from a place; tells the light (the seven packed vectors are for `sh()` in lighting.ts), or null when it failed. */
  look(at: THREE.Vector3, found: (light: THREE.Vector4[] | null) => void): ProbeLook {
    const faces: Promise<Uint8Array>[] = [], { camera, target } = this;
    return {
      get done() { return faces.length === FACES.length; },
      next(renderer, draw) {
        const before = renderer.getRenderTarget(), { ahead, up } = FACES[faces.length];
        camera.position.copy(at);
        camera.up.copy(up);
        camera.lookAt(at.x + ahead.x, at.y + ahead.y, at.z + ahead.z);
        camera.updateMatrixWorld();
        renderer.setRenderTarget(target);
        draw(camera);
        faces.push(renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE, new Uint8Array(SIZE * SIZE * 4)) as Promise<Uint8Array>);
        renderer.setRenderTarget(before);
        if (this.done) Promise.all(faces).then((pixels) => found(irradiance(pixels, SIZE)), () => found(null));
      },
    };
  }

  private change: { from: THREE.Vector4[]; to: THREE.Vector4[]; since: number } | null = null;
  /** Turns the light into this one evenly; the first one at once. */
  show(light: { value: THREE.Vector4[] }, to: THREE.Vector4[]) {
    const now = performance.now();
    if (this.change?.to !== to) this.change = { from: this.change ? light.value : to, to, since: now };
    const { from, since } = this.change, t = Math.min(1, (now - since) / CHANGE_MS);
    light.value = to.map((v, i) => from[i].clone().lerp(v, t));
  }

  dispose() { this.target.dispose(); }
}

/** From the six pictures (rows upwards, linear light x 256) to the packed vectors of `sh()`. */
export function irradiance(faces: Uint8Array[], size: number): THREE.Vector4[] {
  const sums = Array.from({ length: 9 }, () => new THREE.Vector3()), d = new THREE.Vector3(), right = new THREE.Vector3();
  let total = 0;
  faces.forEach((pixels, face) => {
    const { ahead, up } = FACES[face];
    right.crossVectors(ahead, up);
    for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
      const s = (2 * column + 1) / size - 1, t = (2 * row + 1) / size - 1, square = 1 + s * s + t * t;
      const weight = 1 / (square * Math.sqrt(square)), i = (row * size + column) * 4; // how large the pixel looks from the middle
      d.copy(ahead).addScaledVector(right, s).addScaledVector(up, t).normalize();
      const { x, y, z } = d, basis = [0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)];
      basis.forEach((b, k) => { for (let c = 0; c < 3; c++) sums[k].setComponent(c, sums[k].getComponent(c) + (pixels[i + c] / 256) * weight * b); });
      total += weight;
    }
  });
  for (const sum of sums) sum.multiplyScalar((4 * Math.PI) / total);
  // what a surface gathers from the half around it, / pi: the first order counts 2/3, the second 1/4
  const channel = (k: number, c: number) => sums[k].getComponent(c), first = (2 / 3) * 0.488603, second = 0.25 * 1.092548;
  return [
    ...[0, 1, 2].map((c) => new THREE.Vector4(first * channel(3, c), first * channel(1, c), first * channel(2, c), 0.282095 * channel(0, c) - 0.25 * 0.315392 * channel(6, c))),
    ...[0, 1, 2].map((c) => new THREE.Vector4(second * channel(4, c), second * channel(5, c), 0.75 * 0.315392 * channel(6, c), second * channel(7, c))),
    new THREE.Vector4(...[0, 1, 2].map((c) => 0.25 * 0.546274 * channel(8, c)) as [number, number, number], 0),
  ];
}
