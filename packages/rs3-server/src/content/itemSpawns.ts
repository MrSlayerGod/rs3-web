import type { Content } from "../content.ts";
import { definitions } from "../definitions.ts";
import type { ItemSpawn } from "../groundItems.ts";

/** What lies about in the world for anyone to take. For what is only there during a quest, its file has `game.itemSpawn` with a `when`. */
export function itemSpawns(game: Content) { for (const spawn of definitions<ItemSpawn>("wiki/item-spawns")) game.itemSpawn(spawn); }
