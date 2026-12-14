import { test } from "node:test";
import assert from "node:assert/strict";
import type { FollowCamera } from "../src/followCamera.ts";
import type { GameInterface } from "../src/gameInterface.ts";
import { listen } from "../src/listen.ts";

test("the game hears of every key, and leaves reload, full screen and tools to the browser", () => {
  const heard: string[] = [], on = new Map<string, ((e: unknown) => void)[]>();
  Object.assign(globalThis, { addEventListener: (type: string, f: (e: unknown) => void) => { on.set(type, [...on.get(type) ?? [], f]); } });
  const ui = { key: (e: KeyboardEvent) => { heard.push(e.key); return true; }, typing: true } as unknown as GameInterface;
  listen({ addEventListener() {} } as unknown as HTMLCanvasElement, { key: () => false } as unknown as FollowCamera, () => ui, () => {});
  const prevented = ["F5", "F11", "F12", "F1", "a", "Tab"].filter((key) => {
    let is = false;
    for (const f of on.get("keydown")!) f({ key, getModifierState: () => false, preventDefault: () => { is = true; } });
    return is;
  });
  assert.deepEqual(prevented, ["F1", "a", "Tab"]);
  assert.equal(heard.length, 6);
});
