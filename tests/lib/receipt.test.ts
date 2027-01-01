import { describe, expect, it } from "vitest";
import { beginPage, blockingRule, commitsPage, MAX_HOSTS, MAX_PATHS, MAX_RULES, MAX_TABS, receiptText, recordBlock, restorePage, ruleInfo, rulesetsOf, sections, splitUrl, type Receipts } from "../../src/lib/receipt";

const req = (url: string, type = "script", rule = "detail-easylist#1") => ({ url, type, rule });

describe("receipt store", () => {
  it("strips query and fragment, groups by host, caps paths", () => {
    const r: Receipts = {};
    beginPage(r, 1, "site.test", 1000);
    recordBlock(r, 1, req("https://ads.example/a.js?uid=42#x"), 1001, false);
    recordBlock(r, 1, req("https://ads.example/a.js?uid=43"), 1002, false);
    recordBlock(r, 1, req("https://ads.example/pixel.gif", "image"), 1003, false);
    for (let i = 0; i < 10; i++) recordBlock(r, 1, req(`https://ads.example/p${i}`), 1004, false);
    const e = r[1].hosts["ads.example"];
    expect(e.count).toBe(13);
    expect(e.types).toEqual({ script: 12, image: 1 });
    expect(e.paths).toHaveLength(MAX_PATHS);
    expect(e.paths.slice(0, 2)).toEqual(["/a.js", "/pixel.gif"]);
    expect(JSON.stringify(r)).not.toMatch(/uid|#x/);
    expect(r[1].blocked).toBe(13);
  });
  it("caps hosts per tab (oldest dropped) and tabs (least recently touched dropped)", () => {
    const r: Receipts = {};
    beginPage(r, 1, "s.test", 1);
    for (let i = 0; i <= MAX_HOSTS; i++) recordBlock(r, 1, req(`https://h${i}.example/`), 2, false);
    expect(Object.keys(r[1].hosts)).toHaveLength(MAX_HOSTS);
    expect(r[1].hosts["h0.example"]).toBeUndefined();
    expect(r[1].hosts[`h${MAX_HOSTS}.example`]).toBeDefined();
    const t: Receipts = {};
    for (let i = 0; i <= MAX_TABS; i++) beginPage(t, i, "s.test", i);
    expect(Object.keys(t)).toHaveLength(MAX_TABS);
    expect(t[0]).toBeUndefined();
  });
  it("resets on a new top-level page", () => {
    const r: Receipts = {};
    beginPage(r, 1, "a.test", 1);
    recordBlock(r, 1, req("https://x.example/"), 2, false);
    beginPage(r, 1, "b.test", 3);
    expect(r[1]).toMatchObject({ site: "b.test", blocked: 0, hosts: {} });
  });
  it("ignores paused, incognito, unknown tabs and bad URLs", () => {
    const r: Receipts = {};
    beginPage(r, 1, "a.test", 1);
    beginPage(r, 2, "b.test", 1, true);
    expect(recordBlock(r, 1, req("https://x.example/"), 2, true)).toBe(false);
    expect(recordBlock(r, 2, req("https://x.example/"), 2, false)).toBe(false);
    expect(recordBlock(r, 9, req("https://x.example/"), 2, false)).toBe(false);
    expect(recordBlock(r, 1, req("data:text/plain,x"), 2, false)).toBe(false);
    expect(r[1].blocked + r[2].blocked).toBe(0);
    expect(splitUrl("nonsense")).toBeNull();
  });
});

describe("page-controlled names", () => {
  it("rejects invalid hosts and survives prototype-key hosts", () => {
    expect(splitUrl("https://__proto__/x")).toBeNull();
    expect(splitUrl("https://127.0.0.1/x")?.host).toBe("127.0.0.1");
    expect(splitUrl("https://ads.example./x")?.host).toBe("ads.example");
    const r: Receipts = {};
    beginPage(r, 1, "s.test", 1);
    for (const h of ["constructor", "tostring", "valueof", "__proto__"]) {
      recordBlock(r, 1, req(`https://${h}/a`), 2, false);
      recordBlock(r, 1, req(`https://${h}/a`), 2, false);
    }
    expect(r[1].hosts["constructor"]).toMatchObject({ count: 2, paths: ["/a"] });
    expect(r[1].blocked).toBe(6); // __proto__ dropped
    expect(({} as Record<string, unknown>).count).toBeUndefined();
    expect(Object.getPrototypeOf(r[1].hosts)).toBe(Object.prototype);
  });
  it("a prototype-key request type is counted as its own key", () => {
    const r: Receipts = {};
    beginPage(r, 1, "s.test", 1);
    recordBlock(r, 1, req("https://a.example/", "constructor"), 2, false);
    expect(r[1].hosts["a.example"].types).toEqual({ constructor: 1 });
  });
});

describe("commitsPage", () => {
  const rec = { site: "a.test", loadedAt: 1, touched: 1, blocked: 0, hosts: {} };
  it("commits only the pending URL, once, ignoring the fragment", () => {
    const p = new Map([[1, "https://a.test/x"]]);
    expect(commitsPage(p, rec, 1, "https://a.test/y")).toBe(false); // pushState
    expect(commitsPage(p, rec, 1, "https://a.test/x#h")).toBe(true);
    expect(commitsPage(p, rec, 1, "https://a.test/x")).toBe(false); // consumed
  });
  it("a request that never commits (204, download) does not reset", () => {
    const p = new Map([[1, "https://a.test/download"]]);
    expect(commitsPage(p, rec, 1, "https://a.test/page#frag")).toBe(false);
  });
  it("falls back to a host change, or to no receipt yet; same host with a receipt and no request does not reset", () => {
    expect(commitsPage(new Map(), rec, 1, "https://b.test/")).toBe(true);
    expect(commitsPage(new Map(), undefined, 1, "https://b.test/")).toBe(true);
    expect(commitsPage(new Map(), rec, 1, "https://a.test/z")).toBe(false);
  });
});

describe("receipt view", () => {
  const maps = { "detail-easylist": [null, "||adnxs.com^$third-party"], "detail-easyprivacy": [null, "||tracker.example^"], "detail-ublock": [null, "||google-analytics.com^"] };
  it("groups by the list whose rule blocked it", () => {
    const r: Receipts = {};
    beginPage(r, 1, "s.test", Date.UTC(2026, 10, 12));
    for (const [u, rule] of [["https://ib.adnxs.com/a", "detail-easylist#1"], ["https://ib.adnxs.com/b", "detail-easylist#1"], ["https://tracker.example/t", "detail-easyprivacy#1"], ["https://www.google-analytics.com/analytics.js", "detail-ublock#1"], ["https://unknown.example/u", "gone#9"]])
      recordBlock(r, 1, req(u, "script", rule), 5, false);
    expect(rulesetsOf(r[1])).toEqual(["detail-easylist", "detail-easyprivacy", "detail-ublock", "gone"]);
    const s = sections(r[1], maps);
    expect(s.map((x) => [x.key, x.rows.map((y) => [y.host, y.count])])).toEqual([
      ["ads", [["ib.adnxs.com", 2]]],
      ["trackers", [["tracker.example", 1]]],
      ["ublock", [["www.google-analytics.com", 1]]],
      ["other", [["unknown.example", 1]]],
    ]);
    expect(s[2].title).toBe("Ads and trackers"); // that list mixes the two, so Clearslip doesn't call it an ad
    expect(s[0].rows[0].info?.filter).toBe("||adnxs.com^$third-party");
    const text = receiptText(r[1], maps);
    expect(text).toContain("Site: s.test");
    expect(text).toContain("Loaded: 2026-11-12T");
    expect(text).toContain("Requests blocked: 5");
    expect(text).toContain("Ads (EasyList)\nib.adnxs.com  2");
    expect(text).toContain("Ads and trackers (uBlock Origin filters)\nwww.google-analytics.com  1");
  });
  it("labels hits of Clearslip's own list", () => {
    const i = { "detail-clearslip-sg": [null, "||copper6.com^$third-party"] };
    const r: Receipts = {};
    beginPage(r, 1, "s.test", Date.UTC(2026, 10, 12));
    recordBlock(r, 1, req("https://bidder.copper6.com/x", "script", "detail-clearslip-sg#1"), 5, false);
    expect(sections(r[1], i).map((x) => [x.key, x.title])).toEqual([["sg", "Clearslip's own list"]]);
    expect(receiptText(r[1], i)).toContain("\nClearslip's own list\nbidder.copper6.com  1");
  });
  it("knows the list of a merged rule, a stand-in and a YouTube rule", () => {
    const m = { compact: [null, [0, 5, "||merged.example^"], [1, 1, "||one.example^"]], transforms: [null, [3, 1, "||x.example^$redirect=noopjs"]] } as never;
    expect(ruleInfo("compact#1", m)).toEqual({ list: "easylist", filter: "||merged.example^ (and 4 more like it)" });
    expect(ruleInfo("compact#2", m)).toEqual({ list: "easyprivacy", filter: "||one.example^" });
    expect(ruleInfo("transforms#1", m)?.list).toBe("ublock");
    expect(ruleInfo("_session#1", m)?.list).toBe("ublock");
    expect(ruleInfo("compact#9", m)).toBeUndefined();
    expect(ruleInfo("elsewhere#1", m)).toBeUndefined();
  });
  it("counts only rules that block", () => {
    const quiet = { "detail-easylist": [2, 3] };
    expect(blockingRule({ rulesetId: "detail-easylist", ruleId: 1 }, quiet)).toBe("detail-easylist#1");
    expect(blockingRule({ rulesetId: "detail-easylist", ruleId: 2 }, quiet)).toBeNull();
    expect(blockingRule({ rulesetId: "_dynamic", ruleId: 1 }, quiet)).toBeNull();
    expect(blockingRule({ rulesetId: "_session", ruleId: 1 }, quiet)).toBe("_session#1");
  });
  it("keeps a few rules per host", () => {
    const r: Receipts = {};
    beginPage(r, 1, "s.test", 1);
    for (let i = 0; i < 20; i++) recordBlock(r, 1, req("https://a.example/", "script", `compact#${i % 9}`), 2, false);
    expect(r[1].hosts["a.example"].rules).toHaveLength(MAX_RULES);
  });
});

describe("restorePage", () => {
  it("starts an empty flagged receipt for the restored site, dropping the previous page's data", () => {
    const r: Receipts = {};
    beginPage(r, 1, "a.test", 1);
    recordBlock(r, 1, req("https://x.example/"), 2, false);
    restorePage(r, 1, "a.test", 3);
    expect(r[1]).toMatchObject({ site: "a.test", blocked: 0, hosts: {}, restored: true });
  });
});

import { hostCount, saveReceipts } from "../../src/lib/receipt";

describe("receipt cap and quota", () => {
  it("flags a capped host list and shows 200+", () => {
    const r: Receipts = {};
    beginPage(r, 1, "s.test", 1);
    for (let i = 0; i < MAX_HOSTS; i++) recordBlock(r, 1, req(`https://h${i}.example/x.js`), 2, false);
    expect(r[1].capped).toBeUndefined();
    expect(hostCount(r[1])).toBe(String(MAX_HOSTS));
    recordBlock(r, 1, req("https://extra.example/x.js"), 3, false);
    expect(r[1].capped).toBe(true);
    expect(hostCount(r[1])).toBe(`${MAX_HOSTS}+`);
    expect(receiptText(r[1], {})).toContain(`Tracker hosts: ${MAX_HOSTS}+`);
  });
  it("on a failed write trims the oldest tabs and retries once", async () => {
    const r: Receipts = {};
    for (let i = 1; i <= 4; i++) beginPage(r, i, "s.test", i * 10);
    const writes: string[][] = [];
    let fail = true;
    await saveReceipts(async (v) => {
      writes.push(Object.keys(v.receipts));
      if (fail) {
        fail = false;
        throw new Error("QUOTA_BYTES quota exceeded");
      }
    }, r);
    expect(writes).toEqual([["1", "2", "3", "4"], ["3", "4"]]);
  });
  it("gives up after one retry", async () => {
    const r: Receipts = {};
    beginPage(r, 1, "s.test", 1);
    let calls = 0;
    await expect(saveReceipts(async () => { calls++; throw new Error("x"); }, r)).rejects.toThrow();
    expect(calls).toBe(2);
  });
});

import { pendingFromJson, pendingToJson, setPending } from "../../src/lib/receipt";

describe("pending navigations", () => {
  it("round-trips through JSON, is bounded, and skips junk and huge URLs", () => {
    const m = new Map<number, string>();
    for (let i = 0; i < MAX_TABS + 3; i++) setPending(m, i, `https://s.test/${i}`);
    expect(m.size).toBe(MAX_TABS);
    expect(m.has(0)).toBe(false);
    setPending(m, 999, "https://s.test/" + "a".repeat(3000));
    expect(m.has(999)).toBe(false);
    expect(pendingFromJson(JSON.parse(JSON.stringify(pendingToJson(m))))).toEqual(m);
    expect(pendingFromJson({ x: "u", 3: 7, 4: "https://a.test/" })).toEqual(new Map([[4, "https://a.test/"]]));
    expect(pendingFromJson(null).size).toBe(0);
  });
});
