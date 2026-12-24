import { afterEach, describe, expect, it, vi } from "vitest";
import { readYoutube, youtubeState } from "../../src/lib/ytstatus";

/** Runs the reader the way the popup does: from its own source text alone, in a page with this player and data. */
function read(o: { response?: unknown; classes?: string[]; initial?: unknown; data?: unknown; path?: string; player?: boolean }) {
  vi.stubGlobal("window", { ytInitialPlayerResponse: o.initial, ytInitialData: o.data });
  vi.stubGlobal("location", { pathname: o.path ?? "/watch" });
  const el = { getPlayerResponse: () => o.response, classList: { contains: (c: string) => o.classes?.includes(c) ?? false } };
  const want = o.path?.startsWith("/shorts/") ? "#shorts-player" : "#movie_player";
  vi.stubGlobal("document", { querySelector: (s: string) => (o.player !== false && s === want ? el : null) });
  return youtubeState((0, eval)(`(${readYoutube.toString()})`)());
}
afterEach(() => void vi.unstubAllGlobals());

const status = (s: string, more = {}) => ({ playabilityStatus: { status: s, ...more } });
const logo = (iconType: string) => ({ topbar: { desktopTopbarRenderer: { logo: { topbarLogoRenderer: { iconImage: { iconType } } } } } });

describe("YouTube status", () => {
  it("a video that plays", () => {
    expect(read({ response: status("OK") })).toBe("ok");
    expect(read({ response: status("OK"), path: "/shorts/abc" })).toBe("ok");
    expect(read({ player: false, initial: status("OK") })).toBe("ok"); // the player is not drawn yet
  });
  it("an ad on screen", () => {
    expect(read({ response: status("OK"), classes: ["ad-showing"] })).toBe("ad");
    expect(read({ response: status("OK"), classes: ["ad-interrupting"] })).toBe("ad");
  });
  it("a video that is held back is slow only after a few looks in a row", () => {
    const r = { premium: false, status: "OK", refused: false, ad: false, waiting: true };
    expect([1, 3, 4, 9].map((n) => youtubeState(r, n))).toEqual(["ok", "ok", "slow", "slow"]);
    expect(youtubeState({ ...r, refused: true }, 9)).toBe("refused");
  });
  it("both ways YouTube refuses an ad blocker", () => {
    expect(read({ response: status("UNPLAYABLE", { reason: "Something went wrong", errorScreen: { url: "https://support.google.com/youtube/answer/3037019" } }) })).toBe("refused");
    expect(read({ response: status("ERROR", { errorScreen: { enforcementMessageViewModel: {} } }) })).toBe("refused");
    expect(read({ response: status("ERROR") })).toBe("refused"); // Clearslip took the warning out already
  });
  it("a video that can't be played for its own reasons is not called a refusal", () => {
    expect(read({ response: status("LOGIN_REQUIRED", { reason: "Sign in to confirm your age" }) })).toBe("unplayable");
    expect(read({ response: status("ERROR", { reason: "Video unavailable", errorScreen: { x: 1 } }) })).toBe("unplayable");
  });
  it("no video on the page", () => {
    expect(read({ player: false, path: "/" })).toBe("no-video");
    expect(read({ response: undefined, path: "/" })).toBe("no-video");
  });
  it("a Premium account, whatever the player says", () => {
    expect(read({ response: status("OK"), data: logo("YOUTUBE_PREMIUM_LOGO") })).toBe("premium");
    expect(read({ response: status("OK"), data: logo("YOUTUBE_LOGO") })).toBe("ok");
  });
});
