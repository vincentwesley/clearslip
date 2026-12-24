import { describe, expect, it } from "vitest";
import { browserName, buildDiagnostics } from "../../src/lib/diagnostics";

const base = { version: "1.2.0", mode: "detail", paused: false, browser: "Chrome 150", blocked: 12, hosts: 4 };
const url = "https://News.Example.com/secret/path?token=abc123#frag";

describe("diagnostics", () => {
  it("keeps only the host, never path, query or fragment", () => {
    const text = buildDiagnostics({ ...base, pageUrl: url });
    expect(text).toContain("Page host: news.example.com");
    for (const bad of ["secret", "token", "abc123", "frag", "https://"]) expect(text).not.toContain(bad);
  });
  it("handles non-web pages and unknown mode", () => {
    const text = buildDiagnostics({ ...base, mode: undefined, pageUrl: "chrome://extensions" });
    expect(text).toContain("(not a web page)");
    expect(text).toContain("Mode: unknown");
  });
  it("names YouTube's state only where there is one", () => {
    expect(buildDiagnostics({ ...base, pageUrl: url })).not.toContain("YouTube");
    expect(buildDiagnostics({ ...base, pageUrl: "https://www.youtube.com/watch?v=abc123", youtube: "ad" })).toMatch(/Page host: www\.youtube\.com\n.*\nYouTube: ad \(video\)$/);
  });
  it("caps length", () => {
    expect(buildDiagnostics({ ...base, browser: "x".repeat(5000), pageUrl: url }).length).toBeLessThanOrEqual(1500);
  });
  it("reads the browser", () => {
    expect(browserName({ userAgent: "", userAgentData: { brands: [{ brand: "Not;A=Brand", version: "99" }, { brand: "Chromium", version: "150" }, { brand: "Google Chrome", version: "150" }] } })).toBe("Google Chrome 150");
    expect(browserName({ userAgent: "Mozilla Chrome/150.0.1 Safari" })).toBe("Chrome 150.0.1");
  });
});
