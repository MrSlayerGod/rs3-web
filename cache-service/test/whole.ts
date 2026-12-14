// For tests that read the local mirror without downloading: after some playing it has a part of the cache, and a test whose groups are not
// among them is skipped with the reason. `node cache-service/src/mirror.ts` fills it from a RuneScape install.
import nodeTest, { type TestContext, type TestOptions } from "node:test";
import { PINNED_CACHE } from "../src/pin.ts";
import { NeedsFilesError } from "../src/snapshot.ts";
import { CacheNotFoundError } from "../src/store.ts";

type Body = (t: TestContext) => unknown;
/** The error of a group that is not in the mirror, also of one that is read as a file. */
function lacking(e: unknown): string | null {
  const { code, path = "", message } = e as NodeJS.ErrnoException;
  return e instanceof CacheNotFoundError || e instanceof NeedsFilesError || (code === "ENOENT" && path.includes(String(PINNED_CACHE.id))) ? message : null;
}
export function test(name: string, ...rest: [Body] | [TestOptions, Body]) {
  const body = rest.at(-1) as Body, options = rest.length > 1 ? rest[0] as TestOptions : {};
  return nodeTest(name, options, async (t) => {
    try { await body(t); } catch (e) {
      const why = lacking(e);
      if (why === null) throw e;
      t.skip(`only a part of the cache is here: ${why}`);
    }
  });
}
