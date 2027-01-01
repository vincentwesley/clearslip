import { describe, expect, it } from "vitest";
import { coverRedirectRules, filterRegex, sampleUrl } from "../../src/compiler/covered";
import { parseLists } from "../../src/compiler/emit";

const cover = (...lines: string[]) => {
  const r = coverRedirectRules(parseLists([{ id: "ublock", text: lines.join("\n") }]).filters);
  return { kept: r.kept.filter((f) => f.redirect?.rule), uncovered: r.uncovered.map((f) => f.raw) };
};

describe("filterRegex", () => {
  it("reads anchors, separators and wildcards the way Chrome does", () => {
    expect(filterRegex("||ads.example^").test("https://x.ads.example/a")).toBe(true);
    expect(filterRegex("||ads.example^").test("https://bads.example/a")).toBe(false);
    expect(filterRegex("||ads.example^").test("https://ads.example.com/")).toBe(false);
    expect(filterRegex("|https://a.example/").test("https://a.example/x")).toBe(true);
    expect(filterRegex("/ad/*.gif|").test("https://a.example/ad/b/c.gif")).toBe(true);
    expect(filterRegex("/ad/*.gif|").test("https://a.example/ad/c.gif?x")).toBe(false);
    expect(filterRegex("/Ad.").test("https://a.example/ad.js")).toBe(true);
    expect(filterRegex("/Ad.", true).test("https://a.example/ad.js")).toBe(false);
  });
});

describe("sampleUrl", () => {
  it("gives an address its own pattern matches", () => {
    for (const p of ["||a.example^", "||a.example/x/*/y.js", "||a.example", "/ads/banner.", "*/assets.a.example/", "|https://a.example/b^c", "&adid=", "||a.example/x|"])
      expect(filterRegex(p).test(sampleUrl(p)), `${p} -> ${sampleUrl(p)}`).toBe(true);
  });
});

describe("coverRedirectRules", () => {
  it("keeps a redirect-rule whose address is blocked", () => {
    expect(cover("||ads.example^", "||ads.example/lib.js$script,redirect-rule=noopjs").kept).toHaveLength(1);
    expect(cover("/lib/ads.js", "||a.example/lib/ads.js$script,redirect-rule=noopjs").kept).toHaveLength(1);
  });
  it("leaves out one that would answer requests nobody blocks", () => {
    // The real rule and what it would have done: every script of the sites that load from assets.sidearmsports.com, emptied.
    expect(cover("||cloudfront.net/assets.sidearmsports.com/*/bettor_detector.$script,3p", "*/assets.sidearmsports.com/$script,redirect-rule=noopjs").uncovered).toHaveLength(1);
    expect(cover("||a.example/ads/", "||a.example^$image,redirect-rule=1x1.gif").uncovered).toHaveLength(1);
  });
  it("asks for the same types, party and sites", () => {
    expect(cover("||a.example^$image", "||a.example^$script,redirect-rule=noopjs").uncovered).toHaveLength(1);
    expect(cover("||a.example^$~script", "||a.example^$script,redirect-rule=noopjs").uncovered).toHaveLength(1);
    expect(cover("||a.example^$3p", "||a.example^$script,1p,redirect-rule=noopjs").uncovered).toHaveLength(1);
    expect(cover("||a.example^$domain=b.example", "||a.example^$script,redirect-rule=noopjs").uncovered).toHaveLength(1);
    expect(cover("||a.example^$domain=b.example", "||a.example^$script,redirect-rule=noopjs,domain=www.b.example").kept).toHaveLength(1);
  });
  it("takes over what the block leaves out", () => {
    expect(cover("||a.example^$3p,domain=~c.example", "||a.example^$script,redirect-rule=noopjs").kept[0]).toMatchObject({ thirdParty: true, notDomains: ["c.example"] });
  });
  it("leaves plain redirects and everything else alone", () => {
    const { filters } = parseLists([{ id: "ublock", text: "||a.example^$script,redirect=noopjs\n||b.example^\n@@||c.example^" }]);
    expect(coverRedirectRules(filters).kept).toEqual(filters);
  });
});
