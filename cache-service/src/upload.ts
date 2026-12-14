/** Guards for the cache service's one write endpoint, PUT /derived (used by the local deriver page). */

/** Largest accepted upload; derived squares are tens of MB. */
export const MAX_UPLOAD_BYTES = 256 * 1024 * 1024;

export class UploadTooLargeError extends Error {}

/**
 * Whether a request may write. Browsers always send Origin on PUT, so a page on any other site is refused;
 * requests without one come from local tools (the server only listens on loopback).
 */
export function mayUpload(origin: string | undefined): boolean {
  if (origin === undefined) return true;
  try { return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname); } catch { return false; }
}

/** Read a request body, giving up as soon as it passes `limit` bytes. */
export async function readBody(body: AsyncIterable<Uint8Array>, limit = MAX_UPLOAD_BYTES): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const c of body) {
    size += c.length;
    if (size > limit) throw new UploadTooLargeError(`upload exceeds ${limit} bytes`);
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
