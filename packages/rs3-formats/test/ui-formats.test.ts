import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeFontMetrics } from "../src/fontMetrics.ts";
import { decodeInterfaceComponent } from "../src/interfaceComponent.ts";

function component(type: number, content: number[], settings: { name?: number[]; version?: number;
  firstListener?: number[] } = {}): Uint8Array {
  const { name, version = 4, firstListener = [0] } = settings;
  const header = [
    version, type | (name ? 0x80 : 0), ...(name ?? []),
    0, 0, 0xff, 0xfe, 0, 3, 0, 40, 0, 20, 0, 0, 2, 1, 0xff, 0xff, 1,
  ];
  const actions = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0, 0];
  return Uint8Array.from([...header, ...content, ...actions, ...firstListener, ...new Uint8Array(25)]);
}

test("decodes signed positions, a named text component and typed load arguments", () => {
  const raw = component(4, [
    0x80, 0x01, 0x00, 0x02, 0, 0x80, 0, 16, 1, 2, 1, 0, 0x11, 0x22, 0x33, 40, 3,
  ], { name: [0x41, 0], firstListener: [2, 0, 0, 0, 0, 42, 1, 0x61, 0] });
  const result = decodeInterfaceComponent(raw);
  assert.equal(result.name, "A");
  assert.deepEqual([result.x, result.y, result.width, result.height, result.xMode, result.yMode, result.parent],
    [-2, 3, 40, 20, 2, 1, null]);
  assert.deepEqual(result.content, {
    kind: "text", fontId: 65538, text: "€", lineHeight: 16, horizontalAlign: 1, verticalAlign: 2,
    shadow: true, colour: 0x112233, transparency: 40, lineLimit: 3,
  });
  assert.deepEqual(result.listeners[0], [42, "a"]);
  assert.deepEqual(result.triggers, [[], [], [], [], []]);
});

test("decodes rectangle colour and rejects corrupt interface records", () => {
  const raw = component(3, [0, 0x12, 0x34, 0x56, 1, 11]);
  assert.deepEqual(decodeInterfaceComponent(raw).content, {
    kind: "rectangle", colour: 0x123456, fillFlags: 1, transparency: 11,
  });
  assert.throws(() => decodeInterfaceComponent(raw.subarray(0, -1)), /read past end/);
  assert.throws(() => decodeInterfaceComponent(Uint8Array.from([...raw, 0])), /trailing bytes/);
  assert.throws(() => decodeInterfaceComponent(component(3, [0, 0, 0, 0, 0, 0], { version: 12 })), /version 12/);
  assert.throws(() => decodeInterfaceComponent(component(3, [0, 0, 0, 0, 0, 0], { firstListener: [1, 2] })),
    /argument tag 2/);
});

test("decodes bitmap font sprite id, glyph arrays and trailer", () => {
  const raw = new Uint8Array(1809);
  const bytes = new DataView(raw.buffer);
  raw[0] = 1;
  bytes.setUint32(2, 500);
  raw[6 + 65] = 7;
  raw[6 + 256 + 65] = 12;
  raw[6 + 512 + 65] = 3;
  bytes.setUint16(774, 128);
  bytes.setUint16(776, 240);
  bytes.setUint16(778 + 2 * 65, 20);
  bytes.setUint16(778 + 512 + 2 * 65, 27);
  raw.set([14, 11, 8, 15, 3, 2, 1], 1802);
  const font = decodeFontMetrics(raw);
  assert.equal(font.kind, "bitmap");
  assert.equal(font.spriteId, 500);
  assert.deepEqual(font.glyphs[65], { width: 7, height: 12, bearingY: 3, x: 20, y: 27 });
  assert.deepEqual([font.baseline, font.sheetWidth, font.sheetHeight, font.scale, font.trailer], [14, 128, 240, 2, 1]);
  assert.throws(() => decodeFontMetrics(raw.subarray(0, -1)), /read past end/);
});

test("decodes vector font references with an exact record length", () => {
  const raw = Uint8Array.of(2, 0, 0, 1, 6, 14);
  assert.deepEqual(decodeFontMetrics(raw), { kind: "vector", sourceId: 262, size: 14 });
  assert.throws(() => decodeFontMetrics(Uint8Array.from([...raw, 0])), /trailing bytes/);
  assert.throws(() => decodeFontMetrics(Uint8Array.of(3)), /type 3/);
});
