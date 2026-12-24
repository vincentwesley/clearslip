import { describe, expect, it } from "vitest";
import { isAdName, isLabel } from "../../src/lib/adnames";

describe("isAdName", () => {
  it("knows an ad slot by its id or class", () => {
    for (const n of ["ad", "ads", "ad-slot", "ad_300x250", "c-ad", "article__ad--right", "div-gpt-ad-123-0", "dfp-leaderboard", "adsbygoogle", "advertisement", "rightAd", "adContainer", "AdSlot_root__x1", "header-mpu", "OUTBRAIN", "sponsored", "ad1", "ads-300"])
      expect(isAdName("", n), n).toBe(true);
    expect(isAdName("google_ads_iframe_1", "")).toBe(true);
  });
  it("is not fooled by words that hold those letters", () => {
    for (const n of ["header", "breadcrumb", "loading", "shadow", "address", "admin-bar", "adapter", "loadAdapter", "readAddress", "advance", "radio", "adult", "download", "thread", "add-to-cart", "ad-free-badge", "post-ad", "leaderboard-table", "no-ads", ""])
      expect(isAdName("", n), n).toBe(false);
  });
});

describe("isLabel", () => {
  it("accepts an ad's label and nothing that could be content", () => {
    for (const t of ["Advertisement", "ADVERTISEMENT", "Ads by our partners", "Ad", "Iklan", "广告", "- Advertisement -", "Sponsored"]) expect(isLabel(t), t).toBe(true);
    for (const t of ["Add to cart", "Ad blockers explained", "Read more", "", "Advertisement Prime Minister speaks", "3"]) expect(isLabel(t), t).toBe(false);
  });
});
