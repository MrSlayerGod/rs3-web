// Builds .local/tutorial/tutorial.json: everything the tutorial island says, in order, with where its NPCs, ground
// items and changing locs are (docs/formats/tutorial.md, packages/rs3-captures/src/tutorial.ts). The texts are the
// game's own and come from the project owner's capture, so the file stays out of the repository.
//
// Usage: node tools/build-tutorial.ts [transcript]   (default: .local/tutorial/full-with-looks.txt; see docs/formats/captures.md §6)
import fs from "node:fs";
import { readTutorial } from "../packages/rs3-captures/src/tutorial.ts";

const from = process.argv[2] ?? ".local/tutorial/full-with-looks.txt", to = ".local/tutorial/tutorial.json";
const tutorial = readTutorial(fs.readFileSync(from, "utf8"));
fs.mkdirSync(".local/tutorial", { recursive: true });
// one entry per line, so that the file can be read and searched
const sections = Object.entries(tutorial).map(([key, list]) => `${JSON.stringify(key)}: [\n${list.map((item: unknown) => JSON.stringify(item)).join(",\n")}\n]`);
fs.writeFileSync(to, `{\n${sections.join(",\n")}\n}\n`);
console.log(`${to}: ${Object.entries(tutorial).map(([key, list]) => `${list.length} ${key}`).join(", ")}`);
