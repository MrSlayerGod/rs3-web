import { test } from "node:test";
import assert from "node:assert/strict";
import { Animator, NO_ITEM, pickStand, stanceSequence, timeIn, type Sequence } from "../src/entities/animation.ts";
import { Effect, flight } from "../src/entities/effects.ts";
import type { Configs } from "../src/entities/configs.ts";
import { arrowOnGround, tilesAlong } from "../src/entities/hints.ts";
import { shownId } from "../../rs3-formats/src/morph.ts";
import { MovingLocs } from "../src/entities/movingLocs.ts";
import { Overhead } from "../src/entities/overhead.ts";
import { lookFrom } from "../src/entities/player.ts";
import { levelColour, npcEntries } from "../src/entities/worldMenu.ts";
import type { MovingLoc } from "../../rs3-render/src/locScene.ts";
import { pointOf } from "../src/cutsceneCamera.ts";
import { Movement } from "../src/movement.ts";

const sequence = (id: number, values: Partial<Sequence> = {}): Sequence => ({ id, ms: 100, repeatedMs: 0, plays: Infinity, priority: 5, stopsWhenWalking: false, restarts: true, ...values });
const known = (...all: Sequence[]) => ({ get: (id: number) => all.find((s) => s.id === id) ?? null });
const stance = { stand: 1, walk: 2, run: 3, walkBack: 4, walkLeft: 5, walkRight: 6, runBack: -1, turnA: -1, turnB: -1, standVariants: [], other: {} };

test("an animation plays once, or repeats its end for as often as it may", () => {
  assert.deepEqual([timeIn(sequence(1), 99), timeIn(sequence(1), 100), timeIn(sequence(1), 250, true)], [99, null, 50]);
  const twice = sequence(1, { repeatedMs: 40, plays: 2 });
  assert.deepEqual([timeIn(twice, 100), timeIn(twice, 139), timeIn(twice, 140)], [60, 99, null]);
});

test("a graphic on someone plays once, one on a tile repeats its end", () => {
  const configs = { graphics: { get: () => ({ sequence: 1 }) }, sequences: known(sequence(1, { repeatedMs: 40 })) } as unknown as Configs;
  const after = (repeats: boolean) => { const effect = new Effect(configs, { id: 5, delay: 0, height: 0 }, repeats); effect.update(130); return effect.update(0); };
  assert.equal(after(false), "over");
  assert.deepEqual(after(true), { model: "spot:5", pose: { seq: 1, ms: 90 } });
});

test("someone stands, walks and runs by their stance, with fallbacks", () => {
  assert.deepEqual((["still", "forward", "back", "left", "right", "turning"] as const).map((going) => stanceSequence(stance, going, false)), [1, 2, 4, 5, 6, 2]);
  assert.deepEqual([stanceSequence(stance, "forward", true), stanceSequence({ ...stance, run: -1 }, "forward", true), stanceSequence({ ...stance, walk: -1 }, "forward", false)], [3, 2, 1]);
  const variants = { ...stance, standVariants: [{ seq: 7, weight: 80 }, { seq: 8, weight: 20 }] };
  assert.deepEqual([pickStand(variants, 0), pickStand(variants, 0.79), pickStand(variants, 0.81)], [7, 7, 8]);
});

test("an action goes over the stance until it ends; only one that matters as much interrupts it", () => {
  const animator = new Animator(known(sequence(1), sequence(2), sequence(10, { priority: 6 }), sequence(11), sequence(12, { priority: 6, stopsWhenWalking: true })));
  const now = (ms: number, going: "still" | "forward" = "still") => animator.update(ms, stance, going, false)?.seq;
  assert.equal(now(10), 1);
  animator.play(10, 20);
  assert.equal(now(10), 1); // still waiting
  now(10);
  assert.equal(now(10), 10);
  animator.play(11, 0);
  assert.equal(now(10), 10);
  assert.equal(now(100), 1);
  animator.play(12, 0);
  assert.equal(now(10), 12);
  assert.equal(now(10, "forward"), 2);
  animator.play(11, 0); animator.play(-1, 0);
  assert.equal(now(10), 1);
});

test("an animation that still loads begins when it can be drawn, and not in the middle", () => {
  const sequences = new Map([[1, sequence(1)], [2, sequence(2)]]), animator = new Animator({ get: (id) => sequences.get(id) });
  let drawable = false;
  const now = (ms: number) => animator.update(ms, stance, "still", false, (id) => id !== 10 || drawable);
  animator.play(10, 0);
  for (let i = 0; i < 5; i++) assert.equal(now(100)?.seq, 1);
  sequences.set(10, sequence(10));
  for (let i = 0; i < 5; i++) assert.deepEqual(now(100), { seq: 10, ms: 0 });
  drawable = true;
  assert.deepEqual([now(60), now(60)?.seq], [{ seq: 10, ms: 60 }, 1]);
});

test("who looks at something walks sideways or backwards past it", () => {
  const WEST = 0, EAST = 1, m = new Movement(0, 0, 600);
  const step = (direction: number) => { m.add([direction]); m.update(150); const { going } = m; m.update(2000); return going; };
  m.watching = 1024; // north
  m.look(1024);
  assert.deepEqual([step(EAST), step(WEST)], ["right", "left"]);
  m.watching = 512; m.look(512); // west
  assert.deepEqual([step(EAST), step(WEST)], ["back", "forward"]);
});

test("a crawling NPC takes two ticks for a tile", () => {
  const m = new Movement(0, 0, 600);
  m.add([1], 2);
  for (let ms = 0; ms < 700; ms += 10) m.update(10);
  assert.ok(Math.abs(m.x - 0.5) < 0.01, `${m.x}`);
});

test("an NPC shows the form that the player's variables pick", () => {
  const vars = { varp: (id: number) => (id === 5 ? 1 : 0), varbit: () => 9 };
  const morph = { varbit: -1, varp: 5, ids: [100, 101, -1], otherwise: 200 };
  assert.deepEqual([shownId(morph, vars), shownId({ ...morph, varbit: 3 }, vars), shownId({ ...morph, ids: [1, -1] }, vars), shownId({ ...morph, ids: [1, -1], otherwise: -1 }, vars)], [101, 200, 200, -1]);
});

test("worn items cover the body and hide what their type says", () => {
  const items = { get: (id: number) => (id === 50 ? { wearpos: 0, wearpos2: 8, wearpos3: 11 } : id === 51 ? undefined : null) as any };
  const kits = Array(16).fill(-1), worn = Array(16).fill(-1), packet = { female: false, kits, colours: [1, 2, 3, 4, 5], worn };
  kits[8] = 261; kits[4] = 881; worn[0] = 50;
  assert.deepEqual(lookFrom(packet, items)?.slots.flatMap((s, i) => (s ? [[i, s]] : [])), [[0, { item: 50 }], [4, { kit: 881 }]]);
  worn[3] = 51; // not loaded yet
  assert.equal(lookFrom(packet, items), undefined);
  assert.equal(NO_ITEM, 65535);
});

test("a projectile leaves at its angle and lands on its target", () => {
  const from = { x: 0, y: 0, height: 1 }, to = { x: 4, y: 3, height: 0 };
  assert.deepEqual([flight(from, to, 0, 0), flight(from, to, 0, 1)].map(({ x, y, height }) => [x, y, height]), [[0, 0, 1], [4, 3, 0]]);
  const high = flight(from, to, 32, 0); // an eighth of a turn
  assert.ok(Math.abs(high.pitch - Math.PI / 4) < 1e-9);
  assert.ok(flight(from, to, 32, 0.5).height > 1);
});

test("hit marks take places in turn, and start over when all are free", async () => {
  const type = { duration: 50, fadeStart: 40, driftX: 0, driftY: 10, replaces: -1, morph: null };
  const overhead = new Overhead({ hitmarks: { get: () => type, load: async () => type }, headbars: { get: () => ({ duration: 100, fadeStart: 90 }) } } as any);
  await overhead.hit(1, 12, 0, 0); await overhead.hit(1, 13, 0, 0);
  assert.deepEqual(overhead.drawnHits(0).map(({ amount, y, opacity }) => [amount, y, opacity]), [[12, -20, 1], [13, 0, 1]]);
  assert.deepEqual(overhead.drawnHits(45).map(({ y, opacity }) => [y, opacity]), [[-29, 0.5], [-9, 0.5]]);
  await overhead.hit(1, 14, 60, 60);
  assert.deepEqual(overhead.drawnHits(60).map(({ amount, y }) => [amount, y]), [[14, -20]]);
  overhead.bar(0, 128, 60);
  assert.deepEqual([overhead.drawnBars(59).length, overhead.drawnBars(155)[0].opacity, overhead.drawnBars(160).length], [0, 0.5, 0]);
});

test("a path of points is every tile on the way", () => {
  assert.deepEqual(tilesAlong([{ x: 1, y: 1 }, { x: 3, y: 2 }, { x: 3, y: 4 }]).map(({ x, y }) => `${x},${y}`), ["1,1", "2,2", "3,2", "3,3", "3,4"]);
  assert.deepEqual(tilesAlong([]), []);
});

test("attacking something stronger comes after walking", () => {
  const options = ["Talk to", "Attack", null, null, null];
  assert.deepEqual(npcEntries(options, { combatLevel: 2, attackFirst: true }, 3), { first: [1, 0], low: [] });
  assert.deepEqual(npcEntries(options, { combatLevel: 9, attackFirst: true }, 3), { first: [0], low: [1] });
  assert.deepEqual([levelColour(3, 3), levelColour(3, 13), levelColour(20, 3), levelColour(3, 5)], ["ffff00", "ff0000", "00ff00", "ffb000"]);
});

test("a cutscene camera glides for as long as its speed says", () => {
  const glide = { from: { x: 512, y: 0, height: 0 }, to: { x: 1024, y: 512, height: 256 }, speed: 655, accel: 0 };
  assert.deepEqual(pointOf(glide, 0), { x: 1, y: 0, height: 0 });
  assert.ok(Math.abs(pointOf(glide, 1000).x - 1.5) < 0.001);
  assert.deepEqual(pointOf(glide, 60_000), { x: 2, y: 1, height: 0.5 });
});

test("the camera of an older cutscene is fast at first, and each axis arrives by itself", () => {
  const glide = { from: { x: 512, y: 15 * 512, height: 2000 }, to: { x: 512, y: 0, height: 1100 }, speed: 10, accel: 10 };
  // step by step as the live client does it
  let y = 15 * 512, height = 2000;
  for (let step = 1; step <= 240; step++) {
    y = Math.max(0, y - 10 - y * 0.01); height = Math.max(1100, height - 10 - (height - 1100) * 0.01);
    const at = pointOf(glide, (step * 1000) / 60);
    assert.ok(Math.abs(at.y * 512 - y) < 0.001 && Math.abs(at.height * 512 - height) < 0.001, `step ${step}`); assert.equal(at.x, 1);
  }
  assert.ok(pointOf(glide, 3500).y > 0); assert.equal(pointOf(glide, 3600).y, 0, "15 tiles in 6 ticks");
});

test("an action waits for the steps that lead to it, and plays in full after them", () => {
  const m = new Movement(0, 0, 600), animator = new Animator(known(sequence(1), sequence(2), sequence(12, { stopsWhenWalking: true })));
  m.add([0]);
  animator.play(12, m.remainingMs); // as Being.act does: the server has it there already
  let played = 0;
  for (let ms = 0; ms < 2000; ms += 10) { m.update(10); if (animator.update(10, stance, m.going, false)?.seq === 12) played += 10; }
  assert.equal(m.remainingMs, 0);
  assert.ok(played >= 90, `${played}`); // it takes 100 ms
});

test("the arrow around the player points where it should, and no part of it is below the ground", () => {
  const me = { x: 10, y: 20, plane: 0 };
  /** Where a point of the model goes: tiles east, height, tiles north. */
  const put = (m: number[], x: number, y: number, z: number) => [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]).map((v, i) => (i === 2 ? -v : v));
  for (const [dx, dy] of [[3, 0], [0, 3], [-2, -2], [0, -1]]) {
    const ground = (x: number, y: number) => 0.4 * x - 0.3 * y + Math.max(0, x - 10) ** 2, length = Math.hypot(dx, dy);
    const matrix = arrowOnGround(me, dx, dy, ground);
    const [x, , y] = put(matrix, 0, 0, -1); // its point: actor models are one tile long towards the north
    assert.ok(Math.abs(x - 10 - dx / length) < 1e-9 && Math.abs(y - 20 - dy / length) < 1e-9, `${dx},${dy}: ${x},${y}`);
    for (const z of [0, -0.5, -1]) for (const aside of [-0.5, 0, 0.5]) { const [east, up, north] = put(matrix, aside, 0, z); assert.ok(up >= ground(east, north) - 1e-9, `${up} under ${ground(east, north)}`); }
  }
});

test("the arrow stays level on a bridge instead of bending to the river bed beside it", () => {
  const bridge = (x: number, y: number) => (Math.abs(y - 20.5) <= 0.4 ? 2 : 0), level = arrowOnGround({ x: 10, y: 20.5, plane: 0 }, 3, 0, bridge);
  const flat = arrowOnGround({ x: 10, y: 20.5, plane: 0 }, 3, 0, () => 2);
  assert.deepEqual([...level], [...flat]);
});

test("a loc that is told to do something does it once; if it is taken away meanwhile, it is not seen doing nothing again", () => {
  const loc = { id: 7, x: 5, y: 6, plane: 0, type: 10, part: 0, level: 0, model: "loc:7,10", sequence: 1, matrix: [] } satisfies MovingLoc;
  const configs = { sequences: known(sequence(1), sequence(2, { ms: 50 })) } as unknown as Configs, locs = new MovingLocs(configs);
  const animate = { type: "animate_loc", x: 5, y: 6, plane: 0, shape: 10, animation: 2 } as const, at = { id: 7, x: 5, y: 6, level: 0, shape: 10, rotation: 0 };
  let loaded = false;
  const now = (ms: number, there = [loc]) => locs.draw(there, ms, () => loaded).map(({ pose }) => pose!.seq === 2 ? pose!.ms : "usual")[0];
  assert.equal(now(10), "usual");
  locs.receive(animate);
  assert.deepEqual([now(30), now(30)], [0, 0], "not before it can be drawn");
  loaded = true;
  assert.deepEqual([now(30), now(30)], [30, "usual"]);
  locs.receive(animate);
  now(30);
  locs.receive({ type: "locs", reset: false, removed: [at], added: [] });
  assert.deepEqual([now(10), now(30), now(30), now(30, [])], [40, undefined, undefined, undefined]);
  locs.receive({ type: "locs", reset: false, removed: [], added: [at] });
  assert.equal(now(10), "usual", "it is back");
});
