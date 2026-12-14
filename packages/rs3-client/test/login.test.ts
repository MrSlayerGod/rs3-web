import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { LoginReason, type ClientPacket } from "../../rs3-protocol/src/index.ts";
import { LoginReply } from "../../rs3-ui/src/hud/loginCommands.ts";
import type { Who } from "../src/connection.ts";
import type { GameInterface, OtherScreen } from "../src/gameInterface.ts";
import { leaveGame, LoginScreen } from "../src/login.ts";

const NAME = 2576, PASSWORD = 2577, REMEMBER = 3681, SAVED_NAME = 3683, FIELD = 174, LOG_IN = 2945, SAY = 2950, SAID = 2954, ENTER = 84, part = (id: number) => (744 << 16) | id, CREATE = part(147), LOG_IN_BUTTON = part(140), POPUP = part(350);

const memory = () => { const kept = new Map<string, string>(); return { kept, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } }; };
let browser = memory(), tab = memory();
beforeEach(() => {
  browser = memory(); tab = memory();
  Object.defineProperties(globalThis, { localStorage: { configurable: true, value: browser }, sessionStorage: { configurable: true, value: tab }, location: { configurable: true, value: { reload() {} } } });
});

/** The login screen without its pictures: the script that logs in hands over the fields, as the game's own does. */
async function screen(savedName = "") {
  const vars = new Map<number, number | string>([[REMEMBER, -1], [SAVED_NAME, savedName]]), said: string[] = [], entered: Who[] = [], sent: ClientPacket[] = [];
  const shown = new Set<number>();
  let other!: OtherScreen;
  const login = new LoginScreen({
    connection: { enter: (who) => { entered.push({ ...who }); }, leave() {}, send: (p) => { sent.push(p); } },
    openScreen: async (made) => { other = made; return ui; },
  });
  const hud = {
    vars: { get: (_: number, id: number) => vars.get(id), set: (_: number, id: number, value: number) => { vars.set(id, value); }, getString: (_: number, id: number) => vars.get(id) ?? "", setString: (_: number, id: number, value: string) => { vars.set(id, value); } },
    settled: async () => {}, layout: () => ({ shown }),
    run: (script: number, args: (number | string)[] = []) => {
      if (script === SAY) { said.push(args[2] as string); shown.add(POPUP); }
      if (script === SAID) shown.delete(POPUP);
      if (script === LOG_IN && vars.get(NAME) && vars.get(PASSWORD)) { login.reply = LoginReply.Busy; other.login.submit(vars.get(NAME) as string, vars.get(PASSWORD) as string); }
    },
  };
  const ui = { hud, load() {}, receive() {}, stopKeeping() {}, dispose() {} } as unknown as GameInterface;
  const fill = (name: string, password: string) => { vars.set(NAME, name); vars.set(PASSWORD, password); };
  return { login, vars, said, entered, sent, fill, logIn: () => hud.run(LOG_IN), create: () => { shown.clear(); other.pressed(CREATE); }, click: () => other.pressed(LOG_IN_BUTTON), enter: () => other.key(ENTER), isSaying: () => shown.has(POPUP) };
}
const random = () => randomBytes(8).toString("hex");

test("a new character needs the same password twice", async () => {
  const { login, vars, said, entered, fill, logIn, create } = await screen();
  await login.open();
  const password = random();
  fill("ann", "short"); create();
  fill("ann", password); create();
  assert.equal(entered.length, 0);
  assert.ok(vars.get(PASSWORD) === "", "the field is empty for the second time");
  fill("ann", random()); create();
  fill("ann", password); create();
  assert.equal(entered.length, 0, "after a mistake it begins again");
  fill("ann", password); create();
  assert.deepEqual([entered.length, entered[0].isNew, entered[0].password === password], [1, true, true]);
  assert.equal(said.length, 4);
  login.refused(LoginReason.NameTaken, "Taken.");
  assert.equal(said.at(-1), "Taken.");
  fill("ann", password); logIn();
  assert.equal(entered[1].isNew, false, "Log In never makes one");
});

test("who is remembered enters by the token, unless they logged out", async () => {
  const token = random();
  browser.kept.set("token:ann", token);
  const known = await screen("Ann");
  await known.login.open();
  assert.ok(known.entered.length === 1 && known.entered[0].token === token && known.entered[0].password === null);
  known.login.welcome();
  leaveGame();
  const left = await screen("Ann");
  await left.login.open();
  assert.equal(left.entered.length, 0);
  assert.equal(left.vars.get(NAME), "Ann");
  left.logIn();
  assert.deepEqual([left.entered.length, left.entered[0].token === token], [1, true]);
  left.login.refused(LoginReason.Password, "Please log in again.");
  assert.ok(!browser.kept.has("token:ann"), "a token that does not work is gone");
  left.logIn();
  assert.equal(left.entered.length, 1);
  assert.equal(left.said.length, 1, "the empty field is for the player");
  assert.ok(left.enter() && !left.isSaying());
  left.click();
  assert.deepEqual([left.entered[1].token, left.entered[1].password], ["", ""]);
});

test("without Remember nothing is kept", async () => {
  const { login, vars, entered, sent, logIn } = await screen();
  browser.kept.set("token:ann", random());
  leaveGame();
  await login.open("ann");
  vars.set(REMEMBER, 0);
  logIn();
  assert.equal(entered[0].remember, false);
  login.welcome();
  assert.deepEqual(sent, [{ type: "forget_login" }]);
  assert.ok(!browser.kept.has("token:ann"));
});

test("Log In without a password asks the server; without a name, or halfway to a new one, it says what is missing", async () => {
  const { login, vars, said, entered, fill, create, click, enter, isSaying } = await screen();
  await login.open();
  vars.set(FIELD, 101);
  fill("", random()); click();
  assert.equal(said.length, 1);
  click();
  assert.ok(said.length === 1 && enter() && !isSaying(), "Enter takes the message away, and does nothing else");
  fill("ann", ""); click();
  assert.deepEqual(entered.map(({ name, password, isNew }) => [name, password, isNew]), [["ann", "", false]]);
  login.refused(LoginReason.Password, "");
  assert.ok(said.at(-1) === "Type the password of ann." && vars.get(PASSWORD) === "" && enter());
  assert.ok(enter() && entered.length === 2, "Enter in the empty field does the same");
  login.refused(LoginReason.Password, ""); enter();
  const password = random();
  fill("ann", password); create(); enter();
  click();
  assert.ok(entered.length === 2 && /once more/.test(said.at(-1)!) && enter());
  vars.set(PASSWORD, password);
  assert.ok(!enter(), "with both the key is for the game's own script");
  create();
  assert.deepEqual([entered.length, entered[2].isNew, entered[2].password === password], [3, true, true]);
});

test("who played before there was a login screen finds their name in the field, and does not enter by it alone", async () => {
  browser.kept.set("name", "Player 1234");
  const { login, vars, entered, click } = await screen();
  await login.open();
  assert.deepEqual([vars.get(NAME), entered.length], ["Player 1234", 0]);
  click();
  assert.deepEqual(entered.map(({ name, password, isNew }) => [name, password, isNew]), [["Player 1234", "", false]]);
  const known = await screen("Ann");
  await known.login.open();
  assert.equal(known.vars.get(NAME), "Ann", "who logged in since comes first");
});
