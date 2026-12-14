import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { definitions, problemsOf } from "../src/definitions.ts";

const ROOT = path.resolve(import.meta.dirname, "../../../data/rs3");
/** Lists of the wiki from before this form; they say where they are from in `_source`. */
const OLDER = ["wiki/examines", "wiki/npc-life-points", "wiki/npc-life-points-alike", "wiki/npc-pins", "wiki/spawns-modern-areas", "wiki/spawns-pins"];

for (const dir of ["mechanics", "wiki"]) for (const file of fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(".json"))) {
  const name = `${dir}/${file.slice(0, -5)}`;
  if (!OLDER.includes(name)) test(`data/rs3/${name}.json says where its numbers are from`, () => assert.ok(definitions(name).length));
}

test("a definition without its revision, source and confidence is refused", () => {
  const good = { revision: 952, source: "cache 20261212", confidence: "DOCUMENTED" }, file = (evidence: object, record: object = { item: 1, evidence: "a" }, more = {}) => ({ about: "x", evidence: { a: evidence }, records: [record], ...more }) as never;
  assert.deepEqual(problemsOf(file(good), false), []);
  assert.deepEqual(problemsOf(file(good, { item: 1, xp: 2, name: "n", evidence: { xp: "a", rest: "a" } }), false), []);
  for (const [bad, about, wiki = false] of [
    [file({ ...good, revision: undefined }), /revision/], [file({ ...good, source: "" }), /source/], [file({ ...good, confidence: "SURE" }), /confidence/],
    [file({ ...good, confidence: "CAPTURE_VERIFIED", source: "the recording" }), /ticks/], [file({ ...good, confidence: "UNRESOLVED" }), /note/],
    [file({ ...good, source: "wiki, Mining" }), /page and its revision/], [file(good), /licence/, true],
    [file(good, { item: 1 }), /record 0: no evidence/], [file(good, { item: 1, evidence: "b" }), /called b/], [file(good, { item: 1, xp: 2, evidence: { xp: "a" } }), /for item/],
    [{} as never, /no records/],
  ] as [never, RegExp, boolean?][]) assert.match(problemsOf(bad, wiki).join("\n"), about);
});
