// Owner's hand checks, automated: "Report a problem" leaks no path/query, and real <a target=_blank> clicks.
import { test, expect, chromium, type BrowserContext, type Worker } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = process.env.CLEARSLIP_DIST ?? path.join(root, "dist");
const AD_POPUP = "admothreewallent.com"; // $popup main_frame block in the compiled compact ruleset
const HOSTS = [AD_POPUP, "bit.ly", "t.co", "github.com"]; // github.com -> localhost: the issue page is never really loaded

let server: http.Server;
let port: number;
let ctx: BrowserContext;
let dir: string;
let extId: string;
let sw: Worker;
declare global {
  var __created: (string | undefined)[];
}

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><title>stub ${req.headers.host}</title><body>stub ${req.headers.host}${req.url}</body>`);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as { port: number }).port;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-owner-"));
  ctx = await chromium.launchPersistentContext(dir, {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    args: [
      `--disable-extensions-except=${dist}`,
      `--load-extension=${dist}`,
      // every target host resolves to the local stub: nothing external is loaded, and the extension still sees the real hostnames
      `--host-resolver-rules=${HOSTS.map((h) => `MAP ${h} 127.0.0.1`).join(",")}`,
    ],
  });
  sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  extId = new URL(sw.url()).host;
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();
});
test.afterAll(async () => {
  await ctx?.close();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("Report a problem opens a prefilled issue with version + host only (no path/query)", async () => {
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: `chrome-extension://${extId}` }).catch(() => {});
  const pageUrl = `http://127.0.0.1:${port}/some/path?secret=abc`;
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${extId}/popup.html?url=${encodeURIComponent(pageUrl)}`);
  await sw.evaluate(() => {
    globalThis.__created = [];
    chrome.tabs.onCreated.addListener((t) => globalThis.__created.push(t.pendingUrl ?? t.url));
  });
  await p.getByRole("button", { name: /report a problem/i }).click();
  await expect.poll(() => sw.evaluate(() => globalThis.__created.length)).toBe(1);
  const url: string = (await sw.evaluate(() => globalThis.__created))[0] ?? "";
  console.log("issue url:", url);
  expect(url.startsWith("https://github.com/vincentwesley/clearslip/issues/new")).toBe(true);
  const q = new URL(url).searchParams;
  const body = `${q.get("diagnostics")}\n${q.get("host")}\n${q.get("title")}`;
  expect(body).toContain("1.3.0");
  expect(q.get("host")).toBe("127.0.0.1");
  for (const s of [url, body]) {
    expect(s).not.toContain("some/path");
    expect(s).not.toContain("some%2Fpath");
    expect(s).not.toContain("secret");
  }
  await expect(p.locator("#report-state")).toContainText("Details copied");
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  if (clip !== null) {
    console.log("clipboard:", JSON.stringify(clip));
    expect(clip).toContain("1.3.0");
    expect(clip).toContain("127.0.0.1");
    expect(clip).not.toMatch(/some\/path|secret/);
  }
  await p.close();
});

/** Click a target=_blank link from a local page; report how the new tab's navigation ended. */
async function clickOutcome(href: string): Promise<{ blocked: boolean; detail: string }> {
  const src = await ctx.newPage();
  await src.goto(`http://127.0.0.1:${port}/`);
  await src.evaluate((h) => {
    document.body.innerHTML = `<a id="l" target="_blank" href="${h}" style="display:block;width:200px;height:50px">go</a>`;
  }, href);
  const popup = ctx.waitForEvent("page");
  await src.locator("#l").click();
  const np = await popup;
  const failed = new Promise<string>((res) => np.on("requestfailed", (r) => r.url().startsWith(href.slice(0, 20)) && res(r.failure()?.errorText ?? "failed")));
  const loaded = np.waitForLoadState("load").then(() => "loaded").catch(() => "closed");
  const detail = await Promise.race([failed, loaded, np.waitForTimeout(8000).then(() => "timeout")]);
  const finalUrl = np.url();
  const text = await np.locator("body").innerText({ timeout: 2000 }).catch(() => "");
  await np.close().catch(() => {});
  await src.close();
  const blocked = /ERR_BLOCKED_BY_CLIENT/.test(detail) || /^chrome-error:/.test(finalUrl) || /ERR_BLOCKED_BY_CLIENT/.test(text);
  console.log(`click ${href} -> ${detail} | ${finalUrl}`);
  return { blocked, detail: `${detail} ${finalUrl}` };
}

test("ad popup host clicked from a page is blocked", async () => {
  const r = await clickOutcome(`http://${AD_POPUP}:${port}/x`);
  expect(r.blocked, r.detail).toBe(true);
});

for (const h of ["bit.ly", "t.co"]) {
  test(`link to ${h} is not blocked`, async () => {
    const r = await clickOutcome(`http://${h}:${port}/x`);
    expect(r.blocked, r.detail).toBe(false);
    expect(r.detail).toContain("loaded");
  });
}

// accounts.google.com is HSTS-preloaded (no http stub possible), so ask the rule engine for a popup-style main_frame request.
test("link to accounts.google.com is not blocked", async () => {
  const { matchedRules } = await sw.evaluate(() =>
    chrome.declarativeNetRequest.testMatchOutcome({ url: "https://accounts.google.com/", type: "main_frame", initiator: "http://127.0.0.1" }),
  );
  for (const m of matchedRules) {
    const rules = JSON.parse(fs.readFileSync(path.join(dist, "rulesets", `${m.rulesetId}.json`), "utf8")) as { id: number; action: { type: string } }[];
    expect(rules.find((r) => r.id === m.ruleId)?.action.type).toBe("allow"); // the popup allow-list wins; nothing blocks
  }
});

test("typing the blocked popup host directly in a fresh tab: documented behaviour", async () => {
  const p = await ctx.newPage();
  const url = `http://${AD_POPUP}:${port}/x`;
  let err = "";
  await p.goto(url).catch((e) => (err = String(e)));
  console.log("direct goto ->", err || "loaded", p.url());
  const blocked = /ERR_BLOCKED_BY_CLIENT/.test(err);
  console.log("direct navigation blocked:", blocked);
  // ponytail: documents CURRENT behaviour. A no-initiator navigation counts as third-party for the thirdParty-only rule,
  // so typing the ad host in the address bar is blocked too (harmless: nobody types it). Flip if that ever changes.
  expect(blocked).toBe(true);
  await p.close();
});
