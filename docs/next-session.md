> Update at the end of any session that changed state. Keep it lean.

Continue work on **Clearslip** (folder `C:\Coding Projects\clearslip`; public repo github.com/vincentwesley/clearslip; v1.0.1 live on the Chrome Web Store (owner confirmed 2026-11-28); main is v1.1.0, unreleased; branch `release/1.2.0` is **v1.2.0, merged (workstreams A-D on top of `fix/yt-enforcement` 1.1.1), unreleased, unpushed**).

## Before anything
1. Read `CLAUDE.md`, `docs/PLAN.md`, `docs/COMPILER-SPEC.md`.
2. `npm ci --ignore-scripts`, then `npm run check && npm run build`.
3. Shipping a new version: follow `docs/RELEASING.md`.

## How to work here
- Orchestrate; builders (`vin-workflow:builder`) implement, the main model reviews diffs.
- Identity: `vincentwesley` noreply. No push, release or store upload without the owner's OK.
- Owner wants no check-ins and an install-and-use blocker: no sign-in, no setup, safe, proven to work.
- Builder prompts must say: PowerShell + `fnm env --use-on-cd | Out-String | Invoke-Expression; fnm use 24`; `git -C`; never write files with `Set-Content`/`Out-File`/`>` (adds a BOM); headless only.
- Do not rebuild `dist/` while a benchmark or real-site run is in progress. Any Playwright run wipes `test-results/` (copy screenshots out first).

## Current state
- 2026-11-28: **1.2.0 on `release/1.2.0`**, merged from v1.2/a (reliability), v1.2/b (YouTube), v1.2/c (compiler/release checks), v1.2/d (report a problem, a11y, docs). Plan: `docs/ROADMAP-1.2.md`; what shipped: `CHANGELOG.md`. Release candidate verified (check, build, full e2e, test:zip, zip). Owner test + publish: `docs/RELEASING.md`.

- 2026-11-28 hardening round (owner asked for max quality before publish). To merge into `release/1.2.0`, then rerun check/build/e2e/test:zip and rebuild the zip:
  - `v1.2/e-failopen` c0afde6: `clean()` and `pruneAds` deletes never throw (YouTube fails open). Reviewed.
  - `v1.2/f-popup-audit` 00de37c: `npm run audit:popup` against the Tranco top 10k; allows short.bitchute.com, bit.ly, t.co, s.click.aliexpress.com, temu.com, binance.com and t.ly. Review the diff.
  - Also bump the 5 s timeout in `tests/compiler/release.test.ts`, which flakes on a slow machine.
  - Stopped at the usage limit, so redo these: a real-YouTube headless spec (`tests/real/youtube-real.spec.ts`, `test:yt`) and an upgrade e2e from 1.0.1 to 1.2.0 (`tests/e2e/upgrade.spec.ts`). Check `.claude/worktrees/` for partial work first.

### History
- 2026-11-14: v1.0.1 shipped to the store.
- Green: 126 unit, 24 e2e, `test:real` 7/7. Code review and security review of 1.0.1 done; findings fixed.
- 1.0.1 over 1.0.0: back/forward-cache restore resets the receipt (content script `pageshow`, trusted events only); receipt's unmatched section says it may include another blocker's blocks.
- `extension.zip` itself tested headless on CNA/BBC/AsiaOne (receipt 29/24/41 blocked) and alongside uBOL (no errors, pages load).
- Benchmark at 03f01ce (`docs/benchmark/`, measured on 1.0.0): requests none 2421 / Clearslip 903 / uBOL 969 / AdGuard 1232.
- Release package: `extension.zip` (rebuild with `npm run zip`, also attached to the GitHub release), `docs/STORE-LISTING.md`, `docs/PRIVACY.md`, `docs/store/` (2 screenshots + 440x280 promo tile).

- 2026-11-16: Vin's Atelier draggable logo + sign-off at the bottom of the side panel (`src/brand/`, `static/logo-init.js`, `tests/e2e/logo.spec.ts`).

- 2026-11-21: v1.1.0: YouTube video ads (owner asked). `src/youtube.ts` runs in the MAIN world on youtube.com and youtube-nocookie.com, registered by `syncVideoAds` in `src/background.ts` (excluded for paused YouTube hosts), and deletes `adPlacements`/`adSlots`/`playerAds`/`adBreakHeartbeatParams` plus ad renderers (feed/search/sidebar/Shorts/masthead ads, Premium mealbar and banners, ads side panel) plus `enforcementMessageViewModel` (ad-blocker warning) via `ytInitialPlayerResponse` and `ytInitialData` setters, XHR `response` (responseType json), `JSON.parse` and `Response.json` on `/youtubei/`. Pure helpers in `src/lib/ytads.ts`. Tested against a stand-in page only (`tests/e2e/youtube.spec.ts`): YouTube serves automated browsers a captcha. Needs a real check in the owner's Chrome, then a store upload (normal review, not skip-review).

- 2026-11-21: lists refreshed (EasyList/EasyPrivacy 21 Nov 2026; compact 13,150 rules, cut 0). Code review of the YouTube change done; fixes: pause reports failure if the script update fails, script registers even if ruleset setup fails, privacy/README wording. E2E smoke/receipt pause tests flake intermittently in the cloud container on the old code too (not caused by 1.1.0).

- 2026-11-21: Edge: `npm run test:e2e:edge` (38/38) and real sites 7/7 pass on Edge 158 with the 1.1.0 build; tests take `E2E_CHANNEL` (default chromium). Edge Add-ons listing steps in `docs/RELEASING.md`.

- 2026-11-28: v1.1.1 on branch `fix/yt-enforcement` (local, not pushed), for two user reports on the 1.0.1 store build. (A) YouTube ad-blocker wall (Indonesia): 1.0.1 only blocks requests, so the player still schedules ads, its ad and probe requests fail (`||static.doubleclick.net^`, `||g.doubleclick.net^`, `||youtube.com/pagead/`, `/api/stats/ads`) and YouTube flags it. Fix = ship 1.1.0's `youtube.ts`, now also removing every `*EnforcementMessageViewModel` variant (e.g. `bkaEnforcementMessageViewModel`, also inside `openPopupAction`), plus `@@||static.doubleclick.net/instream/ad_status.js` on YouTube in `lists/clearslip-sg.txt`. (B) click pop-ups: the compiler skipped all 2,977 EasyList `$popup` filters; whole-host ones now compile to third-party `main_frame` blocks and `@@...$popup` to `main_frame` allows (non-host `$popup` patterns still skipped, `popup-pattern`). CHANGELOG.md added. Green: check 145+ unit, build, e2e youtube + differential.

## Known gaps
0. YouTube video ads: not yet confirmed on real YouTube. Expect breakage when YouTube changes its player data; fixes need a store review.
1. `webRequest` receipt not yet seen in the store-signed build: check once it is live.
2. Empty right-hand ad columns on CNA and Mothership stay as white space: hiding them does not reclaim space (CNA) or would hide real content and reflow the page (Mothership). Checked 2026-11-14.

## Later
- 1.3: generic cosmetic CSS costs ~35 ms style recalc on a 5k-element page (measured; split proposal in `docs/COMPILER-SPEC.md`, needs an owner decision on a DOM read).
- Picker inside iframes and with the keyboard; per-rule "this site is broken" toggle; own cookie-notice list; i18n.
- YouTube redefine guard does not cover a page-defined getter or delete-then-assign.

## Owner steps
1. Test 1.2.0 (`dist/` via Load unpacked, YouTube + pop-up checks) and publish: follow `docs/RELEASING.md` (normal review, not skip-review).

### Older notes
- 2026-11-17: logo spec waits for the --logo-x transition before measuring (15s polls).
- 2026-11-17: re-copied kit tokens.css per UPGRADING.md (credits.css still older kit; needs markup change).
- 2026-11-18: credits.css upgraded per UPGRADING.md step 6 (fireflies styled in CSS, inline styles removed).
