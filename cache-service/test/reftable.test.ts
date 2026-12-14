import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { parseRefTable, parseMasterIndex } from "../../packages/rs3-formats/src/reftable.ts";
import { decompressContainer, readContainerHeader } from "../src/container.ts";
import { checkContainer, crc32 } from "../src/integrity.ts";

// format 6, version 7, flags=Named, 2 groups (ids 3, 5), each with children
function buildTable() {
  const b: number[] = [];
  const u8 = (v: number) => b.push(v & 255);
  const u16 = (v: number) => { u8(v >> 8); u8(v); };
  const i32 = (v: number) => { u8(v >>> 24); u8(v >>> 16); u8(v >>> 8); u8(v); };
  u8(6); i32(7); u8(0x1);
  u16(2); u16(3); u16(2);            // count, id deltas 3,+2
  i32(0x111); i32(0x222);            // name hashes
  i32(0xdeadbeef); i32(42);          // crcs
  i32(9); i32(10);                   // versions
  u16(2); u16(1);                    // child counts
  u16(0); u16(4); u16(1);            // child ids: [0,4], [1]
  i32(1); i32(2); i32(3);            // child name hashes
  return Uint8Array.from(b);
}

test("parses a format-6 named reference table and consumes it exactly", () => {
  const t = parseRefTable(buildTable());
  assert.equal(t.version, 7);
  assert.deepEqual([...t.groups.keys()], [3, 5]);
  assert.equal(t.groups.get(3)!.crc, 0xdeadbeef);
  assert.deepEqual(t.groups.get(3)!.childIds, [0, 4]);
  assert.equal(t.groups.get(5)!.version, 10);
});

test("rejects trailing bytes and unknown flags instead of guessing", () => {
  const good = buildTable();
  assert.throws(() => parseRefTable(Uint8Array.from([...good, 0])), /consumed/);
  const bad = good.slice(); bad[5] = 0x10;
  assert.throws(() => parseRefTable(bad), /unknown reference table flags/);
});

test("master index entries are 80 bytes each", () => {
  const buf = new Uint8Array(1 + 2 * 80);
  buf[0] = 2; new DataView(buf.buffer).setUint32(1 + 80, 1234);
  const m = parseMasterIndex(buf);
  assert.equal(m.length, 2);
  assert.equal(m[1].crc, 1234);
});

test("gzip container round-trips; crc accepts an optional version trailer", () => {
  const payload = Buffer.from("hello lumbridge");
  const gz = zlib.gzipSync(payload);
  const hdr = Buffer.alloc(9); hdr[0] = 2; hdr.writeUInt32BE(gz.length, 1); hdr.writeUInt32BE(payload.length, 5);
  const container = Buffer.concat([hdr, gz]);
  assert.equal(readContainerHeader(container).compressedLength, gz.length);
  assert.deepEqual(decompressContainer(container), payload);
  const crc = crc32(container);
  assert.ok(checkContainer(container, { crc }));
  assert.ok(checkContainer(Buffer.concat([container, Buffer.from([0, 7])]), { crc }));
  assert.ok(!checkContainer(container, { crc: (crc ^ 1) >>> 0 }));
});

test("unknown compression types are reported", () => {
  assert.throws(() => readContainerHeader(Uint8Array.from([9, 0, 0, 0, 1, 0, 0, 0, 1])), /unknown container compression/);
});
