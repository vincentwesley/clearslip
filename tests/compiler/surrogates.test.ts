import { describe, expect, it } from "vitest";
import { hideId } from "../../src/compiler/surrogates.ts";
import type { DnrRule } from "../../src/compiler/types.ts";

describe("hideId", () => {
  const rule = (extensionPath: string, condition: DnrRule["condition"]): DnrRule => ({ id: 1, priority: 2, action: { type: "redirect", redirect: { extensionPath } }, condition });
  const read = (p: string) => new TextEncoder().encode(p.endsWith(".xml") ? "<VAST/>" : "");
  const to = (r: DnrRule) => hideId([r], read)[0].action.redirect;
  it("answers a fetch from any site without the extension's own address", () => {
    expect(to(rule("/surrogates/noop.txt", { resourceTypes: ["xmlhttprequest"] }))).toEqual({ url: "data:text/plain," });
    expect(to(rule("/ubo/res/empty", { resourceTypes: ["other"] }))).toEqual({ url: "data:text/plain," });
    expect(to(rule("/ubo/res/noop-vast2.xml", { resourceTypes: ["xmlhttprequest"] }))).toEqual({ url: `data:text/xml;base64,${btoa("<VAST/>")}` });
  });
  it("leaves scripts, pictures and rules for named sites as they are", () => {
    for (const r of [rule("/surrogates/noop.js", { resourceTypes: ["script"] }), rule("/surrogates/noop.txt", { resourceTypes: ["xmlhttprequest"], initiatorDomains: ["a.example"] })]) expect(hideId([r], read)).toEqual([r]);
  });
});
