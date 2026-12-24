import { describe, expect, it } from "vitest";
import { cleanExtras, siteLists } from "../../src/lib/extras";
import { entityNames, filesFor, hostOfId, MARK_FILE, registrationsFor, type SiteIndex } from "../../src/lib/sitescripts";

const file = (js: string, world: "MAIN" | "ISOLATED" = "MAIN", list: "ublock" | "cookies" = "ublock") => ({ js, world, list });
const index: SiteIndex = {
  files: [file("a.js"), file("b.js", "ISOLATED"), file("c.js", "MAIN", "cookies")],
  hosts: { "a.example": [0, 2], "sub.a.example": [1], "shop.*": [1], "outer.example>>": [0], "constructor.example": [1] },
};
const names = (host: string, lists = ["ublock"], around: string[] = []) => filesFor(index, lists, host, around).map((f) => f.js);

describe("filesFor", () => {
  it("walks up the host, once per file, in index order", () => {
    expect(names("a.example")).toEqual(["a.js"]);
    expect(names("www.sub.a.example")).toEqual(["a.js", "b.js"]);
    expect(names("nota.example")).toEqual([]);
    expect(names("a.example", ["ublock", "cookies"])).toEqual(["a.js", "c.js"]);
  });
  it("name.* means any ending, two-part ones too", () => {
    for (const h of ["shop.de", "www.shop.com", "shop.co.uk"]) expect(names(h), h).toEqual(["b.js"]);
    for (const h of ["shop.example.de", "myshop.de", "shop"]) expect(names(h), h).toEqual([]);
    expect(entityNames("127.0.0.1")).toEqual([]);
  });
  it("host>> covers the host and the frames inside its pages", () => {
    expect(names("outer.example")).toEqual(["a.js"]);
    expect(names("player.example", ["ublock"], ["www.outer.example"])).toEqual(["a.js"]);
    expect(names("player.example")).toEqual([]);
  });
  it("is not fooled by names every object has", () => {
    expect(names("constructor")).toEqual([]);
    expect(names("toString.valueOf")).toEqual([]);
  });
});

describe("registrationsFor", () => {
  const r = registrationsFor("a.example", index.files);
  it("one per world, for exactly this host, in memory only", () => {
    expect(r.map((x) => [x.world, x.js])).toEqual([["ISOLATED", [MARK_FILE, "b.js"]], ["MAIN", ["a.js", "c.js"]]]);
    for (const x of r) expect(x).toMatchObject({ matches: ["*://a.example/*"], persistAcrossSessions: false, runAt: "document_start", allFrames: true });
    expect(r.map((x) => hostOfId(x.id))).toEqual(["a.example", "a.example"]);
    expect(hostOfId("clearslip-video-page")).toBeUndefined();
  });
  it("leaves the mark even when every file runs in the page's own world", () => {
    expect(registrationsFor("a.example", [index.files[0]]).map((x) => x.js)).toEqual([[MARK_FILE], ["a.js"]]);
  });
});

describe("extras", () => {
  it("the extra lists are off until exactly true, tidying up is on until exactly false", () => {
    for (const v of [undefined, null, 1, "x", [], {}, { cookies: 1, clutter: "true" }]) expect(cleanExtras(v)).toEqual({ cookies: false, clutter: false, boxes: true });
    expect(cleanExtras({ cookies: true, other: 1 })).toEqual({ cookies: true, clutter: false, boxes: true });
    expect(cleanExtras({ boxes: false }).boxes).toBe(false);
    expect(siteLists({ cookies: false, clutter: true, boxes: true })).toEqual(["ublock"]);
    expect(siteLists({ cookies: true, clutter: false, boxes: true })).toEqual(["ublock", "cookies"]);
  });
});
