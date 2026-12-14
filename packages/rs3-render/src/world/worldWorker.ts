// World worker: reads the cache, makes of it what the page can draw, and hands that over.
import { buildRegionCollision, regionGroups } from "../../../rs3-collision/src/regionCollision.ts";
import { Index } from "../../../rs3-formats/src/archive.ts";
import { decodeSkyBox, SKYBOX_CONFIG_GROUP } from "../../../rs3-formats/src/skybox.ts";
import { decodeSprite } from "../../../rs3-formats/src/sprite.ts";
import { actorMaterials, actorPartTransferables, actorSource, buildActorModel, type ActorSource } from "../actorModel.ts";
import { bakeSequence, type ActorRig } from "../animBake.ts";
import { emitterMaterials, emitterTypes } from "../emitterTypes.ts";
import type { MaterialUpdate } from "../materialRegistry.ts";
import { buildSquare, buildUsable } from "./buildSquare.ts";
import { MapIcons } from "./mapIcons.ts";
import type { FromWorker, ToWorker } from "./protocol.ts";
import { materialTransferables, openSource, type Source } from "./source.ts";

const NOTHING: MaterialUpdate = { rows: [], textures: [] };
let source: Source, mapIcons: MapIcons;
const rigs = new Map<string, ActorRig>();
const post = (message: FromWorker, transfer: ArrayBuffer[] = []) => (self as unknown as Worker).postMessage(message, transfer);
const since = (start: number) => Math.round(performance.now() - start);

/** What else is being answered. A square takes long, so actors and the like, which are for what is seen already, go before its slow parts. */
const others = new Set<Promise<void>>();
async function othersFirst() {
  do { await new Promise((r) => setTimeout(r)); await Promise.all(others); } while (others.size);
}

/** Collision input of a region; `buildRegionCollision` wants to read at once, so what it lacks is fetched and it starts again. */
async function collisionOf(rx: number, ry: number) {
  const { client } = source, got = new Map<string, Map<number, Uint8Array> | null>();
  const cache = { groupFiles: (major: number, group: number) => got.get(`${major}.${group}`) };
  for (let i = 0; i < 3; i++) {
    const region = buildRegionCollision(cache, rx, ry, client.build);
    if (region !== undefined) return region;
    await Promise.all(regionGroups(cache, rx, ry).map(async ([major, group]) => {
      const key = `${major}.${group}`;
      if (!got.has(key)) got.set(key, await client.groupFiles(major, group).catch(() => null));
    }));
  }
  throw new Error(`region ${rx},${ry}: groups still missing`);
}

/** The model of an actor and what it is drawn with, kept for `user`. */
async function modelOf(src: ActorSource, user: string) {
  const { client, defs, registry, slotOf } = source, emitters = await emitterTypes(client, src.particles ?? []);
  const materials = await registry.ensure(user, [...actorMaterials(src), ...emitterMaterials(emitters)]); // no await after this: see buildSquare
  return { ...buildActorModel(src, defs, slotOf, emitters), materials };
}

type Answers = { [T in ToWorker["type"]]: (message: Extract<ToWorker, { type: T }>) => Promise<void> };
const answers: Answers = {
  async init({ cacheBase, share }) {
    const start = performance.now();
    source = await openSource(cacheBase, share);
    mapIcons = new MapIcons(source);
    post({ type: "ready", build: source.client.build, defsMs: since(start) });
    let told = 0;
    setInterval(() => { const { bytes } = source.client.stats; if (bytes !== told) post({ type: "fetched", bytes: told = bytes }); }, 500);
  },
  async square(message) { post(...await buildSquare(source, message, othersFirst)); },
  async usable(message) { post(...await buildUsable(source, message)); },
  async actorModel({ key }) {
    const start = performance.now();
    let src: ActorSource | null = null, error: string | undefined;
    try { src = await actorSource(source.client, source.locs, key); } catch (e) { error = (e as Error).message; }
    if (!src || !(src.meshes.length || src.particles?.length || src.billboards?.length)) { post({ type: "actorModel", key, model: null, materials: NOTHING, error, ms: since(start) }); return; }
    const { model, rig, materials } = await modelOf(src, key);
    rigs.set(key, rig);
    post({ type: "actorModel", key, model, materials, ms: since(start) }, [...model.parts.flatMap(actorPartTransferables), ...materialTransferables(materials)]);
  },
  async actorAnim({ key, seq }) {
    const start = performance.now(), rig = rigs.get(key);
    try {
      if (!rig) throw new Error(`no model ${key}`);
      const anim = await bakeSequence(source.client, rig, seq);
      post({ type: "actorAnim", key, seq, anim, ms: since(start) }, [anim.times.buffer, anim.poses.buffer] as ArrayBuffer[]);
    } catch (e) { post({ type: "actorAnim", key, seq, anim: null, error: (e as Error).message, ms: since(start) }); }
  },
  async forgetActor({ key }) { rigs.delete(key); await source.registry.release(key); },
  async release({ user }) { await source.registry.release(user); },
  async skybox({ id }) {
    try {
      const { client, locs } = source, data = await client.file(Index.Configs, SKYBOX_CONFIG_GROUP, id), dome = data ? decodeSkyBox(data).model : -1;
      const src = dome < 0 ? null : await actorSource(client, locs, `model:${dome}`);
      if (!src?.meshes.length) { post({ type: "skybox", id, parts: null, materials: NOTHING }); return; }
      const { model: { parts }, materials } = await modelOf(src, `sky ${id}`);
      post({ type: "skybox", id, parts, materials }, [...parts.flatMap(actorPartTransferables), ...materialTransferables(materials)]);
    } catch (e) { post({ type: "skybox", id, parts: null, materials: NOTHING, error: (e as Error).message }); }
  },
  async colourTable({ sprite }) {
    const data = await source.client.file(Index.Sprites, sprite, 0).catch(() => undefined);
    post({ type: "colourTable", sprite, image: data ? decodeSprite(data) : null });
  },
  async reflection({ material }) {
    const { defs } = source, texture = defs.materials.get(material)?.diffuse?.texture;
    post({ type: "reflection", material, image: texture === undefined ? null : await defs.texture(texture) });
    if (texture !== undefined) defs.forgetTexture(texture);
  },
  async mapIcons({ sx, sy }) {
    post({ type: "mapIcons", sx, sy, placements: await mapIcons.of(sx, sy) });
  },
  async worldMapPlaces({ id }) {
    try { const places = await mapIcons.ofWorldMap(id); post({ type: "worldMapPlaces", id, places }, [places.walls.buffer, places.marks.buffer] as ArrayBuffer[]); }
    catch (e) { post({ type: "worldMapPlaces", id, places: null, error: (e as Error).message }); }
  },
  async collision({ rx, ry }) {
    try { post({ type: "collision", rx, ry, data: await collisionOf(rx, ry) }); } catch (e) { post({ type: "collision", rx, ry, data: null, error: (e as Error).message }); }
  },
};

async function answer(message: ToWorker) {
  try { await (answers[message.type] as (message: ToWorker) => Promise<void>)(message); } catch (e) {
    post({ type: "error", message: (e as Error).stack ?? String(e), square: message.type === "square" ? [message.sx, message.sy] : undefined });
  }
}
self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  const answered = answer(data);
  if (data.type === "square" || data.type === "worldMapPlaces") return;
  others.add(answered);
  void answered.then(() => others.delete(answered));
};
