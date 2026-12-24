// Asks Chrome which of the lists' regexes it accepts (each may use about 2 KB of its matcher's memory), and writes down where
// Clearslip's own estimate is wrong: src/compiler/re2-measured.json. Run after the lists change: npm run regex:measure
import { chromium } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseLine } from "../src/compiler/parse.ts";
import { re2Cost, re2Key, RE2_COST_MAX } from "../src/compiler/re2.ts";
import { mainLists, uboText } from "./ubo-lists.ts";

const found = new Map<string, { regex: string; isCaseSensitive: boolean }>();
for (const { id, text } of [...mainLists(), { id: "cookies" as const, text: uboText("cookies") }]) {
  for (const line of text.split(/\r?\n/)) {
    const p = parseLine(line, id);
    const m = /^(?:@@)?\/(.+)\/(?:\$(.*))?$/.exec(line);
    if (!m || (p?.ok && p.filter.kind !== "regex") || (p && !p.ok && p.reason !== "regex-unsupported")) continue;
    const isCaseSensitive = /(?:^|,)match-case(?:,|$)/.test(m[2] ?? "");
    found.set(re2Key(m[1], isCaseSensitive), { regex: m[1], isCaseSensitive });
  }
}
const dir = mkdtempSync(join(tmpdir(), "clearslip-re2-"));
writeFileSync(join(dir, "manifest.json"), JSON.stringify({ manifest_version: 3, name: "re2", version: "1", permissions: ["declarativeNetRequest"], background: { service_worker: "b.js" } }));
writeFileSync(join(dir, "b.js"), "");
const ctx = await chromium.launchPersistentContext("", { channel: process.env.E2E_CHANNEL ?? "chromium", args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`] });
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
const fits = await sw.evaluate(async (list) => {
  const out: boolean[] = [];
  for (const r of list) out.push((await chrome.declarativeNetRequest.isRegexSupported(r)).isSupported);
  return out;
}, [...found.values()]);
await ctx.close();
const all = [...found].map(([key, { regex }], i) => ({ key, guess: re2Cost(regex) < RE2_COST_MAX, fits: fits[i] }));
const out = { ok: all.filter((x) => x.fits && !x.guess).map((x) => x.key).sort(), refused: all.filter((x) => !x.fits && x.guess).map((x) => x.key).sort() };
writeFileSync(new URL("../src/compiler/re2-measured.json", import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
console.log(`${all.length} regexes: Chrome takes ${all.filter((x) => x.fits).length}; the estimate was wrong about ${out.ok.length + out.refused.length}`);
