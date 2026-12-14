import fs from "node:fs";

const TRIES = 6, BETWEEN_MS = 20;

/**
 * Writes a text so that a crash or a power cut leaves either the old file or the new one: beside it first, down to the
 * disk, then renamed. A virus scanner or backup program may hold the file for a moment, so the rename is tried again.
 */
export function writeSafely(file: string, text: string) {
  const temporary = `${file}.new`, fd = fs.openSync(temporary, "w");
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let left = TRIES; ; ) {
    try { fs.renameSync(temporary, file); return; }
    catch (e) { if (!--left || !["EPERM", "EACCES", "EBUSY"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, BETWEEN_MS);
  }
}

/** A name as part of a file name, the same however it is spelled. */
export const fileName = (name: string) => encodeURIComponent(name.toLowerCase());
