/**
 * Plays a capture of the live game back through our own client: the same packets, tick by tick, as if our server sent
 * them. This shows what the client still gets wrong, and needs no server code for what it shows.
 *
 *   node tools/replay-capture.ts <transcript.txt> [--port 8300] [--from 0] [--to 99999] [--speed 1] [--pause]
 *
 * Everything before --from is sent at once, without what only lasts a moment. --pause then stops there. In the
 * browser's console or over HTTP: /replay?tick=150 jumps on to a tick (reload the page to go back), /replay?speed=0 pauses,
 * /replay says which tick it is at. What the viewer does is ignored, except that clicking changes nothing.
 * Build the client first (npm run client:build). The capture is account data: it stays on this machine.
 */
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../cache-service/src/pin.ts";
import { serveGroups } from "../cache-service/src/serveGroups.ts";
import { GroupStore } from "../cache-service/src/store.ts";
import { Index, MapSquareFile, mapSquareGroup } from "../packages/rs3-formats/src/archive.ts";
import { defaultLook } from "../packages/rs3-formats/src/playerDesign.ts";
import { decodeNxtTiles } from "../packages/rs3-formats/src/tiles.ts";
import { readCapture, type CameraPacket } from "../packages/rs3-captures/src/packets.ts";
import { PROTOCOL_VERSION, type ServerPacket } from "../packages/rs3-protocol/src/index.ts";
import { computeHeights, groundHeight } from "../packages/rs3-render/src/heights.ts";
import { leaning } from "../packages/rs3-server/src/content/cutscene.ts";
import { startNetwork } from "../packages/rs3-server/src/network.ts";
import type { Session } from "../packages/rs3-server/src/world.ts";
import { source } from "./ui/cache.ts";

const TICK_MS = 600;
/** These only last a moment: no use when catching up. */
const MOMENTS = new Set<ServerPacket["type"]>(["animate", "say", "graphic", "hit", "bar", "map_graphic", "projectile", "animate_loc", "sound", "message"]);

const [file, ...rest] = process.argv.slice(2);
if (!file) { console.error("Usage: node tools/replay-capture.ts <transcript.txt> [--port n] [--from tick] [--to tick] [--speed n] [--pause]"); process.exit(1); }
const option = (name: string, otherwise: number) => { const at = rest.indexOf(`--${name}`); return at < 0 ? otherwise : Number(rest[at + 1]); };
const from = option("from", 0), to = option("to", Infinity);
let speed = rest.includes("--pause") ? 0 : option("speed", 1);

const root = path.resolve(import.meta.dirname, "..");
const { me, ticks, skipped } = readCapture(fs.readFileSync(file, "utf8"));
console.log(`${ticks.length} ticks. Not shown: ${[...skipped].map(([name, count]) => `${name} ×${count}`).join(", ")}`);

/**
 * The capture does not say how the player looks (docs/formats/captures.md §6): a plain body, with what the packets put
 * in the container of worn items.
 */
const WORN = 94, { female, slots, colours } = defaultLook();
const worn: number[] = slots.map(() => -1);
const look = (): ServerPacket => ({
  type: "look", index: me, name: "You", combatLevel: 3, female, kits: slots.map((slot) => (slot && "kit" in slot ? slot.kit : -1)),
  colours: [colours.hair, colours.body, colours.legs, colours.feet, colours.skin], worn: [...worn],
});
function withLook(packet: ServerPacket): ServerPacket[] {
  if (packet.type !== "items" || packet.container !== WORN) return [packet];
  if (packet.reset) worn.fill(-1);
  for (const { slot, item } of packet.slots) if (slot < worn.length) worn[slot] = item;
  return [packet, look()];
}
for (const tick of ticks) tick.server = tick.server.flatMap(withLook);

/** The camera by tile needs the ground there, which is in the cache and not in a capture. */
const squares = new Map<number, ReturnType<typeof computeHeights>>();
async function above(point: CameraPacket["place"]["to"], plane: number) {
  const square = mapSquareGroup(point.x >> 15, point.y >> 15);
  if (!squares.has(square)) squares.set(square, computeHeights(decodeNxtTiles((await source.groupFiles(Index.MapSquares, square)).get(MapSquareFile.TilesNxt)!, PINNED_CACHE.build.major)));
  return { ...point, height: point.height + Math.round(groundHeight(squares.get(square)!, plane, point.x & 32767, point.y & 32767)) };
}
for (const tick of ticks) for (const { plane, camera } of tick.onGround) {
  const shot = async (end: "from" | "to") => leaning({ place: await above(camera.place[end], plane), target: await above(camera.target[end], plane) });
  const from = await shot("from"), to = await shot("to");
  tick.server.push({ ...camera, place: { ...camera.place, from: from.place, to: to.place }, target: { ...camera.target, from: from.target, to: to.target } });
}

/** One viewer, with how far it is. */
interface Viewer { session: Session; at: number; wait: number }
const viewers = new Map<Session, Viewer>();
function advance(v: Viewer, until: number, catchingUp: boolean) {
  for (; v.at < ticks.length && ticks[v.at].tick <= Math.min(until, to); v.at++) for (const p of ticks[v.at].server) if (!catchingUp || !MOMENTS.has(p.type)) v.session.send(p);
}

const store = new GroupStore(process.env.RS3_CACHE_DIR ?? path.join(root, ".local/cache")), serveCache = serveGroups(store);
const { port } = await startNetwork({
  enter(_name, session) {
    const v = { session, at: 0, wait: TICK_MS };
    viewers.set(session, v);
    session.send({ type: "welcome", protocol: PROTOCOL_VERSION, index: me, tickMs: TICK_MS });
    advance(v, from, true);
  },
  leave(session) { viewers.delete(session); },
  receive() {},
}, {
  port: option("port", 8300), hosts: ["127.0.0.1"], login: "anyone", clientDir: process.env.RS3_CLIENT_DIR ?? path.join(root, "dist/rs3-client"), cacheId: PINNED_CACHE.id,
  async serveCache(req, res) {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname !== "/replay") return serveCache(req, res);
    if (url.searchParams.has("speed")) speed = Number(url.searchParams.get("speed"));
    if (url.searchParams.has("tick")) for (const v of viewers.values()) advance(v, Number(url.searchParams.get("tick")), true);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ speed, at: [...viewers.values()].map((v) => ticks[Math.min(v.at, ticks.length) - 1]?.tick ?? -1) }));
    return true;
  },
});
let last = performance.now();
setInterval(() => {
  const now = performance.now(), passed = (now - last) * speed;
  last = now;
  for (const v of viewers.values()) for (v.wait -= passed; v.wait <= 0; v.wait += TICK_MS) if (v.at < ticks.length) advance(v, ticks[v.at].tick, false);
}, 50);
console.log(`Replay at http://localhost:${port}/`);
