// The YouTube part of uBlock Origin's lists: which lines apply, and what the build makes of them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { args, calls, requests } from "../../scripts/ubo-build.ts";
import { asksAgain, condition, parseRule, vendorHash, youtubeLines } from "../../scripts/ubo-lib.ts";
import { parseLine } from "../../src/compiler/parse.ts";
import { toRule } from "../../src/compiler/to-dnr.ts";

const list = readFileSync("vendor/ubo/youtube.txt", "utf8");
const lines = (t: string) => youtubeLines(t).map((l) => l.line);

describe("youtubeLines", () => {
  it("keeps YouTube's lines, with where they came from, and leaves other sites out", () => {
    expect(youtubeLines("! a comment\nexample.com##.ad\nwww.youtube.com##.x\nnotyoutube.com##.y")).toEqual([{ n: 3, line: "www.youtube.com##.x" }]);
  });
  it("follows !#if, !#else and nesting for a Manifest V3 Chrome", () => {
    expect(lines("!#if env_firefox\nyoutube.com##.a\n!#else\nyoutube.com##.b\n!#endif\nyoutube.com##.c")).toEqual(["youtube.com##.b", "youtube.com##.c"]);
    expect(lines("!#if !env_mv3\n!#if env_chromium\nyoutube.com##.a\n!#else\nyoutube.com##.b\n!#endif\n!#else\nyoutube.com##.c\n!#endif")).toEqual(["youtube.com##.c"]);
  });
  it("stops on a condition nobody has looked at, unless that part is left out anyway", () => {
    expect(() => lines("!#if env_new\nyoutube.com##.a\n!#endif")).toThrow(/env_new/);
    expect(lines("!#if env_firefox\n!#if env_new\nyoutube.com##.a\n!#endif\n!#endif")).toEqual([]);
  });
  it("joins conditions from left to right", () => {
    expect(condition("(env_chromium && !env_mobile)")).toBe(true);
    expect(condition("env_firefox || env_safari")).toBe(false);
    expect(condition("cap_html_filtering || env_mv3")).toBe(true);
  });
  it("keeps request rules only when they are about YouTube alone", () => {
    expect(lines("||youtube.com/ad$xhr\n*$script,denyallow=youtube.com,domain=a.example\n||a.example^$domain=youtube.com|b.example\n||a.example^$domain=www.youtube.com")).toEqual(["||youtube.com/ad$xhr", "||a.example^$domain=www.youtube.com"]);
  });
});

describe("the rules in vendor/ubo", () => {
  const all = calls();
  it("are read with uBlock Origin's own argument rules", () => {
    expect(args("rpnt, script, /a\\,b/, \"x, y\", ")).toEqual(["rpnt", "script", "/a,b/", "x, y", ""]);
  });
  it("cover the ad schedule for every way the player gets its data", () => {
    const names = new Set(all.map((c) => c.fn.name));
    for (const n of ["json-prune-fetch-response.js", "json-prune-xhr-response.js", "set-constant.js", "json-prune.js"]) expect([...names], n).toContain(n);
    for (const h of ["www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"]) expect(all.some((c) => c.hosts.includes(h)), h).toBe(true);
  });
  it("mark exactly the rules that ask YouTube again or change how a video is asked for", () => {
    const asks = all.filter((c) => c.asks);
    expect(asks.length).toBeGreaterThan(0);
    expect(new Set(asks.map((c) => c.fn.name))).toEqual(new Set(["trusted-replace-node-text.js", "trusted-edit-inbound-object.js"]));
    for (const c of all.filter((x) => !x.asks)) expect(c.args.join(" ")).not.toMatch(/loadVideoById|clientScreen|reloadxhr|"params"/);
  });
  it("block a few requests, and never one with a date in it, which would go wrong as time passes", () => {
    const all = requests();
    expect(all.length).toBeGreaterThan(2);
    for (const r of all) expect(JSON.stringify(r.condition)).not.toMatch(/expire/);
    expect(all.every((r) => r.action.type === "block")).toBe(true);
  });
  it("lose a rule to its exception", () => {
    expect(calls(["youtube.com##+js(json-prune, a)", "youtube.com#@#+js(json-prune, a)"])).toEqual([]);
  });
  it("name an unknown scriptlet instead of dropping it", () => {
    expect(() => calls(["youtube.com##+js(brand-new, a)"])).toThrow(/brand-new/);
  });
  it("carry their credit, licence and commit", () => {
    const from = JSON.parse(readFileSync("vendor/ubo/SOURCES.json", "utf8")) as { lists: { commit: string }; sha256: string };
    expect(list).toContain("Raymond Hill");
    expect(list).toContain(from.lists.commit);
    expect(vendorHash(), "vendor/ubo holds uBlock Origin's files unchanged: use npm run ubo:update, never edit them").toBe(from.sha256);
    for (const f of ["vendor/ubo/LICENSE", "vendor/ubo/uBlock/LICENSE.txt"]) expect(readFileSync(f, "utf8")).toMatch(/GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  });
});

it("asksAgain leaves hiding rules and ordinary scriptlets alone", () => {
  for (const l of ["youtube.com##.a", "youtube.com##+js(nano-stb, [native code], 17000, 0.001)"]) expect(asksAgain(parseRule(l)!)).toBe(false);
});

it("$method becomes Chrome's request methods", () => {
  const rule = (l: string) => {
    const r = parseLine(l, "easylist");
    return r?.ok ? toRule(r.filter).condition : r?.reason;
  };
  expect(rule("||a.example^$xhr,method=get|HEAD")).toMatchObject({ requestMethods: ["get", "head"] });
  expect(rule("||a.example^$method=~post")).toMatchObject({ excludedRequestMethods: ["post"] });
  expect(rule("||a.example^$method=get|~post")).toBe("option-method");
  expect(rule("||a.example^$method=fetch")).toBe("option-method");
});
