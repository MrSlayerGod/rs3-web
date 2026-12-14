import type { Player } from "../../../player.ts";
import type { Quest } from "../../../quests.ts";
import { endFade, fade, look } from "../../cutscene.ts";
import { film } from "../../film.ts";
import { setActive } from "../../questBook.ts";
import { OFFICE, Person, PORTAL } from "./places.ts";
import { arrived, goBlack, Music, tell } from "./run.ts";
import { SWORD } from "./shots.ts";
import { Stage } from "./stages.ts";
import { OFFICE_WORDS, SWORD_SPEAKS } from "./words.ts";

const Sword = { strikes: 21660, sound: { id: 56637, volume: 220 } }, FALLS = 17991;
/** The mark of a blow that takes everything, and the share of all life points that comes back in a tick. */
const DEADLY = 419, MENDS = 10;
const FILM = 2, NORTH = 8192, GROUND_OBJECT = 10;

/** The sword comes out of the portal and kills them. CAPTURE_VERIFIED: T866 to T885. Ends with the screen black. */
export async function swordComes(player: Player, quest: Quest) {
  const { world } = player;
  quest.advance(player, Stage.sword);
  await tell(player, SWORD_SPEAKS);
  await player.uninterrupted(() => player.tidyAfter(async () => {
    player.sound(Sword.sound.id, Sword.sound);
    world.npcs.nearest(Person.sword, player)?.animate(Sword.strikes);
    look(player, SWORD);
    await player.delay(1);
    player.animate(FALLS);
    player.hit(DEADLY, player.lifePoints); // only the mark: they keep what they have (T880, T888)
    await player.delay(3);
    quest.advance(player, Stage.struck);
  }, () => player.cameraReturns()));
}
/** In the office whoever was hurt before gets well. CAPTURE_VERIFIED: 100 a tick from 338 to 1000, T888 to T894. */
function mend(player: Player) {
  const { world } = player, most = player.maxLifePoints;
  player.setLifePoints(player.lifePoints + Math.ceil(most / MENDS));
  if (player.lifePoints < most) world.after(1, () => { if (world.online.includes(player) && player.lifePoints > 0) mend(player); });
}

/** In Death's office, a copy of it, and the film of the way to the city after that. CAPTURE_VERIFIED: T885 to T1050. False when all copies are taken. Ends with the screen black. */
export async function inOffice(player: Player, quest: Quest): Promise<boolean> {
  const { world } = player, { locs, npcs } = world;
  let isThere = false, goesOn = false;
  await goBlack(player, () => {
    const copy = world.instances.enter(player, OFFICE.player, PORTAL);
    if (!copy) return;
    isThere = true;
    player.animate(-1);
    player.turnTo(NORTH);
    npcs.spawn(copy.at(OFFICE.death), player);
  });
  if (!isThere) { endFade(player); return false; }
  mend(player);
  await player.uninterrupted(() => player.tidyAfter(async () => {
    const copy = player.instance!;
    await arrived(player);
    for (const { id, ...at } of OFFICE.locs) {
      const there = copy.at(at), loc = world.ground.map.near(there.x, there.y, there.plane, 0).find(({ type, x, y }) => type === GROUND_OBJECT && x === there.x && y === there.y);
      if (loc) locs.replace(loc, id);
    }
    fade(player, 7);
    await player.delay(1);
    await tell(player, OFFICE_WORDS);
    quest.advance(player, Stage.told);
    goesOn = true;
  }, () => { if (!goesOn) endFade(player); }));
  return true;
}
/** The film, for who has heard what Death says, and the black after it. */
export async function toTheCity(player: Player, quest: Quest) {
  setActive(player, quest.config);
  player.music(Music.death, 150);
  const playing = film(player, FILM);
  endFade(player); // it covers everything now
  await playing;
  fade(player, -3, { force: true });
  quest.advance(player, Stage.inUm);
}
