// The README's pictures (docs/pictures/): the real popup and receipt, on a made-up news page that asks for the scripts such pages
// usually load. Nothing goes to the internet, and every number in them is what Chrome really blocked on that page.
// Run: npm run build && npx playwright test -c tests/store/playwright.store.config.ts shots.spec.ts
import { test, expect, chromium } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");
const out = path.join(root, "docs/pictures");
const SITE = "https://news.example/";

// Fits this spec's pages: each extension page on its own, as tall as what it shows.
const frame = (w: number, h: number) => `html { overflow: hidden; } body { width: ${w}px !important; height: ${h}px; overflow: hidden; }`;

const SCRIPTS = [
  "https://securepubads.g.doubleclick.net/tag/js/gpt.js",
  "https://imasdk.googleapis.com/js/sdkloader/ima3.js",
  "https://cdn.taboola.com/libtrc/news/loader.js",
  "https://widgets.outbrain.com/outbrain.js",
  "https://static.criteo.net/js/ld/publishertag.js",
  "https://www.google-analytics.com/analytics.js",
  "https://www.googletagmanager.com/gtag/js?id=G-TEST",
  "https://static.chartbeat.com/js/chartbeat.js",
  "https://sb.scorecardresearch.com/beacon.js",
  "https://js-agent.newrelic.com/nr-loader.js",
  "https://cdn.mxpnl.com/libs/mixpanel-2-latest.min.js",
  "https://connect.facebook.net/en_US/fbevents.js",
];

test("README pictures", async () => {
  fs.mkdirSync(out, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-shots-"));
  const ctx = await chromium.launchPersistentContext(dir, {
    channel: "chromium",
    deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  try {
    await ctx.route(/^https?:/, (r) =>
      r.request().url() === SITE
        ? r.fulfill({ contentType: "text/html", body: `<title>News</title><h1>News</h1>${SCRIPTS.map((s) => `<script async src="${s}"></script>`).join("")}` })
        : r.fulfill({ body: "" }));
    const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
    const id = new URL(sw.url()).host;
    await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();

    const site = await ctx.newPage();
    await site.goto(SITE, { waitUntil: "load" });
    await site.waitForTimeout(1500);
    const tabId = await sw.evaluate(async (url) => (await chrome.tabs.query({ url: `${url}*` }))[0].id as number, SITE);

    for (const [name, page, w, h] of [["popup", "popup.html", 360, 0], ["receipt", "sidepanel.html", 420, 900]] as const) {
      const p = await ctx.newPage();
      await p.setViewportSize({ width: w, height: h || 700 });
      await p.goto(`chrome-extension://${id}/${page}?tabId=${tabId}&url=${encodeURIComponent(SITE)}`);
      await expect(p.getByText("news.example").first()).toBeVisible({ timeout: 20000 });
      await p.waitForTimeout(800);
      const tall = h || (await p.evaluate(() => document.body.scrollHeight));
      await p.setViewportSize({ width: w, height: tall });
      await p.addStyleTag({ content: frame(w, tall) });
      await p.screenshot({ path: path.join(out, `${name}.png`) });
    }
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
