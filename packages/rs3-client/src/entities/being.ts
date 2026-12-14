import type { BasType } from "../../../rs3-formats/src/basType.ts";
import type { ActorState } from "../../../rs3-render/src/world/actorLayer.ts";
import { Movement, headingOf } from "../movement.ts";
import { Animator } from "./animation.ts";
import type { Configs } from "./configs.ts";
import { Overhead } from "./overhead.ts";
import { Effect } from "./effects.ts";

/** A player or NPC, as the packets name it. */
export interface Who { npc: boolean; index: number }
export const keyOf = ({ npc, index }: Who) => `${npc ? "npc" : "player"}:${index}`;

/** What players and NPCs have in common: where they are, how they move and what they are doing. */
export abstract class Being {
  readonly who: Who;
  readonly key: string;
  readonly movement: Movement;
  readonly animator: Animator;
  readonly overhead: Overhead;
  /** spot animations on it, by slot */
  readonly effects = new Map<number, Effect>();
  plane: number;
  /** tiles it covers each way; its position is the south-west one */
  size = 1;
  /** the set of animations it stands and walks with instead of its own, or -1 */
  stance = -1;
  /** who it keeps looking at */
  watched: Who | null = null;
  /** where to turn once it stands still */
  private turnTo: (() => number) | null = null;
  /** what it looks like right now */
  model: string | undefined;
  height = 0;

  constructor(who: Who, x: number, y: number, plane: number, tickMs: number, configs: Configs) {
    this.who = who; this.key = keyOf(who); this.plane = plane;
    this.movement = new Movement(x, y, tickMs);
    this.animator = new Animator(configs.sequences);
    this.overhead = new Overhead(configs);
  }

  get index() { return this.who.index; }
  /** The middle of the tiles it stands on. */
  get x() { return this.movement.x + this.size / 2; }
  get y() { return this.movement.y + this.size / 2; }

  /**
   * Plays an animation after a while, -1 stops it. The server is ahead of what is seen: someone it has at a tree may
   * have a step to go here, so the animation waits for the steps known by now. Later steps do interrupt it.
   */
  act(animation: number, delayMs: number) { this.animator.play(animation, Math.max(delayMs, this.movement.remainingMs)); }

  /** Is somewhere at once, without walking there, and looks this way. */
  put(x: number, y: number, plane: number, facing = this.movement.facing) {
    this.plane = plane; this.turnTo = null;
    this.movement.place(x, y);
    this.movement.look(facing);
  }
  faceTile(x: number, y: number) { this.turnTo = () => headingOf(x + 0.5 - this.x, y + 0.5 - this.y); }
  faceAngle(facing: number) { this.turnTo = () => facing; }

  /** `find` gives the one it looks at, if that one is around. */
  move(passedMs: number, find: (who: Who) => Being | undefined) {
    const watched = this.watched && find(this.watched);
    const dx = watched ? watched.x - this.x : 0, dy = watched ? watched.y - this.y : 0;
    this.movement.watching = dx || dy ? headingOf(dx, dy) : null;
    if (this.turnTo && !this.movement.moving) { this.movement.turnTo(this.turnTo()); this.turnTo = null; }
    this.movement.update(passedMs);
  }

  /** Brings `model` and `size` up to date; returns the animations it stands and walks with, undefined while they load. */
  protected abstract refresh(): BasType | null | undefined;

  /** It and what plays on it, to draw; `isLoaded` says whether a model can be drawn in an animation already. */
  draw(passedMs: number, isLoaded: (model: string, sequence: number) => boolean): ActorState[] {
    const stance = this.refresh(), { x, y, plane, movement } = this, orientation = movement.facing;
    const pose = this.animator.update(passedMs, stance, movement.going, movement.running, (sequence) => this.model === undefined || isLoaded(this.model, sequence));
    const drawn: ActorState[] = this.model === undefined ? [] : [{ key: this.key, model: this.model, x, y, plane, orientation, pose }];
    for (const [slot, effect] of this.effects) {
      const playing = effect.update(passedMs);
      if (playing === "over") this.effects.delete(slot);
      else if (playing) drawn.push({ key: `${this.key} effect ${slot}`, ...playing, x, y, plane, height: effect.height, orientation: orientation + effect.rotation });
    }
    return drawn;
  }
}
