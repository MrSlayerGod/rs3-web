import { test } from "node:test";
import assert from "node:assert/strict";
import { Rate, Turns } from "../src/turns.ts";

test("so many run at once for each key; the others wait in line, and one too many is refused", async () => {
  const turns = new Turns(2, 2), running: string[] = [], ends = new Map<string, () => void>();
  const run = (key: string, name: string) => turns.run(key, () => new Promise<string>((end) => { running.push(name); ends.set(name, () => end(name)); }));
  const results = ["a1", "a2", "a3", "a4", "a5"].map((name) => run("a", name));
  void run("b", "b1");
  assert.deepEqual([running, await results[4]], [["a1", "a2", "b1"], undefined]);
  ends.get("a2")!();
  assert.equal(await results[1], "a2");
  assert.deepEqual(running, ["a1", "a2", "b1", "a3"]);
  ends.get("a1")!(); ends.get("a3")!();
  await results[2]; ends.get("a4")!();
  assert.equal(await results[3], "a4");
  assert.equal(await turns.run("a", async () => "anew"), "anew");
});

test("what fails gives its turn to the next", async () => {
  const turns = new Turns(1, 1), bad = turns.run("a", async () => { throw new Error("bad"); }), next = turns.run("a", async () => "next");
  await assert.rejects(bad, /bad/);
  assert.equal(await next, "next");
});

test("a rate counts anew when its time is over", () => {
  const rate = new Rate(2, 1000);
  assert.deepEqual([0, 10, 999, 1000, 1001, 1002].map((now) => rate.over(now)), [false, false, true, false, false, true]);
});
