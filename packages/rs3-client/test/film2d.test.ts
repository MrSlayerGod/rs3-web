import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { FilmPlayer, fitted } from "../src/film2d.ts";

/** A film of 6 seconds with one sound all along: two pictures, 100 from 0 to 3, 200 from 3 to 6. */
function bytes() {
  const out: number[] = [], u16 = (v: number) => out.push(v >> 8, v & 255), u32 = (v: number) => { u16(v >>> 16); u16(v & 65535); }, f32 = (v: number) => out.push(...new Uint8Array(new Float32Array([v]).buffer).reverse()), text = (t: string) => out.push(0, ...Buffer.from(t), 0);
  out.push(1); u16(1920); u16(1080); u16(5993); out.push(3);
  for (const [sprite, start, end] of [[100, 0, 3], [200, 3, 6]]) {
    text("shot"); f32(start); f32(end); out.push(1);
    text("picture"); u16(1); u16(1); u32(sprite);
    for (const values of [1, 1, 2, 2]) { out.push(1); f32(0); for (let i = 0; i < values; i++) f32(1); }
    out.push(0, 0);
  }
  text("sound"); f32(0); f32(6); out.push(0, 1); text("voice"); u32(7); out.push(0);
  return Uint8Array.from(out);
}
/** A sprite of one white pixel. */
const PIXEL = Uint8Array.of(0, 0, 0, 1, 0, 1, 255, 255, 255, 0x80, 0);
const settled = () => new Promise((r) => setTimeout(r, 2));

async function play({ film = bytes(), lacks = [] as number[] } = {}) {
  const made = { open: 0 }, log: string[] = [], ready = new Map<number, () => void>();
  class Bitmap { width = 1; height = 1; constructor() { made.open++; } close() { made.open--; } }
  Object.assign(globalThis, { ImageBitmap: Bitmap, ImageData: class {}, createImageBitmap: async () => new Bitmap() });
  const cache = {
    groupFiles: async (major: number, group: number) => {
      if (major === 66) return new Map([[0, film]]);
      log.push(`get ${group}`);
      await new Promise<void>((resolve) => ready.set(group, resolve));
      if (lacks.includes(group)) throw new Error("not there");
      return new Map([[0, PIXEL]]);
    },
    forget() {}, fileById: async () => undefined,
  };
  const sound = {
    load: async (id: number) => { log.push(`load ${id}`); return { duration: 6 }; }, passed: (s: number) => s,
    play: (id: number, _: unknown, at: number) => { if (!log.includes(`play ${id}`)) log.push(`play ${id}`); assert.ok(at >= 0); }, stop() {}, wait() { if (log.at(-1) !== "wait") log.push("wait"); }, end() { log.push("silence"); },
  };
  let ends = 0;
  const player = new FilmPlayer(2, cache as never, sound as never, () => { ends++; });
  await settled();
  return { player, log, made, get ends() { return ends; }, async come(group: number) { ready.get(group)!(); await settled(); }, async pass(seconds: number, shown = true) { const is = player.update(seconds * 1000, shown); await settled(); return is; } };
}

test("a film begins with its pictures and sound there, waits for what is late, and drops what is over", async () => {
  const on = await play();
  await on.pass(1); await on.pass(1);
  assert.deepEqual([on.player.time, on.log.filter((line) => line !== "wait")], [0, ["load 7", "get 100"]]);
  await on.come(100); await on.pass(0.1); await on.pass(1);
  assert.deepEqual([on.player.time, on.log.includes("play 7"), on.made.open], [1, true, 1]);
  await on.pass(1); assert.equal(on.log.at(-1), "get 200", "the next picture is asked for before it is needed");
  await on.pass(1.5); await on.pass(1); await on.pass(1);
  assert.deepEqual([on.player.time, on.log.at(-1)], [3.5, "wait"]);
  await on.come(200); await on.pass(1);
  assert.deepEqual([on.player.time, on.made.open, on.ends], [4.5, 1, 0]);
  await on.pass(2); await on.pass(2);
  assert.deepEqual([on.ends, on.made.open, on.log.at(-1)], [1, 0, "silence"], "it says once that it is over");
});

test("it stops without a word when its window goes, also before that ever came", async () => {
  const on = await play();
  await on.pass(0); await on.come(100); await on.pass(0); await on.pass(1);
  assert.equal(await on.pass(0, false), false);
  assert.deepEqual([on.ends, on.made.open, on.log.at(-1)], [0, 0, "silence"]);
  const unseen = await play();
  assert.equal(await unseen.pass(5, false), true);
  assert.equal(await unseen.pass(6, false), false);
});

test("what the cache does not have is left out, and a film that can't be read is over", async () => {
  const said = console.error; console.error = () => {};
  try {
    const on = await play({ lacks: [100] });
    await on.pass(0); await on.come(100); await on.pass(0); await on.pass(1);
    assert.equal(on.player.time, 1);
    assert.equal((await play({ film: Uint8Array.of(9) })).ends, 1);
  } finally { console.error = said; }
});

test("a film is as large as it fits, in the middle", () => {
  const FILM = { width: 1920, height: 1080 };
  assert.deepEqual(fitted(FILM, { x: 0, y: 0, width: 960, height: 1000 }), { x: 0, y: 230, width: 960, height: 540, scale: 0.5 });
  assert.deepEqual(fitted(FILM, { x: 10, y: 0, width: 2920, height: 1080 }), { x: 510, y: 0, width: 1920, height: 1080, scale: 1 });
});

const noCache = !fs.existsSync(path.resolve(import.meta.dirname, "../../../.local/cache", String(PINNED_CACHE.id), "255/255.dat")) || !fs.existsSync(path.resolve(import.meta.dirname, "../../../.local/cs2/opcodes-952-named.json"));
test("the game's scripts make the place for a film over the whole screen, with the font of its subtitles, and the button only when it may be skipped", { skip: noCache && "no local mirror" }, async () => {
  const { startGame } = await import("../../../tools/ui/game.ts"), { film } = await import("../../rs3-server/src/content/film.ts"), { FILM_TYPE } = await import("../../rs3-ui/src/hud/filmCommands.ts");
  const game = await startGame(), { hud, player } = game, BUTTON = (1197 << 16) | 2, NOTO_22 = 217;
  const look = async (skip: boolean) => {
    player.start(() => film(player, 2, { skip }));
    await game.ticks(2);
    const place = [...hud.layout().shown.values()].find(({ definition: { content } }) => content.kind === "opaque" && content.type === FILM_TYPE);
    return [place?.box, hud.layout().shown.has(BUTTON), hud.subtitleFont];
  };
  const whole = { x: 0, y: 0, width: 1600, height: 900 };
  assert.deepEqual(await look(false), [whole, false, NOTO_22]);
  player.interrupt(); await game.ticks(2);
  assert.deepEqual([hud.holder(1197), hud.layout().shown.has(BUTTON)], [undefined, false]);
  assert.deepEqual(await look(true), [whole, true, NOTO_22]);
  assert.deepEqual(game.errors, []);
});
