// Refreshes the downloaded lists/*.txt (not clearslip-sg.txt, our own) and lists/SOURCES.json. Run by `npm run lists:update` on the developer machine only.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { LIST_IDS, LISTS } from "../src/compiler/types.ts";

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
for (const id of LIST_IDS) {
  const l = { id, url: LISTS[id].url };
  let body: string;
  if (l.url) {
    const res = await fetch(l.url, { headers: { "User-Agent": "list-updater/1.0" } });
    if (res.status !== 200) throw new Error(`${l.url}: HTTP ${res.status}`);
    body = await res.text();
    if (!body.startsWith("[Adblock")) throw new Error(`${l.url}: body does not start with [Adblock`);
    diff(l.id, existsSync(new URL(`${l.id}.txt`, dir)) ? readFileSync(new URL(`${l.id}.txt`, dir), "utf8") : "", body);
    writeFileSync(new URL(`${l.id}.txt`, dir), body);
  } else {
    body = readFileSync(new URL(`${l.id}.txt`, dir), "utf8"); // own list: only recorded, never fetched
  }
  sources.push({
    id: l.id,
    url: l.url || `local: lists/${l.id}.txt (own list, not downloaded)`,
    fetchedAt: new Date().toISOString(),
    sha256: createHash("sha256").update(body).digest("hex"),
    lines: body.split("\n").length,
  });
  console.log(`${l.id}: ${sources.at(-1)?.lines} lines`);
}
writeFileSync(new URL("SOURCES.json", dir), JSON.stringify(sources, null, 2) + "\n");
