import fs from "node:fs";

/** What "Examine" says of things, by id; the cache has these texts for a few items only. */
export interface Examines { npcs: Record<string, string>; items: Record<string, string>; locs: Record<string, string> }
export const NO_EXAMINES: Examines = { npcs: {}, items: {}, locs: {} };

/** From the wiki (docs/SOURCES.md). Where the file was left out things say their name. */
export const examinesFrom = (file: string) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as Examines : NO_EXAMINES);
