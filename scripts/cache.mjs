// `npm run cache`: downloads the whole cache once, for who has no RuneScape on this computer. `npm run cache -- <file>` takes a tarball that is already here.
import path from "node:path";
import { fetchWholeCache } from "../cache-service/src/download.ts";
import { WHOLE_CACHE } from "../cache-service/src/pin.ts";

const [file] = process.argv.slice(2), stop = new AbortController(), live = process.stdout.isTTY;
if (file?.startsWith("-")) { console.log("Usage: npm run cache [-- <path of flat-file.tar.gz>]"); process.exit(1); }
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(signal, () => { if (stop.signal.aborted) process.exit(1); stop.abort(); });
const EVERY = live ? 0.5 : 30;
let next = EVERY, last = 0;
function progress(bytes, seconds) {
  last = bytes;
  if (seconds < next) return;
  next = seconds + EVERY;
  const left = Math.max(0, WHOLE_CACHE.bytes - bytes) / (bytes / seconds), rate = bytes / seconds / 1e6;
  const line = `${(bytes / 1e9).toFixed(2)} of ${(WHOLE_CACHE.bytes / 1e9).toFixed(1)} GB, ${Math.min(100, 100 * bytes / WHOLE_CACHE.bytes).toFixed(1)}%, ${rate.toFixed(1)} MB/s, ${left < 90 ? `${left.toFixed(0)} seconds` : `${Math.round(left / 60)} minutes`} left`;
  if (live) process.stdout.write(`\r${line.padEnd(79)}`); else console.log(line);
}
const say = (line) => { if (live && last) { process.stdout.write("\n"); last = 0; } console.log(line); };
const all = await fetchWholeCache({ root: process.env.RS3_CACHE_DIR ?? path.resolve(import.meta.dirname, "../.local/cache"), file: file && path.resolve(process.env.INIT_CWD ?? "", file), say, progress, signal: stop.signal })
  .catch((e) => { say(`It did not work: ${e.message}`); return false; });
process.exit(all ? 0 : 1);
