import type { Tile } from "../../../actor.ts";
import type { Player } from "../../../player.ts";
import { cutscene, endFade, fade, leaning, look, PLAYER_VIEW, shotIn, tile } from "../../cutscene.ts";

export const GHOST = 457;
/** Beside its coffin, looking south [C: T457]. */
export const GHOST_STANDS = { x: 3248, y: 3194, plane: 0, angle: 0 };
/** The closed coffin of the map, the open one, and that with the skull in it, which varbit 10790 shows instead of the open one [C]. */
export const COFFIN = 89480, OPEN_COFFIN = 89483, WITH_SKULL = 89485;
/** The south-west corner of the one in Lumbridge, and who stands at it [C]. */
export const COFFIN_AT = { x: 3250, y: 3192, plane: 0 }, AT_COFFIN = { x: 3249, y: 3193, plane: 0 };

/** The cache's `restless_ghost_vanish`, and the ghost as it flies. */
const VANISH = 4018;
export const FLYING = 668;
const Sounds = { skull: 31725, vanish: 26562 };
/** Looks after it as it flies over them. */
const DUCKS = 20643;
/** Where the player is meanwhile: before the ghost, and in the swamp below the camera. */
const WATCHES = { x: 3248, y: 3192, plane: 0 }, BELOW = { x: 3247, y: 3153, plane: 0 };
/** To the south, over the fence, and then out over the sea. It is still on its way when the screen goes black. */
const RISES = { to: { x: 3248, y: 3164, plane: 0 }, how: { id: FLYING, start: 0, end: 640, angle: 10, progress: 0, fromHeight: 37, toHeight: 12 } };
const GOES = { to: { x: 3210, y: 3136, plane: 0 }, how: { id: FLYING, start: 0, end: 592, angle: 30, progress: 0, fromHeight: 12, toHeight: 25 } };
/** Both shots; the grounds are from the map. UNRESOLVED: how much is seen from top to bottom; here as much as the player always sees. */
const GRAVE = leaning({ place: tile(3254, 3193, 624, 900), target: tile(3249, 3193, 960, 50), view: PLAYER_VIEW });
const SEA = leaning({ place: tile(3247, 3153, -280, 900), target: tile(3200, 3136, -16, 25), view: PLAYER_VIEW });

/**
 * The ghost says its thanks and goes, in a copy of the graveyard, so nobody else sees any of it. CAPTURE_VERIFIED: R13 T554 to T605,
 * each step in its tick; there the sky was another one too, which no packet of ours can do. `back` is done at T601, with the player at the coffin
 * again and the screen still black. False when all copies are taken. Who leaves in the middle is at the coffin.
 */
export async function ghostMovesOn(player: Player, closes: () => void, back: () => void): Promise<boolean> {
  const { world } = player, { npcs, locs } = world;
  return player.uninterrupted(() => player.tidyAfter(async () => {
    player.sound(Sounds.skull);
    fade(player, -7);
    await player.delay(3);
    const from = world.now, copy = world.instances.enter(player, WATCHES, AT_COFFIN);
    if (!copy) return false;
    /** Goes on so many ticks after the copy was there, however long its map took. */
    const at = async (ticks: number) => { if (world.now < from + ticks) await player.delay(from + ticks - world.now); };
    const there = <T extends Tile>(to: T) => copy.at(to);
    await cutscene(player, async () => {
      const ghost = npcs.spawn({ id: GHOST, ...there(GHOST_STANDS) }, player);
      player.turnTo(ghost);
      await player.until(() => world.ground.ready(player.x, player.y));
      const coffin = locs.find(COFFIN, there(COFFIN_AT));
      if (coffin) locs.replace(coffin, WITH_SKULL);
      await at(3); look(player, shotIn(copy, GRAVE));
      await at(8); fade(player, 3);
      await at(13); await player.talkTo(ghost).say("At last, I can sleep!<br>Thank you, my friend.", "happy");
      ghost.animate(VANISH);
      player.sound(Sounds.vanish);
      await player.delay(1);
      world.projectile(ghost, there(RISES.to), RISES.how);
      player.animate(DUCKS);
      await player.delay(3);
      player.animate(-1);
      fade(player, -3);
      await player.delay(3);
      world.teleport(player, there(BELOW));
      npcs.remove(ghost);
      look(player, shotIn(copy, SEA));
      fade(player, 3);
      await player.delay(3);
      world.projectile(player, there(GOES.to), GOES.how);
      await player.delay(5);
    }, {
      begins: "dark", speed: 3, ticks: 3, after: () => world.teleport(player, AT_COFFIN),
      async back() {
        await player.delay(1); closes();
        await player.delay(6); back();
        await player.delay(1);
      },
    });
    return true;
  }, () => endFade(player)));
}
