// Real-YouTube check of src/youtube.ts (live network, headless, local only). Run with `npm run test:yt`.
// Skips (not fails) when YouTube serves a captcha / bot check / sign-in wall.
import { test, expect, chromium, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");
const shots = path.join(root, ".bench/yt-shots"); // gitignored, outside test-results
fs.mkdirSync(shots, { recursive: true });

const VIDEOS = ["dQw4w9WgXcQ", "kJQP7kiw5Fk", "9bZkp7q19f0"];
const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`;

async function launch(withExt: boolean): Promise<{ ctx: BrowserContext; cleanup: () => void }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-yt-"));
  const args = [...(withExt ? [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`] : []), "--mute-audio", "--autoplay-policy=no-user-gesture-required"];
  const ctx = await chromium.launchPersistentContext(dir, { channel: process.env.E2E_CHANNEL ?? "chromium", args, viewport: { width: 1280, height: 800 }, locale: "en-US" });
  if (withExt) {
    const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
    await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get("mode")).mode), { timeout: 60000 }).toBeTruthy();
    await new Promise((r) => setTimeout(r, 1500)); // registerContentScripts is async
  }
  return { ctx, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** Clears consent; returns a skip reason when blocked by captcha/sign-in. */
async function settle(page: Page): Promise<string | null> {
  for (let i = 0; i < 3; i++) {
    const btn = page.locator('button:has-text("Accept all"), button:has-text("Reject all"), form[action*="consent"] button').first();
    if (await btn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForLoadState("domcontentloaded").catch(() => {});
    }
  }
  const url = page.url();
  if (/google\.com\/sorry|accounts\.google\.com/.test(url)) return `redirected to ${url.slice(0, 60)}`;
  const body = (await page.evaluate(() => document.body?.innerText.slice(0, 3000) ?? "").catch(() => "")).toLowerCase();
  if (/not a bot|unusual traffic|captcha|sign in to confirm/.test(body)) return "bot check / sign-in wall";
  return null;
}

async function goto(page: Page, url: string): Promise<string | null> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  return settle(page);
}

const enforcement = () => {
  if (document.querySelector("ytd-enforcement-message-view-model")) return "enforcement element";
  const t = (document.body?.innerText ?? "").toLowerCase();
  return t.includes("ad blockers are not allowed") || t.includes("ad blockers violate") ? "enforcement text" : "";
};

interface Watch { adShowing: boolean; enforcement: string; t1: number }

async function observe(page: Page, ms = 20000): Promise<Watch> {
  await page.waitForSelector(".html5-video-player video", { timeout: 30000 });
  const w: Watch = { adShowing: false, enforcement: "", t1: 0 };
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const s = await page.evaluate((src) => {
      const p = document.querySelector(".html5-video-player");
      const v = document.querySelector<HTMLVideoElement>(".html5-video-player video");
      if (v?.paused) { v.muted = true; void v.play().catch(() => {}); }
      return { ad: !!p && (p.classList.contains("ad-showing") || p.classList.contains("ad-interrupting")), t: v?.currentTime ?? 0, enf: (0, eval)(`(${src})()`) as string };
    }, enforcement.toString());
    w.adShowing ||= s.ad;
    w.enforcement ||= s.enf;
    w.t1 = s.t;
    await page.waitForTimeout(1000);
  }
  return w;
}

const pr = (page: Page) =>
  page.evaluate(() => {
    const r = (window as unknown as { ytInitialPlayerResponse?: Record<string, unknown> }).ytInitialPlayerResponse;
    return r ? { keys: Object.keys(r), status: (r.playabilityStatus as { status?: string } | undefined)?.status ?? "" } : null;
  });

test.describe.configure({ mode: "serial" });

for (const id of VIDEOS) {
  test(`watch ${id} with Clearslip`, async () => {
    const { ctx, cleanup } = await launch(true);
    try {
      const page = await ctx.newPage();
      const errs: string[] = [];
      page.on("pageerror", (e) => errs.push(e.message.slice(0, 150)));
      const skip = await goto(page, watch(id));
      test.skip(!!skip, `YouTube blocked headless: ${skip}`);
      await page.waitForTimeout(2000);
      await page.screenshot({ path: path.join(shots, `${id}-load.png`) });
      const r = await pr(page);
      console.log(id, "ytInitialPlayerResponse keys:", r?.keys.join(","), "status:", r?.status);
      expect(r, "ytInitialPlayerResponse exists").not.toBeNull();
      for (const k of ["adPlacements", "playerAds", "adSlots"]) expect.soft(r!.keys, `no ${k}`).not.toContain(k);
      expect.soft(r!.status, "playabilityStatus").toBe("OK");

      const w = await observe(page);
      await page.screenshot({ path: path.join(shots, `${id}-playing.png`) });
      console.log(id, "observe:", JSON.stringify(w), "pageerrors:", errs.slice(0, 3).join(" | "));
      expect.soft(w.adShowing, "ad-showing seen").toBe(false);
      expect.soft(w.enforcement, "enforcement").toBe("");
      expect.soft(w.t1, "currentTime advanced past 10 s").toBeGreaterThan(10);

      if (id === VIDEOS[0]) {
        for (let n = 1; n <= 2; n++) {
          await page.reload({ waitUntil: "domcontentloaded" });
          const s2 = await settle(page);
          test.skip(!!s2, `blocked on reload ${n}: ${s2}`);
        }
        const r2 = await pr(page);
        const w2 = await observe(page);
        await page.screenshot({ path: path.join(shots, `${id}-reload2.png`) });
        console.log(id, "after 2 reloads:", JSON.stringify({ adKeys: r2?.keys.filter((k) => /ad/i.test(k)), status: r2?.status }), JSON.stringify(w2));
        expect.soft(w2.adShowing, "reload: ad-showing seen").toBe(false);
        expect.soft(w2.enforcement, "reload: enforcement").toBe("");
        expect.soft(w2.t1, "reload: currentTime > 10").toBeGreaterThan(10);
      }
    } finally {
      await ctx.close();
      cleanup();
    }
  });
}

test("baseline watch WITHOUT extension (informational)", async () => {
  const { ctx, cleanup } = await launch(false);
  try {
    const page = await ctx.newPage();
    const skip = await goto(page, watch(VIDEOS[0]));
    test.skip(!!skip, `YouTube blocked headless: ${skip}`);
    await page.waitForTimeout(2000);
    const r = await pr(page);
    const w = await observe(page);
    await page.screenshot({ path: path.join(shots, "baseline-noext.png") });
    console.log("BASELINE (no extension):", JSON.stringify({ adKeys: r?.keys.filter((k) => /ad/i.test(k)), status: r?.status, ...w }));
  } finally {
    await ctx.close();
    cleanup();
  }
});

for (const [name, url] of [
  ["shorts", "https://www.youtube.com/shorts/aqz-KE-bpKQ"],
  ["mobile-watch", `https://m.youtube.com/watch?v=${VIDEOS[0]}`],
] as const) {
  test(`${name} loads with Clearslip, no enforcement`, async () => {
    const { ctx, cleanup } = await launch(true);
    try {
      const page = await ctx.newPage();
      const skip = await goto(page, url);
      test.skip(!!skip, `YouTube blocked headless: ${skip}`);
      await page.waitForTimeout(8000);
      await page.screenshot({ path: path.join(shots, `${name}.png`) });
      const enf = await page.evaluate(enforcement);
      const len = await page.evaluate(() => document.body?.innerText.length ?? 0);
      console.log(name, "enforcement:", enf || "none", "body:", len, "title:", await page.title());
      expect.soft(enf, "enforcement").toBe("");
      expect.soft(len, "page rendered").toBeGreaterThan(50);
    } finally {
      await ctx.close();
      cleanup();
    }
  });
}
