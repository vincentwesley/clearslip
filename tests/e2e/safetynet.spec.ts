// An ad that plays although its schedule was removed, on a stand-in player with real (tiny, generated) videos: muted,
// covered and gone within a second, and the video people came for never touched. tests/lib/safetynet.test.ts has the rules.
import { test, expect, chromium, type BrowserContext, type Page, type Worker } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, "../../dist");
const media = (n: string) => fs.readFileSync(path.join(here, "media", n)).toString("base64");
const PAGE = `<!doctype html><title>yt</title><style>#movie_player{position:relative;width:480px;height:270px}video{width:100%;height:100%}.ytp-skip-ad-button{position:absolute;right:0;bottom:20px;z-index:40}</style>
<body><div id="movie_player" class="html5-video-player"><video></video></div><script>
const q = new URLSearchParams(location.search);
const blob = (b64) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "video/webm" }));
const CONTENT = blob("${media("content.webm")}"), AD = blob("${media("ad.webm")}");
const player = document.getElementById("movie_player"), video = player.querySelector("video");
const log = (window.log = { events: [], seeks: [], covers: 0, mutedAd: false, skips: 0 });
let phase = "content";
player.getPlayerResponse = () => ({ playabilityStatus: { status: "OK" }, videoDetails: { videoId: "x", lengthSeconds: q.get("length") ?? "20" } });
player.getStatsForNerds = () => ({ debug_info: phase === "stitched" ? "SSAP, AD" : "" });
player.getProgressState = () => ({ duration: phase === "stitched" ? 6 : 20, current: video.currentTime, loaded: 20 });
player.seekTo = (s) => { log.seeks.push(s); video.currentTime = s; phase = "content"; player.classList.remove("ad-showing"); };
video.addEventListener("volumechange", () => log.events.push(video.muted));
new MutationObserver(() => { log.covers = Math.max(log.covers, player.children.length - 1 - player.querySelectorAll(".ytp-skip-ad-button").length); }).observe(player, { childList: true });
window.content = (at) => { phase = "content"; player.classList.remove("ad-showing"); video.src = CONTENT; video.currentTime = at; window.adOver = performance.now(); return video.play(); };
window.ad = (src) => { phase = "ad"; window.adStart = performance.now(); const at = video.currentTime; video.src = src ?? AD; player.classList.add("ad-showing"); video.onended = () => { log.mutedAd = video.muted; video.onended = null; content(at); }; return video.play(); };
window.stitched = () => { phase = "stitched"; player.classList.add("ad-showing"); };
window.state = () => ({ ...log, phase, at: video.currentTime, muted: video.muted, playing: !video.paused, children: player.children.length, own: video.src === CONTENT, took: window.adOver - window.adStart });
if (q.has("mute")) video.muted = true;
if (q.has("preroll")) ad(); else content(0);
</script></body>`;

let ctx: BrowserContext;
let sw: Worker;
let dir: string;
test.beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-net-"));
  ctx = await chromium.launchPersistentContext(dir, {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, "--autoplay-policy=no-user-gesture-required"],
  });
  await ctx.route(/^https:\/\/www\.youtube\.com\//, (r) => r.fulfill({ contentType: "text/html", body: PAGE }));
  sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  await expect.poll(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some((s) => s.id === "clearslip-video-net")), { timeout: 60000 }).toBe(true);
});
test.afterAll(async () => {
  await ctx?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

type State = { events: boolean[]; seeks: number[]; covers: number; mutedAd: boolean; skips: number; phase: string; at: number; muted: boolean; playing: boolean; children: number; own: boolean; took: number };
type W = Window & { state(): State; ad(src?: string): void; stitched(): void; content(at: number): void };
const open = async (query = ""): Promise<Page> => {
  const page = await ctx.newPage();
  await page.goto(`https://www.youtube.com/watch?v=x${query}`);
  return page;
};
const state = (p: Page) => p.evaluate(() => (window as unknown as W).state());

test("an ad before the video and one in the middle are gone within a second, and the video goes on with its sound", async () => {
  const page = await open("&preroll");
  await expect.poll(async () => (await state(page)).own, { timeout: 5000 }).toBe(true);
  let s = await state(page);
  expect(s.took).toBeLessThan(1000);
  expect(s).toMatchObject({ covers: 1, mutedAd: true, phase: "content" });
  await expect.poll(async () => (await state(page)).at).toBeGreaterThan(2);
  s = await state(page);
  expect(s).toMatchObject({ muted: false, children: 1, playing: true });
  const before = s.at;
  await page.evaluate(() => (window as unknown as W).ad());
  await expect.poll(async () => (await state(page)).own, { timeout: 5000 }).toBe(true);
  s = await state(page);
  expect(s.took).toBeLessThan(1000);
  expect(s.at).toBeGreaterThanOrEqual(before); // picked up where it was
  await expect.poll(async () => (await state(page)).muted).toBe(false);
  expect((await state(page)).events).toEqual([]); // YouTube never hears of the mute, so it can't save it
  await page.close();
});

test("a video the person muted stays muted, and changing the volume still reaches YouTube", async () => {
  const page = await open("&preroll&mute");
  await expect.poll(async () => (await state(page)).own, { timeout: 5000 }).toBe(true);
  await page.waitForTimeout(700);
  expect((await state(page)).muted).toBe(true);
  await page.evaluate(() => (document.querySelector("video")!.muted = false));
  await expect.poll(async () => (await state(page)).events.at(-1)).toBe(false);
  await page.close();
});

test("an ad that can't be told from the video is muted and covered, not jumped, and YouTube's Skip button is pressed", async () => {
  const page = await open("&preroll&length=8"); // the ad's own length
  await page.waitForTimeout(1500);
  let s = await state(page);
  expect(s).toMatchObject({ own: false, muted: true, children: 2, phase: "ad" });
  expect(s.at).toBeLessThan(3);
  expect(await page.evaluate(() => document.getElementById("movie_player")!.lastElementChild!.shadowRoot)).toBeNull(); // closed to the page
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.evaluate(() => {
    const b = document.createElement("button");
    b.className = "ytp-skip-ad-button";
    b.textContent = "Skip";
    b.onclick = () => { b.remove(); (window as unknown as W).content(0); };
    document.getElementById("movie_player")!.append(b);
  });
  await expect.poll(async () => (await state(page)).own, { timeout: 1000 }).toBe(true);
  await page.waitForTimeout(400);
  s = await state(page);
  expect(s).toMatchObject({ muted: false, children: 1 });
  await page.close();
});

test("an ad stitched into the video is passed through the player", async () => {
  const page = await open();
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as unknown as W).stitched());
  await expect.poll(async () => (await state(page)).seeks, { timeout: 1000 }).toEqual([6]);
  await page.waitForTimeout(600);
  expect(await state(page)).toMatchObject({ own: true, muted: false, children: 1, seeks: [6] });
  await page.close();
});

test("a normal video is never touched, and nothing runs while Clearslip is paused on YouTube", async () => {
  const page = await open();
  await page.waitForTimeout(5000);
  const s = await state(page);
  expect(s).toMatchObject({ events: [], seeks: [], covers: 0, children: 1, muted: false, own: true });
  expect(s.at).toBeGreaterThan(3.5);
  expect(s.at).toBeLessThan(6);
  await page.close();

  const panel = await ctx.newPage();
  await panel.goto(`chrome-extension://${new URL(sw.url()).host}/sidepanel.html`);
  const pause = (off: boolean) => panel.evaluate((o) => chrome.runtime.sendMessage({ type: "setSiteOff", host: "www.youtube.com", off: o }), off);
  await pause(true);
  const off = await open("&preroll");
  await off.waitForTimeout(1500);
  expect(await state(off)).toMatchObject({ phase: "ad", muted: false, children: 1 });
  await pause(false);
  await off.close();
  await panel.close();
});
