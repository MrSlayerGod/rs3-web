import { test } from "node:test";
import assert from "node:assert/strict";
import { Movement } from "../src/movement.ts";

const WEST = 0, EAST = 1, NORTH = 3;

/** Plays 10 ms frames while ticks arrive at the given times; returns the largest jump and whether it ever paused mid-walk. */
function play(m: Movement, ticks: [number, number[]][], ms: number) {
  let jump = 0, still = 0;
  const last = ticks.at(-1)![0];
  for (let t = 0; t < ms; t += 10) {
    for (const [at, steps] of ticks) if (at === t) m.add(steps);
    const { x, y } = m;
    m.update(10);
    const moved = Math.hypot(m.x - x, m.y - y);
    jump = Math.max(jump, moved);
    if (t > 120 && t < last && moved === 0) still++;
  }
  return { jump, still };
}

test("walking is even and uninterrupted when ticks arrive a little early or late", () => {
  const m = new Movement(10, 10, 600);
  const { jump, still } = play(m, [[0, [EAST]], [660, [EAST]], [1170, [EAST]], [1860, [NORTH]]], 4000);
  assert.deepEqual([m.x, m.y, still], [13, 11, 0]);
  assert.ok(jump <= (10 / 600) * 1.25 + 1e-9, `${jump}`);
  assert.equal(m.running, false);
});

test("running covers two tiles per tick and a long gap is caught up at once", () => {
  const m = new Movement(0, 0, 600);
  play(m, [[0, [EAST, EAST]]], 710);
  assert.deepEqual([m.x, m.running], [2, true]);
  for (let i = 0; i < 20; i++) m.add([EAST]);
  m.update(10);
  assert.ok(m.x >= 21 && m.x <= 22, `${m.x}`);
});

test("the character turns the short way towards the step", () => {
  const m = new Movement(0, 0, 600);
  m.add([EAST]); m.update(100); m.update(100);
  assert.ok(m.facing > 1536 && m.facing < 2048, `${m.facing}`);
  m.update(500);
  assert.equal(m.facing, 1536);
  m.add([WEST]); for (let i = 0; i < 200; i++) m.update(10);
  assert.equal(m.facing, 512);
});

test("who walked while no frame was drawn looks where they went", () => {
  const m = new Movement(0, 0, 600);
  for (const d of [EAST, EAST, NORTH]) m.add([d]);
  m.update(3000); m.update(3000);
  assert.deepEqual([m.x, m.y, m.facing], [2, 1, 1024]);
});
