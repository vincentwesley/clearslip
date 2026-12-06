import { describe, expect, it } from "vitest";
import { genericCssScript, genericExcluded, hostPatterns } from "../../src/lib/genericcss";

describe("generic css registration", () => {
  it("builds host and subdomain patterns; IPv4 literals get only the exact one", () => {
    expect(hostPatterns("example.com")).toEqual(["*://example.com/*", "*://*.example.com/*"]);
    expect(hostPatterns("127.0.0.1")).toEqual(["*://127.0.0.1/*"]);
    expect(hostPatterns("localhost")).toEqual(["*://localhost/*", "*://*.localhost/*"]);
  });
  it("excludes paused hosts and list-special hosts, deduped and validated", () => {
    const ex = genericExcluded(["b.test", "a.test", "bad host"], { noCosmetic: ["a.test"], noGeneric: ["c.test"], genericOff: { "d.test": ["#x"] } });
    expect(ex).toEqual(["a.test", "b.test", "c.test", "d.test"]);
  });
  it("registers flash-free in all frames, with the exclusions", () => {
    const s = genericCssScript(["a.test", "127.0.0.1"]);
    expect(s).toMatchObject({ id: "generic-css", matches: ["<all_urls>"], allFrames: true, matchOriginAsFallback: true, runAt: "document_start" });
    expect(s.css).toEqual(["rulesets/cosmetic-generic.css"]);
    expect(s.excludeMatches).toEqual(["*://a.test/*", "*://*.a.test/*", "*://127.0.0.1/*"]);
    expect(genericCssScript([]).excludeMatches).toEqual([]);
  });
});
