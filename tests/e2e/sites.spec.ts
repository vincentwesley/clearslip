// uBlock Origin's lists on sites other than YouTube: page scripts, stand-in files, and the side panel's "Also hide" switches.
// Every page is a stand-in on this PC. The sites are picked from today's lists, so a list update doesn't break the test.
import { test, expect, chromium, type BrowserContext, type Page, type Worker } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { uboText } from "../../scripts/ubo-lists.ts";
import { compileCosmetic } from "../../src/compiler/cosmetic.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");

/** Hosts whose only `set` rule puts one plain value in one plain name, so the page can tell whether the script ran first. */
function setRules(entity: boolean): Rule[] {
  const byHost = new Map<string, [string, string][]>();
  for (const l of uboText("ublock").split("\n")) {
    const m = /^([^#]+)##\+js\((.*)\)$/.exec(l);
    if (!m) continue;
    const set = /^set, ([a-z]\w+), (true|false)$/i.exec(m[2]);
    for (const h of m[1].split(",")) byHost.set(h, [...(byHost.get(h) ?? []), set ? [set[1], set[2]] : ["", ""]]);
  }
  return [...byHost].filter(([h, r]) => r.length === 1 && r[0][0] && h.endsWith(".*") === entity && /^[a-z0-9.]+(\.\*)?$/.test(h)).map(([h, r]) => ({ host: h, name: r[0][0], value: r[0][1] === "true" }));
}
const [plain, second] = setRules(false);
const [entity] = setRules(true);
const cookieBox = compileCosmetic([{ id: "cookies", text: uboText("cookies") }]).generic.find((s) => /^#[A-Za-z]+$/.test(s)) as string;

let server: http.Server;
let port: number;
let ctx: BrowserContext;
let dir: string;
let panel: Page;
/** Milliseconds the server waits before a page: a real site is never instant. */
let wait = 120;

/** The page sets the same name to the opposite value, as a site that has just noticed an ad blocker would. */
const PAGE = (name: string, value: string) => `<!doctype html><title>t</title><body>
<script>window.${name} = ${value}; window.first = window.${name};</script>
<div id="${cookieBox.slice(1)}">We value your privacy</div><p>text</p></body>`;

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/js/fuckadblock.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end("window.fromServer = true;");
    const html = url.pathname === "/frame" ? `<!doctype html><title>f</title><iframe src="${url.searchParams.get("src")}"></iframe>` : PAGE(url.searchParams.get("name") ?? "x", url.searchParams.get("page") ?? "1");
    setTimeout(() => res.writeHead(200, { "content-type": "text/html" }).end(html), wait);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as { port: number }).port;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-sites-"));
  ctx = await chromium.launchPersistentContext(dir, {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, "--host-resolver-rules=MAP * 127.0.0.1"],
  });
  const first = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  await expect.poll(() => first.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();
  panel = await ctx.newPage();
  await panel.goto(`chrome-extension://${new URL(first.url()).host}/sidepanel.html`);
});
test.afterAll(async () => {
  await ctx?.close();
  server?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});
test.beforeEach(() => void (wait = 120));

const worker = async (): Promise<Worker> => ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
type Rule = { host: string; name: string; value: boolean };
const at = (r: Rule, host = r.host) => `http://${host}:${port}/?name=${r.name}&page=${!r.value}`;
const quiet = () => `http://nothing-to-do.example:${port}/?name=x`;
const firstValue = (p: Page) => p.evaluate(() => (window as unknown as { first: unknown }).first);
const registered = async () => (await worker()).evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id).filter((id) => id.startsWith("clearslip-site-")));

test("a page script runs before the page's own code, already on the first visit", async () => {
  const p = await ctx.newPage();
  await p.goto(at(plain));
  expect(await firstValue(p)).toBe(plain.value);
  await p.goto(at(second, `www.${second.host}`)); // a subdomain, and the next site
  expect(await firstValue(p)).toBe(second.value);
  await p.goto(at(plain, "nothing-to-do.example"));
  expect(await firstValue(p)).toBe(!plain.value);
  expect((await registered()).every((id) => !id.includes("nothing-to-do"))).toBe(true);
  await p.close();
});

test("a name.* rule works under an ending nobody listed", async () => {
  const p = await ctx.newPage();
  await p.goto(at(entity, entity.host.replace(/\*$/, "example")));
  expect(await firstValue(p)).toBe(entity.value);
  await p.close();
});

test("a page that answers at once still gets its scripts, late once and in time after that", async () => {
  await panel.evaluate(() => chrome.runtime.sendMessage({ type: "setExtras", extras: { cookies: false, clutter: false } })); // forgets every host
  expect(await registered()).toEqual([]);
  wait = 0;
  const p = await ctx.newPage();
  await p.goto(at(plain));
  await expect.poll(() => p.evaluate((n) => (window as unknown as Record<string, unknown>)[n], plain.name)).toBe(plain.value);
  await p.goto(`${at(plain)}&again`);
  expect(await firstValue(p)).toBe(plain.value);
  await p.close();
});

test("runs in a frame, once, and leaves nothing a page could see", async () => {
  const p = await ctx.newPage();
  await p.goto(`http://outer.example:${port}/frame?src=${encodeURIComponent(at(plain))}`);
  const frame = p.frames()[1];
  await frame.waitForLoadState();
  expect(await frame.evaluate(() => (window as unknown as { first: unknown }).first)).toBe(plain.value);
  expect(await frame.evaluate(() => Object.keys(window).filter((k) => /clearslip|ubo/i.test(k)))).toEqual([]);
  await p.close();
});

test("a paused site gets no page scripts, and gets them again after", async () => {
  const pause = (off: boolean) => panel.evaluate(([host, off]) => chrome.runtime.sendMessage({ type: "setSiteOff", host, off }), [plain.host, off] as const);
  expect(await pause(true)).toMatchObject({ ok: true });
  const p = await ctx.newPage();
  await p.goto(at(plain));
  await p.waitForTimeout(300);
  expect(await firstValue(p)).toBe(!plain.value);
  expect(await p.evaluate((n) => (window as unknown as Record<string, unknown>)[n], plain.name)).toBe(!plain.value);
  expect(await pause(false)).toMatchObject({ ok: true });
  await p.goto(at(plain));
  expect(await firstValue(p)).toBe(plain.value);
  await p.close();
});

test("never keeps more hosts ready than it says", async () => {
  test.setTimeout(120_000);
  wait = 0;
  const p = await ctx.newPage();
  for (const r of setRules(false).slice(0, 45)) await p.goto(at(r)).catch(() => undefined); // a few only answer over https
  await expect.poll(async () => new Set((await registered()).map((id) => id.replace(/^clearslip-site-[A-Z]+-/, ""))).size).toBeLessThanOrEqual(30);
  await p.close();
});

test("a stand-in file answers for an ad-block check", async () => {
  const p = await ctx.newPage();
  await p.goto(quiet());
  const got = await p.evaluate(() => new Promise((done) => {
    const s = document.createElement("script");
    s.src = "/js/fuckadblock.js";
    s.onload = () => done({ fromServer: "fromServer" in window, standIn: typeof (window as unknown as { fuckAdBlock?: unknown }).fuckAdBlock });
    s.onerror = () => done("error");
    document.body.append(s);
  }));
  expect(got).toEqual({ fromServer: false, standIn: "object" });
  await p.close();
});

test("cookie notices: shown until the switch is on, then hidden, and its request rules go with it", async () => {
  const p = await ctx.newPage();
  const box = p.locator(cookieBox);
  const rulesets = async () => (await worker()).evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets());
  await p.goto(quiet());
  await expect(box).toBeVisible();
  expect(await rulesets()).not.toContain("cookies");
  await panel.bringToFront();
  await panel.getByLabel(/Cookie notices/).check();
  await expect(panel.locator("#x-status")).toContainText("Saved");
  expect(await rulesets()).toContain("cookies");
  await p.reload();
  await expect(box).toBeHidden();
  await expect(p.getByText("text", { exact: true })).toBeVisible();
  await panel.reload(); // the switch remembers
  await expect(panel.getByLabel(/Cookie notices/)).toBeChecked();
  await panel.getByLabel(/Cookie notices/).uncheck();
  await expect(panel.locator("#x-status")).toContainText("Saved");
  expect(await rulesets()).not.toContain("cookies");
  await p.reload();
  await expect(box).toBeVisible();
  await p.close();
});

test("Shorts and Premium offers: only with the switch, and not on a paused YouTube", async () => {
  const p = await ctx.newPage();
  await p.route("https://www.youtube.com/**", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><title>yt</title><body><ytd-reel-shelf-renderer>Shorts</ytd-reel-shelf-renderer><ytd-guide-entry-renderer><a title="Shorts">Shorts menu</a></ytd-guide-entry-renderer><ytd-guide-entry-renderer><a title="Home">Home</a></ytd-guide-entry-renderer></body>` }));
  const seen = async () => {
    await p.goto("https://www.youtube.com/");
    return p.evaluate(() => [...document.querySelectorAll("ytd-reel-shelf-renderer, ytd-guide-entry-renderer")].map((e) => getComputedStyle(e).display !== "none"));
  };
  expect(await seen()).toEqual([true, true, true]);
  await panel.bringToFront();
  await panel.getByLabel(/Shorts and Premium/).check();
  await expect(panel.locator("#x-status")).toContainText("Saved");
  expect(await seen()).toEqual([false, false, true]);
  await panel.evaluate(() => chrome.runtime.sendMessage({ type: "setSiteOff", host: "www.youtube.com", off: true }));
  expect(await seen()).toEqual([true, true, true]);
  await panel.evaluate(() => chrome.runtime.sendMessage({ type: "setSiteOff", host: "www.youtube.com", off: false }));
  await panel.getByLabel(/Shorts and Premium/).uncheck();
  await expect.poll(seen).toEqual([true, true, true]);
  await p.close();
});
