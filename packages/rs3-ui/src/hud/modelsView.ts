import * as THREE from "three";
import type { Rect } from "../layout.ts";

/**
 * How the interface looks at a model, as the 952 client does it [C]: the model is turned (angle z, then y), moved by
 * `offset`, tilted (angle x) and put `zoom` away; a tile at `focal` / 128 away is as many pixels wide. Without
 * perspective everything has the size it has at the zoom's distance. Angles in 1/2048 turns, lengths in 1/128 tile with
 * y down; `centre` and `focal` in pixels of the component.
 */
export interface ModelView {
  offset: { x: number; y: number };
  angle: { x: number; y: number; z: number };
  zoom: number;
  orthographic: boolean;
  focal: { x: number; y: number };
  centre: { x: number; y: number };
  /** how far above its feet the model is held */
  lift: number;
}

const UNITS_PER_TILE = 128;
const turn = (angle: number) => (angle / 2048) * 2 * Math.PI;

/** From model space (tiles, y up, facing the viewer) to the viewer (1/128 tile, y up, looking along -z). */
export function modelMatrix({ offset, angle, zoom, lift }: ModelView) {
  return new THREE.Matrix4().makeTranslation(0, 0, -zoom)
    .multiply(new THREE.Matrix4().makeRotationX(turn(angle.x)))
    .multiply(new THREE.Matrix4().makeTranslation(offset.x, -(offset.y + lift), -offset.y))
    .multiply(new THREE.Matrix4().makeRotationY(-turn(angle.y)))
    .multiply(new THREE.Matrix4().makeRotationZ(turn(angle.z)))
    .scale(new THREE.Vector3().setScalar(UNITS_PER_TILE));
}

/** What shows the part `area` of the component's surroundings on the whole target. */
export function projection({ orthographic, focal, centre, zoom }: ModelView, area: Rect) {
  const near = 1, far = zoom + 100 * UNITS_PER_TILE, w = area.width / 2, h = area.height / 2;
  const x = (centre.x - area.x - w) / w, y = (area.y + h - centre.y) / h; // where the centre comes to lie, -1 to 1
  if (orthographic) return new THREE.Matrix4().set(focal.x / zoom / w, 0, 0, x, 0, focal.y / zoom / h, 0, y, 0, 0, -1 / far, 0, 0, 0, 0, 1);
  return new THREE.Matrix4().set(focal.x / w, 0, -x, 0, 0, focal.y / h, -y, 0, 0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near), 0, 0, -1, 0);
}

/** Animations move out of the shape a model has at rest: this much around it, as a part of its size. */
const ROOM = 0.35;

/** The pixels of the component's surroundings a model can cover, or null when it is behind the viewer. */
export function pictureArea(model: THREE.Object3D, view: ModelView): Rect | null {
  const box = new THREE.Box3();
  for (const child of model.children) box.union((child as THREE.Mesh).geometry.boundingBox!);
  box.expandByVector(box.getSize(new THREE.Vector3()).multiplyScalar(ROOM));
  const matrix = modelMatrix(view), { focal, centre, zoom, orthographic } = view;
  const xs: number[] = [], ys: number[] = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const corner = new THREE.Vector3(x, y, z).applyMatrix4(matrix), distance = orthographic ? zoom : Math.max(1, -corner.z);
    xs.push(centre.x + (corner.x * focal.x) / distance); ys.push(centre.y - (corner.y * focal.y) / distance);
  }
  // nobody has a screen larger than this; a model right in front of the viewer would otherwise be endless
  const limit = (v: number) => Math.max(-2000, Math.min(4000, v));
  const left = Math.floor(limit(Math.min(...xs))), top = Math.floor(limit(Math.min(...ys))), right = Math.ceil(limit(Math.max(...xs))), bottom = Math.ceil(limit(Math.max(...ys)));
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : null;
}
