import type { ServerPacket } from "../../../rs3-protocol/src/index.ts";
import type { MovingLoc } from "../../../rs3-render/src/locScene.ts";
import type { ActorState } from "../../../rs3-render/src/world/actorLayer.ts";
import { timeIn } from "./animation.ts";
import type { Configs } from "./configs.ts";

type Heard = Extract<ServerPacket, { type: "animate_loc" | "locs" }>;
const placeOf = (x: number, y: number, plane: number, type: number) => `${x},${y},${plane},${type}`;

/** The animated and glowing parts of the scenery: sails, birds, fires, candles. Each goes on forever, until the server makes it do something else for once. */
export class MovingLocs {
  private readonly configs: Configs;
  /** by place; `last` when it is taken away meanwhile */
  private readonly actions = new Map<string, { id: number; spent: number; last?: true }>();
  private readonly drawn = new Map<string, MovingLoc>();
  private clock = 0;

  constructor(configs: Configs) { this.configs = configs; }

  /** The loc an actor of this name shows. */
  get(key: string) { return this.drawn.get(key); }

  receive(p: Heard) {
    if (p.type === "animate_loc") {
      const place = placeOf(p.x, p.y, p.plane, p.shape);
      if (p.animation < 0) this.actions.delete(place); else this.actions.set(place, { id: p.animation, spent: 0 });
      return;
    }
    if (p.reset) this.actions.clear();
    for (const { x, y, level, shape } of p.removed) { const action = this.actions.get(placeOf(x, y, level, shape)); if (action) action.last = true; }
    for (const { x, y, level, shape } of p.added) this.actions.delete(placeOf(x, y, level, shape));
  }

  draw(locs: MovingLoc[], passedMs: number, isLoaded: (model: string, sequence: number) => boolean): ActorState[] {
    this.clock += passedMs;
    for (const [place, action] of this.actions) {
      const sequence = this.configs.sequences.get(action.id), loc = locs.find(({ x, y, plane, type }) => placeOf(x, y, plane, type) === place);
      if (sequence === null || (action.last ? !loc : sequence && timeIn(sequence, action.spent) === null)) this.actions.delete(place);
      else if (sequence && (!loc || isLoaded(loc.model, sequence.id))) action.spent += passedMs; // else it would begin in the middle
    }
    this.drawn.clear();
    return locs.flatMap((loc) => {
      const { x, y, plane, type, level, model, matrix } = loc, key = `loc ${loc.id} ${placeOf(x, y, plane, type)} ${loc.part}`;
      const action = this.actions.get(placeOf(x, y, plane, type)), acting = action && this.configs.sequences.get(action.id), usual = loc.sequence === undefined ? undefined : this.configs.sequences.get(loc.sequence);
      const acted = acting && timeIn(acting, action.spent);
      if (acted === null && action!.last) return []; // a bird that flew off does not stand there again until the square is built without it
      this.drawn.set(key, loc);
      const pose = typeof acted === "number" ? { seq: acting!.id, ms: acted } : usual ? { seq: usual.id, ms: timeIn(usual, this.clock + startOf(loc), true)! } : undefined;
      return [{ key, model, matrix, pose, x: x + 0.5, y: y + 0.5, plane: level, lampFloor: plane }];
    });
  }
}

/** Neighbours of the same kind are not in step. */
const startOf = ({ x, y }: MovingLoc) => ((x * 31 + y * 17) % 64) * 100;
