/**
 * Copies part of the RuneScape install's cache into our mirror, so that the next game update cannot take it away:
 * every group of the small indexes (interfaces, scripts, configs, maps) and, with an older mirror's id, the models,
 * textures and animations that mirror had been used for; and the pictures and sounds of the films (index 66), which play
 * on one evening and would fail there. Anything else is kept the first time it is needed.
 * Usage: node cache-service/src/mirror.ts [older mirror id]
 */
import fs from "node:fs/promises";
import path from "node:path";
import { GroupStore, CacheNotFoundError, IntegrityError } from "./store.ts";
import { PINNED_CACHE } from "./pin.ts";
import { decompressContainer } from "./container.ts";
import { decodeFilm2d, FILM_INDEX, neededFrom } from "../../packages/rs3-formats/src/film2d.ts";
import { decodeSoundStream, SOUND_INDEX } from "../../packages/rs3-formats/src/sound.ts";

/** Everything below ~60 MB; not sprites (8), models (47), animations (48, 56), textures (52 to 55) and sound (14, 40). */
const WHOLE = [1, 2, 3, 5, 10, 12, 13, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 27, 28, 29, 41, 42, 49, 57, 58, 59, 60, 61, 62, 65, 66, 67];

const root = process.env.RS3_CACHE_DIR ?? path.resolve(import.meta.dirname, "../../.local/cache");
const store = new GroupStore(root, { offline: true });
const jobs: [number, number][] = [];
for (const index of WHOLE) for (const id of (await store.refTable(index)).groups.keys()) jobs.push([index, id]);
const unavailable = (e: unknown) => e instanceof CacheNotFoundError || e instanceof IntegrityError, SPRITES = 8;
for (const id of (await store.refTable(FILM_INDEX)).groups.keys()) {
  const { sprites, sounds } = neededFrom(decodeFilm2d(decompressContainer(await store.getGroup(FILM_INDEX, id))), 0, Infinity);
  for (const sprite of sprites) jobs.push([SPRITES, sprite]);
  for (const sound of sounds) {
    jobs.push([SOUND_INDEX, sound]);
    const chunks = await store.getGroup(SOUND_INDEX, sound).then((data) => decodeSoundStream(decompressContainer(data)).chunks, (e) => { if (!unavailable(e)) throw e; return []; }); // it is told below
    for (const chunk of chunks) if (typeof chunk === "number") jobs.push([SOUND_INDEX, chunk]);
  }
}
const older = process.argv[2];
if (older) {
  for (const index of (await fs.readdir(path.join(root, older))).map(Number)) {
    if (!Number.isInteger(index) || index === 255 || WHOLE.includes(index)) continue;
    for (const f of await fs.readdir(path.join(root, older, String(index)))) if (f.endsWith(".dat")) jobs.push([index, Number(f.slice(0, -4))]);
  }
}
console.log(`cache ${PINNED_CACHE.id}: keeping ${jobs.length} groups`);
let kept = 0;
const gone: string[] = [];
await Promise.all(Array.from({ length: 16 }, async () => {
  for (let job = jobs.pop(); job; job = jobs.pop()) {
    try { await store.getGroup(...job); kept++; }
    catch (e) { if (!unavailable(e)) throw e; gone.push(job.join(".")); }
  }
}));
console.log(`${kept} kept (${store.stats.installHits} new), ${gone.length} not available${gone.length ? `: ${gone.slice(0, 20).join(" ")}` : ""}`);
