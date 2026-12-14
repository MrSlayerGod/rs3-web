type Pixels = { width: number; height: number; data: Uint8ClampedArray };

/** Half as large: each pixel is the middle of four. */
function halved({ width, height, data }: Pixels): Pixels {
  const w = Math.max(1, width >> 1), h = Math.max(1, height >> 1), half = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
    const at = (i: number, j: number) => data[(Math.min(height - 1, y * 2 + j) * width + Math.min(width - 1, x * 2 + i)) * 4 + c];
    half[(y * w + x) * 4 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
  }
  return { width: w, height: h, data: half };
}

/**
 * A sprite of the world map as the graphics card scales it for the game, with smaller copies of it (mipmaps) when it shrinks. It lies half a
 * pixel to the right and down, so it takes a pixel more than its size both ways. Between a pixel and an empty one, which is black, it
 * darkens: that is what outlines the trees and makes the wheat brown (docs/formats/mapicons.md section 9).
 */
export function scaledByCard(image: Pixels, width: number, height: number) {
  const smaller = Math.max(0, Math.log2(Math.max(image.width / width, image.height / height))), levels = [image];
  while (levels.length < smaller + 1 && levels.at(-1)!.width * levels.at(-1)!.height > 1) levels.push(halved(levels.at(-1)!));
  const first = Math.min(Math.floor(smaller), levels.length - 1), second = Math.min(first + 1, levels.length - 1), share = smaller - Math.floor(smaller);
  const sample = ({ width: w, height: h, data }: Pixels, x: number, y: number, c: number) => {
    const u = (x * w) / width - 0.5, v = (y * h) / height - 0.5, left = Math.floor(u), top = Math.floor(v), right = u - left, low = v - top;
    const at = (i: number, j: number) => i < 0 || j < 0 || i >= w || j >= h ? 0 : data[(j * w + i) * 4 + c];
    return (at(left, top) * (1 - right) + at(left + 1, top) * right) * (1 - low) + (at(left, top + 1) * (1 - right) + at(left + 1, top + 1) * right) * low;
  };
  const scaled = new Uint8ClampedArray((width + 1) * (height + 1) * 4);
  for (let y = 0, i = 0; y <= height; y++) for (let x = 0; x <= width; x++) for (let c = 0; c < 4; c++, i++)
    scaled[i] = sample(levels[first], x, y, c) * (1 - share) + (share ? sample(levels[second], x, y, c) * share : 0);
  return scaled;
}
