import { test, expect, chromium, type BrowserContext, type Page } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The empty boxes ads leave behind (src/boxes.ts), on stand-ins for the usual news-site layouts.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");

const TEXT = "<p>The committee met on Tuesday to talk about the harbour, and agreed to come back to it in spring.</p>".repeat(12);
const SLOT = (h = 250, more = "") => `<div class="ad-slot" style="min-height:${h}px;${more}"><div id="div-gpt-ad-1"></div></div>`;
const PAGES: Record<string, string> = {
  // Bootstrap-like: fixed shares, so the column stays narrow until something widens it.
  flex: `<style>.row{display:flex;width:1200px}.c8{flex:0 0 66.67%;max-width:66.67%}.c4{flex:0 0 33.33%;max-width:33.33%}</style>
    <div class="row" id="row"><div class="c8" id="text"><article>${TEXT}</article></div><aside class="c4" id="col"><div class="ad-label">Advertisement</div>${SLOT(600)}${SLOT(250)}</aside></div>`,
  grid: `<style>.g{display:grid;width:1200px;grid-template-columns:160px 1fr 300px;gap:20px}</style>
    <div class="g" id="row"><nav id="left">Menu Menu</nav><div id="text"><article>${TEXT}</article></div><div id="col">${SLOT(600)}</div></div>`,
  float: `<style>.w{width:1200px;overflow:hidden}.l{float:left;width:860px}.r{float:right;width:300px}</style>
    <div class="w" id="row"><div class="l" id="text"><article>${TEXT}</article></div><div class="r" id="col">${SLOT(600)}</div></div>`,
  // A column with something in it keeps its place; only the ad's own box goes.
  mixed: `<style>.row{display:flex;width:1200px}.c8{flex:0 0 66.67%}.c4{flex:0 0 33.33%}</style>
    <div class="row"><div class="c8" id="text"><article>${TEXT}</article></div><aside class="c4" id="col"><div id="gap">${SLOT(600)}</div><h2>Most read</h2><ul><li>One</li><li>Two</li></ul></aside></div>`,
  // (Names that EasyList itself hides, such as ad-slot, are used above; these are ones it leaves alone.) Things that must stay: named like an ad but holding something, or empty but not named like an ad.
  keep: `<div class="ad-pocket" id="k1">Spring sale at the museum shop</div>
    <div id="k2" style="height:200px"></div>
    <div class="ad-nook" id="k3" style="height:100px"><img alt="" width="80" height="80" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80'/>"></div>
    <div class="ads-shelf" id="k4" style="height:100px;background-image:url(data:image/gif;base64,R0lGODlhAQABAAAAACw=)"></div>
    <div id="k5" style="height:400px"><div class="ad-nook" style="height:90px"></div><section hidden>A closed tab with more than twenty letters in it</section></div>
    <div id="k6" style="height:400px"><div class="ad-nook" style="height:90px"></div><img loading="lazy" data-src="/later.png" alt=""></div>
    <div id="k7" style="height:400px"><div class="ad-nook" style="height:90px"></div><p style="opacity:0">This fades in when it is scrolled to</p></div>
    <main id="k8" style="min-height:300px"><div class="ad-nook" style="height:90px"></div></main>`,
  // The box fills after it was closed.
  late: `<div id="gap"><div class="ad-nook" id="fill" style="min-height:250px"></div></div><script>setTimeout(()=>{document.querySelector("#fill").innerHTML="<p>Tickets for the late show are on sale now</p>"},4000)</script>`,
  // No ad in it, so only the person can say that this column is wasted.
  zapped: `<style>.row{display:flex;width:1200px}.c8{flex:0 0 66.67%;max-width:66.67%}.c4{flex:0 0 33.33%}</style>
    <div class="row" id="row"><div class="c8" id="text"><article>${TEXT}</article></div><aside class="c4 rail" id="col"><p>Join our newsletter today</p></aside></div>`,
};

let server: http.Server;
let origin: string;
let ctx: BrowserContext;
let extId: string;
let dir: string;
test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><title>t</title><style>body{margin:0}</style><body>${PAGES[(req.url ?? "").slice(1)] ?? ""}</body>`);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-boxes-"));
  ctx = await chromium.launchPersistentContext(dir, {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    viewport: { width: 1300, height: 900 },
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  extId = new URL(sw.url()).host;
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();
});
test.afterAll(async () => {
  await ctx?.close();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
const open = async (name: string): Promise<Page> => {
  const p = await ctx.newPage();
  await p.goto(origin + name);
  return p;
};
const width = (p: Page, sel: string): Promise<number> => p.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().width));
const tell = async (msg: object): Promise<void> => {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${extId}/sidepanel.html`);
  expect((await p.evaluate((m) => chrome.runtime.sendMessage(m), msg)) as { ok: boolean }).toMatchObject({ ok: true });
  await p.close();
};

for (const [name, before, after] of [["flex", 800, 1190], ["grid", 700, 1000], ["float", 860, 1190]] as const)
  test(`an empty ad column goes and the text uses its room (${name})`, async () => {
    const p = await open(name);
    expect(await width(p, "#text")).toBeGreaterThanOrEqual(before);
    expect(await width(p, "#text")).toBeLessThan(before + 10);
    await expect(p.locator("#col")).toBeHidden();
    await expect.poll(() => width(p, "#text")).toBeGreaterThanOrEqual(after);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (name === "grid") expect(await width(p, "#left")).toBe(160);
    await p.close();
  });

test("a column with something in it stays, only the ad's box goes", async () => {
  const p = await open("mixed");
  await expect(p.locator("#gap")).toBeHidden();
  await expect(p.locator("#col")).toBeVisible();
  expect(await width(p, "#text")).toBe(800);
  await p.close();
});

test("never closes a box that holds something, or one that isn't an ad's", async () => {
  const p = await open("keep");
  await p.waitForTimeout(3500);
  for (const id of ["k1", "k2", "k3", "k4", "k5", "k6", "k7", "k8"]) expect(await p.locator(`#${id}`).evaluate((e) => getComputedStyle(e).display), id).toBe("block");
  await p.close();
});

test("what arrives late brings its box back", async () => {
  const p = await open("late");
  await expect(p.locator("#gap")).toBeHidden();
  await expect(p.getByText("Tickets for the late show")).toBeVisible({ timeout: 8000 });
  await p.waitForTimeout(2500);
  await expect(p.getByText("Tickets for the late show")).toBeVisible();
  await p.close();
});

test("a resize measures again instead of keeping old sizes", async () => {
  const p = await open("grid");
  await expect.poll(() => width(p, "#text")).toBeGreaterThanOrEqual(1000);
  await p.setViewportSize({ width: 1250, height: 900 });
  await expect.poll(() => width(p, "#text")).toBeGreaterThanOrEqual(1000);
  await expect(p.locator("#col")).toBeHidden();
  await p.close();
});

test("the switch leaves the boxes alone; a column the person hid still gives its room", async () => {
  await tell({ type: "setExtras", extras: { cookies: false, clutter: false, boxes: false } });
  const p = await open("flex");
  await p.waitForTimeout(1500);
  await expect(p.locator("#row > #col .ad-slot").first()).toHaveCSS("min-height", "600px");
  expect(await width(p, "#text")).toBe(800);
  await p.close();
  const sw = ctx.serviceWorkers()[0];
  await sw.evaluate(() => chrome.storage.local.set({ zaps: { "127.0.0.1": ["aside.c4.rail"] } }));
  const z = await open("zapped");
  await expect(z.locator("#col")).toBeHidden();
  await expect.poll(() => width(z, "#text")).toBeGreaterThanOrEqual(1190);
  await z.close();
  await sw.evaluate(() => chrome.storage.local.set({ zaps: {} }));
  await tell({ type: "setExtras", extras: { cookies: false, clutter: false, boxes: true } });
});
