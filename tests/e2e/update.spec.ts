// What `update.cmd` does on Vin's PC: a new build lands in the folder Chrome has loaded, while Chrome runs. Everything saved by the
// version before must still be there and in force. `npm run test:upgrade` makes the old builds; without them this is skipped.
import { test, expect, chromium, type Worker } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { putInPlace } from "../../scripts/put-in-place.mjs";

const dist = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), "dist");
const SAVED = {
  off: ["paused.example"],
  zaps: { "news.example": ["div.promo", "#side > .box"] },
  youtube: { engine: "own", askAgain: false },
  extras: { cookies: true, clutter: true, boxes: false },
};

// 1.4.0 can't notice new files yet, so there it takes one press on the reload arrow (update.cmd says so).
for (const [name, keys, arrow] of [["v2.4.0", ["off", "zaps", "youtube", "extras"], false], ["v1.4.0", ["off", "zaps"], true]] as const)
  test(`from ${name}: new files in the folder, everything saved is kept`, async () => {
    const old = path.join(os.tmpdir(), "clearslip-upgrade", `${name}-dist`);
    test.skip(!fs.existsSync(path.join(old, "manifest.json")), "needs the old build (npm run test:upgrade)");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-update-"));
    const ext = path.join(tmp, "clearslip", "dist");
    fs.cpSync(old, ext, { recursive: true });
    fs.cpSync(dist, path.join(tmp, "clearslip", "dist-next"), { recursive: true });
    const ctx = await chromium.launchPersistentContext(path.join(tmp, "profile"), {
      channel: process.env.E2E_CHANNEL ?? "chromium",
      args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
    });
    try {
      const first = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
      const id = new URL(first.url()).host;
      await expect.poll(() => first.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();
      const saved = Object.fromEntries(keys.map((k) => [k, SAVED[k]]));
      const page = await ctx.newPage();
      await page.goto(`chrome-extension://${id}/popup.html?url=chrome://newtab`);
      await page.evaluate(() => chrome.runtime.sendMessage({ type: "setSiteOff", host: "paused.example", off: true }));
      await first.evaluate((v) => chrome.storage.local.set(v), saved);
      const was = await first.evaluate(() => chrome.runtime.getManifest().version);
      expect(`v${was}`).toBe(name);
      await page.goto("chrome://extensions");
      await page.evaluate(() => (chrome as unknown as { developerPrivate: { updateProfileConfiguration(c: object): Promise<void> } }).developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));

      putInPlace(path.join(tmp, "clearslip", "dist-next"), ext);
      if (arrow) await page.evaluate((i) => (chrome as unknown as { developerPrivate: { reload(id: string, o: object): Promise<void> } }).developerPrivate.reload(i, { failQuietly: false }), id);

      const now = JSON.parse(fs.readFileSync(path.join(dist, "manifest.json"), "utf8")).version;
      const ask = async <T>(f: () => Promise<T>): Promise<T | undefined> => {
        const sw: Worker | undefined = ctx.serviceWorkers().at(-1);
        return sw?.evaluate(f).catch(() => undefined);
      };
      // A tab opening wakes the worker, which is when it looks at the folder.
      await expect.poll(async () => {
        const t = await ctx.newPage();
        await t.goto("about:blank");
        await t.close();
        return ask(async () => chrome.runtime.getManifest().version);
      }, { timeout: 60000, intervals: [1000] }).toBe(now);
      await expect.poll(() => ask(async () => chrome.declarativeNetRequest.getDynamicRules().then((r) => r.flatMap((x) => x.condition.requestDomains ?? [])))).toEqual(["paused.example"]);
      expect(new URL(ctx.serviceWorkers().at(-1)!.url()).host).toBe(id);
      expect(await ask(async () => chrome.storage.local.get(["off", "zaps", "youtube", "extras"]))).toMatchObject(saved);
    } finally {
      await ctx.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
