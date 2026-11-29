# Changelog

## 1.2.0 — 2026-11-28
- Reliability: pausing a site is also shown as paused on its subdomains, and turning a subdomain back on also turns on the paused parent site; site rules are applied before the pause is saved, and are re-checked every time the worker starts; a rule failure no longer stops YouTube registration; IP-address hosts are treated as one host; the receipt marks when its 200-host cap dropped hosts ("200+"), survives a full session store by dropping the oldest tabs, and writes its last change when the worker stops; a saved "Hide something" rule that now matches more than 3 elements is skipped (kept stored).
- YouTube: also m.youtube.com, music.youtube.com and youtube-nocookie.com embeds (pause per host); more ad formats and delivery paths (plain-text XHR responses, data redefined by the page); a faster ad check; and if YouTube still refuses playback, the popup says so and offers "Pause on YouTube". The YouTube script fails open: if it ever hits an error, YouTube gets its data unchanged. Checked on real YouTube (`npm run test:yt`: 3 videos, reloads, Shorts, m.youtube.com; no ads, no wall).
- Pop-up ads: popular link destinations that EasyList lists as pop-up hosts (bit.ly, t.co, t.ly, AliExpress links, Temu, Binance, BitChute links) are allowed, so normal links to them open (`npm run audit:popup`, checked against the Tranco top 10,000).
- Upgrade from 1.0.1 keeps paused sites and saved "Hide something" rules (`npm run test:upgrade`).
- Safety: sign-in and payment pop-ups (Google, Apple, Microsoft, PayPal, Stripe, Auth0, Facebook, GitHub, Discord) are never blocked as pop-up ads. `npm run check` now fails on mismatched versions, ruleset budgets or a changed ruleset file set; `npm run test:zip` checks the zip and runs the smoke test from it; `npm run lists:update` prints what changed.
- New: "Report a problem" in the popup copies diagnostics (version, mode, paused, browser, page host only, blocked counts) and opens a prefilled GitHub issue form on your click. Clearslip sends nothing itself.
- Accessibility: side panel focus rings and reduced-motion support; popup footer buttons are 48 px tall.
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
