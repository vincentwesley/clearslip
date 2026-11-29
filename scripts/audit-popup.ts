// Developer-machine audit: which hosts blocked as third-party main_frame ($popup) are popular sites?
// Run `npm run audit:popup`. Fetches the Tranco top-1M list into .cache/ (gitignored); never used by the extension.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { compile } from "../src/compiler/emit.ts";
import { LIST_IDS, RULESET_IDS, type DnrRule } from "../src/compiler/types.ts";

const TOP = 10_000;
const lists = new URL("../lists/", import.meta.url);
const cache = new URL("../.cache/", import.meta.url);
const csv = new URL("tranco-top-1m.csv", cache);

if (!existsSync(csv)) {
  mkdirSync(cache, { recursive: true });
  const res = await fetch("https://tranco-list.eu/top-1m.csv.zip");
  if (!res.ok) throw new Error(`tranco: HTTP ${res.status}`);
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
  writeFileSync(csv, files["top-1m.csv"] ?? Object.values(files)[0]);
}
const rank = new Map<string, number>();
for (const line of readFileSync(csv, "utf8").split(/\r?\n/)) {
  const [r, d] = line.split(",");
  if (d && Number(r) <= TOP) rank.set(d, Number(r));
}

const r = compile(
  LIST_IDS.map((id) => ({ id, text: readFileSync(new URL(`${id}.txt`, lists), "utf8") })),
  { generatedAt: "audit", sources: [] },
);
const rules: DnrRule[] = RULESET_IDS.filter((id) => id !== "compact").flatMap((id) => r.rulesets[id] as DnrRule[]);
const mainFrame = rules.filter((x) => x.condition.resourceTypes?.includes("main_frame"));

const hostsOf = (x: DnrRule): string[] => {
  if (x.condition.requestDomains) return x.condition.requestDomains;
  const m = /^\|\|([a-z0-9.-]+)\^?$/.exec(x.condition.urlFilter ?? "");
  return m ? [m[1]] : [];
};
const parents = (h: string): string[] => h.split(".").map((_, i, a) => a.slice(i).join(".")).filter((s) => s.includes("."));
const allowed = new Set(mainFrame.filter((x) => x.action.type !== "block").flatMap(hostsOf));

let total = 0;
const unrestricted: string[] = [];
const restricted: string[] = [];
for (const x of mainFrame.filter((y) => y.action.type === "block")) {
  for (const h of hostsOf(x)) {
    if (parents(h).some((p) => allowed.has(p))) continue;
    total++;
    (x.condition.initiatorDomains ? restricted : unrestricted).push(h);
  }
}
const hits = (hs: string[]) =>
  hs.flatMap((h) => {
    const p = parents(h).find((s) => rank.has(s));
    return p ? [{ rank: rank.get(p) as number, host: h, via: p }] : [];
  }).sort((a, b) => a.rank - b.rank);

console.log(`main_frame blocks: ${total}, unrestricted ${unrestricted.length}, with initiatorDomains ${restricted.length}`);
for (const [name, hs] of [["unrestricted", unrestricted], ["restricted", restricted]] as const) {
  const h = hits(hs);
  console.log(`\n${name}: ${h.length} in Tranco top ${TOP}`);
  for (const x of h) console.log(`${x.rank}\t${x.host}${x.via === x.host ? "" : `  (via ${x.via})`}`);
}
