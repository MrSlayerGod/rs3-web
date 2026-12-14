import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { WalkTargetKind, type WalkTarget } from "../../rs3-protocol/src/index.ts";
import { Destination, flatOnGround, squareSize, type Aimed } from "../src/entities/destination.ts";

const MODEL = 140162, level = () => 2;
const tile = (x: number, y: number): WalkTarget => ({ kind: WalkTargetKind.Tile, id: 0, x, y }), npc: WalkTarget = { kind: WalkTargetKind.Npc, id: 4, x: 0, y: 0 };
const flag = (x: number, y: number, target = tile(x, y)) => ({ type: "map_flag" as const, to: [{ x, y, plane: 0, target }] }), NO_FLAG = { type: "map_flag" as const, to: [] };

function made(cow: Aimed = { x: 20, y: 20, plane: 0, model: "npc:1" }) {
  const destination = new Destination({ placeOf: ({ kind, x, y }) => (kind === WalkTargetKind.Npc ? cow : { x: x + 0.5, y: y + 0.5, plane: 0 }), sizeOf: () => ({ width: 2, depth: 2.5 }), ground: level });
  destination.model = MODEL;
  /** where each square is, and how large */
  const after = (ms: number) => destination.draw(ms).map(({ x, y, matrix }) => [x, y, Math.round(Math.hypot(...matrix!.slice(0, 3)) * 100) / 100]);
  return { destination, after };
}

test("the square grows in 100 ms, stays, and shrinks in 200 ms once the server says the walk is over", () => {
  const { destination, after } = made();
  destination.aim(tile(5, 6));
  assert.deepEqual(destination.flag, { x: 5.5, y: 6.5 });
  assert.deepEqual([after(50), after(50), after(5000)], [[[5.5, 6.5, 0.5]], [[5.5, 6.5, 1]], [[5.5, 6.5, 1]]]);
  destination.receive(flag(5, 6));
  assert.deepEqual(after(10), [[5.5, 6.5, 1]], "the answer is what was shown");
  destination.receive(NO_FLAG);
  assert.equal(destination.flag, null);
  assert.deepEqual([after(50), after(150)], [[[5.5, 6.5, 0.75]], []]);
});

test("a new click, or another tile from the server, replaces it while the old one shrinks", () => {
  const { destination, after } = made();
  destination.aim(tile(5, 6)); after(100);
  destination.aim(tile(8, 6));
  assert.deepEqual(after(50), [[5.5, 6.5, 0.75], [8.5, 6.5, 0.5]]);
  destination.receive(flag(7, 6, tile(8, 6)));
  assert.deepEqual(after(100).at(-1), [7.5, 6.5, 1]);
  assert.deepEqual(destination.flag, { x: 7.5, y: 6.5 });
});

test("under someone it is as large as they are, goes with them and has another colour; the flag goes to the tile the server says", () => {
  const cow = { x: 20, y: 20, plane: 0, model: "npc:1" }, { destination, after } = made(cow);
  destination.aim(npc); destination.receive(flag(18, 20, npc)); after(100);
  assert.deepEqual(destination.flag, { x: 18.5, y: 20.5 });
  cow.x = 21;
  assert.deepEqual(after(16), [[21, 20, 2]]);
  assert.equal(destination.draw(0)[0].model, `model:${MODEL},240,200,0`);
});

test("under someone on a bridge it is flat, however large it is: the river beside it does not count", () => {
  const bridge = (_x: number, y: number) => (y >= 3 && y < 5 ? 2 : -1);
  for (const y of [3.5, 4.5]) { const m = flatOnGround({ x: 10.5, y, plane: 0 }, 2, bridge); assert.deepEqual([m[0], m[5], m[10]], [2, 2, 2]); }
});

test("the size of a loc is known at once, and another level than the client thought is another place", () => {
  const destination = new Destination({ placeOf: ({ x, y }) => ({ x, y, plane: 0, spread: { width: 3, depth: 4 } }), sizeOf: () => undefined, ground: (_x, _y, plane) => plane * 4 });
  destination.model = MODEL;
  destination.aim({ ...tile(5, 6), kind: WalkTargetKind.Loc, id: 9 });
  assert.equal(Math.round(Math.hypot(...destination.draw(100)[0].matrix!.slice(0, 3)) * 100) / 100, 3);
  const answer = flag(5, 5, { ...tile(5, 6), kind: WalkTargetKind.Loc, id: 9 });
  destination.receive(answer);
  assert.equal(destination.draw(10).length, 1, "what was shown");
  destination.receive({ ...answer, to: [{ ...answer.to[0], plane: 1 }] });
  assert.deepEqual(destination.draw(50).map(({ x, y, plane }) => [x, y, plane]), [[5, 6, 0], [5.5, 5.5, 1]]);
});

test("with the setting off there is only the flag", () => {
  const { destination, after } = made();
  destination.model = -1;
  destination.aim(tile(5, 6)); destination.receive(flag(5, 6));
  assert.deepEqual([destination.flag, after(50)], [{ x: 5.5, y: 6.5 }, []]);
});

test("the square is at least a tile, and larger for long things", () => assert.deepEqual([squareSize(0.5, 0.6), squareSize(0.4, 0.9), squareSize(3, 3), squareSize(4, 2)], [1, 1.25, 3, 2.5]));

test("on a slope it is one flat square that keeps its shape", () => {
  const slope = (x: number, y: number) => x * 0.5 + y * 0.25, m = new THREE.Matrix4().fromArray(flatOnGround({ x: 10.5, y: 4.5, plane: 0 }, 1, slope));
  const x = new THREE.Vector3(), up = new THREE.Vector3(), z = new THREE.Vector3(), at = new THREE.Vector3().setFromMatrixPosition(m);
  m.extractBasis(x, up, z);
  for (const axis of [x, up, z]) assert.ok(Math.abs(axis.length() - 1) < 1e-9);
  assert.ok(Math.abs(x.dot(z)) < 1e-9 && m.determinant() > 0);
  for (const [dx, dy] of [[1, 0], [0, 1]]) assert.ok(Math.abs(up.dot(new THREE.Vector3(dx, dx * 0.5 + dy * 0.25, -dy))) < 1e-9, "stands straight up from the ground");
  assert.deepEqual([at.x, at.z, Math.round((at.y - slope(10.5, 4.5)) * 512)], [10.5, -4.5, 25]);
});
