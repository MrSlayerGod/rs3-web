import { test } from "node:test";
import assert from "node:assert/strict";
import { axisSize, axisPosition, placeComponent, spaces } from "../src/layout.ts";

test("size modes use pixels, parent remainder and 14-bit fixed point", () => {
  assert.deepEqual([axisSize(53, 0, 500), axisSize(53, 1, 500), axisSize(4096, 2, 501)], [53, 447, 125]);
  assert.throws(() => axisSize(5, 3, 500), /Unsupported size mode/);
});

test("position modes align the actual component extent to both edges and centre", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(mode => axisPosition(32, mode, 1537, 42)),
    [32, 779, 1463, 3, 750, 1492]);
  assert.equal(axisPosition(-1, 3, 100, 25), -1);
  assert.throws(() => axisPosition(1, 6, 100, 25), /Unsupported position mode/);
});

test("nested layout uses its parent origin and supports signed line endpoints", () => {
  assert.deepEqual(placeComponent({
    x: 25, y: 10, width: 8192, height: -8, xMode: 2, yMode: 0, widthMode: 2, heightMode: 0,
  }, { x: 20, y: 30, width: 160, height: 100 }), { x: 75, y: 40, width: 80, height: -8 });
});

test("a size can follow from the other side by a ratio", () => {
  const box = { x: 0, y: 0, xMode: 0, yMode: 0, width: 160, height: 0, widthMode: 0, heightMode: 4, aspect: { width: 16, height: 9 } };
  assert.deepEqual(placeComponent(box, { x: 0, y: 0, width: 500, height: 500 }), { x: 0, y: 0, width: 160, height: 90 });
});

test("layers share out their space: in a line, in cells, and within the margins of a group box", () => {
  const around = { x: 10, y: 0, width: 100, height: 40 }, layer = { kind: "layer" as const, scrollWidth: 0, scrollHeight: 0 };
  const one = (width: number, widthMode: number) => ({ x: 0, y: 0, width, height: 0, widthMode, heightMode: 1, xMode: 0, yMode: 0 });
  assert.deepEqual(spaces({ ...layer, arrangement: { line: "across", spacing: 5 } }, around, [one(30, 0), one(0, 1), one(0, 1)]).map(({ x, width }) => [x, width]), [[10, 30], [45, 30], [80, 30]]);
  assert.deepEqual(spaces({ ...layer, arrangement: { line: null, spacing: 2, cellWidth: 30, cellHeight: 10, sized: true } }, around, [one(0, 1), one(0, 1), one(0, 1), one(0, 1)]).map(({ x, y }) => [x, y]), [[12, 2], [44, 2], [76, 2], [12, 14]]);
  const groupBox = { margins: { left: 3, right: 4, top: 20, bottom: 1 } } as never;
  assert.deepEqual(spaces({ ...layer, groupBox }, around, [one(0, 1)]), [{ x: 13, y: 20, width: 93, height: 19 }]);
});
