# Clearslip 1.2.0 roadmap

Base: `fix/yt-enforcement` (1.1.1, unreleased; store has 1.0.1). Constraints unchanged: zero network calls, no account or setup, no GPL code, fixed ruleset file set, real data only.

## A. Reliability (background, state, receipt)
- Fix: a subdomain of a paused site shows "on" in the popup (`popup.ts` exact match vs `siteIsOff` suffix match). — Done
- Fix: pause/resume writes storage before DNR reconcile; a failed reconcile leaves them out of sync until restart. Reconcile first, then persist, and re-check on every service-worker start, not only on install/startup. — Done
- `init`: await the video-ads sync and keep going if mode selection fails. — Done
- Receipt: handle a session-storage quota failure (trim and retry), show "200+ hosts" honestly when capped, don't drop the last write when the worker sleeps. — Done
- Zapper rules: re-check uniqueness when re-applied; skip a rule that now matches many elements. — Done
- `site.ts`: treat IP addresses as one host (no suffix walk). — Done

## B. YouTube
- Extra prefilter needles (`adClientParams`, `isAd`, `engagement-panel-ads`) so Shorts and panel ads aren't missed. — Done (prefilter is now built from the pruner's own lists)
- XHR: also handle `responseType` "" and "text" JSON bodies on `/youtubei/`. — Done
- Coverage: m.youtube.com, music.youtube.com and embeds. — Done
- Honest fallback: if a page still shows an enforcement wall, the popup says so and offers "Pause on YouTube" (no stronger workaround, no remote logic). — Done
- Measure the prefilter cost; keep it under 1 ms per parse on large payloads. — Done, measured (2.5-3.7 ms on 2 MB, target not met; see COMPILER-SPEC)

## C. Compiler, build and release safety
- Pop-up rules: allow-list legitimate pop-up hosts (sign-in, payments, e.g. accounts.google.com, appleid.apple.com, login.microsoftonline.com, paypal.com, checkout.stripe.com) and test them. — Done
- Build budget check in `npm run check`: static rules within limits, regex rules ≤ 1000, ruleset file set unchanged from the manifest. — Done
- Version check: manifest, package.json, CHANGELOG and the store listing agree. — Done
- Test the zip: unpack `extension.zip` and run the smoke e2e against it. — Done
- `lists:update` prints a real diff summary (added/removed filters per list). — Done
- Generic cosmetic CSS: measure the style cost on a heavy page. If it's significant, inject the generic sheet only where it matters (documented measurement either way). — Measured (~35 ms recalc on 5k elements); split deferred to Later
- Remove the dead branch in `scripts/build.mjs`. — Done

## D. UX, accessibility, docs
- "Report a problem" in the popup: copies diagnostics (version, mode, paused, browser, page host, receipt counts; no URLs or paths beyond the host) and opens a prefilled GitHub issue page on the user's click. No network call from the extension itself. — Done
- Side panel: `:focus-visible` styles, `prefers-reduced-motion`, a theme toggle label that doesn't flip its meaning. — Done
- Docs: PRIVACY.md for 1.2.0, store listing claims backed by current numbers, CHANGELOG 1.2.0, RELEASING.md tag step, README. — Done

## Later (not 1.2)
- 1.3: split the generic cosmetic sheet (~35 ms style recalc on a 5k-element page; proposal in COMPILER-SPEC, needs an owner decision on a DOM read).
- YouTube redefine guard: a page-defined getter, or delete then assign, is not covered.
- Picker inside ad iframes and with the keyboard.
- Per-rule "this site is broken" toggles (`updateStaticRules`).
- Our own MIT cookie-notice hiding list (EasyList Cookie and Fanboy licences not cleared).
- i18n (`_locales`).
