import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LoginReason } from "../../rs3-protocol/src/index.ts";
import { accountsIn, hashPassword } from "../src/accounts.ts";
import { LoginLimits } from "../src/loginLimits.ts";
import { Logins, type Answer } from "../src/logins.ts";

const DAY = 86_400_000;
const HERE = { address: "127.0.0.1", local: true, port: 8201 }, THERE = { address: "192.168.1.9", local: false, port: 8201 };
const password = () => randomBytes(9).toString("base64url");

function folder(t: TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-accounts-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
/** Ann goes by the name Zoe and has no password yet. */
/** `now` for the limits: a clock of its own, as hashing takes long on a busy computer. */
function setUp(t: TestContext, now?: () => number) {
  const dir = folder(t), accounts = accountsIn(dir), characters = [{ account: "Ann", name: "Zoe" }];
  const logins = new Logins(accounts, () => [...characters, ...accounts.names().map((account) => ({ account, name: account }))], new LoginLimits(now));
  const logIn = (name: string, typed: string, visitor = HERE, o: { isNew?: boolean; remember?: boolean } = {}) => logins.login(name, { password: typed, isNew: false, remember: false, ...o }, visitor);
  return { dir, accounts, logins, logIn };
}
const reason = (answer: Answer) => ("ask" in answer ? answer.ask : `enters as ${answer.enter}`);

test("a password is checked, and neither it nor a token is in the file", async (t) => {
  const dir = folder(t), accounts = accountsIn(dir), right = password();
  accounts.make("Ann Lee", await hashPassword(right));
  assert.deepEqual([await accounts.check("ann LEE", right), await accounts.check("Ann Lee", password()), await accounts.check("Bob", right)], [true, false, false]);
  assert.deepEqual([accounts.names(), accounts.has("ANN lee"), accounts.has("Bob")], [["Ann Lee"], true, false]);
  const token = accounts.giveToken("Ann Lee"), text = fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]), "utf8");
  assert.ok(!text.includes(right) && !text.includes(token));
  assert.throws(() => accounts.make("ann lee", { salt: "", hash: "", N: 2, r: 1, p: 1 }), /already/);
});

test("a token lasts until it was not used for half a year, or is forgotten; the oldest make room", async (t) => {
  let now = 0;
  const accounts = accountsIn(folder(t), () => now);
  accounts.make("Ann", await hashPassword(password()));
  const token = accounts.giveToken("Ann");
  now = 179 * DAY; assert.ok(accounts.checkToken("ann", token));
  now = 358 * DAY; assert.ok(accounts.checkToken("Ann", token), "using it keeps it");
  assert.ok(!accounts.checkToken("Ann", `${token}x`));
  now = 539 * DAY; assert.ok(!accounts.checkToken("Ann", token));
  const [first, ...others] = Array.from({ length: 11 }, () => { now++; return accounts.giveToken("Ann"); });
  assert.ok(!accounts.checkToken("Ann", first));
  assert.ok(others.every((o) => accounts.checkToken("Ann", o)));
  accounts.forgetToken("Ann", others[0]);
  assert.deepEqual([accounts.checkToken("Ann", others[0]), accounts.checkToken("Ann", others[1])], [false, true]);
});

test("a damaged file refuses, rather than making the name free", async (t) => {
  const { dir, logins, logIn, accounts } = setUp(t);
  t.mock.method(console, "error", () => {});
  for (const text of ["", "{}", '{"version":9}']) {
    fs.writeFileSync(path.join(dir, "account-ann.json"), text);
    assert.throws(() => logins.hello({ name: "Ann", token: "", withPassword: false }, HERE));
    await assert.rejects(logIn("Ann", password()));
    assert.deepEqual(accounts.names(), ["ann"]);
  }
});

test("at the computer itself a name without a password enters with only the name, by account or display name", async (t) => {
  const { logins, logIn } = setUp(t), hello = (name: string, visitor = HERE, withPassword = false) => reason(logins.hello({ name, token: "", withPassword }, visitor));
  assert.deepEqual([hello("ANN"), hello("zoe"), hello("Bob")], ["enters as Ann", "enters as Ann", "enters as Bob"]);
  assert.equal(reason(await logIn("zoe", "")), "enters as Ann", "also from the login screen");
  assert.deepEqual([reason(await logIn("Bob", "")), reason(await logIn("Ann", "", THERE))], [LoginReason.UnknownName, LoginReason.Refused], "where no new name enters");
  assert.deepEqual([hello("Ann", THERE), hello("Bob", THERE), hello("Ann", HERE, true)], [LoginReason.Password, LoginReason.Password, LoginReason.Password]);
});

test("the first password: typed twice the same at the computer itself, never from elsewhere", async (t) => {
  const { logins, logIn, accounts } = setUp(t), one = password(), other = password();
  assert.equal(reason(await logIn("Ann", one, THERE)), LoginReason.Refused);
  assert.equal(reason(await logIn("Ann", "short")), LoginReason.BadPassword);
  for (const typed of [one, other, one]) assert.equal(reason(await logIn("Ann", typed)), LoginReason.SetPassword);
  assert.ok(!accounts.has("Ann"));
  assert.equal(reason(await logIn("zoe", one)), "enters as Ann");
  assert.deepEqual([reason(await logIn("Ann", other)), reason(await logIn("Ann", one, THERE))], [LoginReason.Wrong, "enters as Ann"]);
  assert.equal(reason(logins.hello({ name: "Ann", token: "", withPassword: false }, HERE)), LoginReason.Password, "now also here");
});

test("a new name with a password; logging in never makes one", async (t) => {
  const { logins, logIn, accounts } = setUp(t), mine = password();
  assert.equal(reason(await logIn("Bob", mine)), LoginReason.UnknownName);
  assert.deepEqual(accounts.names(), []);
  for (const name of ["Ann", "ZOE"]) assert.equal(reason(await logIn(name, mine, THERE, { isNew: true })), LoginReason.NameTaken);
  assert.equal(reason(await logIn("Bob", "1234567", THERE, { isNew: true })), LoginReason.BadPassword);
  const made = await logIn("Bob", mine, THERE, { isNew: true, remember: true });
  assert.ok("enter" in made && made.kept && made.token);
  assert.deepEqual(logins.hello({ name: "bob", token: made.token, withPassword: false }, THERE), { enter: "Bob", token: made.token });
  assert.equal(reason(logins.hello({ name: "Ann", token: made.token, withPassword: false }, THERE)), LoginReason.Password, "it is only good for Bob");
  logins.forget("Bob", made.token);
  assert.equal(reason(logins.hello({ name: "Bob", token: made.token, withPassword: false }, THERE)), LoginReason.Password);
});

test("of two who make the same name at once, one gets it", async (t) => {
  const { logIn } = setUp(t);
  const answers = await Promise.all([logIn("Bob", password(), THERE, { isNew: true }), logIn("bob", password(), HERE, { isNew: true })]);
  assert.deepEqual(answers.map(reason), ["enters as Bob", LoginReason.NameTaken]);
});

test("guessing is slowed down for one address, and a token still enters; three new names an hour", async (t) => {
  const { logins, logIn, accounts } = setUp(t, () => 1e12), right = password();
  accounts.make("Ann", await hashPassword(right));
  const token = accounts.giveToken("Ann"), tries = await Promise.all(Array.from({ length: 8 }, () => logIn("Ann", password(), THERE)));
  assert.deepEqual(tries.map(reason), [...Array(5).fill(LoginReason.Wrong), ...Array(3).fill(LoginReason.Wait)]);
  assert.equal(reason(await logIn("Ann", right, THERE)), LoginReason.Wait);
  assert.equal(reason(await logIn("Ann", right, { ...THERE, address: "192.168.1.10" })), "enters as Ann");
  assert.equal(reason(logins.hello({ name: "Ann", token, withPassword: false }, THERE)), "enters as Ann");
  const names = [];
  for (const name of ["A1", "A2", "A3", "A4"]) names.push(reason(await logIn(name, right, THERE, { isNew: true })));
  assert.deepEqual(names, ["enters as A1", "enters as A2", "enters as A3", LoginReason.Refused]);
});

test("no password is no guess, and one is as long as the login screen can take", async (t) => {
  const { logIn, accounts } = setUp(t), longest = "x".repeat(20);
  assert.equal(reason(await logIn("Bob", `${longest}x`, HERE, { isNew: true })), LoginReason.BadPassword);
  assert.equal(reason(await logIn("Bob", longest, HERE, { isNew: true })), "enters as Bob");
  for (let i = 0; i < 8; i++) assert.equal(reason(await logIn("Bob", "", THERE)), LoginReason.Password);
  assert.equal(reason(await logIn("Bob", longest, THERE)), "enters as Bob");
  assert.deepEqual(accounts.names(), ["Bob"]);
});

test("too many passwords at once are put off, but not those typed at the server's own computer", async (t) => {
  const { logIn } = setUp(t), from = (i: number) => ({ ...THERE, address: `192.168.1.${i}` });
  const answers = Array.from({ length: 12 }, (_, i) => logIn(`B${i}`, password(), from(i), { isNew: true })), here = logIn("Owner", password(), HERE, { isNew: true });
  assert.deepEqual((await Promise.all(answers.slice(-2))).map(reason), [LoginReason.Wait, LoginReason.Wait]);
  assert.ok((await Promise.all(answers.slice(0, 10))).every((a) => "enter" in a));
  assert.equal(reason(await here), "enters as Owner");
});
