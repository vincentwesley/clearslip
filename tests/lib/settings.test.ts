import { describe, expect, it } from "vitest";
import { exportText, mergeSettings, readSettings, type Settings } from "../../src/lib/settings";
import { MAX_OFF_SITES } from "../../src/lib/site";
import { MAX_ZAPS_PER_HOST } from "../../src/lib/zaps";

const mine: Settings = { off: ["a.example", "b.example"], zaps: { "news.example": ["div.promo", "#ad"] } };
const none: Settings = { off: [], zaps: {} };

describe("settings file", () => {
  it("comes back exactly as it went out", () => {
    expect(readSettings(exportText(mine))).toEqual({ ok: true, settings: mine });
    expect(readSettings(`\uFEFF${exportText(mine)}`)).toEqual({ ok: true, settings: mine }); // saved again by an editor
  });
  it("refuses anything else, and a file from a newer version", () => {
    for (const t of [undefined, 1, "", "nope", "null", "[]", "{}", '{"kind":"other","version":1}', '{"kind":"clearslip-settings"}'])
      expect(readSettings(t)).toEqual({ ok: false, reason: "not-settings" });
    expect(readSettings('{"kind":"clearslip-settings","version":2}')).toEqual({ ok: false, reason: "newer" });
  });
  it("lets only valid hosts and safe selectors through", () => {
    const file = JSON.stringify({
      kind: "clearslip-settings",
      version: 1,
      pausedSites: ["ok.example", "BAD HOST", 5, "https://x.example/"],
      hiddenItems: { "ok.example": ["div.x", "a{color:red}", "x } body { display:none", 7], "not a host": ["div"], __proto__: ["div"] },
    });
    expect(readSettings(file)).toEqual({ ok: true, settings: { off: ["ok.example"], zaps: { "ok.example": ["div.x"] } } });
  });
});

describe("import", () => {
  it("adds and never removes", () => {
    const r = mergeSettings(mine, { off: ["b.example", "c.example"], zaps: { "news.example": ["#ad", "p.new"], "x.example": ["i"] } });
    expect(r.off).toEqual(["a.example", "b.example", "c.example"]);
    expect(r.zaps).toEqual({ "news.example": ["div.promo", "#ad", "p.new"], "x.example": ["i"] });
    expect(r).toMatchObject({ addedSites: 1, addedRules: 2, skipped: 0 });
  });
  it("is the same the second time, and an empty file changes nothing", () => {
    const once = mergeSettings(none, mine);
    expect(once).toMatchObject({ ...mine, addedSites: 2, addedRules: 2 });
    expect(mergeSettings(once, mine)).toMatchObject({ ...mine, addedSites: 0, addedRules: 0, skipped: 0 });
    expect(mergeSettings(mine, none)).toMatchObject(mine);
  });
  it("keeps what is there when the limits are reached, and says how much stayed out", () => {
    const full = Array.from({ length: MAX_OFF_SITES }, (_, i) => `s${i}.example`).sort();
    const rules = Array.from({ length: MAX_ZAPS_PER_HOST }, (_, i) => `div.c${i}`);
    const r = mergeSettings({ off: full, zaps: { "x.example": rules } }, { off: ["new.example", full[0]], zaps: { "x.example": ["p.more", rules[0]] } });
    expect(r.off).toEqual(full);
    expect(r.zaps).toEqual({ "x.example": rules });
    expect(r.skipped).toBe(2);
  });
});
