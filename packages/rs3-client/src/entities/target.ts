import { TILE_UNITS } from "../../../rs3-formats/src/units.ts";
import type { Rs3ThreeWorldRenderer } from "../../../rs3-render/src/world/Rs3ThreeWorldRenderer.ts";
import type { Target } from "../../../rs3-ui/src/hud/targetCommands.ts";
import type { Npc } from "./npc.ts";

/** Heights in scripts are in 1/512 tile. */

/** An NPC as the interface sees it: its type and where it is on the screen. */
export function targetOf(npc: Npc, world: Rs3ThreeWorldRenderer): Target {
  const { x, y, plane, size, height } = npc, half = size / 2;
  return {
    type: npc.id,
    overlayHeight: Math.round(height * TILE_UNITS),
    at: (above) => world.screenOf(x, y, plane, above / TILE_UNITS),
    box() {
      const corners = [-half, half].flatMap((dx) => [-half, half].flatMap((dy) => [0, height].map((up) => world.screenOf(x + dx, y + dy, plane, up))));
      if (corners.includes(null)) return null;
      const across = corners.map((at) => at!.x), down = corners.map((at) => at!.y);
      const left = Math.min(...across), right = Math.max(...across), top = Math.min(...down), bottom = Math.max(...down);
      return right < 0 || bottom < 0 || left > innerWidth || top > innerHeight ? null : { x: left, y: top, width: right - left, height: bottom - top };
    },
  };
}
