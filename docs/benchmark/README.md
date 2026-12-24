# Benchmarks

## Rules only: Clearslip 2.3.0 and uBlock Origin Lite 2026.1223.54 (25 December 2026)
`npm run bench:rules`, Chrome for Testing in Playwright 1.65.1. Both with their normal settings. Each request is asked of Chrome itself (`testMatchOutcome`), so there is no network, no luck and nothing to repeat. The 11,140 requests are the busiest third-party files on the web in DuckDuckGo's [Tracker Radar](https://github.com/duckduckgo/tracker-radar) (US crawl, commit 84a6cd7, CC BY-NC-SA 4.0; read from a clone, not copied here), each weighted by the number of sites it was seen on and sorted by Tracker Radar's own categories.

| Requests | Clearslip stops | uBlock Origin Lite stops |
|---|---|---|
| Ads and trackers (2,305) | 98.8% | 98.8% |
| Needed: sign-in, payments, embeds, shared code (1,687) | 11.6% | 11.6% |
| Unsorted (7,148) | 46.6% | 46.6% |

- Among the needed ones, the two block exactly the same requests: Clearslip breaks nothing there that uBlock Origin Lite doesn't.
- uBlock Origin Lite stops 40 rare requests Clearslip lets through, Clearslip 7 the other way. Lite has two more lists (Peter Lowe's and URLhaus). Clearslip's own list covers the busiest of the difference.
- The first run, on 2.2.0, found a bug: rules meant to act only together with another rule acted alone, and emptied scripts on college sports sites. Fixed in 2.3.0, with a test.
- Not measured: what the page looks like, page scripts, YouTube, and whether a site loads faster.

## Live pages
What real Singapore and world news sites load with each blocker, measured in November 2026 with Clearslip 1.0: [live.md](live.md). `npm run bench` runs it again on a PC with open internet access.
