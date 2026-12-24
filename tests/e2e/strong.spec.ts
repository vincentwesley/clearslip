// Strong mode in a real Chromium: `npm run build:e2e -- --strong`, then this spec. Skipped on the ordinary build, which
// doesn't have it. A local HTTPS server stands in for www.youtube.com (its key is made for the run and thrown away).
import { test, expect, chromium, type BrowserContext, type Page, type Worker } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../dist");
const strong = fs.existsSync(path.join(dist, "manifest.json")) && JSON.parse(fs.readFileSync(path.join(dist, "manifest.json"), "utf8")).permissions.includes("debugger");
test.skip(!strong, "needs a build made with --strong");

const PLAYER = JSON.stringify({ videoDetails: { videoId: "x", title: "Ünïcode ✓ 日本" }, playabilityStatus: { status: "OK" }, adPlacements: [{}], adSlots: [{}] });
// The page checks its own text, which no script in the page can clean: only Strong mode can.
const PAGE = `<!doctype html><meta charset="utf-8"><title>yt</title><body><script id="d">var ytInitialPlayerResponse = ${PLAYER};</script><script>
window.raw = document.getElementById("d").textContent;
const x = new XMLHttpRequest(); x.open("GET", "/youtubei/v1/player?a=1"); x.responseType = "arraybuffer";
x.onload = () => (window.kept = x.getResponseHeader("x-kept"), window.call = new TextDecoder().decode(x.response)); x.send();
</script></body>`;

let server: https.Server;
let ctx: BrowserContext;
let sw: Worker;
let dir: string;
test.beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-strong-"));
  const [key, cert] = [path.join(dir, "k.pem"), path.join(dir, "c.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=www.youtube.com", "-keyout", key, "-out", cert], { stdio: "ignore" });
  server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
    const json = req.url?.startsWith("/youtubei/");
    res.writeHead(200, { "content-type": json ? "application/json; charset=UTF-8" : "text/html; charset=utf-8", "x-kept": "1" });
    res.end(json ? PLAYER : PAGE);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  ctx = await chromium.launchPersistentContext(path.join(dir, "profile"), {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    ignoreHTTPSErrors: true,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, "--ignore-certificate-errors", `--host-resolver-rules=MAP www.youtube.com:443 127.0.0.1:${port}, MAP plain.example:443 127.0.0.1:${port}`],
  });
  sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();
});
test.afterAll(async () => {
  await ctx?.close();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const set = (on: boolean) => sw.evaluate((v) => chrome.storage.local.set({ strong: v }), on);
const look = async (page: Page) => {
  await page.waitForFunction(() => (window as unknown as { call?: string }).call !== undefined);
  return page.evaluate(() => ({ raw: (window as unknown as { raw: string }).raw, call: (window as unknown as { call: string }).call }));
};

test("off until switched on; then YouTube's own text arrives without ads, on YouTube alone", async () => {
  const page = await ctx.newPage();
  await page.goto("https://www.youtube.com/watch?v=x");
  expect((await look(page)).raw).toContain("adPlacements");

  const panel = await ctx.newPage();
  await panel.goto(`chrome-extension://${new URL(sw.url()).host}/sidepanel.html`);
  await panel.getByRole("checkbox", { name: "Strong mode (experiment)" }).check();
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.session.get("strongTabs")).strongTabs)).toHaveLength(1);
  await page.reload();
  const got = await look(page);
  for (const t of [got.raw, got.call]) {
    expect(t).not.toMatch(/adPlacements|adSlots/);
    expect(t).toContain("Ünïcode ✓ 日本");
  }
  // The header around it came through, and another site is left alone.
  expect(await page.evaluate(() => (window as unknown as { kept: string }).kept)).toBe("1");
  await page.goto("https://plain.example/");
  expect((await look(page)).raw).toContain("adPlacements");
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.session.get("strongTabs")).strongTabs)).toEqual([]);

  // Pausing YouTube, then switching it off, lets go at once.
  const count = () => sw.evaluate(async () => ((await chrome.storage.session.get("strongTabs")).strongTabs as number[]).length);
  await page.goto("https://www.youtube.com/watch?v=x");
  await expect.poll(count).toBe(1);
  const pause = (off: boolean) => panel.evaluate((o) => chrome.runtime.sendMessage({ type: "setSiteOff", host: "www.youtube.com", off: o }), off);
  await pause(true);
  await expect.poll(count).toBe(0);
  await page.reload();
  expect((await look(page)).raw).toContain("adPlacements");
  await pause(false);
  await expect.poll(count).toBe(1);
  await set(false);
  await expect.poll(count).toBe(0);
  await page.reload();
  expect((await look(page)).raw).toContain("adPlacements");
  await page.close();
  await panel.close();
});
