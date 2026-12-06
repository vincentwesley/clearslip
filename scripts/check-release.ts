// Release safety checks, run by `npm run check`: versions agree, ruleset budgets hold, ruleset file set is fixed.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { SURROGATES } from "../src/compiler/surrogates.ts";
import { compile, COMPACT_MAX, REGEX_MAX } from "../src/compiler/emit.ts";
import { LIST_IDS, RULESET_IDS } from "../src/compiler/types.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const errors: string[] = [];
const fail = (m: string) => errors.push(m);

// Versions
const manifest = JSON.parse(read("static/manifest.json"));
const v = manifest.version as string;
const pkg = JSON.parse(read("package.json")).version as string;
const changelog = /^## (\d+\.\d+\.\d+)/m.exec(read("CHANGELOG.md"))?.[1];
const store = /^Version (\d+\.\d+\.\d+)/m.exec(read("docs/STORE-LISTING.md"))?.[1];
if (pkg !== v) fail(`package.json ${pkg} != manifest ${v}`);
if (changelog !== v) fail(`CHANGELOG top entry ${changelog} != manifest ${v}`);
if (store !== undefined && store !== v) fail(`docs/STORE-LISTING.md ${store} != manifest ${v}`);

// Ruleset file set: manifest declaration vs compiler ids, and dist/manifest.json when built
const decl = manifest.declarative_net_request.rule_resources as { id: string; enabled: boolean; path: string }[];
const files = (rs: { id: string; path: string }[]) => rs.map((r) => `${r.id}=${r.path}`).join(",");
const expected = files(RULESET_IDS.map((id) => ({ id, path: `rulesets/${id}.json` })));
if (files(decl) !== expected) fail(`manifest rulesets differ from compiler ids: ${files(decl)}`);
if (existsSync(new URL("../dist/manifest.json", import.meta.url))) {
  const d = JSON.parse(read("dist/manifest.json")).declarative_net_request.rule_resources;
  if (files(d) !== files(decl)) fail("dist/manifest.json ruleset set differs from static/manifest.json");
}

// Budgets (in-memory compile of the committed lists)
const r = compile(LIST_IDS.map((id) => ({ id, text: read(`lists/${id}.txt`) })), { generatedAt: "check" });
if (r.rulesets.compact.length > COMPACT_MAX) fail(`compact ${r.rulesets.compact.length} rules > ${COMPACT_MAX}`);
let enabledRegex = 0;
for (const id of RULESET_IDS) {
  const rules = r.rulesets[id];
  if (new Set(rules.map((x) => x.id)).size !== rules.length) fail(`${id}: duplicate rule ids`);
  if (decl.find((d) => d.id === id)?.enabled) enabledRegex += r.report.rulesets[id].regexRules;
  if (r.report.rulesets[id].regexRules > REGEX_MAX) fail(`${id}: ${r.report.rulesets[id].regexRules} regex rules > ${REGEX_MAX}`);
}
if (enabledRegex > REGEX_MAX) fail(`enabled rulesets hold ${enabledRegex} regex rules > ${REGEX_MAX}`);

// Static "unsafe" rules (redirect) are capped at 5000 by Chrome; transforms is all redirects.
const UNSAFE_MAX = 5000;
if (r.rulesets.transforms.length > UNSAFE_MAX) fail(`transforms ${r.rulesets.transforms.length} rules > ${UNSAFE_MAX}`);

// Every surrogate the compiler can emit ships, and every list matches the hash in SOURCES.json
for (const f of Object.keys(SURROGATES)) if (!existsSync(new URL(`../static/surrogates/${f}`, import.meta.url))) fail(`static/surrogates/${f} is missing`);
const sources: { id: string; sha256: string }[] = JSON.parse(read("lists/SOURCES.json"));
for (const id of LIST_IDS) {
  const want = sources.find((s) => s.id === id)?.sha256;
  const got = createHash("sha256").update(readFileSync(new URL(`../lists/${id}.txt`, import.meta.url))).digest("hex");
  if (want !== got) fail(`lists/${id}.txt sha256 does not match lists/SOURCES.json (run npm run lists:update)`);
}

if (errors.length) {
  console.error("check-release failed:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(`check-release ok: v${v}, compact ${r.rulesets.compact.length}/${COMPACT_MAX}, transforms ${r.rulesets.transforms.length}/${UNSAFE_MAX}, regex ${enabledRegex}/${REGEX_MAX}`);
