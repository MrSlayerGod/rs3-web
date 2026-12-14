import { CYCLE_MS, TILE_UNITS } from "../../rs3-formats/src/units.ts";
import { cameraStand, type CameraState } from "../../rs3-render/src/WorldRenderer.ts";

/** Angles as the renderer takes them: 2048 is a full turn; yaw 0 looks north. */
const TURN = 2048;
const PITCH = { min: 128, max: 384 };
const ZOOM = { min: 4, max: 30 };
/** What a held arrow key brings the speed to, in 600ths of a radian per cycle. Each cycle halves what is missing. */
const KEY_YAW = 24, KEY_PITCH = 12;
const PER_SPEED = TURN / (2 * Math.PI * 600);
/** Tiles the camera keeps above the ground below it. */
const CLEARANCE = 614 / TILE_UNITS;
const DRAG_PER_PIXEL = 2;
const ZOOM_PER_WHEEL_PIXEL = 0.0015;

const clamp = (v: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, v));

/** The camera around the player: arrow keys or a middle-button drag turn it, the wheel zooms. */
export class FollowCamera {
  yaw = 0;
  pitch = PITCH.min;
  /** what the client has for windows from 434 pixels high: 320 x (3 x 128 + 600) / 64, in 512ths of a tile */
  zoom = 320 * 984 / 64 / TILE_UNITS;
  private readonly speed = { yaw: 0, pitch: 0 };
  private readonly held = new Set<string>();

  /** Whether the key is one of the camera's. */
  key(key: string, down: boolean): boolean {
    if (!/^Arrow(Left|Right|Up|Down)$/.test(key)) return false;
    if (down) this.held.add(key); else this.held.delete(key);
    return true;
  }
  releaseKeys() { this.held.clear(); }

  /** Sideways the camera turns against the mouse, as the owner is used to; dragging down looks from higher up. */
  drag(dx: number, dy: number) { this.turn(dx * DRAG_PER_PIXEL, dy * DRAG_PER_PIXEL); }
  wheel(deltaPixels: number) { this.zoom = clamp(this.zoom * Math.exp(deltaPixels * ZOOM_PER_WHEEL_PIXEL), ZOOM); }

  /** Look straight in a direction, in radians clockwise from north. */
  face(heading: number) { this.yaw = 0; this.turn((heading / (2 * Math.PI)) * TURN, 0); }
  /** Put where the server wants it, in 2048ths of a turn; its `yaw` goes round the other way, west being a quarter. */
  force(pitch: number, yaw: number) { this.yaw = (TURN - yaw) % TURN; this.pitch = clamp(pitch, PITCH); }
  get heading() { return (this.yaw / TURN) * 2 * Math.PI; }

  update(dtMs: number) {
    const { speed } = this, cycles = dtMs / CYCLE_MS, missing = 0.5 ** cycles;
    const towards = (now: number, most: number, plus: string, minus: string) => {
      const wanted = most * (Number(this.held.has(plus)) - Number(this.held.has(minus))), next = wanted + (now - wanted) * missing;
      return !wanted && Math.abs(next) < 1 ? 0 : next;
    };
    speed.yaw = towards(speed.yaw, KEY_YAW, "ArrowLeft", "ArrowRight");
    speed.pitch = towards(speed.pitch, KEY_PITCH, "ArrowUp", "ArrowDown");
    if (speed.yaw || speed.pitch) this.turn(speed.yaw * PER_SPEED * cycles, speed.pitch * PER_SPEED * cycles);
  }

  /**
   * Camera looking at a point in world tiles. Walls do not stop it, but where it would come too near to the ground
   * below it, it rises to the lowest angle that is clear, and stays there.
   */
  at(focusX: number, focusY: number, plane: number, groundHeight: (x: number, y: number, plane: number) => number): CameraState {
    const feet = groundHeight(focusX, focusY, plane);
    const clear = (pitch: number) => {
      const { behind, height } = cameraStand(pitch, this.zoom);
      return feet + height - groundHeight(focusX - Math.sin(this.heading) * behind, focusY - Math.cos(this.heading) * behind, plane) >= CLEARANCE;
    };
    if (!clear(this.pitch)) {
      let low = this.pitch, high = TURN / 4;
      for (let i = 0; i < 10; i++) { const middle = (low + high) / 2; if (clear(middle)) high = middle; else low = middle; }
      this.pitch = high;
    }
    return { focusX, focusY, plane, yaw: this.yaw, pitch: this.pitch, zoom: this.zoom };
  }

  private turn(yaw: number, pitch: number) {
    this.yaw = (((this.yaw + yaw) % TURN) + TURN) % TURN;
    this.pitch = clamp(this.pitch + pitch, PITCH);
  }
}
