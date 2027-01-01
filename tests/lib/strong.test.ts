import { describe, expect, it } from "vitest";
import { cleanHtml, cleanJson, strongHost, STRONG_PATTERNS } from "../../src/lib/strong";

const page = (player: string, data = "{}") => `<!doctype html><script nonce="a">var ytInitialPlayerResponse = ${player};var meta = document.createElement('meta');</script><script>var ytInitialData = ${data};</script><script src="/s/player/base.js"></script>`;

describe("Strong mode's cleaning", () => {
  it("takes the ads out of the page's own data and leaves the rest byte for byte", () => {
    const ok = String.raw`{"videoDetails":{"title":"a \"}\" b \\"},"playabilityStatus":{"status":"OK"}}`;
    const got = cleanHtml(page(ok.replace(/\}$/, ',"adPlacements":[{"x":"};"}],"adSlots":[1]}')));
    expect(got).toBe(page(ok));
  });
  it("keeps the script it writes into in one piece", () => {
    const got = cleanHtml(page('{"t":"\\u003c/script>\\u003c!--","adSlots":[1]}')) as string;
    expect(got).toContain('{"t":"\\u003c/script>\\u003c!--"}');
    expect(got.match(/<\/script>/g)).toHaveLength(3);
  });
  it("passes on what has no ads, isn't whole, or belongs to a Premium account", () => {
    expect(cleanHtml(page('{"a":1}'))).toBeNull();
    expect(cleanHtml("<p>nothing here</p>")).toBeNull();
    expect(cleanHtml('<script>var ytInitialPlayerResponse = {"adSlots":[1]')).toBeNull();
    const premium = '{"topbar":{"desktopTopbarRenderer":{"logo":{"topbarLogoRenderer":{"iconImage":{"iconType":"YOUTUBE_PREMIUM_LOGO"}}}}}}';
    expect(cleanHtml(page('{"adSlots":[1]}', premium))).toBeNull();
  });
  it("cleans data calls", () => {
    expect(cleanJson('{"adPlacements":[1],"streamingData":{"a":1}}')).toBe('{"streamingData":{"a":1}}');
    expect(cleanJson('{"a":1}')).toBeNull();
    expect(() => cleanJson("not json")).toThrow(); // the caller passes the answer on
  });
  it("looks into YouTube's own pages only", () => {
    for (const u of ["https://www.youtube.com/watch?v=a", "https://m.youtube.com/", "https://music.youtube.com/"]) expect(strongHost(u)).toBeTruthy();
    for (const u of ["http://www.youtube.com/", "https://accounts.google.com/", "https://studio.youtube.com/", "https://www.youtube.com.evil.example/", "https://notyoutube.com", "", undefined]) expect(strongHost(u)).toBeNull();
    for (const p of STRONG_PATTERNS) expect(p.urlPattern).toMatch(/^https:\/\/(www|m|music)\.youtube\.com\//);
  });
});
