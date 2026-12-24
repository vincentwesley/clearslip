// YouTube itself blocks automated browsers, so this serves a stand-in www.youtube.com page that
// delivers ad schedules the three ways the real site does: inline ytInitialPlayerResponse,
// JSON.parse on fetched text, Response.json() and XMLHttpRequest (json and text) on /youtubei/ calls,
// on www, m and music.youtube.com and in a youtube-nocookie.com embed.
import { test, expect, chromium, type BrowserContext, type Page, type Worker } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");
const WATCH = "https://www.youtube.com/watch?v=clearslip";
const PLAYER = JSON.stringify({ videoDetails: { videoId: "clearslip" }, adPlacements: [{ kind: "preroll" }], playerAds: [{}], adSlots: [{}], auxiliaryUi: { messageRenderers: { enforcementMessageViewModel: {}, bkaEnforcementMessageViewModel: {} } } });
const FEED = JSON.stringify({ contents: [{ richItemRenderer: { content: { adSlotRenderer: {} } } }, { richItemRenderer: { content: { videoRenderer: { videoId: "v" } } } }], overlay: { mealbarPromoRenderer: {} } });
const WALL = JSON.stringify({ playabilityStatus: { status: "ERROR", errorScreen: { enforcementMessageViewModel: {} } }, adPlacements: [{}] });
// The late-2026 refusal: "Something went wrong" with a link to YouTube's help answer 3037019 (error 282054944).
const REFUSED = JSON.stringify({
  playabilityStatus: { status: "UNPLAYABLE", errorScreen: { playerErrorMessageRenderer: { reason: { simpleText: "Something went wrong" }, subreason: { runs: [{ text: "Learn more", navigationEndpoint: { commandMetadata: { webCommandMetadata: { url: "https://support.google.com/youtube/answer/3037019" } } } }] } } } },
  videoDetails: { videoId: "refused" },
});
// A stand-in player: loadVideoById sends a player request the way YouTube does (JSON.stringify of the body).
const REFUSED_PAGE = `<!doctype html><title>yt</title><body><div id="movie_player"></div><script>
window.bodies = [];
document.getElementById("movie_player").loadVideoById = (id, start) => {
  const body = JSON.stringify({ videoId: id, context: { client: { clientName: "WEB", clientScreen: "WATCH" } }, playbackContext: { contentPlaybackContext: { start } } });
  window.bodies.push(body);
  fetch("/youtubei/v1/player", { method: "POST", body }).then((r) => r.json()).then((v) => (window.reloaded = v));
};
var ytInitialPlayerResponse = ${REFUSED};
</script></body>`;
// A page with a player element, for the popup's status line. `?state=` picks what it shows.
const STATUS_PAGE = `<!doctype html><title>yt</title><body><div id="movie_player"></div><script>
const state = new URLSearchParams(location.search).get("state");
const el = document.getElementById("movie_player");
el.getPlayerResponse = () => ({ playabilityStatus: { status: "OK" } });
if (state === "ad") el.className = "ad-showing";
var ytInitialData = { topbar: { desktopTopbarRenderer: { logo: { topbarLogoRenderer: { iconImage: { iconType: state === "premium" ? "YOUTUBE_PREMIUM_LOGO" : "YOUTUBE_LOGO" } } } } }, adSlots: [1] };
window.kept = "adSlots" in ytInitialData;
</script></body>`;
const WALL_PAGE = `<!doctype html><title>yt</title><body><script>var ytInitialPlayerResponse = ${WALL}; window.wall = ytInitialPlayerResponse;</script></body>`;
const PAGE = `<!doctype html><title>yt</title><body><script>
var ytInitialPlayerResponse = ${PLAYER};
var ytInitialData = ${FEED};
window.result = { initial: ytInitialPlayerResponse, feed: ytInitialData };
fetch("/youtubei/v1/player").then((r) => r.json()).then((v) => (window.result.json = v));
fetch("/youtubei/v1/next").then((r) => r.text()).then((t) => (window.result.parsed = JSON.parse(t)));
const x = new XMLHttpRequest();
x.open("GET", "/youtubei/v1/browse");
x.responseType = "json";
x.onload = () => (window.result.xhr = x.response);
x.send();
for (const type of ["", "text"]) {
  const t = new XMLHttpRequest();
  t.open("GET", "/youtubei/v1/browse");
  t.responseType = type;
  t.onload = () => (window.result["text" + type] = [t.response, t.responseText]);
  t.send();
}
const n = new XMLHttpRequest();
n.open("GET", "/youtubei/v1/log");
n.onload = () => (window.result.notJson = n.responseText);
n.send();
try { // a plain var is not redefinable, so this only succeeds over Clearslip's configurable trap
  Object.defineProperty(window, "ytInitialData", { value: { contents: [{ adSlotRenderer: {} }], kept: 1 }, configurable: true, writable: true });
  window.result.redefined = ytInitialData;
} catch {}
fetch("/other.json").then((r) => r.json()).then((v) => (window.result.other = v));
</script></body>`;

let ctx: BrowserContext;
let sw: Worker;
let extId: string;
let dir: string;

test.beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-e2e-"));
  ctx = await chromium.launchPersistentContext(dir, {
    channel: process.env.E2E_CHANNEL ?? "chromium",
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  await ctx.route(/^https:\/\/((www|m|music)\.youtube\.com|www\.youtube-nocookie\.com|embed\.example)\//, (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === "embed.example") return route.fulfill({ contentType: "text/html", body: '<!doctype html><iframe src="https://www.youtube-nocookie.com/embed/clearslip"></iframe>' });
    if (u.searchParams.has("state")) return route.fulfill({ contentType: "text/html", body: STATUS_PAGE });
    if (u.pathname === "/watch" && u.searchParams.get("v") === "wall") return route.fulfill({ contentType: "text/html", body: WALL_PAGE });
    if (u.pathname === "/watch" && u.searchParams.get("v") === "refused") return route.fulfill({ contentType: "text/html", body: REFUSED_PAGE });
    if (u.pathname === "/youtubei/v1/player" && route.request().postData()?.includes('"videoId":"refused"')) {
      const ok = route.request().postData()?.includes('"clientScreen":"CHANNEL"');
      return route.fulfill({ contentType: "application/json", body: ok ? JSON.stringify({ playabilityStatus: { status: "OK" }, videoDetails: { videoId: "refused" } }) : REFUSED });
    }
    if (u.pathname === "/watch" || u.pathname.startsWith("/embed/")) return route.fulfill({ contentType: "text/html", body: PAGE });
    if (u.pathname === "/youtubei/v1/log") return route.fulfill({ contentType: "text/plain", body: "ok, not json" });
    if (u.pathname === "/youtubei/v1/next") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ playerResponse: JSON.parse(PLAYER) }) });
    return route.fulfill({ contentType: "application/json", body: PLAYER }); // /youtubei/v1/player and /other.json
  });
  sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  extId = new URL(sw.url()).host;
  await expect.poll(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length), { timeout: 60000 }).toBe(1);
});
test.afterAll(async () => {
  await ctx?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

type Result = Record<string, Record<string, unknown>>;
const ready = () => {
  const r = (window as unknown as { result?: Record<string, unknown> }).result;
  return !!(r?.json && r?.parsed && r?.other && r?.xhr && r?.text && r?.texttext && r?.notJson);
};
const read = () => (window as unknown as { result: Result }).result;

async function results(url = WATCH): Promise<{ page: Page; r: Result }> {
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForFunction(ready);
  return { page, r: await page.evaluate(read) };
}

async function send(msg: object) {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${extId}/popup.html?url=chrome://newtab`);
  const res = await p.evaluate((m) => chrome.runtime.sendMessage(m), msg);
  await p.close();
  return res;
}

test("video ad schedules are removed and the video data is kept", async () => {
  const { page, r } = await results();
  for (const v of [r.initial, r.json, r.xhr, r.parsed.playerResponse as Record<string, unknown>]) {
    expect(v).toEqual({ videoDetails: { videoId: "clearslip" }, auxiliaryUi: { messageRenderers: {} } });
  }
  expect(r.feed).toEqual({ contents: [{ richItemRenderer: { content: { videoRenderer: { videoId: "v" } } } }] });
  for (const type of ["text", "texttext"]) {
    const [response, responseText] = r[type] as unknown as [string, string];
    expect(response).toBe(responseText);
    expect(responseText).not.toContain("adPlacements"); // pruned in the text itself, before any JSON.parse
    expect(responseText).toContain('"videoId":"clearslip"');
  }
  expect(r.notJson).toBe("ok, not json");
  expect(r.redefined).toEqual({ contents: [], kept: 1 }); // redefined with defineProperty after our setter
  expect(r.other).toHaveProperty("adPlacements"); // not a /youtubei/ call and never JSON.parse'd: untouched
  for (const f of await page.evaluate(() => [JSON.parse, Object.defineProperty, Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "responseText")?.get].map(String))) {
    expect(f).toContain("[native code]");
  }
  await page.close();
});

test("an about:blank iframe on YouTube gets native-looking hooks too", async () => {
  const page = await ctx.newPage();
  await page.goto(WATCH);
  const r = await page.evaluate(() => {
    const f = document.createElement("iframe");
    document.body.appendChild(f); // no src: about:blank, needs matchOriginAsFallback
    const w = f.contentWindow as Window & typeof globalThis;
    return { sameParse: w.JSON.parse.toString(), pruned: w.JSON.parse(JSON.stringify({ adPlacements: [1], keep: 1 })), top: JSON.parse.toString() };
  });
  expect(r.sameParse).toBe("function parse() { [native code] }");
  expect(r.top).toBe("function parse() { [native code] }");
  expect(r.pruned).toEqual({ keep: 1 }); // hooked: the ad key is gone
  await page.close();
});

test("switching YouTube off leaves its ads alone, switching it back on removes them again", async () => {
  await send({ type: "setSiteOff", host: "www.youtube.com", off: true });
  let { page, r } = await results();
  expect(r.initial).toHaveProperty("adPlacements");
  expect(r.feed).toHaveProperty("overlay");
  expect(r.json).toHaveProperty("playerAds");
  await page.close();

  await send({ type: "setSiteOff", host: "www.youtube.com", off: false });
  ({ page, r } = await results());
  expect(r.initial).not.toHaveProperty("adPlacements");
  expect(r.json).not.toHaveProperty("playerAds");
  await page.close();
});

test("runs on m.youtube.com, music.youtube.com and in a youtube-nocookie.com embed, and each host pauses on its own", async () => {
  for (const host of ["m.youtube.com", "music.youtube.com"]) {
    const { page, r } = await results(`https://${host}/watch?v=clearslip`);
    expect(r.initial).not.toHaveProperty("adPlacements");
    await page.close();
  }
  const page = await ctx.newPage();
  await page.goto("https://embed.example/");
  await expect.poll(() => page.frames().length).toBe(2);
  const frame = page.frames()[1];
  await frame.waitForFunction(ready);
  expect((await frame.evaluate(read)).initial).not.toHaveProperty("adPlacements");
  await page.close();

  await send({ type: "setSiteOff", host: "m.youtube.com", off: true });
  try {
    let { page: p, r } = await results("https://m.youtube.com/watch?v=clearslip");
    expect(r.initial).toHaveProperty("adPlacements");
    await p.close();
    ({ page: p, r } = await results("https://music.youtube.com/watch?v=clearslip"));
    expect(r.initial).not.toHaveProperty("adPlacements");
    await p.close();
  } finally {
    await send({ type: "setSiteOff", host: "m.youtube.com", off: false });
  }
});

test("when YouTube still refuses playback, the popup offers to pause Clearslip on YouTube", async () => {
  const popup = async (url: string) => {
    const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0].id, url);
    const p = await ctx.newPage();
    await p.goto(`chrome-extension://${extId}/popup.html?url=${encodeURIComponent(url)}&tabId=${tabId}`);
    return p;
  };
  const url = "https://www.youtube.com/watch?v=wall";
  const page = await ctx.newPage();
  await page.goto(url);
  expect(await page.evaluate(() => (window as unknown as { wall: object }).wall)).toEqual({ playabilityStatus: { status: "ERROR" } }); // errorScreen held only the warning;
  let p = await popup(url);
  try {
    await expect(p.locator("#yt-text")).toHaveText("YouTube refused this video because of ad blocking.");
    await p.getByRole("button", { name: "Pause on YouTube" }).click();
    await expect(p.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    await expect(p.locator("#yt")).toBeHidden();
  } finally {
    await send({ type: "setSiteOff", host: "www.youtube.com", off: false });
    await p.close();
    await page.close();
  }
  const ok = await results(); // a video YouTube plays shows no notice
  p = await popup(WATCH);
  await expect(p.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(p.locator("#yt-pause")).toBeHidden();
  await p.close();
  await ok.page.close();
});

test("when YouTube refuses a video, it is reloaded asking for a playback without ads", async () => {
  const page = await ctx.newPage();
  await page.goto("https://www.youtube.com/watch?v=refused&t=42");
  await page.waitForFunction(() => (window as unknown as { reloaded?: unknown }).reloaded !== undefined, undefined, { timeout: 15000 });
  const { bodies, reloaded } = await page.evaluate(() => {
    const w = window as unknown as { bodies: string[]; reloaded: unknown };
    return { bodies: w.bodies, reloaded: w.reloaded };
  });
  expect(bodies).toHaveLength(1); // one reload, no loop
  expect(JSON.parse(bodies[0])).toMatchObject({ videoId: "refused", context: { client: { clientScreen: "CHANNEL" } }, playbackContext: { contentPlaybackContext: { start: 42 } } });
  expect(reloaded).toMatchObject({ playabilityStatus: { status: "OK" } });
  expect(await page.evaluate(() => [JSON.stringify, Promise.prototype.then, setTimeout].map(String))).toEqual([
    "function stringify() { [native code] }",
    "function then() { [native code] }",
    "function setTimeout() { [native code] }",
  ]);
  await page.close();
});

test("the popup says how YouTube is doing, and a Premium account is left alone", async () => {
  const kept = () => (window as unknown as { kept: boolean }).kept;
  for (const [state, text, untouched] of [
    ["ok", "playing without ads", false],
    ["ad", "an ad got through", false],
    ["premium", "leaves YouTube alone", true],
  ] as const) {
    const url = `https://www.youtube.com/watch?v=s&state=${state}`;
    const page = await ctx.newPage();
    await page.goto(url);
    expect(await page.evaluate(kept)).toBe(untouched);
    const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, url);
    const p = await ctx.newPage();
    await p.goto(`chrome-extension://${extId}/popup.html?url=${encodeURIComponent(url)}&tabId=${tabId}`);
    await expect(p.locator("#yt-text")).toContainText(text);
    await expect(p.locator("#yt-pause")).toBeHidden();
    if (state === "ok") {
      await page.evaluate(() => (document.getElementById("movie_player")!.className = "ad-showing"));
      await expect(p.locator("#yt-text")).toContainText("an ad got through"); // follows along while the popup is open
    }
    await p.close();
    await page.close();
  }
});
