import { CacheClient } from "../../rs3-formats/src/client.ts";
import type { SpriteImage } from "../../rs3-formats/src/sprite.ts";
import { placeLobby, type PlacedComponent } from "./lobby.ts";
import { loadLobbyAssets, type LobbyFont } from "./lobbyAssets.ts";
import type { Rect } from "./layout.ts";

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D unavailable");
  return { canvas, context };
}

function spriteCanvas(sprite: SpriteImage) {
  const { canvas, context } = makeCanvas(sprite.width, sprite.height);
  const rgba = context.createImageData(sprite.width, sprite.height);
  rgba.data.set(sprite.rgba);
  context.putImageData(rgba, 0, 0);
  return canvas;
}

const rgb = (colour: number) => `#${(colour & 0xffffff).toString(16).padStart(6, "0")}`;
const justify = (space: number, size: number, alignment: number) =>
  alignment === 1 ? Math.floor((space - size) / 2) : alignment === 2 ? space - size : 0;

const specialChars = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
function glyphIndex(character: string): number {
  const code = character.codePointAt(0)!;
  if (code < 256) return code;
  const special = specialChars.indexOf(character);
  return special >= 0 ? 128 + special : 63;
}

function plainLines(text: string): string[] {
  return text.replace(/<lt>/gi, "\uE000").replace(/<gt>/gi, "\uE001")
    .replace(/<br>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/\uE000/g, "<").replace(/\uE001/g, ">").split("\n");
}

type TextComponent = Extract<PlacedComponent["definition"]["content"], { kind: "text" }>;

function drawVectorText(ctx: CanvasRenderingContext2D, box: Rect, content: TextComponent, family: string, size: number) {
  const lines = plainLines(content.text);
  const step = content.lineHeight || size;
  ctx.font = `${size}px "${family}"`;
  ctx.textBaseline = "alphabetic";
  const extent = ctx.measureText("Hg");
  const ascent = extent.fontBoundingBoxAscent ?? size;
  const height = ascent + (extent.fontBoundingBoxDescent ?? 0);
  const y = box.y + justify(box.height, height + (lines.length - 1) * step, content.verticalAlign) + ascent;
  for (const [index, line] of lines.entries()) {
    const x = box.x + justify(box.width, ctx.measureText(line).width, content.horizontalAlign);
    if (content.shadow) {
      ctx.fillStyle = "#000";
      ctx.fillText(line, x + 1, y + index * step + 1);
    }
    ctx.fillStyle = rgb(content.colour);
    ctx.fillText(line, x, y + index * step);
  }
}

function drawBitmapText(ctx: CanvasRenderingContext2D, box: Rect, content: TextComponent,
  font: Extract<LobbyFont, { sheet: SpriteImage }>, atlas: (colour: number) => HTMLCanvasElement) {
  const { metrics } = font;
  const scale = metrics.scale || 1;
  const height = (metrics.maxAscent + metrics.maxDescent) / scale;
  const glyphOrigin = ((metrics.baseline ?? metrics.uppercaseAscent) - metrics.maxAscent) / scale;
  const step = content.lineHeight || height;
  const lines = plainLines(content.text);
  const top = box.y + justify(box.height, height + (lines.length - 1) * step, content.verticalAlign);
  for (const [index, line] of lines.entries()) {
    const glyphs = Array.from(line, character => {
      const glyph = metrics.glyphs[glyphIndex(character)];
      return { glyph, advance: (glyph.width || (character === " " ? metrics.median / 3 : 0)) / scale };
    });
    let x = box.x + justify(box.width, glyphs.reduce((sum, item) => sum + item.advance, 0), content.horizontalAlign);
    for (const { glyph, advance } of glyphs) {
      if (glyph.width && glyph.height) {
        const y = top + index * step + glyph.bearingY / scale - glyphOrigin;
        if (content.shadow) {
          ctx.drawImage(atlas(0), glyph.x, glyph.y, glyph.width, glyph.height,
            x + 1, y + 1, glyph.width / scale, glyph.height / scale);
        }
        ctx.drawImage(atlas(content.colour), glyph.x, glyph.y, glyph.width, glyph.height,
          x, y, glyph.width / scale, glyph.height / scale);
      }
      x += advance;
    }
  }
}

export async function drawStaticLobby(canvas: HTMLCanvasElement, cacheBase: string) {
  const cache = await CacheClient.connect(cacheBase);
  const assets = await loadLobbyAssets(cache);
  const vectorFaces = new Map<number, string>();
  const spriteImages = new Map([...assets.sprites].map(([id, sprite]) => [id, spriteCanvas(sprite)]));
  const glyphSheets = new Map<number, HTMLCanvasElement>();
  for (const [id, font] of assets.fonts) {
    if ("sheet" in font) {
      glyphSheets.set(id, spriteCanvas(font.sheet));
      continue;
    }
    const sourceId = font.metrics.kind === "vector" ? font.metrics.sourceId : id;
    if (vectorFaces.has(sourceId)) continue;
    const name = `RS3Local${cache.cacheId}Face${sourceId}`;
    const face = new FontFace(name, Uint8Array.from(font.face).buffer);
    try {
      await face.load();
      document.fonts.add(face);
      vectorFaces.set(sourceId, name);
    } catch (error) { assets.missing.push(`vector face ${sourceId}: ${(error as Error).message}`); }
  }
  const tinted = new Map<string, HTMLCanvasElement>();
  function atlas(id: number, colour: number) {
    const key = `${id}:${colour & 0xffffff}`;
    let image = tinted.get(key);
    if (!image) {
      const sheet = glyphSheets.get(id)!;
      const out = makeCanvas(sheet.width, sheet.height);
      out.context.drawImage(sheet, 0, 0);
      out.context.globalCompositeOperation = "source-in";
      out.context.fillStyle = rgb(colour);
      out.context.fillRect(0, 0, sheet.width, sheet.height);
      image = out.canvas;
      tinted.set(key, image);
    }
    return image;
  }

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D unavailable");
  const ctx = context;
  const viewport = { x: 0, y: 0, width: canvas.width, height: canvas.height };
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const unresolved: string[] = [];
  let drawn = 0;
  function paint(nodes: PlacedComponent[], clip: Rect) {
    for (const { group, id, box, definition, children } of nodes) {
      const { x, y, width, height } = box;
      const { content } = definition;
      if (content.kind === "line") {
        ctx.strokeStyle = rgb(content.colour);
        ctx.lineWidth = Math.max(1, content.width);
        ctx.beginPath();
        ctx.moveTo(x, content.reversed ? y + height : y);
        ctx.lineTo(x + width, content.reversed ? y : y + height);
        ctx.stroke();
        drawn++;
        continue;
      }
      const left = Math.max(clip.x, x);
      const top = Math.max(clip.y, y);
      const right = Math.min(clip.x + clip.width, x + width);
      const bottom = Math.min(clip.y + clip.height, y + height);
      if (right <= left || bottom <= top) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();

      switch (content.kind) {
        case "layer": paint(children, { x: left, y: top, width: right - left, height: bottom - top }); break;
        case "rectangle":
          ctx.globalAlpha = 1 - content.transparency / 255;
          ctx.fillStyle = ctx.strokeStyle = rgb(content.colour);
          if (content.fillFlags & 1) ctx.fillRect(x, y, width, height);
          else ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
          drawn++;
          break;
        case "graphic": {
          const image = content.spriteId == null ? undefined : spriteImages.get(content.spriteId);
          if (!image) break;
          ctx.globalAlpha = 1 - content.transparency / 255;
          ctx.translate(x + width / 2, y + height / 2);
          ctx.rotate(-content.rotation * Math.PI * 2 / 65536);
          ctx.scale(content.flipHorizontal ? -1 : 1, content.flipVertical ? -1 : 1);
          if (content.flags & 1) {
            const pattern = ctx.createPattern(image, "repeat");
            if (pattern) { ctx.fillStyle = pattern; ctx.fillRect(-width / 2, -height / 2, width, height); }
          } else {
            ctx.drawImage(image, -width / 2, -height / 2, width, height);
          }
          drawn++;
          break;
        }
        case "text": {
          if (!content.text || content.fontId == null) break;
          const font = assets.fonts.get(content.fontId);
          if (!font) break;
          ctx.globalAlpha = 1 - content.transparency / 255;
          if ("sheet" in font) drawBitmapText(ctx, box, content, font, colour => atlas(content.fontId!, colour));
          else if (font.metrics.kind === "vector") {
            const family = vectorFaces.get(font.metrics.sourceId);
            if (!family) break;
            drawVectorText(ctx, box, content, family, font.metrics.size);
          }
          drawn++;
          break;
        }
        case "opaque": unresolved.push(`${group}:${id} type ${content.type}`); break;
        case "model": if (content.id >= 0) unresolved.push(`${group}:${id} model ${content.id}`); break;
      }
      ctx.restore();
    }
  }

  const placed = placeLobby(assets.groups, viewport);
  paint(placed, viewport);
  return {
    pin: cache.cacheId, groups: assets.groups.size, drawn,
    sprites: assets.sprites.size, fonts: assets.fonts.size, modelReferences: [...assets.references.models],
    missing: assets.missing, unresolved,
  };
}
