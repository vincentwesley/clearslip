import { describe, expect, it } from "vitest";
import { issueToken, MAX_TOKENS, tokenValid, type Tokens } from "../../src/lib/pickertoken";

describe("picker tokens", () => {
  it("accepts only the exact token for that tab", () => {
    const t: Tokens = {};
    issueToken(t, 1, "abc");
    expect(tokenValid(t, 1, "abc")).toBe(true);
    expect(tokenValid(t, 1, "abd")).toBe(false);
    expect(tokenValid(t, 2, "abc")).toBe(false);
    expect(tokenValid(t, 1, undefined)).toBe(false);
    expect(tokenValid(t, 1, "")).toBe(false);
    expect(tokenValid({}, 1, "")).toBe(false);
  });
  it("a new token replaces the old one, and the store stays bounded", () => {
    const t: Tokens = {};
    issueToken(t, 1, "old");
    issueToken(t, 1, "new");
    expect(tokenValid(t, 1, "old")).toBe(false);
    expect(tokenValid(t, 1, "new")).toBe(true);
    for (let i = 2; i < MAX_TOKENS + 5; i++) issueToken(t, i, `t${i}`);
    expect(Object.keys(t)).toHaveLength(MAX_TOKENS);
    expect(tokenValid(t, 1, "new")).toBe(false);
  });
});
