import { test, expect, chromium, type BrowserContext } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PRule, Procedural } from "../../src/compiler/procedural";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");

// A fixed fake host (never HSTS-preloaded) with fixture rules; the worker's fetch of the compiled file is overridden.
const host = "procedural-test.invalid";
const needle = "SPONSORED-PT";
const fixture: Procedural = { hide: { [host]: [{ k: "div.pt:has-text(" + needle + ")", c: "div.pt", o: [["t", needle]] } as PRule] }, unhide: {} };
const element = (text: string) => `<div class="pt" data-t="${text === needle ? "match" : "other"}">${text}</div>`;

let server: http.Server;
let port: number;
let ctx: BrowserContext;
let dir: string;

test.beforeAll(async () => {
  server = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    // The second element has the same prefix but no matching text; the third is added later (MutationObserver).
    res.end(`<!doctype html><title>t</title><body>${element(needle)}${element("x")}<script>setTimeout(()=>document.body.insertAdjacentHTML("beforeend",${JSON.stringify(element(needle))}),300)</script></body>`);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as { port: number }).port;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-proc-"));
  ctx = await chromium.launchPersistentContext(dir, {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, `--host-resolver-rules=MAP * 127.0.0.1`],
  });
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();
});
test.afterAll(async () => {
  await ctx?.close();
  server?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

// Idempotent; the worker may have restarted (fresh state), so call before every navigation.
async function seedRules(): Promise<void> {
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate((fx) => {
    const g = globalThis as { __pt?: boolean };
    if (g.__pt) return;
    g.__pt = true;
    const real = globalThis.fetch.bind(globalThis);
    globalThis.fetch = (input, init) =>
      String(input instanceof Request ? input.url : input).endsWith("rulesets/cosmetic-procedural.json") ? Promise.resolve(Response.json(fx)) : real(input, init);
  }, fixture);
}

const states = (p: import("@playwright/test").Page) =>
  p.evaluate(() => [...document.querySelectorAll("[data-t]")].map((e) => [(e as HTMLElement).dataset.t, getComputedStyle(e).display]));

test("text-matching rule hides only matching elements, including ones added later; pause stops it", async () => {
  await seedRules();
  const page = await ctx.newPage();
  await page.goto(`http://${host}:${port}/`);
  await expect.poll(async () => (await states(page)).filter(([t, d]) => t === "match" && d === "none").length).toBe(2);
  expect((await states(page)).find(([t]) => t === "other")![1]).not.toBe("none");

  const sw = ctx.serviceWorkers()[0];
  const ext = await ctx.newPage();
  const setOff = async (off: boolean) => {
    await ext.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html?url=chrome://newtab`);
    await ext.evaluate(([h, o]) => chrome.runtime.sendMessage({ type: "setSiteOff", host: h, off: o }), [host, off] as const);
  };
  await setOff(true);
  try {
    await seedRules();
    await page.reload();
    await page.waitForTimeout(1500);
    expect((await states(page)).every(([, d]) => d !== "none")).toBe(true);
  } finally {
    await setOff(false);
  }
  await ext.close();
  await page.close();
});

test("a host with no rules gets no procedural script (no style attribute written)", async () => {
  await seedRules();
  const page = await ctx.newPage();
  await page.goto(`http://no-rules-here.invalid:${port}/`);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.querySelectorAll("[style]").length)).toBe(0);
  await page.close();
});
