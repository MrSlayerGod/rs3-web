import type { Content } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import type { Player } from "../../player.ts";
import { repeat } from "../../repeat.ts";
import { rollLoot, take, type LootTable } from "./loot.ts";

const GEODES = new Map(definitions<LootTable & { item: number }>("wiki/geodes").map((geode) => [geode.item, geode]));
/** DOCUMENTED: wiki "Sedimentary geode" revision 37258373: one by one as fast as one clicks, or all kinds, one every two ticks. */
const ALL_EVERY = 2;

/** Opening the geodes that come out of rocks. A geode stays when what is in it has no room. */
export function geodes(game: Content) {
  game.onItem([...GEODES.keys()], "Open", (player, { id }) => { open(player, id); });
  game.onItem([...GEODES.keys()], "Open-all", async (player) => {
    const next = () => player.backpack.items.find(({ id }) => GEODES.has(id))?.id;
    await repeat(player, { first: 1, every: ALL_EVERY, ready: () => next() !== undefined, act: () => open(player, next()!) });
  });
}
const open = (player: Player, geode: number) => take(player, rollLoot(GEODES.get(geode)!, player.world.random)) && player.backpack.remove(geode);
