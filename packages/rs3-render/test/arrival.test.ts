import { test } from "node:test";
import assert from "node:assert/strict";
import { Arrival } from "../src/world/arrival.ts";

const none = () => false;

test("after a teleport to the edge of a square the neighbours are waited for, but not those that don't exist, and not for ever", () => {
  const arrival = new Arrival(), seen = new Set<string>(), ask = (x: number, y: number, now: number, missing = none as (key: string) => boolean) => arrival.ask(x, y, now, (key) => seen.has(key), missing);
  assert.equal(ask(3246, 3198, 0), false);
  seen.add("50,49");
  assert.equal(ask(3246, 3198, 9000), false, "50,50 begins two tiles to the north, 51,49 is 18 to the east");
  for (const key of ["50,50", "51,49"]) seen.add(key);
  assert.equal(ask(3246, 3198, 9100), false);
  assert.equal(ask(3246, 3198, 9200, (key) => key === "51,50"), true);
  assert.equal(ask(3500, 3500, 9300), false);
  seen.add("54,54");
  assert.equal(ask(3500, 3500, 20_000), false);
  assert.equal(ask(3500, 3500, 23_900), false);
  assert.equal(ask(3500, 3500, 24_000), true, "a slow one does not keep the player from playing");
});

test("who walks on never waits for neighbours, only for the ground under their feet", () => {
  const arrival = new Arrival(), seen = new Set(["50,50"]), ask = (x: number) => arrival.ask(x, 3232, 0, (key) => seen.has(key), none);
  assert.equal(arrival.ask(3232, 3232, 0, (key) => seen.has(key), () => true), true);
  for (let x = 3233; x < 3264; x += 2) assert.equal(ask(x), true);
  assert.equal(ask(3265), false);
});
