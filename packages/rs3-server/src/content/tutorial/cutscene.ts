import type { Player } from "../../player.ts";
import { cutscene, look, SILENCE, type Shot } from "../cutscene.ts";
import { Person } from "./ids.ts";
import { arrangeWindows, unlockWindows } from "./progress.ts";
import type { Texts } from "./texts.ts";

const ISLAND_MUSIC = { id: 33928, volume: 140 }, ROAR = 16469;
const TAKE_COVER = 33507, FLY = 20314;
/** First over the village, then slowly back and down to the chickens. */
const VILLAGE: Shot = { place: { x: 1958144, y: 2173184, height: 9500 }, target: { x: 1964800, y: 2172160, height: 7800 } };
const CHICKENS: Shot = { place: { x: 1949952, y: 2171136, height: 9500 }, target: { x: 1964800, y: 2168064, height: 8200 } };
const SPEED = { place: 26, target: 197 };

/** The dragon flies over the island. Afterwards all windows are there. */
export async function dragonFliesOver(player: Player, texts: Texts) {
  const { world } = player;
  player.music(SILENCE);
  await cutscene(player, async () => {
    look(player, VILLAGE);
    player.animate(TAKE_COVER);
    player.sound(ROAR, { delay: 50 });
    await player.delay(2);

    const dragon = world.npcs.spawn({ id: Person.dragon, x: 3845, y: 4239, plane: 0, angle: 4096 }, player);
    await player.tidyAfter(async () => {
      dragon.animate(FLY);
      await player.delay(4);
      for (const npc of world.npcs.all) if (npc.type === Person.chicken && player.sees(npc)) player.send({ type: "say", who: npc.who, text: texts.shout });
      await player.delay(6);
      look(player, VILLAGE, CHICKENS, SPEED);
      await player.delay(9);
    }, () => world.npcs.remove(dragon));
  }, { windows: () => {
    player.animate(-1);
    player.music(ISLAND_MUSIC.id, ISLAND_MUSIC.volume);
    unlockWindows(player);
    arrangeWindows(player);
  } });
}
