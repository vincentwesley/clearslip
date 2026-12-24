// Nothing of Clearslip's own is there for a page to look for: no global, no message, no element, no name in an error,
// and no address of its files. Compares the same page with and without Clearslip.
import { test, expect, chromium, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dist = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), "dist");
const WALL = JSON.stringify({ playabilityStatus: { status: "ERROR", errorScreen: { enforcementMessageViewModel: {} } }, adPlacements: [{}] });
const PAGE = `<!doctype html><title>t</title><body><p>hello</p><script>
window.heard = [];
addEventListener("message", (e) => heard.push(String(e.data)));
var ytInitialPlayerResponse = ${WALL};
var ytInitialData = { contents: [] }; // like every YouTube page, which always defines both
</script></body>`;
const SITES = ["https://www.youtube.com/watch?v=x", "https://plain.example/"];

async function open(withClearslip: boolean): Promise<{ ctx: BrowserContext; dir: string; id?: string }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-unseen-"));
  const ctx = await chromium.launchPersistentContext(dir, {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    args: withClearslip ? [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`] : [],
  });
  await ctx.route(/^https:\/\/(www\.youtube\.com|plain\.example)\//, (r) => r.fulfill({ contentType: "text/html", body: PAGE }));
  if (!withClearslip) return { ctx, dir };
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  await expect.poll(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length), { timeout: 60000 }).toBe(3);
  return { ctx, dir, id: new URL(sw.url()).host };
}

/** Everything a page can cheaply list about itself. */
async function look(page: Page) {
  await page.waitForTimeout(1500); // longer than the script's one-second check of the player
  return page.evaluate(async () => {
    const stacks: string[] = [];
    const keep = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        stacks.push(String((e as Error).stack));
      }
    };
    // The page's own code running inside each hooked function, and errors thrown by them.
    keep(() => JSON.parse("{"));
    keep(() => JSON.parse('{"a":1}', () => { throw new Error("inside"); }));
    keep(() => JSON.stringify({ toJSON() { throw new Error("inside"); } }));
    keep(() => Object.defineProperty(1 as never, "a", {}));
    keep(() => Function.prototype.toString.call(1));
    await new Promise<void>((done) => setTimeout(() => { stacks.push(String(new Error("timer").stack)); done(); }, 1));
    return {
      globals: Object.getOwnPropertyNames(window).sort(),
      docKeys: Object.getOwnPropertyNames(document).sort(),
      html: document.documentElement.outerHTML,
      sheets: document.styleSheets.length + document.adoptedStyleSheets.length,
      heard: (window as unknown as { heard: string[] }).heard,
      stacks,
    };
  });
}

for (const engine of ["ubo", "own"]) test(`a page sees nothing of Clearslip's own (YouTube engine: ${engine})`, async () => {
  const plain = await open(false);
  const ours = await open(true);
  try {
    const panel = await ours.ctx.newPage();
    await panel.goto(`chrome-extension://${ours.id}/sidepanel.html`);
    expect(await panel.evaluate((e) => chrome.runtime.sendMessage({ type: "setYoutube", choice: { engine: e } }), engine)).toMatchObject({ ok: true });
    await panel.close();
    for (const url of SITES) {
      const a = await plain.ctx.newPage();
      const b = await ours.ctx.newPage();
      await a.goto(url);
      await b.goto(url);
      const without = await look(a);
      const with_ = await look(b);
      // uBlock Origin's own rule on `playerResponse` leaves that (empty) name behind on YouTube, for everyone who uses it.
      if (engine === "ubo" && url.includes("youtube")) with_.globals = with_.globals.filter((g) => g !== "playerResponse");
      for (const k of ["globals", "docKeys", "html", "sheets", "heard"] as const) expect(with_[k], `${url} ${k}`).toEqual(without[k]);
      expect(with_.heard).toEqual([]);
      const all = with_.stacks.join("\n");
      expect(all, url).not.toMatch(/clearslip|chrome-extension:/i);
      expect(all, url).not.toContain(ours.id as string);
      // Its files can't be fetched by name either.
      const got = await b.evaluate(
        (id) => Promise.all(["manifest.json", "surrogates/noop.js", "surrogates/1x1.gif", "popup.html", "build.json", "ubo/page.js"].map((f) => fetch(`chrome-extension://${id}/${f}`).then((r) => r.ok, () => false))),
        ours.id as string,
      );
      expect(got).toEqual([false, false, false, false, false, false]);
      await a.close();
      await b.close();
    }
  } finally {
    for (const x of [plain, ours]) {
      await x.ctx.close();
      fs.rmSync(x.dir, { recursive: true, force: true });
    }
  }
});

// Chrome makes the id from the folder Clearslip is in, so it is different on every PC: a site that could read it would know the
// person again anywhere, with every cookie cleared.
test("no answer to a blocked request gives away Clearslip's id", async () => {
  const { ctx, dir, id } = await open(true);
  try {
    const page = await ctx.newPage();
    await page.goto("https://plain.example/");
    const got = await page.evaluate(async () => {
      const out: string[] = [];
      for (const mode of ["cors", "no-cors"] as const) {
        const r = await fetch("https://ads.doubleclick.net/x", { mode });
        out.push(`fetch ${r.url} ${await r.text()}`);
      }
      const x = new XMLHttpRequest();
      x.open("GET", "https://ads.doubleclick.net/x");
      await new Promise((done) => ((x.onloadend = done), x.send()));
      out.push(`xhr ${x.responseURL}`);
      await import("https://www.googletagservices.com/tag/js/gpt.js" as string); // a module knows its own real address
      type Tag = { googletag: { cmd: { push(f: () => void): void } } };
      (window as unknown as Tag).googletag.cmd.push(() => void out.push(`module ${new Error("here").stack}`));
      return out;
    });
    expect(got.map((l) => l.split(" ")[0])).toEqual(["fetch", "fetch", "xhr", "module"]);
    expect(got.join("\n")).not.toContain(id as string);
    expect(got.join("\n")).not.toContain("chrome-extension:");
    // Nor can Clearslip's own small script in a page read what the person paused or hid.
    const saved = await ctx.serviceWorkers()[0].evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "https://plain.example/*" });
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id as number }, func: () => chrome.storage.local.get(null).then(() => "read it", () => "refused") });
      return r.result;
    });
    expect(saved).toBe("refused");
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
