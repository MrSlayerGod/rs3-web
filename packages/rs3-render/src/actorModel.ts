/**
 * Actor models (NPCs, players) from RS3 configs: docs/formats/appearance.md §3-§5.
 * The worker assembles the source meshes (models + recolour/retexture + scale), binds textures and
 * returns renderer-neutral parts in actor-local three.js space (tiles, x east, y up, z = -north,
 * origin = footprint centre on the ground, facing +z = south at rotation 0). Bone data is kept per
 * vertex in the same order so animations can be applied to the parts.
 */
import { TILE_UNITS } from "../../rs3-formats/src/units.ts";
import type { CacheClient } from "../../rs3-formats/src/client.ts";
import { decodeModel, packedHslToRgb, type Billboard, type ModelDrawMesh, type ParticleSource } from "../../rs3-formats/src/model.ts";
import { decodeNpcType, npcMorphChild, type NpcType } from "../../rs3-formats/src/npcType.ts";
import { decodeIdkType } from "../../rs3-formats/src/idkType.ts";
import { decodeEnumType } from "../../rs3-formats/src/enumType.ts";
import { decodeItemType, headModels, wornModels, type ItemType } from "../../rs3-formats/src/itemType.ts";
import { decodeSpotAnimType } from "../../rs3-formats/src/spotAnimType.ts";
import { decodeStructType } from "../../rs3-formats/src/structType.ts";
import { defaultLook } from "../../rs3-formats/src/playerDesign.ts";
import { buildPalette, lookColourPairs, PALETTE_ENUMS, type Palettes, type PlayerLook } from "../../rs3-formats/src/playerLook.ts";
import { Index, ConfigGroup } from "../../rs3-formats/src/archive.ts";
import { ALPHA_CLASSES, AlphaClass, type Batch } from "./modelBatch.ts";
import { bakeColours, locMeshes, prepareMesh, retextured, type LocDefs, type Recolours } from "./locScene.ts";
import type { FloorDefs } from "./squareData.ts";
import { bindRig, NO_LABEL, type ActorRig, type Bindings, type RigPart } from "./animBake.ts";
import { bindEmitters } from "./emitterTypes.ts";
import { NO_MATERIAL } from "./materialRegistry.ts";
import type { EmitterType } from "./particles.ts";

export type ActorPart = Batch & Bindings;
/** `bas`: the set of animations it stands and walks with, -1 for none. */
export interface ActorModelData {
  parts: ActorPart[];
  /** what gives off particles: a triangle each */
  emitters: EmitterType[];
  /** pictures that face the camera: material slot, colour with opacity (0 to 1), and half sizes in model units */
  billboards: { material: number; colour: [number, number, number, number]; halfWidth: number; halfHeight: number; nearer: number }[];
  /** the corners of the emitters' triangles, then the middles of the billboards */
  points: Float32Array; pointBindings: Bindings;
  height: number; bas: number; name: string | null; notes: string[];
}

/** Source meshes of an actor before texture binding. */
export interface ActorSource { meshes: { mesh: ModelDrawMesh; cfg: Recolours }[]; particles?: ParticleSource[]; billboards?: { billboard: Billboard; cfg: Recolours }[]; scaleXZ: number; scaleY: number; bas: number; name: string | null }

/** Apply packed-HSL find→replace pairs to a mesh copy (first match wins, no chaining; appearance.md §3.2). */
function recolourMesh(m: ModelDrawMesh, pairs: [number, number][]): ModelDrawMesh {
  if (!pairs.length || !m.hsl || !m.colors) return m;
  const hsl = m.hsl.slice(), colors = m.colors.slice();
  for (let i = 0; i < hsl.length; i++) {
    const hit = pairs.find(([f]) => f === hsl[i]);
    if (hit) { hsl[i] = hit[1]; colors.set(packedHslToRgb(hit[1]), i * 4); }
  }
  return { ...m, hsl, colors };
}

const itemRecolours = ({ recolor, retexture, ambient }: ItemType): Recolours => ({ recolor, retexture, lightAmbient: ambient });

async function model(client: CacheClient, id: number) {
  const f = await client.file(Index.Models, id, 0);
  client.forget(Index.Models, id);
  return f ? decodeModel(f, client.build) : null;
}

/** An NPC; with `head` only its talking head, as dialogues show it. */
export async function npcSource(client: CacheClient, id: number, head = false): Promise<ActorSource | null> {
  const f = await client.fileById(Index.Npcs, id);
  if (!f) return null;
  let t: NpcType = decodeNpcType(f, client.build);
  const child = npcMorphChild(t); // multi-NPC: show its static child (npcType.ts)
  if (child >= 0) { const cf = await client.fileById(Index.Npcs, child); if (cf) t = decodeNpcType(cf, client.build); }
  const meshes: ActorSource["meshes"] = [];
  const cfg = { recolor: t.recolor, retexture: t.retexture, lightAmbient: t.ambient };
  const particles: ParticleSource[] = [], billboards: NonNullable<ActorSource["billboards"]> = [];
  for (const mid of (head ? t.headModels : t.models) ?? []) {
    const m = await model(client, mid);
    for (const mesh of m?.meshes ?? []) meshes.push({ mesh, cfg });
    particles.push(...(m?.particles ?? []));
    for (const billboard of m?.billboards ?? []) billboards.push({ billboard, cfg });
  }
  return { meshes, particles, billboards, scaleXZ: (t.scaleXZ ?? 128) / 128, scaleY: (t.scaleY ?? 128) / 128, bas: t.bas ?? -1, name: t.name && t.name !== "null" ? t.name : null };
}

const palettes = new WeakMap<CacheClient, Promise<Palettes>>();
/** Player colour palettes from enums (appearance.md §5.3), loaded once per client. */
export function loadPalettes(client: CacheClient): Promise<Palettes> {
  let p = palettes.get(client);
  if (!p) {
    p = (async () => {
      const e = async (id: number) => { const f = await client.fileById(Index.Enums, id); if (!f) throw new Error(`enum ${id} missing`); return decodeEnumType(f).values; };
      const pal = async ([c, o]: readonly [number, number]) => buildPalette(await e(c), await e(o));
      return { hair: await pal(PALETTE_ENUMS.hair), skin: await pal(PALETTE_ENUMS.skin), clothes: await pal(PALETTE_ENUMS.clothes), feet: await pal(PALETTE_ENUMS.feet) };
    })();
    palettes.set(client, p);
  }
  return p;
}

/**
 * A player model from a look (appearance.md §5): per wear slot the kit's models (kit recolour first),
 * then the 12 player colour pairs. Bas 2699 (male) / 2703 (female); worn items are added in playerItemMeshes.
 * With `head` only the talking head: the same parts' head models.
 */
export async function playerSource(client: CacheClient, look: PlayerLook, head = false): Promise<ActorSource> {
  const colours = lookColourPairs(look, await loadPalettes(client));
  const meshes: ActorSource["meshes"] = [];
  let bas = look.female ? 2703 : 2699;
  for (let slot = 0; slot < look.slots.length; slot++) {
    const s = look.slots[slot];
    if (!s) continue;
    if ("kit" in s) {
      const f = await client.file(Index.Configs, ConfigGroup.IdentityKits, s.kit);
      if (!f) continue;
      const kit = decodeIdkType(f);
      for (const mid of head ? kit.headModels : kit.models) for (const mesh of (await model(client, mid))?.meshes ?? []) meshes.push({ mesh: recolourMesh(mesh, kit.recolor), cfg: { recolor: colours } });
    } else {
      const f = await client.fileById(Index.Objs, s.item);
      if (!f) continue;
      const item = decodeItemType(f, client.build);
      const offset = head ? undefined : look.female ? item.femaleOffset : item.maleOffset; // i8 x 4, model units (items.md §4.5, [I])
      for (const mid of head ? headModels(item, look.female) : wornModels(item, look.female)) for (const mesh of (await model(client, mid))?.meshes ?? []) {
        const m = offset ? { ...mesh, positions: mesh.positions.map((v, i) => v + offset[i % 3]) } : mesh;
        // the item's own pairs first (first match wins), then the player colours (§5.3)
        meshes.push({ mesh: recolourMesh(m, item.recolor ?? []), cfg: { ...itemRecolours(item), recolor: colours } });
      }
      // weapon animation set: item param 686 -> struct, param 2954 (appearance.md §2.4)
      const structId = item.params[686];
      if (typeof structId === "number") {
        const sf = await client.fileById(Index.Structs, structId);
        const b = sf ? decodeStructType(sf)[2954] : undefined;
        if (typeof b === "number") bas = b;
      }
    }
  }
  return { meshes, scaleXZ: 1, scaleY: 1, bas, name: null };
}

async function spotSource(client: CacheClient, id: number): Promise<ActorSource | null> {
  const f = await client.fileById(Index.SpotAnims, id);
  if (!f) return null;
  const t = decodeSpotAnimType(f), turn = (t.rotation / 180) * Math.PI, cfg = { recolor: t.recolor, retexture: t.retexture, lightAmbient: t.ambient };
  const m = t.model < 0 ? null : await model(client, t.model);
  const meshes = (m?.meshes ?? []).map((mesh) => ({ mesh: turnMesh(mesh, turn), cfg }));
  const particles = (m?.particles ?? []).map((source) => ({ ...source, points: turned(source.points, turn) }));
  const billboards = (m?.billboards ?? []).map((b) => ({ billboard: { ...b, point: turned(b.point, turn) }, cfg }));
  return { meshes, particles, billboards, scaleXZ: t.scaleXZ / 128, scaleY: t.scaleY / 128, bas: -1, name: null };
}

/** The `ambient` that leaves lightness alone (lighting.md §4.4). The walk marker, which gets a colour, needs that: its near white has a hue that shows at half of it. */
const FULL_LIGHT = 64;
/** A model as it is in the cache, or in one colour. */
async function modelSource(client: CacheClient, id: number, tint?: number[]): Promise<ActorSource> {
  const m = await model(client, id), cfg: Recolours = tint ? { tint, lightAmbient: FULL_LIGHT } : {};
  return { meshes: (m?.meshes ?? []).map((mesh) => ({ mesh, cfg })), particles: m?.particles, billboards: m?.billboards.map((billboard) => ({ billboard, cfg: {} })), scaleXZ: 1, scaleY: 1, bas: -1, name: null };
}

/** An item as it lies on the ground (items.md §4.7), where a bank note is one; `scaled` to the size it has there. */
async function itemSource(client: CacheClient, id: number, { scaled }: { scaled: boolean }): Promise<ActorSource | null> {
  const f = await client.fileById(Index.Objs, id);
  if (!f) return null;
  const item = decodeItemType(f, client.build);
  if (item.certTemplate !== undefined) return itemSource(client, item.certTemplate, { scaled });
  const meshes: ActorSource["meshes"] = [], scale = (size = 128) => (scaled ? size / 128 : 1);
  for (const mid of item.invModels ?? []) for (const mesh of (await model(client, mid))?.meshes ?? []) meshes.push({ mesh, cfg: itemRecolours(item) });
  return { meshes, scaleXZ: scale(item.scaleX), scaleY: scale(item.scaleY), bas: -1, name: item.name ?? null };
}

/** Points turned about the upright axis; clockwise from above. */
function turned(v: Float32Array, angle: number) {
  const sin = Math.sin(angle), cos = Math.cos(angle);
  return v.map((value, i) => (i % 3 === 0 ? value * cos + v[i + 2] * sin : i % 3 === 2 ? value * cos - v[i - 2] * sin : value));
}
const turnMesh = (mesh: ModelDrawMesh, angle: number): ModelDrawMesh => (angle ? { ...mesh, positions: turned(mesh.positions, angle), normals: turned(mesh.normals, angle) } : mesh);

/**
 * What an actor is made of, by its model key: "npc:<id>", "player:<PlayerLook as JSON>", "spot:<spot animation>",
 * "item:<item on the ground>", "model:<plain model>" or "model:<plain model>,<red>,<green>,<blue>" (0 to 255), "loc:<loc>,<model type>" or "picture:<PictureSubject as JSON>".
 */
export async function actorSource(client: CacheClient, locs: LocDefs, key: string): Promise<ActorSource | null> {
  const kind = key.slice(0, key.indexOf(":")), body = key.slice(kind.length + 1);
  switch (kind) {
    case "npc": return npcSource(client, Number(body));
    case "player": return playerSource(client, JSON.parse(body) as PlayerLook);
    case "spot": return spotSource(client, Number(body));
    case "item": return itemSource(client, Number(body), { scaled: true });
    case "model": { const [id, ...tint] = body.split(",").map(Number); return modelSource(client, id, tint.length ? tint : undefined); }
    case "loc": { const [id, modelType] = body.split(",").map(Number); return { ...await locMeshes(locs, id, modelType), scaleXZ: 1, scaleY: 1, bas: -1, name: null }; }
    case "picture": return pictureSource(client, JSON.parse(body) as PictureSubject);
    default: throw new Error(`unknown kind of actor: ${key}`);
  }
}

/** What a model component of the interface can show (interfaceComponent.ts ModelSettings), with the player's look where it needs one. */
export interface PictureSubject { shows: "model" | "npcHead" | "playerHead" | "npc" | "player" | "item"; id: number; look?: PlayerLook; recolours?: [number, number][]; retextures?: [number, number][] }
export async function pictureSource(client: CacheClient, { shows, id, look, recolours, retextures }: PictureSubject): Promise<ActorSource | null> {
  const of: Record<PictureSubject["shows"], () => Promise<ActorSource | null>> = {
    model: () => modelSource(client, id),
    npc: () => npcSource(client, id),
    npcHead: () => npcSource(client, id, true),
    player: () => playerSource(client, look ?? defaultLook()),
    playerHead: () => playerSource(client, look ?? defaultLook(), true),
    item: () => itemSource(client, id, { scaled: false }),
  };
  const src = await of[shows]();
  if (src && (recolours?.length || retextures?.length)) {
    src.meshes = src.meshes.map(({ mesh, cfg }) => ({ mesh: recolourMesh(mesh, recolours ?? []), cfg: { ...cfg, retexture: [...(retextures ?? []), ...(cfg.retexture ?? [])] } }));
  }
  return src;
}

/** Materials an actor source needs (after retexture). */
export const actorMaterials = (src: ActorSource) => [...src.meshes.map(({ mesh, cfg }) => retextured(mesh.material, cfg)), ...(src.billboards ?? []).map(({ billboard, cfg }) => retextured(billboard.material, cfg))];

/** Merge an actor's meshes into one part per alpha class (its materials must already be registered). */
export function buildActorModel(src: ActorSource, defs: FloorDefs, slotOf: (material: number) => number | undefined, emitters: EmitterType[] = []): { model: ActorModelData; rig: ActorRig } {
  const byAlpha: { mesh: ReturnType<typeof prepareMesh>; srcMesh: ModelDrawMesh }[][] = ALPHA_CLASSES.map(() => []);
  for (const { mesh, cfg } of src.meshes) {
    const pm = prepareMesh(mesh, cfg, defs, slotOf);
    byAlpha[pm.alpha].push({ mesh: pm, srcMesh: mesh });
  }
  const parts: Batch[] = [];
  const rigParts: RigPart[] = [];
  let height = 0;
  byAlpha.forEach((list, alpha) => {
    if (!list.length) return;
    const nv = list.reduce((a, p) => a + p.mesh.positions.length / 3, 0), ni = list.reduce((a, p) => a + p.mesh.indices.length, 0);
    const p: Batch = {
      alpha: alpha as AlphaClass, positions: new Float32Array(nv * 3), normals: new Int8Array(nv * 3), colors: new Uint8Array(nv * 4),
      uvs: new Float32Array(nv * 2), materials: new Uint16Array(nv * 2),
      indices: new Uint32Array(ni),
    };
    const rig: RigPart = { rest: new Float32Array(nv * 3), boneIds: new Uint16Array(nv).fill(NO_LABEL), faceIds: new Uint16Array(nv).fill(NO_LABEL), skinIds: new Uint16Array(nv * 4), skinWeights: new Uint8Array(nv * 4) };
    let vo = 0, io = 0;
    for (const { mesh, srcMesh } of list) {
      const n = mesh.positions.length / 3;
      for (let i = 0; i < n; i++) {
        rig.rest.set(mesh.positions.subarray(i * 3, i * 3 + 3), (vo + i) * 3);
        const x = mesh.positions[i * 3] * src.scaleXZ, y = mesh.positions[i * 3 + 1] * src.scaleY, z = mesh.positions[i * 3 + 2] * src.scaleXZ;
        p.positions.set([x / TILE_UNITS, y / TILE_UNITS, -z / TILE_UNITS], (vo + i) * 3);
        height = Math.max(height, y / TILE_UNITS);
        if (mesh.normals) {
          const nx = mesh.normals[i * 3], ny = mesh.normals[i * 3 + 1], nz = -mesh.normals[i * 3 + 2];
          p.normals.set([Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127)], (vo + i) * 3);
        } else p.normals[(vo + i) * 3 + 1] = 127;
      }
      p.colors.set(mesh.colors.subarray(0, n * 4), vo * 4);
      if (mesh.uvs) p.uvs.set(mesh.uvs.subarray(0, n * 2), vo * 2);
      for (let i = 0; i < n; i++) p.materials[(vo + i) * 2] = mesh.material;
      if (srcMesh.boneIds) rig.boneIds.set(srcMesh.boneIds, vo);
      if (srcMesh.faceBones) rig.faceIds.set(srcMesh.faceBones, vo);
      if (srcMesh.skinIds) rig.skinIds.set(srcMesh.skinIds, vo * 4);
      if (srcMesh.skinWeights) rig.skinWeights.set(srcMesh.skinWeights, vo * 4);
      for (let k = 0; k < mesh.indices.length; k++) p.indices[io + k] = mesh.indices[k] + vo;
      vo += n; io += mesh.indices.length;
    }
    parts.push(p); rigParts.push(rig);
  });
  const { particles = [], billboards = [] } = src;
  const attached = [
    ...particles.flatMap(({ points, labels, bones }) => labels.map((label, i) => ({ point: points.subarray(i * 3, i * 3 + 3), label, bone: bones[i], faceLabel: NO_LABEL, group: NO_LABEL }))),
    ...billboards.map(({ billboard }) => billboard),
  ];
  const n = attached.length, points = new Float32Array(n * 3), groups = new Uint16Array(n);
  const hung: RigPart = { rest: new Float32Array(n * 3), boneIds: new Uint16Array(n), faceIds: new Uint16Array(n), skinIds: new Uint16Array(n * 4), skinWeights: new Uint8Array(n * 4), groups };
  attached.forEach(({ point: [x, y, z], label, bone, faceLabel, group }, i) => {
    hung.rest.set([x, y, z], i * 3);
    points.set([(x * src.scaleXZ) / TILE_UNITS, (y * src.scaleY) / TILE_UNITS, (-z * src.scaleXZ) / TILE_UNITS], i * 3);
    hung.boneIds[i] = label < 0 ? NO_LABEL : label; hung.faceIds[i] = faceLabel; groups[i] = group;
    if (bone >= 0) { hung.skinIds[i * 4] = bone; hung.skinWeights[i * 4] = 255; }
  });
  const { rig, bindings } = bindRig([...rigParts, hung], src.scaleXZ, src.scaleY);
  const pictures = billboards.map(({ billboard: { material: own, hsl, opacity, width, height, nearer }, cfg }) => {
    const material = retextured(own, cfg), rgba = new Uint8Array([0, 0, 0, opacity]);
    bakeColours(rgba, [hsl], cfg, defs.materials.get(material));
    return { material: slotOf(material) ?? NO_MATERIAL, colour: [...rgba].map((c) => c / 255) as [number, number, number, number], halfWidth: (width * src.scaleXZ) / 2, halfHeight: (height * src.scaleY) / 2, nearer };
  });
  return { model: { parts: parts.map((part, i) => ({ ...part, ...bindings[i] })), emitters: bindEmitters(emitters, slotOf), billboards: pictures, points, pointBindings: bindings.at(-1)!, height, bas: src.bas, name: src.name, notes: [] }, rig };
}

export const actorPartTransferables = (p: ActorPart) =>
  [p.positions, p.normals, p.colors, p.uvs, p.materials, p.indices, p.labels, p.bones, p.weights].map((a) => a.buffer as ArrayBuffer);
