// `npm start`: builds the client, then starts the game server, which also serves the game's cache to the client. `npm run home` opens it to the home network too.
import { buildClient } from "./build-client.mjs";
import { DEFAULT_PORT } from "../packages/rs3-server/src/defaultPort.ts";
import { holderOf, isTaken, takenMessage } from "../packages/rs3-server/src/portTaken.ts";

// before anything is written: a game that still runs serves the page from the folder that is built here
const port = Number(process.env.RS3_PORT ?? DEFAULT_PORT);
if (port && await isTaken(port)) { console.error(takenMessage(port, holderOf(port))); process.exit(1); }
await buildClient();
await import("../packages/rs3-server/src/main.ts");
