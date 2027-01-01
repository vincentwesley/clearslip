import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { putInPlace } from "../../scripts/put-in-place.mjs";

let dir: string;
const put = (files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
};
const all = (d: string) =>
  Object.fromEntries((fs.readdirSync(path.join(dir, d), { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort().map((f) => [path.relative(path.join(dir, d), f).replaceAll("\\", "/"), fs.readFileSync(f, "utf8")]));
const go = () => putInPlace(path.join(dir, "next"), path.join(dir, "dist"));

beforeEach(() => void (dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-place-"))));
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

it("the first build is simply moved in", () => {
  put({ "next/build.json": "1", "next/a/b.js": "x" });
  go();
  expect(all("dist")).toEqual({ "a/b.js": "x", "build.json": "1" });
  expect(fs.readdirSync(dir)).toEqual(["dist"]);
});

it("a later one replaces every file, drops old ones, keeps Chrome's, and leaves equal files untouched", () => {
  put({ "dist/build.json": "1", "dist/same.js": "s", "dist/a/b.js": "x", "dist/old/c.js": "c", "dist/_metadata/r/1": "chrome", "next/build.json": "2", "next/same.js": "s", "next/a/b.js": "y", "next/new/d.js": "d" });
  fs.utimesSync(path.join(dir, "dist/same.js"), 1000, 1000);
  go();
  expect(all("dist")).toEqual({ "_metadata/r/1": "chrome", "a/b.js": "y", "build.json": "2", "new/d.js": "d", "same.js": "s" });
  expect(fs.statSync(path.join(dir, "dist/same.js")).mtimeMs).toBe(1_000_000);
  expect(fs.readdirSync(dir)).toEqual(["dist"]);
});

it("when a file can't be written, the old build comes back whole and build.json never says otherwise", () => {
  put({ "dist/build.json": "1", "dist/a.js": "old", "dist/z/file.js": "old", "next/build.json": "2", "next/a.js": "new", "next/z": "now a file" });
  expect(go).toThrow();
  expect(all("dist")).toEqual({ "a.js": "old", "build.json": "1", "z/file.js": "old" });
  expect(fs.existsSync(path.join(dir, "dist-prev"))).toBe(false);
});
