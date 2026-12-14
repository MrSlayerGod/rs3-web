/** The game's own key numbers, by the browser's name for the key's place on the keyboard. */
const LETTERS = { A: 48, B: 68, C: 66, D: 50, E: 34, F: 51, G: 52, H: 53, I: 39, J: 54, K: 55, L: 56, M: 70, N: 69, O: 40, P: 41, Q: 32, R: 35, S: 49, T: 36, U: 38, V: 67, W: 33, X: 65, Y: 37, Z: 64 };
const OTHERS: Record<string, number> = {
  Escape: 13, Digit0: 25, Minus: 26, Equal: 27, Backquote: 28, BracketLeft: 42, BracketRight: 43, Semicolon: 57, Quote: 58, Comma: 71, Period: 72, Slash: 73, Backslash: 74,
  Tab: 80, Space: 83, Enter: 84, NumpadEnter: 84, Backspace: 85, ArrowLeft: 96, ArrowRight: 97, ArrowUp: 98, ArrowDown: 99, Insert: 100, Delete: 101, Home: 102, End: 103, PageUp: 104, PageDown: 105,
};

export const NO_KEY = -1;
/** {@link NO_KEY} for a key the game does not know. */
export function gameKey(code: string): number {
  const digit = /^Digit([1-9])$/.exec(code), f = /^F(\d+)$/.exec(code);
  if (digit) return 15 + Number(digit[1]);
  if (f) return Number(f[1]);
  return LETTERS[code.replace("Key", "") as keyof typeof LETTERS] ?? OTHERS[code] ?? NO_KEY;
}
