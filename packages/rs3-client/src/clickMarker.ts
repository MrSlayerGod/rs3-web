import { Index } from "../../rs3-formats/src/archive.ts";
import type { CacheClient } from "../../rs3-formats/src/client.ts";
import { decodeSpriteFrames } from "../../rs3-formats/src/sprite.ts";

/** The game's own click marker: four yellow frames (walking), then four red ones (using something). */
const MARKER_SPRITE = 299, FRAMES = 4, FRAME_MS = 100;

export type MarkerColour = "yellow" | "red";

/** Plays the marker where the player clicked: yellow for walking, red for using something. */
export async function loadClickMarker(cache: CacheClient): Promise<(x: number, y: number, colour: MarkerColour) => void> {
  const frames = decodeSpriteFrames((await cache.file(Index.Sprites, MARKER_SPRITE, 0))!);
  const canvas = document.createElement("canvas");
  canvas.width = frames[0].width; canvas.height = frames[0].height;
  canvas.style.cssText = "position: fixed; pointer-events: none; transform: translate(-50%, -50%)";
  const g = canvas.getContext("2d")!;
  let timer = 0;
  return (x, y, colour) => {
    clearInterval(timer);
    canvas.style.left = `${x}px`; canvas.style.top = `${y}px`;
    document.body.append(canvas);
    const first = colour === "red" ? FRAMES : 0;
    let frame = 0;
    const show = () => {
      if (frame === FRAMES) { clearInterval(timer); canvas.remove(); return; }
      g.putImageData(new ImageData(new Uint8ClampedArray(frames[first + frame++].rgba), canvas.width, canvas.height), 0, 0);
    };
    show();
    timer = window.setInterval(show, FRAME_MS);
  };
}
