import { test } from "node:test";
import assert from "node:assert/strict";
import type { FontMetrics } from "../src/fontMetrics.ts";
import { advanceOf, glyphOf, lineWidth, plainWidthIn, runsOf } from "../src/text.ts";

/** Every letter is as wide as its number in the font; the fonts give their spaces no width. */
const glyphs = Array.from({ length: 256 }, (_, width) => ({ width: width === 32 || width === 160 ? 0 : width, height: 1, bearingY: 0, x: 0, y: 0 }));
const font = { kind: "bitmap", spriteId: 1, kerningFlag: 0, sheetWidth: 1, sheetHeight: 1, glyphs, baseline: 0, uppercaseAscent: 1, median: 18, maxAscent: 1, maxDescent: 1, scale: 2, trailer: 0 } satisfies FontMetrics;

test("a character is found in a font by its Windows number, and a question mark stands for what a font does not have", () => {
  assert.deepEqual(["A", "é", "€", "™", "\u4e00"].map((ch) => glyphOf(font, ch).width), [65, 233, 128, 153, 63]);
  assert.equal(advanceOf(font, " "), 3); // a third of the height of small letters, in a font drawn at half its size
});

test("a line is as wide as what is written of it: without tags, with its pictures and special characters", () => {
  const width = (line: string) => lineWidth(line, plainWidthIn(font), (icon) => icon * 100);
  assert.equal(width("<col=ff0000>A</col>"), 65 / 2);
  assert.equal(width("<lt>A<gt><nbsp>"), (60 + 65 + 62) / 2 + 3);
  assert.equal(width("<img=2>A€"), 200 + (65 + 128) / 2);
  assert.deepEqual(runsOf("a<col=ff>b<col=00ff00>c</col>d</col>e", 1).map(({ text, colour }) => [text, colour]), [["a", 1], ["b", 0xff], ["c", 0xff00], ["d", 0xff], ["e", 1]]);
});

test("a line through a text has its own colour, or else that of the text, and ends with its tag", () => {
  const strikes = (line: string) => runsOf(line, 7).map(({ text, strike }) => [text, strike]);
  assert.deepEqual(strikes("a<str>b<col=ff>c</str>d"), [["a", undefined], ["b", 7], ["c", 7], ["d", undefined]]);
  assert.deepEqual(strikes("<str=ff00>a</str>"), [["a", 0xff00]]);
});
