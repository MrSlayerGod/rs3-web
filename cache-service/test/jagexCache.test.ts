import { test } from "node:test";
import assert from "node:assert/strict";
import { decompressContainer } from "../src/container.ts";
import { checkContainer, crc32 } from "../src/integrity.ts";
import { packZlb, toJs5Layout } from "../src/jagexCache.ts";
import { splitArchive } from "../../packages/rs3-formats/src/archive.ts";

const files = ["first", "", "third file"].map((s) => Buffer.from(s));
/** As the game stores a group of several files: 1, the positions, the files. */
function gameLayout(parts: Buffer[]) {
  const start = 1 + 4 * (parts.length + 1), head = Buffer.alloc(start);
  head[0] = 1;
  let at = start;
  parts.forEach((p, i) => { head.writeUInt32BE(at, 1 + 4 * i); at += p.length; });
  head.writeUInt32BE(at, start - 4);
  return Buffer.concat([head, ...parts]);
}

test("groups stored by the game go back to JS5's layout", () => {
  const js5 = toJs5Layout(gameLayout(files), 3)!;
  assert.deepEqual(js5, Buffer.concat([...files, Buffer.from([0, 0, 0, 5, 255, 255, 255, 251, 0, 0, 0, 10, 1])]));
  assert.deepEqual([...splitArchive(js5, [4, 5, 9])].map(([id, f]) => [id, Buffer.from(f).toString()]), [[4, "first"], [5, ""], [9, "third file"]]);
});

test("a group in several chunks keeps them, and something else is not guessed at", () => {
  const js5 = toJs5Layout(gameLayout(files.filter((f) => f.length)), 2, () => [2])!;
  assert.equal(js5[js5.length - 1], 2);
  assert.equal(js5.subarray(0, 4).toString(), "fith");
  assert.deepEqual([...splitArchive(js5, [0, 1])].map(([, f]) => Buffer.from(f).toString()), ["first", "third file"]);
  assert.equal(toJs5Layout(gameLayout(files), 4), undefined);
  assert.equal(toJs5Layout(Buffer.from("no such thing at all"), 2), undefined);
});

test("a re-packed group is judged by its unpacked checksum", () => {
  const data = Buffer.from("the contents"), container = packZlb(data);
  assert.deepEqual(decompressContainer(container), data);
  assert.ok(checkContainer(container, { crc: 1, contentCrc: crc32(data) }));
  assert.ok(!checkContainer(container, { crc: 1, contentCrc: crc32(data) ^ 1 }));
  assert.ok(!checkContainer(container, { crc: 1 }));
  container[10] ^= 0xff;
  assert.ok(!checkContainer(container, { crc: 1, contentCrc: crc32(data) }));
});
