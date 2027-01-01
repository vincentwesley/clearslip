// YouTube itself blocks automated browsers, so this serves a stand-in www.youtube.com page that
// delivers ad schedules the three ways the real site does: inline ytInitialPlayerResponse,
// JSON.parse on fetched text, Response.json() and XMLHttpRequest (json and text) on /youtubei/ calls,
// on www, m and music.youtube.com and in a youtube-nocookie.com embed.
// Every test runs once per engine (lib/ytchoice.ts): uBlock Origin's rules, the default, and Clearslip's own script.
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
  playabilityStatus: { status: "UNPLAYABLE", errorScreen: { playerErrorMessageRenderer: { reason: { simpleText: "Something went wrong" }, subreason: { runs: [{ text: "Learn more", navigationEndpoint: { commandMetadata: { webCommandMetadata: { url: "https://support.google.com/youtube/answer/3037019", webPageType: "WEB_PAGE_TYPE_UNKNOWN" } } } }] } } } },
  videoDetails: { videoId: "refused" },
});
// A stand-in player: loadVideoById sends a player request the way YouTube does (JSON.stringify of the body, with the
// browser's name from ytcfg), and the inline script uBlock Origin's rule hangs on to is there under its real name.
const REFUSED_PAGE = `<!doctype html><title>yt</title><body><div id="movie_player"></div><script>
window.bodies = [];
window.ytcfg = { data_: { INNERTUBE_CONTEXT: { client: { userAgent: navigator.userAgent + ",gzip(gfe)" } } } };
const player = document.getElementById("movie_player");
let response = ${REFUSED};
player.getPlayerResponse = () => response;
player.getStatsForNerds = () => ({ buffer_health_seconds: "0.00 s", resolution: "0x0", debug_info: "" });
player.getProgressState = () => ({ duration: 60, loaded: 0, current: 0 });
player.getPlayerStateObject = () => ({ isBuffering: false });
player.loadVideoById = (id, start) => {
  const { userAgent } = ytcfg.data_.INNERTUBE_CONTEXT.client;
  const body = JSON.stringify({ videoId: id, attestationRequest: {}, context: { client: { clientName: "WEB", clientScreen: "WATCH", userAgent } }, playbackContext: { contentPlaybackContext: { start, referer: location.href } } });
  window.bodies.push(body);
  fetch("/youtubei/v1/player", { method: "POST", body }).then((r) => r.json()).then((v) => { response = v; window.reloaded = v; });
};
var ytInitialPlayerResponse = ${REFUSED};
var ytInitialData = { topbar: { desktopTopbarRenderer: { logo: { topbarLogoRenderer: { iconImage: { iconType: location.search.includes("premium") ? "YOUTUBE_PREMIUM_LOGO" : "YOUTUBE_LOGO" } } } } } };
</script><script>(function serverContract() { window.contract = true; })();</script></body>`;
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
fetch("/youtubei/v1/player?prettyPrint=false").then((r) => r.text()).then((t) => (window.result.playerText = JSON.parse(t)));
for (const type of ["json", "text"]) {
  const p = new XMLHttpRequest();
  p.open("POST", "/youtubei/v1/player?prettyPrint=false");
  p.responseType = type;
  p.onload = () => (window.result["playerXhr" + type] = type === "json" ? p.response : JSON.parse(p.responseText));
  p.send();
}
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
      const ok = /"clientScreen":"CHANNEL"|"params":"oAEB/.test(route.request().postData() ?? ""); // the two forms that carry no ads
      return route.fulfill({ contentType: "application/json", body: ok ? JSON.stringify({ playabilityStatus: { status: "OK" }, videoDetails: { videoId: "refused" } }) : REFUSED });
    }
    if (u.pathname === "/watch" || u.pathname.startsWith("/embed/")) return route.fulfill({ contentType: "text/html", body: PAGE });
    if (u.pathname === "/youtubei/v1/log") return route.fulfill({ contentType: "text/plain", body: "ok, not json" });
    if (u.pathname === "/youtubei/v1/next") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ playerResponse: JSON.parse(PLAYER) }) });
    return route.fulfill({ contentType: "application/json", body: PLAYER }); // /youtubei/v1/player and /other.json
  });
  sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  extId = new URL(sw.url()).host;
  await expect.poll(ids, { timeout: 60000 }).toEqual(IDS.ubo);
});
test.afterAll(async () => {
  await ctx?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** What Clearslip has registered with Chrome, per engine. */
const IDS = { ubo: ["clearslip-video-dom", "clearslip-video-net", "clearslip-video-page"], own: ["clearslip-video-ads", "clearslip-video-net"] } as const;
const ids = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id).sort());
const requestRules = () => sw.evaluate(async () => (await chrome.declarativeNetRequest.getSessionRules()).length);
/** The ad schedule a player would find in its data. */
const ads = (v: unknown) => ["adPlacements", "playerAds", "adSlots"].filter((k) => (v as Record<string, unknown>)[k] !== undefined);

type Result = Record<string, Record<string, unknown>>;
const ready = () => {
  const r = (window as unknown as { result?: Record<string, unknown> }).result;
  return !!(r?.json && r?.playerText && r?.playerXhrjson && r?.playerXhrtext && r?.parsed && r?.other && r?.xhr && r?.text && r?.texttext && r?.notJson);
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

for (const engine of ["ubo", "own"] as const) {
test.describe(`with ${engine === "ubo" ? "uBlock Origin's rules" : "Clearslip's own script"}`, () => {
test.beforeAll(async () => {
  expect(await send({ type: "setYoutube", choice: { engine, askAgain: true } })).toEqual({ ok: true, choice: { engine, askAgain: true } });
  expect(await ids()).toEqual(IDS[engine]);
  expect(await requestRules()).toBe(engine === "ubo" ? 4 : 0);
});

test("no way the player gets its data brings an ad schedule along, and the video data is kept", async () => {
  const { page, r } = await results();
  for (const k of ["initial", "json", "playerText", "playerXhrjson", "playerXhrtext"]) {
    expect(engine === "own" ? ads(r[k]) : ads(r[k]).filter((x) => x !== "playerAds"), k).toEqual([]); // uBlock Origin leaves playerAds in: nothing plays from it alone
    expect(r[k].videoDetails, k).toEqual({ videoId: "clearslip" });
  }
  expect(r.notJson).toBe("ok, not json");
  expect(ads(r.other)).toContain("adPlacements"); // not a player call: untouched
  for (const f of await page.evaluate(() => [JSON.parse, JSON.stringify, fetch, setTimeout, Promise.prototype.then].map(String))) expect(f).toContain("[native code]");
  await page.close();
});

if (engine === "own") test("every other call is cleaned too, down to the text itself", async () => {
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
    const ad = { command: { reelWatchEndpoint: { adClientParams: { isAd: true } } } }; // an ad among the Shorts
    return { sameParse: w.JSON.parse.toString(), pruned: w.JSON.parse(JSON.stringify({ adPlacements: [1], keep: 1 })), shorts: w.JSON.parse(JSON.stringify({ entries: [ad, { command: {} }] })), top: JSON.parse.toString() };
  });
  expect(r.sameParse).toBe("function parse() { [native code] }");
  expect(r.top).toBe("function parse() { [native code] }");
  if (engine === "own") expect(r.pruned).toEqual({ keep: 1 }); // hooked: the ad key is gone
  else expect(r.shorts).toEqual({ entries: [{ command: {} }] });
  await page.close();
});

test("switching YouTube off leaves its ads alone, switching it back on removes them again", async () => {
  await send({ type: "setSiteOff", host: "www.youtube.com", off: true });
  let { page, r } = await results();
  expect(ads(r.initial)).toContain("adPlacements");
  expect(r.feed).toHaveProperty("overlay");
  expect(ads(r.json)).toContain("adPlacements");
  await page.close();

  await send({ type: "setSiteOff", host: "www.youtube.com", off: false });
  ({ page, r } = await results());
  expect(ads(r.initial)).toEqual([]);
  expect(ads(r.json)).not.toContain("adPlacements");
  await page.close();
});

test("runs on m.youtube.com, music.youtube.com and in a youtube-nocookie.com embed, and each host pauses on its own", async () => {
  for (const host of ["m.youtube.com", "music.youtube.com"]) {
    const { page, r } = await results(`https://${host}/watch?v=clearslip`);
    expect(ads(r.initial)).toEqual([]);
    await page.close();
  }
  const page = await ctx.newPage();
  await page.goto("https://embed.example/");
  await expect.poll(() => page.frames().length).toBe(2);
  const frame = page.frames()[1];
  await frame.waitForFunction(ready);
  expect(ads((await frame.evaluate(read)).initial)).toEqual([]);
  await page.close();

  await send({ type: "setSiteOff", host: "m.youtube.com", off: true });
  try {
    let { page: p, r } = await results("https://m.youtube.com/watch?v=clearslip");
    expect(ads(r.initial)).toContain("adPlacements");
    await p.close();
    ({ page: p, r } = await results("https://music.youtube.com/watch?v=clearslip"));
    expect(ads(r.initial)).toEqual([]);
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
  if (engine === "own") expect(await page.evaluate(() => (window as unknown as { wall: object }).wall)).toEqual({ playabilityStatus: { status: "ERROR" } }); // errorScreen held only the warning;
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
  expect(JSON.parse(bodies[0])).toMatchObject({ videoId: "refused", playbackContext: { contentPlaybackContext: { start: 42 } } });
  expect(JSON.parse(bodies[0])).toMatchObject(engine === "own" ? { context: { client: { clientScreen: "CHANNEL" } } } : { params: "oAEBogYBLg" });
  expect(reloaded).toMatchObject({ playabilityStatus: { status: "OK" } });
  for (const f of await page.evaluate(() => [JSON.stringify, Promise.prototype.then, setTimeout].map(String))) expect(f).toContain("[native code]");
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
    expect(await page.evaluate(kept)).toBe(untouched || engine === "ubo"); // uBlock Origin hides the feed's ads with CSS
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

test("a refused video on a Premium account, or with asking again switched off, stays as YouTube left it", async () => {
  const quiet = async (url: string) => {
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForTimeout(4000); // both engines ask within a second or two
    await page.evaluate(() => document.body.append(document.createElement("i"))); // uBlock Origin's rule looks again on any change
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { bodies: string[] }).bodies)).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { contract?: boolean }).contract)).toBe(true); // the page's own script still ran
    await page.close();
  };
  await quiet("https://www.youtube.com/watch?v=refused&premium=1");
  await send({ type: "setYoutube", choice: { engine, askAgain: false } });
  try {
    await quiet("https://www.youtube.com/watch?v=refused");
    const { page, r } = await results(); // and ads are still removed
    for (const k of ["initial", "json", "playerText", "playerXhrjson", "playerXhrtext"]) expect(ads(r[k]), k).not.toContain("adPlacements");
    await page.close();
    // A request that asks for a video is sent exactly as YouTube wrote it.
    const p = await ctx.newPage();
    await p.goto("https://www.youtube.com/watch?v=refused");
    const sent = await p.evaluate(() => {
      (document.getElementById("movie_player") as unknown as { loadVideoById(id: string, at: number): void }).loadVideoById("x", 0);
      return JSON.parse((window as unknown as { bodies: string[] }).bodies[0]) as unknown;
    });
    expect(sent).toMatchObject({ context: { client: { clientScreen: "WATCH" } } });
    expect(sent).not.toHaveProperty("params");
    await p.close();
  } finally {
    await send({ type: "setYoutube", choice: { engine, askAgain: true } });
  }
});
});
}

test("the side panel switches engines, one runs at a time, and the choice is kept", async () => {
  await send({ type: "setYoutube", choice: {} });
  const panel = await ctx.newPage();
  await panel.goto(`chrome-extension://${extId}/sidepanel.html`);
  const own = panel.getByRole("radio", { name: "Clearslip's own script" });
  const ubo = panel.getByRole("radio", { name: "uBlock Origin's rules" });
  const ask = panel.getByRole("checkbox", { name: "Ask again when YouTube refuses a video" });
  for (const [radio, engine, rules] of [[own, "own", 0], [ubo, "ubo", 4], [own, "own", 0]] as const) {
    await radio.check();
    await expect(panel.locator("#yt-status")).toHaveText("Saved. Reload any YouTube tab that is already open.");
    await expect.poll(ids).toEqual(IDS[engine]);
    expect(await requestRules()).toBe(rules);
  }
  await ask.uncheck();
  await expect.poll(() => sw.evaluate(() => chrome.storage.local.get("youtube"))).toEqual({ youtube: { engine: "own", askAgain: false } });
  expect(await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).flatMap((s) => s.js ?? []).sort())).toEqual(["youtube-once.js", "ytnet.js"]);
  await panel.reload();
  await expect(own).toBeChecked();
  await expect(ask).not.toBeChecked();
  // What an older or broken save holds is read as the default, never as "nothing runs".
  await panel.evaluate(() => chrome.runtime.sendMessage({ type: "setYoutube", choice: { engine: "gone" } }));
  await expect.poll(ids).toEqual(IDS.ubo);
  await panel.close();
});
