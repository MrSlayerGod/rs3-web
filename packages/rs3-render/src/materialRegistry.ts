import type { Material, MaterialTex } from "../../rs3-formats/src/material.ts";
import type { DdsImage } from "../../rs3-formats/src/texture.ts";
import { packLayer } from "./textureArray.ts";

/**
 * Worker side of the world's materials. Every material in use has a slot: a row of numbers for the shaders
 * (materialGlsl.ts) that names its texture layers and how it is lit. Textures lie in five arrays by size and kind.
 * `ensure` hands out each row and texture once; `release` frees what no square uses any more.
 *
 * Callers must post the returned update synchronously after `ensure` resolves, so no message can reference a slot
 * whose data has not been sent before it.
 */
/**
 * The texture arrays (block-compressed, 1 byte per pixel plus mips): together about 300 MB on the card. The smallest one
 * takes what finds no room in its own, coarser: without a picture a thing is white. MEASURED: at the south of Varrock,
 * with all its people, the colours of 1751 materials need 1735 layers; 2048 is the most every card has.
 */
export const TEXTURE_ARRAYS = [
  { size: 512, layers: 256, colour: true },
  { size: 256, layers: 512, colour: true },
  { size: 128, layers: 2048, colour: true },
  { size: 512, layers: 128, colour: false },
  { size: 256, layers: 640, colour: false },
  { size: 128, layers: 1024, colour: false },
] as const;
/** How many layers of array `i` there are when only a share of the memory is to be used. */
export const layersOf = (i: number, share: number) => Math.ceil(TEXTURE_ARRAYS[i].layers * share);
/** Every mip chain ends at 16 pixels: below that the textures' wrap border cannot be cut off. */
export const mipLevels = (size: number) => Math.log2(size) - 3;

export const MAX_MATERIALS = 4096;
export const MATERIAL_ROW_TEXELS = 7;
export const NO_MATERIAL = 0xffff;

export interface TextureUpload { array: number; layer: number; mips: Uint8Array[] }
export interface MaterialUpdate { rows: { slot: number; values: Float32Array }[]; textures: TextureUpload[] }

/** What the registry needs to know about the cache. */
export interface MaterialSource { materials: ReadonlyMap<number, Material | null>; texture(id: number): Promise<DdsImage | null>; forgetTexture(id: number): void }

interface TextureEntry { array: number; layer: number; repeat: number; upload: TextureUpload | null }
interface MaterialEntry { slot: number; users: Set<string>; textures: string[]; ready: Promise<void>; row: Float32Array; sent: boolean }

export class MaterialRegistry {
  private entries = new Map<number, MaterialEntry>();
  private textures = new Map<string, { materials: number; loaded: Promise<TextureEntry | null> }>();
  private freeSlots = Array.from({ length: MAX_MATERIALS }, (_, i) => MAX_MATERIALS - 1 - i);
  private readonly freeLayers: number[][];
  private readonly source: MaterialSource;
  /** `share`: the same as the page's GpuMaterials */
  constructor(source: MaterialSource, share = 1) {
    this.source = source;
    this.freeLayers = TEXTURE_ARRAYS.map((_, i) => Array.from({ length: layersOf(i, share) }, (_, layer) => layer).reverse());
  }

  slotOf(material: number) { return this.entries.get(material)?.slot; }
  get count() { return this.entries.size; }

  /** Load what `user` (a square, an actor) needs; it stays until `release(user)`. */
  async ensure(user: string, materials: Iterable<number>): Promise<MaterialUpdate> {
    const wanted: MaterialEntry[] = [];
    for (const id of new Set(materials)) {
      let entry = this.entries.get(id);
      if (!entry) {
        const material = this.source.materials.get(id), slot = material ? this.freeSlots.pop() : undefined;
        if (!material || slot === undefined) continue; // drawn as plain colour
        entry = { slot, users: new Set(), textures: [], ready: Promise.resolve(), row: new Float32Array(MATERIAL_ROW_TEXELS * 4), sent: false };
        entry.ready = this.load(entry, material);
        this.entries.set(id, entry);
      }
      entry.users.add(user);
      wanted.push(entry);
    }
    await Promise.all(wanted.map((e) => e.ready));
    const loaded = await Promise.all(wanted.flatMap((e) => e.textures).map((key) => this.textures.get(key)!.loaded));
    // from here on nothing waits: what is collected is also what is marked as sent
    const update: MaterialUpdate = { rows: [], textures: [] };
    for (const e of wanted) if (!e.sent) { e.sent = true; update.rows.push({ slot: e.slot, values: e.row }); }
    for (const t of loaded) if (t?.upload) { update.textures.push(t.upload); t.upload = null; }
    return update;
  }

  async release(user: string) {
    const unused = [...this.entries].filter(([, e]) => e.users.delete(user) && !e.users.size);
    for (const [id, e] of unused) {
      await e.ready;
      if (e.users.size || this.entries.get(id) !== e) continue; // needed again meanwhile
      this.entries.delete(id);
      this.freeSlots.push(e.slot);
      for (const key of e.textures) this.dropTexture(key);
    }
  }

  private async load(entry: MaterialEntry, m: Material) {
    const [diffuse, normal, compound] = await Promise.all([
      m.diffuse && this.useTexture(entry, m.diffuse, true), m.normal && this.useTexture(entry, m.normal, false),
      m.compound && this.useTexture(entry, m.compound, false)]);
    entry.row.set(materialRow(m, diffuse || null, normal || null, compound || null));
  }

  private useTexture(entry: MaterialEntry, picture: MaterialTex, colour: boolean) {
    const key = `${picture.texture}${colour ? "c" : "d"}`;
    let t = this.textures.get(key);
    if (!t) this.textures.set(key, (t = { materials: 0, loaded: this.loadTexture(picture, colour) }));
    t.materials++;
    entry.textures.push(key);
    return t.loaded;
  }

  private dropTexture(key: string) {
    const t = this.textures.get(key)!;
    if (--t.materials > 0) return;
    this.textures.delete(key);
    t.loaded.then((entry) => entry && this.freeLayers[entry.array].push(entry.layer));
  }

  private async loadTexture({ texture: id, sizeLog }: MaterialTex, colour: boolean): Promise<TextureEntry | null> {
    const width = 64 << sizeLog, dds = await this.source.texture(id).catch(() => null);
    // the smallest array that keeps all its detail, else the next smaller one with room
    const fit = TEXTURE_ARRAYS.map((a, array) => ({ ...a, array })).filter((a) => a.colour === colour && this.freeLayers[a.array].length);
    const array = fit.filter((a) => a.size <= Math.max(128, width)).sort((a, b) => b.size - a.size)[0] ?? fit.at(-1);
    const packed = dds && array && packLayer(dds, width, array.size, mipLevels(array.size));
    this.source.forgetTexture(id);
    if (!packed) return null;
    const layer = this.freeLayers[array.array].pop()!;
    return { array: array.array, layer, repeat: packed.repeat, upload: { array: array.array, layer, mips: packed.mips } };
  }
}

const UV_SCROLL = 127 / 32767 / 64; // raw -> texture repeats per second

/** The numbers of a material as the shaders read them, four per texel (materialGlsl.ts `readMaterial`). */
export function materialRow(m: Material, diffuse: TextureEntry | null, normal: TextureEntry | null, compound: TextureEntry | null): number[] {
  const texture = (t: TextureEntry | null) => (t ? [t.array, t.layer, 1 / t.repeat] : [-1, 0, 1]);
  const glow = m.emissiveColour ?? 0xffffff, linear = (shift: number) => (((glow >> shift) & 255) / 255) ** 2.2;
  const grey = greyPull(m);
  return [
    ...texture(diffuse), m.version === 0 ? 0 : 1,
    ...texture(normal), m.normalScale ?? 1,
    ...texture(compound), m.roughnessMultiplier ?? 1,
    m.specularExponent ?? 0, m.lightingType ?? 0, m.fresnelExponent ?? 5, m.nonMetalSpecular ?? 0.03,
    (m.uvAnim?.[0] ?? 0) * UV_SCROLL, (m.uvAnim?.[1] ?? 0) * UV_SCROLL, m.version === 0 ? 31 : m.emissiveScale ?? 32, 0,
    linear(16), linear(8), linear(0), m.emissiveColour === undefined ? 0 : 1,
    grey.fraction, grey.brightness, (m.alphaCutoff ?? 127) / 255, 0,
  ];
}

/** How far a material pulls the vertex colour to grey before it tints the texture, and how much it brightens it (models.md §5). */
export function greyPull(m: Material) {
  return m.version === 0 ? { fraction: (m.baseColorFraction ?? 0) / 256, brightness: (m.brightness ?? 0) / 256 }
    : { fraction: Math.trunc((1 - (m.vertexColourAmount ?? 1)) * 255) / 256, brightness: 0 };
}
