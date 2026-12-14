// Imported by tests whose content must run without a mistake: the world goes on after one and only writes it down, so nobody would see it.
import { after } from "node:test";
import assert from "node:assert/strict";

const said: string[] = [], { error } = console;
console.error = (...parts: unknown[]) => { if (/^\[server\] (content|script) failed/.test(String(parts[0]))) said.push(parts.map((p) => (p instanceof Error ? p.stack : String(p))).join(" ")); error(...parts); };
after(() => { console.error = error; assert.deepEqual(said.slice(0, 3), []); });
