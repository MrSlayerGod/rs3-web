export const css = (colour: number) => `#${(colour & 0xffffff).toString(16).padStart(6, "0")}`;

/** A canvas apart from the page; `readOften` when its pixels are asked for, not only drawn. */
export function canvasOf(width: number, height: number, readOften = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  return { canvas, g: canvas.getContext("2d", { willReadFrequently: readOften })! };
}

/** A canvas with these pixels on it. */
export function pictureOf({ width, height, rgba }: { width: number; height: number; rgba: ArrayLike<number> }) {
  const { canvas, g } = canvasOf(width, height);
  g.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  return canvas;
}
