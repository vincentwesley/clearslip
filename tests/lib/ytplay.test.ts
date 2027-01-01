import { describe, expect, it } from "vitest";
import { PlaybackFix, VARIANTS, isPlayerRequest, playability, videoIdOf, type PlayerRequest } from "../../src/lib/ytplay";

const request = (client = "WEB", extra: Record<string, unknown> = {}): PlayerRequest =>
  ({
    videoId: "abc",
    context: { client: { clientName: client, clientVersion: "2.2026" } },
    playbackContext: { contentPlaybackContext: { html5Preference: "HTML5_PREF_WANTS" } },
    ...extra,
  }) as PlayerRequest;

const LINK = { navigationEndpoint: { commandMetadata: { webCommandMetadata: { url: "https://support.google.com/youtube/answer/3037019" } } } };
const refusal = (wrap = false) => {
  const r = { playabilityStatus: { status: "UNPLAYABLE", errorScreen: { playerErrorMessageRenderer: { reason: { simpleText: "Something went wrong" }, subreason: { runs: [{ text: "Learn more", ...LINK }] } } } }, videoDetails: { videoId: "abc" } };
  return wrap ? { playerResponse: r } : r;
};

describe("isPlayerRequest", () => {
  it("matches desktop and embedded player requests only", () => {
    expect(isPlayerRequest(request())).toBe(true);
    expect(isPlayerRequest(request("WEB_EMBEDDED_PLAYER"))).toBe(true);
    expect(isPlayerRequest(request("MWEB"))).toBe(false);
    expect(isPlayerRequest(request("WEB_REMIX"))).toBe(false);
    expect(isPlayerRequest({ context: { client: { clientName: "WEB" } }, browseId: "FEwhat_to_watch" })).toBe(false);
    expect(isPlayerRequest({ videoId: "abc", context: { client: { clientName: "WEB" } } })).toBe(false); // /next, not /player
    expect(isPlayerRequest(null)).toBe(false);
    expect(isPlayerRequest("x")).toBe(false);
  });
});

describe("variants", () => {
  it("channel-screen sets the client screen", () => {
    const r = request("WEB", { });
    r.context.client.clientScreen = "WATCH";
    expect(VARIANTS[0].apply(r)).toBe(true);
    expect(r.context.client.clientScreen).toBe("CHANNEL");
  });
  it("params variants never overwrite a request's own params (Shorts, playlists)", () => {
    for (const v of VARIANTS.slice(1)) {
      const own = request("WEB", { params: "8AEB" });
      expect(v.apply(own)).toBe(false);
      expect(own.params).toBe("8AEB");
      const free = request("WEB");
      expect(v.apply(free)).toBe(true);
      expect(typeof free.params).toBe("string");
    }
  });
  it("params-b is desktop only", () => {
    expect(VARIANTS[2].apply(request("WEB_EMBEDDED_PLAYER"))).toBe(false);
  });
  it("names are unique", () => {
    expect(new Set(VARIANTS.map((v) => v.name)).size).toBe(VARIANTS.length);
  });
});

describe("playability", () => {
  it("reads OK, the refusal and the old wall", () => {
    expect(playability({ playabilityStatus: { status: "OK" } })).toBe("ok");
    expect(playability(refusal())).toBe("refused");
    expect(playability(refusal(true))).toBe("refused");
    expect(playability({ playabilityStatus: { status: "ERROR", errorScreen: { enforcementMessageViewModel: {} } } })).toBe("enforcement");
  });
  it("leaves other refusals alone (age gate, private, captcha)", () => {
    expect(playability({ playabilityStatus: { status: "LOGIN_REQUIRED", reason: "Sign in to confirm your age" } })).toBe("other");
    expect(playability({ playabilityStatus: { status: "ERROR", reason: "Video unavailable" } })).toBe("other");
    const captcha = { playabilityStatus: { status: "UNPLAYABLE", errorScreen: { playerErrorMessageRenderer: { playerCaptchaViewModel: {}, subreason: { runs: [LINK] } } } } };
    expect(playability(captcha)).toBe("other");
  });
  it("is undefined for anything that is not a player response", () => {
    expect(playability({ contents: [] })).toBeUndefined();
    expect(playability(null)).toBeUndefined();
    expect(playability([])).toBeUndefined();
  });
});

describe("videoIdOf", () => {
  it("finds the id directly or under playerResponse", () => {
    expect(videoIdOf(refusal())).toBe("abc");
    expect(videoIdOf(refusal(true))).toBe("abc");
    expect(videoIdOf({ videoDetails: { videoId: "" } })).toBeUndefined();
    expect(videoIdOf({})).toBeUndefined();
  });
});

describe("PlaybackFix", () => {
  it("leaves requests alone until a refusal", () => {
    const f = new PlaybackFix();
    const r = request();
    expect(f.current).toBeUndefined();
    expect(f.edit(r)).toBeUndefined();
    expect(r.context.client.clientScreen).toBeUndefined();
  });
  it("moves to the next variant on each refusal and gives up after trying them all", () => {
    const f = new PlaybackFix();
    const names: (string | undefined)[] = [];
    for (let i = 0; i < VARIANTS.length; i++) {
      expect(f.refused("abc")).toBe(true);
      names.push(f.current?.name);
    }
    expect(names).toEqual(VARIANTS.map((v) => v.name));
    expect(f.refused("abc")).toBe(false);
  });
  it("keeps a variant that played and counts tries per video", () => {
    const f = new PlaybackFix();
    f.refused("abc");
    f.played("abc");
    expect(f.current?.name).toBe(VARIANTS[0].name);
    const r = request();
    expect(f.edit(r)).toBe(VARIANTS[0].name);
    expect(r.context.client.clientScreen).toBe("CHANNEL");
    expect(f.edit({ videoId: "x" })).toBeUndefined(); // not a player request
    for (let i = 0; i < VARIANTS.length; i++) expect(f.refused("other")).toBe(true);
    expect(f.refused("other")).toBe(false);
    expect(f.refused("abc")).toBe(true); // abc's count was cleared when it played
  });
});
