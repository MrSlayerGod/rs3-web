import type { Tile } from "../../actor.ts";
import type { Content } from "../../content.ts";
import { walkThrough } from "../../passage.ts";
import type { Player } from "../../player.ts";
import { hideLayer, showLayer, travel as fadeTo, type Layer } from "../cutscene.ts";
import { go, guide, guided, inMine, notYet, stepOf } from "./progress.ts";

const HINTS: Layer = { place: "1477:43", group: 579, number: 0 }, BORDER: Layer = { place: "1477:45", group: 1563, number: 1 };
/** Covers the whole screen while a place loads. */
export const COVER: Layer = { place: "1477:870", group: 499, number: 3 };

/** The keys to walk and turn the camera, shown until the first gate. */
export const showControls = (player: Player) => showLayer(player, HINTS);
export const hideControls = (player: Player) => hideLayer(player, HINTS);

const SET_BORDER = 2852, DARK_BORDER = 9166;
/** The dark border around the view in the mine. */
export function showBorder(player: Player) {
  if (!inMine(player)) { hideLayer(player, BORDER); return; }
  showLayer(player, BORDER);
  player.screen.script(SET_BORDER, 0, DARK_BORDER);
}

/** Goes somewhere else behind a black screen. */
export const travel = (player: Player, to: Tile, how: { speed: number; ticks: number }) => fadeTo(player, to, { ...how, there: () => showBorder(player) });

/** A door or gate that opens from one step on, and brings the player to the next the first time. */
export interface TutorialDoor { open: Readonly<Record<number, number>>; from: number; to: number; objective: number; sounds?: number[]; opened?(player: Player): void }
export function door(game: Content, { open, from, to, objective, sounds, opened }: TutorialDoor) {
  game.onLoc(Object.keys(open).map(Number), "Open", guided(async (player, loc) => {
    if (stepOf(player) < from) { notYet(player); return; }
    await walkThrough(player, loc, open, {
      sounds,
      opened: () => {
        if (stepOf(player) >= to) return;
        go(player, to, objective);
        opened?.(player);
        guide(player);
      },
    });
  }));
}
