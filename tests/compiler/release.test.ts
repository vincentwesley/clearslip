import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { compile } from "../../src/compiler/emit.ts";
import { mainLists } from "../../scripts/ubo-lists.ts";
import { parseLine } from "../../src/compiler/parse.ts";

const ALLOW = [
  "accounts.google.com", "appleid.apple.com", "login.microsoftonline.com", "login.live.com", "paypal.com",
  "checkout.stripe.com", "js.stripe.com", "auth0.com", "facebook.com/dialog", "github.com/login", "discord.com/oauth2",
];

describe("pop-up allow list", () => {
  const r = compile(mainLists(), { generatedAt: "t" });
  it("compiles to main_frame allow rules in compact and detail", () => {
    for (const rs of [r.rulesets.compact, r.rulesets["detail-clearslip-sg"]]) {
      const allowed = rs.filter((x) => x.action.type === "allow" && x.condition.resourceTypes?.join() === "main_frame").map((x) => x.condition.urlFilter);
      for (const h of ALLOW) expect(allowed, h).toContain(`||${h}^`);
      expect(rs.every((x) => x.action.type !== "allow" || x.priority === 2)).toBe(true);
    }
  }, 60_000);
  it("no list blocks a page of an allowed host", () => {
    const clash: string[] = [];
    for (const { id, text } of mainLists().filter((l) => l.id !== "clearslip-sg")) {
      for (const line of text.split(/\r?\n/)) {
        const p = parseLine(line, id);
        if (!p?.ok || p.filter.exception || !p.filter.types.includes("main_frame")) continue;
        const host = p.filter.pattern.replace(/\^$/, "");
        if (ALLOW.some((a) => a === host || a.endsWith("." + host) || host.endsWith("." + a))) clash.push(line);
      }
    }
    expect(clash).toEqual([]);
  }, 60_000);
});

describe("release checks", () => {
  it("scripts/check-release.ts passes (versions, budgets, ruleset file set)", () => {
    const r = spawnSync(process.execPath, ["scripts/check-release.ts"], { encoding: "utf8" });
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  }, 60_000);
});
