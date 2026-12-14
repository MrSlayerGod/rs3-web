import { test } from "node:test";
import assert from "node:assert/strict";
import type { ToWorker } from "../src/world/protocol.ts";

/** Stands in for the world worker: records requests (copied, as postMessage does) and lets the test answer them. */
class FakeWorker {
  static last: FakeWorker;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  readonly sent: ToWorker[] = [];
  constructor() { FakeWorker.last = this; }
  postMessage(m: ToWorker) { this.sent.push(structuredClone(m)); }
  terminate() {}
  answer(data: unknown) { this.onmessage!({ data }); }
  get builds() { return this.sent.filter((m) => m.type === "square" || m.type === "usable"); }
}
(globalThis as { Worker?: unknown }).Worker = FakeWorker;
const { Rs3ThreeWorldRenderer } = await import("../src/world/Rs3ThreeWorldRenderer.ts");

const terrain = { positions: new Float32Array(0), indices: new Uint32Array(0), water: [], notes: [] };
const layer = (id: number) => ({ batches: [], table: Int32Array.of(id, 5, 5, 0, 0, 0), info: { [id]: { name: `loc ${id}`, options: [], size: [1, 1] } } });
const square = (revision: number) => ({ type: "square", sx: 50, sy: 50, far: false, env: null, floors: [{ level: 0, terrain, water: [] }], lights: [], locs: layer(100), usable: layer(0), revision, heights: null, bridges: new Uint8Array(4096),
  materials: { rows: [], textures: [] }, notes: [], stats: { fetchMs: 0, meshMs: 0, locsMs: 0, texturesMs: 0, batchMs: 0, groups: 0, bytes: 0 } });
const usable = (revision: number, id: number) => ({ type: "usable", sx: 50, sy: 50, locs: layer(id), revision, materials: { rows: [], textures: [] } });
const at = { x: 3205, y: 3205, plane: 0, type: 0 };
const add = (id: number) => ({ op: "add" as const, id, rotation: 0, ...at }), del = (id: number) => ({ op: "del" as const, id, ...at });
const settle = () => new Promise((r) => setImmediate(r));
const nameAt = (world: InstanceType<typeof Rs3ThreeWorldRenderer>, id: number) => world.locInfo({ id, x: 3205, y: 3205 })?.name;

async function loading() {
  const world = new Rs3ThreeWorldRenderer({ cacheBase: "", workerUrl: "" });
  world.onError = () => {};
  const worker = FakeWorker.last;
  worker.answer({ type: "ready" });
  const first = world["loadSquare"](50, 50, false);
  await settle();
  return { world, worker, first };
}

test("a door that changes rebuilds only the usable locs, and an outdated answer is not shown", async () => {
  const { world, worker, first } = await loading();
  worker.answer(square(0));
  await first;
  world.changeLocs([del(1), add(2)]);
  world.changeLocs([del(2), add(1)]);
  assert.deepEqual(worker.builds.map((m) => m.type), ["square", "usable", "usable"]);
  worker.answer(usable(1, 2));
  assert.equal(nameAt(world, 2), undefined, "already closed again");
  worker.answer(usable(2, 1));
  assert.equal(nameAt(world, 1), "loc 1");
  assert.equal(nameAt(world, 100), "loc 100", "the rest of the square stays");
});

test("a change while the square loads is built once it has arrived", async () => {
  const { world, worker, first } = await loading();
  world.changeLocs([add(2)]);
  assert.equal(worker.builds.length, 1);
  worker.answer(square(0));
  await first;
  assert.deepEqual(worker.builds.map((m) => m.type), ["square", "usable"]);
});

test("using a door over and over does not pile up changes, and a reset clears them", async () => {
  const { world, worker, first } = await loading();
  worker.answer(square(0));
  await first;
  for (let i = 0; i < 20; i++) { world.changeLocs([del(1), add(2)]); world.changeLocs([del(2), add(1)]); }
  const last = worker.builds.at(-1) as Extract<ToWorker, { type: "usable" }>;
  assert.deepEqual(last.changes?.map((c) => [c.op, c.id]), [["del", 1], ["del", 2], ["add", 1]]);
  world.changeLocs([], true);
  assert.equal((worker.builds.at(-1) as typeof last).changes, undefined);
});

test("a square that the map does not have is asked for once, without an error; one that failed is told once and asked for again", async (t) => {
  const { world, worker } = await loading(), told: string[] = [], asked = () => worker.builds.filter((m) => m.sx === 51).length, look = async () => { world["streamAround"](3264, 3232); await settle(); };
  let now = 1e6;
  t.mock.method(performance, "now", () => now);
  world.onError = (message) => { told.push(message); };
  worker.answer(square(0));
  worker.answer({ type: "ready" });
  await look();
  assert.equal(asked(), 1);
  worker.answer({ type: "noSquare", sx: 51, sy: 50 } as never);
  for (let i = 0; i < 5; i++) { now += 6000; await look(); }
  assert.deepEqual([asked(), told], [1, []]);

  const other = await loading(), again = async () => { other.world["streamAround"](3264, 3232); await settle(); };
  other.world.onError = (message) => { told.push(message); };
  other.worker.answer(square(0)); await other.first;
  await again();
  other.worker.answer({ type: "error", message: "broken", square: [51, 50] } as never); await settle();
  assert.deepEqual(told, ["Error: broken"]);
  now += 6000; await again();
  assert.equal(other.worker.builds.filter((m) => m.sx === 51).length, 2);
});

test("a click on the floor of a house is for that floor, though the map has no ground to draw there", async () => {
  const { world, worker, first } = await loading(), HOUSE = 124809, WIDE = 4, DEEP = 3, ground: number[] = [];
  // ground all over but under the house, which stands at 3210,3210, turned, and so 3 by 4 tiles
  const isHouse = (x: number, y: number) => x >= 3210 && x < 3210 + DEEP && y >= 3210 && y < 3210 + WIDE, isHole = (x: number, y: number) => x === 3220 && y === 3210;
  for (let x = 3200; x < 3264; x++) for (let y = 3200; y < 3264; y++) if (!isHouse(x, y) && !isHole(x, y)) ground.push(x, 1, -y, x + 1, 1, -y, x, 1, -y - 1, x + 1, 1, -y, x + 1, 1, -y - 1, x, 1, -y - 1);
  const n = ground.length / 3, four = () => new Uint8Array(n * 4);
  const there = { positions: Float32Array.from(ground), indices: Uint32Array.from({ length: n }, (_, i) => i), normals: new Int8Array(n * 3), colors: new Uint8Array(n * 3), slots: four(), periods: new Float32Array(n * 4), weights: four(), tints: four() };
  const locs = { batches: [], moving: [], levels: new Uint8Array(1), table: Int32Array.of(HOUSE, 10, 10, 0, 10, 1), info: { [HOUSE]: { name: null, options: [], size: [WIDE, DEEP], spread: [0, 0] } } };
  worker.answer({ ...square(0), floors: [{ level: 0, terrain: there, water: [] }], heights: new Float32Array(4 * 66 * 66).fill(512), locs });
  await first;
  const SIZE = 800, before = globalThis.devicePixelRatio;
  Object.assign(world, { renderer: { domElement: { clientWidth: SIZE, clientHeight: SIZE, width: SIZE, height: SIZE } }, cam: { ...world["cam"], plane: 0 } });
  globalThis.devicePixelRatio = 1;
  try {
    const { camera } = world as unknown as { camera: import("three").PerspectiveCamera };
    /** The tile under a point that is on the ground at x, y, seen from the south. */
    const click = (x: number, y: number) => {
      camera.aspect = 1; camera.updateProjectionMatrix();
      camera.position.set(3211, 9, -3200); camera.lookAt(3211, 1, -3212); camera.updateMatrixWorld();
      const p = camera.position.clone().set(x, 1, -y).project(camera), hit = world.pickTile((p.x + 1) / 2 * SIZE, (1 - p.y) / 2 * SIZE);
      return hit && [hit.x, hit.y, hit.plane];
    };
    world["root"].updateMatrixWorld(true);
    assert.deepEqual(click(3211.5, 3208.5), [3211, 3208, 0], "the ground in front");
    for (const [x, y] of [[3210, 3210], [3212, 3213]]) assert.deepEqual(click(x + 0.5, y + 0.5), [x, y, 0], "the floor");
    assert.deepEqual(click(3211.5, 3214.5), [3211, 3214, 0], "the ground behind");
    assert.equal(click(3220.5, 3210.5), null, "no ground and no house is the dark");
  } finally { globalThis.devicePixelRatio = before; }
});
