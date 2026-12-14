const MINUTE = 60_000, HOUR = 60 * MINUTE;
/** Wrong tries for a name before one has to wait, and the longest wait in seconds. */
const FREE = 5, LONGEST = 300;
/** Wrong tries from one address, for all names together. */
const PER_ADDRESS = 30, WITHIN = 10 * MINUTE;
const NEW_PER_HOUR = 3, MAX_ACCOUNTS = 50;

/**
 * Slows down guessing. It counts per address: whoever guesses at someone's name from one computer does not lock that
 * player out on another. Tokens can't be guessed and don't count.
 */
export class LoginLimits {
  private readonly names = new Map<string, { wrong: number; last: number; until: number }>();
  private readonly wrong = new Map<string, number[]>();
  private readonly made = new Map<string, number[]>();
  private readonly now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }

  /** Begins a try: how many seconds to wait first, 0 for none. It counts as wrong until `right`, so that many at once don't slip through. */
  attempt(address: string, account: string): number {
    const now = this.now(), key = keyOf(address, account), from = recent(this.wrong, address, now - WITHIN);
    let tried = this.names.get(key);
    if (!tried || now - tried.last > HOUR) this.names.set(key, tried = { wrong: 0, last: now, until: 0 });
    const until = Math.max(tried.until, from.length < PER_ADDRESS ? 0 : from[0] + WITHIN);
    if (until > now) return Math.ceil((until - now) / 1000);
    tried.wrong++; tried.last = now; from.push(now);
    if (tried.wrong >= FREE) tried.until = now + Math.min(2 ** (tried.wrong - FREE + 1), LONGEST) * 1000;
    return 0;
  }
  right(address: string, account: string) { this.names.delete(keyOf(address, account)); this.wrong.get(address)?.pop(); }

  /** Whether an address may make another character, when there are `accounts` with a password already. */
  mayMake(address: string, accounts: number) { return accounts < MAX_ACCOUNTS && recent(this.made, address, this.now() - HOUR).length < NEW_PER_HOUR; }
  madeOne(address: string) { recent(this.made, address, this.now() - HOUR).push(this.now()); }
}

const keyOf = (address: string, account: string) => `${address} ${account.toLowerCase()}`;
/** The moments kept for an address since then. */
function recent(of: Map<string, number[]>, address: string, since: number) {
  const times = (of.get(address) ?? []).filter((t) => t > since);
  of.set(address, times);
  return times;
}
