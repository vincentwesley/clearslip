import { describe, expect, it } from "vitest";
import { cleanChoice, DEFAULT_CHOICE, describeChoice } from "../../src/lib/ytchoice";

describe("the YouTube choice", () => {
  it("is uBlock Origin's rules, asking again, until someone chooses", () => {
    for (const v of [undefined, null, 1, "own", [], {}]) expect(cleanChoice(v)).toEqual(DEFAULT_CHOICE);
  });
  it("keeps what was chosen and reads anything unknown as the default", () => {
    expect(cleanChoice({ engine: "own", askAgain: false })).toEqual({ engine: "own", askAgain: false });
    expect(cleanChoice({ engine: "future", askAgain: "no", more: 1 })).toEqual(DEFAULT_CHOICE);
  });
  it("describes itself for a problem report", () => {
    expect(describeChoice(DEFAULT_CHOICE, "2026-12-24T21:33:04+05:30")).toBe("uBlock Origin rules of 2026-12-24, asks again: yes");
    expect(describeChoice({ engine: "own", askAgain: false }, undefined)).toBe("Clearslip's own, asks again: no");
  });
});
