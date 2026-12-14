import { CloseCode, isPlayerName, LoginReason, MAX_PASSWORD, MIN_PASSWORD } from "../../rs3-protocol/src/index.ts";
import { LoginReply, type Login } from "../../rs3-ui/src/hud/loginCommands.ts";
import { CLIENT } from "../../rs3-ui/src/hud/vars.ts";
import type { Who } from "./connection.ts";
import type { GameInterface, OtherScreen } from "./gameInterface.ts";
import { forget, keep, kept } from "./storage.ts";

/** The game's login screen, and the parts of it that are ours to work: what it says while it waits, its buttons, and the window for messages. */
const SCREEN = 744, part = (id: number) => (SCREEN << 16) | id;
const WAITING = part(184), ABORT = part(186), LOG_IN_BUTTON = part(140), CREATE = part(147), POPUP = part(350);
/** The least room its parts need to lie beside each other. */
const ROOM = { width: 800, height: 720 };
/** "Recover Account?", the terms, the settings of the game's own graphics engine, and Quit. */
const UNUSED = [114, 187, 243, 246].map(part);
/** Its client variables. `Remember` and `SavedName` are kept in the browser, by the game's own rules. */
const Varc = { Name: 2576, Password: 2577, Remember: 3681, SavedName: 3683, Field: 174 } as const, NOT_CHOSEN = -1;
/** Set to 1 for what live shows first on a new computer: the terms, the choice of graphics, and a login by the launcher. */
const PASSED = [6498, 5187, 7050];
/** Its scripts: log in with what is in the fields, put that in the fields, see what came of a login, say something over it all, and take that away. */
const LOG_IN = 2945, SHOW_FIELDS = 2940, SEE_REPLY = 2946, SAY = 2950, SAID = 2954;
/** As the game numbers keys. */
const ENTER = 84;
/** For the last: a kind without a button of its own, the icon, and the field that has the keyboard (the one for the password). */
const PLAIN = 3, WARNING_ICON = 2608, PASSWORD_FIELD = 101;
/** Stands in the password field for a token of an earlier visit, or for no password: the game's own script wants something there. */
const KNOWN = "•", KNOWN_PASSWORD = KNOWN.repeat(10);

const BAD_NAME = "A name has 1 to 12 letters, digits, spaces, - or _, and starts and ends with a letter or digit.";
const NO_NAME = "Type the name of your character, and its password.";
const HOW_TO_CREATE = `To make a new character, type a name for it and a password of ${MIN_PASSWORD} to ${MAX_PASSWORD} characters, and press Create Free Account.`;
const ONCE_MORE = "Type the password once more, and press Create Free Account again.";
const NOT_THE_SAME = "The two passwords are not the same. Press Create Free Account to begin again.";

const NO_ANSWER = "The server does not answer. Is the game running there?";
/** What that is shown with, loaded while there still is a server. */
const POPUP_SPRITES = [2608, 18035, 20272, 20273, 20274, 20275, 20278, 20279, 32974, 35290], POPUP_FONT = 56;

/** Where the client kept the player's name before there was a login screen: whoever comes back from then need not know it. */
const OLD_NAME = "name";
const tokenKey = (name: string) => `token:${name.toLowerCase()}`;
export const tokenOf = (name: string) => kept(tokenKey(name)) ?? "";

/** Whether this tab was left by logging out: then it stays at the login screen, however often it is loaded. */
const LEFT = "logged out";
const inTab = (act: (storage: Storage) => void) => { try { act(sessionStorage); } catch { /* the browser keeps nothing */ } };
export function leaveGame() { inTab((s) => s.setItem(LEFT, "1")); location.reload(); }
export function wasLeft() { let left = false; inTab((s) => { left = s.getItem(LEFT) !== null; }); return left; }

interface Host {
  openScreen(screen: OtherScreen): Promise<GameInterface | null>;
  connection: { enter(who: Who): void; leave(): void; send(packet: { type: "forget_login" }): void };
}

/** The way into the game: the login screen, until the world can be seen. */
export class LoginScreen implements Login {
  /** what the player sees of it, null when there is nothing (any more) */
  ui: GameInterface | null = null;
  /** for the screen's scripts, which ask for it all the time */
  reply: number = LoginReply.None;
  /** who tries to enter, or did */
  who: Who | null = null;
  private entered = false;
  /** of a new character, typed once */
  private first: { name: string; password: string } | null = null;
  private readonly host: Host;
  constructor(host: Host) { this.host = host; }

  /** With `say` shown over it, or else entering at once when the player is known here and did not log out. */
  async open(asked = "", say = "") {
    const ui = await this.host.openScreen({ root: SCREEN, login: this, room: ROOM, pressed: (uid) => this.pressed(uid), key: (key) => this.key(key) });
    if (!ui) throw new Error("The login screen needs the table of script commands (docs/formats/cs2.md). Add ?name= to the address to enter without it.");
    const { hud } = ui, { vars } = hud;
    for (const id of PASSED) vars.set(CLIENT, id, 1);
    if (vars.get(CLIENT, Varc.Remember) === NOT_CHOSEN) vars.set(CLIENT, Varc.Remember, 1);
    for (const component of UNUSED) ui.receive({ type: "if_hide", component, hidden: true });
    ui.load(POPUP_SPRITES, POPUP_FONT);
    this.ui = ui;
    await hud.settled();
    const name = asked || vars.getString(CLIENT, Varc.SavedName) || (kept(OLD_NAME) ?? ""), known = name !== "" && tokenOf(name) !== "";
    vars.setString(CLIENT, Varc.Name, name);
    vars.setString(CLIENT, Varc.Password, known ? KNOWN_PASSWORD : "");
    hud.run(SHOW_FIELDS, [PASSWORD_FIELD]);
    if (say) this.say(say); else if (known && !wasLeft()) hud.run(LOG_IN);
  }

  // --- what the player does

  private pressed(uid: number) {
    if (uid === CREATE) this.create(); else if (uid === LOG_IN_BUTTON) this.logInBare();
  }
  /** Enter does what the window for messages has a button for. */
  private key(key: number) {
    if (key !== ENTER) return false;
    const { hud } = this.ui!;
    if (this.saying) { hud.run(SAID, [1]); return true; }
    return hud.vars.get(CLIENT, Varc.Field) === PASSWORD_FIELD && this.logInBare();
  }
  private get saying() { return this.ui!.hud.layout().shown.has(POPUP); }

  /** Log In without a password or a name, for which the game's script does nothing at all. A character without a password can enter so where the server runs. */
  private logInBare() {
    const { hud } = this.ui!, name = this.typed(Varc.Name);
    if (this.reply === LoginReply.Busy || this.saying || (name && hud.vars.getString(CLIENT, Varc.Password))) return false;
    if (!name) this.say(NO_NAME);
    else if (this.first?.name === name) this.say(ONCE_MORE);
    else { hud.vars.setString(CLIENT, Varc.Password, KNOWN_PASSWORD); hud.run(LOG_IN); }
    return true;
  }

  private typed(id: number) { return this.ui!.hud.vars.getString(CLIENT, id).trim(); }

  private create() {
    if (this.reply === LoginReply.Busy) return;
    const { first } = this, name = this.typed(Varc.Name), password = withoutToken(this.typed(Varc.Password));
    if (first?.name === name) { if (password) this.ui!.hud.run(LOG_IN); else this.say(ONCE_MORE); return; }
    if (!name || password.length < MIN_PASSWORD) { this.say(HOW_TO_CREATE); return; }
    if (!isPlayerName(name)) { this.say(BAD_NAME); return; }
    this.first = { name, password };
    this.say(ONCE_MORE, true);
  }

  /** Log In, or Create Free Account for the second time. */
  submit(typedName: string, typedPassword: string) {
    const name = typedName.trim(), password = withoutToken(typedPassword.trim()), { first } = this, isNew = first?.name === name;
    this.first = null;
    if (!isPlayerName(name)) { this.say(BAD_NAME); return; }
    if (isNew && first!.password !== password) { this.say(NOT_THE_SAME, true); return; }
    const token = password ? "" : tokenOf(name);
    this.enter({ name, token, password: token ? null : password, isNew, remember: this.ui!.hud.vars.get(CLIENT, Varc.Remember) === 1, insist: false });
  }
  cancel() { this.who = null; this.host.connection.leave(); }

  enter(who: Who) { this.who = who; this.host.connection.enter(who); }

  // --- what the server says

  refused(reason: number, message: string) {
    const { who } = this;
    if (!who) return;
    if (who.token) forget(tokenKey(who.name));
    if (!this.ui) { this.who = null; this.open(who.name, message).catch((e) => console.error("login screen:", e)); return; }
    const again = !who.password || reason === LoginReason.Password || reason === LoginReason.Wrong || reason === LoginReason.BadPassword || reason === LoginReason.SetPassword;
    this.say(message || `Type the password of ${who.name}.`, again);
  }
  kept(token: string) { if (this.who) keep(tokenKey(this.who.name), token); }

  /** In: from here on the screen only says that the world is on its way. */
  welcome() {
    this.entered = true;
    inTab((s) => s.removeItem(LEFT));
    const { ui, who } = this;
    if (!ui || !who) return;
    if (!who.remember) {
      forget(tokenKey(who.name));
      if (who.token) this.host.connection.send({ type: "forget_login" });
    }
    who.password = null;
    ui.hud.vars.setString(CLIENT, Varc.Password, "");
    ui.stopKeeping();
    ui.receive({ type: "if_hide", component: ABORT, hidden: true });
  }
  /** Only while it is there and the player is in. */
  tell(text: string) { if (this.entered && this.ui?.stands) this.ui.receive({ type: "if_text", component: WAITING, text }); }

  /** The connection ended before the player was in. */
  lost(code: number, reason: string) {
    if (!this.who || !this.ui) return;
    this.say(code === CloseCode.Refused || code === CloseCode.BadPacket ? reason : NO_ANSWER);
  }

  close() { this.ui?.dispose(); this.ui = null; }

  /** In the game's own window over the login screen, which a press on its button or Esc takes away. */
  private say(text: string, clear = false) {
    const { hud } = this.ui!;
    this.who = null;
    this.reply = LoginReply.None;
    if (clear) hud.vars.setString(CLIENT, Varc.Password, "");
    hud.run(SEE_REPLY, [0]);
    hud.run(SAY, [PLAIN, 1, text, WARNING_ICON, "OK"]);
  }
}

const withoutToken = (password: string) => password.replaceAll(KNOWN, "");
