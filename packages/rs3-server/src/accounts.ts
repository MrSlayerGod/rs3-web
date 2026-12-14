import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileName, writeSafely } from "./files.ts";

const VERSION = 1;
const DAY = 86_400_000, TOKEN_LASTS = 180 * DAY, MAX_TOKENS = 10;
/** How hard a password is to guess from its hash: 32 MB and a tenth of a second or two per try. */
const COST = { N: 1 << 15, r: 8, p: 1 }, KEY_BYTES = 32;
/** Hashes wait for each other, as each takes a thread and memory; more than this many waiting are turned away, but never who is `patient`. */
const MAX_WAITING = 10;

/** A password as it is kept, with what it was hashed with. */
export interface PasswordHash { salt: string; hash: string; N: number; r: number; p: number }
interface Account { version: number; account: string; password: PasswordHash; tokens: { hash: string; used: number }[] }

/** Too many passwords are being checked at once. */
export class Busy extends Error {}

let waiting = 0, last: Promise<unknown> = Promise.resolve();
function derive(password: string, salt: Buffer, { N, r, p }: typeof COST, patient: boolean): Promise<Buffer> {
  if (waiting >= MAX_WAITING && !patient) return Promise.reject(new Busy());
  waiting++;
  const key = last.then(() => new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize("NFC"), salt, KEY_BYTES, { N, r, p, maxmem: 256 * N * r }, (e, derived) => { if (e) reject(e); else resolve(derived); });
  })).finally(() => waiting--);
  last = key.catch(() => {});
  return key;
}

export async function hashPassword(password: string, patient = false): Promise<PasswordHash> {
  const salt = randomBytes(16);
  return { salt: salt.toString("base64"), hash: (await derive(password, salt, COST, patient)).toString("base64"), ...COST };
}

/** Passwords and the tokens that stand in for them, one file per account; neither is kept as it is, only what checks it. */
export type Accounts = ReturnType<typeof accountsIn>;

/** Reads the file anew each time, so that deleting one, for a forgotten password, works while the server runs. */
export function accountsIn(dir: string, now: () => number = Date.now) {
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (account: string) => path.join(dir, `account-${fileName(account)}.json`);
  /** A damaged file throws: the name must not seem to be without a password. */
  function read(account: string): Account | null {
    let text: string;
    try { text = fs.readFileSync(fileOf(account), "utf8"); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
    const kept = JSON.parse(text) as Account;
    if (kept.version !== VERSION || !kept.password?.hash || !Array.isArray(kept.tokens)) throw new Error(`${fileOf(account)} is damaged or of another version`);
    return kept;
  }
  const write = (kept: Account) => writeSafely(fileOf(kept.account), JSON.stringify(kept));
  const hashOf = (token: string) => createHash("sha256").update(token).digest("base64");
  const valid = (kept: Account) => kept.tokens.filter((t) => now() - t.used < TOKEN_LASTS);
  return {
    has: (account: string) => read(account) !== null,
    /** The accounts that have a password. */
    names: () => fs.readdirSync(dir).flatMap((file) => {
      const name = /^account-(.*)\.json$/.exec(file)?.[1];
      if (name === undefined) return [];
      try { return read(decodeURIComponent(name))?.account ?? []; } catch (e) { console.error(`[server] can't read ${file}:`, e); return decodeURIComponent(name); }
    }),
    /** Gives an account its first password. */
    make(account: string, password: PasswordHash) {
      if (read(account)) throw new Error(`${account} has a password already`);
      write({ version: VERSION, account, password, tokens: [] });
    },
    async check(account: string, password: string, patient = false) {
      const kept = read(account)?.password;
      return !!kept && same(await derive(password, Buffer.from(kept.salt, "base64"), kept, patient), Buffer.from(kept.hash, "base64"));
    },
    /** A new token that enters without the password until it has not been used for half a year. */
    giveToken(account: string) {
      const kept = read(account)!, token = randomBytes(32).toString("base64url");
      const others = valid(kept).sort((a, b) => b.used - a.used).slice(0, MAX_TOKENS - 1);
      write({ ...kept, tokens: [{ hash: hashOf(token), used: now() }, ...others] });
      return token;
    },
    checkToken(account: string, token: string) {
      const kept = read(account), hash = Buffer.from(hashOf(token)), found = kept && valid(kept).find((t) => same(Buffer.from(t.hash), hash));
      if (!found) return false;
      write({ ...kept, tokens: kept.tokens.map((t) => (t.hash === found.hash ? { ...t, used: now() } : t)) });
      return true;
    },
    forgetToken(account: string, token: string) {
      const kept = read(account), hash = hashOf(token);
      if (kept?.tokens.some((t) => t.hash === hash)) write({ ...kept, tokens: kept.tokens.filter((t) => t.hash !== hash) });
    },
  };
}

const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
