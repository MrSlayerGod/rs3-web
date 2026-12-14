import type { Tile } from "../actor.ts";
import type { ComponentName } from "../components.ts";
import type { Instance } from "../instances.ts";
import { PANELS, type PanelName } from "../panels.ts";
import type { Player } from "../player.ts";
export { SILENCE } from "../songs.ts";

// --- layers over the whole view

/** A layer of the game screen, and the number by which the script that tells it about them knows it. */
export interface Layer { place: ComponentName; group: number; number: number }
const LAYER_CHANGED = 14150, FADE: Layer = { place: "1477:46", group: 89, number: 2 };

export function showLayer({ screen }: Player, { place, group, number }: Layer) {
  screen.open(place, group);
  screen.script(LAYER_CHANGED, number);
}
export function hideLayer({ screen }: Player, { place, group, number }: Layer) {
  if (!screen.isOpen(group)) return;
  screen.close(place);
  screen.script(LAYER_CHANGED, number);
}

/** Client variables of the black layer: how fast it comes (below 0) or goes, its colour, and 1 for at once, which script 2801 puts back to 0 by itself [C]. */
const FADE_SPEED = 3694, FADE_COLOUR = 3695, FADE_FORCE = 3696, VIEW_READY = 815;
/** Makes the screen black, or clear again. With `force` it is so at once: for who is somewhere else in the same tick. */
export function fade(player: Player, speed: number, { force = false } = {}) {
  if (speed < 0) showLayer(player, FADE);
  player.vars.setClient(FADE_COLOUR, 0);
  if (force) player.vars.setClient(FADE_FORCE, 1);
  player.vars.setClient(FADE_SPEED, speed);
}
export function endFade(player: Player) {
  if (!player.screen.isOpen(FADE.group)) return;
  player.screen.script(VIEW_READY);
  player.vars.setClient(FADE_SPEED, 0);
  hideLayer(player, FADE);
}

/** Goes somewhere else behind a black screen; `there` is done before it clears. `clears` is how fast that goes, where it is not as fast as it went black. */
export async function travel(player: Player, to: Tile, { speed = 3, clears = speed, ticks = 3, there = () => {} }: { speed?: number; clears?: number; ticks?: number; there?(): void } = {}) {
  await player.uninterrupted(() => player.tidyAfter(async () => {
    fade(player, -speed);
    await player.delay(ticks);
    player.world.teleport(player, to);
    there();
    fade(player, clears);
    await player.delay(ticks);
  }, () => endFade(player)));
}

// --- cutscenes. CAPTURE_VERIFIED: all of it as the live game does when the dragon flies over the tutorial island

/** Varbits that are 1 during a cutscene: no orbs, chat or other things on the screen. The cache keeps none of them, so nobody comes back into one. */
const IN_CUTSCENE = [207, 21222, 3029, 3028, 3030, 42128, 53026], CUTSCENE_KIND = 1114;
/** Parts of the game screen that are hidden then, and the scripts that hide and bring back the rest. */
const HIDDEN = ["1477:835", "1213:1"] as const, HIDE_INTERFACE = [[14227], [2917, 1], [1014, 0]], SHOW_INTERFACE = [[14707, 0], [21138]];
/** Client variables: subtitles may be seen; and whether the Classic layout hides its windows, which every new account has and the recorded player had not (scripts 7997 and 9944 [C]). */
const CHAT_VISIBLE = 2234, HUD_HIDDEN = 3693;

/**
 * A break in the middle of a story: goes black, has `change` put everyone where they are next, and clears again. CAPTURE_VERIFIED, all that
 * "Necromancy!" has. What comes next belongs into the same tick: point the camera and open the first page without waiting for anything.
 */
export async function black(player: Player, change: () => void) {
  let clears = false;
  await player.tidyAfter(async () => {
    fade(player, -7);
    await player.delay(2);
    change();
    await player.delay(1); // until the new scene is there
    fade(player, 7);
    clears = true; // the layer stays: it can't be seen, and `cutscene` takes it away
  }, () => { if (!clears) endFade(player); });
}

export interface Staging {
  /** brings the windows back when they are to be others than before */
  windows?(): void;
  /** how fast it goes black and clears, and for how many ticks; as the tutorial's without */
  speed?: number; ticks?: number;
  /** the screen is black already when it begins, with "dark" until `play` clears it itself; and does not go black at the end, or is over as it begins to clear, so that the first words come with the light */
  begins?: "black" | "dark"; ends?: "clear" | "open";
  /** done at the end before the screen clears, e.g. to bring the player elsewhere; not when they left it in the middle */
  after?(): void;
  /** what goes on after that, with the windows back and the screen black yet */
  back?(): Promise<void>;
}

/**
 * Plays something with nothing on the screen but the world, between two fades: `play` points the camera (`look`), lets
 * NPCs act and talk, and waits. The player can't do anything else meanwhile. Everything is put back however it ends.
 */
export async function cutscene(player: Player, play: () => Promise<void>, { windows, speed = 7, ticks = 2, begins, ends, after, back }: Staging = {}) {
  const { screen, vars } = player;
  const open = (Object.keys(PANELS) as PanelName[]).filter((name) => screen.isOpen(PANELS[name].open[0][1]));
  let opens = false;
  const mark = (on: 0 | 1) => { for (const bit of IN_CUTSCENE) vars.setBit(bit, on); vars.set(CUTSCENE_KIND, 2 * on); };
  const hide = () => {
    vars.setClient(HUD_HIDDEN, 1); // first: the scripts look at it when the varbits change
    mark(1);
    screen.closePanel(...open);
    for (const part of HIDDEN) screen.hide(part);
    for (const [script, ...args] of HIDE_INTERFACE) screen.script(script, ...args);
    vars.setClient(CHAT_VISIBLE, 0);
    player.minimap("hidden");
  };
  const show = () => {
    vars.setClient(HUD_HIDDEN, 0);
    mark(0);
    player.camera();
    for (const [script, ...args] of SHOW_INTERFACE) screen.script(script, ...args);
    for (const part of HIDDEN) screen.show(part);
    vars.setClient(CHAT_VISIBLE, 1);
    player.minimap("shown");
    if (windows) windows(); else screen.openPanel(...open);
  };
  await player.uninterrupted(() => player.tidyAfter(async () => {
    if (!begins) {
      fade(player, -speed);
      await player.delay(ticks); // tick by tick as in the recording
    }
    await player.tidyAfter(async () => {
      hide();
      if (begins !== "dark") fade(player, speed);
      await play();
      if (ends !== "clear") {
        fade(player, -speed);
        await player.delay(ticks);
      }
      after?.();
    }, show);
    if (ends === "clear") return;
    await back?.();
    fade(player, speed);
    if (ends === "open") { opens = true; player.world.after(ticks, () => { if (player.world.online.includes(player)) endFade(player); }); return; }
    await player.delay(ticks);
  }, () => { if (!opens) endFade(player); }));
}

/**
 * Turns the player's own camera, as client script 179 does: after some scenes the live game has it look at what comes next. CAPTURE_VERIFIED: the numbers. DERIVED: half a turn looks
 * north, as that script is what "Face North" on the compass runs, with 8139 (script 11075 [C]); [I]: which way round it goes. Its third number, how far off the camera is, is in a unit we have no match for: the player's own distance stays.
 */
export function turnView(player: Player, yaw: number, pitch = 1024) { player.camera({ pitch, yaw: (8192 - yaw) & 16383 }); }

/** Where the camera stands and what it looks at, in 1/512 tiles; a height is above the sea, not above the ground. `view` is how much it sees from top to bottom, in 1/16384 turns. */
export interface Shot { place: Point; target: Point; view?: number }
interface Point { x: number; y: number; height: number }
/** FILM_VIEW is that of the film on the tutorial island, PLAYER_VIEW the one the player has anyway, VIEWS those of the scenes of "Necromancy!" [C]. */
const AT_ONCE = 65535, FILM_VIEW = 2418;
export const PLAYER_VIEW = 2048;
export const VIEWS = { wide: 1871, mid: 1622, narrow: 1430 } as const;
/** A point above the middle of a tile, as `cam_moveto` and `cam_lookat` say it: `height` in 1/128 tiles above the ground there, which is at `ground` (in 1/512, from the map). */
export const tile = (x: number, y: number, ground: number, height: number): Point => ({ x: (x + 0.5) * 512, y: (y + 0.5) * 512, height: ground + height * 4 });
/** The same shot in a copy of the map: that lies further east, at the same height. */
export function shotIn(copy: Instance, { place, target, ...shot }: Shot): Shot {
  const there = (point: Point) => ({ ...point, x: copy.at({ x: point.x / 512 }).x * 512 });
  return { ...shot, place: there(place), target: there(target) };
}
/** Down by 22.5 and by 67.5 degrees. */
const FLATTEST = Math.SQRT2 - 1, STEEPEST = Math.SQRT2 + 1;
/**
 * A shot as the game shows one that it was sent as `cam_moveto` and `cam_lookat`: it never looks down less than 22.5 degrees or more than 67.5, and moves
 * what it looks at up or down for that. Read in the client of build 878, not in this one; without it the recorded shot of a lodestone would miss the stone.
 */
export function leaning({ place, target, ...shot }: Shot): Shot {
  const far = Math.hypot(target.x - place.x, target.y - place.y), down = Math.min(far * STEEPEST, Math.max(far * FLATTEST, place.height - target.height));
  return { ...shot, place, target: { ...target, height: Math.round(place.height - down) } };
}
/**
 * Points the camera, or lets it go from one shot to another. The speeds of the place and of what it looks at are the game's
 * own numbers: 26 and 197 for 13 tiles in 9 ticks. With `accel` they are those of a recorded `cam_moveto`, fast at first:
 * 10 and 10 are 15 tiles in 6 ticks.
 */
export function look(player: Player, from: Shot, to = from, { place = AT_ONCE, target = AT_ONCE, accel = 0, view = to.view ?? FILM_VIEW } = {}) {
  player.send({ type: "cutscene_camera", place: { from: from.place, to: to.place, speed: place, accel }, target: { from: from.target, to: to.target, speed: target, accel }, fov: view });
}
