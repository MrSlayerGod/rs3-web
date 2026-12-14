import { FROM_OTHER_SIDE, type Arrangement, type Edges, type InterfaceComponent } from "../../rs3-formats/src/interfaceComponent.ts";

export type Rect = { x: number; y: number; width: number; height: number };
export type AxisBox = Pick<InterfaceComponent,
  "x" | "y" | "width" | "height" | "xMode" | "yMode" | "widthMode" | "heightMode"> & Partial<Pick<InterfaceComponent, "aspect">>;
export const FRACTION = 16384;

function fraction(raw: number, extent: number) {
  return Math.floor(raw * extent / FRACTION);
}

export function axisSize(raw: number, mode: number, extent: number): number {
  switch (mode) {
    case 0: return raw;
    case 1: return extent - raw;
    case 2: return fraction(raw, extent);
    default: throw new Error(`Unsupported size mode ${mode}`);
  }
}

export function axisPosition(raw: number, mode: number, extent: number, size: number): number {
  const centre = Math.floor((extent - size) / 2);
  switch (mode) {
    case 0: return raw;
    case 1: return centre + raw;
    case 2: return extent - size - raw;
    case 3: return fraction(raw, extent);
    case 4: return centre + fraction(raw, extent);
    case 5: return extent - size - fraction(raw, extent);
    default: throw new Error(`Unsupported position mode ${mode}`);
  }
}

export function placeComponent(component: AxisBox, parent: Rect): Rect {
  // mode 4: as long as the other side says, in the given proportions
  const { widthMode, heightMode, aspect = { width: 1, height: 1 } } = component;
  let width = widthMode === FROM_OTHER_SIDE ? 0 : axisSize(component.width, widthMode, parent.width);
  const height = heightMode === FROM_OTHER_SIDE ? Math.floor(width * aspect.height / aspect.width) : axisSize(component.height, heightMode, parent.height);
  if (widthMode === FROM_OTHER_SIDE) width = Math.floor(height * aspect.width / aspect.height);
  return {
    x: parent.x + axisPosition(component.x, component.xMode, parent.width, width),
    y: parent.y + axisPosition(component.y, component.yMode, parent.height, height),
    width, height,
  };
}

export const shrink = ({ x, y, width, height }: Rect, by: Edges): Rect => ({ x: x + by.left, y: y + by.top, width: width - by.left - by.right, height: height - by.top - by.bottom });

/** Columns of an arrangement in cells. */
export const columns = ({ sized, cellWidth, spacing }: Extract<Arrangement, { line: null }>, width: number) => (sized ? Math.max(1, Math.floor((width - spacing) / (cellWidth + spacing))) : cellWidth);

/** How big a cell is: as said, or so that the number said fills the space. */
export function cellSize({ sized, cellWidth, cellHeight, spacing }: Extract<Arrangement, { line: null }>, { width, height }: { width: number; height: number }) {
  return sized ? { width: cellWidth, height: cellHeight } : { width: Math.floor(width / cellWidth) - spacing, height: Math.floor(height / cellHeight) - spacing };
}

/** The space each of the things in a layer has: all of it, unless the layer arranges them. */
export function spaces(content: InterfaceComponent["content"], around: Rect, inside: AxisBox[]): Rect[] {
  const { arrangement, groupBox } = content.kind === "layer" ? content : {}, space = groupBox ? shrink(around, groupBox.margins) : around;
  if (!arrangement) return inside.map(() => space);
  const { spacing } = arrangement;
  if (arrangement.line === null) {
    const { width, height } = cellSize(arrangement, space), across = columns(arrangement, space.width);
    return inside.map((_, i) => ({ x: space.x + spacing + (i % across) * (width + spacing), y: space.y + spacing + Math.floor(i / across) * (height + spacing), width, height }));
  }
  // in a line: those with a size of their own take that, the others share the rest
  const down = arrangement.line === "down", total = down ? space.height : space.width;
  const own = inside.map((one) => { const mode = down ? one.heightMode : one.widthMode; return mode === 1 ? null : axisSize(down ? one.height : one.width, mode, total); });
  const rest = total - spacing * (inside.length - 1) - own.reduce<number>((sum, size) => sum + (size ?? 0), 0), share = Math.floor(rest / own.filter((size) => size === null).length);
  let at = down ? space.y : space.x;
  return own.map((size) => {
    const long = size ?? share, start = at;
    at += long + spacing;
    return down ? { ...space, y: start, height: long } : { ...space, x: start, width: long };
  });
}
