import type { PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import type { Player } from "./player.ts";

/** Doing the same thing over and over, in the game's rhythm: swinging a pickaxe, casting a net, smelting bars. */
export interface Repeated {
  /** ticks until the first time, and from one to the next; a function is asked each time, e.g. for a faster tool */
  first?: number;
  every: number | (() => number);
  /** asked at the start and before every time: true to go on; a text is told to the player as they stop, false just stops */
  ready?(): boolean | string;
  /** what happens each time; false stops */
  act(): boolean | void;
  /** `ahead`: ticks before each time that it starts anew; without it the animation starts once, and once more after each time */
  animation?: number;
  ahead?: number;
  /** called whenever the animation starts, for what is seen with it */
  shown?(): void;
  sound?: number;
}

/**
 * Runs until something stops it, or the player does something else. Gives how often it was done. Nothing is kept here: who
 * starts again goes on from what `act` left (a half-mined rock, the rest of the materials).
 * Clicking again does not make it go faster: the first go comes no sooner than the last one's next would have. The recording
 * fits: a swing at T484, another rock at T486 and the next swing at T488 (UNRESOLVED: whether other work has this too).
 */
export async function repeat(player: Player, r: Repeated): Promise<number> {
  let times = 0;
  const show = () => {
    if (r.animation !== undefined) player.animate(r.animation);
    if (r.sound !== undefined) player.sound(r.sound);
    r.shown?.();
  };
  const ready = () => {
    const answer = r.ready?.() ?? true;
    if (typeof answer === "string") player.message(answer);
    return answer === true;
  };
  if (!ready()) return 0;
  player.stand();
  player.working = true;
  return player.tidyAfter(async () => {
    for (let ticks = Math.max(r.first ?? ticksOf(r.every), player.worksAt - player.world.now); ; ticks = ticksOf(r.every)) {
      if (r.ahead === undefined || !times) show();
      if (r.ahead !== undefined && r.ahead < ticks) { await player.delay(ticks - r.ahead); show(); await player.delay(r.ahead); }
      else await player.delay(ticks);
      if (!ready()) return times;
      const go = r.act();
      times++;
      player.worksAt = player.world.now + ticksOf(r.every);
      if (go === false || !ready()) return times;
    }
  }, () => { player.working = false; player.animate(-1); });
}
const ticksOf = (every: Repeated["every"]) => (typeof every === "number" ? every : every());

/** Whether what a player works on is still there and within reach; it may be gone, or they may have been moved. */
export const stillAt = (player: Player, loc: PlacedLoc, tiles = 1) =>
  player.world.locs.has(loc) && player.plane === loc.plane && near(player.x, loc.x, loc.rotation & 1 ? loc.sizeY : loc.sizeX, tiles) && near(player.y, loc.y, loc.rotation & 1 ? loc.sizeX : loc.sizeY, tiles);
const near = (at: number, from: number, size: number, tiles: number) => at >= from - tiles && at < from + size + tiles;

/** What a player is told who has no more room. */
export const FULL = "Your backpack is too full to hold any more.";
