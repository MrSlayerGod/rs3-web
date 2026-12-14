import { test } from "node:test";
import assert from "node:assert/strict";
import { CommandSet, ints } from "../src/hud/commandSet.ts";
import type { Groups } from "../src/scriptComponents.ts";
import type { SyncCache } from "../src/scriptConfig.ts";
import { createMachine } from "../src/scriptEngine.ts";
import { opcodeTableFromEntries } from "../../rs3-formats/src/cs2.ts";
import type { InterfaceComponent } from "../../rs3-formats/src/interfaceComponent.ts";

const TABLE = opcodeTableFromEntries([
  { op: 1, name: "push_constant_int", enc: "int32" },
  { op: 2, name: "return", enc: "u8" },
  { op: 3, name: "cc_create", enc: "u8" },
  { op: 4, name: "cc_setcolour", enc: "u8" },
]);
const u16 = (n: number) => [n >> 8, n & 255];
const push = (n: number) => [...u16(1), ...[24, 16, 8, 0].map((s) => (n >> s) & 255)];
const PARENT = 1 << 16, RECTANGLE = 3;
const create = (index: number, cursor: number) => [push(PARENT), push(RECTANGLE), push(index), [...u16(3), cursor]];
const colour = (value: number, cursor: number) => [push(value), [...u16(4), cursor]];

test("cc_ commands act on the active or the dot component their operand names", () => {
  const instructions = [...create(0, 0), ...create(1, 1), ...colour(0xaa, 0), ...colour(0xbb, 1), [...u16(2), 0]];
  // unnamed script; instruction count, six zero local/argument counts, no switches
  const bytes = Uint8Array.from([0, ...instructions.flat(), 0, 0, ...u16(instructions.length), ...new Array(12).fill(0), 0, ...u16(1)]);
  const cache: SyncCache = { cacheId: 0, file: () => bytes, fileById: () => undefined, groupFiles: () => new Map() };
  const layer = { parent: null, visibilityFlags: 0, content: { kind: "layer", scrollWidth: 0, scrollHeight: 0 } } as unknown as InterfaceComponent;
  const groups: Groups = new Map([[1, new Map([[0, layer]])]]);
  const machine = createMachine(cache, groups, TABLE, { x: 0, y: 0, width: 100, height: 100 }, {
    mounts: new Map(), changed() {},
    commands({ state, components }) {
      const commands = new CommandSet(state);
      commands.set("cc_create", (vm) => { const [parent, type, index] = ints(vm, 3); state.active = components.create(parent, type, index); });
      commands.set("cc_setcolour", (vm) => { const { content } = components.get(state.active); components.edit(state.active, { content: { ...content, colour: vm.popInt() } as typeof content }); });
      assert.throws(() => commands.set("cc_create", () => {}), /twice/);
      return commands.handlers;
    },
  });
  machine.run(1);
  const colourOf = (index: number) => {
    const { content } = groups.get(1)!.get(machine.components.child(PARENT, index)! & 0xffff)!;
    return content.kind === "rectangle" ? content.colour : undefined;
  };
  assert.deepEqual([colourOf(0), colourOf(1)], [0xaa, 0xbb]);
});
