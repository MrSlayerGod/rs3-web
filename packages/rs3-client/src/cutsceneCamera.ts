import { CYCLE_MS, TILE_UNITS } from "../../rs3-formats/src/units.ts";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { cameraStand, type CameraState } from "../../rs3-render/src/WorldRenderer.ts";

type Packet = Extract<ServerPacket, { type: "cutscene_camera" }>;
type Glide = Packet["place"];
interface Point { x: number; y: number; height: number }
/** Where a camera stands, what it looks at, in tiles, and its field of view in degrees. */
export interface View { place: Point; target: Point; fov: number }
const WHOLE_WAY = 65535;
/** The live client takes one per drawn picture; 60 a second here, whatever the screen does. */
const STEPS_PER_SECOND = 60;
const DEGREES = 360 / 16384;

/** The point a glide has reached after a while, in tiles. */
export function pointOf({ from, to, speed, accel }: Glide, ms: number) {
  if (accel) {
    // what is left shrinks by a part of itself and by `speed`, each step
    const part = accel / 1000, kept = (1 - part) ** ((ms / 1000) * STEPS_PER_SECOND), more = speed / part;
    const at = (a: number, b: number) => (b - Math.sign(b - a) * Math.max(0, (Math.abs(b - a) + more) * kept - more)) / TILE_UNITS;
    return { x: at(from.x, to.x), y: at(from.y, to.y), height: at(from.height, to.height) };
  }
  const t = Math.min(1, ((ms / CYCLE_MS) * speed) / WHOLE_WAY), between = (a: number, b: number) => (a + (b - a) * t) / TILE_UNITS;
  return { x: between(from.x, to.x), y: between(from.y, to.y), height: between(from.height, to.height) };
}

/** The camera as a cutscene moves it. */
export class CutsceneCamera {
  private readonly packet: Packet;
  private spent = 0;
  constructor(packet: Packet) { this.packet = packet; }
  update(passedMs: number) { this.spent += passedMs; }
  get place() { return pointOf(this.packet.place, this.spent); }
  get target() { return pointOf(this.packet.target, this.spent); }
  get fov() { return this.packet.fov * DEGREES; }
}

/** The same view of the player's own camera, with the ground below them at `ground`. */
export function viewOf({ focusX, focusY, yaw, pitch, zoom }: CameraState, ground: number, fov: number): View {
  const turn = (yaw / 2048) * Math.PI * 2, { behind, height } = cameraStand(pitch, zoom), above = ground + height;
  return {
    place: { x: focusX - Math.sin(turn) * behind, y: focusY - Math.cos(turn) * behind, height: above },
    target: { x: focusX, y: focusY, height: above - behind * Math.tan((pitch / 2048) * Math.PI * 2) }, fov,
  };
}

/** How long the live client takes to bring the camera back, and how: what is left of the way goes with the third power of the time left. Read in the client of build 878, not in this one. */
const RETURN_MS = 2000, RETURN_POWER = 3;
/** The camera on its way from where a cutscene left it to the player, who may walk on meanwhile. */
export class CameraReturn {
  private readonly from: View;
  private spent = 0;
  constructor({ place, target, fov }: View) { this.from = { place, target, fov }; }
  /** Where it is after so many ms more; null once it is there. */
  towards(to: View, passedMs: number): View | null {
    this.spent += passedMs;
    if (this.spent >= RETURN_MS) return null;
    const left = (1 - this.spent / RETURN_MS) ** RETURN_POWER, { from } = this, between = (a: number, b: number) => b + (a - b) * left;
    const point = (a: Point, b: Point) => ({ x: between(a.x, b.x), y: between(a.y, b.y), height: between(a.height, b.height) });
    return { place: point(from.place, to.place), target: point(from.target, to.target), fov: between(from.fov, to.fov) };
  }
}
