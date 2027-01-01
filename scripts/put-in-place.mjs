// Makes a folder hold exactly the files of a finished build, while Chrome may be using it. Only files that differ are written, and
// build.json goes last: a running Clearslip that sees a new id there takes it as "every file is in place" and reloads itself.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

const LAST = "build.json";

/** Every file below `dir`, relative to it, without `_metadata`: Chrome keeps its own files there. */
const filesIn = (dir, below = "") =>
  readdirSync(join(dir, below), { withFileTypes: true }).flatMap((e) => {
    const rel = below ? `${below}/${e.name}` : e.name;
    if (!e.isDirectory()) return [rel];
    return rel === "_metadata" ? [] : filesIn(dir, rel);
  });
const same = (a, b) => existsSync(b) && readFileSync(a).equals(readFileSync(b));

/** Copies `from` over `to`, with the files that no longer exist taken out. */
function mirror(from, to) {
  const files = filesIn(from);
  const write = (rel) => {
    if (same(join(from, rel), join(to, rel))) return;
    mkdirSync(dirname(join(to, rel)), { recursive: true });
    copyFileSync(join(from, rel), join(to, rel));
  };
  files.filter((f) => f !== LAST).forEach(write);
  for (const rel of filesIn(to)) if (!files.includes(rel)) rmSync(join(to, rel), { force: true });
  files.filter((f) => f === LAST).forEach(write);
}

/** Moves the build in `from` into `to`. When a file can't be written, `to` goes back to what it was and the error is thrown. */
export function putInPlace(from, to, before = `${to}-prev`) {
  rmSync(before, { recursive: true, force: true });
  if (!existsSync(to)) return renameSync(from, to);
  mkdirSync(before);
  mirror(to, before);
  try {
    mirror(from, to);
  } catch (e) {
    mirror(before, to);
    throw e;
  } finally {
    rmSync(before, { recursive: true, force: true });
  }
  rmSync(from, { recursive: true, force: true });
}
