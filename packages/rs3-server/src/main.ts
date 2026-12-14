import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { serveGroups, WHOLE_INDEXES } from "../../../cache-service/src/serveGroups.ts";
import { NeedsFilesError } from "../../../cache-service/src/snapshot.ts";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { WalkRegions } from "../../rs3-collision/src/walkRegions.ts";
import { Index } from "../../rs3-formats/src/archive.ts";
import { accountsIn } from "./accounts.ts";
import { keepBackups } from "./backups.ts";
import { startClock } from "./clock.ts";
import { allContent } from "./content/index.ts";
import { DEFAULT_PORT } from "./defaultPort.ts";
import { examinesFrom } from "./examines.ts";
import { gameData, NEEDED } from "./gameData.ts";
import { homeNetwork, outgoingAddress } from "./homeNetwork.ts";
import { Logins } from "./logins.ts";
import { startNetwork } from "./network.ts";
import { monstersFrom } from "./npcStats.ts";
import { holderOf, takenMessage } from "./portTaken.ts";
import { hasOlder, savesIn, VERSION } from "./saves.ts";
import { readSpawns } from "./spawns.ts";
import { SPAWN, TICK_MS, World } from "./world.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const cacheDir = process.env.RS3_CACHE_DIR ?? path.join(root, ".local/cache"), dataDir = path.join(root, "data/rs3");
const clientDir = process.env.RS3_CLIENT_DIR ?? path.join(root, "dist/rs3-client"), opcodes = path.join(clientDir, "cs2-opcodes.json");
// `npm run home` opens the game to the home network; otherwise only this computer can reach it
const home = process.argv.includes("--home") ? await findHome() : null;
async function findHome() {
  try { return homeNetwork(os.networkInterfaces(), await outgoingAddress(), process.env.RS3_HOME_ADDRESS); }
  catch (e) { console.error(`[server] ${(e as Error).message}`); process.exit(1); }
}
const otherPlayers = process.env.RS3_PLAYERS_DIR, playersDir = otherPlayers ?? path.join(root, ".local/players"), accountsDir = otherPlayers ? `${otherPlayers}-accounts` : path.join(root, ".local/accounts");
const saves = savesIn(playersDir), accounts = accountsIn(accountsDir);
const store = new GroupStore(cacheDir);
// what a RuneScape of another day lacks is downloaded, which can take a while: says so now and then
let told = 0;
const telling = setInterval(() => { const { remoteFetches, remoteBytes } = store.stats; if (remoteFetches !== told) console.log(`[cache] ${(told = remoteFetches).toLocaleString("en")} files downloaded, ${(remoteBytes / 1e6).toFixed(1)} MB`); }, 5000);
/** Also when the archive they come from is away or the computer is not online: that is no fault of the program, and needs no stack. */
const lack = (e: Error): never => { console.error(e instanceof NeedsFilesError ? `[cache] ${e.message}` : `[cache] The game's files are not all here: ${e.message}\nStart again later: it goes on from there.`); process.exit(1); };
const [lacking] = await store.mirror([...new Set([...NEEDED.indexes, ...WHOLE_INDEXES])], NEEDED.groups).catch(lack);
if (lacking) lack(new Error(lacking));
const regions = new WalkRegions(store);
await regions.loadAround(SPAWN.x, SPAWN.y).catch(lack);
const world = new World(regions, {
  data: gameData(cacheDir, fs.existsSync(opcodes) ? JSON.parse(fs.readFileSync(opcodes, "utf8")) : [], (id) => void store.getGroup(Index.Models, id).catch((e: Error) => console.warn(`[cache] the head ${id}: ${e.message}`))), content: allContent({ skipCreation: process.env.RS3_SPAWN !== undefined }), npcs: readSpawns(dataDir),
  monsters: monstersFrom(path.join(dataDir, "wiki/npc-life-points.json")), examines: examinesFrom(path.join(dataDir, "wiki/examines.json")),
  // a name with a password is taken, also before its character was saved for the first time
  saves: { ...saves, names: () => [...saves.names(), ...accounts.names().map((account) => ({ account, name: account }))] },
});
const serveCache = serveGroups(store);
await serveCache.prepare().catch(lack);
clearInterval(telling);
const wanted = Number(process.env.RS3_PORT ?? DEFAULT_PORT);
const { port } = await startNetwork(world, {
  port: wanted,
  hosts: ["127.0.0.1", ...home ? [home.address] : []],
  hostNames: home ? [os.hostname(), `${os.hostname()}.local`, ...process.env.RS3_HOST_NAMES?.split(",") ?? []] : [],
  admits: home?.includes,
  clientDir, cacheId: PINNED_CACHE.id,
  login: new Logins(accounts, () => world.characters()),
  serveCache,
}).catch((e: NodeJS.ErrnoException) => {
  if (e.code !== "EADDRINUSE") throw e;
  console.error(takenMessage(wanted, holderOf(wanted)));
  process.exit(1);
});
// only now that the game is ours to run, and before the first tick lets anyone in: a start that fails must not use up the copy of the day
if (!otherPlayers) keepBackups([playersDir, accountsDir], path.join(root, ".local/backups"), hasOlder(playersDir) ? `before-version-${VERSION}` : undefined); // not those of tests
startClock(TICK_MS, () => world.tick());

let stopping = false;
/** Saves everybody, once, whatever ends the server. */
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  world.saveAll();
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const) process.on(signal, () => stop(0));
for (const fault of ["uncaughtException", "unhandledRejection"] as const) process.on(fault, (e) => { console.error(`[server] ${fault}:`, e); stop(1); });

if (home) console.log(`[server] on this computer:       http://localhost:${port}/
[server] on the other computer:  http://${home.address}:${port}/     (type http:// too)
[server] or, if your router knows the name:  http://${os.hostname().toLowerCase()}:${port}/`);
else console.log(`[server] play at http://localhost:${port}/`);
console.log("[server] Ctrl+C saves and stops.");
