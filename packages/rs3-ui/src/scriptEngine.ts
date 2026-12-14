import { decodeScript, type Cs2Instruction, type Cs2OpcodeTable, type Cs2Script } from "../../rs3-formats/src/cs2.ts";
import { Cs2Vm, Cs2VmError, DataNotLoaded } from "./cs2vm.ts";
import type { Rect } from "./layout.ts";
import { scriptComponents, type Groups, type ScriptComponents } from "./scriptComponents.ts";
import { scriptConfig, type SyncCache } from "./scriptConfig.ts";

export type RunState = {
  /** The component the current command acts on: `cursors[cursor]`. */
  active: number;
  /** The active (0) and dot (1) component; a command's byte operand selects one. */
  cursors: [number, number]; cursor: 0 | 1;
  /** The size of the window. */
  canvas: Rect;
};

export type Handler = (vm: Cs2Vm, instr: Cs2Instruction) => void;
/** What commands work on. */
export interface CommandContext { state: RunState; components: ScriptComponents; config: ReturnType<typeof scriptConfig> }
/** The component each open group hangs in, what to call after a change (see {@link scriptComponents}), and the commands by name. */
export interface MachineParts { mounts: ReadonlyMap<number, number>; changed(uid?: number): void; commands(context: CommandContext): ReadonlyMap<string, Handler> }

/** Runs the scripts of the cache on the components of the open groups. `canvas` may change its size. */
export function createMachine(cache: SyncCache, groups: Groups, table: Cs2OpcodeTable, canvas: Rect, { mounts, changed, commands }: MachineParts) {
  const state: RunState = {
    get active() { return this.cursors[this.cursor]; },
    set active(uid) { this.cursors[this.cursor] = uid; },
    cursors: [-1, -1], cursor: 0, canvas,
  };
  const components = scriptComponents(groups, canvas, mounts, changed), config = scriptConfig(cache, components), handlers = commands({ state, components, config });
  const scripts = new Map<number, Cs2Script>();
  const loadScript = (id: number) => {
    let s = scripts.get(id);
    if (!s) { const b = cache.file(12, id, 0); if (!b) throw new Cs2VmError(`missing script ${id}`); scripts.set(id, s = decodeScript(b, table)); }
    return s;
  };
  const vm = new Cs2Vm({
    loadScript,
    command(instr, vm) {
      const handler = handlers.get(instr.name);
      if (!handler) throw new Cs2VmError(`unimplemented command ${instr.name}`);
      state.cursor = instr.operand.kind === "byte" && instr.operand.value === 1 ? 1 : 0;
      handler(vm, instr);
    },
  });
  /** whether a script stands waiting for data (a script that could not even start does not) */
  let paused = false;
  function go(step: () => unknown) {
    paused = false;
    try { step(); } catch (e) {
      if (e instanceof DataNotLoaded) paused = true;
      else (e as Error).message += ` (in ${vm.trace((s) => [...scripts].find(([, script]) => script === s)?.[0])})`;
      throw e;
    }
  }
  return {
    config, components,
    handles: (command: string) => handlers.has(command),
    run(id: number, args: (number | string)[] = [], active = -1) {
      paused = false;
      state.cursors = [active, active];
      const script = loadScript(id), numbers = args.filter((a): a is number => typeof a === "number"), ints = numbers.length - script.argCounts.long;
      go(() => vm.run(script, {
        ints: numbers.slice(0, ints),
        strings: args.filter((a): a is string => typeof a === "string"),
        longs: numbers.slice(ints).map(BigInt), // our packets and hooks do not tell them apart
      }));
    },
    paused: () => paused,
    resume: () => go(() => vm.resume()),
    /** Give up the paused script. */
    abandon: () => { paused = false; },
  };
}
