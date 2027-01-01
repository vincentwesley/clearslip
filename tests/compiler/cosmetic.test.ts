import { describe, expect, it } from "vitest";
import { compileCosmetic, parseCosmetic, safeSelectors, toCss } from "../../src/compiler/cosmetic";

describe("parseCosmetic", () => {
  it("ignores comments and network filters", () => {
    for (const l of ["", "! c", "[Adblock Plus 2.0]", "||ads.com^$script", "/a##b/", "@@||x.com^$script", "a$b#c"]) expect(parseCosmetic(l)).toBeNull();
  });
  it("generic, specific, negation and exception forms", () => {
    expect(parseCosmetic("##.ad")).toEqual({ kind: "hide", domains: [], notDomains: [], selectors: [".ad"] });
    expect(parseCosmetic("a.com,~b.a.com##div.x, .y")).toEqual({ kind: "hide", domains: ["a.com"], notDomains: ["b.a.com"], selectors: ["div.x", ".y"] });
    expect(parseCosmetic("a.com#@#.ad")).toEqual({ kind: "unhide", domains: ["a.com"], notDomains: [], selectors: [".ad"] });
    expect(parseCosmetic("#@#.ad")).toMatchObject({ kind: "unhide", domains: [] });
  });
  it("allows plain :has() and :not()", () => {
    expect(parseCosmetic("a.com##div:has(> .ad):not(.keep)")).toMatchObject({ kind: "hide", selectors: ["div:has(> .ad):not(.keep)"] });
  });
  it("pure-host network flags", () => {
    expect(parseCosmetic("@@||a.com^$generichide")).toEqual({ kind: "noGeneric", hosts: ["a.com"] });
    expect(parseCosmetic("@@||a.com^$elemhide")).toEqual({ kind: "noCosmetic", hosts: ["a.com"] });
    expect(parseCosmetic("@@||a.com/x^$elemhide")).toBeNull();
    expect(parseCosmetic("@@://localhost/$generichide")).toBeNull();
  });
  const reason = (l: string) => (parseCosmetic(l) as { reason?: string }).reason;
  it("skip reasons", () => {
    expect(reason("a.com#?#div:xpath(//a)")).toBe("procedural-unsupported");
    for (const s of [":has-text(x)", ":-abp-has(x)", ":xpath(//a)", ":matches-css(color: red)", ":upward(2)", ":remove()", ":style(x:y)"]) expect(reason(`a.com##div${s}`)).toBe("procedural");
    expect(reason("a.com##+js(aopr, x)")).toBe("scriptlet");
    expect(reason("a.com#$#body{x:y}")).toBe("scriptlet");
    expect(reason("a.com#%#//scriptlet('x')")).toBe("scriptlet");
    expect(reason("a.com##^script:has-text(x)")).toBe("html-filter");
    expect(reason("goo*gle.*##.ad")).toBe("entity-domain");
    expect(reason("~goo*gle.*,a.com##.ad")).toBe("entity-domain");
  });
  it("rejects anything that could break out of the selector position", () => {
    for (const s of [".a{x:y}", ".a}", ".a/*", "*/.a", ".a@import", ".a\\\nb", "a<b", ".a(", ".a]", '.a[href="x', ".a,", "a\x00b"])
      expect(reason(`##${s}`), s).toBe("unsafe-selector");
    expect(safeSelectors('a[title="x,y"], b:not(.c, .d)')).toEqual(['a[title="x,y"]', "b:not(.c, .d)"]);
    expect(safeSelectors("a\\,b")).toEqual(["a\\,b"]);
  });
  it("rejects url( tokens", () => {
    expect(safeSelectors("a[b=url(x)]")).toBeNull();
    expect(safeSelectors("a:not(URL(')'))")).toBeNull();
  });
  it("rejects a trailing backslash", () => {
    expect(safeSelectors(".a\\")).toBeNull();
    expect(safeSelectors(".a\\\\")).toEqual([".a\\\\"]);
  });
});

describe("compileCosmetic", () => {
  const r = compileCosmetic([
    { id: "easylist", text: "##.ad\n##.ad\n##.gone\n#@#.gone\na.com##.x\na.com,~s.a.com##.y\nb.com#@#.ad\n@@||c.com^$generichide\n@@||d.com^$elemhide\ne.com##:xpath(x)\n" },
  ]);
  it("dedupes, applies global exceptions and fills the tables", () => {
    expect(r.generic).toEqual([".ad"]);
    expect(r.specific).toEqual({
      hide: { "a.com": [".x", ".y"] },
      unhide: { "b.com": [".ad"] },
      notHide: { "s.a.com": [".y"] },
      genericOff: { "b.com": [".ad"] },
      noGeneric: ["c.com"],
      noCosmetic: ["d.com"],
    });
    expect(r.report).toMatchObject({ generic: 1, specificHosts: 1, specificRules: 2, exceptions: 4, noGeneric: 1, noCosmetic: 1, skipped: { procedural: 1 } });
  });
  it("redefined tables: negations, global exceptions, genericOff, negated-only exceptions", () => {
    const x = compileCosmetic([
      {
        id: "easylist",
        text: ["##.g", "##.h", "##.gone", "a.com##.gone", "~n.com##.g", "a.com,~s.a.com##.p", "a.com,~s.a.com##.g", "#@#.gone", "x.com#@#.h", "x.com#@#.other", "~y.com#@#.g"].join("\n"),
      },
    ]);
    expect(x.generic).toEqual([".g", ".h"]);
    expect(x.specific.hide).toEqual({ "a.com": [".p", ".g"] }); // .gone removed everywhere
    expect(x.specific.unhide).toEqual({ "n.com": [".g"], "x.com": [".h", ".other"] });
    expect(x.specific.notHide).toEqual({ "s.a.com": [".p", ".g"] });
    expect(x.specific.genericOff).toEqual({ "n.com": [".g"], "x.com": [".h"] });
    expect(x.report.skipped).toEqual({ "exception-negated-only": 1 });
    expect(x.report).toMatchObject({ generic: 2, specificHosts: 1, exceptions: 3 });
  });
  it("plain names share a rule, 100 at a time; anything else has its own, so one the browser rejects can't disable others", () => {
    const D = "{display:none!important}";
    expect(toCss([".a", "b", "#c-d", ".970x250", "a[href^='x']"])).toBe(`b${D}\n.970x250${D}\na[href^='x']${D}\n.a,#c-d${D}`);
    expect(toCss(Array.from({ length: 150 }, (_, i) => `.n${i}`)).split("\n").map((r) => r.split(",").length)).toEqual([100, 50]);
  });
  it("a rule with a block of its own keeps its place", () => {
    expect(toCss([".a", ".b{color:red}", ".c"])).toBe(".a{display:none!important}\n.b{color:red}\n.c{display:none!important}");
  });
});
describe("procedural filters", () => {
  const p = (l: string) => parseCosmetic(l) as Record<string, unknown>;
  it("has-text plain and regex, aliases", () => {
    expect(p("a.com#?#div.x:has-text(Sponsored)")).toMatchObject({ kind: "proc", domains: ["a.com"], node: { c: "div.x", o: [["t", "Sponsored"]] } });
    expect(p("a.com#?#div:-abp-contains(Ad (x))")).toMatchObject({ node: { c: "div", o: [["t", "Ad (x)"]] } });
    expect(p("a.com#?#div:has-text(/ad\b/i)")).toMatchObject({ node: { o: [["r", "ad\b", "i"]] } });
    expect(p("a.com#?#:has-text(x)")).toMatchObject({ node: { c: "*" } });
  });
  it("nested has and mixed steps", () => {
    expect(p("a.com#?#div:has(span:has-text(Ad)):has-text(x)")).toMatchObject({
      node: { c: "div", o: [["h", { c: "span", o: [["t", "Ad"]] }], ["t", "x"]] },
    });
    expect(p("a.com#?#div:-abp-has(a:-abp-contains(y))")).toMatchObject({ node: { o: [["h", { c: "a", o: [["t", "y"]] }]] } });
  });
  it("exceptions and negated domains", () => {
    expect(p("a.com#@?#div:has-text(x)")).toMatchObject({ kind: "proc", exception: true, key: "div:has-text(x)" });
    const r = compileCosmetic([{ id: "easylist", text: "a.com,~b.a.com#?#div:has-text(x)\na.com#@?#div:has-text(x)" }]);
    expect(r.procedural.hide["a.com"]).toEqual([{ k: "div:has-text(x)", c: "div", o: [["t", "x"]] }]);
    expect(r.procedural.unhide).toEqual({ "a.com": ["div:has-text(x)"], "b.a.com": ["div:has-text(x)"] });
    expect(r.report.proceduralRules).toBe(1);
  });
  it("plain :has becomes ordinary CSS", () => {
    expect(p("a.com#?#div:has(> a.ad)")).toMatchObject({ kind: "hide", selectors: ["div:has(> a.ad)"] });
    expect(p("a.com#?#div:-abp-has(a.ad)")).toMatchObject({ kind: "hide", selectors: ["div:has(a.ad)"] });
    expect(p("a.com#@?#div:has(a.ad)")).toMatchObject({ kind: "unhide" });
  });
  it("rejects unsupported and unsafe forms with a reason", () => {
    const reason = (l: string) => p(l).reason;
    expect(reason("a.com#?#div:xpath(//a)")).toBe("procedural-unsupported");
    expect(reason("a.com#?#div:matches-css(color: red)")).toBe("procedural-unsupported");
    expect(reason("a.com#?#div:has-text(x):upward(2)")).toBe("procedural-unsupported");
    expect(reason("a.com#?#div:has-text(x) > a")).toBe("procedural-unsupported");
    expect(reason("a.com#?#div:not(:has-text(x))")).toBe("procedural-unsupported");
    expect(reason("a.com#?#div:has-text(/[/)")).toBe("procedural-regex");
    expect(reason("a.com#?#div:has-text(/a/g)")).toBe("procedural-regex");
    expect(reason("a.com#?#div:has-text(/" + "a".repeat(201) + "/)")).toBe("procedural-regex");
    expect(reason("a.com#?#div:has-text(x")).toBe("procedural-syntax");
    expect(reason("a.com#?#div:has-text()")).toBe("procedural-syntax");
    expect(reason("a.com#?#a, b:has-text(x)")).toBe("unsafe-selector");
    expect(reason("#?#div:has-text(x)")).toBe("procedural-generic");
    expect(reason("a.com#?#div:has(> a:has-text(x))")).toBe("procedural-unsupported");
  });
  it("entity domains expand", () => {
    const r = compileCosmetic([{ id: "easylist", text: "google.*#?#div:has-text(x)" }]);
    expect(Object.keys(r.procedural.hide)).toContain("google.co.uk");
  });
});
