# Real-site check

Headless Chromium 159.0.8154.6, unpacked `dist` build, Clearslip commit 97633c1, 2026-12-06. Each site: one fresh profile without the extension, one with Clearslip; load, then 5 s settle. Single run per condition: **timing and request counts are indicative only** (ads, A/B tests and CDN choice vary per load). Reproduce with `npm run test:real` (live network, local only, never CI).

"Selectors matched" = how many of the generic cosmetic selectors match at least one element on the settled page (Clearslip run). "Page OK" = HTTP status below 400, non-empty title, body text over 500 characters. "Errors" = uncaught page errors, plain -> Clearslip.

| Site | Requests | Blocked | Transferred | Load event | Selectors matched | Page OK | Errors |
|---|---|---|---|---|---|---|---|
| www.theguardian.com/international | 109 -> 111 | 12 | 1600 kB -> 1622 kB | 1615 -> 1483 ms | 12 | yes | 0 -> 11 |
| www.bbc.com/news | 255 -> 116 | 21 | 3253 kB -> 1828 kB | 4763 -> 1770 ms | 1 | yes | 0 -> 0 |
| www.straitstimes.com | 615 -> 143 | 32 | 7627 kB -> 4086 kB | 15443 -> 2489 ms | 3 | yes | 0 -> 1 |
| www.channelnewsasia.com | 379 -> 168 | 29 | 11529 kB -> 7496 kB | 8275 -> 3080 ms | 3 | yes | 1 -> 2 |
| mothership.sg | 193 -> 67 | 11 | 18426 kB -> 14785 kB | 2601 -> 1707 ms | 0 | yes | 4 -> 0 |
| www.speedtest.net | 56 -> 35 | 6 | 2943 kB -> 1707 kB | 1770 -> 1806 ms | 4 | yes | 0 -> 0 |
| en.wikipedia.org/wiki/Ad_blocking | 38 -> 38 | 1 | 502 kB -> 501 kB | 499 -> 424 ms | 0 | yes | 0 -> 0 |

## Problems seen

"Requests" counts every request the page issued, blocked ones included, so a site can show equal totals while still blocking (Guardian: 12 blocked, but its blocked beacons are retried by page scripts).

No page failed to load and no main frame was blocked on any of the seven sites. Page text length stayed within the plain run on the Wikipedia control. Everything below is a consequence of the lists, not a Clearslip defect:

- **Guardian** and **Straits Times**: uncaught errors only with Clearslip (`Failed to fetch` from the blocked first-party `ophan.theguardian.com` analytics and `sourcepoint.theguardian.com` consent beacons; `Cannot read properties of undefined (reading 'push')` and `Failed to fetch (highway.cablecar.sph.com.sg)` on the Straits Times after Google Tag Manager and SPH tracking were blocked). Pages render; the failing code is analytics.
- **CNA**: first-party `google_tag/js/gtag.js`, `gtm.js`, `cnar_media_adobe_analytics.js` and `/static/mixpanel.json` are blocked; one extra `Failed to load script .../AppMeasurement.min.js` error appears only with Clearslip. Plain run already had two mixpanel errors.
- **Wikipedia** (control): one request blocked, `en.wikipedia.org/ins-502b/v2/events?hasty=true` (an EasyPrivacy rule on a telemetry beacon). Page unaffected.
- **BBC** and **mothership.sg**: fewer page errors with Clearslip than without (ad and embed scripts that failed or threw in the plain run never load).
- Visible leftovers: not checked visually (no screenshots in this check). Only the count of generic selectors that matched is recorded; sites with consent walls or ad slots that load after the 5 s settle are not covered.
- Unmatched by design: procedural (`:has-text`, `#?#`) and scriptlet filters are skipped (298 and 30 lines in the current lists), so ad slots those filters would catch can remain.
