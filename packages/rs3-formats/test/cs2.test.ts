import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { splitArchive } from "../src/archive.ts";
import { decodeScript, opcodeTableFromEntries, disassemble } from "../src/cs2.ts";

const SCRIPT_INDEX = 12;

// ---- byte builder for synthetic scripts -------------------------------------
const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const i32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const i64 = (v: bigint) => { const b: number[] = []; for (let i = 7; i >= 0; i--) b.push(Number((v >> BigInt(i * 8)) & 0xffn)); return b; };
const str0 = (s: string) => [...[...s].map((c) => c.charCodeAt(0)), 0];

function build(opts: {
  name: string | null; instr: number[][]; local: [number, number, number]; arg: [number, number, number];
  switches?: { value: number; offset: number }[][]; declaredCount?: number;
}): Uint8Array {
  const name = opts.name === null ? [0] : str0(opts.name);
  const instr = opts.instr.flat();
  const switches = opts.switches ?? [];
  const switchRegion = [switches.length, ...switches.flatMap((cs) => [...u16(cs.length), ...cs.flatMap((c) => [...i32(c.value), ...i32(c.offset)])])];
  const fixed = [...i32(opts.declaredCount ?? opts.instr.length), ...u16(opts.local[0]), ...u16(opts.local[1]), ...u16(opts.local[2]), ...u16(opts.arg[0]), ...u16(opts.arg[1]), ...u16(opts.arg[2])];
  return Uint8Array.from([...name, ...instr, ...fixed, ...switchRegion, ...u16(switchRegion.length)]);
}

const TABLE = opcodeTableFromEntries([
  { op: 1, name: "push_constant_int", enc: "int32" },
  { op: 2, name: "branch", enc: "int32" },
  { op: 3, name: "return", enc: "u8" },
  { op: 4, name: "push_constant_string", enc: "typed_const" },
  { op: 5, name: "push_long_constant", enc: "int32" }, // enc int32, but name forces an 8-byte read
  { op: 6, name: "gosub_with_params", enc: "int32" },
  { op: 7, name: "push_var", enc: "var" },
  { op: 8, name: "push_varbit", enc: "varbit" },
  { op: 9, name: "switch", enc: "int32" },
]);

test("decodes every operand kind and the trailer", () => {
  const data = build({
    name: "test", local: [1, 2, 3], arg: [4, 5, 6],
    switches: [[{ value: 5, offset: 2 }, { value: 9, offset: -1 }]],
    instr: [
      [...u16(1), ...i32(258)],                 // 0 push_constant_int 258
      [...u16(4), 2, ...str0("hi")],            // 1 push_constant_string "hi"
      [...u16(5), ...i64(0x0102030405060708n)], // 2 push_long_constant
      [...u16(6), ...i32(100)],                 // 3 gosub_with_params 100
      [...u16(7), 3, ...u16(7), 1],             // 4 push_var domain3 id7 write
      [...u16(8), 1, 2, 3, 0],                  // 5 push_varbit id 0x010203 read
      [...u16(9), ...i32(0)],                   // 6 switch table 0
      [...u16(2), ...i32(-3)],                  // 7 branch -> 7+1-3 = 5
      [...u16(3), 0],                           // 8 return
    ],
  });
  const s = decodeScript(data, TABLE);
  assert.equal(s.name, "test");
  assert.deepEqual(s.localCounts, { int: 1, obj: 2, long: 3 });
  assert.deepEqual(s.argCounts, { int: 4, obj: 5, long: 6 });
  assert.equal(s.instructions.length, 9);
  assert.deepEqual(s.instructions[0].operand, { kind: "int", value: 258 });
  assert.deepEqual(s.instructions[1].operand, { kind: "string", value: "hi" });
  assert.deepEqual(s.instructions[2].operand, { kind: "long", value: 0x0102030405060708n });
  assert.deepEqual(s.instructions[4].operand, { kind: "var", domain: 3, id: 7, write: true });
  assert.deepEqual(s.instructions[5].operand, { kind: "varbit", id: 0x010203, write: false });
  assert.deepEqual(s.instructions[6].operand, { kind: "switch", table: 0 });
  assert.deepEqual(s.instructions[7].operand, { kind: "branch", offset: -3, target: 5 });
  assert.deepEqual(s.instructions[8].operand, { kind: "byte", value: 0 });
  assert.deepEqual(s.switches, [[{ value: 5, offset: 2 }, { value: 9, offset: -1 }]]);
  assert.match(disassemble(s), /gosub_with_params 100/);
});

test("decodes an unnamed script and the long string-constant tag", () => {
  const data = build({
    name: null, local: [0, 0, 0], arg: [0, 0, 0],
    instr: [[...u16(4), 1, ...i64(-2n)], [...u16(3), 0]], // push_constant_string tag=1 (long), return
  });
  const s = decodeScript(data, TABLE);
  assert.equal(s.name, null);
  assert.deepEqual(s.instructions[0].operand, { kind: "long", value: -2n });
});

test("rejects structural inconsistencies", () => {
  assert.throws(() => decodeScript(build({ name: "x", local: [0, 0, 0], arg: [0, 0, 0], instr: [[...u16(99), 0]] }), TABLE), /unknown opcode 99/);
  assert.throws(() => decodeScript(build({ name: "x", local: [0, 0, 0], arg: [0, 0, 0], instr: [[...u16(3), 0]], declaredCount: 2 }), TABLE), /declared 2/);
  assert.throws(() => decodeScript(build({ name: "x", local: [0, 0, 0], arg: [0, 0, 0], instr: [[...u16(4), 9, 0]] }), TABLE), /tag 9/);
});

// ---- corpus: real mirrored scripts frame cleanly ----------------------------
const cacheRoot = path.resolve(import.meta.dirname, "../../../.local/cache");
const tablePath = path.resolve(import.meta.dirname, "../../../data/rs3/cs2-opcodes-952.json");

test("all mirrored index-12 scripts frame with a matching instruction count", async (t: TestContext) => {
  const store = new GroupStore(cacheRoot, { offline: true }), groups = store.held(SCRIPT_INDEX);
  if (!groups.length || !fs.existsSync(tablePath)) { t.skip("local cache mirror or opcode table absent"); return; }

  const table = opcodeTableFromEntries(JSON.parse(fs.readFileSync(tablePath, "utf8")).opcodes);
  const ref = await store.refTable(SCRIPT_INDEX);

  let scripts = 0, instructions = 0;
  for (const group of groups) {
    const entry = ref.groups.get(group);
    if (!entry) continue;
    const children = splitArchive(decompressContainer(await store.getGroup(SCRIPT_INDEX, group)), entry.childIds);
    for (const [, bytes] of children) {
      const s = decodeScript(bytes, table); // throws on any inconsistency, incl. count mismatch
      scripts++; instructions += s.instructions.length;
    }
  }
  t.diagnostic(`${scripts} scripts, ${instructions} instructions framed`);
  assert.ok(scripts >= 98, `expected the 98 lobby scripts at least, framed ${scripts}`);
});
