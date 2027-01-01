// Release safety checks, run by `npm run check`: versions agree, ruleset budgets hold, ruleset file set is fixed.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { SURROGATES, UBO_SURROGATES } from "../src/compiler/surrogates.ts";
import { compile, compileCookies, COMPACT_MAX, REGEX_MAX } from "../src/compiler/emit.ts";
import { COOKIE_RULESET, MAIN_LISTS, RULESET_IDS } from "../src/compiler/types.ts";
import { mainLists, uboText } from "./ubo-lists.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const errors: string[] = [];
const fail = (m: string) => errors.push(m);

// Versions
const manifest = JSON.parse(read("static/manifest.json"));
const v = manifest.version as string;
const pkg = JSON.parse(read("package.json")).version as string;
const changelog = /^## (\d+\.\d+\.\d+)/m.exec(read("CHANGELOG.md"))?.[1];
if (pkg !== v) fail(`package.json ${pkg} != manifest ${v}`);
if (changelog !== v) fail(`CHANGELOG top entry ${changelog} != manifest ${v}`);

// Ruleset file set: manifest declaration vs compiler ids, and dist/manifest.json when built
const decl = manifest.declarative_net_request.rule_resources as { id: string; enabled: boolean; path: string }[];
const files = (rs: { id: string; path: string }[]) => rs.map((r) => `${r.id}=${r.path}`).join(",");
const expected = files([...RULESET_IDS, COOKIE_RULESET].map((id) => ({ id, path: `rulesets/${id}.json` })));
if (files(decl) !== expected) fail(`manifest rulesets differ from compiler ids: ${files(decl)}`);
if (existsSync(new URL("../dist/manifest.json", import.meta.url))) {
  const d = JSON.parse(read("dist/manifest.json")).declarative_net_request.rule_resources;
  if (files(d) !== files(decl)) fail("dist/manifest.json ruleset set differs from static/manifest.json");
}

// Budgets (in-memory compile of the committed lists)
const r = compile(mainLists(), { generatedAt: "check" });
const cookies = compileCookies(uboText("cookies"));
if (r.rulesets.compact.length > COMPACT_MAX) fail(`compact ${r.rulesets.compact.length} rules > ${COMPACT_MAX}`);
let enabledRegex = 0;
for (const id of RULESET_IDS) {
  const rules = r.rulesets[id];
  if (new Set(rules.map((x) => x.id)).size !== rules.length) fail(`${id}: duplicate rule ids`);
  if (decl.find((d) => d.id === id)?.enabled) enabledRegex += r.report.rulesets[id].regexRules;
  if (r.report.rulesets[id].regexRules > REGEX_MAX) fail(`${id}: ${r.report.rulesets[id].regexRules} regex rules > ${REGEX_MAX}`);
}
enabledRegex += cookies.rules.filter((x) => x.condition.regexFilter).length; // on together with the rest when switched on
if (new Set(cookies.rules.map((x) => x.id)).size !== cookies.rules.length) fail("cookies: duplicate rule ids");
if (enabledRegex > REGEX_MAX) fail(`enabled rulesets hold ${enabledRegex} regex rules > ${REGEX_MAX}`);

// Static "unsafe" rules (redirect) are capped at 5000 by Chrome; transforms is all redirects.
const UNSAFE_MAX = 5000;
if (r.rulesets.transforms.length > UNSAFE_MAX) fail(`transforms ${r.rulesets.transforms.length} rules > ${UNSAFE_MAX}`);

// Every surrogate the compiler can emit ships, and every list matches the hash in SOURCES.json
for (const f of Object.keys(SURROGATES)) if (!existsSync(new URL(`../static/surrogates/${f}`, import.meta.url))) fail(`static/surrogates/${f} is missing`);
for (const f of Object.keys(UBO_SURROGATES)) if (!existsSync(new URL(`../vendor/ubo/uBlock/src/web_accessible_resources/${f}`, import.meta.url))) fail(`vendor/ubo has no ${f} (run npm run ubo:update)`);
const sources: { id: string; sha256: string }[] = JSON.parse(read("lists/SOURCES.json"));
for (const id of MAIN_LISTS) {
  if (id === "ublock") continue; // vendor/ubo/ has its own hash, checked by npm test
  const want = sources.find((s) => s.id === id)?.sha256;
  const got = createHash("sha256").update(readFileSync(new URL(`../lists/${id}.txt`, import.meta.url))).digest("hex");
  if (want !== got) fail(`lists/${id}.txt sha256 does not match lists/SOURCES.json (run npm run lists:update)`);
}

if (errors.length) {
  console.error("check-release failed:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(`check-release ok: v${v}, compact ${r.rulesets.compact.length}/${COMPACT_MAX}, transforms ${r.rulesets.transforms.length}/${UNSAFE_MAX}, regex ${enabledRegex}/${REGEX_MAX}`);
