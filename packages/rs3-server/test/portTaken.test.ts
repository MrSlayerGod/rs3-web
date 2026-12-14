// A start while the game runs already: it has to see that before it writes anything, and say how to end a server without a window.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { holderOf, isTaken, listenerIn, takenMessage } from "../src/portTaken.ts";

const root = path.resolve(import.meta.dirname, "../../..");

test("npm start on a port that is taken changes nothing and names the process", async (t) => {
  const other = net.createServer().listen(0, "127.0.0.1"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-start-"));
  t.after(() => { other.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  await once(other, "listening");
  const { port } = other.address() as net.AddressInfo;
  assert.equal(await isTaken(port), true);
  const env = { ...process.env, RS3_PORT: String(port), RS3_CLIENT_DIR: path.join(dir, "client"), RS3_PLAYERS_DIR: path.join(dir, "players") };
  const { status, stderr } = spawnSync(process.execPath, [path.join(root, "scripts/start.mjs")], { env, encoding: "utf8", timeout: 60_000 });
  assert.equal(status, 1);
  assert.deepEqual(fs.readdirSync(dir), [], "neither a client nor players");
  assert.match(stderr, process.platform === "win32" ? new RegExp(`Stop-Process -Id ${process.pid}\\b`) : /Stop-Process/);
  if (process.platform === "win32") assert.equal(holderOf(port).pid, process.pid);
});

test("a free port is free, also right after it was asked for", async () => {
  const other = net.createServer().listen(0, "127.0.0.1");
  await once(other, "listening");
  const { port } = other.address() as net.AddressInfo;
  other.close(); await once(other, "close");
  assert.deepEqual([await isTaken(port), await isTaken(port)], [false, false]);
});

test("who listens is found in the table of Windows in any language, not who is only connected", () => {
  const table = ["  Proto  Lokale Adresse         Remoteadresse          Status           PID", "  TCP    127.0.0.1:50000        127.0.0.1:8201         HERGESTELLT     11", "  TCP    127.0.0.1:8201         127.0.0.1:50000        HERGESTELLT     12", "  TCP    127.0.0.1:18201        0.0.0.0:0              ABHÖREN         13", "  TCP    127.0.0.1:8201         0.0.0.0:0              ABHÖREN         14"].join("\r\n");
  assert.deepEqual([listenerIn(table, 8201), listenerIn(table, 8202)], [14, undefined]);
  assert.match(takenMessage(8201, {}), /LocalPort 8201/);
});
