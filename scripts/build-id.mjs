// The id of a build: a short hash of everything that goes into dist/, so the same sources always give the same id.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const INPUTS = ["src", "static", "lists", "vendor", "package-lock.json", "scripts/build.mjs", "scripts/compile.ts", "scripts/ubo-build.ts", "scripts/ubo-lib.ts", "scripts/ubo-lists.ts"];

function files(path) {
  const entries = (() => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      return null; // a file, not a folder
    }
  })();
  return entries === null ? [path] : entries.flatMap((e) => files(join(path, e.name)));
}

/** The build options that change the output, as one text. */
export const flagsOf = ({ e2e = false, plain = false, strong = false } = {}) => (e2e ? "e2e" : "") + (plain ? "plain" : "") + (strong ? "strong" : "");

/** `flags` are the build options that change the output (`flagsOf`). */
export function buildId(flags = "") {
  const h = createHash("sha256").update(flags);
  const names = INPUTS.flatMap(files).map((f) => f.split("\\").join("/")).sort();
  // Line endings differ between a Windows and a Linux checkout; the id should not.
  for (const f of names) h.update(`\0${f}\0`).update(readFileSync(f).toString("latin1").replaceAll("\r\n", "\n"), "latin1");
  return h.digest("hex").slice(0, 12);
}
