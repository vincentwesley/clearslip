# Clearslip 1.2.0 roadmap

Base: `fix/yt-enforcement` (1.1.1, unreleased; store has 1.0.1). Constraints unchanged: zero network calls, no account or setup, no GPL code, fixed ruleset file set, real data only.

## A. Reliability (background, state, receipt)
- Fix: a subdomain of a paused site shows "on" in the popup (`popup.ts` exact match vs `siteIsOff` suffix match).
- Fix: pause/resume writes storage before DNR reconcile; a failed reconcile leaves them out of sync until restart. Reconcile first, then persist, and re-check on every service-worker start, not only on install/startup.
- `init`: await the video-ads sync and keep going if mode selection fails.
- Receipt: handle a session-storage quota failure (trim and retry), show "200+ hosts" honestly when capped, don't drop the last write when the worker sleeps.
- Zapper rules: re-check uniqueness when re-applied; skip a rule that now matches many elements.
- `site.ts`: treat IP addresses as one host (no suffix walk).

## B. YouTube
- Extra prefilter needles (`adClientParams`, `isAd`, `engagement-panel-ads`) so Shorts and panel ads aren't missed.
- XHR: also handle `responseType` "" and "text" JSON bodies on `/youtubei/`.
- Coverage: m.youtube.com, music.youtube.com and embeds.
- Honest fallback: if a page still shows an enforcement wall, the popup says so and offers "Pause on YouTube" (no stronger workaround, no remote logic).
- Measure the prefilter cost; keep it under 1 ms per parse on large payloads.

## C. Compiler, build and release safety
- Pop-up rules: allow-list legitimate pop-up hosts (sign-in, payments, e.g. accounts.google.com, appleid.apple.com, login.microsoftonline.com, paypal.com, checkout.stripe.com) and test them.
- Build budget check in `npm run check`: static rules within limits, regex rules ≤ 1000, ruleset file set unchanged from the manifest.
- Version check: manifest, package.json, CHANGELOG and the store listing agree.
- Test the zip: unpack `extension.zip` and run the smoke e2e against it.
- `lists:update` prints a real diff summary (added/removed filters per list).
- Generic cosmetic CSS: measure the style cost on a heavy page. If it's significant, inject the generic sheet only where it matters (documented measurement either way).
- Remove the dead branch in `scripts/build.mjs`.

## D. UX, accessibility, docs
- "Report a problem" in the popup: copies diagnostics (version, mode, paused, browser, page host, receipt counts; no URLs or paths beyond the host) and opens a prefilled GitHub issue page on the user's click. No network call from the extension itself.
- Side panel: `:focus-visible` styles, `prefers-reduced-motion`, a theme toggle label that doesn't flip its meaning.
- Docs: PRIVACY.md for 1.2.0, store listing claims backed by current numbers, CHANGELOG 1.2.0, RELEASING.md tag step, README.

## Later (not 1.2)
- Picker inside ad iframes and with the keyboard.
- Per-rule "this site is broken" toggles (`updateStaticRules`).
- Our own MIT cookie-notice hiding list (EasyList Cookie and Fanboy licences not cleared).
- i18n (`_locales`).
