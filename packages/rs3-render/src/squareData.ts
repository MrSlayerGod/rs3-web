import { CacheClient } from "../../rs3-formats/src/client.ts";
import { Index, ConfigGroup, MapSquareFile, mapSquareGroup } from "../../rs3-formats/src/archive.ts";
import { letGo } from "../../rs3-formats/src/letGo.ts";
import { decodeNxtTiles, type NxtTiles } from "../../rs3-formats/src/tiles.ts";
import { decodeUnderlay, decodeOverlay, type Underlay, type Overlay } from "../../rs3-formats/src/floors.ts";
import { decodeMaterial, type Material } from "../../rs3-formats/src/material.ts";
import { decodeTextureFiles, decodeDds, type DdsImage } from "../../rs3-formats/src/texture.ts";

/** Floor configs and materials are shared by all squares; decoded once per worker. */
export class FloorDefs {
  underlays = new Map<number, Underlay>();
  overlays = new Map<number, Overlay>();
  materials = new Map<number, Material | null>();
  private textures = new Map<number, { image: Promise<DdsImage | null>; users: number }>();
  readonly client: CacheClient;
  readonly notes: string[] = [];
  private constructor(client: CacheClient) { this.client = client; }

  static async load(client: CacheClient) {
    const d = new FloorDefs(client);
    const [u, o, m] = await Promise.all([
      client.groupFiles(Index.Configs, ConfigGroup.Underlays),
      client.groupFiles(Index.Configs, ConfigGroup.Overlays),
      client.groupFiles(Index.Materials, 0),
    ]);
    for (const [id, f] of u) d.underlays.set(id, decodeUnderlay(f));
    for (const [id, f] of o) d.overlays.set(id, decodeOverlay(f));
    for (const [id, f] of m) {
      if (!f.length) { d.materials.set(id, null); continue; }
      try { d.materials.set(id, decodeMaterial(f)); }
      catch (e) { d.materials.set(id, null); d.notes.push(`material ${id}: ${(e as Error).message}`); }
    }
    return d;
  }

  /** DDS image of a texture (index 52, group = texture id), or null when absent/unsupported. To be followed by `forgetTexture`. */
  texture(textureId: number): Promise<DdsImage | null> {
    let known = this.textures.get(textureId);
    if (!known) {
      const image = (async () => {
        if (!(await this.client.hasGroup(Index.TexturesDds, textureId))) { this.notes.push(`texture ${textureId} missing`); return null; }
        const files = await this.client.groupFiles(Index.TexturesDds, textureId);
        const tf = decodeTextureFiles(files.values().next().value!);
        try { return decodeDds(tf.images[0]); }
        catch (e) { this.notes.push(`texture ${textureId}: ${(e as Error).message}`); return null; }
      })();
      this.textures.set(textureId, (known = { image, users: 0 }));
    }
    known.users++;
    return known.image;
  }

  /** An image is only needed until it is packed into the texture array. */
  forgetTexture(textureId: number) {
    const known = this.textures.get(textureId)!;
    if (--known.users > 0) return;
    this.textures.delete(textureId);
    this.client.forget(Index.TexturesDds, textureId);
    known.image.then((image) => { if (image) letGo(image.mips[0].data); }, () => {});
  }
}

export async function loadSquareTiles(client: CacheClient, sx: number, sy: number): Promise<NxtTiles | null> {
  const group = mapSquareGroup(sx, sy);
  if (!(await client.hasGroup(Index.MapSquares, group))) return null;
  const f = await client.file(Index.MapSquares, group, MapSquareFile.TilesNxt);
  return f ? decodeNxtTiles(f, client.build) : null;
}
