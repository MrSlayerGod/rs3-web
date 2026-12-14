import fs from "node:fs";
import path from "node:path";
import { tenths } from "../../rs3-mechanics/src/maths.ts";
import { fileName, writeSafely } from "./files.ts";
import type { SavedPlayer } from "./player.ts";

/** Goes up whenever something new is saved: a server from before would drop what it does not know, so it must refuse to load it. */
export const VERSION = 4;

/**
 * Keeps players between visits, one file each. Several are saved all or none, also if the computer goes off in between.
 * When `save` throws some may not be written yet: give all of them again with the next.
 */
export interface Saves { load(account: string): SavedPlayer | null; save(...players: SavedPlayer[]): void; /** the accounts and names of all characters */ names(): { account: string; name: string }[] }

/** Version 3 had nothing with Death, in the overflow or on offer in a trade, and nothing else was different. */
const fromVersion3 = (player: SavedPlayer) => player;
/** Version 2 had experience in points, also parts of them, and no boosts or effects. */
type Version2 = Omit<SavedPlayer, "skills" | "effects"> & { xp: Record<string, number> };
function fromVersion2({ xp, ...player }: Version2): SavedPlayer {
  return { ...player, skills: { xp: Object.fromEntries(Object.entries(xp).map(([skill, points]) => [skill, tenths(points)])), shifts: {} }, effects: [] };
}
/** Version 1 had no client variables. */
const fromVersion1 = (player: Version2): Version2 => ({ ...player, varcs: {} });

const isSave = /^player-(.*)\.json$/;
/** Whether a version before this one wrote any of the files: from the next save on it can't read them any more. */
export function hasOlder(dir: string) {
  return fs.readdirSync(dir).some((file) => { try { return isSave.test(file) && JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")).version < VERSION; } catch { return false; } });
}

export function savesIn(dir: string): Saves {
  fs.mkdirSync(dir, { recursive: true });
  const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8")) as { version: number; player: SavedPlayer | Version2 };
  const fileOf = (name: string) => path.join(dir, `player-${fileName(name)}.json`);
  /** What is to be in which file, as long as more than one is being written: who starts with one there writes them first. */
  const journal = path.join(dir, "together.json"), finish = () => fs.rmSync(journal, { force: true });
  if (fs.existsSync(journal)) {
    for (const [file, text] of Object.entries(JSON.parse(fs.readFileSync(journal, "utf8")) as Record<string, string>)) writeSafely(path.join(dir, file), text);
    finish();
  }
  /** what was written last: most players change nothing between two saves while they stand still */
  const written = new Map<string, string>();
  return {
    load(name) {
      written.delete(fileOf(name)); // the file may have been replaced by hand
      let saved: ReturnType<typeof read>;
      try { saved = read(fileOf(name)); }
      catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
      const { version, player } = saved;
      if (version === 1) return fromVersion2(fromVersion1(player as Version2));
      if (version === 2) return fromVersion2(player as Version2);
      if (version === 3) return fromVersion3(player as SavedPlayer);
      if (version !== VERSION) throw new Error(`${fileOf(name)} is version ${version}, not ${VERSION}`);
      return player as SavedPlayer;
    },
    save(...players) {
      const changed = players.map((player) => [fileOf(player.account), JSON.stringify({ version: VERSION, player })]).filter(([file, text]) => written.get(file) !== text), failures: unknown[] = [];
      if (!changed.length) return;
      // one that is there already must not bring back something older later
      if (changed.length > 1 || fs.existsSync(journal)) writeSafely(journal, JSON.stringify(Object.fromEntries(changed.map(([file, text]) => [path.basename(file), text]))));
      for (const [file, text] of changed) try { writeSafely(file, text); written.set(file, text); } catch (e) { failures.push(e); }
      if (failures.length) throw failures[0]; // and the journal stays
      finish();
    },
    names: () => fs.readdirSync(dir).flatMap((file) => {
      const account = isSave.exec(file)?.[1];
      if (account === undefined) return [];
      try { return read(path.join(dir, file)).player; } catch (e) {
        console.error(`[server] can't read ${file}:`, e);
        return { account: decodeURIComponent(account), name: "" };
      }
    }),
  };
}
