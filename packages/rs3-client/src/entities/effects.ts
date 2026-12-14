import { CYCLE_MS } from "../../../rs3-formats/src/units.ts";
import type { ServerPacket } from "../../../rs3-protocol/src/index.ts";
import type { ActorState } from "../../../rs3-render/src/world/actorLayer.ts";
import { headingOf } from "../movement.ts";
import { timeIn } from "./animation.ts";
import type { Being, Who } from "./being.ts";
import type { Configs } from "./configs.ts";

/** Heights of effects and projectiles in the packets: so many to a tile. */
export const HEIGHT_PER_TILE = 128;
const EIGHTH_TURN = 2048 / 8; // of what ActorState counts in

/** A spot animation. On someone it plays once; on a tile its end may repeat until the server takes it away. */
export class Effect {
  readonly height: number;
  readonly rotation: number;
  private readonly id: number;
  private readonly configs: Configs;
  private readonly repeats: boolean;
  private wait: number;
  private spent = 0;

  constructor(configs: Configs, { id, delay, height, rotation = 0 }: { id: number; delay: number; height: number; rotation?: number }, repeats = false) {
    this.configs = configs; this.repeats = repeats; this.id = id; this.wait = delay * CYCLE_MS;
    this.height = height / HEIGHT_PER_TILE; this.rotation = rotation * EIGHTH_TURN;
    configs.graphics.get(id); // so it is here in time
  }

  update(passedMs: number): Pick<ActorState, "model" | "pose"> | "over" | null {
    if (this.wait > 0) { this.wait -= passedMs; return null; }
    const type = this.configs.graphics.get(this.id), sequence = type && this.configs.sequences.get(type.sequence);
    if (type === null || sequence === null) return "over";
    if (!type || !sequence) return null;
    const ms = timeIn(this.repeats ? sequence : { ...sequence, plays: 1 }, this.spent);
    this.spent += passedMs;
    return ms === null ? "over" : { model: `spot:${this.id}`, pose: { seq: sequence.id, ms } };
  }
}

interface Point { x: number; y: number; height: number }

/**
 * Where a projectile is when a part `t` (0 to 1) of its flight is over, and how steeply it climbs there in radians:
 * along the ground in a straight line; up at the angle it leaves with (256 to a turn), then pulled steadily so that
 * it comes down on its target.
 */
export function flight(from: Point, to: Point, angle: number, t: number): Point & { pitch: number } {
  const length = Math.hypot(to.x - from.x, to.y - from.y), rise = length * Math.tan((angle * 2 * Math.PI) / 256), pull = to.height - from.height - rise;
  return {
    x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, height: from.height + rise * t + pull * t * t,
    pitch: Math.atan2(rise + 2 * pull * t, length),
  };
}

type Shot = Extract<ServerPacket, { type: "projectile" }>;
interface Ground { groundHeight(x: number, y: number, plane: number): number }

/** A spot animation flying from one place to another; it follows a target that moves. */
export class Projectile {
  private readonly shot: Shot;
  private readonly key: string;
  private readonly configs: Configs;
  private spent = 0;

  constructor(configs: Configs, shot: Shot, key: string) {
    this.configs = configs; this.shot = shot; this.key = key;
    configs.graphics.get(shot.id);
  }

  update(passedMs: number, find: (who: Who) => Being | undefined, ground: Ground): ActorState | "over" | null {
    const { shot } = this, start = shot.start * CYCLE_MS, end = shot.end * CYCLE_MS, type = this.configs.graphics.get(shot.id);
    this.spent += passedMs;
    if (this.spent >= end || type === null) return "over";
    if (this.spent < start || !type) return null;
    const target = shot.to[0] && find(shot.to[0]), { plane } = shot, at = (x: number, y: number, height: number): Point => ({ x, y, height: ground.groundHeight(x, y, plane) + height / HEIGHT_PER_TILE });
    const source = { x: shot.fromX / 2, y: shot.fromY / 2 }, goal = target ?? { x: shot.toX / 2, y: shot.toY / 2 };
    // it leaves a little in front of whoever throws it
    const length = Math.hypot(goal.x - source.x, goal.y - source.y), ahead = length ? Math.min(1, shot.progress / HEIGHT_PER_TILE / length) : 0;
    const from = at(source.x + (goal.x - source.x) * ahead, source.y + (goal.y - source.y) * ahead, shot.fromHeight);
    const { x, y, height, pitch } = flight(from, at(goal.x, goal.y, shot.toHeight), shot.angle, (this.spent - start) / (end - start));
    const sequence = this.configs.sequences.get(type.sequence);
    return {
      key: this.key, model: `spot:${shot.id}`, x, y, plane, height: height - ground.groundHeight(x, y, plane), pitch,
      orientation: headingOf(goal.x - source.x, goal.y - source.y), pose: sequence ? { seq: sequence.id, ms: timeIn(sequence, this.spent - start, true)! } : undefined,
    };
  }
}
