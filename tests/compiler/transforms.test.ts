import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile } from "../../src/compiler/emit.ts";
import { parseCosmetic } from "../../src/compiler/cosmetic.ts";
import { ENTITY_TLDS, parseLine } from "../../src/compiler/parse.ts";
import { SURROGATES } from "../../src/compiler/surrogates.ts";
import { PRIORITY } from "../../src/compiler/to-dnr.ts";
import { MAIN_LISTS } from "../../src/compiler/types.ts";
import { SITE_RULE_PRIORITY } from "../../src/lib/site";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url));
const lists = (text: string) => [{ id: "easyprivacy" as const, text }];
const run = (text: string) => compile(lists(text), { generatedAt: "t" });

describe("redirect surrogates", () => {
  it("maps aliases and drops the :priority suffix", () => {
    const f = (l: string) => { const r = parseLine(l, "easylist"); return r?.ok ? r.filter : null; };
    expect(f("||a.com^$redirect=noopjs:5")?.redirect).toEqual({ file: "noop.js", rule: false });
    expect(f("||a.com/t.gif$redirect-rule=1x1-transparent.gif")?.redirect).toEqual({ file: "1x1.gif", rule: true });
    expect(parseLine("||a.com^$redirect=noopjson", "easylist")).toEqual({ ok: false, reason: "option-redirect" });
    expect(parseLine("@@||a.com^$redirect=noopjs", "easylist")).toEqual({ ok: false, reason: "option-redirect" });
  });
  it("emits one redirect to the surrogate with matching types, above plain blocks", () => {
    const r = run("||a.com^$redirect=noopjs\n||b.com^$redirect=nooptext,image\n||c.com^$redirect=google-ima3,script");
    expect(r.rulesets.compact).toEqual([]);
    const [a, c] = r.rulesets.transforms;
    expect(a.action).toEqual({ type: "redirect", redirect: { extensionPath: "/surrogates/noop.js" } });
    expect(a.condition.resourceTypes).toEqual(["script"]);
    expect(a.priority).toBeGreaterThan(PRIORITY.block);
    expect(c.action.redirect).toEqual({ extensionPath: "/surrogates/google-ima.js" });
    expect(r.report.perList.easyprivacy.skipped["redirect-type"]).toBe(1); // nooptext cannot serve an image
    expect(r.rulesets.transforms).toHaveLength(2);
  });
  it("only ships surrogates that exist", () => {
    for (const f of Object.keys(SURROGATES)) expect(existsSync(new URL(`../../static/surrogates/${f}`, import.meta.url)), f).toBe(true);
  });
});

describe("removeparam", () => {
  it("groups params with identical conditions, ignores regex/negated/bare forms", () => {
    const r = run("$removeparam=utm_source\n$removeparam=fbclid\n||a.com^$removeparam=x\n$removeparam=/^y/\n$removeparam=~z\n$removeparam");
    expect(r.rulesets.transforms).toHaveLength(2);
    expect(r.rulesets.transforms[0].action.redirect).toEqual({ transform: { queryTransform: { removeParams: ["utm_source", "fbclid"] } } });
    expect(r.rulesets.transforms[0].condition.resourceTypes).toEqual(["main_frame", "sub_frame"]);
    expect(r.rulesets.transforms[1].condition.urlFilter).toBe("||a.com^");
    expect(r.rulesets.compact).toEqual([]);
    expect(r.maps.transforms[1]).toEqual([1, 2, "$removeparam=utm_source"]);
  });
  it("keeps xmlhttprequest only when the filter names it", () => {
    const r = run("||a.com^$removeparam=q,xmlhttprequest");
    expect(r.rulesets.transforms[0].condition.resourceTypes).toEqual(["xmlhttprequest"]);
  });
});

describe("pause bypasses transforms", () => {
  it("the per-site allowAllRequests rule outranks every compiled priority", () => {
    expect(SITE_RULE_PRIORITY).toBeGreaterThan(Math.max(...Object.values(PRIORITY)));
  });
});

describe("entity domains", () => {
  it("expands google.* in network and cosmetic filters", () => {
    const p = parseLine("||ads.x.com^$domain=google.*|~maps.google.*", "easylist");
    expect(p?.ok && p.filter.domains).toEqual(ENTITY_TLDS.map((t) => `google.${t}`));
    expect(p?.ok && p.filter.notDomains).toHaveLength(ENTITY_TLDS.length);
    const c = parseCosmetic("google.*##.ad");
    expect(c && "domains" in c && c.domains).toContain("google.co.uk");
    expect(parseLine("||a.com^$domain=goo*gle.*", "easylist")).toEqual({ ok: false, reason: "domain-entity" });
  });
});

describe("list integrity", () => {
  it("every list file matches the sha256 in lists/SOURCES.json", () => {
    const sources: { id: string; sha256: string }[] = JSON.parse(read("lists/SOURCES.json").toString());
    for (const id of MAIN_LISTS.filter((x) => x !== "ublock")) {
      const got = createHash("sha256").update(read(`lists/${id}.txt`)).digest("hex");
      expect(sources.find((s) => s.id === id)?.sha256, id).toBe(got);
    }
  });
});
