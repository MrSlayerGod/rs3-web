/**
 * Looks things up in the pinned cache for work on the interface. Every command is explained with an example in docs/UI-GUIDE.md.
 *   node tools/inspect-ui.ts <command> ...
 * Numbers can also be given as the game's own names, and components as group:component.
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { disassemble } from "../packages/rs3-formats/src/cs2.ts";
import { LISTENERS, type InterfaceComponent } from "../packages/rs3-formats/src/interfaceComponent.ts";
import type { Morph } from "../packages/rs3-formats/src/morph.ts";
import { allScripts, componentsOf, enumOf, interfaces, kinds, namesOf, numberOf, place, root, rowOf, rowsOf, scriptOf, signatureOf, structOf, varbits, type Kind } from "./ui/cache.ts";
import { needsOf, numberIn, stateOf } from "./ui/needs.ts";
import { locs, npcs, shownAt } from "./ui/things.ts";

const { positionals: [command, ...args], values: options } = parseArgs({ allowPositionals: true, options: { all: { type: "boolean" }, capture: { type: "string" }, within: { type: "string" } } });
const print = (...parts: unknown[]) => console.log(parts.filter((part) => part !== "" && part !== undefined).join("  "));
const MOST = 60, MOST_SCRIPTS = 6;
const name = async (kind: Kind, id: number) => (await namesOf(kind)).get(id) ?? "";
const title = async (kind: Kind, id: number) => `${kind} ${kind === "component" ? place(id) : id} ${await name(kind, id)}`.trimEnd();
const scriptTitle = (id: number) => { const s = signatureOf(id); return s ? `${s.name}(${s.arguments.map((a) => `${a.type} ${a.name}`).join(", ")})${s.returnTypes.length ? `: ${s.returnTypes.join(", ")}` : ""}` : ""; };
/** Numbers from here on are more likely a component than anything else. */
const FIRST_PLACE = 1 << 16;
/** A value with the component it may stand for. */
const explain = async (value: number | string) => {
  if (typeof value === "string") return JSON.stringify(value);
  const at = value >= FIRST_PLACE ? await name("component", value) : "";
  return at ? `${value} = ${place(value)} ${at}` : String(value);
};
/** Variables as instructions and hooks name them: 0 the player's, which the server keeps, 2 the client's, which scripts keep. */
const DOMAINS: Record<number, Kind> = { 0: "varp", 2: "varc" };

// ---

async function find(pattern: string, kind?: string) {
  const wanted = new RegExp(pattern, "i");
  for (const of of kind ? [kind as Kind] : kinds) {
    const found = [...await namesOf(of)].filter(([, text]) => wanted.test(text));
    for (const [id, text] of found.slice(0, options.all ? Infinity : MOST)) print(of, of === "component" ? place(id) : id, text);
    if (found.length > MOST && !options.all) print(`... ${found.length - MOST} more of kind ${of}; --all shows them`);
  }
}

/** One line for a component: what it is, where, what can be done with it, which scripts hang on it. */
async function describe(uid: number, c: InterfaceComponent) {
  const { content } = c, texts = "text" in content ? [content.text] : [];
  const modes = `${c.xMode}${c.yMode}${c.widthMode}${c.heightMode}`, number = (label: string, value: number | null | undefined, kind: Kind) => (value === null || value === undefined || value < 0 ? undefined : name(kind, value).then((text) => `${label}=${value} ${text}`.trimEnd()));
  const hooks = c.listeners.flatMap((hook, i) => (hook.length ? [`${LISTENERS[i]}=${hook[0]}(${hook.slice(1).join(", ")})`] : []));
  const heard = await Promise.all(c.triggers.flatMap((list, i) => list.map(async (id) => `${["varp", "container", "stat", "varc", "varc text"][i]} ${id} ${i === 2 ? "" : await name((["varp", "container", "varp", "varc", "varc"] as const)[i], id)}`.trimEnd())));
  return [
    place(uid), (await name("component", uid)).split("__").at(-1), content.kind, `[${c.x},${c.y} ${c.width}x${c.height}${modes === "0000" ? "" : ` modes ${modes}`}]`,
    c.visibilityFlags & 1 ? "hidden" : "", c.contentType ? `contenttype=${c.contentType}` : "", ...texts.filter(Boolean).map((text) => JSON.stringify(text)),
    content.kind === "graphic" ? await number("sprite", content.spriteId, "sprite") : "", content.kind === "text" ? await number("font", content.fontId, "font") : "", c.stylesheet === 0xffff ? "" : await number("stylesheet", c.stylesheet, "stylesheet"),
    c.events ? `events=0x${c.events.toString(16)}` : "", c.menuOptions.some(Boolean) ? `options=${JSON.stringify(c.menuOptions)}` : "", c.shortcuts.length ? `keys=${JSON.stringify(c.shortcuts)}` : "", ...hooks, heard.length ? `hears ${heard.join(", ")}` : "",
  ].filter(Boolean).join("  ");
}

async function showInterface(which: string, ...only: string[]) {
  const group = await numberOf("interface", which), components = await componentsOf(group), shown = new Set<number>();
  print(await title("interface", group), `${components.size} components`);
  const show = async (id: number, depth: number) => {
    if (shown.has(id)) return;
    shown.add(id);
    if (!only.length || only.includes(String(id))) print("  ".repeat(only.length ? 0 : depth) + await describe(group * FIRST_PLACE + id, components.get(id)!));
    for (const [child, { parent }] of components) if (parent === id) await show(child, depth + 1);
  };
  for (const [id, { parent }] of components) if (parent === null || parent === id || !components.has(parent)) await show(id, 0);
}

async function showScript(which: string) {
  const id = await numberOf("script", which), script = await scriptOf(id);
  if (!script) throw new Error(`the cache has no script ${id}`);
  print(`script ${id}`, scriptTitle(id));
  const lines = disassemble(script).split("\n");
  print(lines[0].replace(/^\S+\s*/, ""));
  for (const [i, { name: what, operand }] of script.instructions.entries()) {
    const value = numberIn(operand), state = stateOf(what);
    const note = what === "gosub_with_params" ? scriptTitle(value!) : operand.kind === "var" ? (DOMAINS[operand.domain] ? await name(DOMAINS[operand.domain], operand.id) : `domain ${operand.domain}`) : operand.kind === "varbit" ? await name("varbit", operand.id) : value !== undefined && value >= FIRST_PLACE ? (await explain(value)).replace(/^\d+ = /, "") : "";
    print(lines[i + 1].replace("gosub_with_params", "gosub").replace(/push_constant_(string|int)/, "push"), note && note !== String(value) ? `// ${note}` : "", state === "there" ? "" : `<-- ${state}`);
  }
  for (const [i, cases] of script.switches.entries()) {
    const { index } = script.instructions.find(({ operand }) => operand.kind === "switch" && operand.table === i)!;
    print(`switch#${i}:`, cases.map(({ value, offset }) => `${value} -> ${index + 1 + offset}`).join(", "));
  }
}

/** Who uses a script, a variable, a command, or any other number (an enum, a struct, a component...). */
async function uses(kind: string, which: string) {
  const variable = (["varp", "varc", "varbit"] as string[]).includes(kind), id = kind === "command" ? -1 : await numberOf(kind === "number" ? "component" : kind as Kind, which);
  print(`uses of ${kind} ${which}`);
  for await (const [script, { instructions }] of allScripts()) {
    const at = instructions.filter(({ name: what, operand }) => kind === "command" ? what === which
      : variable ? (operand.kind === "varbit" ? kind === "varbit" && operand.id === id : operand.kind === "var" && DOMAINS[operand.domain] === kind && operand.id === id)
      : numberIn(operand) === id && (kind !== "script" || what === "gosub_with_params" || what.startsWith("push_constant")));
    if (at.length) print(`script ${script}`, scriptTitle(script), "at", at.slice(0, MOST_SCRIPTS).map(({ index, name: what, operand }) => `${index}${"write" in operand && operand.write ? " (sets)" : what === "gosub_with_params" ? " (calls)" : ""}`).join(", "));
  }
  if (kind === "command") return;
  for (const group of await interfaces()) for (const [child, c] of await componentsOf(group)) {
    const hooks: string[] = c.listeners.flatMap((hook, i) => (kind === "script" ? hook[0] === id : kind === "number" && hook.slice(1).includes(id)) ? [LISTENERS[i]] : []), list = kind === "varp" ? 0 : kind === "varc" ? 3 : kind === "container" ? 1 : -1;
    if (list >= 0 && c.triggers[list].includes(id)) hooks.push("hears it");
    if (hooks.length) print(await title("component", group * FIRST_PLACE + child), hooks.join(", "));
  }
}

/** The NPCs and locs that are something else, or nothing, depending on these variables, and at which values. */
async function morphs(has: (morph: Morph) => boolean) {
  for (const [kind, types] of [["npc", await npcs()], ["loc", await locs()]] as const) for (const [id, { morph }] of types) {
    if (!morph || !has(morph)) continue;
    print(`  ${await title(kind, id)}`, morph.varbit >= 0 ? `by varbit ${morph.varbit}:` : `by varp ${morph.varp}:`, shownAt(types, morph));
  }
}

async function variable(kind: "varp" | "varc" | "varbit", which: string) {
  const id = await numberOf(kind, which), all = await varbits();
  if (kind === "varbit") {
    const bits = all.get(id);
    if (!bits) throw new Error(`the cache has no varbit ${id}`);
    print(await title("varbit", id), `bits ${bits.from} to ${bits.to} of`, DOMAINS[bits.domain] ? await title(DOMAINS[bits.domain], bits.parent) : `variable ${bits.parent} of domain ${bits.domain}`);
    await morphs((morph) => morph.varbit === id);
    return;
  }
  print(await title(kind, id));
  for (const [bit, { domain, parent, from, to }] of all) if (parent === id && DOMAINS[domain] === kind) print("  " + await title("varbit", bit), `bits ${from} to ${to}`);
  if (kind === "varp") await morphs(({ varp, varbit }) => varp === id || (all.get(varbit)?.domain === 0 && all.get(varbit)?.parent === id));
}

async function showStruct(id: number) {
  print(await title("struct", id));
  for (const [param, value] of Object.entries(await structOf(id))) print(`  ${param}`, await name("param", Number(param)), "=", await explain(value));
}
async function showEnum(id: number) {
  const { values, defaultInt, defaultString } = await enumOf(id);
  print(await title("enum", id), `${values.size} entries`, `otherwise ${await explain(defaultString ?? defaultInt ?? 0)}`);
  for (const [key, value] of values) print(`  ${await explain(key)}`, "->", await explain(value));
}
async function showRow(id: number) {
  const { table, columns } = await rowOf(id);
  print(await title("row", id), "in", await title("table", table));
  for (const [column, { values }] of columns) if (values?.length) print(`  column ${column}:`, (await Promise.all(values.map(explain))).join(", "));
}

/** The big windows and their tabs, with the interfaces of each tab. */
async function windows() {
  const params = await namesOf("param"), numbered = (prefix: string) => [...params].filter(([, text]) => new RegExp(`^${prefix}_?\\d+$`).test(text)).map(([id]) => id);
  const tabs = numbered("toplevel_v2_parent_tab_struct"), parts = numbered("toplevel_v2_parent_tab_suboverlay");
  print("The big windows (openWindow in screen.ts): number, tabs, interfaces");
  for (const [number, struct] of (await enumOf(await numberOf("enum", "toplevel_v2_parent_index_to_data"))).values) {
    print(`window ${number}`, await title("struct", Number(struct)));
    const window = await structOf(Number(struct));
    for (const tab of tabs) if (tab in window) {
      const of = await structOf(Number(window[tab]));
      print("   tab", tabs.indexOf(tab) + 1, await title("struct", Number(window[tab])), (await Promise.all(parts.filter((part) => Number(of[part] ?? -1) > 0).map((part) => title("interface", Number(of[part]))))).join(", "));
    }
  }
  print("The windows of the game screen (PANELS in panels.ts): number and frame");
  const frame = await numberOf("param", "toplevel_v2_window_layer"), slot = await numberOf("param", "toplevel_v2_window_content_layer");
  for (const [number, struct] of (await enumOf(await numberOf("enum", "toplevel_v2_window_id_to_data"))).values) {
    const of = await structOf(Number(struct));
    print(`window ${number}`, await title("struct", Number(struct)), frame in of ? `frame ${place(Number(of[frame]))}` : "", slot in of ? `panel in ${place(Number(of[slot]))}` : "");
  }
}

/** Script commands an interface needs that we do not have, and those that only answer "nothing"; with the way there from one of its hooks. */
async function needs(...which: string[]) {
  const within = Number(options.within ?? 4);
  for (const one of which) {
    const group = await numberOf("interface", one), { scripts, needs } = await needsOf([group], { within });
    print(await title("interface", group), `${scripts} scripts within ${within} steps`);
    for (const state of ["missing", "stub"]) for (const { command: what, way, users } of needs.filter((need) => need.state === state)) print(`  ${state}`, what, `in ${way.join(" > ")}`, users > 1 ? `and ${users - 1} more` : "");
  }
}

/** The packets about the interface around each moment the live game opened one, from a transcript of a capture. */
function opened(which: string) {
  const file = options.capture ?? path.join(root, ".local/tutorial/full.txt"), about = /^ {4}\[(if_|runclientscript|var|client_setvar|resume|opnpc|oploc|update_inv)/;
  if (!fs.existsSync(file)) throw new Error(`there is no recording at ${file}. Recordings of the live game are not in the repository: this command is for who has one of their own (--capture, docs/formats/captures.md). Everybody else uses the wiki, and marks what it does not say UNRESOLVED.`);
  const blocks = fs.readFileSync(file, "utf8").split(/^(?=\[\d+\])/m), wanted = new RegExp(`\\[if_opensub\\w*\\].* id=(?:${which}|\\S+) \\((?:${which})\\)|\\[if_opensub\\w*\\].* id=${which} \\(`);
  const at = blocks.flatMap((block, i) => (wanted.test(block) ? [i] : []));
  print(`opened in ${at.length} ticks`, at.map((i) => blocks[i].split("\n")[0]).join(" "));
  if (!at.length) return;
  // what led to it is in the tick before
  for (const i of [at[0] - 1, at[0]]) for (const line of blocks[i]?.split("\n") ?? []) if (/^\[/.test(line) || about.test(line) || /^ {8}/.test(line) === false && wanted.test(line)) print(line.slice(0, 220));
}

const each = (run: (id: number) => Promise<void>, kind: Kind) => async () => { for (const one of args) await run(await numberOf(kind, one)); };
const COMMANDS: Record<string, () => unknown> = {
  find: () => find(args[0], args[1]), interface: () => showInterface(args[0], ...args.slice(1)), script: async () => { for (const one of args) await showScript(one); },
  uses: () => uses(args[0], args[1]), needs: () => needs(...args), windows, opened: () => opened(args[0]),
  varp: () => variable("varp", args[0]), varc: () => variable("varc", args[0]), varbit: () => variable("varbit", args[0]),
  struct: each(showStruct, "struct"), enum: each(showEnum, "enum"), row: each(showRow, "row"),
  table: async () => { const id = await numberOf("table", args[0]); print(await title("table", id)); for (const row of await rowsOf(id)) await showRow(row); },
};
const run = COMMANDS[command ?? ""];
try {
  if (!run) throw new Error(`commands: ${Object.keys(COMMANDS).join(", ")}`);
  await run();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
