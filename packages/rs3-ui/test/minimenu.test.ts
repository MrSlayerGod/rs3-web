import { test } from "node:test";
import assert from "node:assert/strict";
import { MenuKind, Minimenu } from "../src/hud/minimenu.ts";

const pressed: string[] = [];
const entry = (verb: string, name = "", kind: number = MenuKind.Npc) => ({ kind, verb, name, act: () => { pressed.push(`${verb} ${name}`.trim()); } });
const entries = [entry("Talk to", "Guide"), entry("Trade", "Guide"), entry("Walk here", "", MenuKind.Other), entry("Attack", "Rat"), entry("Cancel", "", MenuKind.Other)];

/** What a command leaves behind, given what the script pushed before it. */
function run(menu: Minimenu, name: string, ...given: number[]) {
  const ints = [...given], strings: string[] = [];
  const vm = { pushInt: (v: number) => ints.push(v), popInt: () => ints.pop()!, pushString: (v: string) => strings.push(v) };
  menu.commands({ aim: null, stopAim() {} })[name](vm as never);
  return { ints, strings };
}

test("the hint at the mouse is about the first option under it", () => {
  const menu = new Minimenu();
  menu.hovered = entries;
  assert.deepEqual(run(menu, "get_active_minimenu_entry"), { ints: [MenuKind.Npc], strings: ["Talk to", "Guide", ""] });
  assert.equal(run(menu, "get_minimenu_length").ints[0], 5);
});

test("an open menu counts its groups, hides the hint, and gives its texts as a list or by group", () => {
  const menu = new Minimenu();
  menu.hovered = entries;
  assert.deepEqual(menu.show(entries), [5, 4]);
  assert.ok(menu.open && !menu.hovered.length);
  assert.deepEqual(run(menu, "unknown_command_29", -1, 2).strings, ["Walk here"]);
  assert.deepEqual(run(menu, "unknown_command_29", 0, 1).strings, ["Trade Guide"]);
  assert.deepEqual(run(menu, "unknown_command_28", 0), { ints: [2], strings: ["Guide"] });
});

test("choosing an entry does it and closes the menu", () => {
  const menu = new Minimenu();
  menu.show(entries);
  run(menu, "unknown_command_35", -1, 3, 0, 0);
  assert.deepEqual(pressed, ["Attack Rat"]);
  assert.equal(menu.open, false);
});

test("the line at the top left tells the first option and how many more there are, without Cancel", () => {
  const menu = new Minimenu();
  assert.equal(menu.line, "");
  menu.hovered = entries;
  assert.equal(menu.line, "Talk to Guide / 3 more options");
  menu.hovered = [entries[2], entries[4]];
  assert.equal(menu.line, "Walk here");
});
