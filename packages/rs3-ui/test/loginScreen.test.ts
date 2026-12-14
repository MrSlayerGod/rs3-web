import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { splitArchive } from "../../rs3-formats/src/archive.ts";
import { opcodeTableFromEntries } from "../../rs3-formats/src/cs2.ts";
import { ChatHistory } from "../src/hud/chat.ts";
import { Hud } from "../src/hud/hud.ts";
import { LoginReply } from "../src/hud/loginCommands.ts";
import { Minimenu } from "../src/hud/minimenu.ts";
import { ClientOptions } from "../src/hud/options.ts";
import { CLIENT } from "../src/hud/vars.ts";

// The game's own login screen, on the keyboard and with the mouse. Needs the local cache mirror.
const local = path.resolve(import.meta.dirname, "../../../.local"), table = path.resolve(import.meta.dirname, "../../../data/rs3/cs2-opcodes-952.json"), cacheDir = path.join(local, "cache");
const skip = !fs.existsSync(path.join(cacheDir, String(PINNED_CACHE.id), "255/255.dat"));

const SCREEN = 744, part = (id: number) => (SCREEN << 16) | id;
const NAME_FIELD = part(97), LOG_IN = part(140), CREATE = part(147), WAITING = part(184), POPUP = part(350), OK = part(358), TERMS = part(187);
const NAME = 2576, PASSWORD = 2577, TAB = 80, ENTER = 84;

test("the login screen hands over a name and a password once, and shows a refusal", { skip, timeout: 120_000 }, async () => {
  const store = new GroupStore(cacheDir, { offline: true });
  const source = {
    cacheId: PINNED_CACHE.id,
    groupFiles: async (major: number, group: number) => splitArchive(decompressContainer((await store.getGroup(major, group))!), (await store.refTable(major)).groups.get(group)!.childIds),
    hasGroup: async (major: number, group: number) => (await store.refTable(major)).groups.has(group),
  };
  let clock = 0;
  const asked: [string, string][] = [], pressed: number[] = [], errors: string[] = [];
  const login = { reply: LoginReply.None as number, submit: (name: string, password: string) => { asked.push([name, password]); }, cancel() {} };
  const hud = new Hud(source, opcodeTableFromEntries(JSON.parse(fs.readFileSync(table, "utf8")).opcodes), { width: 1280, height: 800 }, {
    clock: () => clock, held: () => ({ shift: false, ctrl: false, alt: false }), playerName: () => "", combatLevel: () => 0, tile: () => 0, usePlayer() {}, target: () => null,
    send() {}, chat: new ChatHistory(), menu: new Minimenu(), options: new ClientOptions(), appearance: { look: null }, login, pressed: (uid) => { pressed.push(uid); },
  }, SCREEN);
  hud.onError = (message) => errors.push(message);
  await hud.prepare();
  for (const id of [6498, 5187, 7050]) hud.vars.set(CLIENT, id, 1); // what live shows on a new computer
  hud.receive({ type: "if_hide", component: TERMS, hidden: true }); // the first packet opens the screen
  const pass = async (cycles = 10) => { for (let i = 0; i < cycles; i++) { clock++; hud.cycle(); await hud.settled(); } };
  const isShown = (uid: number) => hud.layout().shown.has(uid);
  const key = async (code: number, character = -1) => { for (const uid of hud.components.listening("key")) if (isShown(uid)) hud.fire(uid, "key", { key: code, character }); await pass(2); };
  const type = async (text: string) => { for (const sign of text) await key(-1, sign.charCodeAt(0)); };
  const click = async (uid: number) => {
    const { box } = hud.layout().shown.get(uid)!, x = box.x + box.width / 2, y = box.y + box.height / 2;
    hud.pointer.move(x, y); await pass(2); hud.pointer.press(); await pass(2); hud.pointer.release(); await pass();
  };
  await pass(60);

  const password = randomBytes(8).toString("hex");
  await click(NAME_FIELD);
  await type("ann"); await key(TAB); await type(password);
  assert.equal(hud.vars.getString(CLIENT, NAME), "ann");
  assert.ok(hud.vars.getString(CLIENT, PASSWORD) === password, "the password is in its field");
  await key(ENTER);
  assert.ok(asked.length === 1 && asked[0][0] === "ann" && asked[0][1] === password, "asked once, with what was typed");
  assert.equal(login.reply, LoginReply.Busy);
  assert.ok(isShown(WAITING) && !isShown(LOG_IN));

  login.reply = LoginReply.None;
  hud.run(2946, [0]);
  hud.run(2950, [3, 1, "No such name", 2608, "OK"]);
  await pass();
  assert.ok(isShown(POPUP) && !isShown(WAITING));
  assert.equal(hud.vars.getString(CLIENT, NAME), "ann");
  await key(13); // Esc
  assert.ok(!isShown(POPUP) && isShown(LOG_IN));

  await click(CREATE);
  assert.ok(pressed.includes(CREATE) && !pressed.includes(LOG_IN));
  hud.run(2950, [3, 1, "Once more", 2608, "OK"]); await pass();
  pressed.length = 0;
  await click(OK);
  assert.ok(!isShown(POPUP) && !pressed.includes(LOG_IN), "what the popup lies over is not clicked");
  hud.vars.setString(CLIENT, PASSWORD, "");
  await click(LOG_IN);
  assert.ok(pressed.includes(LOG_IN), "heard of, as its script does nothing without a password");
  assert.equal(asked.length, 1);
  assert.deepEqual(errors, []);
});
