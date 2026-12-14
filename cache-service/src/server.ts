import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serveGroups } from "./serveGroups.ts";
import { GroupStore } from "./store.ts";
import { PINNED_CACHE } from "./pin.ts";
import { mayUpload, readBody, UploadTooLargeError } from "./upload.ts";

/**
 * The pinned RS3 cache on its own port, for the experiments and the TSPS fork; the game server serves the same
 * addresses itself (serveGroups.ts). Extra here:
 *   GET|PUT /derived/{path}      -> derived render assets (kept apart from raw cache data; PUT is
 *                                   used by the local deriver, so only pages on this machine may write)
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.RS3_CACHE_DIR ?? path.resolve(here, "../../.local/cache");
const port = Number(process.env.RS3_CACHE_PORT ?? 8190);
const derivedRoot = process.env.RS3_DERIVED_DIR ?? path.resolve(here, "../../.local/derived");
const store = new GroupStore(root, { offline: process.env.RS3_CACHE_OFFLINE === "1" });

const groups = serveGroups(store);

const server = http.createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  const url = new URL(req.url ?? "/", "http://x");
  try {
    if (await groups(req, res)) return;
    const d = /^\/derived\/([\w.\-]+(?:\/[\w.\-]+)*)$/.exec(url.pathname);
    if (d && !d[1].split("/").includes("..")) {
      const file = path.join(derivedRoot, ...d[1].split("/"));
      if ((req.method === "OPTIONS" || req.method === "PUT") && !mayUpload(req.headers.origin)) {
        res.statusCode = 403; res.end("uploads are only accepted from this machine"); return;
      }
      if (req.method === "OPTIONS") {
        res.setHeader("access-control-allow-methods", "GET, PUT");
        res.end(); return;
      }
      if (req.method === "PUT") {
        const body = await readBody(req);
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, body);
        res.end("ok"); return;
      }
      const buf = await fs.readFile(file).catch(() => null);
      if (!buf) { res.statusCode = 404; res.end("not derived yet"); return; }
      res.setHeader("content-type", file.endsWith(".json") ? "application/json" : file.endsWith(".glb") ? "model/gltf-binary" : "application/octet-stream");
      res.end(buf); return;
    }
    res.statusCode = 404; res.end("not found");
  } catch (e) {
    res.statusCode = e instanceof UploadTooLargeError ? 413 : 500;
    res.end(String((e as Error).message));
    console.error(`[cache] ${req.url}: ${(e as Error).message}`);
  }
});
server.listen(port, "127.0.0.1", () => console.log(`[cache] RuneScape cache ${PINNED_CACHE.id} (${PINNED_CACHE.build.major}.${PINNED_CACHE.build.minor}) on http://localhost:${port}/js5/  store=${root}`));
