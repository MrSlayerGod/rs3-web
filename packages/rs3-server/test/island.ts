// A world with the game's own data on the tutorial island, for tests (skipped without the local mirror).
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { WalkRegions } from "../../rs3-collision/src/walkRegions.ts";
import { NO_CHILD, serverPackets, type ServerPacket, type GamePacket } from "../../rs3-protocol/src/index.ts";
import type { Tile } from "../src/actor.ts";
import { component, type ComponentName } from "../src/components.ts";
import { Content } from "../src/content.ts";
import { standard } from "../src/content/standard.ts";
import { gameData } from "../src/gameData.ts";
import { World, type Session, type WorldOptions } from "../src/world.ts";

const cacheDir = path.resolve(import.meta.dirname, "../../../.local/cache");
export const { opcodes } = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../data/rs3/cs2-opcodes-952.json"), "utf8"));
export const options = { skip: !fs.existsSync(path.join(cacheDir, String(PINNED_CACHE.id), "255/255.dat")) && "no local mirror" };
/** A tile inside the house, with nothing around. */
export const HERE: Tile = { x: 3797, y: 4254, plane: 0 };

export async function island(write: (game: Content) => void = () => {}, o: Omit<WorldOptions, "data" | "content"> = {}) {
  const ground = new WalkRegions(new GroupStore(cacheDir)), content = new Content();
  for (const { x, y } of [HERE, MINE]) await ground.loadAround(x, y);
  standard(content);
  write(content);
  const world = new World(ground, { data: gameData(cacheDir, opcodes), content, start: HERE, ...o });
  /** Runs ticks, and before and between them the scripts. */
  const tick = async (ticks = 1) => { await new Promise((r) => setImmediate(r)); for (let i = 0; i < ticks; i++) { world.tick(); await new Promise((r) => setImmediate(r)); } };
  const join = async (name: string, at: Tile = HERE) => {
    const got: ServerPacket[] = [], /** whether the world around them is there at once, as in a fast browser */ client = { loads: true };
    const session: Session = { send: (p) => { serverPackets.encode(p); got.push(p); if (client.loads) arrives(world, session, p); }, replaced() {}, refuse() {}, loggedOut() {} };
    world.enter(name, session);
    await tick();
    const player = world.online.find((p) => p.name === name)!;
    if (at !== HERE) player.moveTo(at);
    await tick();
    const send = async (packet: GamePacket) => { world.receive(session, packet); await tick(); };
    return {
      player, session, send, client,
      /** what came since the last call */
      news: () => got.splice(0),
      click: (on: ComponentName, o: { child?: number; item?: number; option?: number } = {}) => send({ type: "if_button", component: component(on), child: o.child ?? NO_CHILD, item: o.item ?? -1, option: o.option ?? 1 }),
      resume: (on: ComponentName) => send({ type: "resume", component: component(on), child: NO_CHILD }),
    };
  };
  return { world, content, tick, join };
}
/** Says what a client says once it shows the place that the player was put on. */
export const arrives = (world: World, session: Session, p: ServerPacket) => { if (p.type === "place") world.receive(session, { ...p, type: "arrived" }); };
/** Beside the rats in the mine. */
export const MINE: Tile = { x: 3682, y: 4324, plane: 0 };
export const of = <T extends ServerPacket["type"]>(packets: ServerPacket[], type: T) => packets.filter((p): p is Extract<ServerPacket, { type: T }> => p.type === type);
