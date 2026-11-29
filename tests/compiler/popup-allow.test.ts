import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { compile } from "../../src/compiler/emit.ts";
import type { DnrRule } from "../../src/compiler/types.ts";

const read = (f: string) => readFileSync(new URL(`../../lists/${f}`, import.meta.url), "utf8");

// $popup becomes a third-party main_frame block, so popular link destinations must carry an allow rule
// (scripts/audit-popup.ts finds them). Allow beats block by priority.
it("popular link destinations are allowed as main_frame", () => {
  const r = compile(
    [{ id: "easylist", text: read("easylist.txt") }, { id: "easyprivacy", text: read("easyprivacy.txt") }, { id: "clearslip-sg", text: read("clearslip-sg.txt") }],
    { generatedAt: "2026-01-01T00:00:00Z" },
  );
  const rules: DnrRule[] = (["detail-easylist", "detail-easyprivacy", "detail-clearslip-sg"] as const).flatMap((id) => r.rulesets[id]);
  const mf = rules.filter((x) => x.condition.resourceTypes?.includes("main_frame"));
  const hosts = (x: DnrRule) => x.condition.requestDomains ?? [/^\|\|([a-z0-9.-]+)\^?$/.exec(x.condition.urlFilter ?? "")?.[1] ?? ""];
  const allowed = new Set(mf.filter((x) => x.action.type === "allow").flatMap(hosts));
  const blockPriority = Math.max(...mf.filter((x) => x.action.type === "block").map((x) => x.priority));
  for (const h of ["bit.ly", "t.co", "t.ly", "short.bitchute.com", "s.click.aliexpress.com", "temu.com", "binance.com", "accounts.google.com"]) {
    expect(allowed.has(h), h).toBe(true);
  }
  expect(Math.min(...mf.filter((x) => x.action.type === "allow").map((x) => x.priority))).toBeGreaterThan(blockPriority);
}, 30000);
