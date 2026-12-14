import type { Rect } from "../layout.ts";
import type { Commanded, CommandSet } from "./commandSet.ts";

/** The panel about who the player fights, and the script that keeps it above them. The game starts that one itself: scripts named 24 | panel << 10 are for a panel opened about an NPC. */
export const TARGET_PANEL = 1490, TARGET_SCRIPT = 10218;
/** Life points, the only number about an NPC that the server tells. */
const LIFE_POINTS = 3;

/** An NPC a panel is about, where it is on the screen right now. */
export interface Target {
  /** its NPC type */
  type: number;
  /** how far above its feet things above it go */
  overlayHeight: number;
  /** a point that far above its feet; null when it is behind the camera */
  at(height: number): { x: number; y: number } | null;
  /** the part of the screen it takes up, null when it is out of view */
  box(): Rect | null;
}

/** Commands about the NPC the running script is for. */
export function targetCommands({ from, set }: CommandSet, { hud }: Commanded) {
  from("is_npc_active", 0, () => hud.target !== null);
  from("npc_type", 0, () => hud.target?.type ?? -1);
  from("get_entity_overlay_height", 0, () => hud.target?.overlayHeight ?? 0);
  set("get_npc_stat", (vm) => {
    const { now, most } = vm.popInt() === LIFE_POINTS ? hud.targetLife : { now: 0, most: 0 };
    vm.pushInt(now); vm.pushInt(most);
  });
  set("get_entity_screen_position", (vm) => {
    const at = hud.target?.at(vm.popInt());
    vm.pushInt(Math.round(at?.x ?? 0)); vm.pushInt(Math.round(at?.y ?? 0)); vm.pushInt(at ? 1 : 0);
  });
  set("get_entity_bounding_box", (vm) => {
    const box = hud.target?.box();
    vm.pushInt(box ? 1 : 0);
    for (const side of box ? [box.x, box.y, box.x + box.width, box.y + box.height] : [0, 0, 0, 0]) vm.pushInt(Math.round(side));
  });
}
