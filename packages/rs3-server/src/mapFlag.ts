import { DIRECTIONS, type ServerPacket, type WalkTarget } from "../../rs3-protocol/src/index.ts";
import type { Tile } from "./actor.ts";

/** Tells a player's client where the walk ends that their click began, and when it is over. Walks that scripts make have no flag. */
export class MapFlag {
  private target: WalkTarget | null = null;
  /** a click waits for its answer: the client already shows its own guess */
  private asked = false;
  private shown = false;

  /** The player clicked on something to walk to; without a target the click changed nothing, and the answer is what was so before. */
  answer(target?: WalkTarget) { this.target = target ?? this.target; this.asked = true; }
  /** The walk is given up. */
  drop() { this.target = null; }

  /** Once a tick, when the player has moved. An NPC that walks on does not move the flag: the captures have one answer for each click. */
  update({ x, y, plane, route }: Tile & { route: readonly number[] }, send: (packet: ServerPacket) => void) {
    if (!route.length) this.target = null;
    const { target, asked, shown } = this;
    if (asked || (shown && !target)) {
      for (const d of route) { x += DIRECTIONS[d][0]; y += DIRECTIONS[d][1]; }
      send({ type: "map_flag", to: target ? [{ x, y, plane, target }] : [] });
    }
    this.asked = false; this.shown = target !== null;
  }
}
