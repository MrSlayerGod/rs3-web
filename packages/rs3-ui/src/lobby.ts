import type { InterfaceComponent } from "../../rs3-formats/src/interfaceComponent.ts";
import { placeComponent, type Rect } from "./layout.ts";

export const LOBBY_ROOT = 906;

/** Capture R01, mount targets and group IDs in packet order. */
export const LOBBY_MOUNTS = [
  [45, 907], [46, 910], [47, 909], [49, 912], [48, 589], [50, 911], [145, 914],
  [146, 915], [147, 913], [155, 815], [149, 803], [150, 822], [101, 825],
  [102, 821], [100, 808], [152, 820], [148, 811], [52, 826], [140, 801], [141, 814],
] as const;

export const LOBBY_GROUPS = [LOBBY_ROOT, ...LOBBY_MOUNTS.map(([, group]) => group)];

export type Groups = ReadonlyMap<number, ReadonlyMap<number, InterfaceComponent>>;
export type PlacedComponent = { group: number; id: number; definition: InterfaceComponent; box: Rect; children: PlacedComponent[] };

export function placeLobby(groups: Groups, viewport: Rect): PlacedComponent[] {
  const byGroup = new Map<number, Map<number | null, Array<[number, InterfaceComponent]>>>();
  for (const [group, components] of groups) {
    const byParent = new Map<number | null, Array<[number, InterfaceComponent]>>();
    for (const [id, definition] of components) {
      const siblings = byParent.get(definition.parent) ?? [];
      siblings.push([id, definition]);
      byParent.set(definition.parent, siblings);
    }
    byGroup.set(group, byParent);
  }

  const mounts = new Map<number, number>(LOBBY_MOUNTS);
  function visit(group: number, parent: number | null, space: Rect): PlacedComponent[] {
    const siblings = byGroup.get(group)?.get(parent) ?? [];
    const result: PlacedComponent[] = [];
    for (const [id, definition] of siblings) {
      // The low bit hides the component. Bit 1 is also present on active input regions.
      if (definition.visibilityFlags & 1) continue;
      const box = placeComponent(definition, space);
      const content = definition.content;
      const childSpace = content.kind === "layer" ? {
        ...box, width: content.scrollWidth || box.width, height: content.scrollHeight || box.height,
      } : box;
      const children = visit(group, id, childSpace);
      const mount = group === LOBBY_ROOT ? mounts.get(id) : undefined;
      if (mount !== undefined) children.push(...visit(mount, null, childSpace));
      result.push({ group, id, definition, box, children });
    }
    return result;
  }

  return visit(LOBBY_ROOT, null, viewport);
}

export function collectLobbyReferences(groups: Groups) {
  const sprites = new Set<number>();
  const fonts = new Set<number>();
  const models = new Set<number>();
  for (const components of groups.values()) {
    for (const { content } of components.values()) {
      if (content.kind === "graphic" && content.spriteId != null) sprites.add(content.spriteId);
      if (content.kind === "text" && content.fontId != null) fonts.add(content.fontId);
      if (content.kind === "model" && content.id >= 0) models.add(content.id);
    }
  }
  return { sprites, fonts, models };
}
