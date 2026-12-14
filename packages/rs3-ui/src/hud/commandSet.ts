import type { Cs2Vm } from "../cs2vm.ts";
import type { CommandContext, Handler } from "../scriptEngine.ts";
import type { Configs } from "./configs.ts";
import type { Hud, HudHost } from "./hud.ts";
import type { Vars } from "./vars.ts";

type Value = number | string | boolean;

/** Takes `n` numbers off the stack, in the order the script gave them. */
export const ints = (vm: Cs2Vm, n: number) => Array.from({ length: n }, () => vm.popInt()).reverse();
export const push = (vm: Cs2Vm, v: Value) => { if (typeof v === "string") vm.pushString(v); else vm.pushInt(Number(v)); };

/** What every group of commands works with. */
export interface Commanded extends CommandContext { vars: Vars; configs: Configs; hud: Hud; host: HudHost }

/** Script commands by name, with short ways to define the usual kinds. */
export class CommandSet {
  readonly handlers = new Map<string, Handler>();
  private readonly state: CommandContext["state"];
  constructor(state: CommandContext["state"]) { this.state = state; }

  set = (name: string, run: Handler) => {
    if (this.handlers.has(name)) throw new Error(`command ${name} is defined twice`);
    this.handlers.set(name, run);
  };
  /** Pops `count` numbers and pushes what comes back. */
  from = (name: string, count: number, value: (...given: number[]) => Value) => this.set(name, (vm) => push(vm, value(...ints(vm, count))));
  /** Most commands about components exist twice: `cc_` acts on the current component, `if_` on one named by the last argument. */
  both = (name: string, run: (vm: Cs2Vm, uid: number) => void) => {
    this.set(`cc_${name}`, (vm) => run(vm, this.state.active));
    this.set(`if_${name}`, (vm) => run(vm, vm.popInt()));
  };
  getter = (name: string, value: (uid: number) => Value) => this.both(name, (vm, uid) => push(vm, value(uid)));
}
