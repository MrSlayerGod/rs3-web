import { test } from "node:test";
import assert from "node:assert/strict";
import { mayUpload, readBody, UploadTooLargeError } from "../src/upload.ts";

test("only local pages and tools may upload", () => {
  for (const ok of [undefined, "http://localhost:8191", "http://127.0.0.1:3000", "http://[::1]:8191"]) assert.equal(mayUpload(ok), true, String(ok));
  for (const bad of ["https://example.com", "http://localhost.example.com", "http://localhost@example.com", "null", ""]) assert.equal(mayUpload(bad), false, bad);
});

test("an upload is read up to the limit and refused beyond it", async () => {
  async function* body() { yield Buffer.from("abc"); yield Buffer.from("def"); }
  assert.equal((await readBody(body(), 6)).toString(), "abcdef");
  await assert.rejects(readBody(body(), 5), UploadTooLargeError);
});
