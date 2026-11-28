# Changelog

## 1.2.0 — 2026-11-28
- Reliability: fixes to pause and blocking edge cases.
- YouTube: wider coverage of ad formats, and an honest notice that YouTube changes often and this can break; pause on YouTube if videos will not play.
- Safety: the popup acts only on an allow-list of pages, and the build now checks the ruleset set and zip contents (`npm run test:zip`).
- New: "Report a problem" in the popup copies diagnostics (version, mode, paused, browser, page host only, blocked counts) and opens a prefilled GitHub issue form on your click. Clearslip sends nothing itself.
- Accessibility: side panel focus rings, reduced-motion support, and a theme toggle whose label no longer flips (`aria-pressed` shows the state).
- Docs: privacy policy and store listing for 1.2.0; the unsupported "load faster" claim is gone.

## 1.1.1 (2026-11-28)
- YouTube: the "Ad blockers are not allowed" warning is removed under every name YouTube uses for it (any `...EnforcementMessageViewModel`), also when sent as a pop-up command.
- YouTube: YouTube's ad-blocker test script (`static.doubleclick.net/instream/ad_status.js`) is no longer blocked on youtube.com, so the test passes. It only sets a flag.
- Pop-up and pop-under ads: EasyList `$popup` filters for whole ad hosts now block the ad tab (third-party top-level navigations only). They were skipped before.

## 1.1.0 (2026-11-21, not released to the store)
- YouTube's own video, feed, search, Shorts and masthead ads and Premium promos are removed from YouTube's page data (`src/youtube.ts`).
- Lists refreshed; Edge support.

## 1.0.1 (2026-11-14)
- Back/forward-cache restore resets the receipt.
