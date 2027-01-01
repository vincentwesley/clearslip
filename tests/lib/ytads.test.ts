import { describe, expect, it } from "vitest";
import { AD_KEYS, AD_RENDERERS, isAdItem, isVideoSite, isYoutubeDataApi, isYoutubeApi, isPremium, mightBePremium, mightHaveAds, pruneAds, videoAdScripts } from "../../src/lib/ytads";

describe("pruneAds", () => {
  it("removes the ad schedule at the top level and keeps the video", () => {
    const r = { videoDetails: { videoId: "x" }, streamingData: { formats: [1] }, adPlacements: [{}], playerAds: [{}], adSlots: [{}], adBreakHeartbeatParams: "p" };
    expect(pruneAds(r)).toBe(4);
    expect(r).toEqual({ videoDetails: { videoId: "x" }, streamingData: { formats: [1] } });
  });
  it("finds nested player responses, including inside arrays", () => {
    const r = [{ playerResponse: { adPlacements: [], videoDetails: {} } }, { response: { contents: [{ adSlots: [] }] } }];
    expect(pruneAds(r)).toBe(2);
    expect(r).toEqual([{ playerResponse: { videoDetails: {} } }, { response: { contents: [{}] } }]);
  });
  it("removes the ad-blocker warning and keeps other player messages", () => {
    const r = { auxiliaryUi: { messageRenderers: { enforcementMessageViewModel: { title: "Ad blockers are not allowed" }, other: {} } } };
    expect(pruneAds(r)).toBe(1);
    expect(r).toEqual({ auxiliaryUi: { messageRenderers: { other: {} } } });
    expect(mightHaveAds(JSON.stringify(r) + '"enforcementMessageViewModel"')).toBe(true);
  });
  it("removes every enforcement variant, also sent as a pop-up command, and keeps the video playable", () => {
    const player = {
      playabilityStatus: { status: "OK" },
      streamingData: { adaptiveFormats: [1] },
      adPlacements: [{}],
      auxiliaryUi: { messageRenderers: { bkaEnforcementMessageViewModel: {}, enforcementMessageViewModel: {} } },
    };
    const next = { onResponseReceivedEndpoints: [{ openPopupAction: { popup: { bkaEnforcementMessageViewModel: {} } } }, { signalAction: {} }] };
    expect(pruneAds(player)).toBe(3);
    expect(player).toEqual({ playabilityStatus: { status: "OK" }, streamingData: { adaptiveFormats: [1] }, auxiliaryUi: { messageRenderers: {} } });
    expect(pruneAds(next)).toBe(1);
    expect(next).toEqual({ onResponseReceivedEndpoints: [{ signalAction: {} }] });
    expect(mightHaveAds('{"bkaEnforcementMessageViewModel":{}}')).toBe(true);
    expect(mightHaveAds('{"enforcementMessageViewModel":{}}')).toBe(true);
    expect(mightHaveAds('{"videoDetails":{}}')).toBe(false);
  });
  it("ignores non-objects and survives cycles", () => {
    expect(pruneAds(null)).toBe(0);
    expect(pruneAds("adPlacements")).toBe(0);
    const a: Record<string, unknown> = { adSlots: 1 };
    a.self = a;
    expect(pruneAds(a)).toBe(1);
  });
  it("stops after the node budget", () => {
    const deep = { a: { b: { adSlots: 1 } } };
    expect(pruneAds(deep, 2)).toBe(0);
    expect(pruneAds(deep)).toBe(1);
  });
});

describe("page ads", () => {
  it("drops ad tiles from the home feed and keeps videos", () => {
    const grid = {
      contents: [
        { richItemRenderer: { content: { videoRenderer: { videoId: "a" } } } },
        { richItemRenderer: { content: { adSlotRenderer: { fulfillmentContent: {} } } } },
        { richSectionRenderer: { content: { statementBannerRenderer: {} } } },
        { richItemRenderer: { content: { videoRenderer: { videoId: "b" } } } },
      ],
      masthead: { bannerPromoRenderer: { title: "Try YouTube Premium" } },
    };
    expect(pruneAds(grid)).toBe(3);
    expect(grid).toEqual({
      contents: [
        { richItemRenderer: { content: { videoRenderer: { videoId: "a" } } } },
        { richItemRenderer: { content: { videoRenderer: { videoId: "b" } } } },
      ],
    });
  });
  it("drops search, sidebar, Shorts and side-panel ads and the Premium pop-up", () => {
    const r = {
      search: [{ searchPyvRenderer: {} }, { videoRenderer: {} }],
      sidebar: [{ adSlotRenderer: {} }, { compactVideoRenderer: {} }, { compactPromotedVideoRenderer: {} }],
      shorts: [{ command: { reelWatchEndpoint: { adClientParams: { isAd: true } } } }, { command: { reelWatchEndpoint: { videoId: "s" } } }],
      engagementPanels: [{ engagementPanelSectionListRenderer: { panelIdentifier: "engagement-panel-ads" } }, { engagementPanelSectionListRenderer: { panelIdentifier: "comment-item-section" } }],
      overlay: { mealbarPromoRenderer: {} },
    };
    expect(pruneAds(r)).toBe(6);
    expect(r).toEqual({
      search: [{ videoRenderer: {} }],
      sidebar: [{ compactVideoRenderer: {} }],
      shorts: [{ command: { reelWatchEndpoint: { videoId: "s" } } }],
      engagementPanels: [{ engagementPanelSectionListRenderer: { panelIdentifier: "comment-item-section" } }],
    });
  });
  it("does not treat ordinary items as ads", () => {
    expect(isAdItem({ videoRenderer: { title: "adSlotRenderer" } })).toBe(false);
    expect(isAdItem({ command: { reelWatchEndpoint: { adClientParams: { isAd: false } } } })).toBe(false);
    expect(isAdItem("adSlotRenderer")).toBe(false);
  });
});

describe("mightHaveAds", () => {
  it("only matches the keys as JSON keys", () => {
    expect(mightHaveAds('{"adPlacements":[]}')).toBe(true);
    expect(mightHaveAds('{"title":"playerAds explained"}')).toBe(false);
    expect(mightHaveAds('{"videoDetails":{}}')).toBe(false);
    expect(mightHaveAds('{"contents":[{"adSlotRenderer":{}}]}')).toBe(true);
  });
});

describe("mightHaveAds covers everything pruneAds removes", () => {
  // One fixture per way pruneAds can act. If a new ad key is added to the pruner but not the prefilter, this fails.
  const enforcement = ["enforcementMessageViewModel", "bkaEnforcementMessageViewModel", "newEnforcementMessageViewModel"];
  const fixtures: unknown[] = [
    ...AD_KEYS.map((k) => ({ a: { [k]: [] } })),
    ...[...AD_RENDERERS, ...enforcement].flatMap((k) => [
      { list: [{ [k]: {} }] },
      { list: [{ richItemRenderer: { content: { [k]: {} } } }] },
      { list: [{ richSectionRenderer: { content: { [k]: {} } } }] },
      { list: [{ openPopupAction: { popup: { [k]: {} } } }] },
      { holder: { [k]: {} } },
      { ui: { [k]: { x: 1 } } },
    ]),
    { shorts: [{ command: { reelWatchEndpoint: { adClientParams: { isAd: true } } } }] },
    { panels: [{ engagementPanelSectionListRenderer: { panelIdentifier: "engagement-panel-ads" } }] },
    { panels: [{ engagementPanelSectionListRenderer: { targetId: "engagement-panel-ads" } }] },
  ];
  it.each(fixtures.map((f) => [JSON.stringify(f)]))("%s", (text) => {
    expect(pruneAds(JSON.parse(text))).toBeGreaterThan(0);
    expect(mightHaveAds(text)).toBe(true);
    expect(mightHaveAds(JSON.stringify(JSON.parse(text), null, 2))).toBe(true); // pretty-printed too
  });
  it("still skips ad-free payloads and look-alike values", () => {
    expect(mightHaveAds('{"videoDetails":{"title":"isAd adClientParams"},"panelIdentifier":"engagement-panel-comments"}')).toBe(false);
  });
});

describe("isPremium", () => {
  const page = (iconType: string, bar = "desktopTopbarRenderer") => ({ contents: {}, topbar: { [bar]: { logo: { topbarLogoRenderer: { iconImage: { iconType } } } } } });
  it("goes by the logo in the top bar, on desktop and mobile data", () => {
    expect(isPremium(page("YOUTUBE_PREMIUM_LOGO"))).toBe(true);
    expect(isPremium(page("YOUTUBE_PREMIUM_LOGO", "mobileTopbarRenderer"))).toBe(true);
    expect(isPremium(page("YOUTUBE_LOGO"))).toBe(false);
  });
  it("says nothing about data without a top bar, and is not fooled by the word elsewhere", () => {
    for (const v of [null, 1, "x", {}, { topbar: null }, { topbar: {} }, { contents: ["YOUTUBE_PREMIUM_LOGO"] }]) expect(isPremium(v)).toBeUndefined();
    expect(isPremium({ ...page("YOUTUBE_LOGO"), promo: { iconType: "YOUTUBE_PREMIUM_LOGO" } })).toBe(false);
  });
  it("the text test never misses one", () => {
    expect(mightBePremium(JSON.stringify(page("YOUTUBE_PREMIUM_LOGO")))).toBe(true);
    expect(mightBePremium(JSON.stringify(page("YOUTUBE_LOGO")))).toBe(false);
  });
});

describe("pruning a player response", () => {
  it("keeps the playback data and the refused status", () => {
    const ok = { playabilityStatus: { status: "OK", playableInEmbed: true }, streamingData: { adaptiveFormats: [{ itag: 1 }] }, adPlacements: [{}] };
    pruneAds(ok);
    expect(ok).toEqual({ playabilityStatus: { status: "OK", playableInEmbed: true }, streamingData: { adaptiveFormats: [{ itag: 1 }] } });
    const wall = { playabilityStatus: { status: "ERROR", errorScreen: { enforcementMessageViewModel: {} } } };
    pruneAds(wall);
    expect(wall.playabilityStatus.status).toBe("ERROR");
  });
});

describe("isYoutubeApi", () => {
  it("matches youtubei paths only", () => {
    expect(isYoutubeApi("https://www.youtube.com/youtubei/v1/player?key=1")).toBe(true);
    expect(isYoutubeApi("https://www.youtube.com/watch?v=1")).toBe(false);
    expect(isYoutubeApi("not a url")).toBe(false);
    expect(isYoutubeApi(undefined)).toBe(false);
  });
});

describe("isVideoSite", () => {
  it("covers YouTube's web, mobile, music and embed hosts", () => {
    for (const h of ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "www.youtube-nocookie.com"]) expect(isVideoSite(h)).toBe(true);
    for (const h of ["notyoutube.com", "youtube.com.evil.example", "example.com"]) expect(isVideoSite(h)).toBe(false);
  });
});

describe("pruneAds fails open", () => {
  it("does not throw on a frozen object holding an ad key, and still prunes the rest", () => {
    const frozen = Object.freeze({ adPlacements: [1] });
    const v = { frozen, playerAds: [1], keep: 1 };
    expect(() => pruneAds(v)).not.toThrow();
    expect(frozen.adPlacements).toEqual([1]);
    expect(v).toEqual({ frozen, keep: 1 });
  });
});

describe("videoAdScripts", () => {
  const own = { engine: "own", askAgain: true } as const;
  const ubo = { engine: "ubo", askAgain: true } as const;
  it("runs Clearslip's own script early in the page's own world on YouTube", () => {
    expect(videoAdScripts([], own)[0]).toEqual({
      id: "clearslip-video-ads",
      js: ["youtube.js"],
      matches: ["*://*.youtube.com/*", "*://*.youtube-nocookie.com/*"],
      runAt: "document_start",
      world: "MAIN",
      allFrames: true,
      matchOriginAsFallback: true,
      persistAcrossSessions: true,
    });
  });
  it("runs uBlock Origin's rules in the page and beside it, and never both engines", () => {
    const got = videoAdScripts([], ubo);
    expect(got.map((s) => [s.world, ...s.js])).toEqual([["MAIN", "ubo/page.js"], ["ISOLATED", "ubo/dom.js"], ["MAIN", "ytnet.js"]]);
    expect(got.some((s) => s.id === "clearslip-video-ads")).toBe(false);
  });
  it("uses the files that never ask again when that is switched off", () => {
    expect(videoAdScripts([], { ...own, askAgain: false }).flatMap((s) => s.js)).toEqual(["youtube-once.js", "ytnet.js"]);
    expect(videoAdScripts([], { ...ubo, askAgain: false }).flatMap((s) => s.js)).toEqual(["ubo/page-once.js", "ubo/dom-once.js", "ytnet.js"]);
  });
  it.each([own, ubo])("excludes YouTube hosts the user switched off, with subdomains, and ignores other sites ($engine)", (yt) => {
    for (const s of videoAdScripts(["example.com", "youtube.com", "m.youtube.com", "music.youtube.com", "www.youtube-nocookie.com", "notyoutube.com"], yt))
      expect(s.excludeMatches).toEqual(["*://*.youtube.com/*", "*://*.m.youtube.com/*", "*://*.music.youtube.com/*", "*://*.www.youtube-nocookie.com/*"]);
  });
});

describe("isYoutubeDataApi", () => {
  it("matches the data endpoints only", () => {
    for (const p of ["player", "next", "browse", "reel/reel_item_watch", "get_watch"]) expect(isYoutubeDataApi(`https://www.youtube.com/youtubei/v1/${p}?prettyPrint=false`)).toBe(true);
    for (const p of ["log_event", "att/get", "playerx", "browser"]) expect(isYoutubeDataApi(`https://www.youtube.com/youtubei/v1/${p}`)).toBe(false);
    expect(isYoutubeDataApi(undefined)).toBe(false);
  });
  it("skips short strings that cannot hold a needle", () => {
    expect(mightHaveAds('{"a":1}')).toBe(false);
    expect(mightHaveAds('{"adSlots":[]}')).toBe(true);
  });
});
