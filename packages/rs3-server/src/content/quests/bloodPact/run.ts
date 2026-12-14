import { distance, type Tile } from "../../../actor.ts";
import type { Instance } from "../../../instances.ts";
import type { Npc, Spawn } from "../../../npc.ts";
import type { Player } from "../../../player.ts";
import { endFade, fade } from "../../cutscene.ts";

/** Values of varbit 10826 [C], each with what has just happened. */
export const Stage = { begun: 10, inside: 12, shot: 15, alone: 20, kayle: 25, kayleGone: 30, caitlin: 35, gates: 36, caitlinGone: 40, reese: 41, reeseDown: 45, reeseGone: 48, nurnGone: 50, outside: 55 } as const;

/** Xenia as she comes in, and as she is once she was hit; those who are tied up. */
export const XENIA = 9634, XENIA_HURT = 9636, PRISONER = 9630;
/** Both in the graveyard, where the map's own NPCs show them to who is at the right stage [C]. */
export const XENIA_OUTSIDE = 9633, ILONA_OUTSIDE = 9632;
/** Beside the stairs in the graveyard [C]. */
export const ENTRANCE: Tile = { x: 3246, y: 3198, plane: 0 };
export const Music = { pact: 2329, scene: 2395, graveyard: 37355 } as const;
/** The catacombs, upper and lower, with every copy of them. */
const CATACOMBS = { from: { x: 60 << 6, y: 86 << 6 }, to: { x: (63 << 6) - 1, y: (88 << 6) - 1 } };
const inCatacombs = (player: Player) => { const { x, y } = player.instance?.home(player) ?? player, { from, to } = CATACOMBS; return x >= from.x && x <= to.x && y >= from.y && y <= to.y; };
/** A song of the catacombs, which ends with them: there are ways out that know nothing of it, such as a lodestone or death. */
export const playBelow = (player: Player, song: number) => player.musicHere(song, () => inCatacombs(player));

/** One visit to the catacombs. How far the player is stands in the quest's variable only, so a visit can end at any moment: the next one is arranged by that. */
export interface Run {
  readonly place: Instance;
  /** who is to be beaten, or has been and waits */
  readonly foes: Set<Npc>;
  xenia: Npc | null;
  prisoner: Npc | null;
}
const runs = new WeakMap<Player, Run>();
export function begin(player: Player, place: Instance): Run {
  const run: Run = { place, foes: new Set(), xenia: null, prisoner: null };
  runs.set(player, run);
  return run;
}
/** The visit of who is in the catacombs of the quest now. */
export function runOf(player: Player): Run | undefined { const run = runs.get(player); return run && run.place === player.instance ? run : undefined; }

export const put = (player: Player, { place }: Run, spawn: Spawn) => player.world.npcs.spawn(place.at(spawn), player);
export function putFoe(player: Player, run: Run, spawn: Spawn) { const npc = put(player, run, spawn); run.foes.add(npc); return npc; }

/** What is not possible yet [wiki]: in red, and in a box. */
export async function refuse(player: Player, text: string) {
  player.message(`<col=EB2F2F>${text}`);
  await player.messageBox(text);
}

/** Does something while the screen is black. Nothing can come in between. */
export async function behindBlack(player: Player, there: () => void, { speed = 3, ticks = 3 } = {}) {
  await player.uninterrupted(() => player.tidyAfter(async () => {
    fade(player, -speed);
    await player.delay(ticks);
    there();
    await player.delay(1); // who was removed is seen for a moment yet
    fade(player, speed);
    await player.delay(1);
  }, () => endFade(player)));
}

/** For who gets something again: what of it waits at the entrance since they left the catacombs goes, or there would be two. */
export function recall(player: Player, ids: readonly number[]) {
  const { groundItems } = player.world;
  for (const item of groundItems.all) if (ids.includes(item.id) && distance(item, ENTRANCE) === 0 && groundItems.find(item.id, item, player) === item) groundItems.remove(item);
}

/** How long what the cultists leave behind lies there: longer than other things, as nobody else can take it. */
const STAYS = 3000, BEAM = 4419;
export type Loot = readonly [item: number, amount: number, tile: Tile];
/** Puts things down for the player, each under a golden beam until it is taken [C]. */
export function leave(player: Player, { place }: Run, loot: readonly Loot[]) {
  const { world } = player, { groundItems, data } = world;
  for (const [id, amount, home] of loot) {
    const tile = place.at(home);
    groundItems.drop({ id, amount }, tile, player, STAYS);
    player.graphicAt(BEAM, tile);
    player.message(`<col=F59700>A golden beam marks what is yours: ${amount} x ${data.item(id)?.name}.`);
    const watch = () => {
      if (player.instance !== place) return;
      if (loot.some(([item, , at]) => at === home && groundItems.find(item, tile, player))) world.after(1, watch); else player.graphicAt(-1, tile);
    };
    world.after(1, watch);
  }
}
