import { test } from "node:test";
import assert from "node:assert/strict";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { Container } from "../src/container.ts";
import { NO_DATA } from "../src/gameData.ts";

const immediate = () => new Promise((done) => setImmediate(done));

test("a container tells its changes after the tick, or before when asked, and never twice", async () => {
  const got: string[] = [], container = new Container(1, 3, NO_DATA, (p: ServerPacket) => { if (p.type === "items") got.push(p.slots.map((s) => `${s.slot}:${s.item}x${s.amount}`).join(" ")); });
  container.set(0, { id: 5, amount: 2 });
  container.set(2, { id: 6, amount: 0 });
  assert.equal(got.length, 0);
  container.tell();
  got.push("script");
  container.tell();
  await immediate();
  assert.deepEqual(got.splice(0), ["0:5x2 2:6x0", "script"]);
  container.set(0, null);
  container.tell();
  container.set(1, { id: 7, amount: 1 }); // after it, still in the same tick
  await immediate();
  await immediate();
  assert.deepEqual(got.splice(0), ["0:-1x0", "1:7x1"]);
});
