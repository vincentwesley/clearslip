// Refreshes lists/easylist.txt, lists/easyprivacy.txt and lists/SOURCES.json. Run by hand:
//   npm run lists:update                     downloads both from easylist.to
//   npm run lists:update -- ../easylist      puts them together from a clone of github.com/easylist/easylist, the lists' own
//                                            repository, the way easylist.to does (each `%include` replaced by its file)
// clearslip-sg.txt is our own: only its hash is written down.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import https from "node:https";

import { LISTS, MAIN_LISTS } from "../src/compiler/types.ts";

/** GET via node:https (Node 24's fetch asserts in undici when easylist.to closes the socket after the body). */
const get = (url: string) =>
  new Promise<string>((resolve, reject) => {
    https.get(url, { headers: { "User-Agent": "list-updater/1.0" } }, (res) => {
      if (res.statusCode !== 200) return reject(new Error(`${url}: HTTP ${res.statusCode}`));
      res.setEncoding("utf8");
      let s = "";
      res.on("data", (c) => (s += c));
      res.on("end", () => resolve(s));
      res.on("error", reject);
    }).on("error", reject);
  });

/** A list as easylist.to publishes it, from the repository's template. `commit` defaults to what is checked out. */
export function assemble(clone: string, id: string, commit = "HEAD"): string {
  const git = (...a: string[]): string => execFileSync("git", ["-C", clone, ...a], { encoding: "utf8", maxBuffer: 1 << 28 });
  const text = (file: string): string => git("show", `${commit}:${file}`).replace(/\r\n/g, "\n").replace(/\n$/, "");
  const [sha, when] = git("show", "-s", "--format=%H %ct", commit).trim().split(" ");
  const iso = new Date(Number(when) * 1000).toISOString();
  const month = new Date(iso).toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  const out: string[] = [];
  for (const line of text(`${id}.template`).split("\n")) {
    const inc = /^%include easylist:(.+)%$/.exec(line);
    if (inc) out.push(`! *** easylist:${inc[1]} ***`, ...text(inc[1]).split("\n"));
    else if (line.startsWith("! Title:")) out.push(`! Version: ${iso.slice(0, 16).replace(/\D/g, "")}`, line);
    else if (line.startsWith("! Expires:")) out.push(line, `! Commit: ${sha}`);
    else out.push(line.replace("%timestamp%", `${iso.slice(8, 10)} ${month} ${iso.slice(0, 4)} ${iso.slice(11, 16)} UTC`));
  }
  return out.map((l) => l.replace(/^! */, "! ")).join("\n");
}

const clone = process.argv[2];
const dir = new URL("../lists/", import.meta.url);
mkdirSync(dir, { recursive: true });

/** Prints how many filter lines were added/removed and the first 20 of each. */
function diff(id: string, before: string, after: string) {
  const lines = (t: string) => new Set(t.split(/\r?\n/).filter((x) => x && !x.startsWith("!") && !x.startsWith("[")));
  const a = lines(before), b = lines(after);
  const added = [...b].filter((x) => !a.has(x)), removed = [...a].filter((x) => !b.has(x));
  console.log(`${id}: +${added.length} added, -${removed.length} removed`);
  for (const [sign, arr] of [["+", added], ["-", removed]] as const) {
    arr.slice(0, 20).forEach((x) => console.log(`  ${sign} ${x}`));
    if (arr.length > 20) console.log(`  ${sign} ... ${arr.length - 20} more`);
  }
}

const sources = [];
for (const id of MAIN_LISTS) {
  if (id === "ublock") continue; // comes with vendor/ubo/ (npm run ubo:update)
  const l = { id, url: LISTS[id].url };
  let body: string;
  if (l.url) {
    body = clone ? assemble(clone, id) : await get(l.url);
    if (!body.startsWith("[Adblock")) throw new Error(`${l.url}: body does not start with [Adblock`);
    diff(l.id, existsSync(new URL(`${l.id}.txt`, dir)) ? readFileSync(new URL(`${l.id}.txt`, dir), "utf8") : "", body);
    writeFileSync(new URL(`${l.id}.txt`, dir), body);
  } else {
    body = readFileSync(new URL(`${l.id}.txt`, dir), "utf8"); // own list: only recorded, never fetched
  }
  sources.push({
    id: l.id,
    url: (clone && l.url ? `https://github.com/easylist/easylist (${id}.template)` : l.url) || `local: lists/${l.id}.txt (own list, not downloaded)`,
    fetchedAt: new Date().toISOString(),
    sha256: createHash("sha256").update(body).digest("hex"),
    lines: body.split("\n").length,
  });
  console.log(`${l.id}: ${sources.at(-1)?.lines} lines`);
}
writeFileSync(new URL("SOURCES.json", dir), JSON.stringify(sources, null, 2) + "\n");
