// Pages Chrome loads ahead of a click (search results and links it expects you to open). Playwright switches that off in every tab it
// controls, so this starts Chrome itself and looks at the pages only through Clearslip's own worker.
import { chromium, expect, test } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

const [A, B] = ["one.clearslip.localhost", "two.clearslip.localhost"]; // two sites, close enough for Chrome to load one ahead from the other
let server: http.Server;
let port: number;
let chrome_: ChildProcess;
let dir: string;
let worker: (js: string) => Promise<unknown>;

test.beforeAll(async () => {
  server = http.createServer((q, a) => {
    a.setHeader("content-type", "text/html");
    a.setHeader("supports-loading-mode", "credentialed-prerender");
    const rules = q.headers.host?.startsWith("one") ? `<script type="speculationrules">{"prerender":[{"urls":["http://${B}:${port}/"],"eagerness":"immediate"}]}</script>` : "";
    a.end(`<!doctype html><title>${q.headers.host}</title>${rules}<a id="go" href="http://${B}:${port}/">go</a><p id="theirs">one</p><p id="mine">two</p>
      <div class="ad-nook" id="gap" style="width:300px;height:250px;background:#ccc"></div><script src="https://securepubads.g.doubleclick.net/ahead.js"></script>`);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  port = (server.address() as AddressInfo).port;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-ahead-"));
  const dist = path.resolve("dist");
  chrome_ = spawn(chromium.executablePath(), ["--headless=new", "--no-sandbox", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--disable-features=DisableLoadExtensionCommandLineSwitch", `--disable-extensions-except=${dist}`, `--load-extension=${dist}`, "about:blank"], { stdio: "ignore" });
  const portFile = path.join(dir, "DevToolsActivePort");
  await expect.poll(() => fs.existsSync(portFile), { timeout: 20_000 }).toBe(true);
  const debug = fs.readFileSync(portFile, "utf8").split("\n")[0];
  const id = async (): Promise<string | undefined> => {
    for (const t of (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()) as { type: string; url: string; webSocketDebuggerUrl: string }[]) {
      if (t.type !== "service_worker") continue;
      const run = await connect(t.webSocketDebuggerUrl);
      if ((await run("chrome.runtime.getManifest().name")) === "Clearslip") return t.webSocketDebuggerUrl;
    }
    return undefined;
  };
  let address: string | undefined;
  await expect.poll(async () => (address = await id()), { timeout: 20_000 }).toBeTruthy();
  worker = await connect(address as string);
  await expect.poll(() => worker("chrome.storage.local.get('mode').then((s) => s.mode)")).toBeTruthy();
});
test.afterAll(() => {
  chrome_?.kill();
  server?.close();
});

async function connect(url: string): Promise<(js: string) => Promise<unknown>> {
  const ws = new WebSocket(url);
  await new Promise((done) => (ws.onopen = done));
  let n = 0;
  const waiting = new Map<number, (v: unknown) => void>();
  ws.onmessage = (e) => {
    const d = JSON.parse(String(e.data)) as { id?: number; result?: { result?: { value?: unknown }; exceptionDetails?: unknown } };
    if (d.id) waiting.get(d.id)?.(d.result?.result?.value);
  };
  return (expression) =>
    new Promise((done) => {
      waiting.set(++n, done);
      ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
    });
}
const inPage = (tab: unknown, js: string) =>
  worker(`chrome.scripting.executeScript({ target: { tabId: ${tab} }, func: () => { const shown = (id) => getComputedStyle(document.getElementById(id)).display !== "none"; return ${js}; } }).then((r) => r[0].result, () => null)`);

test("a page loaded ahead of a click is treated as its own site, and is tidied and counted once it is open", async () => {
  await worker(`chrome.storage.local.set({ zaps: { "${A}": ["#theirs"], "${B}": ["#mine"] } })`);
  const tab = await worker(`chrome.tabs.query({}).then((t) => chrome.tabs.update(t[0].id, { url: "http://${A}:${port}/" })).then((t) => t.id)`);
  await expect.poll(() => inPage(tab, "document.title")).toBe(`${A}:${port}`);
  await expect.poll(() => inPage(tab, "[shown('theirs'), shown('mine')]")).toEqual([false, true]);
  await new Promise((done) => setTimeout(done, 2500)); // Chrome loads the other page meanwhile
  const receipt = () => worker(`chrome.storage.session.get("receipts").then((s) => { const r = s.receipts?.[${tab}]; return r && [r.site, r.blocked]; })`);
  expect(await receipt()).toEqual([A, 1]); // the page loaded ahead is not counted here

  await inPage(tab, "document.getElementById('go').click()");
  await expect.poll(() => inPage(tab, "document.title")).toBe(`${B}:${port}`);
  expect(await inPage(tab, "performance.getEntriesByType('navigation')[0].activationStart > 0"), "Chrome loaded it ahead").toBe(true);
  expect(await inPage(tab, "[shown('theirs'), shown('mine')]")).toEqual([true, false]);
  await expect.poll(() => inPage(tab, "shown('gap')"), { timeout: 10_000 }).toBe(false);
  await expect.poll(receipt).toEqual([B, 1]);
});
