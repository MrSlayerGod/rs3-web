import { CacheClient } from "../../rs3-formats/src/client.ts";
import { decodeFontMetrics, FONT_METRICS_INDEX, type FontMetrics } from "../../rs3-formats/src/fontMetrics.ts";
import { decodeInterfaceComponent, INTERFACE_INDEX } from "../../rs3-formats/src/interfaceComponent.ts";
import { decodeSprite, type SpriteImage } from "../../rs3-formats/src/sprite.ts";
import { collectLobbyReferences, LOBBY_GROUPS } from "./lobby.ts";

type Bitmap = Extract<FontMetrics, { kind: "bitmap" }>;
type Vector = Extract<FontMetrics, { kind: "vector" }>;
export type LobbyFont = { metrics: Bitmap; sheet: SpriteImage } | { metrics: Vector; face: Uint8Array };

export async function loadLobbyAssets(cache: CacheClient) {
  const groups = new Map(await Promise.all(LOBBY_GROUPS.map(async group => {
    const files = await cache.groupFiles(INTERFACE_INDEX, group);
    return [group, new Map([...files].map(([id, bytes]) => [id, decodeInterfaceComponent(bytes)]))] as const;
  })));
  const references = collectLobbyReferences(groups);
  const missing: string[] = [];
  const sprites = new Map<number, SpriteImage>();
  const fonts = new Map<number, LobbyFont>();
  const pendingSprites = new Map<number, Promise<SpriteImage>>();
  const pendingFaces = new Map<number, Promise<Uint8Array>>();

  async function file(index: number, id: number) {
    const bytes = await cache.file(index, id, 0);
    if (!bytes) throw new Error(`missing file 0 in group ${index}:${id}`);
    return bytes;
  }

  function sprite(id: number) {
    let pending = pendingSprites.get(id);
    if (!pending) {
      pending = file(8, id).then(decodeSprite);
      pendingSprites.set(id, pending);
    }
    return pending;
  }

  function face(id: number) {
    let pending = pendingFaces.get(id);
    if (!pending) {
      pending = file(59, id).then(data => {
        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        if (view.getUint32(0) !== 0x10000) throw new Error(`invalid TrueType header in 59:${id}`);
        const count = view.getUint16(4);
        if (count < 1 || 12 + count * 16 > data.length) throw new Error(`invalid table directory in 59:${id}`);
        for (let i = 0; i < count; i++) {
          const offset = 12 + i * 16;
          if (view.getUint32(offset + 8) + view.getUint32(offset + 12) > data.length) {
            throw new Error(`truncated table in 59:${id}`);
          }
        }
        return data;
      });
      pendingFaces.set(id, pending);
    }
    return pending;
  }

  await Promise.all([
    ...[...references.sprites].map(async id => {
      try { sprites.set(id, await sprite(id & 0xffffff)); }
      catch (error) { missing.push(`sprite ${id}: ${(error as Error).message}`); }
    }),
    ...[...references.fonts].map(async id => {
      try {
        const metrics = decodeFontMetrics(await file(FONT_METRICS_INDEX, id));
        if (metrics.kind === "vector") {
          fonts.set(id, { metrics, face: await face(metrics.sourceId) });
        } else {
          const sheet = await sprite(metrics.spriteId ?? id);
          if (sheet.width !== metrics.sheetWidth || sheet.height !== metrics.sheetHeight) {
            throw new Error("glyph sheet dimensions differ from its metrics");
          }
          if (metrics.glyphs.some(g => g.width && g.height &&
            (g.x + g.width > sheet.width || g.y + g.height > sheet.height))) {
            throw new Error("glyph lies outside its sheet");
          }
          fonts.set(id, { metrics, sheet });
        }
      } catch (error) { missing.push(`font ${id}: ${(error as Error).message}`); }
    }),
  ]);

  return { groups, sprites, fonts, missing: missing.sort(), references };
}

