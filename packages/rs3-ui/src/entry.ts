import { CacheClient } from "../../rs3-formats/src/client.ts";
import { decodeFontMetrics, FONT_METRICS_INDEX } from "../../rs3-formats/src/fontMetrics.ts";
import { decodeInterfaceComponent, INTERFACE_INDEX, type InterfaceComponent } from "../../rs3-formats/src/interfaceComponent.ts";
import { decodeSprite } from "../../rs3-formats/src/sprite.ts";

type Components = ReadonlyMap<number, InterfaceComponent>;

const groupIds = { login: 744, lobby: 906, worldSelect: 910 } as const;

export function decodeComponents(files: ReadonlyMap<number, Uint8Array>): Components {
  return new Map([...files].map(([id, bytes]) => [id, decodeInterfaceComponent(bytes)]));
}

function component(group: Components, id: number, kind: InterfaceComponent["content"]["kind"]) {
  const definition = group.get(id);
  if (!definition || definition.content.kind !== kind || (definition.visibilityFlags & 1)) {
    throw new Error(`Expected visible ${kind} component ${id}`);
  }
  return definition;
}

function requireParent(group: Components, id: number, ancestor: number) {
  const visited = new Set<number>();
  for (let parent = group.get(id)?.parent; parent != null && !visited.has(parent); parent = group.get(parent)?.parent) {
    if (parent === ancestor) return;
    visited.add(parent);
  }
  throw new Error(`Expected component ${id} under ${ancestor}`);
}

function label(group: Components, id: number, ancestor: number) {
  requireParent(group, id, ancestor);
  const c = component(group, id, "text");
  if (c.content.kind !== "text" || !c.content.text) throw new Error(`Missing component ${id} label`);
  return { id, text: c.content.text, fontId: c.content.fontId };
}

function graphic(group: Components, id: number, ancestor: number) {
  requireParent(group, id, ancestor);
  const c = component(group, id, "graphic");
  if (c.content.kind !== "graphic" || c.content.spriteId == null) throw new Error(`Missing component ${id} sprite`);
  return { id, spriteId: c.content.spriteId, width: c.width, height: c.height };
}

function action(group: Components, id: number, parent: number) {
  requireParent(group, id, parent);
  const definition = component(group, id, "layer");
  const name = definition.menuOptions.find(option => option.trim());
  if (!name) throw new Error(`Missing component ${id} menu action`);
  return { id, name };
}

export function bindEntryComponents(login: Components, lobby: Components, worldSelect: Components) {
  requireParent(login, 97, 95);
  requireParent(login, 120, 118);
  requireParent(login, 137, 94);
  const user = component(login, 95, "layer");
  const password = component(login, 118, "layer");
  return {
    username: { label: label(login, 96, 95), controlId: 97, width: user.width },
    password: { label: label(login, 119, 118), controlId: 120, width: password.width },
    signIn: { label: label(login, 142, 137), controlId: 137 },
    welcome: label(lobby, 118, 112),
    play: { label: label(lobby, 83, 66), action: action(lobby, 82, 66) },
    worldSelect: {
      icon: graphic(lobby, 65, 63),
      action: action(lobby, 63, 60),
      title: label(worldSelect, 7, 6),
      column: label(worldSelect, 33, 30),
    },
  };
}

function canvas(width: number, height: number) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const context = element.getContext("2d");
  if (!context) throw new Error("Cannot render a cache sprite without Canvas 2D");
  return { element, context };
}

export async function loadEntryInterfaces(cacheBase: string) {
  const cache = await CacheClient.connect(cacheBase);
  const [login, lobby, worldSelect] = await Promise.all(Object.values(groupIds).map(async group =>
    decodeComponents(await cache.groupFiles(INTERFACE_INDEX, group))));
  const definitions = bindEntryComponents(login, lobby, worldSelect);
  const sprites = new Map<number, Promise<HTMLCanvasElement>>();
  const loadSprite = (id: number) => {
    let sprite = sprites.get(id);
    if (!sprite) {
      sprite = cache.file(8, id, 0).then(bytes => {
        if (!bytes) throw new Error(`Missing cache sprite ${id}`);
        const decoded = decodeSprite(bytes);
        const { element, context } = canvas(decoded.width, decoded.height);
        const rgba = context.createImageData(decoded.width, decoded.height);
        rgba.data.set(decoded.rgba);
        context.putImageData(rgba, 0, 0);
        return element;
      });
      sprites.set(id, sprite);
    }
    return sprite;
  };

  const fonts = new Map<number, ReturnType<typeof loadFont>>();
  async function loadFont(id: number) {
    const bytes = await cache.file(FONT_METRICS_INDEX, id, 0);
    if (!bytes) throw new Error(`Missing cache font metrics ${id}`);
    const metrics = decodeFontMetrics(bytes);
    if (metrics.kind !== "bitmap" || metrics.spriteId == null) return null;
    const sheet = await loadSprite(metrics.spriteId);
    if (sheet.width !== metrics.sheetWidth || sheet.height !== metrics.sheetHeight) {
      throw new Error(`Cache font ${id} sheet dimensions differ from its metrics`);
    }
    return { metrics, sheet };
  }

  type Label = ReturnType<typeof label>;
  async function renderText(definition: Label, colour: string) {
    if (definition.fontId == null) return null;
    let pending = fonts.get(definition.fontId);
    if (!pending) {
      pending = loadFont(definition.fontId);
      fonts.set(definition.fontId, pending);
    }
    const font = await pending;
    if (!font) return null;
    const { metrics, sheet } = font;
    const glyphs = Array.from(definition.text, character => metrics.glyphs[character.charCodeAt(0)]);
    if (!glyphs.length || glyphs.some(glyph => !glyph)) return null;
    const scale = metrics.scale || 1;
    const width = glyphs.reduce((sum, glyph) => sum + glyph.width, 0);
    const height = Math.max(...glyphs.map(glyph => glyph.bearingY + glyph.height));
    if (!width || !height) return null;
    const { element, context } = canvas(width, height);
    let x = 0;
    for (const glyph of glyphs) {
      if (glyph.width && glyph.height) {
        context.drawImage(sheet, glyph.x, glyph.y, glyph.width, glyph.height,
          x, glyph.bearingY, glyph.width, glyph.height);
      }
      x += glyph.width;
    }
    context.globalCompositeOperation = "source-in";
    context.fillStyle = colour;
    context.fillRect(0, 0, width, height);
    return { src: element.toDataURL(), width: width / scale, height: height / scale };
  }

  const [username, password, signIn, welcome, play, worldSelectTitle, worldIcon] = await Promise.all([
    renderText(definitions.username.label, "#eef6f5"),
    renderText(definitions.password.label, "#eef6f5"),
    renderText(definitions.signIn.label, "#102723"),
    renderText(definitions.welcome, "#eef6f5"),
    renderText(definitions.play.label, "#102723"),
    renderText(definitions.worldSelect.title, "#eef6f5"),
    loadSprite(definitions.worldSelect.icon.spriteId),
  ]);
  return { cacheId: cache.cacheId, ...definitions, artwork: { username, password, signIn, welcome, play,
    worldSelectTitle, worldIcon: worldIcon.toDataURL() } };
}
