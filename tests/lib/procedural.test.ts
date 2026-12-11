import { describe, expect, it } from "vitest";
import { evaluate, planProcedural, type El } from "../../src/lib/procedural";
import type { PNode, Procedural } from "../../src/compiler/procedural";

// Plain-object DOM: `sel` maps a selector string to the children it returns.
const el = (text: string, kids: Record<string, El[]> = {}, has: Record<string, boolean> = {}): El => ({
  textContent: text,
  querySelectorAll: (s) => kids[s] ?? [],
  matches: (s) => has[s] ?? false,
});

describe("evaluate", () => {
  const a = el("Sponsored link");
  const b = el("Hello");
  const root = { querySelectorAll: (s: string) => (s === "div.x" ? [a, b] : []) };
  it("text and regex steps", () => {
    expect(evaluate(root, { c: "div.x", o: [["t", "Sponsored"]] })).toEqual([a]);
    expect(evaluate(root, { c: "div.x", o: [["t", "sponsored"]] })).toEqual([]); // case-sensitive
    expect(evaluate(root, { c: "div.x", o: [["r", "^hello$", "i"]] })).toEqual([b]);
    expect(evaluate(root, { c: "p", o: [] })).toEqual([]);
  });
  it("steps chain; plain :has uses native matches, procedural :has recurses", () => {
    const inner: PNode = { c: "span", o: [["t", "Ad"]] };
    const withAd = el("x", { span: [el("Ad")] });
    const without = el("x", { span: [el("No")] });
    const r = { querySelectorAll: () => [withAd, without] };
    expect(evaluate(r, { c: "div", o: [["h", inner]] })).toEqual([withAd]);
    const nat = el("x", {}, { ":has(.a)": true });
    expect(evaluate({ querySelectorAll: () => [nat, without] }, { c: "div", o: [["h", { c: ".a", o: [] }]] })).toEqual([nat]);
    expect(evaluate(r, { c: "div", o: [["h", inner], ["t", "nope"]] })).toEqual([]);
  });
  it("skips over-large candidate sets and invalid selectors", () => {
    const many = { querySelectorAll: () => ({ length: 5001 }) as ArrayLike<El> };
    expect(evaluate(many, { c: "div", o: [] })).toEqual([]);
    const bad = { querySelectorAll: () => { throw new Error("bad"); } };
    expect(evaluate(bad, { c: "div", o: [] })).toEqual([]);
  });
});

describe("planProcedural", () => {
  const rule = (k: string) => ({ k, c: "div", o: [["t", "x"]] as [["t", string]] });
  const data: Procedural = { hide: { "a.com": [rule("r1"), rule("r2")], "b.a.com": [rule("r3")] }, unhide: { "b.a.com": ["r1"] } };
  it("walks host suffixes and applies exceptions", () => {
    expect(planProcedural("a.com", "a.com", data, []).map((r) => r.k)).toEqual(["r1", "r2"]);
    expect(planProcedural("a.com", "b.a.com", data, []).map((r) => r.k)).toEqual(["r3", "r2"]);
    expect(planProcedural("z.com", "z.com", data, [])).toEqual([]);
  });
  it("noCosmetic sites get nothing", () => {
    expect(planProcedural("a.com", "a.com", data, ["a.com"])).toEqual([]);
  });
});
