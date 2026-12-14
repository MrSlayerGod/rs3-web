import type { CacheClient } from "../../../rs3-formats/src/client.ts";

/** The client's own defaults, of which group 4 is about sound [C: field 1 of it names the one long song that no music list has]. */
const DEFAULTS = 28, SOUND = 4, LOGIN_SONG = 1;

/** The song of the login screen, -1 when there is none. */
export async function loginSong(cache: CacheClient): Promise<number> {
  const data = await cache.file(DEFAULTS, SOUND, 0);
  return data?.[0] === LOGIN_SONG ? new DataView(data.buffer, data.byteOffset).getUint32(1) : -1;
}
