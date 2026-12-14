// Writes data/rs3/mechanics/toolbelt.json: which player variables say that a tool is on the tool belt. It is what the
// game's own script check_toolbelt (7090) asks: a switch on the item, and three lists of tools from worst to best.
// Usage: node tools/build-toolbelt.ts (needs the local cache)
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../cache-service/src/pin.ts";
import { SyncMirror } from "../packages/rs3-collision/src/syncMirror.ts";
import { decodeScript, opcodeTableFromEntries } from "../packages/rs3-formats/src/cs2.ts";
import { gameData } from "../packages/rs3-server/src/gameData.ts";

const CACHE = path.resolve(import.meta.dirname, "../.local/cache"), SCRIPTS = 12, CHECK_TOOLBELT = 7090;
/** Config enums with the tools that replace each other, the varbit that says there is one, and the one that says which: from `first` for the worst. */
const FAMILIES = [{ list: 6397, has: 2985, which: 18522, first: 0 }, { list: 2433, has: 2983, which: 18521, first: 0 }, { list: 12936, which: 45999, first: 1 }];

const { opcodes } = JSON.parse(fs.readFileSync("data/rs3/cs2-opcodes-952.json", "utf8"));
const data = gameData(CACHE), { instructions, switches } = decodeScript(new SyncMirror(CACHE).groupFiles(SCRIPTS, CHECK_TOOLBELT)!.get(0)!, opcodeTableFromEntries(opcodes));
const numberAt = (at: number) => { const { operand } = instructions[at]; if (!("value" in operand)) throw new Error(`no number at ${at}`); return Number(operand.value); };

type Bits = [varbit: number, least: number][];
const belt = new Map<number, Bits>();
for (const { list, has, which, first } of FAMILIES)
  for (const [place, item] of data.list(list)!) belt.set(Number(item), [...(has ? [[has, 1] as [number, number]] : []), [which, place + first]]);

const start = instructions.findLastIndex((i) => i.name === "switch") + 1;
for (const { value: item, offset } of switches[1]) {
  const bits: Bits = [];
  // each question: push_varbit, push a number, a comparison that jumps over the "no"; then "push 1, return"
  for (let at = start + offset; instructions[at].name === "push_varbit"; at += 4) {
    const { operand } = instructions[at], compare = instructions[at + 2].name;
    if (operand.kind !== "varbit" || !["branch_equals", "branch_greater_than"].includes(compare)) throw new Error(`unknown question for ${item} at ${at}`);
    bits.push([operand.id, numberAt(at + 1) + (compare === "branch_equals" ? 0 : 1)]);
  }
  belt.set(item, bits);
}

const records = [...belt].sort(([a], [b]) => a - b).map(([item, bits]) => JSON.stringify({ item, name: data.item(item)?.name, bits, evidence: "script" }));
const evidence = { script: { revision: PINNED_CACHE.build.major, source: `cache ${PINNED_CACHE.id}: client script ${CHECK_TOOLBELT} (check_toolbelt) and config enums ${FAMILIES.map((f) => f.list).join(", ")}`, confidence: "DOCUMENTED" } };
fs.writeFileSync("data/rs3/mechanics/toolbelt.json", `{
"about": "Tools that go on the tool belt. A tool is there when each varbit in bits has at least the number after it. Made by tools/build-toolbelt.ts.",
"evidence": ${JSON.stringify(evidence)},
"records": [
${records.join(",\n")}
]
}
`);
console.log(`${records.length} tools`);
