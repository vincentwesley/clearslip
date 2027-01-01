// Settings survive a move to another folder (Chrome gives an unpacked extension new, empty storage there): export in one
// profile, import in another. And when newer files land in the folder, Clearslip switches to them by itself, settings intact.
import { test, expect, chromium, type BrowserContext, type Worker } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dist = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), "dist");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-settings-"));
test.afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

interface Run { ctx: BrowserContext; sw: () => Promise<Worker>; id: string }
async function launch(name: string, ext: string): Promise<Run> {
  const ctx = await chromium.launchPersistentContext(path.join(tmp, name), {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  const first = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  const sw = async () => ctx.serviceWorkers().at(-1) ?? (await ctx.waitForEvent("serviceworker"));
  await expect.poll(() => first.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();
  return { ctx, sw, id: new URL(first.url()).host };
}
/** As on a person's PC: Chrome turns unpacked extensions off (also on a reload) while Developer mode is off. */
async function developerMode(r: Run): Promise<void> {
  const p = await r.ctx.newPage();
  await p.goto("chrome://extensions");
  await p.evaluate(() => (chrome as unknown as { developerPrivate: { updateProfileConfiguration(c: object): Promise<void> } }).developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
  await p.close();
}
async function panel(r: Run) {
  const p = await r.ctx.newPage();
  await p.goto(`chrome-extension://${r.id}/sidepanel.html`);
  return p;
}
const stored = async (r: Run) => (await r.sw()).evaluate(async () => {
  const { off, zaps } = await chrome.storage.local.get(["off", "zaps"]);
  return { off, zaps };
});
const copyDist = (name: string) => {
  const to = path.join(tmp, name);
  fs.cpSync(dist, to, { recursive: true });
  return to;
};

test("export here, import there: paused sites and hidden items arrive and work, and nothing already there is lost", async () => {
  const from = await launch("a", copyDist("folder-a"));
  const p = await panel(from);
  await p.evaluate(() => chrome.runtime.sendMessage({ type: "setSiteOff", host: "paused.example", off: true }));
  await (await from.sw()).evaluate(() => chrome.storage.local.set({ zaps: { "news.example": ["div.promo"] } }));
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Export settings" }).click()]);
  expect(dl.suggestedFilename()).toBe("clearslip-settings.json");
  const file = path.join(tmp, "clearslip-settings.json");
  await dl.saveAs(file);
  await expect(p.locator("#s-status")).toContainText("1 paused site, 1 hidden item");
  await from.ctx.close();

  const to = await launch("b", copyDist("folder b with spaces"));
  expect(to.id).not.toBe(from.id); // another folder: a new id with empty storage
  const q = await panel(to);
  await q.evaluate(() => chrome.runtime.sendMessage({ type: "setSiteOff", host: "mine.example", off: true }));
  const junk = path.join(tmp, "junk.json");
  fs.writeFileSync(junk, "{}");
  await q.locator("#s-file").setInputFiles(junk);
  await expect(q.locator("#s-status")).toContainText("not a Clearslip settings file");
  await q.locator("#s-file").setInputFiles(file);
  await expect(q.locator("#s-status")).toContainText("Added 1 paused site and 1 hidden item");
  expect(await stored(to)).toEqual({ off: ["mine.example", "paused.example"], zaps: { "news.example": ["div.promo"] } });
  const rules = await (await to.sw()).evaluate(() => chrome.declarativeNetRequest.getDynamicRules());
  expect(rules.flatMap((r) => r.condition.requestDomains ?? [])).toEqual(["mine.example", "paused.example"]); // in force, not only saved
  await q.locator("#s-file").setInputFiles(file); // twice is harmless
  await expect(q.locator("#s-status")).toContainText("Added 0 paused sites and 0 hidden items");
  await to.ctx.close();
});

test("newer files in the folder: Clearslip switches over by itself, once, with the settings kept", async () => {
  const ext = copyDist("folder-c");
  const r = await launch("c", ext);
  await developerMode(r);
  const p = await panel(r);
  await p.evaluate(() => chrome.runtime.sendMessage({ type: "setSiteOff", host: "paused.example", off: true }));
  await p.close();
  const before = await stored(r);

  // What the updater does: new files in place, build.json last.
  const { build } = JSON.parse(fs.readFileSync(path.join(ext, "build.json"), "utf8"));
  const next = "feedfacef00d";
  const worker = path.join(ext, "background.js");
  const code = fs.readFileSync(worker, "utf8");
  expect(code.split(build)).toHaveLength(2);
  fs.writeFileSync(worker, code.replace(build, next));
  const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
  fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify({ ...manifest, version: "99.0.0" }));

  const version = async () => (await r.sw()).evaluate(() => chrome.runtime.getManifest().version).catch(() => undefined);
  const nudge = async () => {
    const t = await r.ctx.newPage(); // any page load wakes the worker
    await t.goto("data:text/html,x").catch(() => undefined);
    await t.close();
  };
  await nudge();
  await new Promise((d) => setTimeout(d, 1500));
  expect(await version()).toBe(manifest.version); // not before build.json says the copy is complete

  fs.writeFileSync(path.join(ext, "build.json"), JSON.stringify({ version: "99.0.0", build: next }));
  await expect.poll(async () => { await nudge(); return version(); }, { timeout: 30000, intervals: [1000] }).toBe("99.0.0");
  expect(await stored(r)).toEqual(before);
  await expect.poll(async () => (await (await r.sw()).evaluate(() => chrome.scripting.getRegisteredContentScripts())).length).toBe(3);
  expect(await (await r.sw()).evaluate(() => chrome.declarativeNetRequest.getDynamicRules())).toHaveLength(2);

  // Files that claim yet another build but whose worker never changes: one try, then it stays put.
  fs.writeFileSync(path.join(ext, "build.json"), JSON.stringify({ version: "99.0.0", build: "0000deadbeef" }));
  let restarts = 0;
  r.ctx.on("serviceworker", () => restarts++);
  for (let i = 0; i < 6; i++) {
    await nudge();
    await new Promise((d) => setTimeout(d, 1000));
  }
  expect(restarts).toBe(1);
  await r.ctx.close();
});
