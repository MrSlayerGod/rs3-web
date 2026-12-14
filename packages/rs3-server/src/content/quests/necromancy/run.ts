import type { Tile } from "../../../actor.ts";
import type { Instance } from "../../../instances.ts";
import { Npc, type Spawn } from "../../../npc.ts";
import type { Player } from "../../../player.ts";
import { siteOf } from "../../../rituals.ts";
import { cutscene, endFade, fade, look, shotIn, type Staging } from "../../cutscene.ts";
import { closePanel } from "../../guidePanel.ts";
import { ARROW } from "../../tutorial/arrow.ts";
import { Person, PORTAL, SITE, SPOTS, Loc } from "./places.ts";
import { SCENES } from "./shots.ts";
import { NAME, type Line, type Voice } from "./words.ts";

/** The pieces of music. Both go on as long as the player is in the copy. */
export const Music = { death: 6656, city: 81674 } as const;

/** How many ticks somebody's computer has to draw a place before it goes on without */
const PATIENCE = 50;
/** Waits until a place is there, for the server and on their screen: nobody talks to who sees nothing yet. In a cutscene the camera goes there first: the client loads what it looks at. */
export function arrived(player: Player) {
  const { world } = player, latest = world.now + PATIENCE;
  return player.until(() => world.ground.ready(player.x, player.y) && (!player.loading || world.now >= latest));
}

/** One visit to the player's own copy of the City of Um. The stage is in the quest's variables only, so it may end at any moment: the next one is put up by those. */
export interface Run {
  readonly place: Instance;
  /** who takes part in the story now */
  readonly people: Map<number, Npc>;
  readonly trolls: Set<Npc>;
  /** how many arrows there are */
  arrows: number;
  /** seen every tick, for what comes of windows that no script waits for */
  watch(): void;
}
const runs = new WeakMap<Player, Run>();
/** The visit of who is in the copy of the city now. */
export function runOf(player: Player): Run | undefined { const run = runs.get(player); return run && run.place === player.instance ? run : undefined; }

/**
 * Brings the player into a copy of the ritual site, behind a screen that is black; undefined when all copies are taken. However they leave
 * it, by a lodestone or a portal, its arrows and windows go with it.
 */
export async function enterUm(player: Player, at: Tile): Promise<Run | undefined> {
  const { world } = player, { locs, npcs } = world, place = world.instances.enter(player, at, PORTAL);
  if (!place) return undefined;
  const run: Run = { place, people: new Map(), trolls: new Set(), arrows: 0, watch() {} };
  runs.set(player, run);
  const watch = () => {
    if (!world.online.includes(player)) return;
    if (player.instance !== place) { leave(player, run); return; }
    world.after(1, watch);
    run.watch();
  };
  world.after(1, watch);
  await arrived(player);
  for (const { id, ...tile } of SITE.gone) { const loc = locs.find(id, place.at(tile)); if (loc) locs.replace(loc, null); }
  const platform = locs.find(Loc.platform, place.at({ x: 1038, y: 1770, plane: 1 }));
  if (platform) locs.replace(platform, Loc.questPlatform);
  locs.add(place.at(SITE.wall));
  for (const spot of SPOTS) npcs.spawn(place.at(spot), player);
  return run;
}
function leave(player: Player, run: Run) {
  if (runs.get(player) === run) runs.delete(player);
  point(player, run, []);
  closePanel(player);
  if (siteOf(player).isOpen) siteOf(player).close();
}

/** Puts these people there, in place of those of the part before. */
export function cast(player: Player, run: Run, who: readonly Spawn[]) {
  for (const npc of run.people.values()) player.world.npcs.remove(npc);
  run.people.clear();
  for (const spawn of who) join(player, run, spawn);
}
export function join(player: Player, run: Run, spawn: Spawn) {
  const npc = player.world.npcs.spawn(run.place.at(spawn), player);
  run.people.set(spawn.id, npc);
  return npc;
}

/** Arrows at these tiles of the map, or at someone, and at nothing else. CAPTURE_VERIFIED (T1368): the numbers begin anew with each that is done. */
export function point(player: Player, run: Run, at: readonly (Tile | Npc)[]) {
  at.forEach((to, i) => (to instanceof Npc ? player.hint(i, to, { graphic: ARROW, height: 0 }) : player.hint(i, run.place.at(to), { graphic: ARROW })));
  for (let slot = at.length; slot < run.arrows; slot++) player.hint(slot, null);
  run.arrows = at.length;
}

const VOICES: Record<Exclude<Voice, "you" | "box">, number> = { seatedDeath: Person.seatedDeath, death: Person.death, rasial: Person.rasial, lupe: Person.lupe, sostratus: Person.sostratus, malignius: Person.malignius, ted: Person.ted };
/** Says page after page. Nobody turns to who speaks, as in the recording; a page with a shot cuts to it as it opens. */
export async function tell(player: Player, lines: readonly Line[]) {
  const { instance } = player;
  for (const [who, words, mood = "calm", shot] of lines) {
    const text = words.replace(NAME, player.name);
    if (shot && instance) look(player, shotIn(instance, SCENES[shot]));
    if (who === "box") await player.messageBox(text); else if (who === "you") await player.say(text, mood); else await player.talkTo(VOICES[who]).say(text, mood);
  }
}
export const voice = (player: Player, who: Exclude<Voice, "you" | "box">) => player.talkTo(VOICES[who]);

/** Makes the screen black, has `change` put everything where it is next, and leaves it black for who goes on from there. CAPTURE_VERIFIED: every break of this quest takes these three ticks. */
export async function goBlack(player: Player, change: () => void) {
  let goesOn = false;
  await player.uninterrupted(() => player.tidyAfter(async () => {
    fade(player, -7);
    await player.delay(2);
    change();
    await player.delay(1);
    goesOn = true;
  }, () => { if (!goesOn) endFade(player); }));
}
/** A cutscene between two such breaks, whose first words come with the light; and so do those after it. */
export async function scene(player: Player, change: () => void, play: () => Promise<void>, staging: Staging = {}) {
  await goBlack(player, change);
  await inScene(player, play, staging);
}
/** The same when the screen is black already. */
export const inScene = (player: Player, play: () => Promise<void>, staging: Staging = {}) => cutscene(player, play, { begins: "black", ends: "open", back: () => player.delay(1), ...staging });
