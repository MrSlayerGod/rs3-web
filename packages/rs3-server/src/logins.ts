import { LoginReason, MAX_PASSWORD, MIN_PASSWORD, type ClientPacket } from "../../rs3-protocol/src/index.ts";
import { Busy, hashPassword, type Accounts } from "./accounts.ts";
import { LoginLimits } from "./loginLimits.ts";

/** `local`: at the computer the server runs on, where someone may do what would be too easy to misuse from elsewhere. */
export interface Visitor { address: string; local: boolean; /** the one of ours they came to */ port: number }
/** Into the world as this account, with the token of this connection if it has one (`kept`: a new one, to be told); or what to ask. */
export type Answer = { enter: string; token?: string; kept?: boolean } | { ask: number; message: string; seconds?: number };

type Hello = Pick<Extract<ClientPacket, { type: "hello" }>, "name" | "token" | "withPassword">;
type Login = Omit<Extract<ClientPacket, { type: "login" }>, "type">;

const ASK_TWICE_WITHIN_MS = 5 * 60_000;
const WRONG_LENGTH: Answer = { ask: LoginReason.BadPassword, message: `A password has ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.` };
const TAKEN: Answer = { ask: LoginReason.NameTaken, message: "There is a character with that name already. If it is yours, log in." };

/** Decides who may enter as which character. `characters` are all there are, with the names they go by. */
export class Logins {
  private readonly accounts: Accounts;
  private readonly characters: () => { account: string; name: string }[];
  private readonly limits: LoginLimits;
  /** Passwords typed once for a character that has none, to be typed once more. */
  private readonly typedOnce = new Map<string, { password: string; at: number }>();

  constructor(accounts: Accounts, characters: () => { account: string; name: string }[], limits = new LoginLimits()) { this.accounts = accounts; this.characters = characters; this.limits = limits; }

  /** The account of a character by its own or its display name, spelled as it is kept. */
  private find(name: string) {
    const all = this.characters(), same = (other: string) => other.toLowerCase() === name.toLowerCase();
    return (all.find((c) => same(c.account)) ?? all.find((c) => same(c.name)))?.account;
  }

  hello({ name, token, withPassword }: Hello, { local }: Visitor): Answer {
    const account = this.find(name);
    if (token && !withPassword && account !== undefined && this.accounts.checkToken(account, token)) return { enter: account, token };
    if (local && !withPassword && (account === undefined || !this.accounts.has(account))) return { enter: account ?? name };
    return { ask: LoginReason.Password, message: token ? "Please log in again." : "" };
  }

  async login(name: string, login: Login, visitor: Visitor): Promise<Answer> {
    try {
      const answer = await (login.isNew ? this.makeNew(name, login.password, visitor) : this.logIn(name, login.password, visitor));
      return "enter" in answer && login.remember && this.accounts.has(answer.enter) ? { ...answer, token: this.accounts.giveToken(answer.enter), kept: true } : answer;
    } catch (e) {
      if (!(e instanceof Busy)) throw e;
      return wait(5);
    }
  }

  forget(account: string, token: string) { this.accounts.forgetToken(account, token); }

  private async makeNew(name: string, password: string, { address, local }: Visitor): Promise<Answer> {
    if (this.find(name) !== undefined) return TAKEN;
    if (!longEnough(password)) return WRONG_LENGTH;
    if (!local && !this.limits.mayMake(address, this.accounts.names().length)) return { ask: LoginReason.Refused, message: "Too many new characters were made. Try again in an hour." };
    this.limits.madeOne(address); // before hashing, so that many at once are counted too
    const hash = await hashPassword(password, local);
    if (this.find(name) !== undefined) return TAKEN; // someone else was faster
    this.accounts.make(name, hash);
    return { enter: name };
  }

  private async logIn(name: string, password: string, { address, local, port }: Visitor): Promise<Answer> {
    const account = this.find(name);
    if (account === undefined) return { ask: LoginReason.UnknownName, message: "There is no character with that name. Check the spelling, or make a new one with 'Create free account'." };
    if (!this.accounts.has(account)) {
      if (local) return this.firstPassword(account, password);
      return { ask: LoginReason.Refused, message: `This character has no password yet. On the computer the game runs on, open http://localhost:${port} and log in there with a password, twice.` };
    }
    if (!password) return { ask: LoginReason.Password, message: "" }; // no guess
    const seconds = this.limits.attempt(address, account);
    if (seconds) return wait(seconds);
    if (!await this.accounts.check(account, password, local)) return { ask: LoginReason.Wrong, message: "The password is wrong." };
    this.limits.right(address, account);
    return { enter: account };
  }

  private async firstPassword(account: string, password: string): Promise<Answer> {
    if (!password) return { enter: account };
    if (!longEnough(password)) return WRONG_LENGTH;
    const before = this.typedOnce.get(account);
    this.typedOnce.set(account, { password, at: Date.now() });
    if (before?.password !== password || Date.now() - before.at > ASK_TWICE_WITHIN_MS) {
      return { ask: LoginReason.SetPassword, message: "This character has no password yet. Log in once more with the same password to set it." };
    }
    this.typedOnce.delete(account);
    const hash = await hashPassword(password, true);
    if (!this.accounts.has(account)) this.accounts.make(account, hash);
    else if (!await this.accounts.check(account, password, true)) return { ask: LoginReason.Wrong, message: "The password is wrong." };
    return { enter: account };
  }
}

const longEnough = (password: string) => [...password].length >= MIN_PASSWORD && [...password].length <= MAX_PASSWORD;
const wait = (seconds: number): Answer => ({ ask: LoginReason.Wait, seconds, message: `Too many tries. Try again in ${seconds} seconds.` });
