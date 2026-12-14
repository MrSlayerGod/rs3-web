// Bundles the game page into dist/rs3-client, which the game server serves.
import fs from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");

export async function buildClient() {
  const out = process.env.RS3_CLIENT_DIR ?? path.join(root, "dist/rs3-client"); // another folder lets two versions run side by side
  await build({
    entryPoints: { client: path.join(root, "packages/rs3-client/src/main.ts"), "world-worker": path.join(root, "packages/rs3-render/src/world/worldWorker.ts") },
    bundle: true, format: "esm", target: "es2022", outdir: out, logLevel: "warning",
    minifyWhitespace: true, minifySyntax: true, // but not the names, which are for reading errors: together 40 kB more to send
  });
  // which script command is which number (docs/formats/cs2.md)
  const { opcodes } = JSON.parse(await fs.readFile(path.join(root, "data/rs3/cs2-opcodes-952.json"), "utf8"));
  await fs.writeFile(path.join(out, "cs2-opcodes.json"), JSON.stringify(opcodes));
  await fs.copyFile(path.join(root, "packages/rs3-client/index.html"), path.join(out, "index.html"));
}

if (import.meta.main) await buildClient();
