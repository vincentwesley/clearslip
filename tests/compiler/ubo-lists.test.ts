// uBlock Origin's lists for every site: what is read, what is left out on purpose, and what the build makes of the page scripts.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { siteScripts } from "../../scripts/ubo-build.ts";
import { expand, filesOf, leftOut, mainLists, uboText, withoutYoutube } from "../../scripts/ubo-lists.ts";
import { parseRule } from "../../scripts/ubo-lib.ts";
import { compile, compileCookies } from "../../src/compiler/emit.ts";
import { parseLine } from "../../src/compiler/parse.ts";
import { toRule } from "../../src/compiler/to-dnr.ts";

const folder = (files: Record<string, string>): URL => {
  const dir = mkdtempSync(join(tmpdir(), "clearslip-lists-"));
  for (const [n, t] of Object.entries(files)) writeFileSync(join(dir, n), t);
  return pathToFileURL(`${dir}/`);
};
const rule = (l: string) => {
  const p = parseLine(l, "ublock");
  if (!p?.ok) throw new Error(`${l}: ${p?.reason}`);
  return toRule(p.filter);
};
const why = (l: string) => {
  const p = parseLine(l, "ublock");
  return p && !p.ok ? p.reason : "ok";
};

describe("expand", () => {
  it("puts included files in place and leaves out what isn't for this browser", () => {
    const dir = folder({
      "a.txt": "! title\n[Adblock]\n##.a\n!#if env_firefox\n##.no\n!#include b.txt\n!#else\n!#include b.txt\n!#endif\n##.z\n",
      "b.txt": "##.b\n!#include c.txt\n",
      "c.txt": "##.c",
    });
    expect(expand("a.txt", dir)).toEqual(["##.a", "##.b", "##.c", "##.z"]);
    expect(new Set(filesOf("a.txt", dir))).toEqual(new Set(["a.txt", "b.txt", "c.txt"]));
  });
  it("says so when a part is never closed", () => {
    expect(() => expand("a.txt", folder({ "a.txt": "!#if env_mv3\n##.a" }))).toThrow(/never closed/);
  });
});

describe("what stays out", () => {
  it.each([
    ["news.example##.paywall-registration-gate", "never"],
    ["news.example##+js(set, paywallGateway.truncateContent, noopFunc)", "never"],
    ["app.example##+js(set, Object.prototype.isPremium, true)", "never"],
    ["site.example##+js(set, AHE.is_member, 1)", "never"],
    ["comics.example##+js(set-cookie, unlock_chapter_guest, 1)", "never"],
    ["files.example##.captcha-page > a", "never"],
    ["shop.example###login-modal", "never"],
    ["a.example##.age-gate", "never"],
    ["||cdn.tinypass.com^$script", "never"],
    ["www.youtube.com##+js(set, a, 1)", "youtube"],
    ["||youtube.com/get_midroll$xhr", "youtube"],
    ["||cdn.example/videoplayback?expire=18000$xhr", "dated"],
    ["youtube.com,a.example##.ad", undefined],
    ["a.example##.ad", undefined],
    ["||captcha-scam.example^$all", undefined], // blocking a scam page is what we want
    ["@@||accounts.example/subscribe^", undefined], // allowing is always fine
  ])("%s -> %s", (line, reason) => expect(leftOut(line)).toBe(reason));
  it("leaves YouTube to its own engine, also in a rule that names other sites too", () => {
    expect(withoutYoutube("www.youtube.com,a.example,youtube-nocookie.com##+js(set, x, 1)")).toBe("a.example##+js(set, x, 1)");
    expect(withoutYoutube("~youtube.com,a.example##.ad")).toBe("~youtube.com,a.example##.ad");
    for (const id of ["ublock", "cookies"] as const) for (const l of uboText(id).split("\n")) expect(parseRule(l)?.hosts.some((h) => /^(?:[a-z]+\.)?youtube(?:-nocookie)?\.com$/.test(h)) ?? false, l).toBe(false);
  });
  it("holds for the whole of today's lists", () => {
    for (const id of ["ublock", "cookies"] as const) {
      const text = uboText(id);
      const page = text.split("\n").map(parseRule).filter((r) => r !== undefined).map((r) => r.scriptlet ?? r.selector ?? "");
      expect(page.length).toBeGreaterThan(5000);
      expect(page.filter((b) => /paywall|captcha|premium|widevine|is_?member|age-?verif/i.test(b))).toEqual([]);
      expect(text.split("\n").filter((l) => !parseRule(l) && l.includes("expire="))).toEqual([]);
    }
  });
});

describe("options uBlock Origin's lists use", () => {
  it("from, to and denyallow", () => {
    expect(rule("*$script,3p,from=a.example|~b.a.example,to=com|~good.com").condition).toMatchObject({ initiatorDomains: ["a.example"], excludedInitiatorDomains: ["b.a.example"], requestDomains: ["com"], excludedRequestDomains: ["good.com"], domainType: "thirdParty" });
    expect(rule("*$script,3p,denyallow=cdn.example|x.example,domain=a.example").condition.excludedRequestDomains).toEqual(["cdn.example", "x.example"]);
  });
  it("$all takes the page and everything it asks for", () => {
    expect(rule("||scam.example^$all").condition.resourceTypes).toEqual(expect.arrayContaining(["main_frame", "sub_frame", "script", "image", "websocket"]));
  });
  it("a redirect that would answer everything on a site is left out", () => {
    expect(why("*$script,redirect-rule=noopjs,domain=a.example")).toBe("redirect-rule-any");
    expect(why("||ads.example^$script,redirect-rule=noopjs,domain=a.example")).toBe("ok");
  });
  it("its own stand-in files, only for its own lists", () => {
    expect(rule("*/fuckadblock.$script,redirect=fuckadblock.js-3.2.0:5").action).toEqual({ type: "redirect", redirect: { extensionPath: "/ubo/res/nofab.js" } });
    expect(rule("||a.example^$frame,redirect=noopframe").action.redirect).toEqual({ extensionPath: "/ubo/res/noop.html" });
    expect(parseLine("||a.example^$frame,redirect=noopframe", "easylist")).toEqual({ ok: false, reason: "option-redirect" });
  });
  it("a regex followed by an option with another regex in it is not taken for one long regex", () => {
    expect(why("/^https:\\/\\/a\\.example\\/_fd$/$xhr,1p,header=X-Id:/^[a-f0-9]{3,8}/")).toBe("option-syntax");
  });
});

describe("the compiled lists", () => {
  const r = compile(mainLists(), { generatedAt: "" });
  it("put uBlock Origin's rules in their own ruleset, and every stand-in file exists", () => {
    expect(r.rulesets["detail-ublock"].length).toBeGreaterThan(8000);
    const files = new Set(r.rulesets.transforms.flatMap((x) => (x.action.redirect && "extensionPath" in x.action.redirect ? [x.action.redirect.extensionPath] : [])));
    for (const f of files) expect(existsSync(f.startsWith("/ubo/res/") ? `vendor/ubo/uBlock/src/web_accessible_resources/${f.slice(9)}` : `static${f}`), f).toBe(true);
  });
  it("never answer or block every request of a whole site by mistake", () => {
    const open = [...r.rulesets["detail-ublock"], ...r.rulesets.transforms].filter((x) => x.action.type !== "allow" && x.action.type !== "allowAllRequests" && !x.condition.urlFilter && !x.condition.regexFilter && !x.condition.requestDomains && !x.condition.initiatorDomains && !JSON.stringify(x.action).includes("removeParams"));
    expect(open).toEqual([]);
  });
  it("keep cookie notices apart", () => {
    const c = compileCookies(uboText("cookies"));
    expect(c.rules.map((x) => x.id)).toEqual(c.rules.map((_, i) => i + 1));
    expect(c.map).toHaveLength(c.rules.length + 1);
    expect(c.cosmetic.generic).not.toEqual([]);
    const main = new Set(r.cosmetic.generic);
    expect(c.cosmetic.generic.filter((s) => /cookie-?(?:banner|consent|notice)/i.test(s) && main.has(s)).length).toBeLessThan(20);
  });
}, 60_000);

describe("siteScripts", () => {
  const lines = [
    "a.example,b.example##+js(set, x, true)",
    "b.example##+js(set, y, true)",
    "c.*,d.example>>##+js(set, x, true)",
    "b.example#@#+js(set, x, true)",
    "~sub.a.example,a.example##+js(aopr, z)",
    "a.example#@#+js()",
    "/^x[0-9]+\\.example$/##+js(set, x, true)",
    "a.example/path##+js(set, x, true)",
  ];
  const got = Object.fromEntries(siteScripts(lines).map((s) => [s.fn.name, s]));
  it("groups calls by scriptlet, with each distinct call once", () => {
    const set = got["set-constant.js"];
    expect(set.args).toEqual([["x", "true"], ["y", "true"]]);
    expect(set.on).toEqual({ "a.example": [0], "b.example": [0, 1], "c.*": [0], "d.example>>": [0] });
    expect(set.world).toBe("MAIN");
  });
  it("keeps exceptions, for one call and for all of them", () => {
    expect(got["set-constant.js"].not).toEqual({ "b.example": [0], "a.example": [-1] });
    expect(got["abort-on-property-read.js"].not).toEqual({ "sub.a.example": [0], "a.example": [-1] });
  });
  it("stops on a scriptlet it doesn't have", () => {
    expect(() => siteScripts(["a.example##+js(brand-new)"])).toThrow(/brand-new/);
  });
  it("vendor/ubo has every file the build needs", () => {
    expect(readFileSync("vendor/ubo/uBlock/src/web_accessible_resources/noeval.js", "utf8")).toContain("eval");
  });
});
