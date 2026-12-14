import { menuOptions } from "../../../rs3-formats/src/configParts.ts";
import { itemShownFor } from "../../../rs3-formats/src/itemType.ts";
import type { ServerPacket } from "../../../rs3-protocol/src/index.ts";
import type { ActorState } from "../../../rs3-render/src/world/actorLayer.ts";
import type { Configs } from "./configs.ts";

type Packet = Extract<ServerPacket, { type: "ground_items" }>;
export type GroundItem = Packet["added"][number];
type Tile = Pick<GroundItem, "x" | "y" | "plane">;
const keyOf = ({ x, y, plane }: Tile) => `${x},${y},${plane}`;
/** Only so many items of a pile are drawn, the most valuable on top. */
const DRAWN = 3;
const DEFAULT_OPTIONS = [null, null, "Take", null, null];

/** Items lying on the ground, in piles by tile. */
export class GroundItems {
  private readonly piles = new Map<string, GroundItem[]>();
  private readonly configs: Configs;
  constructor(configs: Configs) { this.configs = configs; }

  receive({ reset, removed, added }: Packet) {
    if (reset) this.piles.clear();
    for (const item of removed) {
      const key = keyOf(item), pile = this.piles.get(key) ?? [], at = pile.findIndex((i) => i.id === item.id);
      if (at >= 0) pile.splice(at, 1);
      if (!pile.length) this.piles.delete(key);
    }
    for (const item of added) this.piles.set(keyOf(item), [...(this.piles.get(keyOf(item)) ?? []), item]);
  }

  /** The items of a pile, the most valuable first. */
  pile(key: string): GroundItem[] {
    const worth = ({ id, amount }: GroundItem) => (this.configs.items.get(id)?.value ?? 1) * amount;
    return [...(this.piles.get(key) ?? [])].sort((a, b) => worth(b) - worth(a));
  }
  type(item: GroundItem) { return this.configs.items.get(item.id); }
  /** Menu options of an item on the ground, "Take" unless it says otherwise. */
  options(item: GroundItem): (string | null)[] {
    const own = this.type(item)?.groundOptions;
    return menuOptions(DEFAULT_OPTIONS.map((usual, i) => own?.[i] ?? usual));
  }

  /** What one looks like, undefined while that is not known. */
  modelOf(item: GroundItem) { const type = this.type(item); return type ? `item:${itemShownFor(type, item.id, item.amount)}` : undefined; }

  /** The tiles with something on them. */
  tiles(): Tile[] { return [...this.piles.values()].flatMap((pile) => pile.slice(0, 1)); }

  /** `heightAt`: how high things lie there, above the ground. */
  draw(heightAt: (x: number, y: number, plane: number) => number): ActorState[] {
    return [...this.piles.keys()].flatMap((key) => {
      const pile = this.pile(key), shown = pile.filter(({ id }, i) => pile.findIndex((other) => other.id === id) === i).slice(0, DRAWN).reverse();
      return shown.flatMap((item): ActorState[] => {
        const model = this.modelOf(item);
        return model ? [{ key: `item:${key}:${item.id}`, model, x: item.x + 0.5, y: item.y + 0.5, plane: item.plane, height: heightAt(item.x, item.y, item.plane) }] : [];
      });
    });
  }
}
