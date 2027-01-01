// Compiles lists/ into dist/rulesets/. Run by `npm run compile`.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { toCss } from "../src/compiler/cosmetic.ts";
import { compile, compileCookies } from "../src/compiler/emit.ts";
import type { CosmeticResult } from "../src/compiler/cosmetic.ts";
import { hideId } from "../src/compiler/surrogates.ts";
import { COOKIE_RULESET, RULESET_IDS, type DnrRule, type SourceInfo } from "../src/compiler/types.ts";
import { mainLists, uboText } from "./ubo-lists.ts";

const lists = new URL("../lists/", import.meta.url);
const out = new URL(`../${process.env.CLEARSLIP_OUT ?? "dist"}/rulesets/`, import.meta.url);
mkdirSync(out, { recursive: true });

const sources: SourceInfo[] = JSON.parse(readFileSync(new URL("SOURCES.json", lists), "utf8"));
const r = compile(mainLists(), {
  generatedAt: sources.map((x) => x.fetchedAt).sort().at(-1) ?? "", // the lists' own date, so the same sources give the same files
  sources,
});

const standIn = (path: string): Uint8Array =>
  readFileSync(new URL(path.startsWith("/ubo/res/") ? `../vendor/ubo/uBlock/src/web_accessible_resources/${path.slice(9)}` : `../static${path}`, import.meta.url));
r.rulesets.transforms = hideId(r.rulesets.transforms, standIn);
for (const id of RULESET_IDS) {
  writeFileSync(new URL(`${id}.json`, out), JSON.stringify(r.rulesets[id]));
  writeFileSync(new URL(`map-${id}.json`, out), JSON.stringify(r.maps[id]));
}
/** The hiding rules of one set of lists: `cosmetic-*` for the main ones, `cookies-*` for the optional ones. */
function hiding(name: string, c: CosmeticResult): number {
  const css = toCss(c.generic);
  writeFileSync(new URL(`${name}-generic.css`, out), css);
  writeFileSync(new URL(`${name}-generic.json`, out), JSON.stringify(c.generic));
  writeFileSync(new URL(`${name}-specific.json`, out), JSON.stringify(c.specific));
  writeFileSync(new URL(`${name}-procedural.json`, out), JSON.stringify(c.procedural));
  return css.length;
}
const cssBytes = hiding("cosmetic", r.cosmetic);
const cookies = compileCookies(uboText("cookies"));
cookies.rules = hideId(cookies.rules, standIn);
writeFileSync(new URL(`${COOKIE_RULESET}.json`, out), JSON.stringify(cookies.rules));
writeFileSync(new URL(`map-${COOKIE_RULESET}.json`, out), JSON.stringify(cookies.map));
/** Rules that block nothing, for the receipt (src/lib/receipt.ts). */
const quietIds = (rules: DnrRule[]): number[] => rules.filter((x) => x.action.type !== "block" && !(x.action.redirect && !("transform" in x.action.redirect))).map((x) => x.id);
writeFileSync(new URL("quiet.json", out), JSON.stringify({ ...Object.fromEntries(RULESET_IDS.map((id) => [id, quietIds(r.rulesets[id])])), [COOKIE_RULESET]: quietIds(cookies.rules) }));
const cookieCss = hiding("cookies", cookies.cosmetic);
writeFileSync(new URL("report.json", out), JSON.stringify({ ...r.report, rulesets: { ...r.report.rulesets, [COOKIE_RULESET]: { rules: cookies.rules.length, regexRules: cookies.rules.filter((x) => x.condition.regexFilter).length } } }, null, 2));
copyFileSync(new URL("LICENSE", lists), new URL("LICENSE", out));

for (const [id, p] of Object.entries(r.report.perList)) {
  console.log(`${id}: parsed ${p.parsed}, converted ${p.converted}, skipped`, p.skipped);
}
console.table(r.report.rulesets);
console.log(`compact cut: ${r.report.compactCut}`);
console.log("cosmetic:", r.report.cosmetic, `generic css ${cssBytes} bytes`);
console.log(`cookie notices: ${cookies.rules.length} request rules, ${cookies.cosmetic.report.specificHosts} hosts, generic css ${cookieCss} bytes`);
