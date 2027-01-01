// Which real third-party requests does each blocker stop? Asks Chrome itself (declarativeNetRequest.testMatchOutcome), so there is no
// network, no timing and no luck in it. The requests are the busiest third-party files on the web as DuckDuckGo's crawler counted them
// (github.com/duckduckgo/tracker-radar, CC BY-NC-SA 4.0: read from a clone, never copied into this repository).
//   node scripts/bench-rules.ts .bench/tracker-radar/domains/US        needs .bench/ubol (npm run bench fetches it) and a built dist/
import { chromium } from "@playwright/test";
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [source, top = "12000"] = process.argv.slice(2);
const TYPES: Record<string, string> = { Script: "script", Image: "image", XHR: "xmlhttprequest", Fetch: "xmlhttprequest", Document: "sub_frame", Stylesheet: "stylesheet", Font: "font", Ping: "ping", Media: "media", Other: "other" };
const WANTED = ["Ad Motivated Tracking", "Advertising", "Ad Fraud", "Third-Party Analytics Marketing", "Session Replay", "Analytics", "Audience Measurement", "Action Pixels"];
const NEEDED = ["CDN", "Embedded Content", "Online Payment", "SSO", "Federated Login", "Support Chat Widget", "Non-Tracking", "Fraud Prevention"];

interface Resource { rule: string; type: string; sites: number; subdomains: string[]; exampleSites?: string[] }
interface Req { url: string; type: string; initiator: string; sites: number; kind: "ads and trackers" | "needed" | "unsorted"; owner: string }
const reqs: Req[] = [];
for (const file of readdirSync(source)) {
  const d = JSON.parse(readFileSync(join(source, file), "utf8")) as { domain: string; categories: string[]; resources: Resource[] };
  const kind = d.categories.some((c) => WANTED.includes(c)) ? (d.categories.some((c) => NEEDED.includes(c)) ? "unsorted" : "ads and trackers") : d.categories.some((c) => NEEDED.includes(c)) ? "needed" : "unsorted";
  for (const r of d.resources) {
    const type = TYPES[r.type];
    const site = r.exampleSites?.[0];
    if (!type || !site || r.sites < 40) continue;
    const path = r.rule.replace(/\\(.)/g, "$1"); // the rules are plain addresses with their dots and slashes escaped
    if (!path.startsWith(d.domain) || /[\s"<>^`{|}\\[\]]/.test(path)) continue;
    const sub = r.subdomains?.find((s) => s) ?? "";
    reqs.push({ url: `https://${sub ? `${sub}.` : ""}${path}`, type, initiator: `https://${site}`, sites: r.sites, kind, owner: d.domain });
  }
}
reqs.sort((a, b) => b.sites - a.sites);
reqs.length = Math.min(reqs.length, Number(top));

async function outcomes(dir: string, ready: string): Promise<boolean[]> {
  const copy = mkdtempSync(join(tmpdir(), "bench-"));
  cpSync(dir, copy, { recursive: true });
  const m = JSON.parse(readFileSync(join(copy, "manifest.json"), "utf8")) as { permissions: string[] };
  m.permissions = [...new Set([...m.permissions, "declarativeNetRequestFeedback"])]; // testMatchOutcome needs it
  writeFileSync(join(copy, "manifest.json"), JSON.stringify(m));
  const ctx = await chromium.launchPersistentContext("", { channel: "chromium", args: [`--disable-extensions-except=${copy}`, `--load-extension=${copy}`] });
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  let on = "";
  for (let i = 0; i < 60; i++) {
    const now = (await sw.evaluate(async () => (await chrome.declarativeNetRequest.getEnabledRulesets()).sort())).join(" ");
    if (now === on && now.includes(ready) && i > 6) break;
    on = now;
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(`${dir}: ${on}`);
  const out = await sw.evaluate(async (list) => {
    // The static rule files hold what a matched id does.
    const files = chrome.runtime.getManifest().declarative_net_request!.rule_resources;
    const actions = new Map<string, string>();
    for (const id of await chrome.declarativeNetRequest.getEnabledRulesets()) {
      const f = files.find((r) => r.id === id)!;
      for (const r of (await (await fetch(chrome.runtime.getURL(f.path))).json()) as chrome.declarativeNetRequest.Rule[]) actions.set(`${id} ${r.id}`, r.action.type);
    }
    const res: boolean[] = [];
    for (const r of list) {
      const { matchedRules } = await chrome.declarativeNetRequest.testMatchOutcome({ url: r.url, initiator: r.initiator, type: r.type as never, method: "get" as never, tabId: -1 });
      res.push(matchedRules.some((x) => ["block", "redirect"].includes(actions.get(`${x.rulesetId} ${x.ruleId}`) ?? (x.rulesetId.startsWith("_") ? "block" : ""))));
    }
    return res;
  }, reqs);
  await ctx.close();
  return out;
}
const [ours, theirs] = await Promise.all([outcomes("dist", "detail-ublock"), outcomes(".bench/ubol", "ublock-filters")]);

console.log(`\n${reqs.length} requests, each counted by the number of sites it was seen on`);
const pct = (n: number, d: number): string => `${((100 * n) / d).toFixed(1)}%`;
for (const kind of ["ads and trackers", "needed", "unsorted"] as const) {
  const rows = reqs.map((r, i) => ({ ...r, us: ours[i], ubol: theirs[i] })).filter((r) => r.kind === kind);
  const all = rows.reduce((s, r) => s + r.sites, 0);
  const sum = (f: (r: (typeof rows)[number]) => boolean): number => rows.filter(f).reduce((s, r) => s + r.sites, 0);
  console.log(`\n${kind}: ${rows.length} requests\n  Clearslip stops ${pct(sum((r) => r.us), all)} (${rows.filter((r) => r.us).length}), uBlock Origin Lite ${pct(sum((r) => r.ubol), all)} (${rows.filter((r) => r.ubol).length})`);
  for (const [title, f] of [["only uBlock Origin Lite", (r: (typeof rows)[number]) => r.ubol && !r.us], ["only Clearslip", (r: (typeof rows)[number]) => r.us && !r.ubol]] as const) {
    const only = rows.filter(f);
    console.log(`  ${title}: ${only.length}`);
    const by = new Map<string, number>();
    for (const r of only) by.set(r.owner, (by.get(r.owner) ?? 0) + r.sites);
    for (const [d, n] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`    ${String(n).padStart(6)}  ${d}  ${only.find((r) => r.owner === d)!.url.slice(0, 90)}`);
  }
}
