// Pure helpers for YouTube video ads. No chrome.* or DOM here so they are unit-testable.
import type { YoutubeChoice } from "./ytchoice";

/** Keys YouTube uses for a video's ad schedule (pre-roll, mid-roll, the ad slots and their tracking). */
export const AD_KEYS: readonly string[] = ["adPlacements", "adSlots", "playerAds", "adBreakHeartbeatParams"];

/**
 * The "Ad blockers are not allowed on YouTube" warning and wall. YouTube runs it as experiments that
 * differ by region, under names ending in this (`enforcementMessageViewModel`,
 * `bkaEnforcementMessageViewModel`, ...), so any key with this ending counts.
 */
const ENFORCEMENT = "nforcementMessageViewModel";
const KEY_SET = new Set(AD_KEYS);
const isAdKey = (k: string): boolean => KEY_SET.has(k) || k.endsWith(ENFORCEMENT);

/** Sites where the video-ad script runs. `*://*.site/*` covers the bare host and every subdomain (www, m, music). */
const VIDEO_SITES: readonly string[] = ["youtube.com", "youtube-nocookie.com"];

/** Clearslip's own YouTube script. The id is the one every version has used, so an update never leaves a second copy. */
export const VIDEO_SCRIPT_ID = "clearslip-video-ads";
/** uBlock Origin's YouTube rules (dist/ubo/): one part in the page's own world, one beside it. */
/** The safety net for an ad that plays anyway (src/ytnet.ts), with either engine. */
export const VIDEO_SCRIPT_IDS: readonly string[] = [VIDEO_SCRIPT_ID, "clearslip-video-page", "clearslip-video-dom", "clearslip-video-net"];

/**
 * Renderers YouTube uses for ads and its own promotions in page data: feed, search and sidebar ads,
 * the home masthead ad, and the YouTube Premium pop-up and banners.
 */
export const AD_RENDERERS: readonly string[] = [
  "adSlotRenderer",
  "displayAdRenderer",
  "inFeedAdLayoutRenderer",
  "promotedSparklesWebRenderer",
  "promotedSparklesTextSearchRenderer",
  "promotedVideoRenderer",
  "compactPromotedVideoRenderer",
  "searchPyvRenderer",
  "brandVideoShelfRenderer",
  "brandVideoSingletonRenderer",
  "bannerPromoRenderer",
  "statementBannerRenderer",
  "mealbarPromoRenderer",
];

/** Values (not keys) that mark a list entry as an ad: a Shorts ad's `adClientParams` and the ads side panel's id. */
export const AD_MARKERS: readonly string[] = ["adClientParams", "engagement-panel-ads"];

/**
 * Every JSON token the pruner can act on. `isAdKey`, `holdsAdRenderer` and `isAdItem` only ever match
 * something that contains one of these, so `mightHaveAds` is a superset of what `pruneAds` removes
 * (unit-tested). Add a new ad key here and both stay in step.
 */
const TOKENS = [...AD_KEYS, ...AD_RENDERERS, ...AD_MARKERS];
const NEEDLES = new RegExp(`"(?:${TOKENS.join("|")})"|${ENFORCEMENT}"`);
/** No needle is shorter than this, so a shorter string (most JSON.parse calls) skips the regex pass. */
const MIN_NEEDLE = Math.min(ENFORCEMENT.length + 1, ...TOKENS.map((t) => t.length + 2));

/** Cheap test on raw JSON text before walking the parsed value: a length check, then one regex pass (see COMPILER-SPEC, YouTube). */
export const mightHaveAds = (text: string): boolean => text.length >= MIN_NEEDLE && NEEDLES.test(text);

const RENDERER_SET = new Set(AD_RENDERERS);
const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isRendererKey = (k: string): boolean => RENDERER_SET.has(k) || k.endsWith(ENFORCEMENT);
// for-in, not Object.keys: no array per node, which halves the walk on large pages (COMPILER-SPEC, YouTube).
function holdsAdRenderer(v: unknown): boolean {
  if (!obj(v)) return false;
  for (const k in v) if (isRendererKey(k)) return true;
  return false;
}
/** An object whose only property is an ad renderer (the masthead, a Premium pop-up). */
function onlyAdRenderer(v: unknown): boolean {
  if (!obj(v)) return false;
  let n = 0;
  for (const k in v) if (++n > 1 || !isRendererKey(k)) return false;
  return n === 1;
}
const dig = (v: unknown, ...path: string[]): unknown => path.reduce<unknown>((x, k) => (obj(x) ? x[k] : undefined), v);

/** One entry of a list (feed tile, search result, sidebar item, Shorts entry, side panel) that is an ad. */
export function isAdItem(v: unknown): boolean {
  if (!obj(v)) return false;
  return (
    holdsAdRenderer(v) ||
    holdsAdRenderer(dig(v, "richItemRenderer", "content")) ||
    holdsAdRenderer(dig(v, "richSectionRenderer", "content")) ||
    holdsAdRenderer(dig(v, "openPopupAction", "popup")) || // the warning sent as a pop-up command
    dig(v, "command", "reelWatchEndpoint", AD_MARKERS[0], "isAd") === true ||
    dig(v, "engagementPanelSectionListRenderer", "panelIdentifier") === AD_MARKERS[1] ||
    dig(v, "engagementPanelSectionListRenderer", "targetId") === AD_MARKERS[1]
  );
}

/**
 * Deletes the ad-schedule keys, ad list entries and properties that hold only an ad (the masthead,
 * Premium pop-ups) from a value in place, at any depth. Returns how many it removed.
 * Bounded so a hostile or huge object cannot stall the page.
 */
export function pruneAds(value: unknown, maxNodes = 500_000): number {
  let removed = 0;
  let seen = 0;
  const stack: unknown[] = [value];
  const visited = new WeakSet<object>();
  while (stack.length && seen < maxNodes) {
    const v = stack.pop();
    if (typeof v !== "object" || v === null || visited.has(v)) continue;
    visited.add(v);
    seen++;
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--) {
        if (isAdItem(v[i])) {
          v.splice(i, 1);
          removed++;
        }
      }
      for (const x of v) if (typeof x === "object" && x !== null) stack.push(x);
      continue;
    }
    const o = v as Record<string, unknown>;
    for (const k in o) {
      if (isAdKey(k) || onlyAdRenderer(o[k])) {
        try {
          delete o[k];
          removed++;
        } catch {
          /* frozen or non-configurable: leave it, keep walking */
        }
        continue;
      }
      const x = o[k];
      if (typeof x === "object" && x !== null) stack.push(x);
    }
  }
  return removed;
}

const PREMIUM_LOGO = '"YOUTUBE_PREMIUM_LOGO"';
/** Cheap test on raw JSON text: could this hold a top bar with the Premium logo? */
export const mightBePremium = (text: string): boolean => text.includes(PREMIUM_LOGO);

/**
 * For page data that draws YouTube's top bar: true when its logo is the Premium one (the account pays for YouTube without
 * ads), false when it is not. Undefined for anything else.
 */
export function isPremium(v: unknown): boolean | undefined {
  const bar = dig(v, "topbar");
  if (!obj(bar)) return undefined;
  for (const k in bar) {
    const logo = dig(bar[k], "logo", "topbarLogoRenderer", "iconImage", "iconType");
    if (typeof logo === "string") return logo === "YOUTUBE_PREMIUM_LOGO";
  }
  return undefined;
}

/** True for YouTube's internal API responses (player, next, reel, browse ...). */
export function isYoutubeApi(url: unknown): boolean {
  if (typeof url !== "string") return false;
  try {
    return new URL(url).pathname.startsWith("/youtubei/");
  } catch {
    return false;
  }
}

/** The /youtubei/v1 calls whose text body carries video or page data (read with Response.text()). */
export function isYoutubeDataApi(url: unknown): boolean {
  if (typeof url !== "string") return false;
  try {
    return /^\/youtubei\/v1\/(?:player|next|browse|reel|get_watch)(?:\/|$)/.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/** youtube.com (www, m, music, ...) and youtube-nocookie.com, with subdomains. */
export const isVideoSite = (host: string): boolean => VIDEO_SITES.some((s) => host === s || host.endsWith(`.${s}`));

export const CLUTTER_SCRIPT_ID = "clearslip-video-clutter";
/** The switch "Hide Shorts and Premium offers": one style sheet for YouTube's pages (static/clutter.css). Nothing is blocked, and links to a Short still open. */
export const clutterScripts = (off: readonly string[]) => {
  const exclude = off.filter(isVideoSite).map((h) => `*://*.${h}/*`);
  return [{
    id: CLUTTER_SCRIPT_ID,
    matches: ["*://*.youtube.com/*"],
    ...(exclude.length ? { excludeMatches: exclude } : {}),
    css: ["clutter.css"],
    runAt: "document_start" as const,
    persistAcrossSessions: true,
  }];
};

/**
 * Registrations for the chosen YouTube engine. Hosts the user switched off are excluded (with their subdomains, like the off
 * switch). Only one engine ever runs: two would keep reloading each other's videos.
 */
export function videoAdScripts(off: readonly string[], yt: YoutubeChoice) {
  const exclude = off.filter(isVideoSite).map((h) => `*://*.${h}/*`);
  const once = yt.askAgain ? "" : "-once";
  const common = {
    matches: VIDEO_SITES.map((s) => `*://*.${s}/*`),
    ...(exclude.length ? { excludeMatches: exclude } : {}),
    runAt: "document_start" as const,
    allFrames: true,
    matchOriginAsFallback: true, // about:blank / srcdoc / blob frames of YouTube get the hooks too (Chrome 119+; manifest minimum is 121)
    persistAcrossSessions: true,
  };
  const [own, page, dom, net] = VIDEO_SCRIPT_IDS;
  const safety = { ...common, id: net, js: ["ytnet.js"], world: "MAIN" as const };
  if (yt.engine === "own") return [{ ...common, id: own, js: [`youtube${once}.js`], world: "MAIN" as const }, safety];
  return [
    { ...common, id: page, js: [`ubo/page${once}.js`], css: ["ubo/page.css"], world: "MAIN" as const },
    { ...common, id: dom, js: [`ubo/dom${once}.js`], world: "ISOLATED" as const },
    safety,
  ];
}
