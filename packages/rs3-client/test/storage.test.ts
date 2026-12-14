import assert from "node:assert/strict";
import test from "node:test";
import { keep, kept, keptList } from "../src/storage.ts";

const withStorage = (storage: object | undefined, then: () => void) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { if (!storage) throw new Error("blocked"); return storage; } });
  try { then(); } finally { if (before) Object.defineProperty(globalThis, "localStorage", before); else delete (globalThis as { localStorage?: unknown }).localStorage; }
};

test("damaged or refused storage reads as empty and never stops the game", () => {
  for (const damaged of ["{", "null", "{}", "7", "[null, 3, [1]]"]) withStorage({ getItem: () => damaged }, () => assert.deepEqual(keptList("options"), [], damaged));
  withStorage({ getItem: () => "[[3,127],[5,\"text\"]]" }, () => assert.deepEqual(keptList("options"), [[3, 127], [5, "text"]]));
  withStorage(undefined, () => { assert.equal(kept("name"), null); keep("name", "somebody"); });
});
