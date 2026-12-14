/**
 * Frees the memory behind an array that nobody reads any more, and behind all others on the same buffer. The browser
 * does that itself only much later: it does not see how much there is when thousands of small objects hold it.
 */
export function letGo({ buffer }: ArrayBufferView) { if (buffer instanceof ArrayBuffer && !buffer.detached) buffer.transfer(0); }
