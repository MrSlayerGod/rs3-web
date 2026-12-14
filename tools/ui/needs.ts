/** Which script commands an interface needs: walks from its hooks through the scripts they run, call and hang up as new hooks. */
import fs from "node:fs";
import path from "node:path";
import type { Cs2Operand, Cs2Script } from "../../packages/rs3-formats/src/cs2.ts";
import { absentCommands } from "../../packages/rs3-ui/src/hud/absentCommands.ts";
import { CommandSet } from "../../packages/rs3-ui/src/hud/commandSet.ts";
import { Hud } from "../../packages/rs3-ui/src/hud/hud.ts";
import { componentsOf, opcodes, root, scriptOf, source } from "./cache.ts";

/** Commands the script engine does itself. */
const CORE = new Set([...fs.readFileSync(path.join(root, "packages/rs3-ui/src/cs2vm.ts"), "utf8").matchAll(/case "(\w+)"/g)].map(([, name]) => name));
const absent = new CommandSet({} as never);
absentCommands(absent, {} as never);
const hud = new Hud(source, opcodes, { width: 1, height: 1 }, { menu: { commands: () => ({}) }, appearance: {}, options: {} } as never);

/** "missing": a script that gets there stops with an error. "stub": it is answered as if the game had nothing of the kind (absentCommands.ts). */
export const stateOf = (command: string): "missing" | "stub" | "there" => (!CORE.has(command) && !hud.handles(command) ? "missing" : absent.handlers.has(command) ? "stub" : "there");

export const isHook = (name: string) => /^(cc|if)_seton/.test(name);
export const numberIn = (operand: Cs2Operand) => (operand.kind === "int" ? operand.value : undefined);
/** How far back from the command that hangs up a hook its script's number can be. */
const REACH = 60;
/**
 * The script that a command hangs up as a hook. Its number comes first, then the arguments, then a text with a letter
 * for each of them ("iIs", plus "Y" for a list of triggers). Arguments can be worked out on the spot, so this looks
 * back for a number whose script takes just those arguments: nearly always right, not always.
 */
async function hooked(script: Cs2Script, at: number): Promise<number | undefined> {
  let letters: string | undefined;
  for (let i = at - 1; i >= Math.max(0, at - REACH); i--) {
    const { name, operand } = script.instructions[i];
    if (isHook(name)) return undefined;
    if (letters === undefined) { if (operand.kind === "string") letters = operand.value.replace(/Y$/, ""); continue; }
    const id = numberIn(operand);
    if (id === undefined || id <= 0 || !name.startsWith("push_constant")) continue;
    const target = await source.hasGroup(12, id) ? await scriptOf(id) : null, texts = letters.replace(/[^s]/g, "").length;
    if (target && target.argCounts.obj === texts && target.argCounts.int + target.argCounts.long === letters.length - texts) return id;
  }
  return undefined;
}

/** A command that is missing or a stub, and the way to the nearest script that uses it: from the hook on. */
export interface Need { command: string; state: "missing" | "stub"; way: number[]; users: number }

/**
 * Everything reached from the hooks of these interfaces, nearest first. A few scripts lead to half of the game (closing
 * any window, say), so what is many steps away hardly ever runs; `within` says how far to go.
 */
export async function needsOf(groups: number[], { within = 4, more = [] as number[] } = {}): Promise<{ scripts: number; needs: Need[] }> {
  const from = new Map<number, number>(), needs = new Map<string, Need>();
  let todo = [...more];
  for (const group of groups) for (const { listeners } of (await componentsOf(group)).values()) for (const [id] of listeners) if (typeof id === "number" && id > 0) todo.push(id);
  for (const id of todo) from.set(id, -1);
  todo = [...from.keys()];
  const wayTo = (id: number) => { const way = [id]; while (from.get(way[0])! >= 0) way.unshift(from.get(way[0])!); return way; };
  for (let step = 1; step <= within && todo.length; step++) {
    const next: number[] = [];
    for (const id of todo) {
      const script = await source.hasGroup(12, id) ? await scriptOf(id) : null, used = new Set<string>();
      for (const [at, { name, operand }] of script?.instructions.entries() ?? []) {
        if (!used.has(name)) {
          used.add(name);
          const state = stateOf(name), known = needs.get(name);
          if (known) known.users++; else if (state !== "there") needs.set(name, { command: name, state, way: wayTo(id), users: 1 });
        }
        const to = name === "gosub_with_params" ? numberIn(operand) : isHook(name) ? await hooked(script!, at) : undefined;
        if (to !== undefined && !from.has(to)) { from.set(to, id); next.push(to); }
      }
    }
    todo = next;
  }
  return { scripts: from.size, needs: [...needs.values()] };
}
