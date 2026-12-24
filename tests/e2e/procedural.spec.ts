import { test, expect, chromium, type BrowserContext } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compileCosmetic } from "../../src/compiler/cosmetic.ts";
import type { PRule, Procedural } from "../../src/compiler/procedural";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");

// A fixed fake host (never HSTS-preloaded) with fixture rules; the worker's fetch of the compiled file is overridden.
const host = "procedural-test.invalid";
const needle = "SPONSORED-PT";
// uBlock Origin's own steps, one per box, from the filter text to the page. Each box says what should become of it.
const ubo = "ubo-steps.invalid";
const STEPS: [rule: string, html: string][] = [
  [".t1:has-text(/^Ad$/)", `<p class="t1" data-w="none">Ad</p><p class="t1" data-w="block">Add</p>`],
  [".t2 > b:upward(1)", `<div class="t2" data-w="none"><b>x</b></div>`],
  [".t3 b:upward(section)", `<section data-w="none"><div class="t3"><b>x</b></div></section>`],
  [".t4:has-text(Ad) + p", `<p class="t4" data-w="block">Ad</p><p data-w="none">next</p><p data-w="block">after</p>`],
  [".t5:has-text(Ad) > i", `<div class="t5" data-w="block">Ad <i data-w="none">x</i></div>`],
  [".t6:not(:has-text(keep))", `<p class="t6" data-w="block">keep</p><p class="t6" data-w="none">drop</p>`],
  [".t7:matches-css(position: fixed)", `<p class="t7" data-w="none" style="position:fixed">x</p><p class="t7" data-w="block">y</p>`],
  ['.t8:matches-attr("data-x"="/^ad/")', `<p class="t8" data-x="ad1" data-w="none">x</p><p class="t8" data-x="b" data-w="block">y</p>`],
  [".t9:min-text-length(5)", `<p class="t9" data-w="none">12345</p><p class="t9" data-w="block">1234</p>`],
  [":xpath(//p[@class='t10' and text()='Ad'])", `<p class="t10" data-w="none">Ad</p><p class="t10" data-w="block">no</p>`],
  [":matches-path(/steps) .t11", `<p class="t11" data-w="none">here</p>`],
  [":matches-path(/elsewhere) .t12", `<p class="t12" data-w="block">not here</p>`],
  [".t13:has-text(Ad):remove()", `<p class="t13" data-w="gone">Ad</p>`],
  [".t14:style(display: inline !important)", `<p class="t14" data-w="inline">x</p>`],
  [".t15:has-text(x):style(display: flex !important)", `<p class="t15" data-w="flex">x</p>`],
  [".t16:remove-attr(hidden)", `<p class="t16" data-w="block" hidden>x</p>`],
  [".t17:remove-class(locked)", `<p class="t17 locked" data-w="block">x</p>`],
  [".t18:has(> b:has-text(Ad))", `<p class="t18" data-w="none"><b>Ad</b></p><p class="t18" data-w="block"><i><b>Ad</b></i></p>`],
  [".t19, .t20:has-text(Ad)", `<p class="t19" data-w="none">x</p><p class="t20" data-w="none">Ad</p><p class="t20" data-w="block">x</p>`],
  [".t21 .m:others()", `<div class="t21" data-w="block"><p data-w="none">side</p><p class="m" data-w="block">main</p></div>`],
];
const compiled = compileCosmetic([{ id: "ublock", text: STEPS.slice(0, -1).map(([r]) => `${ubo}##${r}`).concat(`others.invalid##${STEPS.at(-1)?.[0]}`).join("\n") }]);
const fixture: Procedural = { hide: { ...compiled.procedural.hide, [host]: [{ k: "div.pt:has-text(" + needle + ")", c: "div.pt", o: [["t", needle]] } as PRule] }, unhide: {} };
const element = (text: string) => `<div class="pt" data-t="${text === needle ? "match" : "other"}">${text}</div>`;

let server: http.Server;
let port: number;
let ctx: BrowserContext;
let dir: string;

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    if (req.url?.startsWith("/steps")) return void res.end(`<!doctype html><title>t</title><style>.locked{display:none}</style><body>${STEPS.map(([, h]) => h).join("\n")}</body>`);
    if (req.url?.startsWith("/others")) return void res.end(`<!doctype html><title>t</title><body><p data-w="none">outside</p>${STEPS.at(-1)?.[1]}</body>`);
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
      String(input instanceof Request ? input.url : input).endsWith("rulesets/cosmetic-procedural.json") ? Promise.resolve(Response.json(fx[0]))
      : String(input instanceof Request ? input.url : input).endsWith("rulesets/cosmetic-specific.json") ? Promise.resolve(Response.json(fx[1])) : real(input, init);
  }, [fixture, compiled.specific] as const);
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

const wrong = (p: import("@playwright/test").Page) =>
  p.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-w]")].filter((e) => getComputedStyle(e).display !== e.dataset.w).map((e) => e.outerHTML));

test("uBlock Origin's own steps do what they say, each on its own box", async () => {
  expect(compiled.report.skipped).toEqual({});
  await seedRules();
  const page = await ctx.newPage();
  await page.goto(`http://${ubo}:${port}/steps`);
  // the last box belongs to the next page
  await expect.poll(async () => (await wrong(page)).filter((h) => !/side/.test(h))).toEqual([]);
  // The same page moves on to another path without loading again: what only that path hid comes back.
  await page.evaluate(() => { history.pushState({}, "", "/elsewhere"); document.body.append("moved"); });
  await expect(page.locator(".t11")).toBeVisible();
  await expect(page.locator(".t12")).toBeHidden();
  await page.goto(`http://others.invalid:${port}/others`);
  await expect.poll(() => wrong(page)).toEqual([]);
  await page.close();
});
