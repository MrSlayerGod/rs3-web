import fs from "node:fs";
import path from "node:path";

/**
 * Numbers of the game that its cache does not have, or not in a form we can use: how hard a rock is, how often a tree
 * gives a log. They are files in data/rs3/mechanics and, what comes from the wiki, data/rs3/wiki; each number says where
 * it is from (docs/mechanics/README.md).
 */
const ROOT = path.resolve(import.meta.dirname, "../../../data/rs3");

const CONFIDENCE = ["CAPTURE_VERIFIED", "DOCUMENTED", "DERIVED", "UNRESOLVED"] as const;
export interface Evidence { /** the game's */ revision: number; source: string; confidence: (typeof CONFIDENCE)[number]; note?: string }
/** `evidence` names one for the whole record, or one per field, with "rest" for the fields that are not named. */
export type Defined<T> = T & { evidence: string | Record<string, string> };
interface File<T> { about: string; licence?: string; evidence: Record<string, Evidence>; records: Defined<T>[] }

/** The records of a file, e.g. "mechanics/toolbelt" or "wiki/trees". A file with a mistake is refused whole. */
export function definitions<T extends object>(name: string): Defined<T>[] {
  const file = JSON.parse(fs.readFileSync(path.join(ROOT, `${name}.json`), "utf8")) as File<T>, [problem] = problemsOf(file, name.startsWith("wiki/"));
  if (problem) throw new Error(`data/rs3/${name}.json: ${problem}`);
  return file.records;
}

/** What is wrong with a file of definitions. */
export function problemsOf(file: Partial<File<object>>, fromWiki: boolean): string[] {
  const { about, licence, evidence = {}, records } = file, problems: string[] = [];
  if (!about) problems.push("it does not say what it is about");
  if (fromWiki && !licence) problems.push("data of the wiki needs its licence");
  for (const [name, { revision, source, confidence, note }] of Object.entries(evidence)) {
    const wrong = (what: string) => problems.push(`evidence ${name}: ${what}`);
    if (!Number.isInteger(revision)) wrong("no revision of the game");
    if (!source) wrong("no source");
    if (!CONFIDENCE.includes(confidence)) wrong(`confidence is one of ${CONFIDENCE.join(", ")}`);
    if (confidence === "CAPTURE_VERIFIED" && !/\bT\d+|\bowner\b/.test(source ?? "")) wrong("name the recording's ticks (T480), or the owner who saw it");
    if (confidence === "UNRESOLVED" && !note) wrong("say in a note what is not known");
    if (/\bwiki\b/i.test(source ?? "") && !/\brevision \d+/.test(source)) wrong("name the wiki's page and its revision");
  }
  if (!Array.isArray(records)) return [...problems, "no records"];
  records.forEach(({ evidence: own, ...fields }, i) => {
    if (!own) { problems.push(`record ${i}: no evidence`); return; }
    const names = typeof own === "string" ? [own] : Object.values(own);
    for (const name of names) if (!(name in evidence)) problems.push(`record ${i}: there is no evidence called ${name}`);
    if (typeof own !== "string" && !own.rest) for (const field of Object.keys(fields)) if (field !== "name" && !own[field]) problems.push(`record ${i}: no evidence for ${field}`);
  });
  return problems;
}
