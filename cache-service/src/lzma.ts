/** LZMA decoder after the format's specification (7-zip.org/sdk.html, "lzma-specification.txt"), for the groups of the cache. */

const HALF = 1 << 10; // a bit that is as likely 0 as 1, of 2048
const STATES = 12, POSITION_STATES = 16, LENGTH_STATES = 4, END_OF_STREAM = 0xffffffff;

const probabilities = (n: number) => new Uint16Array(n).fill(HALF);
/** Where the probabilities for the lengths of matches lie: two choices, 16 x 8 short ones, 16 x 8 middle ones, 256 long ones. */
const SHORT = 2, MIDDLE = SHORT + POSITION_STATES * 8, LONG = MIDDLE + POSITION_STATES * 8, LENGTHS = LONG + 256;

/** `input`: five bytes of properties, then the stream. */
export function decodeLzma(input: Uint8Array, length: number): Buffer {
  const out = Buffer.allocUnsafe(length), properties = input[0];
  const lc = properties % 9, lp = Math.trunc(properties / 9) % 5, pb = Math.trunc(properties / 45);
  const literalPosition = (1 << lp) - 1, positionMask = (1 << pb) - 1;
  const literals = probabilities(0x300 << (lc + lp)), isMatch = probabilities(STATES * POSITION_STATES), isRepeat = probabilities(STATES);
  const notFirst = probabilities(STATES), firstIsLong = probabilities(STATES * POSITION_STATES), notSecond = probabilities(STATES), notThird = probabilities(STATES);
  const slots = probabilities(LENGTH_STATES * 64), near = probabilities(128), align = probabilities(16), matchLengths = probabilities(LENGTHS), repeatLengths = probabilities(LENGTHS);

  let at = 6, range = 0xffffffff, code = 0;
  for (let i = 0; i < 4; i++) code = ((code << 8) | input[at++]) >>> 0;

  const bit = (from: Uint16Array, i: number): number => {
    const p = from[i], bound = (range >>> 11) * p;
    let value: number;
    if (code < bound) { range = bound; from[i] = p + ((2048 - p) >> 5); value = 0; }
    else { range -= bound; code -= bound; from[i] = p - (p >> 5); value = 1; }
    if (range < 0x1000000) { range = (range << 8) >>> 0; code = ((code << 8) | input[at++]) >>> 0; }
    return value;
  };
  const tree = (from: Uint16Array, offset: number, bits: number) => {
    let node = 1;
    for (let i = 0; i < bits; i++) node = (node << 1) | bit(from, offset + node);
    return node - (1 << bits);
  };
  const backwards = (from: Uint16Array, offset: number, bits: number) => {
    let node = 1, value = 0;
    for (let i = 0; i < bits; i++) { const b = bit(from, offset + node); node = (node << 1) | b; value |= b << i; }
    return value;
  };
  const even = (bits: number) => {
    let value = 0;
    for (let i = 0; i < bits; i++) {
      range >>>= 1;
      const one = code >= range ? 1 : 0;
      if (one) code -= range;
      value = value * 2 + one;
      if (range < 0x1000000) { range = (range << 8) >>> 0; code = ((code << 8) | input[at++]) >>> 0; }
    }
    return value;
  };
  const matchLength = (from: Uint16Array, position: number) => {
    if (!bit(from, 0)) return 2 + tree(from, SHORT + position * 8, 3);
    if (!bit(from, 1)) return 10 + tree(from, MIDDLE + position * 8, 3);
    return 18 + tree(from, LONG, 8);
  };

  let state = 0, n = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0;
  while (n < length) {
    const position = n & positionMask;
    if (!bit(isMatch, state * POSITION_STATES + position)) {
      const before = n ? out[n - 1] : 0, offset = 0x300 * (((n & literalPosition) << lc) + (before >> (8 - lc)));
      let symbol = 1;
      if (state >= 7) {
        let matched = out[n - rep0 - 1];
        while (symbol < 0x100) {
          const expected = (matched >> 7) & 1, b = bit(literals, offset + ((1 + expected) << 8) + symbol);
          matched <<= 1;
          symbol = (symbol << 1) | b;
          if (b !== expected) break;
        }
      }
      while (symbol < 0x100) symbol = (symbol << 1) | bit(literals, offset + symbol);
      out[n++] = symbol;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let count: number;
    if (bit(isRepeat, state)) {
      if (!bit(notFirst, state)) {
        if (!bit(firstIsLong, state * POSITION_STATES + position)) {
          out[n] = out[n - rep0 - 1];
          n++;
          state = state < 7 ? 9 : 11;
          continue;
        }
      } else {
        let distance = rep1;
        if (bit(notSecond, state)) {
          distance = rep2;
          if (bit(notThird, state)) { distance = rep3; rep3 = rep2; }
          rep2 = rep1;
        }
        rep1 = rep0; rep0 = distance;
      }
      count = matchLength(repeatLengths, position);
      state = state < 7 ? 8 : 11;
    } else {
      rep3 = rep2; rep2 = rep1; rep1 = rep0;
      count = matchLength(matchLengths, position);
      state = state < 7 ? 7 : 10;
      const slot = tree(slots, Math.min(count - 2, LENGTH_STATES - 1) * 64, 6);
      rep0 = slot;
      if (slot >= 4) {
        const bits = (slot >> 1) - 1, start = (2 | (slot & 1)) * 2 ** bits;
        rep0 = slot < 14 ? start + backwards(near, start - slot, bits) : start + even(bits - 4) * 16 + backwards(align, 0, 4);
      }
      if (rep0 === END_OF_STREAM) break;
    }
    if (rep0 >= n) throw new Error("damaged LZMA data");
    for (const end = Math.min(length, n + count); n < end; n++) out[n] = out[n - rep0 - 1];
  }
  return n === length ? out : out.subarray(0, n);
}
