import fs from "node:fs";
import path from "node:path";

const KEPT = 14, LOOK_AGAIN_MS = 10 * 60_000;

const today = () => new Date().toLocaleDateString("sv"); // 2026-12-13, by the clock of this computer

/** Copies folders to `into/<date>/`, once per date, and keeps the last two weeks with a copy. */
export function backUp(folders: readonly string[], into: string, date = today()) {
  // `date` may be another name: only copies with a date are ever deleted
  const done = path.join(into, date), temporary = `${done}.new`;
  if (fs.existsSync(done)) return;
  fs.rmSync(temporary, { recursive: true, force: true });
  for (const folder of folders) if (fs.existsSync(folder)) fs.cpSync(folder, path.join(temporary, path.basename(folder)), { recursive: true });
  if (!fs.existsSync(temporary)) return; // nobody has played yet
  fs.renameSync(temporary, done);
  const copies = fs.readdirSync(into).filter((name) => /^\d{4}-\d\d-\d\d$/.test(name)).sort();
  for (const old of copies.slice(0, -KEPT)) fs.rmSync(path.join(into, old), { recursive: true });
}

/** Backs up now and whenever the date changes; now also under another name, which is never deleted. Failing to must not keep anyone from playing. */
export function keepBackups(folders: readonly string[], into: string, also?: string) {
  const attempt = (name?: string) => { try { backUp(folders, into, name); } catch (e) { console.error("[server] no backup:", e); } };
  if (also) attempt(also);
  attempt();
  setInterval(() => attempt(), LOOK_AGAIN_MS).unref();
}
