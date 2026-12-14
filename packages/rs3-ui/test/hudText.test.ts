import { test } from "node:test";
import assert from "node:assert/strict";
import { amountText, buttonFrame } from "../src/hud/painter.ts";
import { cutLines } from "../src/hud/text.ts";

const measure = (text: string) => text.replace(/<[^>]*>/g, "").length;

test("a text breaks at spaces, and a colour goes on in the next line", () => {
  assert.deepEqual(cutLines("one two three<br>four", 8, measure), ["one two", "three", "four"]);
  assert.deepEqual(cutLines("<col=ff0000>one two three</col> four", 8, measure), ["<col=ff0000>one two", "<col=ff0000>three</col>", "four"]);
});

test("amounts are told exactly, in thousands, then in millions", () => {
  assert.deepEqual([99_999, 100_000, 9_999_999, 10_000_000].map((n) => amountText(n).text), ["99999", "100K", "9999K", "10M"]);
});

test("buttons pick the frame for their state", () => {
  const now = { enabled: true, over: false, pressed: false, toggled: false };
  assert.deepEqual(buttonFrame(1, now), { frame: 0, frames: 8 });
  assert.deepEqual(buttonFrame(1, { ...now, over: true, toggled: true }), { frame: 5, frames: 8 });
  assert.deepEqual(buttonFrame(2, { ...now, toggled: true }), { frame: 4, frames: 5 });
  assert.deepEqual(buttonFrame(3, { ...now, enabled: false }), { frame: 3, frames: 4 });
});
