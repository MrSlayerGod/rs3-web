import { DIRECTIONS } from "../../../../../rs3-protocol/src/index.ts";
import type { Mood } from "../../../dialogue.ts";
import type { Npc } from "../../../npc.ts";
import type { Player } from "../../../player.ts";
import { cutscene, look, shotIn, tile, type Shot } from "../../cutscene.ts";
import { NURN_RISES, PRISONER_STANDS, REESE_WAITS } from "./cultists.ts";
import { Music, playBelow, PRISONER, put, putFoe, type Run } from "./run.ts";

// The three scenes tick by tick as recorded. Nobody in the first one can be clicked on: the cache has NPCs of their own for it.
const REESE = 9637, CAITLIN = 9638, KAYLE = 9639, ILONA = 9640;

/** Where the floors are, from the map; the heights of the recording are above them. */
const GROUND = [960, 2432];
type Point = readonly [x: number, y: number, height: number];
/** A shot on a floor of a copy. */
const shot = ({ place }: Run, plane: number, from: Point, to: Point): Shot => {
  const point = ([x, y, height]: Point) => tile(x, y, GROUND[plane], height);
  return shotIn(place, { place: point(from), target: point(to) });
};
const NORTH = 8192;
const says = (player: Player, npc: Npc, text: string, mood: Mood, animation?: number) => {
  if (animation !== undefined) npc.animate(animation);
  return player.talkTo(npc.type).say(text, mood); // by number: nobody turns to the player, who is not there
};

/** Where the player is put meanwhile. */
export const OUT_OF_SIGHT = { x: 3883, y: 5538, plane: 1 };
/** The pact goes by with its prisoner. The screen is black as it begins; `after` while it is at the end. */
export async function theyPassBy(player: Player, run: Run, after: () => void) {
  const { npcs } = player.world, person = (id: number, x: number, y: number) => put(player, run, { id, x, y, plane: 1, angle: NORTH });
  playBelow(player, Music.scene);
  await cutscene(player, async () => {
    const [reese, kayle, caitlin, ilona] = [person(REESE, 3877, 5532), person(KAYLE, 3876, 5532), person(CAITLIN, 3878, 5532), person(ILONA, 3877, 5533)];
    const goes = (npc: Npc, y: number) => { npc.goal = { x: npc.x, y, plane: npc.plane }; };
    look(player, shot(run, 1, [3876, 5546, 325], [3877, 5540, 300]));
    await player.tidyAfter(async () => {
      await player.delay(1);
      goes(ilona, 5541); goes(caitlin, 5540); goes(kayle, 5537);
      await player.delay(1);
      goes(reese, 5540);
      await player.delay(8);
      reese.face(kayle);
      await says(player, reese, "Keep up, Kayle! We are late as it is.", "stern", 22541);
      goes(kayle, 5539);
      await player.delay(2);
      kayle.face(reese);
      await says(player, kayle, "Reese, wait. Do we really have to do it like this? Can't we find something that is not a...", "worried", 22542);
      await says(player, reese, "We swore on our blood, Kayle. All three of us. There is no way back.", "stern", 22543);
      await says(player, kayle, "I know, but...", "worried", 22544);
      await says(player, caitlin, "Couldn't we have found anybody better than him?", "scornful", 22545);
      reese.face(caitlin);
      await says(player, reese, "It has to be the three of us! You have read what the book says!", "angry", 22546);
      await says(player, ilona, "I swore nothing at all! Let go of me, or...", "scared");
      await says(player, reese, "Silence!", "angry", 22547);
      reese.face(kayle);
      await says(player, reese, "Stay here, Kayle, and see that nobody comes after us.", "stern", 22548);
      reese.face(null);
      await says(player, reese, "And you walk. That way.", "stern", 22549);
      for (const npc of [caitlin, ilona]) goes(npc, 5544);
      await player.delay(1);
      goes(reese, 5544);
    }, () => { for (const npc of [reese, kayle, caitlin, ilona]) npcs.remove(npc); });
  }, { begins: "black", speed: 3, ticks: 3, after });
}

/** Reese waits downstairs. The screen is black as it begins; at the end the player has walked up to him. */
export async function reeseWaits(player: Player, run: Run) {
  playBelow(player, Music.scene);
  const reese = putFoe(player, run, REESE_WAITS), ilona = run.prisoner ??= put(player, run, { id: PRISONER, ...PRISONER_STANDS });
  reese.face(ilona); ilona.face(reese);
  await cutscene(player, async () => {
    look(player, shot(run, 0, [3872, 5535, 225], [3866, 5536, 100]));
    await player.delay(1);
    await says(player, reese, "It is ready to drink. But where are those two? We have to be complete for this.", "stern", 20077);
    await says(player, ilona, "Untie me!", "scared", 23320);
    await says(player, reese, "Quiet!", "angry", 20076);
    look(player, shot(run, 0, [3865, 5539, 225], [3860, 5544, 100]));
    for (let i = 0; i < 4; i++) { player.route = [SOUTH_EAST]; await player.delay(1); }
  }, { begins: "black", speed: 3, ends: "clear" });
  reese.face(null);
  return reese;
}
const SOUTH_EAST = DIRECTIONS.findIndex(([x, y]) => x === 1 && y === -1);

const TOMB = { x: 3865, y: 5524, plane: 0 }, SOUL = 2345;
export const Tomb = { whole: 48686, breaking: 48687, broken: 48688 } as const;
/** The tomb breaks, and who lies in it comes out. The screen is black as it begins. */
export async function tombBreaks(player: Player, run: Run): Promise<Npc> {
  const { place } = run, { locs } = player.world, tomb = place.at(TOMB), turn = (from: number, to: number) => { const loc = locs.find(from, tomb); return loc && locs.replace(loc, to); };
  let nurn: Npc | undefined;
  await cutscene(player, async () => {
    const above = shot(run, 0, [3866, 5545, 500], [3866, 5524, 175]), near = shot(run, 0, [3866, 5530, 275], [3866, 5524, 175]), back = shot(run, 0, [3866, 5536, 275], [3866, 5524, 175]);
    const middle = (x: number) => place.at({ x }).x * 2 + 1;
    player.send({ type: "projectile", id: SOUL, plane: 0, fromX: middle(3869), fromY: 5536 * 2 + 1, toX: middle(3866), toY: 5524 * 2 + 1, to: [], start: 0, end: 165, fromHeight: 0, toHeight: 0, angle: 127, progress: 0 });
    player.world.teleport(player, place.at({ x: 3868, y: 5536, plane: 0 })); // out of the camera's way
    look(player, above, near, GLIDE);
    await player.delay(6);
    player.sound(10021, { volume: 200 }); player.sound(9791, { volume: 200, delay: 40 });
    const breaking = turn(Tomb.whole, Tomb.breaking);
    if (breaking) locs.animate(breaking, 12897);
    await player.delay(5);
    player.sound(57793, { volume: 200, rate: 300 }); player.sound(58866, { volume: 240, rate: 280, delay: 80 });
    turn(Tomb.breaking, Tomb.broken);
    nurn = putFoe(player, run, { id: NURN_RISES, x: 3866, y: 5525, plane: 0, angle: NORTH });
    nurn.graphic(7929);
    nurn.animate(35519);
    if (run.prisoner) { player.turnTo(run.prisoner); run.prisoner.turnTo(player); }
    await player.delay(5);
    nurn.goal = place.at({ x: 3866, y: 5529, plane: 0 });
    await player.delay(1);
    look(player, near, back, GLIDE);
    await player.delay(6);
    nurn.shout("Free...");
    await player.delay(3);
  }, { begins: "black", after: () => { player.world.teleport(player, place.at({ x: 3866, y: 5534, plane: 0 })); player.turnTo(nurn!); } });
  return nurn!;
}
/** As recorded; 232 there is at once, as anything from 100 on. */
const GLIDE = { place: 10, target: 10, accel: 10 };
