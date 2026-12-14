import { test } from "node:test";
import assert from "node:assert/strict";
import { Mouse } from "../src/mouse.ts";

test("choosing from an open menu is not a click on what lies below it", () => {
  const page = new EventTarget(), canvas = new EventTarget(), clicks: string[] = [];
  const ui = { choosing: false, dragged: false, aim: null, covers: () => true, options: () => [{ verb: "Open", name: "", act: () => clicks.push("Open") }], clicked: (pressed: unknown) => pressed };
  Object.assign(globalThis, { addEventListener: page.addEventListener.bind(page) });
  new Mouse({ canvas, ui: () => ui } as unknown as ConstructorParameters<typeof Mouse>[0]);
  const press = (menuOpen: boolean) => {
    ui.choosing = menuOpen;
    page.dispatchEvent(new Event("pointerdown"));
    ui.choosing = false; // the menu closes as soon as the button goes down
    canvas.dispatchEvent(Object.assign(new Event("click"), { clientX: 5, clientY: 5 }));
  };
  press(true);
  assert.deepEqual(clicks, []);
  press(false);
  assert.deepEqual(clicks, ["Open"]);
});
