/**
 * Asks the running cache service for the decoded form of every group in the local mirror of the pinned cache, so the
 * service stores them under <root>/<pin>/decoded/ and later page loads skip container decompression.
 * Usage: node cache-service/src/warmDecoded.ts [base=http://127.0.0.1:8190] [root=.local/cache]
 */
import fs from "node:fs/promises";
import path from "node:path";
import { PINNED_CACHE } from "./pin.ts";

const base = process.argv[2] ?? "http://127.0.0.1:8190";
const root = path.resolve(process.argv[3] ?? ".local/cache");
const pinDir = path.join(root, String(PINNED_CACHE.id));
const jobs: string[] = [];
for (const major of await fs.readdir(pinDir)) {
  if (!/^\d+$/.test(major) || major === "255") continue;
  for (const f of await fs.readdir(path.join(pinDir, major))) if (f.endsWith(".dat")) jobs.push(`${major}/${f.slice(0, -4)}`);
}
const total = jobs.length;
let done = 0, failed = 0;
const t0 = performance.now();
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let j = jobs.pop(); j; j = jobs.pop()) {
    const r = await fetch(`${base}/js5/${j}?decoded=1&pin=${PINNED_CACHE.id}`, { headers: { "accept-encoding": "gzip" } }).catch(() => null);
    if (r?.ok) await r.arrayBuffer(); else failed++;
    if (++done % 2000 === 0) console.log(`${done}/${total}, ${Math.round((performance.now() - t0) / 1000)} s`);
  }
}));
console.log(`decoded ${done - failed}/${total} groups (${failed} failed) in ${Math.round((performance.now() - t0) / 1000)} s`);
