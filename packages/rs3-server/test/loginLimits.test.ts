import { test } from "node:test";
import assert from "node:assert/strict";
import { LoginLimits } from "../src/loginLimits.ts";

const SECOND = 1000, HOUR = 3600 * SECOND;

test("five free tries for a name, then waits that double up to five minutes; the right password ends them", () => {
  let now = 0;
  const limits = new LoginLimits(() => now), attempt = (account = "Ann", address = "a") => limits.attempt(address, account);
  assert.deepEqual(Array.from({ length: 6 }, () => attempt()), [0, 0, 0, 0, 0, 2]);
  assert.deepEqual([attempt("ann"), attempt("Bob"), attempt("Ann", "b")], [2, 0, 0], "only this name from this address");
  const waits = [];
  for (let i = 0; i < 9; i++) { now += 300 * SECOND; assert.equal(attempt(), 0); waits.push(attempt()); }
  assert.deepEqual(waits, [4, 8, 16, 32, 64, 128, 256, 300, 300]);
  now += 300 * SECOND; attempt(); limits.right("a", "ANN");
  assert.deepEqual([attempt(), attempt()], [0, 0]);
});

test("thirty wrong tries from one address within ten minutes, for all names together", () => {
  let now = 0;
  const limits = new LoginLimits(() => now);
  for (let i = 0; i < 30; i++) { assert.equal(limits.attempt("a", `Name${i}`), 0); now += SECOND; }
  assert.deepEqual([limits.attempt("a", "Other"), limits.attempt("b", "Other")], [570, 0]);
  now += 571 * SECOND;
  assert.equal(limits.attempt("a", "Other"), 0);
});

test("three new characters an hour per address, fifty in all", () => {
  let now = 0;
  const limits = new LoginLimits(() => now);
  for (let i = 0; i < 3; i++) { assert.ok(limits.mayMake("a", i)); limits.madeOne("a"); }
  assert.deepEqual([limits.mayMake("a", 3), limits.mayMake("b", 3), limits.mayMake("b", 50)], [false, true, false]);
  now += HOUR + 1;
  assert.ok(limits.mayMake("a", 3));
});
