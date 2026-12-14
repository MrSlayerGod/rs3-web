import { ByteReader, UnknownFormatError } from "./bytes.ts";
import { readParams } from "./configParts.ts";
import type { GameVars } from "./morph.ts";

/** Map element ("mel"): config index 2, group 36, file = id. Spec: docs/formats/mapicons.md §2. */
export interface MapElement {
  sprite?: number; hoverSprite?: number; background?: number; category?: number; legacyStyle: boolean;
  /** legacy switch (op 252 / 26): default and legacy record ids */
  switch?: { varbit: number; varp: number; value: number; defaultId: number; legacyId: number };
  /** an area on the world map: corners in tiles from the element, the colour inside and one for each edge (ARGB) */
  polygon?: { points: [x: number, y: number][]; fill: number; edges: number[] };
  other: Record<number, unknown>;
}

/** What the map has for a loc in place of a line: config group 34 (mapicons.md section 3). Without a picture it hides the line. */
export interface Mapscene { sprite?: number; /** as large as the loc */ fillsLoc?: true; other?: Record<number, unknown> }
export function decodeMapscene(data: Uint8Array): Mapscene {
  const r = new ByteReader(data), scene: Mapscene = {};
  for (let op = r.u8(); op !== 0; op = r.u8()) switch (op) {
    case 1: scene.sprite = r.varU32(); break;
    case 2: (scene.other ??= {})[op] = [r.u8(), r.u8(), r.u8()]; break;
    case 3: scene.fillsLoc = true; break;
    case 4: delete scene.sprite; break;
    case 5: (scene.other ??= {})[op] = true; break;
    default: throw new UnknownFormatError("mapscene", `unknown opcode ${op} at ${r.pos - 1}`);
  }
  return scene;
}

/** Where an element shows (op 7). One that does not say is for the world map only. */
const ON_WORLD_MAP = 1, ON_MINIMAP = 2;
export const onWorldMap = ({ other }: MapElement) => ((other[7] as number | undefined ?? ON_WORLD_MAP) & ON_WORLD_MAP) !== 0;
export const onMinimap = ({ other }: MapElement) => ((other[7] as number | undefined ?? ON_WORLD_MAP) & ON_MINIMAP) !== 0;

/** How large its icon is on the minimap; the client's graphics defaults (index 28, group 3, op 21) have it for one that does not say. */
const ICON_PERCENT = 80;
export const iconPercent = ({ other }: MapElement) => (other[28] as number | undefined) || ICON_PERCENT;

type Variable = { varbit: number; varp: number };
/** Opcodes with a variable and the range it must be in for the element to show: how a quest has an icon for each of its states. */
const CONDITIONS = [9, 20, 250, 251];
const valueOf = ({ varbit, varp }: Variable, vars: GameVars) => (varbit !== 0xffff && varbit !== 0xffffff ? vars.varbit(varbit) : varp !== 0xffff ? vars.varp(varp) : undefined);
const allowed = ({ other }: MapElement, vars: GameVars) => CONDITIONS.every((op) => {
  const condition = other[op] as Variable & { lower: number; upper: number } | undefined, value = condition && valueOf(condition, vars);
  return value === undefined || (value >= condition!.lower && value <= condition!.upper);
});

/** What an element shows a player now where `isFor` says: itself or the one for their style of icons; undefined when something hides it. */
export function shownElement(id: number, element: (id: number) => MapElement | undefined, vars: GameVars, isFor: (element: MapElement) => boolean): MapElement | undefined {
  const base = element(id);
  if (!base || !allowed(base, vars)) return undefined;
  const change = base.switch, shown = change ? element(valueOf(change, vars) === change.value ? change.legacyId : change.defaultId) : base;
  return shown && isFor(shown) && (shown === base || allowed(shown, vars)) ? shown : undefined;
}

export function decodeMapElement(data: Uint8Array): MapElement {
  const r = new ByteReader(data);
  const t: MapElement = { legacyStyle: false, other: {} };
  const rgb = () => [r.u8(), r.u8(), r.u8()];
  const toggle = (vb24: boolean) => ({ varbit: vb24 ? r.u24() : r.u16(), varp: r.u16(), lower: r.i32(), upper: r.i32() });
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: t.sprite = r.varU32(); break;
      case 2: t.hoverSprite = r.varU32(); break;
      case 25: t.background = r.varU32(); break;
      case 19: t.category = r.u16(); break;
      case 28: t.legacyStyle = true; t.other[op] = r.u8(); break;
      case 3: case 10: case 11: case 17: t.other[op] = r.cstring(); break;
      case 4: case 5: t.other[op] = rgb(); break;
      case 6: case 7: case 8: case 30: t.other[op] = r.u8(); break;
      case 9: case 20: t.other[op] = toggle(false); break;
      case 250: case 251: t.other[op] = toggle(true); break;
      case 21: case 22: t.other[op] = r.i32(); break;
      case 26: t.switch = { varbit: r.u16(), varp: r.u16(), value: r.u8(), defaultId: r.u16(), legacyId: r.u16() }; break;
      case 252: t.switch = { varbit: r.u24(), varp: r.u16(), value: r.u8(), defaultId: r.u16(), legacyId: r.u16() }; break;
      case 15: {
        const n = r.u8(), points = Array.from({ length: n }, (): [number, number] => [r.i16(), r.i16()]);
        const fill = r.u32(), colours = Array.from({ length: r.u8() }, () => r.u32());
        t.polygon = { points, fill, edges: Array.from({ length: n }, () => colours[r.u8()] ?? 0) }; break;
      }
      case 249: t.other[op] = readParams(r); break;
      default: throw new UnknownFormatError("mapelement", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("mapelement", `${r.remaining} trailing bytes`);
  return t;
}
