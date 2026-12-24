// Refreshes vendor/ubo/ from two git checkouts: uBlock Origin's code and its lists. Run on the developer machine only:
//   git clone --depth 1 https://github.com/gorhill/uBlock && git clone --depth 1 https://github.com/uBlockOrigin/uAssets
//   node scripts/ubo-update.ts <uBlock folder> <uAssets folder>
// Files are copied unchanged. The lists are large and mostly about other sites, so youtube.txt is an extract: every line in
// it is unchanged and says which file and line it came from.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { vendorHash, youtubeLines } from "./ubo-lib.ts";

const [code, lists] = process.argv.slice(2);
if (!code || !lists) throw new Error("usage: node scripts/ubo-update.ts <uBlock folder> <uAssets folder>");
const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
const at = (dir: string, repo: string) => {
  if (git(dir, "status", "--porcelain")) throw new Error(`${dir} has local changes`);
  return { repo, commit: git(dir, "rev-parse", "HEAD"), date: git(dir, "log", "-1", "--format=%cI") };
};
const from = { code: at(code, "https://github.com/gorhill/uBlock"), lists: at(lists, "https://github.com/uBlockOrigin/uAssets") };

const out = "vendor/ubo";
const before = existsSync(`${out}/youtube.txt`) ? readFileSync(`${out}/youtube.txt`, "utf8") : "";
rmSync(`${out}/uBlock`, { recursive: true, force: true });
mkdirSync(`${out}/uBlock/src/js/resources`, { recursive: true });
const js = ["arglist-parser.js", "jsonpath.js", "urlskip.js", ...readdirSync(join(code, "src/js/resources")).filter((f) => f.endsWith(".js")).map((f) => `resources/${f}`)];
for (const f of js) cpSync(join(code, "src/js", f), `${out}/uBlock/src/js/${f}`);
cpSync(join(code, "LICENSE.txt"), `${out}/uBlock/LICENSE.txt`);
cpSync(join(lists, "LICENSE"), `${out}/LICENSE`);

// The lists uBlock Origin Lite's default ruleset is made of (platform/mv3/rulesets.json), with the ones filters.txt includes.
const names = ["quick-fixes.txt", "unbreak.txt", "filters.txt", ...readdirSync(join(lists, "filters")).filter((f) => /^filters-(?:\d{4}|general)\.txt$/.test(f)).sort(), "privacy.txt", "ubol-filters.txt"];
const body = names.flatMap((name) => youtubeLines(readFileSync(join(lists, "filters", name), "utf8")).flatMap(({ n, line }) => [`! filters/${name}:${n}`, line]));
const text = [
  "! uBlock Origin's filters for YouTube, by Raymond Hill and the uBlock Origin contributors. GPL-3.0, see LICENSE beside this file.",
  `! An extract made by Clearslip on ${from.lists.date.slice(0, 10)} from ${from.lists.repo} at ${from.lists.commit}:`,
  "! only lines about YouTube that apply in a Manifest V3 Chrome. The lines themselves are unchanged.",
  ...body,
].join("\n");
writeFileSync(`${out}/youtube.txt`, `${text}\n`);
writeFileSync(`${out}/SOURCES.json`, `${JSON.stringify({ ...from, sha256: vendorHash(out) }, null, 2)}\n`);

const rules = (t: string) => new Set(t.split("\n").filter((l) => l && !l.startsWith("!")));
const [a, b] = [rules(before), rules(text)];
for (const l of b) if (!a.has(l)) console.log(`+ ${l.slice(0, 200)}`);
for (const l of a) if (!b.has(l)) console.log(`- ${l.slice(0, 200)}`);
console.log(`${js.length} code files, ${b.size} YouTube rules`);
