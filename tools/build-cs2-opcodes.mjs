// Builds which command of the interface's scripts is which number, and how wide its operand is (docs/formats/cs2.md §7):
// data/rs3/cs2-opcodes-952.json. The names and numbers are those of zwyz/rs3-cache (MIT, data/rs3/NOTICE-zwyz-rs3-cache.txt).
// Usage: node tools/build-cs2-opcodes.mjs [opcodes-952.txt]   (without a file it is downloaded at the commit below)
import fs from "node:fs";
import path from "node:path";

const BUILD = 952, COMMIT = "b441b38670737204f9d94c4abea07295e4d572ab", SOURCE = `https://raw.githubusercontent.com/zwyz/rs3-cache/${COMMIT}/data/opcodes-${BUILD}.txt`;
/** Commands whose operand is four bytes; a few others have one of their own, and all the rest a single byte. The same in every build. */
const WIDE = new Set(["switch", "push_constant_int", "push_long_constant", "define_array", "push_array_int", "pop_array_int", "push_array_int_and_index", "push_array_int_leave_index_on_stack", "pop_array_int_leave_value_on_stack", "join_string", "gosub_with_params"]);
const OWN = { push_constant_string: "typed_const", push_var: "var", pop_var: "var", push_varbit: "varbit", pop_varbit: "varbit" };
const widthOf = (name) => OWN[name] ?? (WIDE.has(name) || /^(long_)?branch/.test(name) || /^(push|pop)_(int|string|long)_local$/.test(name) ? "int32" : "u8");

const given = process.argv[2], text = given ? fs.readFileSync(given, "utf8") : await (await fetch(SOURCE)).text();
const opcodes = text.trim().split(/\r?\n/).map((line) => {
  const [, name, op] = /^(\w+),(\d+)$/.exec(line) ?? [];
  if (!name) throw new Error(`no command: ${line.slice(0, 80)}`);
  return { op: Number(op), name, enc: widthOf(name) };
}).sort((a, b) => a.op - b.op);
const head = { about: `The commands of the interface's scripts in build ${BUILD}: number, name and kind of operand.`, source: `names and numbers: ${SOURCE}, MIT, Copyright 2024 zwyz, see NOTICE-zwyz-rs3-cache.txt; kinds of operand: tools/build-cs2-opcodes.mjs` };
const file = path.resolve(import.meta.dirname, `../data/rs3/cs2-opcodes-${BUILD}.json`);
fs.writeFileSync(file, `{\n${Object.entries(head).map(([key, value]) => `"${key}": ${JSON.stringify(value)},\n`).join("")}"opcodes": [\n${opcodes.map((o) => JSON.stringify(o)).join(",\n")}\n]\n}\n`);
console.log(`${file}: ${opcodes.length} commands`);
