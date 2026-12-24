// Store users auto-update from v1.0.1 to this build with their state kept. Seeds state in a v1.0.1 profile, then
// loads this build over the SAME profile and extension path (same extension id) and checks the state is honoured.
// Needs the 1.0.1 build: `npm run test:upgrade` makes it (scripts/build-v101.mjs); the spec skips without it.
import { test, expect, chromium, type BrowserContext, type Worker } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");
const old = path.join(os.tmpdir(), "clearslip-upgrade", "v1.0.1-dist");
const AD = "https://ib.adnxs.com/clearslip-e2e.js";
const BLOCKED = "net::ERR_BLOCKED_BY_CLIENT"; // an allowed ad request ends in a refused connection instead (no server on 443)
const PAUSED = "127.0.0.1"; // paused before the update
const OTHER = "localhost"; // not paused: blocking and zaps apply
const YT = "music.youtube.com"; // a paused YouTube host: the new video-ad script must exclude it

test.skip(!fs.existsSync(path.join(old, "manifest.json")) || !fs.existsSync(path.join(dist, "manifest.json")), "needs the v1.0.1 build (npm run test:upgrade) and dist/");

let server: http.Server;
let port: number;
let ctx: BrowserContext;
let sw: Worker;
let profile: string;
let ext: string;

async function launch(from: string, copy = true): Promise<void> {
  if (copy) {
    fs.rmSync(ext, { recursive: true, force: true });
    fs.cpSync(from, ext, { recursive: true }); // same path => same extension id, as a store update keeps it
    // A side-loaded version change keeps serving the old cached worker script (a store update replaces it): drop that cache.
    fs.rmSync(path.join(profile, "Default", "Service Worker"), { recursive: true, force: true });
  }
  ctx = await chromium.launchPersistentContext(profile, {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--host-resolver-rules=MAP ib.adnxs.com 127.0.0.1"],
  });
  sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();
}
async function send(msg: object): Promise<{ ok?: boolean; off?: string[] } | undefined> {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html?url=chrome://newtab`);
  const res = await p.evaluate((m) => chrome.runtime.sendMessage(m), msg);
  await p.close();
  return res;
}
/** Load the fixture page on `host`; report how the ad request ended and whether the zapped box shows. */
async function visit(host: string): Promise<{ ad: string; promo: string }> {
  const page = await ctx.newPage();
  const ad = new Promise<string>((resolve) => {
    page.on("requestfailed", (r) => r.url() === AD && resolve(r.failure()?.errorText ?? "failed"));
    page.on("requestfinished", (r) => r.url() === AD && resolve("finished"));
  });
  await page.goto(`http://${host}:${port}/`);
  const res = await Promise.race([ad, page.waitForTimeout(8000).then(() => "timeout")]);
  await page.waitForTimeout(500); // cosmetic CSS arrives after the content script's message
  const promo = await page.locator(".promo-box").evaluate((e) => getComputedStyle(e).display);
  await page.close();
  return { ad: res, promo };
}

test.beforeAll(async () => {
  server = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><title>t</title><body><div class="promo-box">Buy now</div><script src="${AD}"></script></body>`);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as { port: number }).port;
  profile = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-upgrade-profile-"));
  ext = path.join(os.tmpdir(), "clearslip-upgrade", "ext");
});
test.afterAll(async () => {
  await ctx?.close().catch(() => undefined);
  server?.close();
  fs.rmSync(profile, { recursive: true, force: true });
  fs.rmSync(ext, { recursive: true, force: true });
});

test("state saved by v1.0.1 survives the update to this build", async () => {
  // v1.0.1: seed through the real message path (pause) and the key the picker writes (zaps).
  await launch(old);
  expect(JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8")).version).toBe("1.0.1");
  expect((await send({ type: "setSiteOff", host: PAUSED, off: true }))?.off).toEqual([PAUSED]);
  expect((await send({ type: "setSiteOff", host: YT, off: true }))?.ok).toBe(true);
  await sw.evaluate(async () => chrome.storage.local.set({ zaps: { localhost: ["div.promo-box"] } }));
  expect(await visit(OTHER)).toEqual({ ad: BLOCKED, promo: "none" });
  expect((await visit(PAUSED)).ad).not.toBe(BLOCKED);
  const stored = await sw.evaluate(async () => chrome.storage.local.get(null));
  await ctx.close();

  // This build, same profile and extension path. Stored state and blocking must carry over.
  await launch(dist);
  expect(JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8")).version).not.toBe("1.0.1");
  const after = await sw.evaluate(async () => chrome.storage.local.get(null));
  expect(after).toEqual(stored);
  const both = [YT, PAUSED].sort();
  expect((await send({ type: "getState" }))?.off).toEqual(both);

  // Paused site: no blocking. Other site: blocking and the zap still work.
  expect((await visit(PAUSED)).ad).not.toBe(BLOCKED);
  expect(await visit(OTHER)).toEqual({ ad: BLOCKED, promo: "none" });

  // Dynamic rules match the paused list.
  const rules = await sw.evaluate(() => chrome.declarativeNetRequest.getDynamicRules());
  expect(rules.flatMap((r) => r.condition.requestDomains ?? []).sort()).toEqual(both);
  expect(rules.flatMap((r) => r.condition.initiatorDomains ?? []).sort()).toEqual(both);

  // New in this build: the YouTube script is registered, minus the paused host.
  await expect
    .poll(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map((s) => [s.id, s.matches?.sort(), s.excludeMatches]).sort()))
    .toEqual(["dom", "net", "page"].map((part) => [`clearslip-video-${part}`, ["*://*.youtube-nocookie.com/*", "*://*.youtube.com/*"], [`*://*.${YT}/*`]]));

  // Migrated state still edits cleanly through the new code.
  expect((await send({ type: "setSiteOff", host: PAUSED, off: false }))?.off).toEqual([YT]);
  expect((await visit(PAUSED)).ad).toBe(BLOCKED);
});
